import assert from 'node:assert/strict';
import {test} from 'node:test';
import {parseAmazonHtml,parseAmazonUrl} from '../studio/amazon-inspection/parse.js';
import {amazonInspect} from '../server/amazon-inspect.mjs';

const endpoint='https://example.org/api/monitor/amazon-inspect';
const asin='B0TEST1234', parent='B0PARENT01', sibling='B0TEST1235', third='B0TEST1236';
const market='amazon.com', url='https://www.amazon.com/dp/'+asin;
const html='<link rel="canonical" href="'+url+'"><input value="'+asin+'" id="ASIN">'+
  '<a id="bylineInfo">Visit the Sample Store</a><span class="headline" id="productTitle">旅行 &amp; <span>收纳</span></span>'+
  '<div id="feature-bullets"><ul><li><span>可水洗</span></li><li>双层&#x20;设计</li></ul></div>'+
  '<div id="productDescription"><p>轻便</p><script>throw Error("不该执行")</script><p>耐磨</p></div>'+
  '<script>{"parentAsin":"'+parent+'","dimensionValuesDisplayData":{"'+asin+'":["红","S"],"'+sibling+'":["蓝","M"]}}</script>';
const request=(body,options={})=>new Request(endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),...options});
const page=body=>new Response(body,{headers:{'content-type':'text/html; charset=UTF-8'}});
const credentials={AMAZON_SP_API_ACCESS_TOKEN:'test-only-token'};
const marketplaceId='ATVPDKIKX0DER';
const item=(id, relations, scope=marketplaceId)=>Response.json({
  asin:id,summaries:[{marketplaceId,itemName:'商品 '+id,brand:'品牌',color:'红',size:'S'}],
  attributes:{bullet_point:[{value:'A',marketplace_id:marketplaceId},{value:'B',marketplace_id:'A1VC38T7YXB528'}],product_description:[{value:'<p>详情</p>'}]},
  relationships:relations ? [{marketplaceId:scope,relationships:relations}] : undefined
});
const family=(ids=[asin,sibling])=>[{type:'VARIATION',childAsins:ids}];
const child=(ids=[parent])=>[{type:'VARIATION',parentAsins:ids}];

test('商品链接规范化，支持站点、商品名、移动网页和常用官方短链，丢弃参数与片段',()=>{
  for(const link of ['https://amazon.com/gp/product/b0test1234/ref=abc?tag=user#section',
    'https://www.amazon.com/商品/dp/B0TEST1234/?tag=user','https://m.amazon.com/gp/aw/d/'+asin,'https://www.amazon.com/clp/'+asin]){
    assert.deepEqual(parseAmazonUrl(link),{market,asin,url,short:false});
  }
  assert.equal(parseAmazonUrl('https://www.amazon.co.jp/dp/'+asin).market,'amazon.co.jp');
  for(const link of ['https://amzn.to/exAmple','https://a.co/d/test123','https://amzn.eu/d/example']) {
    assert.deepEqual(parseAmazonUrl(link+'?ref=xx'),{market:null,asin:null,short:true,url:link});
  }
});

test('拒绝任意主机、用户名、端口、非商品路径、畸形编号，以及无效请求',async t=>{
  const network=t.mock.method(globalThis,'fetch',()=>{throw Error('不应发送请求');});
  for(const link of ['http://www.amazon.com/dp/'+asin, 'https://amazon.com.evil.example/dp/'+asin,
    'https://evil.amazon.com/dp/'+asin,'https://www.amazon.com@evil.example/dp/'+asin,
    'https://u:p@amazon.com/dp/'+asin, 'https://www.amazon.com:444/dp/'+asin,'https://amazon.com:443/dp/'+asin,
    'https://127.0.0.1/dp/'+asin,'https://%61mazon.com/dp/'+asin,'https://amazon.com/s?k='+asin,
    'https://a.co/d/other/'+asin,url+'1','file:///tmp/page.html',url+'\n#test']){
    assert.equal((await amazonInspect(request({url:link}))).status,400);
  }
  assert.equal((await amazonInspect(new Request(endpoint))).status,405);
  assert.equal((await amazonInspect(request({url},{headers:{'content-type':'text/plain'}}))).status,415);
  assert.equal((await amazonInspect(request({url},{headers:{'content-type':'application/json','sec-fetch-site':'cross-site'}}))).status,403);
  assert.equal((await amazonInspect(request({url},{body:'{'}))).status,400);
  assert.equal((await amazonInspect(request({url,baselineAsins:[sibling]}))).status,400);
  assert.equal((await amazonInspect(request({url,baselineParentAsin:parent}))).status,400);
  assert.equal((await amazonInspect(request({url,data:'x'.repeat(8200)}))).status,413);
  assert.equal(network.mock.callCount(),0);
});

