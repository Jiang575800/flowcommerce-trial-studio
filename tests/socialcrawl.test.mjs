import test from 'node:test';
import assert from 'node:assert/strict';
import {createSite} from '../routes.js';

const origin = 'http://127.0.0.1:43220';
const endpoint = origin + '/api/creators/discover';
const local = createSite('', {localCreatorShop:true});
const config = {SOCIALCRAWL_API_KEY:'test-only-socialcrawl-key'};
const search = {keywords:['travel toiletry bag'], market:'US'};
function post(input,headers={},signal) {
  return new Request(endpoint, {
    method:'POST', headers:{origin,'content-type':'application/json',...headers}, signal,
    body:typeof input==='string' ? input : JSON.stringify(input),
  });
}
const page = (items=[],credits_used=1) => Response.json({success:true,data:{items},credits_used});
const row = {post:{
  id:'7300000000000000001',url:'https://www.tiktok.com/@alice/video/7300000000000000001',
  author:{username:'alice',display_name:'Alice'}, engagement:{views:2000,likes:120},
  published_at:new Date().toISOString(), ext:{author_id:'1234',author_followers:2000,region:'US'},
  content:{text:'travel toiletry bag'},
}};

test('仅本机同源直连可用，检查配置不发请求，禁用时不回显密钥', async t=>{
  const network=t.mock.method(globalThis,'fetch',()=>{throw Error('不应联网')});
  for (const [site,env,headers,configured] of [
    [local,config,{},true], [local,{SOCIALCRAWL_API_KEY:' '},{},false],
    [createSite(''),config,{},false], [local,config,{'x-forwarded-for':'192.0.2.1'},false],
    [local,config,{host:'example.org'},false],
  ]) {
    const check = await site.fetch(post({check:true},headers),env);
    assert.equal(check.headers.get('cache-control'),'no-store');
    assert.deepEqual(await check.json(),{configured});
    if (!configured) {
      const result = await site.fetch(post(search,headers),env);
      assert.equal(result.status,503);
      assert.equal((await result.json()).code,'SOCIALCRAWL_NOT_CONFIGURED');
    }
  }
  assert.equal((await local.fetch(new Request(endpoint),config)).status,405);
  assert.equal((await local.fetch(post(search,{origin:'https://other.example'}),config)).status,403);
  assert.equal((await local.fetch(post(search,{'sec-fetch-site':'cross-site'}),config)).status,403);
  assert.equal((await local.fetch(post(search,{'content-type':'text/plain'}),config)).status,415);
  assert.equal(network.mock.callCount(),0);
});

test('只接受查询词与两位市场代码，拒绝混入配置检查、额外参数和超量查询', async t=>{
  const network=t.mock.method(globalThis,'fetch',()=>{throw Error('不应联网')});
  for (const input of ['{',null,{}, {...search,market:'USA'}, {...search,market:['US']},
    {...search,check:true}, {...search,limit:120}, {...search,apiKey:'x'}, {...search,keywords:['sc_'+'x'.repeat(43)]},
    ...[[],['a','b','c','d'],[null],[' '],['x'.repeat(121)],['x\ny'],'not an array'].map(keywords=>({...search,keywords}))]) {
    const response=await local.fetch(post(input),config);
    assert.equal(response.status,400);
    assert.equal((await response.json()).code,'SOCIALCRAWL_INVALID_INPUT');
  }
  assert.equal(network.mock.callCount(),0);
});

test('多语种关键词去重后并发，每词只取一页近月数据，交给达人排序并按实际消耗汇总',async t=>{
  const network=t.mock.method(globalThis,'fetch',async raw=>{
    const keyword=new URL(raw).searchParams.get('query');
    return keyword==='洗漱包' ? page([],0) : page([row]);
  });
  const response=await local.fetch(post({...search,keywords:[' travel  toiletry bag ','Travel Toiletry Bag','洗漱包']}),config);
  assert.equal(response.status,200);
  const result=await response.json();
  assert.equal(result.successCount,2);
  assert.equal(result.credits,1);
  assert.deepEqual(result.items.map(item=>item.handle),['@alice']);
  assert.equal(network.mock.callCount(),2);
  for(const [i,call] of network.mock.calls.entries()){
    const [raw,options]=call.arguments;
    const url=new URL(raw),headers=new Headers(options.headers);
    assert.equal(url.origin+url.pathname,'https://www.socialcrawl.dev/v1/tiktok/search');
    assert.deepEqual(Object.fromEntries(url.searchParams),{
      query:['travel toiletry bag','洗漱包'][i],date_posted:'this-month',sort_by:'relevance',region:'US',
    });
    assert.equal(options.redirect,'error');
    assert.equal(headers.get('x-api-key'),config.SOCIALCRAWL_API_KEY);
    assert.equal(headers.get('cache-control'),'no-cache');
    assert.ok(options.signal instanceof AbortSignal);
  }
});

