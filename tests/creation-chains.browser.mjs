// Offline: all creation requests are fulfilled by a local fixture worker.
// No real service credentials, vendor connection, historic DB or public URL.
import {strict as assert} from 'node:assert'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createService} from '../server/creation/service.mjs'
import {sha} from '../server/creation/domain.mjs'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core')
const url=new URL(process.argv[2]||'http://127.0.0.1:43220/')
assert.ok(['localhost','127.0.0.1'].includes(url.hostname))
import sharp from 'sharp'
const output=process.env.ACCEPTANCE_DIR
const data=await mkdtemp(join(tmpdir(),'fc-replay-'))
const fixture=await sharp({create:{width:600,height:600,channels:3,background:'#f8c9ce'}}).jpeg().toBuffer()
const calls=[]
let rejectOnce=false,loseOnce=false
let release
const hold=new Promise(resolve=>{release=resolve})
const app=createService({FC_CREATION_DIR:data,FC_CREATION_BUDGET_CNY:'9'},{api:{
  account:async()=>({allowed:['image','text'],available:9000000}),
  submit:async(o,body)=>{
    const n=calls.push({kind:o.kind,body})
    if(n===1)await hold
    if(o.kind==='text'){
      return {upstream:'offline',output:{status:'patch',changes:[{op:'set',block_id:'description',field:'text',
        value:n===1?'Choose a container and label each bottle.':'Label each bottle.',reason:'Shorter',fact_ids:['name']}]}}
    }
    if(n===3||n===4||n===6||n===7)return {upstream:'offline',output:{status:'clarify',question:n===4?'请确认颜色。':'Which bottle cap?'}}
    return {upstream:'offline-image'}
  },
  query:async()=>({url:'fixture'}),download:async()=>fixture
}})
const browser=await chromium.launch({channel:'chrome',headless:true})
const c=await browser.newContext({viewport:{width:1360,height:950}})
const errors=[]
await c.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url())
  if(['blob:','data:'].includes(u.protocol))return route.continue()
  if(u.origin!==url.origin)return route.abort()
  if(!u.pathname.startsWith('/api/creation/v1/')){
    if(req.method()==='POST'&&/\/submit$|\/api\/model$/.test(u.pathname))return route.abort()
    return route.continue()
  }
  if(u.pathname.endsWith('/jobs')&&rejectOnce){
    rejectOnce=false
    return route.fulfill({status:422,json:{error:'本次没有受理，请检查修改意见。'}})
  }
  const response=await app.handle(new Request(u,{method:req.method(),headers:await req.allHeaders(),body:req.postDataBuffer()||undefined}))
  if(u.pathname.endsWith('/jobs')&&loseOnce){loseOnce=false;return route.abort('failed')}
  if(response.status>=400)console.log('HTTP',response.status,u.pathname.split('/').at(-1),(await response.clone().json()).error)
  if(response.status>=400)errors.push([u.pathname.split('/').at(-1),response.status])
  await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())})
})
let p
const open=async route=>{
  p=await c.newPage()
  p.setDefaultTimeout(14000)
  p.on('pageerror',e=>errors.push(e.name))
  await p.goto(new URL(route,url).href)
}
const el=k=>p.locator('#fc-content .fc-paper:visible '+k).first()
const hit=async (a,id)=>{await el('[data-fc-action="'+a+'"]'+(id?'[data-key="'+id+'"]':'')).click();await p.waitForTimeout(250)}
const photo=async k=>{if(output)await p.screenshot({path:join(output,k+'.png')})}
const root=()=>p.locator('#fc-content .fc-paper:visible').first()
const form=()=>el('textarea[name=instruction]')
const button=(a,id)=>el('[data-fc-action="'+a+'"]'+(id?'[data-key="'+id+'"]':''))
const waitFor=async a=>{
  await button(a).waitFor({timeout:26000})
  await p.waitForTimeout(290)
  assert.equal(await el('[data-fc-editor]').count(),0)
}
async function plan(text){
  await form().fill(text)
  await hit('plan')
  if(await el('[data-fc-error]:visible').count())throw Error(await el('[data-fc-error]').innerText())
  await button('submit').waitFor()
  if(await el('[name=authorized]').count())await el('[name=authorized]').check()
}
const current=()=>root().evaluate(el=>el.state.current.id)
const dialog=a=>p.locator('dialog.fc-task-panel [data-fc-action="'+a+'"]').first()
const openTasks=async()=>{
  if(await p.locator('#navigation:not(.open) .fc-task-entry').count())await p.locator('#menu').click()
  await p.locator('.fc-task-entry').click()
}
const visit=async()=>{await openTasks();await dialog('visit').click()}
const selectStage=async n=>{
  await p.locator('#fc-content [data-step="'+n+'"]').first().click()
  await p.waitForTimeout(400)
  await root().evaluate(n=>n.state.ready)
}
try{
  await open('#studio/13/amazon/5')
  await el('[data-fc-block=S1]').waitFor()
  await selectStage(2)
  const first=await current(),original=await el('[data-fc-block=description] p').innerText()
  await hit('one','description');await plan('商品描述简短一点')
  assert.equal(calls.length,0)
  await hit('submit')
  await el('[data-fc-clock]').waitFor()
  const times=await root().evaluate(async node=>{
    const raw=()=>node.querySelector('[data-fc-clock]').innerText
    const found=[raw()]
    for(let n=0;n<34;n++){
      await new Promise(r=>setTimeout(r,100))
      if(raw()!==found.at(-1))found.push(raw())
    }
    return found
  })
  console.log('clock',times)
  assert.ok(times.length>=4)
  const states=await p.evaluate(()=>['running','failed','unknown'].map(state=>FCCreation.progress({state,started:Date.now()-61000,eta:5})))
  assert.match(states[0],/马上完成.*1 分 1 秒/)
  for(const msg of states.slice(1))assert.doesNotMatch(msg,/马上完成/)
  await p.evaluate(()=>FCHub.open(22,'tiktok',2))
  await el('[data-fc-block=title]').waitFor()
  await p.waitForTimeout(450)
  await hit('one','keywords')
  await form().fill('独立草稿');await photo('before-visit')
  release()
  for(let i=0;i<35&&!app.db.list('job')[0].ended;i++)await p.waitForTimeout(190)
  await p.evaluate(()=>FCCreation.poll())
  await visit();await waitFor('accept')
  assert.equal(await current(),first)
  assert.equal(await form().count(),0)
  const prev=el('[data-fc-result]')
  const box=await prev.boundingBox()
  console.log('review position',box)
  assert.ok(box.y>=45&&box.y<570)
  assert.doesNotMatch(await prev.innerText(),/搜索词|Shorter|Choose a container for each/)
  assert.ok(JSON.stringify(calls[0].body).includes('商品描述简短一点'))
  const prompt=calls[0].body.messages.map(m=>m.content).join(' ')
  assert.ok(prompt.includes(original.slice(0,32)))
  await photo('description-review')
  await hit('continue')
  await plan('再压缩一些')
  await hit('submit');await waitFor('accept')
  assert.ok(JSON.stringify(calls[1].body).includes('Choose a container and label each bottle.'))
  assert.equal(await current(),first)
  await hit('accept')
  assert.notEqual(await current(),first)
  assert.equal(await el('[data-fc-block=description] p').innerText(),'Label each bottle.')
  const head=await current()
  const check=await root().evaluate(el=>[el.state.editions.length,el.state.adopted.copy])
  assert.deepEqual(check,[2,undefined])
  console.log('PASS FC13 cross platform and product return, two iterations, single save without adoption')
  await selectStage(3)
  // 布局图会异步替换最初的商品图，拒绝候选稿前后都要等到渲染结束再比较。
  const galleryImage=()=>el('[data-fc-block=G1] img[src^="data:image/jpeg"]').getAttribute('src')
  const before=await galleryImage()
  const pink='只把右下角瓶盖改成粉红色'
  await hit('retouch','G1');await plan(pink);await hit('submit');await waitFor('answer')
  assert.match(await prev.innerText(),/瓶盖/)
  assert.doesNotMatch(await prev.innerText(),/Which/)
  await hit('answer')
  await form().fill('    ');await hit('plan');assert.match(await el('[data-fc-required]').innerText(),/填写/)
  await plan('右下角的挤压瓶')
  rejectOnce=true;await hit('submit')
  assert.equal(await form().inputValue(),'右下角的挤压瓶')
  assert.match(await el('[data-fc-error]').innerText(),/没有受理/)
  assert.equal(calls.length,3)
  loseOnce=true;await hit('submit');await waitFor('answer')
  assert.equal(calls.length,4)
  assert.match(await prev.innerText(),/请确认颜色/)
  assert.doesNotMatch(await prev.innerText(),/右下角的挤压瓶/)
  await prev.locator('details summary').click()
  assert.match(await prev.innerText(),/右下角的挤压瓶/)
  await photo('fc13-second')
  await hit('answer');await plan('粉红色，其他瓶盖不动');await hit('submit')
  await waitFor('accept')
  const req=calls[4].body
  for(const fragment of [pink,'右下角的挤压瓶','请确认颜色','粉红色，其他瓶盖不动'])assert.ok(req.prompt.includes(fragment),fragment)
  assert.equal(req.model,'gpt-image-2')
  assert.ok(req.images.length>0&&req.images.every(x=>x.startsWith('data:image/jpeg;base64,')))
  console.log('FC13 image count',req.images.length,'first JPEG',sha(Buffer.from(req.images[0].split(',')[1],'base64')))
  assert.equal(await prev.locator('.fc-review-photo').count(),2)
  assert.equal(await button('answer').count(),0)
  assert.doesNotMatch(await prev.innerText(),/请确认颜色|补充信息/)
  await photo('fc13-fixture-review')
  await hit('zoom');await p.locator('dialog.fc-zoom').click()
  await hit('reject')
  assert.equal(await current(),head)
  await p.reload();await root().waitFor();await p.waitForTimeout(580)
  await selectStage(3)
  assert.equal(await button('answer').count(),0)
  assert.equal(await galleryImage(),before)
  await openTasks()
  await dialog('transcript').click();await p.waitForTimeout(350)
  assert.match(await p.locator('.fc-task-panel').innerText(),/粉红色，其他瓶盖不动/)
  await dialog('list').click()
  assert.doesNotMatch(await p.locator('.fc-task-panel').innerText(),/需要补充信息/)
  await dialog('close').click()
  await hit('retouch','G1');await plan('另一次改瓶盖');await hit('submit');await waitFor('answer')
  await hit('retouch','G1');await plan('独立新意见');await hit('submit');await waitFor('answer')
  const two=app.db.list('proposal').filter(row=>row.state==='clarify'&&['另一次改瓶盖','独立新意见'].includes(row.spec.instruction))
  assert.equal(two.length,2)
  await p.setViewportSize({width:570,height:860})
  await p.reload();await root().waitFor();await selectStage(2)
  await p.evaluate(()=>FCCreation.poll())
  for(const label of ['另一次改瓶盖','独立新意见']){
    const id=two.find(row=>row.spec.instruction===label).id
    await openTasks()
    await p.locator('dialog.fc-task-panel [data-fc-action=visit][data-key="'+id+'"]').click()
    await p.waitForTimeout(700)
    console.log('target',label,await root().evaluate((v,id)=>[v.state?.section,v.state?.taskId===id,v.state?.proposal?.id===id,v.querySelector('[data-fc-result]')?.dataset.fcResult===id],id))
    await el('[data-fc-result="'+id+'"]').waitFor()
    await waitFor('answer');await p.waitForTimeout(400)
    const pos=await prev.boundingBox()
    console.log('narrow review',label,pos.y)
    assert.ok(pos.y>=40&&pos.y<590)
  }
  await photo('fc13-narrow')
  await hit('cancelQuestion')
  await p.evaluate(()=>FCCreation.poll())
  await visit();await waitFor('answer')
  await hit('cancelQuestion')
  assert.equal(calls.length,7)
  assert.ok(!calls[6].body.prompt.includes('另一次改瓶盖'))
  assert.equal(await current(),head)
  console.log('PASS FC-13 photo: two clarification rounds, rejected request, lost acknowledgement, candidate compare, reject/reload/history, independent cancellations')
  await p.evaluate(()=>FCHub.open(22,'tiktok',2))
  await el('[data-fc-block=title]').waitFor()
  await hit('one','keywords')
  assert.equal(await form().inputValue(),'独立草稿')
  console.log('PASS cross-product instruction draft restored')
  assert.deepEqual(errors,[])
}finally{release();await browser.close();await app.close();await rm(data,{recursive:true,force:true})}
