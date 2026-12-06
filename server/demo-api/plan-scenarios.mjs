// 以下均为版本化演示参数，不是供应报价、物流费率或目标市场需求证据。
export const PLAN_SIMULATION_VERSION = 'product-plan-simulation-v1';
export const PLAN_ALGORITHM_VERSION = 'product-plan-economics-v2';

const COMMON = {
  fxCnyPerUsd: 7.2, moq: 10, quoteVersion: PLAN_SIMULATION_VERSION,
  sea: { rateCnyPerKg: 6, minimumBillableKg: 100, maxAcceptedKg: 3000, transitDays: 32 },
  air: { rateCnyPerKg: 38, minimumBillableKg: 1, maxAcceptedKg: 500, transitDays: 8 },
  dutyRate: 0.06, platformFeeRate: 0.15, fulfilmentCnyPerOrder: 24,
  returnHandlingCnyPerOrder: 0, fixedCostCny: 500, productionDays: 10,
  cpcUsd: 0.24, conversionRate: 0.06, dailyClicks: 40,
  attributionLagDays: 3, payoutLagDays: 14, lossLimitCny: 2000,
};

const PROFILES = {
  underwear: {
    label: '内裤仿真规格', unitLabel: '三条装销售套', piecesPerUnit: 3,
    material: '仿真棉混纺面料', unitWeightKg: 0.22, packagingCnyPerUnit: 2, returnRate: 0.05,
    purchaseTiers: [{ minQuantity: 10, priceCnyPerUnit: 24 }, { minQuantity: 200, priceCnyPerUnit: 22 }, { minQuantity: 500, priceCnyPerUnit: 20 }],
    improvement: { title: '尺寸稳定性对照版', material: '仿真预缩棉混纺面料', purchaseDeltaCny: 3, packagingDeltaCny: 0.3, weightDeltaKg: 0.01, hypothesis: '预缩工艺可能改善洗后尺寸稳定性，须用样品比较；不预设转化提升。' },
  },
  phone_case: {
    label: '手机壳仿真规格', unitLabel: '单件销售盒', piecesPerUnit: 1,
    material: '仿真TPU手机保护壳', unitWeightKg: 0.08, packagingCnyPerUnit: 1.2, returnRate: 0.04,
    purchaseTiers: [{ minQuantity: 10, priceCnyPerUnit: 7 }, { minQuantity: 200, priceCnyPerUnit: 6.2 }, { minQuantity: 500, priceCnyPerUnit: 5.6 }],
    improvement: { title: '边角缓冲对照版', material: '仿真TPU加厚边角保护壳', purchaseDeltaCny: 1.5, packagingDeltaCny: 0.2, weightDeltaKg: 0.01, hypothesis: '边角加厚可能改善跌落保护，兼容型号与样品效果待核验；不预设转化提升。' },
  },
  coffee_mug: {
    label: '马克杯仿真规格', unitLabel: '单只销售盒', piecesPerUnit: 1,
    material: '仿真陶瓷杯体', unitWeightKg: 0.8, packagingCnyPerUnit: 3, returnRate: 0.06,
    fulfilmentCnyPerOrder: 28.8,
    purchaseTiers: [{ minQuantity: 10, priceCnyPerUnit: 14 }, { minQuantity: 200, priceCnyPerUnit: 12.8 }, { minQuantity: 500, priceCnyPerUnit: 11.5 }],
    improvement: { title: '防碎包装对照版', material: '仿真陶瓷杯体与加强缓冲包装', purchaseDeltaCny: 0, packagingDeltaCny: 2, weightDeltaKg: 0.05, hypothesis: '加强缓冲包装可能减少运输破损，须做样品跌落测试；不预设退货或转化改善。' },
  },
};

function profileMatches(text) {
  const matches = [];
  if (/\bunderwear\b|\bboxers?\s+(?:briefs?|shorts?)\b|\b(?:men(?:'s|s)?|women(?:'s|s)?|boys|girls|cotton|stretch)\b.{0,80}\b(?:briefs|boxers)\b|内裤|平角裤/i.test(text)) matches.push('underwear');
  if ((/\b(?:phone|iphone|galaxy|smartphone|samsung)\b/i.test(text) && /\b(?:case|cover)s?\b/i.test(text)) || /手机壳|手机保护套/i.test(text)) matches.push('phone_case');
  if (/\bmugs?\b|马克杯|咖啡杯/i.test(text)) matches.push('coffee_mug');
  return matches;
}

