import test from 'node:test';
import assert from 'node:assert/strict';
import {deliveryCost,excessDays,sampleProfile,savedPressure} from './logistics.mjs';
import {estimateLogistics} from './logistics-math.mjs';

const ref={book:'trial',productId:'glass',variantId:'frosted-45',warehouseId:'LAX',type:'overseas'};
const balance={known:true,onHand:30,available:23,backlog:0};
const key=JSON.stringify([ref.book,ref.productId,ref.variantId,ref.warehouseId]);

test('尾程按一单一件加权，只要求启用的渠道有单价',()=>{
  assert.equal(deliveryCost(24,60,25),33);
  assert.equal(deliveryCost('',60,100),60);
  assert.equal(deliveryCost(24,'',0),24);
  for (const rate of [-1,101,'',null,Infinity])assert.equal(deliveryCost(24,60,rate),null);
  assert.equal(deliveryCost('','60',99),null);
  assert.equal(deliveryCost('0','60',10),6);
});

test('同款同仓的模拟输入稳定，默认散箱和出库都在参考报价范围内',()=>{
  for(let i=1;i<=26;i++){
    const params=[key+i,'FC-'+i,100,{airUnits:46}];
    const p=sampleProfile(...params);
    assert.deepEqual(p,sampleProfile(...params));
    assert.equal(p.airQty,46);
    p.delivery=deliveryCost(p.ground,p.express,p.expressPct);
    assert.ok(Number.isFinite(estimateLogistics(p,100).total));
    assert.ok(p.weight*p.carton<=100 && p.volume*p.carton<=.065001);
  }
});

test('预计积压天数随分批补货时点、数量及已有在途变化，不用自然库龄代替',()=>{
  const row={balance,plan:{rate:3,airDays:8,seaDays:23},params:{target:60,units:21,window:7},arrivals:[]};
  const split={airQty:46,seaQty:60};
  assert.equal(excessDays(row),0);
  assert.equal(excessDays(row,split),0);
  assert.equal(excessDays(row,{airQty:106,seaQty:0}),15);
  const arrivals=[{days:23,qty:9},{days:24,qty:50}];
  assert.equal(excessDays({...row,arrivals},split),3);
  assert.equal(excessDays({...row,plan:{...row.plan,rate:0}},split),null);
  assert.equal(excessDays({...row,balance:{known:false}},split),null);
});

test('仓储只取当前账套、商品、规格、仓库已保存的费率，按在库件数重估',()=>{
  const saved={basis:'shipola',age:89,volume:.01,usdFx:7,landed:20,days:60,qty:100};
  const stored={shipping:{profiles:{[key]:{saved}}}};
  const p=savedPressure(stored,ref,balance);
  assert.equal(p.capital,600);
  assert.equal(p.perDay,0);
  assert.equal(+p.monthlyRent.toFixed(2),60.9);
  assert.equal(savedPressure(stored,ref,{...balance,onHand:25}).capital,500);
  for (const field of ['book','productId','variantId','warehouseId'])assert.equal(savedPressure(stored,{...ref,[field]:'different'},balance),null);
  assert.equal(savedPressure(stored,{...ref,type:'local'},balance),null);
  assert.equal(savedPressure(stored,ref,{known:false}),null);
});
