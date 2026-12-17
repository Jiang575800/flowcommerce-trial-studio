import http from 'node:http';
import {pipeline} from 'node:stream';

const researchPath = /^\/api\/(?:selection\/zhihu|monitor\/amazon-inspect|suppliers|v1\/research\/contexts\/[^/]+\/(?:community|suppliers)|v1\/compliance\/(?:research|import-bans\/screen))\/?$/;
const hopHeaders = ['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer', 'transfer-encoding', 'upgrade'];

function relayHeaders(headers) {
  const result = {...headers};
  const nominated = String(headers.connection ?? '').toLowerCase().split(',').map(value => value.trim());
  for (const name of [...hopHeaders, ...nominated]) delete result[name];
  return result;
}

function error(res, status, code, message, headers = {}) {
  if (res.headersSent) return res.destroy();
  res.writeHead(status, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers});
  res.end(JSON.stringify({code, message}));
}

export function createCloudbaseGateway({internalPort, publicOrigin, researchLimit = 12, readiness, business = false}) {
  const frontendHost = '127.0.0.1:' + internalPort;
  const interval = 60_000;
  let windowStart = Date.now();
  let requests = 0;

  return http.createServer((req, res) => {
    if (req.url === '/healthz' && ['GET', 'HEAD'].includes(req.method)) {
      const ok = readiness ? readiness() : true;
      res.writeHead(ok ? 200 : 503, {'Content-Type': 'text/plain', 'Cache-Control': 'no-store'});
      res.end(req.method === 'HEAD' ? undefined : ok ? 'ready' : 'unavailable');
      return;
    }
    if (!req.url?.startsWith('/') || req.url.startsWith('//')) {
      req.resume();
      return error(res, 400, 'INVALID_PATH', '请求路径无效。');
    }
    const origin = req.headers.origin;
    if (origin && origin !== (publicOrigin || 'https://' + req.headers.host)) {
      req.resume();
      return error(res, 403, 'INVALID_ORIGIN', '请求来源与演示站点不一致。');
    }
    const path = new URL(req.url, 'http://127.0.0.1').pathname.replace(/\/{2,}/g, '/');
    if (business && path.startsWith('/api/creation/') && !['GET', 'HEAD'].includes(req.method)
        && (!publicOrigin || origin !== publicOrigin)) {
      req.resume();
      return error(res, 403, 'INVALID_ORIGIN', '请从已配置的工作台操作。');
    }
    const creators = path.startsWith('/api/creators/');
    if (creators && (!origin?.startsWith('https://') || !URL.canParse(origin))) {
      req.resume();
      return error(res, 403, 'INVALID_ORIGIN', '请从当前站点发起达人请求。');
    }
    if (req.method === 'POST' && (researchPath.test(path) || path === '/api/creators/discover')) {
      const now = Date.now();
      if (now >= windowStart + interval) {
        windowStart = now;
        requests = 0;
      }
      if (requests >= researchLimit) {
        req.resume();
        return error(res, 429, 'DEMO_RATE_LIMIT', '实时研究请求较多，请稍后重试。', {
          'Retry-After': String(Math.ceil((windowStart + interval - now) / 1000)),
        });
      }
      requests++;
    }
    const headers = {...relayHeaders(req.headers), host: frontendHost};
    delete headers.authorization;
    if (!business || !path.startsWith('/api/creation/v1/')) delete headers['x-fc-assertion'];
    for (const key of Object.keys(headers)) if (key.startsWith('x-forwarded-') || key === 'forwarded') delete headers[key];
    // Video validates against its configured public URL. The gateway already
    // rejected foreign origins above, so preserve the browser origin here.
    if (creators) {
      // 转给本机端口时保留已校验的公网来源，避免变成本机直连请求。
      headers.origin = origin;
      headers.host = new URL(origin).host;
      headers['x-forwarded-proto'] = 'https';
    } else if (origin && !path.startsWith('/api/video-generation/')) {
      headers.origin = 'http://' + frontendHost;
    }
    const upstream = http.request({
      hostname: '127.0.0.1', port: internalPort, method: req.method, path: req.url, headers,
    }, reply => {
      res.writeHead(reply.statusCode, relayHeaders(reply.headers));
      pipeline(reply, res, () => {});
    });
    const deadline = setTimeout(() => {
      error(res, 504, 'DEMO_REQUEST_TIMEOUT', '请求超过演示站点等待时间，可回读当前研究进度。');
      upstream.destroy();
    }, 55_000);
    upstream.on('error', () => {
      if (!res.writableEnded) error(res, 502, 'DEMO_UPSTREAM_UNAVAILABLE', '演示服务暂时不可用。');
    });
    res.once('close', () => {
      clearTimeout(deadline);
      if (!res.writableEnded) upstream.destroy();
    });
    req.on('aborted', () => upstream.destroy());
    req.pipe(upstream);
  });
}
