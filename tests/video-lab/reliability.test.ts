import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { Problem, ProposalSchema, type Patch } from '../../server/video-lab/contracts/schemas.ts'
import { inFlight, type Board, type Proposal, type StoryOperation } from '../../server/video-lab/contracts/records.ts'
import { board, creative, p, meta, cleanup } from './fixture.ts'

after(cleanup)
const {get,all,insert,atomic}=await import('../../server/video-lab/core/storage/db.ts')
const {config}=await import('../../server/video-lab/core/config.ts')
const {writeDraft,readDraft,consumeDraft,confirmBoard,requireConfirmation}=await import('../../server/video-lab/core/workflow/edits.ts')
const {revise,dismissProposal,proposalHistory}=await import('../../server/video-lab/core/workflow/boards.ts')
const {startStory,storyResult,recoverStories}=await import('../../server/video-lab/core/workflow/storyOperations.ts')
const ctx=()=>({p,request_id:randomUUID()})
const code=(name:string)=>(e:unknown)=>e instanceof Problem&&e.info.code===name
const changes=(title:string)=>({...structuredClone(creative),title})
const scratch=()=>({
  project_id:p,scratch_id:randomUUID(),revision:0,board_id:board.board_id,input_id:board.input_id,base_hash:board.content_hash,
  data:{edit:{id:board.board_id,input_id:board.input_id,creative:changes('草稿'),locks:['t1'],
    fieldLocks:[{shot_id:'t0',field:'camera'}]},advice:'还没提交',requirements:'',authShots:['t2'],fields:['goal'],globalEdit:false},
})
const branch=(id:string)=>insert('board',{...board,board_id:id,parent_board_id:board.board_id,content_hash:id},board.input_id)
const scope=ProposalSchema.parse({feedback:'调整机位',shot_ids:['t1'],allowed_fields:['camera']})
function patch(b:Board):Patch {
  return {base_board_id:b.board_id,target_shot_ids:['t1'],questions:[],conflicts:[],related:[],
    changes:[{shot_id:'t1',field:'camera',value:'new',reason:'调整'}]}
}
function proposal(b:Board,extra:Partial<Proposal>={}){
  return insert('proposal',{...meta,board_id:b.board_id,proposal_id:randomUUID(),input_id:b.input_id,
    base_hash:b.content_hash,status:'pending',scope,patch:patch(b),...extra},b.board_id)
}
const accept=(b:Board,q:Proposal,extra={})=>revise(ctx(),b.board_id,{base_hash:b.content_hash,proposal_id:q.proposal_id,patch:q.patch,...extra})
const approval=(b:Board,retained_proposal_ids:string[]=[])=>({confirmed:true,input_id:b.input_id,content_hash:b.content_hash,retained_proposal_ids})

