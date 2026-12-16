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

test('本机密钥仅供同源直连，检查配置不发请求，禁用时不回显密钥', async t=>{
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

test('评审环境只有同源 HTTPS 和单独配置的演示密钥可发起实时搜索',async t=>{
  const network=t.mock.method(globalThis,'fetch',async(url,{headers})=>{
    assert.equal(headers['x-api-key'],'demo-test-key');
    return page([row]);
  });
  const hosted=createSite('');
  function fromSite(base,from){
    const headers={'Content-Type':'application/json'};
    if(from)headers.origin=from;
    return new Request(base+'/api/creators/discover',{method:'POST',headers,body:JSON.stringify(search)});
  }
  const host='https://showcase.example',env={...config,SOCIALCRAWL_DEMO_API_KEY:'demo-test-key'};
  assert.equal((await hosted.fetch(fromSite(host,host),config)).status,503);
  assert.equal((await hosted.fetch(fromSite(host,null),env)).status,503);
  assert.equal((await hosted.fetch(fromSite(host,origin),env)).status,403);
  assert.equal((await hosted.fetch(fromSite(origin,origin),env)).status,503);
  assert.equal(network.mock.callCount(),0);
  const response=await hosted.fetch(fromSite(host,host),env);
  assert.equal(response.status,200);
  assert.equal(network.mock.callCount(),1);
  assert.ok(!(await response.text()).includes('demo-test-key'));
});

test('只接受查询词与两位市场代码，拒绝混入配置检查、额外参数和超量查询', async t=>{
  const network=t.mock.method(globalThis,'fetch',()=>{throw Error('不应联网')});
  for (const input of ['{',null,{}, {...search,market:'USA'}, {...search,market:['US']},
    {...search,check:true}, {...search,limit:120}, {...search,apiKey:'x'}, {...search,keywords:['sc_'+'x'.repeat(43)]},
    ...[[],['a','b','c','d','e','f'],[null],[' '],['x'.repeat(121)],['x\ny'],'not an array'].map(keywords=>({...search,keywords}))]) {
    const response=await local.fetch(post(input),config);
    assert.equal(response.status,400);
    assert.equal((await response.json()).code,'SOCIALCRAWL_INVALID_INPUT');
  }
  assert.equal(network.mock.callCount(),0);
});

test('去重后前两词按赞数、后续按相关度，每词只取一页近月数据并按实际消耗汇总',async t=>{
  const network=t.mock.method(globalThis,'fetch',async raw=>{
    const keyword=new URL(raw).searchParams.get('query');
    return keyword==='洗漱包' ? page([],0) : page([row]);
  });
  const response=await local.fetch(post({...search,keywords:[' travel  toiletry bag ','Travel Toiletry Bag','洗漱包','dopp kit','packing bag']}),config);
  assert.equal(response.status,200);
  const result=await response.json();
  assert.equal(result.successCount,4);
  assert.equal(result.credits,3);
  assert.deepEqual(result.items.map(item=>item.handle),['@alice']);
  assert.deepEqual(result.stats,{matched:1,brand:0,followers:0,activity:0,qualified:1});
  assert.equal(network.mock.callCount(),4);
  for(const [i,call] of network.mock.calls.entries()){
    const [raw,options]=call.arguments;
    const url=new URL(raw),headers=new Headers(options.headers);
    assert.equal(url.origin+url.pathname,'https://www.socialcrawl.dev/v1/tiktok/search');
    assert.deepEqual(Object.fromEntries(url.searchParams),{
      query:['travel toiletry bag','洗漱包','dopp kit','packing bag'][i],
      date_posted:'this-month',sort_by:i<2?'most-liked':'relevance',region:'US',
    });
    assert.equal(options.redirect,'error');
    assert.equal(headers.get('x-api-key'),config.SOCIALCRAWL_API_KEY);
    assert.equal(headers.get('cache-control'),'no-cache');
    assert.ok(options.signal instanceof AbortSignal);
  }
});

test('五个关键词返回的同一批作者只统计一次，仅公开通过筛选的候选和各项人数',async t=>{
  function author(name,id,followers,views,likes) {
    return {post:{...row.post,id,url:'https://www.tiktok.com/@'+name+'/video/'+id,
      author:{username:name,display_name:name==='brand'?'Brand Official Store':name},
      ext:{region:'US',author_id:id,author_followers:followers},engagement:{views,likes}}};
  }
  const rows=[
    author('brand','100',2000,2000,120),
    author('small','101',999,2000,120), author('large','102',500001,2000,120),
    author('fewviews','103',2000,499,10), author('fewlikes','104',2000,500,9),
    author('lowrate','105',2000,1001,10),
    author('alice','106',1000,500,10), author('bob','107',500000,1000,10),
  ];
  let active=0,peak=0;
  const network=t.mock.method(globalThis,'fetch',async()=>{
    peak=Math.max(peak,++active);
    await new Promise(resolve=>setImmediate(resolve));
    active--;
    return page(rows);
  });
  const keywords=[...search.keywords,'dopp kit','travel packing','trips','hanging toiletry bag'];
  const result=await (await local.fetch(post({...search,keywords}),config)).json();
  assert.equal(network.mock.callCount(),5);
  assert.equal(peak,2);
  assert.deepEqual(network.mock.calls.map(c=>new URL(c.arguments[0]).searchParams.get('query')),keywords);
  assert.deepEqual(Object.keys(result).sort(),['credits','items','stats','successCount']);
  assert.equal(result.successCount,5);
  assert.equal(result.credits,5);
  assert.deepEqual(result.stats,{matched:8,brand:1,followers:2,activity:3,qualified:2});
  assert.deepEqual(result.items.map(item=>item.handle).sort(),['@alice','@bob']);
  assert.doesNotMatch(JSON.stringify(result),/@(?:brand|small|large|fewviews|fewlikes|lowrate)/);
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

test('单词超过 18 秒仅中止该词，不重试，后续关键词仍可进入队列',async t=>{
  const deadlines=[];
  const timer=t.mock.method(AbortSignal,'timeout',()=>{
    const limit=new AbortController();
    deadlines.push(limit);
    return limit.signal;
  });
  const network=t.mock.method(globalThis,'fetch',async (url,{signal})=>{
    if(new URL(url).searchParams.get('query')==='slow') {
      return new Promise((_,reject)=>{
        signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
        setImmediate(()=>deadlines[1].abort());
      });
    }
    return page([row]);
  });
  const response=await local.fetch(post({...search,keywords:['slow','travel toiletry bag','pack my bag']}),config);
  assert.equal(response.status,200);
  const data=await response.json();
  assert.equal(data.items[0].handle,'@alice');
  assert.equal(data.successCount,2);
  assert.equal(data.credits,null);
  assert.deepEqual(timer.mock.calls.map(c=>c.arguments[0]),[50000,18000,18000,18000]);
  assert.equal(network.mock.callCount(),3);
});

test('总时限 50 秒到期后中止所有在途请求，停止排队并保留已完成的检索',async t=>{
  const deadline = new AbortController();
  t.mock.method(AbortSignal,'timeout',ms=>ms===50000?deadline.signal:new AbortController().signal);
  const network=t.mock.method(globalThis,'fetch',async (url,{signal})=>{
    if(new URL(url).searchParams.get('query')===search.keywords[0])return page([row]);
    return new Promise((_,reject)=>{
      signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
      setImmediate(()=>deadline.abort());
    });
  });
  const keywords=[...search.keywords,'slow','slow again','queued','last'];
  const data=await (await local.fetch(post({...search,keywords}),config)).json();
  assert.equal(data.successCount,1);
  assert.equal(data.items[0].handle,'@alice');
  assert.equal(data.credits,null);
  assert.equal(network.mock.callCount(),3);
  assert.ok(network.mock.calls.slice(1).every(call=>call.arguments[1].signal.aborted));
});

test('授权、余额或限流失败时不再取新词，仍等已发出的另一笔查询',async t=>{
  for (const status of [401,402,403,429]) {
    const network=t.mock.method(globalThis,'fetch',async raw=>{
      if (new URL(raw).searchParams.get('query')==='fail') return Response.json({credits_used:0},{status});
      await new Promise(resolve=>setImmediate(resolve));
      return page([row]);
    });
    const keywords=['fail',...search.keywords,'queued','extra'];
    const data=await (await local.fetch(post({...search,keywords}),config)).json();
    assert.equal(network.mock.callCount(),2);
    assert.equal(data.successCount,1);
    assert.equal(data.credits,1);
    assert.equal(data.items[0].handle,'@alice');
    network.mock.restore();
  }
});

test('跨标签页共用两个并发名额，排队时取消的请求不发往上游',async t=>{
  const first=['travel toiletry bag','pack my bag'];
  let active=0,peak=0;
  const ready=Promise.withResolvers(),resume=Promise.withResolvers();
  const network=t.mock.method(globalThis,'fetch',async raw=>{
    peak=Math.max(peak,++active);
    if (active===2) ready.resolve();
    if (first.includes(new URL(raw).searchParams.get('query'))) await resume.promise;
    await new Promise(resolve=>setImmediate(resolve));
    active--;
    return page([row]);
  });
  const running=local.fetch(post({...search,keywords:first}),config);
  await ready.promise;
  const second=local.fetch(post({...search,keywords:['trip','holiday']}),config);
  const controller=new AbortController();
  const waiting=local.fetch(post({...search,keywords:['cancel']},{},controller.signal),config);
  await new Promise(resolve=>setImmediate(resolve));
  controller.abort();
  assert.equal((await waiting).status,504);
  resume.resolve();
  const results=await Promise.all([running,second]);
  assert.ok(results.every(response=>response.status===200));
  assert.equal(peak,2);
  assert.deepEqual(network.mock.calls.map(c=>new URL(c.arguments[0]).searchParams.get('query')),[...first,'trip','holiday']);
});
