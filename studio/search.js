// Local product search shared by the original workspaces and the sample gallery.
window.FCSearch=(()=>{
 'use strict';
 const byId=new Map();
 for(const p of window.FCproducts){
  for(const id of [p.id,'flow:'+p.id,'flow-'+p.id])byId.set(id,p);
 }
 const sample=p=>byId.get(p?.flowId)||byId.get(p?.id);
 const norm=v=>{
  const s=String(v??'').normalize('NFKC').toLocaleLowerCase();
  return (/[\u3400-\u9fff]/.test(s)&&window.UII18n?UII18n.toS(s):s).replace(/[\s\-‐‑–—_／/·.,，]+/gu,'');
 };
 const cached=new Map();
 function match(p,raw,extra=''){
  const parts=String(raw??'').trim().split(/\s+/).map(norm).filter(Boolean);
  if(!parts.length)return true;
  const x=sample(p),b=window.FCbrief?.[x?.id],id=p.flowId||p.id;
  const fields=[p.name,p.sku,p.store,p.category,p.id,p.brand,p.asin,p.facts?.en,
   ...Object.values(p.platformProductIds||{}),x?.name,x?.brand,x?.original,x?.asin,
   x?.facts?.en,b?.amazon?.title,b?.tiktok?.title,extra];
  const signature=fields.join('\n');
  let row=cached.get(id);
  if(!row||row.signature!==signature){
   const english=window.UII18n?.toEnglish;
   if(english)for(const v of [p.name,p.store,p.category])if(v)fields.push(english(v));
   row={signature,text:fields.filter(Boolean).map(norm).join('|')};
   cached.set(id,row);
  }
  return parts.every(t=>row.text.includes(t));
 }
 function reveal(el,block='start'){
  if(!el||!el.isConnected||!el.getClientRects().length)return;
  el.style.scrollMarginTop=(innerWidth<740?'140px':'88px');
  el.scrollIntoView({block,behavior:'instant',inline:'nearest'});
 }
 function afterPaint(fn){requestAnimationFrame(()=>requestAnimationFrame(fn))}
 function research(root,q){
  afterPaint(()=>{
   if(Integration.route!=='research')return;
   const field=root.querySelector('#research-category-search');
   if(!field||field.value.trim()!==q.trim())return;
   if(!q.trim()){
    field.focus({preventScroll:true});
    reveal(field.closest('form'),'center');
    const msg=field.form.querySelector('[role=status]');
    msg.textContent=OperationsUI.L('請輸入商品名稱、品牌、類目、SKU 或 ASIN。','Enter a product, brand, category, SKU or ASIN.');
    return;
   }
   const first=Array.from(root.querySelectorAll('.productGrid .product:not([data-category-product])')).find(el=>!el.hidden&&el.getClientRects().length);
   const section=root.querySelector('[data-category-results]');
   const target=first||section;
   if(!target)return;
   target.tabIndex=-1;
   target.focus({preventScroll:true});
   reveal(target);
  });
 }
 function details(root){
  afterPaint(()=>{
   if(Integration.route!=='research')return;
   const heading=root.querySelector('#app .head h1');
   if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});reveal(heading)}
  });
 }
 function picked(route,p){
  if(!p)return;
  if(route==='catalog')Integration.bridge.b.revealProduct(p.flowId);
  afterPaint(()=>{
   if(Integration.route!==route||Integration.current()?.id!==p.id)return;
   if(route==='catalog'){
    const root=Integration.roots['flow-host'];
    const card=Array.from(root.querySelectorAll('[data-catalog-select]')).find(b=>b.dataset.catalogSelect===p.flowId)?.closest('.catalog-card');
    if(card){
     card.setAttribute('aria-current','true');
     card.style.outline='2px solid #171717';card.style.outlineOffset='-2px';
     card.tabIndex=-1;card.focus({preventScroll:true});reveal(card,'center');
    }
   }
   if(route==='research'&&p.source!=='trial')details(Integration.roots['trial-host']);
   if(route!=='home'&&route!=='research'&&route!=='catalog'&&!route.startsWith('fc-')){
    Integration.notify(OperationsUI.L('已選擇商品','Product selected')+' · '+p.name+' ('+p.sku+')');
   }
  });
 }
 // Keep live filtering. Explicit searches also bring the result list into view.
 function submit(input){
  const root=input.getRootNode(),id=input.id;
  if(!input.value.trim()){
   input.focus();
   const count=input.closest('.product-filterbar')?.querySelector('.filter-result');
   if(count)count.textContent=OperationsUI.L('請輸入商品名稱、品牌、SKU 或 ASIN。','Enter a product, brand, SKU or ASIN.');
   return;
  }
  input.dispatchEvent(new Event('input',{bubbles:true,composed:true}));
  afterPaint(()=>{
   if(!input.isConnected)return;
   const results=root.querySelector({'chooser-search':'#chooser-products','trial-library-search':'.store-product-list','catalog-search':'#catalog-grid','product-search':'#product-list','fc-search':'#fc-grid'}[id]);
   if(!results)return;
   const count=input.closest('.product-filterbar')?.querySelector('.filter-result');
   if(count){
    const n=results.querySelectorAll('[data-choose],[data-store-product]').length;
    count.textContent=OperationsUI.L('找到 ','Found ')+n+OperationsUI.L(' 件商品',' products');
   }
   const first=results.querySelector('button:not([disabled])');
   results.scrollTop=0;
   if(first&&!['catalog-search','fc-search'].includes(id))first.focus({preventScroll:true});
   if(id==='chooser-search')return reveal(first||results,'nearest');
   reveal(results);
  });
 }
 const ids=new Set(['chooser-search','trial-library-search','catalog-search','product-search','fc-search']);
 document.addEventListener('keydown',e=>{
  const el=e.composedPath()[0];
  if(!ids.has(el.id)||e.key!=='Enter'||e.isComposing||e.keyCode===229)return;
  e.preventDefault();submit(el);
 },true);
 document.addEventListener('click',e=>{
  const el=e.composedPath()[0].closest?.('[data-fc-query]');
  if(!el)return;
  const input=el.getRootNode().getElementById(el.dataset.fcQuery);
  if(input){e.preventDefault();submit(input)}
 },true);
 return {match,picked,research,details};
})();
