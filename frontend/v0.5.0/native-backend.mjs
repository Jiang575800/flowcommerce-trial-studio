import {createApiClient} from './api-client.mjs';
import {legalEvidenceSummary,validateSourcingTags} from './audit-status.mjs';
// 原页面的连接层，使用首页声明的推荐区域和原有研究入口。
const ROOT = '/api/v1/research/contexts';
const RECOMMENDATION_PAGE_SIZE = 20;
const PRIORITY_COUNT = 5;
const FEE_FIELDS = ['pack', 'freight', 'customs', 'rebate', 'fixed', 'retail', 'fx', 'fee', 'loss'];
const clone = value => structuredClone(value);
const text = value => typeof value === 'string' ? value.trim() : '';
const isProductType = value => typeof value === 'string' && value.length <= 60 && /\p{Script=Han}/u.test(value);
const positive = value => typeof value === 'number' && Number.isFinite(value) && value > 0;
const fail = (message,fields={}) => { throw Object.assign(new Error(message),fields); };
const publicUrl = value => {
  try { const url = new URL(value); return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : ''; }
  catch { return ''; }
};

function recommendationSourceUrl(value, hostname, pathMatches) {
  try {
    if (typeof value !== 'string' || /[\s\\]/u.test(value)) return '';
    const url = new URL(value);
    if (url.protocol === 'https:' && url.hostname === hostname && !url.port && !url.username && !url.password &&
      pathMatches(url.pathname)) return value;
  } catch { /* 不使用失效的来源链接。 */ }
  return '';
}

export function marketRecords(result, queryForItem = () => result.query) {
  if (result?.market !== 'US' || result?.platform !== 'amazon') fail('当前真实历史来源只覆盖美国 Amazon。');
  if (!/^\d{4}-\d{2}$/.test(result.snapshot?.month || '')) fail('历史来源月份缺失，不能标记为当前数据。');
  if (!Array.isArray(result.products)) fail('后端没有返回可核对的历史商品列表。');
  return result.products.flatMap(item => {
    const ref = item.selectionRef;
    if (!ref || ref.sourceMode !== 'historical' || ref.market !== 'US' || ref.platform !== 'amazon' || ref.sourceAsin !== item.asin)
      fail('商品引用与美国 Amazon 历史来源不一致。');
    // 原商品目录要求正数售价；缺价商品不填零，也不借用其他商品价格。
    if (!positive(item.price)) return [];
    const id = 'native-history-' + item.asin;
    const query = queryForItem(item);
    return [{
      id: 'flow:' + id, query, sourceMode: 'historical', month: result.snapshot.month,
      sourceVersion: result.snapshot.version, datasetUrl: publicUrl(result.snapshot.datasetUrl),
      title: item.title, price: item.price, currency: 'USD', url: publicUrl(item.url),
      selectionRef: clone(ref), legal: clone(item.legal ?? null),
      purchaseSignal: item.purchaseSignal ?? null, stars: item.stars ?? null, reviews: item.reviews ?? null,
      product: {
        id, name: `【历史 ${result.snapshot.month}】${query} · ${item.title}`,
        sku: 'HIST-' + item.asin, store: `Amazon 美国站历史样本 ${result.snapshot.month}`,
        category: item.category || '类目待核', price: item.price, currency: 'USD', platforms: ['Amazon'],
        demo: false, image: null, variant: '刊登规格与销售单位待核',
      },
    }];
  });
}

export async function loadSelectionRecommendations(client, values, {page = 1, scoreRevision, signal, destination} = {}) {
  const keys = ['demand', 'competition', 'margin', 'supply', 'content'];
  const weights = Object.fromEntries(keys.map((key, index) => [key, values[index]]));
  const pageSize = RECOMMENDATION_PAGE_SIZE;
  const scope = destination ? {destinationMarket: destination.market, destinationPlatform: destination.platform} : {};
  const result = await client.write('/api/v1/selection/recommendations', {weights, page, pageSize, scoreRevision, ...scope}, signal);
  const screening = result?.destinationScreening;
  if (destination && (screening?.market !== destination.market || screening?.platform !== destination.platform ||
      !Number.isSafeInteger(screening.scannedCount) || !Number.isSafeInteger(screening.excludedCount) ||
      screening.excludedCount < 0 || screening.excludedCount > screening.scannedCount || !Array.isArray(screening.rules)))
    fail('后端未返回当前目的市场和平台的初筛结果。');
  const items = result?.items, pagination = result?.pagination, total = pagination?.total;
  const start = (page - 1) * pageSize;
  if (!text(result?.pool?.id) || result.pool.count !== 25 || !Number.isSafeInteger(result.scoreRevision) ||
    result.scoreRevision < 0 || (scoreRevision !== undefined && result.scoreRevision !== scoreRevision) ||
    pagination?.page !== page || pagination.pageSize !== pageSize || !Number.isSafeInteger(total) ||
    total < (destination ? 0 : PRIORITY_COUNT) || pagination.accessibleTotal !== total ||
    (start >= total && !(destination && page === 1 && total === 0)) ||
    pagination.hasMore !== (start + pageSize < total) || !Array.isArray(items) ||
    items.length !== Math.min(pageSize, total - start) || new Set(items.map(item => item?.asin)).size !== items.length ||
    items.some((item, index) => item?.rank !== start + index + 1 || !/^[A-Z0-9]{10}$/.test(item.asin) ||
      !text(item.title) || !positive(item.price) || !Number.isFinite(item.score) || item.score < 0 || item.score > 100))
    fail('推荐返回的页码、名次或商品数据不完整。');
  const priority = page === 1 ? items.slice(0, result.pool.featuredCount ?? PRIORITY_COUNT) : [];
  if (priority.some(item => !isProductType(item.productType)) ||
      new Set(priority.map(item => text(item.productType))).size !== priority.length)
    fail('推荐返回的前五名未满足五种不同商品的要求。');
  const records = marketRecords({...result, products: items}, item => text(item.productType) || text(item.category) || item.title)
    .map((record, index) => {
      // 历史检索沿用原始标题中的索引词，人工填写的商品类型用于社区和找货。
      const words = record.title.normalize('NFKC').toLowerCase().match(/[a-z0-9]+/g) ?? [];
      const marketQuery = [...new Set(words.filter(word => word.length <= 24))].slice(0, 4).join(' ');
      const {asin, imageUrl, url, score, scores, rank, productType} = items[index];
      return {...record, marketQuery, score, scores, rank, productType: isProductType(productType) ? text(productType) : '',
        imageUrl: recommendationSourceUrl(imageUrl, 'm.media-amazon.com', path => path.startsWith('/images/I/')),
        url: recommendationSourceUrl(url, 'www.amazon.com', path => path === '/dp/' + asin),
      };
    });
  return {month: result.snapshot.month, pool: result.pool, scoreRevision: result.scoreRevision, pagination, records, weights,
    ...(screening ? {destinationScreening:screening} : {})};
}

