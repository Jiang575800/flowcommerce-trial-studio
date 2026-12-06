import assert from 'node:assert/strict';
import test from 'node:test';

import { verifyResearchChain } from '../../scripts/verify-research-chain.mjs';
import { createResearchFetch } from '../../server/demo-api/research-http.mjs';
import { ResearchStore } from '../../server/demo-api/research-store.mjs';
import { searchUsMarket } from '../../server/demo-api/us-market.mjs';
import { setupResearchMarket } from './research-test-utils.mjs';
const root = '/api/v1/research/contexts';
const contextId = 'ctx_saved';
const path = root + '/' + contextId;
const modes = { community: 'simulation', sourcing: 'live' };
const snapshot = { id: 'snapshot_live', stage: 'suppliers', mode: 'live', status: 'ready', requestKey: 'verify_suppliers_' + contextId };
const candidate = { id: 'candidate_confirmable', itemId: 'item', skuId: 'sku', snapshotId: snapshot.id, missing: [],
  quote: { priceCny: 7.99, unit: '条', purchaseQuantity: 120, priceType: 'listing_reference' }, conditions: { meetsMoq: true, moq: 10 } };

function responses({ current = snapshot, amount = 7.99 * 120, supplierMode = 'live' } = {}) {
  const calls = [];
  const request = async (endpoint, body, key) => {
    calls.push({ endpoint, body, key });
    if (endpoint.endsWith('/us-market')) return { httpStatus: 200, products: [{ title: 'Men Boxer Briefs', selectionRef: { sourceAsin: 'B000000001' } }] };
    if (endpoint === root) return { httpStatus: 201, contextId, status: 'ready' };
    if (endpoint === path) return { httpStatus: 200, contextId, status: 'ready', modes,
      context: { purchaseQuantity: 120, productType: '男士平角内裤' }, stages: [current],
      selection: { id: 'selection_confirmed' }, latestPlan: { id: 'handoff_saved', current: true } };
    if (endpoint.startsWith(path + '?view=evidence')) return { httpStatus: 200, snapshot: current, evidence: [] };
    if (endpoint === path + '/community') return { httpStatus: 200, status: 'partial' };
    if (endpoint === path + '/suppliers') return { httpStatus: 200, status: 'ready', contextId, snapshot, candidates: [candidate] };
    if (endpoint === path + '/supplier-selection') return { httpStatus: 200, status: 'selected', selection: {
      id: 'selection_confirmed', candidateId: candidate.id, snapshotId: snapshot.id, contextId,
    } };
    if (endpoint === path + '/plan') return { httpStatus: 200, status: 'ready', handoff: {
      id: 'handoff_saved', selectionId: 'selection_confirmed', sourceRef: { snapshotId: snapshot.id, candidateId: candidate.id },
      calculationInput: { totalPurchaseCny: amount, salesQuantity: 40 },
      sourceMap: { totalPurchaseCny: { mode: supplierMode } },
      result: { plans: [{ variant: 'base', quotation: { sourceMode: supplierMode }, economics: { startupCashCny: 1234 } }] },
    } };
    assert.fail('未知请求 ' + endpoint);
  };
  return { request, calls };
}

const confirmation = { candidateId: candidate.id, ratio: 3, salesUnit: '三条装' };

test('实时找货只保存候选，输出继续试算所需上下文和单位', async () => {
  const { request, calls } = responses();
  const report = await verifyResearchChain({ modes, cases: ['us-underwear'], request });
  assert.equal(report.success, false);
  const [result] = report.cases;
  assert.equal(result.status, 'awaiting_selection');
  assert.equal(result.contextId, contextId);
  assert.equal(result.supplierDiscovery.snapshotId, snapshot.id);
  assert.equal(result.supplierDiscovery.candidates[0].unit, '条');
  assert.equal(calls.find(call => call.endpoint.endsWith('/suppliers')).key, snapshot.requestKey);
  assert.equal(calls.some(call => /supplier-selection|\/plan$/.test(call.endpoint)), false);
});

test('继续时只用缓存找货，冻结已确认真实单位并接受金额浮点舍入', async () => {
  const { request, calls } = responses();
  const report = await verifyResearchChain({ modes, cases: ['us-underwear'], request, contextId, confirmation });
  assert.equal(report.success, true);
  assert.equal(report.cases[0].completed, true);
  assert.equal(calls[0].endpoint, path);
  assert.equal(calls.some(call => /us-market|\/community$/.test(call.endpoint) || call.endpoint === root), false);
  assert.deepEqual(calls.find(call => call.endpoint.endsWith('/suppliers')), { endpoint: path + '/suppliers', body: {}, key: snapshot.requestKey });
  assert.deepEqual(calls.find(call => call.endpoint.endsWith('/supplier-selection')).body.unitConversion,
    { purchaseUnit: '条', salesUnit: '三条装', purchaseUnitsPerSalesUnit: 3, source: 'user_confirmed' });
});

