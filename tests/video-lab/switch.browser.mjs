// Run from the checkout with a local Playwright installation. Only the child
// created here is restarted. The checkout's other services are never signalled.
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url)
const {chromium}=require(process.env.VIDEO_LAB_PLAYWRIGHT||'playwright')
const launch=async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.VIDEO_LAB_CHROMIUM||undefined,args:['--disable-background-networking']})
const c=await b.newContext({viewport:{width:1440,height:960},acceptDownloads:true})
await c.route('**/*',route=>/^https?:\/\/127\.0\.0\.1:/.test(route.request().url())||/^(blob|data):/.test(route.request().url())?route.continue():route.abort())
const page=await c.newPage()
page.on('pageerror',e=>console.log('pageerror:',e.message.slice(0,130)))
page.on('response',r=>{if(r.status()>=400&&r.status()!=416)console.log(r.status(),r.url().slice(0,80))})
page.setDefaultTimeout(8000)
return {page,c,b}}
const {page,b}=await launch()
try{

const cp=require('node:child_process'),fs=require('node:fs'),path=require('node:path')
const assert=require('node:assert/strict')
fs.mkdirSync('.demo-data/tmp',{recursive:true})
const folder=fs.mkdtempSync(path.resolve('.demo-data/tmp/switch-'))
const env={...process.env,FLOW_LISTEN_HOST:'127.0.0.1',DEMO_DB_PATH:folder+'/catalog.sqlite',FLOW_VIDEO_DATA_DIR:folder+'/legacy',FC_VIDEO_LAB_DATA_DIR:folder+'/production',FLOW_PUBLIC_STATIC_DEMO:'1',NG_API_KEY:'',OPENROUTER_API_KEY:'',DEEPSEEK_API_KEY:'',NIGUANG_API_KEY:'',OPENAI_API_KEY:''}
let port='0',child
const start=async (on,editions='0')=>{
 child=cp.spawn(process.execPath,['local.mjs'],{env:{...env,PORT:port,FC_VIDEO_LAB_ENABLED:on,FC_LISTING_EDITIONS_ENABLED:editions},stdio:['ignore','pipe','pipe']})
 const line=await new Promise((resolve,reject)=>{child.stdout.once('data',s=>resolve(String(s).trim()));child.once('exit',n=>reject(Error(String(n))));child.stderr.on('data',s=>console.log(s.toString().slice(0,115)))})
 port=new URL(line).port
 return line
}
const stop=async()=>{if(child&&child.exitCode===null&&child.signalCode===null)await new Promise(r=>{child.once('exit',r);child.kill('SIGTERM')})}
const el=s=>page.locator('#fc-content '+s).first()
const title='.vl [data-bind="shot.title"]'
const h='/#studio/12/amazon/'
const orders=[]
page.on('request',r=>{if(/\/(submit|suggest|generate|retry|reconcile)$/.test(r.url()))orders.push(r.url())})
const visit=async (site,step)=>{await page.goto(site+h+step,{waitUntil:'domcontentloaded'});await page.waitForTimeout(950)}
try{
 const address=await start('1')
 await visit(address,5)
 await el(title).fill('Version before restart')
 await el('[data-vl-save]').click()
 await el('.vl-toast').waitFor()
 await el(title).fill('Draft before restart')
 await page.waitForTimeout(830)
 await visit(address,6)
 await el('[data-v=adopt]').click()
 await page.waitForTimeout(720)
 assert.equal(await el('[data-v=adopt]').isDisabled(),true)
 await stop()
 await page.goto('about:blank')
 await start('0')
 await visit(address,5)
 assert.equal(await page.evaluate(()=>!!window.FCVideoLab),false)
 assert.equal(await page.locator('#fc-content .vl').count(),0)
 console.log('flag=0', (await el('#body').innerText()).slice(0,37))
 await visit(address,6)
 const video=el('.f31-film')
 assert.equal(await video.evaluate(async v=>{await v.play();v.pause();return v.duration}),22.125)
 const download=page.waitForEvent('download')
 await el('#body a[download]').click()
 assert.ok(fs.statSync(await (await download).path()).size>1000000)
 await visit(address,7)
 await el('[data-film-thumb]').click()
 await page.waitForTimeout(420)
 assert.equal(await el('#body video').evaluate(v=>v.duration),22.125)
 await stop()
 await page.goto('about:blank')
 await start('1')
 await visit(address,5)
 assert.equal(await el(title).inputValue(),'Draft before restart')
 console.log('flag=1',await el(title).inputValue(),await el('.vl-status').innerText())
 await visit(address,6)
 assert.ok(await el('[data-v=adopt]').isDisabled())
 console.log('adopted after restart',await el('[data-v=adopt]').innerText())
 assert.deepEqual(orders,[])
 console.log('same port restart 1 -> 0 -> 1 passed. model / order calls = 0')
 // Both public sources use the same owner, store and database throughout.
 for(const enabled of ['1','0','1']){
   await stop()
   await page.goto('about:blank')
   await start('1',enabled)
   await visit(address,5)
   if(enabled==='0'){
     assert.equal(await el(title).inputValue(),'Draft before restart')
     await visit(address,6)
     assert.ok(await el('[data-v=adopt]').isDisabled())
   }else if(!orders.length){
     assert.equal(await page.locator('#fc-content .vl-tile').count(),6)
     page.on('dialog',d=>d.accept())
     await el('#primary').click()
     await el('[data-v=plan]').click()
     await el('[data-v=submit]').click()
     await el('.fr-review video').waitFor()
     await el('[data-v=adopt]').click()
     await el('[data-v=adopt]:disabled').waitFor()
   }else{
     await visit(address,6)
     assert.equal(await el('.fr-review video').evaluate(v=>v.duration),20)
     assert.ok(await el('[data-v=adopt]').isDisabled())
   }
 }
 assert.deepEqual(orders.map(url=>url.split('/').pop()),['submit'])
 console.log('public source restart 1 -> 0 -> 1 restored draft, adoption and single local job')
}finally{await stop()}
}finally{await b.close()}
