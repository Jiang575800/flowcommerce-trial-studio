import {createHash} from 'node:crypto';
import {analyzeMarketEntry} from './market-entry.mjs';
import {selectionReference} from './market-product.mjs';

// 统一保留原始来源、全量法规属性摘要与引用，供HTTP及008研究上下文复用。
export function marketEntryResponse({analysis, query, context, snapshot, legalScreening, facts, unsupported = null}) {
  const result = unsupported ? analyzeMarketEntry([]) : (analysis ?? analyzeMarketEntry([]));
  const scope = Object.fromEntries(['rawCount', 'excludedCount', 'needsReviewCount', 'retainedCount']
    .map(key => [key, legalScreening[key]]));
  const normalizedFacts = [...facts].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
  const missingEvidence = [...result.missingEvidence, {
    code: 'FILTERED_CANDIDATE_SCOPE', label: '法规筛后候选集合',
    detail: '仅分析未命中当前所选规则的商品；不代表全面合规，也不是完整市场竞争分母，未据此计算市场份额。',
  }];
  if (unsupported) missingEvidence.unshift({code: unsupported.toUpperCase(), label: '不支持真实市场判断',
    detail: unsupported === 'unsupported_simulated_market'
      ? '所选国家平台是人为分区；未生成切入点推荐，也未补齐当地价格或需求。'
      : '请求含仿真法规补充属性；未使用该筛选结果生成真实市场切入点推荐。'});
  const source = {mode: 'historical', market: 'US', platform: 'amazon', month: '2023-09', currency: 'USD',
    version: `kaggle-v${snapshot.version}`, productsSha256: snapshot.products_sha256,
    categoriesSha256: snapshot.categories_sha256};
  const factsDigest = createHash('sha256').update(JSON.stringify(normalizedFacts)).digest('hex');
  const requestedMarket = {market: context.market, platform: context.platform, sourceMode: context.sourceMode};
  // 同一语义分组可以跨查询存在；可选方向引用还须绑定当次来源与完整筛选依据。
  const referenceDigest = createHash('sha256').update(JSON.stringify({source, query, requestedMarket,
    factsDigest, legalRuleVersion: context.ruleVersion, methodVersion: result.methodVersion})).digest('hex');
  return {...result,
    status: unsupported ?? (scope.rawCount === 0 ? 'no_match' : result.status),
    query, scope, missingEvidence,
    source,
    requestedMarket,
    legalRuleVersion: context.ruleVersion,
    factsDigest,
    directions: result.directions.map(direction => ({...direction,
      groupId: direction.id, id: `${direction.id}-${referenceDigest}`,
      representatives: direction.representatives.map(product => ({...product,
        selectionRef: selectionReference(product.asin, context, facts.get(product.asin))})),
    })),
  };
}
