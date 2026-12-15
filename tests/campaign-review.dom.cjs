// Optional interaction suite with jsdom 26. Run node --test tests/campaign-review.dom.cjs
// after installing jsdom, or set JSDOM_MODULE to an absolute jsdom module path.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {test} = require('node:test');
const {JSDOM,VirtualConsole} = require(process.env.JSDOM_MODULE || 'jsdom');
const sourceDir = path.resolve(__dirname,'../studio');
const wait = () => new Promise(resolve=>setImmediate(resolve));

function setup(n=2,opt={}) {
 const errors=[];
 const vc = new VirtualConsole();
 vc.on('jsdomError', e=>errors.push(e));
 const {window:w} = new JSDOM('<!doctype html><html><head></head><body><div id="content"><div id="subnav"></div><main id="flow-host"></main></div></body></html>',
   {url:'https://demo.invalid/#flow/multi',pretendToBeVisual:true,runScripts:'dangerously',virtualConsole:vc});
 const doc=w.document,root=doc.querySelector('#flow-host').attachShadow({mode:'open'});
 root.innerHTML='<div class="map-card"><div class="map-root"></div></div><button data-action="review">review</button><button data-action="confirm-plan">confirm</button>';
 w.innerWidth=opt.width||1500;
 w.HTMLElement.prototype.scrollIntoView=function(){};
 w.HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','')};
 w.HTMLDialogElement.prototype.close=function(){this.removeAttribute('open')};
 w.HTMLMediaElement.prototype.pause=function(){this.didPause=true};
 w.HTMLMediaElement.prototype.load=function(){this.didLoad=true};
 function load(file){
   const script=doc.createElement('script');
   script.dataset.name=file;
   script.textContent=fs.readFileSync(path.join(sourceDir,file),'utf8');
   doc.head.append(script);
   script.remove();
   assert.deepEqual(errors,[]);
 }
 // Supply an external filename to document.currentScript for URL resolution.
 Object.defineProperty(w.HTMLScriptElement.prototype, 'src', {
   configurable:true, get(){return new URL(this.getAttribute('src')||'studio/'+this.dataset.name,doc.URL).href},
   set(value){this.setAttribute('src',value)}
 });
 load('catalog.js');
 const products=Array.from(w.FCproducts.slice(0,n)), list=products.map(p=>p.id);
 const catalog=products.map(p=>({id:'flow:'+p.id,flowId:p.id}));
 const stats={review:0,save:0,discard:0};
 const first=products[0],second=products[1];
 const methods=[{id:'tt-video',name:'Video',channel:'tiktok'},{id:'tt-image',name:'Slide',channel:'tiktok'},
   {id:'am-aplus',name:'A+',channel:'amazon'},{id:'am-ads',name:'Ad',channel:'amazon'},
   {id:'tt-creator',name:'Unticked',channel:'tiktok'},{id:'unknown',name:'Unselected',channel:'other'}];
 let draft={name:'<img onerror=z()>',budget:150,from:'2026-11-25',to:'2026-12-01',goal:'sales',productIds:list,channels:['tiktok','amazon'],methods:['tt-video','tt-image','am-aplus','am-ads','unknown'],productDetails:{}};
 const data={assets:[]};
 const flow={products:()=>products,draft:()=>draft,listingMethods:()=>methods,image:p=>p.image};
 w.Integration={bridge:{b:flow},catalog:()=>catalog,roots:{'flow-host':root},route:'work',engine:'flow'};
 w.Operations={data:()=>data};
 w.FCStoreListings={text:(a,b)=>opt.en?b:a,currentStore:()=> 'A&B',onPlatforms:id=>id===catalog[0]?.id?['amazon']:[]};
 w.UII18n={productName:(_,name)=>name,translate:v=>v};
 w.FCCardImage=v=>v;
 w.ProductUI={esc:v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))};
 w.confirm=()=>{stats.discard++;return stats.reject!==true};
 root.querySelector('[data-action=review]').addEventListener('click',()=>stats.review++);
 root.querySelector('[data-action=confirm-plan]').addEventListener('click',()=>stats.save++);
 if(!opt.lazy){load('promotion-previews/examples.js');load('campaign-materials.js')}
 load('campaign-screen.js');load('promotion-gallery.js');load('campaign-schedule.js');
 load('campaign-review.js');
 const mount=()=>w.FCCampaignReview.mount(root);
 mount();
 const button=()=>root.querySelector('.cr-selection > [data-cw=compare]');
 const open=()=>{button().focus();button().click();assert.ok(q('#content > section#campaign-comparison'));assert.equal(q('dialog'),null)};
 const q=selector=>doc.querySelector(selector),all=selector=>Array.from(doc.querySelectorAll(selector));
 const click=selector=>{const el=q(selector);assert.ok(el,selector);el.focus();el.click();assert.deepEqual(errors,[])};
 const fill=(key,v)=>{const input=q('[name="'+key+'"]');input.value=v;input.dispatchEvent(new w.Event('input',{bubbles:true}));assert.deepEqual(errors,[])};
 const cancel=()=>{const evt=new w.Event('cancel',{cancelable:true});q('dialog').dispatchEvent(evt);assert.ok(evt.defaultPrevented);assert.deepEqual(errors,[])};
 return {w,root,doc,q,all,click,fill,cancel,button,open,mount,load,draft,products,first,second,data,stats,errors};
}
test('two products in draft order, shared budget, no inactive channels, review does not confirm',()=>{
 const {open,draft,q,all,first,second,click,stats,mount,doc}=setup();
 draft.productIds=[second.id,'retired',first.id,second.id];
 mount();open();
 assert.deepEqual(all('.cr-id h3').map(x=>x.textContent),[second.name,first.name]);
 assert.deepEqual(all('.cr-metrics dd').map(x=>x.textContent),['$150','$1,050','2026-11-25 – 2026-12-01','提升商品销量']);
 assert.deepEqual(all('.cr-menu button').map(x=>x.dataset.methodKey),['','tt-video','tt-image','am-aplus','am-ads']);
 assert.match(q('.cr-column:last-child .cr-data').textContent,/Amazon/);
 assert.equal(q('.cr-heading img'),null);
 assert.equal(doc.activeElement,q('[data-method-key=""]'));
 click('[data-cw=review]');
 assert.equal(stats.review,1);assert.equal(stats.save,0);assert.equal(q('#campaign-comparison'),null);
});
test('a dirty product can be restored across products without touching the draft until apply; clear to revert',()=>{
 const {open,q,click,fill,draft,first,second,doc,w}=setup();
 const markup='"\' <img src=x> & </textarea><svg onload=z>';
 open();click('[data-edit="0"]');
 assert.equal(doc.activeElement,q('[name=price]'));
 fill('price','12.95');fill('headline',markup);fill('audience','  desk  ');fill('note',markup+'\nnext');
 click('[data-cw=next]');
 assert.equal(q('[name=headline]').value,'');
 fill('price','9');fill('headline','second');
 click('[data-item="0"]');
 assert.equal(q('[name=headline]').value,markup);
 assert.equal(q('[name=note]').value,markup+'\nnext');
 assert.equal(q('img[src=x],svg[onload]'),null);
 assert.deepEqual(draft.productDetails,{});
 click('button[type=submit]');
 assert.equal(draft.productDetails[first.id].headline,markup);
 assert.equal(draft.productDetails[first.id].audience,'desk');
 assert.equal(draft.productDetails[second.id].price,'9');
 assert.equal(draft.productDetails[second.id].headline,'second');
 assert.equal(q('.cr-data dd').textContent,'$12.95');
 assert.ok(q('.cr-data').textContent.includes(markup));
 assert.ok(!w.FCCampaignReview.detailsHTML(draft,first).includes('<img'));
 assert.equal(doc.activeElement,q('[data-edit="0"]'));
 click('[data-edit="0"]');
 for(const key of ['headline','audience','note','price'])fill(key,'');
 click('button[type=submit]');
 assert.equal(draft.productDetails[first.id],undefined);
 assert.equal(q('.cr-data dd').textContent,'$'+Number(first.price).toFixed(2));
});
test('invalid prices block switching, submitting or applying; cancel returns focus and drops all changes',()=>{
 const {open,q,click,fill,cancel,root,button,stats,draft}=setup();
 open();click('[data-edit="0"]');
 for (const invalid of ['0','-12','33.123','1e2','abc','12,2']){
   fill('price',invalid);
   assert.equal(q('[name=price]').checkValidity(),false);
   click('[data-cw=next]');assert.equal(q('[data-item="0"]').getAttribute('aria-pressed'),'true');
   click('button[type=submit]');assert.ok(q('.cr-form'));
 }
 fill('price','0.01');click('[data-cw=next]');fill('note','drop me');
 stats.reject=true;cancel();assert.ok(q('.cr-form'));
 stats.reject=false;cancel();assert.equal(q('.cr-form'),null);
 assert.deepEqual(draft.productDetails,{});assert.equal(stats.discard,2);
 click('[data-cw=back]');assert.equal(q('#campaign-comparison'),null);assert.equal(root.activeElement,button());
});
test('actual per-SKU videos, slides, Amazon saved and archive references, teardown during editing and route change',async()=>{
 const {w,q,all,open,click,doc,data,first,second,stats}=setup();
 data.assets.push({productId:'flow:'+second.id,platform:'Amazon',format:'ad',current:1,versions:[
   {version:1,confirmation:'confirmed',asset:{title:'My saved material'}},{version:2,asset:{title:'unconfirmed revision'}}]});
 open();click('[data-method-key=tt-video]');await wait();
 const videos=all('.cr-material video');assert.equal(videos.length,2);
 assert.ok(videos[0].src.endsWith('01-TikTok.mp4'));assert.ok(videos[1].src.endsWith('02-TikTok.mp4'));
 click('[data-method-key=tt-image]');await wait();
 assert.ok(videos.every(v=>v.didPause && v.didLoad && !v.hasAttribute('src')));
 assert.ok(all('.cr-material img').length>=2);
 assert.ok(q('.cr-column:nth-child(2) img').src.includes('/02/cards-1.jpg'));
 click('[data-method-key=am-ads]');await wait();click('button[data-view=plan]');await wait();
 assert.match(q('.cr-material').textContent,/参考方案/);
 assert.match(q('.cr-column:nth-child(2) .cr-material').textContent,/My saved material/);
 assert.doesNotMatch(q('.cr-column:nth-child(2) .cr-material').textContent,/unconfirmed revision/);
 click('[data-method-key=tt-video]');await wait();
 const old=q('video');click('[data-cw=edit]');
 assert.equal(old.didPause,true);assert.equal(q('.cr-focus h3').textContent,first.name);
 click('[data-cw=cancel]');await wait();
 const current=q('video');w.Integration.route='plans';doc.dispatchEvent(new w.Event('integration-route-change'));
 assert.equal(current,old);assert.equal(current.didPause,true);assert.equal(q('#campaign-comparison'),null);assert.equal(stats.review,0);
});
test('in-flight module response cannot replace overview, and a failed request can be retried',async()=>{
 const {open,q,click,load,all,w}=setup(2,{lazy:true});
 open();click('[data-method-key=tt-video]');
 click('button[data-device=original]');
 const renderer=q('script[src$="campaign-materials.js"]');
 const archive=q('script[src$="examples.js"]');
 load('campaign-materials.js');renderer.onload();archive.onerror();
 await wait();assert.equal(all('[data-cw=retry]').length,2);
 click('[data-cw=retry]');click('[data-method-key=""]');
 const next=q('script[src$="examples.js"]');load('promotion-previews/examples.js');next.onload();
 await wait();assert.ok(q('.cr-data'));assert.equal(q('video'),null);
 click('[data-method-key=tt-video]');await wait();assert.equal(all('video').length,2);
 assert.equal(q('#campaign-comparison').dataset.device,'original');
 assert.ok(all('video').every(v=>v.controls));
});
test('no selections, disabled review, invalid dates and budget',()=>{
 const none=setup(0);assert.equal(none.button(),null);
 const {draft,open,q,root,click}=setup(1,{en:true});
 for(const d of [{budget:0},{budget:100001},{budget:10,to:'2026-11-21'}]){
   Object.assign(draft,d); open(); assert.equal(q('[data-cw=review]').disabled,true);
   assert.equal(q('.cr-metrics div:nth-child(2) dd').textContent,'—');click('[data-cw=back]');
 }
 root.querySelector('[data-action=review]').disabled=true;draft.to='2026-12-01';open();
 assert.equal(q('[data-cw=review]').disabled,true);
 assert.match(q('#cr-heading').textContent,/Preview plan/);
});
test('all selected products render in draft order, with a non-filtering SKU and name finder',async()=>{
 const {open,q,all,click,doc,products,w,draft}=setup(8);
 const selected=[...draft.productIds];
 open();
 assert.deepEqual(all('.cr-id h3').map(x=>x.textContent),products.map(p=>p.name));
 assert.equal(q('[data-step]'),null);
 click('.cr-index summary');await new Promise(resolve=>w.setTimeout(resolve,5));
 const search=q('.cr-finder input');
 function find(text){search.value=text;search.dispatchEvent(new w.Event('input',{bubbles:true}))}
 find('missing-sku');assert.equal(q('.cr-finder [role=status]').hidden,false);
 find(products[7].name);
 assert.equal(q('[data-locate="7"]').hidden,false);
 find(products[7].sku.toLowerCase());
 assert.equal(all('.cr-finder button:not([hidden])').length,1);
 search.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
 assert.equal(doc.activeElement.dataset.productIndex,'7');
 assert.equal(q('.cr-index').open,false);
 assert.equal(all('.cr-column').length,8);
 assert.deepEqual(draft.productIds,selected);
 click('[data-edit="7"]');click('[data-item="4"]');click('button[type=submit]');
 assert.equal(doc.activeElement.dataset.edit,'4');
 assert.equal(q('[data-product-index="4"] h3').textContent,products[4].name);
});
test('leaving the editor after jumping to a different item restores focus in the preview',()=>{
 const {open,q,click,cancel,doc}=setup(8);
 open();click('[data-edit="0"]');click('[data-item="6"]');cancel();
 assert.ok(q('#campaign-comparison').contains(doc.activeElement));
});
test('all four products support direct edit from a later thumbnail and native close aria affordance',()=>{
 const {root,doc,q,all,click,fill,products,draft,open}=setup(4,{en:true});
 const trigger=root.querySelector('.cr-strip [data-edit="2"]');
 trigger.click();assert.equal(q('.cr-focus h3').textContent,products[2].name);
 assert.equal(doc.activeElement,q('[name=price]'));
 fill('price','19.25');click('button[type=submit]');
 assert.equal(q('#campaign-comparison'),null);
 assert.equal(draft.productDetails[products[2].id].price,'19.25');
 assert.equal(root.activeElement,trigger);
 open();
 assert.equal(all('.cr-column').length,4);
 assert.equal(q('[data-product-index="2"] .cr-data dd').textContent,'$19.25');
});
test('editing a later item restores focus on Apply, and price-only details have no duplicate line',()=>{
 const {open,q,all,click,fill,doc,products,draft,w}=setup(8);
 open();click('[data-edit="1"]');click('[data-item="7"]');fill('price','125.7');
 click('button[type=submit]');assert.equal(doc.activeElement.dataset.edit,'7');
 assert.equal(all('.cr-column').length,8);
 assert.equal(q('[data-product-index="6"] h3').textContent,products[6].name);
 assert.equal(w.FCCampaignReview.detailsHTML(draft,products[7]),'');
});

