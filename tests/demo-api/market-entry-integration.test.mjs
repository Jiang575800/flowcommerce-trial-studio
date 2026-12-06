import assert from 'node:assert/strict';
import {test, after} from 'node:test';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, writeFileSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {demoFetch} from '../../server/demo-api/http.mjs';
import {searchUsMarket} from '../../server/demo-api/us-market.mjs';
import {searchSimulatedMarket} from '../../server/demo-api/simulated-market.mjs';
import {loadMarketProduct} from '../../server/demo-api/market-product.mjs';
import {ResearchStore} from '../../server/demo-api/research-store.mjs';
import {createResearchContext, readResearchContext} from '../../server/demo-api/research-context.mjs';
import {setupResearchMarket} from './research-test-utils.mjs';

const dir = mkdtempSync(join(tmpdir(), 'market-entry-integration-'));
const dbPath = join(dir, 'source.sqlite');
process.env.US_MARKET_DB_PATH = dbPath;
after(() => rmSync(dir, {recursive:true, force:true}));
const asin = id => `B${String(id).padStart(9, '0')}`;
const csv = ['asin,title,stars,reviews,price,category_id,boughtInLastMonth'];
for (let i=1;i<=12;i++) csv.push(`${asin(i)},Entry Cotton Stretch Briefs ${i},4.5,0,25,110,${i<=4 ? 100 : 0}`);
for (let i=13;i<=22;i++) csv.push(`${asin(i)},Entry Ceramic Cup ${i},4.2,8,40,170,${i<=15 ? 50 : 0}`);
csv.push(`${asin(23)},Entry Cotton Stretch Briefs Unknown,0,0,0,110,0`,
  `${asin(24)},Entry Charcoal Wood,4.9,9000,999,170,9000`,
  `${asin(25)},Entry Charcoal Unknown,4.9,8000,888,170,8000`);
writeFileSync(join(dir,'products.csv'),csv.join('\n')+'\n');
writeFileSync(join(dir,'categories.csv'),"id,category_name\n110,Men's Clothing\n170,Kitchen & Dining\n");
execFileSync('python3',[fileURLToPath(new URL('../../scripts/seed-us-market.py',import.meta.url)),
  '--products',join(dir,'products.csv'),'--categories',join(dir,'categories.csv'),'--output',dbPath]);
const productFacts = [{asin:asin(24),attributes:{'商品类型':'木炭','原料':'非竹木材','工艺':'直接烧制'},source:'provided'}];

test('HTTP法规后完整聚合，跨页推荐相同且来源与代表商品可回查', async () => {
  const before=readFileSync(dbPath);
  const response=await demoFetch(new Request('http://localhost/api/v1/research/us-market',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({query:'entry',productFacts,pageSize:1})}));
  assert.equal(response.status,200);
  const first=await response.json();
  const last=searchUsMarket({query:'entry',productFacts,page:30,pageSize:1});
  assert.ok(first.entryScreening, '历史接口应提供切入点分析');
  const entry=first.entryScreening;
  assert.equal(entry.status,'leads_available');
  assert.equal(entry.analyzedCount,23);
  assert.deepEqual(entry,last.entryScreening);
  assert.deepEqual(entry.scope,{rawCount:25,excludedCount:1,needsReviewCount:1,retainedCount:23});
  assert.equal(entry.source.month,'2023-09');
  assert.equal(entry.source.market,'US');
  assert.equal(entry.source.platform,'amazon');
  assert.match(entry.source.productsSha256,/^[a-f0-9]{64}$/);
  assert.match(entry.factsDigest,/^[a-f0-9]{64}$/);
  assert.equal(entry.directions.reduce((n,d)=>n+d.metrics.sampleCount,0),23);
  const cotton=entry.directions.find(d=>d.metrics.sampleCount===12);
  assert.equal(cotton.metrics.positivePurchaseCount,4);
  assert.equal(cotton.metrics.knownReviewCount,0);
  assert.equal(cotton.metrics.reviewMedian,null);
  assert.equal(cotton.status,'research_candidate');
  for (const d of entry.directions) for (const p of d.representatives) {
    assert.ok(![asin(24),asin(25)].includes(p.asin));
    assert.equal(loadMarketProduct({...p.selectionRef,productFacts}).product.asin,p.asin);
  }
  assert.deepEqual(readFileSync(dbPath),before);
});

test('没有匹配和全部待核分别报告，不把证据缺失当成低竞争', () => {
  const empty=searchUsMarket({query:'notfound'}).entryScreening;
  assert.ok(empty);
  assert.equal(empty.status,'no_match');
  assert.deepEqual(empty.directions,[]);
  const blocked=searchUsMarket({query:'charcoal'}).entryScreening;
  assert.equal(blocked.status,'no_retained_candidates');
  assert.equal(blocked.analyzedCount,0);
  assert.equal(blocked.scope.needsReviewCount,2);
  assert.ok(blocked.missingEvidence.length);
});

test('仿真法规属性不会参与真实切入点判断且来源摘要涵盖全部属性', () => {
  const normal=searchUsMarket({query:'entry',productFacts}).entryScreening;
  const changed=searchUsMarket({query:'entry',productFacts:[{...productFacts[0],attributes:{'商品类型':'木炭','原料':'椰壳','工艺':'直接烧制'}}]}).entryScreening;
  assert.ok(normal);
  assert.notEqual(normal.factsDigest,changed.factsDigest);
  const result=searchUsMarket({query:'entry',productFacts:[{...productFacts[0],source:'simulation'}]}).entryScreening;
  assert.equal(result.status,'unsupported_simulated_facts');
  assert.equal(result.analyzedCount,0);
  assert.deepEqual(result.directions,[]);
});

test('008保存完整市场分析且回读一致，不从所选单品计算', () => {
  const market=searchUsMarket({query:'entry',productFacts,pageSize:1});
  const store=new ResearchStore(':memory:');
  try {
    const {context}=createResearchContext(store,{query:'entry',productType:'测试商品',purchaseQuantity:20,
      selectionRef:market.products[0].selectionRef,productFacts,modes:{community:'recorded',sourcing:'live'}});
    assert.ok(context.marketSnapshot.entryScreening);
    assert.deepEqual(context.marketSnapshot.entryScreening,market.entryScreening);
    assert.deepEqual(readResearchContext(store,context.id).context.marketSnapshot.entryScreening,market.entryScreening);
  } finally {store.close();}
});

test('仿真市场明确不支持真实切入点，不补当地销量价格', () => {
  const env=setupResearchMarket();
  try {
    const result=searchSimulatedMarket({query:'手机壳',market:'JP',platform:'amazon'}).entryScreening;
    assert.ok(result);
    assert.equal(result.status,'unsupported_simulated_market');
    assert.equal(result.analyzedCount,0);
    assert.deepEqual(result.directions,[]);
    assert.equal(result.source.market,'US');
    assert.equal(result.source.currency,'USD');
  } finally {env.cleanup();}
});
