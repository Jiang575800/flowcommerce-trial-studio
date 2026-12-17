window.FCCreationActions=(()=>{
  const {draw,send,notify,refresh,file,h,poll}=FCCreation,{tabs,label,text:t,build}=FCBook
  const select=(s,k)=>s.node.querySelector('[name="'+k+'"]')
  const values=(s,k)=>[...s.node.querySelectorAll('[name="'+k+'"]:checked')].map(e=>e.value)
  const target=(s,id)=>s.current.blocks.find(b=>b.id===id)
  const goTop=s=>s.node.scrollIntoView({block:'start'})
  const localKey=(s,id)=>'fc-writing:'+s.scope+':'+id
  const stored=(s,id)=>{try{return JSON.parse(localStorage.getItem(localKey(s,id)))}catch{return null}}
  function download(blob,name){
    const url=URL.createObjectURL(blob),a=document.createElement('a')
    a.download=name;a.href=url;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)
  }
  function formValues(s){
    return Object.fromEntries([...s.node.querySelectorAll('[data-fc-editor] textarea:not(:disabled),[data-fc-editor] select[name=join]:not(:disabled)')].map(el=>[el.name,el.value]))
  }
  function buffer(s){
    const d=s.editor
    if(!d)return
    d.values=formValues(s)
    localStorage.setItem(localKey(s,d.id),JSON.stringify({base:d.base,values:d.values,sequence:d.sequence}))
    clearTimeout(d.timer)
    d.timer=setTimeout(()=>{
      d.sync=(d.sync||Promise.resolve()).then(async()=>{
        if(d.conflict)return
        const saved=await send(s,'drafts/'+d.id,{revision:d.base,sequence:d.sequence,fields:d.values},'PUT')
        d.sequence=saved.sequence
        const marker=s.node.querySelector('[data-fc-saving]')
        if(marker&&s.editor===d)marker.textContent=t('草稿已暂存','Draft saved')
      }).catch(()=>{d.conflict=true;notify(t('草稿有更新，本窗口改动已保留','Draft changed. Edits retained in this window.'))})
    },480)
  }
  async function upload(s,src,music=false){
    if(!src)throw Error(t('请先添加商品图片','Add a product photo first.'))
    if(!music&&!/^(data:image\/|blob:|\/?studio\/|\/api\/creation\/)/i.test(src))throw Error(t('只允许已登记的本地图片','Only registered local pictures are accepted.'))
    const blob=music?src:await fetch(src).then(r=>r.blob())
    const encoded=await new Promise((resolve,reject)=>{
      const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.onerror=reject;r.readAsDataURL(blob)
    })
    return (await send(s,'assets',{bytes:encoded,kind:music?'music':'image',authorized:music})).id
  }
  async function update(s,force=false){
    const fresh=build(s.source,s.key.purpose).snap
    fresh.ratio=select(s,'ratio')?.value||s.snap.ratio
    fresh.sources=s.snap.sources
    if(force||!fresh.sources.length){
      const src=s.source.photos[s.core||0]
      if(src)fresh.sources=[await upload(s,src)]
    }
    await send(s,'sources',{snap:fresh,revision:s.head.id})
    s.snap=fresh
  }
  async function persist(s,change,branch=false){
    const revision=s.editor?.base||s.current.id
    const result=await send(s,'editions',{change,revision,branch})
    if(change.id&&s.section==='story')s.shot=change.id
    s.editor=null
    await refresh(s,result.id)
    draw(s)
    s.node.querySelector('[data-fc-block="'+change.id+'"]')?.scrollIntoView({block:'center'})
  }
  async function clearDraft(s,d){
    clearTimeout(d.timer);await d.sync
    localStorage.removeItem(localKey(s,d.id))
    if(d.sequence&&!d.conflict){
      const saved=await send(s,'drafts/'+d.id,{revision:d.base,sequence:d.sequence,fields:{}},'PUT')
      s.drafts=s.drafts.filter(v=>v.block!==d.id).concat(saved)
    }
  }
  const lines=b=>[FCBook.heading(b),...(b.terms?[FCCreationView.termText(b)]:[]),...Object.entries(b.fields).filter(([k,v])=>v&&k!=='join'&&!(k==='title'&&b.kind==='offer'||k==='profile'&&b.kind==='creator')).map(([k,v])=>label(k)+'\n'+v)].join('\n\n')
  async function exportBook(s,report=false){
    s={...s}
    const rows=[],picked=report?tabs.slice(7):s.section==='preview'?['copy','gallery','rich','film']:[s.section]
    const editions=new Map(),attachments=new Map()
    for(const section of picked){
      const source=s.section==='preview'?s.adoptedEditions[s.adopted[section]]||s.head:s.current
      const e=editions.get(source.id)||FCBook.project(s.source,await send(s,'exports',{revision:source.id}))
      editions.set(e.id,e)
      rows.push(...e.blocks.filter(b=>FCBook.direct(b)&&b.section===section&&(s.section!=='preview'||b.id!=='keywords')).map(b=>[b,e]))
    }
    for(const [b] of rows){
      if(!b.mediaLink)continue
      const ref=s.references.find(r=>r.id===b.mediaLink.reference),src=ref?.blocks.find(v=>v.id===b.mediaLink.block)
      if(src&&file(s,src,ref))attachments.set(ref.id+'/'+src.id,[src,ref])
    }
    rows.push(...attachments.values())
    if(rows.some(([b])=>b.reviewTerms)&&!confirm('有手改内容需要核对金额或日期。仍要导出带核对提示的草稿吗？'))return
    let html='<!DOCTYPE html><html lang="zh"><meta charset="utf-8"><title>'+h(s.snap.name)+'</title><style>body{margin:5% auto;max-width:840px;font:16px/1.65 system-ui;padding:1rem;color:#19202c}article{border-top:1px solid #ddd;white-space:pre-wrap;overflow-wrap:anywhere}img,video{max-width:100%;max-height:560px}small{font-weight:bold}table{border-collapse:collapse;width:100%;white-space:normal}td,th{text-align:left;padding:9px;border:1px solid #ddd}p{margin-top:0}</style><h1>'+h(s.snap.name)+'</h1>'
    html+='<script type="application/json" id="sources">'+JSON.stringify(Object.fromEntries(rows.map(([b,e])=>[b.section,e.id])))+'</script>'
    if(s.section==='preview')html+=FCArt.attributes(s)
    let previous=''
    for(const [b,e] of rows){
      if(previous!==b.section){html+='<h2>'+h(label(b.section))+'</h2>';previous=b.section
        if(b.section==='rich')for(const url of await FCArt.panels(s,e))html+='<img alt="图文成品" src="'+url+'">'
      }
      let content=FCCreationView.content(s,b,e,true)
      const src=await FCCreation.layout(s,b,e)
      if(src){
        const response=await fetch(src)
        if(!response.ok)throw Error(t('素材读取失败','Asset unavailable'))
        const blob=await response.blob()
        const data=await new Promise((resolve,reject)=>{
          const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(blob)
        })
        content=content.replace(h(file(s,b,e)),()=>data).replace(/ data-fc-layout="[^"]+"/g,'')
      }
      const date=b.date||b.day&&s.source.plan?.calendar?.entries?.find(x=>x.day===b.day)?.date
      html+='<article><h2>'+h(FCBook.heading(b))+(date?' · '+h(date):'')+'</h2>'+content+'</article>'
    }
    if(tabs.indexOf(s.section)>=7){
      html+=FCCreationView.budget({...s,budget:false},true)
      for(const r of s.records)if(r.type!=='budget')html+='<article>'+h(FCCreationView.recordLabel(s,r.target))+' · '+h(FCCreationView.measure(r))+'</article>'
      for(const r of s.references)html+='<article>'+h(r.blocks.map(lines).join('\n'))+'</article>'
    }
    download(new Blob([html+'</html>'],{type:'text/html'}),s.key.product+'-'+s.key.platform+'-'+(report?'campaign':s.section)+'.html')
  }
  async function canvas(s,index){
    const panels=await FCArt.panels(s,s.current)
    for(const [i,url] of panels.entries()){
      if(index!==undefined&&+index!==i)continue
      download(await fetch(url).then(r=>r.blob()),s.key.product+'-panel-'+(i+1)+'.png')
    }
  }
  async function act(s,action,id,b){
    const row=target(s,id),revision=s.current.id
    if(action==='selectCreators'){
      if(s.savingChoices)return
      const people=s.current.blocks.filter(b=>b.kind==='creator')
      const ids=id==='all'?people.map(b=>b.id):id==='none'?[]:values(s,'creatorPick')
      if(people.every(b=>b.terms.chosen===ids.includes(b.id)))return
      s.savingChoices=true
      s.node.querySelectorAll('[name=creatorPick]').forEach(x=>x.disabled=true)
      try{await persist(s,{operation:'selectCreators',ids})}finally{s.savingChoices=false}
      return
    }
    if(action==='addCreator'){
      const direction=select(s,'direction').value,handle=select(s,'handle').value.trim()
      if(!handle){select(s,'handle').focus();throw Error('请填写达人账号')}
      const original=target(s,direction),contact={direction,handle,angle:select(s,'angle').value.trim(),fit:select(s,'fit').value.trim()}
      const change={id:direction,contact,operation:'addCreator',replaceSlot:select(s,'replaceSlot').checked,fields:FCBook.addition(s.source,original,handle)}
      await persist(s,change)
      const added=s.current.blocks.find(x=>x.contact?.handle===handle)
      if(added)FCCreation.focus(s,'[data-fc-block="'+added.id+'"]')
      return
    }
    if(action==='saveStyle'){
      if(!s.styling||s.styling.base!==revision)return notify('请先调整样式')
      const result=await send(s,'styles',{revision,style:s.styling.value})
      s.styling=null;await refresh(s,result.id);draw(s);return
    }
    if(action==='resetStyle'){s.styling=null;draw(s);return}
    if(action==='panel')return canvas(s,id)
    if(action==='mobile'||action==='desktop'){s.mobile=action==='mobile';draw(s);return}
    if(action==='fullscreen'){
      if(document.fullscreenElement)return document.exitFullscreen()
      return s.node.requestFullscreen()
    }
    if(action==='example'){
      const first=s.editions.find(x=>x.label==='V1'),second=s.editions.find(x=>x.label==='V2')
      await refresh(s,second.id)
      s.compare=await send(s,'editions/'+first.id)
      draw(s);goTop(s);return
    }
    if(action==='shot'){
      s.shot=id;s.editor=null;draw(s)
      s.node.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'});return
    }
    if(action==='seek'){
      s.shot=id
      const player=s.node.querySelector('[data-fc-block=cut] video')
      if(player)player.currentTime=Number(b.dataset.at)
      for(const el of s.node.querySelectorAll('.fc-strip button'))el.setAttribute('aria-pressed',String(el===b))
      return
    }
    if(action==='facts'){
      if(document.fullscreenElement)await document.exitFullscreen()
      if(!s.source.merchant)return FCHub.open(s.source.p.n,s.key.platform,0)
      const entry=document.querySelector('#listing-panel .listing-tabs [data-tab=facts]')
      if(entry&&!entry.closest('[hidden]'))return entry.click()
      return Integration.show('fc-listing','flow')
    }
    if(action==='origin'){
      const [section,key]=id.split('/')
      if(document.fullscreenElement)await document.exitFullscreen()
      const adopted=s.adopted[section]
      await act(s,'jump',section)
      if(adopted){await refresh(s,adopted);draw(s)}
      if(key)FCCreation.focus(s,'[data-fc-block="'+key+'"]')
      return
    }
    if(action==='top')return goTop(s)
    if(action==='zoom'){
      const modal=document.createElement('dialog'),img=new Image()
      img.src=b.querySelector('img').src
      modal.className='fc-zoom'
      modal.append(img)
      document.body.append(modal);modal.onclose=()=>modal.remove()
      modal.onclick=()=>modal.close();modal.showModal();return
    }
    if(action==='replaceImage'){
      const el=document.createElement('input')
      el.type='file';el.accept='image/png,image/jpeg,image/webp'
      el.onchange=async()=>{
        const data=el.files[0]
        if(!data)return
        const url=URL.createObjectURL(data)
        try{
          const asset=await upload(s,url)
          if(s.current.id!==revision)throw Error(t('版本已变化，请重新选择图片','Version changed. Select again.'))
          await persist(s,{id,asset,replace:true})
        }catch(error){notify(error.message)}finally{URL.revokeObjectURL(url)}
      }
      el.click();return
    }
    if(action==='cancelQuestion'){
      await send(s,'proposals/'+id+'/cancel',{})
      if(s.ask?.draft)sessionStorage.removeItem(s.ask.draft)
      s.taskId=s.proposal=s.plan=s.ask=null
      await refresh(s);await poll();draw(s);return
    }
    if(action==='tasks')return FCCreation.tasks()
    if(action==='proposal')return FCCreation.task(s,id)
    if(action==='scroll')return s.node.querySelector('[data-fc-block="'+id+'"]').scrollIntoView({block:'start'})
    if(action==='clip'){
      const [block,key]=id.split('.')
      try{await navigator.clipboard.writeText(target(s,block).fields[key])}
      catch{throw Error(t('复制失败，请选中英文手动复制。','Select and copy the text manually.'))}
      const original=b.textContent;b.textContent=t('已复制','Copied');setTimeout(()=>b.textContent=original,1400)
      return notify(t('已复制英文','Copied'))
    }
    if(action==='copy'){
      await navigator.clipboard.writeText(row?lines(row):s.current.blocks.filter(b=>b.section===s.section&&FCBook.direct(b)).map(lines).join('\n\n'))
      return notify(t('已复制','Copied'))
    }
    if(action==='download'){
      const res=await fetch(await FCCreation.layout(s,row));if(!res.ok)throw Error(t('素材不可用','Asset unavailable'))
      const blob=await res.blob()
      return download(blob,s.key.product+'-'+row.id+'.'+(blob.type.split('/')[1]||'jpg'))
    }
    if(action==='export'||action==='report')return exportBook(s,action==='report')
    if(action==='canvas')return canvas(s)
    if(action==='edit'){
      const d=s.drafts.find(v=>v.block===id),prior=stored(s,id)
      const saved=prior?.values||d?.fields||{},restoring=Object.keys(saved).length>0
      s.editor={id,values:saved,sequence:d?.sequence||0,base:restoring?(prior?.base||d?.base):revision}
      if(restoring)notify(t('已恢复暂存内容','Recovered draft'))
      draw(s);s.node.querySelector('[data-fc-editor] textarea')?.focus();return
    }
    if(action==='save'||action==='branch'){
      const d=s.editor,fields=formValues(s)
      clearTimeout(d.timer);await d.sync
      if(d.conflict&&action!=='branch')throw Error(t('草稿有冲突，请另存为分支','Conflict. Save a new branch.'))
      const idx=select(s,'media')?.value,change={id,fields}
      if(row.kind==='creator'&&select(s,'chosen')){
        const terms=structuredClone(row.terms||FCPlan.agreement(s.source.plan||{}, {},s.key.platform==='tiktok'))
        change.contact={direction:row.contact?.direction||row.id}
        for(const key of Object.keys(FCCreationView.contactLabels))change.contact[key]=select(s,'contact-'+key).value.trim()
        terms.chosen=select(s,'chosen').checked
        for(const k of Object.keys(FCCreationView.termNames)){
          const input=select(s,'personal-'+k)
          if(!input.reportValidity())return
          terms.overrides[k]=input.value===''?null:k==='dueDate'?input.value:k==='samples'?Number(input.value):FCPlan.cents(input.value)
        }
        if(JSON.stringify(terms)!==JSON.stringify(row.terms)||change.contact.handle!==(row.contact?.handle||'')){
          change.terms=terms
          const adjusted=FCBook.reprice(s.source,row,terms,fields,change.contact.handle)
          change.reviewTerms=adjusted.review
          change.fields=adjusted.fields
        }
      }
      if(select(s,'postDate')&&select(s,'postDate').value!==(row.date||''))change.date=select(s,'postDate').value
      if(select(s,'linked')){
        const [reference,block]=select(s,'linked').value.split('/')
        change.mediaLink=reference?{reference,block}:null
      }
      if(idx){
        const a=await upload(s,s.source.photos[+idx-1])
        change.refs=[a];if(row.kind!=='shot')change.asset=a
      }
      if(row.baked)change.replace=confirm(t('原图含文字，重新排版不会去除原有文字。继续？','Existing text is baked into this image. Continue?'))
      await persist(s,change,action==='branch')
      return clearDraft(s,d)
    }
    if(action==='up'||action==='down')return persist(s,{id,operation:'move',direction:action==='up'?-1:1})
    if(['remove','insert'].includes(action))return persist(s,{id,operation:action})
    if(action==='lock')return persist(s,{id,operation:'lock',locked:row.locked.length?[]:Object.keys(row.fields)})
    if(action==='legacy'){
      const box=b.closest('.fc-line').querySelector('p')
      if(box.hidden)box.textContent=(await send(s,'legacy-copy/'+id)).value
      box.hidden=!box.hidden
      return
    }
    if(action==='history'){s.history=!s.history;s.expanded=true;s.compare=null;await refresh(s,revision)}
    if(action==='view'){s.editor=s.plan=s.ask=s.styling=null;s.history=false;s.compare=null;s.proposal=null;await refresh(s,id)}
    if(action==='compare')s.compare=await send(s,'editions/'+id)
    if(action==='restore'){await send(s,'restore',{revision:s.head.id,from:id});s.history=false;s.compare=null;await refresh(s)}
    if(action==='adopt'){
      await send(s,'adoptions',{section:s.section,revision,expected:s.adopted[s.section]})
      await refresh(s,revision);notify(t('已采用，预览已更新','Adopted. Preview updated.'))
    }
    if(action==='confirm'){
      if(!s.current.confirmed){await send(s,'confirm',{revision});await refresh(s)}
      s.section='film'
    }
    if(action==='expand'||action==='collapse'){s.expanded=action==='expand';s.history=false}
    if(action==='jump'){
      if(!s.source.merchant&&(id==='creators'||(tabs.indexOf(id)>=7)!==(tabs.indexOf(s.section)>=7))){
        if(document.fullscreenElement)await document.exitFullscreen()
        return FCHub.open(s.source.p.n,s.key.platform,tabs.indexOf(id)>=7?id:tabs.indexOf(id)+1)
      }
      if(s.editor)buffer(s)
      s.budget=s.recording=s.sources=false
      s.expanded=true
      if(id==='preview')await refresh(s)
      s.positions??={}
      const current=[...s.node.querySelectorAll('[data-fc-block]')].find(el=>el.getBoundingClientRect().bottom>110)
      if(current)s.positions[s.section]=current.dataset.fcBlock
      s.taskId=null;s.section=id;s.history=false;s.editor=s.ask=s.plan=s.proposal=s.compare=null;s.batch=false
    }
    if(action==='cancel'){
      if(s.editor)await clearDraft(s,s.editor)
      if(s.ask?.draft)sessionStorage.removeItem(s.ask.draft)
      s.ask=s.editor=s.plan=null
    }
    if(action==='dismiss'){s.taskId=s.ask=s.plan=s.proposal=null;await refresh(s)}
    if(action==='source')s.sources=!s.sources
    if(action==='choose')s.core=+id
    if(action==='updateSource'){await update(s,true);s.sources=false;notify(t('已更新资料','Updated'))}
    if(action==='batch')s.batch=!s.batch
    if(['ask','one','regen','feedback','image','images','retouch','answer','continue','allPictures','wholeRich'].includes(action)){
      if(action==='feedback')s.section='story'
      const p=['answer','continue'].includes(action)?s.proposal:null
      const ids=action==='images'?values(s,'batch'):row?[id]:[]
      if(action==='images'&&!ids.length)throw Error(t('请选择图片','Select images'))
      const mode=action==='ask'?id:['regen','wholeRich'].includes(action)?'regenerate':['retouch','image','images','allPictures'].includes(action)?'image':'edit'
      const draft=['fc-opinion',s.scope,revision,s.section,action,...(b?.dataset?.field?[b.dataset.field]:[]),id||ids.join(','),p?.id].join(':')
      const legacyPhoto=action==='answer'&&p.spec.section==='gallery'&&p.spec.mode!=='image'
      const type=p?.spec.mode==='image'||legacyPhoto?'image':mode
      s.ask={ids:p?p.spec.ids:ids,mode:type,legacyPhoto,retouch:legacyPhoto||action==='retouch'||action==='continue'&&type==='image',
        includeImages:action==='wholeRich'||s.section==='rich'&&mode==='fill',draft,value:sessionStorage.getItem(draft)||'',
        parent:p?.id,question:p?.state==='clarify'?p.question:null,continuing:action==='continue'}
      if(!p&&s.section==='creators'&&!s.ask.ids.length){
        s.ask.ids=s.current.blocks.filter(item=>item.kind==='creator'&&(s.source.creator||item.terms?.chosen)).map(b=>b.id)
        if(!s.ask.ids.length){s.ask=null;throw Error('请先选择合作对象')}
      }
      if(s.source.creator&&b?.dataset?.field)s.ask.field=b.dataset.field
      if(action==='allPictures'||action==='wholeRich')s.ask.ids=s.current.blocks.filter(x=>x.section===s.section&&!x.locked.length).map(x=>x.id)
      if(action==='answer'&&!legacyPhoto)s.ask.mode=p.spec.mode
      if(!p)s.proposal=null
      s.expanded=true;s.history=false;s.plan=s.editor=null
      draw(s);FCCreation.focus(s,'[data-fc-ask]');return
    }
    if(action==='plan'){
      const a=s.ask,box=select(s,'instruction'),prompt=box?.value.trim()||''
      if((a.parent||a.mode==='edit'||a.retouch)&&!prompt){
        s.node.querySelector('[data-fc-required]').textContent=t('请填写修改意见后再继续。','Enter your instructions first.')
        box.focus();return
      }
      a.value=prompt
      const media=['produce','vision','image'].includes(a.mode)||a.includeImages
      if(!s.capabilities.ai&&a.mode!=='produce'&&a.mode!=='vision')throw Error(t('暂未配置生成服务，仍可编辑与导出','Generation unavailable. You can still edit and export.'))
      if(media&&!s.snap.sources.length)await update(s)
      const shots=values(s,'shots')
      const spec={revision,mode:a.mode,ids:shots.length?shots:a.ids,section:s.section,field:a.field||select(s,'field')?.value||undefined,instruction:prompt,
        reuse:!select(s,'force')?.checked}
      if(s.source.creator)a.field=spec.field
      if(a.parent)Object.assign(spec,{answer:a.question?prompt:undefined,parent:a.parent})
      if(a.retouch&&(!a.parent||a.legacyPhoto)){
        spec.retouch=true;spec.current={}
        for(const k of spec.ids){
          const original=target(s,k)
          if(!original.asset)spec.current[k]=await upload(s,await FCCreation.layout(s,original))
        }
      }
      if(a.includeImages){
        spec.includeImages=true
        spec.missingImages=s.current.blocks.filter(b=>b.section==='rich'&&!file(s,b)&&!b.locked.length).map(b=>b.id)
      }
      if(select(s,'music')?.files[0])spec.music=await upload(s,select(s,'music').files[0],true)
      const plan=await send(s,'plans',{spec})
      if(s.ask!==a||!s.node.isConnected)return
      s.plan=plan
      draw(s)
      for(const input of s.node.querySelectorAll('[data-fc-ask] textarea,[data-fc-ask] select,[name="shots"],[name="music"],[name="force"]'))input.disabled=true
      if(select(s,'instruction'))select(s,'instruction').value=prompt
      for(const el of s.node.querySelectorAll('[name="shots"]'))el.checked=shots.includes(el.value)
      return
    }
    if(action==='submit'){
      const auth=select(s,'authorized')?.checked
      if(s.plan.reference&&!auth)throw Error(t('请确认图片授权','Confirm rights first'))
      s.plan.operationId??=crypto.randomUUID()
      const plan=s.plan,ask=s.ask
      s.submitting=true
      let result
      try{
        result=await send(s,'jobs',{plan:plan.id,consent:true,authorize:auth,operationId:plan.operationId})
      }catch(error){
        if(error.status&&error.status<500)throw error
        result=(await FCCreation.call('tasks')).tasks.find(j=>j.scope===s.scope&&j.plan===plan.id)
        if(!result)throw Error(t('暂时无法确认受理情况，请先查看生成任务。修改意见已保留。','Check Tasks before continuing. Your input is safe.'))
      }finally{s.submitting=false}
      sessionStorage.removeItem(ask.draft)
      if(s.plan!==plan)return
      s.taskId=result.id
      s.ask=s.plan=s.proposal=null;s.batch=false
      draw(s);await poll();return
    }
    if(action==='accept'||action==='reject'){
      const p=s.proposal
      const result=await send(s,'proposals/'+p.id+'/decisions',{reject:action==='reject',branch:p.base!==s.head.id})
      s.ask=s.plan=s.taskId=s.proposal=null;await refresh(s,result.id);await poll()
    }
    if(s.source.creator&&['accept','restore'].includes(action)&&s.head.id===s.current.id){
      const c=s.source.creator
      if(!s.node.isConnected||!c.apply(c.restore(s.head.blocks[0].fields)))throw Error(t('新版已保存，当前方案已变化。请重新核对历史版本。','Saved to history. Check the current plan before using it.'))
      return
    }
    if(action==='budget')s.budget=!s.budget
    if(action==='saveBudget'){
      const numbers={}
      for(const k of Object.keys(FCCreationView.names)){
        const field=select(s,k)
        if(!field.reportValidity())return
        numbers[k]=field.value===''?null:Math.round(+field.value*(['days','samples'].includes(k)?1:100))
      }
      const adjustments=s.current.blocks.filter(b=>b.terms&&!b.locked.length).map(b=>{
        const terms=structuredClone(b.terms)
        for(const k of ['rateBp','samples','fee'])terms.defaults[k]=numbers[k]
        return {id:b.id,...FCBook.reprice(s.source,b,terms,b.fields)}
      })
      await send(s,'records',{record:{type:'budget',target:'current',numbers},revision,adjustments})
      s.budget=false;await refresh(s)
    }
    if(action==='record')s.recording=!s.recording
    if(action==='saveRecord'){
      const note=select(s,'note').value.trim(),window=select(s,'period').value.trim()
      if(!note||!window)throw Error(t('请补充来源和时间范围','Enter the source and dates'))
      const type=select(s,'recordType').value,numbers={}
      if(type==='performance')for(const k of ['spend','revenue','orders','clicks','refunds']){
        const el=select(s,k)
        if(!el.reportValidity())return
        numbers[k]=el.value===''?null:Math.round(+el.value*(['orders','clicks'].includes(k)?1:100))
      }
      const record={type,window,note,numbers,target:select(s,'recordTarget').value}
      await send(s,'records',{record})
      s.recording=false;await refresh(s,revision)
    }
    if(action==='pin'){
      const refs=['copy','gallery','rich','film'].filter(k=>s.adopted[k])
      if(!refs.length)throw Error(t('请先采用上架版本','Adopt a listing version first'))
      for(const area of refs){
        const e=s.adoptedEditions[s.adopted[area]]
        if(!s.references.some(r=>r.revision===e.id&&r.blocks[0]?.section===area))await send(s,'references',{reference:{source:s.scope,revision:e.id,ids:e.blocks.filter(b=>b.section===area).map(b=>b.id)}})
      }
      await refresh(s,revision)
    }
    draw(s)
    if(action==='jump'&&s.positions[id]){
      const el=s.node.querySelector('[data-fc-block="'+s.positions[id]+'"]')
      if(el)return el.scrollIntoView({block:'start'})
    }
    if(['jump','history','ask','one','regen','feedback','image','images','view','compare','expand','restore'].includes(action))goTop(s)
  }
  return {act,buffer}
})()
