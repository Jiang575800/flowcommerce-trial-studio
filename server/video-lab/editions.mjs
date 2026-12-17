// Match the server's private production catalogue before consulting any model.
// Only a completed, workspace-owned video can resolve a media path.
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {measureFile} from './catalogue.mjs'
import {differences,same} from './contracts/comparison.ts'
import {assertShots,validateCut} from './contracts/creative.ts'
import {parse,ProposalSchema} from './contracts/schemas.ts'
import {hash,now,uid} from './core/common.ts'
import {all,atomic,get,insert,once,save} from './core/storage/db.ts'
import {newBoard} from './core/workflow/boards.ts'
import {requireConfirmation} from './core/workflow/edits.ts'
import {timeHint} from './core/workflow/source.ts'
import {approved} from './production.mjs'
import {fileUrl,fail,project,snapshot,update} from './library.mjs'

const index=new URL('./materials/editions.json',import.meta.url)
const json=url=>JSON.parse(readFileSync(url,'utf8'))
const catalog=json(index)
const fields=['product','platform','entry','sku','original_asin','market']
export function editionFor(scope,listing){
  if(!scope||!listing)return
  const identity={...scope,sku:listing.sku,original_asin:listing.original,market:listing.market}
  const row=catalog.find(r=>fields.every(k=>k==='sku'||r[k]===identity[k]))
  if(!row)return
  return readEdition(row)
}

function readEdition(row){
  const url=new URL(row.file,index)
  const data=json(url)
  if(!fields.every(k=>row[k]===data.scope[k]))fail('SOURCE_MISMATCH')
  const {revision:edit,versions}=data
  const first=versions.find(v=>v.version===edit.from_version)
  const next=versions.find(v=>v.version===edit.to_version)
  if(!first||first.parent_version!==null||next?.parent_version!==first.version)fail('SOURCE_MISMATCH')
  const changes=differences(first.source_storyboard,next.source_storyboard)
  const ids=[...new Set(changes.flatMap(c=>c.shot_ids))]
  if(!ids.length||!same(ids,edit.target_shot_ids)||changes.some(c=>c.kind!=='shot'||c.path.endsWith('.duration_ms')))
    fail('SOURCE_MISMATCH')
  for(const v of [first,next]){
    const cuts=v.film.shots
    let time=0
    if(cuts.length!==v.source_storyboard.shots.length||!/^media\/[\w.-]+\.mp4$/.test(v.film.src))fail('SOURCE_MISMATCH')
    for(const shot of v.source_storyboard.shots){
      const cut=cuts.find(s=>s.shot_id===shot.shot_id)
      if(!cut||cut.start*1000!==time||cut.end*1000!==time+shot.duration_ms)fail('SOURCE_MISMATCH')
      time+=shot.duration_ms
    }
    if(time!==data.scope.duration_ms)fail('SOURCE_MISMATCH')
  }
  return {id:row.revision,url,first,next,ids,edit,scope:data.scope}
}

function media(ed,v){
  const path=fileURLToPath(new URL(v.film.src,ed.url))
  const meta=measureFile(path)
  if(meta.sha256!==v.film.sha256||meta.duration*1000!==ed.scope.duration_ms||!meta.audio||meta.w*9!==meta.h*16)
    fail('SOURCE_MISMATCH')
  return {path,meta}
}
export function editionPath(p,video){
  const row=catalog.find(r=>r.revision===project(p).edition)
  if(!row)fail('NOT_FOUND',404)
  const ed=readEdition(row), version=[ed.first,ed.next].find(v=>v.version===video.version)
  if(!version||video.sha256!==version.film.sha256||get(p,'run',video.run_id).video_id!==video.video_id)fail('NOT_FOUND',404)
  return media(ed,version).path
}

