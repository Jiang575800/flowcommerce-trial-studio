import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {setupResearchMarket, contextInput} from './research-test-utils.mjs';
import {ResearchStore} from '../../server/demo-api/research-store.mjs';
import {createResearchContext, readResearchContext} from '../../server/demo-api/research-context.mjs';
import {searchUsMarket} from '../../server/demo-api/us-market.mjs';
import {loadMarketProduct} from '../../server/demo-api/market-product.mjs';
const env = setupResearchMarket(); after(env.cleanup);
const store = new ResearchStore(':memory:'); after(() => store.close());

test('研究保留原市场统计、日期和分区，回读一致且母库只读', () => {
  const before = readFileSync(env.sourcePath);
  for (const type of ['男士平角内裤','手机壳']) {
    const {context,status} = createResearchContext(store, contextInput(type));
    assert.equal(status,'ready'); assert.equal(context.marketSnapshot.snapshot.month,'2023-09');
    assert.equal(context.selectionRef.market,type === '手机壳' ? 'JP' : 'US');
    assert.deepEqual(readResearchContext(store,context.id).context,context);
  }
  assert.deepEqual(readFileSync(env.sourcePath),before);
});
test('完整筛选统计覆盖非首页商品，不凭单条推导分母', () => {
  const market = searchUsMarket({query:'男士平角内裤',page:6,pageSize:20});
  const {context} = createResearchContext(store,contextInput('男士平角内裤',{selectionRef:market.products[0].selectionRef}));
  assert.equal(context.marketSnapshot.match.count,105); assert.deepEqual(context.marketSnapshot.metrics,market.metrics);
  assert.throws(() => createResearchContext(store,contextInput('男士平角内裤',{query:'手机壳'})),e=>e.code==='INVALID_RESEARCH_INPUT');
});
test('未知中文类型允许明确输入，但错误来源、数量、未知字段必须拒绝', () => {
  assert.equal(createResearchContext(store,contextInput('男士平角内裤',{productType:'自选中文商品'})).context.productType,'自选中文商品');
  for (const patch of [{productFacts:null},{purchaseQuantity:'120'},{productType:'boxer'},{extra:true},{modes:{community:'live',sourcing:'bogus'}}]) {
    assert.throws(() => createResearchContext(store,contextInput('男士平角内裤',patch)),e=>e.code==='INVALID_RESEARCH_INPUT');
  }
  const input = contextInput(); input.selectionRef.sourceVersion='stale';
  assert.throws(()=>createResearchContext(store,input),e=>e.status===409);
  const forged=contextInput(); forged.selectionRef.market='JP';
  assert.throws(()=>createResearchContext(store,forged),e=>e.status===400);
});

test('完整productFacts影响筛后分母，法规排除与待核均保留为blocked研究',()=>{
  for (const productFacts of [[],[{asin:'B000000107',attributes:{'商品类型':'木炭','原料':'非竹木材','工艺':'直接烧制'},source:'provided'}],
    [{asin:'B000000107',attributes:{'商品类型':'木炭','原料':'椰壳','工艺':'直接烧制'},source:'simulation'}]]) {
    const product=loadMarketProduct({sourceAsin:'B000000107',market:'US',platform:'amazon',sourceMode:'historical',productFacts});
    const input=contextInput('男士平角内裤',{query:'sample',productType:'木炭',selectionRef:product.selectionRef,productFacts});
    const result=createResearchContext(store,input), market=searchUsMarket({query:'sample',productFacts});
    assert.deepEqual(result.context.marketSnapshot.metrics,market.metrics);
    assert.equal(result.context.marketSnapshot.match.count,market.match.count);
    assert.equal(result.status,product.legal.status==='not_flagged'?'ready':'blocked');
    if(productFacts.length) assert.throws(()=>createResearchContext(store,{...input,productFacts:[]}),e=>e.status===409);
  }
});

