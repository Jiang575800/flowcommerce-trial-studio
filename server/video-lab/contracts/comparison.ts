import type { Board, Plan, Video } from './records.ts'
import type { Creative, Input, Shot } from './schemas.ts'

// 只规范对象键的顺序。镜头、动作、参考图等有序数组保留原顺序。
export function same(a:unknown,b:unknown) {
  const key=(v:unknown)=>JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)
    ?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x)
  return key(a)===key(b)
}

// 新版本直接持有来源指针。旧库中有的中间草稿只有 parent_board_id。
export function lineage(board:Board,lookup:(id:string)=>Board|undefined){
  let current=board
  const seen=new Set<string>()
  while(!current.source_video_id&&current.parent_board_id&&!seen.has(current.board_id)){
    seen.add(current.board_id)
    const parent=lookup(current.parent_board_id)
    if(!parent) break
    current=parent
  }
  return current
}

export function locateTime(video:Video,plan:Plan,at:number){
  if(!Number.isInteger(at)||at<0||at>=video.measured_ms) return
  const segment=video.segments.find(s=>s.start_ms<=at&&at<s.end_ms)
  const unit=segment&&plan.units.find(u=>u.unit_id===segment.unit_id)
  if(unit) return {unit_id:unit.unit_id,candidate_shot_ids:unit.shot_ids}
}

export type Change = {
  path:string; before:unknown; after:unknown; shot_ids:string[]
  kind:'shot'|'added'|'deleted'|'order'|'subtitle'|'global'|'asset'|'metadata'
  visual:boolean
}
export type RoundSummary = {
  base_board_id:string
  modified:string[]; added:string[]; deleted:string[]; reordered:string[]
  asset_shot_ids:string[]; global_changes:string[]; subtitle_shot_ids:string[]
}

export function differences(a:Creative,b:Creative,oldInput?:Input,newInput?:Input):Change[] {
  const out:Change[]=[]
  function push(path:string,before:unknown,after:unknown,shot_ids:string[],kind:Change['kind'],visual:boolean) {
    if(!same(before,after)) out.push({path,before,after,shot_ids,kind,visual})
  }
  const left=new Map(a.shots.map(s=>[s.shot_id,s])), right=new Map(b.shots.map(s=>[s.shot_id,s]))
  const all=[...right.keys()]
  for(const k of ['title','warnings'] as const) push(k,a[k],b[k],[],'metadata',false)
  push('global_visual',a.global_visual,b.global_visual,all,'global',true)
  // 插入或删除只影响该镜头，比较两边共有 ID 的相对顺序，避免后续整排误标。
  const earlier=[...left.keys()].filter(id=>right.has(id)), later=all.filter(id=>left.has(id))
  const moved=later.filter((id,i)=>id!==earlier[i])
  push('shots.order',earlier,later,moved,'order',true)
  for(const id of new Set([...left.keys(),...all])) {
    const old=left.get(id), next=right.get(id), path='shots['+id+']'
    if(!old||!next) push(path,old,next,[id],old?'deleted':'added',true)
    else for(const k of Object.keys(old) as (keyof Shot)[])
      push(path+'.'+k,old[k],next[k],[id],'shot',!['title','acceptance','join_next'].includes(k))
  }
  const beforeCues=new Map(a.subtitles.map(c=>[c.cue_id,c])),afterCues=new Map(b.subtitles.map(c=>[c.cue_id,c]))
  for(const id of new Set([...beforeCues.keys(),...afterCues.keys()])) {
    const old=beforeCues.get(id),next=afterCues.get(id)
    push('subtitles['+id+']',old,next,[...new Set([old?.shot_id,next?.shot_id].filter((v):v is string=>!!v))],'subtitle',false)
  }
  if(oldInput&&newInput){
    // 只比较实际使用的图片标识与版本，不比较快照号、签名 URL、本机路径。
    const core=(x:Input)=>x.assets.filter(a=>a.role==='core').map(({asset_id,revision})=>({asset_id,revision}))
    const detail=(x:Input,s:Shot)=>s.reference_ids.flatMap(id=>{
      const a=x.assets.find(item=>item.asset_id===id&&item.role==='detail')
      return a?[{asset_id:id,revision:a.revision}]:[]
    })
    push('assets.core',core(oldInput),core(newInput),all,'global',true)
    push('target.aspect_ratio',oldInput.target.aspect_ratio,newInput.target.aspect_ratio,all,'global',true)
    for(const id of later) push('assets.detail['+id+']',detail(oldInput,left.get(id)!),detail(newInput,right.get(id)!),[id],'asset',true)
  }
  return out
}
export function compareRound(base:Board,creative:Creative,oldInput?:Input,newInput?:Input){
  const changes=differences(base.creative,creative,oldInput,newInput)
  const ids=(...kinds:Change['kind'][])=>[...new Set(changes.filter(c=>kinds.includes(c.kind)).flatMap(c=>c.shot_ids))]
  const added=ids('added'),deleted=ids('deleted')
  const touched=new Set(ids('shot','order','subtitle'))
  const summary:RoundSummary={
    base_board_id:base.board_id,added,deleted,reordered:ids('order'),
    modified:creative.shots.map(s=>s.shot_id).filter(id=>!added.includes(id)&&touched.has(id)),
    global_changes:changes.filter(c=>c.kind==='global'||c.kind==='metadata').map(c=>c.path),
    asset_shot_ids:ids('asset'),subtitle_shot_ids:ids('subtitle'),
  }
  return {changes,summary}
}
