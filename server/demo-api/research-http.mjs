import {randomUUID} from 'node:crypto';
import {ResearchStore} from './research-store.mjs';
import {createResearchContext, readResearchContext} from './research-context.mjs';
import {resolveSearchQuery} from './us-market.mjs';
import {requireInput, validId, RequestError} from './research-common.mjs';

const root='/api/v1/research/contexts';
const respond=(value,status=200,headers={})=>Response.json(value,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}});
async function readBody(request,signal) {
  if (Number(request.headers.get('Content-Length'))>65536) throw new RequestError(413,'REQUEST_TOO_LARGE','请求正文最多64KiB。');
  const reader=request.body?.getReader(); const chunks=[]; let size=0;
  const abort=()=>reader?.cancel().catch(()=>{});
  signal.addEventListener('abort',abort,{once:true});
  try {
  if (reader) {
    for (;;) {
      const {done,value}=await reader.read(); if(done) break;
      size+=value.byteLength;
      if(size>65536) { await reader.cancel(); throw new RequestError(413,'REQUEST_TOO_LARGE','请求正文最多64KiB。'); }
      chunks.push(value);
    }
  }
  requireInput(!signal.aborted,'body','接收正文时请求已截止');
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { requireInput(false,'body','请求须为有效JSON。'); }
  } finally {signal.removeEventListener('abort',abort);}
}

export function createResearchFetch({store:provided,communityAdapter,supplierAdapter,translateQuery,now,deadlineMs=120000}={}) {
  let store=provided;
  return async function researchFetch(request) {
    const url=new URL(request.url),path=url.pathname;
    if(path!==root && !path.startsWith(root+'/')) return null;
    const requestId=randomUUID();
    const deadline=new AbortController();
    const timer=setTimeout(()=>deadline.abort(),Math.min(deadlineMs,120000));
    const signal=AbortSignal.any([request.signal,deadline.signal]);
    try {
      const parts=path.slice(root.length).split('/').filter(Boolean);
      requireInput(parts.length<=2,'path');
      const [id,action]=parts;
      if(id) validId(id,'contextId');
      if(action && !['community','suppliers','supplier-selection','plan'].includes(action)) throw new RequestError(404,'REFERENCE_NOT_FOUND','未找到此研究操作。');
      const method=id && !action ? 'GET':'POST';
      if(request.method!==method) return respond({requestId,code:'METHOD_NOT_ALLOWED',message:`请使用${method}。`},405,{Allow:method});
      if(method==='POST') {
        requireInput(url.searchParams.size===0,'query','写操作不接受查询参数');
        const origin=request.headers.get('Origin');
        if(origin && origin!==url.origin) throw new RequestError(403,'INVALID_ORIGIN','请求须为本机同源。');
      }
      const input=method==='POST' ? await readBody(request,signal):null;
      const key=request.headers.has('Idempotency-Key') ? request.headers.get('Idempotency-Key'):undefined;
      store ??= new ResearchStore();
      if(!id) {
        const result=await store.runOperation('create',input,key,false,
          ()=>createResearchContext(store,input,query=>resolveSearchQuery(query,translateQuery)),{signal});
        return respond({requestId,...result},result.contextId?201:200);
      }
      const context=store.getContext(id);
      const common={requestId,contextId:id,revision:context.revision,modes:context.modes};
      if(method==='GET') {
        requireInput([...url.searchParams.keys()].every(key=>url.searchParams.getAll(key).length===1),'query','不接受重复参数');
        const result=readResearchContext(store,id,Object.fromEntries(url.searchParams));
        if(result.context) {
          const {communityCapabilities}=await import('./community-research.mjs');
          result.capabilities=communityCapabilities(store,context);
        }
        return respond({...common,...result});
      }
      const result=await store.runOperation(`${id}:${action}`,input,key,input?.refresh===true,async({requestKey})=>{
        if(action==='community') {
          const {researchCommunity}=await import('./community-research.mjs');
          return researchCommunity(store,context,input,{adapter:communityAdapter,requestKey,now,signal});
        }
        if(action==='suppliers' || action==='supplier-selection') {
          const {researchSuppliers,selectResearchSupplier}=await import('./supplier-research.mjs');
          return action==='suppliers' ? researchSuppliers(store,context,input,{adapter:supplierAdapter,requestKey,signal})
            : selectResearchSupplier(store,context,input);
        }
        const {calculateResearchPlan}=await import('./research-plan.mjs');
        return calculateResearchPlan(store,context,input);
      },{signal});
      return respond({...common,...result});
    } catch(error) {
      const status=error.status ?? error.statusCode;
      if(status>=400 && status<=599) return respond({requestId,code:error.code ?? 'INVALID_RESEARCH_INPUT',message:error.message,...(error.field ? {field:error.field}:{})},status);
      return respond({requestId,code:'RESEARCH_STORE_UNAVAILABLE',message:'研究处理未完成，请检查本地服务状态。'},503);
    } finally {clearTimeout(timer);}
  };
}
// 环境中的研究库路径可在测试/独立验收中切换，每个处理器固定自己的库连接。
const handlers=new Map();
export async function researchFetch(request) {
  const path=process.env.RESEARCH_DB_PATH ?? 'default';
  if(!handlers.has(path)) handlers.set(path,createResearchFetch());
  return handlers.get(path)(request);
}
