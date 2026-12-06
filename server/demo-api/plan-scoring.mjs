import { createHash } from 'node:crypto';

export const SCORING_VERSION = 'eight-factor-demo-v1';
export const DEFAULT_SCORE_WEIGHTS = Object.freeze({ demand: 20, profitability: 20, entryOpportunity: 15, differentiation: 15, replicability: 10, supplyChain: 10, growth: 5, operationalRisk: 5 });
const MARKET_DEFAULTS = Object.freeze({ monthlyDemandUnits: 600, previousPeriodDemandUnits: 550, promotionDrivenShare: 0.25, top5Share: 0.55, newEntrantSuccessRate: 0.35, brandDrivenShare: 0.6, painSeverity: 0.8 });
const PLAN_DEFAULTS = Object.freeze({
  base: Object.freeze({ solutionCoverage: 0.3, implementationConfidence: 0.9, onTimeDeliveryRate: 0.9, qualityPassRate: 0.96 }),
  improved: Object.freeze({ solutionCoverage: 0.85, implementationConfidence: 0.8, onTimeDeliveryRate: 0.9, qualityPassRate: 0.96 }),
});
const FORMULA_POLICY = Object.freeze({ version: SCORING_VERSION, kind: 'demo_policy', calibrated: false,
  normalization: '固定锚点裁剪至0–100，不随参与比较的方案增减重新归一化',
  anchors: { demandUnitsPer30Days: 1000, fullBatchNetMargin: 0.30, productionDays: 60, growthFloor: -0.20, growthCeiling: 0.20, returnRate: 0.25, preparationDays: 90 },
  explanation: '锚点、分项比例与缺项默认值均为版本化演示假设，未经真实经营结果校准；综合分不是成功概率。',
});
const clip = value => Math.min(1, Math.max(0, value));
const round = value => Math.round((value + Number.EPSILON) * 100) / 100;

function invalid(message) {
  const error = new Error(message);
  error.status = error.statusCode = 400;
  error.code = 'INVALID_PRODUCT_PLAN_INPUT';
  throw error;
}

function object(value, name, allowed) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) invalid(`${name} 必须是 JSON 对象`);
  for (const key of Object.keys(value)) if (!allowed.includes(key)) invalid(`${name} 不支持字段：${key}`);
}

function range(value, name, minimum, maximum, exclusiveMinimum = false) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value > maximum || (exclusiveMinimum ? value <= minimum : value < minimum)) invalid(`${name} 必须是${exclusiveMinimum ? '大于' : '不小于'}${minimum}且不大于${maximum}的有限数值`);
}

export function validateScoringOptions(value = {}) {
  object(value, 'scoring', ['weights', 'marketAssumptions', 'planAssumptions']);
  if (Object.hasOwn(value, 'weights')) {
    object(value.weights, 'scoring.weights', Object.keys(DEFAULT_SCORE_WEIGHTS));
    for (const key of Object.keys(DEFAULT_SCORE_WEIGHTS)) {
      if (!Object.hasOwn(value.weights, key)) invalid(`scoring.weights 缺少 ${key}，自定义权重必须完整包含八项`);
      range(value.weights[key], `scoring.weights.${key}`, 0, 100);
    }
    if (Math.abs(Object.values(value.weights).reduce((total, weight) => total + weight, 0) - 100) > 1e-8) invalid('scoring.weights 八项权重合计必须为100，不自动归一化');
  }
  if (Object.hasOwn(value, 'marketAssumptions')) {
    object(value.marketAssumptions, 'scoring.marketAssumptions', Object.keys(MARKET_DEFAULTS));
    for (const [key, number] of Object.entries(value.marketAssumptions)) {
      const demand = ['monthlyDemandUnits', 'previousPeriodDemandUnits'].includes(key);
      range(number, `scoring.marketAssumptions.${key}`, 0, demand ? 1e9 : 1, key === 'previousPeriodDemandUnits');
    }
  }
  if (Object.hasOwn(value, 'planAssumptions')) {
    object(value.planAssumptions, 'scoring.planAssumptions', ['base', 'improved']);
    for (const [variant, values] of Object.entries(value.planAssumptions)) {
      object(values, `scoring.planAssumptions.${variant}`, Object.keys(PLAN_DEFAULTS.base));
      for (const [key, number] of Object.entries(values)) range(number, `scoring.planAssumptions.${variant}.${key}`, 0, 1);
    }
  }
  // 只补权重。保留假设是否由调用者提供的信息，避免把默认值误标为用户输入。
  return structuredClone({ ...value, weights: value.weights ?? DEFAULT_SCORE_WEIGHTS });
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  return value;
}

