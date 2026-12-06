import OpenCC from 'opencc-js';
import {check, hasText, positiveInteger, record, RequestError, unique} from './shared.mjs';
import {legalScreeningSummary, openMarketDatabase, screenMarketProduct, selectionReference, validateProductFacts} from './market-product.mjs';
import {legalMetadata} from './legal-screening.mjs';
import {analyzeMarketEntry} from './market-entry.mjs';
import {marketEntryResponse} from './market-entry-response.mjs';
import {translateMarketQuery} from './market-translation.mjs';

export {defaultDbPath} from './market-product.mjs';
export const datasetUrl = 'https://www.kaggle.com/datasets/asaniczka/amazon-products-dataset-2023-1-4m-products';
const boxerBriefs = {
  terms: ['boxer brief', 'boxer briefs'],
  groups: [['boxer'], ['brief', 'briefs']],
  category: "Men's Clothing",
  categoryId: 110,
  phrase: /\bboxer briefs?\b/,
};
const coffeeMugs = {
  terms: ['coffee mug', 'coffee mugs'],
  groups: [['coffee'], ['mug', 'mugs']],
  category: 'Kitchen & Dining',
  categoryId: 170,
  phrase: /\bcoffee mugs?\b/,
};
const campingChairs = {
  terms: ['camping', 'folding / foldable', 'chair / chairs'],
  groups: [['camping'], ['folding', 'foldable'], ['chair', 'chairs']],
  category: 'Outdoor Recreation',
  categoryId: 199,
};
const insulatedDrinkware = {
  terms: ['travel mug', 'insulated tumbler', 'insulated bottle', 'thermos'],
  groups: [['travel', 'insulated', 'thermos']],
  phrase: /\b(?:travel mugs?|insulated (?:tumblers?|mugs?|bottles?)|thermos)\b/,
};
const travelStorage = {
  terms: ['packing cube', 'travel organizer bag', 'travel packing bag'],
  groups: [['packing', 'organizer'], ['cube', 'cubes', 'bag', 'bags']],
  phrase: /\b(?:packing cubes?|travel (?:organizer|packing) bags?)\b/,
};
const queryMappings = new Map([
  ...['平角内裤', '男士内裤', '男士平角内裤', '男士平角裤', '四角内裤', '男士四角内裤'].map((query) => [query, boxerBriefs]),
  ...['马克杯', '咖啡杯', '咖啡马克杯'].map((query) => [query, coffeeMugs]),
  ...['露营折叠椅', '折叠露营椅'].map((query) => [query, campingChairs]),
  ...['保温杯', '保温水杯', '保温水壶'].map((query) => [query, insulatedDrinkware]),
  ...['旅行收纳袋', '行李收纳袋', '行李收纳包'].map((query) => [query, travelStorage]),
  ['手机壳', {terms: ['phone / smartphone / iPhone', 'case / cases'], groups: [['phone', 'smartphone', 'iphone'], ['case', 'cases']]}],
  ['瑜伽垫', {terms: ['yoga', 'mat / mats'], groups: [['yoga'], ['mat', 'mats']]}],
  ['宠物窝', {terms: ['pet / dog / cat', 'bed / beds'], groups: [['pet', 'dog', 'cat'], ['bed', 'beds']]}],
  ['登山背包', {terms: ['hiking', 'backpack / backpacks'], groups: [['hiking'], ['backpack', 'backpacks']]}],
  ['无线鼠标', {terms: ['wireless', 'mouse / mice'], groups: [['wireless'], ['mouse', 'mice']]}],
]);

export const historicalMarketEvidence = [
  {code: 'HISTORICAL_SNAPSHOT', label: '历史市场样本', detail: '采集自 2023 年 9 月 Amazon 美国站公开商品页，覆盖范围受当时采样影响。价格为历史美元展示价。'},
  {code: 'PURCHASE_SIGNAL', label: '近月购买信号', detail: '保留公开标签的正数档位，源表为零或空白时显示未知。精确销量须另取来源。'},
  {code: 'MISSING_TIME_SERIES', label: '时间序列待补', detail: '单次快照可核对样本价格与评价，趋势需要同口径的多期观察。'},
  {code: 'MISSING_COMPARABLE_DETAILS', label: '品牌、规格和评论待补', detail: '价格按刊登链接统计。父体、套装数量、品牌与评论正文须另核，便于比较同规格商品及品牌集中度。'},
  {code: 'MISSING_SUPPLY', label: '采购与履约待核', detail: '采购规格、供应商有效报价、起订量、运费、平台费用及合规条件需独立核实。'},
];

