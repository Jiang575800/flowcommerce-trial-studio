import { z } from 'zod'
import { capabilities, ModelSchema, DraftSchema, ProposalSchema, RevisionSchema, parse, Problem, type Creative, type FieldLock, type Patch, type ProposalInput } from '../../contracts/schemas.ts'
import type { Board, Proposal, ProposalView, ProposalResult } from '../../contracts/records.ts'
import { applyPatch, assertShots, pendingQuestions, validateCreative, validateScope } from '../../contracts/creative.ts'
import { compareRound, differences, same } from '../../contracts/comparison.ts'
import { all, atomic, get, insert, save } from '../storage/db.ts'
import { observe, type Context } from '../storage/trace.ts'
import { hash, now, uid } from '../common.ts'
import { createJSON, previewRequest } from '../providers/deepseek.ts'
import { origin, timeHint } from './source.ts'
import { checkPending, consumeDraft } from './edits.ts'
import { partition } from './grouping.ts'

const PreviewSchema=z.discriminatedUnion('mode',[
  z.strictObject({mode:z.literal('draft'),input:DraftSchema}),
  z.strictObject({mode:z.literal('patch'),board_id:z.string().min(1),input:ProposalSchema}),
])

type BoardOptions={validate?:typeof validateCreative;parent?:Board;locks?:string[];fields?:FieldLock[];video_id?:string;feedback_id?:string}
export function newBoard(p:string,input_id:string,raw:unknown,source:Board['source'],options:BoardOptions={}) {
  const {parent,video_id}=options
  const input=get(p,'input',input_id).input
  const validate=options.validate??validateCreative
  const creative=validate(raw,input)
  let locked_shot_ids=options.locks??parent?.locked_shot_ids??[]
  let locked_fields=options.fields??parent?.locked_fields??[]
  if(source==='manual'&&parent){
    const existing=new Set(parent.creative.shots.map(s=>s.shot_id))
    const captions=new Set(parent.creative.subtitles.map(c=>c.cue_id))
    const mapping=new Map<string,string>()
    for(const s of creative.shots) if(!existing.has(s.shot_id)) {
      const id=uid('S').slice(0,10)
      mapping.set(s.shot_id,id)
      s.shot_id=id
    }
    for(const cue of creative.subtitles) {
      cue.shot_id=mapping.get(cue.shot_id)??cue.shot_id
      if(!captions.has(cue.cue_id)) cue.cue_id=uid('C').slice(0,10)
    }
    locked_shot_ids=locked_shot_ids.map(id=>mapping.get(id)??id)
    locked_fields=locked_fields.map(f=>({...f,shot_id:mapping.get(f.shot_id)??f.shot_id}))
    validate(creative,input)
  }
  assertShots(creative,locked_shot_ids,'locked_shot_ids')
  assertShots(creative,locked_fields.map(f=>f.shot_id),'locked_fields')
  if(parent) {
    const prev=new Map(parent.creative.shots.map(s=>[s.shot_id,s])), next=new Map(creative.shots.map(s=>[s.shot_id,s]))
    for(const id of parent.locked_shot_ids) {
      const captions=(c:Creative)=>c.subtitles.filter(q=>q.shot_id===id)
      if(!same(prev.get(id),next.get(id))||!same(captions(parent.creative),captions(creative)))
        throw new Problem('LOCKED','请先单独保存解除锁定，再修改 '+id,'locked_shot_ids',409)
    }
    for(const {shot_id,field} of parent.locked_fields??[]) {
      if(!same(prev.get(shot_id)?.[field],next.get(shot_id)?.[field]))
        throw new Problem('LOCKED','请先单独解除字段锁定 '+shot_id+' / '+field,'locked_fields',409)
    }
    if(input_id===parent.input_id&&same(parent.creative,creative)&&same(parent.locked_shot_ids,locked_shot_ids)
      &&same(parent.locked_fields??[],locked_fields)) return parent
  }
  const feedback_id=options.feedback_id??(parent?.source_video_id===video_id?parent?.feedback_id:undefined)
  if(feedback_id&&get(p,'feedback',feedback_id).video_id!==video_id)
    throw new Problem('SOURCE_MISMATCH','反馈记录与来源成片不符','feedback_id',409)
  return insert('board',{project_id:p,input_id,board_id:uid('board'),created_at:now(),source,
    parent_board_id:parent?.board_id??null,source_video_id:video_id??null,feedback_id,creative,locked_shot_ids,locked_fields,
    content_hash:hash({input_id,creative,locked_shot_ids,locked_fields})},input_id)
}
function draftContext(p:string,raw:unknown) {
  const args=parse(DraftSchema,raw)
  const snapshot=get(p,'input',args.input_id)
  const parent=args.parent_board_id?get(p,'board',args.parent_board_id):undefined
  if(!parent&&args.video_id) throw new Problem('SOURCE_MISMATCH','从成片派生时需指定分镜版本','parent_board_id')
  const video_id=parent?origin(p,parent,args.video_id).video?.video_id:undefined
  const params={requirements:args.requirements,scope:'完整新稿',
    previous:parent?.creative,locked_shot_ids:parent?.locked_shot_ids,locked_fields:parent?.locked_fields}
  return {parent,video_id,call:{mode:'draft' as const,snapshot,params}}
}
export function draft(ctx:Context,raw:unknown) {
  const {p}=ctx
  return observe(ctx,'分镜','生成分镜',raw,{},async note=>{
    const {parent,video_id,call}=draftContext(p,raw)
    const {input_id}=call.snapshot
    note({input_id,board_id:parent?.board_id,video_id})
    const board=await createJSON(call,note,result=>atomic(()=>{
      const saved=newBoard(p,input_id,result,'deepseek',{parent,video_id})
      ctx.story?.complete({result_board_id:saved.board_id})
      return saved
    }))
    note({board_id:board.board_id,changes:parent?differences(parent.creative,board.creative):undefined})
    return {...board,validation:{valid:true}}
  })
}

