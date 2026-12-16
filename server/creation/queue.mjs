import {uuid,check} from './domain.mjs'
import {payload,jpeg} from './provider.mjs'
import {mute} from './film.mjs'
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

export const defaults={video:6,image:6,text:4,global:12}
const channel=o=>o.kind==='vision'?'text':o.kind
const active=new Set(['preparing','submitting','pending','polling','unknown'])
const rate=o=>o.reserve??baseRate(o)
const baseRate=o=>o.kind==='video'?Math.round(65000*o.duration):({text:Math.max(o.long?150000:50000,Buffer.byteLength(o.prompt||'')+24000),vision:85000,image:Math.max(500000,360000+40000*(o.refs?.length||0))})[o.kind]
export const reserve=orders=>orders.reduce((s,o)=>s+rate(o),0)
export const limits=env=>Object.fromEntries(Object.entries(defaults).map(([key,max])=>{
  const n=Number(env['FC_INFLIGHT_'+key.toUpperCase()])
  return [key,Number.isSafeInteger(n)&&n>0?Math.min(n,max):max]
}))
export function estimate(orders,all=[],caps=defaults,history=[]){
  const lanes=Object.fromEntries(Object.entries(caps).map(([k,n])=>[k,Array(n).fill(0)])),end={}
  let max=0
  for(const o of [...all.filter(o=>o.state!=='unknown'),...orders]){
    const ch=channel(o),pool=lanes[ch],global=lanes.global,i=pool.indexOf(Math.min(...pool)),j=global.indexOf(Math.min(...global))
    const start=Math.max(pool[i],global[j],...(o.after||[]).map(x=>end[x]||0))
    const base=o.kind==='video'?(o.duration<=3?420:Math.max(600,o.duration*65)):o.kind==='image'?180:o.kind==='vision'?45:o.long?(o.section==='story'?240:300):o.patch?90:60
    const times=history.filter(x=>x.bucket===bucket(o)).slice(0,80).map(x=>x.seconds).sort((a,b)=>a-b)
    const predicted=times.length<8?base:Math.max(base*.75,times[Math.floor(times.length*.9)]*1.3)
    end[o.id]=pool[i]=global[j]=start+Math.max(10,predicted-(o.started?(Date.now()-o.started)/1000:0))
    max=Math.max(max,end[o.id])
  }
  return Math.ceil(max*1.08+(orders.some(o=>o.kind==='video')?35:8))
}
// References are granted when the order is ready, excluding prior queue time.
export const grantWindow=(o,history=[])=>1000*estimate([{...o,started:null}],[],defaults,history)
const bucket=o=>[o.kind,o.section,o.duration||0,o.ratio,o.long].join('/')
const nextCheck=wait=>Date.now()+Math.max(wait||0,5000+Math.random()*5000)
export function queue(db,api,publisher,finish,cap=defaults,accountId,policy={}){
  const belongs=row=>!accountId||row.account===accountId
  const {get,put,atomic,list}=db,grants=new Map(),running=new Set()
  let reconciling=false
  async function reconcile(){
    if(!api.charge||reconciling)return
    reconciling=true
    try{
      const now=Date.now()
      const o=list('order').find(o=>belongs(o)&&o.state==='done'&&o.upstream&&o.cost==null&&!o.reconciled&&o.ended<now-3000)
      if(!o)return
      const cost=await api.charge(o.upstream)
      if(!stopped)put('order',{...get('order',o.id),cost,reconciled:Date.now(),billing:cost==null?'unmatched':'confirmed'})
    }catch{}finally{reconciling=false}
  }
  let timer,billing,stopped=false,lastTick=0
  const update=(o,more)=>put('order',{...o,...more})
  const ordersFor=job=>job.orders.map(id=>get('order',id))
  function enqueue(job,orders,budget,account){
    return atomic(()=>{
      const all=list('order'),held=all.filter(o=>active.has(o.state)||o.state==='waiting')
      const reserved=reserve(orders)
      const spent=all.filter(o=>o.attempted&&!active.has(o.state)).reduce((s,o)=>s+(o.cost??rate(o)),0)
      check(orders.every(o=>account.allowed.includes(o.kind)),'当前账户不支持所选操作')
      check(!orders.length||!account.expires||account.expires>Date.now()+120000,'服务授权即将到期')
      check(!orders.length||reserved+reserve(held)<=Math.min(budget-spent,account.available),'当前可用额度不足，请稍后再试')
      const eta=estimate(orders,held,cap,list('timing'))
      for(const o of orders)put('order',{...o,owner:job.owner,scope:job.scope,job:job.id,account:job.account,
        reserve:rate(o),state:'waiting',created:Date.now(),product:job.product})
      return put('job',{...job,orders:orders.map(o=>o.id),state:'waiting',eta,started:Date.now(),read:false})
    })
  }
  function throttle(o,err){
    if(err.http!==429)return
    const id=channel(o),old=get('limit',id)
    put('limit',{id,n:Math.max(1,Math.floor((old?.n||cap[id])/2)),until:Date.now()+Math.max(10000,err.wait||0)})
  }
  function claim(){
    return atomic(()=>{
      const now=Date.now(),inflight=list('order',undefined,null,true)
      const all=inflight.filter(belongs).reverse()
      for(const o of all){
        if(!o.lease||o.lease>now)continue
        o.state=({submitting:'unknown',preparing:'waiting',polling:'pending',downloading:'download'})[o.state]||o.state
        o.lease=null;put('order',o)
      }
      const jobs=list('job',undefined,null,true).filter(belongs).reverse()
      if(!jobs.length&&!all.length)return
      for(const job of jobs){
        if(job.state==='assembling'&&job.lease>now)continue
        const orders=ordersFor(job)
        const blocked=orders.filter(o=>o.state==='waiting'&&o.after?.some(id=>['failed','invalid','held'].includes(get('order',id)?.state)))
        for(const o of blocked){o.state='held';put('order',o)}
        const state=orders.some(o=>o.state==='unknown')?'unknown':
          orders.some(o=>['pending','polling','submitting','preparing','download','downloading'].includes(o.state))?'running':
          orders.some(o=>o.state==='waiting')?'waiting':orders.every(o=>o.state==='done')?'assembling':'failed'
        if(state==='assembling'){
          if(jobs.filter(x=>x.state==='assembling'&&x.lease>now).length>=2)continue
          return {assembly:put('job',{...job,state,lease:now+900000,worker:uuid()})}
        }
        if(job.state!==state)put('job',{...job,state,read:false,ended:state==='failed'?now:null})
      }
      const polling=all.find(o=>o.state==='pending'&&o.next<=now)
      if(polling)return update(polling,{state:'polling',lease:now+60000,worker:uuid()})
      const download=all.find(o=>o.state==='download')
      if(download&&all.filter(o=>o.state==='downloading').length<3)return update(download,{state:'downloading',lease:now+700000,worker:uuid()})
      const busy=inflight.filter(o=>active.has(o.state))
      if(busy.length>=cap.global)return
      const possible=all.filter(o=>{
        if(o.state!=='waiting'||o.after?.some(id=>get('order',id)?.state!=='done'))return false
        const ch=channel(o),limit=get('limit',ch)
        if(limit?.until>now)return false
        if(limit&&limit.n<cap[ch]&&now-limit.until>60000)put('limit',{id:ch,n:limit.n+1,until:now})
        return busy.filter(b=>channel(b)===ch).length<(limit?.n||cap[ch])
      })
      const turn=(key)=>get('turn',key)?.time||0
      const picked=possible.sort((a,b)=>turn(a.owner)-turn(b.owner)||turn(a.scope)-turn(b.scope))[0]
      if(!picked)return
      put('turn',{id:picked.scope,time:now})
      if(picked.owner)put('turn',{id:picked.owner,time:now})
      return update(picked,{state:'preparing',lease:now+180000,worker:uuid(),started:now})
    })
  }
  async function saveMedia(o,url){
    const raw=await api.download(url,o.kind)
    if(o.kind==='image'){
      const buf=await jpeg(raw)
      const source=db.save(o.owner,o.product,raw,'original')
      return db.save(o.owner,o.product,buf,'jpg',{source:source.id})
    }
    const dir=await mkdtemp(join(tmpdir(),'fc-order-'))
    try{
      const src=join(dir,'raw.mp4'),dest=join(dir,'silent.mp4')
      await writeFile(src,raw)
      const meta=await mute(src,dest,o.ratio,o.duration)
      const original=db.save(o.owner,o.product,raw,'original')
      return db.save(o.owner,o.product,await readFile(dest),'mp4',{...meta,source:original.id})
    }finally{await rm(dir,{recursive:true,force:true})}
  }
  async function execute(o){
    if(o.assembly){
      const job=o.assembly
      try{
        const result=await finish(job,ordersFor(job))
        atomic(()=>{
          if(get('job',job.id).worker!==job.worker)return
          put('job',{...job,state:'done',proposal:result.id,ended:Date.now(),read:false})
        })
      }catch(e){put('job',{...job,state:e.status===422||e.name==='ZodError'?'invalid':'post_failed',ended:Date.now(),read:false})}
      return
    }
    const write=more=>atomic(()=>{
      const current=get('order',o.id)
      check(current.worker===o.worker&&current.state===o.state,'状态已变化')
      o=update(current,{lease:null,...more})
      if(o.state==='done')put('timing',{id:o.id,bucket:bucket(o),seconds:(Date.now()-o.started)/1000})
    })
    let release=true
    try{
      if(o.state==='preparing'){
        const refs=await Promise.all((o.refs||[]).map(id=>jpeg(db.read(db.asset(o.owner,o.product,id)),o.kind==='vision')))
        if(o.kind==='video'){
          const needed=grantWindow(o,list('timing')),ttl=Math.max(900000,needed+120000+30000*refs.length)
          check(!publisher.maxTtl||needed+120000<=publisher.maxTtl,'参考图有效期无法覆盖制作时间')
          const grant=await publisher.grant(refs,Math.min(publisher.maxTtl||ttl,ttl),{tenant:o.owner,job:o.job,order:o.id})
          grants.set(o.id,grant)
        }
        const lease=grants.get(o.id)
        const body=await payload(o,refs,lease?.urls)
        check(policy.enabled!==false,'生成服务暂不可用')
        if(policy.budget!==undefined){
          const all=list('order').filter(row=>row.attempted||row.state==='waiting'||row.state==='preparing')
          check(all.reduce((sum,row)=>sum+(row.cost??rate(row)),0)<=policy.budget,'可用额度不足')
        }
        if(api.beforeSubmit)await api.beforeSubmit(o,body)
        if(lease)check(lease.expires-Date.now()>=grantWindow(o,list('timing'))+120000,'参考图有效期不足')
        write({state:'submitting',lease:Date.now()+335000,attempted:true,submitted:Date.now()})
        const result=await api.submit(o,body)
        if(result.output)write({...result,state:'done',ended:Date.now()})
        else{write({upstream:result.upstream,state:'pending',next:nextCheck(result.wait)});release=false}
      }else {
        const data=await api.query(o)
        if(data.failed)write({state:'failed',ended:Date.now()})
        else if(data.pending){write({state:'pending',errors:0,next:nextCheck(data.wait)});release=false}
        else {
          if(o.state==='polling'){
            write({state:'download'})
            return
          }
          await grants.get(o.id)?.release();grants.delete(o.id)
          const file=await saveMedia(o,data.url)
          write({state:'done',file:file.id,seconds:file.seconds,ended:Date.now()})
        }
      }
    }catch(e){
      if(get('order',o.id)?.worker!==o.worker)return
      throttle(o,e)
      if(o.state==='submitting'){
        const definite=e.http>=400&&e.http<500&&![408,409].includes(e.http)
        release=!!(e.invalid||definite)
        write({state:e.invalid?'invalid':definite?'failed':'unknown',upstream:e.upstream,http:e.http,ended:Date.now()})
      }else if(o.state==='polling'){
        release=false
        write({state:'pending',errors:(o.errors||0)+1,next:nextCheck(Math.max(e.wait||0,Math.min(120000,7000*2**(o.errors||0))))})
      }else write({state:o.state==='downloading'?'download_failed':'failed',ended:Date.now()})
    }finally{
      if(release){await grants.get(o.id)?.release().catch(()=>{});grants.delete(o.id)}
    }
  }
  function tick(){
    if(stopped)return
    lastTick=Date.now()
    for(let i=0;i<cap.global+3;i++){
      const o=claim()
      if(!o)break
      const p=execute(o).catch(()=>{}).finally(()=>running.delete(p))
      running.add(p)
    }
  }
  function recover(job,confirm,account,budget){
    return atomic(()=>{
      const orders=ordersFor(job)
      check(['failed','post_failed'].includes(job.state),'请等待原任务或核对受理状态',409)
      const missing=orders.filter(o=>['failed','invalid','held'].includes(o.state))
      check(!missing.length||confirm,'请确认仅补做未完成的内容')
      for(const o of orders)if(o.state==='download_failed')update(o,{state:'download'})
      if(missing.length){
        const ids=new Map(missing.map(o=>[o.id,uuid()]))
        const next=missing.map(o=>({...o,id:ids.get(o.id),upstream:null,attempted:false,after:o.after?.map(id=>ids.get(id)||id)}))
        enqueue(job,next,budget,account)
        job.orders=job.orders.map(id=>ids.get(id)||id)
      }
      return put('job',{...job,state:'waiting',read:false,started:Date.now(),ended:null})
    })
  }
  return {healthy:()=>!stopped&&Date.now()-lastTick<30000,enqueue,ordersFor,recover,claim,execute,tick,start(){timer=setInterval(tick,800).unref();billing=setInterval(reconcile,30000).unref();tick()},async close(){
    stopped=true;clearInterval(timer);clearInterval(billing);await Promise.allSettled([...running]);await publisher.close()
  }}
}
