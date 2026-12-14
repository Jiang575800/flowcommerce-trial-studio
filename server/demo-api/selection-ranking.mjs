import {readSelectionIndex, writeSelectionIndex, selectionPage} from './selection-index.mjs';
import {SelectionScoreStore, SCORE_KEYS, preparedFiles} from './selection-score-store.mjs';
import {approvedRecommendationPool} from './selection-recommendation-pool.mjs';
import {recommendationDestination, screenRecommendationCatalog} from './selection-country-screening.mjs';
import {legalMetadata} from './legal-screening.mjs';
import {screenMarketProduct, selectionReference, validateProductFacts} from './market-product.mjs';
import {datasetUrl, resolveQuery} from './us-market.mjs';
import {check, hasText, positiveInteger, record, RequestError} from './shared.mjs';

const labels = ['市场需求', '竞争机会', '盈利空间', '供应可行性', '内容潜力'];
const presets = {
  amazon: {demand:30, competition:20, margin:25, supply:15, content:10},
  tiktok_shop: {demand:20, competition:15, margin:25, supply:15, content:25},
};
const has = (value, key) => Object.hasOwn(value, key);
const validDecimal = value => typeof value === 'number' && Number.isFinite(value) &&
  Number.isSafeInteger(Math.round(value * 100)) && Math.round(value * 100) / 100 === value;
const textOrder = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const words = title => title.normalize('NFKC').toLowerCase().match(/[a-z0-9]+/g) ?? [];
const featuredCount = 5;
const preparedPageSize = 20;
// At most one compact ordering, never full product rows or an open connection.
// Above this bound keep the original result-window heap.
const maxIndexedRows = 100_000;
let lastRanking;
const recommendationCatalog = new Map(approvedRecommendationPool.items.map(item => [item.asin, item]));

function objectKeys(value, allowed, message) {
  check(record(value) && Object.keys(value).every(key => allowed.includes(key)), message);
}
function asinsInput(value) {
  check(Array.isArray(value) && value.length > 0 && value.length <= 100 &&
    value.every(asin => typeof asin === 'string' && /^[A-Z0-9]{10}$/.test(asin)) &&
    new Set(value).size === value.length, 'ASIN 须为 1 至 100 个不重复的十位大写商品编号。');
}
function source(snapshot) {
  return {market:'US', platform:'amazon', mode:'historical', month:'2023-09', currency:'USD',
    version:`kaggle-v${snapshot.version}`, rowCount:snapshot.row_count, categoryCount:snapshot.category_count,
    productsSha256:snapshot.products_sha256, categoriesSha256:snapshot.categories_sha256};
}
function withStore(seeded, operation) {
  const store = new SelectionScoreStore();
  try {
    if (seeded) store.seed();
    // 同次读取绑定一个 SQLite 快照；更新版本与排名不得来自不同修订。
    store.db.exec('BEGIN');
    try { const result = operation(store); store.db.exec('COMMIT'); return result; }
    catch (error) { store.db.exec('ROLLBACK'); throw error; }
  } finally { store.close(); }
}
function revisionCheck(store, revision) {
  check(revision === undefined || (Number.isSafeInteger(revision) && revision >= 0), '评分版本须为非负整数。');
  const actual = store.getRevision();
  if (revision !== undefined && revision !== actual) throw new RequestError(409,
    'SELECTION_SCORE_REVISION_MISMATCH', '评分已更新，请从第一页重新取得候选和评分版本。');
  return actual;
}
function scoringFor(input) {
  const presetId = input.weightPresetId === undefined ? 'amazon' : input.weightPresetId;
  check(typeof presetId === 'string' && has(presets, presetId), '权重预设仅支持 amazon 或 tiktok_shop。');
  const weights = input.weights === undefined ? presets[presetId] : input.weights;
  check(record(weights) && Object.keys(weights).length === SCORE_KEYS.length &&
    SCORE_KEYS.every(key => has(weights, key) && validDecimal(weights[key]) && weights[key] >= 0 && weights[key] <= 100),
  '须提供完整五项数值权重，每项为 0 至 100，最多两位小数。');
  const units = Object.fromEntries(SCORE_KEYS.map(key => [key, Math.round(weights[key] * 100)]));
  check(Object.values(units).reduce((sum, value) => sum + value, 0) === 10000, '五项权重合计须为 100%。');
  return {weights:{...weights}, units, mode:input.weights === undefined ? 'preset' : 'custom',
    presetId:input.weights === undefined ? presetId : null};
}

