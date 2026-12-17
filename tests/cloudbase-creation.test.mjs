import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes,randomUUID} from 'node:crypto'
import {existsSync} from 'node:fs'
import sharp from 'sharp'
import {createService} from '../server/creation/service.mjs'
import {cloudStore,Changed} from '../server/creation/cloud-store.mjs'
import {cloudPublisher} from '../server/creation/cloud-publisher.mjs'
import {isCloud,serverKey} from '../server/creation/config.mjs'
import {sha} from '../server/creation/domain.mjs'

import {backend} from './fixtures/creation-cloud-app.mjs'

const key={product:'fc-13',variant:'standard',shop:'shop',purpose:'outreach',campaign:'direct',platform:'amazon',locale:'en',market:'US'}
const seed={key,snap:{name:'Sample kit',facts:{},sources:[],ratio:'16:9'},
  blocks:[{section:'creators',kind:'creator',label:'@demo',id:'C1',fields:{invite:'Would you like to work together?',brief:'Film the kit.'}}]}
const env={TCB_ENV:'fixture',FC_CREATION_BUDGET_CNY:'0.16',NODE_ENV:'production'}
const token=randomBytes(32).toString('hex')
function request(service,cookie=token){
  return async(path,body,status=200)=>{
    const res=await service.handle(new Request('https://example.invalid/api/creation/v1/'+path,{
      method:body?'POST':'GET',headers:{cookie:'fc_workspace='+cookie,'content-type':'application/json'},
      body:body&&JSON.stringify({operationId:randomUUID(),...body})}))
    assert.equal(res.status,status,path+' '+res.status)
    return res.headers.get('content-type').includes('json')?res.json():Buffer.from(await res.arrayBuffer())
  }
}
const grant=app=>app.rows.set('grant-'+sha(token).slice(0,24),{owner:sha(token),spend:true,expires:Date.now()+100000})
const api={account:async()=>({allowed:['text'],available:1000000})}
async function pending(app,workerApi=api){
  grant(app)
  const svc=createService(env,{app,manual:true,api:workerApi}),call=request(svc)
  const {scope,head}=await call('resolve',seed),path='scopes/'+scope+'/'
  const spec={revision:head,mode:'edit',section:'creators',ids:['C1'],field:'invite',instruction:'Shorten it'}
  const {id}=await call(path+'plans',{spec})
  await call(path+'jobs',{plan:id},403)
  const job=await call(path+'jobs',{plan:id,consent:true})
  assert.equal((await call(path+'jobs',{plan:id,consent:true})).id,job.id)
  return {svc,call,path,job,spec}
}

test('cloud mode uses only server environment and never falls back to a volume or a paid guest',async()=>{
  assert(isCloud(env))
  assert.equal(serverKey({},true),'')
  assert.equal(serverKey({NIGUANG_API_KEY:' fixture '},true),'fixture')
  assert.throws(()=>createService({FC_RUNTIME:'cloudbase'}),/环境 ID/)
  const app=backend(),svc=createService(env,{app,manual:true,api})
  const call=request(svc)
  const {scope}=await call('resolve',seed)
  const path='scopes/'+scope+'/'
  assert.deepEqual((await call(path+'book')).capabilities,{ai:false,video:false})
  await request(svc,'0'.repeat(64))(path+'book',undefined,404)
  await call('status',undefined,403)
  assert.equal((await call('workspace')).workspace,sha(token))
  grant(app)
  assert.equal((await call(path+'book')).capabilities.video,true)
  app.rows.get('grant-'+sha(token).slice(0,24)).expires=Date.now()-1
  assert.equal((await call(path+'book')).capabilities.ai,false)
  await svc.close()
})

