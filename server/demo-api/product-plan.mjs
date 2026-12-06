import { createHash } from 'node:crypto';
import { PLAN_SIMULATION_VERSION, PLAN_ALGORITHM_VERSION, selectSimulationProfile, profileAssumptions, profileVariants, createPlanEvents } from './plan-scenarios.mjs';
import { compareProductPlans, validateScoringOptions, SCORING_VERSION } from './plan-scoring.mjs';
import { legalMetadata } from './legal-screening.mjs';

const DEFAULT_OPTIONS = { quantity: 100, budgetCny: 20000, shipping: 'sea', day: 30, scenario: 'steady', simulationProfile: 'auto', assumptions: {}, scoring: {} };
const NUMBERS = {
  salePriceUsd: [0.000001, 100000], fxCnyPerUsd: [0.000001, 10000], piecesPerUnit: [1, 10000],
  unitWeightKg: [0.000001, 10000], packagingCnyPerUnit: [0, 1000000], moq: [1, 100000],
  dutyRate: [0, 10], platformFeeRate: [0, 1], fulfilmentCnyPerOrder: [0, 1000000],
  returnRate: [0, 1], returnHandlingCnyPerOrder: [0, 1000000], fixedCostCny: [0, 100000000], productionDays: [0, 365],
  cpcUsd: [0, 10000], conversionRate: [0, 1], dailyClicks: [0, 1000000],
  attributionLagDays: [0, 365], payoutLagDays: [0, 365], lossLimitCny: [0, 100000000],
};
const STRINGS = ['unitLabel', 'material', 'quoteUnit', 'quoteVersion'];
const INTEGER_ASSUMPTIONS = ['piecesPerUnit', 'moq', 'productionDays', 'dailyClicks', 'attributionLagDays', 'payoutLagDays'];
const ASSUMPTION_KEYS = [...Object.keys(NUMBERS), ...STRINGS, 'purchaseTiers', 'sea', 'air'];
const PURCHASE_ASSUMPTIONS = ['purchaseTiers', 'moq', 'quoteUnit', 'quoteVersion', 'unitLabel', 'piecesPerUnit'];
const REQUIRED_ASSUMPTIONS = ASSUMPTION_KEYS.filter(key => key !== 'salePriceUsd');
const PROFILE_PURCHASE_UNITS = { underwear: ['条'], phone_case: ['个', '件'], coffee_mug: ['只', '个'] };
const SHIPPING_KEYS = ['rateCnyPerKg', 'minimumBillableKg', 'maxAcceptedKg', 'transitDays'];
const round = (value, places = 2) => Math.round((value + Number.EPSILON) * 10 ** places) / 10 ** places;
const sum = (rows, key) => rows.reduce((total, row) => total + row[key], 0);

function invalid(message) {
  const error = new Error(message);
  error.status = error.statusCode = 400;
  error.code = 'INVALID_PRODUCT_PLAN_INPUT';
  throw error;
}

function object(value, label) {
  if (value === null || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) invalid(`${label} 必须是 JSON 对象`);
}

function number(value, key, min, max, integer = false) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) invalid(`${key} 必须是 ${min} 到 ${max} 的有限${integer ? '整数' : '数值'}`);
}

function whitelist(value, keys, label) {
  for (const key of Object.keys(value)) if (!keys.includes(key)) invalid(`${label} 不支持字段：${key}`);
}

function validateAssumptions(value) {
  object(value, 'assumptions');
  whitelist(value, ASSUMPTION_KEYS, 'assumptions');
  for (const [key, item] of Object.entries(value)) {
    if (NUMBERS[key]) number(item, `assumptions.${key}`, ...NUMBERS[key], INTEGER_ASSUMPTIONS.includes(key));
    else if (STRINGS.includes(key)) {
      if (typeof item !== 'string' || !item.trim() || item.length > 240) invalid(`assumptions.${key} 必须是1到240字的非空字符串`);
    } else if (key === 'purchaseTiers') {
      if (!Array.isArray(item) || !item.length || item.length > 50) invalid('purchaseTiers 必须包含1到50档报价');
      const quantities = new Set();
      for (const tier of item) {
        object(tier, '报价档位');
        whitelist(tier, ['minQuantity', 'priceCnyPerUnit'], '报价档位');
        number(tier.minQuantity, 'minQuantity', 1, 100000, true);
        number(tier.priceCnyPerUnit, 'priceCnyPerUnit', 0.000001, 1000000);
        if (quantities.has(tier.minQuantity)) invalid('报价档位的 minQuantity 不得重复');
        quantities.add(tier.minQuantity);
      }
    } else {
      object(item, key);
      whitelist(item, SHIPPING_KEYS, key);
      number(item.rateCnyPerKg, `${key}.rateCnyPerKg`, 0, 1000000);
      number(item.minimumBillableKg, `${key}.minimumBillableKg`, 0, 10000000);
      number(item.maxAcceptedKg, `${key}.maxAcceptedKg`, 0.000001, 10000000);
      number(item.transitDays, `${key}.transitDays`, 1, 365, true);
    }
  }
}