test('公开商品页只读解析可见文字和变体，缺少父体时保留未知，冲突时拒绝猜测',()=>{
  const result=parseAmazonHtml(html);
  assert.deepEqual([result.title,result.description,result.brand],['旅行 & 收纳','轻便 耐磨','Sample']);
  assert.deepEqual(result.bullets,['可水洗','双层 设计']);
  assert.deepEqual(result.children,[{asin,label:'红 / S'},{asin:sibling,label:'蓝 / M'}]);
  assert.equal(result.label,'红 / S');
  assert.equal(result.parentAsin,parent);
  assert.equal(result.familyAsin,parent);
  const root=parseAmazonHtml(html.replaceAll(asin,parent));
  assert.equal(root.familyAsin,parent);
  assert.equal(root.parentAsin,null);
  assert.deepEqual(root.children,[{asin:sibling,label:'蓝 / M'}]);
  assert.equal(result.complete,false);
  assert.equal(result.source,'public');
  const conflicting=parseAmazonHtml(html+'<script>{"parentASIN":"'+third+'"}</script>');
  assert.equal(conflicting.parentAsin,null);
  assert.equal(conflicting.relationshipConflict,true);
  assert.deepEqual(conflicting.children,[]);
  const hidden=parseAmazonHtml('<input id="parentASIN" value="'+parent+'"><input name="parent_asin" value="'+third+'">'+html);
  assert.equal(hidden.relationshipConflict,true);
  assert.equal(hidden.familyAsin,null);
  const plain=parseAmazonHtml('<meta property="og:url" content="'+url+'"><meta property="og:title" content="商品">');
  assert.equal(plain.parentAsin,null);
  assert.deepEqual(plain.children,[]);
  assert.equal(plain.complete,false);
  assert.throws(()=>parseAmazonHtml('<title>Robot Check</title>'+html),{code:'AMAZON_BLOCKED'});
  assert.throws(()=>parseAmazonHtml('<title>Oops</title>',url),{code:'NO_PRODUCT'});
  assert.throws(()=>parseAmazonHtml(html,url.replace('amazon.com','amazon.co.jp')),{code:'MARKET_CHANGED'});
  assert.throws(()=>parseAmazonHtml('<script>'.repeat(5000)+html,url),{code:'NO_PRODUCT'});
});

test('另一种规格索引、结构化商品描述、实际选中 ASIN',()=>{
  const result=parseAmazonHtml('<input id="ASIN" value="'+sibling+'">'+
    '<script type="application/ld+json">{"@type":"Product","name":"收纳包","description":"说明","brand":{"name":"牌子"}}</script>'+
    '<script>{"asinVariationValues":{"'+sibling+'":{"color_name":"1"}},"variationValues":{"color_name":["红色","蓝色"]}}</script>',url);
  assert.deepEqual([result.asin,result.title,result.brand,result.description],[sibling,'收纳包','牌子','说明']);
  assert.equal(result.url,'https://www.amazon.com/dp/'+sibling);
  assert.deepEqual(result.children,[{asin:sibling,label:'蓝色'}]);
});

