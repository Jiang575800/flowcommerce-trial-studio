// 全部为本地构造的仿真原始记录；不含获胜方案、最终判断或模型生成的总数。
export const DATASET_VERSION = 'SIM-2026-12-03-v2';
export const AS_OF = '2026-12-03';
export const FX_CNY_PER_USD = 7.2;
export const DEFAULT_INPUTS = Object.freeze({ query: '男士平角内裤', budgetCny: 10000, quantity: 100, priceUsd: 24.99, cpcUsd: 0.45, conversionPct: 10, shipping: 'sea', purchaseDeltaCny: 0, complianceScenario: 'complete', trialScenario: 'steady', day: 7 });

const money = value => Math.round((value + Number.EPSILON) * 100) / 100;
const date = day => new Date(Date.UTC(2026, 11, 3 + day)).toISOString().slice(0, 10);
const meta = (observedAt = '2026-12-01') => ({ dataset_version: DATASET_VERSION, source_type: 'synthetic', observed_at: observedAt, available_at: observedAt });

function products() {
  return Array.from({ length: 100 }, (_, index) => {
    const parent = index % 80;
    return {
      ...meta(), id: `SIM-MKT-${String(index + 1).padStart(3, '0')}`, parentId: `SIM-PARENT-${String(parent + 1).padStart(3, '0')}`,
      title: `仿真成人平角内裤三条装 ${parent + 1}`, brand: `SIM-BRAND-${parent % 12 + 1}`,
      marketplace: 'Amazon.com', country: 'US', audience: parent === 79 ? '儿童' : '成人', packCount: parent === 78 ? null : 3,
      currency: 'USD', unit: '三条装销售套', priceUsd: money(17.99 + (parent % 11) * 1.4), monthlySales: parent % 19 === 0 ? 0 : 80 + (parent * 37) % 800,
      reviewCount: parent % 4 === 0 ? parent % 50 : 120 + parent * 23, ageDays: parent % 4 === 0 ? 20 + parent % 60 : 180 + parent * 5,
      illustrativeRank: 10000 - ((80 + parent * 37) % 800) * 10, salesWindowDays: 30,
    };
  });
}

function community() {
  const texts = [
    '滚筒洗烘后内裤缩水，腰围比新买时紧。建议试试预缩工艺，但没有做过对照测试。',
    '同样尺码的平角内裤洗烘三次就缩短了，希望供应商比较预缩处理前后的尺寸。',
    '宿舍用烘干机，内裤缩水明显；换成别的材料也没有改善。',
    '每周机洗再烘干，裤长变短了，怀疑是工艺问题，原因还不确定。',
    '夏天通勤觉得面料闷热，想试轻薄面料，能否透气需要实测。',
    '运动后内裤不透气，宣传换材料就舒服，我还没有验证过。',
    '久坐办公室时面料闷热，轻薄一点是否有效需要比较样品。',
    '平角内裤裤腿上卷，走路要反复拉下来。',
    '跑步时裤腿卷边，长一点的裤腿可能更合适。',
    '腰头勒肚子，坐下更明显，希望缝合处平整些。',
    '我买的腰头舒适，没有勒痕，但家人体验不同。',
    '尺码说明不清楚，不知道身高体重该选哪个号。',
    '冷水手洗后没有缩水，我从不烘干。',
    '滚筒洗烘后没有缩水，可能和具体材质有关。',
    '换轻薄面料后仍然闷热，不能把材料升级当作效果保证。',
    '包装颜色不错，物流也快。',
    '讨论的是儿童运动袜，与成人平角内裤无关。',
    '裤腿上卷只发生在骑车时，日常走路没有遇到。',
    '洗烘后缩水但预缩工艺也未改善，请先做对照样品。',
    '网上的低价不是确认报价，采购前还得核对三条装单位。',
  ];
  return [...texts, texts[0], texts[4], texts[8], texts[12]].map((text, index) => ({
    ...meta(), id: `SIM-ZH-${String(index + 1).padStart(3, '0')}`, source: '仿真知乎式社区', text, authorId: `SIM-AUTHOR-${index + 1}`, contentType: index % 3 === 0 ? '回答' : '讨论', country: 'CN', unit: '条原文',
  }));
}

