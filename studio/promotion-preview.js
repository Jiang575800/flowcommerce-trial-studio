/* Read-only preview for the single-product promotion tree. The archived material is
   indexed by the catalogue ID; opening this view never calls a generator or editor. */
window.FCPromotionPreview = (() => {
  'use strict';
  const methods = {
    TikTok: {video: ['视频', 'Video'], images: ['图文', 'Image cards'], incubation: ['账号运营', 'Account schedule'],
      partners: ['达人方案', 'Creator plan'], traffic: ['广告方案', 'Ad plan']},
    Amazon: {...(window.FCVideoLab?{video:['视频','Video']}:{}),detail: ['A+ 图文', 'A+ content'], ads: ['广告方案', 'Ad plan']}
  };
  const platforms = {TikTok: 'TikTok Shop', Amazon: 'Amazon'};
  const t = (zh, en) => window.UII18n?.locale === 'en' ? en
    : window.UII18n?.locale === 'zh-Hant' ? window.UII18n.toT(zh) : zh;
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  function button(text) {
    const b = el('button', '', text); b.type = 'button'; return b;
  }
  function selected(root) {
    const checked = new Set(Array.from(root.querySelectorAll('.rollout-map [data-tree-module]:checked'), v => v.dataset.treeModule));
    return Object.entries(methods).flatMap(([p, items]) => Object.keys(items).map(m => p + ':' + m).filter(key => checked.has(key)));
  }
  function example(product) {
    const item = product && window.FCPromotionExamples?.[product.id];
    return item && item.n === product.n && item.original === product.original ? item : null;
  }
  function readError() {
    return el('p', 'fc-result-note', t('未能读取这份本地成品。', 'This local file could not be opened.'));
  }
  let gallery;
  const media = () => gallery ??= window.FCPromotionGallery({el, button, t, readError});
  function film(panel, data, name) {
    const box = el('div', 'fc-result-film');
    const v = el('video');
    v.setAttribute('aria-label', name + ' · TikTok Shop');
    v.controls = true; v.playsInline = true; v.preload = window.FCStaticDemo ? 'none' : 'metadata';
    v.poster = data.poster; v.src = data.src;
    v.addEventListener('error', () => v.replaceWith(readError()), {once:true});
    box.append(v); panel.append(box);
  }
  function plan(panel, record, method) {
    const doc = el('article', 'fc-result-plan');
    doc.append(el('p','fc-result-note',t('示例原方案 · 达人和预算为演示数据', 'Archived example · illustrative creators and budgets')));
    if (record.audience) {
      const aud = el('p','fc-result-audience');
      aud.append(el('strong','',t('目标买家', 'Audience')), document.createTextNode(record.audience)); doc.append(aud);
    }
    for (const part of record[method].split(/\n\s*\n/)) {
      const text = part.trim();
      if (!text) continue;
      if (/^https:\/\/[^\s]+$/.test(text)) {
        const a = el('a','fc-result-source',t('平台参考说明 ↗', 'Platform reference ↗'));
        a.href=text; a.target='_blank'; a.rel='noopener noreferrer'; doc.append(a);
      } else if (text.startsWith('### ') || ['英文邀约','拍摄任务'].includes(text)) {
        doc.append(el('h4','',text.replace(/^### /,'')));
      } else doc.append(el('p','',text));
    }
    panel.append(doc);
  }
  let live;
  function release() {
    if (!live) return;
    const s = live; live=null;
    s.clearMedia?.(); s.observer.disconnect(); s.root.removeEventListener('change', queue, true);
    if(s.frame) cancelAnimationFrame(s.frame);
    s.host?.classList.remove('fc-show-results'); s.view?.remove();
  }
  function queue() {
    if (!live || live.frame) return;
    live.frame=requestAnimationFrame(() => {if(live){live.frame=0;sync()}});
  }
  function paintPanel(s) {
    s.clearMedia?.(); s.clearMedia=null;
    const [p,m] = s.active.split(':'), data = example(s.context().product);
    const currentButton = s.buttons.get(s.active);
    for (const [key, b] of s.buttons) { b.setAttribute('aria-selected', String(s.active===key)); b.tabIndex=s.active===key?0:-1; }
    s.panel.setAttribute('aria-labelledby',currentButton.id); s.panel.replaceChildren();
    if(m==='video' && window.FCVideoLab){
      const platform=p==='Amazon'?'amazon':'tiktok', product=s.context().product;
      const ctx=FCVideoIterationModel.sampleContext(product,platform,'promotion');
      if(!ctx.film&&p==='Amazon'&&!window.FCsampleData){
        const load=el('script');load.src='studio/data.js';
        load.onload=()=>{if(s.active===p+':video'&&window.FCsampleData)paintPanel(s)};
        document.head.append(load);
      }
      if(ctx.film || (p==='TikTok'&&data)){
        film(s.panel,ctx.film||data.film,product.name);
        const video=s.panel.querySelector('video');
        video.setAttribute('aria-label',product.name+' · '+platforms[p]);
        FCVideoIteration.preview(video,ctx);
      }
      const edit=button(t('查看分镜与视频版本','Edit storyboard and video versions'));
      edit.onclick=()=>window.FCTree.openVideo(s.root,platform);s.panel.append(edit);return;
    }
    if(m==='video' && window.FCVideoIteration){
      const product=s.context().product;
      if(data){
        film(s.panel,data.film,data.name);
        FCVideoIteration.preview(s.panel.querySelector('video'),FCVideoIterationModel.sampleContext(product,'tiktok','promotion'));
      }
      const edit=button(t('查看分镜与视频版本','Edit storyboard and video versions'));
      edit.onclick=()=>window.FCTree.openVideo(s.root,'tiktok');s.panel.append(edit);return;
    }
    if (!data) {
      s.panel.append(el('p','fc-result-empty',t('当前商品不在这 25 个示例中，暂无对应成品。','No saved results for this product in the 25 examples.'))); return;
    }
    const title = el('h4','fc-result-title',platforms[p]+' · '+t(...methods[p][m]));
    s.panel.append(title);
    if (m==='video') return film(s.panel,data.film,data.name);
    if (m==='images') return media().cards(s.panel,data,s);
    if (m==='detail') {s.clearMedia=media().aplus(s.panel,data);return;}
    plan(s.panel,data[p],m==='traffic'?'ads':m);
  }
  // Only an explicit first open may bring the heading into view. Loading media or changing tabs must never reposition the reader.
  function revealHeading(view) {
    const scroller=document.querySelector('#content');if(!scroller)return;
    const bounds=scroller.getBoundingClientRect();
    const top=Math.max(0,bounds.top,document.querySelector('.site-header')?.getBoundingClientRect().bottom||0)+8;
    const bottom=Math.min(innerHeight,bounds.bottom)-8;
    const heading=view.querySelector('.fc-result-head').getBoundingClientRect();
    if(heading.top<top || view.querySelector('.fc-result-tabs').getBoundingClientRect().bottom>bottom)
      scroller.scrollBy({top:heading.top-top,behavior:'instant'});
  }
  function activate(s, key, focus) {
    if (s.active !== key) { s.active=key; paintPanel(s); }
    if (focus) s.buttons.get(key)?.focus({preventScroll:true});
  }
  function draw(s, keys) {
    s.clearMedia?.(); s.view?.remove();
    const view=el('section','fc-promotion-results'); s.view=view;
    view.setAttribute('data-no-i18n',''); view.setAttribute('aria-labelledby','fc-results-heading');
    const head=el('div','fc-result-head'), title=el('h3','',t('成品预览','Result preview')); title.id='fc-results-heading';
    head.append(title);
    const product=s.context().product;
    if(product) head.append(el('span','fc-result-product',product.name));
    const nav=el('div','fc-result-tabs'); nav.setAttribute('role','tablist');
    nav.setAttribute('aria-label',t('所选推广方式','Selected promotion methods'));
    s.buttons=new Map();
    for (const [p,name] of Object.entries(platforms)) {
      const subset=keys.filter(k=>k.startsWith(p+':')); if(!subset.length) continue;
      const group=el('div','fc-result-group'); group.setAttribute('role','presentation');
      const label=el('span','fc-result-group-name',name); label.setAttribute('aria-hidden','true'); group.append(label);
      for (const key of subset) {
        const m=key.split(':')[1], b=button(t(...methods[p][m]));
        b.id='fc-preview-'+p+'-'+m; b.setAttribute('role','tab'); b.setAttribute('aria-controls','fc-result-panel');
        b.setAttribute('aria-label',name+' · '+b.textContent); b.onclick=()=>activate(s,key,false);
        b.onkeydown=e=>{
          const i=keys.indexOf(key),delta=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0;
          const dest=delta?keys[(i+delta+keys.length)%keys.length]:e.key==='Home'?keys[0]:e.key==='End'?keys.at(-1):null;
          if(dest){e.preventDefault();activate(s,dest,true)}
        };
        s.buttons.set(key,b); group.append(b);
      }
      nav.append(group);
    }
    s.panel=el('section','fc-result-panel'); s.panel.id='fc-result-panel';
    s.panel.setAttribute('role','tabpanel'); s.panel.tabIndex=0;
    view.append(head,nav,s.panel); s.host.querySelector('.rollout-summary-heading').after(view);
    if(!keys.includes(s.active)) s.active=keys[0];
    paintPanel(s);
  }
  function sync() {
    const s=live; if(!s) return;
    const context=s.context();
    const host=s.root.querySelector('.rollout-summary');
    if(!context.active || context.key!==s.key || !host) {release();return;}
    const keys=s.videoPlatform?[s.videoPlatform+':video']:selected(s.root); if(!keys.length){release();return;}
    const sig=JSON.stringify([keys,window.UII18n?.locale,context.product?.id]);
    if(s.host!==host){
      s.clearMedia?.();
      s.host?.classList.remove('fc-show-results'); s.host=host;
      if(s.view && s.sig===sig) host.querySelector('.rollout-summary-heading').after(s.view);
    }
    // Other platforms still use the native summary and its official platform links.
    host.classList.toggle('fc-show-results', !s.root.querySelector('.rollout-map [data-native-method]:checked'));
    if(s.sig!==sig || !s.view?.isConnected) {s.sig=sig;draw(s,keys);}
  }
  function open(root,context,{reveal=true,videoPlatform}={}) {
    if(!context().active) return;
    if(live && (live.root!==root || live.key!==context().key)) release();
    if(!root.querySelector('link[data-fc-preview-style]')){
      const link=el('link'); link.rel='stylesheet'; link.href='studio/promotion-preview.css';
      link.setAttribute('data-fc-preview-style',''); root.append(link);
    }
    const firstOpen=!live?.view?.isConnected;
    if(!live){
      live={root, context, key:context().key, active:null, slide:0, observer:new MutationObserver(queue)};
      root.addEventListener('change',queue,true); live.observer.observe(root,{childList:true,subtree:true});
    }
    live.videoPlatform=videoPlatform;
    sync();
    if(live && firstOpen && reveal){
      live.buttons.get(live.active)?.focus({preventScroll:true});
      revealHeading(live.view);
    }
  }
  document.addEventListener('integration-route-change',()=>{if(live && !live.context().active) release();else queue()});
  document.addEventListener('ui-language-change',queue);
  return {open};
})();
