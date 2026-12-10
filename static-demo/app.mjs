import { calculateCost, calculateSnapshotCost, hasVerifiedTiers, importPolicies, rankSamples, screenSamples } from './logic.mjs';
import {createCostDraft, mountQuickCost} from './quick-cost.mjs';

const format = new Intl.NumberFormat('zh-CN');
const money = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY' });
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;',
})[char]);
const rootAsset = path => new URL('../' + path, import.meta.url).href;
const number = value => Number.isFinite(value) ? format.format(value) : '待核';

function link(url, label, className = '') {
  try {
    const safe = new URL(url);
    if (safe.protocol === 'https:' && !safe.username && !safe.password) {
      return `<a class="${className}" href="${esc(safe.href)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>`;
    }
  } catch {}
  return '';
}

async function json(path) {
  const response = await fetch(path);
  if (!response.ok) throw Error('资料加载失败，请重试。');
  return response.json();
}

const app = window.Integration;
const root = app.roots['trial-host'];
const samples = window.FCproducts;
const content = document.getElementById('content');
const context = document.getElementById('context');
const navigation = document.getElementById('subnav');
const selectionTools = document.getElementById('ops-panel');
const styles = document.createElement('link');
styles.rel = 'stylesheet';
styles.href = new URL('styles.css', import.meta.url).href;
root.append(styles);
document.head.append(styles.cloneNode());

let dockFilters, heldSelection, expandedFilters = false;
function updateDockInsets() {
  if (app.route !== 'research') return;
  content.style.setProperty('--static-nav-height', navigation.getBoundingClientRect().height + 'px');
  content.style.setProperty('--static-actions-height', selectionTools.getBoundingClientRect().height + 'px');
}

const dockObserver = new ResizeObserver(updateDockInsets);
dockObserver.observe(navigation);
dockObserver.observe(selectionTools);

function updateDockState() {
  const active = app.route === 'research';
  const docked = active && context.getBoundingClientRect().bottom <= content.getBoundingClientRect().top + 1;
  const changed = content.hasAttribute('data-static-selection-docked') !== docked;
  content.toggleAttribute('data-static-selection', active);
  content.toggleAttribute('data-static-selection-docked', docked);
  root.host.toggleAttribute('data-static-selection-docked', docked);
  if (changed) updateDockInsets();
}

function mountDockFilters() {
  updateDockState();
  const filters = app.route === 'research' ? root.querySelector('.selection-filters') : null;
  if (filters === dockFilters) return;
  dockFilters = filters;
  if (!filters) {
    expandedFilters = false;
    return;
  }
  filters.id = 'static-selection-filters';
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.dataset.staticExpandFilters = '';
  toggle.setAttribute('aria-controls', filters.id);
  const syncToggle = () => {
    filters.toggleAttribute('data-static-filters-expanded', expandedFilters);
    toggle.setAttribute('aria-expanded', String(expandedFilters));
    toggle.textContent = expandedFilters ? '收起详细筛选' : '展开详细筛选';
  };
  syncToggle();
  toggle.addEventListener('click', () => {
    expandedFilters = !expandedFilters;
    syncToggle();
  });
  filters.querySelector('.quick-line').after(toggle);
  updateDockInsets();
}

content.addEventListener('scroll', updateDockState, {passive:true});
function holdSelectionHeight(event) {
  if (heldSelection || !root.host.hasAttribute('data-static-selection-docked') || !dockFilters?.contains(event.target)) return;
  // Weight controls rebuild the work area before the static cards are mounted again.
  const area = root.querySelector('#app');
  heldSelection = {area, top:content.scrollTop, quickScroll:dockFilters.querySelector('.quick-line .chip-track').scrollLeft};
  area.style.minBlockSize = area.offsetHeight + 'px';
  schedule();
}
for (const event of ['click', 'change', 'submit']) root.addEventListener(event, holdSelectionHeight, true);

