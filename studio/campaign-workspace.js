// Native campaign engines own the data, filters, route history and save operations.
(() => {
  'use strict';
  const sheet = new URL('campaign-workspace.css',document.currentScript.src);
  const label = (zh,en) => window.FCStoreListings.text(zh,en);
  const app = () => window.Integration;
  const productsOpen = {trial:false,flow:true};
  let watched, observer;
  let entered = '', entryFrame, promoObserver;
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');

  // Mark only the nodes present on entry. A selection, filter or draft change can
  // replace the entire engine's markup without replaying the entrance animation.
  function enter() {
    const {route,engine,roots} = app();
    const promo = route === 'work' && window.FlowPromotionBranch?.active;
    const view = promo ? 'promo' : route === 'work' ? engine : route;
    if (view === entered) return;
    entered = view;
    cancelAnimationFrame(entryFrame);
    const cards = {
      trial:'.store-catalog, .tree-branch',
      flow:'.stat-card, .product-panel, .branch',
      plans:'.campaign-plans .section-card',
      sources:'.source-grid',
      promo:'#promotion-branch .promo-editor, #promotion-branch .promo-results',
    }[view];
    if (!cards || !motion.matches) return;
    const root = promo ? document : roots[engine+'-host'];
    entryFrame = requestAnimationFrame(() => {
      if (!motion.matches) return;
      root?.querySelectorAll(cards).forEach(card => {
        card.dataset.campaignEnter = '';
        function done(event) {
          if (event.target !== card || event.animationName !== 'campaign-card-in') return;
          card.removeEventListener('animationend',done);
          card.removeEventListener('animationcancel',done);
          delete card.dataset.campaignEnter;
        }
        card.addEventListener('animationend',done);
        card.addEventListener('animationcancel',done);
      });
    });
  }

  function styles(root) {
    if (!root || root.querySelector('[data-campaign-styles]')) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = sheet.href;
    link.dataset.campaignStyles = '';
    root.append(link);
  }

  function action(name,run) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.noI18n = '';
    button.className = name;
    button.addEventListener('click',run);
    return button;
  }

  // Keep the native controls and event handlers. Only group the product and
  // destination together, in the same order as the keyboard focus path.
  function singleHeader(root) {
    const map = root.querySelector('.rollout-map');
    if (!map) return;
    const empty = root.querySelector('.rollout-empty');
    if (empty) {
      empty.dataset.noI18n = '';
      empty.textContent = label('勾选推广方式后，在此核对方案。','Select promotion methods to review your plan here.');
    }
    const plan = root.querySelector('.rollout-summary-heading h2');
    if (plan) {
      plan.dataset.noI18n = '';
      plan.textContent = label('本次投流方案','Current campaign');
    }
    const product = map.querySelector('.tree-root');
    const title = map.querySelector('.map-toolbar');
    const market = title?.querySelector('.workspace-market');
    if (product && market) {
      title.before(product);
      product.append(market);
    }
    if (!title) return;
    let summary = title.querySelector('.method-count');
    if (!summary) {
      summary = document.createElement('span');
      summary.className = 'method-count';
      summary.dataset.noI18n = '';
      summary.setAttribute('aria-live','polite');
      title.append(summary);
    }
    const n = map.querySelectorAll('.tree-tactic input:checked').length;
    summary.textContent = label('已选 ' + n + ' 项',n + ' selected');
    const heading = title.querySelector('h2');
    if (heading) {
      heading.dataset.noI18n = '';
      heading.textContent = label('推广方式','Promotion methods');
    }
  }

  // The brief can own the workflow links after a method is selected.
  // In that state, provide shortcuts to the existing controls in the inspector.
  // Leave the brief and the native handlers intact, including on smaller screens.
  const toolsOpen = {trial:false,flow:false};
  function disclosure(root,panel,engine) {
    let button = panel.querySelector('.campaign-related');
    const refresh = () => {
      if (!panel.isConnected) return;
      const open = toolsOpen[engine];
      button.setAttribute('aria-expanded',String(open));
      panel.querySelector('.campaign-shortcuts')?.remove();
      if (!open || panel.querySelector('[data-workflow-links]')) return;
      const originals = root.querySelectorAll('[data-listing-brief] [data-workflow-links] button');
      if (!originals.length) return;
      const shortcuts = document.createElement('div');
      shortcuts.className = 'listing-actions campaign-shortcuts';
      for (const original of originals) {
        const entry = action('campaign-shortcut',() => original.click());
        entry.textContent = original.textContent;
        entry.disabled = original.disabled;
        shortcuts.append(entry);
      }
      button.after(shortcuts);
    };
    if (!button) {
      button = action('campaign-related',() => {
        toolsOpen[engine] = !toolsOpen[engine];
        refresh();
      });
      panel.append(button);
    }
    button.textContent = label('上架、排期与复盘','Listing, schedule & reporting');
    button.setAttribute('aria-expanded',String(toolsOpen[engine]));
    if (toolsOpen[engine]) requestAnimationFrame(refresh);
  }

  // Read the live date inputs, not the saved draft. UTC date values avoid DST
  // shifts. A missing/invalid date or budget must never look like a quotation.
  function schedule(panel) {
    const budget = panel.querySelector('#budget');
    const [from,to] = panel.querySelectorAll('.date-pair input');
    if (!budget || !to) return;
    const unit = budget.closest('.input-unit')?.querySelector('span');
    if (unit) {
      unit.dataset.noI18n = '';
      unit.textContent = label('USD / 天','USD / day');
    }
    let forecast = panel.querySelector('.campaign-estimate');
    if (!forecast) {
      forecast = document.createElement('output');
      forecast.className = 'campaign-estimate';
      forecast.dataset.noI18n = '';
      forecast.innerHTML = '<span></span><strong></strong>';
      to.closest('.field').after(forecast);
      panel.addEventListener('input',e => {
        if (e.target === budget || e.target === from || e.target === to) {
          const old = forecast.lastElementChild.textContent;
          update();
          if (old !== forecast.lastElementChild.textContent) feedback(forecast.lastElementChild,'amount');
        }
      });
    }
    function update() {
      const days = 1 + (to.valueAsNumber-from.valueAsNumber)/86400000;
      const total = budget.valueAsNumber*days;
      const valid = days >= 1 && budget.validity.valid && Number.isFinite(total) && total > 0;
      const copy = valid ? label('计划预算 · '+days+' 天','Planned · '+days+(days===1?' day':' days')) :
        label('请核对日预算和日期','Check daily budget and dates');
      const amount = valid ? new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',
        minimumFractionDigits:0,maximumFractionDigits:2}).format(total) : '—';
      forecast.firstElementChild.textContent = copy;
      forecast.lastElementChild.textContent = amount;
    }
    update();
  }

  // This small route map is also an index. Each destination is bound to the
  // corresponding live group, including a merchant's chosen third platform.
  function channelMap(root,panel) {
    const branches = Array.from(root.querySelectorAll('.tree-branch'));
    if (branches.length !== 3) return;
    let chart = panel.querySelector('.campaign-network');
    if (!chart) {
      chart = document.createElement('div');
      chart.className = 'campaign-network';
      chart.dataset.noI18n = '';
      chart.innerHTML = '<svg viewBox="0 0 300 72" preserveAspectRatio="none" aria-hidden="true">'+
        '<path d="M150 0 V14 C150 44 50 23 50 72"/><path d="M150 0 V72"/><path d="M150 0 V14 C150 44 250 23 250 72"/></svg>';
      const image = root.querySelector('.tree-root img')?.cloneNode();
      if (image) {
        image.removeAttribute('id');
        image.alt = '';
        chart.prepend(image);
      }
      panel.querySelector('.rollout-summary-heading')?.after(chart);
    }
    const paths = chart.querySelectorAll('path');
    branches.forEach((branch,index) => {
      const mark = branch.querySelector('.branch-mark');
      const name = branch.querySelector('.native-picker select')?.selectedOptions[0]?.textContent ||
        branch.querySelector('h3')?.textContent || '';
      const count = branch.querySelectorAll('input:checked').length;
      let button = chart.querySelectorAll('button')[index];
      if (!button) {
        button = action('campaign-node',() => {
          const first = branch.querySelector('.tree-tactic input,.tree-config');
          first?.focus({preventScroll:true});
          branch.scrollIntoView({block:'nearest',behavior:motion.matches?'smooth':'instant'});
        });
        if (mark) button.append(mark.cloneNode(true));
        button.append(document.createElement('small'));
        chart.append(button);
      }
      paths[index].classList.toggle('connected',count>0);
      button.classList.toggle('connected',count>0);
      button.lastElementChild.textContent = name + (count ? ' · '+count : '');
      button.title = label('定位到 ','Jump to ')+name;
    });
  }

  function desktopLayout(root,engine) {
    const single = engine === 'trial';
    const panel = root.querySelector(single ? '.rollout-summary' : '.config-panel');
    if (!panel) return;
    disclosure(root,panel,engine);
    if (single) {
      channelMap(root,panel);
    } else {
      const header = root.querySelector('.map-card .map-toolbar');
      const current = root.querySelector('.map-canvas > .map-root');
      if (current && header) header.before(current);
      // Use the engine's full selection, including items hidden by filters.
      const summary = root.querySelector('.map-card .map-root');
      const count = Number(summary?.querySelector('.root-bottom span')?.textContent.match(/\d+/)?.[0]);
      const caption = summary?.querySelector('.root-sku');
      if (caption && count > 1) {
        caption.dataset.noI18n = '';
        const more = count - 1;
        caption.textContent = label('另有 '+more+' 件商品共同配置',
          'Shared settings with '+more+(more === 1 ? ' other product' : ' other products'));
      }
      schedule(panel);
    }
  }

  function controls() {
    const {route,engine,roots} = app();
    if (route !== 'work') return;
    const root = roots[engine+'-host'], single = engine === 'trial';
    const group = document.querySelector('#subnav .workspace-tabs');
    if (!group || !root) return;
    if (single) singleHeader(root);
    else {
      const title = root.querySelector('.map-card .map-toolbar h2');
      if (title) {
        title.dataset.noI18n = '';
        title.textContent = label('推广方式','Promotion methods');
      }
    }
    desktopLayout(root,engine);
    group.dataset.noI18n = '';
    group.setAttribute('aria-label',label('商品数量','Product scope'));
    group.querySelector('[data-engine=trial]').textContent = label('单商品','Single product');
    group.querySelector('[data-engine=flow]').textContent = label('多商品','Multiple products');
    const target = single ? '.rollout-summary' : '.config-panel';
    let jump = group.querySelector('.campaign-jump');
    if (!jump) {
      jump = action('campaign-jump',() => {
        const panel = root.querySelector(target);
        if (!panel) return;
        panel.tabIndex = -1;
        panel.focus({preventScroll:true});
        panel.scrollIntoView({block:'start',behavior:'instant'});
      });
      group.append(jump);
    }
    jump.hidden = !root.querySelector(target);
    jump.textContent = single ? label('查看方案','Review setup') : label('预算与保存','Budget & save');

    const catalog = root.querySelector(single ? '.store-catalog' : '.product-panel');
    if (!catalog) return;
    const title = catalog.querySelector(single ? '.store-catalog-heading' : '.panel-title');
    if (!title) return;
    let toggle = title.querySelector('.campaign-toggle');
    function sync() {
      const open = productsOpen[engine];
      catalog.toggleAttribute('data-folded',!open);
      toggle.setAttribute('aria-expanded',String(open));
      toggle.textContent = open ? label('收起','Collapse') : label('选择商品','Choose products');
    }
    if (!toggle) {
      toggle = action('campaign-toggle',() => {productsOpen[engine] = !productsOpen[engine]; sync();});
      title.append(toggle);
    }
    sync();
  }

  function mount() {
    const I = app();
    if (!I || !document.body) return;
    const {route,engine,roots} = I;
    const active = window.Navigation.group(route)?.id === 'campaigns';
    if (active) styles(document.head);
    for (const id of ['trial-host','flow-host','fc-content']) {
      const host = document.getElementById(id);
      if (!host) continue;
      if (active && (id === 'fc-content' ? ['fc-materials','fc-promotion'].includes(route) : id === engine+'-host')) {
        host.dataset.campaignView = route;
        styles(roots[id] || host.shadowRoot);
      } else delete host.dataset.campaignView;
    }
    // Observe just the element whose children the engine replaces, never scroll or the editor subtree.
    const page = route === 'work' ? roots[engine+'-host']?.getElementById('app') : null;
    if (page !== watched) {
      observer?.disconnect();
      watched = page;
      if (page) {
        observer = new MutationObserver(controls);
        observer.observe(page,{childList:true});
      }
    }
    if (page) controls();
    // The promotional image panel shares the work route and toggles its own visibility.
    const promo = document.getElementById('promotion-branch');
    if (promo && !promoObserver) {
      promoObserver = new MutationObserver(enter);
      promoObserver.observe(promo,{attributeFilter:['hidden']});
    }
    enter();
  }

  // A redraw replaces these nodes even on a filter change. Only flag the actual
  // choice and the value it changed. Individual marks keep their positioning transform.
  function feedback(node,kind) {
    if (!node || !motion.matches) return;
    node.dataset.choiceFeedback = kind;
    function done(event) {
      if (event.target !== node) return;
      node.removeEventListener('animationend',done);
      node.removeEventListener('animationcancel',done);
      delete node.dataset.choiceFeedback;
    }
    node.addEventListener('animationend',done);
    node.addEventListener('animationcancel',done);
  }
  const selected = el => el.matches('input') ? el.checked : el.getAttribute('aria-pressed') === 'true';

  // List and method selections replace their markup. Preserve focus and the list's reading position.
  document.addEventListener('click',event => {
    const I = app();
    if (I?.route === 'sources' && event.composedPath().some(el => el.matches?.('.page-heading [data-page=workbench]'))) {
      event.preventDefault();
      event.stopImmediatePropagation();
      I.show('work',window.Navigation.engineFor('work'));
      return;
    }
    if (I?.route !== 'work') return;
    const {engine} = I;
    const mode = event.target.closest?.('#subnav [data-engine]');
    if (mode) {
      requestAnimationFrame(() => {
        if (I.route !== 'work' || I.engine !== mode.dataset.engine) return;
        const active = document.querySelector('#subnav [data-engine][aria-pressed=true]');
        active?.focus({preventScroll:true});
        if (active && engine !== I.engine && motion.matches) {
          active.style.setProperty('--mode-origin',I.engine === 'flow' ? '-100%' : '100%');
          active.dataset.modeSlide = '';
          active.addEventListener('animationend',() => delete active.dataset.modeSlide,{once:true});
        }
      });
      return;
    }
    const root = I.roots[engine+'-host'];
    const names = ['data-product','data-store-product','data-method','data-channel','data-tree-module','data-native-method'];
    const button = event.composedPath().find(el => names.some(name => el.hasAttribute?.(name)));
    if (!button || button.getRootNode() !== root || button.closest('[role=dialog]')) return;
    const name = names.find(attr => button.hasAttribute(attr));
    const selector = '['+name+'="'+CSS.escape(button.getAttribute(name))+'"]';
    // A native checkbox already carries the new value during a click's capture phase.
    const previous = button.matches('input') ? !button.checked : selected(button);
    const list = root.querySelector('.store-product-list,.product-list');
    const scroll = list?.scrollTop;
    requestAnimationFrame(() => {
      if (button.isConnected || I.route !== 'work' || I.engine !== engine) return;
      const current = root.querySelector(selector);
      if (!current) return;
      const next = root.querySelector('.store-product-list,.product-list');
      if (next && scroll != null) next.scrollTop = scroll;
      if (event.isTrusted) current.focus({preventScroll:true});
      if (previous === selected(current) || !motion.matches) return;
      if (!previous) feedback(current.matches('input') ? current :
        current.querySelector('.tiny-check,.check,.store-indicator'),'mark');
      else if (name === 'data-method') feedback(current,'off');
      const product = name === 'data-product' || name === 'data-store-product';
      const changed = product ? '.tree-root img,.map-card > .map-root' :
        '.rollout-summary-heading p,.footer-summary';
      feedback(root.querySelector(changed),'summary');
      if (!product && engine === 'trial') {
        const branches = [...root.querySelectorAll('.tree-branch')];
        const index = branches.indexOf(current.closest('.tree-branch'));
        const line = root.querySelectorAll('.campaign-network path')[index];
        if (line?.classList.contains('connected')) feedback(line,'path');
      }
    });
  },true);
  for (const event of ['integration-route-change','flow-basic-ready','ui-language-change']) document.addEventListener(event,mount);
  mount();
})();
