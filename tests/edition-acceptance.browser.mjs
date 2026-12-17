// Use only with a disposable local server. No outbound access or order endpoints.
import {strict as assert} from 'node:assert'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import sharp from 'sharp'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core')
const url=new URL(process.argv[2])
assert.equal(url.hostname,'127.0.0.1')
const out=process.env.RESULTS
for(const dir of ['screens','downloads'])await mkdir(join(out,dir),{recursive:true})
const browser=await chromium.launch({channel:'chrome',headless:true})
const c=await browser.newContext({viewport:{width:1440,height:960},permissions:['clipboard-read','clipboard-write']})
const errors=[]
await c.route('**/*',r=>{
  const u=new URL(r.request().url())
  if(['blob:','data:'].includes(u.protocol))return r.continue()
  if(u.origin!==url.origin)return r.abort()
  if(/\/jobs$|\/submit$|\/api\/model$/.test(u.pathname)){errors.push('order attempted');return r.abort()}
  return r.continue()
})
const p=await c.newPage()
p.setDefaultTimeout(12000)
p.on('pageerror',e=>errors.push(e.message.slice(0,140)))
p.on('response',r=>{if(r.status()>=400&&r.url().includes('/creation/'))console.log('HTTP',r.status(),r.url().split('/').pop())})
const root=p.locator('#fc-content .fc-paper:visible').first(),el=k=>root.locator(k).first()
const wait=(ms=260)=>p.waitForTimeout(ms)
const ready=async(section,n)=>{await root.waitFor();await root.evaluate(async v=>v.state.ready)
  await p.waitForFunction(([section,n])=>window.FCHub?.creationSource()?.p.n===n,[section,n])
  const data=await root.evaluate(v=>[v.state.section,v.state.source.p.n,v.innerText.slice(0,50)])
  assert.deepEqual(data.slice(0,2),[section,n],data.join(' '))}
async function open(n,platform,stage,section){
  await p.goto('about:blank')
  await p.goto(new URL('#studio/'+n+'/'+platform+'/5',url).href)
  await ready('story',n)
  if(stage!==5){
    await p.evaluate(args=>FCHub.open(...args),[n,platform,stage])
    await wait(480);await ready(section,n)
  }
}
const action=(a,k)=>'[data-fc-action="'+a+'"]'+(k?'[data-key="'+k+'"]':'')
const hit=async(a,k)=>{
  if(a==='jump'&&!await el(action(a,k)).count()){
    const index=['vision','','copy','gallery','rich','story','film','preview'].indexOf(k)
    await p.locator('#fc-content [data-step="'+(index===-1?k:index)+'"]').first().click()
    await wait(270);await state(async v=>v.state.ready)
    return
  }
  await el(action(a,k)).click();await wait();if(await el('[data-fc-error]:visible').count())throw Error(await el('[data-fc-error]').innerText())}
