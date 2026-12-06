import { AS_OF, DATASET_VERSION, DEFAULT_INPUTS, FX_CNY_PER_USD, createSyntheticFixtures } from './synthetic-fixtures.mjs';

const round = (value, digits = 2) => Math.round((value + Number.EPSILON) * 10 ** digits) / 10 ** digits;
const sum = (rows, field) => round(rows.reduce((total, row) => total + (typeof field === 'function' ? field(row) : row[field]), 0));
const cny = value => value === null ? '待补齐' : `¥${value.toFixed(2)}`;
const usd = value => value === null ? '未知' : `$${value.toFixed(2)}`;
const metric = (label, value) => ({ label, value });
const row = (label, value, detail = '', status = 'ready') => ({ label, value, detail, status });
const statusLabels = { ready: '仿真条件满足', needs_evidence: '待补证', blocked: '当前方案阻断', unsupported: '未覆盖' };
const stageTitles = { scope: '1 · 确定研究范围', market: '2 · 市场入场观察', zhihu: '3 · 知乎式社区候选', sourcing: '4 · 规格与供应询价', compliance: '5 · 规则与凭证核查', economics: '6 · 成本、物流与资金', trial: '7 · 小批试销与复盘' };
const stage = (id, status, summary, metrics = [], rows = [], evidence = [], warnings = []) => ({ id, title: stageTitles[id], status, summary, metrics, rows, evidence, warnings });

function invalid(message) {
  const error = new Error(message);
  error.status = 400;
  error.code = 'INVALID_INPUT';
  throw error;
}

function validate(input) {
  if (input === null || typeof input !== 'object' || Array.isArray(input) || ![Object.prototype, null].includes(Object.getPrototypeOf(input))) invalid('输入必须是 JSON 对象');
  for (const key of Object.keys(input)) if (!Object.hasOwn(DEFAULT_INPUTS, key)) invalid(`未支持的参数：${key}`);
  const values = { ...DEFAULT_INPUTS, ...input };
  if (typeof values.query !== 'string' || values.query.length > 120) invalid('query 必须是最多120字的字符串');
  values.query = values.query.trim();
  const bounds = { budgetCny: [0, 1e7], quantity: [1, 10000], priceUsd: [0, 1000], cpcUsd: [0, 100], conversionPct: [0, 100], purchaseDeltaCny: [0, 10000], day: [1, 30] };
  for (const [key, [min, max]] of Object.entries(bounds)) {
    if (typeof values[key] !== 'number' || !Number.isFinite(values[key]) || values[key] < min || values[key] > max) invalid(`${key} 必须是 ${min} 到 ${max} 的有限数值`);
  }
  for (const key of ['quantity', 'day']) if (!Number.isInteger(values[key])) invalid(`${key} 必须是整数`);
  const enums = { shipping: ['sea', 'air'], complianceScenario: ['complete', 'missing', 'changed'], trialScenario: ['steady', 'costly', 'returns'] };
  for (const [key, options] of Object.entries(enums)) if (!options.includes(values[key])) invalid(`${key} 不在支持的情景中`);
  return values;
}

const aliases = new Set(['男士平角内裤', '男士内裤', '男性平角内裤', '成人男士平角内裤', '男式平角内裤', '平角内裤', 'men boxer briefs', 'mens boxer briefs', "men's boxer briefs", 'boxer briefs', 'mens underwear', "men's underwear"]);
const normalized = text => text.toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');
const topicRules = [
  { id: 'wash', title: '洗烘后尺寸稳定性', expression: /缩水|缩短|裤长变短|shrank|shrink|became tighter|measurements stayed the same/i, counter: /没有缩水|未缩水|did not shrink|measurements stayed the same/i, specificationTemplateId: 'wash', spec: '比较预缩工艺前后洗烘尺寸；方法效果须样品验证' },
  { id: 'breathability', title: '透气与闷热', expression: /闷热|不透气|透气|breathable|stuffy|feels hot/i, counter: /(?<!not )breathable|不闷热|透气良好/i, specificationTemplateId: 'premium', spec: '轻薄面料与原版对照；不预设更高转化率' },
  { id: 'rideup', title: '裤腿上卷', expression: /上卷|卷边|ride up/i, counter: /不.{0,2}上卷|do not ride up/i, spec: '待询价的裤长与缝制选项；本版未新增可采购方案' },
  { id: 'waistband', title: '腰头舒适', expression: /腰头|waistband digs/i, counter: /腰头舒适|没有勒痕/i, spec: '腰头压力与缝合样品比较；本版仅保留研究候选' },
  { id: 'sizechart', title: '尺码说明', expression: /尺码说明|size chart/i, counter: /说明清楚|chart is clear/i, spec: '补充实测尺寸说明，待核对样品' },
];

function deduplicate(records) {
  const seen = new Map();
  const duplicates = [];
  for (const record of records) {
    const key = normalized(record.text);
    if (seen.has(key)) duplicates.push({ id: record.id, duplicateOf: seen.get(key).id });
    else seen.set(key, record);
  }
  return { records: [...seen.values()], duplicates };
}

