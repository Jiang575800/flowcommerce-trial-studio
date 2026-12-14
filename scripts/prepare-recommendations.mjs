// demo:setup only prepares the files it installs. Explicit demo:index may
// target another configured dataset using the normal store environment.
if (process.argv.includes('--local')) {
  for (const name of ['US_MARKET_HISTORICAL_DB_PATH','US_MARKET_DB_PATH','SIMULATED_MARKET_DB_PATH','SELECTION_SCORES_DB_PATH']) {
    delete process.env[name];
  }
  process.env.FLOW_MARKET_DATA_SCOPE = 'complete';
}
const {prepareRecommendationIndex} = await import('../server/demo-api/selection-ranking.mjs');
const started = performance.now();
const result = prepareRecommendationIndex();
console.log(result
  ? `美国 Amazon 推荐索引 · ${result.count} 款 · 修订 ${result.revision} · ${result.bytes} B · ${Math.round(performance.now()-started)} ms`
  : '当前数据库不适用预计算，推荐将直接查询数据库。');
