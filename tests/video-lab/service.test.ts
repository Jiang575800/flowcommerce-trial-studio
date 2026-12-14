import {test} from 'node:test'
import assert from 'node:assert/strict'
import './fixture.ts'
import {handle} from '../../server/video-lab/service.mjs'
const base='http://localhost:3333'
const scope={workspace:'a',shop:'shop',product:'bag',variant:'M',platform:'amazon',entry:'listing'}
const post=(name,body={},cookie='',origin=base)=>handle(new Request(base+'/api/video-generation/lab/'+name,
  {method:'POST',headers:{'Content-Type':'application/json',origin,cookie},body:JSON.stringify({scope,...body})}))
test('独立工作区及维度隔离、草稿并发、跨站拒绝与付费门禁',async()=>{
  const res=await post('state'),cookie=res.headers.get('set-cookie')!.split(';')[0]
  const data=await res.json()
  assert.equal(data.revision,0)
  assert.equal((await post('draft',{revision:0,draft:{note:'first'}},cookie)).status,200)
  assert.equal((await post('draft',{revision:0,draft:{note:'second'}},cookie)).status,409)
  assert.equal((await (await post('state',{},cookie)).json()).draft.note,'first')
  for(const [k,v] of Object.entries({...scope,platform:'tiktok',entry:'promotion'})){
    const next=await (await post('state',{scope:{...scope,[k]:['platform','entry'].includes(k)?v:v+'2'}},cookie)).json()
    assert.notEqual(next.p,data.p)
    assert.ok(!next.draft)
  }
  assert.notEqual((await (await post('state')).json()).p,data.p)
  assert.equal((await post('draft',{},cookie,'https://external.invalid')).status,403)
  for(const cmd of ['suggest','generate','submit','retry','reconcile','adopt']){
    assert.equal((await (await post(cmd,{},cookie)).json()).error,'CONFIRM')
  }
})