const costDrafts = new Map();
let focused, evidence, quotes, monitor;
let batchComparison;
let query = '', scheduled = false;
const sample = () => samples.find(product => product.id === app.current()?.flowId);
const selectedDestination = () => evidence?.destinationMarkets?.[app.bridge.a.current().market];
function heldPolicy(product) {
  return importPolicies(selectedDestination(), evidence?.products[product.n]).find(policy => policy.demoHold);
}
window.FCStaticHold = id => {
  const product = samples.find(item => 'flow:' + item.id === id);
  return product && heldPolicy(product)?.demoHold;
};

function evidenceItems(items) {
  return `<ul class="static-evidence-items">${items.map(({text, sourceLabel, url, conditions}) => `
    <li><p>${esc(text)}</p>${conditions ? `<p class="hint">${esc(conditions)}</p>` : ''}
      ${link(url, sourceLabel, 'static-evidence-source')}</li>`).join('')}</ul>`;
}

function selectionResearch(entry, destination) {
  const outgoing = evidence.exportSupport ?? [];
  const incoming = importPolicies(destination, entry);
  return `<div class="static-selection-research">
    <div class="static-evidence-columns">
      <section class="static-evidence-reviews">
        <h3>差评与负面反馈${entry.buyerFeedback?.length ? ` · ${entry.buyerFeedback.length} 条` : ''}</h3>
        ${entry.buyerFeedback?.length ? evidenceItems(entry.buyerFeedback) : '<p class="hint">暂未核实可引用的公开买家反馈。</p>'}
      </section>
      <section class="static-evidence-community">
        <h3>知乎改进建议${entry.zhihu?.length ? ` · ${entry.zhihu.length} 条` : ''}</h3>
        ${entry.zhihu?.length ? evidenceItems(entry.zhihu) : '<p class="hint">暂未核实与这款商品相关的知乎建议。</p>'}
      </section>
    </div>
    ${incoming.length || outgoing.length ? `<details class="static-evidence-policy">
      <summary>政策支持${incoming.length ? ` · ${esc(destination.label)}进口` : ' · 中国出口'}</summary>
      ${incoming.length ? `<h3>${esc(destination.label)}进口核查</h3>${evidenceItems(incoming)}` : ''}
      ${outgoing.length ? `<h3>中国出口退运</h3>${evidenceItems(outgoing)}` : ''}
    </details>` : ''}
  </div>`;
}

function selectionEvidence(entry, score, destination) {
  if (!entry) return '<p class="hint">选品依据待补。</p>';
  const nextSteps = `${selectionResearch(entry, destination)}<p class="hint"><strong>拿样前核对</strong> ${esc(entry.risk)}</p>`;
  if (score === null) return `<p>${esc(entry.reason)}</p><p class="hint">演示样品 · 待评分</p>${nextSteps}`;
  const factors = evidence.weightLabels.map((label, index) =>
    `<li><span>${esc(label)}</span><meter min="0" max="100" value="${entry.factors[index]}"></meter><span>${entry.factors[index]} / 100</span></li>`).join('');
  return `<p>${esc(entry.reason)}</p>
    <details><summary>${entry.relation === 'comparison' ? '同类对照演示分' : '五维演示分'} · ${score.toFixed(2)} / 100</summary>
      <ul class="static-facts">${factors}</ul><p class="hint">采用人工预填的基础分，按当前权重计算。</p></details>
    ${nextSteps}`;
}

function filterCards(region) {
  const needle = query.trim().toLocaleLowerCase();
  const cards = region.querySelectorAll('[data-static-search]');
  let count = 0;
  for (const card of cards) {
    card.hidden = !card.dataset.staticSearch.includes(needle);
    if (!card.hidden) count++;
  }
  region.querySelector('[data-static-count]').textContent = count ? `显示 ${count} / ${cards.length} 款候选` : '当前候选中没有匹配的商品。';
}

function screeningSummary(destination, eligible, held) {
  if (!destination) return '';
  return `<div class="static-screening">
    <p><strong>${esc(destination.label)}·法规初筛</strong>　保留 ${eligible.length} / ${samples.length} 款 · 暂缓 ${held.length} 款</p>
    ${held.length ? `<details><summary>查看暂缓商品与原因</summary><ul class="static-evidence-items">
      ${held.map(({product, policy}) => `<li><strong>${esc(product.sku)} ${esc(product.name)}</strong>
        <p>演示暂缓 · ${esc(policy.demoHold)}</p>
        <p class="hint">${esc(policy.text)} ${esc(policy.conditions)}</p>
        ${link(policy.url, policy.sourceLabel, 'static-evidence-source')}</li>`).join('')}
    </ul></details>` : ''}
  </div>`;
}

