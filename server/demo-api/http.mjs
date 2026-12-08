import {randomUUID} from 'node:crypto';
import {existsSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {dbPath, defaultVersion, getDataset, getProduct, openDb, preset} from './db.mjs';
import {estimateCosts} from './cost.mjs';
import {checkMonitoring} from './monitoring.mjs';
import {planPromotion} from './promotion.mjs';
import {evaluateSelection} from './selection.mjs';
import {selectionRankingFetch, selectionRankingMethod} from './selection-ranking-http.mjs';
import {resolveSearchQuery, searchUsMarket} from './us-market.mjs';
import {searchSimulatedMarket} from './simulated-market.mjs';
import {check, evidenceFor, hasText, record, RequestError} from './shared.mjs';

const root = new URL('../../', import.meta.url);
const resources = new Map([
  ['/native-backend/client.mjs', ['frontend/native-backend.mjs', 'text/javascript; charset=utf-8']],
  ...['native-backend', 'connection-ui', 'backend-adapters', 'api-client', 'audit-status'].map(name =>
    [`/native-backend/v0.5.0/${name}.mjs`, [`frontend/v0.5.0/${name}.mjs`, 'text/javascript; charset=utf-8']]),
  ['/simulation', ['frontend/synthetic-research.html', 'text/html; charset=utf-8']],
  ['/simulation/', ['frontend/synthetic-research.html', 'text/html; charset=utf-8']],
  ['/simulation/client.mjs', ['frontend/synthetic-research.mjs', 'text/javascript; charset=utf-8']],
  ['/simulation/style.css', ['frontend/synthetic-research.css', 'text/css; charset=utf-8']],
  ['/demo-api/client.mjs', ['frontend/demo-api.mjs', 'text/javascript; charset=utf-8']],
  ['/demo-api/selection-preferences.mjs', ['frontend/selection-preferences.mjs', 'text/javascript; charset=utf-8']],
  ['/demo-api/media/shirt.jpg', ['归档/早期独立原型/images/shirt.jpg', 'image/jpeg']],
  ['/demo-api/media/format-reference.mp4', ['frontend/demo-media/format-reference.mp4', 'video/mp4']],
]);
const metadataPath = '/api/v1/catalog/metadata';
const usMarketPath = '/api/v1/research/us-market';
const simulatedMarketPath = '/api/v1/research/simulated-market';
const simulationPath = '/api/v1/research/simulation';
const legalScreenPath = '/api/v1/compliance/screen';
const productPlanPath = '/api/v1/research/product-plan';
const postRoutes = new Map([
  ['/api/v1/selection/evaluate', (input, dataset, db) => evaluateSelection(input, dataset, db)],
  ['/api/v1/promotion/plan', (input, dataset, db, load) => planPromotion(input, load(input.productId))],
  ['/api/v1/monitoring/check', (input, dataset, db, load) => checkMonitoring(input, dataset, load(input.productId))],
  ['/api/v1/cost/estimate', (input, dataset, db, load) => estimateCosts(input, dataset, load)],
]);

const json = (body, status = 200, headers = {}) => Response.json(body, {
  status, headers: {'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers},
});

function notFound(code, message) {
  return new RequestError(404, code, message);
}

function metadata(db, dataset, version, versions) {
  const categories = dataset.categories;
  const tees = ['mens-tees'];
  return {
    defaultDatasetVersion: versions.includes(defaultVersion) ? defaultVersion : versions[0],
    datasetVersions: versions,
    productCount: db.prepare('SELECT count(*) AS total FROM products WHERE version = ?').get(version).total,
    categories,
    coverage: [
      {market: 'SG', platform: 'amazon', categoryIds: categories.map(({id}) => id), capabilities: ['selection', 'promotion', 'monitoring', 'cost'], status: 'covered'},
      {market: 'US', platform: 'amazon', categoryIds: tees, capabilities: ['monitoring'], status: 'covered'},
      {market: 'GB', platform: 'amazon', categoryIds: tees, capabilities: ['monitoring'], status: 'partial'},
    ],
    defaultWeightPresetId: preset.id, weightPresets: [preset], missing: [],
    sources: dataset.sources.filter(({id}) => id === 'src-catalog'),
  };
}

async function serveResource(request, [path, type]) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, {status: 405, headers: {Allow: 'GET, HEAD'}});
  }
  try {
    const data = await readFile(new URL(path, root));
    const headers = {
      'Content-Type': type, 'X-Content-Type-Options': 'nosniff',
      'Content-Length': String(data.byteLength), 'Cache-Control': 'no-store',
    };
    if (type === 'video/mp4') {
      headers['Accept-Ranges'] = 'bytes';
      const rawRange = request.headers.get('Range');
      if (request.method === 'GET' && rawRange) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(rawRange);
        const size = data.byteLength;
        const start = match?.[1] ? Number(match[1]) : Math.max(0, size - Number(match?.[2]));
        const end = match?.[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
        if (!match || !Number.isSafeInteger(start) || start > end) {
          return new Response(null, {status: 416, headers: {'Content-Range': 'bytes */' + size}});
        }
        headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
        headers['Content-Length'] = String(end - start + 1);
        return new Response(data.subarray(start, end + 1), {status: 206, headers});
      }
    }
    return new Response(request.method === 'GET' ? data : null, {headers});
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return new Response('缺少本地展示素材。', {status: 404});
  }
}

