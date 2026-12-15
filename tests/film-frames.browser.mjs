// Run against a local FlowCommerce preview with Playwright in a fresh browser context.
// node tests/film-frames.browser.mjs http://127.0.0.1:43902/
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

// Only the state response in this new browser context gets additional versions.
// The actual two MP4s are read-only, and no render order or file is created.
let revision=1, lab=false
const specs=[
  ['first','Amazon'],['second','TikTok'],['cancelled','Amazon'],['failure','Amazon']
]
await page.route(/\/api\/video-generation\/(listing\/amazon\/[^/]+|lab\/state)$/,async route=>{
  const response=await route.fetch()
  const data=await response.json()
  lab=route.request().url().endsWith('/lab/state')
  if(data.exactTiming)return route.fulfill({response,json:data})
  for(const [id,initial] of specs) {
    const platform=revision>1&&id==='first'?'TikTok':initial
    const src='成片与分镜/media/12-'+platform+'.mp4'
    const duration=platform==='Amazon'?22.125:18.791667
    const shots=[0,1,2].map((n)=>({shot_id:'s'+n,title:'Shot '+n,duration_ms:[4000,8000,8000][n],beats:[],
      startFrame:[0,96,288][n],endFrame:[95,287,479][n],thumb:'unused-product.jpg',reference_ids:['product']}))
    const segments=[{unit_id:'a',shots:['s0','s1'],start_ms:0,end_ms:12000},
      {unit_id:'b',shots:['s2'],start_ms:12000,end_ms:Math.round(duration*1000)}]
    if(lab){
      data.boards.push({board_id:id,creative:{shots,subtitles:[]}})
      data.videos.push({id,src,board:id,time:String(revision),duration,segments,fps:24})
    }else{
      data.versions.push({id,status:'succeeded',mediaRevision:String(revision),duration,mediaUrl:src,
        storyboard:{fps:24,shots},ratio:platform==='Amazon'?'16:9':'9:16'})
      data.adoptedId='original'
    }
  }
  await route.fulfill({response,json:data})
})
await page.addInitScript(()=>{
  window.framesTest={blobs:0,positions:[],revoke:0}
  const toBlob=HTMLCanvasElement.prototype.toBlob
  HTMLCanvasElement.prototype.toBlob=function(done,type,quality){
    if(type==='image/jpeg'&&quality===.87){
      framesTest.blobs++
      const lag=framesTest.delay||0
      return toBlob.call(this,b=>setTimeout(()=>done(b),lag),type,quality)
    }
    return toBlob.call(this,done,type,quality)
  }
  const revoke=URL.revokeObjectURL
  URL.revokeObjectURL=url=>{framesTest.revoke++;revoke(url)}
  const media=HTMLMediaElement.prototype
  const descriptor=Object.getOwnPropertyDescriptor(media,'src')
  Object.defineProperty(media,'src',{...descriptor,set(value){
    if(!this.isConnected&&this.muted&&this.tagName==='VIDEO'){
      if(framesTest.fail)return void queueMicrotask(()=>this.dispatchEvent(new Event('error')))
      this.addEventListener('seeked',()=>framesTest.positions.push(this.currentTime))
    }
    return descriptor.set.call(this,value)
  }})
})
const counters=()=>page.evaluate(()=>window.framesTest)
const choose=async id=>{
  const field=part('.fr-tools select')
  await field.selectOption(id)
  await waitForVideo()
  assert.equal(await field.inputValue(),id)
}
const waitFrames=async()=>{
  await part('.fr-shot:nth-child(3) img[src^="blob:"]').waitFor()
  return all('.fr-picture img').evaluateAll(imgs=>Promise.all(imgs.map(async img=>{
    await img.decode()
    return [img.naturalWidth,img.naturalHeight]
  })))
}
const open=async()=>{
  await page.goto(base+'#studio/12/amazon/6')
  await restorePriorProduction()
  await part('.fr-tools select option[value=first]').waitFor({state:'attached'})
  await waitForVideo()
  await part('.fr-review').evaluate(e=>e.scrollIntoView({block:'center'}))
}
try{
  await open()
  const original=await part('.fr-tools select').inputValue()
  assert.equal((await counters()).blobs,0)
  assert.equal(await all('.fr-picture img').count(),11)
  await page.evaluate(()=>{framesTest.delay=200})
  await choose('first')
  await click('.fr-play')
  const sizes=await waitFrames()
  assert.deepEqual(sizes,Array(3).fill([416,234]))
  assert.ok(await video.evaluate(v=>!v.paused&&v.currentTime>0&&v.currentTime<4))
  await click('.fr-play')
  let result=await counters()
  assert.equal(result.blobs,3)
  assert.ok(result.positions[0]>1.9&&result.positions[0]<2.3&&result.positions[1]>=8&&result.positions[2]>15)
  assert.match(await text('.fr-length'),/≈/)
  await shot(2).click()
  assert.equal(await text('.fr-now'),lab?'00:04.00':'00:04.43')
  await part('.fr-compose textarea').fill('version A')
  await page.evaluate(()=>{framesTest.delay=0})
  await choose('second')
  assert.equal(await part('.fr-compose textarea').inputValue(),'')
  assert.ok((await waitFrames()).every(([w,h])=>h===416&&w<h))
  assert.equal((await counters()).blobs,6)
  await choose('first')
  assert.deepEqual(await waitFrames(),sizes)
  assert.equal(await part('.fr-compose textarea').inputValue(),'version A')
  assert.equal((await counters()).blobs,6)
  assert.ok((await counters()).revoke>=6)
  await page.reload()
  await click('[data-v=history]')
  await choose('first')
  assert.deepEqual(await waitFrames(),sizes)
  assert.equal((await counters()).blobs,0)
  revision++
  await page.reload()
  await click('[data-v=history]')
  await choose('first')
  assert.ok((await waitFrames()).every(([w,h])=>h===416&&w<h))
  assert.equal(await video.evaluate(v=>v.videoHeight),1920)
  assert.equal((await counters()).blobs,3)
  assert.equal(await part('.fr-compose textarea').inputValue(),'')
  await page.evaluate(()=>{framesTest.delay=650})
  await choose('cancelled')
  await page.waitForFunction(()=>framesTest.blobs>3)
  await choose(original)
  await page.waitForTimeout(750)
  assert.equal(await all('.fr-picture img[src$=".jpg"]').count(),11)
  assert.equal((await counters()).blobs,4)
  await page.evaluate(()=>{framesTest.fail=true})
  await choose('failure')
  await part('.fr-shot:nth-child(3) .fr-unavailable').waitFor()
  assert.equal(await all('.fr-picture img[src]').count(),0)
  await shot(2).click()
  await click('.fr-mark')
  assert.equal(await text('.fr-linked'),'已选 0 个镜头')
  assert.equal(await text('.fr-tag'),await text('.fr-now'))
  await click('.fr-play')
  await page.waitForTimeout(220)
  assert.ok(await video.evaluate(v=>!v.paused))
  assert.deepEqual(errors,[])
  console.log('PASS real frames, history, grouped timing, cache on reload, invalidation, abort and decode failure',lab?'lab':'listing')
}finally{
  await browser.close()
}