test('部分失败时保留有效结果，核算错误响应中的扣费，无法确认总额时返回未知',async t=>{
  for (const [failure,credits] of [
    [()=>Response.json({error:{type:'UPSTREAM_ERROR'},credits_used:1},{status:502}),2],
    [()=>{throw Error('network')},null],
  ]) {
    const network=t.mock.method(globalThis,'fetch',async raw=>new URL(raw).searchParams.get('query')==='fail'?failure():page([row]));
    const response=await local.fetch(post({...search,keywords:['fail',...search.keywords]}),config);
    assert.equal(response.status,200);
    const result=await response.json();
    assert.equal(result.successCount,1);
    assert.equal(result.credits,credits);
    assert.equal(result.items[0].handle,'@alice');
    assert.equal(network.mock.callCount(),2);
    network.mock.restore();
  }
});

test('区分无结果、鉴权、积分、限流、超时、异常及中止，禁止重试和透传原始错误',async t=>{
  const empty=()=>Response.json({error:{type:'RESOURCE_NOT_FOUND'},credits_used:0},{status:404});
  const fail=status=>()=>new Response('sensitive text '+config.SOCIALCRAWL_API_KEY,{status});
  for (const [upstream,status,code] of [
    [empty,200], [()=>page(),200],
    [fail(401),401,'UNAUTHORIZED'], [fail(403),403,'UNAUTHORIZED'],
    [fail(402),402,'NO_CREDITS'], [fail(429),429,'RATE_LIMITED'], [fail(504),504,'TIMEOUT'],
    [fail(502),502,'UPSTREAM_ERROR'], [fail(404),502,'UPSTREAM_ERROR'],
    [()=>Response.json({success:true,data:{}}),502,'UPSTREAM_ERROR'],
    [()=>{throw Error('sensitive text')},502,'UPSTREAM_ERROR'],
  ]) {
    const network=t.mock.method(globalThis,'fetch',upstream);
    const response=await local.fetch(post(search),config);
    const result=await response.json();
    assert.equal(response.status,status);
    if(code) assert.equal(result.code,'SOCIALCRAWL_'+code);
    else { assert.deepEqual(result.items,[]); assert.equal(result.successCount,1); }
    assert.doesNotMatch(JSON.stringify(result),/sensitive text|test-only-socialcrawl-key/);
    assert.equal(network.mock.callCount(),1);
    network.mock.restore();
  }
  const network=t.mock.method(globalThis,'fetch',()=>{throw Error('不应联网')});
  const aborted=await local.fetch(post(search,{},AbortSignal.abort()),config);
  assert.equal((await aborted.json()).code,'SOCIALCRAWL_TIMEOUT');
  assert.equal(network.mock.callCount(),0);
});

test('三个关键词共用时限，超时时已完成的关键词可用，不自动重试',async t=>{
  const limit = new AbortController();
  const timer=t.mock.method(AbortSignal,'timeout',()=>limit.signal);
  const network=t.mock.method(globalThis,'fetch',async (url,{signal})=>{
    if(new URL(url).searchParams.get('query')==='slow') {
      return new Promise((_,reject)=>{
        signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
        setImmediate(()=>limit.abort());
      });
    }
    return page([row]);
  });
  const response=await local.fetch(post({...search,keywords:['travel toiletry bag','slow','pack my bag']}),config);
  assert.equal(response.status,200);
  const data=await response.json();
  assert.equal(data.items[0].handle,'@alice');
  assert.equal(data.successCount,2);
  assert.equal(data.credits,null);
  assert.equal(timer.mock.calls[0].arguments[0],21000);
  assert.equal(network.mock.callCount(),3);
});
