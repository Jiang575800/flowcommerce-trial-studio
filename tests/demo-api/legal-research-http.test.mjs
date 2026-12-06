import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {LegalStore} from '../../server/demo-api/legal-store.mjs';
import {createLegalService} from '../../server/demo-api/legal-research.mjs';
import {createLegalFetch} from '../../server/demo-api/legal-http.mjs';

const now=()=>new Date().toISOString();
const input=()=>({market:'GB',productScope:{category:'成人普通纺织服装'},asOf:now().slice(0,10)});
const responseBody=async(response,status)=>{assert.equal(response.status,status,await response.clone().text());return response.json();};
const request=(path,body,key)=>new Request('http://127.0.0.1/api/v1/compliance/'+path,{method:'POST',headers:{'Content-Type':'application/json',...(key?{'Idempotency-Key':key}:{})},body:JSON.stringify(body)});

test('离线模式在校验、复用及新建联网任务之前拒绝启动', async t => {
  const store = new LegalStore(':memory:');
  t.after(() => store.close());
  let calls = 0;
  const provider = async () => {
    calls++;
    return { draft: { rules: [], coverage: [] }, evidence: [] };
  };
  for (const researchMode of ['offline', 'invalid']) {
    const service = createLegalService({ store, provider, researchMode });
    const fetch = createLegalFetch({ service });
    for (const body of [input(), { ...input(), refresh: true }, {}]) {
      const failure = await responseBody(await fetch(request('research', body, 'blocked-research')), 503);
      assert.equal(failure.code, 'LEGAL_RESEARCH_DISABLED');
      assert.equal(failure.researchId, undefined);
    }
  }
  assert.equal(calls, 0);
  assert.equal(store.db.prepare('SELECT count(*) AS count FROM legal_jobs').get().count, 0);
  assert.equal(store.db.prepare('SELECT count(*) AS count FROM legal_keys').get().count, 0);
  assert.equal(store.db.prepare('SELECT count(*) AS count FROM legal_rule_packs').get().count, 0);
});

test('未建立法规服务时先拒绝联网研究，不打开法规数据库', async () => {
  const previousPath = process.env.LEGAL_DB_PATH;
  process.env.LEGAL_DB_PATH = tmpdir(); // 目录不能作为 SQLite 文件打开。
  try {
    const fetch = createLegalFetch({ researchMode: 'offline' });
    const failure = await responseBody(await fetch(request('research', input())), 503);
    assert.equal(failure.code, 'LEGAL_RESEARCH_DISABLED');
  } finally {
    if (previousPath === undefined) delete process.env.LEGAL_DB_PATH;
    else process.env.LEGAL_DB_PATH = previousPath;
  }
});

test('代理配置无效时离线健康检查、初筛和拒绝联网请求仍可执行', () => {
  const httpModule = new URL('../../server/demo-api/http.mjs', import.meta.url).href;
  const nativeModule = new URL('../../server/demo-api/native-compat.mjs', import.meta.url).href;
  const documentModule = new URL('../../server/demo-api/legal-fetch.mjs', import.meta.url).href;
  const script = `
    import assert from 'node:assert/strict';
    import childProcess from 'node:child_process';
    import dns from 'node:dns/promises';
    import http from 'node:http';
    import https from 'node:https';
    import {syncBuiltinESMExports} from 'node:module';

    let networkAttempts = 0;
    const denyNetwork = () => {
      networkAttempts++;
      throw new Error('离线法规请求不得调用网络或启动上游命令');
    };
    childProcess.spawn = denyNetwork;
    http.request = https.request = dns.lookup = denyNetwork;
    syncBuiltinESMExports();
    const {demoFetch} = await import(${JSON.stringify(httpModule)});
    const {nativeFetch} = await import(${JSON.stringify(nativeModule)});
    const origin = 'http://127.0.0.1';
    const post = (path, body) => new Request(origin + '/api/v1/compliance/' + path, {
      method: 'POST', body: JSON.stringify(body),
    });

    const health = await nativeFetch(new Request(origin + '/api/health'));
    assert.equal(health.status, 200);
    assert.equal((await health.json()).capabilities.legal.onlineResearchEnabled, false);
    const disabled = await demoFetch(post('research', {market: 'US', productScope: {category: '服装'}}));
    assert.equal(disabled.status, 503);
    assert.equal((await disabled.json()).code, 'LEGAL_RESEARCH_DISABLED');
    const screened = await demoFetch(post('screen', {
      market: 'US', products: [{productId: 'P01', title: '普通棉布袋', attributeSource: 'simulation'}],
    }));
    assert.equal(screened.status, 200);
    const known = await screened.json();
    assert.equal(known.metadata.mode, 'offline');
    assert.equal(known.results[0].status, 'not_flagged');
    const {fetchOfficialDocument} = await import(${JSON.stringify(documentModule)});
    await assert.rejects(fetchOfficialDocument('https://www.gov.uk/'), /法规代理须为无凭据/);
    assert.equal(networkAttempts, 0);
  `;
  const env = { ...process.env, LEGAL_RESEARCH_MODE: 'offline', LEGAL_DB_PATH: ':memory:' };
  delete env.LEGAL_HTTPS_PROXY;
  for (const proxy of [
    { LEGAL_HTTPS_PROXY: 'socks5://127.0.0.1:1' },
    { HTTPS_PROXY: 'https://test-user:test-pass@127.0.0.1:1' },
  ]) {
    execFileSync(process.execPath, ['--input-type=module', '--eval', script], {
      env: { ...env, ...proxy }, timeout: 5000, stdio: ['ignore', 'pipe', 'pipe'],
    });
  }
});

