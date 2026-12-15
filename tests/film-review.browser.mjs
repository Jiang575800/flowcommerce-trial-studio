// Run against a local FlowCommerce preview with Playwright in a fresh browser context.
// node tests/film-review.browser.mjs http://127.0.0.1:43902/
import assert from 'node:assert/strict';

const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = new URL(process.argv[2] || 'http://127.0.0.1:43902/');
assert.ok(['localhost', '127.0.0.1'].includes(base.hostname));
const browser = await chromium.launch(process.env.VIDEO_LAB_CHROMIUM
  ? {executablePath:process.env.VIDEO_LAB_CHROMIUM} : {channel:process.env.CHROME_CHANNEL || 'chrome'});
const page = await browser.newPage({viewport:{width:1440,height:1250},locale:'zh-CN',acceptDownloads:true});
page.setDefaultTimeout(12000);
const errors = [];
page.on('console', m => { if(m.type()==='error')errors.push(m.text().slice(0,140)) });
page.on('pageerror', error => errors.push(error.message));
await page.route('**/*', route => {
  const url = new URL(route.request().url());
  return url.origin === base.origin || ['data:', 'blob:'].includes(url.protocol) ? route.continue() : route.abort();
});


// Seed a genuine saved adoption in the pre-edition workspace of this test browser.
async function restorePriorProduction(){
  await part('.vl').waitFor()
  await page.waitForFunction(()=>window.FCVideoLab && window.FCHub?.current?.n===12)
  await page.evaluate(async()=>{
    const product=FCHub.current
    const ctx=FCVideoIterationModel.sampleContext(product,'amazon','listing')
    const scope=FCVideoLab.identity(ctx)
    delete scope.listing
    const state=await FCVideoLab.request(scope,'state',{film:FCVideoLab.film(ctx)})
    await FCVideoLab.request(scope,'adopt',{id:state.current[0],confirmed:true})
  })
  await page.reload()
  await click('[data-v=history]')
}
const all = selector => page.locator('#fc-content '+selector)
const part = selector => all(selector).first()
const shot = n => part('.fr-shot:nth-child('+n+')')
const video = part('.fr-review video')
const text = selector => part(selector).innerText()
const click = selector => part(selector).click()
const waitForVideo = async () => {
  await video.waitFor({state:'visible'})
  await video.evaluate(el => el.readyState>=2||new Promise(resolve=>el.addEventListener('loadeddata',()=>resolve(true),{once:true})))
}