test('临时稿保留中间输入、动作、顺序、字幕、引用、锁和自然语言，不生成正式版本',()=>{
  const d=scratch(),c=d.data.edit.creative
  c.shots.reverse()
  c.shots[0].duration_ms=0
  c.shots[0].beats=[{at_ms:0,action:''}]
  c.subtitles.push({cue_id:'new',shot_id:'t5',text:'',in_ms:0,out_ms:2})
  const count=all(p,'board').length
  const saved=writeDraft(p,'root',d)
  assert.deepEqual(readDraft(p,'root',d.scratch_id).data,d.data)
  assert.equal(all(p,'board').length,count)
  assert.throws(()=>writeDraft(p,'root',{...d,project_id:'other'}),code('DRAFT_BASE'))
  assert.throws(()=>writeDraft(p,'root',{...d,base_hash:'bad'}),code('DRAFT_BASE'))
  assert.throws(()=>writeDraft(p,'root',{...d,data:{...d.data,edit:{...d.data.edit,input_id:'missing'}}}),code('NOT_FOUND'))
  assert.throws(()=>readDraft('other','root',saved.scratch_id),code('NOT_FOUND'))
  assert.throws(()=>readDraft(p,branch('another').board_id,saved.scratch_id),code('DRAFT_BASE'))
})
test('双窗口旧修订号无法覆盖或删除，新稿保存失败时事务回滚，成功只清除选中草稿',async()=>{
  const a=scratch(), other=writeDraft(p,'root',scratch())
  const first=writeDraft(p,'root',a)
  const next=writeDraft(p,'root',{...a,revision:first.revision,data:{...a.data,advice:'更新'}})
  const old={scratch_id:first.scratch_id,revision:first.revision}
  assert.throws(()=>writeDraft(p,'root',{...a,...old}),code('DRAFT_CONFLICT'))
  assert.throws(()=>atomic(()=>consumeDraft(board,old)),code('DRAFT_CONFLICT'))
  const saved=all(p,'board').length
  const args={base_hash:board.content_hash,creative:next.data.edit.creative,scratch:old,
    locked_shot_ids:next.data.edit.locks,locked_fields:next.data.edit.fieldLocks}
  await assert.rejects(revise(ctx(),'root',args),code('DRAFT_CONFLICT'))
  assert.equal(all(p,'board').length,saved)
  args.scratch.revision=next.revision
  await assert.rejects(revise(ctx(),'root',{...args,creative:{...creative,shots:[]}}),code('VALIDATION_ERROR'))
  assert.deepEqual(readDraft(p,'root',a.scratch_id).data,next.data)
  const candidate=proposal(board)
  await assert.rejects(accept(board,candidate,{scratch:args.scratch}),code('DRAFT_MISMATCH'))
  assert.equal(get(p,'proposal',candidate.proposal_id).status,'pending')
  const b=await revise(ctx(),'root',args)
  assert.equal(b.parent_board_id,'root')
  assert.throws(()=>get(p,'scratch',a.scratch_id),code('NOT_FOUND'))
  assert.equal(get(p,'scratch',other.scratch_id).revision,1)
})
test('多份候选分别处理，接受和创建原子提交，重复接受返回同一版本',async()=>{
  const b=branch('choices'),one=proposal(b),two=proposal(b),three=proposal(b)
  assert.equal(proposalHistory(p,[b],b.board_id).filter(q=>q.status==='pending').length,3)
  const n=all(p,'board').length
  await assert.rejects(accept(b,one,{scratch:{scratch_id:randomUUID(),revision:1}}),code('DRAFT_CONFLICT'))
  assert.equal(get(p,'proposal',one.proposal_id).status,'pending')
  const [x,y]=await Promise.all([accept(b,one),accept(b,one)])
  assert.equal(x.board_id,y.board_id)
  assert.equal(all(p,'board').length,n+1)
  assert.equal(x.parent_board_id,b.board_id)
  assert.deepEqual(get(p,'board',b.board_id),b)
  assert.equal(get(p,'proposal',one.proposal_id).accepted_board_id,x.board_id)
  assert.ok(get(p,'proposal',one.proposal_id).processed_at)
  for(const [q,status] of [[two,'rejected'],[three,'expired']] as const){
    const args={status,base_hash:b.content_hash}
    dismissProposal(p,b.board_id,q.proposal_id,args)
    assert.equal(dismissProposal(p,b.board_id,q.proposal_id,args).status,status)
    await assert.rejects(accept(b,q),code('PROPOSAL_CLOSED'))
  }
  assert.throws(()=>dismissProposal(p,b.board_id,one.proposal_id,{status:'rejected',base_hash:b.content_hash}),code('PROPOSAL_CLOSED'))
  assert.equal(proposalHistory(p,[b],b.board_id).length,3)
})
test('历史无状态建议不推断为待处理，换分支、修改范围、锁定与业务校验仍生效',async()=>{
  const b=branch('history-old')
  const old=insert('proposal',{...meta,board_id:b.board_id,proposal_id:'old',scope,patch:patch(b)},b.board_id)
  assert.equal(proposalHistory(p,[b],b.board_id)[0].status,undefined)
  await assert.rejects(accept(b,old))
  const q=proposal(b)
  await assert.rejects(accept(board,q),code('PATCH_NOT_ACCEPTABLE'))
  await assert.rejects(accept(b,q,{base_hash:'stale'}),code('STALE_BOARD'))
  await assert.rejects(accept(b,proposal(b,{scope:{...scope,shot_ids:['t0']}})),code('PATCH_SCOPE'))
  const locked=insert('board',{...b,board_id:'locked',locked_fields:[{shot_id:'t1',field:'camera'}]},b.input_id)
  await assert.rejects(accept(locked,proposal(locked)),code('LOCKED'))
  const invalid=patch(b)
  invalid.changes[0].value=0
  await assert.rejects(accept(b,proposal(b,{patch:invalid})),code('VALIDATION_ERROR'))
})
test('早期协议只读保留原始建议和授权，缺少处理证据不会影响确认',()=>{
  const b=branch('legacy-v02')
  const early={...meta,board_id:b.board_id,proposal_id:'early',scope:{feedback:'旧意见',shot_ids:['t1'],allowed_fields:['camera']},
    patch:{base_board_id:b.board_id,changes:[{shot_id:'t1',field:'camera',value:'old'}],conflicts:[]}}
  insert('proposal',early as unknown as Proposal,b.board_id)
  const [view]=proposalHistory(p,[b],b.board_id)
  assert.ok(view.invalid_reason)
  assert.equal(view.status,undefined)
  assert.deepEqual(view.patch,early.patch)
  confirmBoard(p,b.board_id,approval(b))
  assert.deepEqual(get(p,'proposal','early'),early)
})
test('清理临时稿需要对应版本，失效候选不允许跨项目使用',async()=>{
  const entry=writeDraft(p,'root',scratch())
  const ref={scratch_id:entry.scratch_id,revision:entry.revision}
  const other=branch('other-draft')
  assert.throws(()=>atomic(()=>consumeDraft(other,ref)),code('DRAFT_CONFLICT'))
  assert.ok(readDraft(p,'root',entry.scratch_id))
  atomic(()=>consumeDraft(board,ref))
  assert.throws(()=>writeDraft(p,'root',{...scratch(),...ref}),code('DRAFT_CONFLICT'))
  const q=proposal(other,{base_hash:'invalid'})
  assert.ok(proposalHistory(p,[other],other.board_id)[0].invalid_reason)
  assert.throws(()=>dismissProposal('wrong',other.board_id,q.proposal_id,{base_hash:other.content_hash,status:'expired'}),code('NOT_FOUND'))
  dismissProposal(p,other.board_id,q.proposal_id,{base_hash:other.content_hash,status:'expired'})
  await assert.rejects(accept(other,q),code('PATCH_NOT_ACCEPTABLE'))
  assert.equal(get(p,'proposal',q.proposal_id).status,'expired')
})
test('确认精确匹配待处理集合和正式版，新增建议会阻止旧确认继续编译，派生不继承',async()=>{
  const b=branch('reviewed'),one=proposal(b)
  const yes=approval(b,[one.proposal_id])
  assert.throws(()=>confirmBoard(p,b.board_id,approval(b)),code('PENDING_CHANGED'))
  assert.throws(()=>confirmBoard(p,b.board_id,{...yes,input_id:'other'}),code('STALE_BOARD'))
  assert.throws(()=>confirmBoard(p,b.board_id,{...yes,confirmed:false}))
  assert.throws(()=>requireConfirmation(b),code('CONFIRM_BOARD'))
  const c=confirmBoard(p,b.board_id,yes)
  assert.equal(requireConfirmation(b,c.confirmation_id).content_hash,b.content_hash)
  assert.equal(get(p,'proposal',one.proposal_id).status,'pending')
  const next=await revise(ctx(),b.board_id,{base_hash:b.content_hash,creative:changes('second')})
  assert.throws(()=>requireConfirmation(next,c.confirmation_id),code('CONFIRM_BOARD'))
  assert.equal(all(p,'confirmation',next.board_id).length,0)
  const two=proposal(b)
  assert.throws(()=>requireConfirmation(b,c.confirmation_id),code('CONFIRM_BOARD'))
  await assert.rejects(revise(ctx(),b.board_id,{base_hash:b.content_hash,creative:changes('third'),reviewed_ids:[one.proposal_id]}),code('PENDING_CHANGED'))
  const again=confirmBoard(p,b.board_id,approval(b,[one.proposal_id,two.proposal_id]))
  assert.notEqual(again.confirmation_id,c.confirmation_id)
  assert.deepEqual(get(p,'board',b.board_id),b)
  const other=new DatabaseSync(join(config.dbDir,'lab.sqlite'),{readOnly:true})
  try{
    const found=other.prepare("SELECT body FROM records WHERE kind='confirmation' AND id=?").get(again.confirmation_id)
    assert.deepEqual(JSON.parse(String(found?.body)),again)
  } finally {other.close()}
})

