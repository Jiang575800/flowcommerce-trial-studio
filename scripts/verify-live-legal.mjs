import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {randomUUID} from 'node:crypto';

const args=process.argv.slice(2),options={};
for(let i=0;i<args.length;i+=2){
  if(!['--url','--market','--category','--output'].includes(args[i]) || !args[i+1])throw Error('参数为 --url、--market、--category、--output，各跟一个值。');
  options[args[i].slice(2)]=args[i+1];
}
const origin=options.url ?? 'http://127.0.0.1:43231';
const market=options.market ?? 'GB';
const category=options.category ?? '成人普通纺织服装 adult cotton T-shirts';
const report={startedAt:new Date().toISOString(),mode:'live',market,category,requests:[]};
const output=resolve(options.output ?? `.demo-data/legal-acceptance/${Date.now()}-${market}.json`);
async function call(path,{method='GET',body,key}={}) {
  const response=await fetch(new URL(path,origin),{method,headers:{'Content-Type':'application/json',...(key?{'Idempotency-Key':key}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(30000)});
  const data=await response.json();report.requests.push({method,path,body:body ?? null,status:response.status,response:data});
  if(!response.ok)throw Error(`${path}: ${response.status} ${data.code ?? ''} ${data.message ?? ''}`);
  return data;
}
try {
  const created=await call('/api/v1/compliance/research',{method:'POST',body:{market,productScope:{category},refresh:true},key:`live-${randomUUID()}`});
  report.researchId=created.researchId;
  let job,stageCount=-1;
  const deadline=Date.now()+240000;
  while(Date.now()<deadline){
    job=await call(`/api/v1/compliance/research/${created.researchId}`);
    // 中间轮询只保留摘要，完整阶段和原件由最终快照留存。
    if(!job.completedAt)report.requests[report.requests.length-1].response={researchId:job.researchId,status:job.status,stageCount:job.stages.length,evidenceCount:job.evidence.length};
    if(job.stages.length!==stageCount){stageCount=job.stages.length;console.log(JSON.stringify({status:job.status,stageCount,evidenceCount:job.evidence.length,lastStage:job.stages.at(-1)?.stage}));}
    if(job.completedAt)break;
    await new Promise(done=>setTimeout(done,1000));
  }
  report.job=job;
  if(!job?.completedAt)throw Error('法规研究未在验收等待时间内完成。');
  if(job.ruleVersion){
    const result=await call(`/api/v1/compliance/rule-packs/${job.ruleVersion}`);report.pack=result.pack;
    report.screen=await call('/api/v1/compliance/screen',{method:'POST',body:{market,ruleVersion:job.ruleVersion,products:[
      {productId:'LIVE-ACCEPTANCE-UNKNOWN-1',title:'验收用普通成人棉T恤，商品属性尚未核实',category,attributeSource:'unknown'},
    ]}});
  }
  report.summary={status:job.status,ruleVersion:job.ruleVersion,officialReadable:job.evidence.filter(item=>item.official && !item.summaryOnly && item.status==='readable').length,
    rules:report.pack?.rules.length ?? 0,activeRules:report.pack?.rules.filter(rule=>rule.status==='active').length ?? 0,
    screening:report.screen?.results.map(item=>({productId:item.productId,status:item.status})) ?? [],errors:job.errors ?? []};
  report.summary.pipelineVerified=Boolean(report.summary.officialReadable && report.summary.ruleVersion && report.summary.screening.length && ['ready','needs_review'].includes(job.status));
  if(!report.summary.pipelineVerified)process.exitCode=1;
  console.log(JSON.stringify(report.summary,null,2));
}catch(error){report.error=error.message;console.error(error.message);process.exitCode=1;}
finally{
  report.completedAt=new Date().toISOString();await mkdir(dirname(output),{recursive:true});await writeFile(output,JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log(`验收回执：${output}`);
}
