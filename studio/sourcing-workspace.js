// Native controls own supplier selections, query state, quote drafts and cost calculations.
(() => {
  'use strict';
  const cssURL = new URL('sourcing-workspace.css', document.currentScript.src).href;
  const modes = new Map();
  const costTabs = new Map();
  const observers = new WeakMap();
  const paintKeys = new WeakMap();
  const nativeButtons = new WeakMap();
  let scheduled = false;
  const t = (zh, en) => window.OperationsUI?.L(zh, en) ?? zh;
  const fmt = n => n != null && n !== '' && Number.isFinite(Number(n))
    ? new Intl.NumberFormat(window.UII18n?.locale || 'zh-Hans', {maximumFractionDigits: 2}).format(Number(n)) : '—';
  // 原报价表单沿用现有输入框。切换语言只更新标签，保留未提交的报价。
  function costLabel(node, [zh,en]) {
    node.dataset.noI18n = '';
    node.dataset.scZh = zh;
    node.dataset.scEn = en;
    node.textContent = t(zh,en);
  }
  function translateCosts(root) {
    for (const node of root.querySelectorAll('[data-sc-zh]')) {
      node.textContent = t(node.dataset.scZh,node.dataset.scEn);
    }
    root.querySelector('.sc-calculator .sc-switch')?.setAttribute('aria-label',t('成本參數','Cost inputs'));
  }
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (Array.isArray(text)) costLabel(node,text);
    else if (text != null) node.textContent = text;
    return node;
  };
  const image = (url, cls) => {
    if (!url) return null;
    const img = el('img', cls);
    img.src = url;
    img.alt = '';
    img.loading = 'lazy';
    img.addEventListener('error', () => img.remove(), {once: true});
    return img;
  };
  const icons = {
    sources:'M3 20h18M4 20V9l6 3V8l6 3V4h3l1 16M7 16h1m3 0h1m3 0h1',
    coins:'M3 7c0-4 13-4 13 0s-13 4-13 0m0 0v4c0 4 13 4 13 0V7m-13 4v4c0 2 4 3 8 3m4-2c0-3 7-3 7 0s-7 3-7 0m0 0v3c0 3 7 3 7 0v-3',
    tiers:'M3 18h6v-5h6V8h6M3 5v16h18', grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    table:'M3 4h18v16H3zM3 9h18M3 14h18M10 4v16', box:'m3 7 9-4 9 4-9 4zM3 7v10l9 4 9-4V7m-9 4v10',
    settings:'M4 6h8m5 0h3M4 12h2m5 0h9M4 18h10m5 0h1M12 3v6M7 9v6m9 0v6',
    external:'M6 18 18 6M6 6h12v12',
    check:'m4 12 5 5L20 6'
  };
  function icon(key) {
    const node = el('span','sc-icon');
    node.setAttribute('aria-hidden','true');
    node.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="' + icons[key] + '"/></svg>';
    return node;
  }
  function btn(text, callback, cls) {
    const node = el('button', cls, text);
    node.type = 'button';
    node.addEventListener('click', callback);
    return node;
  }
  function panelTitle(glyph, title) {
    const heading = el('h3','sc-heading');
    heading.append(icon(glyph), el('span','',title));
    return heading;
  }
  function sheet(scope) {
    if (!scope || scope.querySelector('link[data-sc-style]')) return;
    const link = el('link');
    link.rel = 'stylesheet';
    link.href = cssURL;
    link.dataset.scStyle = '';
    scope.append(link);
  }
  function watch(scope, subtree = false) {
    if (!scope || observers.has(scope)) return;
    const observer = new MutationObserver(schedule);
    observer.observe(scope, {childList:true, subtree});
    observers.set(scope, observer);
  }
  function schedule() {
    if (scheduled || window.Integration?.route !== 'cost') return;
    scheduled = true;
    requestAnimationFrame(() => { scheduled = false; refresh(); });
  }
  function tabs(target, choices, current, change) {
    target.setAttribute('role','group');
    for (const [key,text,glyph] of choices) {
      const button = btn(text, () => change(key));
      if (glyph) button.prepend(icon(glyph));
      button.dataset.scTab = key;
      button.setAttribute('aria-pressed', String(key === current));
      target.append(button);
    }
  }
  const finite = n => typeof n === 'number' && Number.isFinite(n);
  function stat(label, amount, unit, tone = '') {
    const box = el('div','sc-stat ' + tone);
    box.append(el('span','',label), el('strong','',amount));
    if (unit) box.append(el('small','',unit));
    return box;
  }
  function tiers(steps, currency, selected, unit) {
    const group = el('div','sc-tiers');
    const applicable = [...steps].reverse().find(tier => Number(tier.qty) <= selected);
    for (const tier of steps) {
      const item = el('span',tier === applicable ? 'sc-tier sc-current' : 'sc-tier');
      item.append(el('small','',fmt(tier.qty) + '+ ' + unit),el('b','',currency + ' ' + fmt(tier.price)));
      group.append(item);
    }
    return group;
  }
  function breakdown(cost, data) {
    const drawing = el('figure','sc-composition');
    drawing.append(panelTitle('tiers',['單件到貨成本','Landed cost / unit']));
    const line = el('div','sc-cost-total');
    line.append(el('strong','',fmt(cost.landed)),el('small','','CNY'));
    drawing.append(line);
    const parts = [
      [['採購','Purchase'],cost.cost,'purchase'],[['運費','Freight'],data.freight,'freight'],
      [['包裝','Packaging'],data.pack,'pack'],[['稅費','Tax'],data.customs,'tax'],[['退稅抵減','Rebate deduction'],data.rebate ?? 0,'rebate']
    ];
    const stack = el('div','sc-stack');
    stack.setAttribute('aria-hidden','true');
    const key = el('ul','sc-legend');
    for (const [label,value,part] of parts) {
      const amount = value === null || value === '' || value === undefined ? null : Number(value);
      if (amount > 0 && part !== 'rebate') {
        const bar = el('i','sc-' + part);
        bar.style.flexGrow = String(amount);
        stack.append(bar);
      }
      const row = el('li');
      row.append(el('i','sc-' + part),el('span','',label),el('b','',fmt(part === 'rebate' && amount > 0 ? -amount : amount)));
      key.append(row);
    }
    drawing.append(stack,key);
    return drawing;
  }
  // Retain the actual input and button elements and their native listeners.
  function inlineForm(group) {
    if (!group?.matches('details')) return group;
    const section = el('section',group.className);
    if (group.id) section.id = group.id;
    const title = group.querySelector(':scope > summary');
    if (title) title.replaceWith(el('h3','sc-inline-heading',title.textContent));
    section.append(...group.childNodes);
    group.replaceWith(section);
    return section;
  }
  function paintSingle(root, I) {
    const app = root?.querySelector('#app');
    const form = inlineForm(app?.querySelector('#quoteform'));
    if (!form || form.dataset.scSingle) return;
    const offersPanel = form.closest('.panel');
    const calculator = app.querySelector('#qty')?.closest('.panel');
    const fields = calculator?.querySelector(':scope > .fields');
    const snapshot = I.bridge.a.summary();
    if (!offersPanel || !fields || !snapshot?.project || !snapshot?.cost) return;
    form.dataset.scSingle = 'ready';
    const {project, cost, product} = snapshot;
    const current = I.current?.();
    const productKey = current?.id || product.name;
    offersPanel.classList.add('sc-offers');
    calculator.classList.add('sc-calculator');
    const title = offersPanel.querySelector('h2');
    title?.prepend(icon('sources'));
    const firstAction = offersPanel.querySelector('[data-act="live"]')?.closest('.buttons');
    if (firstAction) firstAction.classList.add('sc-query-actions');
    // The native engine prepends illustrative suppliers before the saved quote records.
    // Keep its real selection indices intact when displaying the recorded quotes.
    const seedCount = product?.offers?.length || 0;
    const selected = Number(project.offer) || 0;
    calculator.toggleAttribute('data-sc-seed-cost', selected < seedCount);
    const liveInfo = offersPanel.querySelector('#liveinfo');
    if (liveInfo && !project.searchNote) liveInfo.hidden = true;
    for (const button of offersPanel.querySelectorAll('button[data-offer]')) {
      const index = Number(button.dataset.offer);
      const card = button.closest('.item');
      if (index < seedCount) {
        if (card) card.hidden = true;
        continue;
      }
      const quote = project.quotes?.[index - seedCount];
      if (!quote || !card) continue;
      card.classList.add('sc-offer');
      if (Number(project.offer) === Number(button.dataset.offer)) card.classList.add('sc-selected');
      const steps = [{qty:quote.onlyQty || quote.moq,price:quote.low}];
      if (quote.bulk) steps.push({qty:quote.bulk, price:quote.high});
      const unit = t('件','units');
      const row = tiers(steps,'CNY',quote.onlyQty && Number(project.qty) !== Number(quote.onlyQty) ? -1 : Number(project.qty), unit);
      if (quote.onlyQty) {
        row.querySelector('small').textContent = t('限 ','Only ') + fmt(quote.onlyQty) + ' ' + unit;
      }
      card.querySelector(':scope > p')?.setAttribute('hidden','');
      card.append(row);
    }
    const overview = el('div','sc-single-dashboard');
    const facts = el('div','sc-totals');
    facts.append(stat(['首批備貨資金','Batch capital'],fmt(cost.capital),'CNY','sc-cash'),
      stat(['每件推廣空間','Marketing margin / unit'],fmt(cost.margin),'CNY',cost.margin < 0 ? 'sc-loss' : 'sc-margin'));
    overview.append(breakdown(cost,project),facts);
    const calcTitle = calculator.querySelector('h2');
    calcTitle?.prepend(icon('coins'));
    if (calcTitle) calcTitle.after(overview); else calculator.prepend(overview);
    const groups = [
      ['scale',['數量與售價','Quantity & price'],['qty','retail','fx']],
      ['delivery',['到貨費用','Landed fees'],['freight','pack','customs','rebate']],
      ['selling',['銷售費用','Selling fees'],['fee','loss','fixed']]
    ];
    const nav = el('div','sc-switch');
    nav.dataset.noI18n = '';
    nav.setAttribute('aria-label',t('成本參數','Cost inputs'));
    let previous, reveal;
    const switchTo = key => {
      if (key === previous) return;
      costTabs.set(productKey,key);
      const ids = groups.find(row => row[0] === key)[2];
      for (const input of fields.querySelectorAll('input')) {
        const field = input.closest('label');
        if (field && groups.some(row => row[2].includes(input.id))) field.hidden = !ids.includes(input.id);
      }
      for (const button of nav.querySelectorAll('button')) button.setAttribute('aria-pressed',String(button.dataset.scTab === key));
      // Only an explicit group change should move the fields, never an input update or re-render.
      reveal?.cancel();
      if (previous && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const offset = groups.findIndex(g => g[0] === key) > groups.findIndex(g => g[0] === previous) ? 6 : -6;
        reveal = fields.animate?.([{opacity:.45,transform:'translateX(' + offset + 'px)'},{opacity:1,transform:'none'}],
          {duration:165,easing:'cubic-bezier(.2,.7,.2,1)'});
      }
      previous = key;
    };
    const active = costTabs.get(productKey) || 'scale';
    tabs(nav, groups.map(([key,name]) => [key,name]), active, switchTo);
    fields.before(nav);
    switchTo(active);
    if (finite(cost.margin) && finite(cost.rev)) {
      const detail = el('dl','sc-equation');
      for (const [label,value] of [[['銷售收入','Sales revenue'],cost.rev],[['平台費','Platform fees'],cost.rev * Number(project.fee) / 100],
        [['售後預留','After-sales reserve'],project.loss],[['固定費分攤','Fixed cost / unit'],Number(project.fixed) / Number(project.qty)]]) {
        const item = el('div'); item.append(el('dt','',label),el('dd','','CNY ' + fmt(value))); detail.append(item);
      }
      fields.after(detail);
    }
  }

  // The integrated mainline calculator owns these exact nodes, its scoped draft and offer prices.
  function quickDashboard(root) {
    const view = root?.querySelector('[data-quick-cost]');
    const quotes = view?.querySelector('[data-cost-quotes]');
    if (!view || !quotes || view.dataset.scQuick) return;
    const hero = view.querySelector('[data-cost-hero]');
    const metrics = view.querySelector('.quick-metrics');
    const breakdown = view.querySelector('[data-cost-breakdown]');
    const heading = view.querySelector('.quick-heading');
    const controls = view.querySelector('.quick-controls');
    if (!hero || !metrics || !breakdown || !heading || !controls) return;
    view.dataset.scQuick = 'true';
    const summary = el('div','sc-quick-overview');
    heading.after(summary);
    summary.append(heading,hero,metrics);
    // Preserve the native disclosure order. The locale switch saves open details by index.
    controls.append(breakdown);
    heading.append(el('small','sc-demo',['公開演示 · 參數為試算值','Public demo · Illustrative inputs']));
    // The text arrow has no glyph in some locale fonts. Keep the original link and label.
    function sourceLinks() {
      for (const link of quotes.querySelectorAll('.quick-quote-links a[target="_blank"]')) {
        if (!link.textContent.endsWith(' ↗')) continue;
        link.textContent = link.textContent.slice(0,-2);
        link.append(icon('external'));
      }
    }
    new MutationObserver(sourceLinks).observe(quotes,{childList:true});
    sourceLinks();
    // Price edits, manual switches, and newly loaded quotes all update aria-valuetext.
    // Observe the range controls rather than listening to every input in the workspace.
    const ranges = [...controls.querySelectorAll('[data-cost-range]')];
    function paintRanges() {
      for (const range of ranges) {
        const fraction = (range.valueAsNumber - range.min) / (range.max - range.min);
        range.style.setProperty('--sc-fill', 100 * fraction + '%');
      }
    }
    const progress = new MutationObserver(paintRanges);
    for (const range of ranges) progress.observe(range,{attributeFilter:['aria-valuetext','max']});
    paintRanges();
  }

  function emptyBatch(view) {
    if (view.dataset.scEmpty) return;
    view.dataset.scEmpty = 'true';
    const native = view.querySelector('[data-op="to-research"]');
    const heading = view.querySelector('h2');
    if (!native || !heading) return;
    heading.textContent = t('批次比價','Compare a batch');
    heading.prepend(icon('sources'));
    native.textContent = t('選擇商品','Choose products');
    view.querySelector(':scope > p')?.setAttribute('hidden','');
  }

  function batchSummary(view,batch,S) {
    const native = view.querySelector('.compact-capital');
    if (!native) return;
    const quantities = new Map();
    let ready = 0;
    for (const id of batch.productIds) {
      const snap = batch.snapshots?.[id];
      if (!snap?.quote || !S.freshSnapshot(id) || !S.result(snap.quote,id).complete || snap.costComplete === false || !finite(snap.cost?.spend)) continue;
      ready += 1;
      quantities.set(snap.cost.currency,(quantities.get(snap.cost.currency) || 0) + snap.cost.spend);
    }
    const key = JSON.stringify([window.UII18n?.locale,batch.id,batch.productIds,ready,[...quantities],batch.budget]);
    if (paintKeys.get(native) === key && native.previousElementSibling?.classList.contains('sc-batch-summary')) return;
    paintKeys.set(native, key);
    document.querySelectorAll('.sc-batch-summary').forEach(node => node.remove());
    const summary = el('div','sc-batch-summary');
    const selected = el('div','sc-progress');
    const ring = el('div','sc-ring');
    ring.style.setProperty('--sc-pct',String(Math.round(ready / batch.productIds.length * 100)) + '%');
    ring.append(el('b','',fmt(ready) + '/' + fmt(batch.productIds.length)));
    selected.append(ring,el('span','',t('已核成本','Costs confirmed')));
    summary.append(selected);
    if (quantities.size) {
      for (const [currency,amount] of quantities) {
        const metric = stat(ready === batch.productIds.length ? t('採購資金','Procurement capital') : t('已知資金小計','Known subtotal'),fmt(amount),currency);
        if (currency === 'CNY' && batch.budget != null && amount > batch.budget) metric.append(el('small','sc-over-budget',t('超出預算','Over budget')));
        summary.append(metric);
      }
    } else summary.append(stat(t('採購資金','Procurement capital'),'—', t('待核報價','Awaiting confirmed costs')));
    if (batch.budget != null && finite(Number(batch.budget))) summary.append(stat(t('批次預算','Batch budget'),fmt(batch.budget),'CNY'));
    native.before(summary);
  }
  function readQuotes(scope,pid,S,O) {
    const data = window.FlowSourcing?.current?.(pid) || O.data().quotes.filter(q => q.productId === pid);
    const result = [];
    for (const cell of scope.querySelectorAll('.source-compare thead th')) {
      const source = cell.querySelector('[data-compact="source"]');
      if (!source) continue;
      const quote = data.find(q => q.id === source.dataset.id);
      if (!quote) continue;
      const summary = Array.from(scope.querySelectorAll('[data-source-summary]')).find(el => el.dataset.sourceSummary === quote.id);
      const choose = summary?.querySelector('[data-source-select]');
      const calculation = S.result(quote,pid);
      const state = S.view(pid);
      const q = {...quote,...state.details?.[quote.id]};
      const textNode = [...(cell.querySelector('label')?.childNodes || [])].find(node => node.nodeType === 3 && node.textContent.trim());
      const status = summary?.querySelector('p,.ops-badge')?.textContent;
      const reason = !calculation.valid && calculation.reason ? window.OperationsUI?.errorText?.(calculation.reason) : '';
      result.push({q, source, choose, title:textNode?.textContent.trim() || q.supplier, origin:cell.querySelector('small')?.textContent,
        status, reason, calculation, key:q.id});
    }
    return result;
  }
  function quoteCard(record, qty) {
    const {q,source,choose,title,origin,status,reason,calculation:c} = record;
    const card = el('article','sc-quote-card');
    const header = el('header');
    const pic = /^(?:https?:\/\/|data:image\/(png|jpeg|webp);base64,)/i.test(q.sourceImage || '') ? image(q.sourceImage,'sc-quote-pic') : null;
    header.append(pic || icon('sources'));
    const caption = el('div');
    caption.append(el('h4','',title));
    if (origin) caption.append(el('small','',origin));
    header.append(caption);
    card.append(header);
    const amount = el('div','sc-quote-price');
    amount.append(el('span','',t('適用單價','Unit price')),el('strong','',c.valid ? fmt(c.unit) : '—'),
      el('small','',[q.currency,q.purchaseUnit].filter(Boolean).join(' / ')));
    card.append(amount);
    if (q.tiers?.length) card.append(tiers(q.tiers,q.currency,c.valid ? qty : -1,q.purchaseUnit || ''));
    const metrics = el('dl','sc-quote-facts');
    for (const [label,value] of [[t('起訂量','MOQ'),fmt(q.moq) + (q.purchaseUnit ? ' ' + q.purchaseUnit : '')],
      [t('單位到貨成本','Landed / unit'),c.valid && c.complete ? q.currency + ' ' + fmt(c.landed) : '—'],
      [t('採購資金','Capital'),c.valid && c.complete ? q.currency + ' ' + fmt(c.spend) : '—']]) {
      const row = el('div');
      row.append(el('dt','',label),el('dd','',value));metrics.append(row);
    }
    card.append(metrics);
    if (status || reason || !c.complete) card.append(el('small','sc-quote-status',status || reason || t('費用待補','Incomplete fees')));
    const actions = el('footer');
    const details = btn(t('報價明細','Quote details'),() => nativeButtons.get(details)?.click());
    nativeButtons.set(details,source);
    actions.append(details);
    if (choose) {
      const pick = btn(choose.textContent,() => nativeButtons.get(pick)?.click(),'sc-primary');
      nativeButtons.set(pick,choose); pick.disabled = choose.disabled; actions.append(pick);
    }
    card.append(actions);
    return card;
  }
  function compare(scope,batch,S,O) {
    const pid = scope.dataset.sourceProduct;
    const frame = scope.querySelector('.source-compare-frame');
    if (!frame || !pid) return;
    const records = readQuotes(scope,pid,S,O);
    const state = S.view(pid);
    const context = batch.id + '|' + pid;
    const prior = modes.get(context);
    const active = state.differences ? 'table' : prior || 'cards';
    const key = JSON.stringify([window.UII18n?.locale,pid,state.qty,active,records.map(({q,calculation:c,status,origin,title,reason,choose}) =>
      [q.id,title,origin,status,reason,q.tiers,q.moq,q.sourceImage,q.currency,q.purchaseUnit,c.valid,c.complete,c.unit,c.landed,c.spend,choose?.textContent,choose?.disabled])]);
    const section = scope.querySelector('.sc-comparison');
    if (section && paintKeys.get(scope) === key) {
      // The original quantity listener can replace controls without changing their displayed values.
      for (const [i,card] of [...section.querySelectorAll('.sc-quote-card')].entries()) {
        const buttons = card.querySelectorAll('footer button');
        nativeButtons.set(buttons[0],records[i].source);
        if (buttons[1]) nativeButtons.set(buttons[1],records[i].choose);
      }
      return;
    }
    paintKeys.set(scope,key);
    const activeElement = document.activeElement;
    const previousTab = section?.contains(activeElement) ? activeElement?.dataset.scTab : null;
    const board = el('section','sc-comparison');
    const row = el('div','sc-compare-head');
    row.append(panelTitle('sources',t('供應商報價','Supplier quotes')));
    const nav = el('div','sc-switch');
    nav.setAttribute('aria-label',t('報價顯示方式','Quote view'));
    tabs(nav, [['cards',t('並排比較','Compare'),'grid'],['table',t('指標表','Metrics'),'table']], active, next => {
      modes.set(context,next);
      if (next === 'cards' && state.differences) {
        const checkbox = scope.querySelector('[data-source-diff]');
        checkbox?.click();
      }
      compare(scope,batch,S,O);
    });
    row.append(nav); board.append(row);
    const grid = el('div','sc-card-grid');
    if (active === 'cards') {
      records.forEach(record => grid.append(quoteCard(record,Number(state.qty))));
      if (!records.length) {
        const empty = el('div','sc-no-quotes');
        empty.append(icon('tiers'),el('strong','',t('尚無比較報價','No quotes to compare')));
        const change = btn(t('選擇比較來源','Choose comparison sources'),() => nav.querySelector('[data-sc-tab="table"]').click());
        empty.append(change);grid.append(empty);
      }
      board.append(grid);
    }
    scope.dataset.scMode = active;
    if (section) section.replaceWith(board);
    else {
      const anchor = scope.querySelector('.source-controls') || frame;
      anchor.before(board);
    }
    if (previousTab) board.querySelector('[data-sc-tab="' + previousTab + '"]')?.focus({preventScroll:true});
  }
  // 竞品使用独立容器。调价、切换报价、保存试算都不应重建竞品卡或关闭详情。
  function costCompetitors(trial,I) {
    const hub = window.FCHub, item = I.current();
    const area = trial.querySelector('#app');
    if (!hub?.ready || !area || !item || I.engine !== 'trial') return;
    const quick = area.querySelector('[data-quick-cost]');
    if (window.FCStaticDemo && !quick) return;
    const channel = FCStoreListings.editorPlatform();
    const key = JSON.stringify([item.id,channel,window.UII18n?.locale,I.db().context?.market]);
    const old = area.querySelector('[data-cost-competitors]');
    if (old?.dataset.costCompetitors === key && old.costView === quick) {
      if (quick && quick.nextElementSibling !== old) quick.after(old);
      return;
    }
    const section = document.createElement('section');
    section.costView = quick;
    section.dataset.costCompetitors = key;
    section.dataset.platform = channel;
    section.dataset.sku = item.sku;
    section.dataset.noI18n = '';
    const {make,t,button} = window.FCCompetitorUI;
    const title = t('竞品分析','Competitor analysis');
    section.setAttribute('aria-label',title);
    const root = section.attachShadow({mode:'open'});
    const css = make('link');
    css.rel = 'stylesheet';
    css.href = new URL('listing-competitor-view.css',cssURL).href;
    const head = make('header','cmp-cost-head');
    const tabs = make('div','cmp-platforms');
    tabs.setAttribute('role','group');
    tabs.setAttribute('aria-label',t('竞品平台','Competitor platform'));
    for (const [code,label] of [['amazon','Amazon'],['tiktok','TikTok Shop']]) {
      const tab = button('',label,()=>{
        if (code === channel || !FCStoreListings.switchPlatform(code,null)) return;
        costCompetitors(trial,I);
        area.querySelector('[data-cost-competitors]')?.shadowRoot
          .querySelector('[data-cost-platform="'+code+'"]')?.focus({preventScroll:true});
      });
      tab.dataset.costPlatform = code;
      tab.setAttribute('aria-pressed',String(channel === code));
      tabs.append(tab);
    }
    head.append(make('h2','cmp-heading',title),tabs);
    const container = make('div','cmp-cost-body');
    root.append(css,head);
    if (quick?.mountPricing) {
      const pricing = make('section','cmp-pricing');
      pricing.dataset.pricingPanel = '';
      root.append(pricing);
      const select = quick.mountPricing(pricing,channel);
      container.addEventListener('fc-competitor-selection', event => select(event.detail));
    }
    root.append(container);
    old?.remove();
    if (quick) quick.after(section);
    else area.append(section);
    async function load() {
      const status = make('p','cmp-status',t('正在读取竞品…','Loading competitors…'));
      status.setAttribute('role','status');
      container.replaceChildren(status);
      try {
        await hub.costCompetitors(container,item,channel);
        if (!old && hub.costTarget === item.id && section.isConnected) {
          section.scrollIntoView({block:'start',behavior:'instant'});
        }
      } catch (error) {
        if (!section.isConnected) return;
        console.warn('Competitors:',error.message);
        status.textContent = t('暂时无法读取竞品。','Competitors are unavailable. ');
        status.append(button('cmp-retry',t('重试','Retry'),load));
      }
    }
    load();
  }
  function refresh() {
    const I = window.Integration;
    if (!I || I.route !== 'cost' || !I.roots) return;
    const trial = I.roots['trial-host'];
    sheet(document.head); sheet(trial);
    if (trial) {
      trial.host.setAttribute('data-sc-cost','');
      watch(trial.querySelector('#app'));
      const head = trial.querySelector('#app > .head');
      if (head && !head.classList.contains('sc-single-title')) {
        head.classList.add('sc-single-title');
        const img = image(I.current?.()?.image,'sc-product-image');
        if (img) head.prepend(img);
        // Preserve the complete listing for inspection. Compact historical titles come from
        // the selected record, never by splitting translated or user-provided names.
        const title = head.querySelector('h1');
        if (!window.FCStaticDemo && title && title.textContent.length > 80) {
          const record = window.NativeBackend?.record?.(I.current?.()?.id);
          const asin = record?.selectionRef?.sourceAsin;
          if (record?.sourceMode === 'historical' && record.productType && asin && record.month) {
            const identity = el('span','sc-record');
            const source = el('small','',['美國 Amazon · 歷史樣本 ' + record.month,'Amazon US · Historical sample ' + record.month]);
            identity.append(el('span','',record.productType),source,el('small','','ASIN ' + asin));
            const listing = el('span','sc-record-listing');
            listing.append(...title.childNodes);
            title.append(identity,listing);
          }
          const toggle = btn(null, () => {
            const expanded = toggle.getAttribute('aria-expanded') !== 'true';
            toggle.setAttribute('aria-expanded', String(expanded));
            costLabel(toggle, expanded ? ['收起標題','Collapse title'] : ['完整標題','Full title']);
          }, 'sc-title-toggle');
          costLabel(toggle, ['完整標題','Full title']);
          title.id ||= 'sc-product-title';
          toggle.setAttribute('aria-controls', title.id);
          toggle.setAttribute('aria-expanded', 'false');
          head.append(toggle);
        }
      }
      if (window.FCStaticDemo) {
        quickDashboard(trial);
        costCompetitors(trial,I);
        return;
      }
      paintSingle(trial,I);
      costCompetitors(trial,I);
    }
    const panel = document.querySelector('#ops-panel');
    // Locale updates can reinsert the batch panel ahead of the live search.
    // Keep the same reading order without rebuilding or interrupting the draft.
    const live = document.querySelector('#ops-panel ~ #native-live-sourcing');
    if (live && !live.contains(document.activeElement)) panel.before(live);
    watch(panel);
    watch(document.querySelector('#content'));
    const view = panel?.querySelector('.sourcing-v6');
    if (!view) return;
    const O = window.Operations, S = window.SourcingCompare;
    const batch = O?.activeBatch();
    if (!batch?.productIds?.length) {emptyBatch(view);return}
    if (!S || !view.classList.contains('compact-sourcing')) return;
    batchSummary(view,batch,S);
    const scope = view.querySelector('[data-source-product]');
    if (scope) compare(scope,batch,S,O);
    watch(scope?.querySelector('.source-compare-frame'),true);
  }
  function onRoute(event) {
    const I = window.Integration;
    I?.roots?.['trial-host']?.host.toggleAttribute('data-sc-cost',I.route === 'cost');
    if (I?.route === 'cost') {
      if (event?.type === 'ui-language-change') translateCosts(I.roots['trial-host']);
      refresh();schedule();
    }
  }
  ['DOMContentLoaded','integration-route-change','flow-basic-ready','fc-studio-ready','ui-language-change'].forEach(name => document.addEventListener(name,onRoute));
  document.addEventListener('input',event => {
    if (event.target.matches?.('[data-source-qty],[data-source-fee]')) schedule();
  });
  onRoute();
})();