function validate(context, options) {
  object(context, 'context');
  for (const key of ['product', 'selectionRef', 'legal']) object(context[key], `context.${key}`);
  const { product, selectionRef, legal } = context;
  for (const key of ['sourceAsin', 'market', 'platform', 'sourceMode', 'sourceVersion', 'ruleVersion']) {
    if (typeof selectionRef[key] !== 'string' || !selectionRef[key].trim()) invalid(`selectionRef.${key} 缺失`);
  }
  if (product.asin !== selectionRef.sourceAsin) invalid('商品 ASIN 与服务端来源引用不一致');
  if (typeof product.title !== 'string' || (legal.status === 'not_flagged' && !product.title.trim())) invalid('所选商品缺少标题');
  if (product.category !== undefined && product.category !== null && typeof product.category !== 'string') invalid('商品分类必须是字符串或缺失');
  if (!['excluded', 'needs_review', 'not_flagged'].includes(legal.status)) invalid('未知法规初筛状态');
  if (product.price !== undefined && product.price !== null) number(product.price, 'product.price', 0, 100000);
  object(options, 'options');
  whitelist(options, Object.keys(DEFAULT_OPTIONS), 'options');
  const input = { ...DEFAULT_OPTIONS, ...options };
  number(input.quantity, 'quantity', 1, 100000, true);
  number(input.budgetCny, 'budgetCny', 0, 1000000000);
  number(input.day, 'day', 1, 30, true);
  for (const [key, choices] of Object.entries({ shipping: ['sea', 'air'], scenario: ['steady', 'costly', 'returns'], simulationProfile: ['auto', 'manual'] })) if (!choices.includes(input[key])) invalid(`${key} 不在支持的取值中`);
  validateAssumptions(input.assumptions);
  input.scoring = validateScoringOptions(input.scoring);
  return structuredClone(input);
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  return value;
}

function identityFor(context, input, profileId, variant, assumptions) {
  const { sourceAsin, market, platform } = context.selectionRef;
  const hash = createHash('sha256').update(JSON.stringify(canonical({ selectionRef: context.selectionRef, quantity: input.quantity, shipping: input.shipping, profileId, variant, assumptions, algorithm: PLAN_ALGORITHM_VERSION }))).digest('hex').slice(0, 16);
  return { sourceAsin, market, platform, planId: `${sourceAsin}:${market}:${platform}:${variant}:${hash}` };
}

function cashFlow(economics, assumptions, events, cutoff = 30) {
  const rows = new Map();
  const add = (day, paidCny, receivedCny) => {
    if (day > cutoff) return;
    const row = rows.get(day) ?? { day, paidCny: 0, receivedCny: 0 };
    row.paidCny += paidCny;
    row.receivedCny += receivedCny;
    rows.set(day, row);
  };
  add(-economics.preparationDays, economics.startupCashCny, 0);
  for (const event of events) {
    add(event.day, event.adSpendUsd * assumptions.fxCnyPerUsd + event.refunds * (economics.salePriceCny + assumptions.returnHandlingCnyPerOrder), 0);
    add(event.payoutAvailableDay, 0, event.totalOrders * economics.receiptPerOrderCny);
  }
  let paid = 0;
  let received = 0;
  let peak = 0;
  const timeline = [...rows.values()].sort((a, b) => a.day - b.day).map(row => {
    paid += row.paidCny;
    // 同日先付款再到账，保守保留日内资金缺口，不能用后来回款消除。
    const intradayPeakCny = Math.max(0, paid - received);
    peak = Math.max(peak, intradayPeakCny);
    received += row.receivedCny;
    return { day: row.day, paidCny: round(row.paidCny), receivedCny: round(row.receivedCny), cumulativePaidCny: round(paid), cumulativeReceivedCny: round(received), capitalUsedCny: round(paid - received), intradayPeakCny: round(intradayPeakCny) };
  });
  return { timeline, peakCashCny: round(peak), cashPaidCny: round(paid), cashReceivedCny: round(received), capitalUsedCny: round(paid - received) };
}

