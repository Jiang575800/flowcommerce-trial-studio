import { calculateCost, calculateSnapshotCost, costFromUnitPrice, hasVerifiedTiers, importPolicies, rankSamples, screenSamples } from './logic.mjs';
import {costUnit, createCostDraft, mountQuickCost} from './quick-cost.mjs';
import {transit, trialLane} from './freight-lanes.mjs';
import {savedPressure,stockKey} from './logistics.mjs';
import {createFeedbackView} from './feedback.mjs';

const format = new Intl.NumberFormat('zh-CN');
const money = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY' });
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;',
})[char]);
const rootAsset = path => new URL('../' + path, import.meta.url).href;
const number = value => Number.isFinite(value) ? format.format(value) : text('待核', 'Pending');

function link(url, label, className = '') {
  try {
    const safe = new URL(url);
    if (safe.protocol === 'https:' && !safe.username && !safe.password) {
      return `<a class="${className}" href="${esc(safe.href)}" target="_blank" rel="noopener noreferrer">${esc(label)}&nbsp;↗</a>`;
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
const i18n = window.UII18n;
const text = (zh, en) => i18n.locale === 'en' ? en : i18n.locale === 'zh-Hant' ? i18n.toT(zh) : zh;
const sampleName = (product, locale) => i18n.productName('flow:' + product.id, product.name, locale);
const normalizeSearch = value => i18n.toS(value).toLocaleLowerCase();
const categoryName = product => text(product.category, i18n.toEnglish(product.category));
const destinationName = destination => text(destination.label, i18n.toEnglish(destination.label));
const content = document.getElementById('content');
const context = document.getElementById('context');
const navigation = document.getElementById('subnav');
const selectionTools = document.getElementById('ops-panel');
const styles = document.createElement('link');
styles.rel = 'stylesheet';
styles.href = new URL('styles.css', import.meta.url).href;
root.append(styles);
document.head.append(styles.cloneNode());

let dockFilters, dockToggle, heldSelection, expandedFilters = false;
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

function updateDockToggle() {
  if (!dockToggle) return;
  dockFilters.toggleAttribute('data-static-filters-expanded', expandedFilters);
  dockToggle.setAttribute('aria-expanded', String(expandedFilters));
  const label = expandedFilters ? text('收起详细筛选', 'Hide detailed filters') : text('展开详细筛选', 'Show detailed filters');
  if (dockToggle.textContent !== label) dockToggle.textContent = label;
}

function mountDockFilters() {
  updateDockState();
  const filters = app.route === 'research' ? root.querySelector('.selection-filters') : null;
  if (filters === dockFilters) {
    updateDockToggle();
    return;
  }
  dockFilters = filters;
  dockToggle = null;
  if (!filters) {
    expandedFilters = false;
    return;
  }
  filters.id = 'static-selection-filters';
  dockToggle = document.createElement('button');
  dockToggle.type = 'button';
  dockToggle.dataset.staticExpandFilters = '';
  dockToggle.setAttribute('aria-controls', filters.id);
  updateDockToggle();
  dockToggle.addEventListener('click', () => {
    expandedFilters = !expandedFilters;
    updateDockToggle();
  });
  filters.querySelector('.quick-line').after(dockToggle);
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
let stockTarget = null;
const costKey = scope => 'flowcommerce.quick-cost.v1/' + scope;
function storedCost(row) {
  const {market,platform}=app.bridge.a.current();
  const key=costKey(JSON.stringify([row.productId,trialLane(row)?.market || market,platform]));
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
window.FCStaticCosts = {
  listingBlock() {
    const {empty, hold} = costStatus(app.current(), window.Operations.activeBatch());
    return empty || hold;
  },
  transit(row) {
    const lane=trialLane(row);
    if(!lane)return null;
    const key=stockKey(row);
    return transit(lane,storedCost(row)?.shipping?.profiles?.[key]?.saved?.carrier);
  },
  open(row) {
    const {market} = app.bridge.a.current();
    const lane=trialLane(row);
    if(lane && lane.market!==market) {
      const name={US:text('美国','US'),GB:text('英国','UK'),SG:text('新加坡','Singapore')}[lane.market];
      app.notify(text('该仓属于'+name+'市场。请先在「商品与市场」切换销售市场。','This warehouse serves '+name+'. Select the matching sales market first.'));
      return;
    }
    if (!app.select(row.productId, market)) {
      app.notify(text('该商品暂不能打开成本核算。','Costing is unavailable for this product.'));
      return;
    }
    confirmCostProduct(row.productId);
    stockTarget = row;
    revealShipping = true;
    app.show('cost','trial');
  },
  pressure(row,balance) {
    return savedPressure(storedCost(row),row,balance);
  },
};
let focused, evidence, quotes, monitor;
let confirmedProductId = null;
// 单品确认不覆盖试销清单。只在同一标签刷新成本页时恢复本次选择。
const costSelectionKey = 'flowcommerce.cost-selection.v1';
if (location.hash === '#flow/cost') {
  try { confirmedProductId = sessionStorage.getItem(costSelectionKey); } catch {}
}
function confirmCostProduct(id) {
  if (id && confirmedProductId === id) return;
  confirmedProductId = id;
  try {
    if (id) sessionStorage.setItem(costSelectionKey, id);
    else sessionStorage.removeItem(costSelectionKey);
  } catch {}
}
// 本地预览可直接从指定样品进入试算，不改试销清单或已存单据。
let previewSku=['localhost','127.0.0.1'].includes(location.hostname) && location.hash==='#flow/cost'
  ? new URLSearchParams(location.search).get('costSku') : null;
let revealShipping=false;
let query = '', scheduled = false;
const sample = () => samples.find(product => product.id === app.current()?.flowId);
const selectedDestination = () => evidence?.destinationMarkets?.[app.bridge.a.current().market];
function heldPolicy(product, destination = selectedDestination()) {
  return importPolicies(destination, evidence?.products[product.n]).find(policy => policy.demoHold);
}
window.FCStaticHold = id => {
  const product = samples.find(item => 'flow:' + item.id === id);
  return product && heldPolicy(product)?.demoHold;
};

function evidenceCopy(item) {
  if (i18n.locale === 'en' && item.en) return {...item, ...item.en, lang:'en'};
  return {...item, lang:'zh-Hans'};
}

function evidenceItems(items) {
  return `<ul class="static-evidence-items">${items.map(item => {
    const {text, sourceLabel, conditions, lang} = evidenceCopy(item);
    return `<li lang="${lang}"><p>${esc(text)}</p>${conditions ? `<p class="hint">${esc(conditions)}</p>` : ''}
      ${link(item.url, sourceLabel, 'static-evidence-source')}</li>`;
  }).join('')}</ul>`;
}

const feedbackView = createFeedbackView(root, {text, esc, link});

function selectionResearch(entry, destination) {
  const outgoing = evidence.exportSupport ?? [];
  const incoming = importPolicies(destination, entry);
  const market = destination ? destinationName(destination) : '';
  return `<div class="static-selection-research">
    ${feedbackView(entry)}
    ${incoming.length || outgoing.length ? `<details class="static-evidence-policy">
      <summary>${text('政策支持', 'Policy references')} · ${incoming.length ? esc(text(market + '进口', 'Imports to ' + market)) : text('中国出口', 'Exports from China')}</summary>
      ${incoming.length ? `<h3>${esc(text(market + '进口核查', 'Import checks for ' + market))}</h3>${evidenceItems(incoming)}` : ''}
      ${outgoing.length ? `<h3>${text('中国出口退运', 'Return of goods exported from China')}</h3>${evidenceItems(outgoing)}` : ''}
    </details>` : ''}
  </div>`;
}

function selectionEvidence(entry, score, destination) {
  if (!entry) return `<p class="hint">${text('选品依据待补。', 'Selection evidence is pending.')}</p>`;
  const copy = evidenceCopy(entry);
  const reason = `<p lang="${copy.lang}">${esc(copy.reason)}</p>`;
  const nextSteps = `${selectionResearch(entry, destination)}<p class="hint"><strong>${text('拿样前核对', 'Check before ordering samples')}</strong> <span lang="${copy.lang}">${esc(copy.risk)}</span></p>`;
  if (score === null) return `${reason}<p class="hint">${text('演示样品 · 待评分', 'Demo sample · Score pending')}</p>${nextSteps}`;
  const factors = evidence.weightLabels.map((label, index) =>
    `<li><span>${esc(text(label, i18n.toEnglish(label)))}</span><meter min="0" max="100" value="${entry.factors[index]}"></meter><span>${entry.factors[index]} / 100</span></li>`).join('');
  const heading = entry.relation === 'comparison' ? text('同类对照演示分', 'Comparable product score') : text('五维演示分', 'Five-factor demo score');
  return `${reason}
    <details><summary>${heading} · ${score.toFixed(2)} / 100</summary>
      <ul class="static-facts">${factors}</ul><p class="hint">${text('采用人工预填的基础分，按当前权重计算。', 'The current weights are applied to manually assigned base scores.')}</p></details>
    ${nextSteps}`;
}

function filterCards(region) {
  const needle = normalizeSearch(query.trim());
  const cards = region.querySelectorAll('[data-static-search]');
  let count = 0;
  for (const card of cards) {
    card.hidden = !card.dataset.staticSearch.includes(needle);
    if (!card.hidden) count++;
  }
  region.querySelector('[data-static-count]').textContent = count
    ? text(`显示 ${count} / ${cards.length} 款候选`, `Showing ${count} of ${cards.length} candidates`)
    : text('当前候选中没有匹配的商品。', 'No matching products.');
}

function screeningSummary(destination, eligible, held) {
  if (!destination) return '';
  const market = destinationName(destination);
  const heading = text(market + '·法规初筛', market + ' · Regulatory screening');
  const count = text(`保留 ${eligible.length} / ${samples.length} 款 · 暂缓 ${held.length} 款`,
    `${eligible.length} of ${samples.length} eligible · ${held.length} on hold`);
  return `<div class="static-screening">
    <p><strong>${esc(heading)}</strong>　${count}</p>
    ${held.length ? `<details><summary>${text('查看暂缓商品与原因', 'View products on hold and reasons')}</summary>
      <ul class="static-evidence-items">
      ${held.map(({product, policy}) => {
        const copy = evidenceCopy(policy);
        return `<li><strong>${esc(product.sku)} ${esc(sampleName(product))}</strong>
        <p>${text('演示暂缓', 'Demo hold')} · <span lang="${copy.lang}">${esc(copy.demoHold)}</span></p>
        <p class="hint" lang="${copy.lang}">${esc(copy.text)} ${esc(copy.conditions)}</p>
        ${link(policy.url, copy.sourceLabel, 'static-evidence-source')}</li>`;
      }).join('')}
    </ul></details>` : ''}
  </div>`;
}

function renderSelection() {
  const panel = root.querySelector('[data-recommendation-content]');
  if (!panel) return;
  const heading = panel.previousElementSibling;
  const title = text('加权推荐', 'Weighted recommendations');
  if (heading.textContent !== title) heading.textContent = title;
  if (!evidence) {
    const status = panel.querySelector('[role="status"]');
    const message = evidenceFailed
      ? text('选品依据加载失败，重新打开选品研究可重试。', 'Could not load the recommendations. Reopen Product research to retry.')
      : text('正在加载推荐…', 'Loading recommendations…');
    if (status && status.textContent !== message) status.textContent = message;
    return;
  }
  const {market} = app.bridge.a.current();
  const destination = evidence.destinationMarkets?.[market];
  const {eligible, held} = screenSamples(samples, evidence.products, destination);
  const weights = app.bridge.a.selectionWeights();
  const ranked = rankSamples(eligible, evidence.products, weights);
  const resultKey = `${market}:${weights.join(',')}:${i18n.locale}`;
  if (panel.dataset.staticReady !== 'true') {
    root.querySelector('[data-native-keyword-research]')?.remove();
    panel.dataset.staticReady = 'true';
    panel.removeAttribute('aria-busy');
    panel.innerHTML = `<div data-static-demo>
      <div data-static-screen></div>
      <label class="static-actions"><span data-static-query-label></span> <input type="search" data-static-query value="${esc(query)}"></label>
      <p class="hint" data-static-count></p>
      <div data-static-evidence hidden></div>
      <div class="productGrid static-results"></div>
    </div>`;
  }
  if (panel.dataset.staticMarket !== market || panel.dataset.staticLocale !== i18n.locale) {
    panel.dataset.staticMarket = market;
    panel.dataset.staticLocale = i18n.locale;
    panel.querySelector('[data-static-screen]').innerHTML = screeningSummary(destination, eligible, held);
    panel.querySelector('[data-static-query-label]').textContent = text('搜索商品', 'Search products');
    panel.querySelector('[data-static-query]').placeholder = text('商品名、类目或 SKU', 'Product name, category, or SKU');
  }
  if (panel.dataset.staticRanking !== resultKey) {
    panel.dataset.staticRanking = resultKey;
    panel.querySelector('.static-results').innerHTML = ranked.map(({product, score}, index) => {
      const entry = evidence.products[product.n];
      const name = sampleName(product);
      const category = categoryName(product);
      const rank = index + 1;
      const value = score?.toFixed(2) ?? '';
      const scoreText = entry?.relation === 'comparison' ? text('同类对照分', 'Comparable product score') : text('原款演示分', 'Sample score');
      const scoreLine = score === null ? text('演示样品 · 待评分', 'Demo sample · Score pending') :
        text(`第 ${rank} 名 · ${scoreText} ${value} / 100`, `Rank ${rank} · ${scoreText} ${value} / 100`);
      const searchTerms = [product.name, sampleName(product, 'en'), product.sku, product.category, i18n.toEnglish(product.category), product.brand];
      return `<article class="panel" data-static-search="${esc(normalizeSearch(searchTerms.join(' ')))}">
        <img data-static-image src="${esc(rootAsset(FCCardImage(product.image)))}" alt="${esc(name)}" width="320" height="160" loading="lazy" decoding="async">
        <h3>${esc(name)}</h3><p class="hint">${esc(product.sku)} · ${esc(category)}</p>
        <p class="hint" data-static-score data-rank="${rank}" data-score-value="${value}" data-score-label="${esc(scoreText)}">${scoreLine}</p>
        <div class="static-actions">
          <button type="button" data-static-view="${product.n}">${text('查看选品依据', 'View selection evidence')}</button>
          <label class="compact-card-pick"><input type="checkbox" data-compact-pick="flow:${esc(product.id)}"><span>${text('加入试销清单', 'Add to trial list')}</span></label>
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
    const name = sampleName(product);
    const label = text('选品依据', 'Selection evidence');
    detail.dataset.result = `${focused}:${resultKey}`;
    detail.innerHTML = `<section class="panel" aria-label="${label}" tabindex="-1">
      <div class="static-actions">
        <img class="static-summary-image" src="${esc(rootAsset(FCCardImage(product.image)))}" width="112" height="112" alt="${esc(name)}">
        <div><h2>${esc(name)} · ${label}</h2><p class="hint">${esc(product.sku)} · ${esc(categoryName(product))}</p></div>
      </div>
      ${selectionEvidence(evidence.products[product.n], score, destination)}
      <div class="static-actions"><button class="primary" type="button" data-static-confirm="${product.n}">${text('确认选品并查看报价', 'Confirm product and view quotes')}</button>
        <button type="button" data-static-close>${text('收起选品依据', 'Close selection evidence')}</button></div>
    </section>`;
  }
}

function staticOffers(records) {
  return records.map((record, index) => {
    const verified = hasVerifiedTiers(record);
    const reference = calculateSnapshotCost(record, record.referenceQuantity);
    const copy = evidenceCopy(record);
    const listing = !verified && !reference && record.status === 'lead' && record.skuId
      ? costFromUnitPrice(record.listedPrice, 1) : null;
    const displayUnit = verified ? copy.unit : copy.snapshotUnit || copy.unit;
    const unit = displayUnit ? costUnit(displayUnit, text) : text('采购单位', 'purchase unit');
    const estimateNote = listing && (displayUnit
      ? text('按 SKU 挂牌价试算。实际阶梯价和运费待核。', 'Estimate based on the SKU listing price. Confirm tier pricing and shipping.')
      : text('计价单位待核。按 SKU 挂牌价试算，阶梯价和运费待核。', 'Estimate based on the SKU listing price. Confirm the pricing unit, tier pricing, and shipping.'));
    const manual = record.quoteOrigin === 'manual' && Boolean(reference);
    const steps = verified ? record.tiers.map(tier => text(`${number(tier.minQty)} ${unit}起 ${money.format(tier.price)}`, `${money.format(tier.price)} from ${number(tier.minQty)} ${unit}`)) : [];
    const itemPrice = Number.isFinite(record.detailListedPrice) && record.detailListedPrice !== record.listedPrice
      ? text(`官方商详商品级价格 ${money.format(record.detailListedPrice)}，规格与阶梯对应关系待核。`,
        `The product page lists ${money.format(record.detailListedPrice)}. Confirm the price for this specification and order tier.`) : '';
    return {
      id:`reference-${index}`, supplier:copy.supplier, preferred:manual,
      spec:copy.officialSku || copy.title, date:record.checkedAt,
      price:verified ? record.tiers[0].price : record.listedPrice,
      displayUnit,
      priceKind:manual ? text('核实价', 'Verified price') : verified ? text('阶梯价', 'Tier price') : record.priceLabel?.includes('参考') ? text('参考价', 'Reference price') : Number.isFinite(record.listedPrice) ? text('挂牌价', 'Listed price') : text('待询价', 'Request a quote'),
      detail:[...new Set([copy.packageSize, ...steps, copy.variantNote, itemPrice, copy.sourceNote, reference && copy.snapshotNote].filter(Boolean))].join(' · '),
      minimum:verified ? record.tiers[0].minQty : record.minimum,
      quantityLimit:verified ? record.tiers.at(-1).minQty : record.referenceQuantity,
      exactQuantity:reference ? record.referenceQuantity : null, referencePrice:reference?.unitPrice ?? listing?.unitPrice,
      unit, estimateNote, selectable:verified || Boolean(reference || listing),
      sources:link(record.productUrl, copy.productLabel || text('1688 商品页', '1688 product page')) +
        link(record.shopUrl, copy.shopLabel || text('1688 店铺', '1688 store')) + link(record.priceSourceUrl, text('价格出处', 'Price source')),
      priceAt:qty => (verified ? calculateCost(record, qty) : calculateSnapshotCost(record, qty))?.unitPrice ?? null,
      describe:(_, price) => price == null ? (reference
        ? text(`该挂牌回执仅适用于 ${number(record.referenceQuantity)} ${unit}，当前数量需重新核价。`, `This quote covers ${number(record.referenceQuantity)} ${unit}. Confirm pricing for this quantity.`)
        : text(`当前数量未达到起订量 ${number(record.tiers[0].minQty)} ${unit}。`, `Minimum order: ${number(record.tiers[0].minQty)} ${unit}.`))
        : manual ? text(`按已核对的 ${number(record.referenceQuantity)} ${unit}供应价试算。税运另计。`, `Estimate based on the verified quote for ${number(record.referenceQuantity)} ${unit}. Taxes and shipping are separate.`)
        : reference ? text('按已记录的挂牌规格和查询数量试算，实际下单前请核价。', 'Estimate uses the listed specification and quoted quantity. Confirm pricing before you order.') : text('已按首批数量匹配阶梯报价。', 'The quote tier matches the first-batch quantity.'),
    };
  }).sort((a, b) => Number(b.preferred) - Number(a.preferred));
}

function nativeOffers(product, project) {
  // The trial engine indexes recorded offers after its built-in price scenarios.
  const offset = product.offers?.length || 0;
  return (project.quotes || []).map((offer, index) => {
    const source = offer.source?.replace(/^(商家录入|1688 实时挂牌)(?= · )/,
      label => label === '商家录入' ? text(label, 'Merchant-entered quote') : text(label, '1688 live listing'));
    return {
      id:`native-${index + offset}`, supplier:offer.name, spec:source, date:offer.checkedAt, sources:link(offer.url, text('原始报价', 'Original quote')),
      price:offer.low, displayUnit:costUnit('件', text), priceKind:offer.onlyQty ? text('查询价', 'Quoted price') : text('录入价', 'Entered price'),
      detail:offer.bulk ? text(`${number(offer.bulk)} 件起 ${money.format(offer.high)} / 件`, `${money.format(offer.high)} per unit from ${number(offer.bulk)} units`) : '',
      unit:costUnit('件', text), minimum:offer.moq, quantityLimit:offer.onlyQty || offer.bulk || offer.moq,
      exactQuantity:offer.onlyQty, referencePrice:offer.onlyQty && offer.onlyQty >= offer.moq ? offer.low : null, selectable:true,
      priceAt:qty => !Number.isSafeInteger(qty) || qty < offer.moq || (offer.onlyQty && qty !== offer.onlyQty)
        ? null : offer.bulk && qty >= offer.bulk ? offer.high : offer.low,
      describe:(_, price) => price == null ? (offer.onlyQty
        ? text(`该回执仅适用于 ${number(offer.onlyQty)} 件，当前数量需重新核价。`, `This quote covers ${number(offer.onlyQty)} units. Confirm pricing for this quantity.`)
        : text(`当前数量未达到起订量 ${number(offer.moq)} 件。`, `Minimum order: ${number(offer.moq)} units.`))
        : `${source || text('已录入的供应商报价', 'Supplier quote on file')} · ${text('已按首批数量匹配采购单价。', 'The purchase price matches the first-batch quantity.')}`,
    };
  });
}

function offerCard(offer) {
  const unit = offer.displayUnit?.split(/[（(]/)[0].trim();
  const price = Number.isFinite(offer.price) ? money.format(offer.price) : '—';
  const quantity = offer.exactQuantity || offer.minimum;
  const basis = Number.isFinite(quantity) ? `${offer.exactQuantity ? text('询价量', 'Quoted quantity') : text('起订', 'Minimum order')} ${number(quantity)}${unit ? ' '+unit : ''}` : '';
  const info = `<span class="quote-supplier"><strong>${esc(offer.supplier)}</strong><small>${esc(offer.spec)}</small></span>
    <span class="quote-amount"><b>${esc(price)}</b><small>${unit ? '/ '+esc(unit) : esc(offer.priceKind)}</small></span>`;
  const meta = [unit && offer.priceKind, basis, offer.date].filter(Boolean);
  return `<article class="quick-quote">
    ${offer.selectable ? `<button type="button" data-cost-offer="${esc(offer.id)}" aria-pressed="false">${info}</button>`
      : `<div class="quick-quote-pending">${info}</div>`}
    <div class="quote-meta"><span class="quote-selected">${text('当前试算', 'In use')}</span>${meta.map(value => `<span>${esc(value)}</span>`).join('')}</div>
    ${offer.sources ? `<div class="static-actions quick-quote-links">${offer.sources}</div>` : ''}
    ${offer.detail ? `<details><summary>${text('核价明细', 'Quote details')}</summary><p class="hint">${esc(offer.detail)}</p></details>` : ''}
  </article>`;
}

function costStatus(selected, batch) {
  const item = samples.find(p => p.id === selected?.flowId);
  if (!selected || (item && selected.id !== confirmedProductId && !batch?.productIds.includes(selected.id))) {
    return {empty:text('请先选择要核算的商品', 'Choose a product to estimate costs')};
  }
  if (!item) return {};
  if (!evidence) return evidenceFailed
    ? {empty:text('暂时无法核对市场要求', 'Could not check market requirements'), retry:true}
    : {empty:text('正在核对市场要求…', 'Checking market requirements…'), loading:true};
  // 样品上架编辑器使用美国站。其他市场仍可核价，但转入编辑器前需同时核对美国站。
  const current = heldPolicy(item);
  const policy = current || heldPolicy(item, evidence.destinationMarkets.US);
  if (!policy) return {};
  const destination = current ? selectedDestination() : evidence.destinationMarkets.US;
  const market = destinationName(destination);
  return {hold:text(market+'市场暂缓上架', 'Listing on hold in '+market)+' · '+text(policy.demoHold, policy.en?.demoHold || policy.demoHold)};
}

function openCostListing(productId) {
  if (app.current()?.id !== productId || window.FCStaticCosts.listingBlock()) return;
  app.show('fc-listing', 'flow');
}

function renderCostStatus(area, status) {
  const shortcut = navigation.querySelector('.context-shortcuts [data-route="fc-listing"]');
  if (shortcut) shortcut.disabled = Boolean(status.empty || status.hold);
  let panel = area.querySelector('[data-cost-empty], [data-cost-hold]');
  if (!status.empty && !status.hold) {
    panel?.remove();
    return;
  }
  if (status.empty) {
    area.querySelectorAll('[data-supplier-index], [data-quick-cost], [data-cost-competitors]').forEach(node => node.remove());
  }
  const html = status.hold ? esc(status.hold) : `
    <h1>${esc(status.empty)}</h1>
    ${status.loading ? '' : status.retry
      ? `<button type="button" class="primary" data-cost-retry>${text('重试','Retry')}</button>`
      : `<p>${text('在选品研究中勾选商品，或从选品依据中单独确认一款。','Select products in Product research or confirm one from its selection evidence.')}</p>
         <button type="button" class="primary" data-cost-back>${text('去选品','Choose products')}</button>`}`;
  if (panel?.markup === html) return;
  panel?.remove();
  panel = document.createElement('section');
  panel.setAttribute(status.hold ? 'data-cost-hold' : 'data-cost-empty', '');
  panel.setAttribute('role','status');
  panel.dataset.noI18n = '';
  panel.innerHTML = panel.markup = html;
  panel.querySelector('[data-cost-back]')?.addEventListener('click', () => app.show('research', 'trial'));
  panel.querySelector('[data-cost-retry]')?.addEventListener('click', refreshRoute);
  area.querySelector(':scope > .head').after(panel);
}

function renderQuoteIndex(area) {
  if (!area) return;
  let panel = area.querySelector('[data-supplier-index]');
  const ids = window.Operations.activeBatch()?.productIds || [];
  const catalog = app.catalog();
  const selected = ids.map(id => catalog.find(product => product.id === id)).filter(Boolean);
  const active = app.current()?.id;
  if (selected.length < 2 || !ids.includes(active)) {
    panel?.remove();
    return;
  }
  if (!panel) {
    panel = document.createElement('section');
    panel.className = 'supplier-index';
    panel.setAttribute('data-supplier-index', '');
    panel.setAttribute('data-no-i18n', '');
    const heading = area.querySelector(':scope > .head');
    if (heading) heading.after(panel); else area.prepend(panel);
  }
  panel.setAttribute('aria-label', text('切换已选商品', 'Switch selected products'));
  const markup = '<div class="supplier-index-list">' + selected.map(product => {
    const entry = samples.find(item => item.id === product.flowId);
    const name = entry ? sampleName(entry) : i18n.productName(product.id, product.name);
    const image = entry?.image ? rootAsset(entry.image) : product.image;
    const total = quotes?.[entry?.n]?.length || 0;
    const count = total ? text(`${total} 条报价`, `${total} ${total === 1 ? 'quote' : 'quotes'}`)
      : text('暂无预录报价', 'No saved catalog quotes');
    return `<button type="button" data-supplier-product="${esc(product.id)}" aria-pressed="${active === product.id}">
      ${image ? `<img src="${esc(image)}" alt="" width="38" height="38" loading="lazy">` : ''}
      <span><strong>${esc(name)}</strong>${quotes ? `<small>${esc(count)}</small>` : ''}</span></button>`;
  }).join('') + '</div>';
  if (panel.markup !== markup) {
    panel.innerHTML = markup;
    panel.markup = markup;
  }
}

function renderCost() {
  const selected = app.current();
  const area = root.querySelector('#app');
  const heading = area?.querySelector(':scope > .head');
  if (!heading) return;
  if (selected && window.FCHub?.costTarget === selected.id) confirmCostProduct(selected.id);
  // 从菜单重新进入时恢复清单。单独确认商品时只核算刚确认的这一款。
  const batch = window.Operations.activeBatch();
  if (batch?.productIds.length && !batch.productIds.includes(selected?.id) && selected?.id !== confirmedProductId) {
    const activeId = window.CompactUI.activeProduct(batch);
    if (activeId && app.select(activeId, app.bridge.a.current().market)) {
      app.show('cost', 'trial');
      return;
    }
  }
  const status = costStatus(selected, batch);
  renderCostStatus(area, status);
  if (status.empty) return;
  renderQuoteIndex(area);
  let back = heading.querySelector('[data-cost-back]');
  if (!back) {
    back = document.createElement('button');
    back.type = 'button';
    back.dataset.costBack = '';
    back.dataset.noI18n = '';
    back.addEventListener('click', () => app.show('research', 'trial'));
    heading.append(back);
  }
  back.textContent = text('返回补选', 'Change selection');
  const {market, platform} = app.bridge.a.current();
  const {project, product} = app.bridge.a.summary();
  const currency = {US:'USD', GB:'GBP', SG:'SGD'}[market] || 'USD';
  const scope = JSON.stringify([selected.id, market, platform]);
  const key = costKey(scope);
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
  const openDetails = view?.dataset.quickCost === scope && view.dataset.quickCostLocale !== i18n.locale
    ? [...view.querySelectorAll('details')].map(details => details.open)
    : [];
  if (view?.dataset.quickCost !== scope || view?.dataset.quickCostLocale !== i18n.locale) {
    view?.remove();
    view = document.createElement('section');
    view.dataset.quickCost = scope;
    view.dataset.quickCostLocale = i18n.locale;
    view.className = 'panel quick-cost';
    view.setAttribute('aria-labelledby', 'quick-cost-heading');
    view.setAttribute('data-no-i18n', '');
    area.append(view);
    view.render = mountQuickCost(view, {
      currency, market, draft, text, productId:selected.id,
      save:values => {
        try { localStorage.setItem(key, JSON.stringify(values)); return true; }
        catch { return false; }
      },
      next:() => openCostListing(selected.id),
    });
    if (status.hold) {
      const next = view.querySelector('[data-cost-next]');
      next.disabled = true;
      next.title = status.hold;
      next.textContent = text('暂缓上架', 'Listing on hold');
    }
  }
  const native = nativeOffers(product, project);
  const active = sample();
  const offers = [...staticOffers(quotes?.[active?.n] || []), ...native];
  const currentNative = native.find(offer => offer.id === 'native-' + project.offer);
  if (currentNative && draft.lastNative !== undefined && draft.lastNative !== currentNative.id) {
    draft.selected = currentNative.id;
  }
  draft.lastNative = currentNative?.id ?? '';
  const waitingForSavedQuote = active && !quotes && !quotesFailed &&
    typeof draft.selected === 'string' && draft.selected.startsWith('reference-');
  if (!waitingForSavedQuote && draft.selected !== 'manual' && !offers.some(offer => offer.selectable && offer.id === draft.selected)) {
    const defaults = offers.filter(offer => offer.selectable && !offer.estimateNote);
    const applicable = defaults.find(offer => offer.priceAt(Number(draft.qty)) !== null);
    draft.selected = (currentNative || applicable || defaults[0])?.id ?? '';
  }
  const placeholder = !active || quotes ? text('暂无来源报价，当前按自定单价试算。', 'No supplier quotes are available. Enter a custom unit price to estimate costs.')
    : quotesFailed ? text('报价暂时未能读取，可重新打开此页。', 'Could not load supplier quotes. Reopen this page to retry.') : text('正在读取供应商报价…', 'Loading supplier quotes…');
  const cards = offers.map(offerCard).join('');
  view.render(offers, cards ? '<div class="quick-quotes">' + cards + '</div>' : `<p class="hint" role="status">${placeholder}</p>`, stockTarget?.productId===selected.id ? stockTarget : null);
  stockTarget = null;
  if (revealShipping && (quotes || quotesFailed)) {
    revealShipping=false;
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      if(app.route==='cost')area.querySelector('[data-cost-logistics]')?.scrollIntoView({block:'start'});
    }));
  }
  if (openDetails.length) view.querySelectorAll('details').forEach((details, index) => {
    details.open = Boolean(openDetails[index]);
  });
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
    // 本机预览链接直接展示当前上架商品的销量示例，不替换店铺数据。
    if (['localhost','127.0.0.1'].includes(location.hostname) &&
        new URLSearchParams(location.search).get('monitorExample')==='1' &&
        window.FlowMonitorData.catalog().some(p=>p.demo&&p.id===window.FlowMonitorData.productId())) {
      window.FlowMonitorData.setExample(true);
    }
    window.FlowMonitorSurface.refresh();
  }).catch(() => {
    monitor = null;
    script.remove();
    app.notify(text('监控样例加载失败，重新打开监控页可重试。', 'Could not load sample monitoring data. Reopen the overview to retry.'));
  });
}

function schedule() {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(() => {
    scheduled = false;
    mountDockFilters();
    if (app.route === 'research') renderSelection();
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
    if (app.route === 'cost' && app.engine === 'trial') {
      if(previewSku){
        const target=app.catalog().find(item=>item.demo && item.sku===previewSku);
        previewSku=null;
        if(target && app.select(target.id,app.bridge.a.current().market)){
          confirmCostProduct(target.id);
          revealShipping=true;
          app.show('cost','trial');
          return;
        }
      }
      renderCost();
    }
  });
}

function refreshRoute() {
  if (app.route !== 'cost' && location.hash !== '#flow/cost') confirmCostProduct(null);
  schedule();
  if (['research','cost'].includes(app.route) && !evidence) {
    evidenceFailed = false;
    evidenceRequest ||= json(new URL('evidence.json', import.meta.url)).then(data => {
      if (!Array.isArray(data?.weightLabels) || samples.some(p => !data.products?.[p.n]) ||
          ['US','GB','SG'].some(market => !Array.isArray(data.destinationMarkets?.[market]?.policies))) {
        throw Error('选品依据不完整。');
      }
      evidence = data;
      schedule();
    }).catch(() => {
      evidenceRequest = null;
      evidenceFailed = true;
      schedule();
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
let evidenceRequest, quotesRequest, evidenceFailed = false, quotesFailed = false;

// Both entry points confirm the current screened sample. Do not mutate a
// separately maintained trial list or let it replace an explicit selection.
function confirmSelection(n, {market, platform, alive} = app.bridge.a.current()) {
  const scope = app.bridge.a.current();
  if (app.route !== 'research' || !evidence || scope.locked ||
      scope.market !== market || scope.platform !== platform || (alive && !alive())) return false;
  const product = samples.find(item => item.n === n);
  if (!product || heldPolicy(product)) return false;
  const panel = root.querySelector('[data-static-ready="true"]');
  if (panel?.dataset.staticRanking !== `${market}:${app.bridge.a.selectionWeights().join(',')}:${i18n.locale}` ||
      !panel.querySelector(`[data-static-search]:not([hidden]) [data-static-view="${n}"]:not(:disabled)`)) return false;
  const id = 'flow:' + product.id;
  if (!app.select(id, market)) return false;
  confirmCostProduct(id);
  app.show('cost', 'trial');
  return app.route === 'cost' && app.current()?.id === id;
}
window.FCStaticSelection = {
  confirm: confirmSelection,
  basis(n) {
    const entry = evidence?.products[n];
    if (!entry) return {};
    return {reason:evidenceCopy(entry).reason, factors:entry.factors?.slice(), comparable:entry.relation === 'comparison'};
  },
  retry() {
    if (app.route === 'research' && evidenceFailed) refreshRoute();
    return evidenceRequest;
  },
};

root.addEventListener('click', async event => {
  const quoteProduct = event.target.closest('button[data-supplier-product]');
  if (quoteProduct) {
    const id = quoteProduct.dataset.supplierProduct;
    if (id === app.current()?.id && id === window.CompactUI.activeProduct()) return;
    await window.CompactUI.switchProduct(id);
    requestAnimationFrame(() => {
      if (app.route === 'cost' && app.current()?.id === id) {
        root.querySelector(`[data-supplier-product="${CSS.escape(id)}"]`)?.focus({preventScroll:true});
      }
    });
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
    if (!confirmSelection(+button.dataset.staticConfirm)) {
      app.notify(text('推荐已变化，请从当前结果重新选择。', 'Recommendations changed. Choose a current result.'));
    }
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
// 公用商品切换器也可以明确指定单款，初次加载的默认目录项不算选择。
function costProductChanged(event) {
  if (app.route !== 'cost') return;
  const id = event.type === 'change' && event.target.id === 'shared-product' ? event.target.value
    : event.target.closest('[data-choose][data-then="cost"]')?.dataset.choose;
  if (id && app.current()?.id === id) confirmCostProduct(id);
}
document.addEventListener('change', costProductChanged);
document.addEventListener('click', costProductChanged);
document.addEventListener('integration-route-change', refreshRoute);
document.addEventListener('operations-updated', schedule);
document.addEventListener('warehouse-book-change',schedule);
window.addEventListener('storage',event=>{
  if(app.route==='cost' && (event.key===null || event.key==='flowcommerce.trial-warehouse.v1'))schedule();
});
document.addEventListener('ui-language-change', schedule);
refreshRoute();
