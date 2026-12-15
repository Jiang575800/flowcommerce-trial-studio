// The native navigation owns routing, focus and the selected product.
(() => {
  'use strict';
  const icons = {research:'research',cost:'cost',catalog:'catalog','fc-listing':'plans',warehouse:'stores',work:'work',plans:'plans',sources:'sources'};
  const campaignRoutes = new Set(['work','plans','sources','fc-promotion','fc-materials','creative','creators']);
  const stylesheet = new URL('product-section.css', document.currentScript?.src || new URL('studio/product-section.js', location.href));
  let observer, observedApp, frame = 0;

  function addStyles(root) {
    if (!root || root.querySelector('link[data-product-section]')) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = stylesheet.href;
    link.dataset.productSection = '';
    root.append(link);
  }

  function weightRows(panel) {
    const preset = Array.from(panel.querySelectorAll('.recommended-weights > div'), node => [
      node.querySelector('dt')?.textContent.trim(), parseFloat(node.querySelector('dd')?.textContent)
    ]);
    if (preset.length) return preset;
    return Array.from(panel.querySelectorAll('[data-weight-form]'), form => [
      panel.querySelector('label[for="weight-' + form.dataset.weightForm + '"]')?.textContent.trim(),
      Number(form.querySelector('input')?.defaultValue)
    ]);
  }

  function paintWeights() {
    frame = 0;
    if (window.Integration?.route !== 'research') return;
    const panel = observedApp?.querySelector('.selection-weights');
    if (!panel) return;
    const rows = weightRows(panel);
    if (!rows.length || rows.some(([label,value]) => !label || !Number.isFinite(value) || value < 0 || value > 100)) return;
    const section = panel.closest('.selection-filters');
    if (!section) return;
    let figure = section.querySelector('.pm-weight-figure');
    const title = panel.querySelector('h2')?.textContent.trim() || '';
    const key = JSON.stringify([title,rows]);
    if (figure?.dataset.chart === key) return;
    figure ||= document.createElement('figure');
    figure.className = 'pm-weight-figure';
    figure.dataset.chart = key;
    figure.replaceChildren();
    const caption = document.createElement('figcaption');
    caption.textContent = title;
    const bar = document.createElement('div');
    bar.className = 'pm-weight-bar';
    bar.setAttribute('aria-hidden','true');
    const legend = document.createElement('ul');
    rows.forEach(([label,value],i) => {
      const piece = document.createElement('span');
      piece.style.flexGrow = value;
      const row = document.createElement('li');
      for (const element of [piece,row]) element.dataset.shade = String(i % 5);
      const measure = document.createElement('b');
      measure.textContent = value + '%';
      row.append(document.createTextNode(label), measure);
      legend.append(row);
      if (value > 0) bar.append(piece);
    });
    figure.append(caption,bar,legend);
    const controls = panel.closest('.compact-filters') || panel;
    const anchor = controls.previousElementSibling?.matches('.compact-filter-state') ? controls.previousElementSibling : controls;
    if (!figure.isConnected) anchor.before(figure);
  }

  function scheduleChart() {
    if (!frame) frame = requestAnimationFrame(paintWeights);
  }

  const navText = {
    'zh-Hans': {section:'商品管理', context:'商品与市场', close:'关闭', pages:['选品研究','货源与成本','商品中心','商品上架','仓储管理']},
    'zh-Hant': {section:'商品管理', context:'商品與市場', close:'關閉', pages:['選品研究','貨源與成本','商品中心','商品上架','倉儲管理']},
    en: {section:'Product management', context:'Product and market', close:'Close', pages:['Research','Sourcing & costs','Product catalog','Product listing','Warehouse']}
  };
  const paths = {
    menu:'m6 9 6 6 6-6', settings:'M3 7h5m4 0h9M3 17h11m4 0h3M8 4v6m6 4v6',
    close:'m6 6 12 12M18 6 6 18'
  };
  const svg = key => '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[key]+'"/></svg>';
  function copy() {
    const lang = window.UII18n?.locale || document.documentElement.lang || '';
    return navText[lang.startsWith('en') ? 'en' : /Hant|TW|HK/i.test(lang) ? 'zh-Hant' : 'zh-Hans'];
  }

  let activeDialog;
  function openContext(button) {
    const host = document.getElementById('context');
    const actions = host?.querySelector('.context-actions');
    if (!actions || activeDialog) return;
    const dialog = document.createElement('dialog');
    dialog.className = 'pm-context-dialog';
    dialog.setAttribute('aria-labelledby','pm-context-title');
    dialog.innerHTML = '<header><h2 id="pm-context-title"></h2><button type="button" class="pm-context-close">'+svg('close')+'</button></header><div class="pm-context-fields"></div>';
    const title = dialog.querySelector('h2'), close = dialog.querySelector('.pm-context-close');
    const updateLabels = () => {title.textContent = copy().context; close.setAttribute('aria-label',copy().close);};
    updateLabels();
    const marker = document.createComment('product controls');
    actions.before(marker);
    dialog.querySelector('.pm-context-fields').append(actions);
    document.body.append(dialog);
    activeDialog = dialog;
    button.setAttribute('aria-expanded','true');
    function finish() {
      // A product or market change re-renders the context. Let the new records win.
      if (marker.isConnected) marker.replaceWith(actions);
      button.setAttribute('aria-expanded','false');
      document.removeEventListener('ui-language-change',updateLabels);
      activeDialog = null;
      dialog.remove();
      const trigger = document.querySelector('.pm-context-trigger');
      if (trigger && !document.querySelector('dialog[open]')) trigger.focus({preventScroll:true});
    }
    dialog.addEventListener('close',finish,{once:true});
    document.addEventListener('ui-language-change',updateLabels);
    close.addEventListener('click',() => dialog.close());
    dialog.addEventListener('click',e => {
      if (e.target === dialog || e.target.closest('[data-pick]')) dialog.close();
    });
    dialog.showModal();
  }

  function toggleModules(nav, open, focusTab = false) {
    nav.toggleAttribute('data-modules-open',open);
    const trigger = nav.querySelector('.pm-module-trigger');
    trigger.setAttribute('aria-expanded',String(open));
    if (open && focusTab) nav.querySelector('[aria-selected="true"]')?.focus({preventScroll:true});
  }
  function decorateNav(route, campaign, insight) {
    const nav = document.querySelector('#subnav .area-navigation');
    const tabs = nav?.querySelector('.area-tabs');
    const text = copy();
    const section = insight ? FCStoreListings.text('数据洞察','Insights') : campaign ? window.UII18n.translate('投流工作台') : window.Navigation?.group(route)?.id === 'stores'
      ? FCStoreListings.text('店铺管理','Store management') : text.section;
    const brand = document.querySelector('.site-header .brand');
    if (brand) {
      let crumb = brand.parentElement.querySelector('.pm-crumb');
      if (!crumb) {
        crumb = document.createElement('span');
        crumb.className = 'pm-crumb';
        crumb.dataset.noI18n = '';
        brand.after(crumb);
      }
      crumb.textContent = section;
    }

    if (!tabs) return;
    nav.classList.add('pm-product-nav');
    if (insight && route === 'monitor') {
      const labels = {trial:FCStoreListings.text('单商品','Single product'),flow:FCStoreListings.text('多商品','Multiple products')};
      for (const tab of document.querySelectorAll('#subnav .workspace-tabs button[data-engine]')) {
        if (!labels[tab.dataset.engine]) continue;
        tab.dataset.noI18n = '';
        tab.textContent = labels[tab.dataset.engine];
      }
    }
    const page = insight ? window.UII18n.translate(window.Navigation.label(route)) : campaign ? window.UII18n.translate(window.Navigation.label(
      ['plans','sources'].includes(route) ? route : 'work'
    )) : text.pages[Object.keys(icons).indexOf(route)];
    let moduleButton = nav.querySelector('.pm-module-trigger');
    if (!moduleButton) {
      moduleButton = document.createElement('button');
      moduleButton.type = 'button';
      moduleButton.className = 'pm-module-trigger';
      moduleButton.dataset.noI18n = '';
      moduleButton.setAttribute('aria-controls','pm-module-tabs');
      moduleButton.setAttribute('aria-expanded','false');
      moduleButton.innerHTML = '<span class="pm-module-name"></span>'+svg('menu');
      tabs.id = 'pm-module-tabs';
      nav.prepend(moduleButton);
      moduleButton.addEventListener('click',() => toggleModules(nav,!nav.hasAttribute('data-modules-open'),true));
      moduleButton.addEventListener('keydown',e => {
        if (e.key === 'ArrowDown') {e.preventDefault(); toggleModules(nav,true,true);}
      });
    }
    moduleButton.querySelector('.pm-module-name').textContent = page;
    moduleButton.setAttribute('aria-label',section+' · '+page);

    const context = document.getElementById('context');
    context?.querySelector('.context-label')?.parentElement?.remove();
    let contextButton = nav.querySelector('.pm-context-trigger');
    if (route !== 'catalog' && (!insight || route === 'service') && !contextButton && (context?.querySelector('.context-actions') || activeDialog)) {
      contextButton = document.createElement('button');
      contextButton.type = 'button';
      contextButton.className = 'pm-context-trigger';
      contextButton.dataset.noI18n = '';
      contextButton.setAttribute('aria-haspopup','dialog');
      contextButton.setAttribute('aria-expanded','false');
      contextButton.innerHTML = svg('settings')+'<span></span>';
      nav.append(contextButton);
      contextButton.addEventListener('click',() => {toggleModules(nav,false); openContext(contextButton);});
    }
    if (contextButton) {
      contextButton.querySelector('span').textContent = text.context;
      contextButton.setAttribute('aria-label',text.context);
      contextButton.title = text.context;
    }
  }
  document.addEventListener('pointerdown',e => {
    const nav = document.querySelector('.pm-product-nav[data-modules-open]');
    if (nav && !nav.contains(e.target)) toggleModules(nav,false);
  });
  document.addEventListener('focusin',e => {
    const nav = document.querySelector('.pm-product-nav[data-modules-open]');
    if (nav && !nav.contains(e.target)) toggleModules(nav,false);
  });
  document.addEventListener('keydown',e => {
    const nav = e.target.closest?.('.pm-product-nav[data-modules-open]');
    if (!nav) return;
    if (e.key === 'Escape') {
      e.preventDefault(); toggleModules(nav,false);
      nav.querySelector('.pm-module-trigger').focus({preventScroll:true});
    } else if (['ArrowDown','ArrowUp'].includes(e.key) && e.target.matches('[role=tab]')) {
      e.preventDefault();
      const tabs = [...nav.querySelectorAll('[role=tab]')];
      tabs[(tabs.indexOf(e.target)+(e.key === 'ArrowDown' ? 1 : tabs.length-1)) % tabs.length].focus();
    }
  });
  // Routing can rebuild the entire tab list. Read both endpoints once, then
  // leave the underline to the compositor. A resize or data refresh never moves it.
  let tabFrame;
  function followTab(tab) {
    if (!tab || !matchMedia('(min-width:1024px) and (prefers-reduced-motion:no-preference)').matches) return;
    const active = '.pm-product-nav .area-tabs [aria-selected=true]';
    const before = document.querySelector(active)?.getBoundingClientRect();
    if (!before?.width) return;
    cancelAnimationFrame(tabFrame);
    tabFrame = requestAnimationFrame(() => {
      const selected = document.querySelector(active);
      const after = selected?.getBoundingClientRect();
      if (!after?.width || Math.abs(before.x-after.x)<1) return;
      selected.style.setProperty('--tab-dx',before.x-after.x+'px');
      selected.style.setProperty('--tab-ratio',before.width/after.width);
      selected.dataset.tabSlide = '';
      const done = event => {
        if (event.animationName !== 'desk-tab-slide') return;
        delete selected.dataset.tabSlide;
        selected.removeEventListener('animationend',done);
        selected.removeEventListener('animationcancel',done);
      };
      selected.addEventListener('animationend',done);
      selected.addEventListener('animationcancel',done);
    });
  }
  // Native routing replaces the tablist. Keep focus in the visible compact navigation.
  function focusAfterNavigation(e) {
    if (e.type === 'keydown' && !['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) return;
    followTab(e.target.closest?.('.pm-product-nav [role=tab]'));
    if (e.target.closest?.('.pm-product-nav[data-modules-open] [role=tab]')) {
      requestAnimationFrame(() => document.querySelector('.pm-module-trigger')?.focus({preventScroll:true}));
    }
  }
  document.addEventListener('click',focusAfterNavigation,true);
  document.addEventListener('keydown',focusAfterNavigation,true);

  const insightTabs = ['monitor','service','data'];
  const desktop = matchMedia('(min-width:1024px)');
  let lastInsight = '', routeMotion;
  const reduced = matchMedia('(prefers-reduced-motion:reduce)');
  reduced.addEventListener('change',() => {
    if (reduced.matches) routeMotion?.cancel();
  });
  function insightPage(route) {
    if (route) {
      for (const name of ['insights.css',route === 'monitor' ? 'insights.js' : 'insight-records.js']) {
        if (document.head.querySelector('[data-insight-file="'+name+'"]')) continue;
        const file = new URL(name, stylesheet).href;
        const asset = document.createElement(name.endsWith('.css') ? 'link' : 'script');
        if (asset.tagName === 'LINK') {
          asset.rel = 'stylesheet';
          asset.href = file;
        } else asset.src = file;
        asset.dataset.insightFile = name;
        asset.addEventListener('error',() => asset.remove(),{once:true});
        document.head.append(asset);
      }
    }
    if (route === lastInsight) return;
    const direction = lastInsight ? Math.sign(insightTabs.indexOf(route)-insightTabs.indexOf(lastInsight)) : 0;
    lastInsight = route;
    routeMotion?.cancel();
    routeMotion = null;
    if (!route || reduced.matches) return;
    const page = document.getElementById({monitor:'ops-panel',service:'trial-host',data:'data'}[route]);
    // Animate the stable host once. Its content may refresh while the route stays put.
    if (page?.animate) {
      routeMotion = page.animate([
        {opacity:.55,transform:'translateY('+(direction || 1)*6+'px)'},
        {opacity:1,transform:'none'}
      ],{duration:210,easing:'cubic-bezier(.2,.76,.23,1)'});
      routeMotion.id = 'insight-route';
    }
  }
  desktop.addEventListener('change',mount);

  function mount() {
    const app = window.Integration;
    if (!app || !document.body) return;
    const route = app.route;
    const campaign = campaignRoutes.has(route);
    const productArea = !campaign && Object.hasOwn(icons,route);
    if (campaign) document.body.dataset.campaignArea = route;
    else delete document.body.dataset.campaignArea;
    if (productArea) document.body.dataset.productArea = route;
    else delete document.body.dataset.productArea;
    const trial = app.roots?.['trial-host'];
    const trialHost = document.getElementById('trial-host');
    trialHost?.toggleAttribute('data-product-research',route === 'research');
    const insight = desktop.matches && insightTabs.includes(route);
    if (insight) document.body.dataset.insightArea = route;
    else delete document.body.dataset.insightArea;
    document.body.toggleAttribute('data-workspace-desk',productArea || campaign || insight);
    insightPage(insight ? route : '');
    if (productArea || campaign || insight) {
      addStyles(document.head);
      decorateNav(route, campaign, insight);
      const tabs = document.querySelectorAll('#subnav .area-tabs button[data-route]');
      for (const tab of tabs) {
        if (icons[tab.dataset.route] && !tab.querySelector('.pm-route-icon') && window.ProductUI?.icon) {
          const glyph = document.createElement('span');
          glyph.className = 'pm-route-icon';
          glyph.setAttribute('aria-hidden','true');
          glyph.innerHTML = window.ProductUI.icon(icons[tab.dataset.route]);
          tab.prepend(glyph);
        }
      }
    }
    const target = route === 'research' ? trial?.getElementById('app') : null;
    if (target !== observedApp) {
      observer?.disconnect();
      observedApp = target;
      if (target) {
        addStyles(trial);
        observer = new MutationObserver(scheduleChart);
        observer.observe(target,{childList:true,subtree:true,characterData:true});
      }
    }
    if (target) scheduleChart();
  }

  document.addEventListener('integration-route-change',() => {
    if (activeDialog?.open) activeDialog.close();
    mount();
  });
  for (const event of ['ui-language-change','flow-basic-ready']) document.addEventListener(event,mount);
  mount();
})();
