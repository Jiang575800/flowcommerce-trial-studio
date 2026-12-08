import assert from 'node:assert/strict';
import test from 'node:test';
import {
  marketRecords, contextInput, candidateQuote, supplierSelectionInput,
  createResearchClient, sourceSummary, missingSupplierMessage,
  workflowModes, setTextIfChanged, clearUnknownCosts, mergeSearchAliases, mergePersistedProducts,
  simulationConversion, planProjection, calculateSelectionPlan,
  assertCurrentOperation, persistedProductsForUnload,
  requirePurchaseBasis,
  installNativeBackend,
  loadSelectionRecommendations,
} from '../../frontend/native-backend.mjs';
import {loadSelectionRecommendations as loadV05Recommendations} from '../../frontend/v0.5.0/native-backend.mjs';

const selectionRef = {
  sourceAsin: 'B000000001', market: 'US', platform: 'amazon', sourceMode: 'historical',
  sourceVersion: 'kaggle-v1', ruleVersion: 'legal-v1', factsDigest: 'original-digest',
};
const response = () => ({
  query: '男士平角内裤', market: 'US', platform: 'amazon',
  snapshot: {month: '2023-09', version: 'kaggle-v1', datasetUrl: 'https://example.com/source'},
  products: [{asin: 'B000000001', title: 'Cotton Boxer Briefs', category: "Men's Clothing",
    price: 19.99, url: 'https://www.amazon.com/dp/B000000001', selectionRef,
    stars: null, reviews: null, purchaseSignal: null}],
});
const snapshot = {id: 'snapshot-1', mode: 'live', retrievedAt: '2026-12-05T12:00:00Z', status: 'ready'};
const candidate = () => ({
  id: 'candidate-1', contextId: 'context-1', snapshotId: 'snapshot-1', itemId: '123', skuId: '456',
  display: {title: '棉平角内裤', skuTitle: '黑色 M', company: '来源商家', url: 'https://detail.1688.com/offer/123.html', imageUrl: null},
  quote: {priceCny: 8, unit: '条', purchaseQuantity: 120, priceType: 'listing_reference'},
  conditions: {moq: 100, meetsMoq: true, stock: null}, missing: [],
});

test('历史结果保留原引用和月份，不制造评分、日期或销量', () => {
  const [record] = marketRecords(response());
  assert.equal(record.price, 19.99);
  assert.equal(record.month, '2023-09');
  assert.equal(record.sourceMode, 'historical');
  assert.deepEqual(record.selectionRef, selectionRef);
  assert.equal(record.product.demo, false);
  assert.match(record.product.name, /历史.*2023-09/);
  assert.equal(record.product.platforms[0], 'Amazon');
  for (const field of ['score', 'signals', 'sourceDate', 'units', 'sales']) assert.equal(field in record, false);
  assert.equal(record.purchaseSignal, null);
  assert.match(sourceSummary(record), /USD.*19.99/);
});

test('未知价格不能变成零元商品，模拟或跨市场引用不能混入真实历史结果', () => {
  const input = response(); input.products[0].price = null;
  assert.deepEqual(marketRecords(input), []);
  const simulated = response(); simulated.products[0].selectionRef = {...selectionRef, sourceMode: 'simulated'};
  assert.throws(() => marketRecords(simulated), /历史来源/);
  const foreign = response(); foreign.market = 'JP';
  assert.throws(() => marketRecords(foreign), /美国.*Amazon/);
});

test('创建研究原样带回selectionRef，仅用明确的采购量和实时模式', () => {
  const [record] = marketRecords(response());
  assert.deepEqual(contextInput(record, 120), {
    query: '男士平角内裤', productType: '男士平角内裤', selectionRef,
    purchaseQuantity: 120, modes: {community: 'live', sourcing: 'live'},
  });
  assert.throws(() => contextInput(record, 0), /采购数量/);
  assert.throws(() => contextInput(record, ''), /采购数量/);
  assert.throws(() => contextInput({...record, query: 'boxer briefs'}, 120), /中文商品/);
});

test('真实报价保留采购单位与原金额，不把抓取日期伪装成报价日期或补零费用', () => {
  const quote = candidateQuote(candidate(), snapshot, 'flow:history-B000000001', 120);
  assert.equal(quote.tiers[0].price, 8);
  assert.equal(quote.moq, 100);
  assert.equal(quote.onlyQty, 120);
  assert.equal(quote.quotedAt, '');
  assert.equal(quote.purchaseUnit, '条');
  assert.equal(quote.sourceType, 'api');
  assert.equal(quote.backend.sourceMode, 'live');
  assert.match(quote.spec, /条/);
  assert.deepEqual(quote.fees, {});
  assert.equal(quote.sampleFee, undefined);
});

