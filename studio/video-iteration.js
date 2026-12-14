// Online editing is an enhancement to the two existing film surfaces. The archived
// player, original frames and file:// navigation remain available without a server.
(() => {
  'use strict';
  const M = window.FCVideoIterationModel;
  if (!M || !/^https?:$/.test(location.protocol)) return;
  const css = new URL('video-iteration.css',document.currentScript.src).href;
  const sessions=new Map(), owners=new WeakMap();
  const esc = value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const active=v=>['submitting','queued','running','processing','pending','downloading'].includes(v?.status);
  const english=()=>window.UII18n?.locale==='en';
  const text=(zh,en)=>english()?en:window.UII18n?.translate?.(zh)||zh;
  const names={
    submitting:['正在提交','Submitting'],queued:['排队中','Queued'],pending:['等待处理','Pending'],
    running:['生成中','Generating'],processing:['生成中','Generating'],downloading:['正在下载','Downloading'],
    succeeded:['已生成','Ready'],failed:['生成失败','Generation failed'],unknown:['等待核对任务','Awaiting verification'],
    cancelled:['已取消','Cancelled'],expired:['已过期','Expired'],
  };
  const messages={
    '网络中断。重新连接后可继续查询原任务。':'Connection lost. Reconnect to check the existing job.',
    '视频服务暂时不可用。':'The video service is temporarily unavailable.',
    '视频服务暂时无法处理请求。':'The video service could not process this request.',
    '视频服务暂时无法处理该请求。':'The video service could not process this request.',
    '生成服务尚未配置密钥。':'The video generation service is not configured.',
    '服务端尚未配置拟光密钥。':'The video generation service is not configured.',
    '该工作区已更新，请刷新后再提交。':'This workspace has been updated. Refresh before submitting again.',
    '找不到此版本。':'This version could not be found.',
    '请求正文过大。':'The request is too large.',
    '分镜请求过大，请减少素材说明或图片大小。':'Reduce the reference image size or shorten the descriptions and try again.',
    '分镜尝试失败，草稿已保留。':'Storyboard generation failed. Your draft was kept.',
    '分镜超过模型输出长度，原稿已保留。':'The storyboard exceeded the model output limit. Your original draft was kept.',
    '分镜模型没有返回正文。':'The storyboard model did not return any text.',
    '本机缓存缺失，可续查原任务恢复成片。':'The cached video is missing. Check the existing job to recover it.',
    '成片缓存暂未完成，可续查原任务。':'The video is still being cached. Check the existing job again shortly.',
    '同一分镜请求已提交，请稍后刷新草稿。':'This storyboard request has already been submitted. Refresh the draft shortly.',
    '成片地址尚未返回，可稍后续查。':'The video URL is still pending. Check the existing job again shortly.',
    '请先保存完整分镜。':'Save the complete storyboard first.',
    '只能采纳已完成的视频。':'You can adopt a completed video.',
    '视频工作区不存在。':'This video workspace could not be found.',
    '目标时长请填写 3–30 之间的整数秒。':'Enter a whole-number duration from 3 to 30 seconds.',
    '参考图上传未完成。':'The reference image upload did not finish.',
    '请填写可公开读取的 HTTPS 图片地址。':'Enter a publicly accessible HTTPS image URL.',
    '最多可添加 9 张商品参考图。':'You can add up to 9 product reference images.',
    '请先连接视频服务。':'Connect to the video service first.',
    '正在编写分镜…':'Writing storyboard…',
    '正在保存分镜…':'Saving storyboard…',
    '正在提交视频…':'Submitting video…',
    '正在保存采纳结果…':'Saving selected version…',
    '正在查询任务…':'Checking job status…',
    '生成视频前请添加至少一张商品参考图。':'Add at least one product reference image before generating a video.',
    '请先写下要修改的内容或制作要求。':'Enter revision notes or production requirements first.',
    '请先确认一份分镜。':'Confirm a storyboard first.',
    '每张参考图须为 4 MiB 以内的 JPG、PNG 或 WebP。':'Each image must be a JPG, PNG, or WebP of 4 MiB or less.',
    '读取图片失败。':'Could not read the image.',
    '镜头数量超过目标帧数。':'There are more shots than frames in the requested duration.',
    '本轮分镜按服务配置使用参考图说明；生成视频时仍发送所选原图。':'The storyboard uses the reference image descriptions. Video generation still uses the selected original images.',
    '该分镜通道不支持图片输入，本轮按参考图说明和商品资料编写；生成视频时仍发送所选原图。':'The storyboard service uses image descriptions and product details for this draft. Video generation still uses the selected original images.',
  };
  const refreshed=' 已读取其他页面的新版本，请核对后再提交。';
  function translatedMessage(value){
    if(!value || !english() || !/\p{Script=Han}/u.test(value))return value||'';
    if(value.endsWith(refreshed)){
      const previous=translatedMessage(value.slice(0,-refreshed.length));
      if(previous)return previous+' The latest workspace version has been loaded. Review it before submitting again.';
    }
    return Object.hasOwn(messages,value)?messages[value]:null;
  }
  function errorCopy(value){
    const translated=translatedMessage(value);
    return {message:translated??'The video service could not complete this request.',source:translated===null?value:''};
  }
  const format=t=>Number(Number(t).toFixed(2));
  const btn=(action,label,disabled=false,cls='')=>'<button type="button" data-vi-act="'+action+'" class="'+cls+'" '+(disabled?'disabled':'')+'>'+esc(label)+'</button>';
  const input=(label,field,value,rows=2)=>'<label>'+esc(label)+'<textarea data-vi-field="'+field+'" rows="'+rows+'">'+esc(value)+'</textarea></label>';
  const attrs = (a,b)=>a===b?' selected':'';
  const storage = {get(key){try{return sessionStorage.getItem(key);}catch{return null;}},set(key,v){try{if(v)sessionStorage.setItem(key,v);else sessionStorage.removeItem(key);}catch{}}};
  const keyOf = ctx=>[ctx.entry,ctx.platform,ctx.productId].map(encodeURIComponent).join('/');
  function styles(host){
    const root=host.getRootNode(),parent=root===document ? document.head : root;
    if(!parent.querySelector('link[data-vi-css]')){
      const link=document.createElement('link');link.rel='stylesheet';link.href=css;link.dataset.viCss='';parent.append(link);
    }
  }
  async function api(session, path='', body){
    let res;
    try {
      res=await fetch('/api/video-generation/'+session.key+path,body===undefined?{cache:'no-store'}:
        {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    } catch {throw Error('网络中断。重新连接后可继续查询原任务。');}
    const obj=await res.json().catch(()=>({}));
    if(!res.ok || (body===undefined && !Number.isInteger(obj.revision))){
      const e=Error(typeof obj.error==='string'?obj.error:obj.error?.message||'视频服务暂时不可用。');e.status=res.status;throw e;
    }
    return obj;
  }
  function make(ctx){
    return {key:keyOf(ctx),ctx,state:null,loading:null,views:new Set(),error:'',busy:'',duration:
      Math.max(3,Math.min(30,Math.round(ctx.film?.duration||10))),ratio:M.platformRatio(ctx.platform),
      images:ctx.images.map(im=>({...im})),requirements:'',feedback:'',board:null,source:null,dirty:false,readOnly:false,
      selected:null,shot:0,targets:[],opened:false,archiveView:false,imageUrl:'',referencesOpen:false,timer:0};
  }
  function readDraft(s,draft){
    s.board=draft?.storyboard?M.copy(draft.storyboard):null;
    s.duration=draft?.duration || s.duration;s.ratio=draft?.ratio || s.board?.ratio || s.ratio;
    s.requirements=draft?.requirements || ''; s.images=(draft?.images||s.ctx.images).map(im=>({...im}));
    s.dirty=false;s.source=null;s.shot=0;s.targets=[];
  }
  function setState(s,state,replaceDraft=false){
    if(s.state && state.revision<s.state.revision)return;
    const fresh=!s.state;s.state=state;
    if(fresh||replaceDraft)readDraft(s,state.draft);
    if(s.selected===null && !s.dirty){
      s.selected=(state.versions||[]).find(active)?.id || state.adoptedId || (state.versions||[]).at(-1)?.id || 'original';
    }
  }
  function setup(s){
    if(!s.loading)s.loading=api(s).then(state=>{setState(s,state);s.error='';}).catch(error=>{s.error=error.message;})
      .finally(()=>{s.loading=null;renderAll(s);schedule(s);});
    return s.loading;
  }
  function liveViews(s){
    for(const v of s.views)if(!v.host.isConnected)s.views.delete(v);
    return [...s.views];
  }
  function schedule(s){
    clearTimeout(s.timer);
    const pending=s.state?.versions.find(active);
    if(!liveViews(s).length || !pending)return;
    s.timer=setTimeout(async()=>{
      if(!liveViews(s).length)return;
      if(s.busy){schedule(s);return;}
      try{
        const old=s.state.versions.find(v=>v.id===pending.id);
        const next=await api(s,'/versions/'+encodeURIComponent(pending.id)+'/refresh',{});
        setState(s,next);
        const now=s.state.versions.find(v=>v.id===pending.id);
        // Progress changes update only status text, preserving focus, selection and playback.
        if(old?.status===now?.status && !!old?.mediaUrl===!!now?.mediaUrl){
          for(const v of liveViews(s))for(const node of v.host.querySelectorAll('[data-vi-progress]'))
            if(node.dataset.viProgress===now.id)node.textContent=statusText(now);
        }else renderAll(s);
      }catch(error){s.error=error.message;for(const v of liveViews(s))note(v,s.error);}
      schedule(s);
    },6500);
  }
  function statusText(v){
    const name=Object.hasOwn(names,v?.status)?text(...names[v.status]):v?.status||'';
    return name+(Number.isFinite(v?.progress)?' · '+v.progress+'%':'');
  }
  function selected(s){return (s.state?.versions||[]).find(v=>v.id===s.selected);}
  const imageNumber=i=>text('图 '+i,'Image '+i);
  const shotNumber=i=>text('镜头 '+i,'Shot '+i);
  const timeline=(count,duration,ratio)=>text(count+' 镜 · '+duration+' 秒 · '+ratio,
    count+(count===1?' shot':' shots')+' · '+duration+' s · '+ratio);
  function originalMedia(s){return s.ctx.film?.src || '';}
  function stableUI(s){
    const v=selected(s);
    return s.selected==='original' || !v || v.status!=='succeeded' || !v.mediaUrl;
  }
  function note(view,value){
    const box=view.host.querySelector('[data-vi-note]');
    const details=view.host.querySelector('[data-vi-source-message]');
    if(!box||!details)return;
    const {message,source}=errorCopy(value);
    box.textContent=message;
    details.hidden=!source;
    details.style.display=source?'':'none';
    details.querySelector('p').textContent=source;
  }
  function renderAll(s){liveViews(s).forEach(v=>render(v,s));}
  function referenceLabel(s,im,index){
    if(!english() || !s.ctx.sample)return im.label || imageNumber(index);
    const label=im.label;
    if(label===s.ctx.product.name){
      return window.UII18n?.productName?.('flow:'+s.ctx.productId,label) || label;
    }
    return label==='商品参考图'?imageNumber(index):label||imageNumber(index);
  }
  function settings(s){
    const imgs=s.images.map((im,i)=>'<span class="vi-image"><img src="'+esc(im.url)+'" alt="'+esc(referenceLabel(s,im,i+1))+
      '" loading="lazy"><small>'+imageNumber(i+1)+'</small><button type="button" data-vi-remove="'+i+
      '" aria-label="'+text('移除图 '+(i+1),'Remove image '+(i+1))+'">×</button></span>').join('');
    return '<div class="vi-settings"><label>'+text('目标时长（秒）','Target duration (seconds)')+
      '<input data-vi-field="duration" type="number" min="3" max="30" step="1" value="'+esc(s.duration)+'"></label>'+
      '<label>'+text('画幅','Aspect ratio')+'<select data-vi-field="ratio">'+M.ratios.map(r=>'<option'+attrs(r,s.ratio)+'>'+r+'</option>').join('')+'</select></label></div>'+
      input(text('制作要求','Production requirements'),'requirements',s.requirements)+
      '<details class="vi-refs"'+(s.referencesOpen?' open':'')+'><summary>'+text('商品参考图','Product reference images')+' ('+s.images.length+' / 9)</summary><div class="vi-images">'+imgs+'</div>'+
      s.images.map((im,i)=>input(imageNumber(i+1)+' · '+text('画面说明','Description'),'image.'+i+'.description',im.description||referenceLabel(s,im,i+1),1)).join('')+
      '<label>'+text('添加商品图','Upload product images')+'<input type="file" multiple data-vi-file accept="image/jpeg,image/png,image/webp"></label>'+
      '<label>'+text('或添加 HTTPS 图片地址','Or add an HTTPS image URL')+'<input type="url" data-vi-url placeholder="https://" value="'+esc(s.imageUrl)+'"></label>'+
      btn('add-url',text('添加图片','Add image'))+'</details>';
  }
  const shotFields=[
    ['title','镜头标题','Shot title'],['camera','机位与构图','Camera and composition'],['initialState','起始画面','Opening frame'],
    ['action','画面与动作','Action on screen'],['detail','材质、光线与遮挡','Materials, lighting, and occlusion'],
    ['continuity','连续性','Continuity'],['finalState','结束画面','Closing frame'],['caption','画面字幕','On-screen caption'],['sound','声音','Sound'],
  ];
  function shotEditor(s){
    const b=s.board;if(!b?.shots.length)return '';
    s.shot=Math.min(s.shot,b.shots.length-1);
    const sh=b.shots[s.shot],src=s.ctx.film?.shots[s.shot];
    const thumb=src?.thumb && s.source==='original' ? src.thumb : s.images[(sh.referenceIndices[0]||1)-1]?.url;
    const tabs=b.shots.map((v,i)=>'<button type="button" class="lc-strip-shot" data-vi-shot="'+i+'" aria-pressed="'+(i===s.shot)+'">'+
      esc(String(i+1).padStart(2,'0'))+' · '+esc(v.title)+'</button>').join('');
    const timing='<div class="vi-times"><label>'+text('起始帧','Start frame')+'<input data-vi-field="shot.startFrame" type="number" min="0" value="'+sh.startFrame+
      '"></label><label>'+text('结束帧（含）','End frame (inclusive)')+'<input data-vi-field="shot.endFrame" type="number" min="0" value="'+sh.endFrame+'"></label></div>';
    const fields=shotFields.map(([f,zh,en])=>input(text(zh,en),'shot.'+f,sh[f],f==='title'?1:2)).join('');
    const beats=sh.beats.map((beat,i)=>'<div class="vi-beat"><label>'+text('全片帧号','Frame number in video')+
      '<input type="number" min="0" data-vi-field="beat.'+i+'.frame" value="'+beat.frame+'"></label>'+
      input(text('动作节点','Action beat'),'beat.'+i+'.action',beat.action)+'<button type="button" data-vi-drop="'+i+
      '" aria-label="'+text('删除动作节点','Remove action beat')+'" '+(sh.beats.length<=1?'disabled':'')+'>×</button></div>').join('');
    return '<section class="vi-shotboard"><header><h3>'+text('分镜草稿','Storyboard draft')+'</h3><span>'+esc(timeline(b.shots.length,b.duration,b.ratio))+'</span></header>'+
      '<nav class="lc-shot-strip vi-strip" aria-label="'+text('选择分镜','Choose a shot')+'">'+tabs+'</nav><article class="lc-shot-detail vi-card"><div class="vi-still">'+
      (thumb?'<img src="'+esc(thumb)+'" alt="'+text('商品参考画面','Product reference frame')+'">':'')+'<b>'+shotNumber(s.shot+1)+
      '</b><small>'+format(sh.startFrame/24)+'–'+format((sh.endFrame+1)/24)+text(' 秒',' s')+'</small></div>'+
      '<div class="lc-shot-copy vi-copy">'+fields+timing+
      '<div class="vi-indices"><label>'+text('参考图编号（逗号分隔）','Reference image numbers (comma-separated)')+
      '<input data-vi-field="shot.referenceIndices" value="'+esc(sh.referenceIndices.join(', '))+'"></label>'+
      '<label>'+text('卖点编号（逗号分隔）','Selling point numbers (comma-separated)')+
      '<input data-vi-field="shot.highlightIndices" value="'+esc(sh.highlightIndices.join(', '))+'"></label></div>'+
      '<details class="vi-beats"><summary>'+text('动作节点','Action beats')+' ('+sh.beats.length+')</summary>'+
      beats+btn('add-beat',text('添加动作节点','Add action beat'))+'</details></div></article>'+
      '<details><summary>'+text('整片设定与验收','Video direction and acceptance criteria')+'</summary>'+
      input(text('片名','Video title'),'board.title',b.title,1)+input(text('画面设定','Visual direction'),'board.visualGuide',b.visualGuide)+
      input(text('声音设定','Audio direction'),'board.audioGuide',b.audioGuide)+
      input(text('验收画面（每行一项）','Acceptance criteria (one per line)'),'board.acceptance',b.acceptance.join('\n'))+
      b.highlights.map((h,i)=>input(text('卖点 '+(i+1),'Selling point '+(i+1)),'highlight.'+i+'.claim',h.claim,1)+
        input(text('验收依据','Supporting evidence'),'highlight.'+i+'.evidence',h.evidence)).join('')+
      b.references.map((r,i)=>input(text('图 '+r.imageIndex+' 的用途','Purpose of image '+r.imageIndex),'reference.'+i+'.role',r.role,1)).join('')+'</details></section>';
  }
  // The same review sheet also runs with the optional Video Lab service.
  function reviewView(s,view){
    if(!window.FCFilmReview||s.ctx.entry!=='listing'||view.mode==='story')return;
    const v=selected(s);
    if(v && (!v.mediaUrl||v.status!=='succeeded'))return;
    if(!v&&!originalMedia(s))return;
    const source=window.FCFilmReview.legacy(s.ctx,v);
    return source.shots.length?source:null;
  }
  function reviewListing(view,s,cut){
    const {host,native}=view,{film,shots}=cut,R=window.FCFilmReview;
    const revision=String(film.sha256||film.revision||film.src);
    const notes=(s.state?.reviews||[]).filter(r=>r.versionId===film.id&&r.revisionKey===revision);
    if(native){
      // Keep the existing visibility, credits and export actions, without a second decoder.
      const old=native.querySelector('.lc-film-stage video');
      if(old){old.pause();old.removeAttribute('src');old.load();old.remove();}
      const actions=host.querySelector('.fr-meta');
      view.controls??=Array.from(native.querySelectorAll('.lc-film-switch,[data-f31=export],.lc-film-credits'));
      if(film.id==='original')actions.append(...view.controls);
    }
    const slot=host.querySelector('[data-review-slot]');
    const scope=R.identify(s.key,s.ctx);
    const save=async record=>{
      if(!s.state||s.busy||!slot.isConnected)throw Error('请先连接视频服务。');
      const current=selected(s);
      const existing=s.board&&s.dirty&&s.source!==film.id;
      if(existing&&!confirm(text('要切换到此成片的分镜吗？尚未保存的修改将被替换。','Switch storyboards and replace unsaved edits?')))return false;
      const board=current?.storyboard || M.archiveBoard(s.ctx,Math.max(3,Math.min(30,Math.round(film.duration))),
        M.platformRatio(s.ctx.platform),english()?'en':undefined);
      if(!board)throw Error('请先确认一份分镜。');
      s.busy='review';
      try{
        await change(s,'/review',{...record,versionId:film.id,revisionKey:revision});
        if(!slot.isConnected)return;
        if(!s.board||s.source!==film.id){
          s.source=film.id;s.board=M.copy(board);s.duration=board.duration;s.ratio=board.ratio;
          s.images=(current?.draft?.images||s.ctx.images).map(i=>({...i}));
          s.requirements=current?.draft?.requirements||'';
        }
        s.targets=shots.flatMap((shot,i)=>record.shotIds.includes(shot.shot_id)?[i+1]:[]);
        s.shot=s.targets[0]-1;
        const title=host.querySelector('[data-vi-field=selected]')?.selectedOptions[0]?.textContent;
        s.feedback=[title,R.clock(record.atMs/1000),R.links(s.targets.map(i=>i-1)),record.text].join(' · ');
        s.opened=true;s.archiveView=false;s.dirty=true;
        const back=host.getRootNode().querySelector('button[data-step="5"]');
        if(view.mode==='film'&&back)back.click();
        else {view.plan=true;render(view,s);host.querySelector('[data-vi-field=feedback]')?.focus();}
      }finally{s.busy='';}
    };
    R.mount(slot,{film,shots,scope,save,notes,
      metadata:video=>{
        const meta=host.querySelector('[data-review-info]');
        meta.textContent=[video.videoWidth+' × '+video.videoHeight,film.fps?film.fps+' fps':'',film.music].filter(Boolean).join(' · ');
      },
      error:err=>err.status===409?text('成片已更新，请核对后再保存。','Version changed. Check and save again.'):
        text('意见未保存，请检查连接并重试。','Could not save. Check your connection and retry.')});
    const plan=host.querySelector('.fr-plan');
    plan.open=!!view.plan;
    plan.ontoggle=()=>{if(plan.isConnected)view.plan=plan.open;};
  }
  function result(s,mode,review=false){
    const versions=s.state?.versions||[],v=selected(s);
    if(!versions.length && !originalMedia(s))return '';
    const own=!!v?.mediaUrl && v.status==='succeeded';
    const adopted=' · '+text('已采纳','Adopted');
    const choice='<label>'+text('视频版本','Video version')+'<select data-vi-field="selected">'+(originalMedia(s)?'<option value="original"'+
      attrs(s.selected,'original')+'>'+text('原始成片','Original video')+(s.state?.adoptedId==='original'?adopted:'')+'</option>':'')+
      versions.map((version,i)=>'<option value="'+esc(version.id)+'"'+attrs(version.id,s.selected)+'>'+text('版本 ','Version ')+
        (i+(originalMedia(s)?2:1))+' · '+esc(statusText(version))+(version.id===s.state.adoptedId?adopted:'')+'</option>').join('')+'</select></label>';
    const src=own?v.mediaUrl:(!v&&(mode==='standalone'||mode==='film-fallback')?originalMedia(s):'');
    const error=v?.error?errorCopy(v.error):null;
    return '<section class="vi-version">'+choice+(src&&!review?'<video controls playsinline preload="metadata" src="'+esc(src)+'"></video>':'')+
      (v?'<p role="status" data-vi-progress="'+esc(v.id)+'">'+esc(statusText(v))+'</p>':'')+
      (error?'<p class="vi-error">'+esc(error.message)+'</p>'+(error.source?sourceMessage(error.source):''):'')+
      '<div class="vi-actions">'+(own||src?'<a download href="'+esc(own?(v.downloadUrl||v.mediaUrl):src)+'">'+text('下载 MP4','Download MP4')+'</a>':'')+
      (v && !own?btn('refresh',text('查询原任务','Check existing job'),!!s.busy):'')+
      ((own||(!v&&originalMedia(s)))?btn('adopt',s.selected===s.state?.adoptedId?text('已采纳','Adopted'):text('采纳此版','Adopt this version'),
        !!s.busy||!s.state||s.selected===s.state?.adoptedId):'')+
      ((v?.storyboard || (!v && s.ctx.film?.shots?.length))?btn('version-edit',text('查看并修改本版分镜','Edit this version’s storyboard'),!!s.busy):'')+'</div></section>';
  }
  function sourceMessage(value,attributes=''){
    return '<details '+attributes+(value?'':' hidden')+'><summary>'+text('查看原始消息','View original message')+'</summary><p lang="zh">'+esc(value)+'</p></details>';
  }
  function render(view,s){
    const {host,mode}=view;
    if(!host.isConnected)return;
    const cut=reviewView(s,view);
    host.classList.toggle('fr-listing',!!cut);
    const showBoard=(s.opened||s.board) && !s.archiveView, hasNative=view.native?.isConnected;
    if(hasNative){
      const replaced=mode==='film'?!!cut||!!view.controls||!stableUI(s):mode==='story'&&Boolean(showBoard&&s.board);
      view.native.hidden=replaced; view.native.toggleAttribute('data-vi-covered',replaced);
    }
    const edit=(!s.archiveView || mode!=='story') && (s.opened || Boolean(s.board && mode==='story') || (!s.ctx.film && mode==='standalone'));
    const disabled=!!s.busy || !s.state;
    const label=s.busy || (s.state?.configured===false?'生成服务尚未配置密钥。':'');
    const base=s.board || selected(s)?.storyboard || s.ctx.film?.shots?.length || s.ctx.legacyNotes;
    const heading=mode==='story'?text('分镜制作','Storyboard editing'):mode==='film'?text('视频版本','Video versions'):text('视频制作','Video production');
    const imageNote=s.state?.draft?.imageInputNote;
    host.innerHTML=(cut?'<div data-review-slot></div><div class="fr-tools">'+result(s,'film-fallback',true)+
      '</div><div class="fr-meta"><span data-review-info></span></div><details class="fr-plan"><summary>'+
      text('视频制作计划','Production plan')+'</summary>':'')+
      '<header class="vi-head"><h3>'+(cut?text('制作设置','Production settings'):heading)+'</h3>'+
      '<div class="vi-actions">'+(mode==='story' && s.board && hasNative?btn('archive',s.archiveView?text('返回分镜草稿','Back to storyboard draft'):
        text('查看原片分镜','View original storyboard'),!!s.busy):'')+
      (edit?'':btn('open',base?text('修改分镜或视频','Edit storyboard or video'):text('制作新视频','Create a video')))+'</div></header>'+
      (!cut&&mode!=='story'?result(s,mode==='film' && !view.native?.querySelector('video')?'film-fallback':mode):'')+
      (edit?'<fieldset class="vi-editor" '+(s.busy?'disabled':'')+'>'+settings(s)+
        (base?input(text('对这一版的评价或修改要求','Feedback or revision requests'),'feedback',s.feedback):'')+
        (s.board?'<details class="vi-targets"><summary>'+text('限定要修订的镜头','Choose shots to revise')+'</summary>'+
         s.board.shots.map((sh,i)=>'<label><input type="checkbox" data-vi-target="'+(i+1)+'" '+(s.targets.includes(i+1)?'checked':'')+'>'+
           shotNumber(i+1)+' · '+esc(sh.title)+'</label>').join('')+'</details>':'')+
        (imageNote?'<p class="vi-note">'+esc(translatedMessage(imageNote)||imageNote)+'</p>':'')+
        '<div class="vi-actions">'+btn('write',base?text('按要求修订分镜','Revise storyboard'):text('生成分镜','Generate storyboard'),disabled,'primary')+
        (s.ctx.film?.shots?.length&&!s.board?btn('manual',text('直接编辑现有分镜','Edit the original storyboard'),disabled):'')+'</div>'+
        shotEditor(s)+(s.board?'<div class="vi-actions">'+btn('save',text('保存分镜','Save storyboard'),disabled)+
          btn('generate',text('生成这版视频','Generate this video'),disabled||s.state?.versions?.some(active),'primary')+'</div>':'')+
        '</fieldset>':'')+
      (mode==='story'&&s.state?.versions?.length?result(s,mode):'')+
      '<p class="vi-note" role="status" aria-live="polite" data-vi-note></p>'+sourceMessage('','data-vi-source-message')+
      (!s.state&&!s.loading?btn('retry',text('重新连接','Reconnect')):'')+(cut?'</details>':'');
    if(cut)reviewListing(view,s,cut);
    note(view,s.error||(cut&&s.state?.configured===false?text('生成服务尚未配置。','Production is not configured.'):label));
  }
  function bindValue(target,s){
    if(target.hasAttribute('data-vi-url')){s.imageUrl=target.value;return;}
    const f=target.dataset.viField;if(!f)return;
    const v=target.value, path=f.split('.'), shot=s.board?.shots[s.shot];
    if(f==='duration'){s.duration=v===''?NaN:Number(v);s.dirty=true;return;}
    if(f==='requirements'||f==='feedback'){s[f]=v;s.dirty=true;return;}
    if(f==='ratio'){s.ratio=v;s.dirty=true;return;}
    if(f==='selected')return;
    if(path[0]==='image'){s.images[Number(path[1])].description=v;s.dirty=true;return;}
    if(path[0]==='shot')shot[path[1]]=path[1].endsWith('Indices')?v.split(/[,，\s]+/).filter(Boolean).map(Number):path[1].endsWith('Frame')?Number(v):v;
    if(path[0]==='beat')shot.beats[Number(path[1])][path[2]]=path[2]==='frame'?Number(v):v;
    if(path[0]==='board')s.board[path[1]]=path[1]==='acceptance'?v.split('\n').filter(Boolean):v;
    if(path[0]==='highlight')s.board.highlights[Number(path[1])][path[2]]=v;
    if(path[0]==='reference')s.board.references[Number(path[1])][path[2]]=v;
    s.dirty=true;
  }
  function validateTime(s,retime=false){
    if(!M.durationOK(s.duration))throw Error('目标时长请填写 3–30 之间的整数秒。');
    if(retime && s.board){if(s.board.duration!==s.duration)M.retime(s.board,s.duration);s.board.ratio=s.ratio;}
  }
  function updateRefs(s){
    if(!s.board)return;
    s.board.references=s.images.map((im,i)=>s.board.references.find(r=>r.imageIndex===i+1) || {imageIndex:i+1,role:im.label||'商品参考图'});
  }
  async function readyImages(s){
    for(const im of s.images){
      let dataUrl=im.url;
      // Read a selected local sample only when the user actually submits it.
      if (/^studio\/listing-media\/\d+\/[a-f0-9]{32}\.(webp|jpg|png)$/.test(im.url)) {
        const response=await fetch(im.url);
        if (!response.ok) throw Error('参考图读取失败，请重试。');
        const blob=await response.blob();
        dataUrl=await new Promise((resolve,reject)=>{
          const reader=new FileReader();
          reader.onload=()=>resolve(reader.result);
          reader.onerror=()=>reject(reader.error);
          reader.readAsDataURL(blob);
        });
      }
      if(!dataUrl.startsWith('data:'))continue;
      const reply=await api(s,'/references',{dataUrl});
      if(typeof reply.url!=='string')throw Error('参考图上传未完成。');
      im.url=reply.url;
    }
  }
  function requestId(){
    if(crypto.randomUUID)return crypto.randomUUID();
    const bytes=crypto.getRandomValues(new Uint8Array(16));
    bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
    const hex=Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');
    return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
  }
  function watchKey(s,kind,payload){
    const prefix='fc.video-request.'+s.key+'.'+kind;
    let current;try{current=JSON.parse(storage.get(prefix));}catch{}
    // The revision and stable payload distinguish a retry from a new intention.
    const value=JSON.stringify(payload);let hash=2166136261;
    for(let i=0;i<value.length;i++)hash=Math.imul(hash^value.charCodeAt(i),16777619);
    const sig=String(hash>>>0);
    const id=current?.sig===sig ? current.id : requestId();
    storage.set(prefix,JSON.stringify({sig,id}));return {id,clear:()=>storage.set(prefix,null)};
  }
  async function change(s,path,body,idKind){
    body.revision=s.state.revision;
    const key=idKind?watchKey(s,idKind,body):null;
    if(key)body.requestId=key.id;
    try{
      const data=await api(s,path,body);
      key?.clear();setState(s,data,path==='/draft'||path==='/storyboard');return data;
    }catch(error){
      if(error.status===409){setState(s,await api(s));error.message+=refreshed;}
      if(error.status>=400 && error.status<500 && error.status!==409 && error.status!==429)key?.clear();
      throw error;
    }
  }
  function payload(s){
    return {product:s.ctx.product,images:s.images,duration:s.duration,ratio:s.ratio,requirements:s.requirements,
      ...(s.board?{storyboard:s.board}:{}),...(s.feedback?{feedback:s.feedback}:{})};
  }
  function reviseSource(s){
    const v=selected(s);
    return v?.storyboard || (s.ctx.film?.shots?.length?{duration:s.ctx.film.duration,shots:s.ctx.film.shots.map(({thumb,...sh})=>sh)}:
      s.ctx.legacyNotes?{description:s.ctx.legacyNotes}:undefined);
  }
  async function act(s,view,target,action){
    if(s.busy)return;
    s.error='';
    if(action==='retry')return setup(s);
    if(action==='archive'){s.archiveView=!s.archiveView;return renderAll(s);}
    if(action==='open'){
      if(view.mode==='film' && selected(s)?.storyboard && !s.dirty)action='version-edit';
      else{s.archiveView=false;s.opened=true;return renderAll(s);}
    }
    if(action==='manual' || (action==='version-edit' && s.selected==='original')){
      validateTime(s);s.source='original';s.opened=true;s.archiveView=false;
      if(action==='version-edit'){
        s.images=s.ctx.images.map(im=>({...im}));
        s.duration=Math.max(3,Math.min(30,Math.round(s.ctx.film.duration)));s.ratio=M.platformRatio(s.ctx.platform);
      }
      s.board=M.archiveBoard({...s.ctx,images:s.images},s.duration,s.ratio,english()?'en':undefined);
      s.shot=0;s.targets=[];s.dirty=true;return renderAll(s);
    }
    if(action==='version-edit'){
      const v=selected(s);if(!v)return;
      s.opened=true;s.archiveView=false;s.source=v.id;s.board=M.copy(v.storyboard);s.duration=s.board.duration;s.ratio=s.board.ratio;
      s.images=(v.draft?.images||s.ctx.images).map(i=>({...i}));s.requirements=v.draft?.requirements||'';
      s.dirty=true;s.targets=[];s.shot=0;return renderAll(s);
    }
    if(action==='add-beat'){const shot=s.board.shots[s.shot];shot.beats.push({frame:shot.endFrame,action:''});s.dirty=true;return renderAll(s);}
    if(action==='add-url'){
      const url=view.host.querySelector('[data-vi-url]').value.trim();
      if(!/^https:\/\//i.test(url))throw Error('请填写可公开读取的 HTTPS 图片地址。');
      if(s.images.length>=9)throw Error('最多可添加 9 张商品参考图。');
      s.images.push({url,label:'商品参考图'});s.imageUrl='';updateRefs(s);s.dirty=true;return renderAll(s);
    }
    if(!s.state)throw Error('请先连接视频服务。');
    const labels={write:'正在编写分镜…',save:'正在保存分镜…',generate:'正在提交视频…',adopt:'正在保存采纳结果…',refresh:'正在查询任务…'};
    s.busy=labels[action];renderAll(s);
    try{
      if(action==='refresh'){
        const v=selected(s);if(v)setState(s,await api(s,'/versions/'+encodeURIComponent(v.id)+'/refresh',{}));
      }else if(action==='adopt'){
        await change(s,'/adopt',{versionId:s.selected});
      }else{
        validateTime(s,action!=='write');
        if(action==='generate' && !s.images.length)throw Error('生成视频前请添加至少一张商品参考图。');
        await readyImages(s);
        if(action==='write'){
          const source=s.board || reviseSource(s);
          if(source && !s.feedback.trim() && !s.requirements.trim())throw Error('请先写下要修改的内容或制作要求。');
          const body=payload(s);if(source)body.storyboard=source;if(s.board?.duration===s.duration && s.board?.ratio===s.ratio && s.targets.length)body.targetShots=s.targets;
          await change(s,'/storyboard',body,'storyboard');s.opened=true;s.feedback='';
        }else if(action==='save' || action==='generate'){
          if(!s.board)throw Error('请先确认一份分镜。');
          if(s.dirty || !s.state.draft?.storyboard)await change(s,'/draft',payload(s));
          if(action==='generate'){
            const ids=new Set(s.state.versions.map(v=>v.id));
            await change(s,'/versions',{},'video');
            const v=s.state.versions.find(v=>!ids.has(v.id)) || s.state.versions.find(active);
            if(v)s.selected=v.id;
          }
        }
      }
    }finally{s.busy='';renderAll(s);schedule(s);}
  }
  function readFile(file){
    return new Promise((resolve,reject)=>{
      if(file.size>4*1024*1024 || !['image/jpeg','image/png','image/webp'].includes(file.type))return reject(Error('每张参考图须为 4 MiB 以内的 JPG、PNG 或 WebP。'));
      const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('读取图片失败。'));r.readAsDataURL(file);
    });
  }
  function mount(container,ctx,mode,native=null){
    if(!container||!ctx?.productId)return;
    const key=keyOf(ctx);let s=sessions.get(key);
    if(!s){s=make(ctx);sessions.set(key,s);}else{
      s.ctx=ctx;
      if(!s.state?.draft&&!s.dirty){s.images=ctx.images.map(im=>({...im}));}
    }
    const prev=owners.get(container);
    if(prev?.host.isConnected&&prev.key===key&&prev.mode===mode&&prev.native===native)return;
    prev?.host.remove();
    const host=document.createElement('section');host.className='vi-panel';host.dataset.viEntry=ctx.entry;host.dataset.noI18n='';
    const view={host,mode,native,key};owners.set(container,view);s.views.add(view);container.append(host);styles(host);
    const onerror=error=>{s.error=error.message;note(view,s.error);};
    host.addEventListener('input',e=>bindValue(e.target,s));
    host.addEventListener('toggle',e=>{
      if(e.target.isConnected&&e.target.matches('.vi-refs'))s.referencesOpen=e.target.open;
    },true);
    host.addEventListener('change',async e=>{
      try{
        if(e.target.hasAttribute('data-vi-target')){
          const n=Number(e.target.dataset.viTarget);
          s.targets=s.targets.filter(i=>i!==n);if(e.target.checked)s.targets.push(n);
        }else if(e.target.matches('[data-vi-file]')){
          const files=[...e.target.files];if(s.images.length+files.length>9)throw Error('最多可添加 9 张商品参考图。');
          const images=await Promise.all(files.map(async file=>({url:await readFile(file),label:file.name})));
          s.images.push(...images);updateRefs(s);s.dirty=true;renderAll(s);
        }else if(e.target.dataset.viField==='selected'){
          s.selected=e.target.value;renderAll(s);
        }
      }catch(error){onerror(error);}
    });
    host.addEventListener('click',e=>{
      const b=e.target.closest('button');if(!b || b.disabled)return;
      const d=b.dataset;
      if('viShot' in d){s.shot=Number(d.viShot);return renderAll(s);}
      if('viDrop' in d){s.board.shots[s.shot].beats.splice(Number(d.viDrop),1);s.dirty=true;return renderAll(s);}
      if('viRemove' in d){
        const index=Number(d.viRemove);s.images.splice(index,1);
        if(s.board){s.board.references=s.board.references.filter(v=>v.imageIndex!==index+1).map(v=>({...v,imageIndex:v.imageIndex>index+1?v.imageIndex-1:v.imageIndex}));
          for(const shot of s.board.shots)shot.referenceIndices=shot.referenceIndices.filter(n=>n!==index+1).map(n=>n>index+1?n-1:n);}
        s.dirty=true;return renderAll(s);
      }
      if(d.viAct){
        if(d.viAct==='open'||d.viAct==='version-edit')view.plan=true;
        void act(s,view,b,d.viAct).catch(onerror);
      }
    });
    render(view,s);if(!s.state&&!s.loading)void setup(s);else schedule(s);
  }
  async function preview(video,ctx,download){
    if(!video || !ctx?.productId)return;
    const key=keyOf(ctx),ticket=Symbol();video._viTicket=ticket;
    const s=sessions.get(key) || make(ctx);sessions.set(key,s);
    try{
      if(!s.state){if(!s.loading)void setup(s);await s.loading;}
      if(!video.isConnected||video._viTicket!==ticket)return;
      const adopted=s.state?.versions.find(v=>v.id===s.state.adoptedId && v.status==='succeeded');
      if(adopted?.mediaUrl){
        if(video.getAttribute('src')!==adopted.mediaUrl)video.src=adopted.mediaUrl;video.removeAttribute('poster');
        for(const t of video.querySelectorAll('track'))t.remove();
        if(download)download.href=adopted.downloadUrl||adopted.mediaUrl;
      }
    }catch{/* Archived media remains playable if the service is unavailable. */}
  }
  document.addEventListener('ui-language-change',()=>{for(const session of sessions.values())renderAll(session);});
  window.FCVideoIteration=Object.freeze({mount,preview});
})();
