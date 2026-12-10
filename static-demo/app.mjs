import { calculateCost, calculateSnapshotCost, costFromUnitPrice, hasVerifiedTiers, importPolicies, rankSamples, screenSamples } from './logic.mjs';
import { searchZhihu, suggestFromZhihu } from '../studio/zhihu-mcp.js';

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

const drafts = new Map();
const zhihuResearch = new Map();
let zhihuSecret = '', zhihuController = new AbortController();
let focused, evidence, quotes, monitor;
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
const quoteState = product => {
  if (!drafts.has(product.n)) drafts.set(product.n, {fees: '', manualPrice: '', manualUnit: '', index: -1});
  return drafts.get(product.n);
};

function evidenceItems(items) {
  return `<ul class="static-evidence-items">${items.map(({text, sourceLabel, url, conditions}) => `
    <li><p>${esc(text)}</p>${conditions ? `<p class="hint">${esc(conditions)}</p>` : ''}
      ${link(url, sourceLabel, 'static-evidence-source')}</li>`).join('')}</ul>`;
}

function zhihuToolBody(product) {
  const state = zhihuResearch.get(product.n);
  const sources = state?.sources ?? [];
  const busy = state?.busy ? ' disabled' : '';
  return `<form data-static-zhihu-search>
    ${!zhihuSecret ? `<label>知乎 Access Secret<input type="password" data-zhihu-secret autocomplete="off" required></label>
      <p class="hint">密钥仅保留在当前页面会话，直接发往知乎。 ${link('https://developer.zhihu.com/profile', '获取 Access Secret')}</p>` : ''}
    <label>搜索关键词<input type="search" data-zhihu-query required minlength="2" maxlength="100"
      value="${esc(state?.query ?? `${product.name} 规格 使用 选购`)}"${busy}></label>
    <div class="static-actions">
      <button type="submit"${busy}>搜索知乎</button>
      ${sources.length ? `<button type="button" data-static-zhihu-suggest${busy}>生成改进建议</button>` : ''}
      ${zhihuSecret ? '<button type="button" data-static-zhihu-forget>清除密钥</button>' : ''}
    </div>
  </form>
  ${state?.suggestions?.length ? `<h4>知乎直答整理的建议</h4>
    ${evidenceItems(state.suggestions.map(({source, action}) => ({text:action, url:sources[source - 1].url,
      sourceLabel:`来源 ${source} · ${sources[source - 1].title}`})))}` : ''}
  ${sources.length ? `<h4>知乎搜索摘要</h4>
    <p class="hint">搜索词 ${esc(state.sourceQuery)}</p>
    ${evidenceItems(sources.map(({title, author, url, summary}, index) => ({text:summary, url,
      sourceLabel:`${index + 1}. ${title}${author ? ' · ' + author : ''}`})))}` : ''}
  `;
}

function refreshZhihuTool(product) {
  const tool = root.querySelector(`[data-static-zhihu="${product.n}"]`);
  if (!tool) return;
  const status = tool.querySelector('[data-zhihu-status]');
  const target = tool.querySelector('[data-zhihu-body]');
  const restoreFocus = target.contains(root.activeElement) || root.activeElement === status;
  const state = zhihuResearch.get(product.n);
  target.innerHTML = zhihuToolBody(product);
  status.textContent = state?.status ?? '';
  if (restoreFocus) {
    const replacement = state?.busy ? status : target.querySelector('[data-zhihu-secret]') ?? target.querySelector('button[type="submit"]');
    replacement?.focus({preventScroll:true});
  }
}

function setZhihuSecret(value) {
  if (value === zhihuSecret) return;
  zhihuController.abort();
  zhihuController = new AbortController();
  zhihuSecret = value;
}

