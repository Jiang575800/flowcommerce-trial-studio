import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {createContext,runInContext} from 'node:vm';
import {createWarehouseBook} from './warehouse-book.mjs';
import {connectWarehouseBook} from './compose.mjs';

const raw=await readFile(new URL('../index.html',import.meta.url),'utf8');
const begin=raw.indexOf('window.Operations=(()=>{');
assert.ok(begin>=0);
const operations=raw.slice(begin,raw.indexOf('</script>',begin));
const storage=()=>{const values=new Map();return {getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v))};};
function workspace({shared=storage(),existing=false}={}) {
  const products=[1,2,3,4,8,13,21].map(n=>({id:'flow:sku'+n,sku:'FC-'+String(n).padStart(2,'0'),demo:true,price:25,store:'catalog'}));
  let own;
  const app={route:'warehouse',catalog:()=>products,operationsState:()=>own,
    mutateOperations:async fn=>{const outcome=fn(structuredClone(own??null));own=outcome.state;return outcome.result;}};
  const env={Integration:app,localStorage:shared,sessionStorage:storage(),document:new EventTarget(),addEventListener(){},
    navigator:{locks:{request:async(_key,fn)=>fn()}}};
  const vm=createContext({window:env,Integration:app,structuredClone,crypto:globalThis.crypto});
  runInContext(operations,vm);
  if(existing){own=env.Operations.blank();env.Operations.saveWarehouse(own,{id:'MAIN',name:'Shop warehouse'});}
  const book=createWarehouseBook(env), ui=book.forUI(env.Operations);
  return {book,ui,app,op:env.Operations,own:()=>own};
}

test('the static warehouse has balanced inventory, complete policies, dated documents and movements',()=>{
  const {book,op,own}=workspace();
  const s=book.data();
  assert.equal(book.mode(),'trial');assert.equal(s.warehouseBook.source,'simulation');
  assert.deepEqual([s.variants.length,s.warehouses.length,s.policies.length],[8,7,56]);
  assert.deepEqual(Array.from(s.warehouses,w=>w.id),['WH-SZ','WH-LA','WH-CHI','WH-NJ','WH-MAN','WH-BHX','WH-SIN']);
  assert.deepEqual([s.purchases.length,s.outbounds.length,s.transfers.length,s.returns.length],[3,3,2,2]);
  assert.equal(s.ledger.length,71);
  assert.equal(s.ledger.every(row=>row.actor&&row.at&&row.reason&&row.sourceType==='simulation'),true);
  const sku=s.variants[0].id;
  assert.deepEqual({...op.balance(s,sku,'WH-LA')},{known:true,onHand:42,reserved:0,inspection:2,frozen:0,damaged:0,unavailable:2,available:40});
  assert.deepEqual({...op.balance(s,sku,'WH-SZ')},{known:true,onHand:132,reserved:0,inspection:0,frozen:0,damaged:0,unavailable:0,available:132});
  for(const v of s.variants)for(const w of s.warehouses){
    const b=op.balance(s,v.id,w.id);
    assert.equal(b.known,true);assert.ok(b.available>=0);
    assert.ok(Number.isFinite(op.forecast(s,v.id,w.id,30).available));
  }
  assert.deepEqual([...s.ledger].map(x=>x.at),[...s.ledger].map(x=>x.at).sort());
  assert.equal(op.validate(s),true);
  assert.equal(own(),undefined);
});

test('receiving a trial order persists only to its own book and resumes after refresh',async()=>{
  const shared=storage(),a=workspace({shared});
  const apply=()=>a.ui.tx(s=>a.op.receive(s,'PO-1003',0,6,'Operator','receipt-test'));
  await apply();await apply();
  const b=workspace({shared});
  assert.equal(b.book.data().purchases.find(p=>p.id==='PO-1003').lines[0].received,6);
  assert.equal(b.book.data().ledger.filter(r=>r.id==='receipt-test').length,1);
  a.book.select('own');
  assert.equal(a.ui.data().warehouses.length,0);
  await a.ui.tx(s=>a.op.saveWarehouse(s,{id:'REAL',name:'My warehouse'}));
  assert.deepEqual([...a.own().warehouses].map(w=>w.id),['REAL']);
  a.book.select('trial');assert.equal(a.ui.data().warehouses.length,7);
  a.app.route='monitor';assert.equal(a.ui.data().warehouses[0].id,'REAL');
  assert.equal(workspace({existing:true}).book.mode(),'own');
});

