// Start the local simulation server, then run with [base URL] [native|static|offline].
// Only the explicitly identified failure and empty-result tests intercept responses.
const {chromium} = require('playwright')
const assert = require('node:assert/strict')

const start = new URL(process.argv[2] || 'http://127.0.0.1:43220/')
const mode = process.argv[3] || 'native'
assert.ok(['native','static','offline'].includes(mode))
assert.ok(start.protocol === 'file:' || ['localhost','127.0.0.1','[::1]'].includes(start.hostname))

const message = '我想做美国 Amazon 市场'
const ranking = '/api/v1/selection/recommendations'
const contexts = '/api/v1/research/contexts'
const evidence = '/static-demo/evidence.json'

// Get expected items independently from the original selection page or its API.
// Never infer the expected ASIN from the guide, the active product or a fixture.
async function samples(page) {
  if(mode==='static')await page.locator('[data-static-ready=true][data-static-market=US]').waitFor()
  return page.evaluate(mode=>{
    const products=window.FCproducts
    const record=(product,rank)=>({id:'flow:'+product.id,asin:product.asin,sku:product.sku,n:product.n,rank})
    if(mode==='offline')return products.filter(p=>p.markets.includes('US') && p.platforms.includes('Amazon'))
      .map((p,i)=>record(p,i+1))
    const root=window.Integration.roots['trial-host']
    const cards=root.querySelectorAll('[data-static-search]:not([hidden])')
    return [...cards].filter(card=>card.querySelector('[data-static-view]:enabled') &&
      card.querySelector('[data-static-score]').dataset.scoreValue).map(card=>{
      const n=card.querySelector('[data-static-view]').dataset.staticView
      return record(products.find(p=>String(p.n)===n),Number(card.querySelector('[data-static-score]').dataset.rank))
    })
  },mode)
}
function historical(data) {
  return data.items.map(({asin,rank})=>({id:'flow:native-history-'+asin,asin,rank,sku:'HIST-'+asin}))
}

