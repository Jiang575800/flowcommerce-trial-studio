import test from 'node:test';
import assert from 'node:assert/strict';
import {LegalStore} from '../../server/demo-api/legal-store.mjs';
import {LEGAL_ENGINE_VERSION} from '../../server/demo-api/legal-rule-engine.mjs';

const now = () => '2026-12-05T08:00:00.000Z';
const input = {market:'GB',productScope:{category:'服装'},asOf:'2026-12-05'};
const pack = {version:'online-'+'a'.repeat(64),engineVersion:LEGAL_ENGINE_VERSION,market:'GB',origin:'CN',checkedAt:now(),validUntil:'2026-12-12T08:00:00.000Z',rules:[],evidence:[],coverage:[]};

test('研究幂等键绑定完整输入，缓存不重复建任务，刷新创建新任务', () => {
  const store = new LegalStore(':memory:', {now});
  try {
    const first = store.createJob(input,'first','cache');
    assert.equal(first.created,true);
    assert.equal(store.createJob(input,'first','cache').job.researchId,first.job.researchId);
    assert.equal(store.createJob(input,undefined,'cache').job.researchId,first.job.researchId);
    assert.throws(()=>store.createJob({...input,market:'CA'},'first','other'),e=>e.status===409);
    const next=store.createJob({...input,refresh:true},'refresh','cache');
    assert.notEqual(next.job.researchId,first.job.researchId);
    assert.equal(store.createJob({...input,refresh:true},'refresh','cache').created,false);
  } finally {store.close();}
});

test('任务阶段和原文追加不可改写，终态保留已取得证据', () => {
  const store = new LegalStore(':memory:',{now});
  try {
    const {job}=store.createJob(input,'job','cache');
    store.appendEvent(job.researchId,'evidence',{id:'ev1',text:'官方原文',authorization:'secret'});
    store.appendEvent(job.researchId,'stage',{stage:'search',status:'ready'});
    store.finishJob(job.researchId,{status:'timeout',ruleVersion:null,errors:[{code:'DEADLINE'}]});
    const saved=store.getJob(job.researchId);
    assert.equal(saved.status,'timeout');
    assert.equal(saved.evidence[0].text,'官方原文');
    assert.equal(saved.evidence[0].authorization,'[已脱敏]');
    assert.equal(saved.stages.length,1);
    assert.throws(()=>store.db.exec("UPDATE legal_events SET value='{}'"),/不可/);
    assert.throws(()=>store.finishJob(job.researchId,{status:'ready'}),e=>e.status===409);
  } finally {store.close();}
});

test('规则版本不可变，撤回和到期可回读但不得执行', () => {
  const store=new LegalStore(':memory:',{now});
  try {
    store.saveRulePack(pack);
    assert.deepEqual(store.getRulePack(pack.version),pack);
    assert.throws(()=>store.saveRulePack({...pack,market:'CA'}),e=>e.status===409);
    store.revokeRulePack(pack.version,'发现后续修订');
    assert.throws(()=>store.getRulePack(pack.version),e=>e.code==='LEGAL_RULE_PACK_REVOKED');
    assert.equal(store.getRulePack(pack.version,{allowInactive:true}).market,'GB');
    assert.equal(store.getRulePackState(pack.version).state,'revoked');
    const expired={...pack,version:'online-'+'b'.repeat(64),validUntil:'2026-12-04T00:00:00Z'};
    store.saveRulePack(expired);
    assert.throws(()=>store.getRulePack(expired.version),e=>e.code==='LEGAL_RULE_PACK_EXPIRED');
  } finally {store.close();}
});

test('不同新请求不复用失败、撤回或过期任务，同一幂等键仍回读原结果',()=>{
  const store=new LegalStore(':memory:',{now});
  try {
    const first=store.createJob(input,'original','cache');store.saveRulePack(pack);
    store.finishJob(first.job.researchId,{status:'ready',ruleVersion:pack.version});
    store.revokeRulePack(pack.version,'修订');
    assert.equal(store.createJob(input,'original','cache').created,false);
    const next=store.createJob(input,'retry','cache');assert.equal(next.created,true);
    store.finishJob(next.job.researchId,{status:'authorization_required',ruleVersion:null});
    assert.equal(store.createJob(input,'after-authorized','cache').created,true);
    const stale=store.createJob(input,'expired','other');
    const expired={...pack,version:'online-'+'c'.repeat(64),validUntil:'2026-12-04T00:00:00Z'};
    store.saveRulePack(expired);store.finishJob(stale.job.researchId,{status:'needs_review',ruleVersion:expired.version});
    assert.equal(store.createJob(input,'renew','other').created,true);
    const legacy={...pack,version:'online-'+'d'.repeat(64),engineVersion:'legal-rule-engine-1'};
    store.saveRulePack(legacy);
    assert.throws(()=>store.getRulePack(legacy.version),error=>error.code==='LEGAL_ENGINE_VERSION_CHANGED');
  }finally{store.close();}
});

test('另一个活进程打开研究库不会把正在执行的任务误标为重启中断',()=>{
  const store=new LegalStore(':memory:',{now});
  try {
    store.db.prepare('INSERT INTO legal_jobs VALUES (?,?,?,?,?)').run('live-job','live-cache',JSON.stringify(input),now(),`${process.pid}:another-service`);
    store.db.prepare('INSERT INTO legal_jobs VALUES (?,?,?,?,?)').run('dead-job','dead-cache',JSON.stringify(input),now(),'2147483647:stopped-service');
    store.interruptOrphanedJobs();
    assert.equal(store.getJob('live-job').status,'running');
    assert.equal(store.getJob('dead-job').status,'interrupted');
  }finally{store.close();}
});

test('旧格式孤儿经过宽限期后新请求重新执行而不是永久命中running缓存',()=>{
  let clock='2026-12-05T08:00:00.000Z';const store=new LegalStore(':memory:',{now:()=>clock});
  try {
    store.db.prepare('INSERT INTO legal_jobs VALUES (?,?,?,?,?)').run('legacy-job','legacy-cache',JSON.stringify(input),clock,'old-uuid-without-pid');
    store.interruptOrphanedJobs();assert.equal(store.getJob('legacy-job').status,'running');
    clock='2026-12-05T08:11:00.000Z';
    const next=store.createJob(input,'new-request','legacy-cache');
    assert.equal(next.created,true);assert.notEqual(next.job.researchId,'legacy-job');
    assert.equal(store.getJob('legacy-job').status,'interrupted');
  }finally{store.close();}
});
