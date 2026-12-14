import { z } from 'zod'
import { Problem, parse, ScratchRef } from '../../contracts/schemas.ts'
import { same } from '../../contracts/comparison.ts'
import { ScratchWrite, type Scratch, type ScratchContent } from '../../contracts/scratch.ts'
import { inFlight, reviewed, type Board, type Confirmation } from '../../contracts/records.ts'
import { validateCreative } from '../../contracts/creative.ts'
import { all, atomic, deleteScratch, get, insert, save } from '../storage/db.ts'
import { now, uid } from '../common.ts'
import { origin } from './source.ts'

export function checkDraft(board:Board,d:ScratchWrite){
  const p=board.project_id
  if(d.project_id!==p||d.board_id!==board.board_id||d.data.edit.id!==board.board_id||
    d.input_id!==board.input_id||d.base_hash!==board.content_hash)
    throw new Problem('DRAFT_BASE','草稿所属项目、分镜或基础快照不匹配，请重新选择原版本','board_id',409)
  get(p,'input',board.input_id)
  get(p,'input',d.data.edit.input_id)
  const {video_id,feedback_id}=d.data
  if(video_id) origin(p,board,video_id)
  if(feedback_id&&get(p,'feedback',feedback_id).video_id!==video_id)
    throw new Problem('DRAFT_BASE','草稿来源反馈不匹配','feedback_id',409)
  return d
}
const changed=()=>new Problem('DRAFT_CONFLICT','草稿已在其他窗口更新或移除，当前编辑仍在本窗口。请另存临时副本。','scratch_id',409)
export function writeDraft(p:string,id:string,raw:unknown) {
  const d=parse(ScratchWrite,raw)
  return atomic(()=>{
    checkDraft(get(p,'board',id),d)
    const existing=all(p,'scratch',id).find(s=>s.scratch_id===d.scratch_id)
    if((existing?.revision??0)!==d.revision) throw changed()
    const next:Scratch={...d,updated_at:now(),revision:d.revision+1}
    return existing?save('scratch',next):insert('scratch',next,id)
  })
}
export function readDraft(p:string,id:string,key:string) {
  const d=get(p,'scratch',key)
  checkDraft(get(p,'board',id),d)
  return d
}
// 由放弃操作或保存正式稿的同一个事务调用。只清除正在使用的那一份。
export function consumeDraft(board:Board,raw:unknown,expected?:ScratchContent['edit']) {
  const {scratch_id,revision}=parse(ScratchRef,raw)
  const p=board.project_id
  const d=all(p,'scratch',board.board_id).find(s=>s.scratch_id===scratch_id)
  if(!d||d.revision!==revision) throw changed()
  if(expected&&!same(d.data.edit,expected))
    throw new Problem('DRAFT_MISMATCH','当前草稿含其他手动编辑，已保留原内容。请先核对草稿。','scratch_id',409)
  deleteScratch(p,scratch_id)
}
const approval=z.strictObject({
  confirmed:z.literal(true),input_id:z.string(),content_hash:z.string(),
  retained_proposal_ids:z.array(z.string()),
})
function checkIdle(board:Board) {
  if(all(board.project_id,'story_op',board.board_id).some(op=>op.mode==='patch'&&inFlight(op)))
    throw new Problem('PROPOSAL_RUNNING','修改建议仍在生成，请等待结果后再确认分镜','board_id',409)
}
export function checkPending(b:Board,retained:string[]) {
  checkIdle(b)
  const pending=all(b.project_id,'proposal',b.board_id).filter(q=>q.status==='pending')
  if(pending.length!==retained.length||pending.some(q=>!retained.includes(q.proposal_id)))
    throw new Problem('PENDING_CHANGED','待处理建议有变化，请逐项查看或明确沿用当前稿','retained_proposal_ids',409)
}
export function confirmBoard(p:string,id:string,raw:unknown,validate=validateCreative) {
  const data=parse(approval,raw)
  return atomic(()=>{
    const b=get(p,'board',id)
    if(b.input_id!==data.input_id||b.content_hash!==data.content_hash)
      throw new Problem('STALE_BOARD','快照或分镜摘要不匹配，请重新核对','content_hash',409)
    const retained=data.retained_proposal_ids
    checkPending(b,retained)
    validate(b.creative,get(p,'input',b.input_id).input)
    const row:Confirmation={project_id:p,board_id:id,confirmation_id:uid('confirmation'),created_at:now(),
      input_id:b.input_id,content_hash:b.content_hash,retained_proposal_ids:retained}
    return insert('confirmation',row,id)
  })
}
export function requireConfirmation(b:Board,id?:string) {
  const p=b.project_id
  const c=id&&all(p,'confirmation',b.board_id).find(v=>v.confirmation_id===id)
  checkIdle(b)
  if(!c||b.content_hash!==c.content_hash||b.input_id!==c.input_id||!reviewed(c,all(p,'proposal',b.board_id)))
    throw new Problem('CONFIRM_BOARD','请核对当前版本与待处理建议，确认分镜后重新编译','confirmation_id',409)
  return c
}