const versionOf=(ed,b)=>[ed.first,ed.next].find(v=>same(b.creative,v.source_storyboard))
const locked=(b,ids)=>ids.some(id=>b.locked_shot_ids.includes(id)||b.locked_fields?.some(l=>l.shot_id===id))
function checkInput(ed,input){
  const t=input.target
  if(t.market!==ed.scope.market||t.platform!==ed.scope.platform||t.purpose!==ed.scope.entry||
     input.product_info.asin!==ed.scope.original_asin)fail('SOURCE_MISMATCH')
}
export function saveCut(p,ed,d,activate){
  return atomic(()=>{
    const parent=d.board?get(p,'board',d.board):undefined
    if(parent&&parent.content_hash!==d.hash)fail('STALE_BOARD')
    const {input_id,input}=snapshot(p,d.input)
    checkInput(ed,input)
    if(!Array.isArray(d.locks)||!d.locks.every(id=>typeof id==='string'))fail('INVALID_INPUT')
    const ref=parent?.source_video_id||d.video
    if(d.video&&get(p,'video',d.video).board_id!==parent?.board_id&&d.video!==parent?.source_video_id)fail('SOURCE_MISMATCH')
    // Reopening a saved storyboard or changing just the instructions must not
    // create another storyboard, even when the original film is under review.
    const b=newBoard(p,input_id,d.creative,'manual',{validate:validateCut,parent,locks:d.locks,video_id:ref,feedback_id:d.feedback})
    const row=project(p)
    if(row.active!==b.board_id)update(p,{approved:null,lastPlan:null})
    activate(b)
    return b
  })
}

function candidate(ed,b){
  // The cut is inseparable from its original storyboard. Never overlay it on a custom script.
  if(versionOf(ed,b)!==ed.first)fail('CUT_MISMATCH')
  const creative=structuredClone(ed.next.source_storyboard)
  const changes=differences(b.creative,creative)
  if(!same([...new Set(changes.flatMap(c=>c.shot_ids))],ed.ids))fail('SOURCE_MISMATCH')
  validateCut(creative,get(b.project_id,'input',b.input_id).input)
  return {creative,changes}
}

// This legacy endpoint records comments only. New edits go through the creation queue.
export function reviewCut(p,ed,feedback){
  const {board_id,video_id}=feedback
  const b=get(p,'board',board_id)
  if(versionOf(ed,b)!==ed.first||get(p,'video',video_id).version!==ed.first.version)return
  const row=project(p)
  update(p,{active:board_id,draft:null,revision:row.revision+1,
    ...(row.active===board_id?{}:{approved:null,lastPlan:null})})
}

export function suggestCut(p,ed,d){
  const b=get(p,'board',d.board)
  if(project(p).active!==d.board||b.content_hash!==d.hash)fail('STALE_BOARD')
  const scope=parse(ProposalSchema,d.scopeEdit)
  assertShots(b.creative,scope.shot_ids,'shot_ids')
  const original=d.feedback?get(p,'feedback',d.feedback):null
  if(original&&original.video_id!==scope.video_id)fail('SOURCE_MISMATCH')
  if(scope.video_id){
    const film=get(p,'video',scope.video_id)
    if(film.board_id!==b.board_id&&scope.video_id!==b.source_video_id)fail('SOURCE_MISMATCH')
    timeHint(film,scope.at_ms)
  }else if(scope.at_ms!=null)fail('FEEDBACK_TIME')
  // Archived comparisons are only meaningful for the exact historical transition.
  if(d.archiveVersion!==ed.next.version||scope.shot_ids?.some(id=>!ed.ids.includes(id)))fail('CUT_MISMATCH')
  const {changes}=candidate(ed,b)
  const patch={base_board_id:d.board,target_shot_ids:ed.ids,conflicts:[],questions:[],related:[],
    changes:changes.map(c=>({shot_id:c.shot_ids[0],field:c.path.split('.').at(-1),value:c.after,reason:ed.edit.summary}))}
  const request={scope,board:d.board,feedback:d.feedback}
  once(p,d.key,request,()=>{
    const prev=all(p,'proposal',d.board).find(q=>q.status==='pending')
    if(prev&&same(prev.scope,scope)&&prev.feedback_id===d.feedback)return {run_id:prev.proposal_id}
    if(prev)save('proposal',{...prev,status:'expired',processed_at:now()})
    const proposal_id=uid('proposal')
    insert('proposal',{project_id:p,proposal_id,board_id:d.board,base_hash:b.content_hash,input_id:b.input_id,
      created_at:now(),status:'pending',scope,feedback_id:d.feedback,patch,changes},d.board)
    return {run_id:proposal_id}
  })
}