const titleWords = (value) => value.normalize('NFKC').toLowerCase().match(/[a-z0-9]+/g) ?? [];
const han = /\p{Script=Han}/u;
const toSimplified = OpenCC.Converter({from: 'twp', to: 'cn'});
const englishFilter = (mode, terms) => ({mode, terms, groups: terms.map(term => [term]), category: null});

export function resolveQuery(query) {
  const normalized = query.normalize('NFKC');
  if (han.test(normalized)) {
    const mapping = queryMappings.get(toSimplified(normalized).replace(/[\s\p{P}]+/gu, ''));
    if (mapping) return {mode: 'mapped_chinese', category: null, ...mapping};
    return {mode: 'unsupported_chinese', terms: [], groups: [], category: null};
  }
  const terms = unique(titleWords(normalized));
  check(terms.length > 0 && terms.length <= 12, '请输入 1 至 12 个英文检索词，或使用已支持的中文商品词。');
  return englishFilter('english', terms);
}

export function resolveSearchQuery(query, translateQuery = translateMarketQuery) {
  const filter = resolveQuery(query);
  if (filter.mode !== 'unsupported_chinese') return filter;
  return translateSearchQuery(toSimplified(query.normalize('NFKC')).trim(), translateQuery);
}

async function translateSearchQuery(query, translateQuery) {
  try {
    const translated = await translateQuery(query);
    if (typeof translated === 'string' && !han.test(translated) && /[a-z]/i.test(translated)) {
      const terms = titleWords(translated);
      if (['a', 'an', 'the'].includes(terms[0])) terms.shift();
      if (terms.length) return englishFilter('translated_chinese', unique(terms).slice(0, 12));
    }
  } catch {
    // 翻译器的错误与历史库真正匹配不到商品是两种情况。
  }
  throw new RequestError(503, 'SEARCH_TRANSLATION_UNAVAILABLE', '中文关键词暂时无法翻译，请稍后重试或尝试英文商品词。');
}

export function withMarketQuery(filter, search) {
  return filter instanceof Promise ? filter.then(search) : search(filter);
}

export function percentile(distribution, count, fraction) {
  if (!count) return null;
  const offset = (count - 1) * fraction;
  const priceAt = (index) => {
    for (const [price, occurrences] of distribution) {
      if (index < occurrences) return price;
      index -= occurrences;
    }
  };
  const lower = priceAt(Math.floor(offset));
  const upper = priceAt(Math.ceil(offset));
  return Math.round(lower + (upper - lower) * (offset % 1)) / 100;
}