test('缺单位、过期快照、数量变更和仿真报价都不能生成可用真实报价', () => {
  const missing = candidate(); missing.quote.unit = null; missing.missing = ['unit'];
  assert.throws(() => candidateQuote(missing, snapshot, 'p', 120), /计价单位/);
  assert.throws(() => candidateQuote(candidate(), {...snapshot, id: 'new'}, 'p', 120), /快照/);
  assert.throws(() => candidateQuote(candidate(), snapshot, 'p', 200), /采购数量/);
  assert.throws(() => candidateQuote(candidate(), {...snapshot, mode: 'simulation'}, 'p', 120), /仿真/);
  assert.match(missingSupplierMessage({status: 'unauthorized'}), /授权/);
  assert.match(missingSupplierMessage({status: 'ready', candidates: [missing]}), /单位/);
});

test('保存货源需要明确单位换算，不能默认一件等于一套', () => {
  const quote = candidateQuote(candidate(), snapshot, 'p', 120);
  assert.throws(() => supplierSelectionInput(quote, 120), /销售单位.*换算/);
  const conversion = {purchaseUnit: '条', salesUnit: '三条装', purchaseUnitsPerSalesUnit: 3, source: 'user_confirmed'};
  assert.deepEqual(supplierSelectionInput(quote, 120, conversion), {
    candidateId: 'candidate-1', snapshotId: 'snapshot-1', unitConversion: conversion,
  });
  assert.throws(() => supplierSelectionInput(quote, 100, conversion), /数量/);
  assert.throws(() => supplierSelectionInput(quote, 120, {...conversion, source: 'simulation'}), /人工确认/);
});

test('研究HTTP连接保留错误与幂等键，每次动作仅请求一次且不做模式回退', async () => {
  const requests = [];
  const client = createResearchClient({fetcher: async (path, init) => {
    requests.push({path, init});
    return Response.json({code: 'SOURCE_MISMATCH', message: '候选已失效'}, {status: 409});
  }, uuid: () => 'test-key'});
  await assert.rejects(client.write('/api/v1/research/contexts/context-1/suppliers', {tags: []}), /候选已失效/);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].init.headers['Idempotency-Key'], 'test-key');
  assert.equal(requests[0].init.method, 'POST');
  assert.deepEqual(JSON.parse(requests[0].init.body), {tags: []});
});

test('固定池推荐只提交现有五项权重，并把五种商品的历史引用交给详情', async () => {
  const types = ['收纳袋', '办公椅', '咖啡杯', '护袖', '手机壳'];
  const titles = ['Packing Cubes', 'Office Chair', 'Coffee Mug', 'Arm Sleeves', 'Phone Case'];
  const base = response();
  const items = types.map((productType, index) => {
    const asin = 'B00000000' + (index + 1);
    return {...base.products[0], asin, title: titles[index], productType, score: 99 - index, rank: index + 1,
      selectionRef: {...selectionRef, sourceAsin: asin}};
  });
  for (const item of items) item.url = 'https://www.amazon.com/dp/' + item.asin;
  const result = {...base, items, pool: {id: 'sample-pool', count: 25}, scoreRevision: 7,
    pagination: {page: 1, pageSize: 20, total: 5, accessibleTotal: 5, hasMore: false}};
  const originalImage = 'https://m.media-amazon.com/images/I/sample.jpg';
  items[0].imageUrl = originalImage;
  items[1].imageUrl = 'https://other.example/images/I/sample.jpg';
  const calls = [];
  const client = {async write(path, body) { calls.push({path, body}); return result; }};
  const recommendations = await loadSelectionRecommendations(client, [30, 20, 25, 15, 10]);
  assert.deepEqual(calls, [{path: '/api/v1/selection/recommendations', body: {
    page: 1, pageSize: 20, scoreRevision: undefined,
    weights: {demand: 30, competition: 20, margin: 25, supply: 15, content: 10},
  }}]);
  assert.deepEqual(recommendations.records.map(record => [record.query, record.score, record.selectionRef.sourceAsin]),
    items.map(item => [item.productType, item.score, item.asin]));
  assert.deepEqual(recommendations.records.slice(0, 3).map(record => record.imageUrl), [originalImage, '', '']);
  assert.deepEqual(contextInput(recommendations.records[0], 100), {
    query: 'packing cubes', productType: '收纳袋', selectionRef, purchaseQuantity: 100,
    modes: {community: 'live', sourcing: 'live'},
  });
  assert.equal(recommendations.month, '2023-09');
  result.items = [...items.slice(0, 4), {...items[4], productType: types[0]}];
  await assert.rejects(loadSelectionRecommendations(client, [30, 20, 25, 15, 10]), /五种不同商品/);
  result.items = items.slice(0, 4);
  await assert.rejects(loadSelectionRecommendations(client, [30, 20, 25, 15, 10]), /页码|名次/);
});

