import assert from 'node:assert/strict';
import {test} from 'node:test';
import {analyzeMarketEntry} from '../../server/demo-api/market-entry.mjs';

test('提供可直接消费一次性迭代器的纯聚合入口', () => {
  function* rows() {
    yield row('B000000001');
    yield row('B000000002');
  }
  const result = analyzeMarketEntry(rows());
  assert.equal(result.analyzedCount, 2);
  assert.equal(result.directions[0].metrics.sampleCount, 2);
});

function row(asin, overrides = {}) {
  return {asin, title: 'Cotton Travel Bag', category_id: 12, category: 'Travel',
    price_cents: 1500, stars: 4.4, reviews: 20, purchase_signal: 50, ...overrides};
}

function group(prefix, count, overrides = {}) {
  return Array.from({length: count}, (_, index) => row(`${prefix}${String(index).padStart(8, '0')}`, overrides));
}

test('固定美元价带在整数美分边界保持互斥，非正数及空价格单独归组', () => {
  const prices = [1, 999, 1000, 1999, 2000, 2999, 3000, 4999, 5000, 9999, 10000, 90000, null, 0, -1];
  const result = analyzeMarketEntry(prices.map((price_cents, index) => row(`P${index}`, {price_cents})));
  assert.equal(result.analyzedCount, 15);
  assert.equal(result.groupedCount, 7);
  const bands = result.directions.map(({priceBand, metrics}) => ({
    lower: priceBand.lowerInclusive, upper: priceBand.upperExclusive,
    currency: priceBand.currency, sampleCount: metrics.sampleCount, pricedCount: metrics.pricedCount,
  })).sort((a, b) => (a.lower ?? Infinity) - (b.lower ?? Infinity));
  assert.deepEqual(bands, [
    {lower: 0, upper: 10, currency: 'USD', sampleCount: 2, pricedCount: 2},
    {lower: 10, upper: 20, currency: 'USD', sampleCount: 2, pricedCount: 2},
    {lower: 20, upper: 30, currency: 'USD', sampleCount: 2, pricedCount: 2},
    {lower: 30, upper: 50, currency: 'USD', sampleCount: 2, pricedCount: 2},
    {lower: 50, upper: 100, currency: 'USD', sampleCount: 2, pricedCount: 2},
    {lower: 100, upper: null, currency: 'USD', sampleCount: 2, pricedCount: 2},
    {lower: null, upper: null, currency: 'USD', sampleCount: 3, pricedCount: 0},
  ]);
  assert.equal(result.directions.reduce((total, value) => total + value.metrics.sampleCount, 0), 15);
});

test('类目、完整标题特征集合和价带共同分组，词序及大小写不改变归组', () => {
  const result = analyzeMarketEntry([
    row('A', {title: 'COTTON travel cotton bag'}),
    row('B', {title: 'Travel Cotton Bag'}),
    row('C', {title: 'Cotton Bag'}),
    row('D', {title: 'Cotton Travel Bag', category_id: 99}),
    row('E', {title: 'Cotton Travel Bag', price_cents: 2000}),
    row('F', {title: 'Cottonwood Sportscaster Bag'}),
  ]);
  assert.equal(result.groupedCount, 5);
  const combined = result.directions.find(value => value.metrics.sampleCount === 2);
  assert.deepEqual(combined.direction.titleFeatures.map(value => value.key).sort(), ['cotton', 'travel']);
  assert.ok(combined.direction.titleFeatures.every(value => value.evidenceType === 'title_mention'));
  assert.equal(result.directions.find(value => value.representatives[0].asin === 'F').status, 'needs_segmentation');
});

test('有限通用规则能记录材质和功能文字，不能把文字提及升级为已核实属性', () => {
  const result = analyzeMarketEntry([row('A', {
    title: 'Modal Bamboo Ceramic Steel Glass Silicone Sport Foldable Insulated Stretch',
  })]);
  assert.deepEqual(result.directions[0].direction.titleFeatures.map(value => value.key).sort(),
    ['bamboo', 'ceramic', 'folding', 'glass', 'insulated', 'modal', 'silicone', 'sport', 'steel', 'stretch']);
  assert.ok(result.directions[0].missingEvidence.some(value => value.code === 'UNVERIFIED_TITLE_FEATURES'));
});

test('零值、负数及空测量不参与中位数，正购买覆盖保留完整分母', () => {
  const result = analyzeMarketEntry([
    row('A', {price_cents: 1001, reviews: 0, stars: 0, purchase_signal: 0}),
    row('B', {price_cents: 1003, reviews: null, stars: null, purchase_signal: null}),
    row('C', {price_cents: 1005, reviews: 10, stars: 3, purchase_signal: 100}),
    row('D', {price_cents: 1007, reviews: 30, stars: 5, purchase_signal: 100}),
    row('E', {price_cents: 1009, reviews: -10, stars: -1, purchase_signal: -1}),
    row('F', {price_cents: 1011, reviews: 50, stars: 4, purchase_signal: 500}),
  ]);
  assert.deepEqual(result.directions[0].metrics, {
    sampleCount: 6, pricedCount: 6, positivePurchaseCount: 3,
    purchaseSignalCoverage: {numerator: 3, denominator: 6, value: 0.5},
    knownReviewCount: 3, unknownReviewCount: 3, reviewMedian: 30, ratingMedian: 4,
    priceMedian: 10.06, positivePurchaseTiers: [{value: 100, count: 2}, {value: 500, count: 1}],
  });
});