const missing = {
  demand: ['缺少目标国家平台同口径、去促销影响的真实需求和销量数据'],
  profitability: ['采购报价、税费、汇率、物流、平台费用、广告转化与退货率尚未真实核价', '原Listing与仿真包装的销售单位尚未核对；本指标假设首批全部售出'],
  entryOpportunity: ['缺少目标类目的真实竞争集中度、符合观察期的新卖家样本和成功率'],
  differentiation: ['痛点严重性、方案覆盖率与可实现程度为手写仿真假设', '未接入真实知乎证据、样品验证或目标市场偏好验证，不代表转化提升'],
  replicability: ['缺少目标市场成功样本的品牌与促销依赖归因；本分只是复制难度代理指标'],
  supplyChain: ['缺少真实供应商准时交付、抽检合格率与生产记录'],
  growth: ['缺少连续两个30天、同市场同口径且去季节影响的真实需求时间序列'],
  operationalRisk: ['退货、资金峰值和备货周期均由仿真假设推导；未覆盖全部经营风险'],
};

function scorePlan(plan, input, scoring, metadata) {
  const weights = scoring.weights;
  const empty = { version: SCORING_VERSION, weights: { ...weights }, factors: [], totalScore: null, displayTotalScore: null,
    status: 'unavailable', eligible: false, rank: null, reasons: [], simulationOnly: true, realEvidenceComplete: false };
  const econ = plan.economics;
  const a = plan.assumptions;
  if (!econ || !a || !Number.isFinite(econ.contributionAfterAdsCny) || !(econ.salePriceCny > 0)) {
    return { ...empty, reasons: [...(plan.reasons ?? []), '缺少可计算的经济方案或正售价，未用仿真综合分绕过资料与经营门槛'] };
  }
  const raw = (key, value, unit, source, simulated = true) => ({ key, value, unit, source, simulated });
  const marketInput = key => raw(key, scoring.marketAssumptions?.[key] ?? MARKET_DEFAULTS[key], key.endsWith('Units') ? '销售单位/30天（仿真）' : '比例0–1',
    { kind: Object.hasOwn(scoring.marketAssumptions ?? {}, key) ? 'user_supplied_simulation' : 'versioned_simulation_profile', path: `options.scoring.marketAssumptions.${key}`, version: SCORING_VERSION });
  const variantInput = key => raw(key, scoring.planAssumptions?.[plan.variant]?.[key] ?? PLAN_DEFAULTS[plan.variant]?.[key] ?? PLAN_DEFAULTS.base[key], '比例0–1',
    { kind: Object.hasOwn(scoring.planAssumptions?.[plan.variant] ?? {}, key) ? 'user_supplied_simulation' : 'versioned_simulation_profile', path: `options.scoring.planAssumptions.${plan.variant}.${key}`, version: SCORING_VERSION });
  const assumptionInput = (key, unit) => raw(key, a[key], unit, { kind: Object.hasOwn(input.assumptions ?? {}, key) ? 'user_supplied_simulation' : 'versioned_simulation_profile', path: `plan.assumptions.${key}` });
  const economicInput = (key, unit) => raw(key, econ[key], unit, { kind: 'calculated_from_simulation', path: `plan.economics.${key}`, explanation: '由方案假设与价格混合推导，包含仿真成本、费率或转化输入，不是已实现经营结果' });
  const optionInput = (key, unit) => {
    const supplied = metadata.suppliedOptionKeys ? metadata.suppliedOptionKeys.includes(key) : Object.hasOwn(input, key);
    return raw(key, input[key], unit, {
      kind: supplied ? 'user_input' : 'demo_default',
      path: supplied ? `options.${key}` : `product-plan.DEFAULT_OPTIONS.${key}`,
      ...(!supplied ? { version: SCORING_VERSION, explanation: '调用者未提供此项，使用版本化演示默认值，尚未确认实际采购数量或可投入预算' } : {}),
    }, !supplied);
  };
  const historicalPrice = (typeof metadata.priceSource === 'string' ? metadata.priceSource : metadata.priceSource?.source) === 'mother_table';
  const priceInput = raw('salePriceUsd', econ.salePriceUsd, 'USD/销售单位', {
    kind: historicalPrice ? 'historical_mother_table' : 'user_supplied_simulation',
    path: historicalPrice ? 'context.product.price' : 'options.assumptions.salePriceUsd',
    sourceAsin: metadata.selectionRef?.sourceAsin ?? metadata.priceSource?.sourceAsin ?? null,
    explanation: historicalPrice ? '美国Amazon 2023-09历史母表价格，未核对仿真包装计价单位；不是目标国当前成交价' : '调用者明确提供的仿真售价',
  }, !historicalPrice);
  const m = key => scoring.marketAssumptions?.[key] ?? MARKET_DEFAULTS[key];
  const p = key => scoring.planAssumptions?.[plan.variant]?.[key] ?? PLAN_DEFAULTS[plan.variant]?.[key] ?? PLAN_DEFAULTS.base[key];
  const headroom = input.budgetCny > 0 ? clip((input.budgetCny - econ.peakCashCny) / input.budgetCny) : 0;
  const factor = (key, label, score, formula, inputs) => ({ key, label, score, weight: weights[key], weightedContribution: score * weights[key] / 100,
    formula, formulaSource: { version: SCORING_VERSION, kind: 'demo_policy', calibrated: false }, inputs,
    simulated: true, realEvidenceComplete: false, missingEvidence: [...missing[key]],
  });
  const factors = [
    factor('demand', '真实市场需求', 100 * (0.5 * clip(m('monthlyDemandUnits') / 1000) + 0.5 * (1 - m('promotionDrivenShare'))),
      '100×[0.5×clip(近30天仿真需求量÷1000)+0.5×(1−促销驱动占比)]；clip限制在0到1',
      [marketInput('monthlyDemandUnits'), marketInput('promotionDrivenShare')]),
    factor('profitability', '盈利能力', 100 * clip(((econ.contributionAfterAdsCny - econ.fixedCostCny / input.quantity) / econ.salePriceCny) / 0.30),
      '100×clip([(广告后单件贡献−本批固定费用÷采购数量)÷售价CNY]÷30%)；假设首批全部售出，不是已实现净利',
      [economicInput('contributionAfterAdsCny', 'CNY/销售单位'), economicInput('fixedCostCny', 'CNY/本批'), optionInput('quantity', '销售单位'), economicInput('salePriceCny', 'CNY/销售单位'), priceInput, assumptionInput('fxCnyPerUsd', 'CNY/USD')]),
    factor('entryOpportunity', '市场进入机会', 100 * (0.5 * (1 - m('top5Share')) + 0.5 * m('newEntrantSuccessRate')),
      '100×[0.5×(1−前五卖家需求份额)+0.5×新进入者成功率]；两项均为仿真比例',
      [marketInput('top5Share'), marketInput('newEntrantSuccessRate')]),
    factor('differentiation', '差异化机会', 100 * m('painSeverity') * p('solutionCoverage') * p('implementationConfidence'),
      '100×痛点严重性×方案覆盖率×实现可信度；均为仿真假设，不自动提升转化率或降低退货率',
      [marketInput('painSeverity'), variantInput('solutionCoverage'), variantInput('implementationConfidence')]),
    factor('replicability', '爆款可复制性', 100 * (0.5 * (1 - m('brandDrivenShare')) + 0.5 * (1 - m('promotionDrivenShare'))),
      '100×[0.5×(1−品牌驱动占比)+0.5×(1−促销驱动占比)]；只是复制难度的演示代理指标',
      [marketInput('brandDrivenShare'), marketInput('promotionDrivenShare')]),
    factor('supplyChain', '供应链优势', 100 * (0.4 * p('onTimeDeliveryRate') + 0.4 * p('qualityPassRate') + 0.2 * (1 - clip(a.productionDays / 60))),
      '100×[0.4×准时交付率+0.4×质量合格率+0.2×(1−clip(生产天数÷60))]；MOQ与报价先作为门槛',
      [variantInput('onTimeDeliveryRate'), variantInput('qualityPassRate'), assumptionInput('productionDays', '天')]),
    factor('growth', '市场增长潜力', 100 * clip(((m('monthlyDemandUnits') / m('previousPeriodDemandUnits') - 1) + 0.20) / 0.40),
      '100×clip([(近30天需求量÷前30天需求量−1)+20%]÷40%)；−20%为0分，持平50分，+20%为100分',
      [marketInput('monthlyDemandUnits'), marketInput('previousPeriodDemandUnits')]),
    factor('operationalRisk', '运营风险', 100 * (0.5 * (1 - clip(a.returnRate / 0.25)) + 0.3 * headroom + 0.2 * (1 - clip(econ.preparationDays / 90))),
      '100×[0.5×(1−clip(退货率÷25%))+0.3×clip((预算−计划峰值现金)÷预算)+0.2×(1−clip(备货天数÷90))]；零预算余量项取0，风险越低分越高',
      [assumptionInput('returnRate', '比例0–1'), optionInput('budgetCny', 'CNY'), economicInput('peakCashCny', 'CNY'), economicInput('preparationDays', '天')]),
  ];
  const eligible = plan.status === 'ready' && ['observe', 'continue'].includes(plan.trial?.action);
  const reasons = plan.status !== 'ready' ? [...(plan.reasons ?? []), '经营门槛未满足，不参与推荐排序']
    : eligible ? [] : [`试销动作为${plan.trial?.action ?? '未知'}，综合分仅供诊断，不参与推荐排序`];
  const totalScore = factors.reduce((total, row) => total + row.weightedContribution, 0);
  return { ...empty, status: 'scored', factors, totalScore, displayTotalScore: round(totalScore), eligible, reasons };
}