test('Configure is independent of the toggle; selecting the second item flushes before launching',async()=>{
 const {root,second,draft,w,mount}=setup(2);
 const prior=structuredClone(draft);
 const actions=[];
 root.querySelector('.map-card').insertAdjacentHTML('beforeend','<div class="branch"><button data-method="tt-creator" aria-pressed="false">Creator</button></div>');
 w.FlowListing={flush:async()=>actions.push('flushed')};
 w.FCTree={openFromMulti:(...args)=>{actions.push(args);return true}};
 mount();mount();
 const configure=root.querySelector('[data-configure-method="tt-creator"]');
 assert.equal(root.querySelectorAll('.cr-config').length,1);
 configure.click();
 assert.equal(configure.getAttribute('aria-expanded'),'true');
 assert.equal(root.querySelectorAll('[data-choice]').length,2);
 root.querySelector('[data-choice="1"]').click();
 await wait();
 assert.deepEqual(actions,['flushed',[second.id,'TikTok','partners']]);
 assert.deepEqual(prior,draft);
 assert.equal(root.querySelector('[data-method]').getAttribute('aria-pressed'),'false');
});

test('full-page comparison returns to the selected method and keeps the edit dialog separate',async()=>{
 const {w,doc,open,q,click,fill,second,first,draft}=setup(2);
 const called=[];
 w.requestAnimationFrame=fn=>fn();
 function route(route) {
   w.Integration.route=route;
   doc.dispatchEvent(new w.Event('integration-route-change'));
 }
 w.FCTree={openFromMulti:(...args)=>{called.push(args);route('fc-promotion');return true}};
 open(); click('[data-method-key="am-ads"]'); await wait();
 click('button[data-device=mobile]');
 click('[data-configure-item="1"]');await wait();
 assert.deepEqual(called,[[second.id,'Amazon','ads']]);
 assert.equal(q('#campaign-comparison'),null);
 route('work');await wait();
 assert.equal(q('[data-method-key][aria-pressed=true]').dataset.methodKey,'am-ads');
 assert.equal(q('#campaign-comparison').dataset.device,'mobile');
 assert.equal(doc.activeElement.dataset.configureItem,'1');
 click('[data-cw=edit]');click('[data-item="1"]');fill('headline','For windows');click('button[type=submit]');
 assert.equal(q('dialog'),null);
 assert.equal(q('[data-method-key][aria-pressed=true]').dataset.methodKey,'am-ads');
 assert.equal(q('#campaign-comparison').dataset.device,'mobile');
 assert.equal(draft.productDetails[second.id].headline,'For windows');
 assert.equal(draft.productDetails[first.id],undefined);
 const content=q('#campaign-comparison');
 content.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
 assert.equal(q('#campaign-comparison'),null);
});

