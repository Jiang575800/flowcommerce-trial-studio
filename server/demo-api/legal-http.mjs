import {randomUUID} from 'node:crypto';
import {createLegalService} from './legal-research.mjs';
import {screenLegal} from './legal-screening.mjs';
import {importBanScreen} from './import-ban-screen.mjs';
import {legalResearchMode,requireLiveLegalResearch} from './legal-runtime.mjs';
import {check,RequestError} from './shared.mjs';

const base='/api/v1/compliance';
const json=(value,status=200,headers={})=>Response.json(value,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}});
async function body(request,limit) {
  if(Number(request.headers.get('Content-Length'))>limit)throw new RequestError(413,'REQUEST_TOO_LARGE',`请求正文超过${limit}字节。`);
  const reader=request.body?.getReader(),chunks=[];let size=0;
  const abort=()=>reader?.cancel().catch(()=>{});request.signal.addEventListener('abort',abort,{once:true});
  try {
    if(reader)for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();throw new RequestError(413,'REQUEST_TOO_LARGE',`请求正文超过${limit}字节。`);}chunks.push(value);}
    check(!request.signal.aborted,'请求已取消。');
    try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{check(false,'请求须为有效JSON。');}
  }finally{request.signal.removeEventListener('abort',abort);}
}
export function createLegalFetch({service:provided,researchMode=legalResearchMode(),importBan:runImportBan=importBanScreen}={}) {
  let service=provided;
  return async request=>{
    const url=new URL(request.url);if(!url.pathname.startsWith(base+'/'))return null;
    const requestId=randomUUID();
    try {
      const parts=url.pathname.slice(base.length+1).split('/');
      const [resource,id,action]=parts;
      const research=resource==='research' && (parts.length===1 || (parts.length===2 && /^legal_[a-f0-9-]{36}$/.test(id)) || (parts.length===3 && /^legal_[a-f0-9-]{36}$/.test(id) && action==='cancel'));
      const pack=resource==='rule-packs' && parts.length===2 && /^online-[a-f0-9]{64}$/.test(id);
      const screen=resource==='screen' && parts.length===1;
      const importBans=resource==='import-bans' && id==='screen' && parts.length===2;
      if(!research && !pack && !screen && !importBans)throw new RequestError(404,'ENDPOINT_NOT_FOUND','未找到此法规接口。');
      check(url.searchParams.size===0,'法规接口不接受查询参数。');
      const method=pack || (research && id && !action)?'GET':'POST';
      if(request.method!==method)return json({requestId,code:'METHOD_NOT_ALLOWED',message:`请使用${method}。`},405,{Allow:method});
      if(method==='POST') {
        const origin=request.headers.get('Origin');if(origin && origin!==url.origin)throw new RequestError(403,'INVALID_ORIGIN','请求须为本机同源。');
      }
      if(research && !id && !provided)requireLiveLegalResearch(researchMode);
      const input=method==='POST'?await body(request,screen?1024*1024:65536):null;
      if(importBans)return json({requestId,...await runImportBan(input,{onlineEnabled:researchMode==='live'})});
      service ??= createLegalService({researchMode});
      if(screen)return json({requestId,...screenLegal(input,{store:service.store})});
      if(pack)return json({requestId,pack:service.store.getRulePack(id,{allowInactive:true}),lifecycle:service.store.getRulePackState(id)});
      if(method==='GET')return json({requestId,...service.get(id)});
      if(action==='cancel'){check(input && Object.keys(input).length===0,'取消请求须使用空对象。');return json({requestId,...service.cancel(id)},202);}
      const key=request.headers.has('Idempotency-Key')?request.headers.get('Idempotency-Key'):undefined;
      return json({requestId,...service.start(input,key)},202);
    }catch(error){
      return json({requestId,code:error instanceof RequestError?error.code:'LEGAL_SERVICE_UNAVAILABLE',message:error instanceof RequestError?error.message:'法规服务未能完成请求，请检查本地研究库。'},error instanceof RequestError?error.status:503);
    }
  };
}
const handlers=new Map();
export async function legalFetch(request) {
  const path=process.env.LEGAL_DB_PATH ?? 'default';
  if(!handlers.has(path))handlers.set(path,createLegalFetch());
  return handlers.get(path)(request);
}
