import { calculateCost, calculateSnapshotCost, hasVerifiedTiers, importPolicies, rankSamples, screenSamples } from './logic.mjs';
import {createCostDraft, mountQuickCost} from './quick-cost.mjs';
import { createAutomaticZhihuResearch } from '../studio/zhihu-auto.js';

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
const flowRoot = app.roots['flow-host'];
const samples = window.FCproducts;
const content = document.getElementById('content');
const context = document.getElementById('context');
const navigation = document.getElementById('subnav');
const selectionTools = document.getElementById('ops-panel');
const styles = document.createElement('link');
styles.rel = 'stylesheet';
styles.href = new URL('styles.css', import.meta.url).href;
root.append(styles);
flowRoot.append(styles.cloneNode());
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
const zhihuResearch = createAutomaticZhihuResearch({
  storage: {getItem:key => localStorage.getItem(key), setItem:(key, value) => localStorage.setItem(key, value)},
  onChange:schedule,
});
let focused, researchFocus, evidence, quotes, supplierExamples, monitor;
let scrollResearch = false;
let batchComparison;
let query = '', scheduled = false;
zhihuResearch.observe(app.catalog());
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

function zhihuEvidence(product) {
  const state = zhihuResearch.get(product);
  const sources = Array.isArray(state?.sources) ? state.sources : [];
  const suggestions = Array.isArray(state?.suggestions) ? state.suggestions.flatMap(({source, action}) => {
    const item = sources[source - 1];
    return item ? [{text:action, url:item.url, sourceLabel:item.title}] : [];
  }) : [];
  const note = state?.note || (state?.status === 'waiting' ? '新商品已加入自动检索队列。' : '');
  return `${note ? `<p class="hint" role="status">${esc(note)}</p>` : ''}
    ${suggestions.length ? evidenceItems(suggestions) : ''}
    ${sources.length ? `<details><summary>知乎原文与摘要</summary>
      ${evidenceItems(sources.map(({title, url, summary}) => ({text:summary, url, sourceLabel:title})))}</details>` : ''}`;
}

function mountZhihuConnection(host) {
  let settings = host.querySelector('[data-zhihu-connection]');
  if (!settings) {
    settings = document.createElement('details');
    settings.dataset.zhihuConnection = '';
    settings.dataset.staticDemo = '';
    settings.className = 'static-zhihu-connection';
    host.prepend(settings);
  }
  const {connected, paused} = zhihuResearch;
  const key = String(connected) + String(paused);
  if (settings.dataset.connectionState === key) return;
  settings.dataset.connectionState = key;
  settings.innerHTML = `<summary>${connected ? (paused ? '知乎自动检索已暂停' : '知乎自动检索已开启') : '连接知乎 · 自动研究新商品'}</summary>
    <p class="hint">新增或导入自有商品后，浏览器用商品名称和类目自动检索知乎，再整理带来源的建议。搜索和整理各使用对应的知乎额度，密钥只在当前页面会话使用。</p>
    ${connected ? `<div class="static-actions">${paused ? '<button type="button" data-zhihu-resume>恢复自动检索</button>' : ''}
      <button type="button" data-zhihu-disconnect>断开知乎连接</button></div>`
    : `<form class="static-actions" data-zhihu-connect>
      <label>知乎 Access Secret <input type="password" data-zhihu-secret autocomplete="off" required></label>
      <button type="submit">连接并开启自动检索</button>
      ${link('https://developer.zhihu.com/profile', '获取 Access Secret')}</form>`}`;
}

