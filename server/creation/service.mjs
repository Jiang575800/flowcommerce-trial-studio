import {randomBytes} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {z} from 'zod'
import {blocks,check,id,requestSchema,revise,scopeSchema,sha,snapshot,uuid,sections} from './domain.mjs'
import {planner} from './planner.mjs'
import {masters} from './film.mjs'
import {localPublisher} from './access.mjs'
import {provider,jpeg} from './provider.mjs'
import {store} from './store.mjs'
import {queue,limits,estimate,grantWindow} from './queue.mjs'

const emptyAccount={allowed:[],available:0}
const records=z.strictObject({type:z.enum(['rights','receipt','budget','review','contact','sample','status','performance']),
  target:id,window:z.string().max(90).default(''),note:z.string().max(3000).default(''),
  numbers:z.record(id,z.number().int().min(0).max(1000000000).nullable()).default({})})
const reference=z.strictObject({revision:id,source:id,ids:z.array(id).min(1).max(50)})
const publicEdition=e=>({id:e.id,parent:e.parent,changed:e.changed,created:e.created,label:e.label,master:e.master,
  confirmed:!!e.confirmed,blocks:e.blocks})
const conflict='原稿已在其他窗口更新，请刷新或另存为分支'
function media(buf,mime,req){
  const headers={'Content-Type':mime,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Accept-Ranges':'bytes'}
  const range=req.headers.get('range')?.match(/^bytes=(\d+)-(\d*)$/)
  const start=range?+range[1]:0,end=range?.[2]?Math.min(buf.length-1,+range[2]):buf.length-1
  if(start>end)return new Response(null,{status:416})
  if(range)headers['Content-Range']='bytes '+start+'-'+end+'/'+buf.length
  headers['Content-Length']=String(end-start+1)
  return new Response(req.method==='HEAD'?null:buf.subarray(start,end+1),{status:range?206:200,headers})
}
export function createService(env=process.env,inject={}){
  const db=store(env.FC_CREATION_DIR||join(process.cwd(),'.demo-data','creation'))
  const key=env.FLOW_PUBLIC_STATIC_DEMO!=='1'&&(!env.FLOW_LISTEN_HOST||env.FLOW_LISTEN_HOST==='127.0.0.1')&&(env.NIGUANG_API_KEY||env.NG_API_KEY)
  const publisher=inject.publisher||localPublisher(env.NGROK_AUTHTOKEN)
  const api=inject.api||provider(key)
  const {get,list,put}=db,{plan,finish}=planner(db),cap=limits(env)
  const worker=queue(db,api,publisher,finish,cap,sha(key||'offline'))
  const budget=Math.floor(Number(env.FC_CREATION_BUDGET_CNY||10)*1000000)
  if(!inject.manual)worker.start()
  function derive(scope,base,rows,label,extras={},activate=true){
    const changed=rows.filter((b,i)=>sha(b)!==sha(base.blocks.find(x=>x.id===b.id)||{})||base.blocks[i]?.id!==b.id).map(b=>b.id)
    for(const b of base.blocks)if(!rows.some(x=>x.id===b.id))changed.push(b.id)
    const story=rows.filter(b=>b.kind==='shot')
    const edition=put('edition',{...base,id:uuid(),owner:scope.owner,scope:scope.id,created:Date.now(),parent:base.id,
      confirmed:sha(story)===base.confirmed?base.confirmed:null,snap:scope.snap,blocks:rows,label,changed,...extras})
    if(activate)put('scope',{...scope,head:edition.id})
    return edition
  }
  function resolve(owner,input){
    const key=scopeSchema.parse(input.key),sid=sha([owner,key]),snap=snapshot.parse(input.snap)
    let scope=get('scope',sid,owner)
    if(scope)return {scope:sid,head:scope.head,source:sha(scope.snap)}
    const seed=blocks.parse(input.blocks)
    for(const b of seed)check(!b.asset&&!b.refs.length,'请先登记素材')
    check(!snap.sources.length)
    scope={owner,id:sid,key,snap,adopted:{},archived:!!input.archived}
    const originals=masters(key)
    let base={blocks:[]}
    for(const cut of originals.length?originals:[null]){
      const rows=cut?blocks.parse([...seed.filter(b=>b.kind!=='shot'),...cut.shots]):seed
      base=derive(scope,base,rows,cut?.version||'初稿',{master:cut?.version},false)
      if(cut)base=put('edition',{...base,changed:cut.version==='V2'?['S5']:[],confirmed:sha(cut.shots)})
      if(!scope.head)scope.head=base.id
    }
    put('scope',scope)
    return {scope:sid,head:scope.head,source:sha(snap)}
  }
  function task(job){
    const scope=get('scope',job.scope),result=get('proposal',job.proposal)
    const unavailable=job.state==='running'&&worker.ordersFor(job).some(o=>o.state==='pending'&&o.errors>=5)
    return {id:job.id,scope:job.scope,key:scope.key,name:job.snap.name,section:job.spec.section,revision:job.base,
      state:unavailable?'unknown':job.state,started:job.started,ended:job.ended,eta:job.eta,read:job.read,proposal:result?.state,
      missing:job.state==='failed'&&worker.ordersFor(job).some(o=>['failed','held','invalid'].includes(o.state))}
  }
  async function route(req,url,owner,input,paid){
    const path=url.pathname.slice('/api/creation/v1/'.length).split('/')
    const [area,sid,action,rid,action2]=path,read=['GET','HEAD'].includes(req.method)
    const once=fn=>db.once(owner,input.operationId,[url.pathname,input],fn)
    if(area==='tasks'){
      if(read)return {tasks:list('job',owner).map(task)}
      check(action==='read')
      const job=db.require('job',sid,owner)
      return once(()=>task(put('job',{...job,read:true})))
    }
    if(area==='resolve'&&!read)return once(()=>resolve(owner,input))
    if(area==='campaigns'&&sid==='views'&&!read){
      const ids=z.array(id).max(60).parse(input.scopes)
      return {items:ids.map(sid=>{
        const s=db.require('scope',sid,owner)
        return {id:sid,key:s.key,name:s.snap.name,head:s.head,adopted:s.adopted,
          sections:get('edition',s.head).blocks.reduce((map,b)=>({...map,[b.section]:(map[b.section]||0)+1}),{}),
          tasks:list('job',owner,sid).map(task)}
      })}
    }
    check(area==='scopes','入口不存在',404)
    const scope=db.require('scope',sid,owner)
    const scoped=(k,id)=>{
      const v=db.require(k,id,owner);check(v.scope===sid,'内容范围不匹配',404);return v
    }
    const asset=id=>db.asset(owner,scope.key.product,id)
    const edition=id=>scoped('edition',id),head=edition(scope.head)
    const video=!!(inject.publisher||env.NGROK_AUTHTOKEN)
    const capabilities={ai:paid,video:paid&&video}
    if(read){
      switch(action){
        case 'book':return {scope:sid,key:scope.key,snap:scope.snap,head:publicEdition(head),adopted:scope.adopted,
          editions:list('edition',owner,sid).map(({id,parent,changed,label,created,master})=>({id,parent,changed,label,created,master})),
          drafts:list('draft',owner,sid),records:list('record',owner,sid),references:list('reference',owner,sid).map(r=>{
            const adopted=get('scope',r.source,owner)?.adopted
            return {...r,stale:r.blocks.some(b=>adopted?.[b.section]&&adopted[b.section]!==r.revision)}
          }),capabilities}
        case 'capabilities':return capabilities
        case 'editions':return publicEdition(edition(rid))
        case 'jobs':return task(scoped('job',rid))
        case 'proposals':{
          const {id,state,base,changed,blocks,diff,question,spec}=scoped('proposal',rid)
          return {id,state,base,changed,blocks,diff,question,spec}
        }
        case 'drafts':return scoped('draft',sha([sid,rid]))
        case 'assets':{
          const a=asset(rid)
          check(['jpg','mp4','audio'].includes(a.ext)&&(path[4]==='revisions'&&+path[5]===a.revision&&path[6]==='content'&&path.length===7))
          return media(db.read(a),{jpg:'image/jpeg',mp4:'video/mp4',audio:'audio/mpeg'}[a.ext],req)
        }
        case 'masters':{
          const a=masters(scope.key).find(m=>m.version===rid);check(a,'没有该版本',404)
          const buf=readFileSync(a.file);check(sha(buf)===a.digest)
          return media(buf,'video/mp4',req)
        }
      }
      check(false,'未找到内容',404)
    }
    const prior=get('operation',sha([owner,input.operationId]),owner)
    if(prior)return once(()=>{})
    const validHead=()=>check(get('scope',sid).head===input.revision,conflict,409)
    if(action==='assets'){
      const buf=Buffer.from(input.bytes||'','base64')
      check(buf.length>0&&buf.length<12000000)
      const music=input.kind==='music'
      if(music)check(input.authorized===true&&(buf.subarray(0,3).toString()==='ID3'||(buf[0]===255&&(buf[1]&224)===224)),'请选择已授权的 MP3')
      const data=music?buf:await jpeg(buf)
      return once(()=>{
        const raw=!music&&db.save(owner,scope.key.product,buf,'original')
        const a=db.save(owner,scope.key.product,data,music?'audio':'jpg',raw?{source:raw.id}:{})
        return {id:a.id,revision:a.revision,digest:a.digest}
      })
    }
    if(action==='plans'){
      const spec=requestSchema.parse(input.spec)
      if(spec.parent){
        const p=scoped('proposal',spec.parent);check(p.state==='clarify'&&spec.answer)
        Object.assign(spec,p.spec,{answer:spec.answer,parent:p.id})
      }
      const base=edition(spec.revision),result=plan(scope,base,spec)
      if(publisher.maxTtl)check(result.orders.every(o=>o.kind!=='video'||grantWindow(o,list('timing'))<publisher.maxTtl),
        '参考图有效期不足，请缩短连续镜头或使用更长的授权期限')
      check(!result.orders.length||paid,'暂未配置生成服务，仍可编辑与导出',503)
      check(video||!result.orders.some(o=>o.kind==='video'),'请先配置参考图访问服务')
      return once(()=>{
        const row=put('plan',{...result,id:uuid(),owner,scope:sid,expires:Date.now()+600000})
        const changed=row.units.filter(u=>!u.file&&!u.master).map(u=>u.range)
        return {id:row.id,revision:base.id,eta:estimate(row.orders,list('order',undefined,null,true),cap,list('timing')),
          ranges:changed,baked:row.baked,full:row.full,images:row.orders.filter(o=>o.kind==='image').map(o=>o.block),
          targets:[...new Set(row.orders.flatMap(o=>o.ids||[]))],
          references:[...new Set(row.orders.flatMap(o=>o.refs||[]))],
          reference:row.orders.some(o=>o.refs?.length),local:row.orders.length===0,expires:row.expires}
      })
    }
    if(action==='jobs'){
      const recovery=rid&&action2==='recover'
      const row=recovery?scoped('job',rid):scoped('plan',input.plan)
      const needs=recovery?input.confirm:row.orders.length
      check(!needs||paid,'生成服务暂不可用',503)
      const account=needs?await api.account():emptyAccount
      return once(()=>{
        if(recovery){
          check(row.account===sha(key||'offline'),'请使用原任务的服务配置',409)
          return task(worker.recover(scoped('job',rid),input.confirm,account,budget))
        }
        if(row.job)return task(scoped('job',row.job))
        check(row.expires>Date.now()&&row.source===sha(get('scope',sid).snap),'资料或计划已更新，请重新确认',409)
        check(!row.orders.some(o=>o.refs?.length)||input.authorize===true,'请确认参考图授权')
        const intent=sha([owner,sid,row.base,row.spec,row.source])
        const existing=list('job',owner,sid).find(j=>j.intent===intent&&(!j.ended||j.state==='unknown'||j.started+60000>Date.now()||get('proposal',j.id)?.state==='pending'))
        if(existing)return task(existing)
        const job={...row,id:uuid(),account:sha(key||'offline'),intent,product:scope.key.product,authorized:!!input.authorize}
        put('plan',{...row,job:job.id})
        return task(worker.enqueue(job,row.orders,budget,account))
      })
    }
    return once(()=>{
      if(action==='drafts'){
        const key=sha([sid,id.parse(rid)]),old=get('draft',key)
        check((old?.sequence||0)===input.sequence,conflict,409)
        edition(input.revision)
        return put('draft',{id:key,owner,scope:sid,block:rid,sequence:input.sequence+1,base:input.revision,fields:z.record(id,z.string().max(6000)).parse(input.fields)})
      }
      if(action==='sources'){
        validHead()
        const snap=snapshot.parse(input.snap)
        snap.sources.forEach(k=>check(asset(k).ext==='jpg'))
        put('scope',{...scope,snap})
        if(!scope.snap.sources.length&&snap.sources.length)for(const e of list('edition',owner,sid))if(e.master&&!e.originalSource)put('edition',{...e,originalSource:snap.sources[0]})
        return {source:sha(snap)}
      }
      if(action==='video-bindings'){
        validHead()
        const saved=scoped('proposal',input.proposal)
        check(saved.state==='accepted'&&saved.units?.length,'请选择已审核成片')
        const src=edition(saved.edition),film=src.blocks.find(b=>b.kind==='film')
        check(asset(film.asset).ext==='mp4')
        const storyboard=rows=>sha(rows.filter(b=>b.kind==='shot'))
        check(storyboard(src.blocks)===storyboard(head.blocks),'成片与当前分镜不同，请先恢复对应版本')
        return {id:derive(scope,head,head.blocks.map(b=>b.kind==='film'?film:b),'关联成片',{units:saved.units}).id}
      }
      if(action==='records'){
        const record=records.parse(input.record)
        check(['current','ads','calendar','creators'].includes(record.target)||head.blocks.some(b=>b.id===record.target),'请选择本方案的内容')
        if(record.type==='budget'){
          check(Object.keys(record.numbers).every(k=>['price','cost','profit','daily','days','shareBp','rateBp','cvrBp','target','samples','fee'].includes(k)))
          check(record.numbers.days==null||record.numbers.days>=1&&record.numbers.days<=365,'预算周期应为 1 至 365 天')
        }
        check(!Object.entries(record.numbers).some(([k,v])=>/Bp$/.test(k)&&v>10000))
        if(record.type==='performance'){
          check(record.window&&record.note,'请填写归因窗口和数据来源')
          const prior=list('record',owner,sid).find(r=>r.type===record.type&&r.target===record.target&&r.window===record.window&&r.note===record.note)
          if(prior){
            check(sha(prior.numbers)===sha(record.numbers),'本期已有不同记录，请确认数据源',409)
            return prior
          }
        }
        return put('record',{...record,revision:head.id,budget:list('record',owner,sid).find(r=>r.type==='budget')?.id,id:uuid(),owner,scope:sid,created:Date.now()})
      }
      if(action==='references'){
        const r=reference.parse(input.reference)
        const source=db.require('scope',r.source,owner)
        check(['product','variant','shop','platform','market'].every(k=>scope.key[k]===source.key[k]))
        const e=db.require('edition',r.revision,owner)
        check(e.scope===source.id)
        const items=r.ids.map(k=>e.blocks.find(b=>b.id===k))
        check(items.every(b=>b&&source.adopted[b.section]===e.id),'请先采用所引用版本')
        return put('reference',{...r,master:e.master,id:uuid(),owner,scope:sid,created:Date.now(),blocks:items})
      }
      if(action==='exports')return publicEdition(edition(input.revision))
      if(action==='adoptions'){
        const e=edition(input.revision)
        check(sections.includes(input.section)&&e.blocks.some(b=>b.section===input.section))
        check((scope.adopted[input.section]||null)===(input.expected||null),conflict,409)
        return put('scope',{...scope,adopted:{...scope.adopted,[input.section]:e.id}}).adopted
      }
      if(action==='proposals'&&action2==='decisions'){
        const p=scoped('proposal',rid);check(p.state==='pending','该建议已处理',409)
        if(input.reject){put('proposal',{...p,state:'rejected'});return {rejected:true}}
        check(p.base===scope.head||input.branch,conflict,409)
        const next=derive(scope,edition(p.base),p.blocks,'审核通过',p.units?{units:p.units}:{},p.base===scope.head)
        put('proposal',{...p,state:'accepted',edition:next.id})
        return {id:next.id}
      }
      if(!input.branch)validHead()
      const base=edition(input.revision)
      if(action==='editions'){
        if(input.change?.date!==undefined){
          const b=base.blocks.find(v=>v.id===input.change.id)
          check(!list('record',owner,sid).some(r=>r.target===b?.id&&r.type==='receipt')||b?.date===input.change.date,'已有发布回执，保留原发布日期')
        }
        if(input.change?.operation==='remove'){
          const linked=list('record',owner,sid).some(r=>r.target===input.change.id)
          check(!linked,'此内容已有执行记录，请保留原条目')
        }
        const rows=revise(base.blocks,scope.snap,input.change,k=>asset(k).ext==='jpg')
        if(input.change.mediaLink!==undefined){
          const b=rows.find(v=>v.id===input.change.id),ref=input.change.mediaLink
          check(['post','offer','creator'].includes(b.kind)&&!b.locked.length)
          if(ref){
            const r=scoped('reference',ref.reference)
            check(r.blocks.some(v=>v.id===ref.block),'请选择已引用的上架素材')
            b.mediaLink={reference:r.id,block:ref.block}
          }else delete b.mediaLink
        }
        check(sha(rows)!==sha(base.blocks),'内容没有变化')
        const e=derive(scope,base,rows,'手动编辑',{},!input.branch)
        return {id:e.id}
      }
      if(action==='restore'){
        const e=edition(input.from)
        return {id:derive(scope,head,e.blocks,'恢复历史',{master:e.master,units:e.units||[],confirmed:e.confirmed,originalSource:e.originalSource}).id}
      }
      if(action==='confirm'){
        const shots=base.blocks.filter(b=>b.kind==='shot')
        check(shots.length&&shots.every(s=>s.fields.action||s.fields.prompt),'请先完善分镜')
        return {id:derive(scope,base,base.blocks,'确认分镜',{confirmed:sha(shots)}).id}
      }
      check(false,'入口不存在',404)
    })
  }
  async function handle(req){
    const url=new URL(req.url)
    const headers={'Cache-Control':'no-store','Content-Type':'application/json'}
    try{
      const write=!['GET','HEAD'].includes(req.method)
      check(!write||['POST','PUT'].includes(req.method)&&req.headers.get('content-type')?.startsWith('application/json')&&
        (!req.headers.get('origin')||req.headers.get('origin')===url.origin)&&req.headers.get('sec-fetch-site')!=='cross-site','请在本工作台内操作',403)
      let session=req.headers.get('cookie')?.match(/(?:^|;\s*)fc_workspace=([0-9a-f]{64})(?:;|$)/)?.[1]
      if(!session){
        session=randomBytes(32).toString('hex')
        headers['Set-Cookie']='fc_workspace='+session+'; Path=/api/creation/; HttpOnly; SameSite=Strict; Max-Age=31536000'+(url.protocol==='https:'?'; Secure':'')
      }
      const local=['127.0.0.1','localhost','[::1]'].includes(url.hostname)
      const paid=!!(key||inject.api)&&env.FLOW_PUBLIC_STATIC_DEMO!=='1'&&local&&(!env.FLOW_LISTEN_HOST||env.FLOW_LISTEN_HOST==='127.0.0.1')
      const result=await route(req,url,sha(session),write?await req.json():{},paid)
      if(result instanceof Response)return result
      return Response.json(result,{headers})
    }catch(e){
      const bad=e instanceof z.ZodError||e instanceof SyntaxError
      return Response.json({error:e.public?e.message:bad?'内容格式不符合要求，请检查字段':'服务暂不可用，请保留原稿稍后再试'},{status:e.public?e.status:bad?422:503,headers})
    }
  }
  return {handle,db,worker,async close(){await worker.close();db.close()}}
}
let instance
export function service(env,dependencies){return instance??=createService(env,dependencies)}
