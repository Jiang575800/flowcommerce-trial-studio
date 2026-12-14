import type { Creative, FieldLock, Input, Model, Patch, ProposalInput, ErrorInfo, GenerationBody, RouterBody, capabilities } from './schemas.ts'

type RecordBase = {project_id:string; created_at:string}
export type Project = RecordBase & {subject_key:string; adopted_video_id:string|null
  trial?:{project_id:string;board_id:string;input_id:string;shot_id:string;duration_ms:number}}
export type Snapshot = RecordBase & {input_id:string; input:Input}
export type Board = RecordBase & {
  board_id:string; input_id:string; parent_board_id:string|null; source_video_id:string|null
  locked_fields?:FieldLock[]; feedback_id?:string
  creative:Creative; content_hash:string; locked_shot_ids:string[]; source:'deepseek'|'manual'|'patch'
}
export type Proposal = RecordBase & {
  proposal_id:string; board_id:string; scope:ProposalInput; patch:Patch
  // 旧记录缺失处理状态，不能据此判断之前是否已经应用。
  status?:'pending'|'accepted'|'rejected'|'expired'
  input_id?:string; base_hash?:string; processed_at?:string; accepted_board_id?:string; operation_id?:string
}
export type ProposalView = Proposal & {changes:import('./creative.ts').Change[]; invalid_reason?:string}
export type Confirmation = RecordBase & {
  confirmation_id:string; board_id:string; input_id:string; content_hash:string
  retained_proposal_ids:string[]
}
export type StoryOperation = RecordBase & {
  operation_id:string; request_id:string; fingerprint:string; mode:'draft'|'patch'
  board_id?:string; input_id:string; status:'preparing'|'running'|'succeeded'|'failed'|'unknown'
  finished_at?:string; error?:ErrorInfo; result_board_id?:string; proposal_id?:string
}
export function inFlight(op:StoryOperation){return op.status==='preparing'||op.status==='running'}
export function reviewed(c:Confirmation,proposals:Proposal[]){
  return !proposals.some(q=>q.board_id===c.board_id&&q.status==='pending'&&!c.retained_proposal_ids.includes(q.proposal_id))
}
export type ReferenceInfo={asset_id:string;revision:string;role:'core'|'detail';order:number;transport:'Base64'|'HTTPS'
  mime?:string;width?:number;height?:number;bytes?:number;sha256?:string;url_sha256?:string}
export type RequestInfo={request_bytes:number;images:ReferenceInfo[]}
export type Unit = {
  request_info?:RequestInfo
  unit_id:string; ordinal:number; shot_ids:string[]; requested_ms:number
  local_windows:{shot_id:string;start_ms:number;end_ms:number}[]
  ordered_refs:{asset_id:string;revision:string}[]; prompt:string; visual_hash:string
  reuse_clip_id:string|null; reason:string; impact:string; locked_conflicts:string[]
}
export type Plan = RecordBase & {
  plan_id:string; plan_hash:string; confirmation_id?:string; board_id:string; input_id:string; base_video_id:string|null
  model:Model; resolution:string; compiler_version:string; config_hash:string; structure_hash:string
  source_video_id?:string|null; comparison?:import('./comparison.ts').RoundSummary
  prior_plan_id?:string|null; generated_ms?:number; model_calls?:number
  force_shot_ids:string[]; units:Unit[]; requests:(GenerationBody|RouterBody|null)[]; blockers:ErrorInfo[]
  affected_shot_ids:string[]; inherited_from:string|null
}
export type Run = RecordBase & {
  run_id:string; plan_id:string; plan_hash:string; board_id:string; confirmed_at:string
  video_id:string|null; pending:string[]; finished_at?:string; error?:ErrorInfo
  status:'queued'|'running'|'partial_failed'|'assembling'|'assembly_failed'|'succeeded'|'needs_review'
}
export type Frozen = RecordBase & {
  run_id:string; snapshot:Snapshot; board:Board; plan:Plan
  settings:{provider:string;model:Model;resolution:string;compiler_version:string;config_hash:string}
}
export type Attempt = RecordBase & {
  attempt_id:string; run_id:string; unit_id:string; task_id:string|null; clip_id:string|null
  status:'submitting'|'unknown'|'queued'|'running'|'downloading'|'succeeded'|'failed'
  provider_status?:string; error_code?:string; progress?:number|string|null; error?:ErrorInfo
  polling_url?:string; generation_id?:string; usage?:{cost?:number|null;is_byok?:boolean|null}
  submitted_at?:string; completed_at?:string; downloaded_at?:string; failure_stage?:'submit'|'query'|'download'
  finished_at?:string; recoverable_task?:boolean
}
export type Media = {file_key:string; measured_ms:number; fps?:number; bytes:number; sha256:string; width:number; height:number}
export type Clip = RecordBase & Media & {
  clip_id:string; attempt_id:string; visual_hash:string; subject_key:string; run_id:string; unit_id:string
}
export type Video = RecordBase & Media & {
  video_id:string; run_id:string; board_id:string
  segments:{unit_id:string;clip_id:string;start_ms:number;end_ms:number}[]
}
export type Feedback = RecordBase & {
  feedback_id:string; board_id:string; video_id:string; unit_id?:string; at_ms?:number; candidate_shot_ids?:string[]; shot_ids:string[]; feedback:string
}
export const steps=['输入','分镜','修订','分组','编译','任务','拼接','审片'] as const
export type Step = typeof steps[number]
export type Trace = RecordBase & {
  trace_id:string; request_id:string; step:Step; action:string; status:'running'|'succeeded'|'failed'
  input_id?:string; board_id?:string; plan_id?:string; run_id?:string; video_id?:string
  attempt_id?:string; unit_id?:string; shot_ids?:string[]
  input?:unknown; output?:unknown; request?:unknown; response?:unknown; changes?:unknown; error?:ErrorInfo
  validation?:import('./vision.ts').ModelValidation
  api_started_at?:string; api_elapsed_ms?:number
  finished_at?:string; elapsed_ms?:number
}
export type ConfigStatus = {
  capabilities:typeof capabilities; deepseek:{model:string; missing:string[]}
  openrouter:{model:Model;resolution:string;missing:string[];poll_ms:number}
  ng:{model:Model;resolution:string;missing:string[]}; concurrency:number; poll_ms:number
  media:{ffmpeg:boolean;ffprobe:boolean}; prompt_version:string
}
export type ProjectView = {
  project:Project; snapshots:Snapshot[]; boards:Board[]; plans:Plan[]; runs:Run[]
  videos:Video[]; feedback:Feedback[]
  proposals:ProposalView[]; confirmations:Confirmation[]; operations:StoryOperation[]; drafts:import('./scratch.ts').Scratch[]
  selected:{input_id:string|null;board_id:string|null;run_id:string|null;video_id:string|null}
}
export type RunDetail = {run:Run; plan:Plan; attempts:Attempt[]; clips:Clip[]; video:Video|null; traces:Trace[]}
export type ProjectIndex = Project & {product_title?:string}
export type ProposalResult = {proposal_id:string; patch:Patch; candidate:Creative; conflicts:string[]; changes:import('./creative.ts').Change[]}
export const unitLabel=(unit:Unit)=>'G'+String(unit.ordinal).padStart(2,'0')
export const seconds=(ms:number)=>Number((ms/1000).toFixed(3))+' s'

export function retryAction(a:Attempt){
  if(a.status!=='failed')return
  if(a.task_id&&!['failed','cancelled','expired'].includes(a.provider_status??''))
    return a.failure_stage==='download'||['succeeded','completed'].includes(a.provider_status??'')?'download':'query'
  return 'generate'
}
