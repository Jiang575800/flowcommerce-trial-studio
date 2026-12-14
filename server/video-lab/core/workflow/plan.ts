import { capabilities, Problem, type PlanInput } from '../../contracts/schemas.ts'
import { assertShots, validateCreative } from '../../contracts/creative.ts'
import type { Board, Clip, Plan, Unit } from '../../contracts/records.ts'
import { compareRound, same } from '../../contracts/comparison.ts'
import { origin } from './source.ts'
import { config } from '../config.ts'
import { all, get } from '../storage/db.ts'
import { hash, now, uid } from '../common.ts'
import { intact } from '../media/files.ts'
import { partition } from './grouping.ts'
import { compile, compilerVersion } from './compiler.ts'
import { videoAdapter } from '../providers/video.ts'
import { prepareVideo, type Sources } from '../providers/videoRequest.ts'

export function configHash(model:Plan['model'],resolution:string) {
  const adapter=videoAdapter(model)
  if(adapter.provider==='openrouter')return hash({provider:adapter.base,model,resolution,caps:capabilities[model],
    compilerVersion:compilerVersion(model),generate_audio:false,mode:'input_references'})
  return hash({provider:config.ng.base,default:config.ng.model,defaultResolution:config.ng.resolution,
    model,resolution,caps:capabilities[model],compilerVersion:compilerVersion(model),concurrency:config.concurrency,poll:config.pollMs,
    media:[config.ffmpeg,config.ffprobe],configured:!!config.ng.key})
}
function oldPlan(p:string,board:Board,args:PlanInput,recheck?:Plan) {
  if(recheck){
    const previous=recheck.prior_plan_id??recheck.inherited_from
    return previous?get(p,'plan',previous):undefined
  }
  if(args.base_video_id) {
    const run=get(p,'run',get(p,'video',args.base_video_id).run_id)
    return get(p,'plan',run.plan_id)
  }
  let id=board.parent_board_id
  while(id) {
    const plan=all(p,'plan',id)[0]
    if(plan) return plan
    id=get(p,'board',id).parent_board_id
  }
}
export function makePlan(board:Board,args:PlanInput,recheck?:Plan,sources?:Sources):Plan {
  const p=board.project_id, {model,resolution}=args
  const {input}=get(p,'input',board.input_id)
  const c=validateCreative(board.creative,input)
  const force=args.force_shot_ids??[]
  assertShots(c,force,'force_shot_ids')
  const preferredVideo=args.base_video_id?get(p,'video',args.base_video_id):undefined
  const source=origin(p,board,args.source_video_id??(preferredVideo?.board_id===board.board_id?preferredVideo.video_id:undefined))
  const {baseline}=source
  const round=compareRound(baseline,c,get(p,'input',baseline.input_id).input,input)
  const prior=source.plan??oldPlan(p,board,args,recheck)
  const adapter=videoAdapter(model)
  const settings={model,resolution,provider:adapter.base}
  const trial=get(p,'project',p).trial
  if(trial&&(c.shots.length!==1||c.shots[0].shot_id!==trial.shot_id||c.shots[0].duration_ms!==trial.duration_ms))
    throw new Problem('TRIAL_SCOPE','试片项目只能编译选定的单镜和时长。请返回原项目处理完整分镜。','shots',409)
  const structure_hash=hash({
    model,resolution,limits:capabilities[model],ratio:input.target.aspect_ratio,
    roles:input.assets.map(a=>[a.asset_id,a.role]),
    shots:c.shots.map(s=>[s.shot_id,s.duration_ms,s.join_next,s.reference_ids]),
  })
  const base=args.base_video_id===null?undefined:preferredVideo??source.video
  const preferred=base?.segments.map(s=>get(p,'clip',s.clip_id))??[]
  const lockedSource=new Map<string,string>()
  const lockedBase=source.video??base
  if(lockedBase&&board.locked_shot_ids.length) {
    const original=get(p,'plan',get(p,'run',lockedBase.run_id).plan_id)
    for(const segment of lockedBase.segments) {
      const unit=original.units.find(u=>u.unit_id===segment.unit_id)!
      for(const id of unit.shot_ids) lockedSource.set(id,segment.clip_id)
    }
  }
  const available=[...preferred,...all(p,'clip')]
  const blockers:Plan['blockers']=[]
  if(!input.assets.some(a=>a.role==='core')) blockers.push(new Problem('CORE_REQUIRED','生成前需要至少一张可用的核心原图','assets').info)
  const requests:Plan['requests']=[]
  const checked=new Map<string,boolean>()
  function complete(clip:Clip) {
    if(!checked.has(clip.clip_id)) checked.set(clip.clip_id,intact(clip))
    return checked.get(clip.clip_id)
  }
  function findClip(fingerprint:string,ids:string[]){
    if(ids.some(id=>force.includes(id))) return
    return available.find(clip=>clip.subject_key===input.subject_key&&clip.visual_hash===fingerprint&&
      ids.every(id=>!board.locked_shot_ids.includes(id)||!lockedSource.has(id)||lockedSource.get(id)===clip.clip_id)&&complete(clip))
  }
  function build(shots:typeof c.shots,images:typeof input.assets,collect=false){
    const result=compile(input,c,shots,images,settings)
    if(!images.length)return {...result,request:null}
    try {
      const {preview,info}=prepareVideo(input,{...result,requested_ms:shots.reduce((s,x)=>s+x.duration_ms,0)},model,resolution,sources)
      // Preserve the original NG hash for existing URL-bound revisions. Bind OpenRouter to actual bytes.
      const visual_hash=adapter.provider==='openrouter'?
        hash({visual:result.visual_hash,provider:adapter.provider,body:preview,images:info.images}):result.visual_hash
      return {...result,visual_hash,request_info:info,request:preview}
    } catch(e){
      if(!(e instanceof Problem))throw e
      if(collect)blockers.push({...e.info,message:'第 '+(requests.length+1)+' 组 · '+e.info.message})
      return {...result,request:null}
    }
  }
  const {ranges,inherited}=partition(c.shots,input,model,resolution,prior?.units,(range,old)=>{
    const result=build(range.shots,range.images)
    return old.visual_hash===result.visual_hash&&!!findClip(result.visual_hash,old.shot_ids)
  })
  const units:Unit[]=ranges.map(({shots,images,ms,reason},i)=>{
    const {request,...compiled}=build(shots,images,true)
    requests.push(request)
    const shot_ids=shots.map(s=>s.shot_id)
    const forced=shot_ids.filter(id=>force.includes(id))
    const reuse=findClip(compiled.visual_hash,shot_ids)
    const old=prior?.units.find(u=>same(u.shot_ids,shot_ids))
    const changed=round.changes.filter(x=>x.visual&&x.shot_ids.some(id=>shot_ids.includes(id)))
    const causes:string[]=[]
    if(forced.length) causes.push('指定 '+forced.join('、')+' 强制重做')
    if(prior&&!old) causes.push('镜头顺序或分组边界变化')
    if(prior&&(prior.model!==model||prior.resolution!==resolution)) causes.push('模型或分辨率变化')
    if(old&&!same(old.ordered_refs,compiled.ordered_refs)) causes.push('参考图顺序或素材版本变化')
    if(old?.requested_ms!==undefined&&old.requested_ms!==ms) causes.push('组时长变化')
    if(changed.some(x=>x.kind==='global')) causes.push('全局视觉、画幅或核心图变化')
    const local=shot_ids.filter(id=>changed.some(x=>x.kind==='shot'&&x.shot_ids.includes(id)))
    if(local.length) causes.push(local.join('、')+' 的画面字段变化')
    if(!forced.length&&!reuse){
      if(available.some(clip=>clip.visual_hash===compiled.visual_hash&&!complete(clip))) causes.push('历史文件缺失或校验失败')
      else if(!causes.length) causes.push(prior?'未找到符合指纹和锁定条件的完整片段':'首次生成')
    }
    const locked_conflicts=shot_ids.filter(id=>board.locked_shot_ids.includes(id)&&
      (!reuse || (lockedSource.has(id)&&lockedSource.get(id)!==reuse.clip_id)))
    if(locked_conflicts.length) blockers.push(new Problem('LOCK_CONFLICT',
      '整组 '+shot_ids.join('、')+' 将改变锁定镜头 '+locked_conflicts.join('、')+' 的原片段','locked_shot_ids',409).info)
    return {unit_id:recheck?.units[i]?.unit_id??uid('unit'),ordinal:i+1,shot_ids,requested_ms:ms,...compiled,
      reuse_clip_id:reuse?.clip_id??null,reason,locked_conflicts,
      impact:reuse?(source.video?.segments.some(s=>s.clip_id===reuse.clip_id)?'来源成片':
        preferred.some(c=>c.clip_id===reuse.clip_id)?'优先复用成片':'本项目历史')+' · 视觉指纹一致且文件完整，整段复用':
        causes.join('、')+'，整组生成'}
  })
  const affected_shot_ids=units.filter(u=>!u.reuse_clip_id).flatMap(u=>u.shot_ids)
  const pending=units.filter(u=>!u.reuse_clip_id)
  if(source.video&&!round.changes.length&&!force.length&&pending.length)
    blockers.push(new Problem('EXPLICIT_REDO_REQUIRED','原分镜未改动且部分片段无法复用，请明确选择需要重新生成的镜头后重新预览。','force_shot_ids',409).info)
  const core={board_id:board.board_id,input_id:board.input_id,base_video_id:base?.video_id??null,
    source_video_id:source.video?.video_id??null,comparison:round.summary,prior_plan_id:prior?.plan_id??null,
    model_calls:pending.length,generated_ms:pending.reduce((sum,u)=>sum+u.requested_ms,0),
    model,resolution,compiler_version:compilerVersion(model),config_hash:configHash(model,resolution),structure_hash,
    force_shot_ids:force,units,requests,blockers,affected_shot_ids,inherited_from:inherited?prior!.plan_id:null}
  const plan_hash=hash({...core,content_hash:board.content_hash,locks:board.locked_shot_ids,
    units:units.map(({unit_id,...u})=>u)})
  return {...core,plan_hash,plan_id:recheck?.plan_id??uid('plan'),project_id:p,created_at:recheck?.created_at??now()}
}
export function verifyPreview(plan:Plan,sources?:Sources) {
  const p=plan.project_id
  const board=get(p,'board',plan.board_id), snapshot=get(p,'input',board.input_id)
  const current=makePlan(board,plan,plan,sources)
  if(current.plan_hash!==plan.plan_hash) throw new Problem('STALE_PLAN','配置、编译结果或复用范围已变化，请重新预览','plan_hash',409)
  const problem=current.blockers[0]
  if(problem) throw new Problem(problem.code,problem.message,problem.field_path,409)
  if(hash(current.requests)!==hash(plan.requests)||hash(current.units)!==hash(plan.units))
    throw new Problem('STALE_PLAN','请求或生成组已变化，请重新预览','requests',409)
  return {snapshot,board,plan:current}
}
