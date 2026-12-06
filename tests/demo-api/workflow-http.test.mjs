import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {setupResearchMarket,contextInput} from './research-test-utils.mjs';
import {ResearchStore} from '../../server/demo-api/research-store.mjs';
import {createResearchFetch} from '../../server/demo-api/research-http.mjs';

const env=setupResearchMarket();after(env.cleanup);
const base='http://localhost/api/v1/research/contexts';

test('研究HTTP在服务重建后恢复同一链路，GET不重复调用社区和货源',async()=>{
  const db=join(env.dir,'workflow-resume.sqlite');
  let store=new ResearchStore(db),handler=createResearchFetch({store});
  const request=async(path,body)=>{
    const response=await handler(new Request(base+path,body===undefined?{}:{method:'POST',body:JSON.stringify(body)}));
    const value=await response.json();assert.ok(response.ok,JSON.stringify(value));return value;
  };
  try {
    const created=await request('',contextInput());
    const path='/'+created.contextId;
    const initial=await request(path);
    assert.ok(initial.workflow,'汇总应直接提供全链路状态');
    assert.equal(initial.workflow.status,'awaiting_community');
    await request(path+'/community',{action:'collect'});
    const community=await request(path);
    const claim=community.workflow.community.claims.find(item=>item.status==='supported_excerpt');
    assert.ok(claim);
    await request(path+'/suppliers',{tags:[{claimId:claim.id,text:'透气'}]});
    const sourced=await request(path);
    const candidate=sourced.workflow.suppliers.candidates.find(item=>!item.missing.length && item.conditions.meetsMoq && item.quote.unit==='条');
    assert.ok(candidate);
    const selected=await request(path+'/supplier-selection',{
      candidateId:candidate.id,snapshotId:sourced.workflow.suppliers.snapshotId,
      unitConversion:{purchaseUnit:'条',salesUnit:'三条装',purchaseUnitsPerSalesUnit:3,source:'simulation'},
    });
    const plan=await request(path+'/plan',{selectionId:selected.selection.id,options:{budgetCny:20000,shipping:'air',day:30}});
    const before=await request(path);
    assert.equal(before.workflow.status,'evaluated');
    assert.equal(before.workflow.evaluation.handoffId,plan.handoff.id);
    const storedCount=store.db.prepare('SELECT count(*) AS n FROM records').get().n;
    store.close();
    store=new ResearchStore(db);
    const unexpected=()=>{assert.fail('只读恢复不应触发外部适配器');};
    handler=createResearchFetch({store,communityAdapter:unexpected,supplierAdapter:unexpected});
    for(let i=0;i<2;i++) {
      const resumed=await request(path);
      assert.deepEqual(resumed.workflow,before.workflow);
      assert.equal(resumed.latestPlan.current,true);
    }
    assert.equal(store.db.prepare('SELECT count(*) AS n FROM records').get().n,storedCount);
    const raw=await request(path+'?view=evidence&snapshotId='+sourced.workflow.suppliers.snapshotId);
    assert.equal(raw.snapshot.id,sourced.workflow.suppliers.snapshotId);
    assert.equal(raw.workflow,undefined,'证据视图只返回指定快照');
  } finally {store.close();}
});

test('当前报价人工确认单位后可试算并恢复进度，原始候选持续保留缺项',async t=>{
  const store = new ResearchStore(':memory:');
  t.after(()=>store.close());
  const detailUrl = 'https://detail.1688.com/offer/123.html';
  const handler = createResearchFetch({store,supplierAdapter:async()=>({
    status:'ready',response:{model:{data:[
      {itemId:123,skuId:456,title:'男士平角内裤',currentPrice:8,quantityBegin:50,detailUrl},
      {itemId:124,skuId:457,title:'男士平角内裤',currentPrice:9,quantityBegin:50,detailUrl:'https://detail.1688.com/offer/124.html'},
    ]}},
  })});
  const request=async(path,body,headers)=>{
    const response=await handler(new Request(base+path,body===undefined?{}:{method:'POST',body:JSON.stringify(body),headers}));
    const value=await response.json();assert.ok(response.ok,JSON.stringify(value));return value;
  };
  const created=await request('',contextInput('男士平角内裤',{modes:{community:'simulation',sourcing:'live'}}));
  const path='/'+created.contextId;
  const sourced=await request(path+'/suppliers',{});
  const [candidate,otherCandidate]=sourced.candidates;
  assert.deepEqual(candidate.missing,['unit']);
  assert.equal((await request(path)).workflow.status,'needs_inputs');
  const selected=await request(path+'/supplier-selection',{
    candidateId:candidate.id,snapshotId:sourced.snapshot.id,
    unitConversion:{purchaseUnit:'条',salesUnit:'三条装',purchaseUnitsPerSalesUnit:3,source:'user_confirmed'},
    quoteUnitConfirmation:{unit:'条',evidenceUrl:detailUrl,note:'已从商品详情确认挂牌按条计价。'},
  });
  let read=await request(path);
  assert.equal(read.workflow.status,'awaiting_plan');
  assert.equal(read.workflow.nextAction.code,'calculate_plan');
  assert.equal(read.workflow.selection.quoteUnitConfirmation.candidateId,candidate.id);
  assert.deepEqual(read.workflow.suppliers.candidates[0].missing,['unit']);
  assert.equal(read.workflow.suppliers.candidates[0].quote.unit,null);

  const {id, ...selection}=selected.selection;
  const wrongCandidate=store.putRecord('selection',{...selection,candidateId:otherCandidate.id});
  store.setCurrent(created.contextId,'selection',wrongCandidate.id);
  assert.equal((await request(path)).workflow.status,'needs_inputs');
  store.putRecord('candidate',{...otherCandidate,id:undefined,missing:[],quote:{...otherCandidate.quote,unit:'条'}});
  assert.equal((await request(path)).workflow.status,'needs_inputs');
  store.setCurrent(created.contextId,'selection',id);

  const plan=await request(path+'/plan',{selectionId:id,options:{budgetCny:20000,shipping:'air',day:30}});
  read=await request(path);
  assert.equal(read.workflow.status,'evaluated');
  assert.equal(read.workflow.evaluation.handoffId,plan.handoff.id);
  assert.equal(read.workflow.evaluation.calculationInput.totalPurchaseCny,960);
  assert.equal(read.workflow.evaluation.sourceMap.unitConversion.kind,'user_confirmed');
  assert.deepEqual(read.workflow.suppliers.candidates[0].missing,['unit']);
  const evidence=await request(path+'?view=evidence&snapshotId='+sourced.snapshot.id);
  assert.equal(evidence.snapshot.payload.response.model.data[0].unit,undefined);

  await request(path+'/suppliers',{refresh:true},{'Idempotency-Key':'refresh-suppliers'});
  read=await request(path);
  assert.equal(read.workflow.status,'needs_inputs');
  assert.equal(read.workflow.selection.status,'stale');
  assert.equal(read.workflow.evaluation.current,false);
});
