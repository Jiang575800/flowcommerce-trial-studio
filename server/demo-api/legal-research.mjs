import {buildRulePack,validateCountry,LEGAL_ENGINE_VERSION} from './legal-rule-engine.mjs';
import {createLegalProvider,LEGAL_PROVIDER_VERSION} from './legal-provider.mjs';
import {getLegalStore} from './legal-store.mjs';
import {legalResearchMode,requireLiveLegalResearch} from './legal-runtime.mjs';
import {digest} from './research-common.mjs';
import {check,record,RequestError} from './shared.mjs';

function normalizeInput(input,now) {
  check(record(input) && Object.keys(input).every(key=>['market','productScope','asOf','refresh'].includes(key)),'法规研究须提供目的国与商品范围，不接受客户端规则或放行结果。');
  validateCountry(input.market);
  check(input.market!=='CN','此入口研究中国出口至其他目的国的商业货物。');
  const scope=input.productScope;
  check(record(scope) && Object.keys(scope).every(key=>['category','hsCode'].includes(key)),'productScope须含category及可选hsCode。');
  check(typeof scope.category==='string' && scope.category.trim().length>0 && scope.category.length<=200,'商品范围category须为1至200字。');
  check(scope.hsCode===undefined || (typeof scope.hsCode==='string' && /^\d{6,10}$/.test(scope.hsCode)),'HS编码须为6至10位数字；未知时省略。');
  const asOf=input.asOf ?? now().slice(0,10);
  check(typeof asOf==='string' && /^\d{4}-\d{2}-\d{2}$/.test(asOf) && Number.isFinite(Date.parse(asOf)) && new Date(asOf).toISOString().slice(0,10)===asOf && asOf<=now().slice(0,10),'核查日期须为有效日期且不能在未来。');
  check(input.refresh===undefined || typeof input.refresh==='boolean','refresh须为布尔值。');
  return {market:input.market,productScope:{category:scope.category.trim(),...(scope.hsCode===undefined?{}:{hsCode:scope.hsCode})},asOf,...(input.refresh===undefined?{}:{refresh:input.refresh})};
}

export function createLegalService({
  store=getLegalStore(),provider,now=()=>new Date().toISOString(),timeoutMs=180000,maxConcurrent=2,
  researchMode=legalResearchMode(),
}={}) {
  check(Number.isInteger(maxConcurrent) && maxConcurrent>=1 && maxConcurrent<=4,'法规研究并发数须为1至4。');
  const tasks=new Map(); let active=0; const queue=[];
  store.interruptOrphanedJobs();
  const drain=()=>{while(active<maxConcurrent && queue.length){active++;queue.shift()();}};
  async function execute(id,input,controller) {
    let timer,abortListener; const signal=controller.signal;
    const onEvidence=async evidence=>{if(!signal.aborted && !store.getJob(id).completedAt) store.appendEvent(id,'evidence',evidence);};
    const onStage=async stage=>{if(!signal.aborted && !store.getJob(id).completedAt) store.appendEvent(id,'stage',stage);};
    try {
      const aborted=new Promise(resolve=>{abortListener=()=>resolve({status:signal.reason==='cancelled'?'cancelled':'timeout',draft:{rules:[],coverage:[]},errors:[{code:signal.reason==='cancelled'?'LEGAL_CANCELLED':'LEGAL_DEADLINE',message:'法规研究未完成，已取得证据保留。'}]});signal.addEventListener('abort',abortListener,{once:true});if(signal.aborted)abortListener();});
      timer=setTimeout(()=>controller.abort('timeout'),Math.max(1,Math.min(timeoutMs,180000)));
      const result=await Promise.race([Promise.resolve().then(()=>{
        if(signal.aborted) return aborted;
        provider ??= createLegalProvider({now});
        return provider(input,{signal,onEvidence,onStage});
      }),aborted]);
      const saved=store.getJob(id);
      const evidence=[...saved.evidence]; const ids=new Set(evidence.map(item=>item.id));
      if(!signal.aborted) for(const item of result?.evidence ?? []) {
        if(!ids.has(item.id)){await onEvidence(item);evidence.push(item);ids.add(item.id);}
      }
      const pack=buildRulePack(input,result?.draft ?? {rules:[],coverage:[]},evidence,{now});
      store.saveRulePack(pack);
      const failures=['authorization_required','rate_limited','timeout','cancelled','aborted','upstream_error','interrupted'];
      const status=signal.aborted ? (signal.reason==='cancelled'?'cancelled':'timeout') : failures.includes(result?.status)?result.status:pack.status;
      return store.finishJob(id,{status,ruleVersion:pack.version,coverage:pack.coverage,missingEvidence:pack.missingEvidence,
        errors:result?.errors ?? [],providerVersion:provider?.version ?? LEGAL_PROVIDER_VERSION});
    } catch(error) {
      const code=error instanceof RequestError?error.code:'LEGAL_RESEARCH_FAILED';
      return store.finishJob(id,{status:signal.aborted?(signal.reason==='cancelled'?'cancelled':'timeout'):'upstream_error',errors:[{code,message:error instanceof RequestError?error.message:'法规研究未完成；可回读已保存阶段及证据。'}]});
    } finally {clearTimeout(timer);if(abortListener)signal.removeEventListener('abort',abortListener);}
  }
  function start(raw,key) {
    requireLiveLegalResearch(researchMode);
    const input=normalizeInput(raw,now);
    const {refresh,...scope}=input;
    const cacheKey=digest({...scope,engine:LEGAL_ENGINE_VERSION,provider:provider?.version ?? LEGAL_PROVIDER_VERSION});
    const {created,job}=store.createJob(input,key,cacheKey);
    if(created) {
      const controller=new AbortController();let resolve;
      const promise=new Promise(done=>{resolve=done;});
      const task={controller,promise,resolve,started:false};
      task.launch=()=>{task.started=true;execute(job.researchId,input,controller).then(resolve)
        .catch(()=>resolve({status:'upstream_error'}))
        .finally(()=>{tasks.delete(job.researchId);active--;drain();});};
      tasks.set(job.researchId,task);
      queue.push(task.launch);
      drain();
    }
    return {researchId:job.researchId,status:job.status,ruleVersion:job.ruleVersion,cached:!created,
      links:{self:`/api/v1/compliance/research/${job.researchId}`}};
  }
  return {store,start,get:id=>store.getJob(id),
    wait:async id=>{await tasks.get(id)?.promise;return store.getJob(id);},
    cancel:id=>{
      const job=store.getJob(id);if(job.completedAt)return job;
      const task=tasks.get(id);
      if(task && !task.started){
        const index=queue.indexOf(task.launch);if(index>=0)queue.splice(index,1);
        const result=store.finishJob(id,{status:'cancelled',errors:[{code:'LEGAL_CANCELLED',message:'排队研究已取消，尚未调用检索。'}]});
        task.resolve(result);tasks.delete(id);return result;
      }
      if(task)task.controller.abort('cancelled');
      else store.finishJob(id,{status:'interrupted',errors:[{code:'LEGAL_JOB_UNAVAILABLE',message:'研究进程已不可用，已保存证据仍可读取。'}]});
      return store.getJob(id);
    },
  };
}
