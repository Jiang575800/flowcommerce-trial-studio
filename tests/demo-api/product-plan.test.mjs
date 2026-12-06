import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateProductPlan } from '../../server/demo-api/product-plan.mjs';

const context = (title = 'Cotton men boxer briefs', changes = {}) => ({
  product: { asin: 'B0PLAN0001', title, category: '示例分类', price: 20, stars: 4.2, reviews: 120, purchaseSignal: '100+ bought' },
  selectionRef: { sourceAsin: 'B0PLAN0001', market: 'US', platform: 'amazon', sourceMode: 'historical_us', sourceVersion: 'source-v1', ruleVersion: 'legal-v1' },
  legal: { status: 'not_flagged', coverage: 'limited_offline' },
  ...changes,
});

// 独立手算基准：每单售价140、采购30、包装2、实际运费5、税3、平台14、履约10、退货准备7。
// 每单广告前贡献69；最低100kg补差950、一次性100、启动现金1450；10单广告140使峰值1590。
const manual = () => ({
  fxCnyPerUsd: 7, unitLabel: '件', piecesPerUnit: 1, material: '明确提供的测试材料',
  unitWeightKg: 0.5, packagingCnyPerUnit: 2, purchaseTiers: [{ minQuantity: 1, priceCnyPerUnit: 30 }, { minQuantity: 100, priceCnyPerUnit: 25 }],
  moq: 1, quoteUnit: '件', quoteVersion: 'manual-v1',
  sea: { rateCnyPerKg: 10, minimumBillableKg: 100, maxAcceptedKg: 5000, transitDays: 30 },
  air: { rateCnyPerKg: 40, minimumBillableKg: 1, maxAcceptedKg: 1000, transitDays: 7 },
  dutyRate: 0.1, platformFeeRate: 0.1, fulfilmentCnyPerOrder: 10,
  returnRate: 0.05, returnHandlingCnyPerOrder: 0, fixedCostCny: 100, productionDays: 5,
  cpcUsd: 0.2, conversionRate: 0.1, dailyClicks: 10, attributionLagDays: 3, payoutLagDays: 14, lossLimitCny: 5000,
});
const manualOptions = (changes = {}) => ({ quantity: 10, budgetCny: 10000, simulationProfile: 'manual', assumptions: manual(), ...changes });

test('通用手算基准分开可变贡献、最低运费补差、固定费用与现金峰值', () => {
  const result = evaluateProductPlan(context('Generic kitchen tool'), manualOptions());
  assert.equal(result.status, 'ready');
  assert.equal(result.plans.length, 1);
  const p = result.plans[0];
  assert.equal(p.economics.salePriceCny, 140);
  assert.equal(p.economics.contributionBeforeAdsCny, 69);
  assert.equal(p.economics.contributionAfterAdsCny, 55);
  assert.equal(p.economics.breakEvenCpcUsd, 0.985714);
  assert.equal(p.shipping.actualWeightKg, 5);
  assert.equal(p.shipping.billableWeightKg, 100);
  assert.equal(p.shipping.minimumChargeSupplementCny, 950);
  assert.equal(p.economics.fixedCostCny, 1050);
  assert.equal(p.economics.startupCashCny, 1450);
  assert.equal(p.economics.peakCashCny, 1590);
  assert.equal(p.trial.cashReceivedCny, 1160);
  assert.equal(p.trial.capitalUsedCny, 430);
  assert.equal(p.trial.experimentContributionCny, -430);
});

test('三种自动品类从所选商品产生独立规格、报价和明确仿真假设', () => {
  const titles = ['Cotton men boxer briefs', 'Shockproof phone case for iPhone 15', 'Ceramic coffee mug'];
  const want = ['underwear', 'phone_case', 'coffee_mug'];
  const results = titles.map(title => evaluateProductPlan(context(title)));
  assert.deepEqual(results.map(r => r.profile.id), want);
  for (const r of results) {
    assert.equal(r.plans.length, 2);
    assert.equal(r.audit.simulationOnly, true);
    assert.equal(r.audit.demandInferredFromPurchaseSignal, false);
    assert.equal(r.audit.marketRatesVerified, false);
    assert.equal(r.audit.price.currency, 'USD');
    assert.equal(r.audit.price.source, 'mother_table');
    assert.equal(r.audit.calculationCurrency, 'CNY');
    assert.ok(r.audit.assumptions.every(a => a.simulated === true));
    assert.ok(r.plans.every(p => p.quotation.simulated && p.shipping.simulated));
    assert.ok(r.plans.every(p => p.specification.profileId === r.profile.id));
    assert.ok(r.plans.every(p => p.economics.conversionRate === r.plans[0].economics.conversionRate));
  }
  assert.notEqual(results[0].plans[0].specification.material, results[1].plans[0].specification.material);
  assert.notEqual(results[1].plans[0].specification.unitWeightKg, results[2].plans[0].specification.unitWeightKg);
  assert.ok(!JSON.stringify(results[1].plans).includes('内裤'));
  assert.ok(!JSON.stringify(results[2].plans).includes('内裤'));
});