function specifications(scenario) {
  return [
    { id: 'base', title: '基础版', version: 'base-v1', material: '95% 棉 / 5% 氨纶', construction: '常规平角结构', candidateId: null, testFeeCny: 450 },
    { id: 'wash', title: '尺寸稳定性改款', version: scenario === 'changed' ? 'wash-v2' : 'wash-v1', material: '95% 棉 / 5% 氨纶', construction: scenario === 'changed' ? '预缩处理与新染整工艺' : '预缩处理；洗烘尺寸对照', candidateId: 'wash', testFeeCny: 650 },
    { id: 'premium', title: '升级面料版', version: 'premium-v1', material: scenario === 'missing' ? null : '95% 莫代尔 / 5% 氨纶', construction: '轻薄面料；透气对照', candidateId: 'breathability', testFeeCny: 900 },
  ].map(spec => ({ ...meta(), ...spec, packCount: 3, unit: '三条装销售套', audience: '成人', country: 'US', origin: '中国', responsibleEntity: 'SIM-IMPORTER', labelDraft: 'SIM-标签样稿', careInstructions: '按仿真护理样稿复核', weightPerPackKg: 0.35, volumePerPackM3: 0.002, claims: '舒适贴身；不作抗菌或治疗宣传' }));
}

function quotations(delta) {
  return ['base', 'wash', 'premium'].flatMap((planId, index) => ['A', 'B'].map((vendor, vendorIndex) => ({
    ...meta(), id: `SIM-QUOTE-${planId}-${vendor}`, supplierId: `SIM-SUPPLIER-${vendor}`, planId, specificationVersion: `${planId}-v1`,
    currency: 'CNY', unit: '三条装销售套', packCount: 3, moq: vendorIndex === 0 ? 50 : 100,
    tiers: [{ minQuantity: 50, priceCny: [33, 37, 45][index] + vendorIndex + (index ? delta : 0) }, { minQuantity: 100, priceCny: [30, 34, 42][index] + vendorIndex + (index ? delta : 0) }, { minQuantity: 300, priceCny: [28, 32, 40][index] + vendorIndex + (index ? delta : 0) }],
    scope: '含国内出厂与包装；不含国际运费、关税与目的地履约', validFrom: '2026-11-25', validThrough: '2026-12-20', leadDays: vendorIndex === 0 ? 15 : 19, depositPct: 30,
  })));
}

function rules() {
  const definitions = [
    ['scope', '演示适用范围', 'audience', 'scope-review', '成人纺织内衣、美国 Amazon 范围已人工复核'],
    ['fiber', '纤维材料字段', 'material', 'fiber-report', '材料组成存在且绑定当前规格'],
    ['origin', '原产地样稿', 'origin', 'origin-label', '原产地与标签样稿一致'],
    ['entity', '责任主体样稿', 'responsibleEntity', 'entity-label', '责任主体记录完整'],
    ['care', '护理说明样稿', 'careInstructions', 'care-label', '护理说明已人工核对'],
    ['flammability', '燃烧性能核查', 'material', 'flammability-report', '所需测试或例外依据经仿真人工复核，不统一免检'],
    ['claims', '宣传与平台核查', 'claims', 'claims-review', '无额外医疗抗菌宣传，平台检查完成'],
    ['sample', '改款样品验证', 'construction', 'sample-test', '当前规格对照样品与质量记录齐全'],
  ];
  return definitions.map(([id, title, field, evidenceType, requirement]) => ({ ...meta(), id: `SIM-RULE-${id}`, title, field, evidenceType, requirement, version: 'SIM-RULES-v1', validFrom: '2026-12-01', validThrough: '2027-12-31', source: '演示自拟核查规则；不是现行法律', jurisdiction: 'US', applicableAudience: '成人', manualReviewRequired: true }));
}

function evidence(specs, checks, scenario) {
  return specs.flatMap(spec => checks.map(rule => ({
    ...meta(), id: `SIM-DOC-${spec.id}-${rule.evidenceType}`, planId: spec.id, evidenceType: rule.evidenceType,
    specificationVersion: `${spec.id}-v1`, result: 'pass', reviewed: true, validThrough: '2027-12-20',
    status: scenario === 'missing' && spec.id === 'premium' && ['fiber-report', 'flammability-report'].includes(rule.evidenceType) ? 'missing' : 'present',
    text: `仿真${rule.title}凭证；仅覆盖 ${spec.id}-v1；不可用于真实销售或法律判断`,
  })));
}