function economics(assumptions, input, selectedTier, shipping, purchaseSource) {
  const salePriceCny = assumptions.salePriceUsd * assumptions.fxCnyPerUsd;
  const purchaseCnyPerUnit = selectedTier.priceCnyPerUnit;
  const dutyCnyPerUnit = purchaseCnyPerUnit * assumptions.dutyRate;
  const variableShippingCnyPerUnit = assumptions.unitWeightKg * shipping.rateCnyPerKg;
  const platformFeeCnyPerOrder = salePriceCny * assumptions.platformFeeRate;
  const returnAllowanceCnyPerOrder = assumptions.returnRate * (salePriceCny + assumptions.returnHandlingCnyPerOrder);
  const inventoryCostCnyPerUnit = purchaseCnyPerUnit + assumptions.packagingCnyPerUnit + variableShippingCnyPerUnit + dutyCnyPerUnit;
  const receiptPerOrderCny = salePriceCny - platformFeeCnyPerOrder - assumptions.fulfilmentCnyPerOrder;
  const contributionBeforeAdsCny = receiptPerOrderCny - inventoryCostCnyPerUnit - returnAllowanceCnyPerOrder;
  const breakEvenCpcUsd = Math.max(0, contributionBeforeAdsCny) / assumptions.fxCnyPerUsd * assumptions.conversionRate;
  const fixedCostCny = assumptions.fixedCostCny + shipping.minimumChargeSupplementCny;
  const costs = [
    ['采购', purchaseCnyPerUnit], ['包装', assumptions.packagingCnyPerUnit], ['实际重量运费', variableShippingCnyPerUnit],
    ['模拟采购价税费', dutyCnyPerUnit], ['平台费用', platformFeeCnyPerOrder], ['履约', assumptions.fulfilmentCnyPerOrder], ['退货准备', returnAllowanceCnyPerOrder],
  ].map(([label, value]) => ({ label, basis: '每销售单位', kind: 'variable', currency: 'CNY', amount: round(value), simulated: true }));
  if (purchaseSource) Object.assign(costs[0], { simulated: purchaseSource.simulated, source: purchaseSource });
  costs.push({ label: '一次性支出', basis: '本批', kind: 'fixed', currency: 'CNY', amount: assumptions.fixedCostCny, simulated: true }, { label: '最低运输计费补差', basis: '本批', kind: 'fixed', currency: 'CNY', amount: round(shipping.minimumChargeSupplementCny), simulated: true });
  return {
    salePriceUsd: assumptions.salePriceUsd, salePriceCny: round(salePriceCny), conversionRate: assumptions.conversionRate,
    purchaseCnyPerUnit: round(purchaseCnyPerUnit), packagingCnyPerUnit: assumptions.packagingCnyPerUnit,
    dutyCnyPerUnit: round(dutyCnyPerUnit), variableShippingCnyPerUnit: round(variableShippingCnyPerUnit),
    platformFeeCnyPerOrder: round(platformFeeCnyPerOrder), fulfilmentCnyPerOrder: assumptions.fulfilmentCnyPerOrder,
    returnAllowanceCnyPerOrder: round(returnAllowanceCnyPerOrder), inventoryCostCnyPerUnit: round(inventoryCostCnyPerUnit), receiptPerOrderCny: round(receiptPerOrderCny),
    contributionBeforeAdsCny: round(contributionBeforeAdsCny), actualContributionPerOrderCny: round(contributionBeforeAdsCny + returnAllowanceCnyPerOrder),
    contributionAfterAdsCny: assumptions.conversionRate > 0 ? round(contributionBeforeAdsCny - assumptions.cpcUsd * assumptions.fxCnyPerUsd / assumptions.conversionRate) : null,
    breakEvenCpcUsd: round(breakEvenCpcUsd, 6),
    cpcWithinContributionBoundary: assumptions.conversionRate > 0 && assumptions.cpcUsd < breakEvenCpcUsd,
    fixedCostCny: round(fixedCostCny), startupCashCny: round(input.quantity * inventoryCostCnyPerUnit + fixedCostCny),
    preparationDays: assumptions.productionDays + shipping.transitDays, costs,
  };
}