export function selectionScoreMetadata() {
  return withStore(false, store => ({
    methodVersion:'prefilled-five-factor-v1', snapshot:source(store.snapshot), datasetKey:store.datasetKey,
    scoreRevision:store.getRevision(),
    scoredProductCount:store.db.prepare('SELECT count(*) AS n FROM selection_scores').get().n,
    factors:SCORE_KEYS.map((key, index) => ({key, label:labels[index], min:0, max:100, editable:true, higherIsBetter:true})),
    weightPresets:Object.entries(presets).map(([id, weights]) => ({id, label:id === 'amazon' ? 'Amazon 推荐权重' : 'TikTok Shop 推荐权重', weights:{...weights}})),
    defaultWeightPresetId:'amazon',
    supportedScopes:[{market:'US', platform:'amazon', sourceMode:'historical'}],
    categories:store.db.prepare('SELECT id, name AS label FROM market_source.market_categories ORDER BY id').all(),
    budget:{currency:'CNY', field:'budgetCny', productField:'requiredBudgetCny', unknownPolicy:'exclude_when_budget_set'},
    limits:{pageSize:100, maxResultWindow:10000, scoreUpdateBatch:100, decimalPlaces:2},
    scoreMeaning:'五项分数来自预填演示值或人工维护，尚未由真实市场数据计算。',
  }));
}

export function readSelectionScores(input) {
  objectKeys(input, ['asins'], '读取分数仅接受 asins。');
  asinsInput(input.asins);
  return withStore(true, store => ({revision:store.getRevision(), datasetKey:store.datasetKey,
    items:input.asins.map(asin => {
      const item = store.get(asin);
      if (!item) throw new RequestError(404, 'SELECTION_SCORE_NOT_FOUND', `没有商品 ${asin} 的评分。`);
      return item;
    })}));
}

export function updateSelectionScores(input) {
  objectKeys(input, ['items', 'expectedRevision', 'note'], '修改分数仅接受 items、expectedRevision 和 note。');
  const store = new SelectionScoreStore();
  try { store.seed(); return {...store.update(input.items, {expectedRevision:input.expectedRevision, note:input.note}), datasetKey:store.datasetKey}; }
  finally { store.close(); }
}

export function recommendSelection(input) {
  const paged = record(input) && has(input, 'page');
  objectKeys(input, ['weights', 'weightPresetId', 'destinationMarket', 'destinationPlatform',
    ...(paged ? ['page', 'pageSize', 'scoreRevision'] : [])], '推荐仅接受权重、分页、评分修订号及目标市场和平台。');
  const {destinationMarket, destinationPlatform, ...request} = input;
  const destination = recommendationDestination(destinationMarket, destinationPlatform);
  if (paged) {
    try {
      const {page,pageSize=20,scoreRevision} = request;
      if (page === 1 && positiveInteger(pageSize) && pageSize <= preparedPageSize && destination) {
        const scoring = scoringFor(request);
        if (isPreparedScope(destination,scoring)) {
          const result = preparedPage(destination,scoring,pageSize,scoreRevision);
          if (result) return result;
        }
      }
      return rankSelectionFor(request, true, destination);
    } catch (error) {
      // This covers failures during open, read, page hydration and COMMIT.
      lastRanking = undefined;
      throw error;
    }
  }
  const {id} = approvedRecommendationPool;
  const result = rankSelectionFor({...request, asins:[...recommendationCatalog.keys()], pageSize:featuredCount}, false, destination);
  checkRecommendationPool(result.datasetKey, result.legalScreening.rawCount, destination ? null : result.items.length);
  return {...result, pool:{id, count:recommendationCatalog.size},
    pagination:{...result.pagination, accessibleTotal:result.items.length, hasMore:false},
    items:result.items.map(item => {
      const {productType, imageUrl, url} = recommendationCatalog.get(item.asin);
      return {...item, productType, imageUrl, url};
    })};
}