test('side-by-side shopper feed, video, gallery, search and detail use the selected product without a dialog',async()=>{
 const {w,open,q,all,click,draft,first,second,stats}=setup();
 draft.productDetails[second.id]={price:'23.50',headline:'Privacy',note:'NOT FOR THE STORE'};
 const before=structuredClone(draft);
 const played=[];
 w.HTMLMediaElement.prototype.play=async function(){played.push(this.src)};
 open();click('[data-method-key=tt-video]');await wait();
 click('button[data-device=mobile]');
 assert.equal(all('.cs-feed').length,2);
 assert.equal(all('.cs-feed .fc-feed-rail').length,2);
 assert.ok(q('.cs-feed').textContent.includes(first.brand));
 click('[data-cw=play]');await wait();
 assert.equal(played.length,2);
 click('.cr-column:last-child .cs-shop');
 assert.match(q('.cs-item').textContent,/23.50/);
 assert.equal(q('.cr-column:first-child .cs-item'),null);
 click('.cs-back');
 click('[data-method-key=tt-image]');await wait();
 click('.cs-next');assert.match(q('.cs-count').textContent,/^2/);
 assert.match(q('.cr-column:last-child .cs-count').textContent,/^1/);
 click('[data-method-key=am-ads]');await wait();
 assert.equal(all('.cs-sponsored').length,2);click('.cr-column:last-child .cs-sponsored');
 assert.equal(all('.cs-sponsored').length,1);
 assert.match(q('.cs-productline').textContent,/23.50/);click('.cs-results');
 click('[data-method-key=am-aplus]');await wait();
 assert.ok(q('.cs-store .cm-media').src.includes('01/aplus-1.jpg'));
 assert.doesNotMatch(q('.cr-spread').textContent,/NOT FOR THE STORE/);
 assert.equal(q('dialog'),null);
 assert.deepEqual(draft,before);assert.equal(stats.save,0);
});