try {
  for (const [platform,count,dimensions] of [['tiktok',10,[1080,1920]],['amazon',11,[1920,1080]]]) {
    await page.goto(base+'#studio/12/'+platform+'/6')
    if(platform==='amazon')await restorePriorProduction()
    await part('.fr-shot:nth-child('+count+')').waitFor()
    await waitForVideo()
    await part('.fr-review').evaluate(e=>e.scrollIntoView({block:'center'}))
    assert.equal(await all('.fr-review .fr-shot:visible').count(),count)
    assert.equal(await all('.fr-review input[type=checkbox]').count(),0)
    assert.equal(await part('.fr-plan,[data-open=making]').evaluate(el=>el.open),false)
    assert.deepEqual(await video.evaluate(v=>[v.videoWidth,v.videoHeight]),dimensions)
    assert.equal(await video.evaluate(v=>getComputedStyle(v).objectFit),'contain')
    const sources=await all('.fr-picture img').evaluateAll(imgs=>Promise.all(imgs.map(async img=>{
      await img.decode()
      return decodeURIComponent(img.src)
    })))
    assert.ok(sources.every((src,i)=>src.endsWith('/shots/12-'+(platform==='amazon'?'Amazon':'TikTok')+'/'+String(i+1).padStart(2,'0')+'.jpg')))
    await click('.fr-audio')
    assert.ok(await video.evaluate(v=>v.muted))
    await click('.fr-audio')
    assert.ok(await video.evaluate(v=>!v.muted))
    await click('.fr-full')
    await page.waitForFunction(()=>document.fullscreenElement!==null)
    await page.evaluate(()=>document.exitFullscreen())
    const range=await part('.fr-range').boundingBox()
    await page.mouse.move(range.x+5,range.y+range.height/2)
    await page.mouse.down()
    await page.mouse.move(range.x+range.width*.75,range.y+range.height/2,{steps:8})
    await page.mouse.up()
    assert.ok(await video.evaluate(v=>Math.abs(v.currentTime/v.duration-.75)<.04))
    await shot(count).click()
    assert.ok(await video.evaluate(v=>v.currentTime>v.duration*.8))
  }
  const input=part('.fr-compose textarea')
  await shot(5).click()
  assert.equal(await text('.fr-now'),'00:12.00')
  await click('.fr-mark')
  await click('.fr-multi')
  await shot(5).click()
  await shot(6).click()
  await click('.fr-multi')
  const note='拉近网袋和瓶口的画面，让收纳动作看得更清楚。'
  await input.fill(note)
  await shot(7).click()
  await click('.fr-play')
  await input.focus()
  await page.waitForTimeout(300)
  assert.ok(await video.evaluate(v=>!v.paused && v.currentTime>15))
  assert.ok(await input.evaluate(i=>i.matches(':focus')))
  assert.match(await text('.fr-name'),/^07/)
  assert.equal(await text('.fr-linked'),'镜头 05、06')
  assert.equal(await text('.fr-tag'),'00:12.00')
  assert.equal(await input.inputValue(),note)
  await click('.fr-save')
  await part('[data-v=goFilm]').waitFor()
  await page.locator('#fc-content textarea[data-bind=note], #fc-content textarea[data-vi-field=feedback]').first().waitFor({state:'attached'})
  assert.ok(await all('textarea').evaluateAll((areas,n)=>areas.some(a=>a.value.includes(n)),note))
  await click('[data-v=goFilm]')
  await part('.fr-history button').waitFor()
  assert.ok((await text('.fr-history')).includes(note))
  await click('.fr-history button')
  assert.equal(await text('.fr-now'),'00:12.00')
  await click('.fr-mark')
  await click('.fr-tag')
  assert.ok(await part('.fr-tag').isHidden())
  await click('.fr-multi')
  await shot(1).click()
  await click('.fr-clear')
  await shot(1).click()
  assert.equal(await text('.fr-linked'),'已选 0 个镜头')
  await input.fill('调整开场')
  await shot(2).click()
  assert.equal(await text('.fr-linked'),'已选 0 个镜头')
  await input.fill('')
  assert.ok(await part('.fr-clear').isHidden())
  for (const width of [1280,750,640,390,320]) {
    await page.setViewportSize({width,height:844})
    await part('.fr-save').evaluate(e=>e.scrollIntoView({block:'end'}))
    await page.waitForTimeout(350)
    const result=await part('.fr-review').evaluate(root=>{
      const box=s=>root.querySelector(s).getBoundingClientRect()
      const bar=root.getRootNode().querySelector('.actions')?.getBoundingClientRect()
      return {fits:root.scrollWidth<=root.clientWidth&&document.documentElement.scrollWidth<=innerWidth,
        visible:box('.fr-save').bottom<(bar?.top||innerHeight),
        stacked:box('.fr-notes').top>box('.fr-timeline').bottom}
    })
    assert.deepEqual(result,{fits:true,visible:true,stacked:width<=640},'layout '+width+': '+JSON.stringify(result))
  }
  await click('.fr-next')
  await click('.fr-prev')
  await video.evaluate(v=>{v.currentTime=v.duration-.2})
  await shot(11).waitFor()
  await click('.fr-play')
  await page.waitForTimeout(500)
  assert.ok(await video.evaluate(v=>v.ended))
  await click('.fr-play')
  await page.waitForTimeout(150)
  assert.ok(await video.evaluate(v=>!v.paused&&v.currentTime<1))
  await click('.fr-play')
  assert.ok(await video.evaluate(v=>v.paused))
  assert.deepEqual(errors,[])
  console.log('PASS review, playback, exact shot labels, selection, feedback and responsive layout')
} finally {
  await browser.close()
}