test('关闭联网研究后仍可读取历史和使用保存的规则包或离线规则筛选', async t => {
  const store = new LegalStore(':memory:');
  t.after(() => store.close());
  const previous = createLegalService({
    store, researchMode: 'live',
    provider: async () => ({ draft: { rules: [], coverage: [] }, evidence: [] }),
  });
  const created = previous.start(input(), 'previous-research');
  const saved = await previous.wait(created.researchId);
  const service = createLegalService({
    store, researchMode: 'offline',
    provider: () => assert.fail('关闭联网研究后不能调用提供者'),
  });
  const fetch = createLegalFetch({ service });
  const denied = await responseBody(await fetch(request('research', input(), 'previous-research')), 503);
  assert.equal(denied.code, 'LEGAL_RESEARCH_DISABLED');
  const history = await responseBody(await fetch(new Request('http://127.0.0.1' + created.links.self)), 200);
  assert.equal(history.ruleVersion, saved.ruleVersion);
  const cancelled = await responseBody(await fetch(request('research/' + created.researchId + '/cancel', {})), 202);
  assert.equal(cancelled.completedAt, saved.completedAt);
  const pack = await responseBody(await fetch(new Request('http://127.0.0.1/api/v1/compliance/rule-packs/' + saved.ruleVersion)), 200);
  assert.equal(pack.pack.version, saved.ruleVersion);
  const historicalScreen = await responseBody(await fetch(request('screen', {
    market: 'GB', ruleVersion: pack.pack.version,
    products: [{ productId: 'shirt', title: '棉T恤', category: input().productScope.category }],
  })), 200);
  assert.equal(historicalScreen.metadata.mode, 'online');
  assert.equal(historicalScreen.results[0].status, 'needs_review');
  const screened = await responseBody(await fetch(request('screen', {
    market: 'US', products: [
      { productId: 'banned', title: '原木烧烤炭', attributeSource: 'simulation',
        attributes: { 商品类型: '木炭', 原料: '非竹木材', 工艺: '直接烧制' } },
      { productId: 'unknown', title: '烧烤炭', attributeSource: 'simulation' },
      { productId: 'retained', title: '普通成人棉质平角内裤', attributeSource: 'simulation' },
    ],
  })), 200);
  assert.equal(screened.metadata.mode, 'offline');
  assert.deepEqual(screened.counts, { total: 3, excluded: 1, needs_review: 1, not_flagged: 1 });
  assert.equal(store.db.prepare('SELECT count(*) AS count FROM legal_jobs').get().count, 1);
});

