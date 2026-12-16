import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import sharp from 'sharp'
import {store} from '../server/creation/store.mjs'
import {queue,estimate} from '../server/creation/queue.mjs'
import {provider,retryAfter} from '../server/creation/provider.mjs'

const account={allowed:['text','vision','image','video'],available:10000000}
async function fixture(t){
  const dir=mkdtempSync(join(tmpdir(),'fc-queue-'))
  let db=store(dir),worker
  const img=await sharp({create:{width:360,height:360,channels:3,background:'#305890'}}).jpeg().toBuffer()
  const photo=db.save('owner','product',img,'jpg')
  const log=[]
  const api={
    async submit(order){
      log.push(['submit',order.id])
      return order.kind==='image'?{upstream:'img-'+order.id}:{output:{status:'no_change',reason:'unchanged'}}
    },
    async query(o){log.push(['query',o.upstream]);return {url:o.upstream}},
    async download(url){log.push(['download',url]);return img}
  }
  const post={run:async job=>{log.push(['post',job.id]);return {id:job.id}}}
  function restart(){
    db.close();db=store(dir)
    worker=queue(db,api,{close(){}},(...args)=>post.run(...args))
  }
  restart()
  const task={id:'task',owner:'owner',scope:'s',account:'account',product:'product'}
  const add=orders=>worker.enqueue(task,orders,account.available,account)
  const order=(id,kind='image')=>({id,kind,prompt:'product image',refs:kind==='image'?[photo.id]:[]})
  async function next(){
    const o=worker.claim()
    if(o)await worker.execute(o)
    return o
  }
  t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true})})
  return {api,post,restart,add,order,next,log,get db(){return db},get worker(){return worker},
    job:()=>db.get('job',task.id),row:id=>db.get('order',id)}
}
test('restart with accepted order, failed download, failed assembly: 1 submit; reuse existing response',async t=>{
  const f=await fixture(t)
  f.add([f.order('one')])
  await f.next()
  assert.equal(f.row('one').state,'pending')
  f.restart()
  f.db.put('order',{...f.row('one'),next:0})
  const download=f.api.download
  f.api.download=async()=>{throw Error()}
  await f.next();await f.next();await f.next()
  assert.equal(f.row('one').state,'download_failed')
  assert.equal(f.job().state,'failed')
  f.api.download=download
  f.worker.recover(f.job(),false)
  const post=f.post.run;f.post.run=async()=>{throw Error()}
  await f.next();await f.next()
  assert.equal(f.job().state,'post_failed')
  f.restart();f.post.run=post
  f.worker.recover(f.job(),false)
  await f.next()
  assert.equal(f.job().state,'done')
  assert.equal(f.log.filter(([x])=>x==='submit').length,1)
  assert.equal(f.log.filter(([x])=>x==='download').length,1)
  assert.ok(f.log.filter(([x])=>x==='query').every(([,id])=>id==='img-one'))
})
test('unknown submit remains held across restart and cannot be ordered twice',async t=>{
  const f=await fixture(t)
  f.add([f.order('unknown','text')])
  let calls=0
  f.api.submit=async()=>{calls++;throw Error('network')}
  await f.next();f.restart();await f.next()
  assert.equal(f.job().state,'unknown')
  assert.throws(()=>f.worker.recover(f.job(),true,account,10000000))
  assert.throws(()=>f.worker.enqueue({id:'another',owner:'new'},[f.order('new','text')],50000,account))
  assert.equal(calls,1)
})
test('independent work is retained; explicit recovery only creates a new missing order',async t=>{
  const f=await fixture(t)
  const a=f.order('a','text'),b=f.order('b','text'),c={...f.order('c','text'),after:['a','b']}
  f.add([a,b,c])
  const submit=f.api.submit
  f.api.submit=async order=>{
    if(order.id==='b')throw Object.assign(Error(),{http:422})
    return submit(order)
  }
  await f.next();await f.next();await f.next()
  assert.equal(f.job().state,'failed')
  assert.equal(f.row('a').state,'done')
  assert.equal(f.row('c').state,'held')
  assert.throws(()=>f.worker.recover(f.job(),false))
  f.worker.recover(f.job(),true,account,account.available)
  const second=await f.next(),third=await f.next()
  assert.ok(third.after.includes(second.id))
  await f.next()
  assert.equal(f.job().state,'done')
  assert.equal(f.log.filter(([,k])=>k==='a').length,1)
})
test('initial 6 + 6 media and shared 4 text/vision, queued upstream occupies capacity',async t=>{
  const f=await fixture(t)
  for(const [k,n] of [['image',6],['video',6],['text',4]]){
    const tasks=Array.from({length:n+1},(_,i)=>({...f.order(k+i,k==='text'&&i%2?'vision':k),duration:3}))
    f.worker.enqueue({id:k,scope:k,owner:'owner'},tasks,10000000,account)
    const claimed=[]
    for(let i=0;i<n;i++){
      const order=f.worker.claim()
      claimed.push(order.id)
      f.db.put('order',{...order,state:'pending',upstream:'accepted',next:Date.now()+30000})
    }
    assert.equal(f.worker.claim(),undefined)
    for(const o of tasks)f.db.put('order',{...f.row(o.id),state:'done'})
    await f.next()
    console.log('claimed',k,claimed.length)
  }
})
test('provider wire contract, strict JSON, throttling and aggregate ETA',async()=>{
  const sent=[]
  const api=provider('fixture',async(url,opts)=>{
    sent.push([url,opts.method])
    if(opts.method==='POST')return Response.json({task_id:'original-1'})
    return Response.json({status:'completed',video_url:'https://example.com/a.mp4'})
  })
  const order={kind:'video',id:'v',duration:3}
  const {upstream}=await api.submit(order,{})
  assert.equal((await api.query({...order,upstream})).url,'https://example.com/a.mp4')
  assert.deepEqual(sent.map(([u,m])=>m+' '+new URL(u).pathname),['POST /v1/video/generations','GET /v1/video/generations/original-1'])
  assert.equal(retryAfter('30'),30000)
  assert.equal(estimate([order]),280)
  assert.ok(estimate([order,{...order,id:'b',after:['v']}])>500)
  assert.ok(estimate(Array.from({length:7},(_,i)=>({kind:'image',id:i})))===232)
})
test('an expiring grant cannot trigger an upstream video submission',async t=>{
  const f=await fixture(t)
  let closed=0
  const publisher={async grant(){return {urls:['https://example.com/ref.jpg'],expires:Date.now()+2000,release:async()=>{closed++}}}}
  const worker=queue(f.db,f.api,publisher,async()=>{})
  f.add([{...f.order('clip'),kind:'video',ratio:'16:9',duration:3}])
  await worker.execute(worker.claim())
  assert.equal(f.row('clip').state,'failed')
  assert.equal(closed,1)
  assert.equal(f.log.length,0)
})

