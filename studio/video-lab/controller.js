(() => {
  'use strict'
  const L=window.FCVideoLab
  const {t,esc:e,identity,request,btn,image}=L
  const css=new URL('studio.css',document.currentScript.src).href
  const views=new WeakMap()
  const messages={
    CUT_MISMATCH:['当前分镜与可制作的版本不一致，请核对已保存的分镜。','Review the saved storyboard and its production settings.'],
    SOURCE_MISMATCH:['成片与当前分镜不匹配，请核对后重试。','This video does not match the selected storyboard.'],
    CONFIG_MISSING:['生成服务尚未开通，请联系店铺管理员。','Generation is unavailable. Contact your store administrator.'],
    STALE_BOARD:['其他窗口已保存修改，请刷新后核对。','Another window saved changes. Refresh to review.'],
    CONFIRM_BOARD:['请先核对并确认分镜。','Review and confirm your storyboard first.'],
    INVALID_CREATIVE:['请检查镜头、动作和字幕的起止时间，确保动作从零秒开始且依次递增。','Check shot and caption times. Actions must increase from zero.'],
    LOCKED:['请先解锁并保存分镜。','Unlock the shot and save first.'],
    TRIAL_SCOPE:['锁定或必须连拍的镜头无法单独试片。','Locked or joined shots cannot be tested separately.'],
    LOCK_CONFLICT:['需要重新生成的片段包含锁定镜头，请核对分组。','A group requires regenerating locked shots. Review the grouping.'],
    PLAN_INFEASIBLE:['请核对片段时长、连拍要求和参考图数量，或更换制作服务。','Check duration, grouping and reference limits or choose another service.'],
    DURATION:['请调整未锁定镜头的时长，生成方案按整秒保存。','Adjust an unlocked shot using whole seconds.'],
    IN_USE:['此图片已关联镜头，请先在镜头中取消选择。','Remove this image from the linked shots first.'],
    STALE_IMAGE:['图片版本已变更，请核对商品相册。','Check the updated photos in the album.'],
    CORE_REQUIRED:['请设置一张核心商品图。','Choose a primary reference.'],
    ALREADY_CONFIRMED:['已提交，请查看制作进度。','Already submitted. Check production status.'],
    INVALID_INPUT:['请补全镜头内容、动作和字幕并核对时间。','Complete all shot details and check cue times.'],
    STALE_PLAN:['方案有变化，请重新查看生成计划。','Review the updated production plan.'],
    NO_REQUEST:['请先填写修改意见。','Enter your feedback first.'],
    BUSY:['正在处理，请稍候。','Please wait for the current task.']
  }
  const error=err=>t(...(messages[err.message]||['暂时无法完成，请检查资料和图片规格后重试。','Unable to proceed. Check the details and image specifications.']))
  function toast(v,msg){
    const node=v.host.querySelector('.vl-toast')
    if(!node)return
    clearTimeout(v.timer)
    node.textContent=msg
    node.hidden=false
    v.timer=setTimeout(()=>node.hidden=true,4600)
  }
  function dialog(v,html){
    const d=document.createElement('dialog')
    d.className='vl-dialog'
    d.innerHTML=`<div class="vl-line"><span></span>${btn('close',t('关闭','Close'))}</div>${html}`
    d.onclose=()=>d.remove()
    v.host.append(d)
    d.showModal()
  }
  function zoom(v,url){dialog(v,image(url))}
  function touches(v) {
    v.dirty=true
    const payload={edit:v.edit,index:v.index}
    try{localStorage.setItem(v.cache,JSON.stringify({revision:v.state.revision,draft:payload}))}catch{}
    clearTimeout(v.debounce)
    v.debounce=setTimeout(()=>flush(v).catch(err=>toast(v,error(err))),380)
    const el=v.host.querySelector('.vl-status')
    if(el)el.textContent=t('正在保存草稿…','Saving draft…')
  }
  async function flush(v){
    clearTimeout(v.debounce)
    if(v.saving)await v.saving
    if(!v.dirty||v.saving)return
    const draft=structuredClone({edit:v.edit,index:v.index})
    const revision=v.state.revision
    v.dirty=false
    v.saving=v.send('draft',{revision,draft}).then(s=>{
      v.state.revision=s.revision
      v.state.draft=draft
      if(!v.dirty){
        const el=v.host.querySelector('.vl-status')
        if(el)el.textContent=t('草稿已保存','Draft saved')
        try{const cached=JSON.parse(localStorage.getItem(v.cache));if(cached?.revision===revision)localStorage.removeItem(v.cache)}catch{}
      }
    }).catch(err=>{v.dirty=true;throw err}).finally(()=>{v.saving=null})
    await v.saving
    if(v.dirty)await flush(v)
  }
  async function change(v,name,data={}){
    await flush(v)
    const next=await v.send(name,{revision:v.state.revision,...data})
    v.state={...v.state,...next}
  }
  function use(v,edit){
    v.edit=edit
    v.index=Math.min(v.index||0,Math.max(0,edit.creative.shots.length-1))
    for(const a of edit.input.assets)if(!v.photos.some(p=>L.assetKey(p)===L.assetKey(a)))v.photos.push({...a})
  }
  async function save(v){
    const d=v.edit,c=d.creative
    if(!c.shots.length)throw Error('INVALID_INPUT')
    if(!v.state.exactTiming&&c.shots.some(s=>s.duration_ms%1000)){
      const lengths=L.wholeSeconds(c),duration=lengths.reduce((a,b)=>a+b,0)
      if(!confirm(t('原片按帧剪辑。制作方案将按整秒对齐镜头和字幕，总长 '+duration+' 秒。原片与对应分镜保持不变。继续保存？','Align shots and captions to whole seconds for a '+duration+' s plan? The original cut remains intact.')))return false
      c.shots.forEach((s,i)=>L.retime(c,s,lengths[i]*1000))
      d.input.target.duration_ms=L.total(c)
    }
    if(v.state.active===d.board&&!v.state.draft&&!v.dirty&&d.board&&!v.saving&&JSON.stringify(d)===JSON.stringify(L.load(v,d.board)))return true
    const {note,range,fields,review,reviewSource,feedback,video}=d
    await change(v,'save',d)
    use(v,{...L.load(v,v.state.active),note,range,fields,review,reviewSource,feedback,video})
    return true
  }
  async function approve(v){
    if(!await save(v))return
    const {board,hash}=v.edit
    const retained=v.state.proposals.filter(q=>q.board_id===board&&q.status==='pending').map(q=>q.proposal_id)
    if(retained.length&&!confirm(t('保留尚未接受的修改建议，按当前内容确认？','Keep pending suggestions and confirm the current version?')))return
    await change(v,'approve',{board,hash,retained})
    return v.go('film')
  }
  async function ai(v,a){
    if(!v.state.storyEnabled)throw Error('CONFIG_MISSING')
    const d=v.edit
    if(a==='suggest'&&!d.note?.trim())throw Error('NO_REQUEST')
    if(!v.state.exactTiming&&!confirm(t('将把本次选用的商品资料和参考图发送给分镜服务，可能产生费用。确认继续？','Send selected facts and references to the storyboard service? Charges may apply.')))return
    if(d.creative.shots.length&&!await save(v))return
    const {board,input,note,range,fields,video}=v.edit
    const feedback=v.state.feedback.find(r=>r.feedback_id===d.feedback)
    const scopeEdit={feedback:note,shot_ids:range||[],allowed_fields:fields||[],video_id:video,at_ms:video?feedback?.at_ms:undefined}
    const payload={board,hash:v.edit.hash,feedback:d.feedback,input,video,requirements:note||input.creative_notes||'',scopeEdit,key:L.key(),authorized:true}
    delete v.state.previous
    await change(v,a,payload)
    if(v.state.previous&&confirm(t('已找到相同请求。请先核对已有结果，另行发起将再次计费。仍要重新创作？','This request already exists. Review the previous result first. Start a separate paid request?'))){
      await change(v,a,{...payload,key:L.key(),repeatOf:v.state.previous})
    }
    const proposal=v.state.proposals.find(q=>q.status==='pending'&&q.board_id===board)
    if(proposal){
      v.index=Math.max(0,v.edit.creative.shots.findIndex(s=>proposal.changes.some(c=>c.shot_ids.includes(s.shot_id))))
      v.ai=false
    }
    render(v)
    v.host.querySelector('[data-comparison]')?.scrollIntoView({block:'start'})
  }
  function sync(v){
    const d=v.edit
    const current=structuredClone(v.latest)
    const linked=d.creative.shots.flatMap(s=>s.fact_ids)
    const facts=[...current.facts,...d.input.facts.filter(f=>linked.includes(f.fact_id)&&!current.facts.some(g=>g.fact_id===f.fact_id))]
    const assets=[...current.assets]
    for(const a of d.input.assets){
      if(!d.creative.shots.some(s=>s.reference_ids.includes(a.asset_id)))continue
      if(!assets.some(x=>x.asset_id===a.asset_id))assets.push({...a,role:'detail'})
    }
    d.input={...d.input,product_info:current.product_info,product_title:current.product_title,assets,facts}
    v.touch()
  }
  function operationNotice(v){
    const op=v.state.operations[0]
    if(!op)return ''
    const text={preparing:['正在准备商品资料','Preparing references'],running:['正在创作分镜','Creating storyboard'],
      failed:['分镜创作未完成，请核对创作要求。','Check the creative brief before trying again.'],
      unknown:['本次请求的结果尚未确认，请先核对，避免再次付费。','Result unconfirmed. Verify before sending another request.']}[op.status]
    return text?`<div class="vl-note">${t(...text)}</div>`:''
  }
  function listingAction(root,ctx){
    const button=root.querySelector('[data-fc-list-product]')
    if(button&&window.FCStoreListings&&!FCStoreListings.isListed('flow:'+ctx.productId))
      button.textContent=t('同步至商品中心','Sync to catalog')
  }
  // Reuse only frames of the completed cut for this exact saved storyboard.
  function stills(target,scope,film,rows,imgs){
    const R=window.FCFilmReview
    if(!R?.thumbnails||!target.isConnected||!rows.length||rows.length!==imgs.length)return
    const dispose=R.thumbnails({key:R.key(scope,film),film,rows,imgs,t})
    const parent=target.getRootNode()
    const observer=new MutationObserver(()=>{
      if(target.isConnected)return
      observer.disconnect()
      dispose()
    })
    observer.observe(parent,{subtree:true,childList:true})
  }
  function render(v){
    if(!v.host.isConnected)return
    const isStory=v.mode==='story'
    if(v.standalone)v.host.dataset.mode=v.mode
    const rail=v.host.querySelector('.vl-rail')?.scrollLeft||0
    v.host.innerHTML=`<div class="vl-toast" role="status" hidden></div>
      ${v.history?btn('current',t('返回当前制作','Back to current production')):v.state.hasHistory?btn('history',t('历史制作记录','Previous productions')):''}
      ${v.legacy?btn('archive',t('历史草稿与成片','Saved drafts and videos')):''}
      ${v.standalone||v.history?`<div class="vl-actions">${btn('goStory',t('视频分镜','Storyboard'),'',isStory?'dark':'')}${btn('goFilm',t('视频成片','Finished video'),'',isStory?'':'dark')}</div>`:''}
      ${isStory?operationNotice(v):''}
      ${isStory?L.board(v):L.finished(v)}
      <small class="vl-status" role="status">${isStory&&v.state.draft?t('草稿已恢复','Draft restored'):''}</small>`
    if(!isStory)L.player(v)
    const track=v.host.querySelector('.vl-rail')
    if(track){
      track.scrollLeft=rail
      const current=track.querySelector('[aria-pressed=true]')
      if(current&&(current.offsetLeft<track.scrollLeft||current.offsetLeft+current.offsetWidth>track.scrollLeft+track.clientWidth))track.scrollLeft=current.offsetLeft
      const film=v.state.exactTiming&&v.state.videos.find(f=>f.board===v.edit.board)
      const saved=film&&v.state.boards.find(b=>b.board_id===film.board)
      if(saved&&JSON.stringify(saved.creative)===JSON.stringify(v.edit.creative)){
        const rows=v.edit.creative.shots.map(s=>film.shots.find(r=>r.shot_id===s.shot_id))
        if(rows.every(Boolean))stills(track,v.scope,film,rows,[...track.querySelectorAll('img')])
      }
    }
    for(const el of v.host.querySelectorAll('details[data-open]'))el.ontoggle=()=>{if(el.isConnected)v[el.dataset.open]=el.open}
    clearTimeout(v.poll)
    if(v.state.exactTiming&&v.state.runs.some(r=>r.status==='resolving')){
      v.poll=setTimeout(async()=>{
        if(!v.host.isConnected)return
        if(v.busy)return schedule(v)
        try{
          await change(v,'state')
          if(v.state.selected&&v.mode==='film')v.filmId=v.state.selected
          render(v)
        }catch{schedule(v)}
      },350)
      return
    }
    if(v.state.operations.some(o=>['running','preparing'].includes(o.status))||
       v.state.runs.some(r=>['running','queued','assembling'].includes(r.status))){
      v.poll=setTimeout(async()=>{
        if(!v.host.isConnected)return
        if(v.busy||v.dirty||v.host.querySelector(':focus'))return schedule(v)
        try{
          await change(v,'state')
          if(!v.host.querySelector('video:not([paused])')||v.host.querySelector('video')?.paused)render(v)
          else schedule(v)
        }catch{schedule(v)}
      },3500)
    }
  }
  const schedule=v=>{v.poll=setTimeout(()=>{if(v.host.isConnected&&!v.busy&&!v.host.querySelector(':focus'))render(v);else if(v.host.isConnected)schedule(v)},2800)}
  async function act(v,a,id){
    const d=v.edit
    switch(a){
      case 'close':v.host.querySelector('dialog')?.close();return
      case 'history':case 'current':
        await flush(v)
        return mount(v.host.parentElement,v.ctx,v.initial,v.native,a==='history')
      case 'archive':{
        const data=v.legacy
        const copy=board=>(board?.shots||[]).map(shot=>'<p>'+[shot.action,shot.caption].filter(Boolean).map(e).join(' · ')+'</p>').join('')
        dialog(v,'<h3>'+t('历史草稿与成片','Saved drafts and videos')+'</h3><p>'+e(data.draft?.requirements)+'</p>'+copy(data.draft?.storyboard)+
          data.versions.map(item=>'<article><b>'+e(item.createdAt)+(item.id===data.adoptedId?t(' · 已采用',' · Adopted'):'')+'</b>'+
          (item.mediaUrl?'<video controls preload="metadata" style="width:100%" src="'+e(item.mediaUrl)+'"></video>':'')+copy(item.storyboard)+'</article>').join('')+
          (data.adoptedId==='original'?'<p>'+t('已采用原始成片','Original adopted')+'</p>':''))
        return
      }
      case 'goStory':case 'goFilm':return v.go(a==='goStory'?'story':'film')
      case 'confirm':return approve(v)
      case 'save':
        if(await save(v)){render(v);toast(v,t('分镜已保存','Storyboard saved'))}
        return
      case 'shot':v.index=Number(id);break
      case 'zoom':return zoom(v,v.photos[id].url)
      case 'large':{
        const shot=d.creative.shots[v.index]
        return zoom(v,L.frame(v,shot)||L.photo(v,shot)?.url)
      }
      case 'settings':v.settings=true;break
      case 'sync':sync(v);break
      case 'versions':
        if((v.dirty||v.state.draft)&&!confirm(t('切换版本会替换当前草稿，已存版本将保留。继续？','Replace your draft with the selected version? Saved versions remain available.')))return render(v)
        use(v,L.load(v,id))
        v.index=0
        v.touch()
        break
      case 'ai':
        v.ai=true
        if(!v.state.exactTiming||!d.review)d.range=[d.creative.shots[v.index].shot_id]
        v.touch()
        break
      case 'suggest':case 'generate':return ai(v,a)
      case 'accept':case 'reject':case 'acceptFull':case 'rejectFull':{
        const accept=a.startsWith('accept')
        if(accept&&(v.dirty||v.state.draft)&&!confirm(t('按建议建立新版本并替换当前草稿？','Save the proposed version and replace this draft?')))return
        const b=v.state.boards.find(r=>r.board_id===(a.endsWith('Full')?id:d.board))
        await change(v,accept?'accept':'reject',{board:b.board_id,hash:b.content_hash,proposal:a.endsWith('Full')?undefined:id})
        if(accept){
          use(v,L.load(v,v.state.active))
          v.ai=false
          v.index=Math.max(0,v.edit.creative.shots.findIndex(s=>v.state.boards.find(b=>b.board_id===v.state.active)?.changed?.includes(s.shot_id)))
        }else if(v.state.exactTiming)v.ai=true
        break
      }
      default:
        if(v.mode==='film')return L.filmAction(v,a,id)
        if(!L.editAction(v,a,id))return
    }
    render(v)
    if(a==='ai'||a==='settings')v.host.querySelector('[data-open="'+a+'"]')?.scrollIntoView({block:'center'})
  }
  async function run(v,a,id){
    if(!v?.edit||v.busy)return
    v.busy=true
    try{await act(v,a,id)}catch(err){toast(v,error(err))}finally{v.busy=false}
  }
  function wire(v){
    const h=v.host
    h.addEventListener('click',ev=>{
      const b=ev.target.closest('[data-v]')
      if(!b)return
      ev.preventDefault()
      ev.stopPropagation()
      run(v,b.dataset.v,b.dataset.i)
    })
    h.addEventListener('change',ev=>{
      const el=ev.target,d=el.dataset
      if(d.vCheck||d.vSelect)run(v,d.vCheck||d.vSelect,d.vCheck?d.i:el.value)
      if(d.num){
        try{
          L.bind(v,el)
          // Keep the next time or text field in place when focus moves between cues.
          if(el.closest('.vl-time'))el.value=L.seconds(L.ms(el.value))
          else render(v)
        }catch(err){render(v);toast(v,error(err))}
      }
    })
    h.addEventListener('input',ev=>{
      if(ev.target.dataset.bind)L.bind(v,ev.target)
      if(ev.target.dataset.review!==undefined)v.comment=ev.target.value
    })
  }
  // Only compact the floating guide while it overlaps this screen's action bar.
  function avoidOverlap(v){
    const guide=document.getElementById('flow-guide')?.shadowRoot
    const launch=guide?.querySelector('#launch')
    if(!launch||!v.host.isConnected)return
    const style=document.createElement('style')
    style.textContent='#launch{bottom:98px;right:14px;padding:12px} #launch [data-launch-label]{display:none}'
    guide.append(style)
    launch.setAttribute('aria-label',t('操作助手','Assistant'))
    const watch=new ResizeObserver(()=>{
      if(!v.host.isConnected){watch.disconnect();style.remove();return}
      style.disabled=!v.host.getClientRects().length
    })
    watch.observe(v.host)
    const stop=new MutationObserver(()=>{
      if(v.host.isConnected)return
      watch.disconnect();stop.disconnect();style.remove()
    })
    stop.observe(v.host.parentElement,{childList:true})
  }
  function promotionHeader(v){
    const content=document.getElementById('content')
    const subnav=document.getElementById('subnav')
    if(!content||!subnav)return
    const studio=v.host.getRootNode().host
    if(!studio)return
    const tag=document.createElement('style')
    tag.textContent='body[data-fco-route=fc-materials] #content:has(>#fc-content:not([hidden])) #context .badge{display:none!important}'
    document.head.append(tag)
    const end=new MutationObserver(()=>{
      if(v.host.isConnected)return
      end.disconnect()
      tag.remove()
    })
    end.observe(v.host.parentElement,{childList:true})
    requestAnimationFrame(()=>{
      if(!v.host.isConnected)return
      const top=document.querySelector('.site-header')?.getBoundingClientRect().bottom||0
      const delta=subnav.getBoundingClientRect().top-top-10
      if(delta>0)content.scrollBy({top:delta,behavior:'instant'})
    })
  }
  // A previous workspace can be reopened only when it contains this owner's work.
  // A new visit always starts on the current catalogue entry.
  function mount(container,ctx,mode,native,history=false){
    const old=views.get(container)
    const scope=identity(ctx)
    if(history)delete scope.listing
    if(old?.host.isConnected&&old.initial===mode&&old.native===native&&JSON.stringify(scope)===JSON.stringify(old.scope))return
    const previous=old?flush(old).catch(()=>{}):null
    old?.host.remove()
    const host=document.createElement('section')
    host.className='vi-panel vl'
    host.dataset.noI18n=''
    if(native){native.hidden=true;native.dataset.viCovered=''}
    container.append(host)
    const root=container.getRootNode()
    const parent=root===document?document.head:root
    if(!parent.querySelector('link[data-vl-css]')){
      const link=document.createElement('link')
      link.rel='stylesheet';link.href=css;link.dataset.vlCss=''
      parent.append(link)
    }
    const standalone=mode==='standalone'
    const v={ctx,scope,host,native,standalone,history,initial:mode,mode:standalone?'story':mode,index:0,
      send:(action,body)=>request(scope,action,body),touch:()=>touches(v),
      go:async next=>{
        await flush(v)
        if(standalone||v.history){v.mode=next;render(v)}
        else root.querySelector('[data-step="'+(next==='story'?5:6)+'"]')?.click()
      }}
    views.set(container,v)
    host.textContent=t('正在读取视频资料…','Loading video assets…')
    ;(async()=>{
      await previous
      const film=L.film(ctx)
      v.state=await v.send('state',{film})
      if(ctx.sample&&!history){
        const path=[ctx.entry,ctx.platform,ctx.productId].map(encodeURIComponent).join('/')
        const old=await fetch('/api/video-generation/'+path,{cache:'no-store'}).then(r=>r.ok?r.json():null).catch(()=>null)
        if(old?.draft||old?.versions?.length||old?.adoptedId)v.legacy=old
      }
      v.original=v.state.archive.find(f=>f.id===v.state.current[0])
      v.photos=await L.album(ctx,v.state.preset,v.send)
      v.latest=L.input(ctx,v.state.preset,v.photos,v.state.exactTiming)
      if(v.state.exactTiming&&host.isConnected){
        host.classList.add('vl-timed')
        listingAction(root,ctx)
      }
      v.cache='fc.video.draft.'+v.state.p
      let local
      try{local=JSON.parse(localStorage.getItem(v.cache))}catch{}
      const draft=local?.revision===v.state.revision?local.draft:v.state.draft
      v.index=draft?.index||0
      use(v,draft?.edit||L.load(v,v.state.active))
      if(draft&&draft!==v.state.draft)v.touch()
      if(v.edit.review||v.edit.note||v.edit.range)v.ai=true
      const pending=v.state.exactTiming&&!draft&&v.state.proposals.find(q=>q.status==='pending'&&q.board_id===v.edit.board)
      if(pending){
        const {feedback,shot_ids,allowed_fields,video_id}=pending.scope
        Object.assign(v.edit,{note:feedback,range:shot_ids,fields:allowed_fields,video:video_id,feedback:pending.feedback_id})
        const source=v.state.feedback.find(r=>r.feedback_id===pending.feedback_id)
        if(source){
          const film=v.state.videos.find(f=>f.id===source.video_id)
          v.edit.review=[film?.version,source.at_ms==null?'':(source.at_ms/1000).toFixed(2)+' s',
            source.shot_ids.join(', '),source.feedback].filter(Boolean).join(' · ')
          v.edit.reviewSource={film:source.video_id,board:source.board_id,at:source.at_ms,shots:source.shot_ids}
        }
        v.index=Math.max(0,v.edit.creative.shots.findIndex(s=>pending.changes.some(c=>c.shot_ids.includes(s.shot_id))))
        v.ai=false
      }
      if(v.state.exactTiming&&mode==='film'&&v.state.selected)v.filmId=v.state.selected
      wire(v)
      render(v)
      if(pending&&v.mode==='story')v.host.querySelector('[data-comparison]')?.scrollIntoView({block:'center'})
      if(!standalone)avoidOverlap(v)
      if(!standalone&&ctx.entry==='promotion')promotionHeader(v)
    })().catch(()=>{
      host.textContent=t('视频资料读取失败，请刷新重试。','Could not open the video. Refresh to try again.')
    })
  }
  async function preview(video,ctx){
    if(!video)return
    const token=L.key()
    video.dataset.vlPreview=token
    const thumb=video.closest('.v130-media')?.querySelector('[data-film-thumb]')
    if(thumb)thumb.disabled=true
    try{
      const s=await request(identity(ctx),'state',{film:L.film(ctx)})
      if(video.dataset.vlPreview!==token||!video.isConnected)return
      const choice=[...s.videos,...s.archive].find(f=>f.id===(s.adopted||s.current[0]))
      if(s.exactTiming)listingAction(video.getRootNode(),ctx)
      if(s.exactTiming&&!choice){
        if(thumb){thumb.hidden=true;thumb.style.display='none'}
        video.pause()
        video.removeAttribute('src')
        video.removeAttribute('poster')
        video.load()
        return
      }
      if(thumb&&s.exactTiming){thumb.hidden=false;thumb.style.removeProperty('display')}
      if(!s.adopted&&ctx.intake?.includeFilm===false&&thumb){thumb.hidden=true;return}
      if(!choice)return
      if(thumb&&choice.poster)thumb.querySelector('img').src=choice.poster
      else if(thumb&&s.exactTiming&&thumb.querySelector('img'))stills(thumb,identity(ctx),choice,choice.shots.slice(0,1),[thumb.querySelector('img')])
      video.hidden=false
      video.dataset.vlApplied='true'
      if(video.getAttribute('src')!==choice.src){
        video.src=choice.src
        video.poster=choice.poster||''
        video.querySelectorAll('track').forEach(el=>el.remove())
        video.load()
      }
    }catch{
      if(thumb&&video.dataset.vlPreview===token){
        thumb.hidden=true
        video.removeAttribute('src')
        video.load()
      }
    }
    finally{if(thumb&&video.dataset.vlPreview===token)thumb.disabled=false}
  }
  document.addEventListener('toggle',ev=>{
    const dialog=ev.target
    if(dialog.id!=='listing-preview'||!dialog.open||dialog.querySelector('[data-vl-preview]'))return
    const product=window.Integration?.current(),editor=window.FlowListing
    if(!editor||editor.scope?.productId!==product?.id)return
    const ctx=FCVideoIterationModel.merchantContext(product,editor.getDraft(),'listing',()=>null)
    const movie=document.createElement('video')
    movie.hidden=true;movie.controls=true;movie.playsInline=true;movie.style.maxWidth='100%'
    dialog.querySelector('.listing-preview-images')?.after(movie)
    preview(movie,ctx)
  },true)
  Object.assign(L,{run,render,dialog,toast,change,flush,use,error,footer:(container,action)=>run(views.get(container),action)})
  window.FCVideoIteration={mount,preview}
})()