function trial(econ, assumptions, input, events, eligible, identity) {
  const base = { ...identity, simulationOnly: true, simulatedActualSales: true, day: input.day, executed: false, action: 'blocked', reason: '前置门槛未满足，未回放试销', events: [], totalOrders: 0, maturedAttributedOrders: 0, maturedClicks: 0, cacUsd: null, cashPaidCny: 0, cashReceivedCny: 0, trajectoryExecutable: false };
  if (!eligible) return base;
  // 固定费用在备货付款日已产生损失；先判这个时点，不能让首日销售把历史止损抹去。
  if (econ.fixedCostCny >= assumptions.lossLimitCny) {
    const cash = cashFlow(econ, assumptions, [], 0);
    return { ...base, action: 'stop', reason: `开售前${econ.preparationDays}天的固定支出已达到损失上限，未开始试销或投放`,
      firstLossLimitDay: -econ.preparationDays, firstBreachDay: null, refunds: 0, adSpendCny: 0,
      experimentContributionCny: -econ.fixedCostCny, remainingInventory: input.quantity,
      remainingInventoryValueCny: round(input.quantity * econ.inventoryCostCnyPerUnit),
      liquidationScenarioCny: round(input.quantity * econ.inventoryCostCnyPerUnit * 0.5),
      cashPaidCny: cash.cashPaidCny, cashReceivedCny: cash.cashReceivedCny, capitalUsedCny: cash.capitalUsedCny,
      actualPeakCashCny: cash.peakCashCny, lossLimitCny: assumptions.lossLimitCny, cashTimeline: cash.timeline,
    };
  }
  const arrived = events.filter(event => event.day <= input.day);
  const mature = arrived.filter(event => event.attributionAvailableDay <= input.day);
  const totalOrders = sum(arrived, 'totalOrders');
  const refunds = sum(arrived, 'refunds');
  const adSpendCny = sum(arrived, 'adSpendUsd') * assumptions.fxCnyPerUsd;
  const maturedAttributedOrders = sum(mature, 'attributedOrders');
  const maturedClicks = sum(mature, 'clicks');
  const cacUsd = maturedAttributedOrders ? round(sum(mature, 'adSpendUsd') / maturedAttributedOrders, 6) : null;
  const experimentContributionCny = round(totalOrders * econ.actualContributionPerOrderCny - refunds * (econ.salePriceCny + assumptions.returnHandlingCnyPerOrder) - adSpendCny - econ.fixedCostCny);
  const cash = cashFlow(econ, assumptions, arrived, input.day);
  const firstBreachDay = cash.timeline.find(row => row.intradayPeakCny > input.budgetCny)?.day ?? null;
  let contribution = -econ.fixedCostCny;
  let firstLossLimitDay = null;
  for (const event of arrived) {
    contribution += event.totalOrders * econ.actualContributionPerOrderCny - event.refunds * (econ.salePriceCny + assumptions.returnHandlingCnyPerOrder) - event.adSpendUsd * assumptions.fxCnyPerUsd;
    if (contribution <= -assumptions.lossLimitCny && firstLossLimitDay === null) firstLossLimitDay = event.day;
  }
  let action = 'observe';
  let reason = '归因或样本尚未成熟，继续限额观察仿真轨迹';
  if (firstBreachDay !== null) { action = 'stop'; reason = `第${firstBreachDay}天超过预算；后续冻结轨迹不可视为已执行，后续回款不消除历史缺口`; }
  else if (firstLossLimitDay !== null) { action = 'stop'; reason = `第${firstLossLimitDay}天达到损失上限，停止追加投入`; }
  else if (totalOrders >= input.quantity) { action = 'stop'; reason = '当前首批库存售完，停止本批广告并重新核验补货'; }
  else if (totalOrders >= 10 && refunds / totalOrders >= 0.2) { action = 'adjust'; reason = '退款比例过高，先核验商品与页面'; }
  else if (maturedClicks >= 100 && maturedAttributedOrders >= 10) {
    if (cacUsd * assumptions.fxCnyPerUsd >= econ.contributionBeforeAdsCny) { action = 'adjust'; reason = '成熟获客成本超出可承受贡献'; }
    else { action = 'continue'; reason = '成熟仿真样本的贡献门槛满足，维持限额；真实需求仍待验证'; }
  }
  return { ...base, executed: true, action, reason, events: arrived, totalOrders, refunds, maturedAttributedOrders, maturedClicks, cacUsd,
    adSpendCny: round(adSpendCny), experimentContributionCny, remainingInventory: input.quantity - totalOrders,
    remainingInventoryValueCny: round((input.quantity - totalOrders) * econ.inventoryCostCnyPerUnit),
    liquidationScenarioCny: round((input.quantity - totalOrders) * econ.inventoryCostCnyPerUnit * 0.5),
    cashPaidCny: cash.cashPaidCny, cashReceivedCny: cash.cashReceivedCny, capitalUsedCny: cash.capitalUsedCny, actualPeakCashCny: cash.peakCashCny,
    firstBreachDay, firstLossLimitDay, trajectoryExecutable: firstBreachDay === null && firstLossLimitDay === null,
    lossLimitCny: assumptions.lossLimitCny, cashTimeline: cash.timeline,
  };
}