export function readMatchingRows(db, filter, page, pageSize, assignment = null, facts = new Map(), selectedAsin = null, includeEntry = false, ruleVersion) {
  const market = assignment?.market ?? 'US';
  // 在 SQLite 回调及空集短路前验证版本；在线版本失效不能回退到离线演示。
  legalMetadata(market, ruleVersion);
  const lookup = db.prepare('SELECT id FROM market_terms WHERE term = ?');
  const termGroups = filter.groups.map((terms) => terms.flatMap((term) => {
    const row = lookup.get(term);
    return row ? [row.id] : [];
  }));
  if (!termGroups.length || termGroups.some((group) => !group.length)) {
    return {total: 0, prices: [], tiers: [], products: [], legalScreening: legalScreeningSummary(market, {}, undefined, ruleVersion)};
  }
  const mustMatch = termGroups.map((group) => group.length === 1
    ? 'SELECT product_id FROM market_postings WHERE term_id = ?'
    : `SELECT DISTINCT product_id FROM market_postings WHERE term_id IN (${group.map(() => '?').join(', ')})`);
  const categoryFilter = filter.categoryId ? 'AND p.category_id = ?' : '';
  const assignmentJoin = assignment ? `JOIN simulation.market_assignments AS assignment
      ON assignment.product_id = p.id AND assignment.source_asin = p.asin` : '';
  const assignmentFilter = assignment ? 'AND assignment.market = ? AND assignment.platform = ?' : '';
  if (filter.phrase) {
    db.function('matches_market_phrase', {deterministic: true}, (title) =>
      Number(filter.phrase.test(titleWords(title).join(' '))));
  }
  db.function('market_legal_status', {deterministic: true}, (asin, title, category) =>
    screenMarketProduct({asin, title, category}, market, facts.get(asin), ruleVersion).status);
  const bindings = [...termGroups.flat(), ...(assignment ? [assignment.market, assignment.platform] : []),
    ...(filter.categoryId ? [filter.categoryId] : [])];
  const retainedSql = `
    WITH candidates AS MATERIALIZED (
      SELECT p.id, p.asin, p.title, p.category_id, c.name AS category, p.price_cents, p.stars,
        p.purchase_signal, NULLIF(p.reviews, 0) AS reviews
      FROM (${mustMatch.join(' INTERSECT ')}) AS hits
      JOIN market_products AS p ON p.id = hits.product_id
      LEFT JOIN market_categories AS c ON c.id = p.category_id
      ${assignmentJoin}
      WHERE 1 = 1 ${assignmentFilter} ${categoryFilter} ${filter.phrase ? 'AND matches_market_phrase(p.title)' : ''}
    ), screened AS MATERIALIZED (
      SELECT *, market_legal_status(asin, title, category) AS legal_status FROM candidates
    ), retained AS MATERIALIZED (
      SELECT * FROM screened WHERE legal_status = 'not_flagged'
    )`;
  const result = db.prepare(`${retainedSql}, page_rows AS (
      SELECT * FROM retained ORDER BY purchase_signal DESC, reviews DESC, id LIMIT ? OFFSET ?
    )
    SELECT
      (SELECT count(*) FROM candidates WHERE asin = ?) AS selectedMatched,
      (SELECT count(*) FROM screened) AS rawCount,
      (SELECT count(*) FROM screened WHERE legal_status = 'excluded') AS excludedCount,
      (SELECT count(*) FROM screened WHERE legal_status = 'needs_review') AS needsReviewCount,
      (SELECT count(*) FROM retained) AS total,
      (SELECT json_group_array(json_array(price_cents, frequency)) FROM (
         SELECT price_cents, count(*) AS frequency
         FROM retained WHERE price_cents IS NOT NULL GROUP BY price_cents ORDER BY price_cents
      )) AS prices,
      (SELECT json_group_array(json_array(purchase_signal, frequency)) FROM (
         SELECT purchase_signal, count(*) AS frequency
         FROM retained WHERE purchase_signal IS NOT NULL GROUP BY purchase_signal ORDER BY purchase_signal
      )) AS tiers,
      (SELECT json_group_array(json_array(asin, title, category, price_cents, stars, reviews, purchase_signal)) FROM (
         SELECT * FROM page_rows ORDER BY purchase_signal DESC, reviews DESC, id
      )) AS products,
      (SELECT json_group_array(json_array(asin, title, category)) FROM (
         SELECT asin, title, category FROM screened WHERE legal_status = 'excluded' ORDER BY id LIMIT 5
      )) AS excludedExamples,
      (SELECT json_group_array(json_array(asin, title, category)) FROM (
         SELECT asin, title, category FROM screened WHERE legal_status = 'needs_review' ORDER BY id LIMIT 5
      )) AS reviewExamples
  `).get(...bindings, pageSize, (page - 1) * pageSize, selectedAsin);
  // 只遍历同一法规保留集合；不从分页商品推导细分分母，也不将整张结果表读入内存。
  const entryAnalysis = includeEntry
    ? analyzeMarketEntry(db.prepare(`${retainedSql} SELECT * FROM retained`).iterate(...bindings))
    : undefined;
  const examples = value => JSON.parse(value).map(([asin, title, category]) => ({asin, title, category,
    legal: screenMarketProduct({asin, title, category}, market, facts.get(asin), ruleVersion)}));
  return {
    ...(includeEntry ? {entryAnalysis} : {}),
    selectedMatched: result.selectedMatched === 1,
    total: result.total,
    prices: JSON.parse(result.prices),
    tiers: JSON.parse(result.tiers),
    legalScreening: legalScreeningSummary(market, result, {
      excluded: examples(result.excludedExamples), needsReview: examples(result.reviewExamples),
    }, ruleVersion),
    products: JSON.parse(result.products).map(([asin, title, category, cents, stars, reviews, purchaseSignal]) => ({
      asin, title, category, price: cents === null ? null : cents / 100, stars, reviews, purchaseSignal,
      url: `https://www.amazon.com/dp/${asin}`,
      legal: screenMarketProduct({asin, title, category}, market, facts.get(asin), ruleVersion),
    })),
  };
}