function checkRecommendationPool(datasetKey, matchedCount, retainedCount) {
  if (datasetKey !== approvedRecommendationPool.datasetKey || matchedCount !== recommendationCatalog.size) {
    throw new RequestError(409, 'SELECTION_RECOMMENDATION_SOURCE_MISMATCH', '当前历史母表与固定候选池不匹配。');
  }
  if (retainedCount !== null && retainedCount !== featuredCount) {
    throw new RequestError(409, 'SELECTION_RECOMMENDATION_INSUFFICIENT', '固定候选池在当前初筛条件下不足五种。');
  }
}

// 堆顶保留最差一项，只存当前结果窗口，避免把整张母表装进内存。
function topWindow(limit, order) {
  const heap = [];
  function down(index) {
    for (;;) {
      let worst = index;
      for (const child of [index * 2 + 1, index * 2 + 2]) if (child < heap.length && order(heap[child], heap[worst]) > 0) worst = child;
      if (worst === index) break;
      [heap[index], heap[worst]] = [heap[worst], heap[index]];
      index = worst;
    }
  }
  return {
    add(value) {
      if (heap.length === limit) {
        if (order(value, heap[0]) >= 0) return;
        heap[0] = value; down(0); return;
      }
      let index = heap.push(value) - 1;
      while (index > 0) {
        const parent = Math.floor((index - 1) / 2);
        if (order(heap[index], heap[parent]) <= 0) break;
        [heap[index], heap[parent]] = [heap[parent], heap[index]];
        index = parent;
      }
    },
    values:() => heap.sort(order),
  };
}

// The destination rules use the full title catalogue, even for incomplete
// offers. The second cursor transfers only ASINs. Inputs are nonnegative
// hundredths, so SQLite round(x*100) and Math.round(x*100) agree, and the
// integer numerator is ordered BEFORE rounding the displayed score.
function destinationIndex(store, destination, from, parameters, weights) {
  const {excluded,summary} = screenRecommendationCatalog(store,destination);
  const total = SCORE_KEYS.map(key => `CAST(round(s.${key} * 100) AS INTEGER) * ?`).join(' + ');
  const statement = store.db.prepare(`SELECT p.asin ${from}
    ORDER BY ${total} DESC, s.revision DESC, p.asin COLLATE BINARY ASC`);
  const first = [], rest = [];
  let rawCount = 0, matchedPoolCount = 0;
  store.activeRankingStatement = statement;
  try {
    for (const {asin} of statement.iterate(...parameters, ...weights)) {
      rawCount++;
      const inPool = recommendationCatalog.has(asin);
      if (inPool) matchedPoolCount++;
      if (excluded.has(asin)) continue;
      if (inPool && first.length < featuredCount) first.push(asin);
      else rest.push(asin);
    }
  } finally { store.activeRankingStatement = null; }
  checkRecommendationPool(store.datasetKey, matchedPoolCount, null);
  const order = first.concat(rest);
  const retainedCount = order.length;
  return {order,screen:summary,prioritizedCount:first.length,
    counts:{rawCount,excludedCount:rawCount-retainedCount,needsReviewCount:0,retainedCount},
    budget:{enabled:false,maxCny:null,unknownCount:0,overBudgetCount:0,retainedCount},
    examples:{excluded:[],needsReview:[]}};
}

export function rankSelection(input) {
  return rankSelectionFor(input, false);
}