export function acceptCut(p,ed,d,activate){
  atomic(()=>{
    const q=get(p,'proposal',d.proposal),b=get(p,'board',d.board)
    if(q.status!=='pending'||q.board_id!==b.board_id||b.board_id!==project(p).active||
      b.content_hash!==q.base_hash||q.input_id!==b.input_id||d.hash!==b.content_hash)fail('STALE_BOARD')
    if(locked(b,ed.ids))fail('LOCKED')
    const {creative,changes}=candidate(ed,b)
    if(!same(changes,q.changes))fail('SOURCE_MISMATCH')
    const draft=project(p).draft?.edit
    if(draft&&(draft.board!==b.board_id||!same(draft.creative,b.creative)||!same(draft.locks,b.locked_shot_ids)))fail('STALE_BOARD')
    const next=all(p,'board').find(v=>v.parent_board_id===b.board_id&&v.input_id===b.input_id&&
      same(v.creative,creative)&&same(v.locked_shot_ids,b.locked_shot_ids)&&v.source==='patch')||
      newBoard(p,b.input_id,creative,'patch',{validate:validateCut,parent:b,video_id:q.scope.video_id,feedback_id:q.feedback_id})
    save('proposal',{...q,status:'accepted',processed_at:now(),result_board_id:next.board_id})
    update(p,{approved:null,lastPlan:null})
    activate(next)
  })
}

function authorizedCut(p,ed,b){
  const v=versionOf(ed,b)
  if(!v)return
  const {target}=get(p,'input',b.input_id).input
  if(target.aspect_ratio!==ed.scope.aspect_ratio||target.language!==ed.scope.language)return
  if(v===ed.next){
    // Matching text alone never grants access to the second film.
    const accepted=all(p,'proposal').filter(q=>q.status==='accepted')
    let node=b
    while(node&&!accepted.some(q=>q.result_board_id===node.board_id))
      node=node.parent_board_id&&get(p,'board',node.parent_board_id)
    if(!node)return
  }
  return v
}
function confirmed(p,ed,confirmation){
  const row=project(p),c=approved(p)
  if(!c||confirmation!==c.confirmation_id||row.active!==c.board_id||row.draft)fail('CONFIRM_BOARD')
  const b=get(p,'board',row.active)
  requireConfirmation(b,confirmation)
  const v=authorizedCut(p,ed,b)
  if(!v)fail('CUT_MISMATCH')
  return {v,b}
}
export function planCut(p,ed,d){
  atomic(()=>{
    const {b,v}=confirmed(p,ed,d.confirmation)
    if(d.shot)fail('TRIAL_SCOPE')
    const current=project(p).lastPlan
    if(current?.approval===d.confirmation)return
    const units=b.creative.shots.map(s=>({unit_id:uid('cut'),shot_ids:[s.shot_id],requested_ms:s.duration_ms,
      retained:v===ed.next&&!ed.ids.includes(s.shot_id)}))
    const plan_id=uid('plan')
    insert('plan',{project_id:p,plan_id,version:v.version,confirmation_id:d.confirmation,created_at:now(),
      input_id:b.input_id,board_id:b.board_id,units},b.board_id)
    update(p,{lastPlan:{id:plan_id,project:p,approval:d.confirmation}})
  })
}

