import {composeStudio as composeMonitor} from '../monitor/compose-studio.mjs';
import http from 'node:http';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {createStudioAssets} from '../../server/studio-assets.mjs';
const studioAsset=createStudioAssets();
import { readFile } from 'node:fs/promises';

const host = '127.0.0.1';
const port = Number(process.env.FLOW_FRONTEND_PORT ?? 43221);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('FLOW_FRONTEND_PORT 须为 1 至 65535 的整数。');
}
const backendPort = Number(process.env.FLOW_BACKEND_PORT ?? 43220);
if (!Number.isInteger(backendPort) || backendPort < 1 || backendPort > 65535) {
  throw new Error('FLOW_BACKEND_PORT must be a valid TCP port.');
}
const origin = `http://${host}:${port}`;
const backendOrigin = `http://${host}:${backendPort}`;
const assetDirectory = new URL('./', import.meta.url);

const html = (await composeMonitor(await readFile(new URL('../../index.html', assetDirectory), 'utf8')))
  .replace(/<script\b[^>]*src=["']\/native-backend\/client\.mjs["'][^>]*>[\s\S]*?<\/script>/gi, '')
  .replace('</head>', '<script>window.FlowConnectionReady=new Promise(resolve=>{window.__resolveFlowConnection=resolve});setTimeout(()=>window.__resolveFlowConnection(),15000);</script></head>')
  .replace('</body>', '<script type="module" src="/native-backend/client.mjs"></script></body>');
const map = JSON.parse(await readFile(new URL('./资源映射.json', import.meta.url), 'utf8'));
const assets = new Map([
  ['/', { body: Buffer.from(html), type: 'text/html; charset=utf-8' }],
]);
assets.set('/index.html', assets.get('/'));
for (const [route, file] of Object.entries(map)) {
  const body = await readFile(new URL(file, assetDirectory));
  assets.set('/native-backend/' + route, { body, type: 'text/javascript; charset=utf-8' });
}

const hopByHop = [
  'connection', 'keep-alive', 'proxy-connection', 'proxy-authenticate',
  'proxy-authorization', 'transfer-encoding', 'te', 'trailer', 'upgrade',
];
function relayHeaders(headers) {
  const result = { ...headers };
  const connectionHeaders = String(headers.connection ?? '').split(',').map(token => token.trim().toLowerCase());
  for (const name of [...hopByHop, ...connectionHeaders]) delete result[name];
  return result;
}
function sendError(response, status, code, message) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify({ code, message }));
}

http.createServer(async (request, response) => {
  if (request.headers.host !== `${host}:${port}` ||
      (request.headers.origin && request.headers.origin !== origin)) {
    return sendError(response, 403, 'INVALID_ORIGIN', '请从本机联调地址访问。');
  }
  if (!request.url?.startsWith('/') || request.url.startsWith('//')) {
    return sendError(response, 400, 'INVALID_PATH', '请求路径无效。');
  }
  const path = new URL(request.url, origin).pathname;
  const asset = assets.get(path);
  if (asset) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { Allow: 'GET, HEAD' });
      return response.end();
    }
    response.writeHead(200, {
      'Content-Type': asset.type,
      'Content-Length': asset.body.length,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-FlowCommerce-Version': '0.5.0',
    });
    return response.end(request.method === 'HEAD' ? undefined : asset.body);
  }

  if(request.method==='GET'||request.method==='HEAD') {
    try {
      const staticResponse=await studioAsset(new Request(new URL(request.url,origin),{method:request.method,headers:request.headers}));
      if(staticResponse){
        response.writeHead(staticResponse.status,Object.fromEntries(staticResponse.headers));
        if(staticResponse.body)await pipeline(Readable.fromWeb(staticResponse.body),response);
        else response.end();
        return;
      }
    }catch{
      if(response.headersSent||response.destroyed){response.destroy();return;}
      return sendError(response,500,'ASSET_READ_FAILED','未能读取演示素材。');
    }
  }
  const headers = relayHeaders(request.headers);
  headers.host = `${host}:${backendPort}`;
  if (request.headers.origin) headers.origin = backendOrigin;
  const upstream = http.request({
    hostname: host,
    port: backendPort,
    method: request.method,
    path: request.url,
    headers,
  }, result => {
    response.writeHead(result.statusCode, relayHeaders(result.headers));
    result.on('error', error => response.destroy(error));
    result.pipe(response);
  });
  upstream.on('error', () => {
    if (response.destroyed) return;
    if (response.headersSent) return response.destroy();
    sendError(response, 502, 'BACKEND_UNAVAILABLE', `联调后端暂未响应，请检查本机 ${backendPort} 端口。`);
  });
  request.on('aborted', () => upstream.destroy());
  response.on('close', () => {
    if (!response.writableEnded) upstream.destroy();
  });
  request.pipe(upstream);
}).listen(port, host, () => console.log(`${origin}/ → ${backendOrigin}`));
