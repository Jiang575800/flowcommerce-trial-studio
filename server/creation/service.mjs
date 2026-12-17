import {conversations,forMerchant} from './conversation.mjs'
import {randomBytes} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {z} from 'zod'
import {blocks,check,id,requestSchema,revise,scopeSchema,sha,snapshot,uuid,sections} from './domain.mjs'
import {planner} from './planner.mjs'
import {archivedTiming,masters} from './film.mjs'
import {localPublisher} from './access.mjs'
import {cosPublisher} from './cos.mjs'
import {cloudService} from './cloudbase.mjs'
import {isCloud,serverKey,verifiedIdentity,originFor} from './config.mjs'
import {provider,jpeg} from './provider.mjs'
import {store} from './store.mjs'
import {queue,limits,estimate,grantWindow} from './queue.mjs'

const emptyAccount={allowed:[],available:0}
const records=z.strictObject({type:z.enum(['rights','receipt','budget','review','contact','sample','status','performance']),
  target:id,window:z.string().max(90).default(''),note:z.string().max(3000).default(''),
  numbers:z.record(id,z.number().int().min(0).max(1000000000).nullable()).default({})})
const reference=z.strictObject({revision:id,source:id,ids:z.array(id).min(1).max(50)})
const expose=(e,key)=>({id:e.id,parent:e.parent,changed:e.changed,created:e.created,label:e.label,master:e.master,
  timing:archivedTiming(key,e),confirmed:!!e.confirmed,blocks:e.blocks.filter(b=>key.platform!=='amazon'||b.id!=='highlight'),style:e.style,budget:e.budget})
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
  const cloud=!!inject.cloud
  if(!cloud&&isCloud(env))return cloudService(env,inject,createService)
  const db=inject.db||store(env.FC_CREATION_DIR||join(process.cwd(),'.demo-data','creation'))
  const gateway=!cloud&&env.FC_RUNTIME==='gateway'
  const preview=env.NODE_ENV==='production'&&!gateway&&!cloud
  const local=!env.FLOW_LISTEN_HOST||env.FLOW_LISTEN_HOST==='127.0.0.1'
  const identity=env.FC_IDENTITY_SECRET
  const origin=gateway&&originFor(env)
  const configured=cloud||!preview&&(gateway?!!(origin&&identity&&Buffer.byteLength(identity)>=32):local)
  const key=configured&&!inject.api?serverKey(env,cloud):''
  const storage=cloud?'cloudbase':env.FC_REF_STORAGE||(gateway?'none':'ngrok')
  const video=!!(inject.publisher||storage==='cos'&&configured||!gateway&&storage==='ngrok'&&env.NGROK_AUTHTOKEN)
  const publisher=inject.publisher||(storage==='cos'&&configured?cosPublisher(env,db):
    video?localPublisher(env.NGROK_AUTHTOKEN):{close(){}})
  const api=inject.api||provider(key,fetch,local&&!cloud&&!gateway&&env.FC_LOCAL_COS_PROXY==='1')
  const {get,list,put}=db,{plan,finish}=planner(db),cap=limits(env)
  const budget=Math.floor(Number(env.FC_CREATION_BUDGET_CNY??(gateway||cloud?0:10))*1000000)
  const enabled=!!(configured&&(key||inject.api)&&Number.isSafeInteger(budget)&&budget>0)
  const worker=queue(db,api,publisher,finish,cap,sha(key||'offline'),{budget,enabled,
    canSubmit:cloud?job=>!job.workspaceGrant||inject.permission(job.owner):undefined})
  if(!inject.manual)worker.start()
  const workerReady=()=>cloud||worker.healthy()
  function readiness(){
    try{
      const healthy=workerReady()&&db.writable()
      const storageOK=storage==='none'||storage==='cos'&&video&&(!publisher.valid||publisher.valid())
      return !!(healthy&&(!gateway||configured&&storageOK))
    }catch{return false}
  }
  function derive(scope,base,rows,label,extras={},activate=true){
    const changed=rows.filter((b,i)=>sha(b)!==sha(base.blocks.find(x=>x.id===b.id)||{})||base.blocks[i]?.id!==b.id).map(b=>b.id)
    for(const b of base.blocks)if(!rows.some(x=>x.id===b.id))changed.push(b.id)
    const story=rows.filter(b=>b.kind==='shot')
    const edition=put('edition',{...base,id:uuid(),owner:scope.owner,scope:scope.id,created:Date.now(),parent:base.id,
      confirmed:sha(story)===base.confirmed?base.confirmed:null,snap:scope.snap,blocks:rows,label,changed,...extras})
    if(activate)put('scope',{...scope,head:edition.id})
    return edition
  }
  // Compare against the last saved layout, never against today's generated text.
  // A manual change (including a blank), a lock, an adoption or a linked asset
  // must remain attached to its own edition when a merchant edits the layout.
  const layoutBlock=b=>['offer','creator','post','copy'].includes(b.kind)
  function syncLayout(base,previous,incoming){
    return base.blocks.map(b=>{
      if(!layoutBlock(b)||b.locked.length||b.mediaLink)return b
      const prev=previous.find(p=>p.id===b.id),next=incoming.find(n=>n.id===b.id)
      if(!prev||!next||prev.kind!==b.kind||next.kind!==b.kind||next.section!==b.section)return b
      const row=structuredClone(b)
      const sameTerms=sha(b.terms||{})===sha(prev.terms||{})
      for(const [k,v] of Object.entries(next.fields)){
        if(b.fields[k]!==prev.fields[k]||b.locked.includes(k)||!Object.hasOwn(b.fields,k))continue
        if(!sameTerms&&b.kind==='creator'&&!['profile','screen','avoid'].includes(k))continue
        row.fields[k]=v
      }
      if(next.terms&&sameTerms){
        if(sha(next.terms)!==sha(b.terms||{})&&Object.keys(next.fields).some(k=>
          !['profile','screen','avoid'].includes(k)&&row.fields[k]!==next.fields[k]))row.reviewTerms=true
        row.terms=next.terms
        row.manual=next.manual
      }
      return row
    })
  }
  function resolve(owner,input){
    const key=scopeSchema.parse(input.key),sid=sha([owner,key]),snap=snapshot.parse(input.snap)
    let scope=get('scope',sid,owner)
    const editedAt=z.number().int().nonnegative().max(Date.now()+60000).optional().parse(input.editedAt)||0
    const copyAt=z.number().int().nonnegative().max(Date.now()+60000).optional().parse(input.copyAt)||0
    const budget=input.budget?records.parse({type:'budget',target:'current',numbers:input.budget}).numbers:undefined
    if(budget)check(Object.entries(budget).every(([k,v])=>['price','cost','profit','daily','days','shareBp','rateBp','cvrBp','target','samples','fee'].includes(k)&&
      (!k.endsWith('Bp')||v<=10000)))
    if(key.purpose==='outreach'){
      const rows=blocks.parse(input.blocks),b=rows[0]
      check(rows.length===1&&b.kind==='creator'&&!b.asset&&!b.refs.length&&!b.mediaLink&&!snap.sources.length&&
        (b.id==='CC'?Object.keys(b.fields).join()==='ccDraft':/^C[1-5]$/.test(b.id)&&Object.keys(b.fields).sort().join()==='brief,invite'))
      if(scope){
        const base=get('edition',scope.head,owner)
        if(editedAt>(scope.editedAt||0)){
          scope={...scope,snap,editedAt}
          if(sha(rows)!==sha(base.blocks)||sha(snap)!==sha(base.snap)){
            const next=derive(scope,base,rows,'同步达人邀约')
            scope.head=next.id
          }else put('scope',scope)
        }
        return {scope:sid,head:scope.head,source:sha(scope.snap)}
      }
    }
    if(scope){
      const base=get('edition',scope.head,owner)
      const legacy=!scope.grouped&&input.legacy?.length===4&&base.blocks.some(b=>b.id==='home-0'&&b.label==='购买决策')&&
        !base.blocks.some(b=>b.id.startsWith('strategy-'))
      const saved=editedAt>(scope.editedAt||0),copySaved=copyAt>(scope.copyAt||0)
      if((legacy||saved||copySaved)&&!list('draft',owner,sid).some(d=>Object.keys(d.fields).length)&&
        !list('job',owner,sid).some(j=>!j.ended||get('proposal',j.proposal)?.state==='pending')){
        const updating=b=>b.kind==='copy'?copySaved:legacy||saved
        const incoming=blocks.parse(input.blocks).filter(b=>layoutBlock(b)&&updating(b))
        check(incoming.every(b=>!b.asset&&!b.refs.length&&!b.mediaLink))
        const initial=scope.layout||list('edition',owner,sid).find(e=>!e.parent)?.blocks||[]
        let rows=base.blocks
        if(legacy){
          const keys=['strategy-goal','home-0','strategy-channel','strategy-budget','strategy-review']
          const home=keys.map(id=>incoming.find(b=>b.id===id&&b.kind==='offer'&&b.section==='home'))
          const older=base.blocks.filter(b=>b.section==='home'&&/^home-[0-3]$/.test(b.id))
          if(home.every(Boolean)&&older.length===4){
            const patches=new Map()
            rows=[]
            for(const b of base.blocks){
              if(!older.includes(b)){rows.push(b);continue}
              const old=input.legacy.find(x=>x.id===b.id)?.fields
              const pristine=!b.locked.length&&!b.mediaLink&&old&&Object.keys(b.fields).every(k=>old[k]===b.fields[k])
              if(b.id==='home-0'){
                rows.push(...home.map(f=>f.id===b.id&&!pristine?{...b,fields:{...b.fields,
                  title:!b.locked.includes('title')&&b.fields.title===old?.title?f.fields.title:b.fields.title}}:f))
                continue
              }
              const ref='ads-'+(4+Number(b.id.slice(-1)))
              const opener=base.blocks.find(r=>r.id===ref)
              const shared=key.platform==='tiktok'&&pristine&&opener&&!opener.locked.length&&
                opener.fields.body&&b.fields.body.startsWith(opener.fields.body)&&opener.fields.evidence===b.fields.evidence
              if(shared){
                if(!opener.fields.next.includes(b.fields.next))patches.set(ref,opener.fields.next+' '+b.fields.next)
              }else rows.push({...b,section:'ads'})
            }
            rows=rows.map(b=>patches.has(b.id)?{...b,fields:{...b.fields,next:patches.get(b.id)}}:b)
            for(const b of incoming)if(b.id.startsWith('guide-')&&!rows.some(r=>r.id===b.id))rows.push(b)
            rows=rows.map(b=>{
              const v=incoming.find(n=>n.id===b.id)
              return b.kind==='creator'&&!b.terms&&!b.locked.length&&v?.terms?{...b,terms:v.terms,reviewTerms:true}:b
            })
          }
        }
        if(copySaved||saved)rows=syncLayout({...base,blocks:rows},initial,incoming.filter(b=>!legacy||b.kind==='copy'))
        const newBudget=saved&&budget&&(!base.budget||sha(base.budget)===scope.layoutBudget)?budget:base.budget
        scope={...scope,grouped:legacy||scope.grouped,editedAt:Math.max(editedAt,scope.editedAt||0),copyAt:Math.max(copyAt,scope.copyAt||0),
          layout:[...initial.filter(b=>layoutBlock(b)&&!updating(b)),...incoming],layoutBudget:saved?sha(budget||{}):scope.layoutBudget}
        if(sha(rows)!==sha(base.blocks)||sha(newBudget||{})!==sha(base.budget||{})){
          const label=legacy?'整理推广策略':base.parent&&!['同步推广设置','同步上架文案'].includes(base.label)?'同步修改':copySaved?'同步上架文案':'同步推广设置'
          const next=derive(scope,base,blocks.parse(rows),label,{budget:newBudget})
          scope={...scope,head:next.id}
        }else put('scope',scope)
      }
      return {scope:sid,head:scope.head,source:sha(scope.snap)}
    }
    const seed=blocks.parse(input.blocks)
    for(const b of seed)check(!b.asset&&!b.refs.length&&!b.mediaLink,'请先登记素材')
    check(!snap.sources.length)
    scope={owner,id:sid,key,snap,editedAt,copyAt,layoutBudget:sha(budget||{}),adopted:{},archived:!!input.archived}
    const originals=masters(key)
    let base={blocks:[]}
    for(const cut of originals.length?originals:[null]){
      const rows=cut?blocks.parse([...seed.filter(b=>b.kind!=='shot'),...cut.shots]):seed
      base=derive(scope,base,rows,cut?.version||'初稿',{master:cut?.version,budget},false)
      if(cut)base=put('edition',{...base,changed:cut.version==='V2'?['S5']:[],confirmed:sha(cut.shots)})
      if(!scope.head)scope.head=base.id
    }
    put('scope',scope)
    return {scope:sid,head:scope.head,source:sha(snap)}
  }
  function thread(jobs){
    const proposals=new Map()
    return conversations(jobs,j=>{
      if(!proposals.has(j.id))proposals.set(j.id,get('proposal',j.proposal,j.owner))
      return proposals.get(j.id)
    })
  }
  function tasks(jobs){
    const chain=thread(jobs)
    return jobs.map(j=>task(j,chain))
  }
  function task(job,chain=thread(list('job',job.owner,job.scope))){
    const scope=get('scope',job.scope),result=get('proposal',job.proposal)
    const proposal=chain.state(result)
    const unavailable=job.state==='running'&&worker.ordersFor(job).some(o=>o.state==='pending'&&o.errors>=5)
    return {id:job.id,scope:job.scope,key:scope.key,name:job.snap.name,section:job.spec.section,revision:job.base,
      state:unavailable?'unknown':job.state,started:job.started,ended:job.ended,eta:job.eta,
      read:job.read||['answered','archived','cancelled','accepted','rejected'].includes(proposal),proposal,
      clock:Date.now(),chain:chain.root(job.id),targets:job.spec.ids,plan:job.plan,notice:job.notice,edition:result?.edition,
      missing:job.state==='failed'&&worker.ordersFor(job).some(o=>['failed','held','invalid'].includes(o.state))}
  }
  async function route(req,url,owner,input,paid,authorized=paid){
    const path=url.pathname.slice('/api/creation/v1/'.length).split('/')
    const [area,sid,action,rid,action2]=path,read=['GET','HEAD'].includes(req.method)
    const once=fn=>db.once(owner,input.operationId,[url.pathname,input],fn)
    if(area==='workspace'&&cloud&&read)return {workspace:owner,authorized}
    if(area==='status'&&read){
      check(!preview&&authorized,'请由已授权账号核对服务',403)
      const missing=[]
      if(!key&&!inject.api)missing.push('generation')
      if(!Number.isSafeInteger(budget)||budget<=0)missing.push('budget')
      if(gateway&&!origin)missing.push('origin')
      let media=video
      try{if(storage==='cos'&&publisher.valid)media=publisher.valid()}catch{media=false}
      if(gateway&&storage!=='none'&&(storage!=='cos'||!media))missing.push('reference')
      return {ready:readiness(),generation:paid,video:paid&&media,worker:workerReady(),...(missing.length?{missing}:{})}
    }
    if(area==='tasks'){
      if(read)return {tasks:tasks(list('job',owner))}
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
          tasks:tasks(list('job',owner,sid))}
      })}
    }
    check(area==='scopes','入口不存在',404)
    const scope=db.require('scope',sid,owner)
    const scoped=(k,id)=>{
      const v=db.require(k,id,owner);check(v.scope===sid,'内容范围不匹配',404);return v
    }
    const history=()=>thread(list('job',owner,sid))
    function liveProposal(pid,...states){
      const p=scoped('proposal',pid)
      check(states.includes(history().state(p)),'这次修改已处理，请查看最新结果',409)
      return p
    }
    const asset=id=>db.asset(owner,scope.key.product,id)
    const edition=id=>scoped('edition',id),head=edition(scope.head),publicEdition=e=>expose(e,scope.key)
    const capabilities={ai:paid,video:paid&&video}
    if(read){
      switch(action){
        case 'book':return {scope:sid,key:scope.key,snap:scope.snap,head:publicEdition(head),adopted:scope.adopted,
          editions:list('edition',owner,sid).map(({id,parent,changed,label,created,master,blocks})=>({id,parent,changed,label,created,master,
            priorSummary:scope.key.platform==='amazon'&&blocks.some(b=>b.id==='highlight'&&b.fields.text)})),
          drafts:list('draft',owner,sid),records:list('record',owner,sid),references:list('reference',owner,sid).map(r=>{
            const adopted=get('scope',r.source,owner)?.adopted
            return {...r,stale:r.blocks.some(b=>adopted?.[b.section]&&adopted[b.section]!==r.revision)}
          }),capabilities}
        case 'capabilities':return capabilities
        case 'editions':return publicEdition(edition(rid))
        case 'legacy-copy':{
          const item=edition(rid)
          return {value:scope.key.platform==='amazon'?item.blocks.find(b=>b.section==='copy'&&b.id==='highlight')?.fields.text||'':''}
        }
        case 'jobs':return task(scoped('job',rid))
        case 'proposals':{
          const p=scoped('proposal',rid),chain=history()
          const {id,base,changed,blocks,diff,question,spec}=p
          return {id,state:chain.state(p),base,changed,blocks,diff:diff?.map(c=>({...c,reason:forMerchant(c.reason)})),
            question:forMerchant(question,true),spec,history:chain.context(id).map(v=>({...v,question:forMerchant(v.question,true)}))}
        }
        case 'drafts':return scoped('draft',sha([sid,rid]))
        case 'assets':{
          const a=asset(rid)
          check(['jpg','mp4','audio'].includes(a.ext)&&(path[4]==='revisions'&&+path[5]===a.revision&&path[6]==='content'&&path.length===7))
          await db.ensure?.(a)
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
      let prior
      if(spec.parent){
        prior=liveProposal(spec.parent,'clarify','pending')
        const next=spec.answer||spec.instruction
        check(next,'请填写修改意见')
        const answering=prior.state==='clarify'
        check(!answering||spec.answer,'请补充说明')
        const source=prior.spec
        // A historical gallery clarification used a text operation. Its reply must produce a photo.
        const legacyPhoto=answering&&source.section==='gallery'&&source.mode!=='image'
        const current=spec.current
        const binary=source.mode==='image'||legacyPhoto
        check(answering||!['produce','vision'].includes(source.mode),'请回到对应内容进行修改')
        for(const k of Object.keys(spec))delete spec[k]
        Object.assign(spec,source,{parent:prior.id,history:history().context(prior.id)})
        if(legacyPhoto){
          check(source.ids.length===1,'请取消这次旧修改，重新指定要修改的图片')
          Object.assign(spec,{mode:'image',current,retouch:true,field:undefined})
        }
        if(answering)spec.answer=next
        else Object.assign(spec,{instruction:next,answer:undefined,mode:binary?'image':'edit',
          retouch:binary,includeImages:false,ids:source.ids.length?source.ids:prior.changed})
      }
      const original=edition(spec.revision)
      const base=prior?{...original,blocks:prior.blocks}:original
      const result=plan(scope,base,spec)
      if(publisher.maxTtl)check(result.orders.every(o=>o.kind!=='video'||grantWindow(o,list('timing'))+120000<=publisher.maxTtl),
        '参考图有效期不足，请缩短连续镜头或使用更长的授权期限')
      check(!result.orders.length||paid,'暂未配置生成服务，仍可编辑与导出',503)
      check(video||!result.orders.some(o=>o.kind==='video'),'请先配置参考图访问服务')
      return once(()=>{
        const row=put('plan',{...result,id:uuid(),owner,scope:sid,expires:Date.now()+600000})
        const changed=row.units.filter(u=>!u.file&&!u.master).map(u=>u.range)
        return {id:row.id,revision:base.id,eta:estimate(row.orders,list('order',undefined,null,true),cap,list('timing'),spec.mode==='produce'),
          ranges:changed,baked:row.baked,full:row.full,images:row.orders.filter(o=>o.kind==='image').map(o=>o.block),
          targets:[...new Set(row.orders.flatMap(o=>o.ids||[]))],
          references:[...new Set(row.orders.flatMap(o=>o.refs||[]))],
          reference:row.orders.some(o=>o.refs?.length),local:row.orders.length===0,expires:row.expires}
      })
    }
    if(action==='jobs'){
      const recovery=rid&&action2==='recover'
      const row=recovery?scoped('job',rid):scoped('plan',input.plan)
      const existingJob=()=>get('plan',row.id,owner)?.job
      if(!recovery&&existingJob())return task(scoped('job',existingJob()))
      if(!recovery&&row.spec.parent)liveProposal(row.spec.parent,'clarify','pending')
      const needs=recovery?input.confirm:row.orders.length
      check(!needs||paid,'生成服务暂不可用',503)
      check(!needs||(!gateway&&!cloud&&inject.api&&!key)||input.consent===true,'请确认本次生成',403)
      let account=emptyAccount
      if(needs)try{account=await api.account()}catch(e){
        check(false,e.http===429?'服务繁忙，尚未提交，请稍后再确认':'暂时无法核对生成权限，尚未提交',e.http===429?429:503)
      }
      return once(()=>{
        if(recovery){
          check(row.account===sha(key||'offline'),'请使用原任务的服务配置',409)
          return task(worker.recover(scoped('job',rid),input.confirm,account,budget))
        }
        if(existingJob())return task(scoped('job',existingJob()))
        if(row.spec.parent)liveProposal(row.spec.parent,'clarify','pending')
        check(row.expires>Date.now()&&row.source===sha(get('scope',sid).snap),'资料或计划已更新，请重新确认',409)
        check(!row.orders.some(o=>o.refs?.length)||input.authorize===true,'请确认参考图授权')
        const intent=sha([owner,sid,row.base,row.spec,row.source])
        const chain=history()
        const existing=list('job',owner,sid).find(j=>j.intent===intent&&!['cancelled','rejected','answered','archived'].includes(chain.state(get('proposal',j.id)))&&(!j.ended||j.state==='unknown'||j.started+60000>Date.now()||get('proposal',j.id)?.state==='pending'))
        if(existing)return task(existing)
        const job={...row,plan:row.id,id:uuid(),account:sha(key||'offline'),intent,product:scope.key.product,authorized:!!input.authorize,
          ...(cloud&&!req.headers.has('x-fc-assertion')?{workspaceGrant:true}:{})}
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
          if(input.adjustments){
            validHead()
            const next=structuredClone(head.blocks)
            for(const item of input.adjustments){
              const b=next.find(x=>x.id===item.id)
              check(b?.terms&&!b.locked.length)
              for(const k of ['rateBp','samples','fee'])b.terms.defaults[k]=record.numbers[k]
              for(const k of ['invite','brief','confirm','noReply','dispatch','delivery','renew'])if(Object.hasOwn(item.fields,k)&&k in b.fields)b.fields[k]=item.fields[k]
              b.reviewTerms=!!item.review
            }
            derive(scope,head,blocks.parse(next),'调整合作预算',{budget:record.numbers})
          }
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
      if(action==='proposals'&&action2==='cancel'){
        const p=liveProposal(rid,'clarify')
        put('proposal',{...p,state:'cancelled'})
        return {cancelled:true}
      }
      if(action==='proposals'&&action2==='decisions'){
        const p=liveProposal(rid,'pending')
        if(input.reject){put('proposal',{...p,state:'rejected'});return {rejected:true}}
        check(p.base===scope.head||input.branch,conflict,409)
        const next=derive(scope,edition(p.base),p.blocks,'审核通过',p.units?{units:p.units}:{},p.base===scope.head)
        put('proposal',{...p,state:'accepted',edition:next.id})
        return {id:next.id}
      }
      if(!input.branch)validHead()
      const base=edition(input.revision)
      if(action==='styles'){
        const style=z.strictObject({layout:z.enum(['auto','left','right','columns']),tone:z.enum(['auto','dark','light','white']),
          font:z.enum(['sans','serif']),color:z.string().regex(/^#[a-f0-9]{6}$/i).optional()}).parse(input.style)
        check(sha(style)!==sha(base.style||{}),'当前已使用这套排版')
        return {id:derive(scope,base,base.blocks,'调整图文排版',{style}).id}
      }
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
        return {id:derive(scope,head,e.blocks,'恢复历史',{budget:e.budget,style:e.style,master:e.master,units:e.units||[],confirmed:e.confirmed,originalSource:e.originalSource}).id}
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
      if(gateway||cloud&&req.headers.has('x-fc-assertion')){
        const who=verifiedIdentity(req,identity)
        check(who,'请登录已授权的工作台',401)
        check(!write||who.write,'当前账号无编辑权限',403)
        const owner=sha(['gateway',who.tenant,who.subject])
        const result=await route(req,url,owner,write?await req.json():{},!!(who.spend&&who.write&&enabled),who.spend&&who.write)
        return result instanceof Response?result:Response.json(result,{headers})
      }
      let session=req.headers.get('cookie')?.match(/(?:^|;\s*)fc_workspace=([0-9a-f]{64})(?:;|$)/)?.[1]
      if(!session){
        session=randomBytes(32).toString('hex')
        headers['Set-Cookie']='fc_workspace='+session+'; Path=/api/creation/; HttpOnly; SameSite=Strict; Max-Age=31536000'+(cloud||gateway||url.protocol==='https:'?'; Secure':'')
      }
      const local=['127.0.0.1','localhost','[::1]'].includes(url.hostname)
      const owner=sha(session)
      const paid=cloud?enabled&&await inject.permission(owner):enabled&&local&&!gateway
      const result=await route(req,url,owner,write?await req.json():{},paid)
      if(result instanceof Response)return result
      return Response.json(result,{headers})
    }catch(e){
      const bad=e instanceof z.ZodError||e instanceof SyntaxError
      return Response.json({error:e.public?e.message:bad?'内容格式不符合要求，请检查字段':'服务暂不可用，请保留原稿稍后再试'},{status:e.public?e.status:bad?422:503,headers})
    }
  }
  return {handle,db,worker,readiness,async close(){await worker.close();db.close()}}
}
let instance
export function service(env,dependencies){return instance??=createService(env,dependencies)}
