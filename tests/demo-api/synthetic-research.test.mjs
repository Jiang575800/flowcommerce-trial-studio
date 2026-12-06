import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeCommunityEvidence, evaluateSyntheticResearch } from '../../server/demo-api/synthetic-research.mjs';

const plan = (result, id) => result.plans.find(item => item.id === id);
const stage = (result, id) => result.stages.find(item => item.id === id);

test('默认参数贯穿七步且响应不再携带评价数据', () => {
  const result = evaluateSyntheticResearch();
  assert.equal(result.synthetic, true);
  assert.equal(result.supported, true);
  assert.equal(result.summary.status, 'ready');
  assert.deepEqual(result.stages.map(item => item.id), ['scope', 'market', 'zhihu', 'sourcing', 'compliance', 'economics', 'trial']);
  assert.deepEqual(result.plans.map(item => item.id), ['base', 'wash', 'premium']);
  assert.equal(result.data.products.length, 100);
  assert.equal(result.data.community.length, 24);
  assert.equal(Object.hasOwn(result.data, 'reviews'), false);
  assert.equal(Object.hasOwn(result.audit, 'reviewTopics'), false);
  assert.equal(Object.hasOwn(result.audit, 'reviewDeduplication'), false);
  assert.equal(Object.hasOwn(result.inputs, 'evidenceScenario'), false);
  assert.equal(result.version, 'SIM-2026-12-03-v2');
  assert.equal(result.audit.algorithmVersion, 'SIM-ALG-v2');
  assert.deepEqual(result.stages.map(item => Number(item.title.split(' · ')[0])), [1, 2, 3, 4, 5, 6, 7]);
  assert.equal(result.data.quotations.length, 6);
  assert.equal(result.data.rules.length, 8);
  assert.equal(result.data.trialEvents.length, 30);
  for (const item of result.stages) {
    for (const key of ['id', 'title', 'status', 'summary', 'metrics', 'rows', 'evidence', 'warnings']) assert.ok(key in item);
  }
  assert.match(result.audit.extractionMode, /有限.*规则/);
});

test('未知品类及空查询停止流程，不能靠包含内裤二字放行', () => {
  for (const query of ['', ' ', '充电宝', '女童内裤', '男士平角内裤和鞋', 'boxer brief battery']) {
    const result = evaluateSyntheticResearch({ query });
    assert.equal(result.supported, false, query);
    assert.equal(result.summary.status, 'unsupported');
    assert.equal(result.summary.recommendedPlanId, null);
    assert.equal(result.plans.length, 0);
    assert.ok(result.stages.every(item => item.status === 'unsupported'));
    assert.equal(result.stages.length, 7);
    assert.equal(Object.hasOwn(result.data, 'reviews'), false);
  }
  assert.equal(evaluateSyntheticResearch({ query: 'men boxer briefs' }).supported, true);
});

test('非法输入保留400语义，空值和字符串不得当成零或默认值', () => {
  const invalid = [null, [], '男士内裤', 12, { query: null }, { quantity: null }, { quantity: '100' }, { budgetCny: true }, { cpcUsd: NaN }, { priceUsd: Infinity }, { budgetCny: -1 }, { quantity: 0 }, { quantity: 1.5 }, { quantity: 10001 }, { conversionPct: 101 }, { day: 0 }, { day: 31 }, { day: 1.2 }, { shipping: 'rail' }, { evidenceScenario: 'unseen' }, { complianceScenario: null }, { trialScenario: 'fake' }, { purchaseDeltaCny: -1 }, { priceUsd: undefined }, { surprise: 1 }];
  for (const input of invalid) assert.throws(() => evaluateSyntheticResearch(input), error => error.status === 400 && error.code === 'INVALID_INPUT', JSON.stringify(input));
});

test('已取消的评价情景参数全部返回400，不能悄悄忽略旧调用', () => {
  for (const evidenceScenario of ['baseline', 'conflict', 'insufficient']) {
    assert.throws(() => evaluateSyntheticResearch({ evidenceScenario }), error => error.status === 400 && error.code === 'INVALID_INPUT' && error.message.includes('evidenceScenario'));
  }
});

