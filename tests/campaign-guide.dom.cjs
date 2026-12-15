// Optional native assistant + comparison integration tests. Uses the same
// JSDOM_MODULE setup as campaign-review.dom.cjs, no external services.
const assert=require('node:assert/strict')
const {test}=require('node:test')
const {readFileSync}=require('node:fs')
const {JSDOM}=require(process.env.JSDOM_MODULE||'jsdom')
const wait=(n=0)=>new Promise(resolve=>setTimeout(resolve,n))

async function fixture() {
  const {window:w}=new JSDOM('<div id="content"><main id="flow-host"></main><main id="trial-host"></main></div>',
    {url:'https://demo.invalid/#flow/multi',runScripts:'dangerously',pretendToBeVisual:true})
  const doc=w.document
  const roots=Object.fromEntries(['flow-host','trial-host'].map(id=>[id,doc.getElementById(id).attachShadow({mode:'open'})]))
  const root=roots['flow-host']
  root.innerHTML='<div class="map-card"><div class="map-root"></div></div><button data-action="review">review</button>'
  w.HTMLElement.prototype.scrollIntoView=function(){}
  w.HTMLElement.prototype.getClientRects=function(){
    if (this.getRootNode()===root && doc.querySelector('#campaign-comparison')) return []
    return this.closest('[hidden]') ? [] : [{}]
  }
  w.HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','')}
  w.HTMLDialogElement.prototype.close=function(){this.removeAttribute('open')}
  Object.defineProperty(w.HTMLScriptElement.prototype,'src',{configurable:true,get(){return new URL('studio/'+this.dataset.name,doc.URL).href}})
  function load(file) {
    const script=doc.createElement('script')
    script.dataset.name=file
    script.textContent=readFileSync(require.resolve('../studio/'+file),'utf8')
    doc.head.append(script)
    script.remove()
  }
  const products=['a','b','c','d'].map(id=>({id,name:'Product '+id,sku:'SKU-'+id}))
  const draft={name:'Plan',productIds:['c','b','d','a'],methods:['tt-video','am-ads'],channels:['tiktok','amazon'],
    from:'2026-11-25',to:'2026-12-01',budget:150,goal:'sales',productDetails:{}}
  const before=structuredClone(draft)
  const flow={draft:()=>draft,products:()=>products,image:()=>'',listingMethods:()=>[
    {id:'am-ads',channel:'amazon',name:'广告投放'},{id:'tt-video',channel:'tiktok',name:'视频生产'}]}
  w.Integration={roots,route:'work',engine:'flow',bridge:{b:flow,a:{current:()=>({market:'US'}),state:()=>({})}},
    db:()=>({context:{}}),catalog:()=>products.map(p=>({id:p.id,flowId:p.id})),current:()=>products[0]}
  w.UII18n={productName:(_,name)=>name,translate:s=>s,toS:s=>s}
  w.FCStoreListings={text:s=>s,currentStore:()=>'',scopeKey:()=>'US',onPlatforms:()=>[]}
  w.FCCardImage=x=>x
  w.ProductUI={esc:v=>String(v??'')}
  const actions=[]
  w.FCTree={openFromMulti:(...args)=>{actions.push(args);return true}}
  root.querySelector('[data-action=review]').onclick=()=>actions.push('review')
  w.FlowGuide={trialSteps:()=>({}),monitorSteps:()=>[],marketResearch:()=>({}),spotlight:()=>({focus:()=>true,clear(){}})}
  for(const file of ['campaign-schedule.js','campaign-materials.js','campaign-screen.js','promotion-gallery.js','campaign-review.js',
    'guided/icons.js','guided/commands.js','guided/more-steps.js']) load(file)
  w.FCCampaignReview.mount(root)
  await wait()
  load('guided/dock.js')
  const guide=doc.querySelector('#flow-guide').shadowRoot
  const g=s=>guide.querySelector(s)
  g('#launch').click()
  await wait(170)
  async function say(text){
    g('#answer').value=text
    g('#answer').form.requestSubmit()
    await wait()
  }
  return {w,q:s=>doc.querySelector(s),g,say,actions,unchanged:()=>assert.deepEqual(draft,before)}
}

test('助手联动多商品真实配置入口，按款切换设备、进入编辑、保护未应用内容',async t=>{
  const {w,q,g,say,actions,unchanged}=await fixture()
  t.after(()=>w.close())
  assert.match(g('#content').textContent,/已选 4 款商品/)
  g('[data-campaign-prompt="打开联合预览"]').click()
  assert.equal(g('#answer').value,'打开联合预览')
  assert.equal(q('#campaign-comparison'),null)
  await say('打开联合预览')
  assert.ok(q('#campaign-comparison'))
  assert.match(g('#steps').textContent,/联合预览/)
  await say('查看第四款')
  assert.match(g('#feedback').textContent,/第4款 · SKU-a/)
  assert.equal(w.document.activeElement.dataset.productIndex,'3')
  await say('查看第4款Amazon广告手机预览')
  assert.equal(q('#campaign-comparison').dataset.device,'mobile')
  await say('切换到原素材')
  assert.equal(q('#campaign-comparison').dataset.device,'original')
  await say('方案明细')
  assert.equal(q('#campaign-comparison').dataset.view,'plan')
  await say('切到电脑')
  assert.equal(q('#campaign-comparison').dataset.device,'desktop')
  await say('改第4款文案')
  const form=q('.cs-edit')
  assert.equal(form.closest('article').querySelector('h3').textContent,'Product a')
  form.elements.namedItem('copy').value='Not yet applied'
  await say('查看全部商品')
  assert.match(g('#feedback').textContent,/取消/)
  assert.equal(form.elements.namedItem('copy').value,'Not yet applied')
  form.querySelector('[data-cancel]').click()
  await say('配置第4款')
  assert.deepEqual(actions,[['a','Amazon','ads']])
  await say('编辑第3款商品资讯')
  assert.equal(q('#campaign-info .cr-focus h3').textContent,'Product d')
  q('#campaign-info [data-cw=cancel]').click()
  await say('打开预算与排期')
  assert.ok(q('.cr-schedule'))
  await say('打开选品研究')
  assert.match(g('#feedback').textContent,/取消/)
  q('[data-schedule-cancel]').click()
  await say('返回多商品配置')
  assert.equal(q('#campaign-comparison'),null)
  unchanged()
})

test('配置页明确指定推广方式可直达，未勾选、问句、否定和超出组合的指令不改变页面',async t=>{
  const {w,q,g,say,actions,unchanged}=await fixture()
  t.after(()=>w.close())
  for (const phrase of ['不要切到手机','查看第4款吗？','查看第5款','查看TikTok图文','保存草稿并投放','编辑Amazon广告']) {
    await say(phrase)
    assert.equal(q('#campaign-comparison'),null)
    assert.ok(g('#feedback').textContent,phrase)
  }
  await say('查看 Amazon 广告')
  assert.equal(q('[data-method-key="am-ads"]').getAttribute('aria-pressed'),'true')
  await say('查看全部商品')
  assert.equal(q('[data-method-key=""]').getAttribute('aria-pressed'),'true')
  assert.deepEqual(actions,[])
  unchanged()
})
