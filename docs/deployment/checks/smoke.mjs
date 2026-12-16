import assert from 'node:assert/strict'
import {randomUUID,createHmac} from 'node:crypto'
import {writeFileSync,readFileSync,statSync} from 'node:fs'
import {setTimeout as wait} from 'node:timers/promises'
const origin='http://127.0.0.1:'+process.env.PORT
const api=origin+'/api/creation/v1/'
const state='/app/.demo-data/restart-check.json'
let cookie
for(let i=0;i<70;i++){
  const response=await fetch(origin+'/healthz').catch(()=>null)
  if(response?.ok)break
  await wait(1000)
}
const ready=await fetch(origin+'/healthz')
assert.equal(ready.status,200)
assert.equal(await ready.text(),'ready')
const first=process.argv[2]==='first'
const site='https://fc-test.invalid'
for(const path of ['/','/studio/engine.js','/studio/promotion/book.js','/studio/creation/book.js']){
 const res=await fetch(origin+path)
 assert.equal(res.status,200,path)
 assert.ok((await res.arrayBuffer()).byteLength>100)
}
assert.equal((await fetch(api+'resolve',{method:'POST',headers:{origin:'https://other.invalid'}})).status,403)
async function call(path,input,status=200){
 const method=input?'POST':'GET'
 const claims=Buffer.from(JSON.stringify({aud:'flowcommerce',tenant:'offline',sub:'smoke',exp:Math.floor(Date.now()/1000)+30,permissions:['creation:read','creation:write','creation:spend']})).toString('base64url')
 const sig=createHmac('sha256',process.env.FC_IDENTITY_SECRET).update([method,new URL(api+path).pathname,claims].join('\n')).digest('base64url')
 const r=await fetch(api+path,{method,headers:{origin:site,'X-FC-Assertion':claims+'.'+sig,'Content-Type':'application/json',...(cookie?{cookie}:{})},
  body:input?JSON.stringify({operationId:randomUUID(),...input}):undefined})
 if(!cookie)cookie=r.headers.get('set-cookie')?.split(';')[0]
 assert.equal(r.status,status,path)
 return r.json()
}
if(first){
 const key={product:'sample',platform:'amazon',market:'US',shop:'smoke',variant:'default',locale:'en',campaign:'check',purpose:'listing'}
 const {scope,head}=await call('resolve',{key,snap:{name:'Fixture',facts:{},sources:[],ratio:'16:9'},
  blocks:[{id:'title',section:'copy',kind:'copy',label:'Title',fields:{text:'Smoke test'}}]})
 const path='scopes/'+scope+'/'
 await call(path+'plans',{spec:{section:'copy',ids:['title'],mode:'regenerate',revision:head}},503)
 assert.equal((await call('tasks')).tasks.length,0)
 writeFileSync(state,JSON.stringify({scope,cookie,head}),{mode:0o600})
 assert.ok(statSync(process.env.FC_CREATION_DIR+'/creation.sqlite-wal').isFile())
}else{
 const row=JSON.parse(readFileSync(state))
 cookie=row.cookie
 const book=await call('scopes/'+row.scope+'/book')
 assert.equal(book.head.id,row.head)
 assert.equal(book.head.blocks[0].fields.text,'Smoke test')
 assert.equal(book.capabilities.ai,false)
}
console.log('PASS',process.argv[2],process.arch,'HTTPS origin, health, listing, promotion, creation, volume, missing credential has no spend')