test('社区线索可直接进入规格模板，但不声称目标市场需求已验证', () => {
  const result = evaluateSyntheticResearch();
  assert.ok(result.audit.claims.every(claim => claim.region === 'CN'));
  assert.equal(Object.hasOwn(result.audit.assumptions, 'evidenceThreshold'), false);
  assert.equal(result.summary.targetMarketValidation, 'pending_trial');
  assert.match(result.summary.reason, /目标市场接受度.*待.*小批试销/);
  assert.ok(result.audit.boundaries.some(text => /目标市场接受度.*待.*小批试销/.test(text)));
  for (const id of ['base', 'wash', 'premium']) {
    assert.equal(plan(result, id).status, 'ready');
    assert.equal(plan(result, id).trial.executed, true);
    assert.equal(plan(result, id).targetMarketValidation, 'pending_trial');
  }
  assert.equal(plan(result, 'wash').candidateId, 'wash');
  assert.equal(plan(result, 'premium').candidateId, 'breathability');
  assert.equal(plan(result, 'wash').researchPriority, 3);
  assert.equal(plan(result, 'premium').researchPriority, 4);
  assert.equal(result.summary.recommendedPlanId, 'premium');
  const candidates = result.audit.candidates;
  assert.equal(candidates.find(item => item.id === 'wash').specificationTemplateId, 'wash');
  assert.equal(candidates.find(item => item.id === 'breathability').specificationTemplateId, 'premium');
  assert.equal(candidates.find(item => item.id === 'rideup').specificationTemplateId, null);
});

test('社区原文证据可定位，问题、原因、方法与反例独立保留', () => {
  const result = evaluateSyntheticResearch();
  const { communityDeduplication, candidates } = result.audit;
  assert.equal(communityDeduplication.rawCount, 24);
  assert.equal(communityDeduplication.uniqueCount, 20);
  assert.equal(communityDeduplication.duplicates.length, 4);
  assert.equal(candidates.find(item => item.id === 'wash').support, 5);
  assert.equal(candidates.find(item => item.id === 'wash').counter, 2);
  for (const evidence of stage(result, 'zhihu').evidence) {
    assert.ok(result.data.community.find(row => row.id === evidence.id)?.text.includes(evidence.text));
  }
  for (const claim of result.audit.claims) assert.ok(result.data.community.find(row => row.id === claim.textId)?.text.includes(claim.quote));
  assert.ok(result.audit.claims.some(claim => claim.claimType === 'method' && claim.stance === 'counter'));
  assert.ok(result.audit.claims.some(claim => claim.claimType === 'cause' && claim.uncertain === true));
  assert.ok(result.audit.claims.some(claim => claim.claimType === 'method' && claim.quote === '建议试试预缩工艺' && claim.stance === 'unknown'));
});

test('社区分析由原文重新统计，重复和未知原因不会增加支持', () => {
  const texts = [
    { id: 'one', source: '社区原文', text: '洗烘后缩水。建议试试预缩工艺。怀疑是工艺问题。' },
    { id: 'copy', source: '社区原文', text: ' 洗烘后缩水。建议试试预缩工艺。怀疑是工艺问题。 ' },
    { id: 'counter', source: '社区原文', text: '洗烘后没有缩水。' },
    { id: 'unrelated', source: '社区原文', text: '包装颜色不错，物流很快。' },
  ];
  const first = analyzeCommunityEvidence(texts);
  const wash = first.candidates.find(item => item.id === 'wash');
  assert.equal(wash.support, 1);
  assert.equal(wash.counter, 1);
  assert.equal(wash.researchPriority, 0);
  assert.deepEqual(wash.sourceIds, ['one']);
  assert.deepEqual(wash.counterEvidenceIds, ['counter']);
  assert.deepEqual(first.communityDeduplication.duplicates, [{ id: 'copy', duplicateOf: 'one' }]);
  assert.ok(first.communityClaims.every(claim => claim.region === 'unknown'));
  assert.ok(first.communityClaims.some(claim => claim.claimType === 'cause' && claim.stance === 'unknown' && claim.uncertain));
  assert.ok(first.communityClaims.some(claim => claim.claimType === 'method' && claim.stance === 'unknown' && claim.uncertain));
  assert.equal(first.communityClaims.some(claim => claim.textId === 'unrelated'), false);
  const rewritten = texts.map(item => item.id === 'counter' ? { ...item, text: '洗烘后缩水明显。' } : item);
  const changed = analyzeCommunityEvidence(rewritten).candidates.find(item => item.id === 'wash');
  assert.equal(changed.support, 2);
  assert.equal(changed.counter, 0);
  assert.equal(changed.researchPriority, 2);
  assert.equal(wash.support, 1);
});