async function runZhihuTool(product, state, action) {
  if (state.busy) return;
  const {signal} = zhihuController;
  state.busy = true;
  if (action === 'search') {
    state.sources = [];
    state.suggestions = [];
  }
  state.status = action === 'search' ? '正在搜索知乎…' : '正在依据本次搜索结果整理建议…';
  refreshZhihuTool(product);
  try {
    if (action === 'search') {
      const sources = await searchZhihu(zhihuSecret, state.query, fetch, signal);
      signal.throwIfAborted();
      state.sources = sources;
      state.sourceQuery = state.query;
      state.status = state.sources.length ? `找到 ${state.sources.length} 条可打开的原文。` : '暂无可引用的结果，可更换关键词。';
    } else {
      const suggestions = await suggestFromZhihu(zhihuSecret, product.name, state.sources, fetch, signal);
      signal.throwIfAborted();
      state.suggestions = suggestions;
      state.status = state.suggestions.length ? `整理了 ${state.suggestions.length} 条建议。` : '暂无可按来源核对的建议。';
    }
  } catch (error) {
    if (signal.aborted) state.status = '知乎连接已重置，可重新搜索。';
    else {
      if (error.code === 'authorization') setZhihuSecret('');
      state.status = error.message;
    }
  } finally {
    state.busy = false;
    if (zhihuResearch.get(product.n) === state) refreshZhihuTool(product);
  }
}

function selectionResearch(product, entry, destination) {
  const outgoing = evidence.exportSupport ?? [];
  const incoming = importPolicies(destination, entry);
  return `<div class="static-selection-research">
    <div class="static-evidence-columns">
      <section class="static-evidence-reviews">
        <h3>差评与负面反馈</h3>
        ${entry.buyerFeedback?.length ? evidenceItems(entry.buyerFeedback) : '<p class="hint">暂未核实可引用的公开买家反馈。</p>'}
      </section>
      <section class="static-evidence-community">
        <h3>知乎改进建议</h3>
        ${entry.zhihu?.length ? evidenceItems(entry.zhihu) : '<p class="hint">暂未核实与这款商品相关的知乎建议。</p>'}
        <details class="static-zhihu-tool" data-static-zhihu="${product.n}">
          <summary>实时搜知乎</summary>
          <p class="hint" role="status" tabindex="-1" data-zhihu-status>${esc(zhihuResearch.get(product.n)?.status)}</p>
          <div data-zhihu-body>${zhihuToolBody(product)}</div>
        </details>
      </section>
    </div>
    ${incoming.length || outgoing.length ? `<details class="static-evidence-policy">
      <summary>政策支持${incoming.length ? ` · ${esc(destination.label)}进口` : ' · 中国出口'}</summary>
      ${incoming.length ? `<h3>${esc(destination.label)}进口核查</h3>${evidenceItems(incoming)}` : ''}
      ${outgoing.length ? `<h3>中国出口退运</h3>${evidenceItems(outgoing)}` : ''}
    </details>` : ''}
  </div>`;
}

