import {createHash} from 'node:crypto';

const methodVersion = 'market-entry-v1';
const minSampleCount = 10;
const minPositivePurchaseCount = 3;
const maxDirections = 50;

// 规则只描述标题文字，不能据此确认材质、功能或合规属性。
const featureRules = [
  {key: 'bamboo', label: '竹', pattern: /\bbamboo\b/},
  {key: 'ceramic', label: '陶瓷', pattern: /\bceramic\b/},
  {key: 'cotton', label: '棉', pattern: /\bcotton\b/},
  {key: 'folding', label: '折叠', pattern: /\b(?:folding|foldable)\b/},
  {key: 'glass', label: '玻璃', pattern: /\bglass\b/},
  {key: 'insulated', label: '保温', pattern: /\binsulated\b/},
  {key: 'modal', label: '莫代尔', pattern: /\bmodal\b/},
  {key: 'silicone', label: '硅胶', pattern: /\bsilicone\b/},
  {key: 'sport', label: '运动', pattern: /\bsports?\b/},
  {key: 'steel', label: '钢', pattern: /\bsteel\b/},
  {key: 'stretch', label: '弹力', pattern: /\bstretch(?:y)?\b/},
  {key: 'travel', label: '旅行', pattern: /\btravel\b/},
];

const priceBands = [
  {id: 'usd-0-10', lowerInclusive: 0, upperExclusive: 10, label: '低于 10 美元'},
  {id: 'usd-10-20', lowerInclusive: 10, upperExclusive: 20, label: '10 至不足 20 美元'},
  {id: 'usd-20-30', lowerInclusive: 20, upperExclusive: 30, label: '20 至不足 30 美元'},
  {id: 'usd-30-50', lowerInclusive: 30, upperExclusive: 50, label: '30 至不足 50 美元'},
  {id: 'usd-50-100', lowerInclusive: 50, upperExclusive: 100, label: '50 至不足 100 美元'},
  {id: 'usd-100-plus', lowerInclusive: 100, upperExclusive: null, label: '100 美元及以上'},
];
const unknownPriceBand = {id: 'unknown', lowerInclusive: null, upperExclusive: null, label: '价格未知'};

const evidenceGaps = [
  {code: 'STALE_MARKET_SNAPSHOT', label: '近期市场证据待补', detail: '历史单次快照只提供当时的样本线索，不能代表当前在售状态、需求或竞争。'},
  {code: 'MISSING_EXACT_SALES', label: '精确销量待补', detail: '正购买信号是公开购买标签的档位，覆盖率只表示样本中出现正档位的比例；零或空白视为未知，不能当作零销量。'},
  {code: 'MISSING_BRAND_SELLER', label: '品牌与卖家待核', detail: '缺少可核实的品牌、卖家与关联主体，不能计算品牌或卖家集中度。'},
  {code: 'MISSING_PARENT_VARIANT_SPEC', label: '父子体与可比规格待核', detail: '按来源商品记录统计，父子体、套装数量、尺寸和规格未统一；价格为刊登价，不能直接当作同规格单件价格。'},
  {code: 'MISSING_LAUNCH_AND_FAILURE_COHORT', label: '上架时间与失败队列待补', detail: '缺少上架时间和失败商品队列，低评论不等于新品，无法估计新品成功率。'},
  {code: 'MISSING_TIME_SERIES', label: '趋势证据待补', detail: '缺少同口径多期观察，不能计算真实增长率、季节性或销量趋势。'},
  {code: 'MISSING_REVIEW_TEXT', label: '用户原文待补', detail: '评论数量和星级不能说明具体痛点；需要评论原文及可追溯用户证据。'},
  {code: 'MISSING_COSTS', label: '采购与履约成本待补', detail: '缺少有效采购报价、起订量、运输、平台费和退货成本，不能推断利润或试销经济性。'},
  {code: 'UNVERIFIED_TITLE_FEATURES', label: '标题属性待核', detail: '材质和功能标签仅表示标题提及，可能含混合材料、配件或否定语义；必须核对规格、实物和证明材料。'},
  {code: 'QUERY_RELEVANCE', label: '查询相关性待核', detail: '标题关键词可能命中配件、兼容对象、否定描述或错分类；需核实主营商品与查询的相关性，不能直接将匹配结果视为需求缺口。'},
];

const compareText = (left, right) => left < right ? -1 : left > right ? 1 : 0;
const positiveNumber = value => typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
const missingEvidence = () => evidenceGaps.map(value => ({...value}));

function priceBandFor(cents) {
  if (cents === null) return unknownPriceBand;
  return priceBands.find(band => band.upperExclusive === null || cents < band.upperExclusive * 100);
}

function addFrequency(distribution, value) {
  if (value !== null) distribution.set(value, (distribution.get(value) ?? 0) + 1);
}

