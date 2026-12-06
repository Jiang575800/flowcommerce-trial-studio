import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SCORE_WEIGHTS, SCORING_VERSION, validateScoringOptions, compareProductPlans } from '../../server/demo-api/plan-scoring.mjs';

const weightsFor = key => Object.fromEntries(Object.keys(DEFAULT_SCORE_WEIGHTS).map(name => [name, name === key ? 100 : 0]));
const input = (scoring = {}) => ({ quantity: 100, budgetCny: 10000, scoring: validateScoringOptions(scoring), assumptions: {} });
const plan = (variant = 'base', changes = {}) => ({
  planId: `plan:${variant}`, variant, status: 'ready', reasons: [],
  assumptions: { productionDays: 15, returnRate: 0.05, fxCnyPerUsd: 7 },
  economics: { salePriceUsd: 20, salePriceCny: 140, contributionAfterAdsCny: variant === 'base' ? 25 : 20,
    fixedCostCny: 100, peakCashCny: 2000, preparationDays: 45 },
  trial: { action: 'observe', totalOrders: 0, adSpendCny: 0 }, ...changes,
});
const compare = (plans = [plan(), plan('improved')], scoring = {}) => compareProductPlans(plans, input(scoring), { priceSource: { source: 'mother_table', sourceAsin: 'TESTASIN' }, selectionRef: { sourceAsin: 'TESTASIN' } });
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} ≠ ${expected}`);

test('八因素默认权重与独立手算结果一致，归一化锚点明确属于演示规则', () => {
  assert.equal(SCORING_VERSION, 'eight-factor-demo-v1');
  assert.deepEqual(DEFAULT_SCORE_WEIGHTS, { demand: 20, profitability: 20, entryOpportunity: 15, differentiation: 15, replicability: 10, supplyChain: 10, growth: 5, operationalRisk: 5 });
  const { plans, comparison } = compare();
  const scored = plans[0].scoring;
  const expected = { demand: 67.5, profitability: 400 / 7, entryOpportunity: 40, differentiation: 21.6,
    replicability: 57.5, supplyChain: 89.4, growth: 800 / 11, operationalRisk: 74 };
  assert.equal(scored.factors.length, 8);
  for (const factor of scored.factors) {
    close(factor.score, expected[factor.key]);
    close(factor.weightedContribution, expected[factor.key] * DEFAULT_SCORE_WEIGHTS[factor.key] / 100);
    assert.equal(factor.formulaSource.calibrated, false);
    assert.equal(factor.formulaSource.kind, 'demo_policy');
    assert.ok(factor.formula.length > 10);
  }
  close(scored.totalScore, Object.entries(expected).reduce((sum, [key, score]) => sum + score * DEFAULT_SCORE_WEIGHTS[key] / 100, 0));
  assert.equal(comparison.scope, 'same_product_variants');
  assert.equal(comparison.simulationOnly, true);
  assert.equal(comparison.formulaPolicy.calibrated, false);
});

test('盈利优先与差异化优先产生排序反转，不改动经济方案或原数组', () => {
  const originals = [plan(), plan('improved')];
  const frozen = structuredClone(originals);
  const profit = compare(originals, { weights: weightsFor('profitability') });
  const differentiation = compare(originals, { weights: weightsFor('differentiation') });
  assert.equal(profit.comparison.recommendedPlanId, 'plan:base');
  assert.equal(differentiation.comparison.recommendedPlanId, 'plan:improved');
  assert.deepEqual(profit.comparison.ranking.map(row => row.planId), ['plan:base', 'plan:improved']);
  assert.deepEqual(differentiation.comparison.ranking.map(row => row.planId), ['plan:improved', 'plan:base']);
  assert.notEqual(profit.comparison.comparisonId, differentiation.comparison.comparisonId);
  assert.deepEqual(originals, frozen);
  for (let i = 0; i < originals.length; i++) {
    const { scoring, ...untouched } = profit.plans[i];
    assert.deepEqual(untouched, originals[i]);
    assert.deepEqual(differentiation.plans[i].economics, originals[i].economics);
  }
});

test('缺证输入明确保留仿真与缺项，历史售价不让混合推导伪装成真实盈利', () => {
  const base = compare().plans[0].scoring;
  for (const factor of base.factors) {
    assert.equal(factor.simulated, true);
    assert.equal(factor.realEvidenceComplete, false);
    assert.ok(factor.missingEvidence.length);
    assert.ok(factor.inputs.length);
    for (const item of factor.inputs) {
      assert.ok(item.source.kind);
      assert.ok(item.source.path);
      assert.equal(typeof item.simulated, 'boolean');
    }
  }
  const profitability = base.factors.find(factor => factor.key === 'profitability');
  assert.equal(profitability.inputs.find(item => item.key === 'salePriceUsd').source.kind, 'historical_mother_table');
  assert.equal(profitability.inputs.find(item => item.key === 'salePriceUsd').simulated, false);
  assert.equal(profitability.inputs.find(item => item.key === 'contributionAfterAdsCny').source.kind, 'calculated_from_simulation');
  assert.equal(base.factors[0].inputs[0].source.kind, 'versioned_simulation_profile');
  const supplied = compare(undefined, { marketAssumptions: { monthlyDemandUnits: 123 }, planAssumptions: { base: { solutionCoverage: 0.7 } } }).plans[0].scoring;
  assert.equal(supplied.factors[0].inputs[0].source.kind, 'user_supplied_simulation');
  assert.equal(supplied.factors.find(factor => factor.key === 'differentiation').inputs.find(item => item.key === 'solutionCoverage').source.kind, 'user_supplied_simulation');
});

test('默认数量和预算标注为演示默认值，显式提供才标为用户输入', () => {
  const findInput = (result, factorKey, key) => result.plans[0].scoring.factors.find(factor => factor.key === factorKey).inputs.find(item => item.key === key);
  const defaults = compareProductPlans([plan()], input(), { suppliedOptionKeys: [] });
  for (const [factorKey, key] of [['profitability', 'quantity'], ['operationalRisk', 'budgetCny']]) {
    const item = findInput(defaults, factorKey, key);
    assert.equal(item.source.kind, 'demo_default');
    assert.equal(item.source.path, `product-plan.DEFAULT_OPTIONS.${key}`);
    assert.equal(item.simulated, true);
  }
  const supplied = compareProductPlans([plan()], input(), { suppliedOptionKeys: ['quantity', 'budgetCny'] });
  const direct = compareProductPlans([plan()], input());
  for (const result of [supplied, direct]) {
    for (const [factorKey, key] of [['profitability', 'quantity'], ['operationalRisk', 'budgetCny']]) {
      const item = findInput(result, factorKey, key);
      assert.equal(item.source.kind, 'user_input');
      assert.equal(item.source.path, `options.${key}`);
      assert.equal(item.simulated, false);
    }
  }
});

test('硬门槛、停止与调整不能被最高评分重新推荐，入口排序与复盘推荐明确区分', () => {
  for (const action of ['stop', 'adjust', 'blocked']) {
    const result = compare([plan(), plan('improved', { trial: { action } })], { weights: weightsFor('differentiation') });
    assert.equal(result.comparison.recommendedPlanId, 'plan:base');
    assert.equal(result.comparison.entryEligiblePlanId, 'plan:improved');
    assert.equal(result.plans[1].scoring.rank, null);
    assert.equal(result.plans[1].scoring.eligible, false);
    assert.ok(result.plans[1].scoring.reasons.length);
  }
  const gated = compare([plan('base', { status: 'blocked', reasons: ['预算不足'] })]);
  assert.equal(gated.comparison.recommendedPlanId, null);
  assert.equal(gated.comparison.entryEligiblePlanId, null);
  assert.deepEqual(gated.comparison.ranking, []);
  const noEconomics = compare([plan('base', { status: 'blocked', economics: null })]);
  assert.equal(noEconomics.plans[0].scoring.totalScore, null);
  assert.equal(noEconomics.plans[0].scoring.status, 'unavailable');
});

test('同分按方案ID稳定排序，分数不使用未来试销销量和回款', () => {
  const a = plan('base', { planId: 'A' });
  const b = plan('base', { planId: 'B', trial: { action: 'continue', totalOrders: 1000000, adSpendCny: 0, cashReceivedCny: 1e9 } });
  const first = compare([b, a]);
  const second = compare([a, b]);
  assert.deepEqual(first.comparison.ranking, second.comparison.ranking);
  assert.equal(first.comparison.comparisonId, second.comparison.comparisonId);
  assert.deepEqual(first.plans[0].scoring.factors, first.plans[1].scoring.factors);
  assert.equal(first.comparison.recommendedPlanId, 'A');
});

test('所有单项分裁剪在0至100，零预算不产生NaN或Infinity', () => {
  const extremes = validateScoringOptions({ marketAssumptions: { monthlyDemandUnits: 1e9, previousPeriodDemandUnits: 0.000001,
    promotionDrivenShare: 1, top5Share: 0, newEntrantSuccessRate: 1, brandDrivenShare: 0, painSeverity: 1 },
    planAssumptions: { base: { solutionCoverage: 1, implementationConfidence: 1, onTimeDeliveryRate: 1, qualityPassRate: 1 } } });
  const fixture = plan('base', { assumptions: { productionDays: 365, returnRate: 1, fxCnyPerUsd: 7 },
    economics: { ...plan().economics, contributionAfterAdsCny: -100, preparationDays: 700 } });
  const { plans } = compareProductPlans([fixture], { ...input(), budgetCny: 0, scoring: extremes });
  for (const factor of plans[0].scoring.factors) assert.ok(Number.isFinite(factor.score) && factor.score >= 0 && factor.score <= 100);
  assert.ok(Number.isFinite(plans[0].scoring.totalScore));
});

test('权重要求完整八项且和为100，错误输入返回400而非静默归一化', () => {
  const invalid = [null, [], { unknown: true }, { weights: null }, { weights: {} }, { weights: { demand: 100 } },
    { weights: { ...DEFAULT_SCORE_WEIGHTS, demand: -1 } }, { weights: { ...DEFAULT_SCORE_WEIGHTS, demand: NaN } },
    { weights: { ...DEFAULT_SCORE_WEIGHTS, demand: Infinity } }, { weights: { ...DEFAULT_SCORE_WEIGHTS, demand: 21 } },
    { weights: Object.fromEntries(Object.keys(DEFAULT_SCORE_WEIGHTS).map(key => [key, 0])) },
    { weights: { ...DEFAULT_SCORE_WEIGHTS, alien: 0 } }, { marketAssumptions: null }, { marketAssumptions: { monthlyDemandUnits: -1 } },
    { marketAssumptions: { previousPeriodDemandUnits: 0 } }, { marketAssumptions: { promotionDrivenShare: 1.1 } },
    { marketAssumptions: { reviews: 1000 } }, { planAssumptions: { unknown: {} } }, { planAssumptions: { base: null } },
    { planAssumptions: { base: { score: 100 } } }, { planAssumptions: { improved: { solutionCoverage: '0.9' } } }];
  for (const value of invalid) assert.throws(() => validateScoringOptions(value), error => error.statusCode === 400 && error.code === 'INVALID_PRODUCT_PLAN_INPUT');
  assert.deepEqual(validateScoringOptions().weights, DEFAULT_SCORE_WEIGHTS);
  assert.deepEqual(validateScoringOptions({ weights: weightsFor('demand') }).weights, weightsFor('demand'));
});
