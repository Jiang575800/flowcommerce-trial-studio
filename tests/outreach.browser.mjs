import assert from 'node:assert/strict'
const {chromium} =await import(process.env.PLAYWRIGHT_MODULE||'playwright-core')
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createService} from '../server/creation/service.mjs'
const folder=await mkdtemp(join(tmpdir(),'fc-browser-'))
const service=createService({FC_CREATION_DIR:folder},{api:{
  account:async()=>({allowed:['text'],available:1000000}),
  submit:async o=>{
    const query=JSON.parse(o.prompt.split('\n').at(-1)),block=query.authorized[0]
    const field=Object.keys(block.fields)[0]
    assert.equal(query.authorized.length,1)
    assert.equal(Object.keys(block.fields).length,1)
    assert.ok(query.facts.handle.startsWith('@'))
    if(field==='brief')assert.equal(query.instruction,'')
    return {output:{status:'patch',changes:[{op:'set',block_id:block.id,field,
      value:field==='invite'?'Hi '+query.facts.handle+', can we collaborate?':'Pack two bottles for your trip.',
      reason:'调整为简短自然的语气',fact_ids:['name']}]}}
  }
}})
const browser=await chromium.launch({channel:'chrome',headless:true})
const page=await browser.newPage({locale:'zh-CN',viewport:{width:1360,height:940}})
let jobs=0
page.setDefaultTimeout(10000)
const url=new URL(process.argv[2]||'http://127.0.0.1:44179').origin
assert.match(url,/^http:\/\/(localhost|127\.0\.0\.1):\d+$/)
const fc=page.locator('#fc-content').first()
const el=s=>fc.locator(s).first()
const click=async a=>el('[data-fc-action="'+a+'"]').click()
let step='load'
page.on('pageerror',e=>console.log('page error',e.message.slice(0,160)))
page.on('response',r=>{if(r.status()>399)console.log('http',r.status(),new URL(r.url()).pathname.slice(0,58))})
await page.route('**/*',async r=>{
 const u=new URL(r.request().url())
 if(u.origin!==url&& !['blob:','data:'].includes(u.protocol))return r.abort()
 if(u.pathname.startsWith('/api/creation/v1/')){
   const req=r.request()
   if(u.pathname.endsWith('/jobs')&&req.method()==='POST')jobs++
   const res=await service.handle(new Request(u,{method:req.method(),headers:await req.allHeaders(),body:req.postDataBuffer()||undefined}))
   return r.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:Buffer.from(await res.arrayBuffer())})
 }
 if(r.request().method()==='POST')return r.abort()
 return r.continue()
})
try{
 await page.goto(url+'/#tree/13/amazon/ads',{waitUntil:'domcontentloaded'})
 await el('[data-step=creators]').click()
 step='select'
 await el('.cp-recommendation input').click()
 await el('.cp-generate').click()
 const invite=el('[data-f140$=".invite"]')
 const initial=await invite.inputValue()
 const brief=await el('[data-f140$=".brief"]').inputValue()
 console.log('V1',initial.slice(0,64),initial.length,brief.length)
 step='follow-up'
 assert.equal(await fc.locator('[name=creatorPick], [data-f140$=".fee"][data-f140^="people."]').count(),0)
 const reminder=el('[data-f140$=".noReply"]')
 await fc.getByRole('button',{name:'跟进文案',exact:true}).click()
 const edited='Hi, would a short packing demo work for your audience next week?'
 await reminder.fill(edited)
 const terms=el('[data-f140$=".confirm"]')
 await el('[data-message=confirm] summary').click()
 const initialTerms=await terms.inputValue()
 await terms.fill('Temporary change')
 await el('[data-message=confirm] [data-p140=resetFollowUp]').click()
 assert.equal(await terms.inputValue(),initialTerms)
 assert.equal(await reminder.inputValue(),edited)
 const drafts=[]
 for(const field of ['noReply','confirm','dispatch','delivery','renew']){
   const control=fc.locator('.fp-follow-edit [data-f140$=".'+field+'"]')
   assert.equal(await control.count(),1)
   const text=await control.inputValue()
   assert.ok(text.trim())
   drafts.push(text)
 }
 step='save'
 await el('[data-plan-save]').click()
 const steps=fc.locator('.fp-follow-steps .fp-follow-step')
 await steps.first().waitFor()
 await fc.getByRole('button',{name:'跟进文案',exact:true}).click()
 assert.equal(await steps.count(),5)
 assert.equal(await steps.first().getAttribute('aria-pressed'),'true')
 for(const [i,text] of drafts.entries()){
   step='follow-up '+(i+1)
   const button=steps.nth(i)
   assert.ok((await button.textContent()).startsWith(String(i+1).padStart(2,'0')))
   await button.click()
   assert.equal(await button.getAttribute('aria-pressed'),'true')
   assert.equal(await fc.locator('.fp-follow-step[aria-pressed=true]').count(),1)
   assert.equal(await fc.locator('.fp-follow-panel:visible .fp-text').textContent(),text)
 }
 await el('[data-fc-action=ask][data-key=edit]').waitFor()
 assert.equal(jobs,0)
 step='edit'
 await el('[data-fc-action=ask][data-key=edit]').click()
 await el('[name=field]').selectOption('invite')
 await el('[name=instruction]').fill('只把英文邀约改得更简短亲切一些，保留账号、合作条件和必要的披露要求。不要改拍摄任务书。')
 await click('plan')
 await el('[data-fc-action=submit]').waitFor()
 console.log('plan ok',jobs)
 {
  step='edit submit'
  const awaitReview=async()=>{
   await click('submit')
   await el('[data-fc-action=accept]').waitFor({timeout:92000})
   console.log('review',await el('[data-fc-result]').innerText().then(t=>t.slice(0,100)))
  }
  await awaitReview()
  step='save v2'
  await click('accept')
  await el('.fc-paper').getByText('版本 2',{exact:true}).first().waitFor()
  await page.reload({waitUntil:'domcontentloaded'})
  await el('[data-step=creators]').click()
  await el('[data-plan-edit]').click()
  const after=await invite.inputValue()
  assert.notEqual(initial,after)
  assert.equal(await reminder.inputValue(),edited)
  assert.equal(brief,await el('[data-f140$=".brief"]').inputValue())
  console.log('saved V2',after.length,after.slice(0,50))
  await fc.locator('[data-creator-field="brief"]').last().click()
  step='regenerate'
  await el('[data-fc-ask]').waitFor()
  assert.equal(await fc.locator('[name=field]').count(),0)
  await click('plan')
  await awaitReview()
  step='reject'
  await click('reject')
  await el('[data-fc-action=accept]').waitFor({state:'hidden'})
  await el('[data-plan-edit]').click()
  assert.equal(after,await invite.inputValue())
  assert.equal(brief,await el('[data-f140$=".brief"]').inputValue())
  assert.equal(jobs,2)
  console.log('PASS edit, reload, rewrite empty prompt, reject. Orders',jobs)
 }
 step='TikTok follow-ups'
 await page.goto(url+'/#tree/12/tiktok/partners',{waitUntil:'domcontentloaded'})
 await el('.cp-recommendation input').click()
 await el('.cp-generate').click()
 await el('[data-plan-save]').click()
 await fc.getByRole('button',{name:'跟进文案',exact:true}).click()
 assert.equal(await steps.count(),5)
 await steps.nth(1).click()
 const activeCopy=fc.locator('.fp-follow-panel:visible .fp-text')
 assert.match(await activeCopy.textContent(),/TikTok Shop/)
 assert.ok(!(await activeCopy.textContent()).includes(edited))
 assert.equal(jobs,2)
 const chapter=fc.locator('.fp-chapter').filter({has:page.locator('.fp-follow')})
 if(process.env.ACCEPTANCE_DIR)await chapter.screenshot({path:join(process.env.ACCEPTANCE_DIR,'creator-followups.png')})
 await page.setViewportSize({width:390,height:844})
 await steps.last().click()
 assert.match(await activeCopy.textContent(),/written terms/)
 assert.ok(await chapter.evaluate(el=>el.scrollWidth<=el.clientWidth))
 console.log('PASS TikTok follow-ups on desktop and narrow screens')
}catch(e){
 console.log(step,e.message.slice(0,360),jobs)
 console.log('workspace',await el('#body').innerText({timeout:1800}).then(t=>t.slice(0,700)).catch(()=>''));process.exitCode=1
}finally{await browser.close();await service.close();await rm(folder,{recursive:true,force:true})}
