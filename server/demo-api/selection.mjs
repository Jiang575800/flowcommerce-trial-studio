import {getProducts, normalize, preset} from './db.mjs';
import {budgetStatus, calculateItem} from './cost.mjs';
import {check, checkMoney, hasText, missing, positiveInteger, publicProduct, record, unique} from './shared.mjs';

const factors = Object.keys(preset.weights);
const weightModes = ['sea', 'air', 'express', 'land', 'other'];

function getScoring({weightPresetId = preset.id, weightOverrides = {}}) {
  check(weightPresetId === preset.id && record(weightOverrides), '权重预设或自定义权重无效。');
  for (const [factor, value] of Object.entries(weightOverrides)) {
    check(preset.editableFactors.includes(factor) && Number.isFinite(value) && value >= 0 && value <= 100, '仅可调整允许的因素，权重范围为 0 至 100。');
  }
  const effectiveWeights = {...preset.weights, ...weightOverrides};
  check(Math.abs(Object.values(effectiveWeights).reduce((sum, n) => sum + n, 0) - 100) <= 1e-9, '合并后的权重总和须为 100。');
  return {weightPresetId, effectiveWeights, editableFactors: preset.editableFactors};
}

function logisticsFor(product, shippingMode, quantity) {
  const spec = product.logistics;
  const base = {mode: shippingMode, quantity};
  if (!spec || shippingMode !== 'sea') return {...base, status: 'needs_evidence', evidenceIds: []};
  const {unitWeightG, unitsPerCarton, cartonTareG, cartonDimensionsCm, minShipmentWeightG, maxShipmentWeightG, moq} = spec;
  const gross = (units) => units * unitWeightG + Math.ceil(units / unitsPerCarton) * cartonTareG;
  function minUnitsForWeight(weight) {
    let low = 1;
    let high = Math.ceil(weight / unitWeightG);
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (gross(mid) >= weight) high = mid;
      else low = mid + 1;
    }
    return low;
  }
  const minQuantity = Math.max(moq, minUnitsForWeight(minShipmentWeightG));
  const maxQuantity = minUnitsForWeight(maxShipmentWeightG + 1) - 1;
  return {
    ...base, minQuantity, maxQuantity, unitsPerCarton, cartonDimensionsCm, unitWeightG, moq,
    grossWeightG: gross(quantity), cartonCount: Math.ceil(quantity / unitsPerCarton),
    status: quantity >= minQuantity && quantity <= maxQuantity ? 'feasible' : 'infeasible',
    evidenceIds: ['src-logistics'],
  };
}

function tradeFor(policy) {
  if (!policy) return {status: 'unknown', evidenceIds: []};
  const values = Object.values(policy);
  const status = ['prohibited', 'restricted', 'unknown'].find((value) => values.includes(value)) || 'allowed';
  return {
    status, checks: policy, evidenceIds: ['src-policy'],
    condition: status === 'allowed' ? '出口、进口和刊登三项演示门槛均已核对。' : '请补核出口、进口或平台刊登条件。',
  };
}

function reviewFor(product) {
  if (product.publicSample) {
    const sample = product.publicSample;
    const evidenceIds = [sample.evidenceId];
    const entry = ({comment, rating, date}) => ({summary: comment, count: 1, rating, date, evidenceIds});
    return {
      sampleSize: sample.reviews.length, rating: sample.rating,
      positive: sample.reviews.filter(({rating}) => rating >= 4).map(entry),
      negative: sample.reviews.filter(({rating}) => rating <= 2).map(entry),
    };
  }
  const counts = product.reviewCounts;
  if (!counts) return undefined;
  const evidenceIds = ['src-reviews'];
  return {
    sampleSize: counts.sampleSize, positive: [{summary: '版型宽松', count: counts.positive, evidenceIds}],
    negative: [{summary: '尺码说明不清', count: counts.negative, evidenceIds}],
    window: {start: '2026-11-17T00:00:00+08:00', endExclusive: '2026-12-01T00:00:00+08:00', timezone: 'Asia/Singapore'},
  };
}