function median(distribution, count) {
  if (!count) return null;
  const lowerIndex = Math.floor((count - 1) / 2);
  const upperIndex = Math.floor(count / 2);
  let consumed = 0;
  let lower;
  for (const [value, frequency] of [...distribution].sort((left, right) => left[0] - right[0])) {
    consumed += frequency;
    if (lower === undefined && consumed > lowerIndex) lower = value;
    if (consumed > upperIndex) return (lower + value) / 2;
  }
}

function representativeFor(row) {
  const cents = positiveNumber(row.price_cents);
  return {
    asin: row.asin, title: row.title, price: cents === null ? null : cents / 100,
    stars: positiveNumber(row.stars), reviews: positiveNumber(row.reviews),
    purchaseSignal: positiveNumber(row.purchase_signal), url: `https://www.amazon.com/dp/${encodeURIComponent(row.asin)}`,
  };
}

// 每组至多保存三个输入记录，频次图代替全量商品数组。
function compareRepresentatives(left, right) {
  return (right.purchaseSignal ?? 0) - (left.purchaseSignal ?? 0) ||
    compareText(left.asin, right.asin) || compareText(left.title, right.title) ||
    compareText(JSON.stringify(left), JSON.stringify(right));
}

function statusFor(group) {
  if (!group.features.length) return 'needs_segmentation';
  if (group.band.id === 'unknown') return 'missing_price';
  if (group.sampleCount < minSampleCount) return 'insufficient_sample';
  if (group.positivePurchaseCount < minPositivePurchaseCount) return 'insufficient_purchase_evidence';
  return 'research_candidate';
}

function reasonsFor(group, status) {
  const reasons = [
    {code: 'OBSERVED_GROUP_SAMPLE', text: `本类目、标题特征集合和价带内共 ${group.sampleCount} 条保留记录；样本集合不是全市场竞争分母。`, fields: ['metrics.sampleCount', 'direction.categoryId', 'direction.titleFeatures', 'priceBand']},
    {code: 'OBSERVED_PURCHASE_COVERAGE', text: `${group.positivePurchaseCount} 条记录有正购买档位，覆盖分母为组内 ${group.sampleCount} 条记录；档位不是精确销量。`, fields: ['metrics.positivePurchaseCount', 'metrics.purchaseSignalCoverage', 'metrics.positivePurchaseTiers']},
  ];
  if (!group.features.length) reasons.push({code: 'NEEDS_TITLE_SEGMENTATION', text: '标题未命中当前有限特征规则，需人工细分；不优先推荐。', fields: ['direction.titleFeatures']});
  if (group.band.id === 'unknown') reasons.push({code: 'MISSING_PRICE', text: '没有正的已知刊登价，无法形成可核查价带。', fields: ['priceBand', 'metrics.pricedCount']});
  if (group.sampleCount < minSampleCount) reasons.push({code: 'INSUFFICIENT_SAMPLE', text: `组内记录不足 ${minSampleCount} 条，尚未达到暂定核查门槛。`, fields: ['metrics.sampleCount']});
  if (group.positivePurchaseCount < minPositivePurchaseCount) reasons.push({code: 'INSUFFICIENT_PURCHASE_EVIDENCE', text: `有正购买档位的记录不足 ${minPositivePurchaseCount} 条；未知标签不能据此解释为没有需求。`, fields: ['metrics.positivePurchaseCount']});
  if (status === 'research_candidate') reasons.push({code: 'RESEARCH_THRESHOLD_MET', text: '达到公开且未经校准的核查门槛，可进入后续证据核实；不表示成功概率或盈利保证。', fields: ['metrics.sampleCount', 'metrics.positivePurchaseCount', 'direction.titleFeatures', 'priceBand']});
  return reasons;
}

function missingEvidenceFor(group) {
  const gaps = missingEvidence();
  const unknownReviews = group.sampleCount - group.knownReviewCount;
  const unknownRatings = group.sampleCount - group.knownRatingCount;
  if (unknownReviews) gaps.push({code: 'MISSING_REVIEW_COUNTS', label: '组内评论数量缺失',
    detail: `组内 ${unknownReviews} / ${group.sampleCount} 条记录的评论数量未知；评论中位数仅使用正的已知观测，缺失不能视为低竞争。`});
  if (unknownRatings) gaps.push({code: 'MISSING_RATINGS', label: '组内星级缺失',
    detail: `组内 ${unknownRatings} / ${group.sampleCount} 条记录的星级未知；星级中位数仅使用正的已知观测，缺失不能视为低满意度。`});
  if (group.band.id === 'unknown') gaps.push({code: 'MISSING_PRICE', label: '组内刊登价格缺失',
    detail: `组内 ${group.sampleCount - group.pricedCount} / ${group.sampleCount} 条记录缺少正的已知刊登价，需补充真实价格才能比较价带。`});
  if (!group.features.length) gaps.push({code: 'NEEDS_TITLE_SEGMENTATION', label: '组内标题待细分',
    detail: '本组标题没有命中当前有限特征规则；这不表示商品没有特征，需人工核查具体属性后再细分。'});
  return gaps;
}

