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

  function controls() {
    const {route,engine,roots} = app();
    if (route !== 'work') return;
    const root = roots[engine+'-host'], single = engine === 'trial';
    const group = document.querySelector('#subnav .workspace-tabs');
    if (!group || !root) return;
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
    jump.textContent = single ? label('查看方案 ↓','Review setup ↓') : label('预算与保存 ↓','Budget & save ↓');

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
        if (I.route === 'work' && I.engine === mode.dataset.engine)
          document.querySelector('#subnav [data-engine][aria-pressed=true]')?.focus({preventScroll:true});
      });
      return;
    }
    const root = I.roots[engine+'-host'];
    const names = ['data-product','data-store-product','data-method','data-channel','data-tree-module','data-native-method'];
    const button = event.composedPath().find(el => names.some(name => el.hasAttribute?.(name)));
    if (!button || button.getRootNode() !== root || button.closest('[role=dialog]')) return;
    const name = names.find(attr => button.hasAttribute(attr));
    const selector = '['+name+'="'+CSS.escape(button.getAttribute(name))+'"]';
    const list = root.querySelector('.store-product-list,.product-list');
    const scroll = list?.scrollTop;
    requestAnimationFrame(() => {
      if (button.isConnected || I.route !== 'work' || I.engine !== engine) return;
      const current = root.querySelector(selector);
      if (!current) return;
      const next = root.querySelector('.store-product-list,.product-list');
      if (next && scroll != null) next.scrollTop = scroll;
      if (event.isTrusted) current.focus({preventScroll:true});
    });
  },true);
  for (const event of ['integration-route-change','flow-basic-ready','ui-language-change']) document.addEventListener(event,mount);
  mount();
})();