test('公开页面上的当前子件保留在列表中，规格标签可从选择器补充，推荐商品不会串入',()=>{
  const base='<span id="productTitle">收纳包</span><script>{"parentAsin":"'+parent+'","currentAsin":"'+sibling+'"}</script>';
  const page=parseAmazonHtml(base,url);
  assert.equal(page.asin,sibling);
  assert.equal(page.familyAsin,parent);
  assert.deepEqual(page.children,[{asin:sibling,label:''}]);
  const selectable=parseAmazonHtml(base+'<script>{"dimensionValuesDisplayData":{"'+asin+'":["黑色"],"'+sibling+'":[]}}</script>'+
    '<div id="twister"><li data-asin="'+sibling+'" title="蓝色"></li><li data-asin="'+third+'" title="无关"></li></div>',url);
  assert.equal(selectable.label,'蓝色');
  assert.deepEqual(selectable.children,[{asin,label:'黑色'},{asin:sibling,label:'蓝色'}]);
  const uncertain=parseAmazonHtml(base+'<input id="ASIN" value="'+third+'">',url);
  assert.equal(uncertain.relationshipConflict,true);
  assert.equal(uncertain.familyAsin,null);
  assert.deepEqual(uncertain.children,[]);
});

test('仅允许短链接跳转到合规商品地址，逐跳清除跟踪参数和浏览器请求信息',async t=>{
  const calls=[];
  t.mock.method(globalThis,'fetch',async (target,options)=>{
    calls.push(target);
    assert.equal(options.credentials,'omit');
    assert.equal(options.redirect,'manual');
    assert.equal(options.headers.cookie,undefined);
    assert.equal(options.headers['x-amz-access-token'],undefined);
    return calls.length===1 ? Response.redirect(url+'?tag=ref',302) : page(html);
  });
  const r=await amazonInspect(request({url:'https://a.co/d/abcdef?ref=123'},{headers:{'content-type':'application/json',cookie:'private=1'}}));
  assert.equal(r.status,200);
  assert.deepEqual(calls,['https://a.co/d/abcdef',url]);
  const result=await r.json();
  assert.equal(result.asin,asin);
  assert.equal(result.label,'红 / S');
  assert.equal('childObservations' in result,false);
  assert.equal('previousGroup' in result,false);
});

test('跳转绕行、跨站点、循环或不合规协议均不发第二次请求',async t=>{
  for(const location of ['https://unrelated.test/path','//unrelated.test/dp/'+asin,'http://amazon.com/dp/'+asin,
    'https://www.amazon.com:9999/dp/'+asin,'https://amazon.co.jp/dp/'+asin,'/dp/'+asin+'?ref=1','/login']){
    const f=t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:302,headers:{location}}));
    assert.equal((await amazonInspect(request({url}))).status,422);
    assert.equal(f.mock.callCount(),1);
    f.mock.restore();
  }
});

test('体积限制、验证页、访问限制和超时均不生成商品',async t=>{
  for(const [response,code] of [
    [new Response('页面',{status:503}),'AMAZON_BLOCKED'],
    [new Response('页面',{status:429}),'AMAZON_LIMIT'],
    [page('<form action="/errors/validateCaptcha">'+html),'AMAZON_BLOCKED'],
    [new Response('页面',{headers:{'content-length':'50000000','content-type':'text/html'}}),'BODY_TOO_LARGE'],
    [new Response('非网页'),'NO_PRODUCT']
  ]){
    const f=t.mock.method(globalThis,'fetch',async()=>response);
    const r=await amazonInspect(request({url}));
    assert.equal((await r.json()).code,code);f.mock.restore();
  }
  assert.equal((await amazonInspect(request({url},{signal:AbortSignal.abort()}))).status,504);
});

