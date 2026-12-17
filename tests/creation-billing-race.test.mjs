import test from 'node:test'
import assert from 'node:assert/strict'
import {Changed,cloudStore} from '../server/creation/cloud-store.mjs'
import {provider} from '../server/creation/provider.mjs'
import {queue} from '../server/creation/queue.mjs'
import {backend} from './fixtures/creation-cloud-app.mjs'

test('另一实例对账后累计金额超出 100 元，旧快照不得调用生成接口',async()=>{
  const app=backend(),budget=100_000_000
  const init=await cloudStore(app).open()
  init.put('order',{id:'past',owner:'other',state:'done',attempted:true,upstream:'past-request',
    reserve:99_950_000,ended:Date.now()-10_000})
  queue(init,{},{}).enqueue({id:'job',owner:'guest',scope:'product'},
    [{id:'edit',kind:'text',prompt:'Hello',reserve:50_000}],budget,{allowed:['text'],available:budget})
  await init.flush()
  init.close()

  const db=await cloudStore(app).open()
  let submissions=0
  const api={
    async beforeSubmit(){
      // 在本次预算检查和提交标记落库之间，另一实例确认历史实付多了 0.02 元。
      const other=await cloudStore(app).open()
      await queue(other,{charge:async()=>99_970_000},{}).reconcile()
      await other.flush(false)
      other.close()
    },
    async submit(){submissions++;return {output:{}}}
  }
  const worker=queue(db,api,{},undefined,undefined,undefined,{budget,enabled:true})
  const order=worker.claim()
  await db.flush()
  await assert.rejects(worker.execute(order),Changed)
  assert.equal(submissions,0)
  db.close()

  const cold=await cloudStore(app).open()
  assert.equal(cold.get('order','past').cost,99_970_000)
  assert.equal(cold.get('order','edit').state,'preparing')
  cold.close()
})

test('其他访客保存草稿不影响已预留订单的提交',async()=>{
  const app=backend(),db=await cloudStore(app).open()
  db.put('order',{id:'edit',state:'preparing',reserve:50_000})
  await db.flush()
  const other=await cloudStore(app).open()
  other.put('draft',{id:'draft',owner:'other'})
  await other.flush()
  other.close()
  db.put('order',{...db.get('order','edit'),state:'submitting',attempted:true})
  await db.checkpoint()
  db.close()
  const cold=await cloudStore(app).open()
  assert.equal(cold.get('order','edit').state,'submitting')
  assert.equal(cold.get('draft','draft').owner,'other')
  cold.close()
})

for(const [quota,expected] of [[-1,null],[Number.MAX_SAFE_INTEGER,null],[25,50]]){
  test(`账单额度 ${quota} 换算后应为 ${expected}，负数和溢出不入账`,async()=>{
    const api=provider('fixture',async()=>Response.json({data:[{type:2,request_id:'request',quota}]}))
    assert.equal(await api.charge('request'),expected)
  })
}
