// From a fresh browser, compare list requests with the actual page/API results.
// On the native server additionally reject one context and delay one real request.
const {chromium} = require('playwright')
const assert = require('node:assert/strict')
const start = new URL(process.argv[2] || 'http://127.0.0.1:43220/')
const mode = process.argv[3] || 'native'
assert.ok(['native','static'].includes(mode))
assert.ok(['localhost','127.0.0.1','[::1]'].includes(start.hostname))
start.hash='flow/research'
const ranking='/api/v1/selection/recommendations'
const contexts='/api/v1/research/contexts'
const market='我想做美国 Amazon 市场'

async function check(page) {
  const guide=page.locator('#flow-guide')
  const answer=guide.locator('#answer')
  const feedback=guide.locator('#feedback')
  const candidates=guide.locator('[data-candidate]')
  const failures=[],requests=[]
  page.on('pageerror',error=>failures.push(error.message))
  page.on('request',req=>{
    const path=new URL(req.url()).pathname
    if(path.startsWith('/api/'))requests.push(path)
  })
  const send=async text=>{
    await answer.fill(text)
    await answer.press('Enter')
  }
  const checkResearch=async id=>{
    await answer.waitFor()
    assert.deepEqual(await page.evaluate(()=>[Integration.route,Integration.current()?.id]),['research',id])
    assert.ok(await answer.isEditable())
    assert.equal(await guide.locator('.handoff').count(),0)
  }
  const checkCost=async asin=>{
    await guide.locator('.handoff').filter({hasText:asin}).waitFor()
    assert.deepEqual(await page.evaluate(()=>[Integration.route,Integration.current()?.id]),['cost','flow:native-history-'+asin])
  }
  await page.goto(start.href,{timeout:60000})
  await page.locator(mode==='native'?'#sharedFacts':'[data-static-ready=true]').waitFor()
  await guide.locator('#launch').click()
  const initial=await page.evaluate(()=>Integration.current()?.id)
  for(const text of ['不要整理美区 Amazon 的候选商品','美国站 Amazon 上适合试销的商品有哪些？',
    '能帮我把美国站 Amazon 上适合试销的商品整理给我吗','整理一下美区 Amazon 的候选商品，然后上架']){
    await send(text)
    await feedback.filter({hasText:'未执行'}).waitFor()
    await checkResearch(initial)
    assert.equal(await candidates.count(),0)
  }
  assert.ok(!requests.includes(ranking))
  for(const text of ['把美国站 Amazon 上适合试销的商品整理给我','请帮我调研美区 Amazon 的候选商品',
    '帮我整理一下美区 Amazon 的推荐商品']){
    const response=mode==='native' ? page.waitForResponse(r=>new URL(r.url()).pathname===ranking) : null
    await send(text)
    const expected=response ? (await (await response).json()).items[0].asin : await page.evaluate(()=>{
      const root=Integration.roots['trial-host']
      const first=root.querySelector('[data-static-search]:not([hidden]) [data-static-view]')
      return FCproducts.find(p=>p.n===Number(first.dataset.staticView)).asin
    })
    await candidates.first().waitFor()
    await checkResearch(initial)
    assert.ok(!requests.includes(contexts))
    const summary=await guide.locator('.recommendations').innerText()
    assert.ok(summary.includes('美国 · Amazon'))
    assert.match(summary,mode==='native'?/历史快照/:/演示样品/)
    assert.ok((await guide.locator('.pick').first().innerText()).includes(expected))
    console.log('PASS',mode,text,'→ research',await candidates.count(),expected)
  }
  if(mode==='static'){
    const unscored=await page.evaluate(()=>{
      const root=Integration.roots['trial-host']
      const card=root.querySelector('[data-static-search]:not([hidden]) [data-score-value=""]')?.closest('article')
      const n=card?.querySelector('[data-static-view]')?.dataset.staticView
      return FCproducts.find(p=>p.n===Number(n))?.sku
    })
    assert.ok(unscored,'expected a sample with a pending score in the public demo')
    await page.locator('[data-static-query]').fill(unscored)
    await send(market)
    await guide.locator('.recommendations').filter({hasText:'没有可选商品'}).waitFor()
    await checkResearch(initial)
    assert.equal(await candidates.count(),0)
    assert.match(await guide.locator('.recommendations').innerText(),/待评分/)
    console.log('PASS static skipped unscored sample',unscored)
  }
  if(mode==='native'){
    await page.route('**'+contexts,route=>route.fulfill({status:503,json:{message:'模拟研究上下文创建失败'}}),{times:1})
    await send(market)
    await feedback.filter({hasText:'模拟研究上下文创建失败'}).waitFor()
    await checkResearch(initial)
    const retry=page.waitForResponse(r=>new URL(r.url()).pathname===ranking)
    await guide.locator('[data-action=retry-research]').click()
    const [first,second]=(await (await retry).json()).items
    await checkCost(first.asin)
    console.log('PASS native context 503 → research → retry → cost',first.asin)

    // Stop after the server receives the second selection. Release its response
    // and wait for the entire context update to finish before checking the route.
    await guide.locator('[data-action=repick]').click()
    let release
    const paused=new Promise(resolve=>{release=resolve})
    await page.route('**'+contexts,async route=>{
      const response=await route.fetch()
      await paused
      await route.fulfill({response})
    },{times:1})
    const request=page.waitForRequest(r=>new URL(r.url()).pathname===contexts)
    try{
      await candidates.nth(1).click()
      assert.equal((await request).postDataJSON().selectionRef.sourceAsin,second.asin)
      await guide.locator('[data-action=stop]').click()
      await feedback.filter({hasText:'已停止'}).waitFor()
    }finally{release()}
    await page.waitForFunction(id=>window.NativeBackend.record(id)?.workflow,'flow:native-history-'+second.asin)
    await checkResearch('flow:native-history-'+first.asin)
    await candidates.nth(1).click()
    await checkCost(second.asin)
    console.log('PASS native stop pending selection → kept',first.asin,'→ explicit reselect',second.asin)
  }
  assert.deepEqual(failures,[])
  assert.ok(requests.every(path=>!/(suppliers|community|publish|video-generation)/.test(path)))
}
;(async()=>{
  const browser=await chromium.launch({executablePath:process.env.GUIDE_CHROMIUM||undefined})
  const page=await browser.newPage({viewport:{width:1400,height:850},locale:'zh-CN',reducedMotion:'reduce'})
  page.setDefaultTimeout(20000)
  try {await check(page)}
  catch(error){
    console.error(await page.locator('#flow-guide #panel').innerText({timeout:1000}).catch(()=>''))
    throw error
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1})
