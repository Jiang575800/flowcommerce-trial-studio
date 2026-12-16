// Use only with a disposable local server. No outbound access or order endpoints.
import {strict as assert} from 'node:assert'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import sharp from 'sharp'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core')
const url=new URL(process.argv[2])
assert.equal(url.hostname,'127.0.0.1')
const out=process.env.RESULTS
for(const dir of ['screens','downloads'])await mkdir(join(out,dir),{recursive:true})
const browser=await chromium.launch({channel:'chrome',headless:true})
const c=await browser.newContext({viewport:{width:1440,height:960},permissions:['clipboard-read','clipboard-write']})
const errors=[]
await c.route('**/*',r=>{
  const u=new URL(r.request().url())
  if(['blob:','data:'].includes(u.protocol))return r.continue()
  if(u.origin!==url.origin)return r.abort()
  if(/\/jobs$|\/submit$|\/api\/model$/.test(u.pathname)){errors.push('order attempted');return r.abort()}
  return r.continue()
})
const p=await c.newPage()
p.setDefaultTimeout(12000)
p.on('pageerror',e=>errors.push(e.message.slice(0,140)))
p.on('response',r=>{if(r.status()>=400&&r.url().includes('/creation/'))console.log('HTTP',r.status(),r.url().split('/').pop())})
const root=p.locator('#fc-content .fc-paper:visible').first(),el=k=>root.locator(k).first()
const wait=(ms=260)=>p.waitForTimeout(ms)
const ready=async(section,n)=>{await root.waitFor();await root.evaluate(async v=>v.state.ready)
  await p.waitForFunction(([section,n])=>window.FCHub?.creationSource()?.p.n===n,[section,n])
  const data=await root.evaluate(v=>[v.state.section,v.state.source.p.n,v.innerText.slice(0,50)])
  assert.deepEqual(data.slice(0,2),[section,n],data.join(' '))}
async function open(n,platform,stage,section){
  await p.goto('about:blank')
  await p.goto(new URL('#studio/'+n+'/'+platform+'/5',url).href)
  await ready('story',n)
  if(stage!==5){
    await p.evaluate(args=>FCHub.open(...args),[n,platform,stage])
    await wait(480);await ready(section,n)
  }
}
const action=(a,k)=>'[data-fc-action="'+a+'"]'+(k?'[data-key="'+k+'"]':'')
const hit=async(a,k)=>{
  if(a==='jump'&&!await el(action(a,k)).count()){
    const index=['vision','','copy','gallery','rich','story','film','preview'].indexOf(k)
    await p.locator('#fc-content [data-step="'+(index===-1?k:index)+'"]').first().click()
    await wait(270);await state(async v=>v.state.ready)
    return
  }
  await el(action(a,k)).click();await wait();if(await el('[data-fc-error]:visible').count())throw Error(await el('[data-fc-error]').innerText())}