function assess(product, options) {
  const {quantity, shippingMode, budget, asOf, mapped, weights} = options;
  const tradeGate = tradeFor(product.policy);
  const logistics = logisticsFor(product, shippingMode, quantity);
  const cost = product.cost && shippingMode === 'sea' ? calculateItem(product, {quantity}, asOf).result : null;
  const stockingCash = cost?.stockingCash ?? null;
  const budgetCheck = budgetStatus(budget, stockingCash, stockingCash);
  const reasons = [];
  const problems = [];
  const productId = product.productId;
  function needs(field, reason) {
    problems.push(missing(field, 'NEEDS_EVIDENCE', reason, {productId}));
    reasons.push(reason);
  }
  if (!mapped) needs('categoryText', '输入品类尚未映射，候选待人工归类。');
  if (['unknown', 'restricted'].includes(tradeGate.status)) needs('tradeGate', '出口、进口或刊登资格仍待核。');
  if (tradeGate.status === 'prohibited') reasons.push('当前贸易或刊登门槛已明确阻断。');
  if (logistics.status === 'needs_evidence') needs('logistics', '缺所选运输方式的起运和箱规证据。');
  if (logistics.status === 'infeasible') reasons.push(`采购量不符合供应与海运门槛（${logistics.minQuantity} 至 ${logistics.maxQuantity} 件）。`);
  if (budgetCheck === 'needs_evidence') needs('budget', '缺同币种备货资金或汇率证据。');
  if (budgetCheck === 'exceeded') reasons.push('首批备货现金超过预算。');
  const blocked = tradeGate.status === 'prohibited' || logistics.status === 'infeasible' || budgetCheck === 'exceeded';
  const status = blocked ? 'blocked' : problems.length ? 'needs_evidence' : 'eligible';
  if (!reasons.length) reasons.push('采购量满足演示贸易与物流门槛。');
  const scores = Object.fromEntries(factors.map((id) => [id, product.factors?.[id] ?? null]));
  const coveragePct = factors.reduce((sum, id) => sum + (scores[id] === null ? 0 : weights[id]), 0);
  const score = status === 'eligible' && coveragePct >= 100 - 1e-9
    ? Math.round(factors.reduce((sum, id) => sum + (scores[id] ?? 0) * weights[id], 0)) / 100 : null;
  if (status === 'eligible' && score === null) needs('factors', '缺少可评分分项。');
  const reviewSummary = reviewFor(product);
  const improvements = product.reviewCounts ? [{
    action: '增加成衣平铺尺码图与测量说明。', verification: '抽检 S 至 XL 样衣胸宽和衣长，对照页面尺寸逐项核验。',
    evidenceIds: ['src-reviews'],
  }] : [];
  const policyCosts = (cost?.taxAdjustments ?? []).map(({amount, ...adjustment}) => ({
    kind: 'incentive', label: adjustment.label, status: adjustment.status, timing: adjustment.timing,
    amount: {low: {...amount, amountMinor: 0}, high: amount}, conditions: ['资格核验及到账凭证待补'],
    evidenceIds: adjustment.evidenceIds,
  }));
  const evidenceIds = unique([
    'src-catalog', ...tradeGate.evidenceIds, ...logistics.evidenceIds,
    ...(product.factors ? ['src-factors'] : []), ...(product.reviewCounts ? ['src-reviews'] : []),
    ...(product.publicSample ? [product.publicSample.evidenceId] : []),
    ...(stockingCash ? ['src-quote', 'src-fees'] : []),
  ]);
  return {item: {
    product: publicProduct(product), categoryStatus: mapped ? 'mapped' : 'needs_classification', status,
    rank: null, score, coveragePct: Math.round(coveragePct * 100) / 100, factors: scores,
    tradeGate, logistics, stockingCash, budgetStatus: budgetCheck, policyCosts, reviewSummary,
    improvements, reasons, evidenceIds,
  }, problems};
}

export function evaluateSelection(input, dataset, db) {
  const {productQuery, categoryId, categoryText, quantity, shippingMode = 'sea', budget, page = 1, pageSize = 20} = input;
  check([productQuery, categoryId, categoryText].some(hasText), '请输入商品关键词或品类。');
  for (const value of [productQuery, categoryText]) {
    check(value === undefined || (hasText(value) && [...value].length <= 120 && normalize(value)), '关键词或自定义品类须为 1 至 120 个有效字符。');
  }
  const match = dataset.categories.find(({id, label}) => categoryText && [id, label].some((name) => normalize(name) === normalize(categoryText)));
  check(categoryId === undefined || dataset.categories.some(({id}) => id === categoryId), '品类 ID 不在当前目录。');
  check(positiveInteger(quantity) && weightModes.includes(shippingMode), '采购量须为正整数，运输方式须有效。');
  check(positiveInteger(page) && positiveInteger(pageSize) && pageSize <= 100, '页码须为正整数，每页最多 100 条。');
  if (budget !== undefined) checkMoney(budget, '预算');
  const scoring = getScoring(input);
  if (input.market !== 'SG') {
    return {scoring, items: [], total: 0, page, pageSize, dataStatus: 'unsupported',
      missing: [missing('market', 'NOT_COVERED', '该站点没有选品目录。', {market: input.market})]};
  }
  const mapped = !categoryText || Boolean(categoryId || match);
  const options = {quantity, shippingMode, budget, mapped, weights: scoring.effectiveWeights, asOf: dataset.asOf};
  const candidates = getProducts(db, input.datasetVersion, input.market, input.platform, categoryId ?? match?.id ?? null, productQuery ?? '')
    .map((product) => assess(product, options));
  const group = (row) => ({eligible: row.score === null ? 1 : 0, needs_evidence: 2, blocked: 3}[row.status]);
  candidates.sort(({item: a}, {item: b}) =>
    group(a) - group(b) || (b.score ?? 0) - (a.score ?? 0) || a.product.productId.localeCompare(b.product.productId, 'en'));
  let rank = 0;
  for (const {item} of candidates) if (item.score !== null) item.rank = ++rank;
  const offset = (page - 1) * pageSize;
  const visible = candidates.slice(offset, offset + pageSize);
  return {
    scoring, items: visible.map(({item}) => item), total: candidates.length, page, pageSize,
    missing: visible.flatMap(({problems}) => problems),
    dataStatus: visible.some(({problems}) => problems.length) ? 'partial' : 'complete',
  };
}