function extract(records) {
  const claims = [];
  for (const source of records) {
    const context = /hand wash|air dry|手洗|从不烘干/i.test(source.text) ? 'handwash' : /tumble|洗烘|烘干/i.test(source.text) ? 'tumble' : 'daily';
    const sourceTopics = topicRules.filter(topic => topic.expression.test(source.text));
    for (const quote of source.text.split(/[。.!?；;，,]+/).map(text => text.trim()).filter(Boolean)) {
      for (const topic of topicRules) {
        const explicitTopic = topic.expression.test(quote);
        const followup = /建议|希望|想试|需要|换.{0,5}材料|换轻薄面料|changing fabric|thinner fabric|预缩工艺也|怀疑|原因|可能和/i.test(quote);
        if (!explicitTopic && !(followup && sourceTopics.length === 1 && sourceTopics[0].id === topic.id)) continue;
        const common = { textId: source.id, topicId: topic.id, quote, scenario: context, region: source.country ?? 'unknown', regionSource: source.country ? '社区来源国家字段；不代表目标市场使用地' : '未知', source: source.source };
        const method = /建议|希望|想试|需要|换.{0,5}材料|换轻薄面料|changing fabric|thinner fabric|预缩工艺也/i.test(quote);
        const methodCounter = /未改善|没有改善|仍然|did not solve/i.test(quote);
        if (explicitTopic && (!method || methodCounter)) claims.push({ ...common, id: `${source.id}-${topic.id}-${claims.length + 1}`, claimType: 'problem', proposition: topic.title, stance: topic.counter.test(quote) ? 'counter' : 'support', uncertain: false });
        if (method) claims.push({ ...common, id: `${source.id}-${topic.id}-${claims.length + 1}`, claimType: 'method', proposition: topic.spec, stance: methodCounter ? 'counter' : 'unknown', uncertain: !methodCounter });
        if (/怀疑|原因|可能和/.test(quote)) claims.push({ ...common, id: `${source.id}-${topic.id}-${claims.length + 1}`, claimType: 'cause', proposition: '原因尚未验证', stance: 'unknown', uncertain: true });
      }
    }
  }
  return claims;
}

// 每次只读取社区原文；独立问题支持减反例用于研究线索排序，不构成目标市场准入门槛。
export function analyzeCommunityEvidence(community) {
  const unique = deduplicate(community);
  const communityClaims = extract(unique.records);
  const candidates = topicRules.map(topic => {
    const related = communityClaims.filter(claim => claim.topicId === topic.id && claim.claimType === 'problem');
    const sourceIds = [...new Set(related.filter(claim => claim.stance === 'support').map(claim => claim.textId))];
    const counterEvidenceIds = [...new Set(related.filter(claim => claim.stance === 'counter').map(claim => claim.textId))];
    return {
      id: topic.id, title: topic.title, specificationTask: topic.spec, specificationTemplateId: topic.specificationTemplateId ?? null,
      sourceIds, counterEvidenceIds, support: sourceIds.length, counter: counterEvidenceIds.length,
      researchPriority: sourceIds.length - counterEvidenceIds.length,
    };
  }).filter(candidate => candidate.support > 0);
  return { candidates, communityClaims, communityDeduplication: { rawCount: community.length, uniqueCount: unique.records.length, duplicates: unique.duplicates } };
}

function marketOverview(products) {
  const byParent = new Map();
  for (const product of products) if (!byParent.has(product.parentId)) byParent.set(product.parentId, product);
  const comparable = [...byParent.values()].filter(product => product.country === 'US' && product.audience === '成人' && product.packCount === 3 && Number.isFinite(product.priceUsd));
  const prices = comparable.map(item => item.priceUsd).sort((a, b) => a - b);
  const median = prices.length ? round((prices[Math.floor((prices.length - 1) / 2)] + prices[Math.ceil((prices.length - 1) / 2)]) / 2) : null;
  const brandSales = {};
  for (const item of comparable) brandSales[item.brand] = (brandSales[item.brand] ?? 0) + item.monthlySales;
  const totalSales = sum(comparable, 'monthlySales');
  const brands = Object.entries(brandSales).map(([brand, sales]) => ({ brand, sales, sharePct: totalSales ? round(sales / totalSales * 100) : null })).sort((a, b) => b.sales - a.sales);
  const young = comparable.filter(item => item.ageDays <= 90 && item.reviewCount < 50);
  return { comparableCount: comparable.length, excludedCount: products.length - comparable.length, totalSales, medianPriceUsd: median, brands, youngCount: young.length, youngZeroSalesCount: young.filter(item => item.monthlySales === 0).length, youngMedianSales: [...young].sort((a, b) => a.monthlySales - b.monthlySales)[Math.floor(young.length / 2)]?.monthlySales ?? null };
}