// Run as part of data preparation, never during server startup. Use the same
// transaction and predicates as live recommendations, then publish atomically.
export function prepareRecommendationIndex() {
  // Seeding a new store may update the file stamp. Reopen it before indexing.
  const store = new SelectionScoreStore();
  try { store.seed(); } finally { store.close(); }
  const index = rankSelectionFor({page:1,pageSize:preparedPageSize},true,recommendationDestination('US','amazon'),true);
  if (!index) return null;
  const bytes = writeSelectionIndex(index.path,index.key,index.ranking,index.firstPage,index.hasDetails);
  return {bytes, count:index.ranking.order.length, revision:index.revision};
}

function isPreparedScope(destination,scoring) {
  return destination.market === 'US' && destination.platform === 'amazon' &&
    SCORE_KEYS.every(key => scoring.weights[key] === presets.amazon[key]);
}

function recommendationConditions(hasDetails) {
  const conditions = ["p.price_cents > 0 AND p.stars > 0 AND p.reviews > 0 AND p.purchase_signal > 0 AND c.id IS NOT NULL AND TRIM(p.title) <> ''"];
  if (hasDetails) conditions.push('EXISTS (SELECT 1 FROM market_source.market_complete_details d WHERE d.asin=p.asin)');
  return conditions;
}

function rankingKey(files,datasetKey,revision,version,destination,conditions,bindings,units) {
  return JSON.stringify([files,datasetKey,revision,version,approvedRecommendationPool.id,
    destination.market,destination.platform,conditions,bindings,units]);
}

// Small default first pages can be served directly from the derived projection.
// Capture file identities before AND after reading; in-flight writers, changed
// files, unreadable data and malformed indexes all follow the SQLite path.
function preparedPage(destination, scoring, pageSize, requestedRevision) {
  try {
    const before = preparedFiles();
    if (!before) return;
    const index = readSelectionIndex(before.path,(page,hasDetails) => rankingKey(
      before.files,page.datasetKey,page.scoreRevision,page.legalScreening.version,destination,
      recommendationConditions(hasDetails),[],SCORE_KEYS.map(key => scoring.units[key])));
    if (!index) return;
    const page = index.firstPage;
    if (requestedRevision !== undefined && requestedRevision !== page.scoreRevision) return;
    const after = preparedFiles();
    if (!after || before.files.some((stamp,i) => stamp !== after.files[i])) return;
    // JSON decoding gives a fresh, caller-owned object. Keep preset/custom
    // metadata and requested page length independent of the stored projection.
    page.items.length = Math.min(page.items.length,pageSize);
    page.pagination.pageSize = pageSize;
    page.pagination.hasMore = page.items.length < page.pagination.accessibleTotal;
    page.scoring.mode = scoring.mode;
    page.scoring.weightPresetId = scoring.presetId;
    page.scoring.effectiveWeights = scoring.weights;
    return page;
  } catch {
    // The index is optional. Report authoritative errors from the live query.
  }
}