test('升级面料版缺证不能进入试销，也不污染其他方案', () => {
  const result = evaluateSyntheticResearch({ complianceScenario: 'missing', day: 30 });
  assert.equal(plan(result, 'premium').status, 'needs_evidence');
  assert.equal(plan(result, 'premium').trial.action, 'blocked');
  assert.equal(plan(result, 'premium').trial.executed, false);
  assert.equal(plan(result, 'base').status, 'ready');
  assert.ok(plan(result, 'premium').compliance.checks.some(check => check.status === 'needs_evidence'));
});

test('规格变更使旧版报价与凭证失效', () => {
  const result = evaluateSyntheticResearch({ complianceScenario: 'changed' });
  const wash = plan(result, 'wash');
  assert.equal(wash.status, 'needs_evidence');
  assert.equal(wash.quotation, null);
  assert.equal(wash.economics.contributionBeforeAdsCny, null);
  assert.equal(wash.trial.action, 'blocked');
  assert.equal(plan(result, 'base').status, 'ready');
  assert.ok(wash.compliance.checks.some(check => check.reason.includes('版本')));
  assert.equal(wash.compliance.checks.find(check => check.ruleId === 'SIM-RULE-sample').status, 'needs_evidence');
});

test('低于供应商MOQ时阻断；物流最低计费不是接货门槛', () => {
  const low = evaluateSyntheticResearch({ quantity: 10 });
  assert.equal(low.summary.status, 'blocked');
  assert.ok(low.plans.every(item => item.quotation === null));
  const minimum = evaluateSyntheticResearch({ quantity: 50 });
  assert.ok(plan(minimum, 'base').quotation);
  assert.equal(plan(minimum, 'base').economics.shipping.actualWeightKg, 17.5);
  assert.equal(plan(minimum, 'base').economics.shipping.billedWeightKg, 50);
});

test('运输接货上限仍可独立阻断试销', () => {
  const result = evaluateSyntheticResearch({ quantity: 3000, shipping: 'air', budgetCny: 1000000 });
  assert.equal(result.summary.status, 'blocked');
  assert.ok(result.plans.every(item => item.economics.shipping.accepted === false && item.trial.executed === false));
  assert.ok(result.plans.every(item => item.reasons.some(reason => reason.includes('接货上限'))));
});

test('可变贡献不含固定支出，默认金额有手算基准', () => {
  const base = plan(evaluateSyntheticResearch(), 'base').economics;
  assert.equal(base.purchasePerPackCny, 30);
  assert.equal(base.contributionBeforeAdsCny, 80.58);
  assert.equal(base.fixedCostCny, 1010);
  assert.equal(base.startupCashCny, 4790);
  assert.equal(base.unit, '三条装销售套');
  assert.ok(Math.abs(base.breakEvenCpcUsd - 1.1192) < 0.0001);
});

test('改款成本增加会降低贡献，不自动抬高转化率', () => {
  const before = evaluateSyntheticResearch();
  const after = evaluateSyntheticResearch({ purchaseDeltaCny: 10 });
  assert.equal(plan(before, 'base').economics.purchasePerPackCny, plan(after, 'base').economics.purchasePerPackCny);
  assert.equal(plan(after, 'wash').economics.purchasePerPackCny - plan(before, 'wash').economics.purchasePerPackCny, 10);
  assert.equal(Math.round(plan(before, 'wash').economics.contributionBeforeAdsCny * 100) - Math.round(plan(after, 'wash').economics.contributionBeforeAdsCny * 100), 1120);
  assert.equal(after.inputs.conversionPct, before.inputs.conversionPct);
});

test('预算和CPC门槛实质改变结论，零预算不被默认值替换', () => {
  const budget = evaluateSyntheticResearch({ budgetCny: 0 });
  assert.equal(budget.inputs.budgetCny, 0);
  assert.equal(budget.summary.status, 'blocked');
  assert.ok(budget.plans.every(item => item.trial.action === 'blocked'));
  assert.equal(stage(budget, 'trial').evidence.length, 0);
  assert.equal(evaluateSyntheticResearch({ cpcUsd: 3 }).summary.status, 'blocked');
  assert.equal(evaluateSyntheticResearch({ priceUsd: 0 }).summary.status, 'blocked');
});

