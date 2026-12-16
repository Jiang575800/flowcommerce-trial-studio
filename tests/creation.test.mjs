import {test} from 'node:test'
import a from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import sharp from 'sharp'
import {createService} from '../server/creation/service.mjs'
import {localPublisher} from '../server/creation/access.mjs'
import {sha,uuid,applyChanges,parseModel} from '../server/creation/domain.mjs'
import {planFilm,masters} from '../server/creation/film.mjs'
import {payload} from '../server/creation/provider.mjs'

const account={available:100000000,allowed:['text','image','video','vision']}
const key={shop:'mine',product:'soap',platform:'amazon',variant:'default',market:'US',locale:'en',purpose:'listing',campaign:'primary'}
const snap={name:'Soap tray',facts:{color:'blue'},sources:[],ratio:'16:9'}
const blocks=['title','B1','B2'].map(id=>({id,label:id,section:'copy',kind:'copy',fields:{text:'A blue tray'},locked:id==='B2'?['text']:[]}))
const change={op:'set',block_id:'B1',field:'text',value:'Blue soap tray',fact_ids:['color'],reason:'明确颜色'}
const output={status:'patch',changes:[change]}
const api={account:async()=>account,submit:async()=>({output,upstream:'order_1'})}
const setup=(t,transport=api)=>{
  const env={FC_CREATION_DIR:mkdtempSync(join(tmpdir(),'fc-test-')),FC_CREATION_BUDGET_CNY:'100'}
  const instances=[]
  const open=()=>{const s=createService(env,{api:transport,manual:true});instances.push(s);return s}
  const s=open()
  t.after(async()=>{for(const app of instances)await app.close();rmSync(env.FC_CREATION_DIR,{recursive:true,force:true})})
  let cookie=''
  async function req(path,input,status=200,anonymous=false){
    const res=await s.handle(new Request('http://localhost/api/creation/v1/'+path,{method:input?'POST':'GET',
      headers:{cookie:anonymous?'':cookie,'content-type':'application/json'},body:input&&JSON.stringify({operationId:uuid(),...input})}))
    if(!cookie)cookie=res.headers.get('set-cookie').split(';')[0]
    const data=await res.json()
    a.equal(res.status,status,path+' '+data.error)
    return data
  }
  return {...s,open,req}
}
test('patch rejects invalid evidence, invented IDs, HTML, invalid JSON and locks',()=>{
  const spec={ids:[],section:'copy'}
  for(const bad of [{fact_ids:['weight']},{block_id:'B2'},{block_id:'ghost'},{field:'price'},{reason:''},{value:'<b>html'},{value:'Guaranteed waterproof'}])
    a.throws(()=>applyChanges(blocks,snap,spec,{...output,changes:[{...change,...bad}]}))
  a.throws(()=>parseModel('{'))
  a.deepEqual(applyChanges(blocks,snap,spec,output).changed,['B1'])
  a.equal(applyChanges(blocks,snap,spec,{status:'clarify',question:'哪条？'}).status,'clarify')
})
test('session, persistent idempotency, close page, stale branch, restore and adoption',async t=>{
  const {worker,req,db}=setup(t)
  const {scope,head}=await req('resolve',{key,snap,blocks}),p='scopes/'+scope+'/'
  await req(p+'book',null,404,true)
  const spec={revision:head,mode:'edit',instruction:'只改第一条',section:'copy'}
  const plan=await req(p+'plans',{spec})
  const op={operationId:uuid(),plan:plan.id}
  const job=await req(p+'jobs',op)
  a.equal((await req(p+'jobs',op)).id,job.id)
  a.equal((await req(p+'jobs',{plan:(await req(p+'plans',{spec})).id})).id,job.id)
  const edit={revision:head,change:{id:'title',fields:{text:'Bath tray'}}}
  const saved=await req(p+'editions',edit)
  await req(p+'editions',edit,409)
  await worker.execute(worker.claim());await worker.execute(worker.claim())
  a.equal(db.list('order').length,1)
  const prop=await req(p+'proposals/'+job.id)
  a.deepEqual(prop.changed,['B1'])
  await req(p+'proposals/'+job.id+'/decisions',{},409)
  const branch=await req(p+'proposals/'+job.id+'/decisions',{branch:true})
  a.equal((await req(p+'book')).head.id,saved.id)
  const restored=await req(p+'restore',{revision:saved.id,from:branch.id})
  await req(p+'adoptions',{revision:restored.id,section:'copy'})
  a.equal((await req(p+'book')).adopted.copy,restored.id)
})
test('two worker connections share global cap, classes, throttle and dependencies',async t=>{
  const {worker,open,db}=setup(t)
  const other=open(),owner='merchant'
  const entry=(kind,n,after=[])=>({kind,id:kind+n,after,duration:3})
  for(const kind of ['video','image','text','vision']){
    const job={owner,scope:kind,product:'test',id:kind,account:sha('offline')}
    worker.enqueue(job,Array.from({length:10},(_,i)=>entry(kind,i,i===9?[kind+0]:[])),100000000,account)
  }
  const seen=[]
  for(let i=0;i<15;i++){
    const o=(i%2?worker:other.worker).claim()
    if(o)seen.push(o)
  }
  a.equal(seen.length,12)
  for(const kind of ['video','image'])a.ok(seen.filter(o=>o.kind===kind).length<=6)
  a.ok(seen.filter(o=>['text','vision'].includes(o.kind)).length<=4)
  a.equal(seen.some(o=>o.after.length),false)
  db.put('order',{...seen[0],state:'pending',lease:null,next:Date.now()+20000})
  a.equal(worker.claim(),undefined)
  db.put('order',{...seen[0],state:'submitting',lease:1})
  other.worker.claim()
  a.equal(db.get('order',seen[0].id).state,'unknown')
})
test('definitive rate limit reduces the shared channel and never automatically pays again',async t=>{
  const {worker,db}=setup(t,{...api,async submit(){throw Object.assign(Error(),{http:429,wait:42000})}})
  worker.enqueue({id:'A',scope:'A',owner:'A',account:sha('offline')},[{kind:'text',prompt:'x',id:'A'}],1000000,account)
  await worker.execute(worker.claim())
  a.equal(db.get('limit','text').n,2)
  a.ok(db.get('limit','text').until-Date.now()>39000)
  a.equal(worker.claim(),undefined)
})
test('jpeg in vision and image; private revocable per-consumer access for video',async()=>{
  const buf=await sharp({create:{width:32,height:32,channels:3,background:'red'}}).jpeg().toBuffer()
  const vision=await payload({kind:'vision'},[buf]),image=await payload({kind:'image'},[buf])
  a.equal(vision.messages[0].content[1].image_url.url,image.images[0])
  let closed=0
  const pub=localPublisher('fixture',async origin=>({origin,close(){closed++}}))
  try{
    const one=await pub.grant([buf]),two=await pub.grant([buf])
    a.equal(sha(Buffer.from(await (await fetch(one.urls[0])).arrayBuffer())),sha(buf))
    await one.release()
    a.equal((await fetch(one.urls[0])).status,404)
    a.equal((await fetch(two.urls[0],{method:'HEAD'})).status,200)
    a.equal((await fetch(new URL('/',two.urls[0]))).status,404)
    a.equal(closed,0);await two.release();a.equal(closed,1)
  }finally{await pub.close()}
})
test('S1 revision respects verified boundary; S4+S5 share a single visual fingerprint',()=>{
  const [archive]=masters({...key,product:'demo-B08JTPNQP1'})
  const rows=structuredClone(archive.shots),input={...snap,sources:['core']}
  const asset=id=>({id,digest:'hash',revision:1})
  rows[0].fields.action='Pan down'
  const cuts=planFilm(rows,input,asset,[],archive)
  a.deepEqual(cuts.map(u=>u.range),[[1,1],[2,6]])
  rows.forEach((b,i)=>{b.fields.seconds='3';b.fields.join=i===3?'must':i===2||i===4?'break':'free'})
  const orig=planFilm(rows,input,asset).map((u,i)=>({...u,file:'f'+i,order:'o'+i}))
  rows[4].fields.subtitle='New subtitle'
  a.ok(planFilm(rows,input,asset,orig).every(u=>u.file))
  rows[4].fields.action='Lift the strap'
  a.deepEqual(planFilm(rows,input,asset,orig).filter(u=>!u.file).map(u=>u.range),[[4,5]])
  a.ok(planFilm(rows,{...input,sources:['new']},asset,orig).every(u=>!u.file))
})
test('media locks, records, version references and budget guard',async t=>{
  const {req}=setup(t)
  const asset={id:'G1',section:'gallery',label:'Hero',kind:'gallery',fields:{role:'hero',prompt:'daylight'},locked:['role','prompt']}
  const rows=[asset,{...asset,id:'G2',locked:[]},...blocks]
  const {scope,head}=await req('resolve',{key,snap,blocks:rows}),p='scopes/'+scope+'/'
  for(const change of [{id:'G1',refs:[]},{id:'G1',operation:'remove'},{id:'G2',operation:'move',direction:-1}]){
    await req(p+'editions',{revision:head,change},422)
  }
  await req(p+'records',{record:{type:'budget',target:'current',numbers:{days:0}}},422)
  await req(p+'records',{record:{type:'performance',target:'invalid'}},422)
  const budget=await req(p+'records',{record:{type:'budget',target:'current',numbers:{days:7}}})
  const record={type:'performance',target:'G2',window:'7 days',note:'import',numbers:{spend:250}}
  const r=await req(p+'records',{record})
  a.equal(r.budget,budget.id)
  a.equal((await req(p+'records',{record})).id,r.id)
  await req(p+'editions',{revision:head,change:{id:'G2',operation:'remove'}},422)
  await req(p+'adoptions',{revision:head,section:'copy'})
  await req(p+'references',{reference:{source:scope,revision:head,ids:['B1']}})
  const next=await req(p+'editions',{revision:head,change:{id:'B1',fields:{text:'new copy'}}})
  await req(p+'adoptions',{revision:next.id,section:'copy',expected:head})
  const book=await req(p+'book')
  a.equal(book.references[0].stale,true)
  a.equal(book.references[0].blocks[0].fields.text,blocks[1].fields.text)
  a.equal(book.records.length,2)
})
test('clarification cannot broaden the authorized fields or switch the base edition',async t=>{
  const {req,worker,db}=setup(t,{...api,submit:async()=>({output:{status:'clarify',question:'Please clarify'}})})
  const {scope,head}=await req('resolve',{key,snap,blocks}),p='scopes/'+scope+'/'
  const spec={revision:head,mode:'edit',ids:['B1'],field:'text',instruction:'改一下',section:'copy'}
  const plan=await req(p+'plans',{spec})
  const job=await req(p+'jobs',{plan:plan.id})
  await worker.execute(worker.claim());await worker.execute(worker.claim())
  const next=await req(p+'editions',{revision:head,change:{id:'title',fields:{text:'New tray'}}})
  const updated=await req(p+'plans',{spec:{...spec,revision:next.id,ids:[],parent:job.id,answer:'简短一些'}})
  a.equal(updated.revision,head)
  a.deepEqual(updated.targets,['B1'])
  a.equal(db.get('plan',updated.id).spec.answer,'简短一些')
})