function rankSelectionFor(input, recommendations, destination = null, prepare = false) {
  objectKeys(input, ['market','platform','sourceMode','categoryId','query','asins','budgetCny','weights','weightPresetId',
    'page','pageSize','scoreRevision','ruleVersion','productFacts'], '候选排序包含未支持的参数。');
  const {market='US', platform='amazon', sourceMode='historical', page=1, pageSize=20, categoryId, budgetCny} = input;
  if (market !== 'US' || platform !== 'amazon' || sourceMode !== 'historical') throw new RequestError(422,
    'UNSUPPORTED_SELECTION_MARKET', '当前五维商品候选覆盖美国 Amazon 历史母表；其他市场平台尚未配置。');
  check(positiveInteger(page) && positiveInteger(pageSize) && pageSize <= 100 &&
    (recommendations ? Number.isSafeInteger(page * pageSize) : (page - 1) * pageSize < 10000),
    recommendations ? '页码须为有效正整数，每页最多 100 条。' : '页码须为正整数，每页最多 100 条，查询窗口最多前 10000 条。');
  const end = page * pageSize;
  check(categoryId === undefined || categoryId === null || positiveInteger(categoryId), '类目须为有效来源类目编号。');
  check(input.query === undefined || (typeof input.query === 'string' && [...input.query.trim()].length <= 120), '可选关键词最多 120 字符。');
  if (input.asins !== undefined) asinsInput(input.asins);
  check(budgetCny === undefined || budgetCny === null || (validDecimal(budgetCny) && budgetCny >= 0), '预算须为非负人民币金额，最多两位小数。');
  check(input.ruleVersion === undefined || (hasText(input.ruleVersion) && input.ruleVersion.length <= 200), '法规版本须为有效文本。');
  const scoring = scoringFor(input);
  const legal = legalMetadata('US', input.ruleVersion);
  const facts = validateProductFacts(input.productFacts, 'US', input.ruleVersion);
  const query = input.query?.trim() ?? '';
  const filter = query ? resolveQuery(query) : null;
  return withStore(true, store => {
    const scoreRevision = revisionCheck(store, input.scoreRevision);
    if (categoryId != null) check(Boolean(store.db.prepare('SELECT id FROM market_source.market_categories WHERE id=?').get(categoryId)), '类目 ID 不在当前商品表中。');
    const conditions = [], bindings = [];
    const hasOriginalDetails = recommendations && Boolean(store.db.prepare(`SELECT 1 FROM market_source.sqlite_schema
      WHERE type='table' AND name='market_complete_details'`).get());
    if (recommendations) conditions.push(...recommendationConditions(hasOriginalDetails));
    if (categoryId != null) { conditions.push('p.category_id = ?'); bindings.push(categoryId); }
    if (input.asins) { conditions.push(`p.asin IN (${input.asins.map(() => '?').join(',')})`); bindings.push(...input.asins); }
    if (filter?.mode === 'unsupported_chinese') conditions.push('0');
    else if (filter) {
      if (filter.categoryId) { conditions.push('p.category_id = ?'); bindings.push(filter.categoryId); }
      const hits = filter.groups.map(group => {
        bindings.push(...group);
        return `SELECT product_id FROM market_source.market_postings WHERE term_id IN
          (SELECT id FROM market_source.market_terms WHERE term IN (${group.map(() => '?').join(',')}))`;
      });
      conditions.push(`p.id IN (${hits.join(' INTERSECT ')})`);
    }
    const start = end - pageSize;
    const maxWindow = recommendations ? store.snapshot.row_count : 10000;
    const weightedScore = row => SCORE_KEYS.reduce((sum,key) => sum + Math.round(row[key]*100)*scoring.units[key], 0);
    const fields = 'p.*, c.name AS category, s.demand,s.competition,s.margin,s.supply,s.content, s.mode,s.revision,s.updated_at,s.required_budget_cny';
    const join = `FROM market_source.market_products p
      JOIN selection_scores s ON s.asin=p.asin LEFT JOIN market_source.market_categories c ON c.id=p.category_id`;
    // Only the paginated destination API has this exact filter set. Keyword,
    // budget, facts and manual rankings still use their bounded window.
    const files = recommendations && destination && maxWindow <= maxIndexedRows &&
      !filter && !input.asins && !facts.size && budgetCny == null && categoryId == null && store.rankingFiles();
    const units = SCORE_KEYS.map(key => scoring.units[key]);
    const cacheKey = files && rankingKey(files,store.datasetKey,scoreRevision,legal.version,destination,conditions,bindings,units);

    const from = join + (conditions.length ? ' WHERE ' + conditions.join(' AND ') : '');

    function scan() {
      if (cacheKey) return destinationIndex(store,destination,from,bindings,units);
      const destinationScreening = destination ? screenRecommendationCatalog(store, destination) : null;
      const statement = store.db.prepare(`SELECT ${fields} ${from}`);
      const counts = {rawCount:0, excludedCount:0, needsReviewCount:0, retainedCount:0};
      const examples = {excluded:[], needsReview:[]};
      const budget = {enabled:budgetCny != null, maxCny:budgetCny ?? null, unknownCount:0, overBudgetCount:0, retainedCount:0};
      const order = (a,b) => b.numerator-a.numerator || b.row.revision-a.row.revision || textOrder(a.row.asin,b.row.asin);
      const top = topWindow(Math.max(1, Math.min(end, maxWindow)), order);
      const featured = recommendations ? topWindow(featuredCount, order) : null;
      let matchedPoolCount = 0;
      // Node 23 的 SQLite 游标不持续持有 Statement，必须保留到迭代结束。
      store.activeRankingStatement = statement;
      try { for (const row of store.activeRankingStatement.iterate(...bindings)) {
        if (filter?.phrase && !filter.phrase.test(words(row.title).join(' '))) continue;
        counts.rawCount++;
        const inPool = recommendations && recommendationCatalog.has(row.asin);
        if (inPool) matchedPoolCount++;
        if (destinationScreening?.excluded.has(row.asin)) {
          counts.excludedCount++;
          continue;
        }
        const result = destinationScreening ? null : screenMarketProduct(row, 'US', facts.get(row.asin), input.ruleVersion);
        if (result && result.status !== 'not_flagged') {
          const key = result.status === 'excluded' ? 'excluded' : 'needsReview';
          counts[key + 'Count']++;
          if (examples[key].length < 5) examples[key].push({asin:row.asin,title:row.title,legal:result});
          continue;
        }
        counts.retainedCount++;
        if (budget.enabled && row.required_budget_cny === null) { budget.unknownCount++; continue; }
        if (budget.enabled && row.required_budget_cny > budgetCny) { budget.overBudgetCount++; continue; }
        budget.retainedCount++;
        const scored = {row,numerator:weightedScore(row)};
        top.add(scored);
        if (inPool) featured.add(scored);
      } } finally { store.activeRankingStatement = null; }
      let ordered = top.values();
      let prioritizedCount = 0;
      if (featured) {
        const first = featured.values();
        prioritizedCount = first.length;
        checkRecommendationPool(store.datasetKey, matchedPoolCount, destination ? null : first.length);
        const featuredAsins = new Set(first.map(({row}) => row.asin));
        // 全表堆最多移除五个优先项，前置这五项后仍覆盖请求页的末位。
        ordered = [...first, ...ordered.filter(({row}) => !featuredAsins.has(row.asin))];
      }
      return {counts,examples,budget,prioritizedCount,screen:destinationScreening?.summary,order:ordered};
    }

    if (prepare && !cacheKey) return null;
    const cached = !prepare && cacheKey && lastRanking?.key === cacheKey;
    const prepared = !prepare && !cached && cacheKey && isPreparedScope(destination,scoring)
      ? readSelectionIndex(store.rankingIndexPath,cacheKey) : undefined;
    const ranking = cached ? lastRanking.value : prepared ?? scan();
    const {counts,examples,budget,prioritizedCount,screen} = ranking;
    let displayed = selectionPage(ranking.order,start,end);
    if (cacheKey && displayed.length) {
      // Re-read only this page from the same SQLite snapshot. IN does not
      // guarantee ordering, so always restore the exact scored ASIN order.
      const rows = store.db.prepare(`SELECT ${fields} ${join}
        WHERE p.asin IN (${displayed.map(() => '?').join(',')})`).all(...displayed);
      const byAsin = new Map(rows.map(row => [row.asin,row]));
      displayed = displayed.map(asin => {
        const row = byAsin.get(asin);
        if (!row) throw new RequestError(409,'SELECTION_RECOMMENDATION_SOURCE_MISMATCH','商品资料已变化，请重新查询。');
        return {row,numerator:weightedScore(row)};
      });
    }
    const context = {market, platform, sourceMode, sourceVersion:`kaggle-v${store.snapshot.version}`, ruleVersion:legal.version};
    const details = new Map();
    if (hasOriginalDetails && displayed.length) {
      const asins = displayed.map(({row}) => row.asin);
      const media = store.db.prepare(`SELECT asin, product_url, image_url FROM market_source.market_complete_details
        WHERE asin IN (${asins.map(() => '?').join(',')})`).all(...asins);
      for (const detail of media) details.set(detail.asin, {url:detail.product_url, imageUrl:detail.image_url});
    }
    const items = displayed.map(({row,numerator}, index) => ({
      asin:row.asin, title:row.title, categoryId:row.category_id, category:row.category,
      price:row.price_cents === null ? null : row.price_cents/100, currency:'USD',
      stars:row.stars > 0 ? row.stars : null, reviews:row.reviews > 0 ? row.reviews : null,
      purchaseSignal:row.purchase_signal > 0 ? row.purchase_signal : null,
      url:`https://www.amazon.com/dp/${row.asin}`, rank:start+index+1,
      scores:Object.fromEntries(SCORE_KEYS.map(key => [key,row[key]])),
      contributions:Object.fromEntries(SCORE_KEYS.map(key => [key,Math.round(row[key]*100)*scoring.units[key]/1000000])),
      score:Math.round(numerator/10000)/100, unroundedScore:numerator/1000000,
      scoreSource:{mode:row.mode,revision:row.revision,updatedAt:row.updated_at},
      requiredBudgetCny:row.required_budget_cny,
      ...(screen ? {} : {legal:screenMarketProduct(row,'US',facts.get(row.asin),input.ruleVersion)}),
      selectionRef:selectionReference(row.asin,context,facts.get(row.asin)),
      ...details.get(row.asin),
      ...(recommendations ? recommendationCatalog.get(row.asin) : undefined),
    }));
    const accessibleTotal = Math.min(maxWindow, budget.retainedCount);
    if (!prepare && cacheKey && !cached) lastRanking = {key:cacheKey,value:ranking};
    const result = {methodVersion:'prefilled-five-factor-v1', market,platform,sourceMode,query,
      snapshot:{...source(store.snapshot), ...(recommendations ? {datasetUrl} : {})}, datasetKey:store.datasetKey, scoreRevision,
      ...(recommendations ? {pool:{id:approvedRecommendationPool.id, count:recommendationCatalog.size, featuredCount:prioritizedCount}} : {}),
      scoring:{mode:scoring.mode,weightPresetId:scoring.presetId,effectiveWeights:scoring.weights,
        formula:'sum(scores[key] * weights[key] / 100)',
        ranking:[...(recommendations ? ['featuredPoolTopFive FIRST'] : []), 'unroundedScore DESC','scoreSource.revision DESC','asin ASC'],
        scoreMeaning:'预填演示或人工分数；未由真实市场数据推导五项指标。'},
      legalScreening:{...legal,...counts,examples:structuredClone(examples)}, budgetScreening:{...budget},
      ...(screen ? {destinationScreening:structuredClone(screen)} : {}),
      filters:{categoryId:categoryId ?? null,asins:input.asins ?? null,budgetCny:budgetCny ?? null,query},
      status:items.length ? 'ranked' : 'no_candidates', items,
      pagination:{page,pageSize,total:budget.retainedCount,accessibleTotal,hasMore:start+items.length < accessibleTotal},
      limitations:[
        '商品标题、价格及购买标签来自 2023 年 9 月历史快照；五项评分另为演示或人工维护值。',
        '当前法规未标记不等于全面合规；调高分数不能越过法规、类目和预算筛选。',
        '人民币备货预算只有人工配置值；设置预算上限时，未知预算商品不进入候选。',
        ...(filter?.mode === 'unsupported_chinese' ? ['中文关键词暂无映射，可不填关键词全表排序，或使用英文商品词。'] : []),
      ]};
    return prepare ? {path:store.rankingIndexPath,key:cacheKey,ranking,revision:scoreRevision,
      firstPage:result,hasDetails:hasOriginalDetails} : result;
  });
}