async function test(browser, width, entry='research', prior) {
  const context = await browser.newContext({viewport:{width,height:850},locale:'zh-CN',reducedMotion:'reduce'})
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  const errors = [], requests = [], responses = []
  let evidenceResponse
  page.on('pageerror',error=>errors.push(error.message))
  page.on('request',request=>{
    const path=new URL(request.url()).pathname
    if(path.startsWith('/api/'))requests.push([request.method(),path,request.postData()])
  })
  page.on('response',response=>{
    if(new URL(response.url()).pathname===ranking)responses.push(response)
    if(new URL(response.url()).pathname===evidence && response.ok())evidenceResponse=response
  })
  const guide = page.locator('#flow-guide')
  const answer = guide.locator('#answer')
  const handoff = guide.locator('.handoff')
  const results = guide.locator('.recommendations')
  const repick = handoff.locator('[data-action=repick]')
  const feedback = guide.locator('#feedback')
  const ranks = ()=>requests.filter(([,path])=>path===ranking)
  const created = ()=>requests.filter(([method,path])=>method==='POST' && path===contexts)
    .map(([, ,body])=>JSON.parse(body).selectionRef)
  const waitRoute = route=>page.waitForFunction(route=>window.Integration?.route===route,route)
  const current = ()=>page.evaluate(()=>window.Integration.current()?.id)
  const prompt = async (text=message)=>{
    await answer.fill(text)
    await answer.press('Enter')
  }
  const open = async route=>{
    await guide.locator('#flows').click()
    await guide.locator('#items [data-route="'+route+'"]').click()
    await waitRoute(route)
    await guide.locator('#sheet').waitFor({state:'hidden'})
    await guide.locator('#flows').filter({hasText:route==='cost'?'货源与成本':'选品研究'}).waitFor()
    await answer.waitFor()
  }
  const verify = async ({id,asin,sku},route)=>{
    await waitRoute(route)
    await handoff.filter({hasText:asin}).waitFor()
    await answer.waitFor()
    const state = await page.evaluate(()=>{
      const app = window.Integration, trial=app.bridge.a.current()
      return {id:app.current().id,sku:app.current().sku,ctx:app.db().context,trialId:trial.id,
        market:trial.market,platform:trial.platform,site:window.FCStoreListings.platform()}
    })
    assert.deepEqual(state,{id,sku,ctx:{id,market:'US'},trialId:id.replace(':','-'),market:'US',platform:'Amazon',site:'amazon'})
    assert.match(await handoff.innerText(),/美国.*Amazon/)
    assert.equal(await guide.locator('#panel').evaluate(el=>el.scrollWidth>el.clientWidth+1),false)
    if(route==='cost'){
      await guide.locator('#flows').filter({hasText:'货源与成本'}).waitFor()
      assert.ok(await repick.isVisible())
      assert.match(await repick.innerText(),/换商品|改选/)
      if(mode==='native'){
        const ref=created().find(r=>r.sourceAsin===asin)
        assert.ok(ref,'missing research context for '+asin)
        assert.equal(ref.market,'US')
        assert.equal(ref.platform,'amazon')
      }
    }
    if(route==='fc-listing'){
      if(mode==='native'){
        const listing=page.locator('#listing-panel')
        await listing.locator('.listing-tabs').waitFor()
        assert.match(await listing.innerText(),/历史/)
        // Historical products can have no variants. Check the editor's product.
        assert.equal(await page.evaluate(()=>window.FlowListing.scope?.productId),id)
        assert.equal(await listing.locator('[name=scope-platform]').inputValue(),'amazon')
        assert.equal(await listing.locator('[name=scope-market]').inputValue(),'US')
      }else{
        await page.locator('#fc-content [data-channel=amazon][aria-pressed=true]').waitFor()
        assert.equal(await page.evaluate(()=>window.FCHub.current?.asin),asin)
        assert.ok((await page.locator('#fc-content .fc-product').innerText()).includes(sku))
      }
    }
    if(route==='work'){
      const active=page.locator('[data-store-product][aria-pressed=true]')
      await active.waitFor({state:'attached'})
      assert.equal(await active.getAttribute('data-store-product'),state.trialId)
      assert.equal(await page.locator('#campaignMarket').inputValue(),'US')
    }
  }
  const noSelection = async (previous,count)=>{
    await answer.waitFor()
    assert.equal(await page.evaluate(()=>window.Integration.route),'research')
    assert.equal(await current(),previous,'a failed search changed the active product')
    assert.equal(created().length,count,'a failed search created a research context')
    assert.equal(await guide.locator('[data-candidate]').count(),0)
    assert.equal(await handoff.count(),0,'a failed search offered a stale handoff')
    assert.ok(await answer.isEditable())
  }
  try {
    const url=new URL(start)
    url.hash=entry==='home'?'':'flow/research'
    await page.goto(url.href,{timeout:60000})
    await waitRoute(entry)
    if(entry==='research' && mode!=='static')await page.locator('#sharedFacts').waitFor()
    await guide.locator('#launch').click()
    await answer.waitFor()
    if(entry==='research')assert.ok(await guide.locator('.track span').count()>0)
    assert.equal(await guide.locator('[data-action=template]').getAttribute('title'),message)
    assert.equal(ranks().length,0,'opening the guide does not start a query')
    let expected=entry==='home'?prior:mode!=='native'?await samples(page):null
    const initial=await current()
    await prompt()
    if(mode==='offline'){
      // A bare file has no recommendation ranking. It must still ask for a choice.
      await results.filter({hasText:'离线演示'}).waitFor()
      await guide.locator('[data-candidate="0"]').click()
    }
    // No candidate, confirmation or next-step click is allowed on a ranked path.
    await waitRoute('cost')
    const data=mode==='native'?await responses[0].json():null
    if(data){
      assert.equal(ranks().length,1)
      assert.equal(responses[0].status(),200)
      const request=JSON.parse(ranks()[0][2])
      assert.equal(request.destinationPlatform,'amazon')
      assert.equal(request.destinationMarket,'US')
      expected=historical(data)
    }else assert.equal(ranks().length,0)
    const [first,second]=expected
    assert.equal(first.rank,1)
    assert.equal(second.rank,2)
    assert.notEqual(first.asin,second.asin)
    if(mode!=='offline')assert.notEqual(first.id,initial)
    await verify(first,'cost')
    if(entry==='home'){
      console.log('PASS',mode,width,'/ → cost',first.asin)
      return
    }
    if(mode!=='offline'){
      assert.match(await handoff.innerText(),/自动选用推荐第 1 款/)
      const before=ranks().length
      await handoff.locator('[data-action=evidence]').click()
      await results.waitFor()
      const summary=await results.innerText()
      assert.equal(await page.evaluate(()=>window.Integration.route),'cost')
      assert.equal(ranks().length,before,'review must preserve the original ranking')
      const basis=await results.locator('.pick').first().innerText()
      assert.ok(basis.includes(first.asin))
      assert.match(basis,/五维分/)
      assert.match(basis,/当前选择/)
      assert.match(summary,/模拟/)
      const link=await results.locator('.references a').first().getAttribute('href')
      if(data){
        assert.match(summary,/历史快照/)
        const scores=data.items[0].scores
        assert.ok(basis.includes([scores.demand,scores.competition,scores.margin,scores.supply,scores.content].join(' / ')))
        assert.ok(summary.includes(data.snapshot.month))
        assert.ok(summary.includes(data.pagination.total.toLocaleString('zh-CN')))
        assert.equal(link,data.snapshot.datasetUrl)
        console.log('historical',data.snapshot.month,data.snapshot.version,data.destinationScreening.scannedCount,data.pagination.total)
      }else{
        assert.match(summary,/演示样品/)
        assert.equal(link,evidence)
        const source=(await evidenceResponse.json()).products[first.n]
        assert.ok(basis.includes(source.reason))
        assert.ok(basis.includes(source.factors.join(' / ')))
      }
      await results.locator('[data-action=hide-results]').click()
    }
    await repick.click()
    await waitRoute('research')
    const choice=guide.locator('[data-candidate="1"]')
    await choice.waitFor()
    assert.equal(await current(),first.id)
    assert.equal(await guide.locator('[data-candidate]').count(),expected.length)
    if(mode==='native')assert.deepEqual(historical(await responses.at(-1).json()).slice(0,2),[first,second])
    else assert.deepEqual((await samples(page)).slice(0,2),[first,second])
    const card=await results.locator('.pick').nth(1).innerText()
    assert.ok(card.includes(second.asin) || card.includes(second.sku))
    await choice.click()
    await verify(second,'cost')
    for(const route of ['fc-listing','work']){
      await handoff.locator('[data-route="'+route+'"]').click()
      await verify(second,route)
    }
    console.log('PASS',mode,width,'#1',first.asin,'→ cost, #2',second.asin,'→ cost → fc-listing → work, US/Amazon')
    if(width>1000 && mode==='native'){
      await open('research')
      await page.locator('#sharedFacts').waitFor()
      const name=page.locator('#sharedEn')
      const original=await name.inputValue(), before=ranks().length
      await name.fill('Pending product detail')
      await prompt()
      await feedback.filter({hasText:'请先保存'}).waitFor()
      assert.equal(await name.inputValue(),'Pending product detail')
      await name.fill(original)
      await prompt(message+'，立刻发布')
      await feedback.filter({hasText:'未执行'}).waitFor()
      assert.equal(ranks().length,before)
      await page.locator('[data-category-action=back]').click()
      await page.locator('[data-recommendation-view]').first().waitFor()
      await guide.locator('#steps .track span').nth(8).waitFor()
      await page.locator('[data-recommendation-detail]').click()
      await page.locator('#sharedFacts').waitFor()
      await guide.locator('#steps .track span').nth(4).waitFor({state:'detached'})
      const count=created().length
      await page.route('**'+ranking,r=>r.fulfill({status:503,json:{message:'模拟查询失败'}}),{times:1})
      await prompt()
      await feedback.filter({hasText:'模拟查询失败'}).waitFor()
      await noSelection(second.id,count)
      await guide.locator('[data-action=retry-research]').click()
      await verify(first,'cost')
      await page.route('**'+ranking,async route=>{
        const body=await (await route.fetch()).json()
        await route.fulfill({json:{...body,items:[],pagination:{...body.pagination,total:0,accessibleTotal:0,hasMore:false}}})
      },{times:1})
      await repick.click()
      await results.filter({hasText:/没有可选|暂无候选/}).waitFor()
      await noSelection(first.id,count)
      await prompt('我想做美国amazon市场')
      await verify(first,'cost')
      await open('research')
      await prompt('我想做英国 TikTok Shop 市场')
      await results.filter({hasText:'暂无该站点的历史商品数据'}).waitFor()
      await noSelection(first.id,count)
      assert.equal(JSON.parse(ranks().at(-1)[2]).destinationMarket,'GB')
      assert.equal(JSON.parse(ranks().at(-1)[2]).destinationPlatform,'tiktok_shop')
      await prompt('我想做美国亚马逊市场，优先看利润')
      await waitRoute('cost')
      assert.equal(JSON.parse(ranks().at(-1)[2]).weights.margin,40)
      const custom=historical(await responses.at(-1).json())
      await verify(custom[0],'cost')
      await repick.click()
      await choice.waitFor()
      await prompt('帮我选第二款')
      await verify(custom[1],'cost')
      console.log('PASS native manual return, unsaved edits, invalid request, 503, empty, retry, unavailable market, custom ranking and second pick')
    }
    if(width>1000 && mode==='static'){
      await open('research')
      const query=page.locator('[data-static-query]')
      await query.fill('no matching product 0123456789')
      await prompt()
      await results.filter({hasText:/没有可选|暂无候选/}).waitFor()
      await noSelection(second.id,0)
      await query.fill('')
      await prompt()
      await verify(first,'cost')
      await open('research')
      await query.fill(second.sku)
      assert.deepEqual(await samples(page),[second])
      await prompt()
      await verify(second,'cost')
      // Evidence is loaded as soon as the research page opens. Fail the load
      // and the guide's first request, then restore it for an explicit retry.
      await page.route('**'+evidence,r=>r.fulfill({status:503,json:{message:'模拟依据加载失败'}}))
      await page.goto('about:blank')
      await page.goto(url.href,{timeout:60000})
      await waitRoute('research')
      await guide.locator('#launch').click()
      await answer.waitFor()
      const previous=await current()
      await prompt()
      await feedback.filter({hasText:/未能加载|加载失败/}).waitFor()
      await noSelection(previous,0)
      await page.unroute('**'+evidence)
      await guide.locator('[data-action=retry-research]').click()
      await verify(first,'cost')
      await open('research')
      await guide.locator('#collapse').click()
      const original=page.locator('[data-static-search]').filter({hasText:second.sku})
      await original.locator('[data-static-view]').click()
      await page.locator('[data-static-confirm]').click()
      await waitRoute('cost')
      assert.equal(await current(),second.id)
      console.log('PASS static 503, empty, retry, manual confirmation and first eligible item after filtering',second.sku,second.asin)
    }
    return expected
  } catch(error){
    console.error(mode,width,entry,await guide.locator('#panel').innerText({timeout:1000}).catch(()=>''),errors)
    throw error
  } finally {
    await context.close()
    assert.deepEqual(errors,[])
    assert.ok(requests.every(([,path])=>!/(suppliers|community|publish|video-generation)/.test(path)))
  }
}

;(async()=>{
  const browser=await chromium.launch({executablePath:process.env.GUIDE_CHROMIUM || undefined})
  try {
    const expected=await test(browser,1400)
    await test(browser,390)
    if(mode!=='offline')await test(browser,1400,'home',expected)
  } finally { await browser.close() }
})().catch(error=>{console.error(error);process.exitCode=1})