export function compareProductPlans(plans, input, metadata = {}) {
  const scoring = validateScoringOptions(input.scoring);
  const scoredPlans = plans.map(plan => ({ ...plan, scoring: scorePlan(plan, input, scoring, metadata) }));
  const byScore = (a, b) => b.scoring.totalScore - a.scoring.totalScore || (a.planId < b.planId ? -1 : a.planId > b.planId ? 1 : 0);
  const ranked = scoredPlans.filter(plan => plan.scoring.eligible).sort(byScore);
  for (const [index, plan] of ranked.entries()) plan.scoring.rank = index + 1;
  const ranking = ranked.map(plan => ({ rank: plan.scoring.rank, planId: plan.planId, totalScore: plan.scoring.totalScore, displayTotalScore: plan.scoring.displayTotalScore }));
  const entryEligible = scoredPlans.filter(plan => plan.status === 'ready' && plan.scoring.totalScore !== null).sort(byScore);
  const identity = { version: SCORING_VERSION, weights: scoring.weights, selectionRef: metadata.selectionRef ?? null,
    plans: scoredPlans.map(plan => ({ planId: plan.planId, factors: plan.scoring.factors, totalScore: plan.scoring.totalScore, eligible: plan.scoring.eligible })).sort((a, b) => a.planId < b.planId ? -1 : a.planId > b.planId ? 1 : 0) };
  return { plans: scoredPlans, comparison: {
    version: SCORING_VERSION, weights: { ...scoring.weights }, comparisonId: createHash('sha256').update(JSON.stringify(canonical(identity))).digest('hex'),
    formulaPolicy: structuredClone(FORMULA_POLICY), ranking, recommendedPlanId: ranked[0]?.planId ?? null,
    entryEligiblePlanId: entryEligible[0]?.planId ?? null, simulationOnly: true, scope: 'same_product_variants',
    realEvidenceComplete: false, missingEvidence: [...new Set(Object.values(missing).flat())],
    boundaries: ['仅比较同一所选ASIN的方案变体，不能据此推断跨商品市场机会。', '所有因子均含仿真输入，购买档位、评论数、星级和未来试销业绩不转为需求或评分。', '进入机会与需求、可复制性部分共享输入，默认权重是偏好表达，并非统计校准后的独立因子模型。', '法规、资料、报价、MOQ、物流、预算与贡献门槛先执行；试销停止或调整状态不能被高分覆盖。'],
  } };
}