test('two cloud workers reserve once, persist before submission and review after restart',async()=>{
  const app=backend()
  let submitted=0
  const vendor={...api,submit:async o=>{
    const cold=await cloudStore(app).open()
    assert.equal(cold.get('order',o.id).state,'submitting')
    cold.close()
    submitted++
    return {output:{status:'patch',changes:[{op:'set',block_id:'C1',field:'invite',value:'Join us?',reason:'精简',fact_ids:['name']}]}}
  }}
  const {svc,call,path,job,spec}=await pending(app,vendor)
  const other=createService(env,{app,api:vendor,manual:true})
  await Promise.all([svc.run(),other.run()])
  assert.equal(submitted,1)
  await svc.close()
  await other.run()
  assert.equal((await request(other)('tasks')).tasks[0].proposal,'pending')
  await request(other)(path+'proposals/'+job.id+'/decisions',{})
  await other.close()
  const fresh=createService(env,{app,api:vendor,manual:true})
  const book=await request(fresh)(path+'book')
  assert.equal(book.head.blocks[0].fields.invite,'Join us?')
  assert.equal(book.head.blocks[0].fields.brief,'Film the kit.')
  assert.equal(book.editions.length,2)
  const extra=await request(fresh)(path+'plans',{spec:{...spec,revision:book.head.id}})
  await request(fresh)(path+'jobs',{plan:extra.id,consent:true},422)
  await fresh.close()
})

test('removing a workspace grant while queued prevents the vendor submission',async()=>{
  const app=backend()
  let sent=0
  const {svc}=await pending(app,{...api,submit:async()=>{sent++}})
  app.rows.delete('grant-'+sha(token).slice(0,24))
  await svc.run()
  await svc.run()
  assert.equal(sent,0)
  assert.equal((await request(svc)('tasks')).tasks[0].state,'failed')
  await svc.close()
})

test('interrupted cloud checkpoints cannot cause a repeat model submission',async()=>{
  const app=backend()
  let submissions=0
  const {svc}=await pending(app,{...api,submit:async()=>{submissions++;throw Error('upstream uncertain')}})
  let writes=0
  app.fail=v=>v.schema===1&&++writes===2
  await assert.rejects(svc.run(),/interrupted/)
  assert.equal(submissions,0)
  app.fail=null
  const cold=await cloudStore(app).open()
  const [order]=cold.list('order')
  assert.equal(order.state,'preparing')
  cold.put('order',{...order,lease:1});await cold.flush();cold.close()
  await svc.run()
  await svc.run()
  assert.equal(submissions,1)
  assert.equal((await request(svc)('tasks')).tasks[0].state,'unknown')
  await svc.close()
})

test('draft sequences, record pagination, overflow data and immutable assets survive cold starts',async()=>{
  const app=backend(),storage=cloudStore(app)
  const a=await storage.open(),b=await cloudStore(app).open()
  const value=randomBytes(170000).toString('base64')
  for(let i=0;i<39;i++)a.put('draft',{id:String(i),text:i?i:value})
  const buffer=randomBytes(512)
  const asset=a.save('user','p',buffer,'mp4')
  const temp=a.path(asset)
  await a.flush()
  a.close()
  assert(!existsSync(temp))
  b.put('draft',{id:'12',text:'lost update'})
  await assert.rejects(b.flush(),Changed)
  b.close()
  const cold=await cloudStore(app).open()
  assert.equal(cold.list('draft').length,39)
  assert.equal(cold.get('draft','0').text,value)
  const video=cold.asset('user','p',asset.id)
  assert.throws(()=>cold.asset('stranger','p',asset.id))
  await cold.ensure(video)
  assert.deepEqual(cold.read(video),buffer)
  cold.close()
  assert.equal(app.files.size,2)
})

test('private CloudBase video references are verified and reclaimed by a fresh worker',async()=>{
  const app=backend(),db=await cloudStore(app).open()
  const photo=await sharp({create:{width:10,height:10,channels:3,background:'white'}}).jpeg().toBuffer()
  const publish=cloudPublisher(app,db,async()=>new Response(photo,{headers:{'content-type':'image/jpeg'}}))
  const grant=await publish.grant([photo],900000,{tenant:'me',order:'abc'})
  assert.match(grant.urls[0],/^https:/)
  assert.equal(app.files.size,1)
  assert(!JSON.stringify(db.list('cloudLease')).includes('mock-lease'))
  db.put('order',{id:'abc',state:'download'})
  await db.flush()
  db.close()
  const next=await cloudStore(app).open()
  await cloudPublisher(app,next).sweep()
  await next.flush()
  assert.equal(app.files.size,0)
  assert.equal(next.list('cloudLease')[0].state,'done')
  next.close()
})