test('未知与多品类混合商品不被补成内裤，完整人工假设才可计算', () => {
  for (const title of ['Garden hose', 'Phone case with coffee mug', 'Boxer dog garden statue', 'Legal briefs handbook']) {
    const result = evaluateProductPlan(context(title));
    assert.equal(result.status, 'needs_inputs');
    assert.equal(result.plans.length, 0);
    assert.ok(result.missingInputs.includes('assumptions.unitWeightKg'));
  }
  assert.equal(evaluateProductPlan(context('Garden hose'), manualOptions()).plans[0].specification.profileId, 'manual');
  assert.equal(evaluateProductPlan(context(), { simulationProfile: 'manual' }).status, 'needs_inputs');
});

test('主商品名作为配件用途时不套用品类模板，分类命中不能盖过标题', () => {
  const accessories = [
    ['Coffee Mug Warmer for Desk', 'Coffee Mugs'],
    ['Coffee Mug Rack', 'Coffee Mugs'],
    ['Mug Holder for Countertop', 'Coffee Mugs'],
    ['Replacement Coffee Mug Lid', 'Coffee Mugs'],
    ['Coffee Mug Sleeve', 'Coffee Mugs'],
    ['Phone Case Holder', 'Phone Cases'],
    ['Phone Case Display Stand', 'Phone Cases'],
    ['Display for Phone Cases', 'Cell Phones & Accessories'],
    ['Underwear Drawer Organizer', 'Men Underwear'],
    ['衣柜内裤收纳盒', '内裤'],
    ['咖啡杯加热器', '咖啡杯'],
    ['Drawer Divider', 'Men Underwear'],
    ['Ceramic coffee mug', 'Mug Warmers'],
  ];
  for (const [title, category] of accessories) {
    const ctx = context(title);
    ctx.product.category = category;
    const result = evaluateProductPlan(ctx);
    assert.equal(result.status, 'needs_inputs', title);
    assert.equal(result.profile.id, null, title);
    assert.equal(result.plans.length, 0, title);
  }
  for (const [title, category, want] of [
    ['Ceramic coffee mug with lid', 'Kitchen & Dining', 'coffee_mug'],
    ['Shockproof phone case with ring holder', 'Cell Phones & Accessories', 'phone_case'],
    ['Cotton men boxer briefs with storage bag', 'Men Underwear', 'underwear'],
  ]) {
    const ctx = context(title);
    ctx.product.category = category;
    assert.equal(evaluateProductPlan(ctx).profile.id, want, title);
  }
});

test('法规待核优先阻断不完整源记录，不要求无效标题也能进入模板计算', () => {
  const result = evaluateProductPlan(context('', { legal: { status: 'needs_review' } }));
  assert.equal(result.status, 'blocked');
  assert.equal(result.plans.length, 0);
});

test('历史缺价不默认成有利价格，必须提供明确售价', () => {
  for (const price of [null, undefined, 0]) {
    const ctx = context();
    ctx.product.price = price;
    const result = evaluateProductPlan(ctx);
    assert.equal(result.status, 'needs_inputs');
    assert.ok(result.missingInputs.includes('assumptions.salePriceUsd'));
    assert.equal(result.plans.length, 0);
    const repaired = evaluateProductPlan(ctx, { assumptions: { salePriceUsd: 20 } });
    assert.equal(repaired.audit.price.source, 'user_supplied_simulation');
    assert.equal(repaired.plans[0].economics.salePriceUsd, 20);
  }
});

test('来源ASIN、市场与版本进入所有方案报价和结果，计划标识随来源变化', () => {
  const a = evaluateProductPlan(context());
  const ctx = context();
  ctx.product.asin = ctx.selectionRef.sourceAsin = 'B0PLAN0002';
  ctx.selectionRef.market = 'JP';
  ctx.selectionRef.platform = 'rakuten';
  ctx.selectionRef.simulationVersion = 'partition-v2';
  const b = evaluateProductPlan(ctx);
  for (const p of b.plans) for (const object of [p, p.quotation, p.trial]) {
    assert.equal(object.sourceAsin, 'B0PLAN0002');
    assert.equal(object.market, 'JP');
    assert.equal(object.platform, 'rakuten');
    assert.equal(object.planId, p.planId);
  }
  assert.notEqual(a.plans[0].planId, b.plans[0].planId);
  const c = context();
  c.selectionRef.sourceVersion = 'source-v2';
  assert.notEqual(a.plans[0].planId, evaluateProductPlan(c).plans[0].planId);
  assert.throws(() => evaluateProductPlan(context('', { product: { ...ctx.product, asin: 'mismatch' } })), { code: 'INVALID_PRODUCT_PLAN_INPUT' });
});

