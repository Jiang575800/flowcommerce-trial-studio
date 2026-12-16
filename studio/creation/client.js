window.FCCreation=(()=>{
  'use strict'
  const {label,text:t,build,merchant,tabs}=FCBook
  const api='/api/creation/v1/'
  const h=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))
  const btn=(act,title,id='',kind='')=>'<button type="button" class="'+kind+'" data-fc-action="'+act+'" data-key="'+h(id)+'">'+h(title)+'</button>'
  const notify=msg=>window.Integration?.notify?.(msg)
  const path=(s,name)=>'scopes/'+s.scope+'/'+name
  const assetUrl=(s,id)=>api+path(s,'assets/'+id+'/revisions/1/content')
  const file=(s,b,edition=s.current)=>b.asset?assetUrl(s,b.asset):b.kind==='film'?
    edition.master?api+path(s,'masters/'+edition.master):s.source.film:s.media[b.id]
  async function layout(s,b,e){
    const src=file(s,b,e)
    if(!s.source.layout||b.asset||!['gallery','rich'].includes(b.kind)||!/^[GA][0-9]+$/.test(b.id))return src
    s.renders??=new Map()
    if(!s.renders.has(b.id)){
      const image=s.source.layout(b.id).then(blob=>!blob?src:new Promise((resolve,reject)=>{
        const reader=new FileReader()
        reader.onload=()=>resolve(reader.result)
        reader.onerror=reject
        reader.readAsDataURL(blob)
      })).catch(()=>src)
      s.renders.set(b.id,image)
    }
    return s.renders.get(b.id)
  }
  const local=location.protocol!=='file:'
  let session,latest=[],active,pending,notification=false
  const age=s=>s<60?Math.max(0,Math.floor(s))+t(' 秒',' s'):Math.ceil(s/60)+t(' 分钟',' min')
  function progress(job){
    const elapsed=Math.max(0,(Date.now()-job.started)/1000)
    const messages={
      unknown:t('受理状态待核对，请勿重新提交','Submission uncertain. Do not resubmit.'),
      invalid:t('内容未通过检查，已保留原稿','Could not validate the response. Original retained.'),
      failed:t('部分内容未完成，已保留成功项','Incomplete. Finished items kept.'),
      post_failed:t('合成未完成，可继续处理','Assembly incomplete. Resume processing.'),
      done:({pending:t('等待审核','Ready for review'),clarify:t('需要补充信息','Clarification needed'),accepted:t('已接受','Accepted'),rejected:t('已拒绝','Rejected'),no_change:t('原稿无需变动','No change')})[job.proposal]||t('已完成','Done')
    }
    if(messages[job.state])return messages[job.state]
    const suffix=' · '+t('已用 ','Elapsed ')+age(elapsed)
    if(elapsed>job.eta)return t('生成马上完成，请耐心等待','Finishing up. Thanks for waiting.')+suffix
    const stage=job.state==='waiting'?t('等待中','Waiting'):job.state==='assembling'?t('整理成果','Finalizing'):t('生成中','Creating')
    return stage+' · '+t('预计共 ','Estimated total ')+age(job.eta)+suffix
  }
  async function call(name,body,method='POST'){
    const r=await fetch(api+name,{method:body?method:'GET',headers:body?{'Content-Type':'application/json'}:{},
      body:body?JSON.stringify({operationId:crypto.randomUUID(),...body}):undefined,cache:'no-store'})
    const data=await r.json()
    if(!r.ok)throw Object.assign(Error(data.error||t('无法保存，请稍后重试','Could not save. Try again.')),{status:r.status})
    return data
  }
  const start=()=>session??=call('tasks').catch(e=>{session=null;throw e})
  const send=(s,name,body,method)=>call(path(s,name),body,method)
  async function refresh(s,view){
    Object.assign(s,await send(s,'book'))
    s.current=view&&view!==s.head.id?await send(s,'editions/'+view):s.head
    s.adoptedEditions={}
    for(const id of new Set(Object.values(s.adopted)))s.adoptedEditions[id]=id===s.head.id?s.head:await send(s,'editions/'+id)
    s.view=view
  }
  const areaOf=st=>st.area==='promotion'?st.tab:['vision','','copy','gallery','rich','story','film','preview'][st.stage]
  const taskPanel=document.createElement('dialog')
  taskPanel.className='fc-task-panel fc-paper';taskPanel.dataset.noI18n=''
  const taskButton=document.createElement('button')
  taskButton.className='fc-task-entry';taskButton.type='button';taskButton.dataset.noI18n=''
  function attach(){
    const anchor=document.getElementById('menu')
    if(anchor&&!taskButton.isConnected)anchor.before(taskButton)
    if(document.body&&!taskPanel.isConnected)document.body.append(taskPanel)
    taskButton.textContent=t('生成任务','Tasks')+(latest.some(j=>!j.read&&j.ended)?' •':'')
  }
  function taskList(){
    taskPanel.innerHTML='<div class="fc-line"><h2>'+t('生成任务','Tasks')+'</h2>'+btn('close',t('关闭','Close'))+'</div>'+
      (latest.map(j=>'<article><b>'+h(j.name)+'</b><p>'+h(j.key.platform==='amazon'?'Amazon':'TikTok Shop')+' · '+label(j.section)+' · '+h(progress(j))+'</p>'+
        btn('visit',t('查看结果','View result'),j.id,'solid')+
        (['failed','post_failed'].includes(j.state)?btn('recover',j.missing?t('确认只补缺失内容','Confirm missing items'):t('继续处理','Resume'),j.id):'')+'</article>').join('')||'<p>'+t('暂无生成任务','No tasks yet')+'</p>')
  }
  taskButton.onclick=()=>{taskList();taskPanel.showModal();poll()}
  taskPanel.onclick=async ev=>{
    const b=ev.target.closest('button');if(!b)return
    const job=latest.find(j=>j.id===b.dataset.key)
    try{
      if(b.dataset.fcAction==='recover'){
        b.disabled=true
        await send(job,'jobs/'+job.id+'/recover',{confirm:!!job.missing,consent:!!job.missing})
        await poll();return
      }
      taskPanel.close()
      if(!job)return
      await call('tasks/'+job.id+'/read',{})
      if(active?.scope===job.scope&&active.node.isConnected&&active.node.getBoundingClientRect().width){
        return openTask(active,job)
      }
      pending=job
      const product=window.FCproducts.find(p=>p.id===job.key.product)
      if(product){
        const st=['vision','','copy','gallery','rich','story','film','preview'].indexOf(job.section)
        return FCHub.open(product.n,job.key.platform,st<0?job.section:st,job.key.purpose==='promotion'?'fc-materials':undefined)
      }
      if(!window.Integration?.select(job.key.product))throw Error(t('请切换到原商品所在店铺','Select the original store.'))
      FCStoreListings.switchPlatform(job.key.platform,null);Integration.show('fc-listing','flow')
    }catch(e){notify(e.message)}finally{b.disabled=false}
  }
  async function openTask(s,job){
    pending=null
    s.section=job.section;s.expanded=true
    await refresh(s,job.revision)
    s.proposal=job.proposal?await send(s,'proposals/'+job.id):null
    s.editor=null;s.history=false
    draw(s)
    s.node.scrollIntoView({block:'start'})
  }
  async function poll(){
    if(!local)return
    try{
      const {tasks}=await (session?call('tasks'):start())
      if(notification&&tasks.some(j=>j.ended&&!j.read&&latest.find(v=>v.id===j.id&&!v.ended)))notify(t('生成任务已更新，可在顶部查看','A task has finished. View it in Tasks.'))
      latest=tasks;notification=true;attach()
      if(taskPanel.open)taskList()
      if(active?.node.isConnected)updateProgress(active)
    }catch{}
  }
  function updateProgress(s){
    const host=s.node.querySelector('[data-fc-status]')
    if(!host)return
    const j=latest.find(v=>v.scope===s.scope&&v.section===s.section&&!['accepted','rejected','no_change'].includes(v.proposal))
    host.hidden=!j
    if(j)host.innerHTML='<span>'+h(progress(j))+'</span>'+(j.proposal?btn('proposal',t('查看结果','View result'),j.id):btn('tasks',t('查看任务','Tasks')))
  }
  function draw(s){
    if(!s.node.isConnected)return
    s.node.parentElement.classList.toggle('fc-book-open',s.expanded)
    const root=s.node.getRootNode()
    if(root.host){
      const tab=s.expanded?s.section:s.entry
      const stage=['vision','','copy','gallery','rich','story','film','preview'].indexOf(tab)
      for(const el of root.querySelectorAll('.fc-head nav.fc-steps [data-step]')){
        el.setAttribute('aria-current',el.dataset.step===String(stage<0?tab:stage)?'step':'false')
      }
    }
    s.node.innerHTML=FCCreationView.render(s)
    for(const img of s.node.querySelectorAll('img[data-fc-layout]')){
      const b=s.blocks.find(row=>row.id===img.dataset.fcLayout)
      if(b)layout(s,b).then(src=>{if(src&&img.isConnected)img.src=src})
    }
    s.node.querySelectorAll('textarea').forEach(resize)
    updateProgress(s)
  }
  function resize(el){el.style.height='auto';el.style.height=el.scrollHeight+8+'px'}
  function mount(parent,source,section,purpose='listing',route){
    if(!parent||!section||!local)return
    if(!source?.p)return
    const prior=parent.querySelector(':scope > .fc-paper')
    if(prior?.state?.section===section&&prior.state.source.p.id===source.p.id&&prior.state.source.platform===source.platform&&prior.state.source.plan?.editedAt===source.plan?.editedAt&&prior.state.source.copyAt===source.copyAt&&!pending)return
    prior?.remove()
    const node=document.createElement('div')
    node.className='fc-paper';node.dataset.noI18n=''
    let data
    try{data=build(source,purpose,pending?.key.locale)}catch(e){console.error('Creation view',e.name,e.message.slice(0,120));return}
    const s=active=node.state={...data,node,section,entry:section,route,expanded:!!(source.merchant&&section!=='vision'||['film','story'].includes(section)||pending)}
    parent.classList.remove('fc-book-open')
    parent.prepend(node)
    node.addEventListener('click',async e=>{
      const b=e.target.closest('[data-fc-action]')
      if(!b)return
      e.preventDefault();e.stopPropagation()
      if(b.disabled)return
      b.disabled=true
      try{await FCCreationActions.act(s,b.dataset.fcAction,b.dataset.key,b)}
      catch(error){
        const feedback=s.node.querySelector('[data-fc-error]')
        if(feedback){feedback.textContent=error.message;feedback.hidden=false}
        notify(error.message)
      }finally{b.disabled=false}
    })
    node.addEventListener('input',e=>{
      if(e.target.matches('textarea'))resize(e.target)
      if(e.target.closest('[data-fc-editor]'))FCCreationActions.buffer(s)
    })
    s.ready=(async()=>{
      await start()
      const {scope}=await call('resolve',{key:data.key,snap:data.snap,blocks:data.blocks,editedAt:source.plan?.editedAt,copyAt:source.copyAt,budget:source.plan?FCBook.money(source,[]).v:undefined,legacy:data.legacy,archived:data.archived})
      s.scope=scope
      await refresh(s)
      if(!node.isConnected)return
      if(s.source.merchant&&s.snap.sources.length===0){
        const updated=build(s.source,s.key.purpose).snap
        if(Object.keys(updated.facts).length&&JSON.stringify(s.snap.facts)!==JSON.stringify(updated.facts)){
          await send(s,'sources',{snap:{...updated,ratio:s.snap.ratio},revision:s.head.id})
          s.snap.facts=updated.facts
        }
      }
      if(pending?.scope===scope)return openTask(s,pending)
      if(s.adopted[section]||section==='preview'&&Object.keys(s.adopted).length||s.head.parent&&!['V2','同步推广设置','同步上架文案'].includes(s.head.label)&&section!=='vision')s.expanded=true
      draw(s)
    })().catch(e=>{
      if(node.isConnected)node.textContent=t('创作记录暂不可用','Could not load saved work')+' · '+e.message
    })
  }
  function init(){
    if(!local)return
    attach();poll()
    setInterval(()=>{attach();poll()},4000)
    document.addEventListener('integration-route-change',attach)
    document.addEventListener('ui-language-change',attach)
  }
  document.addEventListener('DOMContentLoaded',init)
  return {h,btn,path,send,start,call,mount,merchant,progress,poll,refresh,draw,assetUrl,file,layout,age,notify,tasks:()=>taskButton.click(),
    task:(s,id)=>openTask(s,latest.find(j=>j.id===id)),areaOf}
})()
