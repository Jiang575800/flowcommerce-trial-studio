import {mainProduct} from './db.mjs';
import {check, hasText, missing, record, unique} from './shared.mjs';

const marketCode = /^[A-Z]{2}$/;
const timestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i;

function verifyWindow(window) {
  check(record(window) && hasText(window.timezone) && [window.start, window.endExclusive].every((value) =>
    typeof value === 'string' && timestamp.test(value) && Number.isFinite(Date.parse(value))) &&
    Date.parse(window.start) < Date.parse(window.endExclusive), '监控窗口须含有效时间、时区与排他结束时间。');
}

function sameWindow(a, b) {
  return a.timezone === b.timezone && Date.parse(a.start) === Date.parse(b.start) &&
    Date.parse(a.endExclusive) === Date.parse(b.endExclusive);
}

function changes(before, after, evidenceIds) {
  if (before === undefined || after === undefined) {
    return [{key: '字段覆盖', change: 'needs_source', before: null, after: null, evidenceIds}];
  }
  return unique([...Object.keys(before), ...Object.keys(after)]).sort().flatMap((key) => {
    const oldValue = before[key] ?? null;
    const newValue = after[key] ?? null;
    if (oldValue === newValue) return [];
    return [{key, change: oldValue === null ? 'added' : newValue === null ? 'removed' : 'changed', before: oldValue, after: newValue, evidenceIds}];
  });
}

export function checkMonitoring(input, dataset, product) {
  const {market, productId} = input;
  const base = dataset.monitoring;
  const requestedMarkets = input.markets ?? [market];
  check(Array.isArray(requestedMarkets) && requestedMarkets.length >= 1 && requestedMarkets.length <= 3 &&
    requestedMarkets.every((value) => typeof value === 'string' && marketCode.test(value)) &&
    unique(requestedMarkets).length === requestedMarkets.length, '监控站点须为 1 至 3 个不重复的两位市场代码。');
  check(input.markets !== null, '监控站点须为数组。');
  const markets = unique([market, ...requestedMarkets]);
  check(markets.length <= 3, '基准站和扩展站合计最多三个。');
  check((input.beforeWindow === undefined) === (input.afterWindow === undefined), '请同时提交前后观察窗。');
  const {beforeWindow = base.beforeWindow, afterWindow = base.afterWindow} = input;
  verifyWindow(beforeWindow);
  verifyWindow(afterWindow);
  check(Date.parse(beforeWindow.endExclusive) <= Date.parse(afterWindow.start), '前后观察窗不能重叠。');
  const matches = sameWindow(beforeWindow, base.beforeWindow) && sameWindow(afterWindow, base.afterWindow);
  const monitoring = product.productId === mainProduct ? base : null;
  const activityObservations = monitoring && markets.includes('SG') ? [{...monitoring.activity, window: base.afterWindow}] : [];
  const problems = [];
  const metricComparisons = monitoring && markets.includes('SG') ? monitoring.metrics.map((row) => {
    const metric = row.metric ?? 'period_units';
    const status = !matches ? 'incompatible' : row.before === null || row.after === null ? 'needs_source' : 'comparable';
    const before = matches ? row.before : null;
    const after = matches ? row.after : null;
    const change = status === 'comparable' ? after - before : null;
    const changePct = change === null || before === 0 ? null : Math.round(change / before * 10000) / 100;
    const reason = !matches ? '所请求时段超出冻结的前后窗口。' :
      status === 'needs_source' ? '缺同口径数据。' : before === 0 ? '基期为零，百分比为空。' : undefined;
    if (status !== 'comparable') problems.push(missing('metricComparisons.' + metric, 'WINDOW_OR_SOURCE', reason, {market: row.market, productId: row.productId}));
    return {...row, metric, unit: '件', status, before, after, change, changePct, reason, beforeWindow, afterWindow};
  }) : [];
  if (!metricComparisons.length) problems.push(missing('metricComparisons', 'MISSING_METRICS', '当前商品或站点没有冻结的同期销量。', {market, productId}));

  const listingDiffs = markets.map((site) => {
    const listing = monitoring?.listings[site];
    if (!listing?.before || !listing.after) {
      const reason = listing ? '缺少可比较的第二份商品页快照。' : '该站点暂无该商品的 Listing 快照。';
      problems.push(missing('listingDiffs', 'MISSING_SNAPSHOT', reason, {market: site, productId}));
      return {
        market: site, mappedListingId: listing?.listingId, status: listing ? 'needs_source' : 'not_covered',
        beforeObservedAt: listing?.before?.observedAt, variants: [], keywords: [], evidenceIds: listing?.evidenceIds ?? [],
      };
    }
    const {before, after, evidenceIds} = listing;
    const variants = changes(before.variants, after.variants, evidenceIds);
    const keywords = changes(before.keywords, after.keywords, evidenceIds);
    const partial = [...variants, ...keywords].some((change) => change.change === 'needs_source');
    if (partial) problems.push(missing('listingDiffs', 'MISSING_FIELD', '前后快照有字段缺报，现有差异仍保留。', {market: site, productId}));
    return {
      market: site, mappedListingId: listing.listingId, status: partial ? 'needs_source' : 'comparable',
      beforeObservedAt: before.observedAt, afterObservedAt: after.observedAt, variants, keywords, evidenceIds,
    };
  });
  return {
    productId, markets, activityObservations, metricComparisons, listingDiffs, missing: problems,
    dataStatus: monitoring ? problems.length ? 'partial' : 'complete' : 'unsupported',
    interpretation: '自店与竞品分别核对各自冻结窗口。活动与销量变化只作同期观察，原因待人工复核。Listing 只比较各站同一映射下的快照。',
  };
}
