import { z } from 'zod'
import {
  CreativeSchema, ShotSchema, PatchSchema, Problem, parse, type Input, type Creative, type Patch,
  type Issue, type ProposalInput, type Shot,
} from './schemas.ts'
import { same } from './comparison.ts'
export { differences, type Change } from './comparison.ts'
import type { Board } from './records.ts'

export function assertShots(creative:Creative, ids:string[], path:string) {
  const available = new Set(creative.shots.map(s=>s.shot_id))
  for (const id of ids) if (!available.has(id)) throw new Problem('SHOT_NOT_FOUND', '分镜中没有 '+id, path)
}
// Only the finished-cut provider accepts fractional shot lengths. Provider
// requests still use the original whole-second schema and validation.
const cutSchema=CreativeSchema.extend({
  shots:ShotSchema.extend({duration_ms:z.number().int().positive()}).array().min(1)
})
export function validateCut(raw:unknown,input:Input):Creative {
  return validateTimeline(parse(cutSchema,raw),input)
}
export function validateCreative(raw:unknown, input:Input):Creative {
  return validateTimeline(parse(CreativeSchema,raw),input)
}
function validateTimeline(c:Creative,input:Input):Creative {
  const issues:Issue[]=[]
  const issue=(path:string,message:string)=>issues.push({path,message})
  const facts=new Set(input.facts.map(f=>f.fact_id)), refs=new Set(input.assets.map(a=>a.asset_id))
  const shots=new Map<string,Shot>(), cues=new Set<string>()
  let total=0
  c.shots.forEach((s,i)=>{
    const p='shots.'+i+'.'
    if(shots.has(s.shot_id)) issue(p+'shot_id','镜头 ID 重复')
    shots.set(s.shot_id,s)
    s.fact_ids.forEach((v,j)=>{if(!facts.has(v)) issue(p+'fact_ids.'+j,'未知事实 '+v)})
    s.reference_ids.forEach((v,j)=>{if(!refs.has(v)) issue(p+'reference_ids.'+j,'未知图片 '+v)})
    total+=s.duration_ms
    if(i===c.shots.length-1 && s.join_next!=='free') issue(p+'join_next','末镜必须为 free，不能指向首镜')
    s.beats.forEach((b,j)=>{
      if((j===0 ? b.at_ms!==0 : b.at_ms<=s.beats[j-1].at_ms) || b.at_ms>=s.duration_ms)
        issue(p+'beats.'+j+'.at_ms','动作从 0 开始，严格递增且小于本镜时长')
    })
  })
  if(total!==input.target.duration_ms) issue('shots','镜长总和 '+total+' ms，目标 '+input.target.duration_ms+' ms')
  c.subtitles.forEach((cue,i)=>{
    const p='subtitles.'+i+'.'
    if(cues.has(cue.cue_id)) issue(p+'cue_id','字幕 ID 重复')
    cues.add(cue.cue_id)
    const s=shots.get(cue.shot_id)
    if(!s) issue(p+'shot_id','字幕引用了不存在的镜头')
    if(cue.in_ms>=cue.out_ms) issue(p+'in_ms','开始时间必须早于结束')
    if(s && cue.out_ms>s.duration_ms) issue(p+'out_ms','字幕超过本镜时长')
  })
  if(issues.length) throw new Problem('INVALID_CREATIVE',issues[0].message,issues[0].path,422,false,issues)
  return c
}

export function validateScope(board:Board, scope:ProposalInput) {
  assertShots(board.creative,scope.shot_ids,'shot_ids')
  if(scope.global&&(scope.shot_ids.length||scope.allowed_fields.length))
    throw new Problem('GLOBAL_SCOPE','请先确认取消局部范围，再授权全片修改','global',409)
  const blocked=scope.shot_ids.filter(id=>board.locked_shot_ids.includes(id))
  if(blocked.length) throw new Problem('LOCKED','已锁定 '+blocked.join('、'),'shot_ids',409)
  if(scope.at_ms!==undefined&&!scope.video_id) throw new Problem('FEEDBACK_TIME','时间标记需要来源成片','at_ms')
}

export const pendingQuestions=(patch:Patch)=>!!(patch.conflicts.length||patch.questions.length||patch.related.length||patch.requires_global)

export function applyPatch(board:Board, raw:unknown, scope:ProposalInput, input:Input) {
  const patch=parse(PatchSchema,raw)
  validateScope(board,scope)
  if(patch.base_board_id!==board.board_id) throw new Problem('STALE_BOARD','建议来源版本不一致','base_board_id',409)
  const {changes,target_shot_ids:targets,global_visual:global}=patch
  assertShots(board.creative,targets,'target_shot_ids')
  assertShots(board.creative,patch.related.map(item=>item.shot_id),'related')
  if(targets.some(id=>scope.shot_ids.length&&!scope.shot_ids.includes(id)))
    throw new Problem('PATCH_SCOPE','定位超出指定镜头范围','target_shot_ids')
  if(pendingQuestions(patch)) {
    if(changes.length||global) throw new Problem('PATCH_CONFLICT','待确认或冲突时不得同时返回改写内容','changes')
    return structuredClone(board.creative)
  }
  if(!changes.length&&!global) throw new Problem('EMPTY_PATCH','需要返回修改建议或待确认的问题','changes')
  // 未限制范围表示允许自动定位，不授予模型通过逐镜补丁重写全片的权限。
  if(!scope.global&&!scope.shot_ids.length&&board.creative.shots.length>1&&
    new Set(changes.map(item=>item.shot_id)).size===board.creative.shots.length)
    throw new Problem('GLOBAL_SCOPE','建议涉及全部镜头，请确认全片授权或指定局部范围','target_shot_ids',409)
  if(global&&(!scope.global||board.locked_shot_ids.length))
    throw new Problem('GLOBAL_SCOPE','全片外观需要明确授权且不能影响锁定镜头','global_visual',409)
  const c=structuredClone(board.creative), seen=new Set<string>()
  if(global) c.global_visual=global.value
  changes.forEach(({shot_id,field,value},i)=>{
    const key=JSON.stringify([shot_id,field]), p='changes.'+i
    if(!targets.includes(shot_id)||(scope.allowed_fields.length&&!scope.allowed_fields.includes(field))||seen.has(key))
      throw new Problem('PATCH_SCOPE','超出授权或重复修改 '+shot_id+' / '+field,p)
    if(board.locked_shot_ids.includes(shot_id)||board.locked_fields?.some(x=>x.shot_id===shot_id&&x.field===field))
      throw new Problem('LOCKED','不可修改已锁定的镜头或字段',p,409)
    seen.add(key)
    const shot=c.shots.find(s=>s.shot_id===shot_id)!
    Object.assign(shot,{[field]:parse(ShotSchema.shape[field],value,p+'.value')})
  })
  if(!global&&targets.some(id=>!changes.some(item=>item.shot_id===id)))
    throw new Problem('PATCH_SCOPE','目标镜头与改动不匹配','target_shot_ids')
  const result=validateCreative(c,input)
  if(same(result,board.creative)) throw new Problem('EMPTY_PATCH','候选没有实际改动，请补充说明','changes')
  return result
}
