// A read-only view of the flow selection. Neither inspecting a material nor
// switching product in the editor changes Integration.current() or the catalogue.
(() => {
  'use strict';
  const base = document.currentScript.src;
  const t = (zh,en) => window.FCStoreListings.text(zh,en);
  const esc = value => window.ProductUI.esc(value);
  const app = () => window.Integration;
  const flow = () => app().bridge.b;
  const name = p => window.UII18n.productName(p.id,p.name);
  const money = (n,price=false) => n == null || !Number.isFinite(+n) ? '—' :
    new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:price?2:0,maximumFractionDigits:2}).format(n);
  const icons = {
    compare:'M3 4h18v16H3zM12 4v16M6 8h3m6 0h3M6 12h3m6 0h3',
    edit:'M14 5l5 5M4 20l5-1L21 7l-4-4L5 15z',
    calendar:'M3 5h18v16H3zM3 10h18M8 3v4m8-4v4M8 15h1m4 0h1',
    eye:'M2 12Q12 -2 22 12Q12 26 2 12zM15 12a3 3 0 1 0-6 0a3 3 0 1 0 6 0',
    desktop:'M3 4h18v13H3zM12 17v3M8 20h8',
    mobile:'M6 2.5h12v19H6zM11 18.5h2',
    original:'M3 4h18v16H3zM3 16l6-6 6 6 2-2 4 4M16 8h.1',
    close:'M6 6l12 12M6 18L18 6', next:'M9 5l7 7-7 7', prev:'M15 5l-7 7 7 7',
    check:'M4 12l5 5L20 6', grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z'
  };
  const icon = id => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+icons[id]+'"/></svg>';
  const img = (p,cls='') => '<img class="'+cls+'" src="'+esc(window.FCCardImage(flow().image(p)))+'" alt="" loading="lazy">';
  const fields = () => ({
    headline:t('核心卖点','Selling point'), audience:t('目标受众','Audience'), note:t('投放备注','Campaign notes')
  });
  function detailsHTML(plan,p) {
    const item = plan.productDetails?.[p.id];
    if (!item) return '';
    const facts = Object.entries(fields()).map(([key,label]) => item[key] ?
      '<div><span>'+label+'</span><b>'+esc(item[key])+'</b></div>' : '').join('');
    if (!item.placements) return facts;
    return facts + selectedMethods(plan).map(m=>{
      const words=item.placements[m.id];
      return words ? '<div><span>'+esc(window.UII18n.translate(m.name))+'</span><b>'+
        esc([words.title,words.copy].filter(Boolean).join('\n'))+'</b></div>' : '';
    }).join('');
  }
  function selection(draft) {
    const byId = new Map(flow().products().map(p => [p.id,p]));
    return [...new Set(draft.productIds)].map(id => byId.get(id)).filter(Boolean);
  }
  function selectedMethods(draft) {
    return flow().listingMethods().filter(m => draft.channels.includes(m.channel) && draft.methods.includes(m.id));
  }
  function period(draft) {
    const days = 1 + (Date.parse(draft.to+'T00:00:00Z')-Date.parse(draft.from+'T00:00:00Z'))/86400000;
    const budget = Number(draft.budget);
    const daily = Number.isFinite(budget) && budget>=1 && budget<=100000 ? budget : null;
    const valid = days>0 && Number.isInteger(days);
    return {days:valid?days:null,daily,total:valid && daily ? days*daily : null};
  }
  const editors = {
    'tt-video':['TikTok','video'], 'tt-image':['TikTok','images'], 'tt-own':['TikTok','incubation'],
    'tt-creator':['TikTok','partners'], 'tt-ads':['TikTok','traffic'],
    'am-aplus':['Amazon','detail'], 'am-ads':['Amazon','ads'], 'am-video':['Amazon','video']
  };
  let resume, opening = false;
  async function configure(root,button,product,id,comparison) {
    if (opening || !editors[id]) return;
    opening = true;
    button.setAttribute('aria-busy','true');
    try {
      // Flush the previous product's design brief before the studio switches scope.
      await window.FlowListing?.flush();
      if (!button.isConnected || app().route!=='work' || app().engine!=='flow') return;
      const content = document.getElementById('content');
      const list = root.querySelector('.product-list');
      resume = {id,productId:product.id,comparison,top:content.scrollTop,listTop:list?.scrollTop};
      if (!window.FCTree?.openFromMulti(product.id,...editors[id])) {
        resume = null;
        app().notify(t('此商品当前无法打开该配置，请检查商品和市场。','Check product and market availability for this editor.'));
      }
    } catch {
      resume = null;
      app().notify(t('暂时无法打开，请检查草稿后重试。','Unable to open the editor. Check the draft and retry.'));
    } finally {
      button.removeAttribute('aria-busy');
      opening = false;
    }
  }

  // The selection button and Configure are siblings: opening an editor must
  // never toggle a promotion or change the set of products being compared.
  function mountMethods(root,items) {
    const methods = new Map(flow().listingMethods().map(m=>[m.id,m]));
    const closePicker = () => {
      root.querySelector('.cr-choices')?.remove();
      root.querySelector('.cr-config[aria-expanded=true]')?.setAttribute('aria-expanded','false');
    };
    for (const control of root.querySelectorAll('.branch button[data-method]')) {
      const id = control.dataset.method, method = methods.get(id);
      if (!method || control.closest('.cr-setting')) continue;
      const row = document.createElement('div');
      row.className = 'cr-setting';
      control.before(row);
      row.append(control);
      if (!editors[id]) {
        if (method.url) {
          const guide = document.createElement('a');
          guide.className='cr-config';
          guide.dataset.noI18n='';
          guide.textContent=t('说明','Guide');
          guide.href=method.url;
          guide.target='_blank';
          guide.rel='noopener noreferrer';
          row.append(guide);
        }
        continue;
      }
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'cr-config';
      button.dataset.noI18n = '';
      button.dataset.configureMethod = id;
      button.textContent = t('配置','Configure');
      button.setAttribute('aria-label',t('配置','Configure ')+window.UII18n.translate(method.name));
      button.disabled = !items.length;
      if (items.length>1) button.setAttribute('aria-expanded','false');
      row.append(button);
      button.onclick = () => {
        const expanded = button.getAttribute('aria-expanded')==='true';
        closePicker();
        if (expanded || !items.length) return;
        if (items.length===1) return configure(root,button,items[0],id);
        button.setAttribute('aria-expanded','true');
        const picker = document.createElement('div');
        picker.className='cr-choices';
        picker.dataset.noI18n='';
        picker.innerHTML = `<strong>${t('选择要配置的商品','Choose a product to configure')}</strong><div>
          ${items.map((p,i)=>`<button type="button" data-choice="${i}">${img(p)}<span>${esc(name(p))}<small>${esc(p.sku)}</small></span>${icon('next')}</button>`).join('')}</div>`;
        picker.onclick = event => {
          const choice = event.target.closest('[data-choice]');
          if (choice) configure(root,choice,items[Number(choice.dataset.choice)],id);
        };
        picker.onkeydown = e => {if (e.key==='Escape') {closePicker();button.focus({preventScroll:true});}};
        row.append(picker);
        picker.querySelector('button').focus({preventScroll:true});
        picker.scrollIntoView({block:'nearest',behavior:'instant'});
      };
    }
  }
  function mount(root) {
    const header = root.querySelector('.map-card > .map-root');
    if (!header) return;
    const draft = flow().draft(), items = selection(draft);
    mountMethods(root,items);
    if (!items.length) return;
    const count = items.length, first = items[0];
    const caption = count>1 ? t('已选 '+count+' 款商品',count+' products selected') : name(first);
    const action = count>1 ? t('联合预览','Compare products') : t('预览方案','Preview plan');
    header.dataset.noI18n = '';
    header.classList.add('cr-selection');
    header.innerHTML = `<div class="cr-strip">${items.slice(0,3).map((p,i)=>
      `<button type="button" data-edit="${i}" title="${esc(name(p))}" aria-label="${esc(t('编辑 ','Edit ')+name(p))}">${img(p)}</button>`).join('')}
      ${count>3?`<button type="button" data-cw="compare" aria-label="${t('查看全部 '+count+' 款商品','View all '+count+' products')}">+${count-3}</button>`:''}</div>
      <div class="cr-topcopy"><strong>${esc(caption)}</strong>
        <button type="button" data-edit="0">${icon('edit')}${t('编辑商品资讯','Edit product info')}</button></div>
      <button type="button" data-cw="compare">${icon('compare')}${action}</button>`;
    header.onclick = event => {
      const trigger = event.target.closest('button');
      if (trigger) open(root,trigger);
    };
  }

  // Load the archive and material renderer on demand, never on a selection or
  // on the initial page load. Failed requests can be retried without reloading.
  const modules = new Map();
  function load(file,globalName) {
    if (window[globalName]) return Promise.resolve();
    if (!modules.has(file)) modules.set(file,new Promise((resolve,reject) => {
      const el = document.createElement('script');
      el.src = new URL(file,base);
      const fail = () => { modules.delete(file); el.remove(); reject(new Error(file)); };
      el.onerror = fail;
      el.onload = () => window[globalName] ? resolve() : fail();
      document.head.append(el);
    }));
    return modules.get(file);
  }
  function budgetLine(draft) {
    const {days,daily,total} = period(draft);
    const goals = {sales:t('提升商品销量','Increase sales'),conversion:t('提升购买转化','Improve conversion'),
      awareness:t('扩大品牌曝光','Brand awareness'),test:t('新品素材测试','Test creatives')};
    const dates = days ? esc(draft.from)+' – '+esc(draft.to) : t('请核对日期','Check dates');
    return `<dl class="cr-metrics">
      <div><dt>${t('整体日预算','Daily budget')}</dt><dd>${money(daily)}</dd></div>
      <div><dt>${t('计划总预算','Total budget')}</dt><dd>${money(total)}</dd></div>
      <div><dt>${t('投放周期','Schedule')}${days?' · '+days+t(' 天',days===1?' day':' days'):''}</dt><dd>${dates}</dd></div>
      <div><dt>${t('投流目标','Objective')}</dt><dd>${goals[draft.goal]||'—'}</dd></div>
    </dl>`;
  }
  function methodNav(methods,active) {
    const groups = new Map();
    for (const m of methods) {
      const key = m.channel==='tiktok'?'TikTok':m.channel==='amazon'?'Amazon':t('其他平台','Other platforms');
      if (!groups.has(key)) groups.set(key,[]);
      groups.get(key).push(m);
    }
    return `<nav class="cr-menu" aria-label="${t('推广方式','Promotion methods')}">
      <button type="button" data-method-key="" aria-pressed="${!active}">${icon('grid')}${t('方案总览','Overview')}</button>
      ${[...groups].map(([key,list])=>`<h3>${key}</h3>${list.map(m=>
        `<button type="button" data-method-key="${esc(m.id)}" aria-pressed="${m.id===active}">${esc(window.UII18n.translate(m.name))}</button>`).join('')}`).join('')}
      ${!methods.length?`<p>${t('回到配置勾选推广方式，即可对照内容。','Choose a promotion method in setup to compare content.')}</p>`:''}
    </nav>`;
  }
  function overview(p,draft,catalogId) {
    const details = draft.productDetails?.[p.id]||{};
    const listed = window.FCStoreListings.onPlatforms(catalogId).map(x=>x==='tiktok'?'TikTok':'Amazon');
    const individual = p.n && app().bridge.a.current().market==='US' && window.FCPlan;
    const price = tt => {
      const current=individual.read(p,tt);
      const value=current.price;
      return value==null?t('待补充','Not provided'):money(value,true);
    };
    const value = Number(details.price)>0 ? details.price : p.price;
    return `<div class="cr-photo">${img(p)}</div>
      <dl class="cr-data"><div><dt>${details.price?t('本次售价','Campaign price'):t('商品售价','Catalogue price')}</dt>
      <dd>${individual&&!details.price?'Amazon '+price(false)+' · TikTok Shop '+price(true):
        value==null?t('待补充','Not provided'):money(value,true)}</dd></div>
      <div><dt>${esc(window.FCStoreListings.currentStore())}</dt><dd>${listed.join(' · ')||t('未上架','Not listed')}</dd></div>
      ${Object.entries(fields()).map(([key,label])=>`<div><dt>${label}</dt><dd>${esc(details[key]||'—')}</dd></div>`).join('')}</dl>`;
  }
  function identity(p,index,method) {
    const titles = {
      'tt-video':t('编辑视频','Edit video'), 'tt-image':t('编辑图文','Edit photos'),
      'tt-own':t('编辑运营计划','Edit calendar'), 'tt-creator':t('编辑达人合作','Edit creators'),
      'tt-ads':t('编辑投放','Edit campaign'), 'am-ads':t('编辑广告','Edit ad'),
      'am-video':t('编辑视频','Edit video'), 'am-aplus':t('编辑 A+','Edit A+')
    };
    const edit=titles[method?.id];
    return `<header class="cr-id"><div><small>${esc(p.sku)}</small><h3 title="${esc(name(p))}">${esc(name(p))}</h3></div>
      ${method?`<button type="button" class="cr-open cr-copy" data-copy="${index}" aria-label="${esc(t('编辑文案','Edit copy')+' · '+name(p))}">${t('改文案','Edit copy')}</button>`:''}
      ${edit?`<button type="button" class="cr-open" data-configure-item="${index}" aria-label="${esc(edit+' · '+name(p))}">${icon('edit')}${edit}</button>`:''}
      ${!method?`<button type="button" class="cr-open" data-edit="${index}" aria-label="${esc(t('编辑商品资讯 ','Edit product info ')+name(p))}">${icon('edit')}${t('商品资讯','Product info')}</button>`:''}</header>`;
  }
  function productIndex(items) {
    const total=items.length;
    const count=t(total+' 款商品',total+(total===1?' product':' products'));
    if (total<3) return '<span class="cr-total">'+count+'</span>';
    const search=t('按名称或 SKU 定位','Find by name or SKU');
    return `<details class="cr-index"><summary>${count}${icon('next')}</summary>
      <div class="cr-finder">
        <input type="search" placeholder="${search}" aria-label="${search}" autocomplete="off">
        <div>${items.map((p,i)=>`<button type="button" data-locate="${i}">
          <small>${i+1}</small>${img(p)}<span>${esc(name(p))}<small>${esc(p.sku)}</small></span>
        </button>`).join('')}</div>
        <p role="status" hidden>${t('已选商品中没有匹配项','No matches in this selection')}</p>
      </div></details>`;
  }

  let current;
  function open(root,trigger,returning) {
    if (current) return;
    const draft = flow().draft(), items = selection(draft).map(product=>({...product})), methods = selectedMethods(draft);
    const catalogueItems=items.filter(p=>p.n&&(p.original||p.id==='demo-fieldwork'));
    const inUS=app().bridge.a.current().market==='US';
    const updateLabels=()=>{
      for(const product of catalogueItems){
        const source=window.FCPlan.read(product,false);
        product.sku=window.FCPlan.safeSku(source.sku,product);
      }
    };
    if(inUS&&window.FCPlan)updateLabels();
    if (!items.length) return;
    const catalogue = new Map(app().catalog().map(p=>[p.flowId,p.id]));
    const content = document.getElementById('content');
    const scroll = content.scrollTop;
    const page = document.createElement('section');
    page.id = 'campaign-comparison';
    page.dataset.noI18n = '';
    page.setAttribute('aria-labelledby','cr-heading');
    const dialog = document.createElement('dialog');
    dialog.id = 'campaign-info';
    dialog.dataset.noI18n = '';
    dialog.setAttribute('aria-labelledby','cr-title');
    const pending = new Map();
    let active = methods.find(m=>m.id===returning?.id)?.id || '';
    const defaultScreen = key => !['tt-creator','tt-own','tt-ads','am-ads'].includes(key);
    let screen = returning?.comparison?.screen ?? defaultScreen(active);
    // Viewing a mock-up must never change ad targeting or the saved plan.
    const devices = new Map(returning?.comparison?.devices);
    let wide = !!returning?.comparison?.wide;
    let clean = !!returning?.comparison?.clean;
    const selectedIndex = Math.max(0,items.findIndex(p=>p.id===returning?.productId));
    let selected=selectedIndex, editing = -1, rendered = 0, cleanup = [];
    const find = selector => (dialog.open ? dialog : page).querySelector(selector);
    const focus = selector => {
      const target = find(selector);
      target?.focus({preventScroll:true});
      return !!target;
    };
    function release() {
      rendered++;
      for (const stop of cleanup) stop?.();
      cleanup = [];
    }
    function revealColumn(column) {
      const spread=column.parentElement;
      const target=column.offsetHeight>spread.clientHeight ? column.querySelector('.cr-id') : column;
      target.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
    }
    function focusProduct(index) {
      if (!Number.isInteger(index) || !items[index] || dialog.open || !page.isConnected ||
          page.querySelector('.cr-schedule,.cs-edit')) return false;
      const column=page.querySelector('[data-product-index="'+index+'"]');
      if (!column) return false;
      const picker=page.querySelector('.cr-index');
      if (picker) picker.open=false;
      selected=index;
      column.focus({preventScroll:true});
      revealColumn(column);
      return true;
    }
    function close(restore=true) {
      release();
      current = null;
      if (dialog.open) dialog.close();
      dialog.remove();
      page.remove();
      if (!restore) return;
      content.scrollTop = scroll;
      if (trigger.isConnected) trigger.focus({preventScroll:true});
      else root.querySelector('[data-cw=compare]')?.focus({preventScroll:true});
    }
    function finishEditing(applied) {
      pending.clear();
      const last = editing;
      editing = -1;
      dialog.close();
      dialog.remove();
      if (!page.isConnected) close();
      else {
        if (applied) {
          const scroller = find('.cr-spread'), top = scroller.scrollTop;
          columns();
          scroller.scrollTop = top;
        }
        focusProduct(last);
        if (!active) focus('.cr-id [data-edit="'+last+'"]');
      }
      if (applied) app().notify?.(t('商品资讯已应用，可在配置页保存草稿。','Product info applied. Save a draft in setup to keep it.'));
    }
    function leave() {
      if (editing<0) return close();
      if (pending.size && !window.confirm(t('放弃还没应用的商品资讯？','Discard your unapplied product edits?'))) return;
      finishEditing(false);
    }
    function heading(title,tools) {
      return `<header class="cr-heading"><h2 id="cr-title">${title}</h2>
        ${draft.name?.trim()?`<span>${esc(draft.name)}</span>`:''}
        <div class="cr-tools">${tools}<button type="button" data-cw="close" aria-label="${t('关闭','Close')}">${icon('close')}</button></div>
        </header>`;
    }
    async function materialView(method,panels,batch) {
      function appendCopy(panel,p) {
        const row = draft.productDetails?.[p.id]?.placements?.[method.id];
        if (!row) return;
        const line = document.createElement('p');
        line.className='cm-copy cs-copy';
        line.textContent = [t('本方案文案','Plan copy'),row.title,row.copy].filter(Boolean).join('\n');
        panel.prepend(line);
      }
      if (method.channel==='other') {
        for (const [i,panel] of panels.entries()) {
          const note = document.createElement('p');
          note.className = 'cm-copy';
          note.textContent = window.UII18n.translate(method.detail||method.name);
          panel.replaceChildren(note);
          appendCopy(panel,batch[i]);
          if (method.url) {
            const link = document.createElement('a');
            link.href = method.url;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            link.className = 'cm-reference';
            link.textContent = t('查看平台官方说明','View platform guide');
            panel.append(link);
          }
        }
        return;
      }
      const generation = rendered;
      try {
        if (screen) addStyle('promotion-preview.css');
        addStyle('promotion/plan.css');
        await Promise.all([load('campaign-materials.js','FCCampaignMaterials'),
          ...batch.filter(p=>p.n&&(p.original||p.id==='demo-fieldwork')).map(p=>window.FCHub?.preparePromotion?.(p)),
          screen && load('campaign-screen.js','FCCampaignScreen'),
          screen && method.channel==='tiktok' && load('promotion-gallery.js','FCPromotionGallery'),
          batch.some(p=>p.n && p.original) ? load('promotion-previews/examples.js','FCPromotionExamples') : null]);
        if (generation!==rendered) return;
        const assets = window.Operations?.data()?.assets||[];
        const settings = window.FCCampaignMaterials.readSettings(batch,method);
        panels.forEach((panel,i)=>{
          const product = batch[i];
          const renderer=screen?window.FCCampaignScreen:window.FCCampaignMaterials;
          cleanup.push(renderer.render(panel,{product,catalogId:catalogue.get(product.id),method,assets,
            settings:settings.get(product.id),info:draft.productDetails?.[product.id]}));
          if (!screen) appendCopy(panel,product);
        });
        presentation();
        // A guide command or editor return may have focused a later row
        // while the lightweight material placeholders were still on screen.
        const focused=page.querySelector('.cr-column:focus-within');
        if (focused) revealColumn(focused);
        const play=page.querySelector('[data-cw=play]');
        if (play) {
          const videos=[...page.querySelectorAll('.cr-material video')];
          play.hidden=videos.length<2;
          const sync=()=>{play.textContent=videos.some(v=>!v.paused)?t('全部暂停','Pause all'):t('同步播放','Play together')};
          for (const video of videos) {
            video.addEventListener('play',sync);
            video.addEventListener('pause',sync);
          }
          sync();
        }
      } catch {
        if (generation!==rendered) return;
        for (const panel of panels) panel.innerHTML = `<button type="button" data-cw="retry">${t('加载失败，重试','Load failed. Retry')}</button>`;
      }
    }
    function enlarge(request) {
      wide=!!request && page.dataset.view==='screen';
      page.classList.toggle('cs-wide',wide);
      const control=find('[data-cw=wide]');
      if (control) control.textContent=wide?t('还原布局','Restore layout'):t('放大画面','Enlarge view');
    }
    function interfaceToggle() {
      const control=page.querySelector('[data-cw=chrome]');
      const mobile=page.dataset.device==='mobile';
      page.classList.toggle('cs-clean',clean && mobile && !!control);
      if (!control) return;
      control.hidden=!mobile;
      control.setAttribute('aria-pressed',String(clean));
      const label=clean?t('显示界面','Show UI'):t('隐藏界面','Hide UI');
      control.title=label;
      control.setAttribute('aria-label',label);
      control.innerHTML=icon('eye')+'<span>'+label+'</span>';
    }
    // Only change presentation. Recreating a column would lose playback time,
    // gallery position and in-page navigation state for every other product.
    function presentation() {
      const device=page.dataset.view==='screen' ? devices.get(active)||'desktop' : '';
      page.dataset.device=device;
      for (const button of page.querySelectorAll('button[data-device]')) {
        button.setAttribute('aria-pressed',String(device===button.dataset.device));
      }
      for (const video of page.querySelectorAll('.cs-frame video')) {
        video.controls=device==='original';
      }
      interfaceToggle();
    }
    // The overview keeps a browsable list. On a placement, move the same
    // keyboard-accessible navigation into a compact disclosure in the header.
    function switcher(method) {
      const menu=find('.cr-menu'), picker=find('.cs-switch');
      picker.open=false;
      picker.hidden=!method;
      page.classList.toggle('cs-placement',!!method);
      if (!method) return find('.cr-rail').prepend(menu);
      const platform=method.channel==='tiktok'?'TikTok':method.channel==='amazon'?'Amazon':'';
      const label=[platform,window.UII18n.translate(method.name)].filter(Boolean).join(' · ');
      picker.querySelector('span').textContent=label;
      picker.querySelector('summary').title=label;
      picker.append(menu);
    }
    function columns() {
      release();
      const method = methods.find(m=>m.id===active);
      const body = find('.cr-spread');
      const supported=!!editors[active];
      page.dataset.view=supported && screen?'screen':'plan';
      switcher(method);
      find('.cr-metrics').hidden=!!method;
      const toolbar=find('.cs-toolbar');
      toolbar.hidden=!supported;
      toolbar.innerHTML=supported?`<div class="cs-tabs" role="group" aria-label="${t('预览方式','Preview mode')}">
        <button type="button" data-device="desktop" data-view="screen">${icon('desktop')}${t('电脑','Desktop')}</button>
        <button type="button" data-device="mobile">${icon('mobile')}${t('手机','Mobile')}</button>
        <button type="button" data-device="original">${icon('original')}${t('原素材','Creative')}</button>
        <button type="button" data-view="plan" aria-pressed="${!screen}">${t('方案明细','Plan details')}</button></div>
        ${screen && method.channel==='tiktok'?'<button type="button" data-cw="chrome"></button>':''}
        <button type="button" data-cw="wide" ${screen?'':'hidden'}></button>
        <button type="button" data-cw="play" hidden></button>`:'';
      enlarge(wide);
      presentation();
      body.scrollTop = 0;
      // Every selected SKU has one stable position. CSS reflows the same
      // elements when the assistant opens or the available width changes.
      body.style.setProperty('--cr-count',items.length===4?2:Math.min(3,items.length));
      page.classList.toggle('cr-many',items.length>2);
      page.classList.toggle('cr-grid',items.length>3);
      body.innerHTML = items.map((p,i)=>`<article class="cr-column" data-product-index="${i}"
        tabindex="-1" aria-label="${esc((i+1)+' / '+items.length+' · '+p.sku+' · '+name(p))}">
        ${identity(p,i,method)}
        ${method?`<div class="cr-material">${t('正在读取素材…','Loading material…')}</div>`:overview(p,draft,catalogue.get(p.id))+
          '<div class="cs-shortcuts">'+methods.map(m=>`<button type="button" data-jump="${esc(m.id)}" data-index="${i}">${esc(window.UII18n.translate(m.name))}${icon('next')}</button>`).join('')+'</div>'}
      </article>`).join('');
      if (method) materialView(method,body.querySelectorAll('.cr-material'),items);
    }
    function showOverview() {
      const review = root.querySelector('[data-action=review]');
      const valid = review && !review.disabled && period(draft).total!=null;
      const title = items.length>1?t('联合预览','Compare products'):t('预览方案','Preview plan');
      page.innerHTML = `<header class="cr-heading">
          <button type="button" data-cw="back" title="${t('返回配置','Back to setup')}" aria-label="${t('返回配置','Back to setup')}">${icon('prev')}<span>${t('返回配置','Back to setup')}</span></button>
          <h2 id="cr-heading">${title}</h2>
          ${draft.name?.trim()?`<span>${esc(draft.name)}</span>`:''}
          <details class="cs-switch" hidden><summary><span></span>${icon('next')}</summary></details>
          <div class="cs-toolbar" hidden></div>
          <div class="cr-tools">${productIndex(items)}
            <button type="button" data-cw="schedule" aria-expanded="false" title="${t('预算与排期','Budget & dates')}" aria-label="${t('预算与排期','Budget & dates')}">${icon('calendar')}<span>${t('预算与排期','Budget & dates')}</span></button>
            <button type="button" data-cw="edit" title="${t('编辑商品资讯','Edit product info')}" aria-label="${t('编辑商品资讯','Edit product info')}">${icon('edit')}<span>${t('编辑商品资讯','Edit product info')}</span></button>
            <button type="button" data-cw="review" class="cr-primary" ${valid?'':'disabled'}>${t('核对方案','Review plan')}${icon('next')}</button>
          </div>
        </header>
        <div class="cr-body">
          <div class="cr-rail">${methodNav(methods,active)}
            <p class="cr-hint">${valid?t('所有商品共用这笔预算','One shared budget for all products'):t('请检查推广方式、日期和日预算','Check dates, budget and methods')}</p>
          </div>
          <div class="cr-stage">${budgetLine(draft)}<div class="cr-spread"></div></div>
        </div>`;
      if (!page.isConnected) content.append(page);
      const chooser=page.querySelector('.cr-index');
      if (chooser) {
        const input=chooser.querySelector('input');
        const entries=chooser.querySelectorAll('button');
        input.oninput=()=>{
          const term=input.value.toLowerCase().trim();
          let shown=0;
          entries.forEach((entry,i)=>{
            const p=items[i];
            entry.hidden=![name(p),p.sku,String(i+1)].some(x=>String(x||'').toLowerCase().includes(term));
            if (!entry.hidden) shown++;
          });
          chooser.querySelector('[role=status]').hidden=shown>0;
        };
        chooser.ontoggle=()=>{
          if (!chooser.open) return;
          input.value='';
          input.oninput();
          input.focus({preventScroll:true});
        };
        input.onkeydown=e=>{
          if (e.key==='Enter') {e.preventDefault();chooser.querySelector('button:not([hidden])')?.click();}
        };
      }
      content.scrollTop = 0;
      columns();
      focus(wide?'[data-cw=wide]':active?'.cs-switch summary':'[data-method-key][aria-pressed=true]');
    }

    // The editor owns a short-lived buffer. Leave the draft untouched until
    // Apply, even when the merchant moves through several SKUs in one visit.
    function selectProduct(index) {
      const p = items[index];
      const values = pending.get(p.id) || draft.productDetails?.[p.id] || {};
      editing = index;
      const menu = find('.cr-products');
      menu.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed','false');
      const tab = menu.querySelector('[data-item="'+index+'"]');
      tab.setAttribute('aria-pressed','true');
      tab.scrollIntoView({block:'nearest'});
      const labels = fields();
      const defaults = {
        headline:t('这款商品解决了什么问题？','What problem does this product solve?'),
        audience:t('谁会在什么场景使用它？','Who will use it and when?'),
        note:t('记录素材要求、文案重点或投放限制','Creative direction, copy requirements or campaign restrictions'),
      };
      const form = find('.cr-form');
      form.innerHTML = `
        <div class="cr-focus"><div class="cr-photo">${img(p)}</div>
          <small>${esc(p.sku)}${p.asin?' · ASIN '+esc(p.asin):''}</small>
          <h3>${esc(name(p))}</h3>
          <p>${t('原售价','Catalogue price')}　${p.price==null?t('待补充','Not provided'):money(p.price,true)}</p>
        </div>
        <div class="cr-fields">
          <label>${t('本次售价','Campaign price')}<span class="cr-price">USD
            <input name="price" type="text" inputmode="decimal" maxlength="12" autocomplete="off"
              placeholder="${t('留空沿用原售价','Use catalogue price')}" value="${esc(values.price)}">
          </span></label>
          ${Object.keys(labels).map(k=>`<label>${labels[k]}${k==='note' ?
            `<textarea name="note" rows="4" maxlength="500" placeholder="${defaults[k]}">${esc(values[k])}</textarea>`:
            `<input name="${k}" maxlength="140" placeholder="${defaults[k]}" value="${esc(values[k])}">`}</label>`).join('')}
        </div>`;
      form.scrollTop = 0;
      const next = find('[data-cw=next]');
      next.hidden = index===items.length-1;
      find('.cr-position').textContent = (index+1)+' / '+items.length;
      focus('[name=price]');
    }
    function showEditor(index) {
      page.querySelectorAll('video').forEach(video=>video.pause());
      document.body.append(dialog);
      dialog.innerHTML = heading(t('商品资讯','Product info'),'<span class="cr-position"></span>')+`
        <div class="cr-body">
          <nav class="cr-products" aria-label="${t('已选商品','Selected products')}">
          ${items.map((p,i)=>`<button type="button" data-item="${i}" aria-pressed="false">
            ${img(p)}<span>${esc(name(p))}<small>${esc(p.sku)}</small></span></button>`).join('')}
          </nav>
          <form class="cr-form" id="cr-edit"></form>
        </div>
        <footer class="cr-footer"><span class="cr-hint">${t('仅用于本次投流，随草稿或方案保存。','Saved with this draft or plan only.')}</span>
          <button type="button" data-cw="cancel">${t('取消','Cancel')}</button>
          <button type="button" data-cw="next">${t('下一款','Next product')}${icon('next')}</button>
          <button type="submit" form="cr-edit" class="cr-primary">${t('应用到方案','Apply to plan')}</button>
        </footer>`;
      dialog.showModal();
      selectProduct(index);
    }
    function capture() {
      const form = find('.cr-form'), p = items[editing];
      const values = Object.fromEntries([...new FormData(form)].map(([key,v])=>[key,v.trim()]));
      const old = draft.productDetails?.[p.id]||{};
      const changed = Object.keys(values).some(k=>values[k] !== (old[k]||''));
      if (changed) pending.set(p.id,values);
      else pending.delete(p.id);
      find('[data-item="'+editing+'"]').classList.toggle('cr-changed',changed);
      const price = values.price;
      form.elements.price.setCustomValidity(!price || (/^\d+(?:\.\d{1,2})?$/.test(price) && +price>0) ? '' :
        t('请输入大于 0 的美元金额，最多两位小数。','Enter a positive USD price with up to two decimal places.'));
    }
    dialog.addEventListener('input',capture);
    dialog.addEventListener('submit',event=>{
      event.preventDefault();
      capture();
      if (!find('.cr-form').reportValidity()) return;
      if (draft!==flow().draft()) return close();
      const details = new Map(Object.entries(draft.productDetails||{}));
      for (const [id,row] of pending) {
        const placements=details.get(id)?.placements;
        if (placements) details.set(id,{...row,placements});
        else if (Object.values(row).some(Boolean)) details.set(id,row);
        else details.delete(id);
      }
      draft.productDetails = Object.fromEntries(details);
      finishEditing(true);
    });
    dialog.addEventListener('cancel',event=>{event.preventDefault();leave();});
    function editCopy(button,index) {
      const product=items[index], id=product.id;
      const existing=draft.productDetails?.[id]||{}, previous=existing.placements?.[active]||{};
      const form=document.createElement('form');
      form.className='cs-edit cr-fields';
      const info=button.closest('.cr-column');
      const fallback=info.querySelector('.cs-caption,.cs-description')?.textContent||existing.headline||'';
      const display=info.querySelector('.cs-adcopy strong,.cs-productline strong')?.textContent ||
        info.querySelector('.cs-shop')?.title || name(product);
      form.innerHTML=`<label>${t('展示标题','Display title')}<input name="title" maxlength="180"></label>
        <label>${t('投放文案','Ad copy')}<textarea name="copy" maxlength="500" rows="3"></textarea></label>
        <div><span>${t('仅用于本款的当前推广方式','This placement and product only')}</span>
        <button type="button" data-cancel>${t('取消','Cancel')}</button><button class="cr-primary" type="submit">${t('应用','Apply')}</button></div>`;
      const title=form.elements.namedItem('title'),copy=form.elements.namedItem('copy');
      title.placeholder=copy.placeholder=t('留空沿用原内容','Leave blank to use original');
      const originalTitle=title.value=previous.title || display;
      const originalCopy=copy.value=previous.copy || fallback;
      page.querySelectorAll('video').forEach(v=>v.pause());
      button.closest('.cr-id').after(form);
      const cancel=()=>{form.remove();button.focus({preventScroll:true})};
      form.querySelector('[data-cancel]').onclick=cancel;
      form.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();cancel();}};
      form.onsubmit=e=>{
        e.preventDefault();
        if(draft!==flow().draft())return close();
        const placements={...existing.placements};
        const words={
          title:title.value===originalTitle ? previous.title || '' : title.value.trim(),
          copy:copy.value===originalCopy ? previous.copy || '' : copy.value.trim()
        };
        if (words.title || words.copy) placements[active]=words;
        else delete placements[active];
        const row={...existing,placements};
        if(!Object.keys(placements).length) delete row.placements;
        draft.productDetails={...draft.productDetails,[id]:row};
        columns();
        focusProduct(index);
        focus('[data-copy="'+index+'"]');
      };
      title.focus({preventScroll:true});
      form.scrollIntoView({block:'nearest',behavior:'instant'});
    }
    async function handleClick(event) {
      const b = event.target.closest('button');
      if (!b || b.closest('.cr-schedule,.cs-edit,.cs-feed,.cs-store')) return;
      const {cw,edit,item,methodKey} = b.dataset;
      const unfinished=page.querySelector('.cr-schedule,.cs-edit');
      if (unfinished) {
        unfinished.querySelector('input').focus();
        return app().notify?.(t('请先应用或取消正在编辑的内容。','Apply or cancel the current edit first.'));
      }
      if (cw==='close' || cw==='cancel' || cw==='back') return leave();
      if (b.dataset.locate!=null) return focusProduct(Number(b.dataset.locate));
      if (cw==='schedule') {
        addStyle('campaign-schedule.css');
        try {
          await load('campaign-schedule.js','FCCampaignSchedule');
          if (b.isConnected) window.FCCampaignSchedule.open({page,root,draft,trigger:b,onApply:showOverview});
        } catch {app().notify?.(t('排期加载失败，请重试。','Could not load the schedule. Retry.'))}
        return;
      }
      if (cw==='wide') return enlarge(!wide);
      if (cw==='chrome') {clean=!clean;return interfaceToggle();}
      if (b.dataset.device) {
        const device=b.dataset.device;
        if (device===page.dataset.device) return;
        devices.set(active,device);
        if (screen) {
          presentation();
          if (selected) revealColumn(find('[data-product-index="'+selected+'"]'));
          return;
        }
        screen=true;
        columns();
        return focus('button[data-device="'+device+'"]');
      }
      if (b.dataset.view==='plan' && screen) {
        screen=false;
        columns();
        return focus('button[data-view=plan]');
      }
      if (b.dataset.copy!=null) return editCopy(b,Number(b.dataset.copy));
      if (b.dataset.jump) {
        const tab=[...page.querySelectorAll('[data-method-key]')].find(tab=>tab.dataset.methodKey===b.dataset.jump);
        tab?.click();
        focusProduct(Number(b.dataset.index));
        return focus('[data-configure-item="'+b.dataset.index+'"]') || focus('[data-copy="'+b.dataset.index+'"]');
      }
      if (cw==='play') {
        const videos=[...page.querySelectorAll('.cr-material video')];
        if (videos.some(v=>!v.paused)) return videos.forEach(v=>v.pause());
        try {
          await Promise.all(videos.map(v=>{v.currentTime=0;v.muted=true;return v.play()}));
        } catch {
          videos.forEach(v=>v.pause());
          if(b.isConnected)app().notify?.(t('无法同步播放，请逐款检查视频。','Playback failed. Check the videos individually.'));
        }
        return;
      }
      if (b.dataset.configureItem!=null) {
        const item = items[Number(b.dataset.configureItem)];
        return configure(root,b,item,active,{top:find('.cr-spread').scrollTop,scroll,screen,wide,clean,devices});
      }
      if (cw==='review') {
        close();
        // Use the original validation, risk acknowledgement and save pathway.
        root.querySelector('[data-action=review]')?.click();
      } else if (edit!=null || cw==='edit') showEditor(edit==null ? selected : Number(edit));
      else if (cw==='next' || item!=null) {
        capture();
        if (find('.cr-form').reportValidity()) selectProduct(item!=null?Number(item):editing+1);
      } else if (methodKey!=null) {
        if (methodKey===active) {
          find('.cs-switch').open=false;
          return focus(active?'.cs-switch summary':'[data-method-key=""]');
        }
        active = methodKey;
        screen = defaultScreen(active);
        find('[data-method-key][aria-pressed=true]')?.setAttribute('aria-pressed','false');
        b.setAttribute('aria-pressed','true');
        columns();
        focus(active?'.cs-switch summary':'[data-method-key=""]');
      } else if (cw==='retry') columns();
    }
    dialog.addEventListener('click',handleClick);
    function dismissMenu(e) {
      const column=e.target.closest?.('[data-product-index]');
      if (column) selected=Number(column.dataset.productIndex);
      for (const menu of page.querySelectorAll('.cs-switch[open],.cr-index[open]')) {
        if (!menu.contains(e.target)) menu.open=false;
      }
    }
    page.addEventListener('pointerdown',dismissMenu,true);
    page.addEventListener('focusin',dismissMenu);
    page.addEventListener('click',handleClick);
    page.addEventListener('keydown',e=>{
      if (e.key==='Escape' && !e.defaultPrevented && !document.fullscreenElement) {
        const menu=page.querySelector('.cs-switch[open],.cr-index[open]');
        if (menu) {menu.open=false;return menu.querySelector('summary').focus({preventScroll:true});}
        const cancel=find('.cs-edit [data-cancel]');
        if (cancel) cancel.click();
        else if (wide) {enlarge(false);focus('[data-cw=wide]');}
        else close();
      }
    });
    current = {close,focusProduct,refresh:()=>{if (page.isConnected && !dialog.open) showOverview();}};
    if(inUS&&!window.FCPlan&&catalogueItems.length){
      window.FCHub?.preparePromotion?.(catalogueItems.find(p=>p.n===12)||catalogueItems[0]).then(()=>{
        if(!page.isConnected||active||dialog.open)return;
        updateLabels();
        columns();
      }).catch(()=>{ /* A placement can retry loading its own editor. */ });
    }
    if (trigger.dataset.edit!=null) showEditor(Number(trigger.dataset.edit));
    else {
      showOverview();
      if (returning) {
        focus('[data-configure-item="'+selectedIndex+'"]');
        find('.cr-spread').scrollTop = returning.comparison.top;
      }
    }
  }

  function stylesheet(root) {
    if (!root || root.querySelector('[data-review-style]')) return;
    const link = document.createElement('link');
    link.dataset.reviewStyle = '';
    link.rel = 'stylesheet';
    link.href = new URL('campaign-review.css',base);
    root.append(link);
  }
  stylesheet(document.head);
  stylesheet(app().roots['flow-host']);
  function addStyle(file) {
    const href=new URL(file,base).href;
    if ([...document.querySelectorAll('link[rel=stylesheet]')].some(link=>link.href===href)) return;
    const link=document.createElement('link');
    link.rel='stylesheet';
    link.href=href;
    link.onerror=()=>link.remove();
    document.head.append(link);
  }
  addStyle('campaign-screen.css');
  // Leave the engine mounted behind the comparison so filters, unsaved changes
  // and scroll position survive. Yield immediately to the regular studio tabs.
  document.addEventListener('click',event=>{
    if (current && event.target.closest?.('#subnav [role=tab],#subnav [data-engine],#subnav [data-promo-open]')) current.close();
  },true);
  document.addEventListener('integration-route-change',()=>{
    current?.close(false);
    if (!resume) return;
    const api = app();
    if (api.route!=='work' || api.engine!=='flow') {
      if (!['fc-promotion','fc-materials','work','creators'].includes(api.route)) resume = null;
      return;
    }
    const from = resume;
    resume = null;
    // Wait until the native view and its own scroll restoration have settled.
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      if (api.route!=='work' || api.engine!=='flow' || current) return;
      const root = api.roots['flow-host'], list = root.querySelector('.product-list');
      if (list && from.listTop!=null) list.scrollTop = from.listTop;
      document.getElementById('content').scrollTop = from.comparison?.scroll ?? from.top;
      const compare = root.querySelector('.cr-selection > [data-cw=compare]');
      if (from.comparison && compare) return open(root,compare,from);
      const button = root.querySelector('[data-configure-method="'+from.id+'"]');
      button?.focus({preventScroll:true});
      button?.scrollIntoView({block:'nearest',behavior:'instant'});
    }));
  });
  document.addEventListener('ui-language-change',()=>current?.refresh());
  window.FCCampaignReview = {mount,detailsHTML,focusProduct:index=>current?.focusProduct(index)??false};
})();
