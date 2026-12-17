import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {createHash,randomUUID} from 'node:crypto'
import {setImmediate as tick} from 'node:timers/promises'
import fs from 'node:fs'
import {syncBuiltinESMExports} from 'node:module'
import {cleanup} from './fixture.ts'
import {validateCreative} from '../../server/video-lab/contracts/creative.ts'

const {handle}=await import('../../server/video-lab/service.mjs')
const {all}=await import('../../server/video-lab/core/storage/db.ts')
after(cleanup)
const origin='http://localhost:3344'
const scope={product:'demo-B08JTPNQP1',platform:'amazon',entry:'listing',shop:'a',workspace:'b',variant:'M'}
const listing={sku:'FC-12',original:'B08NC27SNG',market:'US'}

async function client(){
  let cookie='',s:any
  const send=async(name:string,body:any={},err='')=>{
    const req={scope,listing,revision:s?.revision,...body}
    const r=await handle(new Request(origin+'/api/video-generation/lab/'+name,{method:'POST',
      headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify(req)}))
    if(!cookie)cookie=r.headers.get('set-cookie')!.split(';')[0]
    const result=await r.json()
    assert.equal(result.error,err||undefined,name+' '+String(result.error))
    if(!err)s=name==='draft'?{...s,...result}:result
    return result
  }
  const read=(src:string)=>handle(new Request(origin+src,{headers:{cookie}}))
  await send('state')
  const {album,order,defaults,target,creative}=s.preset
  const input={...defaults,product_info:{...defaults.product_info,sku:listing.sku,asin:listing.original},
    target,assets:order.map((k:string)=>album.find((a:any)=>a.asset_id===k))}
  const save=(locks:string[]=[],edits:any={})=>send('save',{input,creative,locks,...edits})
  const board=()=>{
    const b=s.boards.find((b:any)=>b.board_id===s.active)
    return {board:b.board_id,hash:b.content_hash}
  }
  const suggest=(ids:string[]=[],text='开头更亮',info:any={},feedback?:string)=>send('suggest',
    {...board(),archiveVersion:'V2',authorized:true,key:randomUUID(),scopeEdit:{feedback:text,shot_ids:ids,...info},feedback})
  const decide=(accept:boolean,err='')=>send(accept?'accept':'reject',{...board(),proposal:s.proposals[0].proposal_id},err)
  const plan=async()=>{
    await send('approve',{...board(),retained:[]})
    await send('plan',{confirmation:s.approved.confirmation_id})
    return {authorized:true,key:randomUUID(),id:s.plan.plan_id}
  }
  return {send,read,save,suggest,decide,plan,board,input,creative,get s(){return s}}
}

test('完整审片、两次确认、请求防重、拒绝与复用，不触发任何模型',async t=>{
  const external=t.mock.method(globalThis,'fetch',async()=>{throw Error('unexpected transport')})
  const c=await client()
  assert.throws(()=>validateCreative(c.creative,c.input))
  assert.ok(!JSON.stringify(c.s).includes('V2'))
  assert.equal(c.s.videos.length,0)
  await c.save()
  const base=c.board()
  assert.deepEqual(c.s.boards[0].creative.shots.map((s:any)=>s.duration_ms),[4000,3000,4000,2500,3000,3500])
  const request=await c.plan()
  await c.send('submit',{...request,authorized:false},'CONFIRM')
  assert.equal(c.s.runs.length,0)
  await Promise.all([c.send('submit',request),c.send('submit',{...request,key:randomUUID()})])
  await tick()
  await c.send('state')
  assert.equal(c.s.runs.length,1)
  assert.equal(c.s.videos[0]?.version,'V1')
  const one=c.s.videos[0]
  assert.ok(!JSON.stringify(c.s).includes('提包那一镜'))
  await c.send('feedback',{id:one.id,body:{board_id:base.board,shot_ids:[],feedback:'  画面更自然  '}})
  assert.equal(c.s.feedback[0].at_ms,undefined)
  assert.deepEqual(c.s.feedback[0].shot_ids,[])
  assert.equal(c.s.feedback[0].feedback,'  画面更自然  ')
  assert.equal(c.s.proposals.length,0)
  await c.send('adopt',{id:one.id,confirmed:true})
  for(const [at_ms,shot] of [[13490,'S4'],[13500,'S5'],[16490,'S5'],[16500,'S6']] as const){
    await c.send('feedback',{id:one.id,body:{board_id:base.board,at_ms,shot_ids:['S1'],feedback:'开场亮一点'}})
    assert.deepEqual(c.s.feedback[0].candidate_shot_ids,[shot])
  }
  const original=c.s.feedback[0]
  const info={video_id:one.id,at_ms:original.at_ms}
  for(const archiveVersion of [undefined,'V2']){
    await c.send('suggest',{...c.board(),archiveVersion,authorized:true,key:randomUUID(),
      scopeEdit:{feedback:'第一镜再亮一些',shot_ids:['S1'],...info}},'CUT_MISMATCH')
  }
  assert.equal(c.s.proposals.length,0)
  await c.suggest(['S5'],'查看历史修改',info,original.feedback_id)
  const q=c.s.proposals[0]
  assert.deepEqual(q.scope.shot_ids,['S5'])
  assert.equal(q.scope.feedback,'查看历史修改')
  assert.equal(q.feedback_id,original.feedback_id)
  assert.ok(q.changes.length&&q.changes.every((a:any)=>a.shot_ids.join()==='S5'))
  assert.equal(c.s.boards.length,1)
  await c.decide(false)
  assert.equal(c.s.active,base.board)
  await c.suggest(['S5'],'恢复归档剪辑',info,original.feedback_id)
  await c.decide(true)
  assert.equal(c.s.boards.length,2)
  assert.equal(c.s.boards[0].parent_board_id,base.board)
  assert.deepEqual(c.s.boards[0].changed,['S5'])
  assert.equal(c.s.approved,null)
  assert.equal(c.s.videos.length,1)
  await c.send('submit',request)
  assert.equal(c.s.runs.length,1)
  await c.send('submit',{...request,key:randomUUID()},'STALE_PLAN')
  const v2=await c.plan()
  assert.equal(c.s.videos.length,1)
  assert.equal(c.s.plan.parts.filter((p:any)=>p.reuse).length,5)
  await c.send('submit',v2)
  await tick()
  await c.send('state')
  assert.deepEqual(c.s.videos.map((v:any)=>v.version),['V2','V1'])
  assert.equal(c.s.adopted,one.id)
  const two=c.s.videos[0]
  await c.send('adopt',{id:two.id,confirmed:true})
  assert.equal(c.s.adopted,two.id)
  for(const v of [one,two]){
    const file=await c.read(v.src)
    assert.equal(file.status,200)
    assert.equal(createHash('sha256').update(Buffer.from(await file.arrayBuffer())).digest('hex'),v.sha256)
    assert.equal((await (await client()).read(v.src)).status,403)
  }
  await c.save([],{...base})
  await c.suggest([])
  await c.decide(true)
  assert.equal(c.s.boards.length,2)
  await c.send('submit',await c.plan())
  assert.equal(c.s.runs.length,2)
  assert.equal(external.mock.callCount(),0)
  assert.equal(all(c.s.p,'attempt').length,0)
})

