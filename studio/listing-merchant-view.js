// Present the merchant editor's existing inputs and actions; persistence stays with FlowListing.
(() => {
  'use strict';
  const sheet = document.createElement('link');
  sheet.rel = 'stylesheet';
  sheet.href = new URL('listing-merchant-view.css',document.currentScript.src).href;
  document.head.append(sheet);
  const text = (cn,en) => window.UII18n?.locale === 'en' ? en : window.UII18n?.locale === 'zh-Hant' ? window.UII18n.toT(cn) : cn;
  const symbols = {
    compare:'M4 20V10h4v10zm6 0V4h4v16zm6 0V8h4v12z',
    facts:'M4 7l8-4 8 4-8 4zM4 7v10l8 4 8-4V7M12 11v10', copy:'M5 5h14M5 10h14M5 15h10M5 20h7',
    images:'M3 4h18v16H3zM4 16l5-5 4 4 3-3 4 4M15.5 8h.1', details:'M3 4h18v16H3zM3 10h18M10 10v10',
    video:'M3 5h18v14H3zM10 8l5 4-5 4z', promotion:'M4 10l15-6v15L4 14zm3 5 2 5 3-1-2-4',
    report:'M4 4v16h16M8 16v-5m5 5V6m5 10v-8', receipt:'M5 3h14v18l-3-2-4 2-4-2-3 2zM8 8h8m-8 5 2 2 5-5',
    price:'M3 4h8l10 10-8 8L3 12zM7 8h.1', folder:'M3 6h7l2 3h9v10H3z', check:'m4 12 5 5L20 6'
  };
  const labels = {
    facts:['商品资料','Product facts'],copy:['文案','Copy'],images:['图片','Images'],details:['详情图文','Rich content'],
    video:['视频','Video'],promotion:['推广','Promotion'],report:['业绩','Performance'],receipt:['发布记录','Publication record']
  };
  const factGroups = {
    basics:['brand','material','size','identifier'], identity:['model','modelNumber','idType','manufacturer'],
    specifications:['color','style','weight','capacity','brief'], supply:['condition','fulfillment','pack']
  };
  const groupNames = {basics:['基础资料','Essentials'],identity:['识别信息','Identity'],specifications:['外观与规格','Specifications'],supply:['包装与配送','Fulfilment']};
  const chosenGroup = new Map();
  let observed;
  const create = (tag,css,value) => {
    const node=document.createElement(tag);
    if(css)node.className=css;
    if(value !== undefined)node.textContent=value;
    return node;
  };
  function icon(key){
    const s=document.createElementNS('http://www.w3.org/2000/svg','svg');
    const p=document.createElementNS(s.namespaceURI,'path');
    Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.6','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}).forEach(([k,v])=>s.setAttribute(k,v));
    p.setAttribute('d',symbols[key]||symbols.facts);s.append(p);return s;
  }
  const isMerchant = p => !!p && !(p.demo && (window.FCproducts||[]).some(s => s.id===p.flowId || p.id==='flow:'+s.id || p.source==='flow' && s.id===p.sourceId));
  function imageFor(ref){
    if(!ref)return '';
    const asset=window.Operations?.data().assets.find(a=>a.productId===window.Integration.current()?.id && a.id===ref.assetId);
    const src=asset?.versions.find(v=>v.version===ref.version)?.output;
    return typeof src==='string' && /^data:image\/(png|jpeg|webp);base64,/i.test(src)?src:'';
  }
  function card(glyph,label,value){
    const card=create('div','lm-readout');card.append(icon(glyph),create('span','',label),create('strong','',String(value)));return card;
  }
  function shortNote(node,cn,en){
    if(node)node.textContent=text(cn,en);
  }
  function shortButton(root,action,cn,en){
    const button=root.querySelector('button[data-listing="'+action+'"]');
    if(button)button.textContent=text(cn,en);
  }
  function heading(root,key,cn,en){
    const h=create('h3','lm-heading');h.append(icon(key),document.createTextNode(text(cn,en)));root.prepend(h);
  }
  function tabFacts(body,scope){
    const grid=body.querySelector(':scope > .listing-grid');
    if(!grid)return;
    const all=Array.from(body.querySelectorAll('fieldset')).filter(f=>f.querySelector('input[name^="fact:"]'));
    const groups=Object.fromEntries(Object.entries(factGroups).map(([key,fields])=>[key,all.filter(f=>fields.includes(f.querySelector('input[name^="fact:"]').name.slice(5)))]));
    const extra=all.filter(f=>!Object.values(groups).flat().includes(f));groups.specifications.push(...extra);
    const legacy=grid.nextElementSibling;
    grid.append(...all);
    if(legacy?.matches('details') && !legacy.querySelector('input,select,textarea,button,pre'))legacy.remove();
    const buttons=create('div','lm-group-picker');buttons.setAttribute('role','group');buttons.setAttribute('aria-label',text('资料分组','Fact groups'));
    const key=JSON.stringify([scope.productId,scope.variantId,scope.platform]);
    function choose(value){
      chosenGroup.set(key,value);
      for(const [category,records] of Object.entries(groups)){
        const b=buttons.querySelector('[data-lm-group="'+category+'"]');
        if(b)b.setAttribute('aria-pressed',String(value===category));
        for(const row of records)row.hidden=category!==value;
      }
    }
    for(const [key,fields] of Object.entries(groups)){
      if(!fields.length)continue;
      const b=create('button');b.type='button';b.dataset.lmGroup=key;
      const name=text(...groupNames[key]);b.append(document.createTextNode(name));
      const count=create('small');b.append(count);
      const update=()=>{count.textContent=fields.filter(f=>f.querySelector('input[name^="fact:"]').value.trim()).length+'/'+fields.length;};
      for(const f of fields){
        const input=f.querySelector('input[name^="fact:"]'),status=f.querySelector('select'),source=f.querySelector('input[name^="fact-source:"]'),name=f.querySelector('legend')?.textContent;
        if(name){input.setAttribute('aria-label',name);status?.setAttribute('aria-label',name+' · '+text('核实状态','Verification'));source?.setAttribute('aria-label',name+' · '+text('资料来源','Source'));}
        f.addEventListener('input',update);
      }
      update();b.addEventListener('click',()=>choose(key));buttons.append(b);
    }
    grid.classList.add('lm-fact-grid');grid.before(buttons);choose(chosenGroup.get(key)||'basics');
    shortNote(body.querySelector(':scope>.listing-note'),'核实资料时填写来源。','Add a source when verifying a fact.');
    const shared=body.querySelector('details pre');
    if(shared){
      const p=window.Integration.current();
      const dl=create('dl','lm-keyvalues');
      const add=(k,v)=>{if(v == null || v === '')return;const row=create('div');row.append(create('dt','',k),create('dd','',String(v)));dl.append(row);};
      add('SKU',p.sku);add('ID',p.id);add(text('店铺','Store'),p.store);if(p.price!=null)add(text('目录价格','Catalog price'),[p.price,p.currency].filter(v=>v!=null).join(' '));
      for(const [k,v] of Object.entries(p.facts||{}))if(typeof v==='string'||typeof v==='number')add(k,v);else if(v && typeof v.value==='string')add(v.label||k,v.value);
      shared.before(dl);const raw=create('details','lm-raw');raw.append(create('summary','',text('原始记录','Raw record')));shared.replaceWith(raw);raw.append(shared);
    }
    const platform=body.querySelector('[name="template-id"]')?.closest('.listing-grid');
    if(platform)heading(platform,'folder','平台属性','Platform attributes');
    const price=body.querySelector('[name="override-price"]')?.closest('.listing-grid');
    if(price)heading(price,'price','价格与可售数量','Price and allocation');
  }

  function copyView(body,d){
    shortNote(body.querySelector(':scope>.listing-note'),'草稿使用已核实资料。锁定的字段在重新生成时保留。','Drafts use verified facts. Locked fields are kept when regenerating.');
    const form=create('div','lm-copy-editor'),canvas=create('article','lm-copy-proof'),layout=create('div','lm-copy-layout');
    while(body.firstChild)form.append(body.firstChild);
    layout.append(form,canvas);body.append(layout);
    const tt=d.platform==='tiktok', view=window.FCListingCopyView;
    const rules=window.FCListingCopy.rules(d.platform,d.template?.id);
    const hasCopy=()=>Array.from(form.querySelectorAll('textarea[name^="copy:"],textarea[name^="bullet:"]')).some(field=>field.value.trim());
    function meter(name,key) {
      const input=form.querySelector('[name="copy:'+name+'"]');
      if(!input || d.market!=='US')return;
      const status=create('output','lm-copy-count');
      input.after(status);
      const count=()=>{
        const result=view.counter(key,input.value,rules);
        status.textContent=result.message;
        status.dataset.state=result.state;
        input.setAttribute('aria-invalid',String(result.state==='invalid'));
      };
      input.addEventListener('input',count);count();
    }
    meter('title','title');
    if(tt)meter('description','desc');else meter('highlight','highlight');
    for(const button of form.querySelectorAll('[data-listing="local-copy"],[data-listing="remote"][data-kind="copy"]')){
      button.addEventListener('click',event=>{
        if(hasCopy()&&!window.confirm(text('更新文案将替换未锁定的内容，是否继续？','Replace the unlocked copy fields?'))){
          event.preventDefault();event.stopPropagation();
        }
      });
    }
    const local=form.querySelector('[data-listing="local-copy"]');
    function actionLabel(){
      if(local)local.textContent=hasCopy()?text('更新商品文案','Update listing copy'):text('生成商品文案','Generate listing copy');
    }
    form.addEventListener('input',actionLabel);actionLabel();
    const src=d.images.map(imageFor).find(Boolean);
    if(src){const photo=create('img','lm-proof-photo');photo.src=src;photo.alt='';canvas.append(photo);}
    const shop=create('small','lm-cap',d.platform==='amazon'?'Amazon':'TikTok Shop');
    const h=create('h3'),lead=create('p','lm-highlight'),list=create('ul'),summary=create('p','lm-description');
    canvas.append(shop,h,lead,list,summary);
    const value=name=>form.querySelector('[name="'+name+'"]')?.value.trim()||'';
    function update(){
      h.textContent=value('copy:title')||window.Integration.current()?.name||'';
      lead.textContent=tt?'':value('copy:highlight');summary.textContent=value('copy:description');
      list.replaceChildren(...Array.from(form.querySelectorAll('textarea[name^="bullet:"]')).map(n=>n.value.trim()).filter(Boolean).map(t=>create('li','',t)));
    }
    form.addEventListener('input',update);update();
  }
  function imagesView(body,d){
    shortNote(body.querySelector(':scope>.listing-note'),'选择要用于商品页的图片，并核对授权。','Select product-page images and verify usage rights.');
    const upload=body.querySelector('[data-listing-upload]')?.closest('label');
    if(upload){upload.classList.add('lm-upload');upload.prepend(icon('images'));}
    const thumbs=body.querySelector('.listing-thumbs');
    if(thumbs && !thumbs.querySelector('.listing-thumb'))thumbs.hidden=true;
    for(const [i,row] of Array.from(body.querySelectorAll('.listing-order')).entries()){
      const src=imageFor(d.images[i]);if(src){const img=create('img','lm-order-photo');img.src=src;img.alt='';row.prepend(img);}
    }
    if(!d.images.length){const emptyHeader=body.querySelector('h4');if(emptyHeader)emptyHeader.hidden=true;}
  }
  function modulesView(body,d){
    const moduleName=d.platform==='amazon'?'Amazon A+':text('商品详情','Product details');
    shortNote(body.querySelector(':scope>.listing-note'), moduleName+' · 发布前需平台审核。',moduleName+' · Subject to platform review.');
    const blocks=Array.from(body.querySelectorAll(':scope>fieldset'));
    for(const [index,fieldset] of blocks.entries()){
      const module=d.modules[index];
      if(!module)continue;
      const src=imageFor(module.image);
      if(src){const img=create('img','lm-module-photo');img.src=src;img.alt='';fieldset.prepend(img);}
      const legend=fieldset.querySelector('legend');
      if(legend)legend.textContent=text('图文模块','Content block')+' '+(index+1);
    }
    if(!blocks.length){
      const action=body.querySelector('[data-listing="add-module"]');if(action){action.classList.add('lm-create');action.prepend(icon('details'));}
    }
  }
  function videoView(body,d){
    shortNote(body.querySelector(':scope>.listing-note'),'修改分镜或字幕后，可上传对应的新成片。','After editing the storyboard or captions, upload the updated film.');
    const story=body.querySelector('[name="story"]');if(!story)return;
    const board=create('ol','lm-storyboard');story.closest('label').after(board);
    function update(){
      board.replaceChildren();
      const shots=story.value.split(/\r?\n/u).map(s=>s.trim()).filter(Boolean);
      for(const [i,shot] of shots.entries()){
        const item=create('li');item.append(create('span','',String(i+1).padStart(2,'0')),create('p','',shot));board.append(item);
      }
      board.hidden=!shots.length;
    }
    story.addEventListener('input',update);update();
    const file=body.querySelector('[data-listing-film]')?.closest('label');
    if(file){file.classList.add('lm-upload');file.prepend(icon('video'));}
    if(!d.film){const tail=body.lastElementChild;if(tail?.matches('.listing-note'))tail.hidden=true;}
  }
  function promotionView(body,d){
    shortNote(body.querySelector(':scope>.listing-note'),'合作交付与账号排期分别记录。','Track creator deliverables and account schedules separately.');
    const raw=body.querySelector('details pre');
    if(raw){
      const model=window.Integration.bridge.a;
      const creators=new Map((model.businessInputs?.()?.creators||[]).map(c=>[c.id,c.name]));
      const deliveries=Object.entries(model.listingCollaborations?.()||{}).flatMap(([id,record])=>
        (record.listingDeliverables||[]).filter(row=>row.productId===d.productId).map(row=>({id,row})));
      const history=create('div','lm-deliveries');
      for(const {id,row} of deliveries){
        const item=create('article');item.append(create('strong','',creators.get(id)||id));
        const status={planned:text('待交付','Planned'),received:text('已交付','Received'),review:text('待复核','Review')};
        item.append(create('span','',status[row.status]||row.status||'—'));
        if(row.at)item.append(create('time','',String(row.at).slice(0,10)));
        if(/^https:\/\//iu.test(row.link||'')){const link=create('a','',text('查看作品','View deliverable'));link.href=row.link;link.target='_blank';link.rel='noopener noreferrer';item.append(link);}
        history.append(item);
      }
      if(!deliveries.length)history.append(create('p','',text('暂无交付记录','No recorded deliverables')));
      raw.replaceWith(history);
    }
    const forms=Array.from(body.querySelectorAll('form[data-listing-form]'));
    const tabs=create('div','lm-group-picker');
    const items=[['creator','达人交付','Creator deliverables'],['schedule','账号排期','Account schedule']];
    const controls=[];
    for(const [id,cn,en] of items){
      const form=forms.find(f=>f.dataset.listingForm===id);if(!form)continue;
      const button=create('button','',text(cn,en));button.type='button';tabs.append(button);
      controls.push([button,form]);form.querySelector('h4')?.remove();
      button.addEventListener('click',()=>{for(const [b,f] of controls){b.setAttribute('aria-pressed',String(b===button));f.hidden=b!==button;}});
    }
    if(controls.length){forms[0].before(tabs);controls.forEach(([b,f],i)=>{b.setAttribute('aria-pressed',String(i===0));f.hidden=i!==0;});}
  }
  function reportView(body,d){
    const db=window.Integration.db();
    const platform=d.platform==='amazon'?'amazon':'tiktok';
    const rows=(db.reports||[]).filter(r=>r.productId===d.productId && String(r.platform||'').toLowerCase().replace(' shop','')===platform && r.market===d.market && (r.mode==='demo'||!!r.demo)===!!window.Integration.current().demo);
    const count=create('div','lm-readouts');
    const last=rows.reduce((result,r)=>String(r.end||'')>result?String(r.end):result,'');
    count.append(card('report',text('报表记录','Report records'),rows.length),card('receipt',text('最近报告期末','Latest period end'),last||'—'));
    const notes=body.querySelectorAll(':scope>.listing-note');
    if(notes.length)shortNote(notes[0],'商家导入','Merchant imports');
    if(notes.length>1)shortNote(notes[1],'同一商品、平台、市场和期间应使用一致的统计口径。','Use matching product, platform, market and period definitions.');
    body.prepend(count);
    const file=body.querySelector('input[name=csv]')?.closest('label');
    if(file){file.classList.add('lm-upload');file.prepend(icon('report'));}
  }
  function receiptView(body,d){
    shortNote(body.querySelector(':scope>.listing-note'),'在平台发布后，填写实际链接与时间。','After publishing on the platform, record the live link and publication time.');
    const summary=create('div','lm-readouts');
    summary.append(card('check',text('已确认版本','Confirmed version'),d.confirmedVersion?'v'+d.confirmedVersion:'—'),card('receipt',text('人工回执','Recorded receipts'),(d.receipts||[]).length));
    body.prepend(summary);
    if(!d.versions.length){const restore=body.querySelector('[data-listing="restore-listing"]');if(restore){restore.disabled=true;restore.title=text('确认首个版本后可恢复','Available after the first confirmation');}}
  }
  // FlowListing has its own product/variant/market drafts. Never use the sample catalogue here.
  let comparingProduct;
  function competitorTab(panel,body,editor) {
    const tabs=panel.querySelector('.listing-tabs');
    const entry=create('button');
    entry.type='button';
    entry.dataset.tab='competitors';
    entry.setAttribute('aria-pressed','false');
    entry.append(icon('compare'),create('span','',text('竞品分析','Competitors')));
    tabs.querySelector('[data-tab=facts]').after(entry);
    tabs.addEventListener('click',event=>{
      if(event.target.closest('[data-listing=tab]'))comparingProduct=null;
    });
    function show(){
      const scope={...editor.scope};
      const draft=editor.getDraft().competitors || {};
      comparingProduct=scope.productId;
      for(const button of tabs.querySelectorAll('button'))button.setAttribute('aria-pressed',String(button===entry));
      panel.querySelector('.listing-footer').hidden=true;
      body.querySelectorAll('video').forEach(v=>v.pause());
      const host=create('div','lm-competitors');
      const root=host.attachShadow({mode:'open'});
      const style=create('link');
      style.rel='stylesheet';
      style.href=new URL('listing-competitor-view.css',sheet.href).href;
      const main=create('div');
      const footer=create('footer','cmp-footer');
      const footstep=create('span');
      const back=create('button','',text('上一步','Previous'));
      const next=create('button','cmp-primary',text('下一步 · 商品文案','Next · Listing copy'));
      back.type=next.type='button';
      back.onclick=()=>tabs.querySelector('[data-tab=facts]').click();
      next.onclick=()=>tabs.querySelector('[data-tab=copy]').click();
      footer.append(back,footstep,next);
      root.append(style,create('h2','cmp-heading',text('竞品分析','Competitors')),main,footer);
      body.replaceChildren(host);
      window.FCCompetitorView.mount(main,{
        ...scope,refs:draft.refs,selected:draft.selected,src:()=>'',steps:tabs.children.length,footstep,
        notify:message=>window.Integration.notify(message),
        async save(refs,selected){
          if(!host.isConnected || editor.scope.productId!==scope.productId)throw Error();
          await editor.save({competitors:{refs,selected}},undefined,scope);
        }
      });
    }
    entry.onclick=async()=>{
      if(entry.getAttribute('aria-pressed')==='true')return;
      try {
        await editor.flush();
        if(entry.isConnected && !panel.hidden)show();
      } catch(error){window.Integration.notify(error.message);}
    };
    if(comparingProduct===editor.scope.productId){show();return true;}
    return false;
  }
  function referenceNotes(body,{competitors}){
    const refs=competitors?.refs?.filter(r=>competitors.selected?.includes(r.id));
    if(!refs?.length)return;
    const notes=create('details','lm-reference-notes');
    notes.append(create('summary','',text('已选竞品','Selected competitors')+' ('+refs.length+')'));
    for(const ref of refs){
      const row=create('p'),link=window.FCCompetitorView.link(ref);
      if(link){link.textContent=ref.short+' ↗';row.append(link);}
      else row.textContent=ref.short;
      if(ref.insight)row.append(create('span','',' · '+ref.insight));
      notes.append(row);
    }
    body.prepend(notes);
  }
  const painters={facts:tabFacts,copy:copyView,images:imagesView,details:modulesView,video:videoView,promotion:promotionView,report:reportView,receipt:receiptView};
  function enhance(panel){
    if (!document.body.matches('.fc-merchant-listing,.fc-catalog-listing-open') || panel.hidden) return;
    const editor=window.FlowListing,p=window.Integration?.current();
    const body=panel.querySelector('.listing-body');
    if(!body||body.dataset.lmReady||!editor||!p||editor.scope?.productId!==p.id)return;
    const active=panel.querySelector('.listing-tabs button[aria-pressed="true"]')?.dataset.tab;
    if(!painters[active])return;
    const d=editor.getDraft();
    body.dataset.lmReady=active;
    panel.classList.add('lm-panel');
    for(const b of panel.querySelectorAll('.listing-tabs button')){
      const id=b.dataset.tab;if(!labels[id])continue;
      const label=id==='details'&&d.platform==='amazon'?'Amazon A+':text(...labels[id]);
      b.replaceChildren(icon(id),create('span','',label));
    }
    const title=panel.querySelector('.listing-heading h2');
    if(title)title.textContent=text('商品上架','Product listing');
    const headerActions=panel.querySelector('.listing-heading .listing-actions');
    if(headerActions && window.FCHub?.listingLibrary){
      const change=create('button','lm-switch',text('切换商品','Switch product'));change.type='button';
      change.addEventListener('click',async()=>{
        change.disabled=true;
        try{await window.FCHub.listingLibrary();}
        catch(error){window.Integration.notify(error.message);}
        finally{if(change.isConnected)change.disabled=false;}
      });
      headerActions.prepend(change);
      if (window.Integration.route === 'fc-listing') {
        const id = window.Integration.current().id;
        const publish = create('button','primary',FCStoreListings.actionTitle(id));
        publish.type = 'button';
        publish.dataset.fcListProduct = FCStoreListings.scopeKey();
        publish.addEventListener('click', async () => {
          publish.disabled = true;
          try { await window.FlowListing.flush(); FCStoreListings.listAndPromote(id, publish.dataset.fcListProduct); }
          catch (error) { window.Integration.notify(error.message); }
          finally { publish.disabled = false; }
        });
        headerActions.append(publish);
      }
    }
    shortButton(panel,'preview','买家预览','Buyer preview');shortButton(panel,'export','导出','Export');
    shortButton(panel,'confirm','确认版本','Confirm version');
    if(competitorTab(panel,body,editor))return;
    painters[active](body,d);
    if(window.FCVideoIteration && (active==='video'||active==='promotion')){
      const ctx=FCVideoIterationModel.merchantContext(p,d,active==='video'?'listing':'promotion',imageFor);
      if(window.FCVideoLab&&active==='video'){
        const saved=body.querySelector('video');
        const upload=body.querySelector('[data-listing-film]')?.closest('label');
        const previous=body.querySelector('[data-listing="download-film"]');
        const library=body.querySelector('[name="film-asset"]')?.closest('label');
        const use=body.querySelector('[data-listing="use-film"]');
        const group=create('details','lm-film-assets');
        group.append(create('summary','',text('选择或上传已有成片','Select or upload existing video')));
        group.append(...[library,use,upload].filter(Boolean));
        body.replaceChildren(...[saved,previous,group].filter(Boolean));
      }else if(active==='video')shortNote(body.querySelector(':scope>.listing-note'),'可上传已有成片，或根据商品资料生成新版。','Upload an existing film or create a new one from your product information.');
      FCVideoIteration.mount(body,ctx,'standalone');
    }
    if(['copy','images','video'].includes(active))referenceNotes(body,d);
  }
  function watch(){
    const panel=document.getElementById('listing-panel');
    if(!panel)return;
    if(observed!==panel){
      observed=panel;
      new MutationObserver(()=>enhance(panel)).observe(panel,{childList:true,attributes:true,attributeFilter:['hidden']});
    }
    enhance(panel);
  }
  async function open(){
    const p=window.Integration?.current();
    if(!p||!isMerchant(p)||window.Integration.route!=='fc-listing')return;
    if(!window.FlowListing)return;
    comparingProduct=null;
    await window.FlowListing.open('facts');
    watch();
  }
  window.FCListingMerchantView=Object.freeze({isMerchant,open,imageFor});
  for(const event of ['DOMContentLoaded','flow-basic-ready','integration-route-change','ui-language-change'])document.addEventListener(event,watch);
  watch();
})();
