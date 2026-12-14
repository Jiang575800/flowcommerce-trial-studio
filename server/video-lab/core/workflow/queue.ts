import { setTimeout as delay } from 'node:timers/promises'
import { retryAction, type Attempt, type Clip, type Frozen, type Run, type Unit } from '../../contracts/records.ts'
import { Problem, ReconcileSchema, parse, type Retry } from '../../contracts/schemas.ts'
import { config, requireSettings } from '../config.ts'
import { errorInfo, now, uid } from '../common.ts'
import { get, all, atomic, insert, inventory, save, hasProviderTask } from '../storage/db.ts'
import { begin, interruptTraces, observe, type Context } from '../storage/trace.ts'
import { assemble, download } from '../media/files.ts'
import { frozenRequest, videoAdapter } from '../providers/video.ts'
import type { Sources } from '../providers/videoRequest.ts'
import { configHash, verifyPreview } from './plan.ts'

const active=new Set<string>(), assembling=new Set<string>()
const taskKey=(r:string,u:string)=>r+'/'+u
const latest=(run:Run,unit:string)=>all(run.project_id,'attempt',run.run_id).find(a=>a.unit_id===unit)
const context=(run:Run):Context=>({p:run.project_id,request_id:uid('job')})
const links=(run:Run)=>({board_id:run.board_id,plan_id:run.plan_id,run_id:run.run_id})
const order=(plan:Frozen['plan'])=>plan.units.map(u=>u.unit_id)
function checkConfig(f:Frozen){
  const profile=videoAdapter(f.plan.model)
  if(f.settings.provider!==(profile.provider==='ng'?'niguang':'openrouter')||f.settings.model!==f.plan.model||
    f.settings.resolution!==f.plan.resolution)throw new Problem('STALE_CONFIG','冻结的供应商、模型或分辨率不一致',null,409)
  if(configHash(f.plan.model,f.plan.resolution)!==f.settings.config_hash)
    throw new Problem('STALE_CONFIG','服务配置与已确认快照不同，请恢复原配置或重新预览','model',409)
}

export function confirm(ctx:Context,id:string,board_id:string,plan_hash:string,sources?:Sources) {
  const p=ctx.p, preview=get(p,'plan',id)
  if(preview.board_id!==board_id||preview.plan_hash!==plan_hash)
    throw new Problem('STALE_PLAN','版本或计划摘要不一致，请重新预览','plan_hash',409)
  if(all(p,'run',id).length) throw new Problem('ALREADY_CONFIRMED','此计划已经确认。若需更换结果，请指定范围重新预览。','plan_id',409)
  const {snapshot,board,plan}=verifyPreview(preview,sources)
  const adapter=videoAdapter(plan.model)
  const pending=plan.units.filter(u=>!u.reuse_clip_id).map(u=>u.unit_id)
  if(pending.length) requireSettings(adapter.provider)
  requireSettings('media')
  const run_id=uid('run'),created_at=now()
  const run=insert('run',{project_id:p,run_id,created_at,confirmed_at:created_at,board_id,plan_id:id,
    plan_hash,pending,video_id:null,status:'queued'},id)
  insert('frozen',{project_id:p,run_id,created_at,snapshot,board,plan,settings:{
    provider:adapter.provider==='ng'?'niguang':'openrouter',model:plan.model,resolution:plan.resolution,compiler_version:plan.compiler_version,config_hash:plan.config_hash,
  }},run_id)
  for(const u of plan.units) if(u.reuse_clip_id) {
    const trace=begin(ctx,'任务','整组复用',{unit:u}, {...links(run),unit_id:u.unit_id,shot_ids:u.shot_ids})
    trace.finish(get(p,'clip',u.reuse_clip_id))
  }
  return {run_id}
}
export function retry(p:string,id:string,body:Retry) {
  const run=get(p,'run',id), f=get(p,'frozen',id)
  requireSettings('media')
  if(body.stage==='assembly') {
    if(run.status!=='assembly_failed') throw new Problem('RETRY_SCOPE','只允许重试失败的拼接阶段','stage',409)
    run.status='assembling'
  } else {
    if(!['partial_failed','needs_review'].includes(run.status)) throw new Problem('RETRY_SCOPE','当前运行没有可单独重试的失败范围','stage',409)
    checkConfig(f)
    requireSettings(videoAdapter(f.plan.model).provider)
    for(const id of body.unit_ids) {
      const u=f.plan.units.find(u=>u.unit_id===id)
      const attempt=latest(run,id)
      if(!u||u.reuse_clip_id||!attempt||retryAction(attempt)!==(body.stage==='units'?'generate':body.stage))
        throw new Problem('RETRY_SCOPE','当前任务状态与操作不匹配。请刷新后分别选择查询、下载或明确重新生成。','unit_ids',409)
    }
    run.pending=order(f.plan).filter(k=>body.unit_ids.includes(k))
    run.status='queued'
  }
  delete run.finished_at
  delete run.error
  save('run',run)
  return {run_id:run.run_id}
}

