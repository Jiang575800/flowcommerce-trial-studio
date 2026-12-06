import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {digest,sanitize} from './research-common.mjs';
import {check,RequestError} from './shared.mjs';
import {LEGAL_ENGINE_VERSION} from './legal-rule-engine.mjs';

const defaultPath=fileURLToPath(new URL('../../.demo-data/legal-research.sqlite',import.meta.url));
const stores=new Map();
export const legalProcessId=`${process.pid}:${randomUUID()}`;
const validVersion=value=>typeof value==='string' && /^online-[a-f0-9]{64}$/.test(value);
const freeze=value=>{if(value && typeof value==='object'){for(const item of Object.values(value))freeze(item);Object.freeze(value);}return value;};

export class LegalStore {
  constructor(path=process.env.LEGAL_DB_PATH || defaultPath,{now=()=>new Date().toISOString()}={}) {
    this.now=now; this.path=path===':memory:'?path:resolve(path);this.packCache=new Map();
    if(path!==':memory:') mkdirSync(dirname(this.path),{recursive:true});
    this.db=new DatabaseSync(this.path);
    this.db.exec(`PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS legal_jobs (id TEXT PRIMARY KEY, cache_key TEXT NOT NULL, input TEXT NOT NULL, created_at TEXT NOT NULL, owner TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS legal_jobs_cache ON legal_jobs(cache_key);
      CREATE TABLE IF NOT EXISTS legal_keys (key TEXT PRIMARY KEY, digest TEXT NOT NULL, job_id TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS legal_events (seq INTEGER PRIMARY KEY, job_id TEXT NOT NULL, kind TEXT NOT NULL, value TEXT NOT NULL, created_at TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS legal_events_job ON legal_events(job_id,seq);
      CREATE TABLE IF NOT EXISTS legal_rule_packs (version TEXT PRIMARY KEY, digest TEXT NOT NULL, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS legal_pack_states (seq INTEGER PRIMARY KEY, version TEXT NOT NULL, value TEXT NOT NULL);`);
    for(const table of ['legal_jobs','legal_keys','legal_events','legal_rule_packs','legal_pack_states']) {
      this.db.exec(`CREATE TRIGGER IF NOT EXISTS ${table}_immutable BEFORE UPDATE ON ${table} BEGIN SELECT RAISE(ABORT,'记录不可改写'); END;
        CREATE TRIGGER IF NOT EXISTS ${table}_retained BEFORE DELETE ON ${table} BEGIN SELECT RAISE(ABORT,'记录不可删除'); END;`);
    }
  }
  close(){this.db.close();}
  transaction(fn){this.db.exec('BEGIN IMMEDIATE');try{const result=fn();this.db.exec('COMMIT');return result;}catch(error){this.db.exec('ROLLBACK');throw error;}}
  createJob(input,key,cacheKey,{reuseCache=true}={}) {
    check(key===undefined || (typeof key==='string' && /^[A-Za-z0-9_-]{1,128}$/.test(key)),'Idempotency-Key须为1至128位字母、数字、下划线或短横线。');
    check(!input.refresh || key!==undefined,'刷新研究须提供新的Idempotency-Key。');
    this.interruptOrphanedJobs();
    return this.transaction(()=>{
      const hash=digest(input);
      const prior=key===undefined?null:this.db.prepare('SELECT * FROM legal_keys WHERE key=?').get(key);
      if(prior) {
        if(prior.digest!==hash) throw new RequestError(409,'IDEMPOTENCY_CONFLICT','相同幂等键已用于不同法规研究参数。');
        return {created:false,job:this.getJob(prior.job_id)};
      }
      let cached=!input.refresh && reuseCache ? this.db.prepare('SELECT id FROM legal_jobs WHERE cache_key=? ORDER BY rowid DESC LIMIT 1').get(cacheKey):null;
      if(cached) {
        const existing=this.getJob(cached.id);
        if(existing.completedAt) {
          if(!['ready','needs_review'].includes(existing.status) || !existing.ruleVersion)cached=null;
          else {
            try{this.getRulePack(existing.ruleVersion);}
            catch(error){if(error.status===409 || error.status===404)cached=null;else throw error;}
          }
        }
      }
      const id=cached?.id ?? `legal_${randomUUID()}`;
      if(!cached) this.db.prepare('INSERT INTO legal_jobs VALUES (?,?,?,?,?)').run(id,cacheKey,JSON.stringify(input),this.now(),legalProcessId);
      if(key!==undefined) this.db.prepare('INSERT INTO legal_keys VALUES (?,?,?)').run(key,hash,id);
      return {created:!cached,job:this.getJob(id)};
    });
  }
  getJob(id) {
    const row=this.db.prepare('SELECT * FROM legal_jobs WHERE id=?').get(id);
    if(!row) throw new RequestError(404,'LEGAL_RESEARCH_NOT_FOUND','未找到此法规研究。');
    const events=this.db.prepare('SELECT kind,value,created_at FROM legal_events WHERE job_id=? ORDER BY seq').all(id);
    const terminal=events.find(event=>event.kind==='result');
    const result=terminal?JSON.parse(terminal.value):{};
    return {researchId:id,input:JSON.parse(row.input),createdAt:row.created_at,status:'running',ruleVersion:null,
      evidence:events.filter(event=>event.kind==='evidence').map(event=>JSON.parse(event.value)),
      stages:events.filter(event=>event.kind==='stage').map(event=>({...JSON.parse(event.value),savedAt:event.created_at})),
      ...result,...(terminal?{completedAt:terminal.created_at}:{})};
  }
  appendEvent(id,kind,value) {
    check(['evidence','stage','result'].includes(kind),'不支持的法规研究事件。');
    const job=this.getJob(id);
    if(job.completedAt) throw new RequestError(409,'LEGAL_RESEARCH_FINISHED','已完成研究不可继续追加执行结果。');
    const serialized=JSON.stringify(sanitize(value));
    if(Buffer.byteLength(serialized)>8*1024*1024) throw new RequestError(413,'LEGAL_EVIDENCE_TOO_LARGE','单条法规证据超过8MiB。');
    this.db.prepare('INSERT INTO legal_events(job_id,kind,value,created_at) VALUES (?,?,?,?)').run(id,kind,serialized,this.now());
  }
  finishJob(id,result){this.appendEvent(id,'result',result);return this.getJob(id);}
  interruptOrphanedJobs() {
    const rows=this.db.prepare("SELECT id,owner,created_at FROM legal_jobs WHERE owner != ? AND NOT EXISTS (SELECT 1 FROM legal_events WHERE job_id=legal_jobs.id AND kind='result')").all(legalProcessId);
    for(const row of rows) {
      const pid=/^(\d+):/.exec(row.owner)?.[1];
      if(pid) {
        try {process.kill(Number(pid),0);continue;}
        catch(error){if(error.code!=='ESRCH')continue;}
      } else if(Date.parse(this.now())-Date.parse(row.created_at)<600000)continue;
      this.finishJob(row.id,{status:'interrupted',errors:[{code:'LEGAL_PROCESS_RESTARTED',message:'原研究进程已退出；已取得证据保留，使用新幂等键刷新。'}]});
    }
  }
  saveRulePack(pack) {
    check(validVersion(pack?.version),'规则版本格式无效。');
    const hash=digest(pack),prior=this.db.prepare('SELECT digest FROM legal_rule_packs WHERE version=?').get(pack.version);
    if(prior) {
      if(prior.digest!==hash) throw new RequestError(409,'LEGAL_RULE_PACK_IMMUTABLE','同一规则版本不可替换或改写。');
      return structuredClone(pack);
    }
    this.db.prepare('INSERT INTO legal_rule_packs VALUES (?,?,?)').run(pack.version,hash,JSON.stringify(pack));
    return structuredClone(pack);
  }
  getRulePack(version,{allowInactive=false}={}) {
    check(validVersion(version),'规则版本格式无效。');
    if(!this.packCache.has(version)) {
      const row=this.db.prepare('SELECT * FROM legal_rule_packs WHERE version=?').get(version);
      if(!row) throw new RequestError(404,'LEGAL_RULE_PACK_NOT_FOUND','未找到指定法规规则版本，请先完成法规研究。');
      const value=JSON.parse(row.value);
      if(digest(value)!==row.digest) throw new RequestError(503,'LEGAL_RULE_PACK_CORRUPTED','本地法规规则包校验失败。');
      this.packCache.set(version,freeze(value));
    }
    const pack=this.packCache.get(version);
    if(!allowInactive) {
      if(pack.engineVersion!==LEGAL_ENGINE_VERSION)throw new RequestError(409,'LEGAL_ENGINE_VERSION_CHANGED','法规判定引擎已更新，请重新研究并筛选。');
      if(this.getRulePackState(version).state==='revoked') throw new RequestError(409,'LEGAL_RULE_PACK_REVOKED','此法规版本已撤回，请重新研究并筛选。');
      if(!Number.isFinite(Date.parse(pack.validUntil)) || Date.parse(pack.validUntil)<=Date.parse(this.now())) throw new RequestError(409,'LEGAL_RULE_PACK_EXPIRED','此法规版本已超过核查有效期，请重新研究并筛选。');
    }
    return pack;
  }
  getRulePackState(version) {
    const row=this.db.prepare('SELECT value FROM legal_pack_states WHERE version=? ORDER BY seq DESC LIMIT 1').get(version);
    return row?JSON.parse(row.value):{state:'active'};
  }
  revokeRulePack(version,reason) {
    this.getRulePack(version,{allowInactive:true});
    check(typeof reason==='string' && reason.trim().length>0 && reason.length<=1000,'须提供撤回原因。');
    const state={state:'revoked',reason,revokedAt:this.now()};
    this.db.prepare('INSERT INTO legal_pack_states(version,value) VALUES (?,?)').run(version,JSON.stringify(state));
    return state;
  }
}

export function getLegalStore() {
  const path=process.env.LEGAL_DB_PATH || defaultPath;
  if(!stores.has(path)) stores.set(path,new LegalStore(path));
  return stores.get(path);
}
