(() => {
  'use strict'
  const L=window.FCVideoLab
  const {esc:e,t,clean,media,seconds:sec,ms,total,key,pad,retime,assetKey}=L
  const btn=(a,label,i='',cls='',disabled=false)=>`<button type="button" data-v="${a}" data-i="${e(i)}" class="${cls}" ${disabled?'disabled':''}>${e(label)}</button>`
  const options=(items,val)=>items.map(([k,label])=>`<option value="${e(k)}" ${val===k?'selected':''}>${e(label)}</option>`).join('')
  const select=(name,items,val)=>`<select aria-label="${e(name)}" data-v-select="${name}">${options(items,val)}</select>`
  const box=(label,control,cls='')=>`<label class="vl-field ${cls}"><span>${label}</span>${control}</label>`
  const field=(label,name,val,rows=0,disabled=false)=>box(label,rows?
    `<textarea data-bind="${name}" rows="${rows}" ${disabled?'disabled':''}>${e(val)}</textarea>`:
    `<input data-bind="${name}" value="${e(val)}" ${disabled?'disabled':''}>`)
  const number=(label,name,n,min=0,step=.01,disabled=false)=>box(label,
    `<input type="number" data-num="${name}" min="${min}" step="${step}" value="${sec(n)}" ${disabled?'disabled':''}>`)
  const check=(a,i,checked,label,disabled=false)=>`<label class="vl-check"><input type="checkbox" data-v-check="${a}" data-i="${i}" ${checked?'checked':''} ${disabled?'disabled':''}>${label}</label>`
  const image=(url,label='')=>media(url)?`<img src="${media(url)}" alt="${e(label)}">`:''
  const photo=(v,s)=>v.edit.input.assets.find(a=>s.reference_ids.includes(a.asset_id))||
    v.edit.input.assets.find(a=>a.role==='core')||v.edit.input.assets[0]
  const frame=(v,s)=>!s.reference_ids.length&&v.state.archive.find(a=>a.id===v.edit.source)?.shots.find(a=>a.shot_id===s.shot_id)?.thumb
  const attributes={
    name:['商品名称','Product'],brand:['品牌','Brand'],category:['品类','Category'],color:['颜色','Color'],
    specifications:['规格','Specifications'],description:['已保存文案','Saved copy'],usage:['使用场景','Usage'],
    instructions:['使用方法','Instructions'],package_contents:['包装说明','Contents'],sku:['SKU','SKU'],asin:['ASIN','ASIN'],
    variant:['款式','Variant'],en:['英文名称','English name'],dims:['尺寸','Dimensions'],material:['材质','Material'],
    hook:['核心卖点','Benefit'],spec:['产品规格','Specification'],modelNumber:['型号','Model'],manufacturer:['制造商','Manufacturer'],
    style:['风格','Style'],size:['尺码','Size'],weight:['净重','Net weight'],capacity:['容量','Capacity'],
    pack:['包装','Package'],idType:['编码类型','Identifier type'],gtin:['商品条码','Barcode'],brief:['商品描述','Description'],
    title:['上架标题','Listing title'],使用方式:['使用方式','How to use'],用途:['用途','Use case']
  }
  const settings=v=>{
    const {input:x,creative:c}=v.edit, {target:g,assets}=x
    const channel=g.platform==='amazon'?'Amazon':'TikTok Shop'
    const entry=g.purpose==='listing'?t('商品上架','Listing'):t('商品推广','Promotion')
    const opened=v.settings||!c.shots.length
    const num=t(assets.length+' / '+v.photos.length+' 张参考图',assets.length+' / '+v.photos.length+' references')
    return `<details class="vl-card vl-settings" data-open="settings" ${opened?'open':''}>
      <summary><b>${t('视频设置','Video settings')}</b><span>${channel} · ${entry}　${e(g.market)} / ${e(g.language.toUpperCase())}　${g.aspect_ratio}　${num}</span></summary>
      <div class="vl-content">
        <div class="vl-grid">
          ${box(t('画幅','Aspect ratio'),select('ratio',[['16:9',t('横屏','Landscape')+' 16:9'],['9:16',t('竖屏','Portrait')+' 9:16']],g.aspect_ratio))}
          ${number(t('目标时长（秒）','Target seconds'),'target',g.duration_ms,1,1)}
          ${box(t('视频语言','Video language'),select('language',[['en','English'],['zh','中文'],['ja','日本語'],['de','Deutsch'],['fr','Français'],['es','Español']],g.language))}
        </div>
        <div class="vl-line"><b>${t('商品参考图','Product references')}</b><small>${t('勾选可用图片，指定一张核心图，其余为细节图。','Select images and set a primary reference. The rest show details.')}</small></div>
        <div class="vl-photos">${v.photos.map((a,i)=>{
          const selected=assets.find(r=>assetKey(r)===assetKey(a))
          return `<div class="vl-photo ${selected?'picked':''}"><button data-v="zoom" data-i="${i}">${image(a.url)}</button>
            ${check('choose',i,selected,selected?.role==='core'?t('核心图','Primary'):t('细节图','Detail'))}
            ${selected?.role==='core'?'':btn('core',t('设为核心','Set primary'),i,'link')}</div>`
        }).join('')}</div>
        ${v.photos.unavailable?`<small>${t('部分图片无法读取，请在商品相册中核对格式。','Some images could not be read. Check the album.')}</small>`:''}
        <details><summary>${e(x.product_title)} · ${t('商品资料','Product facts')}</summary>
          <dl>${Object.entries(x.product_info).map(([k,val])=>`<dt>${e(Object.hasOwn(attributes,k)?t(...attributes[k]):clean(k))}</dt><dd>${e(clean(val))}</dd>`).join('')}</dl>
          <ul>${x.facts.map(f=>`<li>${e(clean(f.text))}</li>`).join('')}</ul>
        </details>
        ${field(t('片名','Video title'),'creative.title',clean(c.title))}
        ${field(t('创作要求','Creative direction'),'input.creative_notes',clean(x.creative_notes)||v.ctx.legacyNotes,3)}
        <details><summary>${t('商品外观与创作限制','Appearance and creative constraints')}</summary>
          ${field(t('画面要求','Visual direction'),'input.visual_brief',clean(x.visual_brief),2)}
          ${field(t('避免出现','Avoid'),'input.avoid',clean(x.avoid),2)}
          ${field(t('全片画面与连续性','Visual continuity'),'creative.global_visual',clean(c.global_visual),3)}
          <ul>${c.warnings.map(w=>`<li>${e(clean(w))}</li>`).join('')}</ul>
        </details>
        <div class="vl-line">${btn('sync',t('同步最新商品资料','Sync product details'))}
          ${v.state.exactTiming?'':btn('generate',c.shots.length?t('重新创作分镜','Recreate storyboard'):t('生成视频分镜','Generate storyboard'),'','dark')}</div>
      </div></details>`
  }
  function timeline(shots,index,title,thumb,changed=[]){
    let at=0
    return `<div class="vl-line" ${title?'':'hidden'}><h3>${title}</h3><span>${shots.length} ${t('镜','shots')} · ${sec(total({shots}))} ${t('秒','s')}</span></div>
      <div class="vl-rail">${shots.map((s,i)=>{
        const start=at
        at+=s.duration_ms
        return `<button type="button" class="vl-tile" data-v="shot" data-i="${i}" aria-pressed="${index===i}">
          ${image(thumb(s))}<span><strong>${pad(i)}　${e(clean(s.title))}</strong><small>${changed.includes(s.shot_id)?t('已修改 · ','Edited · '):''}${sec(start)}–${sec(at)} s　·　${sec(s.duration_ms)} s</small></span></button>`
      }).join('')}</div>`
  }
  function details(v,s,locked){
    const {input,creative:c}=v.edit
    const more=[['scene','场景','Scene'],['composition','景别与构图','Framing and composition'],['camera','机位与运镜','Camera and movement'],
      ['initial_state','开始画面','Opening frame'],['final_state','结束画面','Closing frame'],['continuity','镜头连续性','Continuity']]
    return `<details data-open="more" ${v.more?'open':''}><summary>${t('更多镜头详情','Shot details')}</summary>
      <fieldset ${locked?'disabled':''}>${more.map(([k,z,en])=>field(t(z,en),'shot.'+k,clean(s[k]),3)).join('')}
        ${v.state.exactTiming?'':box(t('与下一镜衔接','Join to next shot'),select('join',[['free',t('自动分组','Automatic')],['prefer',t('优先连拍','Prefer together')],['must',t('必须连拍','Keep together')],['break',t('分开制作','Separate')]],s.join_next))}
        ${field(t('外观与动作限制','Constraints'),'shot.constraints',s.constraints.map(clean).join('\n'),3)}
        ${field(t('验收要求','Review criteria'),'shot.acceptance',s.acceptance.map(clean).join('\n'),2)}
        <b>${t('关联卖点','Linked facts')}</b>
        <div class="vl-facts">${input.facts.map((f,i)=>check('fact',i,s.fact_ids.includes(f.fact_id),e(clean(f.text)))).join('')}</div></fieldset>
    </details>`
  }
  function timeField(label,name,value,disabled=false){
    return `<label class="vl-time" title="${e(label)}">
      <input type="number" inputmode="decimal" data-num="${name}" min="0" step="0.01" value="${sec(value)}" aria-label="${e(label)}" ${disabled?'disabled':''}>
      <span aria-hidden="true">${t('秒','s')}</span>
    </label>`
  }
  function actionCue(beat,i){
    const time=t('动作 '+(i+1)+' 的时间点（秒）','Action '+(i+1)+' time in seconds')
    const remove=t('删除动作时间点','Remove action cue')
    return `<div class="vl-beat">
      ${timeField(time,'beat.'+i,beat.at_ms,i===0)}
      <textarea aria-label="${t('动作','Action')} ${i+1}" data-bind="shot.beats.${i}.action" rows="2">${e(clean(beat.action))}</textarea>
      ${i?`<button type="button" data-v="removeBeat" data-i="${i}" aria-label="${remove} ${i+1}" title="${remove}">×</button>`:''}
    </div>`
  }
  function captionCue(cue,index){
    const label=t('字幕','Caption')+' '+(index+1)
    const remove=t('删除字幕','Remove caption')
    return `<div class="vl-cue">
      <div class="vl-range">
        ${timeField(label+t(' 的开始时间（秒）',' start time in seconds'),'in_ms.'+cue.i,cue.in_ms)}
        ${timeField(label+t(' 的结束时间（秒）',' end time in seconds'),'out_ms.'+cue.i,cue.out_ms)}
      </div>
      <textarea aria-label="${label}" data-bind="creative.subtitles.${cue.i}.text" rows="2">${e(cue.text)}</textarea>
      <button type="button" data-v="removeCue" data-i="${cue.i}" aria-label="${remove} ${index+1}" title="${remove}">×</button>
    </div>`
  }
  function shot(v,s){
    const {creative:c,locks,input}=v.edit,i=v.index,locked=locks.includes(s.shot_id)
    const thumb=frame(v,s)||photo(v,s)?.url
    const cues=c.subtitles.map((cue,i)=>({...cue,i})).filter(q=>q.shot_id===s.shot_id)
    return `<div class="vl-card vl-split">
      <div class="vl-left">
        <button class="vl-hero" data-v="large" aria-label="${t('查看大图','Enlarge image')}">${image(thumb,s.title)}</button>
        <div class="vl-content">
          <div class="vl-line"><b>${t('本镜参考图','Shot references')}</b>${btn('settings',t('管理相册','Manage album'),'','link')}</div>
          <div class="vl-refs">${input.assets.map((a,j)=>`<button data-v="reference" data-i="${j}" aria-pressed="${s.reference_ids.includes(a.asset_id)}" ${locked?'disabled':''} title="${a.role==='core'?t('核心图','Primary'):t('细节图','Detail')}">${image(a.url)}<span>${s.reference_ids.includes(a.asset_id)?'✓':a.role==='core'?'★':''}</span></button>`).join('')}</div>
          <small>${t('点击图片选择或取消关联。核心图用于统一商品外观。','Select or clear a photo. The primary image anchors the product appearance.')}</small>
        </div>
      </div>
      <div class="vl-content">
        <div class="vl-line"><b>${t('镜头','Shot')} ${pad(i)}</b>
          <div class="vl-actions">${btn('lock',locked?t('解锁','Unlock'):t('锁定','Lock'))}
            ${btn('ai',v.state.exactTiming?t('修订分镜','Revise storyboard'):t('AI 修订','AI revision'),'','dark',locked&&!v.state.exactTiming)}</div></div>
        <fieldset ${locked?'disabled':''}>
          <div class="vl-pair">${field(t('镜头名称','Shot name'),'shot.title',clean(s.title))}
            ${number(t('时长（秒）','Seconds'),'length',s.duration_ms,1,v.state.exactTiming ? .001 :1)}</div>
          ${field(t('镜头目标','Objective'),'shot.goal',clean(s.goal),2)}
          <div class="vl-line"><b>${t('画面与动作','Visuals and action')}</b>${btn('addBeat',t('＋ 添加时间点','＋ Add cue'),'','link')}</div>
          <div class="vl-beats">${s.beats.map(actionCue).join('')}</div>
          <div class="vl-line"><b>${input.target.language==='en'?t('英文字幕','English captions'):t('字幕','Captions')}</b>${btn('addCue',t('＋ 添加字幕','＋ Add caption'),'','link')}</div>
          ${cues.map(captionCue).join('')}
        </fieldset>
        ${details(v,s,locked)}
        <div class="vl-actions">${btn('left',t('前移','Earlier'),'','',locked||!i||locks.includes(c.shots[i-1]?.shot_id))}
          ${btn('right',t('后移','Later'),'','',locked||i===c.shots.length-1||locks.includes(c.shots[i+1]?.shot_id))}
          ${btn('add',t('＋ 添加镜头','＋ Add shot'))}${btn('delete',t('删除','Delete'),'','link',locked||c.shots.length===1)}</div>
      </div></div>`
  }
  const names={goal:['镜头目标','Objective'],scene:['场景','Scene'],composition:['构图','Composition'],camera:['机位与运镜','Camera'],
    initial_state:['开始画面','Opening frame'],beats:['动作','Action'],final_state:['结束画面','Closing frame'],
    continuity:['连续性','Continuity'],reference_ids:['参考图','References'],fact_ids:['卖点','Facts'],
    title:['名称','Title'],constraints:['外观限制','Constraints'],acceptance:['验收要求','Criteria'],global_visual:['全片画面','Visuals']}
  function readable(v,field,value){
    if(Array.isArray(value))return value.map(x=>readable(v,field,x)).join(' · ')
    if(value?.action)return sec(value.at_ms)+' s '+e(value.action)
    if(field==='reference_ids')return image(v.edit.input.assets.find(a=>a.asset_id===value)?.url)
    if(field==='fact_ids')return e(v.edit.input.facts.find(f=>f.fact_id===value)?.text)
    return e(clean(value))
  }
  function shotChanges(v,q){
    const c=v.edit.creative
    const ids=[...new Set(q.changes.flatMap(row=>row.shot_ids))]
    const changes=ids.map(id=>{
      const i=c.shots.findIndex(s=>s.shot_id===id)
      const rows=q.changes.filter(row=>row.shot_ids.includes(id))
      const actions=rows.find(row=>row.path.endsWith('.beats'))
      const title=rows.find(row=>row.path.endsWith('.title'))
      const details=rows.filter(r=>r!==actions&&r!==title)
      const column=(side,label)=>`<div><b>${label}</b><p>${e(title?.[side]||c.shots[i].title)}</p>
        ${actions?.[side].map(b=>`<div class="vl-compare-beat"><small>${sec(b.at_ms)} s</small><span>${e(b.action)}</span></div>`).join('')||''}</div>`
      return `<div class="vl-line"><strong>${t('镜头','Shot')} ${pad(i)} · ${e(c.shots[i].title)}</strong>
        <small>${t('其余镜头保持不变','Other shots unchanged')}</small></div>
        <div class="vl-compare">${column('before',t('修改前','Before'))}${column('after',t('建议','Proposed'))}</div>
        <details><summary>${t('查看全部细节','See all changes')}</summary>
        ${details.map(row=>{
          const field=row.path.split('.').at(-1)
          return `<b>${t(...(names[field]||['调整','Edit']))}</b><div class="vl-compare"><span>${readable(v,field,row.before)}</span><span>${readable(v,field,row.after)}</span></div>`
        }).join('')}</details>`
    }).join('')
    return `<section class="vl-card vl-content vl-changes" data-comparison>
      <h3>${t('修改建议','Proposed edits')}</h3>${changes}
      ${q.locked?`<small>${t('此镜头已锁定。如需应用，请先解锁并保存，再获取修改建议。','Unlock and save this shot, then request suggestions again.')}</small>`:''}
      <div class="vl-actions">${btn('reject',t('拒绝建议','Reject'),q.proposal_id)}${btn('accept',t('接受并保存新版本','Accept and save'),q.proposal_id,'dark',q.locked)}</div>
    </section>`
  }
  function comparisons(v){
    const {edit:d,state:s}=v
    const pending=s.proposals.filter(q=>q.board_id===d.board&&q.status==='pending')
    const full=s.boards.filter(b=>b.source==='deepseek'&&b.parent_board_id===(d.board||null)&&b.board_id!==s.active&&!s.dismissed.includes(b.board_id)&&!s.accepted.includes(b.board_id))
    return pending.map(q=>s.exactTiming?shotChanges(v,q):`<section class="vl-card vl-content"><b>${t('修改建议','Proposed edits')}</b>
      ${[...q.patch.conflicts,...q.patch.questions,...q.patch.related.map(r=>r.reason)].map(msg=>`<p>${e(clean(msg))}</p>`).join('')}
      ${q.changes.map(change=>{
        const f=change.path.split('.').at(-1),shot=d.creative.shots.find(a=>a.shot_id===change.shot_ids[0])
        return `<div><b>${e(shot?.title)} · ${t(...(names[f]||['调整','Edit']))}</b><div class="vl-compare"><span>${t('修改前','Before')}<br>${readable(v,f,change.before)}</span><span>${t('建议','After')}<br>${readable(v,f,change.after)}</span></div></div>`
      }).join('')}
      <div class="vl-actions">${btn('reject',t('拒绝建议','Reject'),q.proposal_id)}${q.changes.length?btn('accept',t('接受并保存新版本','Accept and save'),q.proposal_id,'dark'):''}</div></section>`).join('')+
      full.map(b=>`<section class="vl-card vl-content"><b>${t('分镜创作建议','Proposed storyboard')}</b>
        <div class="vl-compare">${[d.creative,b.creative].map(c=>`<div>${c.shots.map(s=>`<b>${e(s.title)} · ${sec(s.duration_ms)} s</b><p>${e(s.beats.map(b=>b.action).join(' '))}</p>`).join('')}</div>`).join('')}</div>
        <div class="vl-actions">${btn('rejectFull',t('拒绝','Reject'),b.board_id)}${btn('acceptFull',t('采用此分镜','Accept storyboard'),b.board_id,'dark')}</div></section>`).join('')
  }
  function revision(v){
    const d=v.edit
    return `<details class="vl-card" data-open="ai" ${v.ai?'open':''}><summary>${v.state.exactTiming?t('分镜修订','Revise storyboard'):t('AI 分镜修订','Revise with AI')}</summary>
      <div class="vl-content">
      ${field(t('修改要求','Revision instructions'),'note',d.note,3)}
      <div class="vl-actions">${d.creative.shots.map((s,i)=>check('scope',i,d.range?.includes(s.shot_id),pad(i)+' '+e(s.title),d.locks.includes(s.shot_id))).join('')}</div>
      ${v.state.exactTiming?`<small>${t('可标注反馈位置。请在接受前核对实际变更的镜头。','Mark feedback locations if needed. Check the affected shots before accepting.')}</small>`:`<small>${t('不选镜头时，根据修改要求自动定位。锁定的镜头不参与修订。','Leave shots unselected for automatic targeting. Locked shots are protected.')}</small>
      <details><summary>${t('仅允许修改指定内容','Restrict editable fields')}</summary><div class="vl-actions">
        ${Object.entries(names).filter(([k])=>k!=='global_visual').map(([k,label])=>check('scopeField',k,d.fields?.includes(k),t(...label))).join('')}
      </div></details>`}
      <div class="vl-line">${btn('suggest',t('获取修改建议','Request suggestions'),'','dark')}
      <small>${t('确认接受后才会应用修改。','Changes require your approval.')}</small></div></div></details>`
  }
  function board(v){
    const {edit:d,state:s}=v,c=d.creative,shots=c.shots
    v.index=Math.max(0,Math.min(v.index||0,shots.length-1))
    const rows=s.boards.filter(b=>b.source!=='deepseek'||b.board_id===s.active||s.accepted.includes(b.board_id)||s.boards.some(a=>a.parent_board_id===b.board_id))
    const current=rows.find(b=>b.board_id===d.board)
    const version=current?.version||(!d.board&&s.initialVersion)
    const options=rows.map((b,i)=>[b.board_id,b.version||t('分镜版本 ','Storyboard ')+(rows.length-i)+' · '+new Date(b.created_at).toLocaleString()])
    if(!s.exactTiming||!d.board||!rows.some(b=>b.version===s.initialVersion))options.unshift(['',s.initialVersion||t('初始方案','Starting plan')])
    return `${settings(v)}
      <div class="vl-line"><div class="vl-actions"><h3>${t('镜头时间线','Storyboard timeline')}</h3>
        <small>${shots.length} ${t('镜','shots')} · ${sec(total(c))} s · ${d.input.target.aspect_ratio} · ${c.subtitles.length} ${t('条字幕','captions')}</small></div>
        <div class="vl-actions">${rows.length?select('versions',options,d.board||''):e(version||'')}
        ${btn('save',t('保存分镜','Save storyboard'))}</div>
      </div>
      ${d.review?`<div class="vl-note">${e(d.review)}</div>`:''}
      ${comparisons(v)}
      ${v.ai?revision(v):''}
      ${shots.length?timeline(shots,v.index,'',s=>frame(v,s)||photo(v,s)?.url,current?.changed)+shot(v,shots[v.index]):
        `<div class="vl-card vl-content">${btn('add',t('添加第一个镜头','Add first shot'))}</div>`}
      ${!v.ai&&shots.length?revision(v):''}
      ${v.standalone?btn('confirm',t('确认分镜，下一步','Confirm and continue'),'','dark'):''}`
  }
  const toggle=(list,id)=>list.includes(id)?list.filter(x=>x!==id):[...list,id]
  function editAction(v,a,id){
    const d=v.edit,c=d.creative,{shots}=c,{assets}=d.input,i=v.index,s=shots[i],n=Number(id)
    switch(a){
      case 'lock':
        d.locks=toggle(d.locks,s.shot_id)
        d.range=d.range?.filter(x=>x!==s.shot_id)
        break
      case 'scope':d.range=toggle(d.range||[],shots[n].shot_id);break
      case 'scopeField':d.fields=toggle(d.fields||[],id);break
      case 'choose':case 'core':{
        const pic=v.photos[n],chosen=assets.find(r=>assetKey(r)===assetKey(pic))
        if(a==='choose'&&chosen){
          if(shots.some(s=>s.reference_ids.includes(pic.asset_id)))throw Error('IN_USE')
          d.input.assets=assets.filter(r=>r!==chosen)
        }else {
          if(!chosen)assets.push({...pic,role:'detail'})
          if(a==='core')assets.forEach(r=>r.role=assetKey(r)===assetKey(pic)?'core':'detail')
        }
        const rest=d.input.assets
        if(rest.length&&!rest.some(r=>r.role==='core'))rest[0].role='core'
        break
      }
      case 'reference':s.reference_ids=toggle(s.reference_ids,assets[n].asset_id);break
      case 'fact':s.fact_ids=toggle(s.fact_ids,d.input.facts[n].fact_id);break
      case 'addBeat':{
        const prev=s.beats.at(-1).at_ms
        if(prev+1>=s.duration_ms)throw Error('INVALID_CREATIVE')
        s.beats.push({at_ms:Math.floor((s.duration_ms+prev)/2),action:''})
        break
      }
      case 'removeBeat':s.beats.splice(n,1);break
      case 'removeCue':c.subtitles.splice(n,1);break
      case 'addCue':c.subtitles.push({cue_id:key(),shot_id:s.shot_id,in_ms:0,out_ms:s.duration_ms,text:''});break
      case 'left':case 'right':{
        v.index+=a==='left'?-1:1
        shots.splice(v.index,0,...shots.splice(i,1));break
      }
      case 'add':{
        const text=t('商品展示','Product view')
        v.index=s?i+1:0
        shots.splice(v.index,0,{shot_id:key(),duration_ms:4000,title:text,goal:text,scene:text,composition:text,camera:text,
          initial_state:text,beats:[{at_ms:0,action:text}],final_state:text,continuity:text,join_next:'free',
          constraints:[],acceptance:[],reference_ids:[],fact_ids:[]})
        break
      }
      case 'delete':
        if(!confirm(t('删除此镜头和对应字幕？','Delete this shot and its captions?')))return
        shots.splice(i,1)
        c.subtitles=c.subtitles.filter(q=>q.shot_id!==s.shot_id);break
      case 'join':s.join_next=id;break
      case 'language':d.input.target.language=id;break
      case 'ratio':d.input.target.aspect_ratio=id;break
      default:return false
    }
    if(shots.length)shots.at(-1).join_next='free'
    d.input.target.duration_ms=total(c)||d.input.target.duration_ms
    v.touch()
    return true
  }
  function bind(v,el){
    const d=v.edit,c=d.creative,s=c.shots[v.index],{bind,num}=el.dataset
    if(bind){
      const path=bind.split('.')
      const prop=path.pop()
      const object=path.reduce((obj,k)=>obj[k],{...d,shot:s})
      const val=['constraints','acceptance'].includes(prop)?el.value.split('\n').filter(x=>x.trim()):el.value
      if(!path.length)d[prop]=val
      else if(['visual_brief','creative_notes','avoid'].includes(prop)&&!val.trim())delete object[prop]
      else object[prop]=val
    }else if(num){
      const [name,id]=num.split('.'),n=ms(el.value)
      if(name==='length')retime(c,s,n)
      else if(name==='target'){
        const open=c.shots.filter(s=>!d.locks.includes(s.shot_id))
        const delta=n-total(c)
        if(open.length&&delta%1000===0&&open.at(-1).duration_ms+delta>=1000)retime(c,open.at(-1),open.at(-1).duration_ms+delta)
        else if(!c.shots.length)d.input.target.duration_ms=n
        else throw Error('DURATION')
      }else if(name==='beat')s.beats[id].at_ms=n
      else c.subtitles[id][name]=n
      if(c.shots.length)d.input.target.duration_ms=total(c)
    }else return
    v.touch()
  }
  Object.assign(L,{board,editAction,bind,btn,select,box,field,check,image,timeline,photo,frame,toggle})
})()