test('禁止和待核商品不能进入试销，未命中不声称合规核准', () => {
  for (const status of ['excluded', 'needs_review']) {
    const result = evaluateProductPlan(context('Coffee mug', { legal: { status } }));
    assert.equal(result.status, 'blocked');
    assert.equal(result.plans.length, 0);
    assert.equal(result.summary.recommendedPlanId, null);
  }
  assert.equal(evaluateProductPlan(context()).audit.complianceApproval, false);
});

test('报价阶梯按销售单位和首批量匹配，MOQ与单位不一致不能放行', () => {
  const result = evaluateProductPlan(context('Generic tool'), manualOptions({ quantity: 100 }));
  assert.equal(result.plans[0].quotation.selectedTier.priceCnyPerUnit, 25);
  assert.equal(result.plans[0].quotation.quantity, 100);
  assert.equal(result.plans[0].quotation.unit, '件');
  const assumptions = manual();
  assumptions.moq = 20;
  assert.equal(evaluateProductPlan(context(), manualOptions({ assumptions })).status, 'blocked');
  assumptions.moq = 1;
  assumptions.quoteUnit = '箱';
  assert.equal(evaluateProductPlan(context(), manualOptions({ assumptions })).status, 'needs_inputs');
});

test('海空运按各自最低计费独立计算，小批量海运未必更便宜', () => {
  const sea = evaluateProductPlan(context(), manualOptions()).plans[0];
  const air = evaluateProductPlan(context(), manualOptions({ shipping: 'air' })).plans[0];
  assert.equal(sea.shipping.totalCny, 1000);
  assert.equal(air.shipping.totalCny, 200);
  assert.equal(air.economics.fixedCostCny, 100);
  assert.equal(air.economics.startupCashCny, 650);
  assert.equal(air.economics.contributionBeforeAdsCny, 54);
  assert.equal(air.economics.preparationDays, 12);
  const assumptions = manual();
  assumptions.air.maxAcceptedKg = 4;
  const rejected = evaluateProductPlan(context(), manualOptions({ assumptions, shipping: 'air' }));
  assert.equal(rejected.status, 'blocked');
  assert.equal(rejected.plans[0].shipping.accepted, false);
});

test('预算门槛看历史现金峰值，不能用未来回款冲销启动缺口', () => {
  const r = evaluateProductPlan(context(), manualOptions({ budgetCny: 1500 }));
  assert.equal(r.status, 'blocked');
  assert.equal(r.plans[0].economics.peakCashCny, 1590);
  assert.equal(r.plans[0].trial.executed, false);
  assert.ok(r.plans[0].reasons.some(reason => reason.includes('预算')));
  assert.equal(evaluateProductPlan(context(), manualOptions({ budgetCny: 1590 })).status, 'ready');
});

test('截至观察日不能提前使用未成熟归因和未来回款', () => {
  const day3 = evaluateProductPlan(context(), manualOptions({ day: 3 })).plans[0].trial;
  assert.equal(day3.totalOrders, 3);
  assert.equal(day3.maturedAttributedOrders, 0);
  assert.equal(day3.cacUsd, null);
  assert.equal(day3.cashReceivedCny, 0);
  assert.equal(day3.cashPaidCny, 1492);
  assert.ok(day3.events.every(event => event.day <= 3));
  const day4 = evaluateProductPlan(context(), manualOptions({ day: 4 })).plans[0].trial;
  assert.equal(day4.maturedAttributedOrders, 1);
  assert.equal(day4.maturedClicks, 10);
  assert.equal(day4.cacUsd, 2);
});

test('零转化使获客与盈亏边界不可放行，不泄漏Infinity或NaN', () => {
  const r = evaluateProductPlan(context(), manualOptions({ assumptions: { ...manual(), conversionRate: 0 } }));
  assert.equal(r.status, 'blocked');
  assert.equal(r.plans[0].economics.contributionAfterAdsCny, null);
  assert.equal(r.plans[0].economics.breakEvenCpcUsd, 0);
  assert.equal(r.plans[0].trial.executed, false);
  assert.ok(!JSON.stringify(r).includes('NaN'));
});

test('CPC展示舍入不能把略高于真实盈亏边界的点击成本放行', () => {
  // 69÷7×0.06=0.5914285714…，展示为0.591429不能放行0.5914288。
  const r = evaluateProductPlan(context(), manualOptions({ assumptions: { ...manual(), conversionRate: 0.06, cpcUsd: 0.5914288 } }));
  assert.equal(r.plans[0].economics.breakEvenCpcUsd, 0.591429);
  assert.equal(r.status, 'blocked');
  assert.equal(r.plans[0].trial.executed, false);
});