export function destinationScreeningMarkup(screening, escape) {
  const descriptions = screening.rules.map(rule => {
    const url = publicUrl(rule.url);
    const reference = url.startsWith('https://') ? `<a href="${escape(url)}" target="_blank" rel="noopener noreferrer">${escape(rule.authority)}</a>` : escape(rule.authority);
    return `依据${reference}，本轮按商品标题预先排除${escape(rule.label)} ${escape(rule.excludedCount)} 件`;
  });
  return `<p class="hint" data-destination-screening>已初筛 ${escape(screening.scannedCount.toLocaleString('zh-CN'))} 件。${descriptions.join('。')}。</p>`;
}

export function sourceSummary(record) {
  return `Amazon 美国站 ${record.month} 历史样本 · USD ${record.price} 历史展示价 · 当前售价、销售单位及评分待核`;
}

export function workflowModes(health) {
  const config = health?.nativeWorkflow;
  return {community: ['live', 'recorded', 'simulation'].includes(config?.communityMode) ? config.communityMode : 'live',
    sourcing: ['live', 'simulation'].includes(config?.sourcingMode) ? config.sourcingMode : 'live'};
}

export function setTextIfChanged(node, value) {
  if (node && node.textContent !== value) node.textContent = value;
}

export function clearUnknownCosts(project) {
  if (project.nativeBackendInitialized) return false;
  for (const key of FEE_FIELDS) project[key] = '';
  project.nativeBackendInitialized = true;
  return true;
}

export function mergeSearchAliases(aliases, query) {
  return [...new Set([...(aliases || []), query].filter(value => typeof value === 'string' && value))];
}

export function mergePersistedProducts(existing, managed) {
  if (!Array.isArray(existing)) fail('原商品目录格式异常，未覆盖原数据。');
  const output = clone(existing), ids = new Set(output.map(row => row.id));
  for (const product of managed) if (product.id?.startsWith('native-history-') && !ids.has(product.id)) {
    output.push(clone(product)); ids.add(product.id);
  }
  return output;
}

export function persistedProductsForUnload(raw, fallback, managed) {
  // null表示缺键；键内的JSON null、false与0都是异常原数据，不能当作空目录。
  const existing = raw === null ? fallback : JSON.parse(raw);
  return mergePersistedProducts(existing, managed);
}

export function assertCurrentOperation(expected, current) {
  if (['contextId', 'snapshotId', 'quantity', 'batchId', 'productId'].some(key => expected[key] !== current[key]))
    fail('采购条件、批次或货源已变化，本次计算结果已过期，未回写原页面。');
}

export function requirePurchaseBasis(project) {
  if (project.nativeBackendCostBasis?.unit === 'sales')
    fail('当前单品成本按销售单位展示；重新找货请回原多商品货源区，按“统一采购量”中的采购条数查询。');
}

export function contextInput(record, quantity, modes = {community: 'live', sourcing: 'live'}) {
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100000) fail('请在原采购数量控件填写 1 至 100000 的整数采购数量。');
  if (!isProductType(record.query)) fail('请用明确的中文商品类型重新搜索，再建立社区与货源研究。');
  if (record.selectionRef?.sourceMode !== 'historical') fail('研究必须保留真实历史来源引用。');
  return {query: record.marketQuery || record.query, productType: record.query, selectionRef: clone(record.selectionRef),...(record.productFacts?{productFacts:clone(record.productFacts)}:{}),
    purchaseQuantity: quantity, modes: clone(modes)};
}

export function candidateQuote(candidate, snapshot, productId, quantity, {sourcing = 'live', index = 0} = {}) {
  if (snapshot?.mode !== sourcing || !['live', 'simulation'].includes(sourcing)) fail('货源模式不匹配，不能把存档或仿真报价当作实时结果。');
  if (!['ready', 'partial'].includes(snapshot.status) || candidate?.snapshotId !== snapshot.id) fail('供应快照已变化，请重新查询货源。');
  if (!text(candidate.quote?.unit)) fail('供应商未返回计价单位，不能进行可比报价或成本计算。');
  if (candidate.quote?.purchaseQuantity !== quantity) fail('采购数量已变化，请重新查询货源。');
  if (!positive(candidate.quote?.priceCny) || !Number.isSafeInteger(candidate.conditions?.moq) || candidate.conditions.moq < 1 ||
      !candidate.itemId || !candidate.skuId || candidate.missing?.length) fail('该货源的价格、款式或起订资料待核，不能作为完整报价。');
  if (candidate.conditions.meetsMoq !== true || quantity < candidate.conditions.moq) fail('采购数量尚未达到该款式起订量。');
  const unit = candidate.quote.unit;
  return {
    id: 'native-supplier:' + candidate.id + ':' + index, productId,
    supplier: (sourcing === 'simulation' ? '【仿真挂牌】' : '【实时挂牌】') + (candidate.display?.company || '供应商名称待核'),
    spec: `${candidate.display?.skuTitle || candidate.display?.title || '规格待核'}；计价单位：${unit}`,
    terms: (sourcing === 'simulation' ? '仿真挂牌，非真实可采购报价；' : '实时挂牌参考；') + '交付条件及采购／销售单位换算待确认',
    moq: candidate.conditions.moq, currency: 'CNY', tiers: [{qty: candidate.conditions.moq, price: candidate.quote.priceCny}],
    onlyQty: quantity, source: publicUrl(candidate.display?.url), sourceType: sourcing === 'simulation' ? 'demo' : 'api', quotedAt: '',
    sourceImage: publicUrl(candidate.display?.imageUrl), imageOrigin: 'source-api', purchaseUnit: unit,
    // 获取时间与报价日期不是同一字段；未知费用保留空白。
    fees: {}, verification: (sourcing === 'simulation' ? '仿真样本；' : '实时回执；') + '交付、销售单位和换算尚未确认',
    notes: `${sourcing === 'simulation' ? '仿真' : '实时'}回执获取时间：${snapshot.retrievedAt || '未知'}；报价生效日期未知。`,
    backend: {contextId: candidate.contextId, candidateId: candidate.id, snapshotId: snapshot.id,
      purchaseQuantity: quantity, sourceMode: snapshot.mode, purchaseUnit: unit},
  };
}

