import {hasText, record, RequestError} from './shared.mjs';
import {legalResearchMode} from './legal-runtime.mjs';

const routes = new Map([
  ['/api/health', 'GET'],
  ['/api/collect', 'POST'],
  ['/api/public-sample', 'GET'],
  ['/api/model', 'POST'],
  ['/api/model/status', 'POST'],
]);
const bodyLimit = 65536;
const json = (body, status = 200, headers = {}) => Response.json(body, {
  status, headers: {'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers},
});
const failure = (status, code, message, headers) => json({code, error: message, message}, status, headers);
const invalid = message => { throw new RequestError(400, 'INVALID_INPUT', message); };

async function readBody(request) {
  if (Number(request.headers.get('Content-Length')) > bodyLimit) {
    throw new RequestError(413, 'REQUEST_TOO_LARGE', '请求正文最多 64 KiB。');
  }
  const reader = request.body?.getReader();
  const chunks = [];
  let length = 0;
  try {
    if (reader) {
      for (;;) {
        const {done, value} = await reader.read();
        if (done) break;
        length += value.byteLength;
        if (length > bodyLimit) {
          await reader.cancel();
          throw new RequestError(413, 'REQUEST_TOO_LARGE', '请求正文最多 64 KiB。');
        }
        chunks.push(value);
      }
    }
  } finally { reader?.releaseLock(); }
  let input;
  try { input = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { invalid('请求须为有效 JSON。'); }
  if (!record(input)) invalid('请求正文须为 JSON 对象。');
  return input;
}

function capabilities(env) {
  return {
    // 仅说明配置存在；有效授权必须由用户主动查询验证。
    suppliers: {configured: hasText(env.ALI_1688_AK)},
    // 原生采集表单还包含多个在线来源，历史母表检索不能代表它们已配置。
    collect: {configured: false, reason: '尚未配置原生在线采集；仅提供显式 search 的历史母表查询。'},
    publicSample: {configured: false},
    model: {configured: false, imageInput: false, kinds: []},
    legal: {
      onlineResearchEnabled: legalResearchMode(env) === 'live',
      defaultScreeningMode: 'offline',
      offlineMarkets: ['US', 'JP'],
    },
  };
}

async function historicalSearch(input) {
  if (input.method !== 'search') {
    throw new RequestError(400, 'UNSUPPORTED_COLLECTION_METHOD', '此接口只支持 search 历史母表查询；未接入所选在线来源。');
  }
  if (Object.keys(input).some(key => !['method', 'query'].includes(key))) invalid('历史检索只接受 method 与 query。');
  if (!hasText(input.query) || [...input.query.trim()].length > 120) invalid('请输入 1 至 120 个字符的商品词。');
  const {resolveSearchQuery, searchUsMarket} = await import('./us-market.mjs');
  const result = await searchUsMarket({query: input.query}, resolveSearchQuery);
  const source = `${result.snapshot.month} Amazon 美国站历史母表 · ${result.snapshot.datasetName}`;
  const sourceMonth = result.snapshot.month;
  return {
    status: result.status, query: result.query, source, sourceMode: 'historical', sourceMonth,
    sourceDetails: {...result.snapshot, market: 'US', platform: 'amazon', currency: 'USD', datePrecision: 'month'},
    // 母表没有具体采集日，也未核验同规格。不得伪造日期或导入成当前日观察。
    importable: false,
    rows: result.products.map(product => ({
      id: product.asin, asin: product.asin, name: product.title, platform: 'Amazon',
      price: product.price, currency: 'USD', market: 'US', url: product.url,
      source, sourceMode: 'historical', sourceDate: null, sourceMonth,
      sourceDatePrecision: 'month', comparable: false, selectionRef: product.selectionRef,
    })),
    pagination: result.pagination,
    limitations: ['仅有来源月份，缺少具体采集日和同规格核验，不可导入为日粒度可比观察。', ...result.evidenceGaps.map(item => item.detail)],
  };
}

export async function nativeFetch(request, env = process.env) {
  const url = new URL(request.url);
  const method = routes.get(url.pathname);
  if (!method) return null;
  if (request.method !== method) {
    return failure(405, 'METHOD_NOT_ALLOWED', `请使用 ${method} 请求。`, {Allow: method});
  }
  try {
    if (url.searchParams.size) invalid('此接口不接受查询参数。');
    let input;
    if (method === 'POST') {
      const origin = request.headers.get('Origin');
      if (origin && origin !== url.origin) throw new RequestError(403, 'INVALID_ORIGIN', '请求须来自本机同源页面。');
      input = await readBody(request);
    }
    if (url.pathname === '/api/health') {
      const sourcingMode = env.FLOW_NATIVE_SOURCING_MODE;
      const communityMode = env.FLOW_NATIVE_COMMUNITY_MODE;
      return json({status: 'ready', capabilities: capabilities(env), nativeWorkflow: {
        sourcingMode: ['simulation', 'live'].includes(sourcingMode) ? sourcingMode : 'live',
        communityMode: ['simulation', 'recorded', 'live'].includes(communityMode) ? communityMode : 'live',
      }});
    }
    if (url.pathname === '/api/collect') return json(await historicalSearch(input));
    return failure(503, 'CAPABILITY_NOT_CONFIGURED', url.pathname === '/api/public-sample'
      ? '尚未配置原生固定公开样本服务。'
      : '尚未接入原生模型服务，无法生成或查询模型任务。');
  } catch (error) {
    if (error instanceof RequestError) return failure(error.status, error.code, error.message);
    return failure(503, 'NATIVE_SERVICE_UNAVAILABLE', '本机兼容服务暂时无法完成请求。');
  }
}
