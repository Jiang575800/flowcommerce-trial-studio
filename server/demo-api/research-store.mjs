import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {digest, newId, requireInput, sanitize, MODES, RequestError} from './research-common.mjs';

const defaultPath = fileURLToPath(new URL('../../.demo-data/research.sqlite', import.meta.url));
const pending = new Map();
const queues = new Map();
const stages = ['zhihu_search', 'question_recommend', 'question_answers', 'claim_extract', 'global_search', 'knowledge_search', 'explain', 'suppliers'];
const statuses = ['ready', 'partial', 'empty', 'needs_review', 'authorization_required', 'rate_limited', 'timeout', 'upstream_error', 'not_requested', 'not_enabled'];
function waitForTurn(before,signal) {
  if(signal?.aborted) return Promise.resolve(false);
  return new Promise(resolve=>{
    const abort=()=>{cleanup();resolve(false);};
    const cleanup=()=>signal?.removeEventListener('abort',abort);
    signal?.addEventListener('abort',abort,{once:true});
    before.catch(()=>{}).then(()=>{cleanup();resolve(!signal?.aborted);});
  });
}

export class ResearchStore {
  constructor(path = process.env.RESEARCH_DB_PATH || defaultPath, {now = () => new Date().toISOString()} = {}) {
    this.now = now;
    this.path = path === ':memory:' ? newId('memory') : resolve(path);
    try {
      if (path !== ':memory:') mkdirSync(dirname(this.path), {recursive: true});
      this.db = new DatabaseSync(path);
      this.db.exec(`PRAGMA busy_timeout=5000;
        CREATE TABLE IF NOT EXISTS records (kind TEXT NOT NULL, id TEXT PRIMARY KEY, context_id TEXT NOT NULL, value TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS records_context ON records(context_id,kind);
        CREATE TABLE IF NOT EXISTS current_refs (context_id TEXT NOT NULL, name TEXT NOT NULL, id TEXT NOT NULL, PRIMARY KEY(context_id,name));
        CREATE TABLE IF NOT EXISTS operations (scope TEXT NOT NULL, key TEXT NOT NULL, digest TEXT NOT NULL, status TEXT NOT NULL, result TEXT, PRIMARY KEY(scope,key));
        CREATE TRIGGER IF NOT EXISTS immutable_records BEFORE UPDATE ON records BEGIN SELECT RAISE(ABORT,'记录不可改写'); END;
        CREATE TRIGGER IF NOT EXISTS retained_records BEFORE DELETE ON records BEGIN SELECT RAISE(ABORT,'记录不可删除'); END;`);
    } catch { throw new RequestError(503, 'RESEARCH_STORE_UNAVAILABLE', '本地研究库不可用。'); }
  }
  close() { this.db.close(); }
  transaction(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try { const value = fn(); if (value?.then) throw Error('事务仅接受同步操作'); this.db.exec('COMMIT'); return value; }
    catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  putRecord(kind, value) {
    const clean = sanitize(value);
    const id = clean.id ?? newId(kind);
    if (this.db.prepare('SELECT id FROM records WHERE id=?').get(id)) throw Error('已保存记录不可改写');
    const result = {...clean, id};
    this.db.prepare('INSERT INTO records VALUES (?,?,?,?)').run(kind, id, result.contextId ?? id, JSON.stringify(result));
    return structuredClone(result);
  }
  createContext(value) { return this.putRecord('context', {...value, id: newId('ctx'), revision: 1, createdAt: this.now()}); }
  getContext(id) {
    const row = this.db.prepare("SELECT value FROM records WHERE kind='context' AND id=?").get(id);
    if (!row) throw new RequestError(404, 'RESEARCH_NOT_FOUND', '未找到此研究。');
    return JSON.parse(row.value);
  }
  getRecord(kind, id, contextId) {
    const row = this.db.prepare('SELECT context_id,value FROM records WHERE kind=? AND id=?').get(kind, id);
    if (!row) throw new RequestError(404, 'REFERENCE_NOT_FOUND', '未找到所引用的研究记录。');
    if (row.context_id !== contextId) throw new RequestError(409, 'SOURCE_MISMATCH', '引用不属于当前研究。');
    return JSON.parse(row.value);
  }
  listRecords(kind, contextId) {
    return this.db.prepare('SELECT value FROM records WHERE kind=? AND context_id=? ORDER BY rowid').all(kind, contextId).map(row => JSON.parse(row.value));
  }
  setCurrent(contextId, name, id) {
    this.getContext(contextId);
    this.db.prepare('INSERT INTO current_refs VALUES (?,?,?) ON CONFLICT(context_id,name) DO UPDATE SET id=excluded.id').run(contextId, name, id);
  }
  getCurrent(contextId, name) {
    return this.db.prepare('SELECT id FROM current_refs WHERE context_id=? AND name=?').get(contextId, name)?.id ?? null;
  }
  saveSnapshot(value) {
    const context = this.getContext(value.contextId);
    requireInput(stages.includes(value.stage), 'snapshot.stage');
    requireInput(statuses.includes(value.status), 'snapshot.status');
    const expected = context.modes[value.stage === 'suppliers' ? 'sourcing' : 'community'];
    requireInput(MODES.includes(value.mode) && value.mode === expected, 'snapshot.mode', '来源模式不能互换');
    requireInput(typeof value.version === 'string' && value.version.length > 0, 'snapshot.version');
    requireInput(Number.isFinite(Date.parse(value.retrievedAt)), 'snapshot.retrievedAt');
    requireInput(value.mode !== 'recorded' || Boolean(value.recordingVersion), 'snapshot.recordingVersion', '真实重放须有登记回执版本');
    requireInput(value.mode !== 'simulation' || /sim/i.test(value.version), 'snapshot.version', '仿真版本须明确标注simulation');
    if (Buffer.byteLength(JSON.stringify(value.payload)) > 4 * 1024 * 1024) throw new RequestError(413, 'UPSTREAM_PAYLOAD_TOO_LARGE', '来源响应超过4MiB，未保存截断副本。');
    return this.putRecord('snapshot', {...value, error: value.error ? {code: value.error.code, message: value.error.message, retryable: !!value.error.retryable} : null});
  }
  async runOperation(scope, input, key, refresh, fn, {signal}={}) {
    requireInput(key === undefined || (typeof key === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(key)), 'Idempotency-Key');
    requireInput(!refresh || key !== undefined, 'refresh', '刷新须提供新幂等键');
    const hash = digest(input); const requestKey = key ?? hash;
    const address = `${this.path}:${scope}:${requestKey}`;
    const prior = this.db.prepare('SELECT * FROM operations WHERE scope=? AND key=?').get(scope, requestKey);
    if (prior && prior.digest !== hash) throw new RequestError(409, 'IDEMPOTENCY_CONFLICT', '相同请求键对应了不同参数。');
    if (prior?.status === 'done') return JSON.parse(prior.result);
    if (prior?.status === 'failed') {
      const saved=JSON.parse(prior.result); const error=new RequestError(saved.status,saved.code,saved.message);
      if(saved.field) error.field=saved.field; throw error;
    }
    if (pending.has(address)) return structuredClone(await pending.get(address));
    if (prior) throw new RequestError(503, 'RESEARCH_STORE_UNAVAILABLE', '先前请求执行状态未确定；请查看已保存阶段，明确刷新时使用新键。');
    this.db.prepare('INSERT INTO operations VALUES (?,?,?,?,NULL)').run(scope, requestKey, hash, 'running');
    // 同一研究的写操作顺序执行，避免刷新、选择和试算互相覆盖。不同研究可并行。
    const lock = `${this.path}:${scope.split(':')[0]}`;
    const before = queues.get(lock) ?? Promise.resolve();
    const promise = waitForTurn(before,signal).then(ready => ready ? fn({requestKey})
      : {status:'timeout',error:{code:'RESEARCH_DEADLINE',message:'等待研究操作时已达到请求截止。',retryable:true},coverage:{calls:0}}).then(result => {
      const saved = sanitize(result);
      this.db.prepare("UPDATE operations SET status='done',result=? WHERE scope=? AND key=?").run(JSON.stringify(saved), scope, requestKey);
      return saved;
    }).catch(error => {
      // 错误也冻结：外部请求可能已经消费，不能因上游响应错误重复扣额度。
      const known=(error.status ?? error.statusCode)>=400 && (error.status ?? error.statusCode)<=599;
      const saved={status:known ? (error.status ?? error.statusCode):503,code:known ? error.code:'RESEARCH_STORE_UNAVAILABLE',
        message:known ? error.message:'研究操作执行失败，请检查已保存阶段。',...(error.field ? {field:error.field}:{})};
      this.db.prepare("UPDATE operations SET status='failed',result=? WHERE scope=? AND key=?").run(JSON.stringify(saved),scope,requestKey);
      throw error;
    }).finally(() => { pending.delete(address); });
    // 已取消的排队者可立即返回，但不能解除仍在运行的前驱互斥锁。
    const tail=Promise.allSettled([before,promise]).finally(()=>{if(queues.get(lock)===tail) queues.delete(lock);});
    pending.set(address, promise); queues.set(lock, tail);
    return structuredClone(await promise);
  }
}