test('旧版试销账补足地区仓不覆盖已有单据，首次查看和试算不落盘',async()=>{
  const key='flowcommerce.trial-warehouse.v1', shared=storage(), old=workspace().book.snapshot();
  const existing=r=>['WH-LA','WH-SZ'].includes(r.warehouseId||r.id);
  for(const field of ['warehouses','policies','ledger'])old[field]=old[field].filter(existing);
  delete old.warehouseBook.weeklySales;
  old.warehouses[1].name='保留原仓名';
  old.policies.find(p=>p.warehouseId==='WH-LA'&&p.variantId==='W-FC-02-03').productionDays=1;
  const original=JSON.stringify(old);
  shared.setItem(key,original);
  const a=workspace({shared}), preview=a.book.snapshot();
  assert.equal(shared.getItem(key),original);
  assert.equal(preview.warehouses.length,7);
  assert.equal(a.op.validate(preview),true);
  for(const field of ['warehouses','policies','ledger'])assert.deepEqual(preview[field].filter(existing),old[field]);
  assert.equal(preview.ledger.length,71);
  assert.deepEqual(preview.ledger.map(x=>x.at),preview.ledger.map(x=>x.at).sort());
  await a.ui.tx(s=>a.op.adjust(s,{id:'check-SG-count',warehouseId:'WH-SIN',variantId:'W-FC-02-03',
    action:'count',qty:17,reason:'测试复盘',actor:'Operator'}));
  const b=workspace({shared}), saved=b.book.snapshot();
  assert.equal(saved.ledger.length,72);
  assert.equal(b.op.balance(saved,'W-FC-02-03','WH-SIN').onHand,17);
  assert.equal(saved.warehouses[1].name,old.warehouses[1].name);
  assert.equal(b.own(),undefined);
});

test('composition connects only the static warehouse renderer and preserves the ordinary shell',()=>{
  const base=raw.replace('</head>','<script>window.FCStaticDemo=true</script></head>');
  const result=connectWarehouseBook(base);
  assert.ok(result.includes('window.FCWarehouseBook.forUI(Operations)'));
  assert.equal(connectWarehouseBook(result),result);
  assert.ok(!raw.includes('id="fc-warehouse-book"'));
});

// Run the same pure calculations that feed the register and the preview dialog.
const workspaceScript=await readFile(new URL('../studio/warehouse-workspace.js',import.meta.url),'utf8');
const env={window:{}, URL, queueMicrotask(){}, document:{
  currentScript:{src:'https://localhost/studio/warehouse-workspace.js'},createElement:()=>({}),
  head:{append(){}},addEventListener(){}
}};
runInContext(workspaceScript,createContext(env));
const {sellable,recentSales,incomingStock,recommend}=env.window.FCWarehouseWorkspace;
const preview={units:21,window:7,warning:14,urgent:7,productionDays:0,air:5,sea:20,target:60,moq:12};
const onHand=qty=>({known:true,available:qty,backlog:0});

function costView({book,op,app},locale='zh-Hans',transit){
  app.route='cost';
  const window={FCStaticDemo:true,FCWarehouseBook:book,Operations:op,UII18n:{locale},FCStaticCosts:{transit}};
  runInContext(workspaceScript,createContext({...env,window}));
  return window.FCWarehouseWorkspace.costRows;
}

test('成本页只读快照跟随仓储账套，不能改动缓存或切换业务账',async()=>{
  const ctx=workspace({existing:true}),{book,ui,own,op}=ctx;
  const rows=costView(ctx);
  const productId='flow:sku2';
  await ui.tx(s=>op.saveVariant(s,{id:'MY-SKU',productId,sku:'W-FC-02-03',price:10}));
  const original=structuredClone(own());
  book.snapshot().warehouses[0].name='更改副本';
  book.select('trial');
  const copy=book.snapshot();
  copy.ledger[0].delta.onHand=999;
  copy.variants[2].productId='其他商品';
  assert.equal(book.snapshot().ledger[0].delta.onHand,96);
  assert.equal(ui.data().warehouses[0].id,'MAIN');
  const west=rows(productId).find(row=>row.warehouseId==='WH-LA');
  assert.equal(west.book,'trial');
  assert.equal(west.balance.available,23);
  west.balance.available=0;
  assert.equal(rows(productId).find(row=>row.warehouseId==='WH-LA').balance.available,23);
  book.select('own');
  const local=rows(productId).find(row=>row.variantId==='MY-SKU');
  assert.deepEqual([local.book,local.warehouseId,local.balance.known,local.params.source,local.plan.total],
    ['own','MAIN',false,'missing',undefined]);
  assert.equal(rows(productId).some(row=>row.warehouseId==='WH-LA'),false);
  assert.deepEqual(structuredClone(own()),original);
});

