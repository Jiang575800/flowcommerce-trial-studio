(() => {
  'use strict'
  const R=window.FCFilmReview
  const url=new URL('review.css',document.currentScript.src).href
  const {clock,number}=R
  const t=(zh,en)=>window.UII18n?.locale==='en'?en:window.UII18n?.locale==='zh-Hant'?window.UII18n.toT(zh):zh
  const icons={
    play:'M5 4Q5 2 7 3L20 11Q22 12 20 13L7 21Q5 22 5 20Z',pause:'M5 4H9V20H5ZM15 4H19V20H15Z',
    mark:'M19 20.5L12 16L5 20.5V4.5Q5 3 7 3H17Q19 3 19 4.5ZM9 9.5H15M12 6.5V12.5',
    time:'M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12ZM12 6V12H16',close:'M6 6L18 18M18 6L6 18',
    choose:'M2.5 6.5L5 9L9 4.5M12.5 7H21M2.5 16.5L5 19L9 14.5M12.5 17H21',
    prev:'M15 6L9 12L15 18',next:'M9 6L15 12L9 18',full:'M4 9V4H9M15 4H20V9M20 15V20H15M9 20H4V15',
    sound:'M3 9H7L12 5V19L7 15H3ZM15 9Q18 12 15 15M18 6Q24 12 18 18',mute:'M3 9H7L12 5V19L7 15H3ZM16 9L22 15M22 9L16 15'
  }
  const icon=name=>'<svg viewBox="0 0 24 24" aria-hidden="true" fill="'+(['play','pause'].includes(name)?'currentColor':'none')+
    '" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[name]+'"/></svg>'
  const label=k=>({
    play:t('播放','Play'),pause:t('暂停','Pause'),mute:t('静音','Mute'),sound:t('取消静音','Unmute'),full:t('全屏','Full screen'),
    prev:t('上一组镜头','Previous shots'),next:t('下一组镜头','Next shots')
  })[k]
  const button=(name,body,aria='')=>'<button type="button" class="fr-'+name+'" '+(aria?'aria-label="'+aria+'"':'')+'>'+body+'</button>'
  const toggle=name=>button(name,icon(name),label(name))
  const multi=on=>on?t('完成选择','Done'):t('多选镜头','Select shots')
  const format=(s)=> (s.estimate?'≈ ':'')+s.start.toFixed(2)+'–'+s.end.toFixed(2)+' s'
  const links=indices=>indices.length>3?t('已选 '+indices.length+' 个镜头',indices.length+' shots selected'):
    t('镜头 ',indices.length===1?'Shot ':'Shots ')+indices.map(number).join(t('、',', '))
  const choose=t=>icon('choose')+'<span>'+multi(t)+'</span>'
  function markup(trial) {
    return `<div class="fr-sheet `+ (trial?'fr-trial':'') +`">
      <div class="fr-player">
        <div class="fr-frame"><video playsinline preload="metadata"></video><div class="fr-caption"></div></div>
        <div class="fr-bar">
          ${toggle('play')}<span class="fr-now"></span>
          <input type="range" class="fr-range" aria-label="${t('播放位置','Playback position')}" min="0" step="any" value="0">
          <span class="fr-total"></span>
          <div class="fr-volume">${button('audio',icon('sound'),label('mute'))}
            <input type="range" aria-label="${t('音量','Volume')}" min="0" max="1" step="0.01" value="1">
          </div>${toggle('full')}
        </div>
      </div>
      ${trial?'':`<div class="fr-notes">
        <div class="fr-line"><strong>${t('修改意见','Review notes')}</strong>${button('mark',icon('mark')+t('标记此刻','Mark moment'))}</div>
        <div class="fr-compose">
          <div class="fr-links"><span class="fr-linked"></span>
            ${button('tag',icon('time')+'<span></span>'+icon('close'),t('取消时间标记','Remove time mark'))}
            ${button('clear',t('清除','Clear'),t('清除镜头选择','Clear shot selection'))}
          </div>
          <textarea rows="2" maxlength="2000" aria-label="${t('修改意见','Review notes')}" placeholder="${t('描述需要调整的画面或动作…','Describe the visual or action to change…')}"></textarea>
        </div>
        <div class="fr-line"><span role="status" class="fr-error"></span>${button('save',t('记录意见，返回分镜','Save and revise storyboard'))}</div>
      </div>`}
      <section class="fr-timeline">
        <div class="fr-head"><strong>${t('审片时间线','Review timeline')}</strong>
          <div class="fr-detail"><span class="fr-name"></span><span class="fr-length"></span></div>
          ${trial?'':button('multi',choose(false))}
        </div>
        <div class="fr-reel">${toggle('prev')}<div class="fr-shots" role="group" aria-label="${t('镜头缩略图','Shot thumbnails')}"></div>${toggle('next')}</div>
      </section>
      <div class="fr-history"></div>
    </div>`
  }
  const memory=new Map()
  function session(key) {
    let note=memory.get(key)
    if(!note) {
      try{note=JSON.parse(sessionStorage.getItem('fc.review.'+key))}catch{}
      if(!note||!Array.isArray(note.ids)||typeof note.text!=='string')note={text:'',ids:[]}
    }
    memory.delete(key)
    if(memory.size>=40)memory.delete(memory.keys().next().value)
    memory.set(key,note)
    return note
  }
  function remember(key,d) {
    try{
      const id='fc.review.'+key
      if(!d.text&&!d.ids.length&&d.mark==null)sessionStorage.removeItem(id)
      else sessionStorage.setItem(id,JSON.stringify(d))
    }catch{/* In-memory edits remain available when storage is disabled. */}
  }
  function mount(root,options) {
    const {film,shots,scope,notes=[],save}=options
    const key=R.key(scope,film)
    const shadow=root.getRootNode()
    const parent=shadow===document?document.head:shadow
    if(!parent.querySelector('link[data-fr-css]')){
      const style=document.createElement('link')
      style.href=url;style.rel='stylesheet';style.dataset.frCss=''
      parent.append(style)
    }
    root.classList.add('fr-review')
    root.dataset.noI18n=''
    root.innerHTML=markup(film.trial)
    const q=name=>root.querySelector('.fr-'+name)
    const video=root.querySelector('video'),input=root.querySelector('textarea'),slider=q('range')
    const player=q('player'),reel=q('reel'),strip=q('shots')
    const draft=session(key)
    let duration=film.duration, current=-1, time=0, multiMode=false, offset=0, count=0, animation=0, closed=false
    const rows=shots.map(shot=>({...shot}))
    const names=rows.map((s,i)=>R.title(film,s,i,t))
    function jump(seconds) {
      video.pause()
      const next=Math.min(duration,Math.max(0,seconds))
      video.currentTime=next
      update(next,true)
    }
    const buttons=rows.map((s,i)=>{
      const btn=document.createElement('button')
      btn.type='button'
      btn.className='fr-shot'
      btn.innerHTML='<span class="fr-picture"><img alt=""><span class="fr-check"></span></span><span>'+number(i)+'</span>'
      btn.onclick=()=>{
        if(!multiMode)return jump(s.start)
        video.pause()
        const id=s.shot_id
        if(draft.ids.includes(id))draft.ids=draft.ids.filter(k=>k!==id)
        else draft.ids.push(id)
        if(draft.ids.length===1)draft.anchor=rows.find(r=>r.shot_id===draft.ids[0]).start
        syncNotes()
      }
      strip.append(btn)
      return btn
    })
    function times() {
      q('total').textContent=clock(duration)
      slider.max=duration
      buttons.forEach((b,i)=>{
        const name=number(i)+' · '+names[i]+'　'+format(rows[i])
        b.setAttribute('aria-label',name);b.title=name
      })
    }
    function reveal(follow) {
      if(follow&&(current<offset||current>=offset+count))offset=current-Math.floor(count/2)
      offset=Math.max(0,Math.min(offset,rows.length-count))
      buttons.forEach((btn,i)=>btn.hidden=i<offset||i>=offset+count)
      strip.style.setProperty('--count',count)
      q('prev').hidden=q('next').hidden=count===rows.length
      q('prev').disabled=offset===0
      q('next').disabled=offset+count>=rows.length
    }
    function layout() {
      const width=reel.clientWidth
      const coarse=matchMedia('(pointer:coarse)').matches
      const item=coarse?56:53
      count=width+8>=item*rows.length?rows.length:Math.max(1,Math.floor((width-(coarse?100:64)+8)/item))
      reveal(true)
    }
    const selected=()=>rows.flatMap((s,i)=>draft.ids.includes(s.shot_id)?[i]:[])
    function syncNotes() {
      if(!input)return
      const indices=selected()
      q('linked').textContent=indices.length?links(indices):multiMode?t('请选择镜头','Select shots'):links([current])
      q('tag').hidden=draft.mark==null
      q('tag').querySelector('span').textContent=draft.mark==null?'':clock(draft.mark)
      q('clear').hidden=!indices.length||!!draft.implicit
      q('multi').setAttribute('aria-pressed',String(multiMode))
      q('multi').querySelector('span').textContent=multi(multiMode)
      strip.classList.toggle('fr-choosing',multiMode)
      buttons.forEach((b,i)=>{
        const picked=indices.includes(i)
        b.classList.toggle('fr-picked',picked&&!draft.implicit)
        if(multiMode)b.setAttribute('aria-pressed',String(picked))
        else b.removeAttribute('aria-pressed')
      })
      remember(key,draft)
    }
    function update(seconds,force=false) {
      if(closed)return
      time=seconds
      options.onTime?.(seconds)
      slider.value=seconds
      slider.style.setProperty('--pct',Math.min(100,100*seconds/duration)+'%')
      const stamp=clock(seconds)
      if(stamp!==q('now').textContent){q('now').textContent=stamp;slider.setAttribute('aria-valuetext',stamp)}
      const i=R.at(rows,seconds)
      if(options.caption) {
        const caption=options.caption(rows[i],seconds-rows[i].start)
        if(q('caption').textContent!==caption)q('caption').textContent=caption
      }
      if(i===current&&!force)return
      buttons[current]?.removeAttribute('aria-current')
      current=i
      buttons[i].setAttribute('aria-current','true')
      q('name').textContent=number(i)+' · '+names[i]
      q('name').title=names[i]
      q('length').textContent=format(rows[i])
      reveal(true)
      if(input&&!draft.ids.length&&!multiMode)q('linked').textContent=links([current])
    }
    const togglePlay=()=>{
      if(!video.paused){video.pause();return}
      if(multiMode){multiMode=false;syncNotes()}
      if(video.ended)jump(0)
      reveal(true)
      video.play().catch(err=>{if(!closed&&err.name!=='AbortError')fail()})
    }
    function fail(){
      video.controls=true
      const message=t('无法播放此视频，请检查文件。','Cannot play the video. Check the file.')
      if(input)q('error').textContent=message
      else video.setAttribute('aria-label',message)
    }
    function tick(){
      if(closed||video.paused)return
      update(video.currentTime)
      animation=requestAnimationFrame(tick)
    }
    function playback(){
      const mode=video.paused?'play':'pause'
      q('play').innerHTML=icon(mode)
      q('play').setAttribute('aria-label',label(mode))
      cancelAnimationFrame(animation)
      if(video.paused)update(video.currentTime)
      else tick()
    }
    video.onplay=video.onpause=playback
    video.ontimeupdate=video.onseeked=video.onseeking=()=>update(video.currentTime)
    video.onerror=fail
    video.onclick=q('play').onclick=togglePlay
    slider.oninput=()=>jump(Number(slider.value))
    q('prev').onclick=()=>{video.pause();offset-=count;reveal(false)}
    q('next').onclick=()=>{video.pause();offset+=count;reveal(false)}
    const volume=q('volume').querySelector('input')
    q('audio').onclick=()=>{if(!video.volume)video.volume=1;video.muted=!video.muted}
    volume.oninput=()=>{video.volume=Number(volume.value);video.muted=!video.volume}
    video.onvolumechange=()=>{
      const muted=video.muted||!video.volume
      volume.value=muted?0:video.volume
      q('audio').innerHTML=icon(muted?'mute':'sound')
      q('audio').setAttribute('aria-label',label(muted?'sound':'mute'))
    }
    q('full').onclick=async()=>{
      try{
        if(document.fullscreenElement)await document.exitFullscreen()
        else if(player.requestFullscreen)await player.requestFullscreen()
        else video.webkitEnterFullscreen()
      }catch{video.controls=true}
    }
    if(input) {
      const pin=()=>{
        if(draft.ids.length===0){draft.ids=[rows[current].shot_id];draft.anchor=time}
      }
      if(options.reviewPrompt&&!draft.text&&!draft.ids.length&&draft.mark==null&&!notes.length){
        const seen='fc.review.prompt.'+film.id
        try{
          if(!localStorage.getItem(seen)){
            draft.text=options.reviewPrompt
            localStorage.setItem(seen,'1')
            remember(key,draft)
          }
        }catch{/* Draft storage is optional. */}
      }
      input.value=draft.text
      input.oninput=()=>{
        draft.text=input.value
        q('error').textContent=''
        if(!draft.text.trim()&&draft.implicit){draft.ids=[];draft.anchor=null;draft.implicit=false;syncNotes()}
        else if(draft.text.trim()&&!multiMode&&!draft.ids.length){pin();syncNotes()}
        else remember(key,draft)
      }
      q('mark').onclick=()=>{
        video.pause();update(video.currentTime)
        if(draft.singleMark&&!multiMode&&!draft.text.trim()){
          draft.ids=[]
          draft.anchor=null
        }
        draft.implicit=false
        draft.singleMark=!draft.ids.length
        draft.mark=time
        if(!(options.exactTiming&&multiMode&&draft.ids.length)&&!draft.ids.includes(rows[current].shot_id))draft.ids.push(rows[current].shot_id)
        draft.anchor??=time
        syncNotes()
      }
      q('tag').onclick=()=>{draft.mark=null;draft.singleMark=false;syncNotes()}
      q('clear').onclick=()=>{
        draft.ids=[];draft.mark=null;draft.anchor=null;draft.singleMark=false;multiMode=false
        // Keep typed feedback tied to this shot even when the explicit selection is cleared.
        if(input.value.trim()){pin();draft.implicit=true}
        syncNotes()
      }
      q('multi').onclick=()=>{
        video.pause()
        multiMode=!multiMode
        draft.singleMark=false;draft.implicit=false
        if(!options.exactTiming&&(multiMode||draft.text.trim()))pin()
        syncNotes()
      }
      q('save').onclick=async()=>{
        const text=input.value.trim()
        if(!text){q('error').textContent=t('请填写意见','Enter review notes.');input.focus();return}
        if(multiMode&&!selected().length){q('error').textContent=t('请选择镜头','Select a shot.');return}
        pin()
        const note={text:options.exactTiming?input.value:text,atMs:Math.round((draft.mark??draft.anchor??time)*1000),shotIds:selected().map(i=>rows[i].shot_id)}
        video.pause()
        const toolbar=root.parentElement.querySelector('.fr-tools')
        if(toolbar)toolbar.inert=true
        q('notes').inert=true
        try{
          if(await save(note)===false)return
          memory.delete(key);remember(key,{ids:[]})
        }catch(error){
          q('error').textContent=options.error?.(error)||t('意见未保存，请重试。','Could not save. Try again.')
        }finally{
          if(toolbar)toolbar.inert=false
          q('notes').inert=false
        }
      }
    }
    for(const note of notes){
      const btn=document.createElement('button')
      btn.type='button'
      btn.textContent=clock(note.atMs/1000)+'　'+note.text
      btn.onclick=()=>jump(note.atMs/1000)
      q('history').append(btn)
    }
    let stopFrames
    const imgs=buttons.map(b=>b.querySelector('img'))
    function frames(){
      stopFrames?.()
      stopFrames=R.thumbnails({key,film,rows,imgs,t})
    }
    const resize=new ResizeObserver(layout)
    resize.observe(reel)
    const watch=new MutationObserver(()=>{
      if(root.isConnected&&root.contains(video)&&!shadow.host?.hidden&&!root.closest('[hidden]'))return
      closed=true
      watch.disconnect();resize.disconnect();stopFrames?.()
      cancelAnimationFrame(animation)
      video.onpause=video.onplay=video.onloadedmetadata=video.onerror=null
      video.pause()
      video.removeAttribute('src');video.load()
    })
    watch.observe(shadow,{childList:true,subtree:true})
    if(shadow.host)watch.observe(shadow.host,{attributes:true,attributeFilter:['hidden']})
    video.onloadedmetadata=()=>{
      if(closed||!Number.isFinite(video.duration)||video.duration<=0)return
      const measured=video.duration
      if(rows.every(r=>r.estimate&&(!r.segment||r.segment.planned))&&Math.abs(measured-duration)>.001) {
        const scale=measured/duration
        for(const row of rows){row.start*=scale;row.end*=scale}
      }
      duration=measured
      options.metadata?.(video)
      root.classList.toggle('fr-vertical',video.videoHeight>video.videoWidth)
      times();update(video.currentTime,true)
      if(options.resume>0)jump(options.resume)
      if(!film.shots)frames()
    }
    root.classList.toggle('fr-vertical',film.vertical||film.h>film.w)
    times();layout();update(0,true);syncNotes()
    if(film.shots)frames()
    if(film.poster)video.poster=film.poster
    video.src=film.src
  }
  Object.assign(R,{mount,links})
})()