function renderSelection() {
  const panel = root.querySelector('[data-recommendation-content]');
  if (!panel) return;
  const {market} = app.bridge.a.current();
  const destination = evidence.destinationMarkets?.[market];
  const {eligible, held} = screenSamples(samples, evidence.products, destination);
  const weights = app.bridge.a.selectionWeights();
  const ranked = rankSamples(eligible, evidence.products, weights);
  const resultKey = `${market}:${weights.join(',')}`;
  if (panel.dataset.staticReady !== 'true') {
    const search = root.querySelector('[data-native-keyword-research]');
    search?.remove();
    panel.dataset.staticReady = 'true';
    panel.removeAttribute('aria-busy');
    panel.innerHTML = `<div data-static-demo>
      <div data-static-screen></div>
      <label class="static-actions">搜索商品 <input type="search" data-static-query value="${esc(query)}" placeholder="商品名、类目或 SKU"></label>
      <p class="hint" data-static-count></p>
      <div data-static-evidence hidden></div>
      <div class="productGrid static-results"></div>
    </div>`;
  }
  if (panel.dataset.staticMarket !== market) {
    panel.dataset.staticMarket = market;
    panel.querySelector('[data-static-screen]').innerHTML = screeningSummary(destination, eligible, held);
  }
  if (panel.dataset.staticRanking !== resultKey) {
    panel.dataset.staticRanking = resultKey;
    panel.querySelector('.static-results').innerHTML = ranked.map(({product, score}, index) => {
      const entry = evidence.products[product.n];
      const scoreText = entry?.relation === 'comparison' ? '同类对照分' : '原款演示分';
      return `<article class="panel" data-static-search="${esc([product.name, product.sku, product.category, product.brand].join(' ').toLocaleLowerCase())}">
        <img data-static-image src="${esc(rootAsset(product.image))}" alt="${esc(product.name)}" width="320" height="160" loading="lazy" decoding="async">
        <h3>${esc(product.name)}</h3><p class="hint">${esc(product.sku)} · ${esc(product.category)}</p>
        <p class="hint" data-static-score>${score === null ? '演示样品 · 待评分' : `第 ${index + 1} 名 · ${scoreText} ${score.toFixed(2)} / 100`}</p>
        <div class="static-actions">
          <button type="button" data-static-view="${product.n}">查看选品依据</button>
          <label class="compact-card-pick"><input type="checkbox" data-compact-pick="flow:${esc(product.id)}"><span>加入试销清单</span></label>
        </div>
      </article>`;
    }).join('');
    filterCards(panel);
  }
  const picked = window.Operations.activeBatch()?.productIds || [];
  for (const input of panel.querySelectorAll('[data-compact-pick]')) {
    if (!input.dataset.pickPending) input.checked = picked.includes(input.dataset.compactPick);
  }
  const detail = panel.querySelector('[data-static-evidence]');
  const selected = ranked.find(({product}) => product.n === focused);
  detail.hidden = !selected;
  if (!selected) focused = undefined;
  if (selected && detail.dataset.result !== `${focused}:${resultKey}`) {
    const {product, score} = selected;
    detail.dataset.result = `${focused}:${resultKey}`;
    detail.innerHTML = `<section class="panel" aria-label="选品依据" tabindex="-1">
      <div class="static-actions">
        <img class="static-summary-image" src="${esc(rootAsset(product.image))}" width="112" height="112" alt="${esc(product.name)}">
        <div><h2>${esc(product.name)} · 选品依据</h2><p class="hint">${esc(product.sku)} · ${esc(product.category)}</p></div>
      </div>
      ${selectionEvidence(evidence.products[product.n], score, destination)}
      <div class="static-actions"><button class="primary" type="button" data-static-confirm="${product.n}">确认选品并查看报价</button>
        <button type="button" data-static-close>收起选品依据</button></div>
    </section>`;
  }
}