const input=k=>el('[name="'+k+'"]')
const snap=async (name,what)=>{
  if(what)await el(what).evaluate(e=>e.scrollIntoView({block:'center'}))
  await wait(470)
  await p.screenshot({path:join(out,'screens',name+'.png'),animations:'disabled'})
  console.log(name)
}
const download=async(a,name,k)=>{
  const result=p.waitForEvent('download')
  await hit(a,k)
  const file=join(out,'downloads',name)
  await (await result).saveAs(file)
  return readFile(file)
}
const buttons=()=>root.evaluate(v=>[...v.querySelectorAll('[data-fc-action]')].map(e=>e.dataset.fcAction))
const state=fn=>root.evaluate(fn)
const order=()=>state(v=>v.state.current.id)
const upload=async id=>{
  const img=await sharp({create:{width:560,height:450,channels:3,background:'#728596'}}).png().toBuffer()
  const pending=p.waitForEvent('filechooser'),prior=await order()
  await hit('replaceImage',id)
  await (await pending).setFiles({name:'fixture.png',mimeType:'image/png',buffer:img})
  for(let i=0;i<30&&await order()===prior;i++)await wait(120)
  assert.notEqual(await order(),prior)
}
const buyer=async()=>{await hit('jump','preview');await el('.fc-buyer').waitFor()}
async function listing(){
  await open(12,'amazon',5,'story')
  const ops=await buttons()
  for(const key of ['source','ask','copy','edit','one','regen','lock','up','down','insert','remove','history','export','adopt','confirm'])assert.ok(ops.includes(key),key)
  console.log('story controls', [...new Set(ops)])
  assert.equal(await root.locator('.fc-cues time').count(),5)
  assert.match(await el('.fc-cues').innerText(),/0.3s – 4s/)
  await hit('shot','S5')
  assert.equal(await root.locator('.fc-cues time').count(),4)
  await el('.fc-board video').evaluate(v=>v.readyState>=2||new Promise((resolve,reject)=>{
    v.onloadeddata=()=>resolve(true);v.onerror=()=>reject(Error('film source'))
  }))
  await snap('story','[data-fc-block=S5]')
  await p.setViewportSize({width:680,height:960})
  await hit('shot','S2');await hit('edit','S2');await snap('narrow','[data-fc-editor]');await hit('cancel')
  await p.setViewportSize({width:1440,height:960})
  await hit('jump','film');await hit('example')
  assert.equal(await root.locator('.fc-grid video').count(),2)
  await snap('film','.fc-grid video')
  const first=await state(v=>v.state.editions.find(x=>x.label==='V1').id)
  const second=await state(v=>v.state.editions.find(x=>x.label==='V2').id)
  await hit('view',first);await hit('feedback')
  assert.equal(await root.locator('[name=shots]:checked').count(),0)
  assert.equal(await input('instruction').inputValue(),'')
  await el('[name=shots][value=S5]').check()
  await input('instruction').fill('只改第五镜提起的动作')
  await snap('feedback','[data-fc-ask]')
  await hit('cancel');await hit('jump','film');await hit('view',second);await hit('adopt')
  await hit('jump','story');await hit('shot','S5')
  assert.equal(await root.locator('.fc-cues time').count(),7)
  await snap('story-v2','[data-fc-block=S5]')
  await buyer();await el('.fc-panels img').waitFor();await snap('buyer-original','.fc-cover')
  await hit('jump','gallery');await hit('edit','G1')
  await input('prompt').fill('White studio backdrop.');await hit('save','G1')
  await upload('G1');await hit('lock','G1')
  assert.equal(await el(action('retouch','G1')).count(),0)
  await hit('lock','G1');await hit('insert','G1')
  const added=await state(v=>v.state.current.blocks.find(b=>b.kind==='gallery'&&b.id.startsWith('extra-')).id)
  await hit('down',added);await hit('up',added);await hit('remove',added)
  await hit('batch');await el('[name=batch][value=G2]').check();await hit('images')
  assert.equal(await input('instruction').getAttribute('required'),null)
  await hit('cancel');await hit('batch')
  const photo=await download('download','manual.jpg','G1')
  assert.equal((await sharp(photo).metadata()).width,560)
  await snap('gallery','[data-fc-block=G2]')
  await hit('jump','rich')
  const firstPanel=el('.fc-panels img')
  await firstPanel.waitFor()
  assert.equal(await root.locator('.fc-panels img').count(),3)
  await snap('aplus-first','.fc-panels figure')
  await hit('edit','A1');await input('headline').fill('A place for your essentials');await hit('save','A1')
  await upload('A2')
  await el('.fc-style summary').click()
  for(const [layout,tone] of [['left','white'],['columns','dark'],['right','light'],['auto','dark']]){
    await el('[data-style=layout]').selectOption(layout)
    await el('[data-style=tone]').selectOption(tone)
    await el('[data-style=font]').selectOption('serif')
    await el('[data-style=custom]').check()
    await state(async v=>v.state.panelCache.result.then(x=>x.length))
    await wait(80)
    if(tone==='white'){
      const pixels=await sharp(Buffer.from((await firstPanel.getAttribute('src')).split(',')[1],'base64')).extract({left:1490,top:1,width:1,height:1}).raw().toBuffer()
      assert.deepEqual([...pixels].slice(0,3),[255,255,255])
    }
  }
  await hit('saveStyle');await firstPanel.waitFor();await hit('adopt')
  await firstPanel.waitFor()
  const bytes=await download('panel','panel-1.png','0')
  const panels=async()=>{
    await firstPanel.waitFor()
    return root.locator('.fc-panels img').evaluateAll(all=>all.map(im=>im.src.split(',')[1]))
  }
  const expected=await panels()
  assert.equal(expected.length,3)
  assert.ok(bytes.equals(Buffer.from(expected[0],'base64')))
  const match=async()=>{
    const digest=x=>createHash('sha256').update(Buffer.from(x,'base64')).digest('hex')
    const actual=(await panels()).map(digest)
    assert.deepEqual(actual,expected.map(digest))
    console.log('All panel digests',actual)
  }
  await match();console.log('panel PNG SHA256',createHash('sha256').update(bytes).digest('hex'))
  await snap('aplus-style','.fc-panels figure')
  const html=await download('export','aplus.html')
  assert.ok(expected.every(x=>html.includes(x)))
  await hit('jump','copy')
  assert.equal(await el('[data-fc-block=highlight]').count(),0)
  await hit('one','B3');await input('instruction').fill('   ');await hit('plan')
  assert.match(await el('[data-fc-required]').innerText(),/填写/)
  await hit('cancel')
  await hit('edit','B3');await input('text').fill('Keep toiletries organized.');await hit('save','B3');await hit('adopt')
  await hit('edit','B3');await input('text').fill('A later draft.');await hit('save','B3')
  await buyer();await match()
  assert.equal(await el('[data-key="copy/B3"]').innerText(),'Keep toiletries organized.')
  assert.equal(await el('[data-fc-action=history]').count(),0)
  assert.match(await el('video').getAttribute('src'),/masters\/V2/)
  await hit('mobile');await hit('desktop');await hit('fullscreen');await p.evaluate(()=>document.exitFullscreen())
  const bundle=await download('export','buyer.html')
  assert.ok(expected.every(x=>bundle.includes(x))&&bundle.includes('Keep toiletries organized.')&&!bundle.includes('A later draft.'))
  await snap('buyer','.fc-cover')
  await hit('origin','copy/B3')
  assert.equal(await el('[data-fc-block=B3] p').innerText(),'Keep toiletries organized.')
  await hit('view',await state(v=>v.state.head.id));await hit('adopt');await buyer()
  assert.equal(await el('[data-key="copy/B3"]').innerText(),'A later draft.')
  await hit('jump','home')
  await ready('home',12)
  console.log('PASS review, gallery, panels, adoption, actual files and buyer')
}
try{
  if(!process.env.ONLY||process.env.ONLY==='listing')await listing()
  if(!process.env.ONLY||process.env.ONLY==='campaign')await campaign()
  if(process.env.ONLY==='matrix')await matrix()
  assert.deepEqual(errors,[])
}finally{console.log('errors',errors.slice(0,3));await browser.close()}