function buildPlan(context, input, profileId, variant, purchaseSource) {
  const a = variant.assumptions;
  const identity = identityFor(context, input, profileId, variant.variant, a);
  const specificationVersion = `${a.quoteVersion}:${variant.variant}`;
  const specification = { ...identity, version: specificationVersion, profileId, simulated: true, unit: a.unitLabel, piecesPerUnit: a.piecesPerUnit, material: a.material, unitWeightKg: a.unitWeightKg, packagingCnyPerUnit: a.packagingCnyPerUnit };
  const selectedTier = [...a.purchaseTiers].filter(tier => tier.minQuantity <= input.quantity).sort((x, y) => y.minQuantity - x.minQuantity)[0] ?? null;
  const quotation = { ...identity, id: `${identity.planId}:quotation`, simulated: true, specificationVersion, quoteVersion: a.quoteVersion, source: '本地版本化仿真报价', unit: a.quoteUnit, quantity: input.quantity, moq: a.moq, currency: 'CNY', tiers: a.purchaseTiers, selectedTier, validForSimulationVersion: PLAN_SIMULATION_VERSION, validThroughTrialDay: 30 };
  if (purchaseSource) {
    Object.assign(quotation, {
      simulated: purchaseSource.simulated, source: purchaseSource.label,
      sourceMode: purchaseSource.mode, provenance: purchaseSource, priceType: 'listing_reference',
    });
    delete quotation.validForSimulationVersion;
    delete quotation.validThroughTrialDay;
  }
  const route = a[input.shipping];
  const actualWeightKg = input.quantity * a.unitWeightKg;
  const billableWeightKg = Math.max(actualWeightKg, route.minimumBillableKg);
  const shipping = { ...identity, ...route, simulated: true, mode: input.shipping, actualWeightKg: round(actualWeightKg, 6), billableWeightKg: round(billableWeightKg, 6),
    accepted: actualWeightKg <= route.maxAcceptedKg, totalCny: round(billableWeightKg * route.rateCnyPerKg), minimumChargeSupplementCny: round((billableWeightKg - actualWeightKg) * route.rateCnyPerKg),
    billingBasis: '仿真实际包装总重量；体积重与箱规尚未建模，真实运输需重新报价', origin: 'CN' };
  const reasons = [];
  if (!shipping.accepted) reasons.push('实际重量超过仿真运输接货上限');
  if (input.quantity < a.moq || !selectedTier) reasons.push('数量低于MOQ或缺少匹配报价阶梯');
  if (!selectedTier) return { ...identity, variant: variant.variant, title: variant.title, status: 'blocked', reasons, specification, quotation, shipping, economics: null, trial: trial(null, a, input, [], false, identity), communitySuggestion: variant.communitySuggestion };
  const econ = economics(a, input, selectedTier, shipping, purchaseSource);
  const plannedEvents = createPlanEvents(a, input.quantity, 'steady', identity);
  const plannedCash = cashFlow(econ, a, plannedEvents);
  econ.peakCashCny = plannedCash.peakCashCny;
  econ.cashTimeline = plannedCash.timeline;
  if (econ.contributionBeforeAdsCny <= 0) reasons.push('广告前每单贡献不为正');
  if (a.conversionRate <= 0) reasons.push('转化率为零，不能进入试销');
  else if (!econ.cpcWithinContributionBoundary) reasons.push('CPC达到或超过盈亏平衡边界');
  if (econ.peakCashCny > input.budgetCny) reasons.push(`计划峰值现金${econ.peakCashCny}元超过预算${input.budgetCny}元`);
  const status = reasons.length ? 'blocked' : 'ready';
  return { ...identity, variant: variant.variant, title: variant.title, status, reasons, specification, quotation, shipping, economics: econ,
    assumptions: a, communitySuggestion: variant.communitySuggestion,
    trial: trial(econ, a, input, input.scenario === 'steady' ? plannedEvents : createPlanEvents(a, input.quantity, input.scenario, identity), status === 'ready', identity),
  };
}

