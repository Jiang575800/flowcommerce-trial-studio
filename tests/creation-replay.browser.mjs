// Offline: all creation requests are fulfilled by a local fixture worker.
// No real service credentials, vendor connection, historic DB or public URL.
import {strict as assert} from 'node:assert'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createService} from '../server/creation/service.mjs'
import {sha} from '../server/creation/domain.mjs'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core')
const url=new URL(process.argv[2]||'http://127.0.0.1:43220/')
assert.ok(['localhost','127.0.0.1'].includes(url.hostname))
const replay=process.env.FC_REPLAY_DIR
const output=process.env.ACCEPTANCE_DIR
const data=await mkdtemp(join(tmpdir(),'fc-replay-'))
const changes=replay?JSON.parse(await readFile(join(replay,'copy.json'),'utf8')).diff.map(({before,...v})=>v):
  [{op:'set',block_id:'B2',field:'text',value:'Keep your wash kit in reach.',reason:'更清楚',fact_ids:['name']}]
let release,count=0
const hold=new Promise(resolve=>{release=resolve})
const app=createService({FC_CREATION_DIR:data,FC_CREATION_BUDGET_CNY:'1'},{api:{
  account:async()=>({allowed:['text'],available:1000000}),
  submit:async o=>{
    assert.equal(o.kind,'text');assert.deepEqual(o.ids,['B2'])
    count++
    await hold
    return {upstream:'offline',output:{status:'patch',changes}}
  }
}})
const browser=await chromium.launch({channel:'chrome',headless:true})
const c=await browser.newContext({viewport:{width:1360,height:950}})
const errors=[]
await c.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url())
  if(['blob:','data:'].includes(u.protocol))return route.continue()
  if(u.origin!==url.origin)return route.abort()
  if(!u.pathname.startsWith('/api/creation/v1/')){
    if(req.method()==='POST'&&/\/submit$|\/api\/model$/.test(u.pathname))return route.abort()
    return route.continue()
  }
  const response=await app.handle(new Request(u,{method:req.method(),headers:await req.allHeaders(),body:req.postDataBuffer()||undefined}))
  if(response.status>=400)errors.push([u.pathname.split('/').at(-1),response.status])
  await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())})
})
let p
const open=async route=>{
  p=await c.newPage()
  p.setDefaultTimeout(14000)
  p.on('pageerror',e=>errors.push(e.name))
  await p.goto(new URL(route,url).href)
}
const el=k=>p.locator('#fc-content .fc-paper:visible '+k).first()
const hit=async (a,id)=>{await el('[data-fc-action="'+a+'"]'+(id?'[data-key="'+id+'"]':'')).click();await p.waitForTimeout(250)}
const photo=async k=>{if(output)await p.screenshot({path:join(output,k+'.png')})}
try{
  await open('#studio/12/amazon/5')
  await p.locator('#fc-content [data-step="2"]').first().click();await el('[data-fc-block=B2]').waitFor()
  const text=()=>el('[data-fc-block=B2] p').innerText()
  const original=await text()
  await hit('one','B2')
  await el('textarea[name=instruction]').fill('只改第二条卖点，强调取用方便。')
  await hit('plan')
  const plan=await el('[data-fc-ask]').innerText()
  assert.match(plan,/预计总时长/);assert.doesNotMatch(plan,/拟光|ngrok|DeepSeek|元|微元|组号/i)
  await photo('plan')
  await hit('submit')
  const progress=await el('[data-fc-status]').innerText()
  assert.match(progress,/预计共.*已用/)
  assert.doesNotMatch(progress,/模型|订单|费用|生成组/)
  await photo('progress')
  await p.goto(new URL('#studio/22/amazon/5',url).href)
  await p.waitForFunction(()=>window.FCHub?.creationSource()?.p?.n===22)
  await p.close()
  release()
  for(let n=0;n<40&&app.db.list('job')[0]?.state!=='done';n++)await new Promise(r=>setTimeout(r,250))
  assert.equal(app.db.list('job')[0].state,'done')
  await open('#studio/12/amazon/5')
  await p.locator('#fc-content [data-step="2"]').first().click();await el('[data-fc-block=B2]').waitFor()
  assert.equal(await text(),original)
  if(!await el('[data-fc-action=accept]').count())await hit('proposal')
  await el('[data-fc-action=accept]').waitFor()
  await photo('review')
  await hit('accept')
  await hit('adopt')
  assert.equal(await text(),changes[0].value)
  await hit('edit','B2')
  await el('textarea[name=text]').fill('A newer draft')
  await hit('save','B2')
  await p.locator('#fc-content [data-step="7"]').first().click()
  assert.equal(await el('[data-key="copy/B2"]').innerText(),changes[0].value)
  assert.equal(await el('[data-fc-block=keywords]').count(),0)
  await photo('adopted')
  assert.equal(count,1)
  console.log('PASS local replay, switch, close, resume, review, adoption, buyer preview, fixture orders',count)
  if(replay){
    for(const [name,tag,mime] of [['image.jpg','img','image/jpeg'],['video-e.mp4','video','video/mp4']]){
      const file=await readFile(join(replay,name))
      await p.route(url.origin+'/offline/'+name,route=>route.fulfill({contentType:mime,body:file}))
      const stats=await p.evaluate(async({name,tag})=>{
        const node=document.createElement(tag)
        node.src='/offline/'+name
        node.style='position:fixed;inset:0;margin:auto;width:78%;height:auto;z-index:99999;background:#fff'
        document.body.append(node)
        if(tag==='img')await node.decode()
        else{node.muted=true;await node.play();await new Promise(resolve=>setTimeout(resolve,1860));node.pause()}
        return [node.naturalWidth||node.videoWidth,node.naturalHeight||node.videoHeight,node.currentTime||0]
      },{name,tag})
      assert.ok(stats[0]>1000&&stats[1]>600&&(!tag.startsWith('v')||stats[2]>0))
      await photo('offline-'+tag)
      console.log('PASS local decode',tag,stats,sha(file))
    }
  }
  assert.deepEqual(errors,[])
}finally{release();await browser.close();await app.close();await rm(data,{recursive:true,force:true})}
