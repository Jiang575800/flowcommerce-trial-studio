import {readFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {composeStaticDemo} from './compose.mjs';

const files = new Map([
  ['/static-demo/styles.css', ['styles.css', 'text/css']],
  ['/static-demo/app.mjs', ['app.mjs', 'text/javascript']],
  ['/static-demo/logic.mjs', ['logic.mjs', 'text/javascript']],
  ['/static-demo/retail-names-zh.json', ['retail-names-zh.json', 'application/json']],
  ['/static-demo/evidence.json', ['evidence.json', 'application/json']],
  ['/static-demo/supplier-quotes.json', ['supplier-quotes.json', 'application/json']],
  ['/成片与分镜/media-manifest.json', ['../成片与分镜/media-manifest.json', 'application/json']],
  ['/frontend/monitor/original-data.js', ['../frontend/monitor/original-data.js', 'text/javascript']],
  ['/frontend/monitor/monitor-data.mjs', ['../frontend/monitor/monitor-data.mjs', 'text/javascript']],
  ['/frontend/monitor/public-snapshot.json', ['../frontend/monitor/public-snapshot.json', 'application/json']],
]);

export async function createStaticDemoResponse() {
  const html = Buffer.from(await composeStaticDemo());
  const compressed = gzipSync(html);
  const headers = {'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-cache'};

  return async function respond(request) {
    if (!['GET', 'HEAD'].includes(request.method)) return null;
    const path = new URL(request.url).pathname;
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
    let entry;
    try {
      entry = files.get(decodeURIComponent(path).normalize('NFC'));
    } catch {
      return null;
    }
    if (!entry) return null;
    const [file, type] = entry;
    const contents = await readFile(new URL(file, import.meta.url));
    return new Response(isHead ? null : contents, {headers: {
      ...headers, 'Content-Type': type + '; charset=utf-8', 'Content-Length': String(contents.length),
    }});
  };
}
