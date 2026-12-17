import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {createService} from '../server/creation/service.mjs'
import {applyChanges,compileText} from '../server/creation/domain.mjs'

const seed=handle=>({
  key:{product:'p',shop:'shop',variant:'v',market:'US',locale:'en-US',platform:'amazon',purpose:'outreach',campaign:'C1-'+handle},
  snap:{name:'Bottle set',facts:{handle:'@'+handle,postFeeUSD:'42',usage:'Organic only',samples:'2'},ratio:'16:9',sources:[]},
  blocks:[{id:'C1',section:'creators',kind:'creator',label:'@'+handle,fields:{invite:'Hello @'+handle+', would you show our set?',brief:'Show the two sizes.'}}]
})
test('only selected outreach copy goes to the model, no model call for V1, no account crossover',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'fc-outreach-'))
  const orders=[]
  const service=createService({FC_CREATION_DIR:dir},{manual:true,api:{
    account:async()=>({allowed:['text'],available:1000000}),
    submit:async o=>{
      orders.push(o)
      return {output:{status:'patch',changes:[{op:'set',block_id:'C1',field:'invite',value:'Hi @demo, show our set?',reason:'缩短邀约',fact_ids:['name']}]}}
    }
  }})
  t.after(async()=>{await service.close();rmSync(dir,{force:true,recursive:true})})
  async function call(path,input,status=200){
    const response=await service.handle(new Request('http://localhost/api/creation/v1/'+path,{
      headers:{cookie:'fc_workspace='+'a'.repeat(64),'content-type':'application/json'},method:input?'POST':'GET',
      body:input?JSON.stringify({operationId:randomUUID(),...input}):undefined}))
    const data=await response.json()
    assert.equal(response.status,status,path+' '+(data.error||''))
    return data
  }
  const before=seed('demo')
  const {scope,head}=await call('resolve',before)
  const p='scopes/'+scope+'/'
  assert.deepEqual((await call(p+'book')).head.blocks[0].fields,before.blocks[0].fields)
  assert.equal(orders.length,0)
  const spec={section:'creators',revision:head,mode:'edit',ids:['C1'],field:'invite',instruction:'精简邀约'}
  const plan=await call(p+'plans',{spec})
  assert.equal(orders.length,0)
  await call(p+'jobs',{plan:plan.id,consent:true})
  for(let i=0;i<2;i++)await service.worker.execute(service.worker.claim())
  const job=(await call('tasks')).tasks[0]
  assert.equal(job.proposal,'pending')
  const request=JSON.parse(orders[0].prompt.split('\n').at(-1))
  assert.equal(request.facts.handle,'@demo')
  assert.equal(request.facts.postFeeUSD,'42')
  assert.deepEqual(request.authorized[0].fields,{invite:before.blocks[0].fields.invite})
  assert.equal((await call(p+'book')).head.id,head)
  await call(p+'proposals/'+job.id+'/decisions',{})
  const latest=(await call(p+'book')).head
  assert.notEqual(latest.id,head)
  assert.equal(latest.blocks[0].fields.brief,before.blocks[0].fields.brief)
  const other=await call('resolve',seed('other'))
  assert.notEqual(other.scope,scope)
  assert.equal((await call('scopes/'+other.scope+'/book')).head.blocks[0].fields.invite,seed('other').blocks[0].fields.invite)
  assert.equal((await call('resolve',before)).head,latest.id)
  const updated=structuredClone(before)
  updated.editedAt=Date.now()
  updated.blocks[0].fields.invite='Edited manually.'
  assert.notEqual((await call('resolve',updated)).head,latest.id)
  await call('resolve',{...before,blocks:[...before.blocks,{...before.blocks[0],id:'C2'}]},422)
})
test('empty rewrite has an explicit purpose and an exact response shape, campaign activity has its own field',()=>{
  const {snap,blocks}=seed('demo')
  const spec={mode:'regenerate',section:'creators',purpose:'outreach',platform:'amazon',ids:[]}
  const b={...blocks[0],id:'CC',fields:{ccDraft:'Show the product.'},locked:[]}
  const prompt=compileText([b],snap,spec)
  assert.match(prompt,/Blank instructions are intentional/)
  assert.match(prompt,/"field":"ccDraft"/)
  const linked={...b,fields:{invite:'Show this [LINK_1].'}}
  assert.throws(()=>applyChanges([linked],snap,spec,{status:'patch',changes:[{
    op:'set',field:'invite',value:'Lost the link',block_id:'CC',reason:'简化',fact_ids:['name']}]}),/引用链接/)
})
