(() => {
  'use strict'
  const L=window.FCVideoLab
  const {btn,t,esc:e,seconds:sec,media,clean,image,check,pad,box,select}=L
  const byId=(v,id)=>v.state.boards.find(b=>b.board_id===id)
  const shotLabel=(s,i)=>pad(i)+' '+clean(s.title)
  const labels={
    queued:['正在准备视频素材','Preparing assets'],running:['正在生成视频片段','Producing clips'],
    assembling:['正在合成视频','Assembling video'],partial_failed:['部分片段制作失败','Some clips failed'],
    assembly_failed:['视频合成失败','Assembly failed'],succeeded:['视频制作完成','Video ready'],
    needs_review:['任务提交结果未知，请先核对订单。','Submission unconfirmed. Check your order before proceeding.']
  }
  const retries={download:['重新下载','Retry download'],query:['重新查询','Check again'],units:['重新生成','Regenerate'],assembly:['重新合成','Retry assembly']}
  function jobs(v){
    return v.state.runs.map((r,i)=>{
      const done=r.parts.filter(p=>p.reuse||p.status==='succeeded').length
      const costs=r.parts.filter(p=>typeof p.cost==='number').map(p=>p.cost)
      const actions=r.status==='assembly_failed'?['assembly']:['query','download','units'].filter(stage=>
        r.parts.some(p=>p.retry===(stage==='units'?'generate':stage)))
      return `<section class="vl-card vl-content"><div class="vl-line">
        <b>${r.trial?t('单镜试片 · ','Trial · '):''}${t(...labels[r.status])}</b><small>${new Date(r.time).toLocaleString()}　${done} / ${r.parts.length}</small></div>
        <progress class="vl-progress" max="${r.parts.length}" value="${done}"></progress>
        ${costs.length?`<small>${t('已回报费用','Reported cost')} US$ ${costs.reduce((a,b)=>a+b,0).toFixed(4)}</small>`:''}
        <div class="vl-actions">${actions.map(stage=>btn('retry',t(...retries[stage]),i+':'+stage)).join('')}
          ${r.parts.map((p,j)=>p.check?btn('reconcile',t('核对片段 ','Verify clip ')+pad(j),i+':'+j):'').join('')}</div>
      </section>`
    }).join('')
  }
  function plan(v,b,model){
    const plan=v.state.plan
    if(!plan||plan.model!==model.id||plan.resolution!==v.res||v.changed)return ''
    const count=plan.parts.length, reuse=plan.parts.filter(u=>u.reuse).length
    const ids=b.creative.shots.map(s=>s.shot_id)
    const warnings={VIDEO_IMAGE_DIMENSIONS:['参考图每边需 300 至 6000 像素，宽高比需在 0.4 至 2.5 之间。','Images must be 300–6000 px on each side with aspect ratio 0.4–2.5.'],
      ASSET_PUBLIC_URL_REQUIRED:['所选服务要求公开图片链接，请更换图片或选择支持本地图片的服务。','Choose public images or a service that accepts local files.'],
      EXPLICIT_REDO_REQUIRED:['请明确选择重新制作的镜头。','Select the shots to regenerate.']}
    return `<div class="vl-line"><b>${plan.trial?t('单镜试片','Single shot'):t('完整视频','Full video')}</b>
      <span>${t('生成','Create')} ${count-reuse} · ${t('复用','Reuse')} ${reuse} · ${t('预计调用','Estimated calls')} ${plan.model_calls}</span></div>
      ${plan.parts.map((part,i)=>`<div class="vl-line"><span>${t('片段','Clip')} ${pad(i)} · ${sec(part.duration)} s　${t('镜头','Shots')} ${part.shots.map(s=>pad(ids.indexOf(s))).join(' / ')}</span>
        <b>${part.reuse?t('复用','Reuse'):part.shots.length>1?t('整组生成','Generate entire group'):t('生成','Generate')}</b></div>`).join('')}
      ${plan.parts.some(p=>!p.reuse&&p.shots.length>1)?`<small>${t('同组镜头将一起制作，修改其中一个镜头会重新生成整组画面。','Changing a shot regenerates the entire group shown above.')}</small>`:''}
      ${plan.blocked.map(k=>`<div class="vl-note">${warnings[k]?t(...warnings[k]):L.error(Error(k))}</div>`).join('')}
      ${plan.submitted?`<small>${t('已提交，请查看制作进度。','Submitted. See progress.')}</small>`:!plan.blocked.length?
        (!model.enabled&&plan.model_calls?`<small>${L.error(Error('CONFIG_MISSING'))}</small>`:
          btn('submit',plan.model_calls?t('确认并提交制作','Confirm production'):t('确认合成','Confirm assembly'),'','dark')):''}`
  }
  function cutPlan(v,b){
    const s=v.state,plan=s.plan,shots=b.creative.shots,target=s.inputs[b.input_id].target
    const run=s.runs.find(r=>r.board===b.board_id)
    const header=`<div class="vl-line"><h3>${t('制作计划','Production plan')} · ${e(b.version||b.creative.title)}</h3>
      <span>${shots.length} ${t('镜','shots')} · ${sec(target.duration_ms)} s · ${target.aspect_ratio} · 720p</span></div>`
    if(!s.canProduce)return header+`<p>${L.error(Error('CUT_MISMATCH'))}</p>`+btn('goStory',t('返回分镜','Back to storyboard'))
    if(run?.status==='assembly_failed')return header+`<div class="vl-line"><p>${t('暂时无法读取视频文件，请稍后重试。','The video file is unavailable. Try again shortly.')}</p>
      ${btn('retry',t('重试制作','Retry production'),s.runs.indexOf(run)+':assembly')}</div>`
    if(run?.status==='resolving')return header+`<p role="status">${t('正在核对画面、字幕与音轨…','Checking video, captions and audio…')}</p>`
    if(!plan||plan.board_id!==b.board_id)return header+`<div class="vl-line"><small>${t('分镜已确认，请核对本次制作内容。','Storyboard confirmed. Review your production details.')}</small>
      ${btn('plan',t('查看生成计划','Preview plan'),'','dark')}</div>`
    const list=plan.parts.map(part=>{
      const i=shots.findIndex(s=>s.shot_id===part.shots[0])
      return `<div class="vl-cut-item"><small>${pad(i)}</small><span>${e(shots[i].title)}</span>
        <small>${sec(part.duration)} s</small><strong>${part.reuse?t('沿用','Retain'):b.changed.length?t('更新','Update'):t('制作','Create')}</strong></div>`
    }).join('')
    return header+list+`<div class="vl-line"><small>${t('包含英文字幕与背景音乐','English captions and music included')}</small>
      ${run?`<b>${t('视频制作完成','Video ready')}</b>`:btn('submit',t('确认并提交制作','Confirm production'),'','dark')}</div>`
  }
  function production(v){
    const s=v.state,b=byId(v,s.approved?.board_id)
    if(!b||s.active!==b.board_id)return `<div class="vl-line"><span>${t('请先确认要制作的分镜。','Confirm the storyboard to produce.')}</span>${btn('goStory',t('前往分镜','Open storyboard'))}</div>`
    if(s.exactTiming)return cutPlan(v,b)
    const input=s.inputs[b.input_id],shots=b.creative.shots
    const model=s.models.find(m=>m.id===(v.model||s.plan?.model))||s.models[0]
    v.model=model.id
    v.res=v.res||s.plan?.resolution||model.resolutions.find(r=>r==='720p')||model.resolutions[0]
    const eligible=shots.map((s,i)=>[s.shot_id,shotLabel(s,i),!b.locked_shot_ids.includes(s.shot_id)&&
      s.join_next!=='must'&&shots[i-1]?.join_next!=='must']).filter(item=>item[2])
    const target=input.target
    return `<div class="vl-line"><h3>${t('制作计划','Production plan')}</h3>
      <span>${shots.length} ${t('镜','shots')} · ${sec(target.duration_ms)} s · ${target.aspect_ratio}</span></div>
      <div class="vl-grid">
        ${box(t('制作服务','Service'),select('model',s.models.map(m=>[m.id,m.label]),model.id))}
        ${box(t('清晰度','Resolution'),select('res',model.resolutions.map(r=>[r,r]),v.res))}
        ${box(t('制作范围','Scope'),select('trial',[[ '',t('完整视频','Full video')],...eligible.map(([k,label])=>[k,t('试片 ','Trial ')+label])],v.trial||''))}
      </div>
      ${!v.trial&&s.videos.some(f=>!f.trial)?`<details><summary>${t('指定需要重新制作的镜头','Force regeneration for selected shots')}</summary>
        <div class="vl-actions">${shots.map((s,i)=>check('force',i,v.force?.includes(s.shot_id),e(shotLabel(s,i)),b.locked_shot_ids.includes(s.shot_id))).join('')}</div></details>`:''}
      <div class="vl-line"><small>${t('先核对可复用的片段。查看计划不收费。','Preview the plan and reusable clips at no cost.')}</small>${btn('plan',t('查看生成计划','Preview plan'))}</div>
      ${plan(v,b,model)}`
  }
  function collection(v){
    const state=v.state
    return [...state.videos,...state.archive]
  }
  function film(v){
    const list=collection(v)
    return list.find(f=>f.id===(v.filmId||v.state.adopted||v.state.current[0]))||list[0]
  }
  const listing=v=>v.ctx?.entry==='listing' && window.FCFilmReview
  function source(v,f){
    const R=listing(v)
    if(R){
      if(f.shots)return R.archived(v.ctx,f)
      const {creative}=byId(v,f.board)
      const plan=creative.shots.filter(s=>!f.trial||s.shot_id===f.trial.shot_id)
      return R.planned(f,plan).map(s=>({...s,
        action:s.beats.map(b=>sec(b.at_ms)+' s · '+b.action).join('\n'),
        caption:creative.subtitles.filter(q=>q.shot_id===s.shot_id).map(q=>q.text).join('\n')}))
    }
    if(f.shots)return f.shots
    const b=byId(v,f.board)
    const shots=b.creative.shots.filter(s=>!f.trial||s.shot_id===f.trial.shot_id)
    let start=0
    return shots.map(s=>{
      const segment=f.segments.find(u=>u.shots.includes(s.shot_id))
      const row={...s,start,end:start+s.duration_ms/1000,segment,thumb:v.state.inputs[b.input_id].assets.find(a=>s.reference_ids.includes(a.asset_id))?.url,
        action:s.beats.map(b=>sec(b.at_ms)+' s · '+b.action).join('\n'),
        caption:b.creative.subtitles.filter(q=>q.shot_id===s.shot_id).map(q=>q.text).join('\n')}
      start=row.end
      return row
    })
  }
  const position=(s,end=false)=>s.segment?(end?s.segment.end_ms:s.segment.start_ms)/1000:(end?s.end:s.start)
  const version=(v,f)=>(f.version||t('成片 ','Video ')+(collection(v).length-collection(v).findIndex(a=>a.id===f.id)))+
    (f.trial?t(' · 单镜试片',' · Trial'):'')+(f.id===v.state.adopted?t(' · 已采用',' · Adopted'):'')
  function review(v,f){
    const list=source(v,f)
    return `<section class="vl-card vl-content"><div class="vl-line"><b>${t('审片时间线','Review timeline')}</b><span data-clock>0.00 s</span></div>
      ${f.segments?`<small>${t('标注时间为计划镜头时间，点击跳至实测片段开头。同组内的切镜位置需人工核对。','Planned shot times. Seek uses measured segment starts. Check cuts within each group manually.')}</small>`:''}
      <div class="vl-segment">${list.map((s,i)=>`<button data-v="seek" data-i="${i}">${pad(i)}<small>${s.start.toFixed(2)}–${s.end.toFixed(2)} s</small></button>`).join('')}</div>
      ${f.trial?'':`<div class="vl-line"><b>${t('修改意见','Review notes')}</b>${btn('mark',t('标记当前时间','Mark current time'))}</div>
      <div class="vl-actions">${list.map((s,i)=>check('markShot',i,v.marked?.includes(s.shot_id),pad(i))).join('')}<small data-mark>${v.mark!=null?sec(v.mark)+' s':''}</small></div>
      <textarea rows="2" data-review aria-label="${t('修改意见','Review notes')}" placeholder="${t('描述需要调整的画面或动作','Describe the changes needed')}">${e(v.comment)}</textarea>
      <div class="vl-line">
        ${btn('feedback',t('记录意见，返回分镜','Save feedback and revise'))}</div>`}
      ${v.state.feedback.filter(r=>r.video_id===f.id).map(r=>`<p>${sec(r.at_ms)} s　${e(r.feedback)}</p>`).join('')}</section>`
  }
  function listingTools(v,f) {
    const adopted=f.id===v.state.adopted
    return `<div data-review-slot></div>
      <div class="fr-tools">
        ${select('version',collection(v).map(item=>[item.id,version(v,item)]),f.id)}
        <a href="${media(f.src)}" download="${e(v.ctx.product.sku||'video')}-${v.ctx.platform}.mp4">${t('下载 MP4','Download MP4')}</a>
        ${btn('source',t('查看对应分镜','Source shots'))}
        ${btn(v.state.exactTiming?'editSource':'goStory',t('修改分镜','Edit storyboard'))}
        ${btn('make',v.state.exactTiming?t('查看制作计划','View production plan'):t('制作新版本','New version'))}
        ${f.trial?'':btn('adopt',adopted?t('已采用','Adopted'):t('采用并在详情页展示','Use on product page'),'','dark',adopted)}
      </div>
      <div class="fr-meta"><span data-review-info></span>${f.music?'<span>'+e(f.music)+'</span>':''}</div>`
  }
  function listingPlayer(v,f) {
    const R=listing(v),shots=source(v,f)
    const cues=f.board&&!f.shots?byId(v,f.board).creative.subtitles:[]
    const root=v.host.querySelector('[data-review-slot]')
    if(!shots.length||!media(f.src))return
    R.mount(root,{film:f,shots,scope:v.scope,resume:v.seekTo,reviewPrompt:f.reviewPrompt,exactTiming:v.state.exactTiming,
      notes:v.state.feedback.filter(n=>n.video_id===f.id).map(n=>({atMs:n.at_ms,text:n.feedback})),
      onTime:time=>v.seekTo=time,
      metadata:video=>{
        const w=video.videoWidth,h=video.videoHeight
        const gcd=(a,b)=>b?gcd(b,a%b):a
        const d=gcd(w,h)
        v.host.querySelector('[data-review-info]').textContent=[
          w/d+':'+h/d,w+' × '+h,f.fps?Number(f.fps.toFixed(2))+' fps':'',shots.length+t(' 镜',' shots')
        ].filter(Boolean).join(' · ')
      },
      caption:(shot,elapsed)=>{
        const ms=elapsed*shot.duration_ms/(shot.end-shot.start)
        return cues.find(c=>c.shot_id===shot.shot_id && c.in_ms<=ms && ms<c.out_ms)?.text||''
      },
      error:L.error,
      save:async record=>{
        if(v.busy)throw Error('BUSY')
        v.busy=true
        try{return await feedback(v,f,record)}finally{v.busy=false}
      }})
  }
  function finished(v){
    const f=film(v),s=v.state
    const pending=s.exactTiming&&s.approved?.board_id===s.active&&!s.videos.some(item=>item.board===s.active)
    const plan=`<details class="vl-card" data-open="making" ${v.making||!f||pending?'open':''}><summary>${t('视频制作计划','Production plan')}</summary><div class="vl-content">${production(v)}</div></details>`
    if(s.exactTiming){
      if(!f)return plan
      return pending?plan+listingTools(v,f):listingTools(v,f)+plan
    }
    if(!f)return plan+jobs(v)
    if(listing(v))return listingTools(v,f)+jobs(v)+plan
    const shots=source(v,f),adopted=f.id===s.adopted
    return `<section class="vl-card vl-split vl-film">
      <div class="vl-screen"><video controls playsinline preload="metadata" src="${media(f.src)}" poster="${media(f.poster)}"></video><div class="vl-caption"></div></div>
      <div class="vl-content"><div class="vl-line"><h3>${t('成片信息','Video details')}</h3>
        ${select('version',collection(v).map(item=>[item.id,version(v,item)]),f.id)}</div>
        <dl><dt>${t('时长','Length')}</dt><dd data-duration>${f.duration.toFixed(2)} s</dd>
        <dt>${t('比例','Aspect ratio')}</dt><dd data-ratio>${f.w>f.h?'16:9':'9:16'}</dd>
        <dt>${t('分辨率','Resolution')}</dt><dd data-size>${f.w&&f.h?f.w+' × '+f.h:'—'}</dd>
        ${f.fps?`<dt>${t('帧率','Frame rate')}</dt><dd>${Number(f.fps.toFixed(2))} fps</dd>`:''}
        <dt>${t('镜头数量','Shots')}</dt><dd>${shots.length}</dd>
        ${f.music?`<dt>${t('背景音乐','Music')}</dt><dd>${e(f.music)}</dd>`:''}</dl>
        <div class="vl-actions"><a href="${media(f.src)}" download="${e(v.ctx.product.sku||'video')}-${v.ctx.platform}.mp4">${t('下载 MP4','Download MP4')}</a>
          ${btn('source',t('查看对应分镜','Source shots'))}</div>
        <div class="vl-actions">${btn('goStory',t('修改分镜','Edit storyboard'))}${btn('make',t('制作新版本','New version'))}</div>
        ${f.trial?'':btn('adopt',adopted?t('已采用','Adopted'):v.ctx.entry==='listing'?t('采用并在详情页展示','Use on product page'):t('采用为推广素材','Use for promotion'),'','dark',adopted)}
      </div></section>${jobs(v)}${plan}${review(v,f)}`
  }
  function player(v){
    const root=v.host,video=root.querySelector('video'),f=film(v)
    if(f&&listing(v))return listingPlayer(v,f)
    if(!video||!f)return
    const shots=source(v,f)
    video.onloadedmetadata=()=>{
      const width=video.videoWidth,height=video.videoHeight
      const gcd=(a,b)=>b?gcd(b,a%b):a
      const divisor=gcd(width,height)
      root.querySelector('[data-size]').textContent=width+' × '+height
      root.querySelector('[data-ratio]').textContent=width/divisor+':'+height/divisor
      root.querySelector('[data-duration]').textContent=(Math.round(video.duration*100)/100).toFixed(2)+' s'
      if(v.seekTo)video.currentTime=v.seekTo
    }
    video.onerror=()=>L.toast(v,t('无法播放此视频，请检查文件。','This video is unavailable. Check the file.'))
    video.ontimeupdate=()=>{
      const at=video.currentTime
      v.seekTo=at
      root.querySelector('[data-clock]').textContent=at.toFixed(2)+' s'
      root.querySelectorAll('[data-v=seek]').forEach((el,i)=>el.classList.toggle('active',position(shots[i])<=at&&at<position(shots[i],true)))
      if(f.shots)return
      const b=byId(v,f.board),cue=b.creative.subtitles.find(q=>{
        const shot=shots.find(s=>s.shot_id===q.shot_id)
        return shot&&at*1000>=shot.start*1000+q.in_ms&&at*1000<shot.start*1000+q.out_ms
      })
      root.querySelector('.vl-caption').textContent=cue?.text||''
    }
  }
  async function feedback(v,f,record){
    const comment=record?.text??v.comment
    if(!comment?.trim())throw Error('NO_REQUEST')
    const time=record?.atMs??v.mark??Math.round(v.host.querySelector('video').currentTime*1000)
    const body={board_id:f.board||f.id,at_ms:time,shot_ids:record?.shotIds||v.marked||[],feedback:v.state.exactTiming?comment:comment.trim()}
    if(f.board&&v.state.draft&&!confirm(t('从此成片对应的分镜继续？当前草稿将被替换。','Continue from the source storyboard and replace the current draft?')))return false
    await L.change(v,'feedback',{body,id:f.id})
    if(f.board)L.use(v,L.load(v,f.board))
    const d=v.edit
    const shots=source(v,f)
    const numbers=shots.flatMap((s,i)=>body.shot_ids.includes(s.shot_id)?[pad(i)]:[])
    const note=version(v,f)+' · '+(listing(v)?listing(v).clock(time/1000):sec(time)+' s')+(numbers.length?' · '+t('镜头 ','Shots ')+numbers.join(', '):'')+'　'+body.feedback
    d.review=note
    d.note=v.state.exactTiming?body.feedback:f.shots&&d.source!==f.id?t('以下意见针对所选成片。请按内容定位，镜头序号以来源视频为准。','Use the visual description to locate the change. Numbers refer to the source film.')+' '+note:note
    d.reviewSource={film:f.id,board:f.board||f.id,editing:d.board||v.state.preset.revision,at:time,shots:body.shot_ids}
    d.range=body.shot_ids.filter(id=>d.creative.shots.some(s=>s.shot_id===id)&&!d.locks.includes(id))
    if(f.board){d.video=f.id;d.feedback=v.state.feedback[0].feedback_id}
    v.index=Math.max(0,d.creative.shots.findIndex(s=>d.range.includes(s.shot_id)))
    v.touch()
    v.ai=true
    await v.go('story')
  }
  function sourceView(v,f){
    const b=byId(v,f.board)
    const picture=(s,i)=>{
      if(!listing(v))return image(s.thumb)
      const img=v.host.querySelectorAll('.fr-picture img')[i]
      return img?.naturalWidth?img.outerHTML:''
    }
    L.dialog(v,`<h3>${e(version(v,f))} · ${t('对应分镜','Source storyboard')} · ${f.duration.toFixed(2)} s</h3>
      ${source(v,f).map((s,i)=>`<article>${picture(s,i)}<div><b>${pad(i)}　${e(clean(s.title))} · ${s.estimate?'≈ ':''}${s.start.toFixed(2)}–${s.end.toFixed(2)} s</b>
        <p>${e(s.action)}</p><p>${e(s.caption)}</p>
        ${b?`<details><summary>${t('镜头详情','Details')}</summary><p>${[s.scene,s.camera,s.composition,s.initial_state,s.final_state,s.continuity].map(e).join('\n')}</p></details>`:''}</div></article>`).join('')}`)
  }
  async function filmAction(v,a,id){
    const s=v.state,f=film(v),video=v.host.querySelector('video')
    const active=byId(v,s.approved?.board_id)
    switch(a){
      case 'version':video?.pause();Object.assign(v,{filmId:id,seekTo:0,comment:'',marked:[],mark:null});break
      case 'seek':video.currentTime=position(source(v,f)[Number(id)]);return
      case 'source':return sourceView(v,f)
      case 'editSource':
        if(v.edit.board!==f.board){
          if((v.dirty||s.draft)&&!confirm(t('从此成片对应的分镜继续？当前草稿将被替换。','Continue from the source storyboard and replace the current draft?')))return
          L.use(v,L.load(v,f.board))
          v.index=0
          v.touch()
        }
        video?.pause()
        return v.go('story')
      case 'markShot':v.marked=L.toggle(v.marked||[],source(v,f)[id].shot_id);return
      case 'mark':{
        video.pause()
        v.mark=Math.round(video.currentTime*1000)
        v.host.querySelector('[data-mark]').textContent=sec(v.mark)+' s'
        v.marked=source(v,f).filter(s=>position(s)<=video.currentTime&&position(s,true)>video.currentTime).map(s=>s.shot_id)
        const checks=v.host.querySelectorAll('[data-v-check=markShot]')
        checks.forEach((el,i)=>el.checked=v.marked.includes(source(v,f)[i].shot_id))
        return
      }
      case 'feedback':return feedback(v,f)
      case 'adopt':
        await L.change(v,'adopt',{id:f.id,confirmed:true})
        break
      case 'make':{
        const block=v.host.querySelector('[data-open=making]')
        block.open=true
        block.scrollIntoView({block:'center'})
        return
      }
      case 'model':v.res=s.models.find(m=>m.id===id).resolutions.at(0);v.model=id;v.changed=true;break
      case 'res':case 'trial':v[a]=id;v.changed=true;break
      case 'force':v.force=L.toggle(v.force||[],active.creative.shots[Number(id)].shot_id);v.changed=true;break
      case 'plan':
        await L.change(v,'plan',{confirmation:s.approved.confirmation_id,shot:v.trial,
          options:{model:v.model,resolution:v.res,force_shot_ids:v.trial?[]:v.force||[]}})
        v.changed=false
        break
      case 'submit':{
        const count=s.plan.model_calls
        if(!confirm(s.exactTiming?t('确认按当前分镜制作完整视频？','Produce the full video from this storyboard?'):count?t('将提交 '+count+' 次视频生成请求，按服务商实际用量计费。确认提交？','Submit '+count+' paid generation requests? Charges depend on usage.'):
          t('使用可复用片段合成视频？','Assemble from reusable clips?')))return
        await L.change(v,'submit',{authorized:true,key:L.key(),id:s.plan.plan_id})
        if(s.exactTiming){v.making=false;v.seekTo=0;v.filmId=v.state.selected}
        break
      }
      case 'retry':case 'reconcile':{
        const [index,stage]=id.split(':'),r=s.runs[index]
        const order={id:r.id,p:r.p,key:L.key(),authorized:true}
        if(a==='retry'){
          const units=r.parts.filter(p=>p.retry===(stage==='units'?'generate':stage)).map(p=>p.id)
          if(!confirm(stage==='units'?t('重新生成失败的片段将产生费用，确认提交？','Regenerating failed clips incurs charges. Continue?'):t('继续处理已有任务？','Resume this job?')))return
          await L.change(v,a,{...order,retry:{stage,unit_ids:units}})
        }else{
          const task=prompt(t('请输入服务商已确认的订单号以恢复查询。','Enter the confirmed provider order number to resume.'))
          if(!task)return
          await L.change(v,a,{...order,attempt:r.parts[stage].check,task})
        }
        break
      }
      default:return
    }
    L.render(v)
  }
  Object.assign(L,{finished,player,filmAction,source,position})
})()
