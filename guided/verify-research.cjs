// Start the local server in simulation mode first. The only mocked response
// is an explicitly labelled failure used to verify the retry path.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')

const start = new URL(process.argv[2] || 'http://127.0.0.1:43220/')
start.hash = 'flow/research'
const mode = process.argv[3] || 'native'
assert.ok(['native','static','offline'].includes(mode))
assert.ok(start.protocol === 'file:' || ['localhost','127.0.0.1','[::1]'].includes(start.hostname))

async function test(browser, width) {
  const page = await browser.newPage({viewport:{width,height:850},reducedMotion:'reduce'})
  page.setDefaultTimeout(15000)
  const errors = [], requests = []
  page.on('pageerror',error=>errors.push(error.message))
  page.on('request',request=>{
    const path=new URL(request.url()).pathname
    if(path.startsWith('/api/'))requests.push([request.method(),path,request.postData()])
  })
  const guide = page.locator('#flow-guide')
  const answer = guide.locator('#answer')
  const ranking = '/api/v1/selection/recommendations'
  const ranks = ()=>requests.filter(([,path])=>path===ranking)
  const waitRoute = route=>page.waitForFunction(route=>window.Integration?.route===route,route)
  const prompt = async text=>{
    await answer.fill(text)
    await answer.press('Enter')
  }
  const verify = async (id,route)=>{
    await waitRoute(route)
    await page.waitForFunction(id=>window.Integration.current()?.id===id,id)
    const state = await page.evaluate(()=>{
      const app = window.Integration
      return {id:app.current().id,ctx:app.db().context,market:app.bridge.a.current().market,platform:app.bridge.a.current().platform,site:window.FCStoreListings.platform()}
    })
    assert.deepEqual(state,{id,ctx:{id,market:'US'},market:'US',platform:'Amazon',site:'amazon'})
    await guide.locator('.handoff').waitFor()
    await answer.waitFor()
  }
  try {
    await page.goto(start.href,{timeout:60000})
    await waitRoute('research')
    if(mode!=='static')await page.locator('#sharedFacts').waitFor()
    await guide.locator('#launch').click()
    await answer.waitFor()
    assert.ok(await guide.locator('.track span').count()>0)
    await guide.locator('[data-action=template]').click()
    assert.match(await answer.inputValue(),/美国.*Amazon/i)
    assert.equal(ranks().length,0,'opening the guide does not start a query')
    if(mode==='native'){
      const name=page.locator('#sharedEn')
      const initial=await name.inputValue()
      await name.fill('Pending product detail')
      await prompt('我想做美国amazon市场')
      await guide.locator('#feedback').filter({hasText:'请先保存'}).waitFor()
      assert.equal(await name.inputValue(),'Pending product detail')
      assert.equal(ranks().length,0)
      await name.fill(initial)
      await prompt('我想做美国amazon市场，立刻发布')
      await guide.locator('#feedback').filter({hasText:'未执行'}).waitFor()
      assert.equal(ranks().length,0)
    }
    const response=mode==='native'?page.waitForResponse(r=>new URL(r.url()).pathname===ranking && r.status()===200):null
    await prompt('我想做美国amazon市场')
    const first=guide.locator('[data-candidate="0"]')
    await first.waitFor()
    const summary=await guide.locator('.recommendations').innerText()
    assert.equal(await guide.locator('#panel').evaluate(el=>el.scrollWidth>el.clientWidth+1),false)
    let id
    if(mode==='native'){
      const data=await (await response).json()
      assert.equal(ranks().length,1)
      assert.equal(JSON.parse(ranks()[0][2]).destinationPlatform,'amazon')
      assert.equal(JSON.parse(ranks()[0][2]).destinationMarket,'US')
      assert.match(summary,/历史快照/)
      assert.match(summary,/模拟/)
      assert.ok(summary.includes(data.snapshot.month))
      assert.ok(summary.includes(data.items[0].asin))
      assert.ok(summary.includes(data.pagination.total.toLocaleString('zh-CN')))
      assert.equal(await guide.locator('.references a').first().getAttribute('href'),data.snapshot.datasetUrl)
      assert.equal(await guide.locator('[data-candidate]').count(),data.items.length)
      id='flow:native-history-'+data.items[0].asin
      assert.notEqual(await page.evaluate(()=>window.Integration.current().id),id)
      await first.click()
      await verify(id,'research')
      await page.locator('#sharedFacts').waitFor()
      const created=requests.find(([method,path])=>method==='POST' && path==='/api/v1/research/contexts')
      assert.equal(JSON.parse(created[2]).selectionRef.sourceAsin,data.items[0].asin)
      console.log(width,'historical',data.snapshot.month,data.snapshot.version,data.destinationScreening.scannedCount,data.pagination.total,id)
    }else{
      assert.equal(ranks().length,0)
      assert.match(summary,mode==='static'?/演示样品库.*模拟评分/:/离线演示/)
      const sku=await guide.locator('.pick small').first().innerText()
      id=await page.evaluate(sku=>'flow:'+window.FCproducts.find(p=>sku.includes(p.sku)).id,sku)
      await first.click()
      if(mode==='static'){
        await page.locator('[data-static-confirm]').click()
        await verify(id,'cost')
      }else await verify(id,'research')
      console.log(width,mode,sku,id)
    }
    for(const route of mode==='static'?['fc-listing','work']:['cost','fc-listing','work']){
      await guide.locator('.handoff [data-route="'+route+'"]').click()
      await verify(id,route)
      if(route==='fc-listing' && mode==='native'){
        await page.locator('#listing-panel .listing-tabs').waitFor()
        assert.ok((await page.locator('#listing-panel').innerText()).includes('历史'))
        assert.equal(await page.locator('#listing-panel [name=scope-platform]').inputValue(),'amazon')
        assert.equal(await page.locator('#listing-panel [name=scope-market]').inputValue(),'US')
      }
    }
    assert.ok(requests.every(([,path])=>!/(suppliers|community|publish|video-generation)/.test(path)))
    if(mode==='native'&&width>1000){
      await guide.locator('#flows').click()
      await guide.locator('#items [data-route=research]').click()
      await waitRoute('research')
      await guide.locator('#flows').filter({hasText:'选品研究'}).waitFor()
      await guide.locator('#steps .track span').nth(3).waitFor()
      // Exercise the original manual button from a retained historical item.
      await page.locator('[data-category-action=back]').click()
      await page.locator('[data-recommendation-view]').first().waitFor()
      await guide.locator('#steps .track span').nth(8).waitFor()
      await page.locator('[data-recommendation-detail]').click()
      await page.locator('#sharedFacts').waitFor()
      await guide.locator('#steps .track span').nth(4).waitFor({state:'detached'})
      await page.route('**'+ranking,r=>r.fulfill({status:503,json:{message:'模拟查询失败'}}),{times:1})
      await prompt('我想做美国amazon市场')
      await guide.locator('#feedback').filter({hasText:'模拟查询失败'}).waitFor()
      assert.equal(await guide.locator('[data-candidate]').count(),0)
      await prompt('请帮我查看美国亚马逊的候选商品')
      await first.waitFor()
      await prompt('我想做英国 TikTok Shop 市场')
      await guide.locator('.recommendations').filter({hasText:'暂无该站点的历史商品数据'}).waitFor()
      assert.equal(await guide.locator('[data-candidate]').count(),0)
      assert.equal(JSON.parse(ranks().at(-1)[2]).destinationMarket,'GB')
      assert.equal(JSON.parse(ranks().at(-1)[2]).destinationPlatform,'tiktok_shop')
      await guide.locator('#steps .track span').nth(8).waitFor()
      await page.locator('[data-recommendation-detail]').click()
      await page.locator('#sharedFacts').waitFor()
      await guide.locator('#steps .track span').nth(4).waitFor({state:'detached'})
      await prompt('我想做美国亚马逊市场，优先看利润')
      await first.waitFor()
      assert.equal(JSON.parse(ranks().at(-1)[2]).weights.margin,40)
      const second=await guide.locator('.pick a').nth(1).innerText()
      await prompt('帮我选第二款')
      await page.locator('#sharedFacts').waitFor()
      await guide.locator('.handoff').waitFor()
      assert.equal(await page.evaluate(()=>window.Integration.current().id),'flow:native-history-'+second.split(' ')[0])
      console.log('manual return, 503, retry, unavailable destination, preference and second pick passed')
    }
    assert.deepEqual(errors,[])
  } catch(error){
    console.error(await guide.locator('#panel').innerText({timeout:1000}).catch(()=>''),errors)
    throw error
  } finally { await page.close() }
}

;(async()=>{
  const browser=await chromium.launch({executablePath:process.env.GUIDE_CHROMIUM})
  try { for(const width of [1400,390])await test(browser,width) }
  finally { await browser.close() }
})().catch(error=>{console.error(error);process.exitCode=1})
