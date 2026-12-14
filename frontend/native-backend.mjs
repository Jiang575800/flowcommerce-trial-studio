import {loadSelectionRecommendations} from './v0.5.0/native-backend.mjs';
import {checkLiveSupplierCost, liveSupplierMarkup} from './v0.5.0/connection-ui.mjs';

export {loadSelectionRecommendations};

// 原页面的连接层，使用首页声明的推荐区域和原有研究入口。
const ROOT = '/api/v1/research/contexts';
const STANDALONE_RESEARCH = 'native-keyword-research';
const FEE_FIELDS = ['pack', 'freight', 'customs', 'rebate', 'fixed', 'retail', 'fx', 'fee', 'loss'];
const clone = value => structuredClone(value);
const text = value => typeof value === 'string' ? value.trim() : '';
const positive = value => typeof value === 'number' && Number.isFinite(value) && value > 0;
const fail = message => { throw new Error(message); };
const publicUrl = value => {
  try { const url = new URL(value); return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : ''; }
  catch { return ''; }
};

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
  if (['contextId', 'snapshotId', 'quantity', 'batchId'].some(key => expected[key] !== current[key]))
    fail('采购条件、批次或货源已变化，本次计算结果已过期，未回写原页面。');
}

export function requirePurchaseBasis(project) {
  if (project.nativeBackendCostBasis?.unit === 'sales')
    fail('当前单品成本按销售单位展示；重新找货请回原多商品货源区，按“统一采购量”中的采购条数查询。');
}

