import {check, hasText, positiveInteger, record, RequestError} from './shared.mjs';
import {datasetUrl, historicalMarketEvidence, percentile, readMatchingRows, resolveQuery, withMarketQuery} from './us-market.mjs';
import {invalidSimulationDataset, openMarketDatabase, selectionReference, validateProductFacts} from './market-product.mjs';
import {legalMetadata} from './legal-screening.mjs';
import {marketEntryResponse} from './market-entry-response.mjs';

const marketCodes = ['US', 'JP'];
const platformCodes = ['amazon', 'tiktok_shop'];

export function searchSimulatedMarket(input, resolveFilter = resolveQuery) {
  check(record(input), '请提供仿真市场查询对象。');
  const keys = ['query', 'market', 'platform', 'page', 'pageSize', 'productFacts', 'ruleVersion'];
  check(Object.keys(input).every(key => keys.includes(key)), '仿真市场查询包含未支持的参数。');
  check(hasText(input.query) && [...input.query.trim()].length <= 120, '请输入 1 至 120 个字符的商品词。');
  check(marketCodes.includes(input.market), '仿真市场仅支持美国 US 和日本 JP。');
  check(platformCodes.includes(input.platform), '仿真平台仅支持 amazon 和 tiktok_shop。');
  const {market, platform, page = 1, pageSize = 20} = input;
  check(input.ruleVersion === undefined || (hasText(input.ruleVersion) && input.ruleVersion.length <= 200), '规则版本须为有效文本。');
  const selectedLegal = legalMetadata(market, input.ruleVersion);
  const facts = validateProductFacts(input.productFacts, market, input.ruleVersion);
  check(positiveInteger(page) && positiveInteger(pageSize) && pageSize <= 100 &&
    Number.isSafeInteger((page - 1) * pageSize), '页码须为正整数，每页最多 100 条。');
  const query = input.query.trim();
  return withMarketQuery(resolveFilter(query), filter => readSimulatedMarket({query, market, platform, page, pageSize, facts,
    selectedLegal, ruleVersion: input.ruleVersion}, filter));
}

function readSimulatedMarket({query, market, platform, page, pageSize, facts, selectedLegal, ruleVersion}, filter) {
  const {db, snapshot: sourceSnapshot, metadata} = openMarketDatabase('simulated');
  try {
    const partition = metadata.markets.find(item => item.market === market && item.platform === platform);
    const {total, prices, tiers, products, legalScreening} = readMatchingRows(db, filter, page, pageSize, {market, platform}, facts, null, false, ruleVersion);
    const context = {market, platform, sourceMode: 'simulated', sourceVersion: 'kaggle-v' + sourceSnapshot.version,
      simulationVersion: metadata.version, ruleVersion: selectedLegal.version};
    const pricedCount = prices.reduce((sum, [, count]) => sum + count, 0);
    const purchaseSignalCount = tiers.reduce((sum, [, count]) => sum + count, 0);
    const status = total >= 10 ? 'simulation_lead' : total ? 'insufficient_sample' : 'no_match';
    const evidenceGaps = [
      {code: 'SYNTHETIC_MARKET_ASSIGNMENT', label: '国家与平台为仿真分配', detail: '商品来自同一份 Amazon 美国站历史母表，按固定版本拆分为四个演示市场；不代表当地真实上架、市场规模或平台覆盖。'},
      {code: 'SOURCE_VALUES_UNCHANGED', label: '价格与信号保留历史来源值', detail: '价格仍为 2023 年 9 月美国站美元展示价，评分、评价数和购买档位沿用来源值；不是所选国家或平台的实际价格与销量，未知值保持未知。'},
      ...historicalMarketEvidence,
    ];
    if (filter.mode === 'unsupported_chinese') {
      evidenceGaps.push({code: 'UNSUPPORTED_CHINESE', label: '中文词暂无映射', detail: '可用英文标题关键词，或试用男士平角内裤、咖啡马克杯、折叠露营椅。'});
    } else if (total === 0 && legalScreening.rawCount > 0) {
      evidenceGaps.push({code: 'LEGAL_SCREENING_NO_RETAINED', label: '匹配商品均被法规初筛排除或待核', detail: '分区内原始匹配仍存在；请查看排除原因或补充商品属性。当前无保留候选不代表没有市场需求。'});
    } else if (status === 'no_match') {
      evidenceGaps.push({code: 'NO_MATCH', label: '当前仿真分区无匹配', detail: '可更换关键词或分区；无匹配不代表目标国家或平台没有需求。'});
    } else if (status === 'insufficient_sample') {
      evidenceGaps.push({code: 'SMALL_SAMPLE', label: '当前分区匹配量偏少', detail: '匹配不足 10 款，仅作为演示线索；分区样本大小不能当作真实市场规模。'});
    }

    return {
      query, market, platform, currency: 'USD',
      entryScreening: marketEntryResponse({query, context, snapshot: sourceSnapshot, legalScreening, facts,
        unsupported: 'unsupported_simulated_market'}),
      snapshot: {
        month: '2023-09', version: 'kaggle-v' + sourceSnapshot.version,
        datasetName: 'Amazon Products Dataset 2023 (1.4M Products)', datasetUrl,
        rowCount: sourceSnapshot.row_count, categoryCount: sourceSnapshot.category_count,
      },
      simulation: {
        version: metadata.version, seed: metadata.seed, generatedAt: metadata.generatedAt,
        marketRowCount: partition.rowCount, marketCategoryCount: partition.categoryCount, markets: metadata.markets,
        syntheticFields: ['market', 'platform', 'simulationId'],
        source: {market: 'US', platform: 'amazon', month: '2023-09', currency: 'USD'},
      },
      match: {mode: filter.mode, terms: filter.terms, category: filter.category, count: total},
      metrics: {
        pricedCount, priceP25: percentile(prices, pricedCount, 0.25),
        priceMedian: percentile(prices, pricedCount, 0.5), priceP75: percentile(prices, pricedCount, 0.75),
        purchaseSignalCount, purchaseTiers: tiers.map(([value, count]) => ({value, count})),
      },
      products: products.map(product => ({...product, sourceAsin: product.asin,
        simulationId: `SIM-${market}-${platform}-${product.asin}`,
        selectionRef: selectionReference(product.asin, context, facts.get(product.asin))})),
      legalScreening, evidenceGaps, status, pagination: {page, pageSize, total},
    };
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw invalidSimulationDataset();
  } finally {
    db.close();
  }
}