export function selectSimulationProfile(product) {
  const unresolved = matchBasis => ({ id: null, label: '缺少明确品类仿真模板', matchBasis });
  // 先检查标题的主商品短语。for/with后的适用对象或附带件不能反向决定主商品品类。
  const primaryTitle = product.title.split(/\b(?:for|with|including|includes?|fits|compatible\s+with|designed\s+for)\b|适用于|适配|用于|附带|配有|带有/i)[0];
  // 有限的功能中心词只负责保守拒绝配件、设备与收纳展示用品，不尝试开放语义分类。
  const accessoryOrEquipment = /\b(?:warmers?|heaters?|racks?|holders?|lids?|sleeves?|stands?|organizers?|dividers?|displays?|hangers?|shelves|shelf|mannequins?|press(?:es)?|printers?)\b|\b(?:electric|heated|heating)\b|加热|保温器|收纳|整理|分隔|展示|陈列|杯盖|杯套|杯架|支架|模具/i;
  if (accessoryOrEquipment.test(primaryTitle) || accessoryOrEquipment.test(product.category ?? '')) return unresolved('所选商品标题或分类指向配件、设备或收纳展示用品，不能套用主商品模板');
  const titleMatches = profileMatches(product.title);
  const primaryMatches = profileMatches(primaryTitle);
  const categoryMatches = profileMatches(product.category ?? '');
  const candidates = [...new Set([...titleMatches, ...categoryMatches])];
  if (candidates.length !== 1) return unresolved(candidates.length ? '所选商品的标题与分类出现多个品类，需人工假设' : '所选商品的标题与分类未命中有限模板');
  const id = candidates[0];
  // “Case for iPhone”是壳为主、手机型号为适用对象；其他品类须在主商品短语中明确出现。
  const phoneCasePrimary = id === 'phone_case' && /\b(?:case|cover)s?\b|手机壳|手机保护套/i.test(primaryTitle);
  if (titleMatches.length !== 1 || (!primaryMatches.includes(id) && !phoneCasePrimary)) return unresolved('标题未明确主商品，或仅在适用对象中提及品类；分类不能代替主商品证据');
  return { id, label: PROFILES[id].label, matchBasis: '所选母表商品标题的明确主商品短语；分类仅用于冲突核对' };
}

export function profileAssumptions(profileId) {
  const { label, improvement, ...profile } = PROFILES[profileId];
  return structuredClone({ ...COMMON, ...profile, quoteUnit: profile.unitLabel });
}

export function profileVariants(profileId, assumptions) {
  const base = { variant: 'base', title: profileId === 'manual' ? '人工假设通用方案' : '基础对照方案', assumptions: structuredClone(assumptions), communitySuggestion: null };
  if (profileId === 'manual') return [base];
  const improvement = PROFILES[profileId].improvement;
  const changed = structuredClone(assumptions);
  changed.material = improvement.material;
  changed.purchaseTiers = changed.purchaseTiers.map(tier => ({ ...tier, priceCnyPerUnit: tier.priceCnyPerUnit + improvement.purchaseDeltaCny }));
  changed.packagingCnyPerUnit += improvement.packagingDeltaCny;
  changed.unitWeightKg += improvement.weightDeltaKg;
  return [base, {
    variant: 'improved', title: improvement.title, assumptions: changed,
    communitySuggestion: { simulated: true, source: '本地手写仿真建议映射', method: '有限品类模板；未连接知乎，未调用大模型', hypothesis: improvement.hypothesis, verified: false },
  }];
}

// 逐日订单只来自显式点击与转化假设，完全不读取历史购买档位或评论数。
export function createPlanEvents(assumptions, quantity, scenario, identity) {
  let totalOrders = 0;
  let expectedOrders = 0;
  let expectedRefunds = 0;
  let totalRefunds = 0;
  return Array.from({ length: 30 }, (_, index) => {
    const day = index + 1;
    const clicks = totalOrders < quantity ? assumptions.dailyClicks : 0;
    expectedOrders += clicks * assumptions.conversionRate;
    const orders = Math.min(quantity - totalOrders, Math.max(0, Math.floor(expectedOrders + 1e-9) - totalOrders));
    totalOrders += orders;
    const refundRate = scenario === 'returns' && day >= 10 ? Math.min(1, assumptions.returnRate + 0.3) : assumptions.returnRate;
    expectedRefunds += orders * refundRate;
    const refunds = Math.min(totalOrders - totalRefunds, Math.max(0, Math.floor(expectedRefunds + 1e-9) - totalRefunds));
    totalRefunds += refunds;
    return {
      ...identity, id: `${identity.planId}:day-${day}`, day, simulated: true,
      clicks, totalOrders: orders, attributedOrders: orders, refunds,
      adSpendUsd: Math.round(clicks * assumptions.cpcUsd * (scenario === 'costly' ? 6 : 1) * 1e6) / 1e6,
      attributionAvailableDay: day + assumptions.attributionLagDays,
      payoutAvailableDay: day + assumptions.payoutLagDays,
    };
  });
}