const input=k=>el('[name="'+k+'"]')
const snap=async (name,what)=>{
  if(what)await el(what).evaluate(e=>e.scrollIntoView({block:'center'}))
  await wait(470)
  await p.screenshot({path:join(out,'screens',name+'.png'),animations:'disabled'})
  console.log(name)
}
const download=async(a,name,k)=>{
  const result=p.waitForEvent('download')
  await hit(a,k)
  const file=join(out,'downloads',name)
  await (await result).saveAs(file)
  return readFile(file)
}
const buttons=()=>root.evaluate(v=>[...v.querySelectorAll('[data-fc-action]')].map(e=>e.dataset.fcAction))
const state=fn=>root.evaluate(fn)
const order=()=>state(v=>v.state.current.id)
const upload=async id=>{
  const img=await sharp({create:{width:560,height:450,channels:3,background:'#728596'}}).png().toBuffer()
  const pending=p.waitForEvent('filechooser'),prior=await order()
  await hit('replaceImage',id)
  await (await pending).setFiles({name:'fixture.png',mimeType:'image/png',buffer:img})
  for(let i=0;i<30&&await order()===prior;i++)await wait(120)
  assert.notEqual(await order(),prior)
}
const buyer=async()=>{await hit('jump','preview');await el('.fc-buyer').waitFor()}
async function listing(){
  await open(12,'amazon',5,'story')
  const ops=await buttons()
  for(const key of ['source','ask','copy','edit','one','regen','lock','up','down','insert','remove','history','export','adopt','confirm'])assert.ok(ops.includes(key),key)
  console.log('story controls', [...new Set(ops)])
  await hit('shot','S5')
  await snap('story','[data-fc-block=S5]')
  await p.setViewportSize({width:680,height:960})
  await hit('shot','S2');await hit('edit','S2');await snap('narrow','[data-fc-editor]');await hit('cancel')
  await p.setViewportSize({width:1440,height:960})
  await hit('jump','film');await hit('example')
  assert.equal(await root.locator('.fc-grid video').count(),2)
  await snap('film','.fc-grid video')
  const first=await state(v=>v.state.editions.find(x=>x.label==='V1').id)
  const second=await state(v=>v.state.editions.find(x=>x.label==='V2').id)
  await hit('view',first);await hit('feedback')
  assert.equal(await root.locator('[name=shots]:checked').count(),0)
  assert.equal(await input('instruction').inputValue(),'')
  await el('[name=shots][value=S5]').check()
  await input('instruction').fill('只改第五镜提起的动作')
  await snap('feedback','[data-fc-ask]')
  await hit('cancel');await hit('jump','film');await hit('view',second);await hit('adopt')
  await hit('jump','gallery');await hit('edit','G1')
  await input('prompt').fill('White studio backdrop.');await hit('save','G1')
  await upload('G1');await hit('lock','G1')
  assert.equal(await el(action('retouch','G1')).count(),0)
  await hit('lock','G1');await hit('insert','G1')
  const added=await state(v=>v.state.current.blocks.find(b=>b.kind==='gallery'&&b.id.startsWith('extra-')).id)
  await hit('down',added);await hit('up',added);await hit('remove',added)
  await hit('batch');await el('[name=batch][value=G2]').check();await hit('images')
  assert.equal(await input('instruction').getAttribute('required'),null)
  await hit('cancel');await hit('batch')
  const photo=await download('download','manual.jpg','G1')
  assert.equal((await sharp(photo).metadata()).width,560)
  await snap('gallery','[data-fc-block=G2]')
  await hit('jump','rich')
  const firstPanel=el('.fc-panels img')
  await firstPanel.waitFor()
  assert.equal(await root.locator('.fc-panels img').count(),3)
  await snap('aplus-first','.fc-panels figure')
  await hit('edit','A1');await input('headline').fill('A place for your essentials');await hit('save','A1')
  await upload('A2')
  await el('.fc-style summary').click()
  for(const [layout,tone] of [['left','white'],['columns','dark'],['right','light'],['auto','dark']]){
    await el('[data-style=layout]').selectOption(layout)
    await el('[data-style=tone]').selectOption(tone)
    await el('[data-style=font]').selectOption('serif')
    await el('[data-style=custom]').check()
    await state(async v=>v.state.panelCache.result.then(x=>x.length))
    await wait(80)
    if(tone==='white'){
      const pixels=await sharp(Buffer.from((await firstPanel.getAttribute('src')).split(',')[1],'base64')).extract({left:1490,top:1,width:1,height:1}).raw().toBuffer()
      assert.deepEqual([...pixels].slice(0,3),[255,255,255])
    }
  }
  await hit('saveStyle');await firstPanel.waitFor();await hit('adopt')
  await firstPanel.waitFor()
  const bytes=await download('panel','panel-1.png','0')
  const match=async()=>{await firstPanel.waitFor();assert.ok(bytes.equals(Buffer.from((await firstPanel.getAttribute('src')).split(',')[1],'base64')))}
  await match();console.log('panel PNG SHA256',createHash('sha256').update(bytes).digest('hex'))
  await snap('aplus-style','.fc-panels figure')
  const html=await download('export','aplus.html')
  assert.ok(html.includes(bytes.toString('base64')))
  await hit('jump','copy')
  assert.equal(await el('[data-fc-block=highlight]').count(),0)
  await hit('one','B3');await input('instruction').fill('   ');await hit('plan')
  assert.match(await el('[data-fc-required]').innerText(),/填写/)
  await hit('cancel')
  await hit('edit','B3');await input('text').fill('Keep toiletries organized.');await hit('save','B3');await hit('adopt')
  await hit('edit','B3');await input('text').fill('A later draft.');await hit('save','B3')
  await buyer();await match()
  assert.equal(await el('[data-key="copy/B3"]').innerText(),'Keep toiletries organized.')
  assert.equal(await el('[data-fc-action=history]').count(),0)
  assert.match(await el('video').getAttribute('src'),/masters\/V2/)
  await hit('mobile');await hit('desktop');await hit('fullscreen');await p.evaluate(()=>document.exitFullscreen())
  const bundle=await download('export','buyer.html')
  assert.ok(bundle.includes(bytes.toString('base64'))&&bundle.includes('Keep toiletries organized.')&&!bundle.includes('A later draft.'))
  await snap('buyer','.fc-cover')
  await hit('origin','copy/B3')
  assert.equal(await el('[data-fc-block=B3] p').innerText(),'Keep toiletries organized.')
  await hit('view',await state(v=>v.state.head.id));await hit('adopt');await buyer()
  assert.equal(await el('[data-key="copy/B3"]').innerText(),'A later draft.')
  await hit('jump','home')
  await ready('home',12)
  console.log('PASS review, gallery, panels, adoption, actual files and buyer')
}
try{
  if(!process.env.ONLY||process.env.ONLY==='listing')await listing()
  if(process.env.ONLY==='campaign')await campaign()
  assert.deepEqual(errors,[])
}finally{console.log('errors',errors.slice(0,3));await browser.close()}
