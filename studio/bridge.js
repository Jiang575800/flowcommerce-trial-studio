(()=>{
'use strict';
const list=window.FCproducts, I=()=>window.Integration, $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const editorEnglish=()=>inStudio() && window.FCListingLocale?.english();
const editorText=(zh,en)=>editorEnglish()?en:zh;
const productName=p=>window.UII18n?.productName('flow:'+p.id,p.name)||p.name;
const byN=n=>list.find(p=>p.n===Number(n)),match=p=>p?.demo&&list.find(q=>q.id===p.flowId||p.id==='flow:'+q.id||(p.source==='flow'&&q.id===p.sourceId));
const promos=['home','creators','ads','calendar','reports'],inStudio=()=>['fc-promotion','fc-listing','fc-materials'].includes(I()?.route);
// Card previews are resized copies of the current ASIN photo, never the older
// reference ASIN in the editor's comparison archive. Keep originals for export.
window.FCCardImage=src=>typeof src==='string'
 ? src.replace(/^studio\/thumbs\/(p(?:0[1-9]|1\d|2[0-5]))\.jpg$/, 'studio/cards/$1.webp')
 : src;
const loading=new Map(),packs=new Map(),summaries=new Map();
const archive=location.protocol==='file:' ? document.currentScript?.dataset.offlineArchive || '' : '';
let enterQueue=Promise.resolve(),retry;
let attaching=false;
let host,shadow,engine,panel,hero,product=null,platform=FCStoreListings.editorPlatform(),locationState,entering=false,ready=false,lock=false,visible=false,seq=0,category='',search='',pending,originalHash=location.hash;
const $s=s=>shadow.querySelector(s),materials=()=>I()?.route==='fc-materials';
let libraryStep=0, libraryKind='', pickerRecords=[], listingObserver, buyerVideoObserver;
const returnTo=new Map(),recentTab=new Map(),recentMaterial=new Map();
const key=(p=product,m=platform)=>p.n+'-'+m;

function script(src, valid=()=>true){
 if(!loading.has(src))loading.set(src,new Promise((resolve,reject)=>{
  const tag=document.createElement('script');
  const fail=()=>{
   tag.remove();
   loading.delete(src);
   reject(Error(FCStoreListings.text('加载失败，请重试。','Failed to load. Please retry.')+' '+src));
  };
  tag.src='studio/'+src;
  tag.onload=()=>valid()?resolve():fail();
  tag.onerror=fail;
  document.head.appendChild(tag);
 }));
 return loading.get(src);
}
function css(name){
 return new Promise((resolve,reject)=>{const l=document.createElement('link');l.rel='stylesheet';l.href='studio/'+name;l.onload=resolve;l.onerror=reject;shadow.append(l)})
}
function isolate(){
 const local=new Set(['querySelector','querySelectorAll','getElementById','addEventListener','removeEventListener']);
 return new Proxy(document,{get(t,k){
  if(k==='body')return $s('.fc-canvas');if(k==='activeElement')return shadow.activeElement;
  if(local.has(k))return shadow[k].bind(shadow);
  const v=Reflect.get(t,k,t);return typeof v==='function'?v.bind(t):v;
 }})
}
function platformUI(){
 return '<div class="fc-platform" aria-label="'+editorText('销售平台','Sales platform')+'">'+['amazon','tiktok'].map(p=>`<button data-channel="${p}" aria-pressed="${platform===p}">${p==='amazon'?'Amazon':'TikTok Shop'}</button>`).join('')+'</div>'
}
function chooseUI(){
 const promo=I().route==='fc-promotion';
 const listing=I().route==='fc-listing';
 const prev=match(I().current());
 if(listing && window.FCListingPicker){
  pickerRecords=FCListingPicker.records();
  hero.innerHTML=FCListingPicker.controls(pickerRecords,libraryKind,category,search,platformUI());
  renderCards();return;
 }
 hero.innerHTML=`<div class="fc-bank-top"><div><h1>${listing?'选择上架商品':'选择商品'}</h1>${listing?'':'<p>选择一款商品，'+(promo?'查看达人、广告和账号运营方案':'编辑文案和图文，查看分镜与成片')+'。</p>'}</div>${platformUI()}</div>
 <div class="fc-bar"><div class="fc-filters">${['',...new Set(list.map(p=>p.category))].map(c=>`<button data-category="${c}" aria-pressed="${category===c}">${c||'全部'} <small>${list.filter(p=>!c||p.category===c).length}</small></button>`).join('')}</div><div class="fc-search"><button type="button" data-fc-query="fc-search" aria-label="搜索商品" style="border:0;background:none;min-width:26px;min-height:34px;display:inline-flex;align-items:center;justify-content:center;flex:none;padding:0"><svg aria-hidden="true" viewBox="0 0 20 20"><circle cx="8" cy="8" r="5.6"/><path d="m12 12 5 5"/></svg></button><input id="fc-search" type="search" aria-label="搜索商品" placeholder="商品、品牌或 ASIN" value="${esc(search)}"></div></div>
 <div class="fc-grid" id="fc-grid"></div>`;
 renderCards(prev)
}
function renderCards(prev=match(I().current())){
 if(I().route==='fc-listing' && window.FCListingPicker){
  $s('#fc-grid').innerHTML=FCListingPicker.cards(FCListingPicker.filtered(pickerRecords,libraryKind,category,search),I().current());
  return;
 }
 const all=list.filter(p=>(!category||p.category===category)&&FCSearch.match(p,search));
 $s('#fc-grid').innerHTML=all.map(p=>`<button data-sample="${p.n}" class="fc-card" aria-label="${esc(p.name)}"><div class="fc-photo"><img loading="lazy" decoding="async" src="${FCCardImage(p.image)}" alt=""><span>${String(p.n).padStart(2,'0')}</span>${p===prev?'<b>当前商品</b>':''}</div><div class="fc-caption"><div><small>${esc(p.brand)||p.category}</small><strong>${esc(p.name)}</strong></div><span class="fc-arrow">↗</span></div></button>`).join('')||'<div class="fc-empty">没有匹配的商品。<button data-clear>清除筛选</button></div>';
}
function showLibrary(step){
 document.body.classList.remove('fc-merchant-listing');
 host.hidden=false;
 host.removeAttribute('data-copy-page');
 libraryStep=step??(I().route==='fc-promotion'?'home':materials()?4:0);
 const run=++seq;engine?.leave();product=null;visible=false;entering=false;panel.hidden=true;hero.hidden=false;
 chooseUI();libraryUrl();requestAnimationFrame(()=>{if(run===seq&&inStudio())focusEditor(true)});return run
}
function libraryUrl(){
 const part=I().route==='fc-promotion'?'/promotion':materials()?'/materials':'';
 saveUrl('#library/'+platform+part+(part&&libraryStep!=='home'&&libraryStep!==4?'/'+libraryStep:''))
}
function saveUrl(hash){try{if(location.hash!==hash)history.replaceState(history.state,'',hash)}catch{}}
function saveSummary(){
 const d=engine?.summary({forHandoff:true});if(!d)return;
 summaries.set(d.id+'-'+d.platform,d);
 try{localStorage.setItem('fc-handoff.'+d.id+'-'+d.platform,JSON.stringify(d))}catch{}
}
function decorateListing(){
 if(!visible||entering||!product||I().route!=='fc-listing'||FCTree.active)return;
 const body=$s('#body'),state=locationState;
 if(!body||state?.i!==product.n||state.area!=='listing')return;
 listingObserver?.disconnect();
 try{
  const view=state.stage===0?window.FCListingResearchView:window.FCListingContentView;
  view?.render(body,{product,platform,state});
 }catch(error){console.error('Listing view:',error);}
 finally{listingObserver?.observe(body,{childList:true});}
}
function sync(st){
 if(!product||!visible||entering||!inStudio()||st.i!==product.n)return;
 platform=st.platform;locationState=st;
 if(I().route==='fc-listing'&&!FCStoreListings.switchPlatform(platform,null))return;
 const promo=st.area==='promotion',asset=!promo&&st.stage>=2&&(materials()||I().route==='fc-promotion');
 const want=promo?'fc-promotion':asset?'fc-materials':'fc-listing';
 host.toggleAttribute('data-copy-page',want==='fc-listing' && [2,4,7].includes(st.stage));
 if(promo)recentTab.set(key(),st.tab);
 else if(asset)recentMaterial.set(key(),st.stage);
 else returnTo.set(key(),st.stage);
 if(I().route!==want){lock=true;try{I().show(want,'flow')}finally{lock=false}}
 const sel=promo?st.tab:st.stage;
 const labels=promo?['推广设置','达人合作','广告投放',platform==='tiktok'?'自营账号运营':'站外账号运营','数据复盘']:['商品信息',null,'商品文案','商品图片',platform==='amazon'?'A+ 图文':'详情图文',platform==='amazon'?'视频分镜':'竖屏分镜','视频成片','详情页预览'];
 const items=promo?promos:asset?[2,3,4,5,6,7]:[0,2,3,4,5,6,7];
 const title=promo&&window.FCPlan?.profile(product)?window.FCPlan.profile(product).name(editorEnglish()):productName(product);
 const leaf=FCTree.active;
 if(window.FCCreation)queueMicrotask(()=>{
  if(!visible||st!==locationState||!product||!engine)return;
  const body=$s('#body');
  if(!body||body.querySelector('.fp-editor')||!promo&&[2,3,4].includes(st.stage)&&product.n!==26&&body.querySelector('.lc-editing,.lc-settings:not([hidden])')){
    body?.classList.remove('fc-book-open');
    return;
  }
  if(promo&&st.tab==='creators'&&body.querySelector('.p14')){
   body.classList.remove('fc-book-open');
   const book=body.querySelector('.fp-holder'),creator=engine.creatorSource();
   if(book&&creator){
    const tools=document.createElement('div');
    book.before(tools);
    FCCreation.mount(tools,{...engine.creationSource(),creator},'creators','outreach');
   }
   return;
  }
  FCCreation.mount(body,engine.creationSource(),FCCreation.areaOf(st),asset?'promotion':'listing');
 });
 buyerVideoObserver?.disconnect();
 $s('[data-vl-save]')?.remove();
 if(!promo && window.FCVideoIteration && st.stage>=5){
  const local=engine.videoContext();
  if(!leaf&&!asset)local.onAdopt=film=>{
    if(!visible||locationState!==st||I().route!=='fc-listing')return;
    if(engine.adoptFilm(film))saveSummary();
    else I().notify(FCStoreListings.text('成片已采用，请刷新以同步商品草稿。','Video adopted. Refresh to sync the listing draft.'));
  };
  const ctx=FCVideoIterationModel.sampleContext(product,platform,(leaf||asset)?'promotion':'listing',local);
  // A curated intake album already includes the main image. Keep all nine slots available.
  if(local.listingPhotos?.length)ctx.images=local.listingPhotos;
  const body=$s('#body');
  if(st.stage===7){
   const useVersion=el=>{
    if(el.closest?.('.fc-paper'))return;
    if(el.matches?.('video'))FCVideoIteration.preview(el,ctx);
    else el.querySelectorAll?.('video').forEach(v=>FCVideoIteration.preview(v,ctx));
   };
   useVersion(body);
   buyerVideoObserver=new MutationObserver(changes=>changes.forEach(change=>change.addedNodes.forEach(useVersion)));
   for(const area of [body,$s('#dialogBody')])if(area)buyerVideoObserver.observe(area,{childList:true,subtree:true});
  }else{
   const mode=st.stage===5?'story':'film', native=body.querySelector(':scope > :not(.vi-panel)');
   body.dataset.viStage=mode;
   FCVideoIteration.mount(body,ctx,mode,native);
   if(mode==='story'){
    const save=document.createElement('button');
    save.dataset.vlSave='';save.hidden=!!window.FCCreation;save.type='button';save.textContent=editorText('保存分镜','Save storyboard');
    save.onclick=()=>FCVideoLab.footer(body,'save');
    $s('#primary').before(save);
   }
   if(st.stage===5){
    for(const field of native?.querySelectorAll('[data-shot], [data-act="shotUp"], [data-act="shotDown"]')||[])field.disabled=true;
    $s('#primary').textContent=editorText('确认分镜，下一步','Confirm and continue');
    $s('#intro').textContent=editorText('查看原片分镜，或按商品卖点与制作要求修改下一版。','Review the original storyboard or revise it using the product highlights and production requirements.');
   }else{
    $s('#intro').textContent=editorText('查看成片、反馈或采纳当前版本。','Watch the finished video, give feedback, or adopt this version.');
   }
  }
 }
 if(promo || ![5,6].includes(st.stage))delete $s('#body').dataset.viStage;
 panel.classList.toggle('fc-tree-editor',!!leaf);
 if(leaf){
  const tag=leaf.platform==='Amazon'?'Amazon':'TikTok Shop';
  const playing=leaf.module==='video';
  const method=window.UII18n?.translate(leaf.title)||leaf.title;
  const videoTabs=playing?`<nav class="fc-steps" aria-label="${editorText('视频生产','Video production')}">${leaf.steps.map(x=>
   `<button data-step="${x}" aria-current="${x===sel?'step':'false'}">${x===5?editorText('视频分镜','Storyboard'):editorText('视频成片','Finished video')}</button>`).join('')}</nav>`:'';
  const promoTabs=promo&&leaf.steps.includes('home')?promos:[];
  const planTabs=promoTabs.length?'<nav class="fc-steps" aria-label="'+editorText('推广步骤','Campaign steps')+'">'+promoTabs.map(x=>
   '<button type="button" data-step="'+x+'" aria-current="'+(sel===x?'step':'false')+'">'+esc(window.FCPlan?.language(labels[promos.indexOf(x)],({home:'Overview',ads:'Ads',calendar:'Owned content',creators:'Creators',reports:'Reports'})[x])||labels[promos.indexOf(x)])+'</button>').join('')+'</nav>':'';
   const saveButton=playing?'':`<button type="button" data-tree-save ${st.busy?'disabled':''}>${FCStoreListings.text('保存草稿并返回','Save draft and return')}</button>`;
  const toolbar=`<div class="fc-leaf-head"><button type="button" data-tree-back>← ${leaf.fromMulti?FCStoreListings.text('返回多商品配置','Back to multi-product setup'):editorText('返回推广方式导图','Back to promotion map')}</button><div><img src="${esc(FCCardImage(product.image))}" alt=""><span><strong>${esc(title)}</strong><small>${esc(window.FCPlan?.safeSku(st.sku,product)||product.sku)} · ${tag} · ${esc(method)}</small></span></div>${saveButton}</div>${videoTabs}${planTabs}`;
  if(hero._html!==toolbar||!hero.querySelector('[data-tree-back]')){hero.innerHTML=toolbar;hero._html=toolbar}
  panel.dataset.leafStep=String(sel);
  if(leaf.steps.includes(sel))saveUrl(FCTree.leafURL(leaf,sel));updateLeafFooter();saveSummary();return
 }
 const toolbar=(!promo&&!asset&&window.FCProductWorkspace) ? window.FCProductWorkspace.toolbar(product,platform,st,platformUI()) : `<div class="fc-productrow">
 <button class="fc-product" data-library title="${editorText('查看商品库','View products')}"><img src="${product.image}" alt=""><span><strong>${esc(title)}<i>${editorText('商品库','Products')} ⌄</i></strong><small>${product.brand?esc(product.brand)+"　/　":""}${product.sku}　/　${editorText('美国站 · 英文','US · English')}</small></span></button>
 <div class="fc-control">${platformUI()}<button class="fc-handoff" data-switch>${promo?'返回上架':asset?'返回推广':'商品推广'} <span>${promo?'↖':'↗'}</span></button>
 <button class="fc-reset" data-restart>${editorText('重置商品草稿','Reset product drafts')}</button></div></div>
 <nav class="fc-steps" aria-label="${promo?'推广':asset?'素材':'上架'}步骤">${items.map((v,i)=>`<button data-step="${v}" aria-current="${sel===v?'step':'false'}" ${st.busy?'disabled':''}><span>${!promo&&st.done.includes(v)&&sel!==v?'✓':i+1}</span>${labels[promo?i:v]}</button>`).join('')}</nav>`;
 if(hero._html!==toolbar||!hero.querySelector('.fc-productrow')){hero.innerHTML=toolbar;hero._html=toolbar}
 if(!promo&&!asset)decorateListing();
 saveUrl((asset?'#materials/':'#studio/')+product.n+'/'+platform+'/'+sel);
 const activeStep=hero.querySelector('[aria-current=step]');if(activeStep){const track=activeStep.parentNode;const edge=activeStep.offsetLeft-track.offsetLeft;if(edge<track.scrollLeft||edge+activeStep.offsetWidth>track.scrollLeft+track.clientWidth)track.scrollLeft=Math.max(0,edge-track.clientWidth/2+activeStep.offsetWidth/2)}
 saveSummary();
}
// Downloads may finish out of order. Only the winning activation can install assets.
window.FCpack=(n,data)=>{if(data?.assets&&data.pix)packs.set(n,data)};
function ensurePack(n){
 if(n===26||packs.has(n))return;
 return script(archive+'packs/'+n+'.js',()=>packs.has(n));
}
async function preparePromotion(p){
 if(!p||p.n>26)return;
 const data=[script('promotion/field-notes.js'),script('promotion/scripts.js'),script('promotion/editorial.js'),script('promotion/catalog.js'),script('campaign-locale.js'),script('promotion/media.js')];
 data.push((window.FCPlan?Promise.resolve():script('promotion/model.js')).then(()=>Promise.all([script('promotion/book.js'),script('promotion/view.js')])));
 for(const group of ['home','pets','travel','auto','craft'])data.push(script('promotion/creator-picks-'+group+'.js'));
 if(p.n===12)data.push(...['fc12-ads','fc12-creators','fc12-calendar'].map(name=>script('promotion/'+name+'.js')));
 await Promise.all(data);
}
async function promotionArt(p){
 await Promise.all([ensureEngine(),ensurePack(p.n)]);
 if(p.n===12)await script('listing/fc12.js');
 engine.supply(p.n,packs.get(p.n));
 return engine.promotionArt;
}
async function ensureEngine(){
 if(engine)return;
 await Promise.all([
  script(archive+'data.js',()=>!!window.FCsampleData?.cat?.items?.length),
  script('listing/rich-content.js',()=>!!window.FCListingRich),
  script('engine.js',()=>!!window.FCmarkup&&typeof window.FCmount==='function')
 ]);
 if(engine)return;
 window.FCListingCopy.bind(window.FCsampleData.art.items);
 panel.innerHTML=window.FCmarkup;
 listingObserver=new MutationObserver(decorateListing);
 engine=window.FCmount(isolate(),window.FCsampleData,{product:()=>product,top:focusEditor,materials,sync,listingEnglish:editorEnglish});
 const primary=$s('#primary');if(primary)new MutationObserver(()=>{if(FCTree.active&&visible)updateLeafFooter()}).observe(primary,{characterData:true,childList:true,subtree:true});
}
async function withSample(p,m,current,action){
  await Promise.all([ensureEngine(),ensurePack(p.n),preparePromotion(p)]);
  if(!current())return;
  // Register product overrides after the catalogue and rich-content module load.
  if(p.original==='B08NC27SNG'){
   await Promise.all([
    script('listing/fc12.js',()=>!!window.FCsampleData.cat.items.find(row=>row.n===12)?.listing),
    script('listing/fc12-copy.js'),script('listing/fc12-rich.js')
   ]);
  }
  if(!current())return;
  // The existing editor has one mutable draft. Serialize draft restoration only,
  // while the script requests and the product picker stay independent.
  const job=enterQueue.then(async()=>{
   if(!current())return;
   if(p.n!==26)engine.supply(p.n,packs.get(p.n));
   product=p;platform=m;
   await action();
  });
  enterQueue=job.catch(()=>{});
  await job;
}
let costTarget=null;
async function costCompetitors(container,item,channel){
 const current=()=>container.isConnected&&I().route==='cost'&&I().current()?.id===item.id&&FCStoreListings.editorPlatform()===channel;
 const sample=match(item);
 if(!current())return;
 if(sample){
  await withSample(sample,channel,current,()=>engine.costCompetitors(sample,channel,container,message=>I().notify(message)));
 }else{
  await window.FCListingMerchantView.costCompetitors(container,item,channel,current);
 }
}
async function activate(p,m,step){
 document.body.classList.remove('fc-merchant-listing');
 if(!p)return showLibrary(step);
 if(engine?.isBusy())return;
 if(visible)saveSummary();
 engine?.leave();const ticket=++seq;
 entering=true;visible=false;retry=null;product=null;locationState=null;
 const name=productName(p);
 const escapeButton=FCTree.active
  ? '<button type="button" data-tree-back>'+(FCTree.active.fromMulti?FCStoreListings.text('返回多商品配置','Back to multi-product setup'):FCStoreListings.text('返回推广方式导图','Back to promotion map'))+'</button>'
  : '<button type="button" data-library>'+FCStoreListings.text('切换商品','Change product')+'</button>';
 hero.innerHTML='<div class="fc-status" role="status">'+esc(name)+' · '+FCStoreListings.text('正在加载商品资料…','Loading product details…')+' '+escapeButton+'</div>';
 panel.hidden=true;
 try{
  const did=I().current()?.flowId===p.id&&I().db().context?.market==='US'||I().select('flow:'+p.id,'US');
  if(!did)throw Error('无法选中这件商品，请返回商品库重试。');
  I().refreshStudioContext();
  await withSample(p,m,()=>ticket===seq,()=>engine.enter(p,m,step));
  if(ticket!==seq)return;
  panel.hidden=false;
  visible=true;entering=false;engine.sync();focusEditor();
  requestAnimationFrame(()=>{if(seq===ticket&&visible)focusEditor()})
 }catch(e){
  if(ticket!==seq)return;
  entering=false;visible=false;panel.hidden=true;
  retry=()=>{if(ticket===seq)activate(p,m,step)};
  hero.innerHTML='<div class="fc-status" role="alert">'+esc(name)+' · '+esc(e.message)+' <button type="button" data-retry-product>'+FCStoreListings.text('重试','Retry')+'</button> '+escapeButton+'</div>';

 }
}
function open(n,m=FCStoreListings.editorPlatform(),step=0,area,fromTree=false){
 if(m==='all')m=FCStoreListings.editorPlatform();
 if(!fromTree)FCTree.clear();
 // 旧竞品链接仍指向这款商品及平台，保留其他步骤的原有编号。
 if(Number(step)===1&&byN(n)){
  const id='flow:'+byN(n).id;
  if(!I().select(id,'US',false)||!FCStoreListings.switchPlatform(m,null))return;
  costTarget=id;
  I().show('cost','trial');
  return;
 }
 const dest=promos.includes(step)?'fc-promotion':area==='fc-materials'&&step>=2?'fc-materials':'fc-listing';
 pending={p:byN(n),m,step};I().show(dest,'flow');
}
async function openMerchant(){
 const run=++seq;
 if(visible)saveSummary();
 engine?.leave();visible=false;entering=false;product=null;locationState=null;
 if(!window.FlowListing?.supportsProductRoute){
  I().show('catalog','flow');
  queueMicrotask(()=>{if(I().route==='catalog')window.FCCatalog?.openListing();});
  return;
 }
 host.hidden=true;document.body.classList.add('fc-merchant-listing');saveUrl('#flow/'+I().route);
 try{await FCListingMerchantView.open();}
 catch(error){if(run===seq)I().notify(error.message);}
}
async function listingLibrary(){
 await window.FlowListing?.flush();
 if(!['fc-listing','catalog'].includes(I()?.route))return;
 category='';search='';libraryKind='';
 open(0,FCStoreListings.platform(),0);
}
function navigate(){
 if(!ready)return;
 if(I().route!=='cost'||I().current()?.id!==costTarget)costTarget=null;
 document.body.classList.toggle('fc-edit',inStudio());host.hidden=!inStudio();
 const listing=I().route==='fc-listing';
 host.toggleAttribute('data-product-listing',listing);
 const editorRoute=inStudio();
 panel.parentElement.toggleAttribute('data-no-i18n',!editorRoute);
 if(editorRoute)window.FCListingLocale?.observe(shadow,{campaign:!listing});
 if(!['fc-listing','fc-promotion'].includes(I().route))document.body.classList.remove('fc-merchant-listing');
 FCTree.onRoute();
 if(inStudio())requestAnimationFrame(()=>{const active=$('#subnav .area-tabs [aria-selected=true]');if(active){const el=active.parentElement;if(el.scrollWidth>el.clientWidth)el.scrollLeft=active.offsetLeft-el.offsetLeft-60}});
 if(!inStudio()){
  if(visible)saveSummary();engine?.leave();seq++;visible=false;entering=false;
  if(!FCTree.onTree()&&/^#(studio|materials|samples|library|flow|tree)\//.test(location.hash))saveUrl('#flow/'+(I().route==='work'?'multi':I().route));
  if(I().route==='work'&&I().engine==='flow')requestAnimationFrame(()=>{if(I()?.route==='work'&&I().engine==='flow')$('#subnav').scrollIntoView({block:'start',behavior:'instant'})});
  return;
 }
 if(lock)return;
 const x=pending;pending=null;
 if(!x&&FCTree.followSelection())return;
 platform=x?.m||FCStoreListings.editorPlatform();
 if(I().route==='fc-listing'&&!FCStoreListings.switchPlatform(platform,null))return;
 const p=x?x.p:match(I().current()),which=I().route;
 if(!x&&['fc-listing','fc-promotion'].includes(which)&&window.FCListingMerchantView?.isMerchant(I().current())){openMerchant();return}
 const step=x?.step??(which==='fc-promotion'?(p&&recentTab.get(key(p)))||'home':materials()?(p&&recentMaterial.get(key(p)))||4:0);
 activate(p,platform,step)
}
function deepLink(hash){
 if(FCTree.routeHash(hash))return;
 const [,a,b,c]=hash.split('/');
 if((hash.startsWith('#studio/')||hash.startsWith('#materials/'))&&byN(a)){
  const key=promos.includes(c)?c:/^[0-7]$/.test(c)?+c:0;open(+a,b==='tiktok'?'tiktok':'amazon',key,hash.startsWith('#materials/')?'fc-materials':undefined)
 }else if(hash==='#flow/multi'){I().show('work','flow')}else if(hash.startsWith('#flow/')&&['catalog','work','creators','creative','fc-listing','fc-promotion','fc-materials','research','cost','plans','home','monitor','service','data','warehouse','sources','stores'].includes(a)){
  I().show(a,a==='work'||a==='service'?'trial':undefined);
  if(a==='catalog'&&b==='search')$('#context [data-pick]')?.click()
 }
 else if(hash.startsWith('#library/')||hash.startsWith('#samples/tiktok')||hash==='#samples/amazon/promotion')open(0,a==='tiktok'?'tiktok':'amazon',b==='promotion'?(promos.includes(c)?c:'home'):b==='materials'?(/^[2-7]$/.test(c)?+c:4):0,b==='materials'?'fc-materials':undefined)
 else if(hash==='#samples/amazon'||!hash){
  if(I().route!=='home')I().show('home');
  if(hash==='#samples/amazon')saveUrl('#flow/home');
 }
}
function attach(){
 if(ready||attaching||!I())return;
 attaching=true;host=document.createElement('section');host.id='fc-content';host.hidden=true;host.dataset.noI18n='';$('#content').append(host);
 shadow=host.attachShadow({mode:'open'});
 // A promotion can open from Home without ever loading the Studio data pack.
 const copyProfiles=script('listing/copy-model.js').then(()=>{
  if(list.some(p=>p.original==='B08NC27SNG'))return script('listing/fc12-copy.js').catch(console.error);
 });
 const merchantModules=Promise.all([
  copyProfiles,script('listing/copy-view.js'),script('listing-competitor-model.js'),
  script('listing-competitor-ui.js'),script('listing-competitor-view.js'),script('listing-competitor-details.js')
 ]).then(()=>script('listing-merchant-view.js'));
 const styles=Promise.all([
  css('creation/paper.css'),css('base.css'),css('theme.css'),css('promotion/plan.css'),css('promotion/creator-picker.css'),css('product-workspace.css'),css('listing-research-view.css'),
  css('listing-content-view.css'),css('listing-competitor-view.css'),css('listing/copy.css'),
  script('product-workspace.js'),script('listing-locale.js'),script('campaign-locale.js'),script('listing-picker.js'),
  merchantModules,script('listing-research-view.js'),script('listing-content-view.js')
 ]);
 hero=document.createElement('div');hero.className='fc-head';panel=document.createElement('div');panel.className='fc-canvas';panel.hidden=true;
 const frame=document.createElement('div');frame.className='fc-studio-frame';frame.dataset.noI18n='';frame.append(hero,panel);shadow.append(frame);
 shadow.addEventListener('change',e=>{if(e.target.id==='lp-category'){category=e.target.value;renderCards()}});
 shadow.addEventListener('input',e=>{if(e.target.id==='fc-search'){search=e.target.value;renderCards()}});
 shadow.addEventListener('click',handle,true);
 styles.then(()=>{
  ready=true;
  document.dispatchEvent(new CustomEvent('fc-studio-ready'));
  if(originalHash && location.hash===originalHash && I().route==='home')deepLink(originalHash);
  else if(inStudio()||I().route==='work')navigate();
 }).catch(console.error)
}
function handle(e){
 const a=e.target.closest('button');if(!a)return;
 const d=a.dataset;
 if(a.closest('.fc-paper'))return;
 const edition=$s('#body.fc-book-open > .fc-paper')?.state;
 if(edition&&(a.id==='primary'||a.id==='back')){
   e.preventDefault();e.stopImmediatePropagation();
   const order=FCBook.tabs;
   if(edition.section==='story'&&a.id==='primary'&&!edition.current.confirmed){
     return edition.node.querySelector('[data-fc-action="confirm"]')?.click();
   }
   const current=order.indexOf(edition.section);
   const step=order[current+(a.id==='primary'?1:-1)];
   if(step)return edition.node.querySelector('[data-fc-action="jump"][data-key="'+step+'"]')?.click();
   return;
 }
 if('retryProduct'in d)return retry?.();
 if(window.FCVideoLab&&visible&&locationState?.area==='listing'&&locationState.stage===6&&a.id==='primary'){
  e.preventDefault();e.stopImmediatePropagation();return FCTree.active?FCTree.back():engine.go(7);
 }
 if(window.FCVideoIteration && visible && locationState?.area==='listing' && locationState.stage===5){
  if(a.id==='primary'){e.preventDefault();e.stopImmediatePropagation();return FCVideoLab.footer($s('#body'),'confirm');}
  if(a.matches('[data-f31="generate"],[data-f31="preset"],[data-act="resetStory"],[data-lc-settings]')){
   e.preventDefault();e.stopImmediatePropagation();
   const editor=$s('#body .vi-panel');editor?.querySelector('[data-vi-act="open"]')?.click();
   editor?.querySelector('[data-vi-field="feedback"],[data-vi-field="requirements"]')?.focus();return;
  }
 }
 if('treeSave' in d && FCTree.active){
  e.preventDefault();e.stopImmediatePropagation();
  if(!visible||engine.isBusy())return;
  if(!engine.savePlan()||!engine.save())return I().notify(FCStoreListings.text('无法保存，请检查本机存储或其他窗口的改动。','Could not save. Check storage or changes in another window.'));
  saveSummary();
  I().notify(FCStoreListings.text('已保存当前商品的平台草稿。','Platform draft saved for this product.'));
  return FCTree.back()
 }
 if('treeBack'in d){e.preventDefault();e.stopImmediatePropagation();if(visible)saveSummary();return FCTree.back()}
 if(FCTree.active){
  if('treeDone'in d){e.preventDefault();e.stopImmediatePropagation();return FCTree.back()}
  if('step'in d&&!FCTree.active.steps.includes(promos.includes(d.step)?d.step:+d.step)){e.preventDefault();e.stopImmediatePropagation();return}
 }
 if('listingKind'in d){libraryKind=d.listingKind;category='';return chooseUI()}
 if('listingOwner'in d){
  if(!I().select(d.listingOwner))return;
  I().refreshStudioContext();I().show('fc-listing','flow');return
 }
 if('library'in d||d.cat==='open'){e.stopImmediatePropagation();if(visible)saveSummary();category='';search='';return showLibrary()}
 if('clear'in d){libraryKind='';category='';search='';return chooseUI()}
 if('category'in d){category=d.category;return chooseUI()}
 if('channel'in d){
  if(visible&&engine.isBusy())return;
  if(I().route==='fc-listing'&&!FCStoreListings.switchPlatform(d.channel,null))return;
  if(!visible){platform=d.channel;libraryUrl();return chooseUI()}
  saveSummary();return engine.chooseChannel(d.channel)}
 if(d.sample)return activate(byN(d.sample),platform,libraryStep);
 if('step'in d){if(promos.includes(d.step))engine.promoGo(d.step);else engine.go(+d.step);return}

 if('fcListProduct'in d){
  e.preventDefault();e.stopImmediatePropagation();
  if(!visible||!product||engine.isBusy())return;
  saveSummary();return FCStoreListings.listAndPromote('flow:'+product.id,d.fcListProduct)
 }
 if('switch'in d){
  if(I().route==='fc-promotion')return open(product.n,platform,returnTo.get(key())??0);
  if(!materials())return FCTree.openRoot(product.n);
  return engine.promoGo(materials()?recentTab.get(key())||'home':'home')
 }
 if('restart'in d){
  const modal=document.createElement('dialog');modal.className='fc-confirm';const resetTitle=editorText('重置商品草稿','Reset product drafts');
  const question=resetTitle+editorText('？','?');
  const name=productName(product);
  const reason=editorEnglish()?`Restore default facts, listing copy, and promotion drafts for ${name} on both platforms.`:`将还原「${product.name}」两个平台的资料、文案和推广草稿，其他商品保持原样。`;
  modal.innerHTML=`<form method="dialog"><h2>${question}</h2><p>${esc(reason)}</p><div><button value="no">${editorText('取消','Cancel')}</button><button class="primary" value="yes">${resetTitle}</button></div></form>`;
  shadow.append(modal);modal.onclose=async()=>{modal.remove();if(modal.returnValue==='yes'){
  for(const m of ['amazon','tiktok']){summaries.delete(product.id+'-'+m);try{localStorage.removeItem('fc-handoff.'+product.id+'-'+m)}catch{}
  returnTo.delete(key(product,m));recentTab.delete(key(product,m));recentMaterial.delete(key(product,m))
  }
  await engine.reset()}};modal.showModal();return
 }
}
// The catalogue shortcut still opens the selected sample in listing. The native
// tree itself has its own narrowly scoped listener. Other workbench controls stay native.
document.addEventListener('click',e=>{
 if(!ready)return;
 const a=e.composedPath().find(n=>n?.matches?.('button[data-fc-edit-item]'));
 if(!a)return;const p=byN(a.dataset.fcEditItem);if(!p)return;
 e.preventDefault();e.stopImmediatePropagation();open(p.n,FCStoreListings.platform(),0)
},true);
function updateLeafFooter(){
 const leaf=FCTree.active,actions=$s('.actions'),primary=$s('#primary');if(!actions||!primary)return;
 if(!actions.querySelector('[data-tree-done]')){
  const end=document.createElement('button');end.type='button';end.dataset.treeDone='';end.className='primary';actions.append(end);
 }
 const done=actions.querySelector('[data-tree-done]');
 const label=leaf?.fromMulti?FCStoreListings.text('完成并返回多商品配置','Done and back to multi-product setup'):FCStoreListings.text('完成并返回导图','Done and back to the map');
 if(done.textContent!==label)done.textContent=label;
 const txt=window.UII18n?.source(primary)||primary.textContent||'';
 const finished=leaf&&locationState&&!locationState.busy&&locationState.stage===leaf.steps.at(-1)&&/^(下一步|查看商品页|全屏预览|Next|View product page|Full-screen preview)/.test(txt);
 panel.classList.toggle('fc-leaf-finished',!!finished);
}
document.addEventListener('integration-route-change',navigate);
document.addEventListener('ui-language-change',()=>{
 if(!ready||!inStudio()||host.hidden||entering)return;
 if(!visible&&!hero.querySelector('[data-retry-product]')){chooseUI();return;}
 if(!visible)return;
 if(!engine.isBusy())engine.refresh();
});
window.addEventListener('hashchange',()=>{if(ready&&(!location.hash||/^#(studio|materials|library|samples|flow|tree)\//.test(location.hash)))deepLink(location.hash)});
document.addEventListener('flow-basic-ready',()=>setTimeout(attach,20),{once:true});
window.addEventListener('load',()=>{if(!ready)setTimeout(attach,650)});
window.addEventListener('pagehide',()=>{if(visible){engine.leave();saveSummary()}});

function focusEditor(library=false){
 if((!library&&!visible)||entering||!inStudio())return;
 const bar=$('#subnav');
 if(bar){
  bar.scrollIntoView({block:'start',behavior:'instant'});
  if(window.scrollY && matchMedia('(max-width: 1023px)').matches)window.scrollTo({top:0,behavior:'instant'});
  const top=$('.site-header')?.getBoundingClientRect().bottom||0;
  const delta=bar.getBoundingClientRect().top-top-10;
  if(delta<0)$('#content')?.scrollBy({top:delta,behavior:'instant'})
 }
}
window.FCHub={creationSource:()=>product?engine?.creationSource():null,preparePromotion,promotionArt,open,listingLibrary,costCompetitors,get costTarget(){return costTarget;},
 get current(){return product},get status(){return locationState},get ready(){return ready},get visible(){return visible},get active(){return inStudio()?platform:FCStoreListings.editorPlatform()},get snapshot(){return engine?.summary()},library:()=>open(0,platform)};
for(const [base, modules] of [
 ['product-section.js', ['research-workspace.js','campaign-workspace.js','campaign-plans.js']],
 ['product-operations.js', ['sourcing-workspace.js','warehouse-workspace.js']]
]){
 script(base).then(()=>Promise.all(modules.map(name=>script(name)))).catch(error=>console.warn(base,error.message));
}
script('home-experience.js').catch(error=>console.warn('Home tutorial:',error.message));
// The original downloadable HTML carries an older embedded monitor.
function loadOfflinePeers(){
 if(!document.querySelector('script[data-monitor="peer-panel.js"]')){
  script('portable-monitor-peers.js').catch(error=>console.warn('Peer snapshot:',error.message));
 }
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',loadOfflinePeers,{once:true});
else loadOfflinePeers();
script('compact-shell.js').catch(error=>console.warn('Compact navigation:',error.message));
// The native product catalogue shares its existing data and actions with this surface.
script('catalog-model.js').then(()=>script('catalog-surface.js')).catch(error=>console.warn('Catalogue surface unavailable:',error.message));
})();

// Load the optional guide in dependency order, including on file:// previews.
;(() => {
  const css = document.createElement('link')
  css.rel = 'stylesheet'
  css.href = 'studio/guided/layout.css'
  document.head.append(css)
  for (const name of ['icons', 'commands', 'market', 'monitor', 'monitor-steps', 'trial-steps', 'more-steps', 'spotlight', 'dock']) {
    const script = document.createElement('script')
    script.async = false
    script.src = 'studio/guided/' + name + '.js'
    document.head.append(script)
  }
})()