test('成本按商品稳定 ID 精确匹配所有仓库与规格，同步销量、制作周期与到货批次',async()=>{
  const ctx=workspace(),{app,ui,op}=ctx;
  const rows=costView(ctx,'en');
  assert.equal(rows('FC-02').length,0);
  assert.equal(rows('flow:missing').length,0);
  assert.equal(rows('flow:sku1').length,14);
  const west=()=>rows('flow:sku2').find(row=>row.warehouseId==='WH-LA');
  const row=west();
  assert.deepEqual([row.productId,row.variantId,row.sku,row.spec,row.warehouseName,row.type],
    ['flow:sku2','W-FC-02-03','W-FC-02-03','Frosted · 45 cm','Los Angeles fulfillment warehouse','overseas']);
  assert.deepEqual([row.balance.onHand,row.balance.pending,row.balance.available,row.params.source,row.params.units],
    [30,7,23,'example',21]);
  assert.deepEqual([row.params.productionDays,row.plan.airUnits,row.plan.seaUnits,row.plan.total],[3,46,60,106]);
  const incoming=rows('flow:sku13').find(r=>r.warehouseId==='WH-LA').arrivals;
  assert.deepEqual(Array.from(incoming,r=>[r.days,r.qty]),[[3,10],[4,24]]);
  app.route='warehouse';
  await ui.tx(s=>op.policy(s,{variantId:row.variantId,warehouseId:row.warehouseId,
    safety:12,leadDays:7,moq:12,target:60,productionDays:0}));
  app.route='cost';
  assert.equal(west().plan.total,97);
  assert.equal(ctx.own(),undefined);
});

test('六个海外仓分别读取试销库存及七日销量，完整分仓销量优先且不填入销量账',()=>{
  const ctx=workspace(), rows=costView(ctx,'en')('flow:sku2').filter(r=>r.type==='overseas');
  assert.deepEqual(Array.from(rows,r=>[r.warehouseId,r.balance.available,r.params.units]),[
    ['WH-LA',23,21],['WH-CHI',32,21],['WH-NJ',24,28],['WH-MAN',19,14],['WH-BHX',29,16],['WH-SIN',11,14]
  ]);
  assert.ok(rows.every(r=>r.params.source==='example'&&r.params.productionDays===3));
  assert.equal(rows.at(-1).warehouseName,'Tampines warehouse');
  const s=ctx.book.snapshot(), v=s.variants[2], start=Date.parse(s.warehouseBook.openingDate);
  assert.equal(s.sales.length,0);
  const day=i=>new Date(start+i*86400000).toISOString().slice(0,10);
  for(let i=1;i<=7;i++)s.sales.push({date:day(i),productId:v.productId,variantId:v.id,warehouseId:'WH-SIN',units:1});
  assert.deepEqual({...recentSales(s,v,'WH-SIN',7,day(8))},{source:'sales',units:7});
  assert.deepEqual({...recentSales(s,v,'WH-MAN',7,day(8))},{source:'example',units:14});
  assert.equal(recentSales(s,v,'WH-SIN',14,day(8)).units,null);
});

test('同一仓库使用所选运输商时效，制作时间仅加一次，既有在途到货日不变',()=>{
  const ctx=workspace();
  let transit={air:7,sea:28,carrier:'快线'};
  const read=costView(ctx,'zh-Hans',ref=>{
    assert.equal(ref.book,'trial');
    assert.equal(ref.type,'overseas');
    return ref.warehouseId==='WH-LA'?transit:null;
  });
  const west=()=>read('flow:sku2').find(r=>r.warehouseId==='WH-LA');
  const plan=west().plan;
  assert.deepEqual([plan.airDays,plan.seaDays,plan.airUnits,plan.seaUnits,plan.total,plan.earlyGap],[10,31,70,60,130,7]);
  assert.deepEqual(Array.from(read('flow:sku13').find(r=>r.warehouseId==='WH-LA').arrivals,r=>r.days),[3,4]);
  transit={air:5,sea:20,carrier:'标准线'};
  assert.equal(west().plan.total,106);
  transit={air:30,sea:10,carrier:'无效'};
  assert.equal(west().plan.total,106);
  assert.equal(ctx.own(),undefined);
});

