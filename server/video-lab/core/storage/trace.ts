import type { Trace, Step } from '../../contracts/records.ts'
import { errorInfo, now, redact, uid } from '../common.ts'
import { insert, save, all } from './db.ts'
import { Problem } from '../../contracts/schemas.ts'

type Links=Partial<Pick<Trace,'input_id'|'board_id'|'plan_id'|'run_id'|'unit_id'|'video_id'|'attempt_id'|'shot_ids'>>
export type Context={p:string;request_id:string;story?:{
  id:string; sending:()=>void; received:(status:number)=>void; complete:(result:{result_board_id:string}|{proposal_id:string})=>void
}}
export type Recorder=(data:Partial<Pick<Trace,'output'|'request'|'response'|'changes'|'validation'|'api_started_at'|'api_elapsed_ms'>> & Links)=>void
export function begin(ctx:Context,step:Step,action:string,input:unknown,links:Links={}) {
  const trace:Trace={project_id:ctx.p,request_id:ctx.request_id,trace_id:uid('trace'),step,action,
    input:redact(input),created_at:now(),status:'running',...links}
  insert('trace',trace,links.run_id)
  const record:Recorder=data=>{
    Object.assign(trace,redact(data))
    save('trace',trace)
    // 现有 HTTP 层在 fetch 前同步标记 api_started_at。
    if(data.api_started_at) ctx.story?.sending()
    const status=(data.response as {http_status?:number}|undefined)?.http_status
    if(status!==undefined)ctx.story?.received(status)
  }
  function finish(output:unknown,error?:unknown) {
    trace.status=error?'failed':'succeeded'
    if(error) trace.error=errorInfo(error)
    trace.finished_at=now()
    trace.elapsed_ms=Date.parse(trace.finished_at)-Date.parse(trace.created_at)
    record(output===undefined?{}:{output})
  }
  return {record,finish}
}
export async function observe<T>(ctx:Context,step:Step,action:string,input:unknown,links:Links,fn:(note:Recorder)=>Promise<T>|T){
  const {record,finish}=begin(ctx,step,action,input,links)
  try {const result=await fn(record); finish(result); return result}
  catch(e){finish(undefined,e);throw e}
}
export function interruptTraces(p:string){
  for(const t of all(p,'trace')) if(t.status==='running') {
    t.status='failed';t.error=new Problem('INTERRUPTED','服务中断，请核对任务状态').info
    save('trace',t)
  }
}