test('legacy plan groups by identity and preserves edits, blanks, locks, adopted text and the previous budget',async t=>{
  const {req}=setup(t)
  const offer=(id,title,section='home')=>({id,label:title,kind:'offer',section,fields:{title,body:'original',evidence:'reason',next:'call'}})
  const legacy=['购买决策','选题一','选题二','选题三'].map((title,i)=>offer('home-'+i,title))
  const existing=[...legacy,offer('ads-4','广告','ads')]
  const {scope,head}=await req('resolve',{key,snap,blocks:existing,budget:{cost:1420}})
  const url='scopes/'+scope+'/'
  await req(url+'adoptions',{revision:head,section:'home'})
  const edit=await req(url+'editions',{revision:head,change:{id:'home-0',fields:{title:'客户问题',body:''}}})
  const locked=await req(url+'editions',{revision:edit.id,change:{id:'home-2',operation:'lock',locked:['title']}})
  const next=['strategy-goal','home-0','strategy-channel','strategy-budget','strategy-review'].map(id=>offer(id,id))
  const incoming={key,snap,legacy,blocks:[...next,...legacy.slice(1).map(b=>({...b,section:'ads'})),existing[4]],budget:{cost:1420}}
  const result=await req('resolve',incoming)
  a.notEqual(result.head,locked.id)
  const book=await req(url+'book'),rows=book.head.blocks
  a.equal(rows.filter(b=>b.section==='home').length,5)
  a.equal(rows.find(b=>b.id==='home-0').fields.title,'客户问题')
  a.equal(rows.find(b=>b.id==='home-0').fields.body,'')
  a.deepEqual(rows.find(b=>b.id==='home-2').locked,['title'])
  a.equal(rows.find(b=>b.id==='home-2').section,'ads')
  a.equal(rows.find(b=>b.id==='ads-4').fields.title,'广告')
  a.equal(book.adopted.home,head)
  a.equal((await req(url+'editions/'+head)).blocks[0].fields.title,'购买决策')
  a.equal((await req('resolve',incoming)).head,result.head)
  incoming.blocks[0].fields.title='新目标'
  incoming.blocks[1].fields.title='another'
  incoming.blocks[1].fields.body='reseed'
  incoming.budget.cost=1500
  const current=await req('resolve',{...incoming,editedAt:3})
  const currentBook=await req(url+'book')
  a.equal(currentBook.head.blocks[0].fields.title,'新目标')
  a.equal(currentBook.head.blocks[1].fields.title,'客户问题')
  a.equal(currentBook.head.blocks[1].fields.body,'')
  a.equal(currentBook.head.budget.cost,1500)
  a.equal((await req('resolve',{...incoming,editedAt:1})).head,current.head)
  await req(url+'restore',{revision:current.head,from:head})
  a.equal((await req(url+'book')).head.budget.cost,1420)
})

test('Chinese merchant instructions keep language and never echo editing rules',()=>{
  const r={id:'ads-5',section:'ads',kind:'offer',label:'投放',fields:{next:'保留预算'},locked:[]}
  for(const value of ['Keep the budget unchanged','不虚构实绩']){
    r.section=value.includes('实绩')?'reports':'ads'
    a.throws(()=>applyChanges([r],snap,{section:r.section,ids:[r.id]},{status:'patch',changes:[{...change,block_id:r.id,field:'next',value}]}))
  }
})