function trialEvents(inputs) {
  const events = [];
  const preparationDays = 15 + (inputs.shipping === 'sea' ? 35 : 8);
  let sold = 0;
  let refunded = 0;
  let fractionalOrders = 0;
  for (let day = 1; day <= 30; day += 1) {
    const clicks = sold < inputs.quantity ? Math.round((20 + (day % 5) * 4) * (inputs.trialScenario === 'costly' ? 2.6 : 1)) : 0;
    const cpcUsd = money(inputs.cpcUsd * (inputs.trialScenario === 'costly' ? 1.8 : 1));
    fractionalOrders += clicks * inputs.conversionPct / 100 * (inputs.trialScenario === 'costly' ? 0.25 : 1);
    const attributedOrders = Math.min(clicks, Math.floor(fractionalOrders), inputs.quantity - sold);
    fractionalOrders -= attributedOrders;
    const organicOrders = Math.min(day % 3 === 0 ? 1 : 0, inputs.quantity - sold - attributedOrders);
    const totalOrders = attributedOrders + organicOrders;
    sold += totalOrders;
    const eligibleForRefund = events.filter(event => event.day <= day - 5).reduce((sum, event) => sum + event.totalOrders, 0);
    const refundTarget = Math.floor(eligibleForRefund * (inputs.trialScenario === 'returns' ? 0.35 : 0.03));
    const refunds = Math.max(0, refundTarget - refunded);
    refunded += refunds;
    events.push({ ...meta(date(preparationDays + day - 1)), id: `SIM-TRIAL-${inputs.trialScenario}-${String(day).padStart(2, '0')}`, scenario: inputs.trialScenario, day, impressions: clicks * 18, clicks, cpcUsd, adSpendUsd: money(clicks * cpcUsd), attributedOrders, organicOrders, totalOrders, refunds, remainingInventory: inputs.quantity - sold, attributionAvailableDay: day + 3, payoutAvailableDay: day + 14, attribution_available_at: date(preparationDays + day + 2), payout_available_at: date(preparationDays + day + 13), unit: '三条装销售套', currency: 'USD' });
  }
  return events;
}

export function createSyntheticFixtures(inputs) {
  const specs = specifications(inputs.complianceScenario);
  const checks = rules();
  const preparationDays = 15 + (inputs.shipping === 'sea' ? 35 : 8);
  return {
    products: products(), community: community(), specifications: specs,
    quotations: quotations(inputs.purchaseDeltaCny), rules: checks, certificates: evidence(specs, checks, inputs.complianceScenario),
    shippingQuotes: [
      { ...meta(), id: 'SIM-SHIP-SEA', mode: 'sea', title: '仿真海运拼箱', rateCnyPerKg: 12, minimumBillableKg: 50, maxAcceptedKg: 3000, portFeeCny: 180, transitDays: 35, volumetricKgPerM3: 167, currency: 'CNY', unit: '计费千克', validThrough: '2026-12-20' },
      { ...meta(), id: 'SIM-SHIP-AIR', mode: 'air', title: '仿真空运', rateCnyPerKg: 38, minimumBillableKg: 10, maxAcceptedKg: 1000, portFeeCny: 100, transitDays: 8, volumetricKgPerM3: 167, currency: 'CNY', unit: '计费千克', validThrough: '2026-12-20' },
    ],
    financialAssumptions: { ...meta(), currency: 'CNY', fxCnyPerUsd: FX_CNY_PER_USD, platformFeePct: 15, fulfilmentUsdPerOrder: 4.2, returnAllowanceUsdPerOrder: 0.6, illustrativeDutyPct: 12, labelFixedCny: 120, insuranceFixedCny: 80, payoutDelayDays: 14, warning: '汇率、税率、平台与履约费均为演示假设，不是实时报价或报税依据' },
    keywords: [
      ['men boxer briefs', true], ['cotton boxer briefs', true], ['3 pack boxer briefs', true], ['wash stable underwear', true], ['breathable underwear', true], ['mens underwear', true], ['long leg boxer briefs', true], ['soft waistband briefs', true], ['kids underwear', false], ['women briefs', false], ['free underwear', false], ['medical underwear', false],
    ].map(([query, relevant], index) => ({ ...meta(), id: `SIM-KW-${index + 1}`, query, relevant, monthlySearches: 100 + index * 53, cpcUsd: money(inputs.cpcUsd + index * 0.02), unit: '搜索/月', currency: 'USD' })),
    trialCalendar: { orderDate: AS_OF, productionDays: 15, transitDays: inputs.shipping === 'sea' ? 35 : 8, preparationDays, firstSaleDate: date(preparationDays), observationDate: date(preparationDays + inputs.day - 1), definition: '第1天为备货与运输完成后入仓开卖日；此前付款显示为相对负日期' },
    trialEvents: trialEvents(inputs),
  };
}
