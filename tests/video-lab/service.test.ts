import {test} from 'node:test'
import assert from 'node:assert/strict'
import './fixture.ts'
import {handle} from '../../server/video-lab/service.mjs'
const base='http://localhost:3333'
const scope={workspace:'a',shop:'shop',product:'bag',variant:'M',platform:'amazon',entry:'listing'}
const post=(name,body={},cookie='',origin=base)=>handle(new Request(base+'/api/video-generation/lab/'+name,
  {method:'POST',headers:{'Content-Type':'application/json',origin,cookie},body:JSON.stringify({scope,...body})}))
test('独立工作区及维度隔离、草稿并发、跨站拒绝与付费门禁',async()=>{
  const res=await post('state'),cookie=res.headers.get('set-cookie')!.split(';')[0]
  const data=await res.json()
  assert.equal(data.revision,0)
  assert.equal((await post('draft',{revision:0,draft:{note:'first'}},cookie)).status,200)
  assert.equal((await post('draft',{revision:0,draft:{note:'second'}},cookie)).status,409)
  assert.equal((await (await post('state',{},cookie)).json()).draft.note,'first')
  for(const [k,v] of Object.entries({...scope,platform:'tiktok',entry:'promotion'})){
    const next=await (await post('state',{scope:{...scope,[k]:['platform','entry'].includes(k)?v:v+'2'}},cookie)).json()
    assert.notEqual(next.p,data.p)
    assert.ok(!next.draft)
  }
  assert.notEqual((await (await post('state')).json()).p,data.p)
  assert.equal((await post('draft',{},cookie,'https://external.invalid')).status,403)
  for(const cmd of ['suggest','generate','submit','retry','reconcile','adopt']){
    assert.equal((await (await post(cmd,{},cookie)).json()).error,'CONFIRM')
  }
})

import {after} from 'node:test'
import {input,creative,cleanup,options} from './fixture.ts'
import {setTimeout as wait} from 'node:timers/promises'
after(cleanup)
test('接口修订只在接受后写入版本，试片与整片独立，重复编译不可重复提交',async t=>{
  const {config}=await import('../../server/video-lab/core/config.ts')
  const {insert,get,all}=await import('../../server/video-lab/core/storage/db.ts')
  const res=await post('state'),cookie=res.headers.get('set-cookie')!.split(';')[0]
  const call=async(name,payload={})=>{
    const body=await (await post(name,payload,cookie)).json()
    assert.equal(body.error,undefined,name+' '+body.error)
    return body
  }
  const source=await call('save',{revision:0,creative,locks:[],input:{...input,product_title:'Product',target:{...input.target,market:'US',language:'en'}}})
  const {p,active:board,revision}=source,hash=source.boards[0].content_hash
  const result={base_board_id:board,target_shot_ids:['t0'],questions:[],conflicts:[],related:[],
    changes:[{shot_id:'t0',field:'camera',value:'Closer',reason:'Show texture'}]}
  const stub=t.mock.method(globalThis,'fetch',async()=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(result)}}]}))
  config.deepseek.key='offline-test-no-network'
  await call('suggest',{board,key:'once',authorized:true,scopeEdit:{feedback:'Show texture',shot_ids:['t0']}})
  for(let i=0;i<100&&!all(p,'proposal').length;i++)await wait(10)
  const candidate=await call('state')
  assert.equal(candidate.active,board)
  assert.equal(candidate.proposals[0].changes[0].after,'Closer')
  const accepted=await call('accept',{board,hash,revision,proposal:candidate.proposals[0].proposal_id})
  assert.notEqual(accepted.active,board)
  assert.equal(accepted.boards[0].creative.shots[0].camera,'Closer')
  const confirmed=await call('approve',{board:accepted.active,hash:accepted.boards[0].content_hash,revision:accepted.revision})
  const confirmation=confirmed.approved.confirmation_id
  const trial=await call('plan',{confirmation,options,shot:'t0'})
  assert.equal(trial.plan.parts.length,1)
  const full=await call('plan',{confirmation,options})
  assert.ok(full.plan.parts.length>1)
  assert.equal(all(p,'run').length,0)
  const plan=get(p,'plan',full.plan.plan_id)
  insert('run',{project_id:p,run_id:'pending',created_at:new Date().toISOString(),plan_id:plan.plan_id,status:'queued',board_id:accepted.active,
    confirmed_at:'',video_id:null,plan_hash:plan.plan_hash,pending:[]},plan.plan_id)
  const duplicate=await call('plan',{confirmation,options})
  const attempt=await post('submit',{authorized:true,key:'retry',id:duplicate.plan.plan_id},cookie)
  assert.equal((await attempt.json()).error,'ALREADY_CONFIRMED')
  assert.equal(stub.mock.callCount(),1)
  assert.equal(all(p,'run').length,1)
  config.deepseek.key=''
})
