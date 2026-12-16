import test from 'node:test';
import assert from 'node:assert/strict';
import {carriers,freightQuote,lanes,marketDestinations,stockOptions,transit,trialLane} from './freight-lanes.mjs';
import {shipment} from './logistics-math.mjs';
import {createStaticDemoResponse} from './respond.mjs';

const carton={weight:.4,volume:.0015};
const base={book:'trial',productId:'glass',type:'overseas',variantId:'frosted'};
const rows=Object.keys(lanes).map(warehouseId=>({...base,warehouseId}));
const west=lanes['WH-LA'];
test('成本只列当前市场的仓。已入账的规格保留，未入账的商品只能试算',()=>{
  for(const [market,ids] of Object.entries({US:['WH-LA','WH-CHI','WH-NJ'],GB:['WH-MAN','WH-BHX'],SG:['WH-SIN']})){
    assert.deepEqual(marketDestinations(market),ids);
    const options=stockOptions(rows,'trial','glass',market,true);
    assert.deepEqual(options.map(r=>r.warehouseId),ids);
    assert.ok(options.every(r=>r.variantId==='frosted' && !r.unlinked));
    const demo=stockOptions([],'trial','other',market,true);
    assert.deepEqual(demo.map(r=>r.warehouseId),ids);
    assert.ok(demo.every(r=>r.unlinked && !r.balance && !r.plan && !r.variantId));
  }
  assert.deepEqual(stockOptions(rows,'trial','glass','CA',true),[]);
  const own={...rows[0],book:'own'};
  assert.equal(trialLane(own),null);
  assert.deepEqual(stockOptions([own],'own','glass','SG',true),[own]);
});
test('六个起讫组合每组有三家，海空路径、时效、单件报价均可区分',()=>{
  assert.equal(Object.keys(lanes).length,6);
  for(const lane of Object.values(lanes)){
    const routes=carriers.map(c=>lane.services[c.id]);
    assert.equal(routes.length,3);
    assert.ok(routes.every(r=>r.airPath.startsWith('SZX') && r.seaPath[0].startsWith('盐田') && r.airDays>0 && r.seaDays>r.airDays));
    for(const key of ['airPath','seaPath','airDays','seaDays','kg','cbm']){
      assert.equal(new Set(routes.map(r=>String(r[key]))).size,3);
    }
    const comparisons=carriers.map(c=>freightQuote(lane,c.id,carton));
    for(const key of ['air','sea'])assert.equal(new Set(comparisons.map(q=>q[key])).size,3);
    assert.equal(lane.warehouse.basis,lane===west?'shipola':'volume');
  }
  assert.deepEqual(transit(west),{carrier:'DHL Global Forwarding',air:5,sea:20});
  assert.deepEqual(transit(west,'kn'),{carrier:'Kuehne+Nagel',air:7,sea:24});
  assert.equal(transit(null,'kn'),null);
});
test('按件取大计费，空运和海运修改仅作用于该运输商，明确零元和清空有区别',()=>{
  const q=freightQuote(west,'dhl',carton);
  assert.deepEqual([q.airKg,q.seaCbm,q.air,q.sea],[.25,.0015,13.4,2.49]);
  const heavy=freightQuote(west,'dhl',{weight:10,volume:.001});
  assert.equal(heavy.airKg,10*.45359237);
  assert.equal(heavy.seaCbm,10*.45359237/1000);
  const custom={...carton,overrides:{kn:{air:0,sea:''}}};
  assert.deepEqual(freightQuote(west,'dhl',custom),q);
  const quote=freightQuote(west,'kn',custom);
  assert.equal(quote.air,0);
  assert.equal(quote.sea,'');
  assert.equal(quote.manual,true);
  assert.equal(freightQuote(west,'dhl',{weight:0,volume:1}).air,'');
  assert.equal(freightQuote(west,'dhl',{weight:1,volume:''}).sea,'');
});
test('同批混发用同一运输商，比较固定件数，改报价只改变本批头程',()=>{
  const totals=carriers.map(c=>{
    const values=freightQuote(west,c.id,carton);
    const p={...values,method:'split',airQty:46};
    const split=shipment(p,100);
    assert.equal(split.airQty,46);
    assert.equal(split.seaQty,54);
    assert.equal(shipment(p,46).inbound,null);
    assert.equal(shipment({...p,method:'air'},100).inbound,values.air);
    assert.equal(shipment({...p,method:'sea'},100).inbound,values.sea);
    return +(split.inbound*100).toFixed(2);
  });
  assert.deepEqual(totals,[750.86,652.82,752.66]);
});
test('运输商和比价依赖能从展示站读取',async()=>{
  const respond=await createStaticDemoResponse();
  for(const name of ['freight-lanes','freight-comparison']){
    const response=await respond(new Request('https://localhost/static-demo/'+name+'.mjs'));
    assert.equal(response.status,200);
    assert.match(response.headers.get('Content-Type'),/^text\/javascript/);
  }
});
