// Run against an isolated local Node service or its production build.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright')
const base=new URL(process.argv[2]||'http://127.0.0.1:44121/')
assert.ok(['localhost','127.0.0.1'].includes(base.hostname))
const origin=base.origin
const dir=process.env.ACCEPTANCE_DIR
if(dir)mkdirSync(dir,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.VIDEO_LAB_CHROMIUM,headless:true})
const data=JSON.parse(readFileSync(new URL('../../server/video-lab/materials/fc12-us-listing/case.json',import.meta.url)))
const version=id=>data.versions.find(v=>v.version===id)
const hash=b=>createHash('sha256').update(b).digest('hex')

async function scenario(n){
 const context=await browser.newContext({viewport:{width:1440,height:1190},acceptDownloads:true})
 const page=await context.newPage()
 const errors=[],calls=[],dialogs=[]
 let state
 const els=s=>page.locator('#fc-content '+s),el=s=>els(s).first()
 const wait=ms=>page.waitForTimeout(ms)
 const check=async(fn,what)=>{
   for(let i=0;i<110;i++){if(await fn())return;await wait(85)}
   throw Error('Timeout: '+what+' '+JSON.stringify(errors))
 }
 const capture=async name=>{
   if(!dir)return
   await page.evaluate(()=>document.fonts.ready)
   await wait(180)
   await page.screenshot({path:join(dir,name+'.png'),animations:'disabled'})
 }
 page.setDefaultTimeout(8500)
 await context.route('**/*',r=>{
   const url=new URL(r.request().url())
   if(url.origin!==origin&&!['blob:','data:'].includes(url.protocol))return r.abort()
   return r.continue()
 })
 page.on('pageerror',e=>errors.push(e.message))
 page.on('response',async r=>{
   const u=new URL(r.url())
   if(u.origin!==origin)return
   if(r.status()>=400&&r.status()!==416)errors.push([u.pathname,r.status()])
   if(!u.pathname.includes('/lab/')||r.request().method()!=='POST')return
   const name=u.pathname.split('/').pop()
   const body=await r.json().catch(()=>null)
   calls.push(name)
   if(body?.error)errors.push(body.error)
   if(body?.boards)state=body
 })
 const click=sel=>el(sel).click()
 const goStep=i=>click('button[data-step="'+i+'"]')
 const action=a=>click('[data-v="'+a+'"]')
 const film=el('.fr-review video'),notes=el('.fr-compose textarea')
 const shot=i=>els('.fr-shot').nth(i-1)
 const note=el('[data-bind="note"]')
 const waitBoard=()=>el('.vl-rail .vl-tile:nth-child(6)').waitFor()
 const waitFilm=async label=>{
   await check(()=>el('[data-v-select=version] option:checked').textContent({timeout:500}).then(t=>t.includes(label)).catch(()=>false),label+' player')
   await check(()=>film.evaluate(v=>v.videoWidth===1280&&v.videoHeight===720&&v.duration===20),'dimensions')
   await check(()=>els('.fr-picture img').evaluateAll(list=>list.length===6&&list.every(i=>i.naturalWidth>0)),'decoded frames')
   const selected=state.videos.find(f=>f.version===label)
   assert.equal(await film.getAttribute('src'),selected.src)
   assert.equal(selected.sha256,version(label).film.sha256)
   assert.equal(await els('.fr-shot').count(),6)
 }
 async function seek(seconds){
   await el('.fr-range').evaluate((bar,t)=>{bar.value=String(t);bar.dispatchEvent(new Event('input',{bubbles:true}))},seconds)
   await check(()=>film.evaluate((v,t)=>Math.abs(v.currentTime-t)<.003&&!v.seeking,seconds),'seek')
 }
 const inspectCut=async label=>{
   await seek(13.3)
   await film.evaluate(v=>v.play())
   await check(()=>film.evaluate(v=>v.currentTime>13.68),'play through the S4 transition')
   await film.evaluate(v=>v.pause())
   const audio=await film.evaluate(v=>v.webkitAudioDecodedByteCount)
   if(audio!=null)assert.ok(audio>0,'audio track decoded')
   console.log(label,'decoded audio bytes',audio)
   for(const [time,index] of [[13.20,4],[13.46,4],[13.54,5],[15.90,5],[16.42,5],[16.49,5],[16.60,6],[18.40,6]]){
     await seek(time)
     assert.equal(await shot(index).getAttribute('aria-current'),'true')
     if(dir)await film.screenshot({path:join(dir,label+'-'+time.toFixed(2)+'.png')})
   }
 }
 const entries=async()=>{
   await page.goto(origin+'/',{waitUntil:'domcontentloaded'})
   await page.locator('button[data-route="research"]:visible').first().click()
   await page.locator('[data-area=product-center]:visible').first().click()
   await page.locator('#subnav [data-route="fc-listing"]').click()
   await page.waitForFunction(()=>window.FCHub?.visible&&FCHub.current?.n>0)
   await click('button[data-library]:visible')
   await click('[data-sample="12"]')
   await page.waitForFunction(()=>FCHub.current?.n===12&&FCHub.status?.stage===0)
   await el('.shot122').waitFor()
   await goStep(5)
   await waitBoard()
 }
 const confirm=async label=>{
   await click('#primary')
   await el('[data-v=plan]').waitFor()
   assert.equal(state.approved.board_id,state.active)
   assert.equal(state.boards.find(b=>b.board_id===state.active).version,label)
   assert.equal(state.videos.length,label==='V1'?0:1)
   await action('plan')
   await el('[data-v=submit]').waitFor()
   assert.equal(state.videos.length,label==='V1'?0:1)
   assert.equal(await els('.vl-cut-item').count(),6)
   assert.equal(state.plan.parts.filter(r=>r.reuse).length,label==='V1'?0:5)
   if(n===1)await capture(label==='V1'?'02-plan':'07-next-plan')
   await action('submit')
   await waitFilm(label)
 }
 const propose=async(ids,text,automatic=false)=>{
   if(!automatic){await note.fill(text);await action('suggest')}
   await el('[data-comparison]').waitFor()
   const q=state.proposals.find(p=>p.status==='pending')
   assert.equal(q.scope.feedback,text)
   assert.deepEqual(q.scope.shot_ids,ids)
   assert.equal(state.active,state.boards.find(b=>b.version==='V1').board_id)
   assert.equal(state.boards.length,1)
   assert.deepEqual([...new Set(q.changes.flatMap(c=>c.shot_ids))],['S5'])
   assert.equal(await el('.vl-tile[aria-pressed=true]').getAttribute('data-i'),'4')
   assert.match(await el('[data-comparison]').innerText(),/镜头 05/)
   assert.ok(state.videos.every(f=>f.version==='V1'))
   assert.ok(!state.videos.some(f=>f.sha256===version('V2').film.sha256))
 }
 page.on('dialog',async d=>{dialogs.push(d.message());await d.accept()})
 try{
   await entries()
   assert.equal(state.exactTiming,true)
   assert.equal(state.boards.length+state.videos.length+state.archive.length,0)
   assert.ok(!JSON.stringify(state).includes('V2'))
   assert.equal(await els('.vl-photo').count(),9)
   assert.equal(await els('.vl-photo.picked').count(),7)
   assert.deepEqual(state.preset.creative,version('V1').source_storyboard)
   if(n===1){
     await capture('01-board')
     for(const [i,s] of state.preset.creative.shots.entries()){
       await els('.vl-tile').nth(i).click()
       assert.equal(await el('[data-bind="shot.title"]').inputValue(),s.title)
       assert.equal(Number(await el('[data-num=length]').inputValue())*1000,s.duration_ms)
     }
   }
   assert.doesNotMatch(await el('[data-fc-list-product]').innerText(),/演示|demo/i)
   if(n===5){
     // A second tab opened before an autosave must not overwrite it.
     const other=await context.newPage()
     await other.goto(page.url(),{waitUntil:'domcontentloaded'})
     const peer=s=>other.locator('#fc-content '+s).first()
     await peer('.vl-rail').waitFor({timeout:8500})
     const field=el('[data-bind="shot.title"]')
     const title=await field.inputValue()
     const saved=async value=>{
       const reply=page.waitForResponse(r=>r.url().endsWith('/lab/draft')&&r.ok())
       await field.fill(value)
       await reply
       await check(()=>el('.vl-status').textContent().then(t=>t.includes('已保存')),'autosave')
     }
     await saved(title+' · 暖光')
     await peer('[data-v=save]').click()
     await peer('.vl-toast:not([hidden])').waitFor({timeout:6500})
     assert.match(await peer('.vl-toast').textContent(),/其他窗口/)
     await other.close()
     await page.reload()
     await waitBoard()
     assert.equal(await field.inputValue(),title+' · 暖光')
     await saved(title)
     await click('#primary')
     await action('plan')
     await el('[data-v=submit]').waitFor()
     // Drop the response after the server commits. Reopening must recover that job.
     let sent=0
     await page.route('**/lab/submit',async route=>{
       sent++
       const result=await route.fetch()
       assert.equal(result.status(),200)
       await route.abort('failed')
     })
     await el('[data-v=submit]').evaluate(b=>{b.click();b.click()})
     await el('.vl-toast:not([hidden])').waitFor()
     assert.equal(sent,1)
     await page.reload()
     await waitFilm('V1')
     assert.equal(state.runs.length,1)
     assert.equal(state.videos.length,1)
     assert.equal(state.boards.length,1)
     await notes.fill('')
     await page.reload()
     await waitFilm('V1')
     assert.equal(await notes.inputValue(),'')
     assert.deepEqual(errors,[])
     console.log('PASS 5 concurrent tabs, saved draft, double-click, lost reply, cleared prompt')
     return
   }
   const ids=[[],['S5'],['S2'],[],[]][n]
   const text=['',data.revision.feedback,'小件放入网袋的动作再清楚一点','  整体光线更柔和  ','字幕字重轻一些'][n]
   if(n===4){
     await click('details[data-open=ai] summary')
     await propose(ids,text)
     await capture('11-direct-feedback')
   }else{
     await confirm('V1')
     const blank=async()=>{
       assert.equal(await notes.inputValue(),'')
       assert.equal(await els('.fr-picked').count(),0)
       assert.match(await el('.fr-linked').innerText(),/已选 0/)
       assert.ok(await el('.fr-tag').isHidden())
     }
     await blank()
     assert.ok(!JSON.stringify(state).includes(data.revision.feedback))
     assert.ok(!JSON.stringify(state).includes('V2'))
     if(n===1){
       await el('.fr-review').evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}))
       await capture('03-v1-initial')
       await notes.fill('  ')
       await click('.fr-save')
       assert.equal(calls.includes('feedback'),false)
       await notes.fill('')
       const down=page.waitForEvent('download')
       await click('.fr-tools a[download]')
       assert.equal(hash(readFileSync(await (await down).path())),version('V1').film.sha256)
       await click('.fr-play')
       await check(()=>film.evaluate(v=>!v.paused&&v.currentTime>.2),'playing')
       await click('.fr-play')
       const range=await el('.fr-range').boundingBox()
       await page.mouse.move(range.x+6,range.y+range.height/2)
       await page.mouse.down()
       await page.mouse.move(range.x+range.width*.73,range.y+range.height/2,{steps:6})
       await page.mouse.up()
       assert.ok(await film.evaluate(v=>v.currentTime>13))
       for(const [time,index] of [[13.49,4],[13.50,5],[16.49,5],[16.50,6]]){
         await seek(time)
         assert.equal(await shot(index).getAttribute('aria-current'),'true')
       }
       await inspectCut('V1')
       await seek(15.9)
       await capture('03-v1-review')
       await click('.fr-play')
       await check(()=>film.evaluate(v=>v.currentTime>16.51),'played through shot five')
       await click('.fr-play')
       await blank()
       await seek(5.10)
       await blank()
       await click('.fr-multi')
       await shot(2).click()
       await shot(2).click()
       await blank()
       await shot(5).click()
       await click('.fr-multi')
       await seek(14.82)
       await click('.fr-mark')
       await seek(6.5)
     }
     if(n===2){
       await click('.fr-multi')
       await shot(2).click()
       await click('.fr-multi')
       await seek(5.1)
       await click('.fr-mark')
     }
     await notes.fill(text)
     if(n===3){
       await page.reload()
       await waitFilm('V1')
       assert.equal(await notes.inputValue(),text)
       assert.ok(await el('.fr-tag').isHidden())
     }
     assert.equal(await els('.fr-picked').count(),ids.length)
     await capture('04-feedback-'+n)
     await click('.fr-save')
     await propose(ids,text,true)
     const feedback=state.feedback[0]
     assert.equal(feedback.feedback,text)
     assert.deepEqual(feedback.shot_ids,ids)
     assert.equal(feedback.at_ms,[0,14820,5100,undefined][n])
     assert.equal(feedback.video_id,state.videos[0].id)
     assert.equal(calls.includes('suggest'),false)
     console.log(JSON.stringify({scenario:n,version:state.videos[0].version,selected:ids,at:feedback.at_ms??null,feedback:text}))
     assert.equal(state.proposals[0].feedback_id,feedback.feedback_id)
     assert.equal(state.proposals[0].scope.at_ms,feedback.at_ms)
   }
   console.log('proposal',n,text,ids,'→ S5',state.feedback[0]?.at_ms)
   if(n===1){
     await capture('05-difference')
     await page.reload()
     await el('[data-comparison]').waitFor()
     assert.equal(await el('.vl-tile[aria-pressed=true]').getAttribute('data-i'),'4')
     await action('reject')
     await note.waitFor()
     await el('[data-comparison]').waitFor({state:'detached'})
     assert.equal(await note.inputValue(),text)
     assert.equal(state.boards.length,1)
     assert.deepEqual(state.boards[0].creative,version('V1').source_storyboard)
     await propose(ids,text)
     await action('accept')
     await el('[data-comparison]').waitFor({state:'detached'})
     const [next,first]=state.boards
     assert.equal(next.parent_board_id,first.board_id)
     assert.deepEqual(next.creative,version('V2').source_storyboard)
     assert.equal(state.approved,null)
     assert.equal(state.videos.length,1)
     await page.reload()
     await waitBoard()
     assert.equal(state.boards.length,2)
     await els('.vl-tile').nth(4).click()
     await capture('06-accepted')
     await goStep(6)
     await waitFilm('V1')
     assert.equal(await els('[data-v-select=version] option').count(),1)
     await goStep(5)
     await waitBoard()
     await confirm('V2')
     await inspectCut('V2')
     await seek(16.04)
     await capture('08-v2-review')
     const down=page.waitForEvent('download')
     await click('.fr-tools a[download]')
     assert.equal(hash(readFileSync(await (await down).path())),version('V2').film.sha256)
     assert.equal(state.adopted,null)
     const [two,one]=state.videos
     await film.evaluate(v=>v.play())
     await el('[data-v-select=version]').selectOption(one.id)
     await waitFilm('V1')
     assert.ok(await film.evaluate(v=>v.paused))
     await action('source')
     assert.match(await el('.vl-dialog').innerText(),/抬起一端/)
     await action('close')
     await el('[data-v-select=version]').selectOption(two.id)
     await waitFilm('V2')
     await action('source')
     assert.match(await el('.vl-dialog').innerText(),/转直包身/)
     await action('close')
     assert.equal(state.adopted,null)
     await goStep(7)
     await el('.lc-buyer-frame').waitFor()
     await wait(440)
     assert.equal(await els('[data-film-thumb]:visible').count(),0)
     await goStep(6)
     await waitFilm('V2')
     await action('adopt')
     await el('[data-v=adopt]:disabled').waitFor()
     assert.equal(state.adopted,two.id)
     assert.equal(await page.evaluate(()=>FCHub.snapshot.video),two.src)
     await el('[data-v-select=version]').selectOption(one.id)
     await waitFilm('V1')
     assert.equal(state.adopted,two.id)
     await goStep(7)
     for(const reload of [false,true]){
       if(reload)await page.reload()
       await el('[data-film-thumb]:enabled:visible').waitFor()
       await click('[data-film-thumb]')
       const player=el('.f31-buyer-player video')
       await player.waitFor()
       await check(()=>player.evaluate(v=>v.videoWidth===1280&&v.duration===20),'buyer video')
       assert.equal(await player.getAttribute('src'),two.src)
       await player.evaluate(v=>{
         v.pause()
         v.currentTime=16.04
         v.scrollIntoView({block:'center',behavior:'instant'})
       })
       await check(()=>player.evaluate(v=>!v.seeking&&Math.abs(v.currentTime-16.04)<.003),'adopted video seek')
       await capture('09-adopted')
     }
     await page.goto(origin+'/#flow/research')
     await wait(350)
     await page.goto(origin+'/#studio/12/amazon/5')
     await waitBoard()
     const versions=el('[data-v-select=versions]')
     await versions.selectOption(first.board_id)
     await check(()=>el('.vl-rail').innerText().then(t=>t.includes('抬起一端')),'V1 history')
     await versions.selectOption(next.board_id)
     await check(()=>el('.vl-rail').innerText().then(t=>t.includes('转直包身')),'V2 history')
     assert.equal(state.runs.length,2)
     assert.equal(state.adopted,two.id)
     await goStep(6)
     await waitFilm('V2')
     await el('[data-v-select=version]').selectOption(one.id)
     await waitFilm('V1')
     await action('editSource')
     await waitBoard()
     assert.equal(await versions.inputValue(),first.board_id)
     assert.equal(state.adopted,two.id)
     await goStep(6)
     await el('[data-v-select=version]').selectOption(one.id)
     await waitFilm('V1')
     await action('adopt')
     await el('[data-v=adopt]:disabled').waitFor()
     assert.equal(state.adopted,one.id)
     await goStep(7)
     await click('[data-film-thumb]:enabled:visible')
     await check(()=>el('.f31-buyer-player video').getAttribute('src').then(src=>src===one.src),'restored V1')
     console.log('both masters verified; accepted, reviewed, switched, adopted and restored')
   }
   if(n===2||n===3){
     await action('accept')
     await el('[data-comparison]').waitFor({state:'detached'})
     assert.deepEqual(state.boards[0].creative,version('V2').source_storyboard)
     await confirm('V2')
     await click('.fr-play')
     await check(()=>film.evaluate(v=>!v.paused&&v.currentTime>.2),'V2 playback')
     await click('.fr-play')
     await seek(16.04)
     await capture('08-v2-session-'+n)
     const down=page.waitForEvent('download')
     await click('.fr-tools a[download]')
     assert.equal(hash(readFileSync(await (await down).path())),version('V2').film.sha256)
   }
   if(n===4){
     await page.reload()
     await el('[data-comparison]').waitFor()
     for(const lang of ['zh-Hant','en','zh-Hans']){
       await page.locator('#ui-language').selectOption(lang)
       await wait(480)
       await el('[data-comparison]').waitFor()
       console.log(lang,await el('[data-comparison] h3').innerText())
     }
     await page.setViewportSize({width:390,height:844})
     await el('[data-comparison]').evaluate(el=>el.scrollIntoView({block:'start'}))
     await capture('12-narrow')
     assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
     assert.ok(await el('[data-comparison]').evaluate(el=>el.scrollWidth<=el.clientWidth+1))
   }
   assert.ok(!calls.some(name=>['generate','retry','reconcile'].includes(name)))
   assert.equal(calls.filter(name=>name==='submit').length,n===4?0:2)
   assert.ok(!dialogs.some(msg=>/整秒|费用|计费/.test(msg)))
   assert.deepEqual(errors,[])
   console.log('PASS',n,calls.join(','))
 }catch(e){
   console.error('Failure',n,page.url(),errors,dialogs,calls,(await el('.vl-toast').textContent({timeout:500}).catch(()=>'')))
   await capture('failure-'+n)
   throw e
 }finally{await context.close()}
}
try{
  for(const n of process.argv.slice(3).map(Number).length?process.argv.slice(3).map(Number):[1,2,3,4,5])await scenario(n)
}finally{await browser.close()}