// 仅测试进程替换传输层，使用隔离存储。任何传输都止于内存。
function offline(){
  config.deepseek.key='offline-test-no-network'
}
const completion=(v:unknown)=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(v)}}],usage:{total_tokens:10}})
async function until(id:string,state:StoryOperation['status']){
  for(let i=0;i<200;i++){
    const row=storyResult(p,id).operation
    if(row.status===state)return row
    if(!inFlight(row))break
    await wait(8)
  }
  assert.fail(JSON.stringify(storyResult(p,id).operation))
}
test('首稿和完整重写同时提交、断连取回、显式另开一轮，调用次数可核对',async t=>{
  let release!:()=>void
  const gate=new Promise<void>(resolve=>{release=resolve})
  const provider=t.mock.method(globalThis,'fetch',async()=>{await gate;return completion(changes('返回稿'))})
  offline()
  const req={input_id:'input',requirements:'test'}
  assert.throws(()=>startStory(ctx(),undefined,req),code('KEY_REQUIRED'))
  const first=startStory(ctx(),'ui-a',req)
  const op=first.operation.operation_id
  assert.equal(first.operation.status,'preparing')
  assert.equal(startStory(ctx(),'ui-a',req).operation.operation_id,op)
  assert.throws(()=>startStory(ctx(),'ui-a',{...req,requirements:'different'}),code('IDEMPOTENCY_CONFLICT'))
  await until(op,'running')
  assert.equal(startStory(ctx(),'ui-b',req).operation.operation_id,op)
  assert.equal(provider.mock.callCount(),1)
  release()
  const finished=await until('ui-b','succeeded')
  assert.deepEqual(storyResult(p,op).result,storyResult(p,'ui-a').result)
  assert.equal(get(p,'board',finished.result_board_id!).creative.title,'返回稿')
  assert.equal(startStory(ctx(),'lost',req).operation.operation_id,op)
  const second=startStory(ctx(),'explicit',req,undefined,op)
  assert.equal(second.reused,false)
  assert.equal(startStory(ctx(),'race',req,undefined,op).operation.operation_id,second.operation.operation_id)
  await until('explicit','succeeded')
  assert.equal(startStory(ctx(),'ui-b',req).operation.operation_id,op)
  const rewrite={...req,parent_board_id:board.board_id}
  startStory(ctx(),'rewrite',rewrite)
  startStory(ctx(),'rewrite-copy',rewrite)
  const end=await until('rewrite-copy','succeeded')
  assert.equal(get(p,'board',end.result_board_id!).parent_board_id,'root')
  assert.equal(provider.mock.callCount(),3)
  const trace=all(p,'trace').find(t=>t.request_id===finished.request_id)!
  assert.ok(trace.response&&trace.api_started_at&&trace.api_elapsed_ms!==undefined)
})
test('局部修改发送前登记，刷新可重取完整原建议，执行中不能确认',async t=>{
  const b=branch('patch-request')
  const provider=t.mock.method(globalThis,'fetch',async()=>completion(patch(b)))
  offline()
  const first=startStory(ctx(),'patch-1',scope,b.board_id)
  assert.throws(()=>confirmBoard(p,b.board_id,approval(b)),code('PROPOSAL_RUNNING'))
  assert.equal(startStory(ctx(),'patch-2',scope,b.board_id).operation.operation_id,first.operation.operation_id)
  const done=await until('patch-2','succeeded')
  const q=get(p,'proposal',done.proposal_id!)
  assert.equal(q.status,'pending')
  assert.equal(q.operation_id,first.operation.operation_id)
  assert.deepEqual(storyResult(p,'patch-2').result,q)
  assert.deepEqual(proposalHistory(p,[b],b.board_id)[0].patch,patch(b))
  assert.equal(provider.mock.callCount(),1)
})
test('超时、断网及上游 5xx 保留未知，非法正文明确失败，全部不自动重试',async t=>{
  const provider=t.mock.method(globalThis,'fetch',async():Promise<Response>=>{throw new DOMException('timeout','TimeoutError')})
  offline()
  for(const [i,state] of (['unknown','unknown','unknown','failed'] as const).entries()){
    if(i===1)provider.mock.mockImplementationOnce(async()=>{throw new TypeError('offline')})
    if(i===2)provider.mock.mockImplementationOnce(async()=>new Response('busy',{status:503}))
    if(i===3)provider.mock.mockImplementationOnce(async()=>completion({bad:true}))
    const args={input_id:'input',requirements:'error'+i}
    const k='op-error-'+i
    startStory(ctx(),k,args)
    const row=await until(k,state)
    assert.equal(row.error?.retryable,false)
    assert.equal(startStory(ctx(),k+'-copy',args).operation.operation_id,row.operation_id)
    assert.equal(provider.mock.callCount(),i+1)
  }
})
test('服务中断时未发出与已发出分别恢复，持久结果不重新执行',t=>{
  const provider=t.mock.method(globalThis,'fetch',async()=>{throw Error('offline')})
  for(const status of ['preparing','running'] as const){
    insert('story_op',{...meta,status,operation_id:status,request_id:status,input_id:'input',fingerprint:status,mode:'draft'})
  }
  recoverStories()
  recoverStories()
  assert.equal(storyResult(p,'preparing').operation.status,'failed')
  assert.equal(storyResult(p,'running').operation.status,'unknown')
  assert.equal(provider.mock.callCount(),0)
})