async function campaign(){
  const choose=async id=>{
    const before=await order()
    await el('[name=creatorPick][value="'+id+'"]').click()
    for(let i=0;i<35&&before===await order();i++)await wait(100)
    assert.notEqual(await order(),before)
  }
  const editPerson=async(id,values)=>{
    await hit('edit',id)
    for(const [k,v] of Object.entries(values))await input('personal-'+k).fill(String(v))
    await hit('save',id)
  }
  const has=async(selector,...needles)=>{
    const value=await el(selector).innerText()
    for(const needle of needles)assert.ok(value.includes(needle),needle+' missing from '+value.slice(0,300))
  }
  await open(22,'tiktok','home','home')
  const initial=await order();console.log('numbers',await state(v=>[v.state.current.budget,v.state.source.price,v.state.source.p.price]))
  await has('[data-fc-block=strategy-budget]','$29.00','$203.00')
  await hit('budget')
  await input('daily').fill('50')
  await hit('saveBudget')
  await has('[data-fc-block=strategy-budget]','$50.00','$350.00')
  await has('.fc-budget','$350.00','$1435.00')
  await snap('fc22-budget','[data-fc-block=strategy-budget]')
  const changed=await order()
  await hit('adopt')
  const report=(await download('report','FC22-TikTok.html')).toString()
  assert.ok(report.includes('$350.00')&&report.includes('$50.00')&&report.includes('$1435.00'))
  assert.doesNotMatch(report,/\$29\.00|\$203\.00|\$832\.30/)
  await hit('history');await hit('view',initial)
  await has('[data-fc-block=strategy-budget]','$29.00','$203.00')
  await hit('view',changed);await hit('jump','creators')
  await hit('selectCreators','none');await choose('C1');await choose('C2')
  await editPerson('C1',{samples:1,fee:0,rateBp:12})
  await editPerson('C2',{samples:2,fee:55,rateBp:10,dueDate:'2027-02-19'})
  await has('.fc-budget','$108.10','$3.60','$3.00','2027-02-19')
  await snap('two-person','.fc-budget')
  await choose('C2');await has('.fc-budget','$17.70');await choose('C2')
  await has('.fc-budget','$108.10','2027-02-19')
  await has('[data-fc-block=C2]','2027-02-19')
  await download('export','FC22-creators.html')
  console.log('PASS FC22 29/203 to 50/350, target 1435, adoption, history, report, two accounts 108.10 and 17.70')
  await open(12,'amazon','creators','creators')
  assert.equal(await root.locator('[name=creatorPick]').count(),5)
  await hit('selectCreators','all')
  assert.equal(await root.locator('[name=creatorPick]:checked').count(),5)
  await hit('selectCreators','none');assert.equal(await root.locator('[name=creatorPick]:checked').count(),0)
  await choose('C1')
  await editPerson('C1',{samples:3,fee:100})
  await has('.fc-budget','$127.75')
  const text=await root.innerText()
  assert.ok(text.includes('$100.00')&&text.includes('3 complimentary samples'))
  assert.ok(text.includes('已选方向合计 3 件'))
  await snap('fc12-economics','[name=creatorPick]')
  const page=(await download('export','FC12-Amazon.html')).toString()
  assert.ok(page.includes('$127.75')&&page.includes('$100.00')&&page.includes('3 complimentary samples'))
  assert.doesNotMatch(page,/\$45\.00|已选方向合计 1 件/)
  for(const name of ['@offline-one','@offline-two']){
    await el('.fc-pick summary').click();await input('handle').fill(name);await input('fit').fill('同方向独立验收')
    await hit('addCreator')
    assert.equal(await el('[name=creatorPick][value=C1]').isChecked(),false)
  }
  await hit('selectCreators','all')
  assert.equal(await root.locator('[name=creatorPick]:checked').count(),7)
  const people=await state(v=>v.state.current.blocks.filter(b=>b.id.startsWith('person-')).map(b=>b.id))
  await editPerson(people[0],{samples:1,rateBp:6,dueDate:'2027-02-18'})
  await editPerson(people[1],{samples:2,rateBp:8,dueDate:'2027-02-17'})
  for(const [i,id] of people.entries())for(const key of ['invite','brief','renew']){
    await hit('clip',id+'.'+key)
    const value=await p.evaluate(()=>navigator.clipboard.readText())
    const expected=await root.evaluate((el,[k,field])=>el.state.current.blocks.find(b=>b.id===k).fields[field],[id,key])
    assert.ok(value.length>10&&value===expected)
    assert.doesNotMatch(value,/a Amazon/)
    if(i===0&&key==='invite')await snap('invite',action('clip',id+'.'+key))
  }
  await snap('seven','.fc-choices')
  console.log('PASS FC12 five and seven creators, 3 x 9.25 + 100, exact invitation downloads and 6 clipboard checks')
}

