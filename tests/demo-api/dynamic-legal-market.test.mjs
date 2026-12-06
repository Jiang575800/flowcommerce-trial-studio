import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import {setupResearchMarket} from './research-test-utils.mjs';
import {searchUsMarket} from '../../server/demo-api/us-market.mjs';
import {searchSimulatedMarket} from '../../server/demo-api/simulated-market.mjs';
import {loadMarketProduct} from '../../server/demo-api/market-product.mjs';
import {legalMetadata} from '../../server/demo-api/legal-screening.mjs';
import {getLegalStore} from '../../server/demo-api/legal-store.mjs';
import {createResearchContext} from '../../server/demo-api/research-context.mjs';
import {ResearchStore} from '../../server/demo-api/research-store.mjs';
import {calculateResearchPlan} from '../../server/demo-api/research-plan.mjs';
import {evaluateProductPlan} from '../../server/demo-api/product-plan.mjs';
import {legalFixture} from './legal-test-fixtures.mjs';
import {join} from 'node:path';

import {buildRulePack} from '../../server/demo-api/legal-rule-engine.mjs';

const env = setupResearchMarket();
after(env.cleanup);
const previousLegalPath = process.env.LEGAL_DB_PATH;
process.env.LEGAL_DB_PATH = join(env.dir, 'legal.sqlite');
const legalStore = getLegalStore();
after(() => {
  legalStore.close();
  if (previousLegalPath === undefined) delete process.env.LEGAL_DB_PATH;
  else process.env.LEGAL_DB_PATH = previousLegalPath;
});
const asin = number => `B${String(number).padStart(9, '0')}`;
const fact = (number, material = '普通材料') => ({asin: asin(number), attributes: {测试材质: material, 样品例外: false}, source: 'provided'});
const productFacts = [fact(1, '受限材料'), fact(3), fact(4)];
const checkedAt = new Date().toISOString();
function rulePack(market = 'US', category = "Men's Clothing", salt = '') {
  const fixture = legalFixture(market, category, checkedAt.slice(0, 10));
  for (const evidence of fixture.evidence) evidence.retrievedAt = checkedAt;
  fixture.evidence[0].title += salt;
  const pack = buildRulePack(fixture.input, fixture.draft, fixture.evidence, {now: () => checkedAt});
  legalStore.saveRulePack(pack);
  return pack;
}
const contextInput = (selectionRef, facts = productFacts) => ({query: '男士平角内裤', productType: '男士平角内裤', selectionRef,
  productFacts: facts, purchaseQuantity: 120, modes: {community: 'simulation', sourcing: 'simulation'}});

test('显式沿用当前离线规则版本时市场查询与引用保持一致', () => {
  const usVersion = legalMetadata('US').version;
  const us = searchUsMarket({query: '男士平角内裤', pageSize: 1, ruleVersion: usVersion});
  assert.equal(us.match.count, 105);
  assert.equal(us.products[0].selectionRef.ruleVersion, usVersion);
  assert.equal(us.legalScreening.version, usVersion);
  const jpVersion = legalMetadata('JP').version;
  const jp = searchSimulatedMarket({query: '手机壳', market: 'JP', platform: 'amazon', ruleVersion: jpVersion});
  assert.equal(jp.match.count, 1);
  assert.equal(jp.products[0].selectionRef.ruleVersion, jpVersion);
  assert.equal(jp.legalScreening.version, jpVersion);
});

test('旧规则引用失效继续返回409而不是误查在线规则库', () => {
  const reference = searchUsMarket({query: '男士平角内裤'}).products[0].selectionRef;
  assert.throws(() => loadMarketProduct({...reference, ruleVersion: 'stale'}), error => error.status === 409);
});

for (const [label, query] of [
  ['历史', input => searchUsMarket(input)],
  ['仿真', input => searchSimulatedMarket({...input, market: 'US', platform: 'amazon'})],
]) test(`${label}在线禁令与缺属性在全量统计、分页和价格之前过滤`, () => {
  const {version: ruleVersion} = rulePack();
  const first = query({query: '男士平角内裤', ruleVersion, productFacts, pageSize: 1});
  assert.equal(first.match.count, 2);
  assert.deepEqual(first.pagination, {page: 1, pageSize: 1, total: 2});
  assert.deepEqual(first.metrics, {pricedCount: 2, priceP25: 12.25, priceMedian: 12.5, priceP75: 12.75,
    purchaseSignalCount: 2, purchaseTiers: [{value: 100, count: 2}]});
  assert.equal(first.products[0].asin, asin(4));
  assert.equal(first.products[0].legal.status, 'not_flagged');
  assert.equal(first.products[0].selectionRef.ruleVersion, ruleVersion);
  assert.equal(first.legalScreening.version, ruleVersion);
  assert.notEqual(first.legalScreening.mode, 'offline');
  assert.deepEqual([first.legalScreening.rawCount, first.legalScreening.excludedCount,
    first.legalScreening.needsReviewCount, first.legalScreening.retainedCount], [105, 1, 102, 2]);
  assert.equal(first.legalScreening.examples.excluded[0].asin, asin(1));
  assert.equal(first.legalScreening.examples.needsReview[0].asin, asin(2));
  const second = query({query: '男士平角内裤', ruleVersion, productFacts, pageSize: 1, page: 2});
  assert.equal(second.products[0].asin, asin(3));
  assert.deepEqual(second.metrics, first.metrics);
  assert.equal(first.entryScreening.legalRuleVersion, ruleVersion);
});