test('过时快照、金额分位差异或仿真采购来源均不能通过真实验收', async () => {
  for (const options of [
    { current: { ...snapshot, requestKey: 'explicit_refresh', id: 'snapshot_refreshed' } },
    { amount: 958.81 },
    { supplierMode: 'simulation' },
  ]) {
    const { request, calls } = responses(options);
    await assert.rejects(verifyResearchChain({ modes, cases: ['us-underwear'], request, contextId, confirmation }));
    if (options.current) assert.equal(calls.some(call => call.endpoint.endsWith('/suppliers')), false);
  }
});

test('使用本地 HTTP 处理器继续验收，实时适配器仅在初次采集调用一次', async t => {
  const market = setupResearchMarket();
  t.after(() => market.cleanup());
  const store = new ResearchStore(':memory:');
  t.after(() => store.close());
  let supplierCalls = 0;
  const handle = createResearchFetch({ store, supplierAdapter: async () => {
    supplierCalls++;
    return { status: 'ready', response: { success: true, model: { data: [{
      itemId: 100, skuId: 200, title: '男士平角内裤', currentPrice: '7.99', unit: '条', quantityBegin: 10,
    }] } } };
  } });
  const dispatch = handler => async (endpoint, body, key) => {
    if (endpoint.endsWith('/us-market')) return { ...searchUsMarket(body), httpStatus: 200 };
    const response = await handler(new Request('http://localhost' + endpoint, {
      method: body === undefined ? 'GET' : 'POST',
      headers: new Headers(key ? { 'Idempotency-Key': key } : {}),
      body: body === undefined ? undefined : JSON.stringify(body),
    }));
    return { httpStatus: response.status, ...await response.json() };
  };
  const request = dispatch(handle);
  const discovery = await verifyResearchChain({ modes, cases: ['us-underwear'], request });
  const [record] = discovery.cases;
  assert.equal(record.status, 'awaiting_selection');
  assert.equal(store.getCurrent(record.contextId, 'selection'), null);
  const resumed = await verifyResearchChain({ modes, cases: ['us-underwear'], request, contextId: record.contextId,
    confirmation: { ...confirmation, candidateId: record.supplierDiscovery.candidates[0].candidateId } });
  assert.equal(resumed.success, true);
  assert.equal(supplierCalls, 1);

  const simulation = await verifyResearchChain({
    modes: { ...modes, sourcing: 'simulation' }, cases: ['us-underwear'], repeat: 2,
    request: dispatch(createResearchFetch({ store })),
  });
  assert.equal(simulation.success, true);
  assert.deepEqual(simulation.cases.map(item => item.calculations.map(({ plan }) => plan.handoff.calculationInput.totalPurchaseCny)),
    [[960, 1080], [960, 1080]]);
});

test('真实模式缺报价单位时须显式传入人工核验，续算保留原候选缺项和单位来源', async t => {
  const market = setupResearchMarket();
  t.after(() => market.cleanup());
  const store = new ResearchStore(':memory:');
  t.after(() => store.close());
  let supplierCalls = 0;
  // 仅供测试的注入响应；不联网，也不冒充真实供应回执。
  const handle = createResearchFetch({store, supplierAdapter: async () => {
    supplierCalls++;
    return {status: 'ready', response: {success: true, data: {data: [{
      itemId: 123456789012, skuId: 234567890123, title: '男士平角内裤',
      currentPrice: 5, quantityBegin: 2, detailUrl: 'https://detail.1688.com/offer/123456789012.html',
    }]}}};
  }});
  const request = async (endpoint, body, key) => {
    if (endpoint.endsWith('/us-market')) return {...searchUsMarket(body), httpStatus: 200};
    const response = await handle(new Request('http://localhost' + endpoint, {
      method: body === undefined ? 'GET' : 'POST',
      headers: new Headers(key ? {'Idempotency-Key': key} : {}),
      body: body === undefined ? undefined : JSON.stringify(body),
    }));
    return {httpStatus: response.status, ...await response.json()};
  };
  const discovery = await verifyResearchChain({modes, cases: ['us-underwear'], request});
  const [record] = discovery.cases;
  assert.equal(record.status, 'needs_inputs');
  const candidateId = record.supplierDiscovery.candidates[0].candidateId;
  const resume = {modes, cases: ['us-underwear'], request, contextId: record.contextId};
  await assert.rejects(verifyResearchChain({...resume, confirmation: {...confirmation, candidateId}}), /仍待核实/);
  const quoteUnitConfirmation = {unit: '条', evidenceUrl: 'https://detail.1688.com/offer/123456789012.html', note: '测试用户核验该SKU按条计价'};
  const verified = await verifyResearchChain({...resume, confirmation: {...confirmation, candidateId, quoteUnitConfirmation}});
  assert.equal(verified.success, true);
  const calculated = verified.cases[0].calculations[0];
  assert.equal(calculated.plan.handoff.calculationInput.totalPurchaseCny, 600);
  assert.equal(calculated.plan.handoff.calculationInput.salesQuantity, 40);
  assert.equal(calculated.plan.handoff.sourceMap.totalPurchaseCny.mode, 'live');
  assert.equal(calculated.plan.handoff.sourceMap.purchaseUnit.kind, 'user_confirmed');
  assert.equal(store.getRecord('candidate', candidateId, record.contextId).quote.unit, null);
  assert.equal(supplierCalls, 1);
});
