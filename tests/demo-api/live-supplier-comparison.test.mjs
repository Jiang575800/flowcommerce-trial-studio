import assert from 'node:assert/strict';
import test from 'node:test';
import * as connectionUI from '../../frontend/v0.5.0/connection-ui.mjs';

const snapshot = {id: 'current', mode: 'live', status: 'ready'};
const candidate = (id, unit, snapshotId = snapshot.id) => ({
  id, itemId: id, skuId: '1', snapshotId,
  display: {title: '商品 <b>', skuTitle: '黑色 M', url: 'https://detail.1688.com/offer/1.html'},
  quote: {priceCny: 8, unit, purchaseQuantity: 120},
  conditions: {moq: 2, meetsMoq: true},
  missing: unit ? [] : ['unit'],
});
const L = (zh, en) => zh;
const E = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const table = (head, rows) => JSON.stringify({head, rows});
const render = (record, quantity = 120) => connectionUI.liveSupplierMarkup(record, quantity, L, E, table);
const record = (supplierCandidates, supplierSnapshot = snapshot) => ({
  id: 'product', modes: {sourcing: supplierSnapshot.mode}, supplierSnapshot, supplierCandidates,
});

test('实时比较按挂牌价试算缺单位的候选，保留待核实单位', () => {
  const markup = render(record([candidate('pending', null), candidate('strip', '条'), candidate('pack', '包')]));
  assert.match(markup, /計價單位/);
  assert.match(markup, /待核實/);
  assert.match(markup, /商品 &lt;b>/);
  assert.match(markup, /"8 CNY","待核實","2","960.00 CNY"/);
  assert.match(markup, /"8 CNY","条","2 条","960.00 CNY"/);
  assert.match(markup, /"8 CNY","包","2 包","960.00 CNY"/);
  assert.doesNotMatch(markup, /件/);
});

test('实时比较只纳入当前快照，数量改动后须重新核对适用报价', () => {
  assert.equal(render(record([candidate('old', '条', 'previous')])), '');
  assert.equal(render(record([candidate('mock', '条')], {...snapshot, mode: 'simulation'})), '');
  const outdatedQuote = render(record([candidate('pending', null)]), 100);
  assert.match(outdatedQuote, /請核對數量與報價/);
  assert.doesNotMatch(outdatedQuote, /800.00 CNY/);
});

test('缺价格或不满足起订量的真实候选仍无货款小计', () => {
  const missingPrice = candidate('no-price', null);
  missingPrice.quote.priceCny = null;
  missingPrice.missing.push('priceCny');
  const belowMoq = candidate('below-minimum', null);
  belowMoq.conditions = {moq: 150, meetsMoq: false};
  assert.doesNotMatch(render(record([missingPrice, belowMoq])), /\d+\.\d\d CNY/);
});

test('选真实候选后按后端缺项回执展示参考货款，运费和税费保持待核实', async () => {
  const c = candidate('pending', null);
  const liveRecord = {...record([c]), contextId: 'ctx-1'};
  const selection = {id: 'selection-1', candidateId: c.id, snapshotId: snapshot.id, unitConversion: null};
  const handoff = {
    id: 'handoff-1', selectionId: selection.id,
    sourceRef: {candidateId: c.id, snapshotId: snapshot.id}, calculationInput: null,
    sourceMap: {totalPurchaseCny: {mode: 'live', simulated: false, priceCny: 8, purchaseQuantity: 120}},
    referenceCost: {currency: 'CNY', purchaseQuantity: 120, purchaseUnit: null, listingPriceCny: 8,
      merchandiseSubtotalCny: 960, freightCny: null, taxCny: null, landedTotalCny: null},
    result: {status: 'needs_inputs', plans: [], missingInputs: ['unit', 'unitConversion']},
  };
  const context = {status: 'ready', modes: {sourcing: 'live'}, context: {purchaseQuantity: 120},
    workflow: {suppliers: {mode: 'live', snapshotId: snapshot.id, candidates: [c]}}};
  const calls = [];
  const path = '/api/v1/research/contexts/ctx-1';
  const client = {
    async read(url) {
      calls.push([url]);
      if (calls.length === 1) return context;
      return {...context, selection, latestPlan: {...handoff, current: true}};
    },
    async write(url, body) {
      calls.push([url, body]);
      return url.endsWith('/supplier-selection')
        ? { status: 'needs_inputs', selection }
        : { status: 'needs_inputs', handoff };
    },
  };
  const liveCostCheck = await connectionUI.checkLiveSupplierCost(client, liveRecord, c.id, 120);
  assert.deepEqual(calls, [
    [path], [path + '/supplier-selection', {candidateId: c.id, snapshotId: snapshot.id}],
    [path + '/plan', {selectionId: selection.id, costMode: 'live_reference'}], [path],
  ]);
  assert.deepEqual(liveCostCheck.referenceCost, handoff.referenceCost);
  const markup = render({...liveRecord, liveCostCheck});
  assert.match(markup, /已選貨源/);
  assert.match(markup, /"參考貨款","960.00 CNY"/);
  assert.match(markup, /"運費","待核實"/);
  assert.match(markup, /"稅費","待核實"/);
  assert.match(markup, /"到貨總成本","待核實"/);
  assert.doesNotMatch(render({...liveRecord, liveCostCheck}, 100), /已選貨源/);
});

test('仿真快照不能发起真实货源成本试算', async () => {
  const c = candidate('other-mode', null);
  await assert.rejects(connectionUI.checkLiveSupplierCost({}, {...record([c], {...snapshot, mode: 'simulation'}), contextId: 'ctx-1'}, c.id, 120),
    /當前實時貨源/);
});