export async function demoFetch(request, {translateQuery} = {}) {
  const url = new URL(request.url);
  const {pathname} = url;
  if (pathname.startsWith('/api/v1/compliance/')) {
    const {legalFetch} = await import('./legal-http.mjs');
    return legalFetch(request);
  }
  if (pathname === '/api/v1/research/contexts' || pathname.startsWith('/api/v1/research/contexts/')) {
    const {researchFetch} = await import('./research-http.mjs');
    return researchFetch(request);
  }
  if (selectionRankingMethod(pathname)) return selectionRankingFetch(request);
  if (resources.has(pathname)) return serveResource(request, resources.get(pathname));
  if (!pathname.startsWith('/api/v1/')) return null;

  const requestId = randomUUID();
  const readMetadata = pathname === metadataPath;
  const researchUsMarket = pathname === usMarketPath;
  const researchSimulatedMarket = pathname === simulatedMarketPath;
  const researchSimulation = pathname === simulationPath;
  const legalScreen = pathname === legalScreenPath;
  const productPlan = pathname === productPlanPath;
  const handler = postRoutes.get(pathname);
  const method = readMetadata ? 'GET' : 'POST';
  let db, version;
  try {
    if (!readMetadata && !researchUsMarket && !researchSimulatedMarket && !researchSimulation && !legalScreen && !productPlan && !handler) throw notFound('ENDPOINT_NOT_FOUND', '未找到演示接口。');
    if (request.method !== method) {
      return json({requestId, code: 'METHOD_NOT_ALLOWED', message: `请使用 ${method} 请求。`}, 405, {Allow: method});
    }
    let input;
    if (readMetadata) {
      version = url.searchParams.get('datasetVersion') ?? undefined;
      check(version === undefined || hasText(version), '数据版本须为非空字符串。');
    } else {
      const origin = request.headers.get('Origin');
      if (origin && origin !== url.origin) throw new RequestError(403, 'INVALID_ORIGIN', '请求来源须为本机同源页面。');
      try { input = await request.json(); } catch { check(false, '请求须为有效 JSON。'); }
      if (legalScreen) {
        const {screenLegal} = await import('./legal-screening.mjs');
        return json({requestId, ...screenLegal(input)});
      }
      if (productPlan) {
        check(record(input) && Object.keys(input).every(key => ['selectionRef', 'productFacts', 'options'].includes(key)), '请提供选品引用、可选商品属性与方案参数，不接受客户端价格或放行结果。');
        const {selectionRef, productFacts, options = {}} = input;
        check(record(selectionRef), '请使用市场初筛返回的 selectionRef。');
        check(Object.keys(selectionRef).every(key => ['sourceAsin', 'market', 'platform', 'sourceMode', 'sourceVersion', 'simulationVersion', 'ruleVersion', 'factsDigest'].includes(key)), '选品引用包含未支持的字段；补充商品属性须单独传入 productFacts。');
        for (const key of ['sourceAsin', 'market', 'platform', 'sourceMode', 'sourceVersion', 'ruleVersion', 'factsDigest']) {
          check(hasText(selectionRef[key]), `选品引用缺少 ${key}，请重新执行市场初筛。`);
        }
        if (selectionRef.sourceMode === 'simulated') check(hasText(selectionRef.simulationVersion), '仿真选品引用缺少分区版本。');
        const {loadMarketProduct} = await import('./market-product.mjs');
        const {evaluateProductPlan} = await import('./product-plan.mjs');
        const context = loadMarketProduct({...selectionRef, ...(productFacts === undefined ? {} : {productFacts})});
        try {
          return json({requestId, ...evaluateProductPlan(context, options)});
        } catch (error) {
          if (error.statusCode === 400 && error.code === 'INVALID_PRODUCT_PLAN_INPUT') {
            throw new RequestError(400, 'INVALID_INPUT', error.message);
          }
          throw error;
        }
      }
      if (researchSimulation) {
        const {evaluateSyntheticResearch} = await import('./synthetic-research.mjs');
        try {
          return json({requestId, ...evaluateSyntheticResearch(input)});
        } catch (error) {
          if (error.status === 400 && error.code === 'INVALID_INPUT') {
            throw new RequestError(400, 'INVALID_INPUT', error.message);
          }
          throw error;
        }
      }
      if (researchUsMarket || researchSimulatedMarket) {
        const search = researchUsMarket ? searchUsMarket : searchSimulatedMarket;
        const result = await search(input, query => resolveSearchQuery(query, translateQuery));
        return json({requestId, ...result});
      }
      check(record(input) && hasText(input.datasetVersion), '请提供数据版本。');
      version = input.datasetVersion;
      check(typeof input.market === 'string' && /^[A-Z]{2}$/.test(input.market), '市场须为大写两位站点代码。');
      check(hasText(input.platform), '请提供平台。');
    }

    if (!existsSync(dbPath)) throw notFound('DATASET_NOT_FOUND', '本机没有演示数据，请先运行 npm run demo:seed。');
    db = openDb();
    const versions = db.prepare('SELECT version FROM datasets ORDER BY version').all().map((row) => row.version);
    version ??= versions.includes(defaultVersion) ? defaultVersion : versions[0];
    const dataset = version ? getDataset(db, version) : undefined;
    if (!dataset) throw notFound('DATASET_NOT_FOUND', '本机未载入指定数据版本。');
    const common = {requestId, datasetVersion: version};
    if (readMetadata) return json({...common, ...metadata(db, dataset, version, versions)});

    const context = {...common, market: input.market, platform: input.platform};
    const load = (productId) => {
      check(hasText(productId), '请提供商品 ID。');
      const product = getProduct(db, version, productId);
      if (!product) throw notFound('PRODUCT_NOT_FOUND', '当前版本没有该商品 ID。');
      return product;
    };
    check(input.platform === 'amazon', '所选平台没有可用演示数据。');
    if (pathname === '/api/v1/cost/estimate') check(input.market === 'SG', '核价演示覆盖新加坡站。');
    const result = handler(input, dataset, db, load);
    return json({...context, ...result, sources: evidenceFor(dataset, result)});
  } catch (error) {
    if (!(error instanceof RequestError)) console.error(error);
    return json({
      requestId, datasetVersion: version,
      code: error instanceof RequestError ? error.code : 'INTERNAL_ERROR',
      message: error instanceof RequestError ? error.message : '演示服务暂时无法完成请求。',
    }, error instanceof RequestError ? error.status : 500);
  } finally {
    db?.close();
  }
}
