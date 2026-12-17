(async () => {
'use strict'
const {icon,monitor,trialSteps,monitorSteps,moreSteps,spotlight,command,selectGuideSample,destination,listRequested,template,reviewStep,marketResearch,campaignRequest,campaignContext,campaignNavigate}=window.FlowGuide
if(document.readyState!=='complete')await new Promise(resolve=>window.addEventListener('load',resolve,{once:true}))
const host=document.createElement('div')
host.id='flow-guide'
const ui=host.attachShadow({mode:'open'})
ui.innerHTML=`<link rel="stylesheet" href="studio/guided/dock.css"><div class="dock folded"><div id="stage">
<div id="target" aria-hidden="true" hidden></div><div id="bubble" aria-hidden="true" hidden></div>
<button id="launch" hidden><span data-icon="spark"></span><span data-launch-label>操作助手</span></button></div>
<aside id="panel" aria-label="操作助手">
<header>
<div id="brand"><span class="mark" data-icon="spark"></span><h1>操作助手</h1></div>
<div class="row"><button class="square" id="history" aria-label="操作记录" title="操作记录" data-icon="history"></button><button class="square" id="collapse" aria-label="收起助手" title="收起助手" data-icon="close"></button></div>
</header>
<div class="toolbar">
<button id="flows" title="切换流程" aria-label="切换流程"></button>
<div id="modes"><button data-mode="auto" aria-pressed="true">填写</button><button data-mode="teach" aria-pressed="false">指引</button></div>
</div>
<div id="steps"></div>
<div id="content"></div>
<div id="feedback" role="status"></div>
<div id="foot"></div>
<section id="sheet" hidden><div class="sheetTop"><h2></h2><button class="square" data-action="dismiss" aria-label="关闭列表" data-icon="close"></button></div><div id="items"></div></section>
</aside>
</div>`
const $=s=>ui.querySelector(s)
const frame=$('#stage')
const menuLaunch=document.createElement('button')
menuLaunch.type='button'
menuLaunch.className='guide-menu-entry'
menuLaunch.dataset.noI18n=''
function localizeLauncher(){
  const label=window.OperationsUI?.L('操作助手','Workflow guide') || '操作助手'
  menuLaunch.textContent=label
  $('#launch').setAttribute('aria-label',label)
  $('#launch').title=label
  $('[data-launch-label]').textContent=label
  $('#brand h1').textContent=label
  $('#panel').setAttribute('aria-label',label)
}
document.addEventListener('ui-language-change',localizeLauncher)
localizeLauncher()

const panel=$('#panel'),history=[],undoStack=[]
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const same=(a,b)=>String(a)===String(b)
const short=(s,n=22)=>String(s).length>n?String(s).slice(0,n)+'…':String(s)
const groups=[['商品管理','research','cost'],['商品中心','catalog','fc-listing'],['投流工作台','work','fc-promotion','fc-materials','creators','creative','plans','sources'],['数据洞察','monitor','service','data'],['店铺管理','stores','warehouse','risks']]
const routeNames={cost:'货源与成本',monitor:'销量与流量监控',research:'选品研究'}
const pointers={},checked={},drafts=new Map()
let market,results,selected,retryResearch,reviewing=false,committing=false
const draftKey=()=>[route,key,app.engine,app.current()?.id,mode,app.bridge.a.current().market,app.bridge.a.current().platform,
  win.FCStoreListings?.scopeKey(),win.FCHub?.active].join('|')
const lastContext={}
let app,win,doc,spot,routes,route='',key='',mode='auto',busy=false,opening=false,seq=0,receipt=null,status='',seen,scrollTimer,followTimer
const all=()=>routes[route]?.steps||[]
const campaign=()=>route==='work' && app.engine==='flow' ? campaignContext(win) : null
function stepStamp(list) {
  const ctx=campaign()
  const stamp=list.map(s=>s.key).join('|')
  return ctx ? JSON.stringify([stamp,ctx.products.map(p=>p.id),ctx.methods.map(m=>m.id),ctx.current,ctx.page?.dataset.device,!!ctx.editing]) : stamp
}
const steps=()=>all().filter(q=>!q.visible||q.visible())
const question=()=>all().find(q=>q.key===key)
const canFill=q=>!!q && !q.manual && !!q.write && (!q.canWrite || q.canWrite())
const getOpt=q=>q?.options||[]
const safeRead=q=>{try{return q?.read?.()}catch{return undefined}}
const money=v=>v==null?"暂无报价":'¥'+Number(v).toLocaleString('zh-CN',{maximumFractionDigits:2})
function show(q,v){
  const choice=getOpt(q).find(o=>same(o.value,v))
  if(choice)return String(choice.label)
  if(q.key==='budget'&&v===0)return '不限'
  if(v==null||v==='')return '未填写'
  return String(v)+(q.unit?(q.unit==='%'?'':' ')+q.unit:'')
}
function mark(key){(checked[route]??=new Set()).add(key)}
function feedback(text=''){$('#feedback').textContent=text}
function fail(e){feedback(e?.message||'该项需要你在原页面上核对。')}
function stop(){
  committing=false
  opening=false
  ++seq
  busy=false
  status=''
  clearTimeout(scrollTimer)
  spot.clear()
  feedback()
}
function shortcuts(q){
  const options=getOpt(q)
  if(options.length)return options
  const current=Number(safeRead(q))
  if(!Number.isFinite(current))return []
  const vals={qty:[q.min,Math.max(q.min,Number.isFinite(current)?current:100),q.tier??Math.max(q.min,160)],retail:[19.9,21,24.9],pack:[1,1.5,2],freight:[10,12,14],fee:[8,12,15],budget:[0,1500,3000,5000],loss:[2,4,6],customs:[0,2,4],rebate:[0,1,2],fixed:[0,100,300]}[q.key]||(q.key.startsWith('weight')?[10,20,30,40]:[])
  return [...new Set(vals)].filter(v=>v>=(q.min??0)&&v<=(q.max??Infinity)).map(value=>({value,label:show(q,value)}))
}
function metrics(){
  try{
    if(route==='cost' && win.FCStaticDemo){
      const root=app.roots['trial-host'].querySelector('[data-quick-cost]')
      return Object.fromEntries([['采购单价','unitPrice'],['备货资金','capital'],[win.FCStoreListings?'每件推广余量':'单件可用','margin']].map(([label,field])=>
        [label,root?.querySelector('[data-cost-output="'+field+'"]')?.textContent || '—']))
    }
    if(route==='cost'){
      const c=app.bridge.a.summary().cost
      return {'采购单价':money(c.cost),'备货资金':money(c.capital),'单件可用':money(c.margin)}
    }
    if(route==='monitor'&&!win.FCStoreListings){
      const s=win.FlowMonitorData.report().summary
      return {'销量':s.units?.toLocaleString('zh-CN')+' 件','订单':s.orders?.toLocaleString('zh-CN')+' 单'}
    }
    if(route==='research')return {'五项权重':all().filter(q=>q.key.startsWith('weight')).map(safeRead).join(' / ')}
  }catch{}
  return {}
}
function log(q,prev,next,diffs,actor){
  const item={route,label:q.label,prev,next,diffs,actor,at:new Date().toLocaleTimeString('zh-CN',{hour12:false})}
  receipt=item
  history.unshift(item)
}
function details(r,full=false){
  if(!r)return ''
  return `<div class="receipt"><div class="between">${esc(full?routes[r.route].name+' · '+r.actor:r.actor)}${full?esc(r.at):'<button data-action="history">查看记录 '+icon('right',12)+'</button>'}</div>
  ${[[r.label,r.prev,r.next],...r.diffs].map(([name,a,b])=>`<div class="line"><span>${esc(name)}</span><strong>${esc(full?a:short(a,15))} → ${esc(full?b:short(b,15))}</strong></div>`).join('')}</div>`
}
function select(q){
  key=q?.key||''
  pointers[route]=key
  seen=safeRead(q)
}
function sample() {
  const q=question()
  if(mode==='teach' && q)return '请定位到'+q.label
  if(route==='research' && key==='results')return '查看候选商品'
  if (route==='work' && q?.prompt) return typeof q.prompt==='function'?q.prompt():q.prompt
  return template(route,steps().filter(canFill),q,canFill(q))
}
function composer(){
  const text=sample()
  return `<form id="composer"><textarea rows="2" id="answer" aria-label="操作提示词" maxlength="300" placeholder="${esc(text)}">${esc(drafts.get(draftKey())||'')}</textarea>
    <div class="composer-row"><button type="button" class="sample" data-action="template" title="${esc(text)}">填入模板</button><button class="send" aria-label="发送" title="发送">${icon('send')}</button></div></form>`
}
function sourceLink(name,url) {
  if (!url || (!/^https:\/\//i.test(url) && url!=='/static-demo/evidence.json')) return esc(name)
  return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(name)} ↗</a>`
}
function resultCard(){
  const snapshot=reviewing && selected?.id===app.current()?.id ? selected.ranking : null
  if(!snapshot && (mode==='teach'||route!=='research'||!market.current(results)))return ''
  const {name,source,note,weights,links,kind,records}=snapshot || results
  const record=(r,i)=>`<article class="pick"><strong>#${esc(r.rank)}　${esc(short(r.name,60))}</strong>
    <small>${r.sku?esc(r.sku)+' · ':''}${r.asin?sourceLink(r.asin,r.url):''}${r.price!=null?' · 历史价 $'+esc(r.price.toFixed(2)):''}${r.score!=null?(r.comparable?' · 同类对照分 ':' · 演示分 ')+esc(r.score):''}</small>
    ${kind==='history'?`<small>历史星级 ${esc(r.stars??'待核')} · 评论数 ${esc(r.reviews??'待核')}</small>`:''}
    ${snapshot && r.factors?.length===5 && r.factors.every(Number.isFinite)?`<small>五维分（按上述权重顺序）<br>${esc(r.factors.join(' / '))}</small>`:''}
    ${snapshot && r.reason?`<small>${esc(r.reason)}</small>`:''}
    ${snapshot?(selected.id===r.id?'<b>当前选择</b>':''):`<button class="outline" data-candidate="${i}">${app.current()?.id===r.id?'使用这款商品':'选用这款商品'}</button>`}</article>`
  return `<section class="recommendations" aria-label="市场资料"><div class="between"><h2>${esc(name)}</h2><button data-action="hide-results">收起</button></div>
    ${!snapshot && retryResearch && records.length?'<button class="outline" data-action="retry-research">重新查询并选用首款</button>':''}
    <p class="provenance">${esc(source)}</p><p class="hint">${esc(note)}</p>
    ${links.length?`<div class="references">来源　${links.map(l=>sourceLink(...l)).join(' · ')}</div>`:''}
    ${weights?`<small>需求 / 竞争 / 盈利 / 供应 / 内容权重（%）<br>${esc(weights)}</small>`:''}
    ${records.length?records.slice(0,5).map(record).join(''):'<p class="instruction">当前没有可选商品，请核对市场、平台或搜索条件。</p><button class="outline" data-action="retry-research">重新查询</button>'}
    ${records.length>5?`<details><summary>本页其余 ${records.length-5} 款</summary>${records.slice(5).map((r,i)=>record(r,i+5)).join('')}</details>`:''}
    </section>`
}
function handoff(){
  const ctx=campaign()
  if (ctx) {
    const {products,methods,channels,page,current,editing}=ctx
    const n=products.length
    const prompts=[]
    if (n && !editing && mode==='auto') {
      if (!page) prompts.push('打开联合预览')
      if (n>1) prompts.push('查看第'+n+'款')
      if (current && channels.some(([id])=>id===current)) {
        prompts.push(page.dataset.device==='mobile'?'切换到电脑':'切换到手机','查看原素材','查看方案明细')
      } else {
        prompts.push(...channels.slice(0,2).map(([,label])=>'查看'+label))
      }
    }
    return `<section class="handoff"><strong>已选 ${n} 款商品 · ${methods.length} 种推广方式</strong>
      <small>${editing?'请先在原页面应用或取消编辑。':!n?'先勾选商品，再选择推广方式。':prompts.length?'按勾选顺序定位商品。点击下方提示词可修改后发送。':'按勾选顺序核对商品，所有商品共用整体日预算。'}</small>
      ${prompts.length?'<div class="row">'+prompts.map(s=>'<button data-campaign-prompt="'+esc(s)+'">'+esc(s)+'</button>').join('')+'</div>':''}</section>`
  }
  const p=app.current()
  if(!p || !['research','cost','fc-listing','work','service','creators','fc-promotion','fc-materials'].includes(route))return ''
  if(route==='research' && retryResearch)return '<button class="outline" data-action="retry-research">重新查询候选</button>'
  const record=window.NativeBackend?.record(p.id)
  const current=app.bridge.a.current()
  if(!record?.selectionRef && selected?.id!==p.id)return ''
  const isHistory=record?.selectionRef?.sourceMode==='historical'
  const pick=selected?.id===p.id && selected.ranking.market===current.market && selected.ranking.platform===current.platform ? selected : null
  const scope=market.scopeName(current)
  const title=record?.productType || p.name
  const source=isHistory?'美国 Amazon · '+record.month+' 历史样本':'演示样品'
  const next={research:'cost',cost:'fc-listing','fc-listing':'work'}[route]
  const reason=pick?(pick.automatic?'自动选用':'已选用')+(pick.ranking.kind==='offline'?'目录第 ':'推荐第 ')+pick.rank+' 款':''
  const asin=pick?.asin && !p.sku?.includes(pick.asin)?' · '+pick.asin:''
  return `<section class="handoff"><small>${esc(scope)} · ${esc(p.sku)}${esc(asin)}</small><strong>${esc(short(title,46))}</strong>
    <small>${esc(source)}${reason?' · '+esc(reason):''}</small>
    ${pick?`<div class="row"><button class="repick" data-action="repick">换商品</button><button data-action="evidence">查看选品依据</button></div>`:''}
    ${next?`<button data-route="${next}">前往${esc(routes[next].name)} ${icon('right',14)}</button>`:''}</section>`
}
let shownSteps=''
function render(){
  const list=steps(),q=question(),n=list.indexOf(q),count=list.length,manual=q&&(mode==='teach'||!canFill(q))
  shownSteps=stepStamp(list)
  const name=routes[route]?.name||'选择流程'
  $('#flows').innerHTML=esc(name)+icon('down',16)
  $('#modes').hidden=route!=='research' && route!=='home' && !campaign() && !list.some(canFill)
  ui.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)))
  $('#steps').innerHTML=`<div class="progress"><span><b>${esc(q?.group||(count?'流程回顾':'操作指引'))}</b>　${count?Math.min(n<0?count:n+1,count)+' / '+count:''}</span><button data-action="steps">步骤目录 ${icon('layout',14)}</button></div><div class="track">${list.map((s,i)=>`<span class="${n===i?'now':checked[route]?.has(s.key)?'done':i<n?'past':''}"></span>`).join('')}</div>`
  const batch=receipt&&receipt.route===route?details(receipt):''
  const area=$('#content'),foot=$('#foot')
  const contextCard=busy?'':resultCard() || handoff()
  if(busy&&!q){
    area.innerHTML=`<h2 class="question">${esc(status)}</h2>`
    foot.innerHTML='<button class="dark" data-action="stop">停止操作</button>'
    return
  }
  if(!q){
    area.innerHTML=count?`${batch}<h2 class="question">已走完${esc(name)}的引导</h2><p class="hint">已核对 ${list.filter(s=>checked[route]?.has(s.key)).length} / ${count} 项。</p>`:
      '<h2 class="question">选择工作流程</h2>'
    area.innerHTML=contextCard+area.innerHTML+(route==='home'?'<p class="hint">先说出试销市场和平台，或切换流程逐项操作。</p>':'')
    foot.innerHTML=`${composer()}<div class="between">${count?'<button class="outline" data-action="restart">重新引导</button>':''}<button class="lime" data-action="flows">选择流程 ${icon('next')}</button></div>`
    return
  }
  const current=show(q,safeRead(q))
  const choices=manual?[]:shortcuts(q)
  const place=`<div class="place"><span class="spot">${icon('location',17)}</span><div><small>${esc(q.label)}</small><strong>${esc(short(current,50))}</strong></div><button data-action="locate">定位${icon('location',13)}</button></div>`
  if(busy){
    area.innerHTML=`<h2 class="question">${esc(status)}</h2>${place}${batch}<p class="hint">可以随时停止，已完成的修改会保留。</p>`
    foot.innerHTML=`<div class="between"><button class="dark" data-action="stop">${icon('stop')}停止操作</button></div>`
  }else{
    area.innerHTML=`${contextCard}<h2 class="question">${esc(q.question)}</h2><p class="hint">${esc(q.hint)}</p>${place}
      ${manual?'':
      `<div class="options">${choices.map((o,i)=>`<button class="option" data-option="${i}" aria-pressed="${same(o.value,safeRead(q))}">${esc(o.label)}</button>`).join('')}</div>`}
      ${batch?'<div style="height:14px"></div>'+batch:''}`
    const canUndo=route==='cost'&&undoStack.some(item=>item.route===route&&item.context===context())
    foot.innerHTML=`${composer()}
      <div class="between">${canUndo?`<button class="square" title="撤销上次单项修改" aria-label="撤销" data-action="undo">${icon('undo',16)}</button>`:''}<button class="outline" data-action="prev" ${n<=0?'disabled':''}>上一步</button>
      <button class="lime" data-action="next">${n===count-1?'完成引导':manual?'下一步':'保持当前值'} ${icon('next',16)}</button></div>`
  }
  area.scrollTop=0
}
function context(){
  return [route,app.engine,app.current()?.id,app.db().context?.market,app.bridge.a.state().platform,win.FCStoreListings?.scopeKey?.(),route==='monitor'?win.FlowMonitorData?.source():''].join('|')
}
function sheet(kind){
  if(busy){stop();render()}
  const node=$('#sheet')
  node.hidden=false
  $('#sheet h2').textContent={flows:'选择操作流程',steps:'步骤目录',history:'操作记录'}[kind]
  let html=''
  if(kind==='flows'){
    for(const [title,...keys] of groups){
      html+='<h3>'+title+'</h3>'
      for(const id of keys.filter(k=>routes[k])){
        const def=routes[id]
        html+=`<button class="entry ${route===id?'selected':''}" data-route="${id}">${icon(['research','cost','monitor'].includes(id)?id:'layout',17)}${esc(def.name)}${id===route?`<small>${steps().length} 项</small>`:''}${icon('right',14)}</button>`
      }
    }

  }else if(kind==='steps'){
    let group=''
    steps().forEach((s,i)=>{
      if(group!==s.group){group=s.group;html+='<h3>'+esc(group)+'</h3>'}
      html+=`<button class="entry ${s.key===key?'selected':''}" data-key="${esc(s.key)}"><span class="index">${checked[route]?.has(s.key)?icon('check',14):i+1}</span>${esc(s.label)}<small>${!canFill(s)?'人工核对':esc(short(show(s,safeRead(s)),14))}</small></button>`
    })
    if(!html)html='<button class="entry" data-action="flows">请先选择操作流程</button>'
  }else html='<p class="muted">本次会话的修改记录</p>'+history.map(r=>details(r,true)).join('')+(history.length?'':'<p class="muted">暂时没有变动。</p>')
  $('#items').innerHTML=html
  $('#items').scrollTop=0
}
async function point(q,editing=false){
  if(!q||panel.hidden)return
  const token=seq
  try{
    const ok=await spot.focus(q,{caption:(mode==='teach'||q.manual?'请核对':'当前步骤')+' · '+q.label,editing})
    if(!ok&&token===seq)feedback('该控件暂未显示。请在原页展开对应区域，或从步骤目录选择其他项。')
  }catch(e){if(token===seq)fail(e)}
}
function move(q){
  stop()
  select(q)
  render()
  if(q)point(q)
}
async function changeRoute(id,fromPage=false){
  if(!fromPage && id!==route && campaign()?.editing){
    $('#sheet').hidden=true
    return feedback('请先在原页面应用或取消编辑，再切换流程。')
  }
  stop()
  reviewing=false
  const token=seq
  $('#sheet').hidden=true
  opening=true
  try{
    if(!fromPage&&routes[id]){
      if(route==='research'&&id!=='research'&&[...app.roots['trial-host'].querySelectorAll('#sharedFacts input')].some(el=>el.value!==el.defaultValue))throw Error('当前商品依据尚未保存，请先在原页核对。')
      await routes[id].open()
    }
    await wait(125)
    if(seq!==token)return
    route=app.route
    receipt=null
    if(['cost','work','creators','fc-promotion','fc-materials','fc-listing'].includes(route)){
      const currentContext=context()
      if(lastContext[route]!==currentContext){
        pointers[route]=''
        checked[route]=new Set()
        drafts.delete(draftKey())
      }
      lastContext[route]=currentContext
    }
    const list=steps()
    select(list.find(s=>s.key===pointers[route])||list[0])
    render()
    opening=false
    if(!panel.hidden&&question())await point(question())
  }catch(e){if(token===seq){
    route=app.route
    const list=steps()
    select(list.find(s=>s.key===pointers[route])||list[0])
    render()
    fail(e)
  }}
  finally{if(seq===token)opening=false}
}

function nextAfter(q){
  const list=steps(),i=list.indexOf(q)
  if(i>=0)return list[i+1]
  return list.find(s=>all().indexOf(s)>all().indexOf(q))
}
async function apply(ops,undo=null){
  if(!ops?.length||busy)return
  stop()
  const token=seq,origin=route,previous=question(),originDraft=draftKey()
  if(route==='research')results=null
  const alive=()=>token===seq&&app.route===origin&&route===origin
  busy=true
  let lastQ
  try{
    for(const [index,[field,value]] of ops.entries()){
      if(!alive())return
      const q=steps().find(s=>s.key===field)
      if(!canFill(q))throw Error('当前步骤需要手动核对，已停止后续修改。')
      select(q)
      const before=q.read(),old=show(q,before),num=index+1+' / '+ops.length
      status=`${ops.length>1?num+' · ':''}正在定位${q.label}`
      render()
      if(!await spot.focus(q,{value,caption:'即将填写 · '+q.label})){
        if(!alive())return
        throw Error('没有找到可见的「'+q.label+'」，已停止修改。')
      }
      await wait(430)
      if(!alive())return
      if(!same(q.read(),before))throw Error('你刚调整了原表单，已停止代填。')
      const metricsBefore=metrics()
      if(!same(before,value))await q.write(value)
      if(!alive())return
      await wait(85)
      if(!alive())return
      const after=q.read(),updated=show(q,after)
      const stats=metrics()
      if(!same(after,value))throw Error('原表单没有确认修改，请检查「'+q.label+'」。')
      if(!same(before,after)){
        const diffs=Object.keys(stats).filter(k=>stats[k]!==metricsBefore[k]).map(k=>[k,metricsBefore[k],stats[k]])
        log(q,old,updated,diffs,undo?'已撤销':'已修改')
        if(!undo&&route==='cost')undoStack.push({route,context:context(),q,before,after})
        if(undo)undoStack.splice(undoStack.indexOf(undo),1)
      }
      seen=after
      if(undo)checked[route]?.delete(q.key)
      else mark(q.key)
      await spot.focus(q,{value:after,instant:true,caption:'已核对 · '+q.label})
      if(!alive())return
      if(!same(before,after))spot.flash(short(old,17),short(updated,17),q.label)
      status=`${ops.length>1?num+' · ':''}${same(before,after)?'已保留':'已更新'}${q.label}`
      render()
      lastQ=q
      await wait(same(before,after)?550:1450)
    }
    if(!alive())return
    drafts.delete(originDraft)
    if(route==='research'&&!undo&&ops.some(([k])=>['market','platform','scheme'].includes(k)||k.startsWith('weight'))){
      busy=false
      return showCandidates(app.bridge.a.current())
    }
    busy=false
    const list=steps()
    const next=undo?undo.q:ops.length>1?list.find(s=>!checked[route]?.has(s.key)):previous===lastQ?nextAfter(lastQ):previous
    move(next)
  }catch(e){
    if(!alive())return
    busy=false
    render()
    fail(e)
  }
}
async function researchAction(title,task) {
  stop()
  const token=seq,originDraft=draftKey()
  const alive=()=>seq===token && route==='research' && app.route===route && !panel.hidden
  busy=true
  status=title
  render()
  try {
    const target=await task(alive)
    if(seq===token && target==='cost' && app.route==='cost'){
      drafts.delete(originDraft)
      return changeRoute('cost',true)
    }
    if(!alive())return
    busy=false
    drafts.delete(originDraft)
    select(steps().find(s=>s.key===target)||steps()[0])
    render()
    if(question())point(question())
  } catch(error) {
    if(seq===token && app.route==='cost') {
      await changeRoute('research')
      fail(error)
      return
    }
    if(!alive())return
    busy=false
    if(!steps().includes(question()))select(steps().find(s=>s.key==='results')||steps()[0])
    render()
    fail(error)
  }
}
function showCandidates(scope,scheme,automatic=false) {
  retryResearch={scope,scheme,automatic}
  results=null
  return researchAction('正在查询'+market.scopeName(scope),async alive=>{
    const before=app.bridge.a.current()
    market.setScope(scope)
    for(const name of ['market','platform']){
      const q=all().find(step=>step.key===name)
      mark(name)
      if(q&&before[name]!==scope[name])log(q,show(q,before[name]),show(q,scope[name]),[],'已修改')
    }
    if(scheme){
      const q=all().find(step=>step.key==='scheme')
      if(!canFill(q))throw Error('当前评分方案需要在原页面核对。')
      const previous=q.read()
      await q.write(scheme)
      if(!alive())return
      if(previous!==scheme)log(q,show(q,previous),show(q,scheme),[],'已修改')
      mark(q.key)
    }
    const response=await market.read(alive)
    if(!alive())return
    if(!response)throw Error('筛选条件已变化，请重新查询。')
    results=response
    if(response.records.length){
      // Review-only requests and the unranked offline catalogue stay on the
      // candidate list. A market brief follows the actual first eligible rank.
      if(automatic && response.kind!=='offline')return acceptCandidate(0,alive,true)
      retryResearch=null
    }
    return response.kind==='static'?'evidence':'results'
  })
}
async function acceptCandidate(index,alive,automatic){
  const ranking=results,item=ranking?.records[index],before=app.current()
  if(!item||!alive())return
  const token=seq
  status=(automatic?'正在选用首款商品 · ':'正在选用 · ')+short(item.name,22)
  render()
  committing=true
  try{
    await market.choose(ranking,item,alive)
    if(token!==seq)return
    selected={...item,ranking,automatic}
    results=null
    retryResearch=null
    log({label:'所选商品'},before?.sku||'未选择',app.current().sku,[],automatic?'自动选用':'已选用')
    return 'cost'
  }finally{if(token===seq)committing=false}
}
function pickCandidate(index) {
  const item=results?.records[index]
  if(!item||busy||route!=='research')return
  return researchAction('正在选用'+short(item.name,24),alive=>acceptCandidate(index,alive,false))
}
async function repick() {
  if(!selected || busy || opening || app.current()?.id!==selected.id)return
  const {market,platform}=selected.ranking
  mode='auto'
  await changeRoute('research')
  if(!panel.hidden && !busy && route==='research' && app.route===route)return showCandidates({market,platform})
}
async function send(text){
  const raw=(window.UII18n?.toS(text)||text).trim()
  const phrase=raw.normalize('NFKC').replace(/[。!]$/,'').replace(/\s+/g,'')
  if(busy||opening)return
  if(!phrase)throw Error('请填写操作提示词，或选择「填入模板」后再发送。')
  const scope=destination(phrase)
  if(scope&&mode==='auto'&&['home','research'].includes(route)){
    if(route==='home')await changeRoute('research')
    if(app.route===route&&route==='research'&&!opening&&!busy&&!panel.hidden)return showCandidates(scope,undefined,!listRequested(phrase))
    return
  }
  const requested=phrase.match(/^(?:请)?(?:帮我|带我|我想)?(?:打开|进入|去|前往|切换到|查看)(.+)$/)?.[1]
  const id=Object.keys(routes).find(id=>routes[id].name===requested)
  if(id)return changeRoute(id)
  if(route==='research'&&mode==='auto'){
    if(/^(?:请)?(?:帮我)?(?:查看|推荐|看看|查询)候选商品$/.test(phrase))return showCandidates(app.bridge.a.current())
    const ordinal=phrase.match(/^(?:请)?(?:我想|帮我|我)?(?:选择|选用|选)第(\d+|[一二三四五])(?:名|款)(?:商品)?$/)?.[1]
    const rank=ordinal&&(/\d/.test(ordinal)?ordinal:String('一二三四五'.indexOf(ordinal)+1))
    if(rank){
      const index=results?.records.findIndex(r=>String(r.rank)===rank)
      if(!(index>=0))throw Error('请先查询市场，再选择结果中的名次。')
      return pickCandidate(index)
    }
    // A shared item starts on the facts screen. Validate the entire request
    // before revealing the filters, including a possible ranking preference.
    if((win.NativeBackend||win.FCStaticDemo) && /amazon|亚马逊|tiktok/i.test(phrase)){
      const fields=all().filter(s=>['market','platform','scheme'].includes(s.key))
      const ops=command('research',fields,null,raw)
      const {market,platform,scheme}=Object.fromEntries(ops)
      if(market&&platform)return showCandidates({market,platform},scheme,!listRequested(phrase))
    }
  }
  if (route==='work' && app.engine==='flow' && mode==='auto') {
    const request=campaignRequest(raw)
    if (request) {
      stop()
      const before=draftKey()
      const next=campaignNavigate(win,request)
      drafts.delete(before)
      if (app.route!==route || app.engine!=='flow') return
      const list=steps()
      select(list.find(q=>q.key===next)||list[0])
      render()
      if (request.index!=null && ['view','show'].includes(request.action)) {
        const item=campaign()?.products[request.index]
        if(item)feedback('已定位第'+(request.index+1)+'款 · '+short(item.sku || item.name,28))
      }
      return
    }
  }
  const review=reviewStep(steps(),raw,question())
  if(review){drafts.delete(draftKey());return move(review)}
  if(mode==='teach')throw Error('指引模式仅可查看步骤。要修改表单，请先切换为填写。')
  return apply(command(route,steps().filter(canFill),question(),raw))
}
function undoLast(){
  const item=undoStack.findLast(r=>r.route===route&&r.context===context())
  if(!item)return
  if(!same(item.q.read(),item.after))return feedback('这项已在原页面手动改过，保留你的新值。')
  apply([[item.q.key,item.before]],item)
}
function toggle(fold){
  stop()
  panel.hidden=fold
  $('#launch').hidden=!fold
  menuLaunch.setAttribute('aria-expanded',String(!fold))
  $('.dock').classList.toggle('folded',fold)
  document.body.classList.toggle('guide-open',!fold)
  $('#sheet').hidden=true
  if(!fold)changeRoute(app.route,true)
}
function handle(action){
  if(['history','steps','flows'].includes(action))return sheet(action)
  if(action==='dismiss'){$('#sheet').hidden=true;return}
  if(action==='collapse')return toggle(true)
  if(action==='launch')return toggle(false)
  if(action==='stop'){stop();render();feedback('已停止。之前的修改已保留。');return}
  const q=question(),list=steps()
  if(action==='template'){
    const field=$('#answer')
    field.value=sample()
    drafts.set(draftKey(),field.value)
    feedback()
    field.focus()
    field.select()
    return
  }
  if(action==='hide-results'){reviewing=false;results=null;render();return}
  if(action==='evidence'){reviewing=true;render();return}
  if(action==='repick')return repick().catch(fail)
  if(action==='retry-research'&&retryResearch){
    const {scope,scheme,automatic}=retryResearch
    return showCandidates(scope,scheme,automatic)
  }
  if(action==='restart'){checked[route]=new Set();receipt=null;move(list[0]);return}
  if(action==='locate'){if(busy)return;feedback();point(q,mode==='teach'&&!q.manual);return}
  if(action==='next'){mark(q.key);move(nextAfter(q));return}
  if(action==='prev')return move(list[list.indexOf(q)-1])
  if(action==='undo')return undoLast()

}
function syncManual(){
  if(opening||busy||app.route!==route||panel.hidden||!question())return
  if(results&&route==='research'&&!market.current(results)){results=null;render()}
  const q=question(),value=safeRead(q)
  if(!steps().includes(q)){move(route==='research'?steps()[0]:nextAfter(q));return}
  if(value===undefined||same(value,seen))return
  const old=show(q,seen),updated=show(q,value)
  seen=value
  log(q,old,updated,[],'你已修改')
  render()
  const token=seq
  spot.focus(q,{instant:true,caption:q.label}).then(ok=>{
    if(ok&&token===seq)spot.flash(short(old,17),short(updated,17),q.label)
  }).catch(fail)
}
function bind(){
  ui.addEventListener('click',e=>{
    const el=e.target.closest('button')
    if(!el||el.disabled)return
    const {mode:m,option:i,route:r,key:k,action:a}=el.dataset
    try{
      if(el.dataset.campaignPrompt && !busy && !opening){
        const field=$('#answer')
        field.value=el.dataset.campaignPrompt
        drafts.set(draftKey(),field.value)
        feedback()
        field.focus()
        field.select()
        return
      }
      if(m){
        stop()
        mode=m
        render()
        if(question())point(question())
      }else if(el.dataset.candidate!==undefined)pickCandidate(Number(el.dataset.candidate))
      else if(r)changeRoute(r)
      else if(k){$('#sheet').hidden=true;move(steps().find(s=>s.key===k))}
      else if(i!==undefined&&!busy&&mode==='auto'){
        const q=question(),opt=shortcuts(q)[Number(i)]
        if(opt)apply([[key,opt.value]])
      }else if(a||el.id)handle(a||el.id)
    }catch(e){fail(e)}
  })
  panel.addEventListener('input',e=>{if(e.target.id==='answer'){feedback();drafts.set(draftKey(),e.target.value)}})
  panel.addEventListener('keydown',e=>{
    if(e.key==='Escape'){if(!$('#sheet').hidden)handle('dismiss');else if(busy)handle('stop');else toggle(true)}
    if(e.target.id==='answer'&&e.key==='Enter'&&!e.isComposing&&!e.shiftKey){e.preventDefault();e.target.form.requestSubmit()}
  })
  panel.addEventListener('submit',e=>{
    e.preventDefault()
    feedback()
    send($('#answer').value).catch(fail)
  })
  doc.addEventListener('integration-route-change',()=>{
    // The selected product's confirmation may navigate synchronously. Finish
    // the identity checks before rendering the cost guide for that navigation.
    if(committing && busy && app.route==='cost')return
    if(opening||panel.hidden)return
    if(app.route===route){
      if(!busy&&['cost','work','creators','fc-promotion','fc-materials','fc-listing'].includes(route)&&context()!==lastContext[route]){
        clearTimeout(followTimer)
        followTimer=setTimeout(()=>changeRoute(app.route,true),100)
      }
      return
    }
    stop()
    clearTimeout(followTimer)
    followTimer=setTimeout(()=>changeRoute(app.route,true),110)
  })
  const manualEvent=e=>{
    if(!e.isTrusted||panel.hidden||e.composedPath().includes(host))return
    if(busy&&['pointerdown','keydown'].includes(e.type))handle('stop')
    if(e.type==='click'||e.type==='change'||e.type==='keyup'){
      clearTimeout(scrollTimer)
      scrollTimer=setTimeout(syncManual,220)
    }
  }
  for(const root of [doc,...Object.values(app.roots)])for(const type of ['pointerdown','keydown','click','change','keyup'])root.addEventListener(type,manualEvent,true)
}
for(const n of ui.querySelectorAll('[data-icon]'))n.innerHTML=icon(n.dataset.icon,18)
try{
  if(!window.Integration?.bridge?.a)return
  win=window
  doc=document
  app=win.Integration
  market=marketResearch(app)

  const trial=trialSteps(frame)
  spot=spotlight(frame,$('#target'),$('#bubble'))
  function trialOpen(id){
    if(!win.FCStaticDemo&&!app.current()&&!selectGuideSample(app))throw Error('请在原工作台选择商品。')
    if(app.route!==id||app.engine!=='trial')app.show(id,'trial')
    const detail=!win.FCStaticDemo && doc.querySelector('#compact-native-cost')
    if(id==='cost'&&detail&&!win.FCStoreListings)detail.open=true
  }
  routes={...moreSteps(frame),
    cost:{name:routeNames.cost,steps:trial.cost,open:()=>trialOpen('cost')},
    research:{name:routeNames.research,steps:trial.research,open:()=>trialOpen('research')},
    monitor:{name:routeNames.monitor,steps:monitorSteps(frame),open:()=>monitor(frame).open()}
  }
  function observeSteps(){
    let studioRoot
    let timer
    const options={childList:true,subtree:true,attributes:true,attributeFilter:['hidden','open','aria-pressed','aria-expanded','data-folded','disabled','aria-current']}
    const check=() => {
      const studio=doc.querySelector('#fc-content')?.shadowRoot
      if(studio && studio!==studioRoot){watcher.observe(studio,options);studioRoot=studio}
      clearTimeout(timer)
      if(panel.hidden || busy || opening || app.route!==route) return
      timer=setTimeout(()=>{
        if(panel.hidden || busy || opening || app.route!==route) return
        const list=steps()
        const stamp=stepStamp(list)
        if(stamp===shownSteps) return
        if(!list.includes(question()) && (question() || !shownSteps)) select(list[0])
        render()
        if(!$('#sheet').hidden && $('#sheet h2').textContent==='步骤目录') sheet('steps')
      },90)
    }
    const watcher=new MutationObserver(check)
    for(const root of [doc.querySelector('#content'),...Object.values(app.roots)]){
      if(root)watcher.observe(root,options)
    }
    check()
  }
  observeSteps()
  bind()
  toggle(true)
  menuLaunch.onclick=()=>{
    app.syncNavigation()
    toggle(!panel.hidden)
    if(panel.hidden)doc.getElementById('menu').focus()
    else $('#collapse').focus()
  }
  doc.querySelector('#navigation .aside-foot')?.prepend(menuLaunch)
  document.body.append(host)
}catch(e){console.error('操作助手启动失败',e)}
})()
