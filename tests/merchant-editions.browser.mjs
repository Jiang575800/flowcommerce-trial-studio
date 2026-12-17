// Against an isolated FC with no provider configuration. Never allow an order.
import {strict as assert} from 'node:assert'
import {readFile,mkdir,mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core')
const url=new URL(process.argv[2]||'http://127.0.0.1:43220/')
assert.ok(['localhost','127.0.0.1'].includes(url.hostname))
const out=process.env.ACCEPTANCE_DIR||await mkdtemp(join(tmpdir(),'fc-reader-'))
await mkdir(out,{recursive:true})
const browser=await chromium.launch({channel:'chrome',headless:true})
const c=await browser.newContext({viewport:{width:1440,height:990},permissions:['clipboard-read','clipboard-write']})
const errors=[]
await c.route('**/*',route=>{
  const req=route.request(),target=new URL(req.url())
  if(['blob:','data:'].includes(target.protocol))return route.continue()
  if(target.origin!==url.origin)return route.abort()
  if(/\/jobs$|\/submit$|\/api\/model$/.test(target.pathname)&&req.method()==='POST'){
    errors.push('order attempted');return route.abort()
  }
  return route.continue()
})
const p=await c.newPage()
p.setDefaultTimeout(9500)
p.on('pageerror',e=>errors.push(e.message))
p.on('response',r=>{if(r.status()>=400&&/creation\/v1/.test(r.url()))console.log('HTTP',r.status(),r.url().split('/').pop())})
const l=s=>p.locator(s).first(),click=s=>l(s).click(),show=s=>l(s).waitFor(),wait=()=>p.waitForTimeout(320)
const cap=async name=>{await wait();await p.screenshot({path:join(out,name+'.png'),animations:'disabled'});console.log(name)}
const tr='#trial-host ',ed='#fc-content ',paper=ed+'.fc-paper ',book=()=>l(ed+'.fp-book').innerText()
const pick=async id=>{await click(tr+'[data-store-product*="'+id+'"]');await wait()}
async function settings(){
  await wait()
  const toggle=l(ed+'[data-fc-action=collapse]:visible')
  if(await toggle.count())await toggle.click()
  await show(ed+'.fp-book');await wait()
}
async function open(tt){
  await click(tr+(tt?'[data-config=TikTok][data-start-module=traffic]':'[data-config=Amazon][data-start-module=ads]'))
  await settings()
}
async function tab(key){
  await click(ed+'[data-step="'+key+'"]');await settings();await show(ed+'[data-plan-section="'+key+'"]');await wait()
}
const action=(a,k='')=>paper+'[data-fc-action="'+a+'"]'+(k?'[data-key="'+k+'"]':'')
const act=async(a,k)=>{
  if(a==='jump'&&!await l(action(a,k)).isVisible()){
    const ix=['vision','','copy','gallery','rich','story','film','preview'].indexOf(k)
    await p.evaluate(target=>{
      const {p,platform}=FCHub.creationSource()
      return FCHub.open(p.n,platform,target)
    },ix<0?k:ix)
  }else await click(action(a,k))
  await wait()
}
const block=id=>paper+'[data-fc-block="'+id+'"]'
const input=k=>l(ed+'[data-f140="'+k+'"]')
const save=async()=>{await click(ed+'[data-plan-save]');await settings()}
const back=async()=>{await click(ed+'[data-tree-back]');await show(tr+'.rollout-map');await wait()}
const download=async (selector,name)=>{
  const pending=p.waitForEvent('download')
  await click(selector)
  const result=await pending
  await result.saveAs(join(out,name))
  return readFile(join(out,name),'utf8')
}
try{
  await p.goto(url.href,{waitUntil:'domcontentloaded'})
  await click('button[data-route=research]:visible')
  await click('#primary [data-area=campaigns]')
  await show(tr+'.rollout-map');await wait()
  await pick('B09ZXG1VPJ')
  for(const tt of [false,true]){
    const channel=tt?'TikTok':'Amazon'
    await open(tt)
    await cap(channel+'-advertising')
    assert.match(await book(),tt?/GMV Max/:/Sponsored Products/)
    for(const topic of ['从输入到贴上','长短标签读得清吗','标签卷有多宽'])assert.ok((await book()).includes(topic),topic)
    await tab('home')
    const text=await book()
    for(const name of ['试销目标与定位','目标客群与购买顾虑','渠道与投放顺序','投放节奏与预算','复盘与调整'])assert.ok(text.includes(name),name)
    assert.doesNotMatch(text,/从输入到贴上|长短标签读得清吗|标签卷有多宽/)
    await cap(channel+'-strategy')
    if(!tt){
      for(const lang of ['en','zh-Hant','zh-Hans']){
        await p.locator('#ui-language').selectOption(lang);await p.waitForTimeout(630);await settings()
        if(lang==='en')assert.match(await book(),/Trial goals/)
        if(lang==='zh-Hant')assert.match(await book(),/預算/)
        await cap(channel+'-'+lang)
      }
      await back()
    }
  }
  await tab('calendar')
  await cap('calendar')
  await tab('creators')
  await cap('creators')
  await act('expand')
  await act('selectCreators','none')
  for(const i of [1,2]){
    await click(paper+'[name=creatorPick][value=C'+i+']')
    await show(block('C'+i))
    await act('edit','C'+i)
    const person=i===1?{fee:0,rateBp:12,samples:1,dueDate:'2027-01-12'}:{fee:55,rateBp:10,samples:2,dueDate:'2027-01-15'}
    for(const [k,v] of Object.entries(person))await l(paper+'[name=personal-'+k+']').fill(String(v))
    if(i===2)await cap('C2-edit')
    await act('save','C'+i)
  }
  assert.match(await l(paper+'.fc-budget').innerText(),/\$108\.10/)
  await cap('people-budget')
  const md=await download(action('report'),'two-creators.html')
  for(const m of ['$108.10','2027-01-15','$0.00','2027-01-12'])assert.ok(md.includes(m),m)
  await p.reload();await show(paper+'.fc-budget')
  assert.match(await l(paper+'.fc-budget').innerText(),/\$108\.10/)
  await tab('home')
  await click(ed+'[data-plan-edit]')
  await input('strategy.goal.title').fill('取消标题')
  await click(ed+'[data-plan-cancel]');await settings()
  assert.doesNotMatch(await book(),/取消标题/)
  await click(ed+'[data-plan-edit]')
  await input('strategy.goal.title').fill('小范围验证厨房收纳需求')
  await save()
  assert.match(await book(),/小范围验证厨房收纳需求/)
  if(process.argv[3]==='static'){
    await p.setViewportSize({width:390,height:844})
    await cap('static-narrow')
    assert.ok(await l(ed+'.fp-book').evaluate(x=>x.scrollWidth<=x.clientWidth+2))
  }else{
    await act('expand')
    assert.match(await l(block('strategy-goal')).innerText(),/小范围验证厨房收纳需求/)
    await act('adopt')
    await act('edit','strategy-goal')
    await l(paper+'textarea[name=title]').fill('试销首周的家庭收纳目标')
    await act('save','strategy-goal')
    await act('copy','strategy-goal')
    assert.match(await p.evaluate(()=>navigator.clipboard.readText()),/试销首周的家庭收纳目标/)
    const html=await download(action('export'),'current.html')
    assert.match(html,/试销首周的家庭收纳目标/)
    await act('jump','creators')
    await show(block('C2'))
    assert.match(await l(block('C2')).innerText(),/2027-01-15/)
    assert.match(await l(paper+'.fc-budget').innerText(),/\$108\.10/)
    for(const k of ['C1','C2']){
      await l(block(k)).scrollIntoViewIfNeeded()
      await cap(k)
    }
    await act('edit','C2')
    await l(paper+'textarea[name=profile]').fill('家庭办公文件整理')
    await act('save','C2')
    await act('lock','C2')
    await p.reload()
    await show(paper+'[data-fc-action=history]')
    await act('jump','creators')
    assert.match(await l(block('C2')).innerText(),/家庭办公文件整理/)
    assert.match(await l(block('C2')).innerText(),/已锁定/)
    assert.match(await download(action('report'),'campaign.html'),/家庭办公文件整理/)
    await act('jump','home')
    assert.match(await l(block('strategy-goal')).innerText(),/试销首周的家庭收纳目标/)
    await p.setViewportSize({width:390,height:844})
    await l(block('strategy-goal')).scrollIntoViewIfNeeded()
    await cap('narrow')
    assert.ok(await l(block('strategy-goal')).evaluate(x=>x.scrollWidth<=x.clientWidth+2))
    await p.setViewportSize({width:1440,height:990})
    await back()
    await pick('fieldwork')
    await open(false)
    await tab('creators')
    await act('expand')
    assert.doesNotMatch(await l(block('C1')).innerText(),/Vorspack|D110/)
    await act('jump','copy')
    assert.ok((await l(block('title')+' p').innerText()).trim().length>4)
    await cap('FC26')
    await p.goto(url.href+'#flow/catalog',{waitUntil:'domcontentloaded'})
    await p.waitForFunction(()=>window.FCHub?.ready&&window.FCCatalog?.ready)
    await p.evaluate(()=>Integration.bridge.b.modal('import'))
    await l('#import-file').setInputFiles({name:'qa.csv',mimeType:'text/csv',
      buffer:Buffer.from('name,sku,price,store,category,platforms\nDesk organizer,QA-P001,16.00,Local QA,Desk,Amazon;TikTok Shop\n')})
    await click('[data-action="do-import"]')
    await p.waitForFunction(()=>Integration.catalog().some(row=>row.sku==='QA-P001'))
    await p.evaluate(()=>{Integration.select(Integration.catalog().find(row=>row.sku==='QA-P001').id);Integration.show('fc-listing','flow')})
    await click('#listing-panel .listing-tabs [data-tab=copy]')
    await show('#listing-panel [data-fc-block=title]')
    const own=await l('#listing-panel .fc-paper').innerText()
    assert.match(own,/Desk organizer/i);assert.doesNotMatch(own,/Vorspack|D110/)
    await cap('own')
    await l('#listing-panel .fc-paper').evaluate(async v=>{await v.state.ready;await FCCreationActions.act(v.state,'jump','preview')})
    await show('#listing-panel .fc-buyer')
    await cap('own-check')
    await click('#listing-panel .fc-sub [data-key="copy/description"]')
    await show('#listing-panel [data-fc-block=description]')
    console.log('PASS missing description enters original field')
  }
  assert.deepEqual(errors,[])
  console.log('PASS merchant reader, strategy, terms, versions, languages, no orders')
}catch(e){
  console.log(errors,await l(ed+'.fc-paper').innerText({timeout:500}).then(v=>v.slice(0,160)).catch(()=>''),await l(ed+'.fp-book').innerText({timeout:500}).then(v=>v.slice(0,160)).catch(()=>''))
  await cap('diagnostic')
  throw e
}finally{await browser.close()}