function staticOffers(records) {
  return records.map((record, index) => {
    const verified = hasVerifiedTiers(record);
    const reference = calculateSnapshotCost(record, record.referenceQuantity);
    const unit = (verified ? record.unit : record.snapshotUnit) || '件';
    const manual = record.quoteOrigin === 'manual' && Boolean(reference);
    const steps = verified ? record.tiers.map(tier => `${number(tier.minQty)} ${unit}起 ${money.format(tier.price)}`) : [];
    const itemPrice = Number.isFinite(record.detailListedPrice) && record.detailListedPrice !== record.listedPrice
      ? `官方商详商品级价格 ${money.format(record.detailListedPrice)}，规格与阶梯对应关系待核。` : '';
    return {
      id:`reference-${index}`, supplier:record.supplier, preferred:manual,
      spec:record.officialSku || record.title, date:record.checkedAt,
      price:verified ? record.tiers[0].price : record.listedPrice,
      displayUnit:verified ? record.unit : record.snapshotUnit || record.unit,
      priceKind:manual ? '核实价' : verified ? '阶梯价' : record.priceLabel?.includes('参考') ? '参考价' : Number.isFinite(record.listedPrice) ? '挂牌价' : '待询价',
      detail:[record.packageSize, ...steps, record.variantNote, itemPrice, record.sourceNote, reference && record.snapshotNote].filter(Boolean).join(' · '),
      minimum:verified ? record.tiers[0].minQty : record.minimum,
      quantityLimit:verified ? record.tiers.at(-1).minQty : record.referenceQuantity,
      exactQuantity:reference ? record.referenceQuantity : null, referencePrice:reference?.unitPrice,
      unit, selectable:verified || Boolean(reference),
      sources:link(record.productUrl, record.productLabel || '1688 商品页') +
        link(record.shopUrl, record.shopLabel || '1688 店铺') + link(record.priceSourceUrl, '价格出处'),
      priceAt:qty => (verified ? calculateCost(record, qty) : calculateSnapshotCost(record, qty))?.unitPrice ?? null,
      describe:(_, price) => price == null ? (reference
        ? `该挂牌回执仅适用于 ${number(record.referenceQuantity)} ${unit}，当前数量需重新核价。`
        : `当前数量未达到起订量 ${number(record.tiers[0].minQty)} ${unit}。`)
        : manual ? `按已核对的 ${number(record.referenceQuantity)} ${unit}供应价试算。税运另计。`
        : reference ? '按已记录的挂牌规格和查询数量试算，实际下单前请核价。' : '已按首批数量匹配阶梯报价。',
    };
  }).sort((a, b) => Number(b.preferred) - Number(a.preferred));
}

function nativeOffers(product, project) {
  // The trial engine indexes recorded offers after its built-in price scenarios.
  const offset = product.offers?.length || 0;
  return (project.quotes || []).map((offer, index) => ({
    id:`native-${index + offset}`, supplier:offer.name, spec:offer.source, date:offer.checkedAt, sources:link(offer.url, '原始报价'),
    price:offer.low, displayUnit:'件', priceKind:offer.onlyQty ? '查询价' : '录入价',
    detail:offer.bulk ? `${number(offer.bulk)} 件起 ${money.format(offer.high)} / 件` : '',
    unit:'件', minimum:offer.moq, quantityLimit:offer.onlyQty || offer.bulk || offer.moq,
    exactQuantity:offer.onlyQty, referencePrice:offer.onlyQty && offer.onlyQty >= offer.moq ? offer.low : null, selectable:true,
    priceAt:qty => !Number.isSafeInteger(qty) || qty < offer.moq || (offer.onlyQty && qty !== offer.onlyQty)
      ? null : offer.bulk && qty >= offer.bulk ? offer.high : offer.low,
    describe:(_, price) => price == null ? (offer.onlyQty
      ? `该回执仅适用于 ${number(offer.onlyQty)} 件，当前数量需重新核价。`
      : `当前数量未达到起订量 ${number(offer.moq)} 件。`)
      : `${offer.source || '已录入的供应商报价'} · 已按首批数量匹配采购单价。`,
  }));
}

