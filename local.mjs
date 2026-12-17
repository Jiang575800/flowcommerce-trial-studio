import {createListingAssets} from './server/listing-assets.mjs';
import {gzipSync} from 'node:zlib';
import {composeStudio as composeMonitor} from './frontend/monitor/compose-studio.mjs';
import {createCloudbaseGateway} from './server/cloudbase-gateway.mjs';
import {isCloud,originFor} from './server/creation/config.mjs';
import {service} from './server/creation/service.mjs';
import http from 'node:http';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {createStudioAssets} from './server/studio-assets.mjs';
import {createVideoHttpHandler} from './server/video-http.mjs';
import {createHash, webcrypto} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import {createSite} from './routes.js';
import {demoFetch} from './server/demo-api/http.mjs';
import {nativeFetch} from './server/demo-api/native-compat.mjs';
import {selectionRankingBuffer, selectionRankingErrorResponse, selectionRankingMethod} from './server/demo-api/selection-ranking-http.mjs';

const originalDigest = webcrypto.subtle.digest.bind(webcrypto.subtle);
webcrypto.subtle.digest = async function (algorithm, bytes) {
  if (algorithm === 'MD5') {
    const digest = createHash('md5').update(bytes).digest();
    return digest.buffer.slice(digest.byteOffset, digest.byteOffset + digest.byteLength);
  }
  return originalDigest(algorithm, bytes);
};

const studioAsset = createStudioAssets();
const cloud = isCloud(process.env);
const creation = service(process.env);
const serveVideo = createVideoHttpHandler();
const port = Number(process.env.PORT || (cloud ? 8080 : 44179));
const gateway = process.env.FC_RUNTIME === 'gateway';
const host = gateway ? '127.0.0.1' : process.env.FLOW_LISTEN_HOST || (cloud ? '0.0.0.0' : '127.0.0.1');
const localCreatorShop = !cloud && !gateway && ['127.0.0.1','localhost'].includes(host);
// The public workspace always opens with its catalogue. Historical market
// integration is an explicit loopback-only tool, never a cloud fallback.
const historical = localCreatorShop && process.argv.includes('--historical-market');
const catalogue = historical ? null : await (await import('./static-demo/respond.mjs')).createStaticDemoResponse();
const html = historical ? (await composeMonitor(await readFile(new URL('index.html', import.meta.url), 'utf8')))
  .replace('</body>', '<script type="module" src="/native-backend/client.mjs"></script></body>') : '';
const compressedEntry = historical ? gzipSync(html, {level: 3}) : null;
const listingAsset = historical ? createListingAssets() : null;
const site = createSite(html,{localCreatorShop});
const hostedCreatorSite = createSite('');

// 只有本机的选人接口需要这个配置。独立密钥文件可在服务运行时更新。
async function creatorEnv() {
  let key = process.env.SOCIALCRAWL_API_KEY?.trim();
  if (!key && localCreatorShop) {
    try {
      const config = await readFile(new URL('.env.socialcrawl',import.meta.url),'utf8');
      key = parseEnv(config).SOCIALCRAWL_API_KEY;
    } catch { /* 无本机配置时仍可使用公开名单。 */ }
  }
  return {SOCIALCRAWL_API_KEY:key};
}

function receiveBody(req, signal, limit) {
  return new Promise((resolve,reject)=>{
    const chunks=[];let length=0;
    const cleanup=()=>{req.removeListener('data',data);req.removeListener('end',end);req.removeListener('error',error);signal.removeEventListener('abort',abort);};
    const error=value=>{cleanup();reject(value);};
    const abort=()=>error(Object.assign(Error('请求已截止'),{status:400,code:'INVALID_RESEARCH_INPUT'}));
    const end=()=>{cleanup();resolve(chunks.length?Buffer.concat(chunks):undefined);};
    const data=chunk=>{
      length+=chunk.length;
      if(length>limit) {error(Object.assign(Error(`请求正文最多${limit}字节。`),{status:413,code:'REQUEST_TOO_LARGE'}));req.resume();return;}
      chunks.push(chunk);
    };
    req.on('data',data);req.once('end',end);req.once('error',error);signal.addEventListener('abort',abort,{once:true});
    if(signal.aborted) abort();
  });
}

