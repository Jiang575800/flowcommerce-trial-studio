import { Readable } from 'node:stream'
import { Problem, RouterJob } from '../../contracts/schemas.ts'
import type { Recorder } from '../storage/trace.ts'
import { config, requireSettings } from '../config.ts'
import { safeText } from '../common.ts'
import type { Submission } from './videoRequest.ts'

const root='/api/v1/videos'
const states={pending:'queued',in_progress:'running',completed:'succeeded',failed:'failed',cancelled:'cancelled',expired:'expired'} as const
const taskId=/^[A-Za-z0-9_-]+$/
function jobPath(id:string){
  if(!taskId.test(id))throw new Problem('INVALID_TASK_ID','无效的 OpenRouter 视频任务 ID','task_id')
  return root+'/'+id
}
// Use the exact returned URL, but never forward credentials to another origin or a signed link.
function trusted(raw:string,id:string,content=false){
  const path=jobPath(id)+(content?'/content':'')
  const expected=config.openrouter.base+path
  if(raw===expected||content&&raw.startsWith(expected+'?')&&/^\?index=\d+$/.test(raw.slice(expected.length)))return raw
  throw new Problem('UPSTREAM_URL','OpenRouter 返回的地址与当前服务、任务 ID 或资源类型不匹配，已停止访问。',content?'unsigned_urls':'polling_url',502)
}
function headers(){
  requireSettings('openrouter')
  return {Authorization:'Bearer '+config.openrouter.key}
}
function problem(error:unknown) {
  const msg=typeof error==='string'?error:error&&typeof error==='object'&&'message' in error?error.message:undefined
  return typeof msg==='string'?safeText(msg).slice(0,500):undefined
}
async function job(url:string,note:Recorder,submission?:Extract<Submission,{provider:'openrouter'}>){
  const method=submission?'POST':'GET'
  const auth=headers()
  const started=Date.now()
  note({request:{method,path:url.slice(config.openrouter.base.length),sent:true,
    body:submission?.preview,request_info:submission?.info},api_started_at:new Date(started).toISOString()})
  let status:number,raw:string
  try {
    const res=await fetch(url,{method,headers:submission?{...auth,'Content-Type':'application/json'}:auth,
      body:submission?.wire,redirect:'error',signal:AbortSignal.timeout(submission?120000:30000)})
    status=res.status
    raw=await res.text()
  } catch(e){
    note({api_elapsed_ms:Date.now()-started})
    const timeout=e instanceof Error&&['TimeoutError','AbortError'].includes(e.name)
    throw new Problem(submission?'SUBMISSION_UNKNOWN':timeout?'UPSTREAM_TIMEOUT':'UPSTREAM_NETWORK',
      'OpenRouter '+(timeout?'请求超时':'连接中断')+(submission?'，提交结果未知，请核对已有订单。':'，可重新查询原订单。'),null,502,!submission)
  }
  let data
  try {data=JSON.parse(raw)} catch {data=null}
  const parsed=RouterJob.safeParse(data)
  const message=problem(data?.error)??problem(data?.message)
  // The provider can include signed URLs or echo request data. Only retain job metadata.
  const summary=parsed.success?{
    id:parsed.data.id,status:parsed.data.status,generation_id:parsed.data.generation_id,
    usage:parsed.data.usage,outputs:parsed.data.unsigned_urls?.length,error:message,
    progress:parsed.data.progress,status_detail:parsed.data.status_detail,expires_at:parsed.data.expires_at,
  }:{invalid_response:true,error:message}
  note({response:{http_status:status,body:summary},api_elapsed_ms:Date.now()-started})
  if(status<200||status>=300){
    const uncertain=!!submission&&(status>=500||[408,409].includes(status))
    throw new Problem(uncertain?'SUBMISSION_UNKNOWN':'UPSTREAM_HTTP',
      'OpenRouter HTTP '+status+(message?' · '+message:'')+(uncertain?'，请核对原订单。':''),null,502,!uncertain)
  }
  if(!parsed.success)throw new Problem(submission?'SUBMISSION_UNKNOWN':'UPSTREAM_FORMAT',
    submission?'未收到有效任务 ID 或状态，请核对原订单。':'无法解析任务 ID、状态或用量，请重新查询原订单。','status',502,!submission)
  return parsed.data
}

export async function submit(request:Extract<Submission,{provider:'openrouter'}>,note:Recorder){
  const result=await job(config.openrouter.base+root,note,request)
  try {
    const polling_url=trusted(result.polling_url??'',result.id)
    return {task_id:result.id,polling_url,provider_status:result.status,
      generation_id:result.generation_id??undefined,usage:result.usage??undefined}
  } catch {
    throw new Problem('SUBMISSION_UNKNOWN','任务 '+result.id+' 缺少可信的 polling_url，请人工核对原订单。','polling_url',502)
  }
}
export async function query(id:string,polling:string|undefined,note:Recorder){
  // Manual reconciliation by ID is the only case without a saved polling URL.
  const url=trusted(polling??config.openrouter.base+jobPath(id),id)
  const result=await job(url,note)
  if(result.id!==id)throw new Problem('UPSTREAM_FORMAT','返回的订单 ID 与当前任务不一致。','task_id',502)
  const polling_url=trusted(result.polling_url??url,id)
  const link=result.unsigned_urls?.[0]
  return {status:states[result.status],provider_status:result.status,polling_url,
    generation_id:result.generation_id??undefined,usage:result.usage??undefined,
    error:{message:problem(result.error)},video_url:link,progress:result.progress==null?undefined:result.progress+'%'}
}
export async function stream(id:string,link:string){
  const url=trusted(link,id,true)
  const auth=headers()
  let res
  try {
    res=await fetch(url,{method:'GET',headers:auth,redirect:'error',signal:AbortSignal.timeout(300000)})
  } catch {
    throw new Problem('DOWNLOAD_FAILED','OpenRouter 下载连接中断或超时，请重新下载原订单。',null,502,true)
  }
  if(res.status!==200||!res.body){
    await res.body?.cancel().catch(()=>{})
    throw new Problem('DOWNLOAD_HTTP','OpenRouter 下载 HTTP '+res.status+(res.status===410?'，源文件已过期。':'，请核对原任务。'),null,502,true)
  }
  return Readable.fromWeb(res.body as import('node:stream/web').ReadableStream<Uint8Array>)
}
