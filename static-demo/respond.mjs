import {createListingAssets} from '../server/listing-assets.mjs';
import {readFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {composeStaticDemo} from './compose.mjs';
import {displayCatalog, displayEvidence, displayStudio} from './display-data.mjs';
import {createFeedbackSearch} from '../server/feedback-search.mjs';

const files = new Map([
  ['/static-demo/styles.css', ['styles.css', 'text/css']],
  ['/static-demo/app.mjs', ['app.mjs', 'text/javascript']],
  ['/static-demo/feedback.mjs', ['feedback.mjs', 'text/javascript']],
  ['/static-demo/logic.mjs', ['logic.mjs', 'text/javascript']],
  ['/static-demo/quick-cost.mjs', ['quick-cost.mjs', 'text/javascript']],
  ['/static-demo/freight-lanes.mjs', ['freight-lanes.mjs', 'text/javascript']],
  ['/static-demo/freight-comparison.mjs', ['freight-comparison.mjs', 'text/javascript']],
  ['/static-demo/logistics.mjs', ['logistics.mjs', 'text/javascript']],
  ['/static-demo/logistics-math.mjs', ['logistics-math.mjs', 'text/javascript']],
  ['/static-demo/competitor-pricing.mjs', ['competitor-pricing.mjs', 'text/javascript']],
  ['/static-demo/retail-names-zh.json', ['retail-names-zh.json', 'application/json']],
  ['/static-demo/evidence.json', ['evidence.json', 'application/json', displayEvidence]],
  ['/static-demo/supplier-quotes.json', ['supplier-quotes.json', 'application/json']],
  ['/static-demo/supplier-price-examples.json', ['supplier-price-examples.json', 'application/json']],
  ['/studio/catalog.js', ['../studio/catalog.js', 'text/javascript', displayCatalog]],
  ['/成片与分镜/media-manifest.json', ['../成片与分镜/media-manifest.json', 'application/json']],
  ['/frontend/monitor/original-data.js', ['../frontend/monitor/original-data.js', 'text/javascript']],
  ['/frontend/monitor/monitor-data.mjs', ['../frontend/monitor/monitor-data.mjs', 'text/javascript']],
  ['/frontend/monitor/public-snapshot.json', ['../frontend/monitor/public-snapshot.json', 'application/json']],
]);

const historyRoutes = new Set([
  '/api/collect',
  '/api/v1/research/us-market',
  '/api/v1/research/simulated-market',
  '/api/v1/research/product-plan',
  '/api/v1/compliance/import-bans/screen',
  '/api/v1/selection/score-metadata',
  '/api/v1/selection/rank',
  '/api/v1/selection/recommendations',
  '/api/v1/selection/scores/read',
  '/api/v1/selection/scores',
]);

function readDisplayAsset(file, transform) {
  return readFile(new URL(file, import.meta.url)).then(raw => {
    const contents = Buffer.from(transform(raw.toString('utf8')));
    return {contents, compressed:gzipSync(contents)};
  });
}

export async function createStaticDemoResponse(options) {
  const listing = createListingAssets(displayStudio);
  const html = Buffer.from(await composeStaticDemo());
  const compressed = gzipSync(html);
  const headers = {'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-cache'};
  const projections = new Map();
  const {products}=JSON.parse(await readFile(new URL('./evidence.json',import.meta.url),'utf8'));
  const feedbackSearch = createFeedbackSearch(products,options);

  return async function respond(request) {
    const path = new URL(request.url).pathname;
    if (path === '/api/selection/zhihu') return feedbackSearch(request);
    const route = path.replace(/\/+$/, '');
    if (historyRoutes.has(route) || /^\/api\/v1\/research\/contexts(?:\/|$)/.test(route)) {
      return Response.json({
        code:'PRESENTATION_HISTORY_DISABLED',
        message:'展示版使用样品资料，历史市场分析请从联调入口访问。',
      }, {status:410, headers});
    }
    if (!['GET', 'HEAD'].includes(request.method)) return null;
    if (['/static-demo', '/static-demo/', '/static-demo/index.html'].includes(path)) {
      return new Response(null, {status: 302, headers: {...headers, Location: '/'}});
    }
    const isHead = request.method === 'HEAD';
    if (path === '/' || path === '/index.html') {
      const useGzip = /(?:^|,|\s)gzip\b(?!\s*;q=0(?:\.0+)?(?:,|$))/.test(request.headers.get('accept-encoding') || '');
      const contents = useGzip ? compressed : html;
      return new Response(isHead ? null : contents, {headers: {
        ...headers, 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': String(contents.length),
        Vary: 'Accept-Encoding', ...(useGzip ? {'Content-Encoding': 'gzip'} : {}),
      }});
    }
    const listingResponse = await listing(request);
    if (listingResponse) return listingResponse;
    let entry;
    try {
      entry = files.get(decodeURIComponent(path).normalize('NFC'));
    } catch {
      return null;
    }
    if (!entry) return null;
    const [file, type, transform] = entry;
    if (transform && !projections.has(file)) {
      projections.set(file, readDisplayAsset(file, transform).catch(error => {
        projections.delete(file);
        throw error;
      }));
    }
    const projection = transform ? await projections.get(file) : null;
    const useGzip = projection && /(?:^|,|\s)gzip\b(?!\s*;q=0(?:\.0+)?(?:,|$))/.test(request.headers.get('accept-encoding') || '');
    const contents = projection
      ? (useGzip ? projection.compressed : projection.contents)
      : await readFile(new URL(file, import.meta.url));
    return new Response(isHead ? null : contents, {headers: {
      ...headers, 'Content-Type': type + '; charset=utf-8', 'Content-Length': String(contents.length),
      ...(projection ? {Vary:'Accept-Encoding'} : {}), ...(useGzip ? {'Content-Encoding':'gzip'} : {}),
    }});
  };
}