function compliance(spec, data) {
  const observationDate = data.trialCalendar.observationDate;
  const checks = data.rules.map(rule => {
    const document = data.certificates.find(item => item.planId === spec.id && item.evidenceType === rule.evidenceType);
    let status = 'ready';
    let reason = '仿真核查完成；当前规格凭证匹配';
    if (rule.jurisdiction !== spec.country || rule.applicableAudience !== spec.audience) { status = 'needs_evidence'; reason = '规则适用范围未覆盖'; }
    else if (AS_OF < rule.validFrom || observationDate > rule.validThrough) { status = 'needs_evidence'; reason = '规则版本不覆盖采购至仿真观察日'; }
    else if (spec[rule.field] === null || spec[rule.field] === undefined || spec[rule.field] === '') { status = 'needs_evidence'; reason = `缺少必要字段：${rule.field}`; }
    else if (!document || document.status !== 'present') { status = 'needs_evidence'; reason = '缺少当前规则所需的仿真凭证'; }
    else if (document.specificationVersion !== spec.version) { status = 'needs_evidence'; reason = `凭证版本 ${document.specificationVersion} 不覆盖 ${spec.version}`; }
    else if (observationDate > document.validThrough || !document.reviewed) { status = 'needs_evidence'; reason = '凭证未覆盖仿真观察日或人工复核未完成'; }
    else if (document.result !== 'pass') { status = 'blocked'; reason = '仿真检查未通过'; }
    return { ruleId: rule.id, title: rule.title, status, reason, evidenceId: document?.id ?? null, ruleVersion: rule.version };
  });
  return { status: checks.some(check => check.status === 'blocked') ? 'blocked' : checks.some(check => check.status === 'needs_evidence') ? 'needs_evidence' : 'ready', checks };
}

function selectQuote(spec, quotations, quantity) {
  const sameSpec = quotations.filter(quote => quote.planId === spec.id && quote.specificationVersion === spec.version && quote.unit === spec.unit && quote.packCount === spec.packCount && quote.validFrom <= AS_OF && quote.validThrough >= AS_OF);
  const available = sameSpec.filter(quote => quantity >= quote.moq).map(quote => ({ ...quote, selectedTier: [...quote.tiers].filter(tier => quantity >= tier.minQuantity).sort((a, b) => b.minQuantity - a.minQuantity || a.priceCny - b.priceCny)[0] })).filter(quote => quote.selectedTier);
  available.sort((a, b) => a.selectedTier.priceCny - b.selectedTier.priceCny || a.id.localeCompare(b.id));
  return { quotation: available[0] ?? null, status: available.length ? 'ready' : sameSpec.length ? 'blocked' : 'needs_evidence', reason: available.length ? '当前规格、数量、单位与有效期匹配' : sameSpec.length ? '采购量低于供应商 MOQ，没有适用报价' : '当前规格版本没有有效报价，需重新询价' };
}

function cashFlow(economics, quotation, events) {
  const payments = new Map();
  const add = (day, paidCny, receivedCny, label) => {
    const current = payments.get(day) ?? { day, paidCny: 0, receivedCny: 0, labels: [] };
    current.paidCny = round(current.paidCny + paidCny);
    current.receivedCny = round(current.receivedCny + receivedCny);
    current.labels.push(label);
    payments.set(day, current);
  };
  const deposit = round(economics.purchasePerPackCny * economics.quantity * quotation.depositPct / 100);
  add(1 - economics.preparationDays, deposit, 0, '供应商订金；采购确认日');
  add(1 - economics.shipping.transitDays, round(economics.startupCashCny - deposit), 0, '生产完成起运：尾款、国际运输、税费与一次性支出');
  for (const event of events) {
    add(event.day, round(event.adSpendUsd * FX_CNY_PER_USD + event.refunds * economics.salePriceCny), 0, '当日广告与实际退款');
    add(event.payoutAvailableDay, 0, round(event.totalOrders * economics.receiptPerOrderCny), '到期实际回款；已扣平台与履约费');
  }
  let cumulativePaid = 0;
  let cumulativeReceived = 0;
  let peak = 0;
  const timeline = [...payments.values()].sort((a, b) => a.day - b.day).map(event => {
    cumulativePaid = round(cumulativePaid + event.paidCny);
    cumulativeReceived = round(cumulativeReceived + event.receivedCny);
    const capitalUsedCny = round(cumulativePaid - cumulativeReceived);
    peak = Math.max(peak, capitalUsedCny);
    const date = new Date(Date.parse(economics.firstSaleDate + 'T00:00:00Z') + (event.day - 1) * 86400000).toISOString().slice(0, 10);
    return { ...event, date, cumulativePaidCny: cumulativePaid, cumulativeReceivedCny: cumulativeReceived, capitalUsedCny };
  });
  return { timeline, peak: round(Math.max(0, peak)) };
}

