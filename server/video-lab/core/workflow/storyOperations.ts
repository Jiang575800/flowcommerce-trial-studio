import { DraftSchema, ProposalSchema, Problem, parse } from '../../contracts/schemas.ts'
import { inFlight, type StoryOperation } from '../../contracts/records.ts'
import { all, atomic, get, insert, inventory, rememberStoryKey, save, storyKey } from '../storage/db.ts'
import { errorInfo, hash, now, uid } from '../common.ts'
import type { Context } from '../storage/trace.ts'
import { draft, propose } from './boards.ts'

export function storyResult(p:string,key:string){
  const row=storyKey(p,key)
  const operation=get(p,'story_op',row?String(row.result):key)
  const result=operation.result_board_id?get(p,'board',operation.result_board_id):
    operation.proposal_id?get(p,'proposal',operation.proposal_id):undefined
  return {operation,result}
}

// 服务端操作与模型请求体分离。相同操作键永久指向同一记录，新的显式重做必须
// 指向上一次已结束的操作。两个窗口即使持有不同的键，也只会开启一次新请求。
export function startStory(ctx:Context,key:string|undefined,raw:unknown,base?:string,repeatOf?:string) {
  if(!key||key.startsWith('story_')||!/^[-\w.:]{1,160}$/.test(key)) throw new Problem('KEY_REQUIRED','请提供本次生成操作的唯一标识','Idempotency-Key',400)
  const {p}=ctx
  const spec=base?{mode:'patch' as const,board_id:base,input_id:get(p,'board',base).input_id,input:parse(ProposalSchema,raw)}
    :draftSpec(raw)
  const fingerprint=hash(spec)
  const registered=atomic(()=>{
    const row=storyKey(p,key)
    if(row){
      if(row.fingerprint!==fingerprint) throw new Problem('IDEMPOTENCY_CONFLICT','同一操作标识不能用于不同的分镜请求','Idempotency-Key',409)
      return {operation:get(p,'story_op',String(row.result)),reused:true}
    }
    const latest=all(p,'story_op').find(op=>op.fingerprint===fingerprint)
    if(latest&&(inFlight(latest)||repeatOf!==latest.operation_id)){
      rememberStoryKey(p,key,latest)
      return {operation:latest,reused:true}
    }
    if(!latest&&repeatOf) throw new Problem('STALE_OPERATION','重做的内容与原操作不一致，请重新核对','operation_id',409)
    get(p,'input',spec.input_id)
    if(spec.board_id) get(p,'board',spec.board_id)
    const operation=insert('story_op',{project_id:p,created_at:now(),operation_id:uid('story'),
      request_id:ctx.request_id,mode:spec.mode,board_id:spec.board_id,input_id:spec.input_id,
      status:'preparing',fingerprint},spec.board_id)
    rememberStoryKey(p,key,operation)
    return {operation,reused:false}
  })
  if(!registered.reused) {
    const op=registered.operation
    setImmediate(()=>{
      void execute(ctx,op,spec.input).catch(()=>{
        // 若 SQLite 已无法写入，保留未决状态。重启核对，不进行第二次供应商调用。
        console.error('无法记录分镜操作结果',op.operation_id)
      })
    })
  }
  return registered
}
function draftSpec(raw:unknown) {
  const input=parse(DraftSchema,raw)
  return {mode:'draft' as const,input_id:input.input_id,board_id:input.parent_board_id,input}
}
async function execute(ctx:Context,op:StoryOperation,input:unknown) {
  const p=ctx.p,id=op.operation_id
  const current=()=>get(p,'story_op',id)
  let httpStatus:number|undefined
  const story:NonNullable<Context['story']>={
    id,received:status=>{httpStatus=status},
    sending:()=>atomic(()=>{
      const row=current()
      if(row.status!=='preparing') throw new Problem('STALE_OPERATION','操作已处理，已阻止发送')
      save('story_op',{...row,status:'running'})
    }),
    // 由创建 Board / Proposal 的同步事务调用，避免崩溃时已存结果却无法找回。
    complete:result=>{
      const row=current()
      if(row.status!=='running') throw new Problem('STALE_OPERATION','操作已结束，请核对记录')
      save('story_op',{...row,...result,status:'succeeded',finished_at:now()})
    },
  }
  try {
    if(op.mode==='draft') await draft({...ctx,story},input)
    else await propose({...ctx,story},op.board_id!,input)
  } catch(e) {
    atomic(()=>{
      const row=current()
      if(!inFlight(row))return
      const error=errorInfo(e)
      const uncertain=row.status==='running'&&(['UPSTREAM_TIMEOUT','UPSTREAM_NETWORK','TIMEOUT','INTERNAL_ERROR'].includes(error.code)||
        error.code==='UPSTREAM_HTTP'&&(httpStatus===undefined||httpStatus>=500||[408,409,499].includes(httpStatus)))
      save('story_op',{...row,finished_at:now(),status:uncertain?'unknown':'failed',error:{...error,retryable:false}})
    })
  }
}
export function recoverStories(){
  for(const project of inventory('project')){
    const p=project.project_id
    atomic(()=>{
      for(const op of all(p,'story_op').filter(inFlight)){
        const sent=op.status==='running'
        save('story_op',{...op,status:sent?'unknown':'failed',finished_at:now(),
          error:new Problem('INTERRUPTED',sent?'服务中断，供应商执行结果未知，请先核对用量。':'请求准备时中断，未发送。').info})
      }
    })
  }
}
