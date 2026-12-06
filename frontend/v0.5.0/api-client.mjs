// Same-origin transport. No credentials or business database outside Operations.
export class ApiError extends Error {
  constructor(message, fields = {}) { super(message); this.name = 'ApiError'; Object.assign(this, fields); }
}
const object = x => x && typeof x === 'object' && !Array.isArray(x);
function requireShape(ok, path) {
  if (!ok) throw new ApiError('接口回應結構不符合契約：' + path, {code:'INVALID_RESPONSE', path});
}
export function parseResponse(path, value) {
  requireShape(object(value), path);
  if (path === '/api/health') requireShape(object(value.capabilities), path);
  else if (path.startsWith('/api/v1/catalog/metadata')) requireShape(Array.isArray(value.datasetVersions) && Array.isArray(value.coverage), path);
  else if (/research\/(us-market|simulated-market)$/.test(path)) requireShape(Array.isArray(value.products) && object(value.snapshot), path);
  else if (/selection\/evaluate$/.test(path)) requireShape(Array.isArray(value.items) && Number.isInteger(value.total) && object(value.scoring), path);
  else if (/monitoring\/check$/.test(path)) requireShape(Array.isArray(value.metricComparisons) && Array.isArray(value.activityObservations) && Array.isArray(value.listingDiffs), path);
  else if (/\/contexts$/.test(path)) requireShape(typeof value.contextId === 'string' && typeof value.status === 'string', path);
  else if (/\/contexts\/[^/?]+$/.test(path)) requireShape(object(value.context) && object(value.workflow), path);
  else if (/\/community$/.test(path)) requireShape(typeof value.status === 'string', path);
  else if (/\/suppliers$/.test(path)) requireShape(typeof value.status === 'string' && Array.isArray(value.candidates), path);
  else if (/\/supplier-selection$/.test(path)) requireShape(typeof value.status === 'string' && ('selection' in value), path);
  else if (/\/plan$/.test(path) && path.includes('/contexts/')) requireShape(typeof value.status === 'string' && object(value.handoff), path);
  else if (/\/cost\/estimate$/.test(path)) requireShape(Array.isArray(value.items) && ('missing' in value), path);
  else if (/\/promotion\/plan$/.test(path)) requireShape(object(value.product) && typeof value.dataStatus === 'string', path);
  return value; // Preserve top-level status, missing, requestId, versions and evidence.
}
export function createApiClient({fetcher=globalThis.fetch, uuid=()=>crypto.randomUUID(), journal, onTrace, timeout=120000}={}) {
  const active = new Map(), keys = new Map();
  async function run(path, body, signal) {
    if (!path.startsWith('/api/') || path.startsWith('//')) throw new ApiError('只允許同源 API。',{code:'INVALID_API_PATH'});
    const signature = path + '|' + JSON.stringify(body), write = body !== undefined;
    let key;
    if (write) {
      key = keys.get(signature) || await journal?.get(signature) || uuid();
      keys.set(signature, key); await journal?.set(signature, key);
    }
    let response;
    try {
      response = await fetcher(path,{method:write?'POST':'GET',headers:write?{'Content-Type':'application/json','Idempotency-Key':key}:{},
        body:write?JSON.stringify(body):undefined,signal:signal?AbortSignal.any([signal,AbortSignal.timeout(timeout)]):AbortSignal.timeout(timeout)});
    } catch (cause) {
      throw new ApiError(cause.name==='AbortError'?'請求已取消；原資料保留。':'連線失敗或逾時；重試會沿用本次請求鍵。',
        {code:cause.name==='AbortError'?'ABORTED':'NETWORK_ERROR',cause,path,idempotencyKey:key});
    }
    const raw = await response.text(); let value;
    try { value = JSON.parse(raw); } catch {
      throw new ApiError(`服務回傳非 JSON（HTTP ${response.status}）；請檢查接口與服務紀錄。`,{code:'NON_JSON_RESPONSE',status:response.status,path,requestId:response.headers.get('x-request-id')});
    }
    if (!response.ok) throw new ApiError(value.message || (typeof value.error==='string'?value.error:value.error?.message) || `HTTP ${response.status}`,{
      status:response.status,code:value.code||'HTTP_ERROR',error:value.error,requestId:value.requestId,missing:value.missing,body:value,path,idempotencyKey:key});
    let parsed;try{parsed=parseResponse(path,value)}catch(error){Object.assign(error,{status:response.status,requestId:value.requestId,body:value});throw error}
    Object.defineProperty(parsed,'__http',{value:{url:path,status:response.status,requestId:value.requestId||null},enumerable:false});
    if (write) { keys.delete(signature); await journal?.delete(signature); }
    return parsed;
  }
  function request(path,body,signal) {
    const signature=path+'|'+JSON.stringify(body);
    // Signals define separate read operations; writes are coalesced until completion.
    if(body!==undefined && active.has(signature))return active.get(signature);
    const startedAt=new Date().toISOString();
    const trace=async(result,error)=>{try{await onTrace?.({url:path,method:body===undefined?'GET':'POST',startedAt,completedAt:new Date().toISOString(),input:body??null,
      status:error?.status||result?.__http?.status||0,requestId:result?.requestId||error?.requestId||null,contextId:result?.contextId||error?.body?.contextId||null,
      businessStatus:result?.status||result?.dataStatus||null,modes:result?.modes||null,missing:result?.missing||error?.missing||null,
      error:error?{code:error.code||'CLIENT_ERROR',message:error.message,requestId:error.requestId||null}:null});}catch{}}
    const promise=run(path,body,signal).then(async result=>{await trace(result);return result},async error=>{await trace(null,error);throw error}).finally(()=>active.delete(signature));
    if(body!==undefined)active.set(signature,promise);
    return promise;
  }
  return {read:(path,signal)=>request(path,undefined,signal),write:request};
}