test('用户所选市场方向与代表商品一起冻结，不接受客户端方向统计', () => {
  const market=searchUsMarket({query:'男士平角内裤',pageSize:100});
  const direction=market.entryScreening.directions[0];
  const input=contextInput('男士平角内裤',{
    selectionRef:direction.representatives[0].selectionRef,entryDirectionId:direction.id,
  });
  const {context}=createResearchContext(store,input);
  assert.equal(context.selectedDirection.id,direction.id);
  assert.equal(context.selectedDirection.metrics.sampleCount,direction.metrics.sampleCount);
  assert.equal(context.selectedDirection.representatives[0].asin,context.selectionRef.sourceAsin);
  assert.deepEqual(readResearchContext(store,context.id).context.selectedDirection,direction);
  direction.metrics.sampleCount=99999;
  assert.notEqual(readResearchContext(store,context.id).context.selectedDirection.metrics.sampleCount,99999);
  assert.throws(()=>createResearchContext(store,{...input,selectedDirection:direction}),e=>e.code==='INVALID_RESEARCH_INPUT');
});

test('方向与商品错配、非法方向或仿真市场方向不得创建误导研究', () => {
  const market=searchUsMarket({query:'男士平角内裤',pageSize:100});
  const direction=market.entryScreening.directions[0],other=market.entryScreening.directions[1];
  const memberAsins=new Set(direction.representatives.map(row=>row.asin));
  const nonRepresentative=market.products.find(row=>!memberAsins.has(row.asin) &&
    row.price>=direction.priceBand.lowerInclusive && row.price<direction.priceBand.upperExclusive);
  assert.ok(nonRepresentative);
  const before=store.db.prepare("SELECT count(*) AS n FROM records WHERE kind='context'").get().n;
  for(const input of [
    contextInput('男士平角内裤',{entryDirectionId:'entry-missing'}),
    contextInput('男士平角内裤',{entryDirectionId:null}),
    contextInput('男士平角内裤',{entryDirectionId:direction.id,selectionRef:other.representatives[0].selectionRef}),
    contextInput('男士平角内裤',{entryDirectionId:direction.id,selectionRef:nonRepresentative.selectionRef}),
    contextInput('手机壳',{entryDirectionId:direction.id}),
  ]) assert.throws(()=>createResearchContext(store,input),e=>e.code==='INVALID_RESEARCH_INPUT' && e.field==='entryDirectionId');
  assert.equal(store.db.prepare("SELECT count(*) AS n FROM records WHERE kind='context'").get().n,before);
});

test('未指定方向的旧上下文回读仍有效且不会自动冒充方向选择', () => {
  const {context}=createResearchContext(store,contextInput());
  assert.equal(context.selectedDirection,null);
  const old={...context,id:undefined};delete old.selectedDirection;
  const legacy=store.createContext(old);
  const read=readResearchContext(store,legacy.id);
  assert.equal(read.context.selectedDirection,undefined);
  assert.equal(read.workflow.market.selectedDirection,null);
  assert.equal(read.workflow.status,'awaiting_community');
});

test('同版本母表源文件或完整筛选事实变化后拒绝旧方向引用', () => {
  const market=searchUsMarket({query:'男士平角内裤',pageSize:1});
  const direction=market.entryScreening.directions[0];
  const input=contextInput('男士平角内裤',{
    selectionRef:direction.representatives[0].selectionRef,entryDirectionId:direction.id,
  });
  const db=new DatabaseSync(env.sourcePath);
  const original=db.prepare('SELECT products_sha256 FROM market_snapshot').get().products_sha256;
  try {
    db.prepare('UPDATE market_snapshot SET products_sha256=?').run('f'.repeat(64));
    assert.throws(()=>createResearchContext(store,input),e=>e.code==='INVALID_RESEARCH_INPUT' && e.field==='entryDirectionId');
  } finally {
    db.prepare('UPDATE market_snapshot SET products_sha256=?').run(original);
    db.close();
  }
  const productFacts=[{asin:'B000000107',attributes:{'商品类型':'木炭','原料':'椰壳'},source:'provided'}];
  assert.throws(()=>createResearchContext(store,{...input,productFacts}),e=>e.code==='INVALID_RESEARCH_INPUT' && e.field==='entryDirectionId');
  const fresh=searchUsMarket({query:input.query,productFacts});
  const updated=fresh.entryScreening.directions.find(row=>row.representatives.some(item=>item.asin===input.selectionRef.sourceAsin));
  const created=createResearchContext(store,{...input,productFacts,entryDirectionId:updated.id});
  assert.equal(created.context.selectedDirection.id,updated.id);
});