function economics(spec, quotation, inputs, data) {
  const route = data.shippingQuotes.find(item => item.mode === inputs.shipping);
  const actualWeightKg = round(spec.weightPerPackKg * inputs.quantity);
  const volumetricWeightKg = round(spec.volumePerPackM3 * inputs.quantity * route.volumetricKgPerM3);
  const physicalBillableKg = Math.max(actualWeightKg, volumetricWeightKg);
  const billedWeightKg = Math.max(route.minimumBillableKg, physicalBillableKg);
  const accepted = physicalBillableKg <= route.maxAcceptedKg;
  const shipping = { id: route.id, title: route.title, actualWeightKg, volumetricWeightKg, billedWeightKg, minimumBillableKg: route.minimumBillableKg, accepted, transitDays: route.transitDays, totalFreightCny: round(billedWeightKg * route.rateCnyPerKg) };
  if (!quotation) return { unit: '三条装销售套', quantity: inputs.quantity, purchasePerPackCny: null, contributionBeforeAdsCny: null, contributionBeforeAdsUsd: null, fixedCostCny: null, startupCashCny: null, peakCashCny: null, breakEvenCpcUsd: null, expectedContributionAfterAdsCny: null, shipping, costs: [], cashTimeline: [] };
  const assumptions = data.financialAssumptions;
  const purchasePerPackCny = quotation.selectedTier.priceCny;
  const salePriceCny = round(inputs.priceUsd * FX_CNY_PER_USD);
  const shippingPerPackCny = round(physicalBillableKg * route.rateCnyPerKg / inputs.quantity);
  const dutyPerPackCny = round(purchasePerPackCny * assumptions.illustrativeDutyPct / 100);
  const platformFeeCny = round(salePriceCny * assumptions.platformFeePct / 100);
  const fulfilmentCny = round(assumptions.fulfilmentUsdPerOrder * FX_CNY_PER_USD);
  const returnAllowanceCny = round(assumptions.returnAllowanceUsdPerOrder * FX_CNY_PER_USD);
  const variable = [
    { label: '三条装采购', amountCny: purchasePerPackCny, basis: '每套，可变' },
    { label: '国际运输实际计费量', amountCny: shippingPerPackCny, basis: '每套，可变' },
    { label: '仿真关税', amountCny: dutyPerPackCny, basis: '每套，可变；演示假设' },
    { label: '平台佣金', amountCny: platformFeeCny, basis: '每单，可变；每单一套' },
    { label: '目的地履约', amountCny: fulfilmentCny, basis: '每单，可变；每单一套' },
    { label: '退货准备情景', amountCny: returnAllowanceCny, basis: '每单，计划准备；实际复盘改按发生退款' },
  ];
  const fixed = [
    { label: '样品与核查', amountCny: spec.testFeeCny, basis: '每批，固定；仅扣一次' },
    { label: '标签打样', amountCny: assumptions.labelFixedCny, basis: '每批，固定；仅扣一次' },
    { label: '批次保险', amountCny: assumptions.insuranceFixedCny, basis: '每批，固定；仅扣一次' },
    { label: '两端文件与口岸费', amountCny: route.portFeeCny, basis: '每批，固定；仅扣一次' },
    { label: '物流最低计费差额', amountCny: round((billedWeightKg - physicalBillableKg) * route.rateCnyPerKg), basis: '本批固定补差，不重复摊入每单' },
  ];
  const contributionBeforeAdsCny = round(salePriceCny - sum(variable, 'amountCny'));
  const fixedCostCny = sum(fixed, 'amountCny');
  const startupCashCny = round((purchasePerPackCny + shippingPerPackCny + dutyPerPackCny) * inputs.quantity + fixedCostCny);
  const result = {
    unit: '三条装销售套', quantity: inputs.quantity, salePriceCny, purchasePerPackCny, contributionBeforeAdsCny, contributionBeforeAdsUsd: round(contributionBeforeAdsCny / FX_CNY_PER_USD, 4),
    preparationDays: quotation.leadDays + route.transitDays, firstSaleDate: data.trialCalendar.firstSaleDate,
    fixedCostCny, startupCashCny, breakEvenCpcUsd: round(Math.max(0, contributionBeforeAdsCny) / FX_CNY_PER_USD * inputs.conversionPct / 100, 4),
    expectedContributionAfterAdsCny: inputs.conversionPct > 0 ? round(contributionBeforeAdsCny - inputs.cpcUsd * FX_CNY_PER_USD / (inputs.conversionPct / 100)) : null,
    receiptPerOrderCny: round(salePriceCny - platformFeeCny - fulfilmentCny), actualContributionPerOrderCny: round(contributionBeforeAdsCny + returnAllowanceCny),
    returnAllowanceCny, inventoryCostPerPackCny: round(purchasePerPackCny + shippingPerPackCny + dutyPerPackCny), shipping, costs: [...variable, ...fixed],
  };
  // 预算准入使用稳态计划，不把某条事后坏情景伪装成已知未来；坏情景在复盘中触发止损。
  const plannedEvents = inputs.trialScenario === 'steady' ? data.trialEvents : createSyntheticFixtures({ ...inputs, trialScenario: 'steady' }).trialEvents;
  const cash = cashFlow(result, quotation, plannedEvents);
  return { ...result, cashTimeline: cash.timeline, peakCashCny: cash.peak };
}