// Unknown submissions can only be linked to a manually verified existing order. This path never posts a new order.
export async function reconcile(ctx:Context,run_id:string,raw:unknown) {
  const {p}=ctx
  const {attempt_id,task_id}=parse(ReconcileSchema,raw)
  const run=get(p,'run',run_id),a=get(p,'attempt',attempt_id)
  if(a.run_id!==run_id) throw new Problem('ATTEMPT_SCOPE','尝试与运行不匹配','attempt_id',409)
  const f=get(p,'frozen',run_id)
  const unit=f.plan.units.find(u=>u.unit_id===a.unit_id)!
  const verify=()=>{
    const current=get(p,'run',run_id),attempt=get(p,'attempt',attempt_id)
    if(current.status!=='needs_review'||attempt.status!=='unknown'||attempt.task_id||hasProviderTask(task_id))
      throw new Problem('ORDER_CONFLICT','仅可为未知提交关联尚未登记的任务','task_id',409)
    return {current,attempt}
  }
  return observe(ctx,'任务','核对并关联已有订单',raw,{...links(run),attempt_id,unit_id:a.unit_id,shot_ids:unit.shot_ids},async note=>{
    verify()
    checkConfig(f)
    const linked=await videoAdapter(f.plan.model).query(task_id,undefined,note)
    atomic(()=>{
      const {current,attempt}=verify()
      attempt.task_id=task_id
      attempt.polling_url=linked.polling_url
      attempt.generation_id=linked.generation_id
      attempt.provider_status=linked.provider_status
      attempt.usage=linked.usage
      attempt.status='queued'
      delete attempt.error;delete attempt.error_code;delete attempt.finished_at
      current.pending=[attempt.unit_id];current.status='queued'
      delete current.finished_at
      save('attempt',attempt);save('run',current)
    })
    setImmediate(dispatch)
    return {run_id,attempt_id,task_id}
  })
}