test('inline placement edits survive changes to product info and do not leak to another SKU, method or private notes',async()=>{
 const {open,q,click,fill,draft,first,second,w}=setup();
 open();click('[data-method-key=am-ads]');await wait();
 click('[data-copy="1"]');fill('title','Window film');fill('copy','<b>No glare</b>');
 click('.cs-edit [type=submit]');await wait();
 assert.equal(q('.cr-column:last-child .cs-adcopy strong').textContent,'Window film');
 assert.equal(q('.cr-column:last-child .cs-description').textContent,'<b>No glare</b>');
 assert.doesNotMatch(q('.cr-column:first-child').textContent,/No glare/);
 click('[data-cw=edit]');click('[data-item="1"]');fill('price','19.79');fill('note','Cost only');
 click('#campaign-info button[type=submit]');await wait();
 assert.match(q('.cr-column:last-child .cs-adcopy').textContent,/19.79/);
 assert.equal(draft.productDetails[second.id].placements['am-ads'].title,'Window film');
 assert.equal(draft.productDetails[first.id],undefined);
 assert.match(w.FCCampaignReview.detailsHTML(draft,second),/Window film/);
 click('button[data-view=plan]');await wait();
 assert.match(q('.cs-copy').textContent,/No glare/);
 click('[data-method-key=tt-video]');await wait();click('button[data-view=screen]');await wait();
 assert.doesNotMatch(q('.cr-spread').textContent,/No glare|Cost only/);
 click('[data-copy="0"]');fill('copy','abandoned');click('[data-cancel]');
 assert.equal(draft.productDetails[first.id],undefined);
});