function trial(econ, quotation, inputs, events, eligible) {
  if (!eligible) return { executed: false, action: 'blocked', actionLabel: '前置条件未满足，不能投放或加码', reason: '先解决样品与合规凭证、报价、贡献或资金门槛', day: inputs.day, cacUsd: null, events: [], totalOrders: 0, maturedAttributedOrders: 0, refunds: 0, remainingInventory: inputs.quantity, adSpendCny: 0, experimentContributionCny: null, cashPaidCny: 0, cashReceivedCny: 0 };
  const arrived = events.filter(event => event.day <= inputs.day);
  const matured = arrived.filter(event => event.attributionAvailableDay <= inputs.day);
  const totalOrders = sum(arrived, 'totalOrders');
  const maturedAttributedOrders = sum(matured, 'attributedOrders');
  const refunds = sum(arrived, 'refunds');
  const adSpendCny = round(sum(arrived, 'adSpendUsd') * FX_CNY_PER_USD);
  const orderContributionCny = round(totalOrders * econ.actualContributionPerOrderCny - refunds * econ.salePriceCny);
  const experimentContributionCny = round(orderContributionCny - adSpendCny - econ.fixedCostCny);
  const actualCash = cashFlow(econ, quotation, arrived).timeline.filter(event => event.day <= inputs.day);
  const cashPaidCny = sum(actualCash, 'paidCny');
  const cashReceivedCny = sum(actualCash, 'receivedCny');
  const actualPeakCashCny = round(Math.max(0, ...actualCash.map(event => event.capitalUsedCny)));
  const firstBreachDay = actualCash.find(event => event.capitalUsedCny > inputs.budgetCny)?.day ?? null;
  const lossLimitCny = round(Math.min(1500, inputs.budgetCny * 0.2));
  const maturedSpendUsd = sum(matured, 'adSpendUsd');
  const maturedClicks = sum(matured, 'clicks');
  const cacUsd = maturedAttributedOrders > 0 ? round(maturedSpendUsd / maturedAttributedOrders) : null;
  const returnRate = totalOrders ? refunds / totalOrders : 0;
  let action = 'observe';
  let reason = '归因或订单样本尚不足，继续限额观察';
  if (firstBreachDay !== null) { action = 'stop'; reason = `第${firstBreachDay}天首次超过资金上限；后续冻结轨迹不可执行，后来回款不能消除历史资金断裂`; }
  else if (experimentContributionCny <= -lossLimitCny) { action = 'stop'; reason = '达到试验损失上限，停止追加投入'; }
  else if (totalOrders >= inputs.quantity) { action = 'stop'; reason = '首批库存已售完，先核验补货与现金，停止当前批次广告'; }
  else if (totalOrders >= 10 && returnRate >= 0.2) { action = 'adjust'; reason = '实际退款比例偏高，暂停放量并检查商品与页面'; }
  else if (maturedClicks >= 100 && maturedAttributedOrders >= 10) {
    if (cacUsd * FX_CNY_PER_USD >= econ.contributionBeforeAdsCny) { action = 'adjust'; reason = '成熟获客成本超过可承受贡献，降低出价或调整关键词'; }
    else if (experimentContributionCny > 0 && inputs.quantity - totalOrders >= 10 && inputs.budgetCny - (cashPaidCny - cashReceivedCny) >= 500) { action = 'scale_limited'; reason = '成熟样本、贡献、库存与资金均满足演示门槛，可有限增加预算10%'; }
    else { action = 'continue'; reason = '成熟获客成本可承受，维持限额并观察固定成本回收'; }
  }
  const labels = { observe: '继续观察', stop: '停止追加投入', adjust: '调整后再测', continue: '维持限额', scale_limited: '有限加码10%' };
  return { executed: true, day: inputs.day, action, actionLabel: labels[action], reason, events: arrived, totalOrders, maturedAttributedOrders, maturedClicks, refunds, remainingInventory: inputs.quantity - totalOrders, remainingInventoryValueCny: round((inputs.quantity - totalOrders) * econ.inventoryCostPerPackCny), liquidationScenarioCny: round((inputs.quantity - totalOrders) * econ.inventoryCostPerPackCny * 0.5), clicks: sum(arrived, 'clicks'), impressions: sum(arrived, 'impressions'), adSpendCny, cacUsd, observedMatureConversionPct: maturedClicks ? round(maturedAttributedOrders / maturedClicks * 100) : null, orderContributionCny, experimentContributionCny, fixedCostCny: econ.fixedCostCny, cashPaidCny, cashReceivedCny, actualPeakCashCny, firstBreachDay, trajectoryExecutable: firstBreachDay === null, capitalUsedCny: round(cashPaidCny - cashReceivedCny), lossLimitCny, refundsRatePct: round(returnRate * 100) };
}

