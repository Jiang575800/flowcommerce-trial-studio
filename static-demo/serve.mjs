import http from 'node:http';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {createStudioAssets} from '../server/studio-assets.mjs';
import {createVideoHttpHandler} from '../server/video-http.mjs';
import {createStaticDemoResponse} from './respond.mjs';

const respond = await createStaticDemoResponse();
const studioAsset = createStudioAssets();
const serveVideo = createVideoHttpHandler();
const port = Number(process.argv[2] || 43233);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('请选择有效的本地端口。');

http.createServer(async (req, res) => {
  if (await serveVideo(req, res)) return;
  const lookup = req.url==='/api/selection/zhihu' && req.method==='POST';
  if (lookup && (Number(req.headers['content-length']) || req.headers['transfer-encoding'])) {
    req.resume();
    return res.writeHead(400).end();
  }
  if (!lookup && !['GET', 'HEAD'].includes(req.method)) return res.writeHead(405, {Allow: 'GET, HEAD'}).end();
  try {
    const hostname=req.headers.host==='localhost:'+port?'localhost':'127.0.0.1';
    const url = new URL(req.url, 'http://'+hostname+':'+port);
    const request = new Request(url, {method: req.method, headers: req.headers});
    const response = await respond(request) ?? await studioAsset(request);
    if (!response) return res.writeHead(404).end('未找到资源');
    res.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) await pipeline(Readable.fromWeb(response.body), res);
    else res.end();
  } catch (error) {
    if (!res.headersSent) res.writeHead(error.code === 'ENOENT' ? 404 : 500).end('资源暂不可用');
    else res.destroy();
  }
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}/`));
