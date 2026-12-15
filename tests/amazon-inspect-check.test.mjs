import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readListing} from '../studio/amazon-inspection/check.js';

const asin='B0CHILD001', parentAsin='B0PARENT01';
const url='https://www.amazon.com/dp/'+asin;
const page={url,market:'amazon.com',asin,title:'Backpack',source:'public',parentAsin,familyAsin:parentAsin,
  children:[{asin}],complete:false};
const read=(input,changes={})=>readListing(input,{request:async()=>Response.json({...page,...changes})});

test('仅发送规范商品链接，忽略跟踪参数和任何原有对照记录',async()=>{
  const calls=[];
  const request=async (target,init)=>{
    calls.push([target,init.method,JSON.parse(init.body)]);
    return Response.json(page);
  };
  const {listing}=await readListing(url+'?ref=private#details',{request});
  assert.equal(listing.asin,asin);
  assert.deepEqual(calls,[['/api/monitor/amazon-inspect','POST',{url}]]);
});

test('可直接输入其他商品链接或亚马逊短链，父页跳转默认子件也能识别',async()=>{
  const short=await read('https://a.co/d/abcdefgh');
  assert.equal(short.listing.asin,asin);
  assert.equal(short.redirected,false);
  assert.equal((await read(url.replace(asin,parentAsin))).redirected,false);
  assert.equal((await read(url.replace(asin,'B0OTHER001'))).redirected,true);
  const uk=url.replace('.com','.co.uk');
  assert.equal((await read(uk,{market:'amazon.co.uk',url:uk})).listing.market,'amazon.co.uk');
  await assert.rejects(read(uk),{code:'MARKET_CHANGED'});
});

test('提交前验证地址，拒绝缺失标题、无效来源与 ASIN 不符的响应',async()=>{
  let called=false;
  for(const raw of ['', 'http://amazon.com/dp/'+asin, 'https://amazon.com.example/dp/'+asin]){
    await assert.rejects(readListing(raw,{request:()=>{called=true;}}),{code:'INVALID_AMAZON_URL'});
  }
  assert.equal(called,false);
  for(const value of [{title:'  '},{title:null},{url:'https://example.com/'},{asin:'B0OTHER001'},
    {market:'amazon.co.uk'},{asin:null},{url:'https://a.co/d/abcdef'}]){
    await assert.rejects(read(url,value),{code:'NO_PRODUCT'});
  }
});

test('保留错误原因和取消状态，不使用历史结果覆盖失败',async()=>{
  const withRequest=request=>readListing(url,{request});
  for (const code of ['AMAZON_LIMIT','NO_PRODUCT','AMAZON_BLOCKED','AMAZON_TIMEOUT']) {
    await assert.rejects(withRequest(()=>Response.json({code},{status:429})),{code});
  }
  await assert.rejects(readListing(url,{signal:AbortSignal.abort()}),{name:'AbortError'});
  await assert.rejects(withRequest(()=>{throw Error('网络故障');}),{code:'AMAZON_UNAVAILABLE'});
  await assert.rejects(withRequest(()=>new Response('bad response',{status:503})),{code:'AMAZON_UNAVAILABLE'});
});
