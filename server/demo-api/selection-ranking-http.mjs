import {randomUUID} from 'node:crypto';
import {check, RequestError} from './shared.mjs';

const routes = new Map([
  ['/api/v1/selection/score-metadata', ['GET', 'metadata', 'selectionScoreMetadata']],
  ['/api/v1/selection/rank', ['POST', 'rank', 'rankSelection']],
  ['/api/v1/selection/recommendations', ['POST', 'recommend', 'recommendSelection']],
  ['/api/v1/selection/scores/read', ['POST', 'read', 'readSelectionScores']],
  ['/api/v1/selection/scores', ['PUT', 'update', 'updateSelectionScores']],
]);
const bodyLimit = 64 * 1024;

export function selectionRankingMethod(pathname) {
  return routes.get(pathname)?.[0];
}

function json(body, status = 200, headers = {}) {
  return {body,status,headers:{'Content-Type':'application/json','Cache-Control':'no-store',
    'X-Content-Type-Options':'nosniff',...headers}};
}

function response({body,status,headers}) {
  return Response.json(body,{status,headers});
}

export function selectionRankingErrorResponse(error, requestId = randomUUID()) {
  return response(errorResult(error,requestId));
}

function errorResult(error,requestId) {
  const status = error?.status ?? error?.statusCode;
  const message = '选品评分服务暂时无法完成请求。';
  if (Number.isInteger(status) && status >= 400 && status <= 599) {
    return json({
      requestId,
      code: error.code ?? 'SELECTION_RANKING_UNAVAILABLE',
      message: status < 500 || error instanceof RequestError ? error.message : message,
      ...(error.field ? {field: error.field} : {}),
    }, status);
  }
  return json({requestId, code: 'SELECTION_RANKING_UNAVAILABLE', message}, 503);
}

function bodyTooLarge(size) {
  if (size > bodyLimit) throw new RequestError(413, 'REQUEST_TOO_LARGE', '请求正文最多 64 KiB。');
}

function decodeBody(bytes) {
  bodyTooLarge(bytes.length);
  try { return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)); }
  catch { throw new RequestError(400,'INVALID_INPUT','请求须为有效 JSON。'); }
}

async function readBody(request) {
  bodyTooLarge(Number(request.headers.get('Content-Length')));
  check(request.body, '请求须为有效 JSON。');
  check(!request.signal.aborted, '接收评分请求正文时已截止。');
  const reader = request.body.getReader();
  const cancel = () => { void reader.cancel().catch(() => {}); };
  request.signal.addEventListener('abort', cancel, {once: true});
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      bodyTooLarge(size);
      chunks.push(value);
    }
    check(!request.signal.aborted, '接收评分请求正文时已截止。');
    return decodeBody(Buffer.concat(chunks,size));
  } catch (error) {
    cancel();
    throw error;
  } finally {
    request.signal.removeEventListener('abort', cancel);
    reader.releaseLock();
  }
}

async function dispatch(url, requestMethod, origin, inputFor, operations) {
  const route = routes.get(url.pathname);
  if (!route) return null;
  const [method,operation,exportName] = route;
  const requestId = randomUUID();
  if (requestMethod !== method) {
    return json({requestId, code:'METHOD_NOT_ALLOWED', message:`请使用 ${method} 请求。`},405,{Allow:method});
  }
  try {
    check(url.searchParams.size === 0, '选品评分接口不接受查询参数。');
    if (origin != null && origin !== url.origin) {
      throw new RequestError(403, 'INVALID_ORIGIN', '请求来源须为本机同源页面。');
    }
    const input = method === 'GET' ? undefined : await inputFor();
    const run = operations ? operations[operation] : (await import('./selection-ranking.mjs'))[exportName];
    return json({...await run(input),requestId});
  } catch (error) {
    return errorResult(error,requestId);
  }
}

// local.mjs has already bounded and collected the Node HTTP body. Reuse it
// without converting it into a second stream and collecting a Response again.
export function selectionRankingBuffer({url,method,origin,body,signal}) {
  return dispatch(url,method,origin,() => {
    check(!signal.aborted,'接收评分请求正文时已截止。');
    check(body,'请求须为有效 JSON。');
    return decodeBody(body);
  });
}

export function createSelectionRankingFetch(operations) {
  return async function handleSelectionRanking(request) {
    const result = await dispatch(new URL(request.url),request.method,request.headers.get('Origin'),
      () => readBody(request),operations);
    return result && response(result);
  };
}

export const selectionRankingFetch = createSelectionRankingFetch();