test('研究HTTP返回任务ID，同键并发只调用一次，缺覆盖包进入待核',async()=>{
  const store=new LegalStore(':memory:');let calls=0;
  const service=createLegalService({store,researchMode:'live',provider:async()=>{calls++;return {draft:{rules:[],coverage:[]},evidence:[],status:'needs_review'};}});
  const fetch=createLegalFetch({service});
  try {
    const first=await responseBody(await fetch(request('research',input(),'key')),202);
    const again=await responseBody(await fetch(request('research',input(),'key')),202);
    assert.equal(first.researchId,again.researchId);
    await service.wait(first.researchId);
    assert.equal(calls,1);
    const saved=await responseBody(await fetch(new Request('http://127.0.0.1/api/v1/compliance/research/'+first.researchId)),200);
    assert.equal(saved.status,'needs_review');assert.match(saved.ruleVersion,/^online-/);
    const screened=await responseBody(await fetch(request('screen',{market:'GB',ruleVersion:saved.ruleVersion,products:[{productId:'shirt',title:'棉T恤',category:input().productScope.category}]})),200);
    assert.equal(screened.results[0].status,'needs_review');
    await responseBody(await fetch(request('research',{...input(),market:'CA'},'key')),409);
  } finally {store.close();}
});

test('取消保留已取得正文，忽略迟到回调，不把未完成研究当空规则放行',async()=>{
  const store=new LegalStore(':memory:');let late;
  const service=createLegalService({store,researchMode:'live',provider:async(_input,{onEvidence,signal})=>{
    await onEvidence({id:'source',text:'已取得正文',url:'https://www.gov.uk/example',status:'readable',official:false});
    await new Promise(resolve=>{late=resolve;signal.addEventListener('abort',resolve,{once:true});});
    return {draft:{rules:[],coverage:[]},evidence:[],status:'needs_review'};
  }});
  try {
    const job=service.start(input(),'cancel');
    await new Promise(resolve=>setImmediate(resolve));
    service.cancel(job.researchId);
    await service.wait(job.researchId);
    const saved=service.get(job.researchId);
    assert.equal(saved.status,'cancelled');assert.equal(saved.evidence.length,1);assert.equal(saved.evidence[0].text,'已取得正文');
    late?.();
  } finally {store.close();}
});

test('提供者忽略signal仍按截止终止，阶段可回读',async()=>{
  const store=new LegalStore(':memory:');
  const service=createLegalService({store,researchMode:'live',timeoutMs:20,provider:async(_input,{onStage})=>{
    await onStage({stage:'search',status:'running'});return new Promise(()=>{});
  }});
  try {const job=service.start(input(),'deadline');await service.wait(job.researchId);const saved=service.get(job.researchId);assert.equal(saved.status,'timeout');assert.equal(saved.stages.length,1);}
  finally{store.close();}
});

test('排队任务取消立即成为终态且不占用检索调用',async()=>{
  const store=new LegalStore(':memory:');let calls=0;
  const service=createLegalService({store,researchMode:'live',maxConcurrent:1,timeoutMs:1000,provider:async(_input,{signal})=>{
    calls++;await new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true}));return {draft:{rules:[],coverage:[]},evidence:[]};
  }});
  try {
    const first=service.start(input(),'busy');await new Promise(resolve=>setImmediate(resolve));
    const queued=service.start({...input(),market:'CA'},'queued');
    const cancelled=service.cancel(queued.researchId);
    assert.equal(cancelled.status,'cancelled');assert.equal(calls,1);
    service.cancel(first.researchId);await service.wait(first.researchId);await service.wait(queued.researchId);
  } finally {store.close();}
});

test('新国家无版本为待核，请求不接受客户端规则、未来日期或跨源写入',async()=>{
  const store=new LegalStore(':memory:');const service=createLegalService({store,researchMode:'live',provider:async()=>({draft:{rules:[],coverage:[]},evidence:[]})});const fetch=createLegalFetch({service});
  try{
    const result=await responseBody(await fetch(request('screen',{market:'CA',products:[{productId:'p',title:'商品'}]})),200);
    assert.equal(result.results[0].status,'needs_review');
    for(const value of [{...input(),market:'ZZ'},{...input(),asOf:'2099-01-01'},{...input(),rules:[]},{...input(),refresh:true}]) await responseBody(await fetch(request('research',value)),400);
    const cross=request('research',input());cross.headers.set('Origin','https://other.example');await responseBody(await fetch(cross),403);
    await responseBody(await fetch(new Request('http://127.0.0.1/api/v1/compliance/research',{method:'POST',body:'x'.repeat(65537)})),413);
  }finally{store.close();}
});
