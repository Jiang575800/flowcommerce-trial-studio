import test from 'node:test'
import assert from 'node:assert/strict'
import {createHmac,randomBytes,randomUUID} from 'node:crypto'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import sharp from 'sharp'
import {serviceKey,originFor} from '../server/creation/config.mjs'
import {cosPublisher,officialClients} from '../server/creation/cos.mjs'
import {localMappedCOS} from '../server/creation/provider.mjs'
import {createService} from '../server/creation/service.mjs'
import {store} from '../server/creation/store.mjs'
import {sha} from '../server/creation/domain.mjs'
import {createCloudbaseGateway} from '../server/cloudbase-gateway.mjs'
import {once} from 'node:events'

function dir(t){
 const path=mkdtempSync(join(tmpdir(),'fc-tenant-'))
 t.after(()=>rmSync(path,{force:true,recursive:true}))
 return path
}
test('server-only explicit configuration, broken mounts, local media opt-in',t=>{
 const path=join(dir(t),'fixture.json')
 const env={FC_NIGUANG_FILE:path,NG_API_KEY:'legacy'}
 assert.throws(()=>serviceKey(env),/配置/)
 assert.equal(serviceKey({...env,NIGUANG_API_KEY:' current '}),'current')
 writeFileSync(path,'{}')
 assert.throws(()=>serviceKey(env),/配置/)
 writeFileSync(path,JSON.stringify({NIGUANG_API_KEY:'file',other:'ignored'}))
 assert.equal(serviceKey({...env,NIGUANG_API_KEY:' '}),'file')
 assert.equal(serviceKey({NG_API_KEY:'legacy'}),'legacy')
 assert.throws(()=>originFor({FC_PUBLIC_ORIGIN:'http://invalid'}))
 assert(localMappedCOS('fixture-1250000000.cos.ap-nanjing.myqcloud.com','198.19.1.2'))
 assert(!localMappedCOS('fixture-1250000000.cos.ap-nanjing.myqcloud.com','127.0.0.1'))
 assert(!localMappedCOS('example.invalid','198.19.1.2'))
})
const key={shop:'shop',product:'p',platform:'amazon',market:'US',variant:'default',locale:'en',campaign:'primary',purpose:'promotion'}
const seed={key,snap:{facts:{},name:'Demo',sources:[],ratio:'16:9'},blocks:[{id:'title',kind:'copy',section:'copy',fields:{text:'Sample'},label:'title'}]}
test('gateway readiness reflects internal storage, only verified tenant and consent may enqueue',async t=>{
 const secret=randomBytes(48).toString('hex'),origin='https://example.invalid'
 const env={FC_RUNTIME:'gateway',FC_MODE:'business',FC_PUBLIC_ORIGIN:origin,FC_CREATION_DIR:dir(t),
   FC_CREATION_BUDGET_CNY:'.08',FC_IDENTITY_SECRET:secret,FC_REF_STORAGE:'none'}
 const api={account:async()=>({allowed:['text'],available:10000000}),submit:async()=>({output:{status:'no_change',reason:'Fixture'}})}
 const fc=createService(env,{api})
 t.after(()=>fc.close())
 const gateway=createCloudbaseGateway({internalPort:1,publicOrigin:origin,readiness:fc.readiness,business:true})
 gateway.listen(0,'127.0.0.1')
 await once(gateway,'listening')
 t.after(()=>gateway.close())
 const base='http://127.0.0.1:'+gateway.address().port
 assert.equal((await fetch(base+'/healthz')).status,200)
 assert.equal((await fetch(base+'/api/creation/v1/resolve',{method:'POST'})).status,403)
 const all=['creation:read','creation:write','creation:spend']
 async function req(path,input,status=200,permissions=all,tenant='one'){
   const url='http://localhost/api/creation/v1/'+path,method=input?'POST':'GET'
   const claims=Buffer.from(JSON.stringify({tenant,sub:'user',aud:'flowcommerce',exp:Math.floor(Date.now()/1000)+30,permissions})).toString('base64url')
   const mac=createHmac('sha256',secret).update([method,new URL(url).pathname,claims].join('\n')).digest('base64url')
   const response=await fc.handle(new Request(url,{method,headers:{'content-type':'application/json','x-fc-assertion':permissions?claims+'.'+mac:'','x-user':'ignored'},
    body:input&&JSON.stringify({operationId:randomUUID(),...input})}))
   assert.equal(response.status,status,path)
   return response.json()
 }
 await req('resolve',seed,401,null)
 await req('resolve',seed,403,['creation:read'])
 const {scope,head}=await req('resolve',seed)
 const p='scopes/'+scope+'/'
 await req(p+'book',undefined,404,all,'two')
 const ready=await req('status')
 assert.deepEqual(ready,{ready:true,generation:true,video:false,worker:true})
 const spec={mode:'edit',ids:['title'],section:'copy',revision:head,instruction:'Shorten'}
 const plan=await req(p+'plans',{spec})
 await req(p+'jobs',{plan:plan.id},403)
 await req(p+'jobs',{plan:plan.id,consent:true},503,all.slice(0,2))
 assert.equal(fc.db.list('order').length,0)
 await req(p+'jobs',{plan:plan.id,consent:true})
 const next=await req(p+'plans',{spec:{...spec,instruction:'Rewrite'}})
 await req(p+'jobs',{plan:next.id,consent:true},422)
 assert.equal(fc.db.list('order').length,1)
 await fc.worker.close()
 assert.equal((await fetch(base+'/healthz')).status,503)
})
test('private COS adapter: separate consumers, bounded TTL, anonymous JPEG verification, partial cleanup and restart',async t=>{
 const env={FC_COS_BUCKET:'fixture-1250000000',FC_COS_REGION:'ap-guangzhou',FC_COS_ID:'fixture',FC_COS_SECRET:'offline',FC_COS_TTL_SECONDS:'3600'}
 const dirName=dir(t)
 const jpg=async background=>sharp({create:{width:18,height:19,channels:3,background}}).jpeg().toBuffer()
 const data=await Promise.all([jpg('red'),jpg('blue')])
 const remote=new Map()
 let clock=Date.now(),fail=false,unavailable=false,html=false
 const ops={now:()=>clock,clients:()=>({
   put:async p=>{assert.equal(p.ContentLength,p.Body.length);assert.equal(p.ContentType,'image/jpeg');if(fail&&remote.size)throw Error();remote.set(p.Key,p.Body)},
   remove:async p=>{if(unavailable)throw Error();remote.delete(p.Key)},
   url:async p=>'https://'+p.Bucket+'.cos.'+p.Region+'.myqcloud.com/'+p.Key+'?fixture-expiry='+String(clock+p.Expires*1000)
 }),verify:async link=>{
    const u=new URL(link),body=remote.get(u.pathname.slice(1))
    if(!body||clock>=+u.searchParams.get('fixture-expiry'))return new Response(null,{status:403})
    return new Response(body,{headers:{'content-type':html?'text/html':'image/jpeg','content-length':String(body.length)}})
 }}
 const scope={tenant:'tenant',job:'example',order:'order'}
 let db=store(dirName),pub=cosPublisher(env,db,ops)
 const one=await pub.grant(data,2261000,scope),two=await pub.grant(data,900000,{...scope,order:'second'})
 assert.equal(one.expires,Math.floor(clock/1000)*1000+2261000)
 assert.equal(remote.size,4)
 assert(!JSON.stringify(db.list('cosLease')).includes('https://'))
 for(const [i,u] of one.urls.entries())assert.equal(sha(Buffer.from(await (await ops.verify(u)).arrayBuffer())),sha(data[i]))
 await one.release();await one.release()
 assert.equal((await ops.verify(one.urls[0])).status,403)
 assert.equal((await ops.verify(two.urls[0])).status,200)
 clock+=900001
 assert.equal((await ops.verify(two.urls[0])).status,403)
 await pub.sweep()
 assert.equal(remote.size,0)
 fail=true;await assert.rejects(pub.grant(data,900000,scope));fail=false
 assert.equal(remote.size,0)
 html=true;await assert.rejects(pub.grant(data,900000,scope));html=false
 assert.equal(remote.size,0)
 await assert.rejects(pub.grant(data,3600001,scope))
 const lease=await pub.grant(data,900000,scope)
 db.put('order',{id:'order',state:'unknown'})
 await pub.sweep()
 assert.equal(remote.size,2)
 unavailable=true;await lease.release();await pub.close();db.close()
 unavailable=false;db=store(dirName);pub=cosPublisher(env,db,ops)
 await pub.close()
 assert.equal(remote.size,0)
 const limited=cosPublisher({...env,FC_COS_TOKEN:'temporary',FC_COS_EXPIRES:String(Math.floor((clock+200000)/1000))},db,ops)
 await assert.rejects(limited.grant(data,900000,scope))
 await limited.close();db.close()
})
test('official COS signed GET uses seconds and a session token without contacting a bucket',async()=>{
 const client=officialClients({SecretId:'test',SecretKey:'fixture',SecurityToken:'test'})
 const u=new URL(await client.url({Bucket:'example-1250000000',Region:'ap-guangzhou',Key:'a/b.jpg',Expires:2700}))
 assert.equal(u.protocol,'https:')
 const [start,end]=u.searchParams.get('q-sign-time').split(';').map(Number)
 assert.equal(end-start,2700)
 assert.ok(u.searchParams.get('q-signature'))
 assert.ok(u.searchParams.has('x-cos-security-token'))
})