test('全部测量未知时保留零观测计数及空中位数，不产生候选', () => {
  const result = analyzeMarketEntry(group('N', 12, {
    price_cents: null, reviews: 0, stars: 0, purchase_signal: null,
  }));
  assert.equal(result.status, 'insufficient_evidence');
  assert.equal(result.directions[0].status, 'missing_price');
  assert.deepEqual(result.directions[0].metrics, {
    sampleCount: 12, pricedCount: 0, positivePurchaseCount: 0,
    purchaseSignalCoverage: {numerator: 0, denominator: 12, value: 0},
    knownReviewCount: 0, unknownReviewCount: 12, reviewMedian: null, ratingMedian: null,
    priceMedian: null, positivePurchaseTiers: [],
  });
  for (const representative of result.directions[0].representatives) {
    assert.equal(representative.price, null);
    assert.equal(representative.stars, null);
    assert.equal(representative.reviews, null);
    assert.equal(representative.purchaseSignal, null);
  }
});

test('候选须同时达到样本和正购买门槛，缺价格或特征不能被大样本放行', () => {
  const result = analyzeMarketEntry([
    ...group('A', 9, {category_id: 1}),
    ...group('B', 10, {category_id: 2, purchase_signal: null}),
    ...group('C', 10, {category_id: 3, price_cents: null}),
    ...group('D', 10, {category_id: 4, title: 'Ordinary Bag'}),
    ...group('E', 7, {category_id: 5, purchase_signal: null}),
    ...group('F', 3, {category_id: 5}),
    ...group('G', 8, {category_id: 6, purchase_signal: null}),
    ...group('H', 2, {category_id: 6}),
  ]);
  const states = Object.fromEntries(result.directions.map(value => [value.direction.categoryId, value.status]));
  assert.deepEqual(states, {1: 'insufficient_sample', 2: 'insufficient_purchase_evidence',
    3: 'missing_price', 4: 'needs_segmentation', 5: 'research_candidate', 6: 'insufficient_purchase_evidence'});
  assert.equal(result.status, 'leads_available');
  assert.equal(result.directions[0].direction.categoryId, 5);
  assert.equal(result.thresholds.minSampleCount, 10);
  assert.equal(result.thresholds.minPositivePurchaseCount, 3);
  assert.equal(result.thresholds.calibrated, false);
  for (const direction of result.directions) {
    assert.ok(direction.reasons.length > 0);
    assert.ok(direction.reasons.every(value => value.code && value.text && Array.isArray(value.fields)));
  }
});

test('无保留样本、少量样本及无正购买信号保持不同的明确状态', () => {
  const empty = analyzeMarketEntry([]);
  assert.equal(empty.status, 'no_retained_candidates');
  assert.equal(empty.analyzedCount, 0);
  assert.equal(empty.groupedCount, 0);
  assert.equal(empty.returnedCount, 0);
  assert.equal(empty.truncated, false);
  assert.deepEqual(empty.directions, []);
  const small = analyzeMarketEntry(group('A', 2));
  assert.equal(small.status, 'insufficient_evidence');
  assert.equal(small.directions[0].status, 'insufficient_sample');
  const noPurchase = analyzeMarketEntry(group('B', 10, {purchase_signal: 0}));
  assert.equal(noPurchase.status, 'insufficient_evidence');
  assert.equal(noPurchase.directions[0].status, 'insufficient_purchase_evidence');
});

test('按候选资格、正购买记录数、样本数、稳定ID排序，购买档位大小不替代覆盖', () => {
  const rows = [
    ...group('A', 10, {category_id: 1, purchase_signal: 50}),
    ...group('B', 11, {category_id: 2, purchase_signal: 50}),
    ...group('C', 10, {category_id: 3, purchase_signal: 50000}),
    ...group('D', 2, {category_id: 3, purchase_signal: null}),
    ...group('E', 20, {category_id: 4, title: 'Ordinary Bag', purchase_signal: 50000}),
  ];
  const result = analyzeMarketEntry(rows);
  assert.deepEqual(result.directions.map(value => value.direction.categoryId), [2, 3, 1, 4]);
  assert.deepEqual(analyzeMarketEntry([...rows].reverse()), result);
  assert.ok(result.ranking);
});