test('空集与日本分区仍携带选择的在线版本并检查完整属性请求', () => {
  const {version: ruleVersion} = rulePack('JP', 'Accessories');
  const jp = searchSimulatedMarket({query: '手机壳', market: 'JP', platform: 'amazon', ruleVersion, productFacts: [fact(106)]});
  assert.equal(jp.match.count, 1);
  assert.equal(jp.products[0].selectionRef.ruleVersion, ruleVersion);
  const empty = searchSimulatedMarket({query: 'unmatched', market: 'JP', platform: 'amazon', ruleVersion});
  assert.equal(empty.legalScreening.version, ruleVersion);
  assert.equal(empty.legalScreening.rawCount, 0);
  assert.throws(() => searchSimulatedMarket({query: 'unmatched', market: 'JP', platform: 'amazon', ruleVersion,
    productFacts: [{...fact(106), attributes: {测试材质: true}}]}), error => error.status === 400);
});

test('动态新增属性按所选包校验且规范化摘要在回读时保持一致', () => {
  const {version: ruleVersion} = rulePack();
  const selected = searchUsMarket({query: '男士平角内裤', ruleVersion, productFacts}).products[0];
  const reordered = [{asin: asin(4), source: 'provided', attributes: {样品例外: false, 测试材质: ' 普通材料 '}}];
  const loaded = loadMarketProduct({...selected.selectionRef, productFacts: reordered});
  assert.equal(loaded.legal.status, 'not_flagged');
  assert.deepEqual(loaded.selectionRef, selected.selectionRef);
  assert.equal(loaded.legalMetadata.version, ruleVersion);
  assert.throws(() => loadMarketProduct({...selected.selectionRef, productFacts: [fact(4, '受限材料')]}), error => error.status === 409);
  assert.throws(() => loadMarketProduct({...selected.selectionRef, productFacts: []}), error => error.status === 409);
});

test('008查询重查及ASIN归属校验持续绑定在线版本和完整筛后分母', t => {
  const store = new ResearchStore(':memory:'); t.after(() => store.close());
  const {version: ruleVersion} = rulePack();
  const market = searchUsMarket({query: '男士平角内裤', ruleVersion, productFacts, pageSize: 1});
  const {context, status} = createResearchContext(store, contextInput(market.products[0].selectionRef));
  assert.equal(status, 'ready');
  assert.equal(context.selectionRef.ruleVersion, ruleVersion);
  assert.equal(context.marketSnapshot.legalScreening.version, ruleVersion);
  assert.equal(context.marketSnapshot.match.count, 2);
  assert.equal(context.marketSnapshot.legalScreening.needsReviewCount, 102);
  assert.deepEqual(context.marketSnapshot.metrics, market.metrics);
});

test('在线方案显示真实规则模式并继续保留费用与试销仿真边界', () => {
  const {version: ruleVersion} = rulePack();
  const loaded = loadMarketProduct({sourceAsin: asin(4), market: 'US', platform: 'amazon', sourceMode: 'historical', ruleVersion, productFacts});
  const plan = evaluateProductPlan(loaded);
  assert.equal(plan.audit.legalCoverage, 'limited_online');
  assert.equal(plan.audit.legalMetadata.version, ruleVersion);
  assert.equal(plan.audit.complianceApproval, false);
  assert.equal(plan.audit.simulationOnly, true);
  assert.equal(plan.audit.marketRatesVerified, false);
  assert.ok(plan.audit.boundaries.some(text => text.includes('不是当地费率')));
});

test('跨国、撤回及过期规则在查询、空集和商品回读中拒绝且不回退离线', () => {
  const pack = rulePack('US', "Men's Clothing", '有效性校验');
  const query = {query: '男士平角内裤', ruleVersion: pack.version, productFacts};
  const ref = searchUsMarket(query).products[0].selectionRef;
  assert.throws(() => searchSimulatedMarket({query: 'unmatched', market: 'JP', platform: 'amazon', ruleVersion: pack.version}), error => error.status === 409);
  const savedNow = legalStore.now;
  try {
    legalStore.now = () => new Date(Date.parse(pack.validUntil) + 1000).toISOString();
    assert.throws(() => searchUsMarket({...query, query: 'unmatched'}), error => error.status === 409);
    assert.throws(() => loadMarketProduct({...ref, productFacts}), error => error.status === 409);
  } finally { legalStore.now = savedNow; }
  legalStore.revokeRulePack(pack.version, '测试撤回');
  assert.throws(() => searchUsMarket(query), error => error.status === 409);
  assert.throws(() => loadMarketProduct({...ref, productFacts}), error => error.status === 409);
  assert.throws(() => searchUsMarket({query: 'unmatched', ruleVersion: `online-${'f'.repeat(64)}`}), error => error.code === 'LEGAL_RULE_PACK_NOT_FOUND');
});

test('已冻结008待核上下文在方案短路前也拒绝后来撤回的规则', t => {
  const store = new ResearchStore(':memory:'); t.after(() => store.close());
  const {version: ruleVersion} = rulePack('US', "Men's Clothing", '待核上下文撤回');
  const loaded = loadMarketProduct({sourceAsin: asin(4), market: 'US', platform: 'amazon', sourceMode: 'historical', ruleVersion});
  const {context, status} = createResearchContext(store, contextInput(loaded.selectionRef, []));
  assert.equal(status, 'blocked');
  legalStore.revokeRulePack(ruleVersion, '测试撤回待核版本');
  assert.throws(() => calculateResearchPlan(store, context, {selectionId: 'unused'}), error => error.status === 409);
});