export function supplierSelectionInput(quote, quantity, conversion) {
  const ref = quote?.backend;
  if (!ref || ref.purchaseQuantity !== quantity) fail('采购数量或货源引用已变化，请重新查询。');
  if (!conversion) fail('尚未确认销售单位及采购单位换算；当前页面没有对应输入，不能保存为完整成本方案。');
  if (conversion.source !== (ref.sourceMode === 'simulation' ? 'simulation' : 'user_confirmed')) fail('真实货源的单位换算必须来自人工确认，不能使用仿真换算。');
  if (conversion.purchaseUnit !== ref.purchaseUnit || !text(conversion.salesUnit) ||
      !Number.isSafeInteger(conversion.purchaseUnitsPerSalesUnit) || conversion.purchaseUnitsPerSalesUnit < 1 ||
      quantity % conversion.purchaseUnitsPerSalesUnit) fail('采购数量、采购单位与销售单位换算不一致。');
  return {candidateId: ref.candidateId, snapshotId: ref.snapshotId, unitConversion: clone(conversion)};
}

export function simulationConversion(quote, quantity, query) {
  if (quote?.backend?.sourceMode !== 'simulation' || quote.purchaseUnit !== '条' || !/内裤|平角裤/.test(query || ''))
    fail('此商品没有已确认的仿真单位换算，请补充采购与销售单位，不能自动套用内裤样本。');
  const conversion = {purchaseUnit: '条', salesUnit: '三条装', purchaseUnitsPerSalesUnit: 3, source: 'simulation'};
  supplierSelectionInput(quote, quantity, conversion);
  return conversion;
}

export function planProjection(handoff) {
  const calculation = handoff?.calculationInput, plan = handoff?.result?.plans?.[0], e = plan?.economics, a = plan?.assumptions;
  if (!calculation || !e || !a) fail('后端尚未形成完整成本结果，请核对缺失字段。');
  const ratio = calculation.purchaseQuantity / calculation.salesQuantity;
  const known = [ratio, calculation.salesQuantity, calculation.purchaseCnyPerSalesUnit, a.fxCnyPerUsd,
    e.salePriceUsd, e.packagingCnyPerUnit, a.unitWeightKg, plan.shipping?.rateCnyPerKg, a.dutyRate,
    e.fixedCostCny, a.platformFeeRate, e.fulfilmentCnyPerOrder, e.returnAllowanceCnyPerOrder, e.startupCashCny];
  if (known.some(value => typeof value !== 'number' || !Number.isFinite(value)) || ratio < 1) fail('后端成本字段或单位不完整，不补零继续。');
  const freight = a.unitWeightKg * plan.shipping.rateCnyPerKg, tax = calculation.purchaseCnyPerSalesUnit * a.dutyRate;
  return {
    // 单品原公式按销售单位；原多商品报价表仍按采购单位，分开换算。
    single: {qty: calculation.salesQuantity, price: calculation.purchaseCnyPerSalesUnit, retail: e.salePriceUsd,
      fx: a.fxCnyPerUsd, pack: e.packagingCnyPerUnit, freight, customs: tax,
      rebate: 0, fixed: e.fixedCostCny, fee: a.platformFeeRate * 100,
      loss: e.fulfilmentCnyPerOrder + e.returnAllowanceCnyPerOrder},
    batchFees: {pack: e.packagingCnyPerUnit / ratio, freight: freight / ratio, tax: tax / ratio,
      rebate: 0, fixed: e.fixedCostCny},
    purchaseQuantity: calculation.purchaseQuantity, salesQuantity: calculation.salesQuantity,
    purchaseUnit: calculation.purchaseUnit, salesUnit: calculation.salesUnit,
    totalPurchaseCny: calculation.totalPurchaseCny, startupCashCny: e.startupCashCny,
    inventoryCostCnyPerPurchaseUnit: (calculation.purchaseCnyPerSalesUnit + e.packagingCnyPerUnit + freight + tax) / ratio,
    sourceMap: {...clone(handoff.sourceMap), rebate: {kind: 'explicit_simulation', simulated: true, value: 0,
      note: '本次仿真未计退税，不代表真实退税率。'}},
  };
}

export async function calculateSelectionPlan(client, quote, quantity, conversion, options = {}, quoteUnitConfirmation) {
  const input = supplierSelectionInput(quote, quantity, conversion), path = `${ROOT}/${encodeURIComponent(quote.backend.contextId)}`;
  const selected = await client.write(path + '/supplier-selection', {...input, ...(quoteUnitConfirmation ? {quoteUnitConfirmation} : {})});
  if (selected.status !== 'selected' || !selected.selection?.id) fail('货源选择仍缺必要字段，未进入成本计算。');
  const result = await client.write(path + '/plan', {selectionId: selected.selection.id, options});
  const current = await client.read(path);
  if (!current.workflow?.evaluation?.current || current.selection?.id !== selected.selection.id ||
      current.workflow.evaluation.handoffId !== result.handoff?.id) fail('成本结果已过期，请按当前货源重新计算。');
  return {handoff: result.handoff, current, projection: planProjection(result.handoff)};
}

export function missingSupplierMessage(result) {
  const status = result?.status || result?.suppliers?.status;
  if (['unauthorized','authorization_required'].includes(status)) return '1688 实时查询尚未授权，请由后端配置有效授权；未使用演示或仿真报价替代。';
  if(status==='rate_limited')return '1688 來源限流，請依後端提示稍後重試；原候選保留。';
  if(status==='upstream_error')return result.snapshot?.error?.message||'1688 上游服務失敗；未使用仿真結果替代。';
  if (status === 'timeout') return '1688 实时查询超时；请稍后通过原查询按钮重试。';
  if (status === 'empty') return '本次实时查询没有返回候选，不代表不存在供应商。';
  if (result?.candidates?.some(row => !row.quote?.unit)) return '已收到货源，但计价单位待核；未生成可用于成本的报价。';
  return result?.snapshot?.error?.message || result?.error?.message || '货源资料尚未齐备，请核对授权、款式、计价单位和起订条件。';
}

export function createResearchClient(options = {}) {
  return createApiClient(options);
}