function directionFor(group) {
  const status = statusFor(group);
  const priceMedian = median(group.prices, group.pricedCount);
  return {
    id: group.id,
    direction: {
      categoryId: group.categoryId, category: group.category,
      label: `${group.category ?? '来源类目未知'} · ${group.features.length ? '标题提及：' + group.features.map(value => value.label).join('、') : '待细分'}`,
      titleFeatures: group.features.map(({key, label}) => ({key, label, evidenceType: 'title_mention'})),
    },
    priceBand: {...group.band, currency: 'USD'}, status,
    metrics: {
      sampleCount: group.sampleCount, pricedCount: group.pricedCount,
      positivePurchaseCount: group.positivePurchaseCount,
      purchaseSignalCoverage: {numerator: group.positivePurchaseCount, denominator: group.sampleCount,
        value: group.positivePurchaseCount / group.sampleCount},
      knownReviewCount: group.knownReviewCount, unknownReviewCount: group.sampleCount - group.knownReviewCount,
      reviewMedian: median(group.reviews, group.knownReviewCount),
      ratingMedian: median(group.ratings, group.knownRatingCount),
      priceMedian: priceMedian === null ? null : priceMedian / 100,
      positivePurchaseTiers: [...group.purchaseTiers].sort((left, right) => left[0] - right[0])
        .map(([value, count]) => ({value, count})),
    },
    reasons: reasonsFor(group, status), missingEvidence: missingEvidenceFor(group), representatives: group.representatives,
  };
}

export function analyzeMarketEntry(rows) {
  const groups = new Map();
  let analyzedCount = 0;
  // 调用方须先完成法规筛选；本模块只聚合传入的保留集合。
  for (const row of rows) {
    analyzedCount++;
    const title = typeof row.title === 'string' ? row.title.normalize('NFKC').toLowerCase() : '';
    const features = featureRules.filter(rule => rule.pattern.test(title));
    const categoryId = row.category_id ?? null;
    const category = typeof row.category === 'string' && row.category.trim() ? row.category : null;
    const cents = positiveNumber(row.price_cents);
    const band = priceBandFor(cents);
    const key = JSON.stringify([categoryId, features.map(value => value.key), band.id]);
    let group = groups.get(key);
    if (!group) {
      group = {
        id: `entry-${createHash('sha256').update(key).digest('hex')}`,
        categoryId, category, features, band, sampleCount: 0, pricedCount: 0,
        positivePurchaseCount: 0, knownReviewCount: 0, knownRatingCount: 0,
        prices: new Map(), reviews: new Map(), ratings: new Map(), purchaseTiers: new Map(), representatives: [],
      };
      groups.set(key, group);
    }
    // 同一类目编号出现不同名称时保持确定性，不改变按编号分组的规则。
    if (category !== null && (group.category === null || compareText(category, group.category) < 0)) group.category = category;
    const reviews = positiveNumber(row.reviews);
    const stars = positiveNumber(row.stars);
    const purchaseSignal = positiveNumber(row.purchase_signal);
    group.sampleCount++;
    group.pricedCount += Number(cents !== null);
    group.knownReviewCount += Number(reviews !== null);
    group.knownRatingCount += Number(stars !== null);
    group.positivePurchaseCount += Number(purchaseSignal !== null);
    addFrequency(group.prices, cents);
    addFrequency(group.reviews, reviews);
    addFrequency(group.ratings, stars);
    addFrequency(group.purchaseTiers, purchaseSignal);
    group.representatives.push(representativeFor(row));
    group.representatives.sort(compareRepresentatives);
    if (group.representatives.length > 3) group.representatives.pop();
  }
  const ordered = [...groups.values()].sort((left, right) =>
    Number(statusFor(right) === 'research_candidate') - Number(statusFor(left) === 'research_candidate') ||
    right.positivePurchaseCount - left.positivePurchaseCount || right.sampleCount - left.sampleCount ||
    compareText(left.id, right.id));
  const directions = ordered.slice(0, maxDirections).map(directionFor);
  return {
    methodVersion,
    status: analyzedCount === 0 ? 'no_retained_candidates' :
      directions.some(value => value.status === 'research_candidate') ? 'leads_available' : 'insufficient_evidence',
    analyzedCount, groupedCount: groups.size, returnedCount: directions.length, truncated: groups.size > directions.length,
    thresholds: {minSampleCount, minPositivePurchaseCount, requiresKnownPrice: true, requiresTitleFeatures: true, calibrated: false},
    ranking: {
      method: 'lexicographic',
      fields: [
        {field: 'status', order: 'research_candidate_first'},
        {field: 'metrics.positivePurchaseCount', order: 'descending'},
        {field: 'metrics.sampleCount', order: 'descending'},
        {field: 'id', order: 'ascending'},
      ],
      detail: '先列达到暂定核查门槛的方向，再按正购买档位记录数、样本数降序及稳定编号升序排列；不使用总分、成功概率、低评论或缺失数据奖励。',
    },
    directions, missingEvidence: missingEvidence(),
  };
}
