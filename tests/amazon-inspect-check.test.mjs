import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createCheck,reviewKeywords} from '../studio/amazon-inspection/check.js';
import {checkFamily} from '../studio/amazon-inspection/family.js';

const asin='B0CHILD001', sibling='B0CHILD002', parentAsin='B0PARENT01';
const market='amazon.com', url='https://www.amazon.com/dp/'+asin;
const reference='20L Nylon Travel Backpack';
const old={parentAsin,ids:[asin,sibling].join('，'),complete:true};
const manual={title:reference,bullets:' 40L capacity \n\n Waterproof ',parentAsin,ids:asin,complete:true,detached:sibling};
const remote={url,market,asin,title:reference,source:'public',parentAsin,familyAsin:parentAsin,
  children:[{asin},{asin:sibling}],complete:false};
const memory=()=>{
  const data=new Map();
  return {getItem:key=>data.get(key) ?? null,setItem:(key,value)=>data.set(key,value)};
};
const make=(config={})=>createCheck({store:'A',productId:'item1',asin,reference,storage:memory(),
  request:()=>assert.fail('不应请求网络'),...config});

test('手填关系独立核实脱离后才报拆分，标题与卖点可分别核对，保存后下次才用新记录',async()=>{
  const check=make();
  const result=await check.read(url,{...old,manual});
  assert.equal(result.linked,true);
  assert.equal(result.basis,'store');
  assert.deepEqual(result.page.bullets,['40L capacity','Waterproof']);
  assert.equal(reviewKeywords({...result.page,reference:result.reference}).status,'conflict');
  assert.deepEqual(check.list(),[]);
  check.save(result);
  assert.equal(checkFamily(result.page,result.base).state,'split');
  const next=await check.read(url,{manual});
  assert.equal(checkFamily(next.page,next.base).state,'stable');
  assert.equal(next.base.source,'manual');
  assert.equal((await check.read(url,{...old,manual:{...manual,detached:''}})).page.childObservations.length,0);
  check.save(next);
  assert.equal(check.list().length,1);
});

test('本地记录隔离店铺、商品、站点，同组子商品只继承关系，不继承标题或手填资料',async()=>{
  const storage=memory(), check=make({storage});
  check.save(await check.read(url,{manual:{...old,title:reference},reference:'手填资料'}));
  const again=await make({storage}).read(url,{manual});
  assert.equal(again.basis,'manual');
  assert.equal(again.reference,'手填资料');
  for(const scope of [{store:'B'},{productId:'item2'}]) assert.deepEqual(make({storage,...scope}).list(),[]);
  const uk=await check.read(url.replace('.com','.co.uk'),{manual});
  assert.equal(uk.linked,false);
  assert.equal(uk.basis,'title');
  assert.equal(uk.base,undefined);
  check.save(uk);
  const another=await check.read(url.replace(asin,sibling),{manual:{title:'Other backpack'}});
  assert.equal(another.base.parentAsin,parentAsin);
  assert.equal(another.reference,'');
  assert.equal(another.basis,'title');
  assert.equal(another.linked,false);
  assert.equal(check.list().length,2);
  assert.equal((await check.read(uk.page.url,{manual})).basis,'saved');
});

test('仅向同源检查接口发送规范地址与关系编号，短链解析后匹配准确站点和商品',async()=>{
  const calls=[];
  const check=make({request:async(target,options)=>{
    calls.push({target,method:options.method,body:JSON.parse(options.body)});
    return Response.json(remote);
  }});
  const first=await check.read(url+'?ref=secret',{...old,reference:'private'});
  assert.deepEqual(calls[0],{target:'/api/monitor/amazon-inspect',method:'POST',
    body:{url,baselineParentAsin:parentAsin,baselineAsins:[asin,sibling]}});
  check.save(first);
  const next=await check.read(url);
  assert.equal(next.base.source,'public');
  assert.deepEqual(calls[1],calls[0]);
  const short=await check.read('https://a.co/d/abcdefgh');
  assert.equal(short.linked,true);
  assert.equal(short.redirected,false);
  assert.equal(short.reference,'private');
  assert.ok(!calls[2].body.baselineAsins.length);
});

test('意外跳转丢弃输入站点原始资料，正常父页切换子项只沿用变体关系',async()=>{
  const check=make({request:async()=>Response.json(remote)});
  const other=await check.read(url.replace(asin,'B0OTHER001'),{reference:'别的商品',...old});
  assert.equal(other.redirected,true);
  assert.equal(other.base,undefined);
  assert.equal(other.reference,reference);
  const parent=await check.read(url.replace(asin,parentAsin),{reference:'父商品',...old});
  assert.equal(parent.redirected,false);
  assert.equal(parent.reference,reference);
  assert.equal(parent.base.parentAsin,parentAsin);
  await assert.rejects(check.read(url.replace('.com','.de')),{code:'MARKET_CHANGED'});
});

test('导入网页只在本地解析，校验商品和站点，冲突关系不能保存',async()=>{
  const check=make();
  const html='<link rel="canonical" href="'+url+'"><span id="productTitle">Backpack</span>';
  const result=await check.read('',{html});
  assert.equal(result.page.source,'file');
  assert.equal(result.linked,true);
  await assert.rejects(check.read(url,{html:''}),{code:'NO_PRODUCT'});
  await assert.rejects(check.read(url.replace(asin,sibling),{html}),{code:'FILE_MISMATCH'});
  await assert.rejects(check.read(url.replace('.com','.de'),{html}),{code:'MARKET_CHANGED'});
  const conflict=await check.read(url,{html:html+'<script>{"parentAsin":"B0PARENT01","parentAsin":"B0PARENT02"}</script>'});
  assert.throws(()=>check.save(conflict),{code:'RELATION_CONFLICT'});
  assert.deepEqual(check.list(),[]);
});

test('不合规链接、无效编号、父子重叠和不完整的独立核实都不会形成有效报告',async()=>{
  const check=make();
  await assert.rejects(check.read('https://amazon.com.example/dp/'+asin),{code:'INVALID_AMAZON_URL'});
  await assert.rejects(check.read('https://a.co/d/abcdefgh',{manual}),{code:'SHORT_LINK'});
  await assert.rejects(check.read(url,{parentAsin:asin+' '+sibling}),{code:'INVALID_ASINS'});
  await assert.rejects(check.read(url,{ids:'bad'}),{code:'INVALID_ASINS'});
  await assert.rejects(check.read(url,{parentAsin,ids:parentAsin}),{code:'RELATION_CONFLICT'});
  await assert.rejects(check.read(url,{manual:{}}),{code:'EMPTY_MANUAL'});
  for(const changes of [{complete:false},{detached:asin},{ids:sibling},{detached:parentAsin}]) {
    await assert.rejects(check.read(url,{manual:{...manual,...changes}}),{code:'RELATION_CONFLICT'});
  }
});

test('请求取消、限流和本地存储失败各自保留状态',async()=>{
  const blocked=()=>{throw Error('禁用存储');};
  const check=make({storage:{getItem:blocked,setItem:blocked},request:async()=>Response.json({code:'AMAZON_LIMIT'},{status:429})});
  await assert.rejects(check.read(url),{code:'AMAZON_LIMIT'});
  await assert.rejects(check.read(url,{signal:AbortSignal.abort()}),{name:'AbortError'});
  const result=await check.read(url,{manual});
  assert.throws(()=>check.save(result),{code:'STORAGE'});
  assert.equal(result.basis,'store');
  await assert.rejects(make({request:async()=>{throw Error('网络故障');}}).read(url),{code:'AMAZON_UNAVAILABLE'});
});