function offerCard(offer) {
  const unit = offer.displayUnit?.split(/[（(]/)[0].trim();
  const price = Number.isFinite(offer.price) ? money.format(offer.price) : '—';
  const quantity = offer.exactQuantity || offer.minimum;
  const basis = Number.isFinite(quantity) ? `${offer.exactQuantity ? '询价量' : '起订'} ${number(quantity)}${unit ? ' '+unit : ''}` : '';
  const info = `<span class="quote-supplier"><strong>${esc(offer.supplier)}</strong><small>${esc(offer.spec)}</small></span>
    <span class="quote-amount"><b>${esc(price)}</b><small>${unit ? '/ '+esc(unit) : esc(offer.priceKind)}</small></span>`;
  const meta = [unit && offer.priceKind, basis, offer.date].filter(Boolean);
  return `<article class="quick-quote">
    ${offer.selectable ? `<button type="button" data-cost-offer="${esc(offer.id)}" aria-pressed="false">${info}</button>`
      : `<div class="quick-quote-pending">${info}</div>`}
    <div class="quote-meta">${meta.map(value => `<span>${esc(value)}</span>`).join('')}</div>
    ${offer.sources ? `<div class="static-actions quick-quote-links">${offer.sources}</div>` : ''}
    ${offer.detail ? `<details><summary>核价明细</summary><p class="hint">${esc(offer.detail)}</p></details>` : ''}
  </article>`;
}

function mountBatchComparison() {
  const sourcing = selectionTools.querySelector('.compact-sourcing');
  if (!sourcing) {
    batchComparison?.remove();
    return;
  }
  const matrix = sourcing.querySelector(':scope > .compact-source-product');
  if (!matrix) return;
  if (!batchComparison) {
    batchComparison = document.createElement('details');
    batchComparison.className = 'ops sourcing-v6 quick-batch-comparison';
    batchComparison.setAttribute('data-no-i18n', '');
    batchComparison.innerHTML = '<summary>批次货源比较与录入</summary><div data-batch-comparison-content></div>';
  }
  const status = sourcing.querySelector(':scope > .compact-capital');
  const details = batchComparison.querySelector('[data-batch-comparison-content]');
  details.replaceChildren(...[status, matrix].filter(Boolean));
  if (!batchComparison.isConnected) root.host.after(batchComparison);
}

function renderQuoteIndex(area) {
  if (!area || !quotes) return;
  let panel = area.querySelector('[data-supplier-index]');
  if (!panel) {
    panel = document.createElement('section');
    panel.className = 'supplier-index';
    panel.setAttribute('data-supplier-index', '');
    panel.setAttribute('data-no-i18n', '');
    panel.setAttribute('aria-label', '采购报价索引');
    const heading = area.querySelector(':scope > .head');
    if (heading) heading.after(panel); else area.prepend(panel);
  }
  const active = sample()?.n;
  const records = samples.filter(product => quotes[product.n]?.length);
  const markup = '<div class="supplier-index-list">' + records.map(product => {
    const total = quotes[product.n].length;
    return `<button type="button" data-supplier-product="${product.n}" aria-pressed="${active === product.n}">
      <img src="${esc(rootAsset(product.image))}" alt="" width="38" height="38" loading="lazy">
      <span><strong>${esc(product.name)}</strong><small>${total} 条报价</small></span></button>`;
  }).join('') + '</div>';
  if (panel.markup !== markup) {
    panel.innerHTML = markup;
    panel.markup = markup;
  }
}

function renderCost() {
  const selected = app.current();
  const area = root.querySelector('#app');
  renderQuoteIndex(area);
  const original = area?.querySelector('#qty')?.closest('.grid');
  if (!original) return;
  if (!selected) {
    const initial = samples.find(item => quotes?.[item.n]?.some(row => row.quoteOrigin === 'manual')
      && app.catalog().some(entry => entry.id === 'flow:' + item.id));
    if (initial && app.select('flow:' + initial.id, app.bridge.a.current().market)) app.show('cost','trial');
    return;
  }
  mountBatchComparison();
  const {market, platform} = app.bridge.a.current();
  const {project, product} = app.bridge.a.summary();
  const currency = {US:'USD', GB:'GBP', SG:'SGD'}[market] || 'USD';
  const scope = JSON.stringify([selected.id, market, platform]);
  const key = 'flowcommerce.quick-cost.v1/' + scope;
  let draft = costDrafts.get(scope);
  if (!draft) {
    let stored;
    try { stored = JSON.parse(localStorage.getItem(key)); } catch {}
    // Draft values are editable scenario inputs; only an explicit save persists them.
    const nativePrice = product.offers?.[0]?.[1];
    draft = createCostDraft(project, stored, {
      qty:100, retail:24.9, fx:{USD:7.1,GBP:9.2,SGD:5.3}[currency], freight:6,
      pack:2, customs:0, rebate:0, fee:15, loss:2, fixed:0,
      manualPrice:Number.isFinite(nativePrice) && nativePrice > 0 ? nativePrice : 18, manualUnit:'件',
    });
    costDrafts.set(scope, draft);
  }
  let view = area.querySelector('[data-quick-cost]');
  if (view?.dataset.quickCost !== scope) {
    view?.remove();
    view = document.createElement('section');
    view.dataset.quickCost = scope;
    view.className = 'panel quick-cost';
    view.setAttribute('aria-labelledby', 'quick-cost-heading');
    view.setAttribute('data-no-i18n', '');
    let raw = original.closest('.quick-raw');
    if (!raw) {
      raw = document.createElement('section');
      raw.className = 'quick-raw';
      raw.setAttribute('aria-labelledby', 'supplier-records-heading');
      raw.innerHTML = '<h2 id="supplier-records-heading">报价与录入</h2>';
      original.before(raw);
      raw.append(original);
    }
    raw.before(view);
    view.render = mountQuickCost(view, {
      currency, draft,
      save:values => {
        try { localStorage.setItem(key, JSON.stringify(values)); return true; }
        catch { return false; }
      },
      next:() => app.show('work', 'trial'),
    });
  }
  const native = nativeOffers(product, project);
  const active = sample();
  const offers = [...staticOffers(quotes?.[active?.n] || []), ...native];
  const currentNative = native.find(offer => offer.id === 'native-' + project.offer);
  if (currentNative && draft.lastNative !== undefined && draft.lastNative !== currentNative.id) {
    draft.selected = currentNative.id;
  }
  draft.lastNative = currentNative?.id ?? '';
  if (draft.selected !== 'manual' && !offers.some(offer => offer.selectable && offer.id === draft.selected)) {
    const applicable = offers.find(offer => offer.selectable && offer.priceAt(Number(draft.qty)) !== null);
    draft.selected = (currentNative || applicable || offers.find(offer => offer.selectable))?.id ?? '';
  }
  const placeholder = !active || quotes ? '暂无来源报价，当前按自定单价试算。'
    : quotesFailed ? '报价暂时未能读取，可重新打开此页。' : '正在读取供应商报价…';
  const cards = offers.map(offerCard).join('');
  view.render(offers, cards ? '<div class="quick-quotes">' + cards + '</div>' : `<p class="hint" role="status">${placeholder}</p>`);
}

function loadMonitor() {
  if (monitor) return;
  const script = document.createElement('script');
  script.src = '/frontend/monitor/original-data.js';
  const original = new Promise((resolve, reject) => {
    script.onload = resolve;
    script.onerror = reject;
    document.head.append(script);
  });
  monitor = Promise.all([
    original, json('/frontend/monitor/public-snapshot.json'), import('/frontend/monitor/monitor-data.mjs'),
    json(new URL('retail-names-zh.json', import.meta.url)),
  ]).then(([, snapshot, {createMonitorData}, labels]) => {
    window.FlowPublicSnapshot = snapshot;
    window.FlowPublicRetailLabels = labels;
    window.FlowMonitorData = createMonitorData(window);
    window.FlowMonitorData.init();
    window.FlowMonitorSurface.refresh();
  }).catch(() => {
    monitor = null;
    script.remove();
    app.notify('监控样例加载失败，重新打开监控页可重试。');
  });
}

function schedule() {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(() => {
    scheduled = false;
    mountDockFilters();
    if (app.route === 'research' && evidence) renderSelection();
    if (heldSelection) {
      const {area, top, quickScroll} = heldSelection;
      area.style.removeProperty('min-block-size');
      const quickTrack = dockFilters?.querySelector('.quick-line .chip-track');
      if (quickTrack) {
        quickTrack.scrollLeft = quickScroll;
        content.scrollTop = top;
      }
      heldSelection = null;
    }
    if (app.route === 'cost' && app.engine === 'trial') renderCost();
    else batchComparison?.remove();
  });
}

function refreshRoute() {
  schedule();
  if (app.route === 'research' && !evidence) {
    evidenceRequest ||= json(new URL('evidence.json', import.meta.url)).then(data => {
      evidence = data;
      schedule();
    }).catch(() => {
      evidenceRequest = null;
      const panel = root.querySelector('[data-recommendation-content]');
      if (panel) panel.textContent = '选品依据加载失败，重新打开选品研究可重试。';
    });
  }
  if (app.route === 'cost' && !quotes) {
    quotesFailed = false;
    quotesRequest ||= json(new URL('supplier-quotes.json', import.meta.url)).then(data => {
      quotes = data;
      schedule();
    }).catch(() => {
      quotesRequest = null;
      quotesFailed = true;
      schedule();
    });
  }
  if (app.route === 'monitor' && !window.FlowMonitorData) loadMonitor();
}
let evidenceRequest, quotesRequest, quotesFailed = false;

root.addEventListener('click', event => {
  const quoteProduct = event.target.closest('button[data-supplier-product]');
  if (quoteProduct) {
    const product = samples.find(item => item.n === Number(quoteProduct.dataset.supplierProduct));
    if (product && product.id !== app.current()?.flowId && app.select('flow:' + product.id, app.bridge.a.current().market)) {
      app.show('cost', 'trial');
      root.querySelector('[data-supplier-product="' + product.n + '"]')?.focus({preventScroll:true});
    }
    return;
  }
  const button = event.target.closest('button[data-static-view], button[data-static-confirm], button[data-static-close]');
  if (!button) return;
  if (button.hasAttribute('data-static-view')) {
    focused = +button.dataset.staticView;
    renderSelection();
    if (focused === undefined) return;
    const detail = root.querySelector('[data-static-evidence] section');
    detail.focus({preventScroll: true});
    if (!root.host.hasAttribute('data-static-selection-docked') || !dockFilters) {
      detail.querySelector('h2').scrollIntoView({block: 'nearest', behavior: 'instant'});
      updateDockState();
    }
    if (root.host.hasAttribute('data-static-selection-docked') && dockFilters) {
      const top = detail.getBoundingClientRect().top - dockFilters.getBoundingClientRect().bottom - 12;
      content.scrollBy({top, behavior: 'instant'});
    }
  } else if (button.hasAttribute('data-static-close')) {
    const opener = root.querySelector(`[data-static-view="${focused}"]`);
    focused = undefined;
    renderSelection();
    opener?.focus();
  } else if (button.hasAttribute('data-static-confirm')) {
    const product = samples.find(item => item.n === +button.dataset.staticConfirm);
    if (!product) return;
    const {market} = app.bridge.a.current();
    if (!heldPolicy(product) && app.select('flow:' + product.id, market)) app.show('cost', 'trial');
  }
});

root.addEventListener('input', event => {
  const field = event.target;
  if (field.hasAttribute('data-static-query')) {
    query = field.value;
    filterCards(field.closest('[data-recommendation-content]'));
  }
});
new MutationObserver(records => {
  if (records.some(record => record.target.id === 'app' || [...record.addedNodes].some(node => node.id === 'app'))) schedule();
}).observe(root, {childList: true, subtree: true});
const batchObserver = new MutationObserver(() => {
  if (app.route === 'cost') schedule();
});
batchObserver.observe(selectionTools, {childList:true});
document.addEventListener('integration-route-change', refreshRoute);
document.addEventListener('operations-updated', schedule);
refreshRoute();