function markError(a:Attempt,e:unknown) {
  const err=errorInfo(e)
  const unknown=!a.task_id && (err.code==='SUBMISSION_UNKNOWN'||err.code==='INTERNAL_ERROR'||err.code==='INTERRUPTED')
  a.failure_stage=!a.task_id?'submit':a.status==='downloading'||['completed','succeeded'].includes(a.provider_status??'')?'download':'query'
  a.status=unknown?'unknown':'failed'
  a.error=err;a.error_code=err.code;a.finished_at=now()
  a.recoverable_task=!!a.task_id&&retryAction(a)!=='generate'
  save('attempt',a)
}
function take(run:Run,f:Frozen,u:Unit) {
  return atomic(()=>{
    const current=get(run.project_id,'run',run.run_id)
    current.pending=current.pending.filter(id=>id!==u.unit_id)
    current.status='running'
    save('run',current)
    const prev=latest(run,u.unit_id)
    if(prev?.task_id&&retryAction(prev)!=='generate'&&prev.status!=='succeeded') {
      prev.status='queued'
      delete prev.error;delete prev.error_code;delete prev.finished_at;delete prev.recoverable_task;delete prev.failure_stage
      return save('attempt',prev)
    }
    if(prev && prev.status!=='failed') throw new Problem('DUPLICATE','已有任务，不可重复提交',null,409)
    const attempt:Attempt={attempt_id:uid('attempt'),run_id:f.run_id,unit_id:u.unit_id,created_at:now(),project_id:f.project_id,
      status:'submitting',task_id:null,clip_id:null}
    return insert('attempt',attempt,f.run_id)
  })
}
async function produce(run:Run,f:Frozen,u:Unit,a:Attempt) {
  const ctx=context(run)
  const ref={...links(run),attempt_id:a.attempt_id,unit_id:u.unit_id,shot_ids:u.shot_ids}
  try {
    checkConfig(f)
    const adapter=videoAdapter(f.plan.model)
    requireSettings(adapter.provider)
    let immediate=!!a.task_id
    if(!a.task_id) {
      await observe(ctx,'任务','提交整组',{unit:u,provider:adapter.name,model:f.plan.model},ref,async note=>{
        const request=await frozenRequest(f,u)
        a.submitted_at=now()
        save('attempt',a)
        const created=await adapter.submit(request,a.attempt_id,note)
        Object.assign(a,created)
        a.status='queued'
        save('attempt',a)
        return created
      })
      immediate=!!a.provider_status&&!['queued','pending','in_progress'].includes(a.provider_status)
    }
    let errors=0
    for(;;) {
      if(!immediate)await delay(adapter.pollMs)
      immediate=false
      let state
      try {
        state=await observe(ctx,'任务','查询任务',{task_id:a.task_id},ref,async note=>{
          const result=await adapter.query(a.task_id!,a.polling_url,note)
          a.progress=result.progress
          a.provider_status=result.provider_status
          a.polling_url=result.polling_url??a.polling_url
          a.generation_id=result.generation_id??a.generation_id
          if(result.usage)a.usage={...a.usage,...result.usage,cost:result.usage.cost??a.usage?.cost}
          if(result.status==='queued'||result.status==='running') a.status=result.status
          else a.completed_at??=now()
          save('attempt',a)
          if(['failed','expired','cancelled'].includes(result.status))
            throw new Problem('PROVIDER_TERMINAL',result.error?.message||adapter.name+' 任务已终止 '+result.status,'status',502,true)
          if(result.status==='succeeded'&&!result.video_url)
            throw new Problem('RESULT_MISSING','任务已完成但未返回可取回的片段',adapter.provider==='ng'?'video_url':'unsigned_urls',502,true)
          return result
        })
        errors=0
      } catch(e) {
        const {code}=errorInfo(e)
        if(['UPSTREAM_TIMEOUT','UPSTREAM_NETWORK','UPSTREAM_HTTP'].includes(code)&&++errors<3) continue
        throw e
      }
      if(state.status!=='succeeded') continue
      a.status='downloading';save('attempt',a)
      await observe(ctx,'任务','下载并检查完整片段',{task_id:a.task_id,requested_ms:u.requested_ms},ref,async ()=>{
        const clip=await download(f,a,state.video_url!)
        atomic(()=>{
          insert('clip',clip,f.run_id)
          a.status='succeeded';a.clip_id=clip.clip_id;a.downloaded_at=now();a.finished_at=a.downloaded_at
          save('attempt',a)
        })
        return clip
      })
      return
    }
  } catch(e) {markError(a,e)}
}
function ready(run:Run,f:Frozen) {
  const result=new Map<string,Clip>()
  for(const u of f.plan.units) {
    const a=latest(run,u.unit_id)
    const id=u.reuse_clip_id??(a?.status==='succeeded'?a.clip_id:null)
    if(id) result.set(u.unit_id,get(run.project_id,'clip',id))
  }
  return result
}
async function join(run:Run,f:Frozen,clips:Map<string,Clip>) {
  assembling.add(run.run_id)
  run.status='assembling';save('run',run)
  try {
    await observe(context(run),'拼接','整段顺序拼接',{ordered:[...clips.entries()]},links(run),async note=>{
      const video=await assemble(f,clips)
      atomic(()=>{
        insert('video',video,run.run_id)
        run.video_id=video.video_id;run.status='succeeded';run.finished_at=now()
        save('run',run)
      })
      note({video_id:video.video_id})
      return video
    })
  } catch(e) {
    if(!run.video_id){
      run.status='assembly_failed';run.error=errorInfo(e);run.finished_at=now()
      save('run',run)
    }
  } finally {assembling.delete(run.run_id)}
}

// Persisted pending lists are the queue. Workers update their own attempt and never change the UI selection.
export function dispatch() {
  for(const run of inventory('run').reverse()) {
    if(!['queued','running','assembling'].includes(run.status)||assembling.has(run.run_id)) continue
    const f=get(run.project_id,'frozen',run.run_id)
    for(const id of run.pending) {
      if(active.size>=config.concurrency) break
      const key=taskKey(run.run_id,id)
      if(active.has(key)) continue
      const u=f.plan.units.find(u=>u.unit_id===id)!
      const a=take(run,f,u)
      active.add(key)
      void produce(run,f,u,a).finally(()=>{active.delete(key);setImmediate(dispatch)})
    }
    if(run.pending.length||f.plan.units.some(u=>active.has(taskKey(run.run_id,u.unit_id)))) continue
    const clips=ready(run,f)
    if(clips.size===f.plan.units.length) {
      void join(run,f,clips)
    } else {
      const uncertain=f.plan.units.some(u=>latest(run,u.unit_id)?.status==='unknown')
      run.status=uncertain?'needs_review':'partial_failed';run.finished_at=now()
      save('run',run)
    }
  }
}
export function recover() {
  for(const project of inventory('project')) interruptTraces(project.project_id)
  for(const run of inventory('run')) {
    if(!['running','queued'].includes(run.status)) continue
    const pending=new Set(run.pending)
    const f=get(run.project_id,'frozen',run.run_id)
    for(const u of f.plan.units) {
      const a=latest(run,u.unit_id)
      if(!a||!['submitting','running','queued','downloading'].includes(a.status)) continue
      if(a.task_id) pending.add(u.unit_id)
      else {
        pending.delete(u.unit_id)
        markError(a,new Problem('SUBMISSION_UNKNOWN','服务中断，无法确认原订单，请人工核对。'))
      }
    }
    run.pending=order(f.plan).filter(id=>pending.has(id))
    save('run',run)
  }
  dispatch()
}