test('30日退货情景只改变仿真退款，未把退款数量重复算作订单', () => {
  const options = manualOptions({ quantity: 100 });
  const steady = evaluateProductPlan(context(), options).plans[0];
  const returns = evaluateProductPlan(context(), { ...options, scenario: 'returns' }).plans[0];
  assert.equal(returns.trial.events.length, 30);
  assert.equal(steady.trial.totalOrders, 30);
  assert.equal(returns.trial.totalOrders, 30);
  assert.equal(steady.trial.refunds, 1);
  assert.equal(returns.trial.refunds, 7);
  assert.equal(returns.trial.action, 'adjust');
  assert.equal(returns.economics.peakCashCny, steady.economics.peakCashCny);
});

test('坏情景不会改变准入所用稳态峰值，但复盘能够触发现金或损失止损', () => {
  const options = manualOptions({ budgetCny: 1700, day: 30 });
  const steady = evaluateProductPlan(context(), options).plans[0];
  const costly = evaluateProductPlan(context(), { ...options, scenario: 'costly' }).plans[0];
  assert.equal(costly.economics.peakCashCny, steady.economics.peakCashCny);
  assert.equal(costly.trial.action, 'stop');
  assert.ok(costly.trial.firstBreachDay !== null);
  assert.equal(costly.trial.trajectoryExecutable, false);
  const loss = evaluateProductPlan(context(), manualOptions({ assumptions: { ...manual(), lossLimitCny: 10 } })).plans[0];
  assert.equal(loss.trial.action, 'stop');
  assert.ok(loss.trial.firstLossLimitDay !== null);
});

test('固定支出在开售前达到损失上限即停止，首日盈利不能抹去已发生的止损', () => {
  // 备货日已支付固定1050；首日贡献76-广告14=62，若先计首日会把累计亏损缩小为988而漏报。
  for (const lossLimitCny of [1000, 1050]) {
    const result = evaluateProductPlan(context(), manualOptions({ day: 1, assumptions: { ...manual(), lossLimitCny } }));
    const p = result.plans[0];
    assert.equal(p.economics.fixedCostCny, 1050);
    assert.equal(p.trial.firstLossLimitDay, -35);
    assert.equal(p.trial.action, 'stop');
    assert.equal(p.trial.trajectoryExecutable, false);
    assert.equal(p.trial.executed, false);
    assert.equal(p.trial.totalOrders, 0);
    assert.equal(p.trial.events.length, 0);
    assert.equal(p.trial.adSpendCny, 0);
    assert.equal(p.trial.experimentContributionCny, -1050);
    assert.equal(p.trial.cashPaidCny, 1450);
    assert.equal(p.trial.cashReceivedCny, 0);
    assert.equal(result.summary.recommendedPlanId, null);
  }
  const stillWithinLimit = evaluateProductPlan(context(), manualOptions({ day: 1, assumptions: { ...manual(), lossLimitCny: 1050.01 } })).plans[0];
  assert.equal(stillWithinLimit.trial.firstLossLimitDay, null);
  assert.equal(stillWithinLimit.trial.executed, true);
  assert.equal(stillWithinLimit.trial.experimentContributionCny, -988);
});

test('购买信号和评论数不被转换为需求或转化率', () => {
  const a = context();
  const b = context();
  b.product.purchaseSignal = '100000+ bought';
  b.product.reviews = 5000000;
  assert.deepEqual(evaluateProductPlan(a).plans, evaluateProductPlan(b).plans);
});

test('拒绝NaN、数值字符串、null、越界及额外参数，不静默回填', () => {
  const invalid = [null, [], { quantity: NaN }, { quantity: '100' }, { budgetCny: null }, { day: 0 }, { day: 31 }, { day: 1.5 }, { quantity: Infinity }, { query: 'underwear' }, { salePriceUsd: 20 }, { shipping: 'rail' }, { scenario: 'optimistic' }, { assumptions: null }, { assumptions: { cpcUsd: '0.2' } }, { assumptions: { conversionRate: NaN } }, { assumptions: { demand: 100 } }, { assumptions: { sea: { rateCnyPerKg: 1, minimumBillableKg: 1, transitDays: 1, extra: true } } }, { assumptions: { purchaseTiers: [{ minQuantity: 1, priceCnyPerUnit: 2, extra: true }] } }, { assumptions: { purchaseTiers: [{ minQuantity: 1, priceCnyPerUnit: 2 }, { minQuantity: 1, priceCnyPerUnit: 1 }] } }];
  for (const options of invalid) assert.throws(() => evaluateProductPlan(context(), options), { code: 'INVALID_PRODUCT_PLAN_INPUT' });
});