const server = http.createServer(async (req, res) => {
  if (cloud && req.url==='/healthz' && ['GET','HEAD'].includes(req.method)) {
    res.writeHead(creation.readiness()?200:503,{'Cache-Control':'no-store'});
    res.end(creation.readiness()?'ready':'unavailable');
    return;
  }
  if ((cloud || gateway) && req.url?.startsWith('/api/video-generation/') && !['GET','HEAD'].includes(req.method)) {
    req.resume();
    res.writeHead(403, {'Content-Type':'application/json'});
    res.end(JSON.stringify({error:'请在工作台的创作与版本中操作。'}));
    return;
  }
  if (await serveVideo(req, res)) return;
  let requestPath;
  try {requestPath=new URL(req.url, 'http://127.0.0.1').pathname;}
  catch {res.writeHead(400, {'Content-Type':'application/json'});res.end(JSON.stringify({error:'请求路径无效。'}));return;}
  const native=['/api/collect','/api/model','/api/model/status'].includes(requestPath);
  const creators=['/api/creators/search','/api/creators/profiles','/api/creators/discover'].includes(requestPath);
  const research=native || creators || ['/api/selection/zhihu','/api/monitor/diagnose','/api/monitor/report','/api/monitor/amazon-inspect'].includes(requestPath) || requestPath.startsWith('/api/v1/research/') || requestPath.startsWith('/api/v1/compliance/');
  const rankingMethod=selectionRankingMethod(requestPath);
  const creating=requestPath.startsWith('/api/creation/v1/');
  const limitBody=creating || research || Boolean(rankingMethod);
  const bodyLimit=creating?18000000:requestPath==='/api/v1/compliance/screen'?1024*1024:65536;
  const controller=new AbortController();
  const deadline=limitBody?setTimeout(()=>controller.abort(),120000):null;
  req.once('aborted',()=>controller.abort());
  res.once('close',()=>{if(!res.writableEnded) controller.abort();});
  try {
    const skipBody=rankingMethod && (req.method!==rankingMethod || rankingMethod==='GET');
    if(skipBody) req.resume();
    else if(limitBody && Number(req.headers['content-length'])>bodyLimit) {
      req.resume();throw Object.assign(Error(`请求正文最多${bodyLimit}字节。`),{status:413,code:'REQUEST_TOO_LARGE'});
    }
    const bodyInput=skipBody?undefined:await receiveBody(req,controller.signal,limitBody?bodyLimit:Infinity);
    const boundPort = server.address().port;
    // The existing gateway rewrites the origin to the loopback address,
    // including when this container listens on all interfaces.
    const loopback = ['localhost', '127.0.0.1'].some(name => req.headers.host === name + ':' + boundPort);
    const requestHost = loopback ? req.headers.host : host + ':' + boundPort;
    const url = new URL(`http://${requestHost}${req.url}`);
    const proxyHttps = req.headers['x-forwarded-proto']?.split(',')[0].trim() === 'https';
    const hostedCreators = creators && (!localCreatorShop || proxyHttps);
    if (cloud && creating && !gateway && (proxyHttps || req.headers.origin?.startsWith('https://'))) {
      const site = originFor(process.env) || 'https://' + (req.headers.host || requestHost);
      url.host = new URL(site).host;
      url.protocol = 'https:';
      url.port = new URL(site).port;
    }
    if (hostedCreators) {
      // 托管服务在代理后接收 HTTP 请求，同源校验使用浏览器访问的主机与协议。
      url.port = '';
      url.host = req.headers.host || requestHost;
      if (proxyHttps) url.protocol = 'https:';
    }
    if (rankingMethod && historical && url.pathname === requestPath) {
      const started = performance.now();
      const result = await selectionRankingBuffer({url,method:req.method,origin:req.headers.origin,
        body:bodyInput,signal:controller.signal});
      const bytes = Buffer.from(JSON.stringify(result.body));
      res.writeHead(result.status,{...result.headers,'Content-Length':bytes.length,
        'Server-Timing':'selection;dur=' + (performance.now()-started).toFixed(3)});
      res.end(bytes);
      return;
    }
    const request = new Request(url, {
      method: req.method,
      headers: req.headers,
      body: bodyInput, signal:controller.signal,
    });
    if (compressedEntry && ['/', '/index.html'].includes(requestPath) && ['GET','HEAD'].includes(req.method)
        && /\bgzip\b(?!\s*;\s*q=0(?:\.0+)?(?:\s*,|$))/.test(req.headers['accept-encoding'] || '')) {
      res.writeHead(200, {'Content-Type':'text/html; charset=utf-8','X-Content-Type-Options':'nosniff',
        'Content-Length':compressedEntry.length,'Content-Encoding':'gzip','Vary':'Accept-Encoding','Cache-Control':'no-cache'});
      res.end(req.method==='HEAD' ? null : compressedEntry);
      return;
    }
    const asset = creating ? await creation.handle(request) :
      (await catalogue?.(request)) ?? (await listingAsset?.(request)) ?? await studioAsset(request);
    if(asset){
      res.writeHead(asset.status,Object.fromEntries(asset.headers));
      if(asset.body)await pipeline(Readable.fromWeb(asset.body),res);
      else res.end();
      return;
    }
    const response = hostedCreators
      ? await hostedCreatorSite.fetch(request,{SOCIALCRAWL_DEMO_API_KEY:process.env.SOCIALCRAWL_DEMO_API_KEY})
      : requestPath==='/api/creators/discover'
        ? await site.fetch(request,await creatorEnv())
        : (await nativeFetch(request, process.env)) ?? (await demoFetch(request)) ?? await site.fetch(request, process.env);
    const body = Buffer.from(await response.arrayBuffer());
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(body);
  } catch(error) {
    if(res.destroyed||res.headersSent){if(!res.writableEnded)res.destroy();return;}
    if(rankingMethod) {
      const transportError=error.status===400
        ? {status:400,code:'INVALID_INPUT',message:'接收评分请求正文时已截止。'} :error;
      const response=selectionRankingErrorResponse(transportError);
      res.writeHead(response.status,Object.fromEntries(response.headers));
      res.end(await response.text());
    } else if(research && error.status) {
      res.writeHead(error.status,{'Content-Type':'application/json','Cache-Control':'no-store'});
      res.end(JSON.stringify({code:error.code,message:error.message,field:'body',...(native?{error:error.message}:{})}));
    } else {res.writeHead(500);res.end('服务暂时无法完成请求。');}
  } finally {if(deadline) clearTimeout(deadline);}
});

let ingress;
server.listen(gateway ? 0 : port, host, () => {
  if (!gateway) return console.log(`http://${host}:${server.address().port}`);
  ingress = createCloudbaseGateway({
    internalPort: server.address().port, publicOrigin: originFor(process.env),
    business: true, readiness: creation.readiness
  });
  ingress.listen(port, '0.0.0.0', () => console.log('FlowCommerce started on port', port));
});

async function shutdown() {
  if (ingress) ingress.close();
  server.close();
  await creation.close();
}
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