export function searchUsMarket(input, resolveFilter = resolveQuery) {
  check(record(input) && hasText(input.query) && [...input.query.trim()].length <= 120, '请输入 1 至 120 个字符的商品词。');
  check(Object.keys(input).every(key => ['query', 'page', 'pageSize', 'productFacts', 'ruleVersion'].includes(key)), '历史市场查询包含未支持的参数。');
  check(input.ruleVersion === undefined || (hasText(input.ruleVersion) && input.ruleVersion.length <= 200), '规则版本须为有效文本。');
  const selectedLegal = legalMetadata('US', input.ruleVersion);
  const facts = validateProductFacts(input.productFacts, 'US', input.ruleVersion);
  const {page = 1, pageSize = 20} = input;
  check(positiveInteger(page) && positiveInteger(pageSize) && pageSize <= 100 &&
    Number.isSafeInteger((page - 1) * pageSize), '页码须为正整数，每页最多 100 条。');
  const query = input.query.trim();
  return withMarketQuery(resolveFilter(query), filter => readUsMarket({query, page, pageSize, facts, selectedLegal, ruleVersion: input.ruleVersion}, filter));
}

function readUsMarket({query, page, pageSize, facts, selectedLegal, ruleVersion}, filter) {
  const {db, snapshot} = openMarketDatabase('historical');
  try {
    const hasSimulatedFacts = [...facts.values()].some(fact => fact.source === 'simulation');
    const {total, prices, tiers, products, legalScreening, entryAnalysis} =
      readMatchingRows(db, filter, page, pageSize, null, facts, null, !hasSimulatedFacts, ruleVersion);
    const context = {market: 'US', platform: 'amazon', sourceMode: 'historical',
      sourceVersion: 'kaggle-v' + snapshot.version, ruleVersion: selectedLegal.version};
    const pricedCount = prices.reduce((total, [, count]) => total + count, 0);
    const purchaseSignalCount = tiers.reduce((total, [, count]) => total + count, 0);
    const status = total >= 10 ? 'historical_lead' : total ? 'insufficient_sample' : 'no_match';
    const evidenceGaps = [...historicalMarketEvidence];
    if (filter.mode === 'unsupported_chinese') {
      evidenceGaps.push({code: 'UNSUPPORTED_CHINESE', label: '中文词暂无映射', detail: '可用英文商品关键词，或试用男士平角内裤、咖啡马克杯、折叠露营椅。'});
    } else if (total === 0 && legalScreening.rawCount > 0) {
      evidenceGaps.push({code: 'LEGAL_SCREENING_NO_RETAINED', label: '匹配商品均被法规初筛排除或待核', detail: '原始匹配仍存在；请查看排除原因或补充商品属性。当前无保留候选不代表没有市场需求。'});
    } else if (status === 'no_match') {
      evidenceGaps.push({code: 'NO_MATCH', label: '样本内无匹配', detail: '可缩短关键词或尝试名称变体。'});
    } else if (status === 'insufficient_sample') {
      evidenceGaps.push({code: 'SMALL_SAMPLE', label: '匹配量偏少', detail: '匹配不足 10 款，可浏览单品线索并补充同类样本。'});
    }

    return {
      query, market: 'US', platform: 'amazon',
      entryScreening: marketEntryResponse({analysis: entryAnalysis, query, context, snapshot, legalScreening, facts,
        unsupported: hasSimulatedFacts ? 'unsupported_simulated_facts' : null}),
      snapshot: {
        month: '2023-09', version: 'kaggle-v' + snapshot.version,
        datasetName: 'Amazon Products Dataset 2023 (1.4M Products)', datasetUrl,
        rowCount: snapshot.row_count, categoryCount: snapshot.category_count,
      },
      match: {mode: filter.mode, terms: filter.terms, category: filter.category, count: total},
      metrics: {
        pricedCount, priceP25: percentile(prices, pricedCount, 0.25),
        priceMedian: percentile(prices, pricedCount, 0.5), priceP75: percentile(prices, pricedCount, 0.75),
        purchaseSignalCount, purchaseTiers: tiers.map(([value, count]) => ({value, count})),
      },
      products: products.map(product => ({...product, selectionRef: selectionReference(product.asin, context, facts.get(product.asin))})),
      legalScreening, evidenceGaps, status, pagination: {page, pageSize, total},
    };
  } finally {
    db.close();
  }
}