export function contextInput(record, quantity, modes = {community: 'live', sourcing: 'live'}) {
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100000) fail('请在原采购数量控件填写 1 至 100000 的整数采购数量。');
  if (!/\p{Script=Han}/u.test(record.query || '') || record.query.length > 60) fail('请用明确的中文商品类型重新搜索，再建立社区与货源研究。');
  if (record.selectionRef?.sourceMode !== 'historical') fail('研究必须保留真实历史来源引用。');
  return {query: record.marketQuery || record.query, productType: record.query, selectionRef: clone(record.selectionRef),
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

export async function calculateSelectionPlan(client, quote, quantity, conversion, options = {}) {
  const input = supplierSelectionInput(quote, quantity, conversion), path = `${ROOT}/${encodeURIComponent(quote.backend.contextId)}`;
  const selected = await client.write(path + '/supplier-selection', input);
  if (selected.status !== 'selected' || !selected.selection?.id) fail('货源选择仍缺必要字段，未进入成本计算。');
  const result = await client.write(path + '/plan', {selectionId: selected.selection.id, options});
  const current = await client.read(path);
  if (!current.workflow?.evaluation?.current || current.selection?.id !== selected.selection.id ||
      current.workflow.evaluation.handoffId !== result.handoff?.id) fail('成本结果已过期，请按当前货源重新计算。');
  return {handoff: result.handoff, current, projection: planProjection(result.handoff)};
}

export function missingSupplierMessage(result) {
  const status = result?.status || result?.suppliers?.status;
  if (status === 'unauthorized') return '1688 实时查询尚未授权，请由后端配置有效授权；未使用演示或仿真报价替代。';
  if (status === 'timeout') return '1688 实时查询超时；请稍后通过原查询按钮重试。';
  if (status === 'empty') return '本次实时查询没有返回候选，不代表不存在供应商。';
  if (result?.candidates?.some(row => !row.quote?.unit)) return '已收到货源，但计价单位待核；未生成可用于成本的报价。';
  return result?.snapshot?.error?.message || result?.error?.message || '货源资料尚未齐备，请核对授权、款式、计价单位和起订条件。';
}

export function createResearchClient({fetcher = globalThis.fetch, uuid = () => globalThis.crypto.randomUUID()} = {}) {
  async function request(path, body, signal) {
    const response = await fetcher(path, {method: body === undefined ? 'GET' : 'POST',
      headers: body === undefined ? {} : {'Content-Type': 'application/json', 'Idempotency-Key': uuid()},
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: signal || AbortSignal.timeout(120000)});
    let data;
    try { data = await response.json(); } catch { fail('后端返回格式异常，请检查本机服务。'); }
    if (!response.ok) { const error = new Error(data.message || data.error || '后端请求未完成。'); error.code = data.code; error.status = response.status; throw error; }
    return data;
  }
  return {read: (path, signal) => request(path, undefined, signal), write: request};
}

export function installNativeBackend(win) {
  const I = win.Integration, O = win.Operations, root = I?.roots?.['trial-host'];
  if (!I || !O || !root || win.NativeBackend) return null;
  const client = createResearchClient({fetcher: win.fetch.bind(win), uuid: () => win.crypto.randomUUID()});
  const jobs = new Map(), supplierJobs = new Map();
  const keywordJobs = new Map(), costJobs = new Map(), keywordDrafts = new Map();
  const managed = new Map();
  let searchSerial = 0, searchController, statusMessage = '', modes;
  let recommendation, renderedRecommendation, renderedPanel, showingRecommendations = false;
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
      // 专用 ID 且只补不存在的对象，不覆盖商家已有商品或已补充事实。
      if (!record.product) continue;
      if (!products.some(item => item.id === record.product.id)) products.push(clone(record.product));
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
  async function ensureContext(id, quantity) {
    const record = recordFor(id);
    if (record?.contextKind === 'product_keyword') return ensureKeywordContext(id, record.researchKeyword, quantity);
    if (!record) fail('请先选择后端返回的历史商品，或填写商品关键词。');
    if (!scopeMatches()) fail('该来源只支持美国 Amazon，请在原市场和平台控件中切回对应范围。');
    const input = contextInput(record, quantity, await configuredModes()), identity = JSON.stringify(input);
    if (record.contextIdentity === identity && record.contextId) return record.contextId;
    const key = 'context:' + id + ':' + identity;
    if (jobs.has(key)) return jobs.get(key);
    const task = (async () => {
      const response = await client.write(ROOT, input);
      if (response.status === 'blocked' || !response.contextId) fail('法规初筛尚未放行，不能进入货源与成本计算。');
      const contextId = response.contextId;
      await save(id, {contextId, contextIdentity: identity, contextKind: response.context?.kind, modes: input.modes,
        purchaseQuantity: quantity, workflow: null, communityRequested: false, communityError: null, supplierError: null, liveCostCheck: null,
        supplierSnapshot: null, supplierCandidates: [], supplierMessage: '尚未查询实时货源。'});
      await refreshWorkflow(id, contextId);
      return contextId;
    })();
    jobs.set(key, task); try { return await task; } finally { jobs.delete(key); }
  }
  async function ensureKeywordContext(id, keyword, quantity) {
    keyword = text(keyword);
    if (!/[\p{L}\p{N}]/u.test(keyword) || [...keyword].length > 60) fail('请填写 60 字以内的商品关键词。');
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100000)
      fail('请填写 1 至 100000 的整数采购数量。');
    const input = {kind: 'product_keyword', query: keyword, productType: keyword, purchaseQuantity: quantity,
      modes: {community: 'live', sourcing: 'live'}};
    const identity = JSON.stringify(input);
    const previous = recordFor(id);
    if (previous?.contextIdentity === identity && previous.contextId) return previous.contextId;
    const response = await client.write(ROOT, input);
    if (response.status !== 'ready' || !response.contextId) fail('实时研究尚未建立，请核对商品关键词。');
    const history = {...previous?.contextHistory};
    if (previous?.contextId) history[previous.contextId] = {contextId: previous.contextId,
      workflow: previous.workflow, supplierSnapshot: previous.supplierSnapshot,
      supplierCandidates: previous.supplierCandidates, liveCostCheck: previous.liveCostCheck};
    await save(id, {id, contextId: response.contextId, contextKind: input.kind, contextIdentity: identity,
      researchKeyword: keyword, modes: input.modes, purchaseQuantity: quantity, workflow: null,
      contextHistory: history, communityRequested: false, community: null, communityError: null,
      supplierSnapshot: null, supplierCandidates: [], supplierError: null, liveCostCheck: null});
    return response.contextId;
  }
  async function researchKeyword(keyword, quantity, id = STANDALONE_RESEARCH) {
    if (keywordJobs.has(id) || supplierJobs.has(id) || costJobs.has(id)) fail('这个商品的实时研究或试算正在进行。');
    const task = (async () => {
      const contextId = await ensureKeywordContext(id, keyword, quantity);
      const record = recordFor(id);
      const [, sourcing] = await Promise.allSettled([
        collectCommunity(id, contextId, record.communityRequested),
        fetchSupplierCandidates(id, contextId),
      ]);
      if (recordFor(id)?.contextId !== contextId) return;
      if (sourcing.status === 'rejected') await save(id, {supplierError: sourcing.reason.message});
      await refreshWorkflow(id, contextId);
    })();
    keywordJobs.set(id, task);
    mountLiveResearch();
    try { return await task; }
    finally { keywordJobs.delete(id); mountLiveResearch(); }
  }
  async function fetchSupplierCandidates(id, contextId) {
    const previous = recordFor(id)?.supplierSnapshot;
    const response = await client.write(path(contextId, 'suppliers'), {tags: [], ...(previous ? {refresh: true} : {})});
    if (recordFor(id)?.contextId !== contextId) fail('采购条件已变化，本次旧结果未写入报价。');
    await save(id, {supplierSnapshot: response.snapshot, supplierCandidates: response.candidates || [],
      supplierError: null, liveCostCheck: null});
    return response;
  }
  async function selectLiveCost(id, candidateId, quantity) {
    if (costJobs.has(id) || keywordJobs.has(id) || supplierJobs.has(id)) fail('查询或货款试算仍在进行。');
    const record = recordFor(id);
    const task = checkLiveSupplierCost(client, record, candidateId, quantity);
    costJobs.set(id, task);
    mountLiveResearch();
    try {
      const check = await task;
      await O.tx(state => {
        const latest = state.nativeBackend?.records[id];
        if (latest?.contextId !== record.contextId || latest.supplierSnapshot?.id !== check.snapshotId)
          fail('货源快照已刷新，请选择当前候选。');
        latest.liveCostCheck = check;
        return true;
      });
      return check;
    } finally { costJobs.delete(id); mountLiveResearch(); }
  }
  async function refreshWorkflow(id, contextId) {
    const response = await client.read(path(contextId));
    if (recordFor(id)?.contextId === contextId) await save(id, {workflow: response.workflow});
    return response;
  }
  async function collectCommunity(id, contextId, refresh = false) {
    if (recordFor(id)?.communityRequested && !refresh) return;
    await save(id, {communityRequested: true, communityError: null});
    try {
      const result = await client.write(path(contextId, 'community'), {action: 'collect', ...(refresh ? {refresh: true} : {})});
      if (recordFor(id)?.contextId !== contextId) return;
      await save(id, {community: result});
      await refreshWorkflow(id, contextId);
      const count = recordFor(id)?.workflow?.community?.claims?.filter(item => item.status === 'supported_excerpt').length || 0;
      const label = {live: '实时', recorded: '存档回放', simulation: '仿真'}[recordFor(id)?.modes?.community];
      if (I.current()?.id === id) message(`知乎${label}研究：${count} 条有据观点；原评分保持待补，未用观点推算销量或转换率。`);
    } catch (error) {
      if (recordFor(id)?.contextId === contextId) await save(id, {communityError: error.message});
      if (I.current()?.id === id) message('知乎研究未完成：' + error.message);
    }
  }
  async function search(query) {
    query = text(query);
    if (!query || query.length > 120) fail('请输入 1 至 120 个字符的商品关键词。');
    if (!scopeMatches()) fail('真实历史数据只覆盖美国 Amazon，请先在原市场与平台控件选择美国、Amazon。');
    const serial = ++searchSerial;
    searchController?.abort(); searchController = new AbortController();
    message('正在查询 Amazon 美国站历史原表；市场来源不会改为仿真数据。');
    const result = await client.write('/api/v1/research/us-market', {query, page: 1, pageSize: 20}, searchController.signal);
    if (serial !== searchSerial || !scopeMatches() || root.querySelector('#research-category-search')?.value.trim() !== query) return;
    const records = marketRecords(result);
    hydrate(records);
    await O.tx(state => {
      state.nativeBackend ||= {version: 1, records: {}};
      for (const record of records) {
        const old = state.nativeBackend.records[record.id];
        state.nativeBackend.records[record.id] = {...old, ...record, marketQuery: undefined,
          queries: mergeSearchAliases(old?.queries, record.query)};
      }
      state.nativeBackend.search = {query, snapshot: clone(result.snapshot), match: clone(result.match),
        legalScreening: clone(result.legalScreening), evidenceGaps: clone(result.evidenceGaps), productIds: records.map(row => row.id)};
      return true;
    });
    win.CategorySearch?.enhance(); win.OperationsUI?.mount();
    const omitted = result.products.length - records.length;
    message(`${result.snapshot.month} 美国 Amazon 历史原表：匹配 ${result.pagination?.total ?? result.match?.count ?? records.length} 条，展示前 ${records.length} 个有历史价格的候选${omitted ? `；${omitted} 个缺价候选未填零导入` : ''}。当前售价、库存、趋势及评分待核。`);
  }
  function mountLiveResearch() {
    const costPage = I.route === 'cost';
    const costSection = win.document.querySelector('#native-live-sourcing');
    if (!costPage && costSection) costSection.hidden = true;
    let section;
    if (costPage) {
      section = costSection;
      const anchor = win.document.querySelector('#ops-panel');
      if (!section && anchor) {
        section = win.document.createElement('section');
        section.id = 'native-live-sourcing';
        section.className = 'panel ops';
        section.setAttribute('data-no-i18n', '');
        anchor.before(section);
      }
      if (section) section.hidden = false;
    } else if (I.route === 'research') {
      section = root.querySelector('[data-native-keyword-research]');
      const app = root.querySelector('#app');
      if (!section && app) {
        section = win.document.createElement('section');
        section.className = 'panel ops';
        section.setAttribute('data-native-keyword-research', '');
        section.setAttribute('data-no-i18n', '');
        app.prepend(section);
      }
    }
    if (!section) return;

    const product = I.current();
    const id = product?.id || STANDALONE_RESEARCH;
    const record = recordFor(id);
    const escape = win.ProductUI.esc;
    const {L, table} = win.OperationsUI;
    const active = keywordJobs.has(id), checkingCost = costJobs.has(id);
    // The cost form persists across language changes. Its input handler
    // already keeps per-product drafts, so use them when rebuilding labels.
    const locale = win.UII18n?.locale || 'zh-Hans';
    if (section.dataset.product !== id || section.dataset.locale !== locale) {
      section.dataset.product = id;
      section.dataset.locale = locale;
      const draft = keywordDrafts.get(id);
      const defaultKeyword = record?.researchKeyword ||
        (record?.rank ? record.productType : record?.query || (!product?.demo && product?.name)) || '';
      const defaultQuantity = record?.purchaseQuantity || (product && currentQuantity(id)) || 100;
      section.innerHTML = `<h2>${L('实时商品研究','Live product research')}</h2>
        <form class="ops-actions" data-live-keyword-form>
          <label>${L('商品关键词','Product keyword')} <input name="keyword" maxlength="60" required
            placeholder="${L('例如 耳機','For example, headphones')}" value="${escape(draft?.keyword ?? [...defaultKeyword].slice(0, 60).join(''))}"></label>
          <label>${L('采购数量','Purchase quantity')} <input name="quantity" type="number" min="1" max="100000" step="1" required
            value="${escape(draft?.quantity ?? defaultQuantity)}"></label>
          <button type="submit">${L('查知乎和 1688','Search Zhihu and 1688')}</button>
        </form>
        <p role="status" data-live-keyword-status></p>
        <div data-live-keyword-evidence></div>
        <div data-native-live-candidates></div>`;
    }
    const form = section.querySelector('[data-live-keyword-form]');
    form.querySelector('button').disabled = active || checkingCost;
    const status = section.querySelector('[data-live-keyword-status]');
    const community = record?.modes?.community === 'live' ? record.workflow?.community : null;
    const evidence = community?.evidence || [];
    const snapshot = record?.modes?.sourcing === 'live' ? record.supplierSnapshot : null;
    const statuses = {
      ready: L('已完成','Complete'), partial: L('已取得部分资料','Partial'), empty: L('未找到结果','No results'),
      needs_review: L('待核实','Needs review'), timeout: L('查询超时','Timed out'),
      rate_limited: L('来源限流','Rate limited'), unauthorized: L('待授权','Authorization required'),
      authorization_required: L('待授权','Authorization required'), upstream_error: L('来源暂不可用','Source unavailable'),
      failed: L('查询失败','Search failed'), blocked: L('待核对法规','Compliance review required'),
    };
    const waiting = L('未查询','Not requested');
    const communityStatus = record?.communityError || statuses[community?.status] || waiting;
    const supplierStatus = record?.supplierError || statuses[snapshot?.status] || waiting;
    const supported = community?.claims?.filter(item => item.status === 'supported_excerpt').length || 0;
    setTextIfChanged(status, active ? L('正在查询知乎和 1688…','Searching Zhihu and 1688…') :
      record?.researchKeyword || snapshot || community ?
        [record.researchKeyword || record.query, `知乎 ${communityStatus} · ${supported} ${L('条有据观点','supported findings')}`,
          `1688 ${supplierStatus} · ${record.supplierCandidates?.length || 0} ${L('条候选','candidates')}`].join(' ｜ ') : '');
    const evidencePanel = section.querySelector('[data-live-keyword-evidence]');
    const evidenceMarkup = evidence.length ? `<details><summary>${L('知乎来源与摘录','Zhihu sources and excerpts')} · ${evidence.length}</summary><ul>
      ${evidence.map(item => {
        const title = escape(item.title || L('知乎原页','Zhihu source'));
        const url = new URL(publicUrl(item.url) || 'about:blank');
        const link = url.protocol === 'https:' && /(?:^|\.)zhihu\.com$/.test(url.hostname) ?
          `<a href="${escape(url.href)}" target="_blank" rel="noopener noreferrer">${title}</a>` : title;
        return `<li>${link}<p>${escape(item.excerpt || '')}</p></li>`;
      }).join('')}</ul></details>` : '';
    if (evidencePanel.markup !== evidenceMarkup) {
      evidencePanel.markup = evidenceMarkup;
      evidencePanel.innerHTML = evidenceMarkup;
    }
    const comparison = section.querySelector('[data-native-live-candidates]');
    const qty = Number(form.elements.quantity.value);
    const comparisonMarkup = liveSupplierMarkup(record, qty, L, escape, table, active || checkingCost);
    if (comparison.markup !== comparisonMarkup) {
      comparison.markup = comparisonMarkup;
      comparison.innerHTML = comparisonMarkup;
    }
  }

  function keywordSection(target) {
    return target.closest('[data-native-keyword-research], #native-live-sourcing');
  }
  function liveResearchInput(event) {
    const form = event.target.closest('[data-live-keyword-form]');
    const section = form && keywordSection(form);
    if (!section) return;
    keywordDrafts.set(section.dataset.product, {keyword: form.elements.keyword.value, quantity: form.elements.quantity.value});
    mountLiveResearch();
  }
  function liveResearchSubmit(event) {
    const form = event.target;
    const section = form.matches('[data-live-keyword-form]') && keywordSection(form);
    if (!section) return false;
    event.preventDefault();
    event.stopImmediatePropagation();
    void researchKeyword(form.elements.keyword.value, Number(form.elements.quantity.value), section.dataset.product).catch(error => message(error.message));
    return true;
  }
  function liveCostClick(event) {
    const button = event.target.closest('[data-live-cost-candidate]');
    const section = button && keywordSection(button);
    if (!section) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const quantity = Number(section.querySelector('[data-live-keyword-form]').elements.quantity.value);
    void selectLiveCost(section.dataset.product, button.dataset.liveCostCandidate, quantity)
      .then(() => section.querySelector('[data-live-cost-result]')?.focus())
      .catch(error => message(error.message));
  }

  function renderRecommendations(panel, state) {
    if (panel === renderedPanel && state === renderedRecommendation) return;
    renderedPanel = panel;
    renderedRecommendation = state;
    const escape = win.ProductUI.esc;
    const content = panel.querySelector('[data-recommendation-content]');
    if (!panel.querySelector('[data-recommendation-detail]') && I.current()) {
      const back = win.document.createElement('button');
      back.type = 'button';
      back.dataset.recommendationDetail = '';
      back.textContent = win.OperationsUI?.L('返回当前商品资料','Back to product details') || '返回当前商品资料';
      panel.insertBefore(back, content);
    }
    content.setAttribute('aria-busy', String(state.status === 'loading'));
    if (state.status === 'loading') {
      content.innerHTML = '<p role="status">正在按当前权重排序…</p>';
    } else if (state.status === 'error') {
      content.innerHTML = `<p role="alert">${escape(state.message)}</p><button type="button" data-recommendation-retry>重新加载推荐</button>`;
    } else {
      const {month, records, destinationScreening, pagination: {page, pageSize, total, hasMore}} = state.result;
      const pageCount = Math.ceil(total / pageSize);
      const pagination = pageCount > 1 ? `<nav class="buttons" aria-label="推荐分页">
        <button type="button" data-recommendation-page="${page - 1}" ${page === 1 ? 'disabled' : ''}>上一页</button>
        <form class="buttons" data-recommendation-page-form><label>页码
          <input name="page" type="number" min="1" max="${pageCount}" value="${page}" required style="width:6em"> / ${pageCount}
        </label><button type="submit">跳转</button></form>
        <button type="button" data-recommendation-page="${page + 1}" ${hasMore ? '' : 'disabled'}>下一页</button>
      </nav>` : '';
      content.innerHTML = `${destinationScreeningMarkup(destinationScreening, escape)}
        <p class="hint">${scopeMatches() ? '' : '没有该站点历史样本。以下美国 Amazon 商品仅供目的地初筛对照。'}五维评分采用模拟或人工维护值，当前销量和价格待核。</p>
        <p class="hint">${escape(month)} 美国 Amazon 历史商品 · 共 ${total.toLocaleString('zh-CN')} 款 · 每页 ${pageSize} 款</p>
        ${pagination}
        ${records.length ? '' : '<p role="status">本轮暂无可推荐商品。</p>'}
        <div class="productGrid">${records.map(record => `
          <article class="panel" data-recommended-asin="${escape(record.selectionRef.sourceAsin)}" data-recommendation-rank="${record.rank}">
            ${record.imageUrl ? `<img data-recommendation-image src="${escape(record.imageUrl)}" alt="${escape(record.query + '商品图片')}"
              loading="lazy" decoding="async" referrerpolicy="no-referrer" width="320" height="160" style="display:block;width:100%;object-fit:contain">` : ''}
            <p class="hint" data-recommendation-image-fallback ${record.imageUrl ? 'hidden' : ''}>图片暂不可用</p>
            <h3>${record.rank}. ${escape(record.productType || record.title)}</h3>
            ${record.productType ? `<p>${escape(record.title)}</p>` : ''}
            <p class="hint">历史展示价 USD ${record.price.toFixed(2)} · ASIN ${escape(record.selectionRef.sourceAsin)}</p>
            ${record.url ? `<a href="${escape(record.url)}" target="_blank" rel="noopener noreferrer">在 Amazon 查看商品</a>` : ''}
            ${scopeMatches() ? `<button type="button" data-recommendation-view="${escape(record.id)}">查看选品依据</button>` : ''}
          </article>`).join('')}</div>`;
    }
  }
  function updateRecommendations(navigation) {
    const panel = I.route === 'research' && root.querySelector('[data-selection-recommendations]');
    if (!panel) {
      recommendation?.controller?.abort();
      recommendation = renderedRecommendation = renderedPanel = undefined;
      return;
    }
    const weights = I.bridge.a.selectionWeights();
    const {market, platform} = I.bridge.a.current();
    const destination = {market, platform: platform === 'Amazon' ? 'amazon' : 'tiktok_shop'};
    const key = JSON.stringify([destination, weights]);
    const sameScope = recommendation?.key === key;
    if (!navigation && sameScope) {
      renderRecommendations(panel, recommendation);
      return;
    }
    recommendation?.controller?.abort();
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(120000)]);
    const page = sameScope ? navigation?.page || 1 : 1;
    const scoreRevision = page > 1 ? recommendation.result.scoreRevision : undefined;
    recommendation = {key, controller, page, status: 'loading'};
    renderRecommendations(panel, recommendation);
    recommendation.pending = loadSelectionRecommendations(client, weights, {page, scoreRevision, signal, destination}).then(result => {
      if (recommendation?.controller !== controller) return;
      recommendation = {key, status: 'ready', result};
      updateRecommendations();
    }).catch(error => {
      if (recommendation?.controller !== controller) return;
      recommendation = {key, status: 'error', message: error.message};
      updateRecommendations();
    });
  }
  // The guide and the page share a request, a result set and the same import
  // path. A changed page or filter always invalidates the earlier response.
  function openRecommendations() {
    if (I.route !== 'research' || I.bridge.a.current().locked) return false;
    if ([...root.querySelectorAll('#sharedFacts input')].some(el => el.value !== el.defaultValue)) {
      message('请先保存当前商品依据。');
      return false;
    }
    if (!showingRecommendations) {
      showingRecommendations = true;
      I.bridge.a.refresh();
    }
    return true;
  }
  async function recommendations() {
    updateRecommendations();
    if (!recommendation) fail('请先进入选品研究。');
    if (recommendation.status !== 'loading' || recommendation.page !== 1) updateRecommendations({page: 1});
    const request = recommendation;
    await request.pending;
    if (recommendation?.key !== request.key || recommendation.status === 'loading') fail('筛选条件已改变，请重新查询。');
    if (recommendation.status === 'error') fail(recommendation.message);
    return clone(recommendation.result);
  }
  async function viewRecommendation(id, current, expected) {
    const request = recommendation;
    const record = request?.result?.records.find(item => item.id === id);
    const valid = () => I.route === 'research' && recommendation === request && scopeMatches()
      && !I.bridge.a.current().locked && (!current || current());
    if (!record || !valid() || (expected && (expected.rank !== record.rank || expected.asin !== record.selectionRef.sourceAsin))) {
      fail('候选已更新，请重新查看。');
    }
    const existing = recordFor(record.id);
    await save(record.id, {...record, ...(existing?.product ? {product: existing.product} : {}),
      queries: mergeSearchAliases(existing?.queries, record.query)});
    if (!valid()) return false;
    if (current) {
      // Prepare the candidate before changing the active product. Use that
      // product’s own trial quantity or the trial engine's new-project default.
      // Creating a context never starts supplier or community collection.
      const project = I.bridge.a.state().projects?.['US.Amazon.flow-' + record.product.id];
      if (!existing?.contextId && record.productType) await ensureContext(id, project?.qty ?? 100);
      else if (existing?.contextId && !existing.workflow) await refreshWorkflow(id, existing.contextId);
      if (!valid()) return false;
      hydrate([recordFor(id)]);
      if (!valid() || !I.select(id,'US')) return false;
      showingRecommendations = false;
      initializeProject(record);
      return true;
    }
    hydrate([recordFor(id)]);
    await view(id);
    mountLiveResearch();
    return true;
  }
  function showRecommendationPage(page) {
    const pagination = recommendation?.result?.pagination;
    if (!pagination || !Number.isSafeInteger(page) || page < 1 || page === pagination.page ||
      page > Math.ceil(pagination.total / pagination.pageSize)) return;
    updateRecommendations({page});
  }
  async function view(id) {
    const record = recordFor(id); if (!record) return;
    if (!scopeMatches()) fail('此商品来自美国 Amazon 历史原表，请使用对应市场与平台查看。');
    if (!I.select(id, 'US')) fail('当前商品暂时无法切换，请完成正在进行的操作。');
    showingRecommendations = false;
    initializeProject(record); I.show('research', 'trial'); renderStatus();
    // 普通详情只建立本机研究上下文；实时上游仅在用户点击原查询按钮后调用。
    if (!record.contextId && (record.productType || !record.rank)) await ensureContext(id, currentQuantity(id));
    const sourceMode = (await configuredModes()).sourcing;
    message(sourceSummary(record) + `。原货源查询将使用${sourceMode === 'simulation' ? '明确标注的仿真货源' : '实时货源'}。`);
  }
  async function suppliers(id, quantity) {
    if (keywordJobs.has(id) || costJobs.has(id)) fail('这个商品的实时研究或试算正在进行。');
    const running = supplierJobs.get(id);
    if (running) {
      if (running.quantity === quantity) return running.task;
      fail('请等待当前货源查询结束后再调整采购数量。');
    }
    const task = (async () => {
      const contextId = await ensureContext(id, quantity);
      O.queryProgress.set(id, {status: 'loading'});
      win.document.dispatchEvent(new Event('operations-progress'));
      try {
        // 一次明确查询动作触发一次配置模式的找货和至多一次社区采集；没有隐式回退或自动重试。
        void collectCommunity(id, contextId);
        const response = await fetchSupplierCandidates(id, contextId);
        await refreshWorkflow(id, contextId);
        if (response.snapshot?.mode === 'live' && response.candidates?.length) {
          O.queryProgress.set(id, {status: 'done', qty: quantity});
          mountLiveResearch();
        }
        const quotes = [], rejected = [];
        for (const [index, candidate] of (response.candidates || []).entries()) {
          try { quotes.push(candidateQuote(candidate, response.snapshot, id, quantity, {...recordFor(id).modes, index})); }
          catch (error) { rejected.push(error.message); }
        }
        const simulated = recordFor(id)?.modes.sourcing === 'simulation';
        const resultMessage = quotes.length ?
          `已收到 ${quotes.length} 个单位明确的${simulated ? '仿真挂牌，非真实可采购报价' : '实时挂牌'}；${rejected.length ? `${rejected.length} 个候选资料待核。` : ''}${simulated ? '男士内裤仿真按3条装销售，采购量须能被3整除；选择报价后调用后端试算。' : '销售单位及换算仍待人工确认，未生成完整成本方案。'}` : missingSupplierMessage(response);
        await save(id, {supplierMessage: resultMessage});
        if (!quotes.length && response.snapshot?.mode === 'live' && response.candidates?.length) return [];
        if (!quotes.length) fail(resultMessage);
        await O.tx(state => { for (const quote of quotes) O.saveQuote(state, quote); return true; });
        O.queryProgress.set(id, {status: 'done', qty: quantity});
        win.OperationsUI?.mount(); message(resultMessage); return quotes;
      } catch (error) {
        O.queryProgress.set(id, {status: 'failed', error: error.message});
        await save(id, {supplierMessage: error.message});
        message(error.message); throw error;
      } finally { win.document.dispatchEvent(new Event('operations-progress')); renderStatus(); }
    })();
    supplierJobs.set(id, {task, quantity}); try { return await task; } finally { supplierJobs.delete(id); }
  }
  async function selectQuote(quote) {
    const id = quote.productId, record = recordFor(id), quantity = Number(win.SourcingCompare.view(id).qty);
    if (record?.supplierSnapshot?.id !== quote.backend.snapshotId) fail('货源快照已刷新，请选择当前结果。');
    const expected = {contextId: quote.backend.contextId, snapshotId: quote.backend.snapshotId,
      quantity, batchId: O.activeBatch()?.id};
    const currentOperation = (state = O.data()) => ({
      contextId: state.nativeBackend?.records[id]?.contextId,
      snapshotId: state.nativeBackend?.records[id]?.supplierSnapshot?.id,
      quantity: Number(win.SourcingCompare.view(id).qty), batchId: state.selectedBatch,
    });
    assertCurrentOperation(expected, currentOperation());
    const conversion = simulationConversion(quote, quantity, record.query);
    const budget = O.activeBatch()?.budget;
    const options = Number.isFinite(budget) && budget >= 0 ? {budgetCny: budget} : {};
    const result = await calculateSelectionPlan(client, quote, quantity, conversion, options);
    const projection = result.projection;
    assertCurrentOperation(expected, currentOperation());
    await O.tx(state => {
      // 等待存储锁后再次核对；旧context内部current不代表浏览器仍处于同一采购操作。
      assertCurrentOperation(expected, currentOperation(state));
      Object.assign(state.nativeBackend.records[id], {handoff: clone(result.handoff),
        workflow: clone(result.current.workflow), costSources: clone(projection.sourceMap)});
      const current = state.quotes.find(row => row.id === quote.id);
      current.fees = projection.batchFees;
      current.verification = `仿真计算：采购 ${quantity} 条 → 销售 ${projection.salesQuantity} 三条装；物流、包装、税费、汇率、费率及退货准备均为仿真假设。`;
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
    I.bridge.a.costImport({...projection.single, supplier: '【后端仿真】三条装成本', source: quote.source});
    I.bridge.a.summary().project.nativeBackendCostBasis = {unit: 'sales', salesUnit: projection.salesUnit,
      purchaseUnit: projection.purchaseUnit, handoffId: result.handoff.id};
    const explanation = `仿真成本已接通：采购 ${quantity} 条 = ${projection.salesQuantity} 三条装；采购货款 CNY ${projection.totalPurchaseCny}，备货资金 CNY ${projection.startupCashCny}。多商品区按采购条计量，原单品成本按三条装计量；采购、物流和费率等均非真实报价。`;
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
    if (!recordFor(id)) return originalQuery(id, quantity);
    try { return await suppliers(id, quantity); } catch { return null; }
  };
  O.queryAll = async items => {
    // 原 queryAll 闭包引用旧 query，必须从导出入口逐项调用，避免绕过连接层。
    if (!items.some(item => recordFor(item.productId))) return originalQueryAll(items);
    for (const item of items) await O.query(item.productId, item.qty);
  };
  I.bridge.suppliers = async (query, quantity, options) => {
    const record = selected(); if (!record) return originalSuppliers(query, quantity, options);
    try {
      requirePurchaseBasis(I.bridge.a.summary().project);
      const quotes = await suppliers(record.id, quantity);
      if (!quotes.length && recordFor(record.id)?.supplierCandidates?.length) {
        return Response.json({error: '已收到实时挂牌，请在实时货源候选中选择并试算参考货款。'}, {status: 422});
      }
      return Response.json({items: quotes.map(quote => ({title: quote.spec, supplier: quote.supplier,
        price: quote.tiers[0].price, moq: quote.moq, url: quote.source, unit: quote.purchaseUnit}))});
    } catch (error) { return Response.json({error: error.message}, {status: 422}); }
  };
  root.addEventListener('submit', event => {
    if (liveResearchSubmit(event)) return;
    if (event.target.matches('[data-recommendation-page-form]')) {
      event.preventDefault();
      event.stopImmediatePropagation();
      showRecommendationPage(Number(event.target.elements.page.value));
      return;
    }
    if (!event.target.matches('[data-category-search-form]')) return;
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
    if (event.target.closest('[data-recommendation-detail]')) {
      showingRecommendations = false;
      I.bridge.a.refresh();
      return;
    }
    const retry = event.target.closest('[data-recommendation-retry]');
    if (retry) { updateRecommendations({page: 1}); return; }
    const page = event.target.closest('[data-recommendation-page]');
    if (page) { showRecommendationPage(Number(page.dataset.recommendationPage)); return; }
    const recommend = event.target.closest('[data-recommendation-view]');
    if (recommend) {
      void viewRecommendation(recommend.dataset.recommendationView).catch(error => message(error.message));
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
    if (quote.backend.sourceMode !== 'simulation') {
      try { supplierSelectionInput(quote, Number(win.SourcingCompare.view(quote.productId).qty)); }
      catch (error) { message(error.message); }
      return;
    }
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
  root.addEventListener('error', event => {
    const image = event.target;
    if (!image.matches?.('[data-recommendation-image]')) return;
    image.nextElementSibling.hidden = false;
    image.remove();
  }, true);
  for (const target of [root, win.document]) {
    target.addEventListener('input', liveResearchInput, true);
    target.addEventListener('click', liveCostClick, true);
  }
  // Shadow-root forms dispatch submit inside the root; the normal cost page does not.
  win.document.addEventListener('submit', liveResearchSubmit, true);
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
  const api = {search, view, openRecommendations, get showingRecommendations(){return showingRecommendations;},
    recommendations, viewRecommendation, suppliers, selectQuote, researchKeyword, selectLiveCost, record: recordFor, sourceSummary, renderStatus};
  win.NativeBackend = api;
  const researchApp = root.querySelector('#app');
  const update = () => { updateRecommendations(); mountLiveResearch(); };
  if (researchApp) {
    new win.MutationObserver(update).observe(researchApp, {childList: true});
    win.document.addEventListener('integration-route-change', update);
    win.document.addEventListener('ui-language-change', mountLiveResearch);
    win.document.addEventListener('operations-updated', mountLiveResearch);
    win.document.addEventListener('operations-progress', mountLiveResearch);
    if (I.route === 'research') I.bridge.a.refresh();
    update();
  }
  renderStatus();
  return api;
}

if (typeof window !== 'undefined' && window.document) {
  try { installNativeBackend(window); }
  catch (error) { window.Integration?.notify('原生后端连接初始化未完成：' + error.message); }
}
