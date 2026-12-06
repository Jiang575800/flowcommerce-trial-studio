import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {ResearchStore} from '../../server/demo-api/research-store.mjs';

test('研究库冻结快照、回读隔离、事务回滚和脱敏', () => {
  const store = new ResearchStore(':memory:', {now: () => '2026-12-05T00:00:00.000Z'});
  try {
    const context = store.createContext({modes: {community: 'simulation', sourcing: 'live'}});
    const value = {contextId: context.id, stage: 'zhihu_search', mode: 'simulation', status: 'ready',
      retrievedAt: '2026-12-01T00:00:00Z', version: 'simulation-v1', requestKey: 'a',
      payload: {request: {}, response: {Authorization: 'secret', count: 0}}, coverage: {}, error: null};
    const snapshot = store.saveSnapshot(value);
    value.payload.response.count = 99;
    assert.equal(store.getRecord('snapshot', snapshot.id, context.id).payload.response.count, 0);
    assert.doesNotMatch(JSON.stringify(snapshot), /secret/);
    assert.throws(() => store.saveSnapshot({...value, mode: 'recorded'}), /来源模式/);
    assert.throws(() => store.transaction(() => { store.setCurrent(context.id, 'x', snapshot.id); throw Error('回滚'); }));
    assert.equal(store.getCurrent(context.id, 'x'), null);
    assert.throws(() => store.getRecord('snapshot', snapshot.id, 'other'), e => e.code === 'SOURCE_MISMATCH');
    assert.throws(() => store.putRecord('snapshot', snapshot), /不可改写/);
  } finally { store.close(); }
});

test('并发、重启和规范化幂等不重复消费，相同键不同参数拒绝', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'research-store-'));
  const path = join(folder, 'store.sqlite');
  let store = new ResearchStore(path);
  let calls = 0;
  const run = () => store.runOperation('test', {b: 2, a: 1}, 'key', false, async () => {
    calls++; await new Promise(resolve => setTimeout(resolve, 5)); return {value: 42};
  });
  try {
    assert.deepEqual(await Promise.all([run(), run()]), [{value: 42}, {value: 42}]);
    assert.equal(calls, 1);
    await assert.rejects(store.runOperation('test', {a: 2}, 'key', false, () => ({})), e => e.code === 'IDEMPOTENCY_CONFLICT');
    store.close(); store = new ResearchStore(path);
    assert.deepEqual(await run(), {value: 42}); assert.equal(calls, 1);
    await assert.rejects(store.runOperation('test', {}, undefined, true, () => ({})), e => e.code === 'INVALID_RESEARCH_INPUT');
  } finally { store.close(); rmSync(folder, {recursive: true, force: true}); }
});

test('消费后的错误也幂等，排队请求到期后不开始调用',async()=>{
  const store=new ResearchStore(':memory:'); let calls=0; let release;
  try {
    const fail=()=>store.runOperation('failed',{},'key',false,()=>{calls++; throw Object.assign(Error('上游超限'),{status:413,code:'UPSTREAM_PAYLOAD_TOO_LARGE'});});
    await assert.rejects(fail()); await assert.rejects(fail()); assert.equal(calls,1);
    const first=store.runOperation('ctx:first',{},'first',false,()=>new Promise(resolve=>{release=resolve;}));
    await new Promise(resolve=>setImmediate(resolve));
    const controller=new AbortController();
    const second=store.runOperation('ctx:second',{},'second',false,()=>{calls++;return {};},{signal:controller.signal});
    controller.abort();
    assert.equal((await second).status,'timeout'); assert.equal(calls,1);
    const third=store.runOperation('ctx:third',{},'third',false,()=>{calls++; return {};});
    await new Promise(resolve=>setImmediate(resolve)); assert.equal(calls,1);
    release({}); await first;
    await third; assert.equal(calls,2);
  } finally {store.close();}
});