function buildPlan(spec, inputs, data, evidence) {
  const source = selectQuote(spec, data.quotations, inputs.quantity);
  const check = compliance(spec, data);
  const econ = economics(spec, source.quotation, inputs, data);
  const candidate = evidence.candidates.find(item => item.id === spec.candidateId);
  const needs = [];
  const blocked = [];
  if (source.status === 'needs_evidence') needs.push(source.reason);
  if (source.status === 'blocked') blocked.push(source.reason);
  if (check.status === 'needs_evidence') needs.push(...check.checks.filter(item => item.status === 'needs_evidence').map(item => `${item.title}：${item.reason}`));
  if (check.status === 'blocked') blocked.push('仿真核查未通过');
  if (!econ.shipping.accepted) blocked.push('重量超过当前运输报价真实接货上限');
  if (source.quotation) {
    if (econ.contributionBeforeAdsCny <= 0) blocked.push('广告前每单贡献不为正');
    if (inputs.conversionPct <= 0) blocked.push('转化率为零，无法形成可承受获客成本');
    else if (inputs.cpcUsd >= econ.breakEvenCpcUsd) blocked.push('CPC 达到或超过盈亏平衡边界');
    if (econ.peakCashCny > inputs.budgetCny) blocked.push(`峰值资金 ${cny(econ.peakCashCny)} 超出预算 ${cny(inputs.budgetCny)}`);
  }
  const status = blocked.length ? 'blocked' : needs.length ? 'needs_evidence' : 'ready';
  const reasons = [...blocked, ...needs];
  if (!reasons.length) reasons.push('样品与合规凭证、有效报价、可变贡献与资金门槛均满足；目标市场接受度待小批试销验证');
  const review = trial(econ, source.quotation, inputs, data.trialEvents, status === 'ready');
  return {
    id: spec.id, title: spec.title, status, entryStatus: status, statusLabel: status === 'ready' ? '入场条件满足' : statusLabels[status], reasons,
    specs: [metric('规格版本', spec.version), metric('材料', spec.material ?? '缺失'), metric('结构与验样', spec.construction), metric('统一单位', '三条装销售套；每单一套'), metric('首批量', inputs.quantity)],
    metrics: [metric('广告前每单贡献', cny(econ.contributionBeforeAdsCny)), metric('盈亏平衡 CPC', usd(econ.breakEvenCpcUsd)), metric('一次性支出', cny(econ.fixedCostCny)), metric('启动现金', cny(econ.startupCashCny)), metric('计划峰值资金', cny(econ.peakCashCny)), metric('备货与运输', econ.preparationDays ? econ.preparationDays + '天' : '待报价'), metric('第' + inputs.day + '天动作', review.actionLabel)],
    costs: econ.costs, quotation: source.quotation, sourcing: source, compliance: check, economics: econ, trial: review,
    researchPriority: candidate?.researchPriority ?? 0, candidateId: spec.candidateId, targetMarketValidation: 'pending_trial',
  };
}

function evidenceRows(claims, limit = 14) {
  return claims.slice(0, limit).map(claim => ({ id: claim.textId, source: claim.source, text: claim.quote, role: `${claim.claimType === 'problem' ? '问题' : claim.claimType === 'method' ? '方法' : '原因'} · ${claim.stance === 'support' ? '支持' : claim.stance === 'counter' ? '反例' : '待验证'} · ${claim.region}` }));
}

function trialStatus(result) {
  if (!result.executed || result.action === 'stop') return 'blocked';
  if (result.action === 'observe' || result.action === 'adjust') return 'needs_evidence';
  return 'ready';
}