test('授权目录仅读取当前子商品和父商品，保留当前规格及同组子 ASIN',async t=>{
  const ids=[];
  t.mock.method(globalThis,'fetch',async (target,options)=>{
    const dest=new URL(target), id=dest.pathname.split('/').pop();
    ids.push(id);
    assert.equal(dest.origin,'https://sellingpartnerapi-na.amazon.com');
    assert.equal(dest.searchParams.get('marketplaceIds'),marketplaceId);
    assert.equal(options.headers['x-amz-access-token'],credentials.AMAZON_SP_API_ACCESS_TOKEN);
    assert.equal(options.redirect,'manual');
    if (id===asin) return item(asin,child());
    if (id===parent) return item(parent,family());
    throw Error('不应回查其他规格');
  });
  const r=await amazonInspect(request({url}),credentials);
  assert.equal(r.status,200);
  const data=await r.json();
  assert.equal(data.complete,true);
  assert.deepEqual(data.children,[{asin,label:'红 / S'},{asin:sibling,label:''}]);
  assert.equal(data.label,'红 / S');
  assert.equal(data.familyAsin,parent);
  assert.equal(data.parentAsin,parent);
  assert.equal(data.description,'详情');
  assert.deepEqual(data.bullets,['A']);
  assert.deepEqual(ids,[asin,parent]);
});

test('授权目录直接读取父商品，关系冲突时保留未知，不推断其他站点的归属',async t=>{
  const f=t.mock.method(globalThis,'fetch',async target=>{
    const id=new URL(target).pathname.split('/').pop();
    if (id===parent) return item(parent,family([asin]));
    if (id===sibling) return item(sibling,child([parent,third]));
    if (id===third) return item(third,child(),'A1VC38T7YXB528');
    return item(asin,[]);
  });
  const read=async id=>(await amazonInspect(request({url:url.replace(asin,id)}),credentials)).json();
  const data=await read(parent);
  assert.equal(data.familyAsin,parent);
  assert.equal(data.parentAsin,null);
  assert.deepEqual(data.children,[{asin,label:''}]);
  const conflict=await read(sibling);
  assert.equal(conflict.relationshipConflict,true);
  assert.equal(conflict.parentAsin,null);
  assert.deepEqual(conflict.children,[]);
  const unknown=await read(third);
  assert.equal(unknown.parentAsin,null);
  assert.equal(unknown.noVariationObserved,false);
  assert.equal((await read(asin)).noVariationObserved,true);
  assert.equal(f.mock.callCount(),4);
});

test('父商品暂不可用时只列出已知的当前子件，不重复请求',async t=>{
  const f=t.mock.method(globalThis,'fetch',async target=>new URL(target).pathname.endsWith(asin)
    ? item(asin,child()) : new Response(null,{status:429}));
  const data=await (await amazonInspect(request({url}),credentials)).json();
  assert.equal(data.parentAsin,parent);
  assert.equal(data.complete,false);
  assert.deepEqual(data.children,[{asin,label:'红 / S'}]);
  assert.equal(f.mock.callCount(),2);
});

test('目录主从结果冲突保留未知，不将目录授权令牌转发到短链或跳转地址',async t=>{
  const f=t.mock.method(globalThis,'fetch',async target=>target.endsWith('xyz') ? Response.redirect(url,302) :
    new URL(target).pathname.endsWith(asin) ? item(asin,child()) : item(parent,family([sibling])));
  const r=await amazonInspect(request({url:'https://amzn.to/xyz'}),credentials);
  const data=await r.json();
  assert.equal(data.relationshipConflict,true);
  assert.equal(data.parentAsin,null);
  assert.equal(data.familyAsin,null);
  assert.deepEqual(data.children,[]);
  assert.equal(data.complete,false);
  assert.equal(f.mock.calls[0].arguments[1].headers['x-amz-access-token'],undefined);
  f.mock.restore();
  const redirect=t.mock.method(globalThis,'fetch',async()=>Response.redirect('https://example.org/'));
  const response=await amazonInspect(request({url}),credentials);
  assert.equal(response.status,502);
  assert.equal(redirect.mock.callCount(),1);
  assert.ok(!(await response.text()).includes(credentials.AMAZON_SP_API_ACCESS_TOKEN));
});