test('warehouse availability counts committed orders once across reservation, shipment and cancellation',()=>{
  const {book,op}=workspace(),s=book.data();
  const balance=(index,warehouseId)=>{
    const vid=s.variants[index].id;
    return sellable(op.balance(s,vid,warehouseId),s.outbounds,vid,warehouseId);
  };
  const west=balance(2,'WH-LA');
  assert.deepEqual([west.onHand,west.pending,west.allocated,west.available],[30,7,7,23]);
  const check=(onHand,pending,reserved,available)=>{
    const b=balance(4,'WH-SZ');
    assert.deepEqual([b.onHand,b.pending,b.allocated,b.available],[onHand,pending,reserved,available]);
    assert.equal(b.available+b.reserved+b.unavailable,b.onHand);
  };
  check(45,5,0,40);
  op.fulfill(s,'SO-2003',0,'reserve',3,'operator','reserve-test');
  check(45,5,3,40);
  op.fulfill(s,'SO-2003',0,'ship',2,'operator','ship-test');
  check(43,3,1,40);
  op.cancelOutbound(s,'SO-2003','operator','cancel-test');
  check(43,0,0,43);
  assert.equal(balance(0,'WH-LA').available,40); // Two units awaiting inspection.
  assert.equal(balance(4,'WH-LA').available,12);
});

test('sales use completed days, isolate warehouses and distinguish missing records from zero sales',()=>{
  const s=workspace().book.data(),v=s.variants[2];
  const end=new Date(Date.parse(s.warehouseBook.openingDate)+8*86400000).toISOString().slice(0,10);
  assert.equal(recentSales(s,v,'WH-LA',6,end).units,7);
  assert.equal(recentSales(s,s.variants[0],'WH-LA',7,end).units,8);
  assert.equal(recentSales(s,v,'WH-SZ',7,end).units,0);
  assert.equal(recentSales(s,v,'WH-LA',14,end).units,null);
  const live={warehouses:s.warehouses,sales:[]};
  const row={productId:v.productId,variantId:v.id,units:3};
  for(let i=0;i<=7;i++) {
    const date=new Date(Date.parse(end)-i*86400000).toISOString().slice(0,10);
    live.sales.push({...row,date},{...row,date,warehouseId:'WH-SZ',demo:true},{...row,date,warehouseId:'WH-LA'});
  }
  assert.equal(recentSales(live,v,'WH-LA',7,end).units,21);
  assert.equal(recentSales(live,v,'WH-SZ',7,end).units,null);
  live.sales.pop();
  assert.equal(recentSales(live,v,'WH-LA',7,end).units,null);
});

test('试销账切回七天时仍使用标明来源的洛杉矶模拟销量，完整记录优先',()=>{
  const {book,op}=workspace(),s=book.data(),v=s.variants[2];
  const end=new Date(Date.parse(s.warehouseBook.openingDate)+8*86400000).toISOString().slice(0,10);
  const b=sellable(op.balance(s,v.id,'WH-LA'),s.outbounds,v.id,'WH-LA');
  assert.equal(recentSales(s,v,'WH-LA',14,end).units,null);
  const sales=recentSales(s,v,'WH-LA',7,end);
  assert.deepEqual({...sales},{source:'example',units:21});
  const plan=recommend(b,{...preview,...sales,productionDays:3},incomingStock(s,v.id,'WH-LA',end));
  assert.deepEqual([plan.cover,plan.alert,plan.airUnits,plan.seaUnits,plan.total],[23/3,'urgent',46,60,106]);
  assert.deepEqual([plan.airDays,plan.seaDays,plan.earlyGap],[8,23,1]);
  assert.equal(s.sales.length,0);
  for(let i=1;i<=7;i++)s.sales.push({date:new Date(Date.parse(end)-i*86400000).toISOString().slice(0,10),
    productId:v.productId,variantId:v.id,warehouseId:'WH-LA',units:2});
  assert.equal(recentSales(s,v,'WH-LA',7,end).units,14);
});

test('自有仓不能用模拟或试销记录补齐缺失的销量',()=>{
  const s=workspace().book.data(), v=s.variants[2];
  const own={warehouses:s.warehouses,sales:[]};
  for(let i=1;i<=7;i++) {
    const row={date:'2026-12-0'+i,productId:v.productId,variantId:v.id,warehouseId:'WH-LA',units:3};
    own.sales.push({...row,sourceType:'simulation'},{...row,mode:'trial'});
  }
  assert.deepEqual({...recentSales(own,v,'WH-LA',7,'2026-12-08')},{source:'missing',units:null});
});

