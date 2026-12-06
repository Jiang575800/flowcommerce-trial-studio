import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateProductPlan} from '../../server/demo-api/product-plan.mjs';

const defaults = {demand: 20, profitability: 20, entryOpportunity: 15, differentiation: 15, replicability: 10, supplyChain: 10, growth: 5, operationalRisk: 5};
const weightsFor = key => Object.fromEntries(Object.keys(defaults).map(item => [item, item === key ? 100 : 0]));
const context = () => ({
  product: {asin: 'B0SCORE001', title: 'Cotton men boxer briefs', category: 'Men Clothing', price: 20, purchaseSignal: '100+ bought', stars: 4.5, reviews: 1000},
  selectionRef: {sourceAsin: 'B0SCORE001', market: 'US', platform: 'amazon', sourceMode: 'historical', sourceVersion: 'kaggle-v17', ruleVersion: 'fixture-legal-v1'},
  legal: {status: 'not_flagged', coverage: 'limited_offline'},
});
const options = {quantity: 100, budgetCny: 20000, day: 7};
const rankVariants = result => result.comparison.ranking.map(row => result.plans.find(p => p.planId === row.planId).variant);
const scores = result => result.plans.map(p => p.scoring.factors.map(f => [f.key, f.score]));

test('商品方案默认八因素评分可解释，原两方案顺序和默认权重保留', () => {
  const result = evaluateProductPlan(context(), options);
  assert.deepEqual(result.plans.map(p => p.variant), ['base', 'improved']);
  assert.deepEqual(result.comparison.weights, defaults);
  assert.equal(result.comparison.simulationOnly, true);
  assert.equal(result.comparison.scope, 'same_product_variants');
  assert.equal(result.comparison.ranking.length, 2);
  for (const plan of result.plans) {
    assert.equal(plan.scoring.factors.length, 8);
    assert.equal(plan.scoring.eligible, true);
    for (const factor of plan.scoring.factors) {
      assert.equal(factor.simulated, true);
      assert.equal(factor.realEvidenceComplete, false);
      assert.ok(factor.formula.length > 0);
      assert.ok(factor.inputs.length > 0);
      assert.ok(factor.missingEvidence.length > 0);
      assert.ok(factor.inputs.every(input => input.source));
    }
    assert.ok(Math.abs(plan.scoring.totalScore - plan.scoring.factors.reduce((v, f) => v + f.weightedContribution, 0)) < 1e-10);
  }
  assert.equal(result.summary.recommendedPlanId, result.comparison.ranking[0].planId);
});

test('盈利优先与差异化优先反转排名，权重不改变经济方案及试销轨迹', () => {
  const profit = evaluateProductPlan(context(), {...options, scoring: {weights: weightsFor('profitability')}});
  const difference = evaluateProductPlan(context(), {...options, scoring: {weights: weightsFor('differentiation')}});
  assert.deepEqual(rankVariants(profit), ['base', 'improved']);
  assert.deepEqual(rankVariants(difference), ['improved', 'base']);
  assert.notEqual(profit.summary.recommendedPlanId, difference.summary.recommendedPlanId);
  assert.notEqual(profit.comparison.comparisonId, difference.comparison.comparisonId);
  for (let i = 0; i < profit.plans.length; i++) {
    const {scoring: a, ...physicalA} = profit.plans[i];
    const {scoring: b, ...physicalB} = difference.plans[i];
    assert.deepEqual(physicalA, physicalB);
  }
  assert.deepEqual(scores(profit), scores(difference));
});

