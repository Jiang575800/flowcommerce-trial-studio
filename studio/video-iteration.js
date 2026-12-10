// Online editing is an enhancement to the two existing film surfaces. The archived
// player, original frames and file:// navigation remain available without a server.
(() => {
  'use strict';
  const M = window.FCVideoIterationModel;
  if (!M) return;
  const localFile=location.protocol==='file:';
  const css = new URL('video-iteration.css',document.currentScript.src).href;
  const connectionFile = new URL('../.demo-data/video-local.js',css);
  let localConnection, loadingConnection;
  const sessions=new Map(), owners=new WeakMap();
  const esc = value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const active=v=>['submitting','queued','running','processing','pending','downloading'].includes(v?.status);
  const names={submitting:'正在提交',queued:'排队中',pending:'等待处理',running:'生成中',processing:'生成中',downloading:'正在下载',succeeded:'已生成',failed:'生成失败',unknown:'等待核对任务',cancelled:'已取消',expired:'已过期'};
  const format=t=>Number(Number(t).toFixed(2));
  const btn=(action,label,disabled=false,cls='')=>'<button type="button" data-vi-act="'+action+'" class="'+cls+'" '+(disabled?'disabled':'')+'>'+esc(label)+'</button>';
  const input=(label,field,value,rows=2)=>'<label>'+esc(label)+'<textarea data-vi-field="'+field+'" rows="'+rows+'">'+esc(value)+'</textarea></label>';
  const attrs = (a,b)=>a===b?' selected':'';
  const storage = {get(key){try{return sessionStorage.getItem(key);}catch{return null;}},set(key,v){try{if(v)sessionStorage.setItem(key,v);else sessionStorage.removeItem(key);}catch{}}};
  const keyOf = ctx=>[ctx.entry,ctx.platform,ctx.productId].map(encodeURIComponent).join('/');
  const unavailable=()=>Object.assign(Error('暂未连接本机项目后端。启动后可在本页重试，已填写的修改要求会保留。'),{localOffline:true});
  function readLocalConnection(){
    // Read the runtime file afresh: the project may have started or changed ports
    // since this tab was opened. Parallel views share the same pending read.
    if(!loadingConnection)loadingConnection=new Promise((resolve,reject)=>{
      const src=new URL(connectionFile);
      src.searchParams.set('v',requestId());
      const script=document.createElement('script');
      script.src=src.href;
      window.FCProjectVideoConnection=undefined;
      script.onload=()=>{
        script.remove();
        const data=window.FCProjectVideoConnection;
        if(!data || typeof data.origin!=='string' || !/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(data.origin)
          || Number(data.origin.split(':').at(-1))>65535 || !/^[0-9a-f]{64}$/.test(data.token)){
          localConnection=null;reject(unavailable());return;
        }
        localConnection={origin:data.origin,token:data.token};resolve(localConnection);
      };
      script.onerror=()=>{script.remove();localConnection=null;reject(unavailable());};
      document.head.append(script);
    }).finally(()=>{loadingConnection=null;});
    return loadingConnection;
  }
  function localUser(){
    const key='fc.video-local-user';
    try{
      let id=localStorage.getItem(key);
      if(!/^[0-9a-f]{32}$/.test(id||'')){
        id=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
        localStorage.setItem(key,id);
      }
      return id;
    }catch{throw Error('请允许本地存储，以便重新打开本页后找回视频工作区。');}
  }
  function referencePreview(url){
    return localFile && localConnection && url?.startsWith('/api/video-generation/references/')
      ? localConnection.origin+url : url;
  }
  function styles(host){
    const root=host.getRootNode(),parent=root===document ? document.head : root;
    if(!parent.querySelector('link[data-vi-css]')){
      const link=document.createElement('link');link.rel='stylesheet';link.href=css;link.dataset.viCss='';parent.append(link);
    }
  }
  async function api(session, path='', body){
    const resource='/api/video-generation/'+session.key+path;
    const options=body===undefined?{cache:'no-store'}:
      {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)};
    let url=resource;
    if(localFile){
      const connection=await readLocalConnection();
      url=connection.origin+resource;
      options.credentials='omit';options.redirect='error';options.referrerPolicy='no-referrer';
      options.headers={...options.headers,'X-FC-Video-Pair':connection.token,'X-FC-Video-User':localUser()};
    }
    let res;
    try {
      res=await fetch(url,options);
    } catch {
      if(localFile){localConnection=null;throw unavailable();}
      throw Error('网络中断，请稍后查询原任务。');
    }
    const obj=await res.json().catch(()=>null);
    if(!res.ok || !obj || typeof obj!=='object' || (body===undefined && !Number.isInteger(obj.revision))){
      const e=Error(typeof obj?.error==='string'?obj.error:obj?.error?.message||'视频服务暂时不可用。');e.status=res.status;throw e;
    }
    if(path==='/storyboard' && (!Number.isInteger(obj.revision) || !Array.isArray(obj.draft?.storyboard?.shots) || !obj.draft.storyboard.shots.length)){
      throw Error('分镜接口没有返回可编辑的镜头，请重试。');
    }
    return obj;
  }
  function make(ctx){
    const s={key:keyOf(ctx),ctx,state:null,loading:null,views:new Set(),error:'',busy:'',duration:
      Math.max(3,Math.min(30,Math.round(ctx.film?.duration||10))),ratio:M.platformRatio(ctx.platform),
      images:ctx.images.map(im=>({...im})),requirements:'',feedback:'',board:null,source:null,dirty:false,editedBoard:false,
      selected:null,shot:0,targets:[],opened:false,archiveView:false,timer:0,reviewNotes:new Map(),versionEdits:new Map(),settingsByVersion:new Map()};
    if(localFile){
      try{
        const draft=JSON.parse(localStorage.getItem('fc.video-local-draft.'+s.key));
        if(draft?.storyboard?.shots?.length){
          draft.images=draft.images.map(im=>Number.isInteger(im.productImage)?ctx.images[im.productImage]:im).filter(Boolean);
          readDraft(s,draft);s.source=draft.source;s.dirty=true;s.editedBoard=!!draft.editedBoard;
          s.settingsByVersion.set(draft.source||'original',{duration:s.duration,ratio:s.ratio,requirements:s.requirements,images:s.images});
        }
      }catch{}
    }
    return s;
  }
  function readDraft(s,draft){
    s.board=draft?.storyboard?M.copy(draft.storyboard):null;
    s.duration=draft?.duration || s.duration;s.ratio=draft?.ratio || s.board?.ratio || s.ratio;
    s.requirements=draft?.requirements || ''; s.images=(draft?.images||s.ctx.images).map(im=>({...im}));
    s.dirty=false;s.editedBoard=false;s.source=null;s.shot=0;s.targets=[];
  }
  function setState(s,state,replaceDraft=false){
    if(s.state && state.revision<s.state.revision)return;
    const fresh=!s.state;s.state=state;
    if(replaceDraft || (fresh&&!s.dirty)){
      const source=s.source;readDraft(s,state.draft);if(replaceDraft)s.source=source;
    }
    if(s.selected===null){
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
  function statusText(v){return (names[v?.status]||v?.status||'')+(Number.isFinite(v?.progress)?' · '+v.progress+'%':'');}
  function selected(s){return (s.state?.versions||[]).find(v=>v.id===s.selected);}
  function originalSettings(s){
    return {duration:Math.max(3,Math.min(30,Math.round(s.ctx.film?.duration||10))),
      ratio:M.platformRatio(s.ctx.platform),images:s.ctx.images,requirements:''};
  }
  function rememberSetting(s,field,view){
    const id=(view?.review?.isConnected && view.review.dataset.reviewVersion) || s.source || s.selected || 'original';
    const changes=s.settingsByVersion.get(id) || {};
    changes[field]=field==='images'?s.images.map(im=>({...im})):s[field];
    s.settingsByVersion.set(id,changes);
  }
  function selectVersion(s,id){
    if(s.selected===id)return;
    const old=s.source || s.selected || 'original';
    if(!s.board || s.source===old)s.versionEdits.set(old,{draft:M.copy(payload(s)),source:s.source,feedback:s.feedback,shot:s.shot,editedBoard:s.editedBoard});
    s.selected=id;
    const target=selected(s),saved=s.versionEdits.get(id);
    readDraft(s,saved?.draft || target?.draft || originalSettings(s));
    s.source=saved?saved.source:(s.board?id:null);
    s.feedback=saved?.feedback || '';s.shot=saved?.shot || 0;s.editedBoard=!!saved?.editedBoard;
    // Rendering an earlier version leaves the backend's active draft untouched
    // until the user explicitly saves or requests generation from this editor.
    s.dirty=!!s.board;
  }
  function originalMedia(s){return s.ctx.film?.src || '';}
  function stableUI(s){
    const v=selected(s);
    return s.selected==='original' || !v || v.status!=='succeeded' || !v.mediaUrl;
  }
  function note(view,value){const box=view.host.querySelector('[data-vi-note]');if(box)box.textContent=value||'';}
  function renderAll(s){liveViews(s).forEach(v=>render(v,s));}
  function settings(s){
    const imgs=s.images.map((im,i)=>'<span class="vi-image"><img src="'+esc(referencePreview(im.url))+'" alt="'+esc(im.label||'商品图 '+(i+1))+'" loading="lazy"><small>图 '+(i+1)+'</small><button type="button" data-vi-remove="'+i+'" aria-label="移除图 '+(i+1)+'">×</button></span>').join('');
    return '<div class="vi-settings"><label>目标时长（秒）<input data-vi-field="duration" type="number" min="3" max="30" step="1" value="'+esc(s.duration)+'"></label>'+
      '<label>画幅<select data-vi-field="ratio">'+M.ratios.map(r=>'<option'+attrs(r,s.ratio)+'>'+r+'</option>').join('')+'</select></label></div>'+
      input('制作要求','requirements',s.requirements)+
      '<details class="vi-refs"><summary>商品参考图（'+s.images.length+' / 9）</summary><div class="vi-images">'+imgs+'</div>'+
      s.images.map((im,i)=>input('图 '+(i+1)+' · 画面说明','image.'+i+'.description',im.description||im.label,1)).join('')+
      '<label>添加商品图<input type="file" multiple data-vi-file accept="image/jpeg,image/png,image/webp"></label>'+
      '<label>或添加 HTTPS 图片地址<input type="url" data-vi-url placeholder="https://"></label>'+btn('add-url','添加图片')+'</details>';
  }
  const shotFields=[['title','镜头标题'],['camera','机位与构图'],['initialState','起始画面'],['action','画面与动作'],
    ['detail','材质、光线与遮挡'],['continuity','连续性'],['finalState','结束画面'],['caption','画面字幕'],['sound','声音']];
  function shotEditor(s){
    const b=s.board;if(!b?.shots.length)return '';
    s.shot=Math.min(s.shot,b.shots.length-1);
    const sh=b.shots[s.shot],src=s.ctx.film?.shots[s.shot];
    const thumb=src?.thumb && s.source==='original' ? src.thumb : s.images[(sh.referenceIndices[0]||1)-1]?.url;
    const tabs=b.shots.map((v,i)=>'<button type="button" class="lc-strip-shot" data-vi-shot="'+i+'" aria-pressed="'+(i===s.shot)+'">'+
      esc(String(i+1).padStart(2,'0'))+' · '+esc(v.title)+'</button>').join('');
    const timing='<div class="vi-times"><label>起始帧<input data-vi-field="shot.startFrame" type="number" min="0" value="'+sh.startFrame+'"></label><label>结束帧（含）<input data-vi-field="shot.endFrame" type="number" min="0" value="'+sh.endFrame+'"></label></div>';
    const fields=shotFields.map(([f,label])=>input(label,'shot.'+f,sh[f],f==='title'?1:2)).join('');
    const beats=sh.beats.map((beat,i)=>'<div class="vi-beat"><label>全片帧号<input type="number" min="0" data-vi-field="beat.'+i+'.frame" value="'+beat.frame+'"></label>'+
      input('动作节点','beat.'+i+'.action',beat.action)+'<button type="button" data-vi-drop="'+i+'" aria-label="删除动作节点" '+(sh.beats.length<=1?'disabled':'')+'>×</button></div>').join('');
    return '<section class="vi-shotboard"><header><h3>分镜草稿</h3><span>'+b.shots.length+' 镜 · '+b.duration+' 秒 · '+esc(b.ratio)+'</span></header>'+
      '<nav class="lc-shot-strip vi-strip" aria-label="选择分镜">'+tabs+'</nav><article class="lc-shot-detail vi-card"><div class="vi-still">'+
      (thumb?'<img src="'+esc(referencePreview(thumb))+'" alt="商品参考画面">':'')+'<b>镜头 '+(s.shot+1)+'</b><small>'+format(sh.startFrame/24)+'–'+format((sh.endFrame+1)/24)+' 秒</small></div>'+
      '<div class="lc-shot-copy vi-copy">'+fields+timing+
      '<div class="vi-indices"><label>参考图编号（逗号分隔）<input data-vi-field="shot.referenceIndices" value="'+esc(sh.referenceIndices.join(', '))+'"></label>'+
      '<label>卖点编号（逗号分隔）<input data-vi-field="shot.highlightIndices" value="'+esc(sh.highlightIndices.join(', '))+'"></label></div>'+
      '<details class="vi-beats"><summary>动作节点（'+sh.beats.length+'）</summary>'+beats+btn('add-beat','添加动作节点')+'</details></div></article>'+
      '<details><summary>整片设定与验收</summary>'+input('片名','board.title',b.title,1)+input('画面设定','board.visualGuide',b.visualGuide)+input('声音设定','board.audioGuide',b.audioGuide)+
      input('验收画面（每行一项）','board.acceptance',b.acceptance.join('\n'))+
      b.highlights.map((h,i)=>input('卖点 '+(i+1),'highlight.'+i+'.claim',h.claim,1)+input('验收依据','highlight.'+i+'.evidence',h.evidence)).join('')+
      b.references.map((r,i)=>input('图 '+r.imageIndex+' 的用途','reference.'+i+'.role',r.role,1)).join('')+'</details></section>';
  }
  function result(s,mode){
    const versions=s.state?.versions||[],v=selected(s);
    if(!versions.length && !originalMedia(s))return '';
    const own=!!v?.mediaUrl && v.status==='succeeded';
    const choice='<label>视频版本<select data-vi-field="selected" '+(s.busy?'disabled':'')+'>'+(originalMedia(s)?'<option value="original"'+attrs(s.selected,'original')+'>原始成片'+(s.state?.adoptedId==='original'?' · 已采纳':'')+'</option>':'')+
      versions.map((version,i)=>'<option value="'+esc(version.id)+'"'+attrs(version.id,s.selected)+'>版本 '+(i+(originalMedia(s)?2:1))+' · '+esc(statusText(version))+(version.id===s.state.adoptedId?' · 已采纳':'')+'</option>').join('')+'</select></label>';
    const src=own?v.mediaUrl:(!v&&(mode==='standalone'||mode==='film-fallback')?originalMedia(s):'');
    return '<section class="vi-version">'+choice+(src?'<video controls playsinline preload="metadata" src="'+esc(src)+'"></video>':'')+
      (v?'<p role="status" data-vi-progress="'+esc(v.id)+'">'+esc(statusText(v))+'</p>':'')+(v?.error?'<p class="vi-error">'+esc(v.error)+'</p>':'')+
      '<div class="vi-actions">'+(own||src?'<a download href="'+esc(own?(v.downloadUrl||v.mediaUrl):src)+'">下载 MP4</a>':'')+
      (v && !own?btn('refresh','查询原任务',!!s.busy):'')+
      ((own||(!v&&originalMedia(s)))?btn('adopt',s.selected===s.state?.adoptedId?'已采纳':'采纳此版',!!s.busy||!s.state||s.selected===s.state?.adoptedId):'')+
      ((v?.storyboard || (!v && s.ctx.film?.shots?.length))?btn('version-edit','查看并修改本版分镜',!!s.busy):'')+'</div></section>';
  }
  function render(view,s){
    const {host,mode}=view;
    if(!host.isConnected)return;
    const showBoard=(s.opened||s.board) && !s.archiveView, hasNative=view.native?.isConnected;
    if(hasNative){
      const replaced=mode==='film'?!stableUI(s):mode==='story'&&Boolean(showBoard&&s.board);
      view.native.hidden=replaced; view.native.toggleAttribute('data-vi-covered',replaced);
    }
    const edit=(!s.archiveView || mode!=='story') && (s.opened || Boolean(s.board && mode==='story') || (!s.ctx.film && mode==='standalone'));
    const disabled=!!s.busy || (!s.state && !localFile);
    const storyboardUnavailable=s.state?.storyboardConfigured===false;
    const videoUnavailable=s.state?.videoConfigured===false;
    const label=s.busy || [storyboardUnavailable?'分镜服务缺少 DeepSeek 密钥。':'',
      videoUnavailable?'视频服务缺少拟光密钥。':''].filter(Boolean).join(' ');
    const base=s.board || selected(s)?.storyboard || s.ctx.film?.shots?.length || s.ctx.legacyNotes;
    host.innerHTML='<header class="vi-head"><h3>'+(mode==='story'?'分镜制作':mode==='film'?'视频版本':'视频制作')+'</h3>'+
      '<div class="vi-actions">'+(mode==='story' && s.board && hasNative?btn('archive',s.archiveView?'返回分镜草稿':'查看原片分镜',!!s.busy):'')+
      (edit?'':btn('open',base?'修改分镜或视频':'制作新视频'))+'</div></header>'+
      (mode!=='story'?result(s,mode==='film' && !view.native?.querySelector('video')?'film-fallback':mode):'')+
      (edit?'<fieldset class="vi-editor" '+(s.busy?'disabled':'')+'>'+settings(s)+
        (base?input('分镜稿的修改要求','feedback',s.feedback):'')+
        (s.board?'<details class="vi-targets"><summary>限定要修订的镜头</summary>'+s.board.shots.map((sh,i)=>'<label><input type="checkbox" data-vi-target="'+(i+1)+'" '+(s.targets.includes(i+1)?'checked':'')+'>镜头 '+(i+1)+' · '+esc(sh.title)+'</label>').join('')+'</details>':'')+
        (s.state?.draft?.imageInputNote?'<p class="vi-note">'+esc(s.state.draft.imageInputNote)+'</p>':'')+
        '<div class="vi-actions">'+btn('write',base?'修订当前分镜稿':'生成分镜',disabled||storyboardUnavailable,'primary')+
        (s.ctx.film?.shots?.length&&!s.board?btn('manual','直接编辑现有分镜',!!s.busy):'')+'</div>'+
        shotEditor(s)+(s.board?'<div class="vi-actions">'+btn('save',localFile&&!s.state?'保存本地分镜':'保存分镜',disabled)+btn('generate','生成这版视频',disabled||videoUnavailable||s.state?.versions?.some(active),'primary')+'</div>':'')+
        '</fieldset>':'')+
      (mode==='story'&&s.state?.versions?.length?result(s,mode):'')+
      '<p class="vi-note" role="status" aria-live="polite" data-vi-note>'+esc(s.error||label)+'</p>'+
      (!s.state&&!s.loading?btn('retry','重试连接'):'');
    attachFilmReview(view,s);
  }

  function reviewNote(s,id){
    if(!s.reviewNotes.has(id)){
      let text='';
      try{text=localStorage.getItem('fc.video-feedback.'+s.key+'.'+id)||'';}catch{}
      s.reviewNotes.set(id,text);
    }
    return s.reviewNotes.get(id);
  }
  // The inspector is outside the editor panel for archived films. Keep its form beside
  // the player and bind every submission to the cut that the merchant actually sees.
  function attachFilmReview(view,s){
    const v=selected(s),own=!!v?.mediaUrl && v.status==='succeeded';
    const native=view.mode==='film' && !own ? view.native : null;
    const nativeFilm=native?.querySelector('video') || (view.mode==='standalone' && !own ? view.host.parentElement.querySelector(':scope > video') : null);
    const result=view.host.querySelector('.vi-version');
    const shown=nativeFilm || result?.querySelector('video');
    if(!shown){view.review?.remove();return;}
    const id=own?v.id:'original';
    const section=nativeFilm?.closest('section');
    const side=nativeFilm && (native?.querySelector('.lc-film-inspector') || native?.querySelector('.tt-film-info') ||
      (section && native?.contains(section)?section:nativeFilm.parentElement));
    const panel=side || result;
    if(!view.review){
      const form=document.createElement('section');
      form.className='vi-film-review';
      form.innerHTML='<label>对这版视频提修改要求<textarea data-vi-review-text rows="3" maxlength="12000" placeholder="例如：第 2 镜开袋太快，在拉开前停留一秒。"></textarea></label><button type="button" class="primary" data-vi-review-submit>按要求修订分镜</button><p role="status" aria-live="polite"></p>';
      const field=form.querySelector('textarea'),status=form.querySelector('[role=status]');
      function saveFeedback(){
        const version=form.dataset.reviewVersion;
        s.reviewNotes.set(version,field.value);
        try{
          localStorage.setItem('fc.video-feedback.'+s.key+'.'+version,field.value);
          return true;
        }catch{return false;}
      }
      field.addEventListener('input',()=>{
        const saved=saveFeedback();
        if(!form.hasAttribute('aria-busy'))status.textContent=saved?'':'此浏览器无法暂存草稿，仍可提交当前输入。';
      });
      form.querySelector('button').addEventListener('click',async()=>{
        if(s.busy || form.hasAttribute('aria-busy'))return;
        const version=form.dataset.reviewVersion,text=field.value.trim();
        if(!text){status.textContent='请填写这版视频需要修改的地方。';field.focus();return;}
        form.setAttribute('aria-busy','true');form.querySelector('button').disabled=true;
        status.textContent='正在连接分镜接口…';
        try{
          if(!s.state){await setup(s);if(!s.state)throw Error(s.error||'视频服务暂时不可用。');}
          if(s.busy || !view.host.isConnected || form.dataset.reviewVersion!==version)return;
          status.textContent='正在请求 DeepSeek 修订分镜…';
          await reviseFilm(s,version,text);
          status.textContent='分镜已修订，可以逐镜核对。';
          view.host.querySelector('.vi-shotboard')?.scrollIntoView({block:'start'});
        }catch(error){status.textContent=error.message;}
        finally{form.removeAttribute('aria-busy');form.querySelector('button').disabled=!!s.busy || s.state?.storyboardConfigured===false;}
      });
      view.review=form;
    }
    const form=view.review,field=form.querySelector('textarea');
    if(form.dataset.reviewVersion!==id){
      form.dataset.reviewVersion=id;field.value=reviewNote(s,id);
      form.querySelector('[role=status]').textContent='';
    }
    form.querySelector('button').disabled=!!s.busy || s.state?.storyboardConfigured===false || form.hasAttribute('aria-busy');
    if(form.parentElement!==panel){
      if(nativeFilm && !native)nativeFilm.after(form);
      else panel.append(form);
    }
  }
  function archivedSource(s){
    return s.ctx.film?.shots?.length?{duration:s.ctx.film.duration,shots:s.ctx.film.shots.map(({thumb,...sh})=>sh)}:
      s.ctx.legacyNotes?{description:s.ctx.legacyNotes}:undefined;
  }
  async function reviseFilm(s,id,feedback){
    const version=id==='original'?null:s.state.versions.find(v=>v.id===id);
    if(id!=='original'&&!version?.storyboard)throw Error('未能读取当前版本的分镜。');
    const fromEditor=s.source===id && s.editedBoard && !!s.board;
    const base=version?.draft || originalSettings(s);
    const settings={...base,...s.settingsByVersion.get(id)};
    if(!M.durationOK(settings.duration))throw Error('目标时长请填写 3–30 之间的整数秒。');
    const body={product:base.product||s.ctx.product,images:settings.images.map(im=>({...im})),
      storyboard:fromEditor?s.board:version?.storyboard||archivedSource(s),
      duration:settings.duration,ratio:settings.ratio,requirements:settings.requirements||'',feedback};
    s.busy='正在按本版意见修订分镜…';renderAll(s);
    try{
      await readyImages(s,body.images);
      await change(s,'/storyboard',body,'storyboard');
      s.opened=true;s.archiveView=false;s.feedback='';s.source=id;
    }finally{s.busy='';renderAll(s);schedule(s);}
  }
  function saveLocalDraft(s){
    const draft=payload(s);
    draft.source=s.source;draft.editedBoard=s.editedBoard;
    draft.images=s.images.map(im=>{
      const index=s.ctx.images.findIndex(x=>x.url===im.url&&x.label===im.label&&x.description===im.description);
      return index>=0?{productImage:index}:im;
    });
    try{localStorage.setItem('fc.video-local-draft.'+s.key,JSON.stringify(draft));}
    catch{throw Error('此浏览器未能保存本地分镜，请检查可用存储空间。');}
    s.error='分镜已保存在此浏览器。';
  }
  function bindValue(target,s,view){
    const f=target.dataset.viField;if(!f)return;
    const v=target.value, path=f.split('.'), shot=s.board?.shots[s.shot];
    if(f==='duration'){s.duration=v===''?NaN:Number(v);rememberSetting(s,'duration',view);s.dirty=true;return;}
    if(f==='requirements'||f==='feedback'){s[f]=v;if(f==='requirements')rememberSetting(s,f,view);s.dirty=true;return;}
    if(f==='ratio'){s.ratio=v;rememberSetting(s,f,view);s.dirty=true;return;}
    if(f==='selected')return;
    if(path[0]==='image'){s.images[Number(path[1])].description=v;rememberSetting(s,'images',view);s.dirty=true;return;}
    if(path[0]==='shot')shot[path[1]]=path[1].endsWith('Indices')?v.split(/[,，\s]+/).filter(Boolean).map(Number):path[1].endsWith('Frame')?Number(v):v;
    if(path[0]==='beat')shot.beats[Number(path[1])][path[2]]=path[2]==='frame'?Number(v):v;
    if(path[0]==='board')s.board[path[1]]=path[1]==='acceptance'?v.split('\n').filter(Boolean):v;
    if(path[0]==='highlight')s.board.highlights[Number(path[1])][path[2]]=v;
    if(path[0]==='reference')s.board.references[Number(path[1])][path[2]]=v;
    s.editedBoard=true;s.dirty=true;
  }
  function validateTime(s,retime=false){
    if(!M.durationOK(s.duration))throw Error('目标时长请填写 3–30 之间的整数秒。');
    if(retime && s.board){if(s.board.duration!==s.duration)M.retime(s.board,s.duration);s.board.ratio=s.ratio;}
  }
  function updateRefs(s,view){
    rememberSetting(s,'images',view);
    if(!s.board)return;
    s.board.references=s.images.map((im,i)=>s.board.references.find(r=>r.imageIndex===i+1) || {imageIndex:i+1,role:im.label||'商品参考图'});
  }
  async function readyImages(s,images=s.images){
    for(const im of images){
      if(!im.url.startsWith('data:'))continue;
      const reply=await api(s,'/references',{dataUrl:im.url});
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
      const manualEdits=s.editedBoard;
      key?.clear();setState(s,data,path==='/draft'||path==='/storyboard');
      if(localFile && (path==='/draft'||path==='/storyboard')){
        try{localStorage.removeItem('fc.video-local-draft.'+s.key);}catch{}
      }
      if(path==='/draft')s.editedBoard=manualEdits;
      return data;
    }catch(error){
      if(error.status===409){setState(s,await api(s));error.message+=' 已读取其他页面的新版本，请核对后再提交。';}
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
    return v?.storyboard || archivedSource(s);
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
    if(action==='manual' || (action==='version-edit' && (!s.selected || s.selected==='original'))){
      validateTime(s);s.source='original';s.opened=true;s.archiveView=false;
      if(action==='version-edit'){
        s.images=s.ctx.images.map(im=>({...im}));
        s.duration=Math.max(3,Math.min(30,Math.round(s.ctx.film.duration)));s.ratio=M.platformRatio(s.ctx.platform);
      }
      s.board=M.archiveBoard({...s.ctx,images:s.images},s.duration,s.ratio);
      s.shot=0;s.targets=[];s.editedBoard=false;s.dirty=true;return renderAll(s);
    }
    if(action==='version-edit'){
      const v=selected(s);if(!v)return;
      s.opened=true;s.archiveView=false;s.source=v.id;s.board=M.copy(v.storyboard);s.duration=s.board.duration;s.ratio=s.board.ratio;
      s.images=(v.draft?.images||s.ctx.images).map(i=>({...i}));s.requirements=v.draft?.requirements||'';
      s.dirty=true;s.editedBoard=false;s.targets=[];s.shot=0;return renderAll(s);
    }
    if(action==='add-beat'){const shot=s.board.shots[s.shot];shot.beats.push({frame:shot.endFrame,action:''});s.editedBoard=true;s.dirty=true;return renderAll(s);}
    if(action==='add-url'){
      const url=view.host.querySelector('[data-vi-url]').value.trim();
      if(!/^https:\/\//i.test(url))throw Error('请填写可公开读取的 HTTPS 图片地址。');
      if(s.images.length>=9)throw Error('最多可添加 9 张商品参考图。');
      s.images.push({url,label:'商品参考图'});updateRefs(s,view);s.dirty=true;return renderAll(s);
    }
    if(localFile && !s.state){
      await setup(s);
      if(s.busy || !view.host.isConnected)return;
      if(!s.state && action==='save'){validateTime(s,true);saveLocalDraft(s);return renderAll(s);}
    }
    if(!s.state)throw Error(s.error||'请先连接视频服务。');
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
            if(v)selectVersion(s,v.id);
          }
        }
      }
    }catch(error){
      if(action!=='save' || !localFile || !error.localOffline)throw error;
      saveLocalDraft(s);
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
    prev?.host.remove();prev?.review?.remove();
    const host=document.createElement('section');host.className='vi-panel';host.dataset.viEntry=ctx.entry;
    const view={host,mode,native,key};owners.set(container,view);s.views.add(view);container.append(host);styles(host);
    const onerror=error=>{s.error=error.message;note(view,s.error);};
    host.addEventListener('input',e=>bindValue(e.target,s,view));
    host.addEventListener('change',async e=>{
      try{
        if(e.target.hasAttribute('data-vi-target')){
          const n=Number(e.target.dataset.viTarget);
          s.targets=s.targets.filter(i=>i!==n);if(e.target.checked)s.targets.push(n);
        }else if(e.target.matches('[data-vi-file]')){
          const files=[...e.target.files];if(s.images.length+files.length>9)throw Error('最多可添加 9 张商品参考图。');
          const images=await Promise.all(files.map(async file=>({url:await readFile(file),label:file.name})));
          s.images.push(...images);updateRefs(s,view);s.dirty=true;renderAll(s);
        }else if(e.target.dataset.viField==='selected'){
          selectVersion(s,e.target.value);renderAll(s);
        }
      }catch(error){onerror(error);}
    });
    host.addEventListener('click',e=>{
      const b=e.target.closest('button');if(!b || b.disabled)return;
      const d=b.dataset;
      if('viShot' in d){s.shot=Number(d.viShot);return renderAll(s);}
      if('viDrop' in d){s.board.shots[s.shot].beats.splice(Number(d.viDrop),1);s.editedBoard=true;s.dirty=true;return renderAll(s);}
      if('viRemove' in d){
        const index=Number(d.viRemove);s.images.splice(index,1);rememberSetting(s,'images',view);
        if(s.board){s.board.references=s.board.references.filter(v=>v.imageIndex!==index+1).map(v=>({...v,imageIndex:v.imageIndex>index+1?v.imageIndex-1:v.imageIndex}));
          for(const shot of s.board.shots)shot.referenceIndices=shot.referenceIndices.filter(n=>n!==index+1).map(n=>n>index+1?n-1:n);}
        s.dirty=true;return renderAll(s);
      }
      if(d.viAct)void act(s,view,b,d.viAct).catch(onerror);
    });
    render(view,s);
    if(!s.state&&!s.loading)void setup(s);else schedule(s);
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
  window.FCVideoIteration=Object.freeze({mount,preview});
})();