test('shopping view and details both allow per-item editing for all eight methods and shared schedule changes',async()=>{
 const {w,open,q,click,fill,draft,second}=setup();
 const extra=['tt-own','tt-creator','tt-ads','am-video'];
 const methods=w.Integration.bridge.b.listingMethods();
 for(const id of extra){
   if(!methods.some(m=>m.id===id))methods.push({id,name:id,channel:id.startsWith('tt-')?'tiktok':'amazon'});
   draft.methods.push(id);
 }
 const calls=[];
 w.FCTree={openFromMulti:(...args)=>{calls.push(args);return true}};
 open();
 for (const method of methods.filter(m=>m.channel!=='other')){
   click('[data-method-key="'+method.id+'"]');await wait();
   assert.ok(q('.cs-store,.cs-feed'));
   for(const mode of ['screen','plan']){
     click('button[data-view="'+mode+'"]');await wait();
     click('[data-configure-item="1"]');await wait();
     assert.equal(calls.at(-1)[0],second.id);
   }
   click('button[data-view=screen]');await wait();
 }
 assert.equal(calls.length,16);
 click('[data-cw=schedule]');await wait();
 fill('budget','227');click('.cr-schedule [type=submit]');await wait();
 assert.equal(draft.budget,227);assert.ok(q('.cs-store video'));
 click('[data-method-key=""]');
 assert.equal(q('.cr-metrics dd').textContent,'$227');
});