// 由服务端根据已存版本推导时间线索。候选镜头不扩展也不收缩用户明确指定的范围。
export function proposalContext(board:Board,scope:ProposalInput) {
  validateScope(board,scope)
  const {video,baseline}=origin(board.project_id,board,scope.video_id)
  const hint=video&&timeHint(video,scope.at_ms)
  return {
    ...scope,base_board_id:board.board_id,creative:board.creative,
    source_board_id:video?baseline.board_id:undefined,video_id:video?.video_id,
    candidate_shot_ids:hint?.candidate_shot_ids,
    locked_shot_ids:board.locked_shot_ids,locked_fields:board.locked_fields??[],
  }
}
function validateProposal(board:Board,patch:Patch,scope:ProposalInput) {
  const {input}=get(board.project_id,'input',board.input_id)
  const result=applyPatch(board,patch,scope,input)
  // 编译前还可切换模型。改变硬边界或引用时，至少要存在一种合法的相邻分组方案。
  if(patch.changes.some(c=>c.field==='join_next'||c.field==='reference_ids')){
    let problem:Problem|undefined
    for(const model of ModelSchema.options){
      try {
        partition(result.shots,input,model,capabilities[model].resolution)
        return result
      } catch(error){
        if(!(error instanceof Problem)||error.info.code!=='PLAN_INFEASIBLE') throw error
        problem??=error
      }
    }
    if(problem) throw problem
  }
  return result
}
function patchContext(board:Board,raw:unknown) {
  const scope=parse(ProposalSchema,raw)
  const params=proposalContext(board,scope)
  scope.video_id=params.video_id
  const snapshot=get(board.project_id,'input',board.input_id)
  return {scope,call:{mode:'patch' as const,snapshot,params}}
}

// 只读取选中项目的已保存版本。不会执行 observe、写入记录或接触供应商。
export function previewStoryboard(p:string,request:unknown){
  const arg=parse(PreviewSchema,request)
  const {call}=arg.mode==='draft'?draftContext(p,arg.input)
    :patchContext(get(p,'board',arg.board_id),arg.input)
  return previewRequest(call)
}