export function evaluateProductPlan(context, options = {}) {
  return evaluatePlan(context, validate(context, options), options);
}

export function validateSelectedStockOptions(context, options = {}) {
  object(options, 'options');
  whitelist(options, Object.keys(DEFAULT_OPTIONS).filter(key => key !== 'quantity'), 'options');
  if (Object.hasOwn(options, 'assumptions')) {
    object(options.assumptions, 'assumptions');
    whitelist(options.assumptions, ASSUMPTION_KEYS.filter(key => !PURCHASE_ASSUMPTIONS.includes(key)), 'assumptions');
  }
  return validate(context, options);
}

// 采购条件由研究接口在事务内从现有供应快照导出。
export function evaluateSelectedStockPlan(context, input, options, purchase) {
  return evaluatePlan(context, { ...input, quantity: purchase.salesQuantity }, options, purchase);
}

function evaluatePlan(context, input, options, purchase) {
  const source = structuredClone(context.selectionRef);
  // 在线版本即使来自已冻结上下文，也须在继续计算前核对撤回和时效。
  const selectedLegal = source.ruleVersion.startsWith('online-') ? legalMetadata(source.market, source.ruleVersion)
    : (context.legalMetadata ?? context.legalScreening);
  const profile = input.simulationProfile === 'manual' ? { id: 'manual', label: '人工明确假设', matchBasis: '用户选择manual，完全提供方案参数' } : selectSimulationProfile(context.product);
  const profileDefaults = profile.id && profile.id !== 'manual' ? profileAssumptions(profile.id) : {};
  const userPrice = Object.hasOwn(input.assumptions, 'salePriceUsd');
  const salePriceUsd = userPrice ? input.assumptions.salePriceUsd : context.product.price;
  const audit = {
    algorithmVersion: PLAN_ALGORITHM_VERSION, simulationVersion: PLAN_SIMULATION_VERSION, scoringVersion: SCORING_VERSION, simulationOnly: true,
    complianceApproval: false, legalCoverage: selectedLegal?.mode === 'online' ? 'limited_online' : 'limited_offline',
    ...(selectedLegal ? {legalMetadata: structuredClone(selectedLegal)} : {}),
    demandInferredFromPurchaseSignal: false, marketRatesVerified: false,
    price: { value: salePriceUsd ?? null, currency: 'USD', source: userPrice ? 'user_supplied_simulation' : 'mother_table', sourceAsin: source.sourceAsin, listingUnitVerified: false },
    displayCurrency: 'USD', calculationCurrency: 'CNY', assumptions: [],
    boundaries: [
      '当前所选法规规则未命中只允许仿真演示，不代表合规核准或可真实上架。',
      '国家与平台只绑定所选来源；本版费用、物流、税率和汇率统一使用公开列出的仿真参数，不是当地费率。',
      '母表售价以USD展示；仿真包装件数未核对原Listing计价单位，规格、报价和售价须真实询样后重新确认。',
      '所有销量、点击、归因、退款、供应商与回款轨迹均为仿真；购买档位、评论数与星级不转换为需求。',
      '改进建议来自本地手写模板，不是真实知乎检索或大模型提取，改进版不自动提高转化率。',
      '第1天表示货已入仓开售；采购、物流与一次性费用在负日期一次付清。',
      '固定支出在备货付款日达到损失上限即停止，首日利润不能抵消已经发生的止损；此时不回放销售或广告。',
      '稳态轨迹用于准入，坏情景用于复盘；停止日之后的冻结轨迹不得解释为已执行广告。',
      '海运按实际重量和最低计费建模；体积重、箱规、税则与真实报关计税基础仍需核验。',
      '退款按全额销售价及显式处理费支出，平台和履约费不返还，退货不恢复可售库存；这也是仿真假设。',
      '八因素使用未校准的演示规则；缺失的真实市场、社区与供应商指标以显式仿真假设补充，分数不代表成功概率。',
      '评分比较同一商品的具体方案；试销结果仅决定当前推荐资格，不反向填入试销前评分。',
    ],
    formulas: [
      '可变贡献=售价CNY-采购-包装-实际重量运费-模拟采购价税费-平台费-履约费-退货准备；不减固定费用',
      '固定费用=一次性支出+最低运输计费补差；模拟税费=采购价×显式税率，不声称真实报关计税口径',
      '启动现金=首批采购包装实际运费税费+固定费用；峰值=max(累计已付-累计已到账)，同日先付后收',
      '盈亏平衡CPC=广告前贡献CNY÷仿真汇率×显式转化率',
      '试销贡献=已售单位×不含退货准备的贡献-实际仿真退款与处理费-广告-固定费用；未售库存不当现金',
    ],
  };
  if (purchase) {
    audit.boundaries[3] = '销量、点击、归因、退款和回款轨迹使用仿真；购买档位、评论数与星级不转换为需求。';
    audit.boundaries[4] = '现货方案沿用供应挂牌参考价。社区观点作为线索附带，转化和退货率沿用仿真假设。';
  }
  const result = { status: 'needs_inputs', sourceAsin: source.sourceAsin, market: source.market, platform: source.platform, selectionRef: source,
    product: structuredClone(context.product), legal: structuredClone(context.legal), inputs: input, profile, summary: { status: 'needs_inputs', recommendedPlanId: null, reasons: [] }, plans: [], missingInputs: [], audit };
  const finish = (status, reasons) => {
    const { plans, comparison } = compareProductPlans(result.plans, input, { priceSource: audit.price, selectionRef: source, suppliedOptionKeys: Object.keys(options) });
    return { ...result, plans, comparison, status, summary: { ...result.summary, status, reasons,
      recommendedPlanId: comparison.recommendedPlanId, entryEligiblePlanId: comparison.entryEligiblePlanId } };
  };
  if (context.legal.status !== 'not_flagged') return finish('blocked', ['法规初筛禁止或待核，不能生成试销执行方案']);
  if (purchase) {
    const templateMatchesPackaging = purchase.assumptions.piecesPerUnit === profileDefaults.piecesPerUnit &&
      PROFILE_PURCHASE_UNITS[profile.id]?.includes(purchase.source.unit);
    if (!templateMatchesPackaging) {
      delete profileDefaults.unitWeightKg;
      delete profileDefaults.packagingCnyPerUnit;
    }
  }
  const assumptions = { ...profileDefaults, ...input.assumptions, ...purchase?.assumptions, salePriceUsd };
  result.missingInputs.push(...REQUIRED_ASSUMPTIONS.filter(key => !Object.hasOwn(assumptions, key)).map(key => `assumptions.${key}`));
  if (!(salePriceUsd > 0)) result.missingInputs.push('assumptions.salePriceUsd');
  if (!profile.id) return finish('needs_inputs', ['所选商品未匹配唯一自动模板，请使用manual并提供完整明确假设']);
  if (result.missingInputs.length) return finish('needs_inputs', ['缺少价格或必要方案假设，未用默认有利值放行']);
  audit.assumptions = Object.entries(assumptions).filter(([key]) => key !== 'salePriceUsd').map(([key, value]) => {
    const source = purchase?.sources[key];
    return { key, value: structuredClone(value), simulated: source?.simulated ?? true,
      source: source ?? (Object.hasOwn(input.assumptions, key) ? 'user_supplied_simulation' : 'versioned_simulation_profile') };
  });
  if (assumptions.quoteUnit !== assumptions.unitLabel) {
    result.missingInputs.push('assumptions.quoteUnit');
    return finish('needs_inputs', ['报价单位与销售单位不一致，需明确换算后重新提供报价']);
  }
  const variants = purchase ? [{ variant: 'base', title: '所选现货方案', assumptions, communitySuggestion: null }] : profileVariants(profile.id, assumptions);
  result.plans = variants.map(variant => buildPlan(context, input, profile.id, variant, purchase?.source));
  const eligible = result.plans.filter(plan => plan.status === 'ready');
  return finish(eligible.length ? 'ready' : 'blocked', eligible.length ? ['经营门槛满足仅供仿真回放；真实法规、规格、报价和需求仍待核验'] : result.plans.flatMap(plan => plan.reasons));
}