test('enlarging keeps the real video and escape restores navigation before leaving the comparison',async()=>{
 const {w,open,q,click,doc}=setup();
 open();click('[data-method-key=tt-video]');await wait();
 const video=q('video');
 click('[data-cw=wide]');
 assert.ok(q('#campaign-comparison.cs-wide'));
 assert.equal(q('video'),video);
 assert.equal(video.didPause,undefined);
 assert.equal(q('dialog'),null);
 const escape=()=>doc.activeElement.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
 escape();
 assert.equal(q('.cs-wide'),null);
 assert.equal(q('video'),video);
 escape();
 assert.equal(q('#campaign-comparison'),null);
 assert.equal(video.didPause,true);
});

test('displayed ad copy is editable from its current value and inherited fields stay inherited',async()=>{
 const {open,click,q,fill,draft,first}=setup();
 open();click('[data-method-key=am-ads]');await wait();
 const original=q('.cs-adcopy strong').textContent;
 click('[data-copy="0"]');
 assert.equal(q('[name=title]').value,original);
 fill('copy','Ad only');
 click('.cs-edit [type=submit]');await wait();
 assert.equal(draft.productDetails[first.id].placements['am-ads'].title,'');
 assert.equal(q('.cs-adcopy strong').textContent,original);
 assert.equal(q('.cs-description').textContent,'Ad only');
 click('[data-copy="0"]');fill('copy','');
 click('.cs-edit [type=submit]');await wait();
 assert.equal(draft.productDetails[first.id].placements,undefined);
 assert.notEqual(q('.cs-description').textContent,'Ad only');
});