test('time projection only follows requested lanes, not unrelated queue tail or the grant window',async()=>{
  const {bucket,grantWindow}=await import('../server/creation/queue.mjs')
  const one={id:'edit',kind:'text',section:'ads',patch:true,mode:'edit',fields:1}
  const picture={id:'image',kind:'image'},video={id:'video',kind:'video',duration:3}
  const samples=(o,durations)=>durations.map(seconds=>({seconds,bucket:bucket(o)}))
  const short=estimate([one],[],undefined,samples(one,[6,8,10,11,12,14,15,8]))
  assert.ok(short<25)
  assert.ok(estimate([one])<estimate([{...one,fields:3}]))
  assert.ok(estimate([{...one,fields:3}])<estimate([{...one,patch:false,mode:'regenerate',fields:9}]))
  assert.equal(estimate([picture]),120)
  assert.equal(estimate([picture],[{...video,state:'waiting'}]),120)
  assert.equal(estimate([picture,{...picture,id:'b'}]),120)
  assert.ok(estimate([picture],[],undefined,samples(picture,Array(12).fill(64)))<90)
  assert.equal(estimate([],[],undefined,[],true),35)
  assert.ok(estimate([video])<estimate([{...video,duration:10}]))
  assert.ok(grantWindow(video,[])>=600000)
})