test('低评论与未知评论不改变同证据量方向的候选顺序，不产生总分或概率', () => {
  const rows = [...group('A', 10, {category_id: 1, reviews: 1}),
    ...group('B', 10, {category_id: 2, reviews: 99999}),
    ...group('C', 10, {category_id: 3, reviews: null})];
  const result = analyzeMarketEntry(rows);
  const changed = analyzeMarketEntry(rows.map(value => ({...value, reviews: value.reviews === null ? 1 : null})));
  assert.deepEqual(changed.directions.map(value => value.id), result.directions.map(value => value.id));
  assert.deepEqual(result.directions.map(value => value.id), result.directions.map(value => value.id).sort());
  assert.ok(result.directions.every(value => value.status === 'research_candidate'));
  for (const direction of result.directions) {
    assert.equal('score' in direction, false);
    assert.equal('successProbability' in direction, false);
  }
});

test('最多保留三个真实输入代表商品，排序与输入次序无关，未知值不伪补', () => {
  const rows = [
    row('D', {purchase_signal: 0}),
    row('C', {purchase_signal: 100}),
    row('B', {purchase_signal: 100, reviews: 0, stars: null}),
    row('A', {purchase_signal: 500}),
    row('E', {purchase_signal: null}),
  ];
  const representatives = analyzeMarketEntry(rows).directions[0].representatives;
  assert.deepEqual(representatives.map(value => value.asin), ['A', 'B', 'C']);
  assert.deepEqual(representatives[1], {asin: 'B', title: 'Cotton Travel Bag', price: 15,
    stars: null, reviews: null, purchaseSignal: 100, url: 'https://www.amazon.com/dp/B'});
  assert.deepEqual(analyzeMarketEntry([...rows].reverse()).directions[0].representatives, representatives);
});

test('完整遍历后仅返回前五十组，截断计数不冒充完整结果', () => {
  let consumed = 0;
  function* rows() {
    for (let category_id = 1; category_id <= 60; category_id++) {
      for (const value of group(`C${category_id}`, 10, {category_id})) {
        consumed++;
        yield value;
      }
    }
  }
  const result = analyzeMarketEntry(rows());
  assert.equal(consumed, 600);
  assert.equal(result.analyzedCount, 600);
  assert.equal(result.groupedCount, 60);
  assert.equal(result.returnedCount, 50);
  assert.equal(result.directions.length, 50);
  assert.equal(result.truncated, true);
});

test('每次返回可独立使用的证据缺口，覆盖历史性、精确销量、同规格、趋势和成本', () => {
  const first = analyzeMarketEntry(group('A', 10));
  const codes = first.missingEvidence.map(value => value.code);
  for (const code of ['STALE_MARKET_SNAPSHOT', 'MISSING_EXACT_SALES', 'MISSING_BRAND_SELLER',
    'MISSING_PARENT_VARIANT_SPEC', 'MISSING_LAUNCH_AND_FAILURE_COHORT', 'MISSING_TIME_SERIES',
    'MISSING_REVIEW_TEXT', 'MISSING_COSTS', 'UNVERIFIED_TITLE_FEATURES', 'QUERY_RELEVANCE']) assert.ok(codes.includes(code), code);
  first.missingEvidence[0].detail = '外部修改';
  first.thresholds.minSampleCount = 1;
  assert.equal(analyzeMarketEntry(group('B', 2)).directions[0].status, 'insufficient_sample');
  assert.notEqual(analyzeMarketEntry([]).missingEvidence[0].detail, '外部修改');
});

test('组内评论数和星级未知会列出真实缺失记录数及完整分母', () => {
  const result = analyzeMarketEntry([
    row('A', {reviews: 0, stars: 0}),
    row('B', {reviews: null, stars: 4}),
    row('C', {reviews: 10, stars: null}),
    row('D', {reviews: -1, stars: null}),
  ]);
  const gaps = result.directions[0].missingEvidence;
  for (const code of ['MISSING_REVIEW_COUNTS', 'MISSING_RATINGS']) {
    const gap = gaps.find(value => value.code === code);
    assert.ok(gap, code);
    assert.match(gap.detail, /3 \/ 4/);
  }
});

test('价格未知和无标题特征分别列为当前组缺证，而完整组不新增这些缺口', () => {
  const incomplete = analyzeMarketEntry(group('A', 12, {price_cents: 0, title: 'Ordinary Bag'}));
  const gaps = incomplete.directions[0].missingEvidence;
  assert.ok(gaps.some(value => value.code === 'NEEDS_TITLE_SEGMENTATION'));
  const priceGap = gaps.find(value => value.code === 'MISSING_PRICE');
  assert.ok(priceGap);
  assert.match(priceGap.detail, /12 \/ 12/);
  const complete = analyzeMarketEntry(group('B', 10)).directions[0].missingEvidence;
  assert.equal(complete.some(value => ['MISSING_REVIEW_COUNTS', 'MISSING_RATINGS',
    'MISSING_PRICE', 'NEEDS_TITLE_SEGMENTATION'].includes(value.code)), false);
});