test('日均销量为小数时，刚好七天和十四天仍触发对应预警',()=>{
  const params={...preview,units:17};
  assert.equal(recommend(onHand(17),params,[]).alert,'urgent');
  assert.equal(recommend(onHand(34),params,[]).alert,'warning');
  assert.equal(recommend(onHand(35),params,[]).alert,'');
});

test('制作周期同时提前两档预警，现货按原时间计算，可售时长不变',()=>{
  const params={...preview,productionDays:3};
  assert.equal(recommend(onHand(51),params,[]).alert,'warning');
  assert.equal(recommend(onHand(52),params,[]).alert,'');
  assert.equal(recommend(onHand(31),params,[]).alert,'warning');
  assert.equal(recommend(onHand(30),params,[]).alert,'urgent');
  const stock=recommend(onHand(51),preview,[]);
  assert.deepEqual([stock.cover,stock.airDays,stock.seaDays,stock.alert],[17,5,20,'']);
  const unknown=recommend(onHand(23),{...params,productionDays:null},[]);
  assert.equal(unknown.cover,23/3);
  assert.equal(unknown.total,undefined);
});

test('已在途批次不再加制作天数，按实际到货先后抵扣各段需求',()=>{
  const params={...preview,productionDays:3};
  const plan=recommend(onHand(23),params,[{days:7,qty:4},{days:21,qty:9},{days:24,qty:100}]);
  assert.deepEqual([plan.received,plan.earlyGap,plan.airUnits,plan.seaUnits,plan.total],[13,0,36,57,93]);
});

test('制作周期按仓库和规格独立保存，旧补货交期不会被重复计入',()=>{
  const {book,op}=workspace(),s=book.data();
  const row={variantId:s.variants[2].id,warehouseId:'WH-LA',safety:12,leadDays:7,moq:12,target:60};
  const policy=op.policy(s,{...row,productionDays:'3'});
  assert.equal(policy.productionDays,3);
  assert.equal(policy.leadDays,7);
  assert.equal(op.policy(s,row).productionDays,3);
  assert.equal(op.policy(s,{...row,productionDays:'0'}).productionDays,0);
  assert.throws(()=>op.policy(s,{...row,productionDays:'-1'}),/invalid/);
  assert.throws(()=>op.policy(s,{...row,productionDays:'1.5'}),/invalid/);
  assert.ok(op.exports.policies.includes('productionDays'));
});

test('stockout simulation preserves the split, distinguishes no demand and warns about gaps before air arrival',()=>{
  const p=recommend(onHand(23),preview,[]);
  assert.deepEqual([p.cover,p.alert,p.total,p.airUnits,p.seaUnits,p.earlyGap],[23/3,'warning',97,37,60,0]);
  assert.equal(recommend(onHand(42),preview,[]).alert,'warning');
  assert.equal(recommend(onHand(21),preview,[]).alert,'urgent');
  assert.equal(recommend(onHand(150),preview,[]).total,0);
  assert.equal(recommend(onHand(0),preview,[]).alert,'out');
  assert.equal(recommend(onHand(9),preview,[]).earlyGap,6);
  assert.equal(recommend(onHand(23),{...preview,units:0},[]).cover,null);
  assert.equal(recommend(onHand(23),{...preview,units:null},[]).total,undefined);
  assert.equal(recommend({...onHand(0),known:false},preview,[]).alert,'');
});

test('receipts reduce only gaps they can cover, without counting transfers twice',()=>{
  const s=workspace().book.data();
  const end=new Date(Date.parse(s.warehouseBook.openingDate)+8*86400000).toISOString().slice(0,10);
  const arriving=incomingStock(s,s.variants[6].id,'WH-LA',end);
  assert.deepEqual(Array.from(arriving,r=>[r.days,r.qty]),[[3,10],[4,24]]);
  assert.equal(recommend(onHand(23),preview,arriving).airUnits,3);
  assert.equal(recommend(onHand(23),preview,[{days:1,qty:100}]).total,0);
  const late=recommend(onHand(23),preview,[{days:15,qty:60}]);
  assert.deepEqual([late.total,late.airUnits,late.seaUnits],[37,22,15]);
  assert.equal(recommend(onHand(23),preview,[{days:21,qty:100}]).total,97);
});