test('缺证用显式仿真假设，市场假设共享且改进覆盖不提高转化', () => {
  const result = evaluateProductPlan(context(), {...options, scoring: {
    marketAssumptions: {monthlyDemandUnits: 800, painSeverity: 0.5},
    planAssumptions: {improved: {solutionCoverage: 0.9, implementationConfidence: 0.8}},
  }});
  const [base, improved] = result.plans;
  const factor = (p, key) => p.scoring.factors.find(f => f.key === key);
  assert.equal(factor(base, 'demand').score, factor(improved, 'demand').score);
  assert.ok(Math.abs(factor(improved, 'differentiation').score - 36) < 1e-10);
  assert.equal(base.economics.conversionRate, improved.economics.conversionRate);
  assert.equal(factor(improved, 'differentiation').realEvidenceComplete, false);
  assert.ok(factor(improved, 'differentiation').inputs.some(i => i.source.kind === 'user_supplied_simulation'));
});

test('历史评论购买档位不能进入评分，观察日和坏情景不泄漏未来业绩', () => {
  const original = evaluateProductPlan(context(), options);
  const changed = context();
  Object.assign(changed.product, {reviews: 9999999, stars: 1, purchaseSignal: '999999+ bought'});
  assert.deepEqual(scores(evaluateProductPlan(changed, options)), scores(original));
  const later = evaluateProductPlan(context(), {...options, day: 30, scenario: 'returns'});
  assert.deepEqual(scores(later), scores(original));
  assert.notDeepEqual(later.plans.map(p => p.trial), original.plans.map(p => p.trial));
});

test('高权重不能覆盖法规、缺资料、预算、MOQ、接货、CPC与试销止损门槛', () => {
  const scoring = {weights: weightsFor('differentiation')};
  for (const status of ['excluded', 'needs_review']) {
    const ctx = context();
    ctx.legal.status = status;
    const result = evaluateProductPlan(ctx, {...options, scoring});
    assert.equal(result.status, 'blocked');
    assert.equal(result.summary.recommendedPlanId, null);
    assert.deepEqual(result.comparison.ranking, []);
  }
  const unknown = context();
  unknown.product.title = 'Garden hose';
  assert.deepEqual(evaluateProductPlan(unknown, {...options, scoring}).comparison.ranking, []);
  for (const overrides of [
    {budgetCny: 0}, {quantity: 1}, {assumptions: {cpcUsd: 100}},
    {assumptions: {sea: {rateCnyPerKg: 6, minimumBillableKg: 100, maxAcceptedKg: 1, transitDays: 32}}},
    {assumptions: {lossLimitCny: 1}},
  ]) {
    const result = evaluateProductPlan(context(), {...options, ...overrides, scoring});
    assert.deepEqual(result.comparison.ranking, []);
    assert.equal(result.summary.recommendedPlanId, null);
    assert.ok(result.plans.every(p => p.scoring.eligible === false && p.scoring.rank === null));
  }
});

test('无声补权重、非法比率与未知字段被拒绝', () => {
  for (const scoring of [
    null, [], {weights: {demand: 100}}, {weights: {...defaults, demand: -20}},
    {weights: {...defaults, demand: NaN}}, {weights: weightsFor('missing')},
    {weights: {...defaults, demand: 21}}, {weights: {...defaults, extra: 0}},
    {marketAssumptions: {monthlyDemandUnits: '600'}}, {marketAssumptions: {previousPeriodDemandUnits: 0}},
    {planAssumptions: {improved: {solutionCoverage: 1.1}}}, {planAssumptions: {other: {}}}, {totalScore: 99},
  ]) assert.throws(() => evaluateProductPlan(context(), {...options, scoring}), error => error.status === 400);
});

test('未填写预算和数量时来源是演示默认，明确填写才标为用户输入', () => {
  const automatic = evaluateProductPlan(context());
  const explicit = evaluateProductPlan(context(), {quantity: 100, budgetCny: 20000});
  const get = (result, key) => result.plans[0].scoring.factors.flatMap(f => f.inputs).find(i => i.key === key);
  for (const key of ['quantity', 'budgetCny']) {
    assert.equal(get(automatic, key).source.kind, 'demo_default');
    assert.equal(get(automatic, key).simulated, true);
    assert.equal(get(explicit, key).source.kind, 'user_input');
    assert.equal(get(explicit, key).simulated, false);
  }
  assert.deepEqual(scores(automatic), scores(explicit));
});
