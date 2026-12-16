import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {createSite} from '../routes.js';

const origin = 'http://127.0.0.1:43220';
const config = {
  TIKTOK_SHOP_APP_KEY:'test-app', TIKTOK_SHOP_APP_SECRET:'test-secret',
  TIKTOK_SHOP_ACCESS_TOKEN:'test-token', TIKTOK_SHOP_CIPHER:'test-shop',
};
const local = createSite('', {localCreatorShop:true});
function post(input, route='search', headers={}) {
  return new Request(origin+'/api/creators/'+route, {
    method:'POST', headers:{origin, 'Content-Type':'application/json', ...headers},
    body:typeof input==='string'?input:JSON.stringify(input),
  });
}

test('达人接口只接收同源 JSON，公开服务即使误配凭据也不查询店铺', async t => {
  const network = t.mock.method(globalThis, 'fetch', ()=>{throw Error('不应访问网络')});
  const query = {market:'US'};
  for (const path of ['search','profiles']) {
    assert.equal((await local.fetch(new Request(origin+'/api/creators/'+path),config)).status,405);
    assert.equal((await local.fetch(post(query,path,{origin:'https://other.example'}),config)).status,403);
    assert.equal((await local.fetch(post(query,path,{'sec-fetch-site':'cross-site'}),config)).status,403);
    assert.equal((await local.fetch(post(query,path,{'content-type':'text/plain'}),config)).status,415);
  }
  for (const response of [
    await createSite('').fetch(post(query),config),
    await local.fetch(post(query),{...config,TIKTOK_SHOP_ACCESS_TOKEN:''}),
    await local.fetch(post(query,'search',{'x-forwarded-for':'192.0.2.1'}),config)
  ]) {
    assert.equal(response.status,503);
    assert.equal((await response.json()).code,'CREATOR_NOT_CONFIGURED');
  }
  for (const input of ['{',null,{}, {market:'GB'}, {...query,keyword:[]}, {...query,keyword:'x'.repeat(121)},
    {...query,pageToken:'a'}, {...query,searchKey:'a'}, {...query,shop_cipher:'other'}]) {
    assert.equal((await local.fetch(post(input),config)).status,400);
  }
  assert.equal(network.mock.callCount(),0);
});

test('达人广场按原始 JSON 和未转义的分页参数签名，仅返回去重后的可用账号及公开展示字段', async t => {
  const next = {pageToken:'T/+A=',searchKey:'K/+A='};
  const response = {
    code:0,data:{next_page_token:next.pageToken, search_key:next.searchKey, creators:[
      {username:'alice',nickname:'Alice',selection_region:'US',follower_count:1200,avg_ec_video_view_count:0,gmv:{amount:'1000'}},
      {username:'ALICE',nickname:'重名账号'}, {username:'not a handle'},
      {username:'bob',follower_count:-1}, null,
    ]},
  };
  const network = t.mock.method(globalThis, 'fetch', async () => Response.json(response));
  const first = await local.fetch(post({market:'US'}),config);
  assert.equal(first.status,200);
  assert.equal(first.headers.get('Cache-Control'),'no-store');
  assert.deepEqual(await first.json(),{...next,items:[
    {handle:'@alice',name:'Alice',region:'US',followers:1200,avgViews:0},
    {handle:'@bob',name:'@bob',region:'',followers:null,avgViews:null},
  ]});
  assert.equal(network.mock.calls[0].arguments[1].body,'{}');
  assert.equal(new URL(network.mock.calls[0].arguments[0]).searchParams.has('page_token'),false);
  const second = await local.fetch(post({market:'US',keyword:'  Alice 李 ',...next}),config);
  assert.equal(second.status,200);
  const [raw,options] = network.mock.calls[1].arguments;
  const endpoint = new URL(raw);
  assert.equal(endpoint.origin,'https://open-api.tiktokglobalshop.com');
  assert.equal(endpoint.pathname,'/affiliate_seller/202608/marketplace_creators/search');
  assert.equal(options.redirect,'error');
  assert.equal(options.method,'POST');
  assert.equal(new Headers(options.headers).get('x-tts-access-token'),'test-token');
  assert.ok(!endpoint.href.includes('test-token')&&!endpoint.href.includes('test-secret'));
  const params = Object.fromEntries(endpoint.searchParams);
  assert.match(params.timestamp,/^\d{10}$/);
  assert.deepEqual(JSON.parse(options.body),{keyword:'Alice 李',search_key:next.searchKey});
  const message = 'test-secret'+endpoint.pathname+'app_keytest-apppage_size12page_tokenT/+A=shop_ciphertest-shoptimestamp'+params.timestamp+options.body+'test-secret';
  assert.equal(params.sign,createHmac('sha256','test-secret').update(message).digest('hex'));
  assert.equal(params.page_token,next.pageToken);
});

test('达人广场区分空结果、授权、限流及上游异常，不回显上游错误或店铺凭据', async t => {
  const message = 'test-secret test-token';
  for (const [upstream,status,code] of [
    [()=>Response.json({code:0,data:{creators:[]}}),200],
    [()=>Response.json({code:45101004,message}),429,'CREATOR_RATE_LIMITED'],
    [()=>new Response(message,{status:403}),403,'CREATOR_UNAUTHORIZED'],
    [()=>Response.json({code:105002,message}),403,'CREATOR_UNAUTHORIZED'],
    [()=>Response.json({code:105005,message}),403,'CREATOR_UNAUTHORIZED'],
    [()=>Response.json({code:0,data:{creators:[{}]}}),502,'CREATOR_UPSTREAM_ERROR'],
    [()=>Response.json({code:36009003,message}),502,'CREATOR_UPSTREAM_ERROR'],
    [()=>{throw Error(message)},502,'CREATOR_UPSTREAM_ERROR'],
  ]) {
    const network = t.mock.method(globalThis,'fetch',upstream);
    const result = await local.fetch(post({market:'US'}),config);
    assert.equal(result.status,status);
    const data = await result.json();
    if (status===200) assert.deepEqual(data,{items:[]});
    else assert.equal(data.code,code);
    assert.doesNotMatch(JSON.stringify(data),/test-secret|test-token/);
    network.mock.restore();
  }
});