test('v0.5 推荐页保留优先五款和后续商品的名次，后续页沿用评分修订', async () => {
  const base = response(), {products: [sample]} = base;
  const types = ['收纳袋', '办公椅', '咖啡杯', '护袖', '手机壳'];
  const items = Array.from({length: 21}, (_, index) => {
    const asin = `B${String(index + 1).padStart(9, '0')}`;
    return {...sample, asin, title: 'Original product title', productType: types[index], rank: index + 1,
      score: index < 5 ? 80 - index : 100 - index / 100, url: `https://www.amazon.com/dp/${asin}`,
      selectionRef: {...sample.selectionRef, sourceAsin: asin}};
  });
  const requests = [], values = [30, 20, 25, 15, 10];
  const client = {async write(path, body) {
    requests.push({path, body});
    const {page, pageSize} = body;
    return {...base, pool: {id: 'sample-pool', count: 25}, scoreRevision: 7,
      pagination: {page, pageSize, total: 21, accessibleTotal: 21, hasMore: page === 1},
      items: items.slice((page - 1) * pageSize, page * pageSize)};
  }};
  const first = await loadSelectionRecommendations(client, values);
  assert.equal(first.records.length, 20);
  assert.deepEqual(first.records.slice(0, 5).map(record => record.productType), types);
  assert.equal(first.records[5].rank, 6);
  assert.equal(first.records[5].productType, '');
  assert.equal(first.records[5].product.category, sample.category);
  const second = await loadSelectionRecommendations(client, values, {page: 2, scoreRevision: first.scoreRevision});
  assert.deepEqual(second.records.map(record => record.rank), [21]);
  assert.equal(second.records[0].url, items[20].url);
  assert.equal(second.pagination.hasMore, false);
  assert.deepEqual(requests.map(({path, body: {page, pageSize, scoreRevision}}) => ({path, page, pageSize, scoreRevision})), [
    {path: '/api/v1/selection/recommendations', page: 1, pageSize: 20, scoreRevision: undefined},
    {path: '/api/v1/selection/recommendations', page: 2, pageSize: 20, scoreRevision: 7},
  ]);
  items[20].rank = 20;
  await assert.rejects(loadSelectionRecommendations(client, values, {page: 2, scoreRevision: 7}), /页码|名次/);
  assert.equal((await loadV05Recommendations(client, values)).records.length, 20);
});

test('原状态重复重绘不再次写DOM，避免MutationObserver无限循环', () => {
  let writes = 0, value = '';
  const node = {get textContent() { return value; }, set textContent(next) { writes++; value = next; }};
  setTextIfChanged(node, '历史样本');
  for (let index = 0; index < 100; index++) setTextIfChanged(node, '历史样本');
  assert.equal(writes, 1);
  setTextIfChanged(node, '仿真报价');
  assert.equal(writes, 2);
});

test('选品推荐发送筛选目的地，并接受当前目的地筛完后的空结果', async () => {
  const scope = {market:'GB', platform:'tiktok_shop'};
  const destinationScreening = {...scope, evidenceBasis:'listing_title', scannedCount:26, excludedCount:2,
    rules:[{label:'测试商品类型', authority:'OPSS', url:'https://www.gov.uk/test', excludedCount:2}]};
  const calls = [];
  const client = {async write(path, body) {
    calls.push({path, body});
    return {...response(), items:[], pool:{id:'sample-pool', count:25}, destinationScreening, scoreRevision: 1,
      pagination: {page: 1, pageSize: 20, total: 0, accessibleTotal: 0, hasMore: false}};
  }};
  const weights = [30, 20, 25, 15, 10];
  const result = await loadSelectionRecommendations(client, weights, {destination: scope});
  assert.equal(calls[0].body.destinationMarket, 'GB');
  assert.equal(calls[0].body.destinationPlatform, 'tiktok_shop');
  assert.deepEqual(result.records, []);
  assert.deepEqual(result.destinationScreening, destinationScreening);
  await assert.rejects(loadSelectionRecommendations(client, weights, {destination: {...scope,market:'SG'}}), /目的市场/);
});

