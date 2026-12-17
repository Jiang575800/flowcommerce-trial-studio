import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
import {mkdtemp,readdir,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createCloudbaseGateway} from '../server/cloudbase-gateway.mjs'

test('cloud entry supports the existing gateway, secure workspace and direct HTTPS without a local database',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'fc-cloud-entry-'))
  const origin='https://trial.example'
  const script=[
    "import {backend} from './tests/fixtures/creation-cloud-app.mjs'",
    "import {service} from './server/creation/service.mjs'",
    "globalThis.fetch=async()=>{throw Error('external call')}",
    "service(process.env,{app:backend()})",
    "await import('./local.mjs')"
  ].join('\n')
  const app=spawn(process.execPath,['--input-type=module','--eval',script],{
    cwd:new URL('../',import.meta.url),stdio:['ignore','pipe','inherit'],timeout:30000,
    env:{PORT:'0',FLOW_LISTEN_HOST:'127.0.0.1',TCB_ENV:'fixture',NODE_ENV:'production',
      FC_CREATION_DIR:dir,FC_PUBLIC_ORIGIN:origin,FC_CREATION_BUDGET_CNY:'0'}
  })
  let gateway
  const closed=once(app,'close')
  t.after(async()=>{
    gateway?.close()
    if(app.exitCode==null)app.kill()
    await closed
    await rm(dir,{recursive:true,force:true})
  })
  const [first]=await once(app.stdout,'data',{signal:AbortSignal.timeout(15000)})
  const direct=new URL(String(first).trim())
  gateway=createCloudbaseGateway({internalPort:Number(direct.port),publicOrigin:origin})
  gateway.listen(0,'127.0.0.1')
  await once(gateway,'listening')
  const root='http://127.0.0.1:'+gateway.address().port
  const api=root+'/api/creation/v1/'
  assert.match(await (await fetch(root)).text(),/window.FCStaticDemo=true/)
  const response=await fetch(api+'workspace')
  assert.equal(response.status,200)
  const session=response.headers.get('set-cookie')
  assert.match(session,/HttpOnly; SameSite=Strict;.*; Secure/)
  const {workspace,authorized}=await response.json()
  assert.match(workspace,/^[a-f0-9]{64}$/)
  assert.equal(authorized,false)
  const headers={origin,cookie:session.split(';')[0],'content-type':'application/json'}
  const body=JSON.stringify({operationId:randomUUID(),key:{product:'p',variant:'v',market:'US',
    shop:'shop',platform:'amazon',purpose:'outreach',campaign:'direct',locale:'en'},
    snap:{name:'Travel kit',facts:{},sources:[],ratio:'16:9'},
    blocks:[{section:'creators',kind:'creator',label:'@demo',id:'C1',fields:{invite:'Hi!',brief:'Show the kit.'}}]})
  const form={method:'POST',headers,body}
  assert.equal((await fetch(api+'resolve',{...form,headers:{...headers,origin:'https://other.example'}})).status,403)
  const {scope}=await (await fetch(api+'resolve',form)).json()
  assert.ok(scope)
  const book=await (await fetch(api+'scopes/'+scope+'/book',{headers})).json()
  assert.equal(book.head.blocks[0].fields.invite,'Hi!')
  assert.equal(book.capabilities.ai,false)
  const internal=new URL('/api/creation/v1/resolve',direct)
  const repeat=await fetch(internal,{...form,headers:{...headers,'x-forwarded-proto':'https'}})
  assert.equal((await repeat.json()).scope,scope)
  assert.equal((await fetch(internal,{...form,headers:{...headers,origin:'https://other.example'}})).status,403)
  assert.equal((await fetch(root+'/api/video-generation/lab/new',form)).status,403)
  assert.equal(await (await fetch(new URL('/healthz',direct))).text(),'ready')
  assert.deepEqual(await readdir(dir),[])
})
