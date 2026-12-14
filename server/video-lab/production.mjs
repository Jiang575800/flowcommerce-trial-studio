import {get,all,insert,inventory,once} from './core/storage/db.ts'
import {confirmBoard,requireConfirmation} from './core/workflow/edits.ts'
import {makePlan} from './core/workflow/plan.ts'
import {singleShotTrial} from './core/workflow/trial.ts'
import {orderedImages} from './core/workflow/grouping.ts'
import {remoteSources} from './core/providers/videoRequest.ts'
import {confirm,dispatch,retry,reconcile} from './core/workflow/queue.ts'
import {parse,PlanSchema,RetrySchema,videoProfiles} from './contracts/schemas.ts'
import {retryAction} from './contracts/records.ts'
import {status} from './core/config.ts'
import {fail,project,update,fileUrl} from './library.mjs'

export function approve(p,b,retained=[],validate) {
  const c=confirmBoard(p,b.board_id,{confirmed:true,input_id:b.input_id,content_hash:b.content_hash,retained_proposal_ids:retained},validate)
  update(p,{approved:c.confirmation_id})
  return c
}
export function approved(p){
  const id=project(p).approved
  return id?get(p,'confirmation',id):null
}
function sources(p,b,model) {
  return remoteSources(model,orderedImages(get(p,'input',b.input_id).input,b.creative.shots))
}
export async function compile(ctx,d) {
  let p=ctx.p, c=approved(p)
  if(!c||d.confirmation!==c.confirmation_id)fail('CONFIRM_BOARD')
  if(project(p).active!==c.board_id)fail('CONFIRM_BOARD')
  const options=parse(PlanSchema,d.options)
  let b=get(p,'board',c.board_id)
  requireConfirmation(b,c.confirmation_id)
  if(d.shot){
    const trial=singleShotTrial(ctx,b.board_id,{confirmation_id:c.confirmation_id,shot_id:d.shot})
    p=trial.project_id
    b=get(p,'board',trial.board_id)
    c=approve(p,b)
  }
  const remote=await sources(p,b,options.model)
  requireConfirmation(b,c.confirmation_id)
  const plan={...makePlan(b,options,undefined,remote),confirmation_id:c.confirmation_id}
  insert('plan',plan,b.board_id)
  if(approved(ctx.p)?.confirmation_id!==d.confirmation)fail('STALE_PLAN')
  update(ctx.p,{lastPlan:{project:p,id:plan.plan_id,approval:d.confirmation}})
}
function summary(p,plan){
  const {plan_id,board_id,model,resolution,model_calls,units,blockers}=plan
  return {plan_id,board_id,model,resolution,model_calls,trial:project(p).trial,
    blocked:blockers.map(e=>e.code),submitted:!!all(p,'run',plan_id).length,
    parts:units.map(u=>({shots:u.shot_ids,duration:u.requested_ms,reuse:!!u.reuse_clip_id}))}
}
export function production(root){
  const settings=status(),last=project(root).lastPlan
  const plan=last&&summary(last.project,get(last.project,'plan',last.id))
  const models=Object.entries(videoProfiles).map(([id,m])=>({id,label:m.name+' · '+m.label,resolutions:m.resolutions,
    enabled:!settings[m.provider].missing.length&&settings.media.ffmpeg&&settings.media.ffprobe}))
  const runs=[],videos=[]
  const projects=[root,...inventory('project').filter(v=>v.trial?.project_id===root).map(v=>v.project_id)]
  for(const p of projects) {
    const {trial}=project(p)
    for(const r of all(p,'run')){
      const plan=get(p,'plan',r.plan_id),attempts=all(p,'attempt',r.run_id)
      const parts=plan.units.map(u=>{
        const a=attempts.find(a=>a.unit_id===u.unit_id)
        return {id:u.unit_id,reuse:!!u.reuse_clip_id,status:a?.status,progress:a?.progress,
          retry:a&&retryAction(a),check:a?.status==='unknown'?a.attempt_id:undefined,cost:a?.usage?.cost}
      })
      runs.push({id:r.run_id,p,trial,time:r.created_at,parts,status:r.status})
    }
    for(const v of all(p,'video')){
      const plan=get(p,'plan',get(p,'run',v.run_id).plan_id)
      videos.push({id:v.video_id,board:trial?.board_id||v.board_id,trial,time:v.created_at,
        src:fileUrl(p,'movie',v.video_id),duration:v.measured_ms/1000,w:v.width,h:v.height,fps:v.fps,
        segments:v.segments.map(s=>({...s,shots:plan.units.find(u=>u.unit_id===s.unit_id).shot_ids}))})
    }
  }
  const recent=(a,b)=>b.time.localeCompare(a.time)
  return {plan,models,runs:runs.sort(recent),videos:videos.sort(recent),storyEnabled:!settings.deepseek.missing.length}
}
export async function submit(ctx,action,d){
  const root=ctx.p
  if(d.authorized!==true)fail('CONFIRM')
  const pointer=project(root).lastPlan
  const p=action==='submit'?pointer?.project:d.p
  if(!p||p!==root&&project(p).trial?.project_id!==root)fail('WORKSPACE',403)
  ctx={...ctx,p}
  if(action==='reconcile')return reconcile(ctx,d.id,{attempt_id:d.attempt,task_id:d.task,confirmed:true})
  let remote
  if(action==='submit'){
    if(pointer.id!==d.id)fail('STALE_PLAN')
    const plan=get(p,'plan',d.id)
    const b=get(p,'board',plan.board_id)
    if(approved(p)?.confirmation_id!==plan.confirmation_id)fail('STALE_PLAN')
    requireConfirmation(b,plan.confirmation_id)
    if(!all(p,'run',d.id).length)remote=await sources(p,b,plan.model)
  }
  once(p,d.key,{action,id:d.id,retry:d.retry},()=>{
    if(action==='retry')return retry(p,d.id,parse(RetrySchema,{...d.retry,confirmed:true}))
    const plan=get(p,'plan',d.id)
    const latest=project(root).lastPlan,approval=approved(root)
    if(latest?.id!==plan.plan_id||approved(p)?.confirmation_id!==plan.confirmation_id||
      latest.approval!==approval?.confirmation_id||approval.board_id!==project(root).active)fail('STALE_PLAN')
    // A second page may compile a new plan ID for an already running shot.
    // Compare visual work, including trials, inside the submission transaction.
    const pending=new Set(plan.units.filter(u=>!u.reuse_clip_id).map(u=>u.visual_hash))
    for(const other of [root,...inventory('project').filter(r=>r.trial?.project_id===root).map(r=>r.project_id)]){
      for(const run of all(other,'run')){
        if(!['queued','running','assembling','needs_review'].includes(run.status))continue
        if(get(other,'plan',run.plan_id).units.some(u=>!u.reuse_clip_id&&pending.has(u.visual_hash)))fail('ALREADY_CONFIRMED')
      }
    }
    requireConfirmation(get(p,'board',plan.board_id),plan.confirmation_id)
    return confirm(ctx,d.id,plan.board_id,plan.plan_hash,remote)
  })
  setImmediate(dispatch)
}
