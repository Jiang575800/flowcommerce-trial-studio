window.FCCreationView=(()=>{
  const {h,btn,file,age}=FCCreation,{tabs,label,text:t,money}=FCBook
  const usd=n=>n==null?'—':'$'+(n/100).toFixed(2)
  const joins={free:['自由衔接','Free'],must:['保持连贯','Continuous'],prefer:['优先连贯','Prefer continuous'],break:['独立切换','Separate']}
  const names={price:['售价','Price'],cost:['单件成本','Unit cost'],profit:['目标利润','Margin'],daily:['日预算','Daily spend'],days:['天数','Days'],shareBp:['计佣订单占比 %','Commissionable %'],rateBp:['佣金 %','Commission %'],cvrBp:['转化率 %','Conversion %'],target:['平台目标 ROI','Target ROI'],samples:['样品件数','Samples'],fee:['合作费用','Creator fee']}
  function field(k,v,b){
    if(k==='join')return v?t(...joins[v]):t('镜头衔接','Continuity')
    if(k==='body'&&b.kind==='post')return t('英文口播','Spoken script')
    return label(k)
  }
  const name=(s,e)=>e.label==='V1'||e.label==='V2'?e.label:t('版本 ','Version ')+(s.editions.length-s.editions.findIndex(x=>x.id===e.id))
  const displayLabel=(_,b)=>FCBook.heading(b)
  const recordLabel=(s,k)=>{const b=s.current.blocks.find(b=>b.id===k);return b?FCBook.heading(b):label(k)}
  const termNames={rateBp:['佣金 %','Commission %'],samples:['寄样数量','Samples'],fee:['固定费 USD','Fee USD'],dueDate:['交稿日期','Draft due']}
  function termText(b){
    if(!b.terms)return ''
    const v=FCPlan.effective(b.terms)
    return [b.terms.chosen?t('已选','Selected'):t('候选','Candidate'),...Object.entries(termNames).map(([k,name])=>
      t(...name)+' '+(v[k]==null?'—':k==='fee'?usd(v[k]):k==='rateBp'?v[k]/100+'%':v[k]))].join(' · ')
  }
  const contactLabels={handle:'达人账号',fit:'匹配依据',angle:'内容角度',rights:'授权情况及期限',usage:'使用范围',status:'跟进状态'}
  function picker(s){
    const all=s.current.blocks.filter(b=>b.kind==='creator'),chosen=all.filter(FCBook.direct)
    const dirs=all.filter(b=>/^C[1-5]$/.test(b.id))
    return '<section class="fc-pick">'+line('合作方向 '+dirs.length+' · 已选 '+chosen.length+' 项 · 实际账号 '+chosen.filter(b=>b.contact?.handle).length+' 位',
      btn('selectCreators','全选','all')+btn('selectCreators','取消全选','none'))+
      '<div class="fc-choices">'+all.map(b=>'<label><input name="creatorPick" type="checkbox" value="'+h(b.id)+'" '+(b.terms?.chosen?'checked':'')+'>'+
        '<span><small>'+h(b.contact?.handle||'方向占位')+'</small>'+h(b.fields.profile||b.label)+'</span></label>').join('')+'</div>'+
      '<details><summary>添加达人</summary><p class="fc-sub">每个账号独立计费，同一方向可以添加多位达人。</p><div class="fc-grid">'+
      '<label>合作方向<select name="direction">'+dirs.map(b=>'<option value="'+b.id+'">'+h(b.fields.profile||b.label)+'</option>').join('')+'</select></label>'+
      '<label>达人账号（必填）<input name="handle" maxlength="90" placeholder="@账号"></label>'+
      '<label>匹配依据（选填）<input name="fit" maxlength="600"></label><label>内容角度（选填）<input name="angle" maxlength="600"></label></div>'+
      '<label><input type="checkbox" name="replaceSlot" checked>取消勾选该方向的空白占位，保留已有达人和方案</label>'+
      btn('addCreator','添加并选中','','solid')+'</details></section>'
  }
  function table(headers,rows){
    return '<div class="fc-table"><table><thead><tr>'+headers.map(k=>'<th>'+h(k)+'</th>').join('')+'</tr></thead><tbody>'+
      rows.map(r=>'<tr>'+r.map(v=>'<td>'+h(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'
  }
  function passage(value){
    return value.split('\n\n').map(part=>{
      const lines=part.split('\n')
      if(lines.length>1&&lines.every(l=>l.includes(' | '))){
        const [header,...body]=lines.map(l=>l.split(/\s+\|\s+/u))
        return table(header,body)
      }
      return '<p>'+h(part)+'</p>'
    }).join('')
  }
  function controls(s,b){
    const terms=b.terms||FCPlan.agreement(s.source.plan||{}, {},s.key.platform==='tiktok')
    const display=(k,v)=>v==null?'':['samples','dueDate'].includes(k)?v:v/100
    return '<div class="fc-grid">'+Object.entries(contactLabels).map(([key,title])=>'<label>'+title+'<input name="contact-'+key+'" maxlength="'+(key==='handle'?90:key==='status'?120:600)+'" value="'+h(b.contact?.[key])+'"></label>').join('')+'<label><input type="checkbox" name="chosen" '+(terms.chosen?'checked':'')+'>'+t('计入预算','Include in plan')+'</label>'+
      Object.entries(termNames).map(([k,pair])=>'<label>'+t(...pair)+' · '+t('默认 ','Default ')+h(terms.defaults[k]==null?'—':display(k,terms.defaults[k]))+
        '<input name="personal-'+k+'" type="'+(k==='dueDate'?'date':'number')+'" min="0" '+(k==='rateBp'?'max="100"':k==='samples'?'max="10000"':'')+
        ' step="'+(k==='samples'||k==='dueDate'?1:'0.01')+'" value="'+h(display(k,terms.overrides[k]))+'"></label>').join('')+
        '</div><small>'+t('留空使用默认值，填 0 取消该项费用或寄样。','Leave blank to inherit. Enter zero for none.')+'</small>'
  }
  const line=(title,body)=>'<div class="fc-line"><strong>'+h(title)+'</strong><div class="fc-buttons">'+body+'</div></div>'
  function toolbar(s){
    const {section:a,current:e}=s,preview=a==='preview',isVideo=a==='film',isVision=a==='vision'
    const heading=a==='rich'&&s.key.platform==='amazon'?'Amazon A+':label(a)
    const status=preview?t('已采用内容优先','Adopted content first'):name(s,e)+(s.adopted[a]===e.id?' · '+t('已采用','Adopted'):'')
    const edit=preview?'':a==='gallery'?btn('batch',t('选择图片制作','Select images'),'','solid')+btn('allPictures',t('重新生成全部图片','Regenerate images')):
      a==='rich'?btn('ask',t('AI 修改文案','AI edit copy'),'edit','solid')+btn('ask',t('补齐缺失','Fill gaps'),'fill')+
        btn('ask',t('重新生成文案','Regenerate copy'),'regenerate')+btn('allPictures',t('重新生成图片','Regenerate images'))+
        btn('wholeRich',t('重新生成整套图文','Regenerate set')):isVideo?btn('ask',t('制作成片','Produce film'),'produce','solid'):isVision?btn('ask',t('分析主图','Analyze image'),'vision','solid'):
      btn('ask',t('AI 修改','AI edit'),'edit','solid')+btn('ask',t('补齐缺失','Fill gaps'),'fill')
    const compact=btn('expand',t('创作与版本','Create & revise'),'','dark')+(isVision?btn('ask',t('图片理解','Analyze photo'),'vision'):preview?btn('expand',t('查看采用稿','View adopted')):btn('ask',t('AI 修改','AI edit'),'edit'))+btn('history',t('查看历史','History'))
    if(!s.expanded)return '<div class="fc-compact">'+(isVision&&s.source.merchant?'<label>'+t('上传商品图片','Upload product photo')+'<input type="file" data-listing-upload accept="image/png,image/jpeg,image/webp"></label>':'')+compact+'<span class="fc-sub">'+h(status)+'</span></div>'
    let top=''
    top+='<div class="fc-heading"><div><small>'+h(s.snap.name)+' · '+h(s.key.platform==='tiktok'?'TikTok Shop':'Amazon')+' · '+h(s.key.market)+' &nbsp; / &nbsp; '+h(status)+' · '+h(new Date(e.created).toLocaleString())+'</small><h2>'+h(heading)+'</h2></div><div class="fc-buttons">'+
      (s.source.merchant&&a!=='vision'||['story','film'].includes(a)?'':btn('collapse',t('返回排版与设置','Layout & settings')))+btn('history',t('历史版本','History')) +btn('export',t('导出','Export'))+(tabs.indexOf(a)>=7?btn('report',t('导出推广全案','Export full campaign')):'')+'</div></div>'
    if(e.id!==s.head.id&&!preview)top+=line(t('正在查看历史版本，当前稿仍会保留。','Viewing a previous version. Your latest work is safe.'),btn('restore',t('设为当前稿','Use as current'),e.id,'solid')+btn('view',t('返回当前稿','Latest'),s.head.id))
    if(!preview)top+='<div class="fc-compact">'+edit+(!isVideo&&!isVision&&!['gallery','rich'].includes(a)?btn('ask',t('重新生成','Regenerate'),'regenerate'):'')+
      (a==='story'?btn('confirm',e.confirmed?t('分镜已确认','Confirmed'):t('确认分镜','Confirm storyboard')):'')+
      (isVideo?btn('feedback',t('审片修改','Revise shots')):'')+
      (s.adopted[a]===e.id?'':btn('adopt',t('采用此版','Adopt')))+btn('copy',t('复制全文','Copy all'))+
      (['home','ads','calendar','creators','reports'].includes(a)?btn('pin',t('引用上架素材','Link listing assets'))+btn('record',t('记录执行结果','Add record')):'')+
      (a==='gallery'?btn('jump',label('vision'),'vision'):'')+btn('source',t('商品资料与参考图','Product & references'))+'</div>'
    return top
  }
  const textArea=(k,v,disabled=false)=>'<label>'+h(label(k))+'<textarea name="'+h(k)+'" rows="1" maxlength="6000" '+(disabled?'disabled':'')+'>'+h(v)+'</textarea></label>'
  function editor(s,b){
    const d=s.editor
    let html='<form data-fc-editor onsubmit="return false">'+Object.entries(b.fields).map(([k,v])=>{
      if(k==='join')return '<label>'+label(k)+'<select name="join" '+(b.locked.includes(k)?'disabled':'')+'>'+Object.entries(joins).map(([key,title])=>'<option value="'+key+'" '+((d.values[k]??v)===key?'selected':'')+'>'+t(...title)+'</option>').join('')+'</select></label>'
      return textArea(k,d.values[k]??v,b.locked.includes(k))
    }).join('')
    if(b.kind==='creator'&&!b.locked.length)html+=controls(s,b)
    if(!b.locked.length&&['rich','gallery','shot'].includes(b.kind))html+='<label>'+t('参考图片','Reference image')+'<select name="media"><option value="">'+t('保留当前图片','Keep image')+'</option>'+s.source.photos.map((_,i)=>'<option value="'+(i+1)+'">'+t('商品图 ','Image ')+(i+1)+'</option>').join('')+'</select></label>'
    if(!b.locked.length&&b.kind==='post')html+='<label>'+t('计划发布日期','Planned date')+'<input name="postDate" type="date" value="'+h(b.date)+'"></label>'
    if(s.references.length&&!b.locked.length&&['post','offer','creator'].includes(b.kind)){
      html+='<label>'+t('关联上架素材','Link listing material')+'<select name="linked"><option value="">'+t('不关联','None')+'</option>'+
        s.references.map(r=>r.blocks.map(v=>'<option value="'+r.id+'/'+v.id+'" '+(b.mediaLink?.reference===r.id&&b.mediaLink?.block===v.id?'selected':'')+'>'+
          h(name(s,{id:r.revision})+' · '+FCBook.heading(v))+'</option>').join('')).join('')+'</select></label>'
    }
    return html+line('',btn('cancel',t('取消','Cancel'))+btn('save',t('保存新版本','Save version'),b.id,'solid')+btn('branch',t('另存为分支','Save branch'),b.id))+'<small data-fc-saving></small></form>'
  }
  function content(s,b,e,preview=false){
    const url=file(s,b,e),image=['gallery','rich'].includes(b.kind)
    let media=''
    if(image&&url)media='<img loading="lazy" '+(!b.asset&&s.source.layout?'data-fc-layout="'+h(b.id)+'" ':'')+'src="'+h(url)+'" alt="'+h(b.label)+'">'
    if(b.kind==='film'&&url)media='<video controls playsinline preload="metadata" src="'+h(url)+'"></video>'
    let body=b.terms?'<p class="fc-sub">'+h(termText(b))+'</p>'+(b.reviewTerms?'<p>'+t('条件已更新，请在发送前核对手改稿。','Terms changed. Review edited messages before sending.')+'</p>':''):''
    if(b.kind==='shot')body+=FCArt.cues(e,b)
    if(b.contact)body+=Object.entries(contactLabels).filter(([key])=>key!=='handle'&&b.contact[key]).map(([k,name])=>'<small>'+h(name)+'</small><p>'+h(b.contact[k])+'</p>').join('')
    if(b.reviewTerms&&!b.terms)body+='<strong>手改稿含经营数字，请对照本版预算与日期核对。</strong>'
    for(const [k,v] of Object.entries(b.fields)){
      if(!v||b.kind==='shot'&&(k==='prompt'&&v===b.fields.action||k==='subtitle'&&e.timing?.[b.id]?.cues?.length)||k==='join'&&v==='free'||preview&&['prompt','role'].includes(k))continue
      const duplicate=k==='title'&&b.kind==='offer'||k==='profile'&&b.kind==='creator'
      if(!duplicate)body+='<div class="fc-value">'+(k==='text'||preview&&['gallery','rich','film','copy'].includes(b.kind)?'':'<small>'+h(field(k,v,b))+'</small>')+
        (b.kind==='creator'&&!preview&&!['profile','screen','avoid'].includes(k)?btn('clip',t('复制英文','Copy English'),b.id+'.'+k):'')+passage(k==='join'?t(...joins[v]):v)+'</div>'
    }
    if(b.mediaLink){
      const r=s.references.find(v=>v.id===b.mediaLink.reference)
      const src=r?.blocks.find(v=>v.id===b.mediaLink.block)
      if(src){
        const url=file(s,src,r)
        body+='<aside class="fc-linked"><small>'+t('关联素材 ','Linked material ')+h(src.label)+' · '+h(name(s,{id:r.revision}))+
          (r.stale?' · '+t('有新版可引用','New version available'):'')+'</small>'+
          (src.kind==='copy'?'<p>'+h(src.fields.text)+'</p>':url?(preview?'<p>'+h(src.label)+'</p>':src.kind==='film'?'<video src="'+h(url)+'" controls preload="metadata"></video>':'<img loading="lazy" '+(!src.asset?'data-fc-layout="'+h(src.id)+'" ':'')+'src="'+h(url)+'" alt="'+h(src.label)+'">'):'')+'</aside>'
      }
    }
    if(preview)return media+body
    const editable=!['film','vision'].includes(b.kind)
    const locked=b.locked.length===Object.keys(b.fields).length
    if(image)body='<details class="fc-notes"><summary>'+t(b.kind==='rich'?'标题、正文与画面要求':'图片说明','Image notes')+'</summary>'+body+'</details>'
    const actions=(editable&&!locked?(image?
      (url?btn('retouch',t('AI 修改图片','AI edit image'),b.id):'')+btn('image',url?t('重新生成图片','Regenerate image'):t('制作图片','Create image'),b.id)+
      btn('replaceImage',t('替换图片','Replace image'),b.id)+btn('edit',b.kind==='rich'?t('编辑文案','Edit copy'):t('编辑图片说明','Edit notes'),b.id)+
      (b.kind==='rich'?btn('one',t('AI 修改文案','AI edit copy'),b.id)+btn('regen',t('重新生成文案','Regenerate copy'),b.id):''):
      btn('edit',t('编辑','Edit'),b.id)+btn('one',t('AI 修改','AI edit'),b.id)+btn('regen',t('重新生成','Regenerate'),b.id)):'')+
      (editable?btn('lock',b.locked.length?t('解锁','Unlock'):t('锁定','Lock'),b.id):'')+
      btn('copy',t('复制','Copy'),b.id)+(media?btn('download',t('下载','Download'),b.id):'')
    const move=!b.locked.length&&['gallery','rich','shot','offer','post'].includes(b.kind)
    const link=b.kind==='post'&&e.id===s.head.id?s.source.plan?.calendar?.entries?.find(r=>r.day===b.day):null
    const receipt=s.records.find(r=>r.target===b.id&&r.type==='receipt')
    const editing=s.editor?.id===b.id
    return '<div class="fc-block-head"><h3>'+h(displayLabel(s,b))+(b.date?' · '+h(b.date):'')+'</h3>'+
      (s.current.changed.includes(b.id)&&s.current.parent?'<small class="fc-mark">'+t('已调整','Updated')+'</small>':'')+
      (b.locked.length?'<small>'+t('已锁定','Locked')+'</small>':'')+
      (link||b.kind==='post'?'<small>'+h(receipt||link?.published?t('已发布','Published'):t('计划发布','Planned'))+'</small>':'')+'</div>'+media+
      (receipt?'<p>'+h(receipt.window)+' · '+h(receipt.note)+'</p>':'')+
      (editing?editor(s,b):body||'<p class="fc-sub">'+t('待完善','Awaiting content')+'</p>')+
      (!editing?'<div class="fc-buttons">'+actions+(move?btn('up','↑',b.id)+btn('down','↓',b.id)+btn('insert',t('新增','Add'),b.id)+btn('remove',t('移除','Remove'),b.id):'')+'</div>':'')
  }
  function history(s){
    return '<section class="fc-tint">'+line(t('历史版本','History'),btn('history',t('收起','Close')))+s.editions.map(e=>'<div class="fc-line"><span>'+h(name(s,e))+' · '+h(new Date(e.created).toLocaleString())+
      (e.parent?' · '+h(t('基于 ','From ')+name(s,{id:e.parent})):'')+'</span><div class="fc-buttons">'+btn('view',t('查看','Open'),e.id)+
      (e.id!==s.head.id?btn('restore',t('恢复为新稿','Restore as new'),e.id):'')+
      (s.section==='film'?btn('compare',t('对比成片','Compare'),e.id):'')+
      (s.section==='copy'&&e.priorSummary?btn('legacy','核对旧版摘要',e.id):'')+'</div><p hidden></p></div>').join('')+'</section>'
  }
  function setup(s){
    const a=s.ask
    if(!a)return ''
    const target=s.current.blocks.find(b=>b.id===a.ids[0])
    const shots=s.section==='story'&&!a.ids.length
    const media=['produce','vision','image'].includes(a.mode)||a.includeImages
    let html='<section class="fc-tint" data-fc-ask>'+line(target?FCBook.heading(target):label(s.section),btn('cancel',t('取消','Cancel')))
    if(a.question&&!s.proposal)html+='<p>'+h(a.question)+'</p>'
    const required=a.mode==='edit'||a.parent||a.retouch
    if(!['produce','vision'].includes(a.mode))html+='<label>'+t('修改意见','Instructions')+(required?t('（必填）',' (required)'):t('（选填）',' (optional)'))+
      '<textarea name="instruction" rows="2" maxlength="1400" '+(required?'required':'placeholder="'+t(a.mode==='fill'?'留空只补齐缺失内容':'留空将根据已有资料尝试新版本','Use existing materials')+'"')+'>'+h(a.value)+'</textarea></label><small role="alert" data-fc-required></small>'
    if(shots)html+='<div class="fc-checks">'+s.current.blocks.filter(b=>b.kind==='shot').map(b=>'<label><input name="shots" type="checkbox" value="'+b.id+'">'+h(b.label)+'</label>').join('')+'</div>'
    if(a.field)html+='<p>'+h(label(a.field))+'</p>'
    if(!a.field&&target&&!media&&!a.parent&&Object.keys(target.fields).length>1)html+='<label>'+t('修改范围','Scope')+'<select name="field"><option value="">'+t('自动定位','Find the target')+'</option>'+Object.keys(target.fields).filter(k=>target.kind!=='rich'||k!=='prompt').map(k=>'<option value="'+k+'">'+label(k)+'</option>').join('')+'</select></label>'
    if(a.mode==='produce')html+='<p>'+t('按已确认的分镜制作，使用授权参考图。新片将去除原音轨。','Uses confirmed shots and approved images. Original audio will be removed.')+'</p><label>'+t('可选，使用有授权的 MP3','Optional licensed MP3')+'<input type="file" accept="audio/mpeg" name="music"></label><label><input type="checkbox" name="force">'+t('明确重新制作整片','Remake the full film')+'</label>'
    if(a.mode==='vision'&&!s.plan)html+='<img src="'+h(s.snap.sources[0]?FCCreation.assetUrl(s,s.snap.sources[0]):s.source.photos[s.core||0]||'')+'" alt="">'
    if(a.mode==='image')html+='<p>'+t('会重新制作选中的整张图片。请在采用前核对商品外观、尺寸与文字。','Recreates each selected image. Check product details, dimensions and lettering before adoption.')+'</p>'
    if(media)html+='<p>'+t('请确认图片使用权。','Check permission for these images.')+'</p>'
    if(!s.plan)html+=btn('plan',t('预览修改方案','Preview changes'),'','solid')
    else{
      const p=s.plan
      html+='<p>'+t('预计总时长约 ','Estimated total ')+age(p.eta)+'</p>'
      if(a.mode==='edit'&&!a.ids.length)html+='<p>'+t('将根据修改意见自动定位，未涉及的内容保留。','Targets will be inferred from your instructions.')+'</p>'
      else html+='<p>'+t('仅处理下列范围，其他内容沿用原稿。','Other content will be reused.')+'</p>'
      if(p.full)html+='<p>'+t('原片无可复用的完整片段，本次需重新制作整片。','No reusable segments. This makes the entire film again.')+'</p>'
      if(p.baked)html+='<p>'+t('原片字幕已合入画面，将保留未改片段中的原有字幕。','Existing captions remain embedded on reused footage.')+'</p>'
      if(p.ranges.length)html+='<p>'+t('将重新制作以下镜头对应画面 ','Footage to remake ')+p.ranges.map(([i,j])=>i===j?i:i+'–'+j).join('、')+'</p>'
      if(p.local)html+='<p>'+t('沿用现有素材，在本地完成。','Uses existing assets locally.')+'</p>'
      if(p.images.length)html+='<p>'+p.images.map(id=>h(s.current.blocks.find(b=>b.id===id).label)).join('、')+'</p>'
      if(p.targets?.length)html+='<p>'+t('允许调整的范围 ','Editable scope ')+p.targets.map(id=>h(recordLabel(s,id))).join('、')+'</p>'
      if(p.references?.length)html+='<div class="fc-photos">'+p.references.map((id,i)=>'<img alt="'+(i+1)+'" src="'+h(FCCreation.assetUrl(s,id))+'">').join('')+'</div>'
      if(p.reference)html+='<label><input type="checkbox" name="authorized">'+(a.mode==='produce'?t('允许视频制作期间通过临时链接读取所选图片','Allow temporary image access during video production'):t('允许处理选定的参考图','Authorize the selected reference images'))+'</label>'
      html+=btn('submit',t('确认开始','Confirm and start'),'','solid')
    }
    return html+'</section>'
  }
  const recordKinds={performance:['归因实绩','Performance'],rights:['授权核验','Rights check'],contact:['达人沟通','Outreach'],sample:['寄样','Samples'],receipt:['真实发布记录','Published post'],review:['复盘','Review']}
  function measure(r){
    const n=r.numbers,net=n.revenue!=null&&n.refunds!=null?n.revenue-n.refunds:null
    const value=[t(...(recordKinds[r.type]||['记录','Entry'])),r.window,r.note]
    if(r.type==='performance'){
      value.push(t('花费 ','Spend ')+usd(n.spend),t('归因销售 ','Attributed sales ')+usd(n.revenue),
        t('订单 ','Orders ')+(n.orders??'—'),t('退款 ','Refunds ')+usd(n.refunds),
        t('净销售 ','Net ')+usd(net),'CPC '+(n.clicks>0&&n.spend!=null?usd(Math.round(n.spend/n.clicks)):'—'),
        'ROAS '+(n.spend>0&&n.revenue!=null?(n.revenue/n.spend).toFixed(2)+'×':'—'))
    }
    return value.join(' · ')
  }
  function recordForm(s){
    const kinds=Object.entries(recordKinds).map(([k,v])=>'<option value="'+k+'">'+t(...v)+'</option>').join('')
    const targets=['ads','calendar','creators',...s.current.blocks.filter(b=>['post','creator'].includes(b.kind)).map(b=>b.id)]
    return '<section class="fc-tint"><div class="fc-grid"><label>'+t('记录类型','Record type')+'<select name="recordType">'+kinds+'</select></label><label>'+t('归属','Attribution')+
      '<select name="recordTarget">'+targets.map(k=>'<option value="'+k+'">'+h(recordLabel(s,k))+'</option>').join('')+'</select></label>'+
      '<label>'+t('周期和归因窗口','Dates and attribution window')+'<input name="period" maxlength="90"></label></div>'+
      '<label>'+t('来源、凭证或原帖链接','Source, evidence or post link')+'<textarea name="note" rows="2"></textarea></label>'+
      '<p>'+t('以下仅用于实绩。按美元记录，未取得的数据留空，不合并跨渠道销售。','For performance only. USD. Leave unknowns blank. Channel revenue is reported separately.')+'</p>'+
      '<div class="fc-grid">'+['spend','revenue','refunds','clicks','orders'].map((k,i)=>'<label>'+t(['花费','归因销售','退款','点击数','订单数'][i],k)+'<input name="'+k+'" type="number" min="0" step="'+(i<3?'.01':'1')+'"></label>').join('')+
      '</div>'+btn('saveRecord',t('保存记录','Save record'),'','solid')+'</section>'
  }
  function budget(s,printing=false){
    const {v,commission,room,week,cpc,ratio,partnership}=money(s.source,s.current.budget?[{type:'budget',numbers:s.current.budget}]:s.current.id===s.head.id?s.records:[],s.current.blocks)
    const tt=s.key.platform==='tiktok'
    const {people,revenue}=FCBook.ledger(s.source,s.current),chosen=people.filter(x=>x.chosen)
    const projection=chosen.length?table(['合作对象','寄样','固定费','单笔佣金','固定投入','每件余量','回收件数','交稿日期'],chosen.map(x=>[x.name,x.samples??'—',usd(x.fee),usd(x.commission),usd(x.fixed),usd(x.margin),x.units??'—',x.dueDate||'待商定'])):''
    return '<section class="fc-budget">'+line(t('预算与利润','Budget & profit'),printing?'':btn('budget',t('调整参数','Edit inputs')))+
      '<div class="fc-metrics">'+[[t('售价','Price'),usd(v.price)],[t('单件可投','Ad room'),usd(room)],...(tt?[[t('单件佣金','Commission'),usd(commission)],[t('利润要求','Margin floor'),ratio?ratio.toFixed(2)+'×':'—'],[t('平台目标','Platform target'),v.target?v.target/100+'×':'—']]:[[t('点击上限','Max CPC'),usd(cpc)]]),
        [t('周期预算','Total budget'),usd(week)],[t('寄样与合作','Samples + fee'),usd(partnership)]].map(([k,v])=>'<div><small>'+k+'</small><strong>'+v+'</strong></div>').join('')+'</div>'+
      '<p>日预算 '+usd(v.daily)+' · '+(v.days??'—')+' 天 · 周期预算 '+usd(week)+(tt?' · 目标销售额 '+usd(revenue):'')+'</p>'+
      (chosen.length?projection+'<small>固定投入按寄样成本加固定费计算。按售价减单件成本、预留利润和本人的单笔佣金计算余量。回收件数向上取整，另计邮费、广告与授权。金额均为预估。</small>':'')+
      (!tt&&room>0?'<p>'+t('转化率与点击上限 ','Conversion and CPC ceiling ')+[5,8,12].map(p=>p+'% · '+usd(Math.floor(room*p/100))).join('　')+'</p>':'')+
      (!tt&&week>0?'<p>'+t('自动探索、手动词、商品投放参考分配 ','Discovery, keywords and product allocation ')+[.4,.4,.2].map(p=>usd(Math.round(week*p))).join(' / ')+'</p>':'')+
      (room!==null&&room<=0?'<p>'+t('当前没有可用投放空间。','No margin left for ads.')+'</p>':'')+
      (tt&&v.target&&ratio>v.target/100?'<p>'+t('平台目标低于利润要求，请复核投放条件。','Platform target is below the required margin threshold.')+'</p>':'')+
      (s.budget?'<div class="fc-grid">'+Object.entries(names).map(([k,title])=>'<label>'+t(...title)+'<input type="number" step="'+(['days','samples'].includes(k)?1:0.01)+'" min="'+(k==='days'?1:0)+'" '+(k.endsWith('Bp')?'max="100"':k==='days'?'max="365"':'')+' name="'+k+'" value="'+(v[k]==null?'':v[k]/(['days','samples'].includes(k)?1:100))+'"></label>').join('')+'</div>'+btn('saveBudget',t('保存','Save'),'','solid'):'')+'</section>'
  }
  const countCopy=value=>/[\u3400-\u9fff]/u.test(value)?Array.from(value.replace(/\s/gu,'')).length+t(' 字',' chars'):
    (value.match(/[\p{L}\p{N}]+(?:[’'-][\p{L}\p{N}]+)*/gu)||[]).length+t(' 词',' words')
  function proposal(s){
    const p=s.proposal
    const box='<section class="fc-tint fc-review" data-fc-result="'+h(p.id)+'">'
    if(p.state==='clarify'){
      const earlier=(p.history||[]).filter(item=>item.answer)
      return box+line(t('需要补充信息','Clarification needed'),btn('cancelQuestion',t('取消本次修改','Cancel request'),p.id))+
        '<p>'+h(p.question)+'</p>'+(earlier.length?'<details><summary>'+t('之前的问答','Earlier replies')+'</summary>'+
          earlier.map((reply,i)=>'<p>'+h(p.history[i].question)+'</p><p>'+h(reply.answer)+'</p>').join('')+'</details>':'')+
        (s.ask?'':btn('answer',t('补充说明','Answer'),p.id,'solid'))+'</section>'
    }
    if(p.state!=='pending')return box+line(t('此任务已处理','Already handled'),btn('dismiss',t('返回原稿','Back')) )+'</section>'
    const photos=(b,title)=>file(s,b)?'<button class="fc-review-photo" data-fc-action="zoom"><img alt="'+h(title)+'" src="'+h(file(s,b))+'">'+h(title)+'</button>':''
    const before=[]
    const changes=p.changed.map(id=>{
      const b=p.blocks.find(v=>v.id===id),old=s.current.blocks.find(v=>v.id===id)
      if(!old||!b)return ''
      const diff=p.diff?.filter(d=>d.block_id===id)||[]
      const pair=['gallery','rich'].includes(b.kind)&&old.asset!==b.asset
      const name=h(FCBook.heading(b))
      if(diff.length)before.push('<h3>'+name+'</h3>'+diff.map(d=>'<small>'+h(field(d.field,null,b))+' · '+countCopy(d.before)+'</small><p>'+h(d.before)+'</p>').join(''))
      return '<article><h3>'+name+'</h3>'+(pair?'<div class="fc-compare-pair">'+photos(b,t('修改后 · 放大','New · zoom'))+photos(old,t('原图 · 放大','Original · zoom'))+'</div>':'')+
        (diff.length?diff.map(d=>'<small>'+h(field(d.field,null,b))+' · '+countCopy(d.value)+' · '+h(d.reason)+'</small><p>'+h(d.value)+'</p>').join(''):
          pair?'':content(s,b,s.current,true))+'</article>'
    }).join('')
    const conflict=p.base!==s.head.id
    return box+line(t('等待审核 · 修改后','Review changes'),btn('dismiss',t('返回原稿','Back')))+changes+
      (conflict?'<p>'+t('原稿已有新版本。可另外保存本次建议，当前版本不会被覆盖。','A newer version exists. Save this separately.')+'</p>':'')+
      '<div class="fc-buttons">'+btn('accept',conflict?t('另存为分支','Save branch'):t('接受并保存','Accept and save'),'','solid')+btn('reject',t('拒绝','Reject'))+'</div>'+
      (before.length?'<details><summary>'+t('查看修改前原文','View original')+'</summary>'+before.join('')+'</details>':'')+
      (!s.ask&&!['produce','vision'].includes(p.spec.mode)?btn('continue',t('继续修改','Continue editing'),p.id):'')+'</section>'
  }
  function creatorTools(s){
    const b=s.current.blocks[0],latest=s.current.id===s.head.id
    const buttons=latest?btn('ask',t('AI 修改','AI edit'),'edit','solid')+btn('ask',t('重新生成','Regenerate'),'regenerate'):
      btn('restore',t('恢复为新稿','Restore as new'),s.current.id)+btn('view',t('返回当前稿','Latest'),s.head.id)
    let html=line(name(s,s.current),buttons+btn('history',t('历史版本','History')))+
      '<p hidden class="fc-error" data-fc-error></p><div hidden data-fc-status></div>'
    if(s.history)html+=history(s)
    if(s.proposal)html+=proposal(s)
    if(s.ask)html+=setup(s)
    if(!latest)html+='<article data-fc-block="'+b.id+'">'+content(s,b,s.current,true)+'</article>'
    return html
  }
  function render(s){
    if(s.source.creator)return creatorTools(s)
    if(s.section==='preview')return FCArt.buyer(s)
    let html=toolbar(s)+'<p hidden class="fc-error" data-fc-error></p><div hidden data-fc-status></div>'
    if(!s.expanded)return html
    html+=(s.history?history(s):'')+(s.proposal?proposal(s):'')+(s.ask?setup(s):'')
    if(s.compare)html+='<div class="fc-grid">'+[s.current,s.compare].map(e=>'<div><b>'+name(s,e)+'</b>'+content(s,e.blocks.find(b=>b.kind==='film'),e,true)+'</div>').join('')+'</div>'
    const a=s.section,preview=a==='preview'
    if(s.sources){
      html+='<div class="fc-tint">'+line(s.snap.name,btn('source',t('关闭','Close')))+
        '<div class="fc-photos">'+s.source.photos.map((u,i)=>'<button data-fc-action="choose" data-key="'+i+'" class="'+(s.core===i?'here':'')+'"><img src="'+h(u)+'" alt="'+(i+1)+'"></button>').join('')+'</div>'+
        '<p>'+h(Object.values(s.source.facts).filter(Boolean).join(' · '))+'</p><label>'+t('画幅','Ratio')+'<select name="ratio">'+['16:9','9:16'].map(v=>'<option '+(v===s.snap.ratio?'selected':'')+'>'+v+'</option>').join('')+'</select></label>'+
        btn('updateSource',t('确认更新资料与主图','Confirm product and image'))+'</div>'
    }
    if(tabs.indexOf(a)>=tabs.indexOf('home')){
      if(a==='creators')html+=picker(s)
      html+=budget(s)
      if(s.references.length)html+='<section>'+s.references.map(r=>'<p>'+t('已引用 ','Linked ')+h(r.blocks.map(FCBook.heading).join('、'))+(r.stale?' · '+t('有新版可引用','New version available'):'')+'</p>').join('')+'</section>'
      if(s.recording)html+=recordForm(s)
      html+=s.records.filter(r=>r.type!=='budget').map(r=>'<p>'+h(recordLabel(s,r.target))+' · '+h(measure(r))+'</p>').join('')
    }
    if(s.source.merchant&&['vision','gallery'].includes(a))html+='<label class="fc-upload">'+t('上传商品图片','Upload a product photo')+'<input type="file" data-listing-upload accept="image/png,image/jpeg,image/webp"></label>'
    if(s.source.merchant&&a==='film')html+='<label>'+t('上传已有成片','Upload an existing video')+'<input type="file" data-listing-film accept="video/mp4"></label>'
    if(a==='rich')html+=line(t('图片制作','Images'),btn('batch',t('选择图片制作','Select images'))+(a==='rich'?btn('canvas',t('下载排版图','Download panels')):''))
    if(a==='rich')html+=FCArt.styleTools(s)+FCArt.slots()
    if(a==='rich')html+='<p class="fc-sub">'+t('编辑文字仅调整排版。已经印在图片里的文字会保留，需要更换底图才能移除。','Editing the text changes the layout. Replace the image to remove lettering baked into it.')+'</p>'
    if(a==='film')html+='<p>'+t('确认分镜后再制作。旧片和已采用版本可随时回看。','Confirm the storyboard before production. Previous cuts stay available.')+'</p>'
    if(a==='story'&&!s.current.confirmed)html+='<small>'+t('保存分镜后需要单独确认，确认分镜不会开始制作。','Confirm saved shots separately. This will not start production.')+'</small>'
    if(a==='story')html+=FCArt.timeline(s)
    const areas=a==='story'?[]:[a]
    for(const area of areas){
      const e=preview?s.adoptedEditions[s.adopted[area]]||s.head:s.current
      const rows=e.blocks.filter(b=>b.section===area&&FCBook.direct(b)&&(!preview||b.id!=='keywords'&&b.id!=='seen'))
      if(rows.length>4&&!preview)html+='<nav class="fc-chapters anchors">'+rows.map(b=>btn('scroll',b.day?'D'+b.day:displayLabel(s,b).slice(0,24),b.id)).join('')+'</nav>'
      html+='<div class="fc-cards '+area+'">'+rows.map(b=>'<article data-fc-block="'+b.id+'">'+
        (s.batch&&['gallery','rich'].includes(area)?'<label><input type="checkbox" name="batch" value="'+b.id+'">'+t('选中','Select')+'</label>':'')+
        content(s,b,e,preview)+'</article>').join('')+'</div>'
    }
    if(a==='film'){
      html+=FCArt.timeline(s,true)
      const pair=s.editions.filter(e=>['V1','V2'].includes(e.label))
      if(pair.length===2)html+=line('洗漱包 · 第 5 镜修改示例',pair.reverse().map(e=>btn('view','查看 '+e.label,e.id)).join('')+btn('example','对比 V1 和 V2'))
    }
    if(s.batch)html+=btn('images',t('制作选中图片','Create selected images'),'','solid')
    if(tabs.indexOf(a)>=7){
      for(const part of tabs.slice(7)){
        if(part===a)continue
        const rows=s.current.blocks.filter(b=>b.section===part&&FCBook.direct(b))
        html+='<section class="fc-continuation">'+line(label(part),btn('jump',t('编辑本章','Edit section'),part))+
          rows.map(b=>'<article><h3>'+h(displayLabel(s,b))+(b.date?' · '+h(b.date):'')+'</h3>'+content(s,b,s.current,true)+'</article>').join('')+'</section>'
      }
    }
    const i=tabs.indexOf(a),prev=tabs[i-1],next=tabs[i+1]
    html+='<div class="fc-reading-nav">'+(prev?btn('jump',t('上一章 · ','Previous · ')+label(prev),prev):'')+
      btn('top',t('返回目录','Back to contents'))+
      (next?btn('jump',t('下一章 · ','Next · ')+label(next),next,'dark'):'')+'</div>'
    return html
  }
  return {budget,contactLabels,render,recordLabel,content,names,measure,termText,termNames}
})()
