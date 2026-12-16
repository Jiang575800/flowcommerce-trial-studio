// No real credentials or vendor IO. Run exclusively with docker --network none.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {randomBytes,randomUUID,createHmac} from 'node:crypto'
import {writeFileSync} from 'node:fs'
import {once} from 'node:events'
import {setTimeout as delay} from 'node:timers/promises'
const origin='https://fc-test.invalid'
const secret=randomBytes(48).toString('hex')
const url='http://127.0.0.1:8080'
const file='/tmp/fc-offline.json'
writeFileSync(file,JSON.stringify({NIGUANG_API_KEY:'offline-fixture'}),{mode:0o600})
const child=spawn(process.execPath,['local.mjs'],{stdio:'inherit',env:{
  PATH:process.env.PATH,TMPDIR:'/tmp',XDG_CACHE_HOME:'/tmp/fc-cache',NODE_ENV:'production',
  FC_MODE:'business',FC_RUNTIME:'gateway',FC_REF_STORAGE:'none',FC_PUBLIC_ORIGIN:origin,
  FC_IDENTITY_SECRET:secret,FC_NIGUANG_FILE:file,FC_CREATION_DIR:'/tmp/creation',
  FC_CREATION_BUDGET_CNY:'0.10',PORT:'8080'
}})
const exited=once(child,'exit')
try{
  for(let i=0;i<75;i++){
    if((await fetch(url+'/healthz').catch(()=>null))?.ok)break
    assert.equal(child.exitCode,null)
    await delay(800)
  }
  assert.equal((await fetch(url+'/healthz')).status,200)
  const all=['creation:read','creation:write','creation:spend']
  async function call(path,inputs,status=200,permissions=all,tenant='one'){
    const method=inputs?'POST':'GET',target='/api/creation/v1/'+path
    const payload=Buffer.from(JSON.stringify({aud:'flowcommerce',tenant,sub:'tester',exp:Math.floor(Date.now()/1000)+30,permissions})).toString('base64url')
    const sig=createHmac('sha256',secret).update([method,target,payload].join('\n')).digest('base64url')
    const res=await fetch(url+target,{method,headers:{origin,'Content-Type':'application/json',
      ...(permissions?{'X-FC-Assertion':payload+'.'+sig}:{})},body:inputs&&JSON.stringify({operationId:randomUUID(),...inputs})})
    assert.equal(res.status,status,path)
    return res.json()
  }
  await call('status',null,401,null)
  await call('status',null,403,all.slice(0,2))
  assert.deepEqual(await call('status'),{ready:true,generation:true,video:false,worker:true})
  const seed={key:{shop:'test',product:'test',variant:'default',market:'US',platform:'amazon',locale:'en',purpose:'listing',campaign:'check'},
    snap:{name:'Desk tray',facts:{},sources:[],ratio:'16:9'},
    blocks:[{id:'B1',kind:'copy',section:'copy',label:'Benefit',fields:{text:'Desk tray'}}]}
  await call('resolve',seed,403,all.slice(0,1))
  const {scope,head}=await call('resolve',seed)
  const base='scopes/'+scope+'/'
  await call(base+'book',null,404,all,'two')
  const plan=await call(base+'plans',{spec:{mode:'edit',revision:head,ids:['B1'],section:'copy',instruction:'Shorten'}})
  assert.ok(plan.eta>0)
  await call(base+'jobs',{plan:plan.id},403)
  assert.deepEqual(await call('tasks'),{tasks:[]})
  console.log('PASS business gateway, signed identity, permission denial, tenant boundaries, plan, consent required, zero orders')
}finally{
  if(child.exitCode===null)child.kill('SIGTERM')
  await exited
}
