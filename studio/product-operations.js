/* Present native sourcing, inventory and product entry workflows using their existing records. */
(() => {
  'use strict';

  const sheet = new URL('product-operations.css', document.currentScript.src).href;
  const formatting = () => new Intl.NumberFormat(window.UII18n?.locale || 'zh-Hans', { maximumFractionDigits: 2 });
  const label = (zh, en) => window.OperationsUI?.L(zh, en) || zh;
  const observation = new WeakSet();
  const observe = (target, fn) => {
    if (!target || observation.has(target)) return;
    observation.add(target);
    new MutationObserver(fn).observe(target, { childList: true });
  };

  function element(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function stylesheet(target) {
    if (!target || target.querySelector('link[data-product-operations]')) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = sheet;
    link.dataset.productOperations = '';
    target.append(link);
  }

  function graph(title) {
    const figure = element('figure', 'fco-figure');
    figure.dataset.noI18n = '';
    figure.append(element('figcaption', '', title));
    return figure;
  }

  function stacked(fig, parts) {
    const total = parts.reduce((amount, part) => amount + part.value, 0);
    if (total <= 0) return;
    const stack = element('div', 'fco-stack');
    stack.setAttribute('aria-hidden', 'true');
    const legend = element('ul', 'fco-legend');
    const number = formatting();
    for (const part of parts) {
      if (part.value > 0) {
        const segment = element('i', 'fco-tone-' + part.tone);
        segment.style.flexGrow = String(part.value);
        stack.append(segment);
      }
      const item = element('li');
      const swatch = element('i', 'fco-tone-' + part.tone);
      swatch.setAttribute('aria-hidden', 'true');
      item.append(swatch, element('span', '', part.name), element('b', '', number.format(part.value)));
      legend.append(item);
    }
    fig.append(stack, legend);
  }

  function forecastBars(section) {
    // Draw inbound and outbound against one scale, retaining the localized table values.
    const points = [];
    const rows = section.querySelectorAll('.ops-table-wrap tbody tr');
    for (const row of rows) {
      for (const [column, tone] of [[1, 'blue'], [2, 'apricot']]) {
        const cell = row.children[column];
        if (!cell) continue;
        const raw = cell.textContent.trim().replace(/,/g, '');
        if (!/^\d+(?:\.\d+)?$/.test(raw)) continue;
        points.push({ cell, tone, amount: Number(raw) });
      }
    }
    const max = Math.max(0, ...points.map(point => point.amount));
    if (max <= 0) return;
    for (const { cell, tone, amount } of points) {
      const track = element('span', 'fco-projection-track');
      const bar = element('i', 'fco-tone-' + tone);
      track.setAttribute('aria-hidden', 'true');
      bar.style.width = amount / max * 100 + '%';
      track.append(bar);
      cell.append(track);
    }
  }

  function inventory(page) {
    if (window.FCWarehouseWorkspace) return;
    const metrics = page.querySelector('.ops-metrics');
    if (!metrics || metrics.dataset.fcoReady) return;
    metrics.dataset.fcoReady = 'true';
    const record = window.Operations.data();
    const stock = { available: 0, reserved: 0, unavailable: 0 };
    let known = 0;
    for (const v of record.variants.filter(v => !v.demo && v.mode !== 'demo')) {
      for (const w of record.warehouses) {
        const balance = window.Operations.balance(record, v.id, w.id);
        if (!balance.known) continue;
        known++;
        for (const key of Object.keys(stock)) stock[key] += balance[key];
      }
    }
    const figure = graph(label('已核實庫存分佈', 'Verified stock breakdown'));
    const parts = [
      { name: label('可售', 'Available'), value: stock.available, tone: 'blue' },
      { name: label('預留', 'Reserved'), value: stock.reserved, tone: 'purple' },
      { name: label('不可售', 'Unavailable'), value: stock.unavailable, tone: 'coral' }
    ];
    if (parts.some(part => part.value > 0)) stacked(figure, parts);
    else figure.append(element('p', 'fco-empty', known ? label('已核實的庫存合計為零', 'Verified stock totals zero') : label('等待首筆已核實庫存', 'Awaiting verified stock')));
    const forecast = page.querySelector('.ops-section');
    if (forecast) {
      forecastBars(forecast);
      const layout = element('div', 'fco-inventory-overview');
      forecast.before(layout);
      layout.append(figure, forecast);
    }
    documentTypes(page);
  }

  const documentKinds = [
    ['purchase', '採購入庫', 'Purchases'],
    ['outbound', '出庫單', 'Outbound'],
    ['transfer', '倉間調撥', 'Transfers'],
    ['return', '退貨', 'Returns']
  ];
  let selectedKind = 'purchase';

  function documentTypes(page) {
    const first = page.querySelector(':scope > details:has(form[data-ops-form="purchase"])');
    if (!first) return;
    const children = Array.from(page.children);
    const nodes = [];
    let kind = '';
    for (const child of children.slice(children.indexOf(first))) {
      const type = child.querySelector('form[data-ops-form]')?.dataset.opsForm;
      if (documentKinds.some(([id]) => id === type)) kind = type;
      nodes.push({ kind, child });
    }
    const tabs = element('div', 'fco-document-kinds');
    tabs.setAttribute('role', 'group');
    tabs.setAttribute('aria-label', label('單據類型', 'Document type'));
    tabs.dataset.noI18n = '';
    function select(kind) {
      selectedKind = kind;
      nodes.forEach(entry => { entry.child.hidden = entry.kind !== kind; });
      for (const button of tabs.children) button.setAttribute('aria-pressed', String(button.dataset.kind === kind));
    }
    for (const [id, zh, en] of documentKinds) {
      const button = element('button', '', label(zh, en));
      button.type = 'button';
      button.dataset.kind = id;
      button.addEventListener('click', () => select(id));
      tabs.append(button);
    }
    first.before(tabs);
    select(selectedKind);
  }

  function batchCost(panel) {
    const capital = panel.querySelector('.compact-sourcing > .compact-capital');
    if (!capital || capital.querySelector('.fco-figure')) return;
    const batch = window.Operations.activeBatch();
    if (!batch?.productIds.length) return;
    let selected = 0;
    for (const pid of batch.productIds) if (batch.snapshots?.[pid]?.quote) selected++;
    const figure = graph(label('貨源選擇進度', 'Supplier selection'));
    stacked(figure, [
      { name: label('已選報價', 'Quote selected'), value: selected, tone: 'blue' },
      { name: label('待選報價', 'Awaiting selection'), value: batch.productIds.length - selected, tone: 'gray' }
    ]);
    capital.append(figure);
  }

  function trialCost(trial) {
    const app = trial.querySelector('#app');
    const quote = app?.querySelector('#quoteform');
    if (!quote || app.querySelector('.fco-cost-bars')) return;
    const metrics = app.querySelector('.panel .metrics');
    if (!metrics) return;
    const result = window.Integration.bridge.a.summary();
    if (!Number.isFinite(result?.cost?.cost)) return;
    const p = result.project;
    const parts = [
      [label('採購', 'Purchase'), result.cost.cost, 'blue'],
      [label('運費', 'Freight'), p.freight, 'purple'],
      [label('包裝', 'Packaging'), p.pack, 'gray'],
      [label('稅費', 'Tax'), p.customs, 'apricot'],
      [label('退稅抵減', 'Rebate deduction'), -Number(p.rebate), 'coral']
    ].filter(([, value]) => typeof value === 'number' && Number.isFinite(value) && value !== 0);
    if (!parts.length) return;
    const figure = graph(label('單件到貨成本構成 · CNY', 'Landed cost per unit · CNY'));
    figure.classList.add('fco-cost-bars');
    const max = Math.max(...parts.map(([, value]) => Math.abs(value)));
    const number = formatting();
    for (const [name, value, tone] of parts) {
      const row = element('div', 'fco-bar-row');
      const track = element('div', 'fco-track');
      track.setAttribute('aria-hidden', 'true');
      const bar = element('i', 'fco-tone-' + tone);
      bar.style.width = Math.abs(value) / max * 100 + '%';
      track.append(bar);
      row.append(element('span', '', name), track, element('strong', '', number.format(value)));
      figure.append(row);
    }
    metrics.after(figure);
  }

  function refresh() {
    const routes = window.Integration;
    if (!routes?.roots || !window.Operations || !document.body) return;
    const trial = routes.roots['trial-host'];
    const flow = routes.roots['flow-host'];
    const active = routes.route;
    document.body.dataset.fcoRoute = active;
    stylesheet(document.head);
    stylesheet(flow);
    stylesheet(trial);
    const panel = document.getElementById('ops-panel');
    const page = document.getElementById('ops-page');
    observe(panel, () => { if (routes.route === 'cost') batchCost(panel); });
    observe(page, () => { if (routes.route === 'warehouse') inventory(page); });
    if (trial) {
      trial.host.toggleAttribute('data-cost-surface', active === 'cost');
      const app = trial.querySelector('#app');
      observe(app, () => { if (routes.route === 'cost') trialCost(trial); });
      if (active === 'cost') trialCost(trial);
    }
    if (active === 'warehouse' && page) inventory(page);
    if (active === 'cost' && panel) batchCost(panel);
  }

  ['integration-route-change', 'flow-basic-ready', 'DOMContentLoaded', 'ui-language-change'].forEach(name => document.addEventListener(name, refresh));
  refresh();
})();