test('compact navigation preserves a live feed and supports a keyboard exit to overview',async()=>{
 const {open,q,all,doc,w,click}=setup();
 open();
 assert.equal(q('.cs-switch').hidden,true);
 click('[data-method-key=tt-video]');await wait();
 assert.equal(q('.cs-switch').hidden,false);
 assert.match(q('.cs-switch summary').textContent,/TikTok.*Video/);
 const video=q('video');
 assert.equal(all('.cr-menu').length,1);
 assert.ok(q('.cr-heading .cs-toolbar'));
 click('button[data-device=mobile]');
 click('[data-cw=chrome]');
 assert.ok(q('#campaign-comparison.cs-clean'));
 assert.equal(q('[data-cw=chrome]').getAttribute('aria-pressed'),'true');
 click('.cs-switch summary');
 assert.equal(q('.cs-switch').open,true);
 const evt=new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true});
 q('.cs-switch summary').dispatchEvent(evt);
 assert.equal(q('.cs-switch').open,false);
 assert.equal(doc.activeElement,q('.cs-switch summary'));
 assert.equal(q('video'),video);assert.equal(video.didPause,undefined);
 click('.cs-switch summary');click('[data-method-key=am-ads]');await wait();
 assert.equal(q('.cs-switch').open,false);
 assert.match(q('.cs-switch summary').textContent,/Amazon/);
 assert.equal(q('[data-cw=chrome]'),null);
 click('.cs-switch summary');click('[data-method-key=""]');
 assert.equal(all('.cr-menu').length,1);
 assert.equal(doc.activeElement,q('.cr-rail [data-method-key=""]'));
 assert.ok(q('.cr-data'));
});

test('desktop is the default and changing preview devices preserves both videos, playback positions and the draft',async()=>{
 const {open,click,q,all,w,draft,first,second,stats}=setup(2,{en:true});
 draft.productDetails[second.id]={price:'19.90',placements:{'tt-video':{title:'Window film',copy:'For daylight'}}};
 const before=structuredClone(draft);
 open();click('[data-method-key=tt-video]');await wait();
 const page=q('#campaign-comparison'), videos=all('.cr-material video');
 assert.equal(page.dataset.device,'desktop');
 assert.equal(q('button[data-device=desktop]').getAttribute('aria-pressed'),'true');
 assert.ok(!q('[data-cw=chrome]:not([hidden])'));
 assert.equal(videos.length,2);
 videos[0].currentTime=1.25;
 videos[1].currentTime=2.5;
 for(const device of ['mobile','original','desktop']){
   click('button[data-device="'+device+'"]');await wait();
   assert.equal(page.dataset.device,device);
   assert.deepEqual(all('button[data-device][aria-pressed=true]').map(b=>b.dataset.device),[device]);
   assert.equal(!!q('[data-cw=chrome]:not([hidden])'),device==='mobile');
   const current=all('.cr-material video');
   assert.equal(current.length,2);
   current.forEach((v,i)=>{
     assert.equal(v,videos[i]);
     assert.equal(v.controls,device==='original');
     assert.equal(v.didPause,undefined);assert.equal(v.didLoad,undefined);
   });
   assert.deepEqual(current.map(v=>v.currentTime),[1.25,2.5]);
   assert.equal(q('dialog'),null);
 }
 const played=[];
 w.HTMLMediaElement.prototype.play=async function(){played.push(this)};
 click('[data-cw=play]');await wait();
 assert.equal(played[0],videos[0]);assert.equal(played[1],videos[1]);
 assert.deepEqual(all('.cr-id h3').map(el=>el.textContent),[first.name,second.name]);
 assert.deepEqual(draft,before);
 assert.equal(stats.save,0);assert.equal(stats.review,0);
});

