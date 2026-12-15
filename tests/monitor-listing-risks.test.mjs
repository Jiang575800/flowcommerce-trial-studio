import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {createMonitorData} from '../frontend/monitor/monitor-data.mjs';
import {reviewKeywords} from '../studio/amazon-inspection/keywords.js';

const read=path=>readFile(new URL('../'+path,import.meta.url),'utf8');
const shared={};
for(const file of ['studio/catalog.js','frontend/monitor/original-data.js']){
  runInNewContext(await read(file),{window:shared,structuredClone});
}
shared.FlowPublicSnapshot=JSON.parse(await read('frontend/monitor/public-snapshot.json'));

function fixture({sku='FC-02',sites=['amazon']}={}){
  const item=shared.FCproducts.find(p=>p.sku===sku);
  const product={...item,id:'flow:'+item.id,flowId:item.id,store:'Maple & Loom',storeKey:'A'};
  const data={sales:[],variants:[],risks:[]};
  let platform='amazon';
  const model=createMonitorData({
    ...shared,
    Integration:{current:()=>product,catalog:()=>[product],db:()=>({context:{market:'US'}})},
    Operations:{data:()=>data},
    MonitorV3:{state:{start:'2026-01-01',end:'2026-01-07'}},
    FCStoreListings:{
      listedProducts:()=>[{...product,listingPlatforms:sites.filter(s=>platform==='all'||s===platform)}],
      currentStore:()=>product.store,storeKey:()=>product.storeKey,scopeKey:()=>product.storeKey+'.'+platform,
      platform:()=>platform,onPlatforms:()=>sites
    }
  });
  model.init();
  const switchTo=site=>{platform=site;model.syncWorkspaceProduct();};
  const split=()=>model.records('risks').find(row=>row.eventType==='variation-split');
  return {data,model,split,switchTo,product};
}

test('贴膜的拆分与关键词分别计为一条，父子快照只引用该款的真实示例规格',()=>{
  const {model,split,product,data}=fixture();
  assert.equal(split(),undefined);
  model.setExample(true);
  const event=split();
  assert.equal(model.records('risks').length,2);
  assert.equal(event.platform,'Amazon');
  assert.equal(event.productId,product.id);
  assert.equal(event.noticeAt,'2011-11-25T09:00:00Z');
  const {before,after,detached}=event.evidence;
  assert.equal(Date.parse(after.observedAt)-Date.parse(before.observedAt),7*86400000);
  assert.equal(before.parentAsin,after.parentAsin);
  assert.deepEqual(before.children.map(c=>c.variantId),model.records('variants').map(v=>v.id));
  assert.deepEqual(before.children.filter(c=>!detached.includes(c.asin)),after.children);
  assert.equal(before.children.find(c=>c.asin===detached[0]).variantId,event.variantId);
  const variant=model.records('variants').find(row=>row.id===event.variantId);
  assert.deepEqual([variant.color,variant.size],['black','M']);
  const report=model.report();
  const detail=model.variantShare(report,event.variantId);
  assert.equal(detail.units,12);
  assert.equal(detail.total,23);
  assert.equal(detail.share.toFixed(1),'52.2');
  const keyword=model.records('risks').find(row=>row.eventType==='keyword-change').evidence;
  const reviewed=reviewKeywords({...keyword.after,reference:keyword.reference});
  assert.match(keyword.before.keywords,/17\.5 in/);
  assert.match(keyword.after.keywords,/23\.6 in/);
  assert.ok(reviewed.items.some(row=>row.term==='23.6 in'&&row.verdict==='conflict'));
  assert.ok(reviewed.items.some(row=>row.term==='window film'&&row.verdict==='match'));
  model.setExample(false);
  assert.equal(model.variantShare(report,event.variantId),null);
  assert.deepEqual(model.records('risks'),[]);
  assert.deepEqual(data,{sales:[],variants:[],risks:[]});
});

test('现有商品下架提醒保留，切到 TikTok 不混入 Amazon 的示例事件',()=>{
  const {model,split,switchTo}=fixture({sku:'FC-04',sites:['amazon','tiktok']});
  model.setExample(true);
  assert.ok(model.records('risks').some(r=>r.eventType==='delisted'));
  assert.ok(!model.records('risks').some(r=>r.eventType==='keyword-change'));
  const original=split();
  switchTo('tiktok');
  assert.equal(split(),undefined);
  assert.ok(model.records('risks').every(r=>r.platform==='TikTok'));
  switchTo('all');
  assert.deepEqual(split(),original);
});

test('占比取近七个完整自然日，同平台同规格与销量曲线逐日口径一致',async()=>{
  const {model,split,switchTo}=fixture({sites:['amazon','tiktok']});
  model.setExample(true);
  const variantId=split().variantId;
  const r=model.report();
  const units=model.sum(model.variantTrend(r,{color:'black',size:'M'}).daily.slice(-7),'units');
  const total=model.sum(r.daily.slice(-7),'units');
  const expected={units,total,share:units/total*100,start:'2011-11-24',end:'2011-11-30'};
  assert.deepEqual(model.variantShare(r,variantId),expected);
  assert.equal(model.variantShare(r,'other'),null);
  assert.equal(model.variantShare(r,variantId,0),null);
  switchTo('all');
  assert.deepEqual(model.variantShare(model.report(),variantId),expected);
  switchTo('tiktok');
  assert.equal(model.variantShare(model.report(),variantId),null);
  switchTo('amazon');
  await model.setView({start:'2011-11-25'});
  assert.equal(model.variantShare(model.report(),variantId),null);
});

test('同一变体编号按店铺和平台隔离，无法核对完整七日时不计算占比',()=>{
  const {model,data,product,switchTo}=fixture({sites:['amazon','tiktok']});
  const base={storeKey:'A',platform:'Amazon',productId:product.id};
  data.variants=[{...base,id:'a'},{...base,id:'b'},{...base,platform:'TikTok',id:'a'}];
  for(let i=1;i<=7;i++){
    const day={...base,date:'2026-01-0'+i,variantId:'a'};
    data.sales.push({...day,id:'a'+i,units:1},{...day,id:'b'+i,variantId:'b',units:3},
      {...day,platform:'TikTok',id:'a'+i,units:88},{...day,storeKey:'B',id:'c'+i,units:99});
  }
  const share=()=>model.variantShare(model.report(),'a');
  assert.deepEqual(share(),{units:7,total:28,share:25,start:'2026-01-01',end:'2026-01-07'});
  switchTo('all');
  assert.equal(share(),null);
  switchTo('amazon');
  data.sales[0].units=0;
  assert.equal(share().units,6);
  data.sales[0].complete=false;
  assert.equal(share(),null);
  data.sales.shift();
  assert.equal(share(),null);
});

test('缺日、重复、分母为零或规格数量超过总量时不展示占比',()=>{
  const {model,product}=fixture();
  const variant={id:'v',productId:product.id,platform:'Amazon'};
  const daily=Array.from({length:7},(_,i)=>({date:'2026-01-0'+(i+1),units:4}));
  const report={daily,variants:[{variant,daily:daily.map(row=>({...row,units:0}))}]};
  const share=()=>model.variantShare(report,'v');
  assert.equal(share().share,0);
  const row=report.variants[0].daily[0];
  row.units=5;
  assert.equal(share(),null);
  row.units=null;
  assert.equal(share(),null);
  row.units=0;
  row.date=daily[1].date;
  assert.equal(share(),null);
  row.date=daily[0].date;
  daily.forEach(day=>day.units=0);
  assert.equal(share(),null);
});
