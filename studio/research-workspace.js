/* Present the research engine's current filters, ranking and evidence without duplicating its data or submissions. */
(() => {
  'use strict';
  const stylesheet = new URL('research-workspace.css', document.currentScript.src).href;
  const tone = ['#201e26', '#6941b2', '#9584ba', '#c2b8da', '#73717d'];
  const icons = {
    country:'<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
    channel:'<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 20h8m-4-3v3"/>',
    category:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    budget:'<path d="M19 7H5a2 2 0 0 1 0-4h12v4M4 7v12a2 2 0 0 0 2 2h14V7"/><path d="M20 11h-5v5h5"/><circle cx="17" cy="13.5" r=".5"/>',
    quick:'<path d="M5 3v6m0 5v7m7-18v11m0 5v2m7-18v2m0 5v11M2 11h6m1 5h6m1-9h6"/>',
    candidates:'<path d="M4 21V10h4v11m2 0V4h4v17m2 0v-8h4v8"/>',
    feedback:'<path d="M21 12a4 4 0 0 1-4 4H9l-5 4v-4a3 3 0 0 1-1-2V7a3 3 0 0 1 3-3h11a4 4 0 0 1 4 4Z"/><path d="M7 8h9m-9 4h6"/>',
    market:'<path d="m12 3 8 3v5c0 5-3.6 8-8 10-4.4-2-8-5-8-10V6Z"/><path d="m8.5 11.5 2 2 5-5"/>',
    sources:'<circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6"/>',
    file:'<path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6"/>'
  };
  const tr = (zh,en) => window.OperationsUI?.L(zh,en) || zh;
  const node = (tag,cl,text) => {
    const e = document.createElement(tag);
    if (cl) e.className = cl;
    if (text != null) e.textContent = text;
    return e;
  };
  function icon(name) {
    const e = node('span','rw-icon');
    e.setAttribute('aria-hidden','true');
    e.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round">'+icons[name]+'</svg>';
    return e;
  }
  function addStyle(root) {
    if (!root || root.querySelector('[data-rw-sheet]')) return;
    const l = node('link'); l.rel='stylesheet'; l.href=stylesheet; l.dataset.rwSheet=''; root.append(l);
  }
  function button(key,value,action) {
    const b=node('button','',value); b.type='button'; b.dataset[action]=key;
    return b;
  }
  function setText(el,value) {
    if (el && el.textContent!==value) el.textContent=value;
  }
  function press(el,active) {
    if(el.getAttribute('aria-pressed')!==String(active))el.setAttribute('aria-pressed',String(active));
  }
  function component(parent,selector,build) {
    const found=parent.querySelector(selector);
    if(found) return found;
    return build();
  }
  function draw(group,values,render) {
    const sig = JSON.stringify(values);
    if(group.dataset.rwValues===sig) return;
    group.dataset.rwValues=sig; group.replaceChildren(...render());
  }
  let field='country', view='candidates', topic=0, observer, app, frame=0;
  function schedule() {
    if(!frame) frame=requestAnimationFrame(()=>{frame=0; if(window.Integration?.route==='research' && app?.isConnected) render();});
  }
  function filterTiles(panel) {
    const rows=Array.from(panel.querySelectorAll(':scope > .filter-line'));
    const items=rows.map(row=>{
      const key=(row.getAttribute('aria-labelledby')||'').replace('label-','');
      const label=row.querySelector('strong')?.textContent.trim()||'';
      row.dataset.rwField=key;
      const choice=row.querySelector('button[aria-pressed=true]');
      return [key,label,choice?.textContent.trim() || (key==='quick'?tr('自訂','Custom'):'—')];
    }).filter(([k])=>Object.hasOwn(icons,k));
    if(!items.length)return;
    if(!items.some(([key])=>key===field))field=items[0][0];
    const bar=component(panel,'.rw-filter-bar',()=>{
      const g=node('div','rw-filter-bar');g.dataset.noI18n='';g.setAttribute('role','group');panel.prepend(g);return g;
    });
    bar.setAttribute('aria-label',tr('研究篩選','Research filters'));
    draw(bar,items,()=>items.map(([key,title,value])=>{
      const b=button(key,null,'rwChoose'); const wrap=node('span','rw-filter-value');
      wrap.append(node('small','',title),node('b','',value)); b.append(icon(key),wrap);return b;
    }));
    panel.dataset.rwActive=field;
    for(const b of bar.children) press(b,b.dataset.rwChoose===field);
    for(const row of rows) row.classList.toggle('rw-field-active',row.dataset.rwField===field);
    weights(panel);
    const controls=panel.querySelector('details.compact-filters');
    if(field==='quick' && controls && !controls.open)controls.open=true;
    const form=panel.querySelector('[data-category-search-form]');
    if(form && form.parentElement!==panel) panel.append(form);
  }
  function weights(panel) {
    const native=panel.querySelector('.selection-weights');
    if(!native)return;
    const summary=component(native,'.rw-weights',()=>{
      const s=node('figure','rw-weights'); s.dataset.noI18n='';native.prepend(s);return s;
    });
    const rows=[...native.querySelectorAll('.weight-row')];
    const source=window.Integration.bridge?.a?.selectionWeights?.();
    const values=rows.map(row=>{
      const idx=Number(row.querySelector('[data-weight-value]')?.dataset.weightValue.split(':')[0]);
      const label=row.querySelector('h3')?.textContent.trim()||'';
      const txt=row.querySelector('[aria-pressed=true]')?.textContent.replace(/[^\d.]/g,'');
      const value=txt?Number(txt):source?.[idx];
      return [label,value];
    }).filter(([label,v])=>label && typeof v==='number' && Number.isFinite(v) && v>=0 && v<=100);
    draw(summary,values,()=>{
      if(!values.length)return [];
      const band=node('div','rw-weight-band');band.setAttribute('aria-hidden','true');
      const labels=node('ul','rw-weight-legend');
      values.forEach(([label,v],i)=>{
        const segment=node('i');segment.style.flexGrow=String(v);segment.style.background=tone[i%tone.length];
        if(v>0)band.append(segment);
        const li=node('li');const dot=node('i');dot.style.background=tone[i%tone.length];
        li.append(dot,node('span','',label),node('b','',v+'%'));labels.append(li);
      });
      return [band,labels];
    });
  }
  function viewMenu(panel,feedback,market,live) {
    const choices=[['candidates',tr('候選商品','Candidates')]];
    if(feedback)choices.push(['feedback',tr('買家反饋','Buyer feedback')]);
    if(market)choices.push(['market',tr('市場依據','Market evidence')]);
    if(live)choices.push(['sources',tr('關鍵詞研究','Keyword research')]);
    if(!choices.some(([key])=>key===view))view='candidates';
    const group=component(app,'.rw-views',()=>{
      const g=node('nav','rw-views');g.dataset.noI18n='';panel.after(g);return g;
    });
    group.setAttribute('aria-label',tr('研究結果','Research results'));
    draw(group,choices,()=>choices.map(([key,label])=>{
      const b=button(key,null,'rwView');b.append(icon(key),node('span','',label));return b;
    }));
    for(const b of group.children) press(b,b.dataset.rwView===view);
    app.dataset.rwView=view;
  }
  function decorateCards() {
    for(const grid of app.querySelectorAll('.productGrid')){
      const candidates=[...grid.children].filter(c=>c.matches('.product:not([data-category-product]),[data-recommended-asin]') && !c.hidden);
      candidates.forEach((card,i)=>{
        const isBackend=card.hasAttribute('data-recommended-asin');
        const rank=isBackend?card.dataset.recommendationRank:String(i+1);
        const badge=component(card,'.rw-rank',()=>{
          const e=node('span','rw-rank');e.dataset.noI18n='';card.prepend(e);return e;
        });
        setText(badge,'#'+rank);
        if(isBackend){
          const h=card.querySelector('h3');
          if(h)setText(h,h.textContent.replace(new RegExp('^'+String(rank).replace(/[^\d]/g,'')+'[.]\\s*'),''));
        }
        const score=card.querySelector('.score');
        if(score){
          const v=Number(score.textContent.trim());
          if(Number.isFinite(v))score.style.setProperty('--rw-score',Math.min(100,Math.max(0,v))+'%');
          score.title=tr('綜合評分','Weighted score')+' '+score.textContent;
        }
      });
    }
  }
  function feedbackView(section) {
    const items=[...section.querySelectorAll(':scope > .item')].filter(i=>i.querySelector('details blockquote'));
    if(!items.length)return;
    const rows=items.map(item=>[item.querySelector('h3')?.childNodes[0]?.textContent.trim()||'',item.querySelectorAll('blockquote').length]);
    const nav=component(section,'.rw-topics',()=>{
      const div=node('div','rw-topics');div.dataset.noI18n='';div.setAttribute('role','group');items[0].before(div);return div;
    });
    nav.setAttribute('aria-label',tr('反饋主題','Feedback topics'));
    const total=rows.reduce((n,x)=>n+x[1],0);
    draw(nav,rows,()=>rows.map(([label,count],i)=>{
      const b=button(String(i),null,'rwTopic');const track=node('i','rw-track'),fill=node('i');
      fill.style.width=(total?count/total*100:0)+'%';fill.style.background=tone[i%tone.length];track.append(fill);
      b.append(node('span','',label),node('strong','',count),track);return b;
    }));
    if(topic>=items.length)topic=0;
    items.forEach((item,i)=>{
      item.classList.add('rw-feedback-topic');item.classList.toggle('rw-displayed',topic===i);
      const excerpts=item.querySelector('details');if(view==='feedback' && i===topic && !excerpts.open)excerpts.open=true;
      press(nav.children[i],i===topic);
    });
  }
  function marketView(section) {
    const state=window.Integration.bridge?.a?.state?.();
    if(!state)return;
    const p=window.Integration.bridge.a.products?.().find(x=>x.id===state.id);
    const scores=state.imports?.[[state.market,state.platform,state.id].join('.')]?.signals ||
      p?.signals?.[state.market]?.[state.platform==='Amazon'?0:1];
    const evidence=section.querySelector('.item');
    if(!evidence || !Array.isArray(scores))return;
    const nativeRows=[...app.querySelectorAll('.selection-weights .weight-row')];
    const values=nativeRows.map((row,i)=>{
      const index=row.querySelector('[data-weight-value]')?.dataset.weightValue.split(':')[0]??i;
      return [row.querySelector('h3')?.textContent.trim()||'',scores[index]];
    }).filter(([n,v])=>n && typeof v==='number' && Number.isFinite(v) && v>=0 && v<=100);
    if(!values.length)return;
    const graph=component(evidence,'.rw-evidence-chart',()=>{
      const g=node('ul','rw-evidence-chart');g.dataset.noI18n='';(evidence.querySelector('h3')||evidence.firstElementChild).after(g);return g;
    });
    draw(graph,values,()=>values.map(([label,v],i)=>{
      const row=node('li'),track=node('i','rw-track'),fill=node('i');
      fill.style.width=v+'%';fill.style.background=tone[i%tone.length];track.append(fill);
      row.append(node('span','',label),track,node('b','',String(v)));return row;
    }));
    // Preserve the original evidence link and its text. Move the repeated numeric line off the visual canvas.
    const note=evidence.querySelector(':scope > .hint'),line=note?.querySelector('br');
    if(line && line.nextSibling?.nodeType===3){
      const repeated=node('span','rw-sr'),original=line.nextSibling;original.replaceWith(repeated);repeated.append(original);
    }
  }
  function merchant(form) {
    const inputs=[...form.querySelectorAll('input[required],textarea[required]')];
    if(!inputs.length)return;
    const product=window.Integration.current?.();
    const group=component(form,'.rw-fact-card',()=>{
      const g=node('div','rw-fact-card');g.dataset.noI18n='';form.prepend(g);return g;
    });
    const complete=inputs.filter(f=>f.value.trim() && (!f.validity || f.validity.valid)).length;
    draw(group,[product?.image,complete,inputs.length,tr('資料完整度','Required fields')],()=>{
      const image=product?.image?node('img'):icon('file');
      if(product?.image){image.src=product.image;image.alt='';}
      const value=node('div','rw-fact-value');const track=node('i','rw-track'),fill=node('i');
      fill.style.width=(complete/inputs.length*100)+'%';track.append(fill);
      value.append(node('span','',tr('資料完整度','Required fields')),node('b','',complete+' / '+inputs.length),track);return [image,value];
    });
    for(const score of app.querySelectorAll('.facts-score strong')){
      const v=Number(score.textContent);
      if(Number.isFinite(v))score.parentElement.style.setProperty('--rw-score',Math.min(100,Math.max(0,v))+'%');
    }
  }
  let policyView='eligible', detailView='score';
  function staticSnapshot(panel) {
    const region=panel.querySelector('[data-static-demo]');
    if(!region)return;
    const title=panel.closest('[data-selection-recommendations]')?.querySelector('h2');
    if(title){
      const source=component(title,'.rw-source',()=>{
        const el=node('span','rw-source');el.dataset.noI18n='';title.append(el);return el;
      });
      setText(source,tr('公開演示 · 模擬評分','Public demo · Simulated scores'));
    }
    const screening=region.querySelector('.static-screening');
    const cards=[...region.querySelectorAll('[data-static-search]')];
    if(screening){
      const held=screening.querySelectorAll(':scope > details > ul > li').length;
      const kept=cards.length;
      if(!held)policyView='eligible';
      const group=component(screening,'.rw-screen-counts',()=>{
        const g=node('div','rw-screen-counts');g.dataset.noI18n='';screening.querySelector('p').after(g);return g;
      });
      draw(group,[kept,held,tr('候選商品','Eligible products'),tr('暫緩商品','On hold')],()=>{
        const total=kept+held;
        return [['eligible',tr('候選商品','Eligible products'),kept],['held',tr('暫緩商品','On hold'),held]].map(([key,label,count])=>{
          const b=button(key,null,'rwPolicy'); b.disabled=key==='held' && !count;
          const bar=node('i','rw-track'),fill=node('i');fill.style.width=(total?count/total*100:0)+'%';bar.append(fill);
          b.append(node('span','',label),node('strong','',count),bar);return b;
        });
      });
      for(const b of group.children)press(b,policyView===b.dataset.rwPolicy);
      region.dataset.rwPolicy=policyView;
      const policy=screening.querySelector('details');
      if(policyView==='held' && policy && !policy.open)policy.open=true;
    }
    for(const card of cards) {
      const score=card.querySelector('[data-static-score]');
      if(!score?.dataset.scoreValue)continue;
      const {rank:position,scoreLabel,scoreValue}=score.dataset;
      const rank=component(card,'.rw-rank',()=>{const g=node('span','rw-rank');g.dataset.noI18n='';card.prepend(g);return g;});
      setText(rank,'#'+position);
      const ring=component(card,'.rw-static-score',()=>{
        const g=node('div','rw-static-score');g.dataset.noI18n='';score.after(g);return g;
      });
      draw(ring,[scoreLabel,scoreValue],()=>{
        const value=node('b','',scoreValue),unit=node('span','',scoreLabel);
        const track=node('i','rw-track'),fill=node('i');
        fill.style.width=Math.max(0,Math.min(100,Number(scoreValue)))+'%';
        track.setAttribute('aria-hidden','true');track.append(fill);
        return [unit,track,value];
      });
      score.classList.add('rw-sr');
    }
    const detail=region.querySelector('[data-static-evidence]:not([hidden]) > section');
    if(!detail)return;
    const blocks=[
      ['score',tr('評分','Scores'),detail.querySelector(':scope > details:has(.static-facts)')],
      ['reviews',tr('買家反饋','Buyer feedback'),detail.querySelector('.static-evidence-reviews')],
      ['community',tr('改進建議','Improvements'),detail.querySelector('.static-evidence-community')],
      ['policy',tr('政策核查','Policy checks'),detail.querySelector('.static-evidence-policy')]
    ].filter(([, ,el])=>el);
    if(!blocks.length)return;
    if(!blocks.some(([key])=>key===detailView))detailView=blocks[0][0];
    const tabs=component(detail,'.rw-evidence-tabs',()=>{
      const nav=node('div','rw-evidence-tabs');nav.dataset.noI18n='';nav.setAttribute('role','group');
      detail.querySelector('.static-actions').after(nav);return nav;
    });
    tabs.setAttribute('aria-label',tr('選品依據','Product evidence'));
    const labels=blocks.map(([key,label,el])=>[key,label,el.querySelectorAll('li').length]);
    draw(tabs,labels,()=>labels.map(([key,label,count])=>{
      const b=button(key,null,'rwEvidence');b.append(node('span','',label));if(count)b.append(node('b','',count));return b;
    }));
    for(const [i,[key,,el]] of blocks.entries()){
      el.classList.toggle('rw-inactive',detailView!==key);
      if(el.tagName==='DETAILS'){
        const summary=el.querySelector('summary');
        if(summary){
          const title=component(el,'.rw-detail-title',()=>{const h=node('h3','rw-detail-title');summary.after(h);return h;});
          setText(title,summary.textContent.trim());summary.classList.add('rw-native-summary');
        }
        if(detailView===key && !el.open)el.open=true;
      }
      press(tabs.children[i],detailView===key);
    }
  }
  function render() {
    const panel=app.querySelector('.selection-filters');
    const grid=app.querySelector('.grid.spaced');
    const feedback=grid?.querySelector(':scope > .panel:not(.hero)');
    const market=grid?.querySelector(':scope > .panel.hero');
    const live=app.querySelector('[data-native-keyword-research]');
    app.classList.add('rw-app');
    if(panel){
      filterTiles(panel);viewMenu(panel,feedback,market,live);decorateCards();
      const results=app.querySelector('[data-recommendation-content]');if(results)staticSnapshot(results);
      if(feedback)feedbackView(feedback);
      if(market)marketView(market);
    }else{
      // The trial renderer reuses #app for product details. A previous
      // candidates tab must not hide the detail page's keyword research.
      delete app.dataset.rwView;
      const form=app.querySelector('#sharedFacts');
      if(form){
        // The keyword tool can arrive before or after the product. Give it the
        // same reading and tab order after the form on either render path.
        const heading=app.querySelector(':scope > .head');
        if(heading && heading!==app.firstElementChild)app.prepend(heading);
        if(live?.nextElementSibling && !live.contains(app.getRootNode().activeElement))app.append(live);
        merchant(form);
      }
    }
  }
  // The static engine scrolls using the height of its sticky filter. Here the compact filter can
  // scroll away. Settle the original focus target against the real, currently visible viewport.
  function revealAfterPaint(getTarget) {
    requestAnimationFrame(()=>{
      if(window.Integration?.route!=='research')return;
      const el=getTarget(),scroller=document.getElementById('content');
      if(!el?.isConnected || !scroller || typeof scroller.scrollBy!=='function')return;
      const bounds=scroller.getBoundingClientRect();
      if(bounds.height<=0)return;
      const header=document.querySelector('.site-header');
      let visibleTop=Math.max(0,bounds.top,header?.getBoundingClientRect().bottom||0);
      for(const id of ['subnav','ops-panel']){
        const bar=document.getElementById(id);
        if(!bar || window.getComputedStyle(bar).position!=='sticky')continue;
        const r=bar.getBoundingClientRect();
        if(r.top<=visibleTop+2 && r.bottom>visibleTop)visibleTop=r.bottom;
      }
      visibleTop+=10;
      const rect=el.getBoundingClientRect(),visibleBottom=Math.min(window.innerHeight,bounds.bottom);
      if(rect.top<visibleTop || rect.top>=visibleBottom-40)scroller.scrollBy({top:rect.top-visibleTop,behavior:'instant'});
    });
  }
  // Animate only the newly requested section. Typing, scoring and observer renders stay still.
  function revealSection(el) {
    if(!el?.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    el.animate([{opacity:.4,transform:'translateY(5px)'},{opacity:1,transform:'none'}],
      {duration:190,easing:'cubic-bezier(.2,.75,.25,1)'});
  }
  function clicked(event) {
    const target=event.target.closest?.('button');if(!target || window.Integration?.route!=='research')return;
    if(target.dataset.rwChoose){
      if(field===target.dataset.rwChoose)return;
      field=target.dataset.rwChoose;render();
      revealSection(app.querySelector('.rw-field-active'));
    }
    else if(target.dataset.rwView){view=target.dataset.rwView;render();}
    else if(target.hasAttribute('data-rw-topic')){topic=Number(target.dataset.rwTopic);render();}
    else if(target.dataset.rwPolicy){policyView=target.dataset.rwPolicy;render();}
    else if(target.dataset.showImprovement){
      detailView='community';
      render();
      const id=target.dataset.showImprovement;
      const item=app.querySelector('[data-static-evidence] li[data-feedback-id="'+CSS.escape(id)+'"]');
      item?.focus({preventScroll:true});
      revealAfterPaint(()=>item);
    }
    else if(target.dataset.rwEvidence && target.dataset.rwEvidence!==detailView){
      detailView=target.dataset.rwEvidence;render();
      revealSection(app.querySelector('[data-static-evidence] :is(details,.static-evidence-policy):not(.rw-inactive)'));
    }
    else if(target.hasAttribute('data-static-view')){
      detailView='score';schedule();revealAfterPaint(()=>app?.querySelector('[data-static-evidence]:not([hidden])>section'));
    }
    else if(target.hasAttribute('data-static-close')){
      const key=target.closest('[data-static-evidence]')?.querySelector('[data-static-confirm]')?.dataset.staticConfirm;
      if(key && /^\d+$/.test(key))revealAfterPaint(()=>app?.querySelector('[data-static-view="'+key+'"]'));
    }
    else if(target.hasAttribute('data-prod')){view='feedback';topic=0;schedule();}
    else if(target.dataset.categoryAction==='revise'){if(app.querySelector('.rw-views')){view='candidates';render();}}
    else if(target.dataset.categoryAction==='back'){view='candidates';topic=0;}
  }
  function input(event) {
    if(event.target.closest?.('#sharedFacts'))merchant(event.target.closest('#sharedFacts'));
    if(event.target.id==='research-category-search' && view!=='candidates'){
      view='candidates';render();
    }
  }
  // The shell owns the sticky toolbar and the scroll container. Measure on
  // resize only, so showing a shortlist or switching language keeps both rails aligned.
  let sizing;
  function sizeWorkspace() {
    if(!app?.isConnected)return;
    const scroll=document.getElementById('content'), host=app.getRootNode().host;
    if(!scroll || !host)return;
    const viewport=scroll.getBoundingClientRect();
    const start=host.getBoundingClientRect().top+scroll.scrollTop;
    const sticky=document.getElementById('ops-panel');
    const header=document.querySelector('.site-header');
    const pin=sticky && getComputedStyle(sticky).position==='sticky' ? start : header?.getBoundingClientRect().bottom;
    app.style.setProperty('--rw-available',Math.max(0,viewport.bottom-start)+'px');
    app.style.setProperty('--rw-pinned',Math.max(0,(pin||0)-viewport.top)+'px');
  }
  function mount() {
    const integration=window.Integration;
    if(!integration?.roots)return;
    const root=integration.roots['trial-host'];
    const active=integration.route==='research';
    root?.host.toggleAttribute('data-rw-research',active);
    const next=active?root?.getElementById('app'):null;
    if(app!==next){
      sizing?.disconnect();
      observer?.disconnect();app?.removeEventListener('click',clicked,true);app?.removeEventListener('input',input);
      app=next;
      if(next){
        addStyle(root);addStyle(document.head);app.addEventListener('click',clicked,true);app.addEventListener('input',input);
        if(window.ResizeObserver) {
          sizing=new ResizeObserver(sizeWorkspace);
          for(const el of document.querySelectorAll('#content,#subnav,#ops-panel,.site-header'))sizing.observe(el);
        }
        observer=new MutationObserver(schedule);
        observer.observe(app,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['hidden','aria-pressed']});
      }
    }
    if(next)schedule();
  }
  for(const e of ['integration-route-change','ui-language-change','flow-basic-ready','DOMContentLoaded'])document.addEventListener(e,mount);
  mount();
})();