test('任意首次选择清除演示费用，后续人工输入不被详情操作覆盖', () => {
  const project = {qty: 120, retail: 19.99, fee: 15, fx: 7.1, pack: 2};
  assert.equal(clearUnknownCosts(project), true);
  assert.equal(project.qty, 120);
  for (const field of ['retail', 'fee', 'fx', 'pack', 'freight', 'loss']) assert.equal(project[field], '');
  project.pack = 3.5; project.retail = 25;
  assert.equal(clearUnknownCosts(project), false);
  assert.equal(project.pack, 3.5);
  assert.equal(project.retail, 25);
});

test('同一ASIN连续同义词检索保留两个匹配别名，目录合并不覆盖商家改动', () => {
  const aliases = mergeSearchAliases(mergeSearchAliases(['merchant-alias'], '平角内裤'), '男士平角内裤');
  assert.ok(aliases.includes('平角内裤'));
  assert.ok(aliases.includes('男士平角内裤'));
  const [record] = marketRecords(response());
  const existing = [{id: record.product.id, name: '商家改过的名字', sku: 'KEEP'}, {id: 'merchant', sku: 'PRIVATE'}];
  const merged = mergePersistedProducts(existing, [record.product, {...record.product, id: 'native-history-other'}]);
  assert.deepEqual(merged.slice(0, 2), existing);
  assert.equal(merged.length, 3);
  const reloaded = JSON.parse(JSON.stringify(merged));
  assert.ok(reloaded.some(row => row.id === record.product.id));
  assert.throws(() => mergePersistedProducts({}, [record.product]), /未覆盖/);
});

test('服务配置的仿真货源与存档社区分别标注，不改变历史市场来源', () => {
  const modes = workflowModes({nativeWorkflow: {sourcingMode: 'simulation', communityMode: 'recorded'}});
  const [record] = marketRecords(response());
  const input = contextInput(record, 120, modes);
  assert.equal(input.selectionRef.sourceMode, 'historical');
  assert.deepEqual(input.modes, {community: 'recorded', sourcing: 'simulation'});
  const quote = candidateQuote(candidate(), {...snapshot, mode: 'simulation'}, record.id, 120, modes);
  assert.equal(quote.sourceType, 'demo');
  assert.equal(quote.backend.sourceMode, 'simulation');
  assert.match(quote.verification, /仿真/);
  assert.match(quote.notes, /仿真/);
  const conversion = simulationConversion(quote, 120, record.query);
  assert.equal(conversion.purchaseUnitsPerSalesUnit, 3);
  assert.equal(conversion.source, 'simulation');
  assert.throws(() => simulationConversion({...quote, backend: {...quote.backend, purchaseQuantity: 100}}, 100, record.query), /换算/);
  assert.throws(() => simulationConversion(quote, 120, '手机壳'), /不能自动套用/);
});

const handoff = () => ({
  id: 'handoff-1', status: 'qualified',
  calculationInput: {purchaseQuantity: 120, purchaseUnit: '条', salesUnit: '三条装', salesQuantity: 40,
    purchaseCnyPerSalesUnit: 24, totalPurchaseCny: 960},
  sourceMap: {purchaseUnitPriceCny: {mode: 'simulation', simulated: true}, salePriceUsd: {kind: 'historical_mother_table'}},
  result: {plans: [{economics: {salePriceUsd: 19.99, packagingCnyPerUnit: 2,
    fixedCostCny: 100, fulfilmentCnyPerOrder: 5, returnAllowanceCnyPerOrder: 3,
    startupCashCny: 1540}, assumptions: {fxCnyPerUsd: 7, unitWeightKg: .2, dutyRate: .25, platformFeeRate: .15},
    shipping: {rateCnyPerKg: 20}}]},
});

test('后端成本按120采购条与40销售套分别映射，不混用单价与数量', () => {
  const result = planProjection(handoff());
  assert.equal(result.single.qty, 40);
  assert.equal(result.single.price, 24);
  assert.equal(result.single.loss, 8);
  assert.equal(result.single.fee, 15);
  assert.equal(result.batchFees.pack, 2 / 3);
  assert.equal(result.batchFees.freight, 4 / 3);
  assert.equal(result.batchFees.tax, 2);
  assert.equal(120 * (8 + result.batchFees.pack + result.batchFees.freight + result.batchFees.tax) + result.batchFees.fixed, 1540);
  assert.equal(result.startupCashCny, 1540);
  assert.equal(result.sourceMap.rebate.simulated, true);
  const missing = handoff(); delete missing.result.plans[0].economics.fulfilmentCnyPerOrder;
  assert.throws(() => planProjection(missing), /不补零/);
});

