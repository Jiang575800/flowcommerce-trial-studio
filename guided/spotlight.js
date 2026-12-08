;(() => {
'use strict'
// Paint above the original page without editing its controls or obscuring input.
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const reduce=()=>matchMedia('(prefers-reduced-motion:reduce)').matches
const next=()=>new Promise(resolve=>requestAnimationFrame(resolve))
const clamp=(x,min,max)=>Math.min(Math.max(x,min),Math.max(min,max))

function spotlight(frame,ring,tip){
  let active=null,serial=0,motion,tracking=false
  const doc=document
  const owner=el=>el.parentElement||el.getRootNode()?.host
  function visible(el){
    if(!el?.isConnected||!el.getClientRects().length)return false
    const r=el.getBoundingClientRect()
    return r.width>2&&r.height>2
  }
  function find(q,value){
    let el=q.locate(value)
    if(!el)return
    for(let n=el;n&&n!==doc.body;n=owner(n)){
      if(n.tagName==='DETAILS'&&!n.open)n.open=true
    }
    if(el.tagName==='SELECT')el=el.closest('.unified-select')?.querySelector('.unified-select-trigger')||el
    return el
  }
  function conceal(){ring.hidden=tip.hidden=true}
  function clear(){serial++;active=null;conceal();motion?.cancel()}
  function position(){
    const el=active?.el
    if(!visible(el))return conceal()
    const r=el.getBoundingClientRect(),h=frame.clientHeight,w=frame.clientWidth
    const header=doc.querySelector('.site-header')?.getBoundingClientRect()
    const topLimit=el.closest('dialog')?0:Math.min(h*.36,Math.max(0,header?.bottom||0))
    if(r.bottom<=topLimit+2||r.top>=h-4||r.right<4||r.left>w-4)return conceal()
    const x=Math.max(6,r.left-3),y=Math.max(topLimit+5,r.top-3)
    const right=Math.min(w-6,r.right+3),bottom=Math.min(h-6,r.bottom+3)
    if(right-x<3||bottom-y<3)return conceal()
    ring.hidden=false
    Object.assign(ring.style,{left:x+'px',top:y+'px',width:right-x+'px',height:bottom-y+'px'})
    tip.hidden=false
    const th=tip.offsetHeight
    const below=y<th+topLimit+12&&bottom+th+10<h
    // Keep the form's left-aligned field label readable.
    const align=right-x>240?right-tip.offsetWidth:x
    tip.style.left=clamp(align,6,w-tip.offsetWidth-6)+'px'
    tip.style.top=clamp(below?bottom+10:y-th-10,topLimit+2,h-th-6)+'px'
  }
  function schedule(){
    if(tracking||!active)return
    tracking=true
    requestAnimationFrame(()=>{tracking=false;position()})
  }
  doc.addEventListener('scroll',schedule,true)
  window.addEventListener('resize',schedule)
  new ResizeObserver(schedule).observe(frame)
  // Several original controls recreate their entire shadow tree on change.
  const observe=new MutationObserver(()=>{
    if(!active)return
    if(!active.el?.isConnected){
      try{active.el=find(active.q,active.value)}catch{active.el=null}
    }
    schedule()
  })
  for(const root of [doc.body,...Object.values(window.Integration.roots)])observe.observe(root,{subtree:true,childList:true})
  function animateClass(el,key){
    el.classList.remove(key)
    void el.offsetWidth
    el.classList.add(key)
  }
  async function focus(q,{value,caption,instant=false,editing=false}={}){
    clear()
    const id=serial
    let el
    for(let tries=0;tries<7;tries++){
      if(id!==serial)return false
      el=find(q,value)
      if(visible(el))break
      await wait(65)
    }
    if(!visible(el)||id!==serial)return false
    const box=el.getBoundingClientRect(),header=doc.querySelector('.site-header')?.getBoundingClientRect().bottom||0
    const bottom=frame.clientHeight
    const target=doc.querySelector('#content')
    const offscreen=box.top<header+53||box.bottom>bottom-50||box.left<0||box.right>frame.clientWidth
    const smooth=!instant&&!reduce()
    if(offscreen||Math.abs((box.top+box.bottom)/2-(bottom+header)/2)>bottom*.23){
      el.scrollIntoView({block:'center',inline:'nearest',behavior:smooth?'smooth':'instant'})
      let prev=box.top,stable=0
      for(let i=0;i<65&&id===serial;i++){
        await next()
        const y=el.getBoundingClientRect().top
        stable=Math.abs(y-prev)<.3?stable+1:0
        if(!smooth||(i>5&&stable>3))break
        prev=y
      }
    }
    if(id!==serial)return false
    if(!el.isConnected)el=find(q,value)
    if(!visible(el))return false
    const end=el.getBoundingClientRect()
    if(target&&end.bottom>bottom-12&&!el.closest('dialog'))target.scrollBy({top:end.bottom-bottom+55,behavior:'instant'})
    if(target&&end.top<header+44&&!el.closest('dialog'))target.scrollBy({top:end.top-header-58,behavior:'instant'})
    active={el,q,value}
    tip.textContent=caption||'正在定位 · '+q.label
    position()
    // The workspace can restore its own scroll position after a route change.
    if(ring.hidden){
      el=find(q,value)
      if(!visible(el)){clear();return false}
      const rect=el.getBoundingClientRect()
      if(target)target.scrollBy({top:rect.top+rect.height/2-(bottom+header)/2,behavior:'instant'})
      await next()
      if(id!==serial)return false
      active.el=el
      position()
      if(ring.hidden){clear();return false}
    }
    animateClass(ring,'pulse')
    animateClass(tip,'in')
    if(editing&&el.matches('input,textarea,select,button')){
      el.focus({preventScroll:true})
      if(el.matches('input[type=number],input[type=text],textarea'))el.select()
    }
    return true
  }
  function flash(before,after,label){
    if(!active)return
    const el=active.el
    if(!reduce()&&el)motion=el.animate([{backgroundColor:'#e6ff76',boxShadow:'inset 0 0 0 2px #92b300'},{backgroundColor:'#f7ffcf',offset:.5},{}],{duration:1250,easing:'ease-out'})
    animateClass(ring,'pulse')
    tip.textContent=label+'　'+before+' → '
    const n=document.createElement('span')
    n.className='green'
    tip.append(n)
    n.textContent=after
    animateClass(tip,'in')
    position()
    const a=before.match(/^(-?[\d.]+)(.*)$/),b=after.match(/^(-?[\d.]+)(.*)$/)
    if(!a||!b||a[2]!==b[2]||reduce())return
    const t0=performance.now(),digits=(b[1].split('.')[1]||'').length
    function count(t){
      if(!n.isConnected)return
      const p=Math.min(1,Math.max(0,(t-t0)/520))
      n.textContent=p===1?after:(+a[1]+(b[1]-a[1])*(1-(1-p)**3)).toFixed(digits)+b[2]
      if(p<1)requestAnimationFrame(count)
    }
    requestAnimationFrame(count)
  }
  return {focus,flash,clear,schedule}
}

Object.assign(globalThis.FlowGuide ??= {}, {spotlight})
})()