function renderAutomaticZhihu(catalog) {
  const product = app.current();
  if (app.route === 'research') {
    const workArea = root.querySelector('#app');
    if (!workArea) return;
    mountZhihuConnection(workArea);
    const panel = workArea.querySelector('[data-zhihu-manual]');
    const researched = catalog.filter(item => !item.demo && zhihuResearch.get(item));
    if (!researched.length) {
      panel?.remove();
      return;
    }
    const selected = researched.find(item => item.id === (researchFocus || product?.id)) || researched[0];
    const html = `<h2 id="static-merchant-research">自有商品研究</h2>
      <label class="static-actions">查看商品 <select data-zhihu-product>${researched.map(item =>
        `<option value="${esc(item.id)}"${item.id === selected.id ? ' selected' : ''}>${esc(item.name)}</option>`).join('')}
      </select></label>
      <h3>知乎改进建议</h3>${zhihuEvidence(selected)}`;
    const view = panel ?? document.createElement('section');
    if (!panel) {
      view.className = 'panel static-zhihu-manual';
      view.setAttribute('aria-labelledby', 'static-merchant-research');
      view.tabIndex = -1;
      view.dataset.zhihuManual = '';
      view.dataset.staticDemo = '';
      workArea.querySelector('[data-zhihu-connection]').after(view);
    }
    if (view.markup !== html) {
      const focused = root.activeElement?.hasAttribute('data-zhihu-product');
      view.innerHTML = html;
      view.markup = html;
      if (focused) view.querySelector('[data-zhihu-product]').focus({preventScroll:true});
    }
    if (scrollResearch) {
      scrollResearch = false;
      view.focus({preventScroll:true});
      view.scrollIntoView({block:'center', behavior:'instant'});
    }
  }
  if (app.route !== 'catalog') return;
  const grid = flowRoot.querySelector('#catalog-grid');
  if (!grid) return;
  mountZhihuConnection(grid.parentElement);
  const productsByFlowId = new Map(catalog.map(item => [item.flowId, item]));
  for (const button of grid.querySelectorAll('[data-catalog-select]')) {
    const item = productsByFlowId.get(button.dataset.catalogSelect);
    const state = item && !item.demo ? zhihuResearch.get(item) : null;
    if (!state) continue;
    const card = button.closest('.catalog-info');
    if (!card) continue;
    let details = card.querySelector('[data-zhihu-catalog]');
    if (!details) {
      details = document.createElement('details');
      details.dataset.zhihuCatalog = '';
      details.dataset.staticDemo = '';
      details.className = 'static-zhihu-catalog';
      card.append(details);
    }
    const count = state.suggestions?.length ?? 0;
    const progress = {running:'正在整理', waiting:'等待检索'};
    const status = count ? `${count} 条建议` : progress[state.status] ?? (state.sources?.length ? '查看来源' : '暂无建议');
    const html = `<summary>知乎改进建议 · ${status}</summary>${zhihuEvidence(item)}
      <button type="button" data-zhihu-open="${esc(item.id)}">在选品研究查看</button>`;
    if (details.markup !== html) {
      details.innerHTML = html;
      details.markup = html;
    }
  }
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
    <p><strong>${esc(destination.label)} · 模拟法规初筛</strong>　保留 ${eligible.length} / ${samples.length} 款 · 暂缓 ${held.length} 款</p>
    <p class="hint">候选先做演示初筛，再计算加权排名。实际进口须按商品规格和凭证核查。</p>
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
      <p class="hint">按当前权重排列演示分。打开商品卡可查看公开反馈、改进建议和拿样核对项。</p>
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
    const tiers = verified
      ? record.tiers.map(tier => `${number(tier.minQty)} ${unit}起 ${money.format(tier.price)}`).join(' · ')
      : Number.isFinite(record.listedPrice) ? `${money.format(record.listedPrice)} · ${record.priceLabel || '挂牌价'}` : '价格待核';
    const itemPrice = Number.isFinite(record.detailListedPrice) && record.detailListedPrice !== record.listedPrice
      ? `官方商详商品级价格 ${money.format(record.detailListedPrice)}，规格与阶梯对应关系待核。` : '';
    return {
      id:`reference-${index}`, supplier:record.supplier, preferred:manual,
      note:[record.officialSku || record.title, record.packageSize, record.checkedAt].filter(Boolean).join(' · '),
      terms:manual ? `供应价 ${money.format(reference.unitPrice)} / ${unit} · ${number(record.minimum)} ${unit}起订 · 查询量 ${number(record.referenceQuantity)} ${unit}`
        : verified ? tiers : `${tiers}${reference ? ` · 查询量 ${number(record.referenceQuantity)} ${unit}` : ' · 待核规格或计价单位'}`,
      detail:[record.variantNote, itemPrice, record.sourceNote, reference && record.snapshotNote].filter(Boolean).join(' '),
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

function exampleOffers(product) {
  return (product?.quotes || []).map((quote, index) => ({
    id:`example-${product.sku}-${index}`,
    supplier:`报价 ${String.fromCharCode(65 + index)}`,
    note:`${quote.packageSize} · ${number(quote.minimum)} ${quote.unit}起订`,
    terms:`供应价 ${money.format(quote.unitPrice)} / ${quote.unit} · ${number(quote.referenceQuantity)} ${quote.unit}货款 ${money.format(quote.subtotal)}`,
    unit:quote.unit,
    minimum:quote.minimum,
    quantityLimit:quote.referenceQuantity,
    exactQuantity:quote.referenceQuantity,
    referencePrice:quote.unitPrice,
    selectable:true,
    example:true,
    priceAt:qty => qty === quote.referenceQuantity ? quote.unitPrice : null,
    describe:() => `按 ${number(quote.referenceQuantity)} ${quote.unit}的样例供应价试算。税运另计。`,
  }));
}

function nativeOffers(product, project) {
  const demo = (product.offers || []).map(([moq, low, bulk, high], index) => ({
    name:`样例供应商 ${index ? '乙' : '甲'}`, moq, low, bulk, high, source:'模拟阶梯价',
  }));
  return [...demo, ...(project.quotes || [])].map((offer, index) => ({
    id:`native-${index}`, supplier:offer.name, note:offer.source, sources:link(offer.url, '原始报价'),
    terms:`${number(offer.onlyQty || offer.moq)} 件${offer.onlyQty ? '查询价' : '起'} ${money.format(offer.low)}` +
      (offer.bulk ? ` · ${number(offer.bulk)} 件起 ${money.format(offer.high)}` : ''),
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
  const info = `<strong>${esc(offer.supplier)}</strong><small>${esc(offer.note)}</small><span>${esc(offer.terms)}</span>`;
  return `<article class="quick-quote">
    ${offer.selectable ? `<button type="button" data-cost-offer="${offer.id}" aria-pressed="false">${info}</button>`
      : `<div class="quick-quote-pending">${info}</div>`}
    ${offer.sources || offer.detail ? `<details><summary>报价来源与规格</summary>
      ${offer.detail ? `<p class="hint">${esc(offer.detail)}</p>` : ''}
      <div class="static-actions">${offer.sources}</div></details>` : ''}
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

function renderCost() {
  const selected = app.current();
  const area = root.querySelector('#app');
  const original = area?.querySelector('#qty')?.closest('.grid');
  if (!selected || !original) return;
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
    draft = createCostDraft(project, stored);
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
      raw = document.createElement('details');
      raw.className = 'quick-raw';
      raw.innerHTML = '<summary>原始报价、1688 与人工录价</summary>';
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
  const example = supplierExamples?.get(active?.sku);
  const recorded = [...staticOffers(quotes?.[active?.n] || []), ...native];
  const examples = exampleOffers(example);
  const offers = [...recorded, ...examples];
  const currentNative = native[project.offer];
  if (currentNative && draft.lastNative !== undefined && draft.lastNative !== currentNative.id) {
    draft.selected = currentNative.id;
  }
  draft.lastNative = currentNative?.id ?? '';
  if (draft.selected !== 'manual' && !offers.some(offer => offer.selectable && offer.id === draft.selected)) {
    const applicable = recorded.find(offer => offer.selectable && offer.priceAt(Number(draft.qty)) !== null);
    const preferredExample = examples.toSorted((a, b) => a.referencePrice - b.referencePrice)[0];
    const selectedOffer = currentNative || applicable || recorded.find(offer => offer.selectable) || preferredExample;
    draft.selected = selectedOffer?.id ?? '';
  }
  const placeholder = !active || quotes ? '暂无已收录的供应商报价。可填写已核采购单价试算。'
    : quotesFailed ? '静态报价加载失败，重新打开货源与成本可重试。' : '正在读取供应商报价…';
  const sourceCards = recorded.length ? `<div class="quick-quotes">${recorded.map(offerCard).join('')}</div>` : '';
  const exampleCards = examples.length ? `<section class="quick-examples" aria-label="比价样例">
    <h3>比价样例</h3><p class="hint">${esc(example.spec)}。以下价格用于试算。</p>
    <div class="quick-quotes">${examples.map(offerCard).join('')}</div>
  </section>` : '';
  view.render(offers, sourceCards + exampleCards || `<p class="hint" role="status">${placeholder}</p>`);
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
  ]).then(([, snapshot, {createMonitorData}]) => {
    window.FlowPublicSnapshot = snapshot;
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
    const catalog = app.catalog();
    zhihuResearch.observe(catalog);
    renderAutomaticZhihu(catalog);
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
  if (app.route === 'cost' && sample() && !quotes) {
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
  if (app.route === 'cost' && sample() && !supplierExamples) {
    examplesRequest ||= json(new URL('supplier-price-examples.json', import.meta.url)).then(async data => {
      await quotesRequest;
      supplierExamples = new Map(data.products.map(product => [product.sku, product]));
      schedule();
    }).catch(() => {
      examplesRequest = null;
      app.notify('比价样例加载失败，重新打开货源与成本可重试。');
    });
  }
  if (app.route === 'monitor') loadMonitor();
}
let evidenceRequest, quotesRequest, examplesRequest, quotesFailed = false;

for (const surface of [root, flowRoot]) {
  surface.addEventListener('submit', event => {
    const form = event.target.closest('[data-zhihu-connect]');
    if (!form) return;
    event.preventDefault();
    const field = form.querySelector('[data-zhihu-secret]');
    const secret = field.value.trim().replace(/^Bearer\s+/i, '');
    if (!secret) return;
    field.value = '';
    zhihuResearch.connect(secret);
  });
  surface.addEventListener('click', event => {
    if (event.target.closest('[data-zhihu-disconnect]')) zhihuResearch.connect('');
    if (event.target.closest('[data-zhihu-resume]')) zhihuResearch.resume();
    const opener = event.target.closest('[data-zhihu-open]');
    if (opener) {
      researchFocus = opener.dataset.zhihuOpen;
      scrollResearch = true;
      app.show('research', 'trial');
    }
  });
}

root.addEventListener('change', event => {
  const field = event.target;
  if (!field.hasAttribute('data-zhihu-product')) return;
  researchFocus = field.value;
  schedule();
});

root.addEventListener('click', event => {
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
const viewObserver = new MutationObserver(records => {
  if (records.some(record => ['app', 'catalog-grid'].includes(record.target.id) ||
    Array.from(record.addedNodes).some(node => node.id === 'app'))) schedule();
});
for (const surface of [root, flowRoot]) viewObserver.observe(surface, {childList:true, subtree:true});
const batchObserver = new MutationObserver(() => {
  if (app.route === 'cost') schedule();
});
batchObserver.observe(selectionTools, {childList:true});
document.addEventListener('integration-route-change', refreshRoute);
document.addEventListener('operations-updated', schedule);
refreshRoute();