test('仿真选择实际串联supplier-selection、plan及当前回执读取', async () => {
  const calls = [], quote = candidateQuote(candidate(), {...snapshot, mode: 'simulation'}, 'p', 120, {sourcing: 'simulation'});
  const client = createResearchClient({fetcher: async (path, init) => {
    calls.push({path, body: init.body && JSON.parse(init.body), method: init.method});
    if (path.endsWith('/supplier-selection')) return Response.json({status: 'selected', selection: {id: 'selection-1'}});
    if (path.endsWith('/plan')) return Response.json({handoff: handoff()});
    return Response.json({selection: {id: 'selection-1'}, workflow: {evaluation: {current: true, handoffId: 'handoff-1'}}});
  }, uuid: () => 'test-key'});
  const result = await calculateSelectionPlan(client, quote, 120, simulationConversion(quote, 120, '男士平角内裤'), {budgetCny: 20000});
  assert.deepEqual(calls.map(call => call.path), [
    '/api/v1/research/contexts/context-1/supplier-selection', '/api/v1/research/contexts/context-1/plan', '/api/v1/research/contexts/context-1',
  ]);
  assert.equal(calls[0].body.unitConversion.source, 'simulation');
  assert.deepEqual(calls[1].body, {selectionId: 'selection-1', options: {budgetCny: 20000}});
  assert.equal(calls[2].method, 'GET');
  assert.equal(result.projection.single.qty, 40);
});

test('在途试算不能回写已切换的上下文、快照、数量或批次', () => {
  const expected = {contextId: 'context-1', snapshotId: 'snapshot-1', quantity: 120, batchId: 'batch-1'};
  assert.doesNotThrow(() => assertCurrentOperation(expected, {...expected}));
  for (const [key, value] of [['contextId', 'context-2'], ['snapshotId', 'snapshot-2'], ['quantity', 300], ['batchId', 'batch-2']])
    assert.throws(() => assertCurrentOperation(expected, {...expected, [key]: value}), /过期/);
});

test('同选择的另一份后端计算不能冒充本次handoff', async () => {
  const quote = candidateQuote(candidate(), {...snapshot, mode: 'simulation'}, 'p', 120, {sourcing: 'simulation'});
  const client = {
    write: async path => path.endsWith('/supplier-selection') ? {status: 'selected', selection: {id: 's'}} : {handoff: handoff()},
    read: async () => ({selection: {id: 's'}, workflow: {evaluation: {current: true, handoffId: 'newer-handoff'}}}),
  };
  await assert.rejects(calculateSelectionPlan(client, quote, 120, simulationConversion(quote, 120, '男士平角内裤')), /过期/);
});

test('卸载保存区分缺键与false、零、null或损坏的原目录，不覆盖非数组', () => {
  const [record] = marketRecords(response()), fallback = [{id: 'merchant', sku: 'keep'}];
  for (const raw of ['false', '0', 'null', '{broken'])
    assert.throws(() => persistedProductsForUnload(raw, fallback, [record.product]));
  assert.equal(persistedProductsForUnload(null, fallback, [record.product]).length, 2);
  assert.deepEqual(persistedProductsForUnload('[{"id":"merchant","sku":"changed"}]', fallback, []).map(row => row.sku), ['changed']);
});

test('单品40销售套不可被重新找货当作40采购条', () => {
  assert.throws(() => requirePurchaseBasis({qty: 40, nativeBackendCostBasis: {unit: 'sales', salesUnit: '三条装', purchaseUnit: '条'}}), /销售单位.*采购/);
  assert.doesNotThrow(() => requirePurchaseBasis({qty: 120}));
});