export function installNativeBackend(win) {
  const I = win.Integration, O = win.Operations, root = I?.roots?.['trial-host'];
  if (!I || !O || !root || win.NativeBackend) return null;
  const client = win.FlowApiClient || createResearchClient({fetcher: win.fetch.bind(win), uuid: () => win.crypto.randomUUID()});
  const jobs = new Map(), supplierJobs = new Map(), communityJobs = new Map();
  const managed = new Map();
  const contextSerial = new Map();
  let searchSerial = 0, searchController, statusMessage = '', modes;
  let recommendation, renderedRecommendation, renderedPanel, renderedLocale;
  const registry = () => O.data().nativeBackend || {version: 1, records: {}};
  const recordFor = id => registry().records[id];
  const selected = () => recordFor(I.current()?.id);
  const message = value => { statusMessage = value; I.notify(value); };
  const save = (id, patch) => O.tx(state => {
    state.nativeBackend ||= {version: 1, records: {}};
    state.nativeBackend.records[id] = {...state.nativeBackend.records[id], ...clone(patch)};
    return true;
  });
  const path = (id, action = '') => `${ROOT}/${encodeURIComponent(id)}${action ? '/' + action : ''}`;
  function legalGuard(id) {
    const r=registry().legalReviews?.[I.bridge.a.current().market+'|'+id];
    if(!r)return;
    const summary=legalEvidenceSummary(r);
    if(summary.status==='needs_review'||summary.status==='excluded')fail('法規仍待覆核／證據不足或已排除；不能以 HTTP 成功放行找貨或完整經濟結論。',{code:'LEGAL_REVIEW_REQUIRED'});
  }
  async function configuredModes() {
    modes ||= workflowModes(await client.read('/api/health'));
    return modes;
  }
  function scopeMatches() {
    const current = I.bridge.a.current();
    return current.market === 'US' && current.platform === 'Amazon';
  }
  function hydrate(records = Object.values(registry().records)) {
    const products = I.bridge.b.products();
    for (const record of records) {
      if (!record.product) continue;
      // 专用 ID 且只补不存在的对象，不覆盖商家已有商品或已补充事实。
      if (record.product && !products.some(item => item.id === record.product.id)) products.push(clone(record.product));
      managed.set(record.product.id, record);
      if (win.DemoEntities?.products) win.DemoEntities.products[record.id] = mergeSearchAliases(win.DemoEntities.products[record.id], record.query);
    }
    I.snapshot();
  }
  function renderStatus() {
    // 原卡片、统计与提示由CategorySearch/CompactUI/UII18n拥有。
    // 不观察它们再改回文本：双方内容不同，即使同值保护也会形成重绘循环。
    // 来源标记留在商品名称、报价verification/notes等数据中；动作结果用原通知出口。
    if (statusMessage) I.notify(statusMessage);
  }
  function currentQuantity(id) {
    const box = win.document.querySelector(`[data-source-qty="${CSS.escape(id)}"]`);
    if (box) return Number(box.value);
    if (I.current()?.id === id) return I.bridge.a.summary().project.qty;
    return Number(win.SourcingCompare?.view(id)?.qty);
  }
  function initializeProject(record) {
    const project = I.bridge.a.summary().project;
    if (clearUnknownCosts(project)) I.bridge.a.select('flow-' + record.product.id, 'US');
  }
  async function ensureContext(id, quantity, {productType, forceLive = false} = {}) {
    legalGuard(id);
    const record = recordFor(id) || {};
    const modes = forceLive ? {community: 'live', sourcing: 'live'} : await configuredModes();
    const keyword = text(productType || record.researchKeyword || record.query || I.catalog().find(product => product.id === id)?.name);
    if (!/[\p{L}\p{N}]/u.test(keyword) || [...keyword].length > 60) fail('请在实时研究栏填写 60 字以内的商品关键词。');
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100000) fail('请填写 1 至 100000 的整数采购数量。');
    const keywordInput = modes.community === 'live' && modes.sourcing === 'live'
      ? {kind: 'product_keyword', query: keyword, productType: keyword, purchaseQuantity: quantity, modes} : null;
    const historic = record.selectionRef && scopeMatches() && keyword === record.query && isProductType(record.query);
    const priorKeyword = keywordInput && JSON.stringify(keywordInput) === record.contextIdentity;
    let input = historic && !priorKeyword ? contextInput(record, quantity, modes) : keywordInput;
    if (!input) fail('当前商品没有历史引用。请使用实时关键词研究。');
    let identity = JSON.stringify(input);
    if (record.contextIdentity === identity && record.contextId) {
      if (record.contextStatus === 'blocked') fail('法规初筛尚未放行，请先核对待补条件。',{code:'RESEARCH_BLOCKED'});
      return record.contextId;
    }
    const key = 'context:' + id + ':' + identity;
    if (jobs.has(key)) return jobs.get(key);
    const serial = (contextSerial.get(id) || 0) + 1;
    contextSerial.set(id, serial);
    const task = (async () => {
      let response;
      try {
        response = await client.write(ROOT, input);
      } catch (error) {
        if (!historic || !keywordInput || !['MARKET_PRODUCT_NOT_FOUND','MARKET_PRODUCT_REFERENCE_MISMATCH'].includes(error.code)) throw error;
        input = keywordInput;
        identity = JSON.stringify(input);
        response = await client.write(ROOT, input);
      }
      if (contextSerial.get(id) !== serial) fail('采购条件已变更，本次结果未写入页面。');
      if (!response.contextId) fail('后端未返回研究 ID。',{code:'CONTEXT_ID_MISSING',requestId:response.requestId});
      const contextId = response.contextId;
      await save(id, {id,contextId,contextKind:response.context?.kind,contextStatus:response.status,contextRequestId:response.requestId,
        contextIdentity:identity,researchKeyword:keyword,modes:input.modes,purchaseQuantity:quantity,workflow:null,communityRequested:false,
        contextHistory:record.contextId?{...record.contextHistory,[record.contextId]:{contextId:record.contextId,workflow:record.workflow,selectedTags:record.selectedTags||[],sourcingTagDrafts:record.sourcingTagDrafts||{},savedAt:new Date().toISOString()}}:record.contextHistory||{},
        selectedTags:[],sourcingTagDrafts:{},communityError:null,supplierError:null,handoffCurrent:false,
        staleHandoffId:record.handoff?.id||null,supplierSnapshot:null,supplierCandidates:[],supplierMessage:'尚未查询实时货源。'});
      await refreshWorkflow(id, contextId);
      if(response.status==='blocked')fail('法规初筛尚未放行，研究已保存供补证回读。',{code:'RESEARCH_BLOCKED',contextId,requestId:response.requestId});
      return contextId;
    })();
    jobs.set(key, task);
    try { return await task; } finally { jobs.delete(key); }
  }
  async function refreshWorkflow(id, contextId) {
    const response = await client.read(path(contextId));
    if (recordFor(id)?.contextId === contextId) await save(id, {workflow: response.workflow,contextStatus:response.status,readRequestId:response.requestId,
      handoffCurrent:response.workflow?.evaluation?.current===true&&recordFor(id)?.handoff?.id===response.workflow.evaluation.handoffId});
    return response;
  }
  async function collectCommunity(id, contextId, {refresh=false} = {}) {
    if (communityJobs.has(contextId)) return communityJobs.get(contextId);
    if (recordFor(id)?.communityRequested && !refresh) return;
    const task = runCommunity(id, contextId, refresh);
    communityJobs.set(contextId, task);
    try { return await task; } finally { communityJobs.delete(contextId); }
  }
  async function runCommunity(id, contextId, refresh) {
    await save(id, {communityRequested: true, communityError: null});
    try {
      const result = await client.write(path(contextId, 'community'), {action: 'collect', ...(refresh ? {refresh:true} : {})});
      if (recordFor(id)?.contextId !== contextId) return;
      await save(id, {community: result});
      await refreshWorkflow(id, contextId);
      const count = recordFor(id)?.workflow?.community?.claims?.filter(item => item.status === 'supported_excerpt').length || 0;
      const label = {live: '实时', recorded: '存档回放', simulation: '仿真'}[recordFor(id)?.modes?.community];
      if (I.current()?.id === id) message(`知乎${label}研究：${count} 条有据观点；原评分保持待补，未用观点推算销量或转换率。`);
    } catch (error) {
      if (recordFor(id)?.contextId === contextId) await save(id, {communityError: error.message, communityRequested: false});
      if (I.current()?.id === id) message('知乎研究未完成：' + error.message);
    }
  }
  async function search(query, page = 1) {
    query = text(query);
    if (!query || query.length > 120) fail('请输入 1 至 120 个字符的商品关键词。');
    if (!scopeMatches()) fail('真实历史数据只覆盖美国 Amazon，请先在原市场与平台控件选择美国、Amazon。');
    const serial = ++searchSerial;
    searchController?.abort(); searchController = new AbortController();
    message('正在查询 Amazon 美国站历史原表；市场来源不会改为仿真数据。');
    const result = await client.write('/api/v1/research/us-market', {query, page, pageSize: 20}, searchController.signal);
    if (serial !== searchSerial || !scopeMatches() || root.querySelector('#research-category-search')?.value.trim() !== query) return;
    const records = marketRecords(result);
    hydrate(records);
    await O.tx(state => {
      state.nativeBackend ||= {version: 1, records: {}};
      for (const record of records) {
        const old = state.nativeBackend.records[record.id];
        state.nativeBackend.records[record.id] = {...old, ...record, marketQuery: undefined,queries: mergeSearchAliases(old?.queries, record.query)};
      }
      state.nativeBackend.search = {query, page, pagination: clone(result.pagination), snapshot: clone(result.snapshot), match: clone(result.match),
        legalScreening: clone(result.legalScreening), evidenceGaps: clone(result.evidenceGaps), productIds: records.map(row => row.id)};
      return true;
    });
    win.CategorySearch?.enhance(); win.OperationsUI?.mount();
    const omitted = result.products.length - records.length;
    message(`${result.snapshot.month} 美国 Amazon 历史原表：匹配 ${result.pagination?.total ?? result.match?.count ?? records.length} 条，展示前 ${records.length} 个有历史价格的候选${omitted ? `；${omitted} 个缺价候选未填零导入` : ''}。当前售价、库存、趋势及评分待核。`);
  }
  function renderRecommendations(panel, state) {
    const locale = win.UII18n.locale;
    if (panel === renderedPanel && state === renderedRecommendation && locale === renderedLocale) return;
    renderedPanel = panel;
    renderedRecommendation = state;
    renderedLocale = locale;
    const escape = win.ProductUI.esc;
    const L = win.OperationsUI.L;
    setTextIfChanged(panel.querySelector('[data-recommendation-heading]'), L('加权推荐','Weighted recommendations'));
    const content = panel.querySelector('[data-recommendation-content]');
    content.setAttribute('aria-busy', String(state.status === 'loading'));
    if (state.status === 'loading') {
      content.innerHTML = `<p role="status">${L('正在按当前权重排序…','Ranking with the current weights…')}</p>`;
    } else if (state.status === 'error') {
      content.innerHTML = `<p role="alert">${escape(state.message)}</p><button type="button" data-recommendation-retry>${L('重新加载推荐','Reload recommendations')}</button>`;
    } else {
      const {month, pagination: {page, pageSize, total, hasMore}, records, destinationScreening} = state.result;
      const pageCount = Math.ceil(total / pageSize);
      const firstRank = records[0]?.rank, lastRank = records.at(-1)?.rank;
      const range = L(`第 ${firstRank}–${lastRank} 名，共 ${total.toLocaleString()} 款`, `Ranks ${firstRank}–${lastRank} of ${total.toLocaleString()}`);
      content.innerHTML = `${destinationScreeningMarkup(destinationScreening, escape)}
        <p class="hint">${escape(month)} ${L('美国 Amazon 历史商品','US Amazon historical catalogue')}${records.length ? ' · '+range : ''}</p>
        ${records.length ? '' : `<p role="status">${L('本轮暂无可推荐商品。','No recommendations in this round.')}</p>`}
        ${pageCount > 1 ? `<nav class="buttons" aria-label="${L('推荐分页','Recommendation pages')}">
          <button type="button" data-recommendation-page="${page - 1}" ${page === 1 ? 'disabled' : ''}>${L('上一页','Previous page')}</button>
          <form class="buttons" data-recommendation-page-form><label>${L('页码','Page')} <input name="page" type="number" min="1" max="${pageCount}" value="${page}" required style="width:6em"> / ${pageCount}</label><button type="submit">${L('跳转','Go')}</button></form>
          <button type="button" data-recommendation-page="${page + 1}" ${hasMore ? '' : 'disabled'}>${L('下一页','Next page')}</button>
        </nav>` : ''}
        <div class="productGrid">${records.map(record => `
          <article class="panel" data-recommended-asin="${escape(record.selectionRef.sourceAsin)}" data-recommendation-rank="${record.rank}">
            ${record.imageUrl ? `<img data-recommendation-image src="${escape(record.imageUrl)}" alt="${escape(L((record.productType || record.title) + '商品图片', 'Product image: ' + (record.productType || record.title)))}"
              ${record.rank > PRIORITY_COUNT ? 'loading="lazy"' : ''}
              referrerpolicy="no-referrer" width="320" height="160" style="display:block;width:100%;object-fit:contain">` : ''}
            <p class="hint" data-recommendation-image-fallback ${record.imageUrl ? 'hidden' : ''}>${L('图片暂不可用','Image unavailable')}</p>
            <h3>${record.rank}. ${escape(record.productType || record.title)}</h3>
            ${record.productType ? `<p>${escape(record.title)}</p>` : `<p class="hint">${escape(record.product.category)}</p>`}
            <p class="hint">${L('历史展示价','Historical price')} USD ${record.price.toFixed(2)} · ASIN ${escape(record.selectionRef.sourceAsin)}</p>
            <div class="buttons">
              ${record.url ? `<a href="${escape(record.url)}" target="_blank" rel="noopener noreferrer">${L('在 Amazon 查看商品','View product on Amazon')}</a>`
                : `<span class="hint">${L('Amazon 商品链接暂不可用','Amazon product link unavailable')}</span>`}
              ${record.productType && scopeMatches() ? `<button type="button" data-recommendation-view="${escape(record.id)}">${L('查看选品依据','View research details')}</button>` : ''}
            </div>
            ${record.productType || !scopeMatches() ? '' : `<details><summary>${L('查看选品依据','View research details')}</summary>
              <p>${[[L('星级','Stars'), record.stars], [L('评论数','Reviews'), record.reviews], [L('购买档位','Purchase tier'), record.purchaseSignal]]
                .filter(([, value]) => Number.isFinite(value)).map(([label, value]) => `${label} ${value}`).join(' · ')}</p>
              <form data-recommendation-research="${escape(record.id)}"><label>${L('中文商品类型','Product type in Chinese')} <input name="productType" required maxlength="60" value="${escape(isProductType(recordFor(record.id)?.query) ? recordFor(record.id).query : '')}"></label>
                <button type="submit">${L('进入商品研究','Open product research')}</button></form>
            </details>`}
          </article>`).join('')}</div>`;
    }
  }
  function updateRecommendations(navigation) {
    const panel = I.route === 'research' && root.querySelector('[data-selection-recommendations]');
    if (!panel) {
      recommendation = renderedRecommendation = renderedPanel = undefined;
      return;
    }
    const weights = I.bridge.a.selectionWeights();
    const {market, platform} = I.bridge.a.current();
    const destination = {market, platform: platform === 'Amazon' ? 'amazon' : 'tiktok_shop'};
    const key = JSON.stringify([destination, weights]);
    const sameWeights = recommendation?.key === key;
    if (!navigation && sameWeights) {
      renderRecommendations(panel, recommendation);
      return;
    }
    const {page = 1, scoreRevision} = (sameWeights ? navigation : null) ?? {};
    const pending = {key, page, scoreRevision, status: 'loading'};
    recommendation = pending;
    renderRecommendations(panel, pending);
    if (sameWeights && navigation) {
      const heading = panel.querySelector('[data-recommendation-heading]');
      heading.tabIndex = -1;
      heading.focus({preventScroll: true});
    }
    // 共用客户端会合并相同权重的请求，快速切换时只显示当前权重对应的回执。
    void loadSelectionRecommendations(client, weights, {page, scoreRevision, destination}).then(result => {
      if (recommendation !== pending) return;
      recommendation = {...pending, status: 'ready', result};
      updateRecommendations();
    }).catch(error => {
      if (recommendation !== pending) return;
      if (scoreRevision !== undefined && error.code === 'SELECTION_SCORE_REVISION_MISMATCH') {
        message(win.OperationsUI.L('评分已更新，已返回第 1 页。', 'Scores changed. Returning to page 1.'));
        updateRecommendations({page: 1});
        return;
      }
      recommendation = {...pending, status: 'error', message: error.message};
      updateRecommendations();
    });
  }
  function showRecommendationPage(page) {
    const result = recommendation?.result;
    if (!result || !Number.isSafeInteger(page) || page < 1 || page === result.pagination.page ||
      page > Math.ceil(result.pagination.total / result.pagination.pageSize)) return;
    updateRecommendations({page, scoreRevision: result.scoreRevision});
  }
  async function view(id, {checkContext = false} = {}) {
    const record = recordFor(id); if (!record) return;
    if (!scopeMatches()) fail('此商品来自美国 Amazon 历史原表，请使用对应市场与平台查看。');
    if (!I.select(id, 'US')) fail('当前商品暂时无法切换，请完成正在进行的操作。');
    initializeProject(record); I.show('research', 'trial'); renderStatus();
    // 普通详情只建立本机研究上下文；实时上游仅在用户点击原查询按钮后调用。
    if (checkContext || !record.contextId) await ensureContext(id, currentQuantity(id));
    const sourceMode = (await configuredModes()).sourcing;
    message(sourceSummary(record) + `。原货源查询将使用${sourceMode === 'simulation' ? '明确标注的仿真货源' : '实时货源'}。`);
  }
  async function openRecommendation(id, button, productType) {
    const record = recommendation?.result?.records.find(item => item.id === id);
    if (!record || button?.disabled) return;
    if (button) button.disabled = true;
    try {
      const existing = recordFor(id);
      if (existing?.selectionRef && isProductType(existing.query) && (!productType || productType === existing.query)) {
        await view(id);
        return;
      }
      productType ||= record.productType;
      const product = existing?.product || {...record.product, name: `【历史 ${record.month}】${productType} · ${record.title}`};
      await save(id, {...(existing?.selectionRef ? existing : record), product, query: productType,
        marketQuery: record.marketQuery, queries: mergeSearchAliases(existing?.queries, productType)});
      hydrate([recordFor(id)]);
      await view(id, {checkContext: true});
    } finally { if (button) button.disabled = false; }
  }
  async function suppliers(id, quantity, options = {}) {
    const key = JSON.stringify([id, quantity, options.productType, options.forceLive]);
    if (supplierJobs.has(key)) return supplierJobs.get(key);
    const task = (async () => {
      let contextId, community;
      O.queryProgress.set(id, {status: 'loading'});
      win.document.dispatchEvent(new Event('operations-progress'));
      try {
        contextId = await ensureContext(id, quantity, options);
        await save(id, {handoffCurrent: false, supplierError: null});
        community = collectCommunity(id, contextId, {refresh: options.forceLive && recordFor(id).communityRequested});
        const previous = recordFor(id)?.supplierSnapshot;
        const current = recordFor(id), tags = validateSourcingTags(current?.workflow?.community?.claims||[], (current?.selectedTags||[]).map(tag=>({...tag,text:current?.sourcingTagDrafts?.[tag.claimId]??tag.text})));
        const response = await client.write(path(contextId, 'suppliers'), {tags, ...(previous ? {refresh: true} : {})});
        if (recordFor(id)?.contextId !== contextId) fail('采购条件已变化，本次旧结果未写入报价。');
        await save(id, {supplierSnapshot: response.snapshot, supplierCandidates: response.candidates || [],supplierStatus:response.status,supplierRequestId:response.requestId});
        const read=await refreshWorkflow(id, contextId);
        if(response.snapshot&&read.workflow?.suppliers?.snapshotId!==response.snapshot.id)fail('貨源快照與回讀進度不符，未把舊結果當成目前報價。',{code:'SUPPLIER_SNAPSHOT_MISMATCH',requestId:read.requestId});
        if (recordFor(id)?.contextKind === 'product_keyword' && response.candidates?.length) {
          const note = `1688 实时找货完成，共 ${response.candidates.length} 条候选。请在实时货源区核对报价。`;
          await save(id, {supplierMessage: note});
          O.queryProgress.set(id, {status:'done', qty:quantity});
          win.OperationsUI?.mount(); message(note);
          return [];
        }
        const quotes = [], rejected = [];
        for (const [index, candidate] of (response.candidates || []).entries()) {
          try { quotes.push(candidateQuote(candidate, response.snapshot, id, quantity, {...recordFor(id).modes, index})); }
          catch (error) { rejected.push(error.message); }
        }
        const simulated = recordFor(id)?.modes.sourcing === 'simulation';
        const resultMessage = quotes.length ?
          `已收到 ${quotes.length} 个单位明确的${simulated ? '仿真挂牌，非真实可采购报价' : '实时挂牌'}；${rejected.length ? `${rejected.length} 个候选资料待核。` : ''}销售单位及换算仍待人工确认，未生成完整成本方案。` : missingSupplierMessage(response);
        await save(id, {supplierMessage: resultMessage});
        if (!quotes.length) fail(resultMessage,{code:response.candidates?.length?'SUPPLIER_NEEDS_VERIFICATION':response.status||'SUPPLIER_UNAVAILABLE',requestId:response.requestId});
        await O.tx(state => { for (const quote of quotes) O.saveQuote(state, quote); return true; });
        O.queryProgress.set(id, {status: 'done', qty: quantity});
        win.OperationsUI?.mount(); message(resultMessage); return quotes;
      } catch (error) {
        O.queryProgress.set(id, {status: error.code==='SUPPLIER_NEEDS_VERIFICATION'?'needs-review':'failed', error: error.message});
        if (contextId && recordFor(id)?.contextId === contextId)
          await save(id, {supplierMessage: error.message,supplierError:{code:error.code||null,message:error.message,requestId:error.requestId||null}});
        message(error.message); throw error;
      } finally {
        await community;
        win.FlowConnectionUI?.mount();
        win.document.dispatchEvent(new Event('operations-progress'));
        renderStatus();
      }
    })();
    supplierJobs.set(key, task); try { return await task; } finally { supplierJobs.delete(key); }
  }
  async function selectQuote(quote, conversion, quoteUnitConfirmation) {
    legalGuard(quote.productId);
    const id = quote.productId, record = recordFor(id), quantity = Number(win.SourcingCompare.view(id).qty);
    if (record?.supplierSnapshot?.id !== quote.backend.snapshotId) fail('货源快照已刷新，请选择当前结果。');
    const expected = {productId: id, contextId: quote.backend.contextId, snapshotId: quote.backend.snapshotId,
      quantity, batchId: O.activeBatch()?.id};
    const currentOperation = (state = O.data()) => ({
      productId: I.current()?.id,
      contextId: state.nativeBackend?.records[id]?.contextId,
      snapshotId: state.nativeBackend?.records[id]?.supplierSnapshot?.id,
      quantity: Number(win.SourcingCompare.view(id).qty), batchId: state.selectedBatch,
    });
    assertCurrentOperation(expected, currentOperation());
    if (!conversion) fail('請先確認採購單位與銷售單位換算。');
    const budget = O.activeBatch()?.budget;
    const options = Number.isFinite(budget) && budget >= 0 ? {budgetCny: budget} : {};
    const result = await calculateSelectionPlan(client, quote, quantity, conversion, options, quoteUnitConfirmation);
    const projection = result.projection;
    assertCurrentOperation(expected, currentOperation());
    await O.tx(state => {
      // 等待存储锁后再次核对；旧context内部current不代表浏览器仍处于同一采购操作。
      assertCurrentOperation(expected, currentOperation(state));
      const nativeRecord=state.nativeBackend.records[id];nativeRecord.handoffHistory||=[];
      if(nativeRecord.handoff&&!nativeRecord.handoffHistory.some(x=>x.id===nativeRecord.handoff.id))nativeRecord.handoffHistory.push(clone(nativeRecord.handoff));
      if(!nativeRecord.handoffHistory.some(x=>x.id===result.handoff.id))nativeRecord.handoffHistory.push(clone(result.handoff));
      Object.assign(state.nativeBackend.records[id], {handoff: clone(result.handoff), handoffCurrent: true,
        workflow: clone(result.current.workflow), costSources: clone(projection.sourceMap)});
      const current = state.quotes.find(row => row.id === quote.id);
      current.fees = projection.batchFees;
      current.verification = `後端試算：採購 ${quantity} ${projection.purchaseUnit} → 銷售 ${projection.salesQuantity} ${projection.salesUnit}；費用與費率含仿真假設，逐項來源見明細。`;
      current.notes = '后端逐项来源：' + JSON.stringify(projection.sourceMap);
      const batch = state.batches.find(row => row.id === state.selectedBatch);
      if (!batch?.productIds.includes(id)) fail('请先通过原勾选框把商品加入试销清单。');
      const saved = O.chooseQuote(state, batch.id, quote.id, quantity, projection.batchFees);
      saved.costComplete = true; saved.backendHandoffId = result.handoff.id;
      saved.cost = {...saved.cost, landed: projection.inventoryCostCnyPerPurchaseUnit,
        purchase: projection.totalPurchaseCny, spend: projection.startupCashCny, margin: null};
      return true;
    });
    assertCurrentOperation(expected, currentOperation());
    const comparison = win.SourcingCompare.view(id);
    comparison.fees[quote.id] = clone(projection.batchFees);
    if (!I.select(id, 'US')) fail('当前商品暂不能切换，后端计算已保存，请重新打开。');
    initializeProject(record);
    I.bridge.a.costImport({...projection.single, supplier: '【後端試算】' + projection.salesUnit + '成本', source: quote.source});
    I.bridge.a.summary().project.nativeBackendCostBasis = {unit: 'sales', salesUnit: projection.salesUnit,
      purchaseUnit: projection.purchaseUnit, handoffId: result.handoff.id};
    const explanation = `後端成本試算：採購 ${quantity} ${projection.purchaseUnit} = 銷售 ${projection.salesQuantity} ${projection.salesUnit}；採購貨款 CNY ${projection.totalPurchaseCny}，備貨資金 CNY ${projection.startupCashCny}。來源模式：${quote.backend.sourceMode}。多商品區按採購單位、單品成本按銷售單位；費率與物流含仿真假設，不代表實際採購或投放。`;
    I.bridge.a.summary().project.searchNote = explanation;
    I.bridge.a.select('flow-' + record.product.id, 'US');
    await save(id, {supplierMessage: explanation});
    I.bridge.a.refresh(); win.OperationsUI?.mount(); message(explanation);
  }
  // 覆盖所有原生选择入口，包含勾选后进入成本、商品目录切换；仅首次清理演示默认费用。
  const nativeSelect = I.bridge.a.select;
  I.bridge.a.select = (trialId, market) => {
    const result = nativeSelect(trialId, market);
    const record = managed.get(trialId?.replace(/^flow-/, ''));
    if (result && record && clearUnknownCosts(I.bridge.a.summary().project)) nativeSelect(trialId, market);
    return result;
  };
  const originalQuery = O.query, originalQueryAll = O.queryAll, originalSuppliers = I.bridge.suppliers;
  O.query = async (id, quantity) => {
    if (!recordFor(id) && (await configuredModes()).sourcing !== 'live') return originalQuery(id, quantity);
    try { return await suppliers(id, quantity); } catch { return null; }
  };
  O.queryAll = async items => {
    // 原 queryAll 闭包引用旧 query，必须从导出入口逐项调用，避免绕过连接层。
    if (!items.some(item => recordFor(item.productId)) && (await configuredModes()).sourcing !== 'live') return originalQueryAll(items);
    for (const item of items) await O.query(item.productId, item.qty);
  };
  I.bridge.suppliers = async (query, quantity, options) => {
    const id = I.current()?.id;
    if (!id || (!selected() && (await configuredModes()).sourcing !== 'live')) return originalSuppliers(query, quantity, options);
    try {
      requirePurchaseBasis(I.bridge.a.summary().project);
      const quotes = await suppliers(id, quantity);
      const record = recordFor(id);
      if (!quotes.length && record?.supplierCandidates?.length) return Response.json({error: record.supplierMessage}, {status:422});
      return Response.json({items: quotes.map(quote => ({title: quote.spec, supplier: quote.supplier,
        price: quote.tiers[0].price, moq: quote.moq, url: quote.source, unit: quote.purchaseUnit}))});
    } catch (error) { return Response.json({error: error.message}, {status: 422}); }
  };
  root.addEventListener('error', event => {
    const image = event.target;
    if (!image.matches?.('[data-recommendation-image]')) return;
    image.nextElementSibling.hidden = false;
    image.remove();
  }, true);
  root.addEventListener('submit', event => {
    const form = event.target;
    if (form.matches('[data-recommendation-page-form]')) {
      event.preventDefault(); event.stopImmediatePropagation();
      showRecommendationPage(form.elements.page.valueAsNumber);
      return;
    }
    if (form.matches('[data-recommendation-research]')) {
      event.preventDefault(); event.stopImmediatePropagation();
      const input = form.elements.productType;
      const productType = text(input.value);
      if (!isProductType(productType)) {
        message(win.OperationsUI.L('请输入 60 字以内的明确中文商品类型。', 'Enter a specific product type in Chinese, up to 60 characters.'));
        input.focus();
        return;
      }
      void openRecommendation(form.dataset.recommendationResearch, event.submitter, productType).catch(error => message(error.message));
      return;
    }
    if (!event.target.matches('[data-category-search-form]') || win.FlowConnectionUI?.searchMode() !== 'history') return;
    event.preventDefault(); event.stopImmediatePropagation();
    const query = event.target.elements.categorySearch.value;
    void (async () => { await win.CategorySearch?.flush(); await search(query); })().catch(error => {
      if (error.name !== 'AbortError') message(error.message);
    });
  }, true);
  root.addEventListener('input', event => {
    if (event.target.id !== 'research-category-search') return;
    ++searchSerial; searchController?.abort(); statusMessage = '';
  }, true);
  root.addEventListener('click', event => {
    const page = event.target.closest('[data-recommendation-page]');
    if (page) { showRecommendationPage(Number(page.dataset.recommendationPage)); return; }
    const retry = event.target.closest('[data-recommendation-retry]');
    if (retry) { updateRecommendations({page: recommendation?.page, scoreRevision: recommendation?.scoreRevision}); return; }
    const recommend = event.target.closest('[data-recommendation-view]');
    if (recommend) {
      void openRecommendation(recommend.dataset.recommendationView, recommend).catch(error => message(error.message));
      return;
    }
    const button = event.target.closest('[data-category-action="view"]');
    if (!button || !recordFor(button.dataset.id)) return;
    event.preventDefault(); event.stopImmediatePropagation();
    void view(button.dataset.id).catch(error => message(error.message));
  }, true);
  // 仿真分支使用本次明确授权的三条装；真实分支仍阻止猜测单位。
  win.document.addEventListener('click', event => {
    const button = event.target.closest('[data-source-select]');
    const quote = button && O.data().quotes.find(item => item.id === button.dataset.sourceSelect);
    if (!quote?.backend) return;
    event.preventDefault(); event.stopImmediatePropagation();
    if (win.FlowConnectionUI) { void win.FlowConnectionUI.chooseQuote(quote, button).catch(error => message(error.message)); return; }
    if (button.disabled) return;
    button.disabled = true;
    void selectQuote(quote).catch(error => message(error.message)).finally(() => { button.disabled = false; });
  }, true);
  root.addEventListener('click', event => {
    const button = event.target.closest('[data-live-offer]');
    if (!button || !selected()) return;
    event.preventDefault(); event.stopImmediatePropagation();
    message('销售单位与采购单位换算尚未确认；不能将实时挂牌直接带入完整成本试算。');
  }, true);
  hydrate();
  // 原引擎持有私有写入版本头。只在页面真正卸载前追加原目录，避免破坏本页原生新增/导入。
  win.addEventListener('pagehide', event => {
    if (event.persisted) return;
    try {
      const key = 'integration.v1.flow.products.v1';
      const merged = persistedProductsForUnload(win.localStorage.getItem(key),
        I.bridge.b.products().filter(item => !item.id.startsWith('native-history-')),
        I.bridge.b.products().filter(item => item.id.startsWith('native-history-')));
      win.localStorage.setItem(key, JSON.stringify(merged));
    } catch { /* 保留原目录；Operations 中的来源记录仍可恢复，不能覆盖损坏的用户数据。 */ }
  });
  const api = {search, view, suppliers, currentQuantity, selectQuote, record: recordFor, sourceSummary, renderStatus, refreshWorkflow, collectCommunity, client, setModes(value) { modes = clone(value); }};
  win.NativeBackend = api;
  const researchApp = root.querySelector('#app');
  if (researchApp) {
    new win.MutationObserver(() => updateRecommendations()).observe(researchApp, {childList: true});
    win.document.addEventListener('integration-route-change', () => updateRecommendations());
    win.document.addEventListener('ui-language-change', () => updateRecommendations());
    if (I.route === 'research') I.bridge.a.refresh();
    updateRecommendations();
  }
  renderStatus();
  return api;
}

// Installed once by connection-entry.mjs after capabilities are available.
