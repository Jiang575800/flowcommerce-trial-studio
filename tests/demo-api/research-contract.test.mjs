import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import {setupResearchMarket, contextInput} from './research-test-utils.mjs';
import {ResearchStore} from '../../server/demo-api/research-store.mjs';
import {createResearchFetch} from '../../server/demo-api/research-http.mjs';
const env=setupResearchMarket(); after(env.cleanup);
const store=new ResearchStore(':memory:'); after(()=>store.close());
const fetchResearch=createResearchFetch({store});
const base='http://localhost/api/v1/research/contexts';
async function post(path,input,headers={}) { return fetchResearch(new Request(base+path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(input)})); }

test('研究HTTP创建201、回读200、幂等复用和冲突',async()=>{
  const input=contextInput();
  const first=await post('',input,{'Idempotency-Key':'create-one'}); assert.equal(first.status,201);
  const value=await first.json(); assert.ok(value.requestId); assert.equal(value.revision,1);
  const again=await (await post('',input,{'Idempotency-Key':'create-one'})).json(); assert.equal(again.contextId,value.contextId);
  assert.equal((await post('',{...input,purchaseQuantity:121},{'Idempotency-Key':'create-one'})).status,409);
  const read=await fetchResearch(new Request(base+'/'+value.contextId)); assert.equal(read.status,200); assert.equal((await read.json()).context.productType,input.productType);
});
test('HTTP拒绝未知字段、非法JSON、超限正文和跨源，且无需联网',async()=>{
  for (const [body,status] of [['{',400],['x'.repeat(65537),413]]) {
    const response=await fetchResearch(new Request(base,{method:'POST',body})); assert.equal(response.status,status);
  }
  assert.equal((await post('',{...contextInput(),price:1})).status,400);
  assert.equal((await post('',contextInput(),{Origin:'https://other.example'})).status,403);
  assert.equal((await post('',contextInput(),{'Idempotency-Key':'bad key'})).status,400);
  assert.equal((await fetchResearch(new Request(base+'/unknown'))).status,404);
  assert.equal((await fetchResearch(new Request(base+'/unknown?view=wrong'))).status,404);
});

test('深层JSON按输入错误拒绝，慢正文在整体截止内返回',async()=>{
  const nested='{"x":'+'['.repeat(10000)+'0'+']'.repeat(10000)+'}';
  assert.equal((await fetchResearch(new Request(base,{method:'POST',body:nested}))).status,400);
  const bounded=createResearchFetch({store,deadlineMs:10});
  const response=await bounded(new Request(base,{method:'POST',body:new ReadableStream({start(){}}),duplex:'half'}));
  assert.equal(response.status,400); assert.equal((await response.json()).code,'INVALID_RESEARCH_INPUT');
});

test('排队创建到期不能宣称201已创建',async()=>{
  const local=new ResearchStore(':memory:');let release;
  const hold=local.runOperation('create',{},'hold',false,()=>new Promise(resolve=>{release=resolve;}));
  await new Promise(resolve=>setImmediate(resolve));
  const bounded=createResearchFetch({store:local,deadlineMs:10});
  try {
    const response=await bounded(new Request(base,{method:'POST',body:JSON.stringify(contextInput())}));
    assert.equal(response.status,200);const result=await response.json();assert.equal(result.status,'timeout');assert.equal(result.contextId,undefined);
  } finally {release({});await hold;local.close();}
});

test('六入口字段白名单、快照视图和实际取消保持合同',async()=>{
  const created=await (await post('',contextInput(),{'Idempotency-Key':'six-endpoints'})).json();const path='/'+created.contextId;
  for(const action of ['community','suppliers','supplier-selection','plan']) {
    const response=await post(path+'/'+action,{unknown:true});assert.equal(response.status,400,action);
    assert.equal((await response.json()).code,'INVALID_RESEARCH_INPUT');
  }
  for(const query of ['?unknown=x','?view=evidence','?view=summary&snapshotId=x','?view=summary&view=evidence']) {
    assert.equal((await fetchResearch(new Request(base+path+query))).status,400);
  }
  assert.equal((await post(path+'/suppliers',{refresh:true})).status,400);
  const local=new ResearchStore(':memory:');let calls=0;
  const bounded=createResearchFetch({store:local,deadlineMs:10,supplierAdapter:()=>{calls++;return new Promise(()=>{});}});
  try {
    const make=await bounded(new Request(base,{method:'POST',body:JSON.stringify(contextInput('男士平角内裤',{modes:{community:'simulation',sourcing:'live'}}))}));
    const ctx=await make.json();
    for(let i=0;i<2;i++) {
      const response=await bounded(new Request(base+'/'+ctx.contextId+'/suppliers',{method:'POST',headers:{'Idempotency-Key':'bounded'},body:'{}'}));
      assert.equal(response.status,200);assert.equal((await response.json()).status,'timeout');
    }
    assert.equal(calls,1);
  } finally {local.close();}
});
