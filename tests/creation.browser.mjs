import {strict as assert} from 'node:assert'
import {readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {masters} from '../server/creation/film.mjs'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core')
const url=new URL(process.argv[2]||'http://127.0.0.1:43220/')
assert.ok(['localhost','127.0.0.1'].includes(url.hostname))
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
  const c=await browser.newContext({viewport:{width:1440,height:960},permissions:['clipboard-read','clipboard-write']})
  let orders=0
  await c.route('**/*',route=>{
    const req=route.request(),target=new URL(req.url())
    if(['blob:','data:'].includes(target.protocol))return route.continue()
    if(target.origin!==url.origin)return route.abort()
    if(/\/jobs$|\/submit$|\/api\/model$/.test(target.pathname)&&req.method()==='POST'){orders++;return route.abort()}
    return route.continue()
  })
  const p=await c.newPage(),errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.setDefaultTimeout(15000)
  const el=k=>p.locator('#fc-content .fc-paper:visible '+k).first()
  const action=(a,k)=>el('[data-fc-action="'+a+'"]'+(k?'[data-key="'+k+'"]':''))
  const hit=async(a,k)=>{
    if(a==='jump'&&!await action(a,k).count()){
      const ix=['vision','','copy','gallery','rich','story','film','preview'].indexOf(k)
      await p.evaluate(target=>FCHub.open(12,'amazon',target),ix<0?k:ix)
      await p.waitForTimeout(350)
      await p.locator('#fc-content .fc-paper:visible').first().evaluate(node=>node.state.ready)
    }else await action(a,k).click()
    await p.waitForTimeout(240)
  }
  const download=async(a,k)=>{
    const [file]=await Promise.all([p.waitForEvent('download'),hit(a,k)])
    return readFile(await file.path())
  }
  const photo=async name=>{
    if(process.env.ACCEPTANCE_DIR)await p.screenshot({path:process.env.ACCEPTANCE_DIR+'/'+name+'.png'})
  }
  await p.goto(new URL('#studio/12/amazon/5',url).href)
  await el('[data-fc-block=S1]').waitFor()
  await hit('jump','film')
  await el('video').evaluate(async v=>{await v.play();v.pause()})
  const original=masters({product:'demo-B08JTPNQP1',market:'US',purpose:'listing',platform:'amazon'})
  for(const [i,m] of original.entries()){
    if(i===1){
      await hit('history')
      const id=await action('view').getAttribute('data-key')
      await hit('compare',id)
      await hit('view',id)
    }
    const clip=await download('download','cut')
    assert.equal(createHash('sha256').update(clip).digest('hex'),m.digest)
    console.log(m.version,m.digest)
  }
  // Continue from the archived V2 without overwriting V1.
  await hit('restore',await action('restore').getAttribute('data-key'))
  await hit('feedback')
  assert.equal(await el('textarea[name=instruction]').inputValue(),'')
  assert.equal(await p.locator('.fc-paper input[name=shots]:checked').count(),0)
  await hit('cancel')
  await hit('jump','gallery')
  const gallery=await download('download','G2')
  assert.equal(gallery[0],255)
  assert.equal(gallery[1],216)
  await hit('jump','copy')
  const originalTitle=await el('[data-fc-block=title] p').textContent()
  await hit('adopt')
  await hit('jump','calendar')
  assert.equal(await p.locator('#fc-content #primary').isVisible(),false)
  assert.equal(await p.locator('#fc-content .fc-head [data-step="5"][aria-current="step"]').count(),0)
  assert.match(await el('.fc-reading-nav').innerText(),/数据复盘/)
  await hit('pin')
  await hit('edit','D8')
  await el('select[name=linked]').selectOption({index:1})
  await el('input[name=postDate]').fill('2027-03-08')
  await hit('save','D8')
  assert.equal(await el('[data-fc-error]').textContent(),'')
  assert.equal(await el('.fc-linked p').textContent(),originalTitle)
  await hit('jump','copy')
  await hit('edit','title')
  await el('[data-fc-editor] textarea').fill('Weekend toiletry bag')
  await hit('save','title')
  await hit('adopt')
  await hit('jump','calendar')
  assert.equal(await el('.fc-linked p').textContent(),originalTitle)
  assert.match(await el('.fc-linked').innerText(),/有新版可引用/)
  await el('.fc-linked').evaluate(e=>e.scrollIntoView({block:'center'}))
  await photo('24-排期引用旧稿')
  const html=(await download('report')).toString()
  assert.ok(html.includes('2027-03-08')&&html.includes('达人合作')&&html.includes('Day 30'))
  assert.ok(!html.includes('Weekend toiletry bag'))
  assert.doesNotMatch(html,/\/api\/creation|ngrok-free|data-fc-action/)
  await hit('jump','creators')
  await hit('clip','C1.invite')
  const invite=await p.evaluate(()=>navigator.clipboard.readText())
  assert.ok(invite.length>100&&invite.includes('Vorspack'))
  const downloaded=await p.evaluate(source=>[...new DOMParser().parseFromString(source,'text/html').querySelectorAll('.fc-value')]
    .map(el=>[...el.querySelectorAll('p')].map(p=>p.textContent).join('\n\n')),html)
  assert.ok(downloaded.includes(invite),invite.slice(0,60))
  assert.equal(orders,0)
  assert.deepEqual(errors,[])
  console.log('D8, adoption, pinned copy, clipboard, full campaign HTML',html.length,'orders',orders)
}finally{await browser.close()}
