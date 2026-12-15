/* The single-product tree opens configuration editors or its read-only sample results.
   Native checkboxes, plan confirmation and the multi-product view keep their handlers. */
window.FCTree=(()=>{
 'use strict';
 const rules=Object.freeze({
  TikTok:Object.freeze({video:['视频生产',5,6],images:['图文生成',4],incubation:['自营账号运营','calendar'],partners:['达人投放','creators'],traffic:['流量投放','ads']}),
  Amazon:Object.freeze({video:['视频生产',5,6],detail:['A+ 页面生产',4],ads:['广告投放','ads']})
 });
 const multiURL='#flow/multi';
 let active=null,returnMark=null,turn=0,nativeMulti=null;
 const I=()=>window.Integration;
 const sample=n=>window.FCproducts.find(p=>p.n===Number(n));
 // Keep the catalogue and the saved product identifiers unchanged.
 function productLabel(p,locale=window.UII18n?.locale){
  if(!p)return '';
  const item=window.FCproducts.find(a=>a.id===p.flowId||a.id===p.id);
  if(item && p.name===item.name && window.FC12Promotion?.matches(item))return window.FC12Promotion.name(locale==='en');
  return p.name;
 }
 const onTree=()=>I()?.route==='work'&&I().engine==='trial';
 const actual=()=>{
  const selection=I()?.bridge?.a.current();
  if(!selection||selection.market!=='US')return;
  const canonical=I().catalog().find(p=>p.trialId===selection.id);
  return canonical&&window.FCproducts.find(p=>p.id===canonical.flowId)
 };
 function merchantVideo(root, platform){
  const selected=I().bridge?.a.current(), current=I().current();
  const product=I().catalog().find(p=>p.trialId===selected?.id) || current;
  if(!product || !window.FCVideoIteration || !window.FCVideoIterationModel)return;
  const editor=window.FlowListing;
  const draft=editor?.scope?.productId===product.id && editor?.scope?.platform===platform &&
   (!editor.scope.market || editor.scope.market===selected.market) ? editor.getDraft() : {};
  const resolveImage=window.FCListingMerchantView?.imageFor || (()=>'');
  const ctx=window.FCVideoIterationModel.merchantContext(product,{...draft,platform,market:selected.market},'promotion',resolveImage);
  let container=root.querySelector('[data-vi-merchant-promotion]');
  if(!container){
   container=document.createElement('section');container.dataset.viMerchantPromotion='';
   (root.querySelector('.rollout-map')||root.querySelector('.rollout-summary')).after(container);
  }
  window.FCVideoIteration.mount(container,ctx,'standalone');
  if(!container.dataset.viMerchantPromotion)container.scrollIntoView({block:'start'});
 }
 function openVideo(root,platform){
  const p=actual();
  if(p){enter(p.n,platform==='amazon'?'Amazon':'TikTok','video',5,true);return;}
  merchantVideo(root,platform);
 }
 let watchedTree,observer;
 function decorateVideoTree(){
  if(!window.FCVideoIteration || !onTree())return;
  const root=I().roots['trial-host'];
  if(!root)return;
  if(watchedTree!==root){
   observer?.disconnect();observer=new MutationObserver(decorateVideoTree);
   observer.observe(root,{childList:true,subtree:true});watchedTree=root;
  }
  const group=root.querySelector('.rollout-map .branch-amazon .tree-tactics');
  if(!group)return;
  let button=group.querySelector('[data-vi-promo]');
  if(!button){
   const row=document.createElement('div');row.className='tree-tactic';
   button=document.createElement('button');button.type='button';button.className='tree-config';
   button.dataset.viPromo='amazon';button.addEventListener('click',()=>openVideo(root,'amazon'));
   if(window.FCVideoLab){
    const view=document.createElement('button');view.type='button';view.className='tree-config';
    view.dataset.vlView='';view.onclick=()=>preview(view,'Amazon');row.append(view);
    row.style.gridTemplateColumns='minmax(0,1fr) auto auto';view.style.order='1';button.style.order='2';
   }
   row.append(document.createElement('span'),button);group.append(row);
  }
  const text=(zh,en)=>window.OperationsUI?.L(zh,en)||zh;
  const previewAction=root.querySelector('.rollout-summary button[data-work="generate"]');
  const label=text('預覽推廣方案','Preview plan');
  if(previewAction&&actual()&&previewAction.textContent!==label)previewAction.textContent=label;
  const view=button.parentNode.querySelector('[data-vl-view]');
  if(view&&view.textContent!==text('預覽','Preview'))view.textContent=text('預覽','Preview');
  const title=text('推廣視頻','Promotional video');
  const caption=text('配置','Configure');
  if(button.previousElementSibling.textContent!==title)button.previousElementSibling.textContent=title;
  if(button.textContent!==caption)button.textContent=caption;
  const name=text('配置 Amazon 推廣視頻','Configure Amazon promotional video');
  if(button.getAttribute('aria-label')!==name)button.setAttribute('aria-label',name);
 }
 const id=x=>x==='Amazon'?'amazon':'tiktok';
 const platform=x=>x==='amazon'?'Amazon':x==='tiktok'?'TikTok':null;
 const rootURL=()=>{const p=actual();return p?'#tree/'+p.n:'#flow/work'};
 const leafURL=(leaf,step)=>'#tree/'+leaf.n+'/'+id(leaf.platform)+'/'+leaf.module+(leaf.steps.length>1&&(typeof step==='number'||step!==leaf.steps[0])?'/'+step:'');
 function replace(h){try{if(location.hash!==h)history.replaceState(history.state,'',h)}catch{}}
 function focusTree(mark){
  const seq=++turn;
  const settle=()=>{if(seq!==turn||!onTree()||window.FlowPromotionBranch?.active)return;
   const root=I().roots['trial-host'],map=root.querySelector('.rollout-map');
   if(!map)return;
   const node=mark?.platform==='Amazon' && mark.module==='video' ? root.querySelector('[data-vi-promo="amazon"]') : mark&&root.querySelector('[data-config="'+mark.platform+'"][data-start-module="'+mark.module+'"]');
   if(node){node.focus({preventScroll:true});node.scrollIntoView({block:'center',behavior:'instant',inline:'nearest'})}
   else{
    const content=document.querySelector('#content'),head=document.querySelector('.site-header');
    const top=map.getBoundingClientRect().top-(head?.getBoundingClientRect().bottom||0)-12;
    content?.scrollBy({top,behavior:'instant'});
   }
  };
  requestAnimationFrame(()=>requestAnimationFrame(settle))
 }
 function openRoot(n,mark){
  const p=sample(n);
  if(p&&!I().select('flow:'+p.id,'US'))return;
  active=null;returnMark=mark||null;
  I().show('work','trial')
 }
 function onRoute(){
  if(nativeMulti){
   // The creator picker is a child of the merchant's TikTok partner editor.
   if(nativeMulti.toCreators&&I().route==='creators')nativeMulti.toCreators=false;
   else if(nativeMulti.toEditor&&onTree()){nativeMulti.toEditor=false;requestAnimationFrame(labelNativeBack)}
   else nativeMulti=null;
  }
  if(onTree()){requestAnimationFrame(decorateVideoTree);const mark=returnMark||active;active=null;returnMark=null;
   replace(rootURL());
   // Keep the section navigator visible on entry. Restore the trigger only on editor return.
   if(mark&&!mark.fromMulti&&actual()?.n===mark.n)focusTree(mark);
   return}
  if(!['fc-promotion','fc-materials'].includes(I()?.route)){active=null;returnMark=null}
 }
 function pushEditor(origin,destination){
  replace(origin);
  try{history.pushState({...history.state,treeOrigin:origin},'',destination)}catch{}
 }
 function enter(n,k,mod,stage,push=false,fromMulti=false){
  const p=sample(n),r=rules[k]?.[mod];
  if(!p||!Array.isArray(r))return false;
  const leaf={n:p.n,platform:k,module:mod,title:r[0],steps:r.slice(1)};
  if(fromMulti)leaf.fromMulti=true;
  if(typeof r[1]==='string'&&p.n<=26)leaf.steps.push(...['home','ads','creators','calendar','reports'].filter(t=>!leaf.steps.includes(t)));
  const st=leaf.steps.find(x=>String(x)===String(stage))??leaf.steps[0];
  if(push)pushEditor(fromMulti?multiURL:rootURL(),leafURL(leaf,st));
  active=leaf;++turn;
  FCHub.open(p.n,id(k),st,typeof st==='number'?'fc-materials':undefined,true);return true
 }
 function labelNativeBack(){
  if(!nativeMulti||!onTree())return;
  const root=I().roots['trial-host'];
  for(const b of root.querySelectorAll('[data-work="back"]')){
   b.dataset.noI18n='';
   b.textContent=window.FCStoreListings.text('返回多商品配置','Back to multi-product setup');
  }
  const slot=root.querySelector('[data-vi-merchant-promotion]');
  if(slot?.dataset.viMerchantPromotion)merchantVideo(root,slot.dataset.viMerchantPromotion);
 }
 // Open the same editor and storage scope as the single-product map. The
 // active product can change, but never synchronize it into the batch draft.
 function openFromMulti(flowId,k,mod){
  const app=I();
  if(app?.route!=='work'||app.engine!=='flow'||!Array.isArray(rules[k]?.[mod])||
     !app.bridge.b.draft().productIds.includes(flowId)||!window.FCHub?.ready)return false;
  const product=app.catalog().find(p=>p.flowId===flowId);
  const market=app.db().context?.market||'US';
  if(!product||!app.select(product.id,market,false))return false;
  const item=actual();
  if(item)return enter(item.n,k,mod,undefined,true,true);
  pushEditor(multiURL,'#flow/work');
  app.show('work','trial');
  if(!app.bridge.a.open(2,k,mod)){returnMulti();return false}
  nativeMulti={id:product.id,market};
  labelNativeBack();
  return true
 }
 function returnMulti(){
  if(history.state?.treeOrigin===multiURL&&location.hash!==multiURL)history.back();
  else I().show('work','flow')
 }
 function back(){
  if(nativeMulti&&onTree())return returnMulti();
  const a=active;if(!a)return;
  if(a.fromMulti)return returnMulti();
  returnMark=a;
  if(history.state?.treeOrigin==='#tree/'+a.n&&location.hash.startsWith('#tree/')){
   history.back();return
  }
  openRoot(a.n,a)
 }
 function routeHash(hash){
  if(!hash.startsWith('#tree/'))return false;
  const [,n,m,mod,st]=hash.split('/');
  if(!sample(n)){openRoot();return true}
  const multi=history.state?.treeOrigin===multiURL&&I().route==='work'&&I().engine==='flow'&&
    I().bridge.b.draft().productIds.includes(sample(n).id);
  if(!m||!enter(n,platform(m),mod,st,false,multi))openRoot(n,returnMark||active);
  return true
 }
 function followSelection(){
  if(!active)return false;
  const p=actual(),l=active;if(p?.n===l.n)return false;
  if(!p){active=null;returnMark=null;I().show('work',l.fromMulti?'flow':'trial');return true}
  const cur=FCHub.status,step=cur&&(cur.area==='promotion'?cur.tab:cur.stage);
  return enter(p.n,l.platform,l.module,step,false,l.fromMulti)
 }
 function previewContext(){
  const s=I()?.bridge?.a.current();
  return {active:onTree()&&!window.FlowPromotionBranch?.active,key:JSON.stringify([s?.market,s?.id]),product:actual()}
 }
 let previewLoad,previewRequest=0;
 function script(path){
  return new Promise((resolve,reject)=>{const el=document.createElement('script');el.src='studio/'+path;
   el.onload=resolve;el.onerror=()=>{el.remove();reject(new Error(path))};document.head.append(el)})
 }
 async function preview(button,videoPlatform){
  const root=button.getRootNode(),context=previewContext(),ticket=++previewRequest;
  const scroller=document.querySelector('#content'),startTop=scroller?.scrollTop;
  const status=()=>root.querySelector('#batch-status');
  const label=(zh,en)=>window.UII18n?.locale==='en'?en:window.UII18n?.translate(zh)||zh;
  const note=status();if(note)note.textContent=label('正在打开推广方案…','Opening the campaign plan…');
  try{
   previewLoad??=Promise.all([window.FCPromotionPreview||script('promotion-preview.js'),
     window.FCPromotionGallery||script('promotion-gallery.js'),window.FCPromotionExamples||script('promotion-previews/examples.js')])
     .catch(error=>{previewLoad=null;throw error});
   await Promise.all([previewLoad,window.FCHub?.preparePromotion?.(context.product)]);
   if(ticket!==previewRequest||!previewContext().active||previewContext().key!==context.key)return;
   if(status())status().textContent='';
   window.FCPromotionPreview.open(root,previewContext,{videoPlatform,reveal:!scroller||Math.abs(scroller.scrollTop-startTop)<1});
  }catch(error){if(ticket===previewRequest&&status())status().textContent=label('暂时无法打开推广方案，请重试。','Could not open the campaign plan. Please try again.')}
 }
 function clicks(e){
  if(nativeMulti){
   const app=I(),action=e.composedPath().find(v=>v?.matches?.('button[data-work],button[data-module]'));
   if(app.current()?.id!==nativeMulti.id||app.db().context?.market!==nativeMulti.market)nativeMulti=null;
   else if(action&&action.getRootNode()===app.roots['trial-host']){
    if(onTree()&&action.dataset.work==='back'){
     e.preventDefault();e.stopImmediatePropagation();return returnMulti()
    }
    if(action.dataset.module)requestAnimationFrame(labelNativeBack);
    if(action.dataset.work==='partners')nativeMulti.toCreators=true;
    if(action.dataset.work==='backToPartners')nativeMulti.toEditor=true;
   }
  }
  if(!onTree())return;
  const b=e.composedPath().find(v=>v?.matches?.('button[data-config][data-start-module],button[data-store-product],.rollout-summary button[data-work="generate"]'));
  if(!b||b.getRootNode()!==I().roots['trial-host'])return;
  if(b.dataset.work==='generate'){if(b.disabled)return;e.preventDefault();e.stopImmediatePropagation();void preview(b);return}
  if(b.hasAttribute('data-store-product')){requestAnimationFrame(()=>{if(onTree())replace(rootURL())});return}
  if(!b.closest('.rollout-map .tree-tactic'))return;
  if(window.FCVideoIteration && b.dataset.startModule==='video' && !b.disabled){
   e.preventDefault();e.stopImmediatePropagation();return openVideo(b.getRootNode(),id(b.dataset.config));
  }
  const p=actual(),r=rules[b.dataset.config]?.[b.dataset.startModule];if(!p||!r||b.disabled)return;
  e.preventDefault();e.stopImmediatePropagation();enter(p.n,b.dataset.config,b.dataset.startModule,r[1],true)
 }
 document.addEventListener('click',clicks,true);
 document.addEventListener('ui-language-change',decorateVideoTree);
 document.addEventListener('ui-language-change',labelNativeBack);
 document.addEventListener('change',()=>{if(onTree())requestAnimationFrame(()=>{if(onTree())replace(rootURL())})},true);
 return {get active(){return active},get currentProduct(){return actual()},productLabel,onTree,openRoot,openFromMulti,onRoute,followSelection,routeHash,leafURL,back,openVideo,clear(){active=null;returnMark=null;nativeMulti=null;turn++}}
})();