async function matrix(){
  const matrix=[]
  const first=Number(process.env.FIRST||1),last=Number(process.env.LAST||26)
  await mkdir(join(out,'campaigns'),{recursive:true})
  for(let n=first;n<=last;n++)for(const platform of ['amazon','tiktok']){
    const key=String(n).padStart(2,'0')+'-'+platform
    try{
      await open(n,platform,5,'story')
      const info=await state(async node=>{
        const s=node.state,e=s.current,group=k=>e.blocks.filter(b=>b.section===k)
        const proof=(await fetch('/static-demo/evidence.json').then(r=>r.json())).products[s.source.p.n]
        const items=[]
        for(const b of group('rich')){
          const url=await FCCreation.layout(s,b,e)
          if(!url){items.push([b.id,0,0]);continue}
          const img=new Image();img.src=url;await img.decode()
          items.push([b.id,img.naturalWidth,img.naturalHeight])
        }
        const film=FCCreation.file(s,group('film')[0],e)
        const filmStatus=film?(await fetch(film,{method:'HEAD'})).status:0
        return {product:s.key.product,n:s.source.p.n,platform:s.key.platform,
          factors:proof?.factors?.length||Object.keys(proof?.factors||{}).length,feedback:proof?.buyerFeedback?.length,reason:!!proof?.reason,
          title:!!group('copy').find(x=>x.id==='title')?.fields.text,points:group('copy').filter(x=>/^B\d+$/.test(x.id)&&x.fields.text).length,
          summary:group('copy').filter(b=>b.id==='highlight').length,photos:group('gallery').filter(b=>FCCreation.file(s,b)).length,
          rich:items,filmStatus,shots:group('story').length,posts:group('calendar').filter(b=>b.kind==='post'&&b.fields.body).length,
          strategy:group('home').length,reports:group('reports').length,ads:group('ads').length}
      })
      assert.equal(info.n,n);assert.equal(info.platform,platform)
      const r=await state(async node=>{
        const s=node.state,act=(a,k='')=>FCCreationActions.act(s,a,k),get=id=>s.current.blocks.find(b=>b.id===id)
        const start=s.current.id,before=get('strategy-budget').fields.body
        s.section='home'
        await act('budget')
        const field=name=>node.querySelector('[name="'+name+'"]')
        const daily=s.current.budget.daily===5000?51:50
        field('daily').value=daily;field('days').value=7
        const fixtureCost=s.current.budget.cost==null
        if(fixtureCost)field('cost').value='12.50'
        await act('saveBudget');await act('adopt')
        const adopted=s.adopted.home
        const next=get('strategy-budget').fields.body
        const present=node.innerText.includes('$'+daily+'.00')&&node.innerText.includes('$'+daily*7+'.00')
        await act('jump','creators');await act('selectCreators','all')
        const total=()=>FCBook.ledger(s.source,s.current)
        const count=total().committed.count
        const checkbox=field('creatorPick')
        if(checkbox){checkbox.checked=false;await act('selectCreators','pick')}
        const minus=total().committed.count
        await act('selectCreators','all')
        await act('edit','C1')
        field('personal-fee').value=100;field('personal-samples').value=3
        field('personal-dueDate').value='2027-02-14'
        await act('save','C1')
        const l=total(),person=l.people[0],id=s.current.id
        const invite=get('C1').fields.invite
        const fixed=person.fixed,accounted=fixed===10000+3*s.current.budget.cost
        const enabled=l.people.filter(x=>x.chosen).length
        const m=await FCCreation.send(s,'editions/'+start)
        const historical=FCBook.project(s.source,m).blocks.find(b=>b.id==='strategy-budget').fields.body===before
        return {fixtureCost,before,next,daily,present,adopted,id,count,minus,enabled,fixed,accounted,historical,invite,creatorCount:l.people.length,
          adoptedIntact:s.adopted.home===adopted&&adopted!==id&&adopted!==start,early:node.innerText.includes('2027-02-14')}
      })
      const raw=await download('report','../campaigns/'+key+'.html')
      const contains=await p.evaluate(({markup,invite,next})=>{
        const text=new DOMParser().parseFromString(markup,'text/html').body.textContent
        return {invitation:text.includes(invite.split('\n')[0])&&text.includes('2027-02-14'),body:text.includes(next),length:text.length}
      },{markup:raw.toString(),invite:r.invite,next:r.next})
      delete r.invite
      const result={...info,...r,...contains,sha256:createHash('sha256').update(raw).digest('hex')}
      matrix.push(result)
      console.log(key,JSON.stringify([info.product,info.points,info.photos,info.rich.length,info.shots,info.filmStatus,info.posts,r.count,r.minus,r.fixed,r.historical,r.present,contains.invitation,contains.body]))
    }catch(error){
      matrix.push({n,platform,error:error.message.slice(0,170)})
      console.log('FAIL',key,error.message.slice(0,170))
      if(matrix.filter(x=>x.error).length>=3)throw error
    }finally{await writeFile(join(out,'matrix-'+first+'.json'),JSON.stringify(matrix,null,2))}
  }
  assert.ok(matrix.every(x=>!x.error&&x.accounted&&x.present&&x.historical&&x.adoptedIntact&&x.invitation&&x.body&&x.count===5&&x.minus===4&&x.early&&x.filmStatus===200&&x.enabled===5))
}
