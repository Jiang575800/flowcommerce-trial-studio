import {createHash} from 'node:crypto';
import {existsSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {check, hasText, record, RequestError} from './shared.mjs';
import {legalMetadata, screenProduct, validateLegalProduct} from './legal-screening.mjs';

export const defaultDbPath = fileURLToPath(new URL('../../.demo-data/us-market.sqlite', import.meta.url));
const defaultSimulationPath = fileURLToPath(new URL('../../.demo-data/simulated-market.sqlite', import.meta.url));
const markets = ['US', 'JP'];
const platforms = ['amazon', 'tiktok_shop'];
const validAsin = value => typeof value === 'string' && /^[A-Z0-9]{10}$/.test(value);
const isCount = value => Number.isSafeInteger(value) && value >= 0;

export function invalidSimulationDataset() {
  return new RequestError(503, 'SIMULATED_MARKET_DATASET_INVALID', '仿真市场分配库或元数据不完整，请重新生成规则版本对应的数据。');
}

function loadSimulationMetadata(db, snapshot) {
  let metadata;
  try {
    const row = db.prepare('SELECT metadata_json FROM simulation.simulation_snapshot WHERE id = 1').get();
    metadata = JSON.parse(row?.metadata_json);
  } catch {
    throw invalidSimulationDataset();
  }
  if (!record(metadata) || !hasText(metadata.version) || !hasText(metadata.seed) ||
      !hasText(metadata.generatedAt) || !Number.isFinite(Date.parse(metadata.generatedAt)) ||
      !record(metadata.source) || !Array.isArray(metadata.markets)) throw invalidSimulationDataset();
  const source = metadata.source;
  if (!snapshot || source.version !== snapshot.version || source.rowCount !== snapshot.row_count ||
      source.categoryCount !== snapshot.category_count || source.productsSha256 !== snapshot.products_sha256 ||
      source.categoriesSha256 !== snapshot.categories_sha256 || source.month !== '2023-09' ||
      source.market !== 'US' || source.platform !== 'amazon') {
    throw new RequestError(409, 'SIMULATED_MARKET_SOURCE_MISMATCH', '仿真市场分配与当前美国历史母表不匹配，请使用同一来源版本重新生成分配库。');
  }
  const keys = new Set();
  for (const market of metadata.markets) {
    if (!record(market) || !markets.includes(market.market) || !platforms.includes(market.platform) ||
        !isCount(market.rowCount) || !isCount(market.categoryCount) || market.categoryCount > source.categoryCount ||
        market.categoryCount > market.rowCount) throw invalidSimulationDataset();
    const key = market.market + ':' + market.platform;
    if (keys.has(key)) throw invalidSimulationDataset();
    keys.add(key);
  }
  if (keys.size !== 4 || metadata.markets.reduce((sum, market) => sum + market.rowCount, 0) !== source.rowCount) {
    throw invalidSimulationDataset();
  }
  return metadata;
}

const completeMarketPath = fileURLToPath(new URL('../../.demo-data/us-market-complete-36285.sqlite', import.meta.url));
const completeSimulationPath = fileURLToPath(new URL('../../.demo-data/simulated-market-complete-36285.sqlite', import.meta.url));

function useCompleteScope() {
  if (process.env.FLOW_MARKET_DATA_SCOPE === 'full') return false;
  if (process.env.FLOW_MARKET_DATA_SCOPE === 'complete') return true;
  // Use the installed complete pair in local integration, not in callers supplying their own dataset pair.
  return !process.env.US_MARKET_DB_PATH && !process.env.SIMULATED_MARKET_DB_PATH &&
    existsSync(completeMarketPath) && existsSync(completeSimulationPath);
}

export function marketSourcePath(sourceMode) {
  const selected = useCompleteScope() ? completeMarketPath : (process.env.US_MARKET_DB_PATH || defaultDbPath);
  return sourceMode === 'simulated' ? selected : (process.env.US_MARKET_HISTORICAL_DB_PATH || selected);
}

export function openMarketDatabase(sourceMode) {
  const sourcePath = marketSourcePath(sourceMode);
  const simulationPath = useCompleteScope() ? completeSimulationPath : (process.env.SIMULATED_MARKET_DB_PATH || defaultSimulationPath);
  if (!existsSync(sourcePath)) {
    throw new RequestError(404, 'US_MARKET_DATASET_NOT_FOUND', '本机未准备美国站历史母表，请先运行 npm run demo:seed:us。');
  }
  if (sourceMode === 'simulated' && !existsSync(simulationPath)) {
    throw new RequestError(404, 'SIMULATED_MARKET_DATASET_NOT_FOUND', '本机尚未生成仿真市场分配库，请先准备仿真市场数据。');
  }
  const db = new DatabaseSync(sourcePath, {readOnly: true});
  try {
    const snapshot = db.prepare('SELECT * FROM market_snapshot').get();
    let metadata;
    if (sourceMode === 'simulated') {
      // 双库均只读；不把请求中的补充属性写入母表或市场分配库。
      const uri = pathToFileURL(simulationPath);
      uri.searchParams.set('mode', 'ro');
      db.prepare('ATTACH DATABASE ? AS simulation').run(uri.href);
      metadata = loadSimulationMetadata(db, snapshot);
    }
    db.exec('PRAGMA query_only = ON');
    return {db, snapshot, metadata};
  } catch (error) {
    db.close();
    if (error instanceof RequestError || sourceMode !== 'simulated') throw error;
    throw invalidSimulationDataset();
  }
}

export function validateProductFacts(facts = [], market, ruleVersion) {
  check(Array.isArray(facts) && facts.length <= 1000, '商品补充属性须为数组，每次最多 1000 条。');
  const byAsin = new Map();
  for (const fact of facts) {
    check(record(fact) && Object.keys(fact).every(key => ['asin', 'attributes', 'source'].includes(key)),
      '商品补充属性包含未支持的字段。');
    check(validAsin(fact.asin) && !byAsin.has(fact.asin), '商品补充属性须使用不重复的十位大写 ASIN。');
    check(['simulation', 'provided'].includes(fact.source) && record(fact.attributes),
      '商品补充属性须有 attributes 对象，来源只能为 simulation 或 provided。');
    // 即使 ASIN 不在当前检索结果中，也严格验证整份请求，避免空集掩盖无效属性。
    validateLegalProduct({productId: fact.asin, title: '属性格式校验', attributes: fact.attributes, attributeSource: fact.source}, market, ruleVersion);
    const attributes = Object.fromEntries(Object.entries(fact.attributes).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
      .map(([key, value]) => [key, typeof value === 'string' ? value.trim() : value]));
    byAsin.set(fact.asin, {attributes, source: fact.source});
  }
  return byAsin;
}

export function factsDigest(fact) {
  // 无补充属性也有稳定摘要；计划回读时遗漏或改写事实会产生版本冲突。
  return createHash('sha256').update(JSON.stringify(fact ?? {attributes: {}, source: 'unknown'})).digest('hex');
}

export function screenMarketProduct(product, market, fact, ruleVersion) {
  const missingSourceFields = [];
  if (!hasText(product.title) || product.title.length > 2000) missingSourceFields.push('title');
  if (product.category != null && (!hasText(product.category) || product.category.length > 200)) {
    missingSourceFields.push('category');
  }
  if (missingSourceFields.length) {
    return {productId: product.asin, status: 'needs_review', label: '来源字段待核', checks: [],
      missingAttributes: missingSourceFields, matchedRuleIds: [], attributeSource: fact?.source ?? 'unknown',
      reason: '母表字段为空或超出判定长度，无法完整核对规则；未截断后放行。'};
  }
  return screenProduct({productId: product.asin, title: product.title,
    ...(product.category == null ? {} : {category: product.category}),
    attributes: fact?.attributes ?? {}, attributeSource: fact?.source ?? 'unknown'}, market, ruleVersion);
}

export function selectionReference(asin, context, fact) {
  return {sourceAsin: asin, market: context.market, platform: context.platform, sourceMode: context.sourceMode,
    sourceVersion: context.sourceVersion,
    ...(context.sourceMode === 'simulated' ? {simulationVersion: context.simulationVersion} : {}),
    ruleVersion: context.ruleVersion, factsDigest: factsDigest(fact)};
}

export function legalScreeningSummary(market, counts = {}, examples = {excluded: [], needsReview: []}, ruleVersion) {
  return {...legalMetadata(market, ruleVersion), rawCount: counts.rawCount ?? 0, excludedCount: counts.excludedCount ?? 0,
    needsReviewCount: counts.needsReviewCount ?? 0, retainedCount: counts.total ?? 0, examples};
}

export function loadMarketProduct(input) {
  const keys = ['sourceAsin', 'market', 'platform', 'sourceMode', 'sourceVersion', 'simulationVersion', 'ruleVersion', 'factsDigest', 'productFacts'];
  check(record(input) && Object.keys(input).every(key => keys.includes(key)), '商品引用包含未支持的参数。');
  check(validAsin(input.sourceAsin), '商品引用须使用十位大写 ASIN。');
  check(markets.includes(input.market) && platforms.includes(input.platform), '商品引用仅支持美国、日本及 Amazon、TikTok Shop。');
  check(['historical', 'simulated'].includes(input.sourceMode), '来源模式须为 historical 或 simulated。');
  check(input.sourceMode !== 'historical' || (input.market === 'US' && input.platform === 'amazon' && input.simulationVersion === undefined),
    '历史来源只支持美国 Amazon，且不得附带仿真版本。');
  for (const key of ['sourceVersion', 'simulationVersion', 'ruleVersion']) {
    check(input[key] === undefined || (hasText(input[key]) && input[key].length <= 200), '商品引用版本须为有效文本。');
  }
  check(input.factsDigest === undefined || (typeof input.factsDigest === 'string' && /^[a-f0-9]{64}$/.test(input.factsDigest)),
    '商品属性摘要须为 SHA256。');
  // 非在线的旧引用仍与当前离线版本比较，保持失效引用的409语义。
  const ruleVersion = input.ruleVersion?.startsWith('online-') ? input.ruleVersion : undefined;
  const selectedLegal = legalMetadata(input.market, ruleVersion);
  const facts = validateProductFacts(input.productFacts, input.market, ruleVersion);
  const {db, snapshot, metadata} = openMarketDatabase(input.sourceMode);
  try {
    const simulated = input.sourceMode === 'simulated';
    // 先核对归属，保证来自其他分区的引用明确返回不存在，不暴露另一分区商品。
    const row = db.prepare(`SELECT p.asin, p.title, c.name AS category, p.price_cents, p.stars,
        NULLIF(p.reviews, 0) AS reviews, p.purchase_signal
      FROM market_products AS p LEFT JOIN market_categories AS c ON c.id = p.category_id
      ${simulated ? 'JOIN simulation.market_assignments AS assignment ON assignment.product_id = p.id AND assignment.source_asin = p.asin' : ''}
      WHERE p.asin = ? ${simulated ? 'AND assignment.market = ? AND assignment.platform = ?' : ''}`)
      .get(input.sourceAsin, ...(simulated ? [input.market, input.platform] : []));
    if (!row) throw new RequestError(404, 'MARKET_PRODUCT_NOT_FOUND', '所选来源与市场分区中没有该 ASIN。');
    const context = {market: input.market, platform: input.platform, sourceMode: input.sourceMode,
      sourceVersion: 'kaggle-v' + snapshot.version, simulationVersion: metadata?.version,
      ruleVersion: selectedLegal.version};
    const fact = facts.get(row.asin);
    const selectionRef = selectionReference(row.asin, context, fact);
    for (const key of ['sourceVersion', 'simulationVersion', 'ruleVersion', 'factsDigest']) {
      if (input[key] !== undefined && input[key] !== selectionRef[key]) {
        throw new RequestError(409, 'MARKET_PRODUCT_REFERENCE_MISMATCH', '商品引用的来源、分区、规则或补充属性已变化，请重新执行市场初筛。');
      }
    }
    const product = {asin: row.asin, sourceAsin: row.asin, title: row.title, category: row.category,
      price: row.price_cents === null ? null : row.price_cents / 100, stars: row.stars, reviews: row.reviews,
      purchaseSignal: row.purchase_signal, currency: 'USD', url: `https://www.amazon.com/dp/${row.asin}`,
      source: {market: 'US', platform: 'amazon', month: '2023-09', currency: 'USD'}};
    return {product, selectionRef, legal: screenMarketProduct(product, input.market, fact, ruleVersion), legalMetadata: selectedLegal};
  } catch (error) {
    if (error instanceof RequestError || input.sourceMode !== 'simulated') throw error;
    throw invalidSimulationDataset();
  } finally {
    db.close();
  }
}