function selectionEvidence(product, entry, score, destination) {
  if (!entry) return '<p class="hint">选品依据待补。</p>';
  const nextSteps = `${selectionResearch(product, entry, destination)}<p class="hint"><strong>拿样前核对</strong> ${esc(entry.risk)}</p>`;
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
      ${selectionEvidence(product, evidence.products[product.n], score, destination)}
      <div class="static-actions"><button class="primary" type="button" data-static-confirm="${product.n}">确认选品并查看报价</button>
        <button type="button" data-static-close>收起选品依据</button></div>
    </section>`;
  }
}

function quoteMarkup(record, index) {
  const verified = hasVerifiedTiers(record);
  const snapshot = calculateSnapshotCost(record, record.referenceQuantity);
  const price = verified
    ? record.tiers.map(tier => `<li>≥ ${number(tier.minQty)} ${esc(record.unit)}　${money.format(tier.price)} / ${esc(record.unit)}</li>`).join('')
    : `<li>${Number.isFinite(record.listedPrice) ? money.format(record.listedPrice) : '待核'} · ${esc(record.priceLabel || '挂牌价')}
       ${record.snapshotUnit ? ' / ' + esc(record.snapshotUnit) : ''} · 起订数 ${number(record.minimum)} · 阶梯价待核</li>`;
  return `<article class="item">
    <h3>${esc(record.supplier)}</h3>
    <p>${esc(record.title)}</p><p class="hint">${esc(record.variantNote)}</p>
    ${record.officialSku ? `<p>官方规格　${esc(record.officialSku)}</p>` : ''}
    <ul>${price}</ul>
    ${record.detailListedPrice !== undefined && record.detailListedPrice !== record.listedPrice
      ? `<p class="hint">官方商详商品级价格 ${money.format(record.detailListedPrice)}，规格与阶梯对应关系待核。</p>` : ''}
    <p class="hint">${esc(record.checkedAt)} · ${esc(record.sourceNote)}</p>
    <div class="static-actions">
      ${link(record.productUrl, record.productLabel || '1688 商品页')}
      ${link(record.shopUrl, record.shopLabel || '1688 店铺') || '<span class="hint">店铺链接待核</span>'}
      ${link(record.priceSourceUrl, '价格出处')}
      ${verified || snapshot ? `<button type="button" data-static-quote="${index}" aria-pressed="false">${verified ? '采用此报价' : '按此规格参考价试算'}</button>` : ''}
    </div>
  </article>`;
}

function renderCost() {
  const active = sample();
  const qty = root.querySelector('#qty');
  const original = qty?.closest('.grid');
  if (!active || !original) return;
  let view = original.querySelector('[data-static-cost]');
  if (!view) {
    // Preserve the original, assistant-compatible quantity control and its change handler.
    const field = qty.closest('label') || qty.parentElement;
    original.replaceChildren();
    original.setAttribute('data-static-demo', '');
    view = document.createElement('section');
    view.className = 'panel';
    view.dataset.staticCost = active.n;
    view.setAttribute('data-no-i18n', '');
    const suppliers = document.createElement('section');
    suppliers.className = 'panel';
    suppliers.setAttribute('data-no-i18n', '');
    suppliers.innerHTML = `<h2>供应商报价</h2><div data-static-supplier-list><p role="status">正在读取静态报价…</p></div>`;
    const state = quoteState(active);
    view.innerHTML = `<h2>首批试销测算</h2>
      <div class="fields" data-static-fields><label>已核运费与税费合计（元）
        <input type="number" min="0" step="0.01" data-static-field="fees" value="${esc(state.fees)}" placeholder="待核">
      </label></div>
      <details ${state.manualPrice || state.manualUnit ? 'open' : ''}><summary>人工核价试算</summary><div class="fields">
        <label>核实单价（元）<input type="number" min="0.01" step="0.01" data-static-field="manualPrice" value="${esc(state.manualPrice)}"></label>
        <label>计价单位<input maxlength="16" data-static-field="manualUnit" value="${esc(state.manualUnit)}" placeholder="如：套、包、米"></label>
      </div></details>
      <div data-static-cost-result aria-live="polite"></div>
      <button class="primary" type="button" data-static-promotion>前往投流配置</button>`;
    view.querySelector('[data-static-fields]').prepend(field);
    if (field.firstChild?.nodeType === Node.TEXT_NODE) field.firstChild.nodeValue = '采购数量';
    original.append(suppliers, view);
    const full = root.host.closest('#compact-native-cost');
    if (full) full.open = true;
  }
  const lists = original.querySelector('[data-static-supplier-list]');
  if (quotes && !lists.dataset.loaded) {
    lists.dataset.loaded = 'true';
    lists.innerHTML = (quotes[active.n] || []).map(quoteMarkup).join('') ||
      '<p class="hint">这款商品暂无已收录的报价，可录入已核实的规格单价试算。</p>';
  }
  updateEstimate();
}

function updateEstimate() {
  const active = sample();
  const output = root.querySelector('[data-static-cost-result]');
  if (!active || !output) return;
  const state = quoteState(active);
  const quantity = root.querySelector('#qty').valueAsNumber;
  const record = quotes?.[active.n]?.[state.index];
  const snapshot = record?.status === 'lead';
  const unit = record ? (snapshot ? record.snapshotUnit : record.unit) : state.manualUnit.trim();
  const result = record
    ? (snapshot ? calculateSnapshotCost(record, quantity, state.fees) : calculateCost(record, quantity, state.fees))
    : unit ? costFromUnitPrice(Number(state.manualPrice), quantity, state.fees) : null;
  const note = snapshot
    ? (result ? record.snapshotNote : `此挂牌回执对应 ${record.referenceQuantity} ${unit}，当前数量需重新核价。`)
    : record && !result ? '请核对采购数量及起订量。'
    : result && record ? `已匹配 ≥ ${result.tierStart} ${unit} 的阶梯。`
    : result ? '按录入的规格单价和费用试算。' : '选择可试算的规格，或录入已核实的单价和计价单位。';
  const value = `<dl class="static-summary">
    <div><dt>适用单价</dt><dd>${result ? money.format(result.unitPrice) + ' / ' + esc(unit) : '待核'}</dd></div>
    <div><dt>参考货款</dt><dd>${result ? money.format(result.subtotal) : '待核'}</dd></div>
    <div><dt>参考到货成本</dt><dd>${result?.landed != null ? money.format(result.landed) : '待核'}</dd></div></dl>
    <p class="hint">${esc(note)}</p>`;
  if (output.markup !== value) {
    output.markup = value;
    output.innerHTML = value;
  }
  for (const button of root.querySelectorAll('[data-static-quote]')) {
    button.setAttribute('aria-pressed', String(+button.dataset.staticQuote === state.index));
  }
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
    if (app.route === 'cost' && app.engine === 'trial' && sample()) renderCost();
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
    quotesRequest ||= json(new URL('supplier-quotes.json', import.meta.url)).then(data => {
      quotes = data;
      schedule();
    }).catch(() => {
      quotesRequest = null;
      const panel = root.querySelector('[data-static-supplier-list]');
      if (panel) panel.textContent = '静态报价加载失败，重新打开货源与成本可重试。';
    });
  }
  if (app.route === 'monitor') loadMonitor();
}
let evidenceRequest, quotesRequest;

root.addEventListener('submit', event => {
  const form = event.target.closest('[data-static-zhihu-search]');
  if (!form) return;
  event.preventDefault();
  const product = samples.find(item => item.n === Number(form.closest('[data-static-zhihu]').dataset.staticZhihu));
  if (!product) return;
  const query = form.querySelector('[data-zhihu-query]').value.trim();
  const secret = form.querySelector('[data-zhihu-secret]');
  if (secret) {
    setZhihuSecret(secret.value.trim().replace(/^Bearer\s+/i, ''));
    secret.value = '';
  }
  const state = zhihuResearch.get(product.n) ?? {};
  if (state.busy) return;
  state.query = query;
  zhihuResearch.set(product.n, state);
  if (!zhihuSecret || query.length < 2) {
    state.status = !zhihuSecret ? '请填写知乎 Access Secret。' : '搜索关键词至少需要两个字符。';
    refreshZhihuTool(product);
    return;
  }
  runZhihuTool(product, state, 'search');
});

root.addEventListener('click', event => {
  const action = event.target.closest('[data-static-zhihu-suggest], [data-static-zhihu-forget]');
  if (!action) return;
  const product = samples.find(item => item.n === Number(action.closest('[data-static-zhihu]').dataset.staticZhihu));
  if (!product) return;
  if (action.hasAttribute('data-static-zhihu-forget')) {
    setZhihuSecret('');
    zhihuResearch.clear();
    refreshZhihuTool(product);
    return;
  }
  const state = zhihuResearch.get(product.n);
  if (!zhihuSecret || !state?.sources?.length) return;
  const form = action.closest('form');
  if (form.querySelector('[data-zhihu-query]').value.trim() !== state.sourceQuery) {
    action.closest('[data-static-zhihu]').querySelector('[data-zhihu-status]').textContent = '关键词已修改，请先搜索知乎。';
    return;
  }
  runZhihuTool(product, state, 'suggest');
});

root.addEventListener('click', event => {
  const button = event.target.closest('button[data-static-view], button[data-static-confirm], button[data-static-close], button[data-static-quote], button[data-static-promotion]');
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
  } else if (button.hasAttribute('data-static-quote')) {
    quoteState(sample()).index = +button.dataset.staticQuote;
    updateEstimate();
  } else {
    app.show('work', 'trial');
  }
});

root.addEventListener('input', event => {
  const field = event.target;
  if (field.hasAttribute('data-static-query')) {
    query = field.value;
    filterCards(field.closest('[data-recommendation-content]'));
  }
  if (field.dataset.staticField && sample()) {
    const state = quoteState(sample());
    state[field.dataset.staticField] = field.value;
    if (field.dataset.staticField !== 'fees') state.index = -1;
    updateEstimate();
  }
  if (field.id === 'qty' && field.closest('[data-static-cost]')) updateEstimate();
});
root.addEventListener('change', event => {
  if (event.target.id === 'qty') schedule();
});
new MutationObserver(records => {
  if (records.some(record => record.target.id === 'app' || [...record.addedNodes].some(node => node.id === 'app'))) schedule();
}).observe(root, {childList: true, subtree: true});
document.addEventListener('integration-route-change', refreshRoute);
document.addEventListener('operations-updated', schedule);
refreshRoute();