// Resolving an existing master is a real, persisted job. No vendor orders,
// temporary encodes, progress timers or synthetic usage records are created.
const resolving=new Set()
function resolveMaster(p,ed,run){
  if(resolving.has(run.run_id))return
  resolving.add(run.run_id)
  setImmediate(()=>{
    try{
      const plan=get(p,'plan',run.plan_id)
      const v=authorizedCut(p,ed,get(p,'board',plan.board_id))
      if(!v||v.version!==plan.version)fail('SOURCE_MISMATCH')
      const {meta}=media(ed,v)
      const shots=v.source_storyboard.shots.map(shot=>{
        const cut=v.film.shots.find(s=>s.shot_id===shot.shot_id)
        const thumb=v.suggested_thumb_ms[shot.shot_id]/1000
        if(!(thumb>=cut.start&&thumb<cut.end))fail('SOURCE_MISMATCH')
        return {...shot,...cut,representative:thumb}
      })
      const segments=shots.map(s=>({unit_id:plan.units.find(u=>u.shot_ids.includes(s.shot_id)).unit_id,
        start_ms:s.start*1000,end_ms:s.end*1000}))
      atomic(()=>{
        if(get(p,'run',run.run_id).status!=='resolving')return
        const video_id=uid('video')
        insert('video',{project_id:p,video_id,board_id:run.board_id,run_id:run.run_id,created_at:now(),
          version:v.version,shots,segments,measured_ms:meta.duration*1000,...meta},run.run_id)
        save('run',{...run,video_id,status:'succeeded',finished_at:now()})
      })
    }catch{
      if(get(p,'run',run.run_id).status==='resolving')save('run',{...run,status:'assembly_failed',finished_at:now()})
    }finally{resolving.delete(run.run_id)}
  })
}
export function submitCut(p,ed,d,action){
  if(!d.authorized)fail('CONFIRM')
  const {run_id}=once(p,d.key,{action,id:d.id},()=>{
    const pointer=project(p).lastPlan
    if(!pointer)fail('STALE_PLAN')
    const plan=get(p,'plan',pointer.id)
    const {v,b}=confirmed(p,ed,plan.confirmation_id)
    if(plan.board_id!==b.board_id||plan.version!==v.version)fail('STALE_PLAN')
    const existing=all(p,'run').find(r=>r.board_id===b.board_id)
    if(action==='retry'){
      if(!existing||existing.run_id!==d.id||existing.status!=='assembly_failed'||d.p!==p)fail('STALE_PLAN')
      save('run',{...existing,status:'resolving',finished_at:null})
      return {run_id:d.id}
    }
    if(action!=='submit'||pointer.id!==d.id)fail('STALE_PLAN')
    if(existing)return {run_id:existing.run_id}
    const run_id=uid('run')
    insert('run',{project_id:p,plan_id:plan.plan_id,board_id:b.board_id,run_id,status:'resolving',created_at:now()},plan.plan_id)
    return {run_id}
  })
  return run_id
}

export function cutState(p,ed,preset,boards){
  const row=project(p), pointer=row.lastPlan
  const active=boards.find(b=>b.board_id===row.active)
  const q=all(p,'proposal')
  const runs=all(p,'run').map(r=>{
    if(r.status==='resolving')resolveMaster(p,ed,r)
    return {id:r.run_id,p,board:r.board_id,time:r.created_at,status:r.status,parts:[]}
  })
  const videos=all(p,'video').map(v=>({
    id:v.video_id,board:v.board_id,version:v.version,time:v.created_at,src:fileUrl(p,'movie',v.video_id),
    duration:v.measured_ms/1000,shots:v.shots,w:v.w,h:v.h,fps:v.fps,sha256:v.sha256,audio:v.audio
  }))
  const plan=pointer&&get(p,'plan',pointer.id)
  const summary=plan&&{plan_id:plan.plan_id,board_id:plan.board_id,version:plan.version,
    submitted:runs.some(r=>r.board===plan.board_id),resolution:'720p',
    parts:plan.units.map(u=>({shots:u.shot_ids,duration:u.requested_ms,reuse:u.retained}))}
  const available=active&&authorizedCut(p,ed,active)
  const changed=q.filter(item=>item.status==='accepted')
  const ready=videos.find(f=>f.board===row.active)
  return {
    preset:{...preset,revision:ed.id,creative:ed.first.source_storyboard},
    exactTiming:true,initialVersion:ed.first.version,storyEnabled:true,models:[],current:[],archive:[],
    plan:summary||null,canProduce:!!available,runs,videos,selected:ready?.id,
    boards:boards.map(b=>({...b,version:authorizedCut(p,ed,b)?.version,
      changed:changed.find(a=>a.result_board_id===b.board_id)?.patch.target_shot_ids||[]})),
    proposals:q.map(item=>({...item,locked:locked(get(p,'board',item.board_id),ed.ids)}))
  }
}