test('each placement remembers its own view for the whole selection and switching devices preserves the current slide',async()=>{
 const {open,click,q,all,draft,products}=setup(4);
 const before=structuredClone(draft);
 const device=()=>q('#campaign-comparison').dataset.device;
 open();click('[data-method-key=tt-image]');await wait();
 click('.cs-next');
 const image=q('.cs-frame img');
 assert.ok(image.src.includes('01/cards-2.jpg'));
 click('button[data-device=original]');await wait();
 assert.equal(q('.cs-frame img'),image);
 assert.match(q('.cs-count').textContent,/^2/);
 assert.match(q('.cr-column:last-child .cs-count').textContent,/^1/);
 click('.cr-index summary');click('[data-locate="3"]');await wait();
 assert.equal(device(),'original');
 assert.deepEqual(all('.cr-id h3').map(el=>el.textContent),products.map(p=>p.name));
 click('[data-method-key=am-ads]');await wait();
 assert.equal(device(),'desktop');
 click('button[data-device=mobile]');await wait();
 assert.equal(device(),'mobile');
 assert.equal(all('.cs-sponsored').length,4);
 click('.cr-column:last-child .cs-sponsored');
 const detail=q('.cr-column:last-child .cs-productline');
 assert.ok(detail);
 click('button[data-device=desktop]');await wait();
 assert.equal(q('.cr-column:last-child .cs-productline'),detail);
 assert.equal(all('.cs-sponsored').length,3);
 click('button[data-device=mobile]');click('.cs-results');
 click('[data-method-key=am-aplus]');await wait();
 assert.equal(device(),'desktop');
 click('[data-method-key=tt-image]');await wait();
 assert.equal(device(),'original');
 click('[data-method-key=am-ads]');await wait();
 assert.equal(device(),'mobile');
 click('button[data-view=plan]');await wait();
 click('button[data-view=screen]');await wait();
 assert.equal(device(),'desktop');
 assert.equal(all('.cs-sponsored').length,4);
 assert.deepEqual(draft,before);
});

test('Amazon landscape video uses the same selected media across desktop, mobile and original',async()=>{
 const {open,click,q,all,w,draft}=setup();
 w.Integration.bridge.b.listingMethods().push({id:'am-video',name:'Video',channel:'amazon'});
 draft.methods.push('am-video');
 open();click('[data-method-key=am-video]');await wait();
 const videos=all('.cs-store video');
 assert.equal(q('#campaign-comparison').dataset.device,'desktop');
 assert.equal(videos.length,2);
 assert.ok(videos[0].src.endsWith('01-Amazon.mp4'));
 assert.ok(videos[1].src.endsWith('02-Amazon.mp4'));
 for(const device of ['mobile','original','desktop']){
   click('button[data-device="'+device+'"]');await wait();
   assert.equal(q('#campaign-comparison').dataset.device,device);
   const current=all('.cr-material video');
   assert.equal(current.length,2);
   current.forEach((v,i)=>assert.equal(v,videos[i]));
 }
});

test('3, 4, 6 and 25 products have one accessible column each on every device, including with the assistant open',async()=>{
 for(const count of [3,4,6,25]){
   const {open,q,all,click,draft,products,w,doc}=setup(count,{width:1000});
   draft.productIds.reverse();
   const order=products.slice().reverse().map(p=>p.name);
   open();
   assert.deepEqual(all('.cr-id h3').map(el=>el.textContent),order);
   click('[data-method-key=tt-video]');await wait();
   const media=all('.cr-column video');
   assert.equal(media.length,count);
   for(const device of ['mobile','original','desktop']){
     click('button[data-device="'+device+'"]');
     assert.equal(all('.cr-column').length,count);
     assert.deepEqual(all('.cr-id h3').map(el=>el.textContent),order);
     assert.equal(all('.cr-column video').at(-1),media.at(-1));
   }
   assert.equal(w.FCCampaignReview.focusProduct(count),false);
   assert.equal(w.FCCampaignReview.focusProduct(count-1),true);
   assert.equal(doc.activeElement.dataset.productIndex,String(count-1));
   click('[data-cw=edit]');
   assert.equal(q('.cr-focus h3').textContent,order.at(-1));click('[data-cw=cancel]');
   click('button[data-view=plan]');await wait();
   assert.equal(all('.cr-column').length,count);
   assert.ok(media.every(v=>v.didPause && !v.hasAttribute('src')));
   click('[data-method-key=am-ads]');click('button[data-view=screen]');await wait();
   assert.equal(all('.cs-sponsored').length,count);
   click('[data-cw=back]');
   assert.equal(w.FCCampaignReview.focusProduct(0),false);
 }
});
