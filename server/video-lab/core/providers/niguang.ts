import { Problem, SendSchema, TaskCreated, TaskState, parse, type GenerationBody } from '../../contracts/schemas.ts'
import { config, requireSettings } from '../config.ts'
import type { Recorder } from '../storage/trace.ts'
import { providerJSON } from './http.ts'

const path='/v1/video/generations'
function videoRecorder(note:Recorder):Recorder{
  return event=>{
    const request=event.request as {headers?:unknown}|undefined
    if(request)delete request.headers
    note(event)
  }
}
export async function submit(body:GenerationBody,attempt:string,note:Recorder) {
  requireSettings('ng')
  const data=await providerJSON({...config.ng,path,body:parse(SendSchema,body),attempt,ms:60000},videoRecorder(note))
  const parsed=TaskCreated.safeParse(data)
  if(!parsed.success) throw new Problem('SUBMISSION_UNKNOWN','提交后未收到有效任务 ID，请核对原订单','task_id',502)
  return parsed.data.task_id
}
export async function query(id:string,note:Recorder) {
  requireSettings('ng')
  if(id==='.'||id==='..') throw new Problem('INVALID_TASK_ID','无效的任务标识','task_id')
  const data=await providerJSON({...config.ng,path:path+'/'+encodeURIComponent(id),ms:30000},videoRecorder(note))
  const state=TaskState.safeParse(data)
  if(!state.success) throw new Problem('UPSTREAM_FORMAT','无法解析拟光任务状态',state.error.issues[0]?.path.join('.')??null,502,true)
  return state.data
}