test('搜索完成后原页面重写自己的状态，不会与连接层形成观察器重绘循环', async () => {
  // 模拟已核实的原生链：root变化→OperationsUI.mount→CategorySearch重写自己的统计。
  // 跑真实install和search，只有浏览器DOM/外部HTTP被替代，不只测同值赋值工具。
  const tasks = [], observers = [], notifications = [], products = [];
  const state = {nativeBackend: {version: 1, records: {}}};
  let rendered = '候选商品 0 · 商品库待核实 0';
  const nativeStatus = '候选商品 0 · 商品库待核实 1';
  const originalQueue = globalThis.queueMicrotask;
  const ownerRender = () => {
    rendered = nativeStatus;
    for (const callback of observers) callback([{type: 'childList'}]);
  };
  const status = {
    get textContent() { return rendered; },
    set textContent(value) { rendered = value; tasks.push(ownerRender); },
  };
  const root = {
    addEventListener() {}, querySelectorAll: () => [],
    querySelector: selector => selector === '[data-category-search-form]' ? {querySelector: () => status}
      : selector === '#research-category-search' ? {value: '男士平角内裤'} : null,
  };
  const win = {
    fetch: async () => ({ok: true, json: async () => response()}), crypto: {randomUUID: () => 'controlled-test'},
    document: {addEventListener() {}, querySelector: () => null, querySelectorAll: () => []},
    addEventListener() {}, DemoEntities: {products: {}},
    MutationObserver: class {constructor(callback) { this.callback = callback; } observe() { observers.push(this.callback); }},
    CategorySearch: {enhance: ownerRender}, OperationsUI: {mount: ownerRender},
    Operations: {data: () => state, tx: async operation => operation(state)},
    Integration: {roots: {'trial-host': root}, current: () => null, snapshot() {}, notify: value => notifications.push(value),
      bridge: {a: {current: () => ({market: 'US', platform: 'Amazon'}), state: () => ({category: ''}), select() {}},
        b: {products: () => products}}},
  };
  try {
    globalThis.queueMicrotask = callback => tasks.push(callback);
    const api = installNativeBackend(win);
    const previous = marketRecords(response())[0];
    state.nativeBackend.records[previous.id] = {...previous, marketQuery: 'cotton boxer briefs'};
    await api.search('男士平角内裤');
    let steps = 0;
    while (tasks.length && steps++ < 50) tasks.shift()();
    assert.equal(tasks.length, 0, '原生统计与连接状态相互覆盖，任务队列无法收敛');
    assert.ok(steps < 50);
    assert.equal(rendered, nativeStatus, '原生模块保有自己的统计节点');
    assert.equal(products.length, 1);
    assert.equal(contextInput(api.record('flow:native-history-B000000001'), 100).query, '男士平角内裤');
    assert.ok(notifications.some(value => value.includes('历史原表')));
  } finally { globalThis.queueMicrotask = originalQueue; }
});


test('手填商品没有历史引用也能从新版连接层并行采集知乎和 1688', async () => {
  const state = {};
  const requests = [];
  const root = {addEventListener() {}, querySelector: () => null};
  const context = '/api/v1/research/contexts';
  const supplierSnapshot = {id: 'supplier-1', mode: 'live', status: 'partial'};
  const sourced = {id: 'candidate-1', snapshotId: supplierSnapshot.id};
  const win = {
    async fetch(path, options) {
      if (options.method === 'GET') return Response.json({status: 'ready', workflow: {}});
      requests.push([path, JSON.parse(options.body)]);
      if (path === context) return Response.json({contextId: 'live-1', status: 'ready'});
      if (path.endsWith('/community')) return Response.json({snapshot: {mode: 'live', status: 'ready'}});
      if (path.endsWith('/suppliers')) return Response.json({snapshot: supplierSnapshot, candidates: [sourced]});
      throw Error('Unexpected request ' + path);
    },
    crypto: {randomUUID: () => 'test-key'},
    document: {addEventListener() {}, querySelector: () => null},
    addEventListener() {},
    Operations: {data: () => state, tx: async update => update(state)},
    Integration: {roots: {'trial-host': root}, current: () => null, snapshot() {}, notify() {},
      bridge: {a: {select() {}}, b: {products: () => []}}},
  };
  const api = installNativeBackend(win);
  await api.researchKeyword(' 耳機 ', 120, 'flow:merchant');
  assert.deepEqual(requests[0], [context, {kind: 'product_keyword', query: '耳機', productType: '耳機',
    purchaseQuantity: 120, modes: {community: 'live', sourcing: 'live'}}]);
  assert.deepEqual(requests.slice(1).map(([path]) => path).sort(),
    [context + '/live-1/community', context + '/live-1/suppliers']);
  assert.deepEqual(api.record('flow:merchant').supplierCandidates, [sourced]);
  await assert.rejects(api.researchKeyword('耳機', 0, 'flow:merchant'), /采购数量/);
  assert.equal(requests.length, 3);
});