export function evaluateSyntheticResearch(input = {}) {
  const inputs = validate(input);
  const supported = aliases.has(inputs.query.toLowerCase().replace(/\s+/g, ' '));
  const scope = { country: 'US', marketplace: 'Amazon.com', category: '成人男士平角内裤', unit: '三条装销售套', currency: 'CNY', salesWindowDays: 30, simulationOnly: true };
  const audit = {
    datasetVersion: DATASET_VERSION, ruleVersion: 'SIM-RULES-v1', algorithmVersion: 'SIM-ALG-v2', extractionMode: '有限双语主题规则；本地逐次读取原文，不调用大模型',
    boundaries: ['所有商品、社区、报价、规则与凭证均为仿真，不是市场事实或现行法律。', '仅覆盖固定成人平角内裤及五类主题；主题外文本保留未提及，不作开放语义理解。', '社区候选仅映射已有的尺寸稳定性和升级面料规格模板；其他主题保留研究线索，不自动创建新方案。', '社区内容不能证明美国需求或改款有效；目标市场接受度待真实小批试销验证，方法效果仍须当前规格样品验证。', '在经营门槛满足的方案中，研究线索按社区独立问题支持减反例排序，再比较可变贡献；该排序不是当地需求验证，未自动增加改款转化率。', '第1天表示货已入仓后开始试销；采购与运输现金在负日期支付，运输时效另列。', '现金准入以稳态计划计算；坏情景仅作为事后轨迹回放，停止动作后不宣称已执行后续投放。', '原因和方法句仅在同一原文只有一个已识别主题时继承该主题；多主题且无明确指向时不强行关联。'],
    formulas: ['广告前贡献＝净收入－采购－运输实际计费量－税费－履约－平台－退货准备；不含固定支出', '盈亏平衡CPC＝广告前贡献美元×假设转化率', '试验贡献＝已售套数×不含退货准备的贡献－实际退款－广告－一次性支出', '峰值现金＝max(0,累计实付－累计实际到账)；未售库存与清货情景单列'],
    assumptions: { fxCnyPerUsd: FX_CNY_PER_USD, orderPacks: 1, attributionLagDays: 3, payoutLagDays: 14 },
  };
  if (!supported) return { synthetic: true, version: DATASET_VERSION, asOf: AS_OF, supported, inputs, scope, summary: { status: 'unsupported', title: '该关键词未覆盖', reason: '本版仅接受成人男士平角内裤的明确别名，未执行后续研究与试销。', recommendedPlanId: null }, stages: Object.keys(stageTitles).map(id => stage(id, 'unsupported', id === 'scope' ? '关键词不在本版覆盖范围' : '范围未覆盖，停止此步骤')), plans: [], data: { products: [], community: [], quotations: [], rules: [], trialEvents: [] }, audit };
  const data = createSyntheticFixtures(inputs);
  const evidence = analyzeCommunityEvidence(data.community);
  const market = marketOverview(data.products);
  const plans = data.specifications.map(spec => buildPlan(spec, inputs, data, evidence));
  const ready = plans.filter(plan => plan.status === 'ready').sort((a, b) => b.researchPriority - a.researchPriority || b.economics.contributionBeforeAdsCny - a.economics.contributionBeforeAdsCny);
  const recommended = ready[0] ?? null;
  const entryStatus = recommended ? 'ready' : plans.some(plan => plan.status === 'needs_evidence') ? 'needs_evidence' : 'blocked';
  const stopped = recommended?.trial.action === 'stop';
  const summaryStatus = stopped ? 'blocked' : entryStatus;
  const summary = { status: summaryStatus, entryStatus, targetMarketValidation: 'pending_trial', title: stopped ? '复盘触发停止，暂不追加试销' : recommended?.trial.action === 'adjust' ? '复盘要求调整后再测' : recommended ? `${recommended.title}入场条件满足 · ${recommended.trial.actionLabel}` : summaryStatus === 'needs_evidence' ? '先补证或重新询价' : '当前输入下暂停试销', reason: (recommended ? `社区研究线索、规格凭证、报价与经营门槛均已重算；上架第${inputs.day}天：${recommended.trial.reason}。` : plans.map(plan => `${plan.title}：${plan.reasons[0]}`).join('；')) + '目标市场接受度仍待真实小批试销验证。', recommendedPlanId: stopped ? null : recommended?.id ?? null, entryEligiblePlanId: recommended?.id ?? null };
  const overallStage = items => items.every(item => item.status === 'ready') ? 'ready' : items.some(item => item.status === 'needs_evidence') ? 'needs_evidence' : 'blocked';
  const stages = [
    stage('scope', 'ready', '美国 Amazon 成人男士平角内裤，三条装统一计量；全过程使用仿真数据。', [metric('目标市场', '美国 · Amazon.com'), metric('首批量', inputs.quantity + ' 套'), metric('预算', cny(inputs.budgetCny))], [row('关键词', inputs.query), row('方法', '有限双语主题规则', '现场读取原文并重新统计；未连接模型与真实平台')], [], ['合成内容之间相互支持不能证明真实市场验证成功。']),
    stage('market', 'ready', '父体去重、成人用途与销售套数核对后，再计算销量与价格。', [metric('原始商品行', data.products.length), metric('可比父体', market.comparableCount), metric('价格中位数', usd(market.medianPriceUsd)), metric('仿真月销量', market.totalSales)], market.brands.slice(0, 5).map(item => row(item.brand, item.sharePct + '%', '按仿真销售套数计算；' + item.sales + '套/月')), data.products.slice(0, 3).map(item => ({ id: item.id, source: '仿真市场表', text: item.title, role: '市场输入' })), [`排除${market.excludedCount}行重复父体或不可比记录；低评论新品${market.youngCount}个，其中零销量${market.youngZeroSalesCount}个，不删除失败样本。`, '示意排名由商品属性构造，不用于真实销量估计。']),
    stage('zhihu', 'ready', '社区原文提取问题、原因和方法；问题候选直接匹配有限规格模板，保留推测与反例。', [metric('原始内容', data.community.length), metric('去重后内容', evidence.communityDeduplication.uniqueCount), metric('问题候选', evidence.candidates.length)], evidence.candidates.map(candidate => row(candidate.title, `支持${candidate.support} / 反例${candidate.counter} · 研究线索排序值${candidate.researchPriority}`, `${candidate.specificationTask}；${candidate.specificationTemplateId ? '对应规格：' + data.specifications.find(spec => spec.id === candidate.specificationTemplateId).title : '仅保留研究线索，暂无对应规格模板'}`)), evidenceRows(evidence.communityClaims), ['偏题、未提及与重复内容不计入独立问题支持；原因与方法的未知状态保留。', '研究线索排序不验证美国需求；目标市场接受度待真实小批试销验证。']),
    stage('sourcing', overallStage(plans.map(plan => plan.sourcing)), '六份仿真供应报价绑定规格版本、销售套数、MOQ 与有效期。', [metric('报价数', data.quotations.length), metric('当前可用方案', plans.filter(plan => plan.quotation).length)], plans.map(plan => row(plan.title, plan.quotation ? `${plan.quotation.supplierId} · ${cny(plan.quotation.selectedTier.priceCny)}/套` : '暂无适用报价', plan.sourcing.reason, plan.sourcing.status)), data.quotations.slice(0, 3).map(quote => ({ id: quote.id, source: '仿真供应商报价', text: `${quote.specificationVersion}；MOQ ${quote.moq}套；有效至${quote.validThrough}`, role: '询价依据' })), ['报价不是1688实时报价；改款成本增量只施加于wash和premium。']),
    stage('compliance', overallStage(plans.map(plan => plan.compliance)), '逐项核对必要字段、规则有效期、人工复核与规格专属凭证。', [metric('演示规则', data.rules.length), metric('当前满足方案', plans.filter(plan => plan.compliance.status === 'ready').length)], plans.flatMap(plan => plan.compliance.checks.map(check => row(`${plan.title} · ${check.title}`, statusLabels[check.status], check.reason, check.status))), data.rules.slice(0, 3).map(rule => ({ id: rule.id, source: rule.source, text: rule.requirement, role: '仿真规则；不是法律依据' })), ['全部为自拟仿真核查规则，不提供现行法规放行结论。', 'missing只影响升级面料版；changed只变更尺寸稳定性版规格，使原版报价和凭证失效。']),
    stage('economics', entryStatus, '采购统一为三条装；可变贡献、固定支出、启动付款与回款峰值分开。', [metric('售价假设', usd(inputs.priceUsd)), metric('CPC假设', usd(inputs.cpcUsd)), metric('转化率假设', inputs.conversionPct + '%'), metric('仿真汇率', '1 USD = 7.2 CNY')], plans.map(plan => row(plan.title, `贡献 ${cny(plan.economics.contributionBeforeAdsCny)} / 单`, `固定 ${cny(plan.economics.fixedCostCny)}；启动 ${cny(plan.economics.startupCashCny)}；峰值 ${cny(plan.economics.peakCashCny)}；盈亏CPC ${usd(plan.economics.breakEvenCpcUsd)}`, plan.status)), data.shippingQuotes.map(route => ({ id: route.id, source: '仿真运输报价', text: `${route.title}：${route.rateCnyPerKg}元/千克；最低计费${route.minimumBillableKg}千克；时效${route.transitDays}天`, role: '物流计算输入' })), ['最低计费差额作为本批固定补差；不与实际运输变动成本重复计费。', '零值参与计算，缺报价保持null；实际复盘按发生退款替代每单退货准备。']),
    stage('trial', recommended ? trialStatus(recommended.trial) : summaryStatus, recommended ? `仅对当前可执行方案回放截至第${inputs.day}天已到达的事件；后续动作需要重新执行。` : '没有满足前置条件的方案，停止试销与加码。', [metric('上架后观察日', inputs.day), metric('入仓开卖日期', data.trialCalendar.firstSaleDate), metric('仿真观察日期', data.trialCalendar.observationDate), metric('事件情景', inputs.trialScenario === 'steady' ? '稳态' : inputs.trialScenario === 'costly' ? '昂贵点击' : '退货增加'), metric('归因延迟', '3天'), metric('回款延迟', '14天')], plans.map(plan => row(plan.title, plan.trial.actionLabel, plan.trial.executed ? `订单${plan.trial.totalOrders}套；成熟归因${plan.trial.maturedAttributedOrders}；退款${plan.trial.refunds}；试验贡献${cny(plan.trial.experimentContributionCny)}；库存${plan.trial.remainingInventory}套。${plan.trial.reason}` : plan.trial.reason, trialStatus(plan.trial))), (recommended ? data.trialEvents.filter(event => event.day <= inputs.day).slice(-3) : []).map(event => ({ id: event.id, source: '仿真逐日事件', text: `第${event.day}天：点击${event.clicks}、总订单${event.totalOrders}、退款${event.refunds}`, role: '截至观察日已到达' })), ['总订单已包含广告订单，不重复相加；未来归因与回款不能提前使用。', '坏情景是冻结轨迹回放；停止/调整动作不会伪称已经操作广告。剩余库存与50%清货情景单列，不当现金收益。']),
  ];
  return { synthetic: true, version: DATASET_VERSION, asOf: AS_OF, supported, inputs, scope, summary, stages, plans, data, audit: { ...audit, simulationCalendar: data.trialCalendar, market, candidates: evidence.candidates, communityDeduplication: evidence.communityDeduplication, claims: evidence.communityClaims } };
}