test('现金峰值包含预付备货，未来回款不会提前抵减', () => {
  const base = plan(evaluateSyntheticResearch({ day: 1 }), 'base');
  assert.ok(base.economics.peakCashCny > base.economics.startupCashCny);
  assert.equal(base.trial.cashReceivedCny, 0);
  assert.ok(base.trial.cashPaidCny >= 4790);
  const firstReceipt = base.economics.cashTimeline.find(event => event.receivedCny > 0);
  assert.ok(firstReceipt.day >= 15);
  assert.ok(base.economics.cashTimeline.every(row => row.day <= 44));
});

test('试销从备货和运输结束后开始，海空运等待与预付现金日期一致', () => {
  const sea = evaluateSyntheticResearch({ day: 1 });
  const air = evaluateSyntheticResearch({ shipping: 'air', day: 1 });
  assert.equal(sea.data.trialCalendar.preparationDays, 50);
  assert.equal(sea.data.trialCalendar.firstSaleDate, '2027-01-22');
  assert.equal(air.data.trialCalendar.firstSaleDate, '2026-12-26');
  assert.equal(sea.data.trialEvents[0].observed_at, '2027-01-22');
  assert.equal(plan(sea, 'base').economics.cashTimeline[0].day, -49);
  assert.equal(plan(sea, 'base').economics.cashTimeline[0].date, '2026-12-03');
  assert.equal(plan(sea, 'base').economics.cashTimeline[1].date, '2026-12-18');
});

test('试销只读取截止日已到达数据，归因与总订单不能叠加', () => {
  const early = plan(evaluateSyntheticResearch({ day: 3 }), 'base').trial;
  const late = plan(evaluateSyntheticResearch({ day: 30 }), 'base').trial;
  assert.equal(early.maturedAttributedOrders, 0);
  assert.ok(early.totalOrders > 0);
  assert.equal(early.action, 'observe');
  assert.ok(late.totalOrders <= 100);
  assert.ok(late.maturedAttributedOrders <= late.totalOrders);
  assert.ok(late.refunds <= late.totalOrders);
  assert.equal(late.remainingInventory, 100 - late.totalOrders);
  assert.ok(late.events.every(event => event.day <= 30));
  assert.equal(late.experimentContributionCny, Math.round((late.orderContributionCny - late.adSpendCny - 1010) * 100) / 100);
});

test('无转化时获客成本未知，昂贵点击和退货触发收缩', () => {
  const zero = plan(evaluateSyntheticResearch({ conversionPct: 0 }), 'base');
  assert.equal(zero.status, 'blocked');
  assert.equal(zero.trial.cacUsd, null);
  const costly = plan(evaluateSyntheticResearch({ trialScenario: 'costly', day: 30 }), 'base').trial;
  assert.equal(costly.action, 'stop');
  assert.ok(costly.adSpendCny > 0);
  const stopped = evaluateSyntheticResearch({ trialScenario: 'costly', day: 30 });
  assert.equal(stopped.summary.status, 'blocked');
  assert.equal(stopped.summary.recommendedPlanId, null);
  assert.ok(stopped.summary.entryEligiblePlanId);
  assert.equal(stage(stopped, 'trial').status, 'blocked');
  assert.ok(stage(stopped, 'trial').rows.every(item => item.status === 'blocked'));
  const returns = plan(evaluateSyntheticResearch({ trialScenario: 'returns', day: 30 }), 'base').trial;
  assert.ok(returns.refunds > 0);
  assert.ok(['stop', 'adjust'].includes(returns.action));
});

test('历史现金断裂不能被后来回款掩盖', () => {
  const result = evaluateSyntheticResearch({ budgetCny: 6500, trialScenario: 'returns', day: 30 });
  const base = plan(result, 'base').trial;
  assert.ok(base.capitalUsedCny < 6500);
  assert.ok(base.actualPeakCashCny > 6500);
  assert.ok(base.firstBreachDay <= 10);
  assert.equal(base.action, 'stop');
  assert.equal(base.trajectoryExecutable, false);
});

test('同一输入完全确定性，后一次情景不会污染第一次或修改调用方输入', () => {
  const input = { budgetCny: 10000, day: 7 };
  const first = evaluateSyntheticResearch(input);
  const saved = JSON.stringify(first);
  evaluateSyntheticResearch({ complianceScenario: 'missing', trialScenario: 'costly' });
  assert.equal(JSON.stringify(first), saved);
  assert.deepEqual(evaluateSyntheticResearch(input), first);
  assert.deepEqual(input, { budgetCny: 10000, day: 7 });
});