export function propose(ctx:Context,id:string,raw:unknown) {
  const p=ctx.p,board=get(p,'board',id)
  return observe(ctx,'修订','定位镜头并提议修改',raw,{board_id:id,input_id:board.input_id},async note=>{
    const {scope,call}=patchContext(board,raw)
    note({shot_ids:scope.shot_ids,video_id:scope.video_id})
    const {patch,candidate}=await createJSON(call,note,patch=>({patch,candidate:validateProposal(board,patch,scope)}))
    const changes=differences(board.creative,candidate)
    const proposal_id=uid('proposal')
    atomic(()=>{
      insert('proposal',{project_id:p,board_id:id,created_at:now(),proposal_id,scope,patch,
        status:'pending',base_hash:board.content_hash,input_id:board.input_id,operation_id:ctx.story?.id},id)
      ctx.story?.complete({proposal_id})
    })
    note({changes,shot_ids:patch.target_shot_ids})
    return {proposal_id,patch,candidate,changes,conflicts:patch.conflicts} satisfies ProposalResult
  })
}
// 旧版未记录处理动作。只读展示原文与可计算的差异，不默认可再次应用。
export function proposalHistory(p:string,boards:Board[],id?:string):ProposalView[] {
  const byId=new Map(boards.map(b=>[b.board_id,b]))
  return all(p,'proposal',id).map(q=>{
    const base=byId.get(q.board_id)
    try {
      if(!base) throw new Problem('MISSING_BASE','基础版本不存在')
      if(!q.status&&!Array.isArray(q.patch.target_shot_ids))
        return {...q,changes:[],invalid_reason:'早期格式，以下保留当时的建议原文。'}
      if(q.status==='pending'&&(base.input_id!==q.input_id||base.content_hash!==q.base_hash))
        throw new Problem('STALE_BOARD','建议的基础摘要或快照已失效')
      const candidate=validateProposal(base,q.patch,q.scope)
      return {...q,changes:differences(base.creative,candidate)}
    } catch(e) {
      return {...q,changes:[],invalid_reason:e instanceof Problem?e.message:'历史建议无法按当前协议解析'}
    }
  })
}
const decision=z.strictObject({status:z.enum(['rejected','expired']),base_hash:z.string()})
export function dismissProposal(p:string,id:string,key:string,raw:unknown) {
  const {status,base_hash}=parse(decision,raw)
  return atomic(()=>{
    const q=get(p,'proposal',key)
    if(q.board_id!==id||get(p,'board',id).content_hash!==base_hash||(status!=='expired'&&q.base_hash!==base_hash))
      throw new Problem('STALE_BOARD','请在建议的基础版本处理','proposal_id',409)
    if(q.status===status)return q
    if(q.status!=='pending') throw new Problem('PROPOSAL_CLOSED','仅可以处理待处理建议','proposal_id',409)
    return save('proposal',{...q,status,processed_at:now()})
  })
}
function matchingProposal(base:Board,id:string,patch:Patch,video?:string):Proposal {
  const q=get(base.project_id,'proposal',id)
  if(q.board_id!==base.board_id||base.input_id!==q.input_id||q.base_hash!==base.content_hash||
     q.scope.video_id!==video||hash(q.patch)!==hash(patch)||pendingQuestions(q.patch))
    throw new Problem('PATCH_NOT_ACCEPTABLE','请从本版选择来源与内容一致、无冲突的有效建议','patch',409)
  return q
}
export function revise(ctx:Context,id:string,raw:unknown) {
  const p=ctx.p,base=get(p,'board',id)
  return observe(ctx,'修订','保存分镜新版本',raw,{board_id:id,input_id:base.input_id},note=>atomic(()=>{
    const args=parse(RevisionSchema,raw)
    if(base.content_hash!==args.base_hash) throw new Problem('STALE_BOARD','基础版本摘要已过期','base_hash',409)
    const {video,baseline}=origin(p,base,args.video_id),video_id=video?.video_id
    let creative:Creative, input_id=base.input_id
    const options:BoardOptions={parent:base,video_id,feedback_id:args.feedback_id}
    let saved:Proposal|undefined
    if('patch' in args) {
      saved=matchingProposal(base,args.proposal_id,args.patch,video_id)
      if(saved.status==='accepted'&&saved.accepted_board_id) return get(p,'board',saved.accepted_board_id)
      if(saved.status!=='pending') throw new Problem('PROPOSAL_CLOSED','此建议已关闭或缺少历史处理凭据','proposal_id',409)
      creative=validateProposal(base,saved.patch,saved.scope)
    } else {
      if(args.reviewed_ids)checkPending(base,args.reviewed_ids)
      creative=args.creative
      input_id=args.input_id??base.input_id
      options.locks=args.locked_shot_ids
      options.fields=args.locked_fields
    }
    const board=newBoard(p,input_id,creative,'patch' in args?'patch':'manual',options)
    if(saved) save('proposal',{...saved,status:'accepted',processed_at:now(),accepted_board_id:board.board_id})
    if(args.scratch) consumeDraft(base,args.scratch,{
      id:base.board_id,input_id,creative:saved?base.creative:creative,
      locks:options.locks??base.locked_shot_ids,fieldLocks:options.fields??base.locked_fields??[],
    })
    const input=get(p,'input',input_id).input
    note({board_id:board.board_id,input_id,video_id,changes:{
      round:compareRound(baseline,board.creative,get(p,'input',baseline.input_id).input,input),
      fields:differences(base.creative,board.creative,get(p,'input',base.input_id).input,input),
      locks:{before:base.locked_shot_ids,after:board.locked_shot_ids},
      fields_locked:{before:base.locked_fields,after:board.locked_fields},inputs:{before:base.input_id,after:input_id},
    }})
    return board
  }))
}