test('来源与作用域隔离，已有通用草稿和旧版均保留',async()=>{
  const c=await client(),p=c.s.p
  assert.equal((await c.send('state',{listing:{...listing,sku:'My revised SKU'}})).p,p)
  for(const extra of [{listing:{...listing,market:'JP'}},
    {listing:{...listing,original:'B08NC27SN'}},{scope:{...scope,product:'other'}},
    {scope:{...scope,platform:'tiktok'}},{scope:{...scope,entry:'promotion'}}]){
    assert.ok(!(await c.send('state',extra)).exactTiming)
  }
  for(const key of ['workspace','shop','variant'])assert.notEqual((await c.send('state',{scope:{...scope,[key]:'other'}})).p,p)
  await c.send('state',{listing:null})
  assert.equal(c.s.preset.creative.shots.length,3)
  await c.send('draft',{listing:null,draft:{note:'old'}})
  await c.send('state')
  assert.equal(c.s.p,p)
  assert.ok(!c.s.draft)
  assert.equal((await c.send('state',{listing:null})).draft.note,'old')
})

test('自由修改的分镜不能取得定稿候选或使用成片',async()=>{
  const c=await client()
  const creative=structuredClone(c.creative)
  creative.shots[1].title='另一份镜头'
  await c.save([],{creative})
  assert.equal(c.s.canProduce,false)
  await c.send('suggest',{...c.board(),authorized:true,key:randomUUID(),scopeEdit:{feedback:'调整'}},'CUT_MISMATCH')
  assert.equal(c.s.proposals.length,0)
})

test('锁定仍能查看建议，禁止越过锁定和并发草稿检查',async()=>{
  const c=await client()
  await c.save(['S5'])
  await c.suggest(['S5'])
  assert.equal(c.s.proposals[0].locked,true)
  await c.decide(true,'LOCKED')
  assert.equal(c.s.boards.length,1)
  await c.save([],{...c.board()})
  await c.suggest([])
  const stale=c.s.revision
  await c.send('draft',{draft:{note:'another tab'}})
  await c.send('accept',{...c.board(),proposal:c.s.proposals[0].proposal_id,revision:stale},'STALE_BOARD')
  await c.send('state')
  assert.equal(c.s.draft.note,'another tab')
  assert.equal(c.s.videos.length,0)
})

test('源文件暂时缺失时保留任务，可以重试并且不会转向外部服务',async t=>{
  const c=await client()
  await c.save()
  const req=await c.plan()
  const orig=fs.statSync
  const missing=t.mock.method(fs,'statSync',function(path:any,...args:any[]){
    if(String(path).endsWith('/media/V1.mp4'))throw Error('missing')
    return orig(path,...args)
  })
  syncBuiltinESMExports()
  try{
    await c.send('submit',req)
    await tick()
    await c.send('state')
    assert.equal(c.s.runs[0].status,'assembly_failed')
    assert.equal(c.s.videos.length,0)
  }finally{missing.mock.restore();syncBuiltinESMExports()}
  await c.send('retry',{p:c.s.p,id:c.s.runs[0].id,key:randomUUID(),authorized:true})
  await tick()
  await c.send('state')
  assert.equal(c.s.videos[0].version,'V1')
  assert.equal(c.s.runs.length,1)
  assert.equal(all(c.s.p,'attempt').length,0)
})
