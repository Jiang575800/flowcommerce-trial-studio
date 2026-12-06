import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {setupResearchMarket,contextInput} from './research-test-utils.mjs';
import {ResearchStore} from '../../server/demo-api/research-store.mjs';
import {createResearchFetch} from '../../server/demo-api/research-http.mjs';
const env=setupResearchMarket(); after(env.cleanup);

async function chain(type,adapter) {
  const store=new ResearchStore(':memory:');
  const handler=createResearchFetch({store,communityAdapter:adapter});
  const invoke=async(path,body,key)=>{
    const response=await handler(new Request('http://localhost/api/v1/research/contexts'+path,{method:'POST',headers:key?{'Idempotency-Key':key}:{},body:JSON.stringify(body)}));
    const value=await response.json(); assert.ok(response.ok,JSON.stringify(value)); return value;
  };
  try {
    const created=await invoke('',contextInput(type,adapter ? {modes:{community:'live',sourcing:'simulation'}}:{})); const path='/'+created.contextId;
    const community=await invoke(path+'/community',{action:'collect'});
    const suppliers=await invoke(path+'/suppliers',{});
    assert.equal(suppliers.snapshot.mode,'simulation'); assert.ok(suppliers.candidates.length>=3);
    const k=type==='手机壳'?1:3,unit=type==='手机壳'?'个':'条';
    const candidates=suppliers.candidates.filter(c=>c.quote.unit===unit && c.skuId && c.quote.priceCny && c.conditions.moq);
    const totals=[]; let oldSelection;
    for(const candidate of candidates.slice(0,2)) {
      const selected=await invoke(path+'/supplier-selection',{candidateId:candidate.id,snapshotId:suppliers.snapshot.id,
        unitConversion:{purchaseUnit:unit,salesUnit:k===3?'三条装':'单件',purchaseUnitsPerSalesUnit:k,source:'simulation'}});
      const plan=await invoke(path+'/plan',{selectionId:selected.selection.id,options:{budgetCny:20000,shipping:'air',day:30}});
      assert.ok(plan.handoff.result,JSON.stringify(plan));
      assert.equal(plan.handoff.result.plans.length,1);
      assert.equal(plan.handoff.result.plans[0].variant,'base');
      const econ=plan.handoff.result.plans[0].economics;
      assert.equal(econ.purchaseCnyPerUnit,candidate.quote.priceCny*k);
      assert.equal(plan.handoff.calculationInput.totalPurchaseCny,candidate.quote.priceCny*120);
      totals.push({price:candidate.quote.priceCny,perUnit:econ.purchaseCnyPerUnit,economics:Object.fromEntries(Object.entries(econ).filter(([,v])=>typeof v==='number'))});
      oldSelection ??= selected.selection.id;
    }
    const stale=await handler(new Request('http://localhost/api/v1/research/contexts'+path+'/plan',{method:'POST',body:JSON.stringify({selectionId:oldSelection,options:{day:29}})}));
    assert.equal(stale.status,409);
    const replay=await invoke(path+'/suppliers',{}); assert.equal(replay.snapshot.id,suppliers.snapshot.id);
    const read=await (await handler(new Request('http://localhost/api/v1/research/contexts'+path))).json();
    assert.ok(read.latestPlan); assert.ok(read.capabilities.length);
    return {totals,communityStatus:community.status,claims:community.claims?.map(c=>({type:c.type,text:c.text,status:c.status}))};
  } finally {store.close();}
}
for(const type of ['男士平角内裤','手机壳']) test(`${type}全链路两次冻结重放的金额与观点业务结果一致`,async()=>{
  assert.deepEqual(await chain(type),await chain(type));
});
test('实时社区未授权后仍可主动使用明确仿真货源试算',async()=>{
  const result=await chain('男士平角内裤',async()=>({status:'authorization_required',response:{},error:{code:'AUTH_REQUIRED',message:'测试未授权',retryable:false}}));
  assert.equal(result.communityStatus,'authorization_required'); assert.equal(result.totals.length,2);
});
