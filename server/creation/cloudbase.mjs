import {createRequire} from 'node:module'
import {Changed,cloudStore} from './cloud-store.mjs'
import {cloudPublisher} from './cloud-publisher.mjs'
import {cloudEnvironment} from './config.mjs'

function connect(env){
  const envId=cloudEnvironment(env)
  if(!envId)throw Error('请设置 CloudBase 运行环境 ID')
  const sdk=createRequire(import.meta.url)('@cloudbase/node-sdk')
  return sdk.init({env:envId,throwOnCode:true})
}

// No gateway changes are needed on an existing public site. A workspace may
// only spend after its opaque hash has been explicitly granted access in the
// private database. A valid signed tenant identity also works without a grant.
async function permission(app,owner){
  const result=await app.database().collection('fc_creation').doc('grant-'+owner.slice(0,24)).get()
  if(result.code)throw Error('Could not verify permission')
  const grant=Array.isArray(result.data)?result.data[0]:result.data
  if(!grant||grant.owner!==owner||!Number.isSafeInteger(grant.expires)||grant.expires<=Date.now())return false
  return grant.spend===true
}

export function cloudService(env,inject,create){
  const app=inject.app||connect(env),store=cloudStore(app)
  let timer,closed=false,healthy=false,nextBill=0
  const jobs=new Set()
  async function open(){
    const db=await store.open()
    const publisher=cloudPublisher(app,db,inject.verify)
    const unit=create(env,{...inject,db,manual:true,cloud:true,publisher,
      permission:owner=>permission(app,owner)})
    healthy=true
    return {...unit,publisher}
  }
  function wake(delay=0){
    if(inject.manual||closed||timer)return
    timer=setTimeout(()=>{
      timer=null
      const pending=run().catch(()=>{healthy=false;wake(8000)}).finally(()=>jobs.delete(pending))
      jobs.add(pending)
    },delay)
    timer.unref()
  }
  async function run(){
    const {db,worker,publisher}=await open()
    try{
      // Persist the unique worker token before doing any external work.
      const work=worker.claim()
      await db.flush()
      if(work){
        if(jobs.size<4)wake(200)
        await worker.execute(work)
        await db.flush(false)
        wake()
        return true
      }
      await publisher.sweep()
      if(Date.now()>=nextBill){
        nextBill=Date.now()+30000
        await worker.reconcile()
      }
      await db.flush(false)
      if(db.list('order',undefined,null,true).some(o=>o.state!=='unknown')||
         db.list('job',undefined,null,true).some(j=>j.state==='assembling'))wake(2500)
      else if(db.list('cloudLease',undefined,null,true).length)wake(30000)
      else if(db.list('order').some(o=>o.state==='done'&&o.upstream&&!o.reconciled&&o.cost==null))wake(31000)
      return false
    }catch(error){
      if(error instanceof Changed){wake(500);return false}
      throw error
    }finally{db.close()}
  }
  async function handle(req){
    // Retrying a conflicted transaction is safe here: an HTTP handler can only
    // reserve work, never submit a model request. Keep the original operation ID.
    for(let attempt=0;attempt<3;attempt++){
      let unit
      try{
        unit=await open()
        const res=await unit.handle(req.clone())
        if(res.ok)await unit.db.flush()
        if(unit.db.list('job',undefined,null,true).some(j=>j.state!=='unknown'))wake()
        return res
      }catch(error){
        if(error instanceof Changed){
          if(attempt<2)continue
          return Response.json({error:'内容正在其他窗口更新，请刷新后重试。'},{status:409})
        }
        healthy=false
        return Response.json({error:'云端创作记录暂不可用，未确认保存。请稍后重试。'},{status:503})
      }finally{unit?.db.close()}
    }
  }
  wake()
  return {handle,run,readiness:()=>healthy&&!closed,async close(){
    closed=true;clearTimeout(timer)
    await Promise.allSettled([...jobs])
  }}
}
