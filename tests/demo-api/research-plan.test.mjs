import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { priceSnapshotDigest, selectResearchSupplier } from '../../server/demo-api/supplier-research.mjs';
import { calculateResearchPlan as calculate } from '../../server/demo-api/research-plan.mjs';
import { digest } from '../../server/demo-api/research-common.mjs';
import { createResearchContext, readResearchContext } from '../../server/demo-api/research-context.mjs';
import { ResearchStore } from '../../server/demo-api/research-store.mjs';
import { contextInput, setupResearchMarket } from './research-test-utils.mjs';

const market = setupResearchMarket();
after(() => market.cleanup());
const options = { assumptions: { salePriceUsd: 20, dailyClicks: 0, packagingCnyPerUnit: 2, unitWeightKg: 0.22 } };
function research(t, overrides = {}) {
  const store = new ResearchStore(':memory:');
  t.after(() => store.close());
  const { context } = createResearchContext(store, contextInput('男士平角内裤', overrides));
  return { store, context };
}
function suppliers(store, context, mode = context.modes.sourcing) {
  const payload = { request: { tags: [] }, response: {} };
  const snapshot = store.saveSnapshot({
    contextId: context.id, stage: 'suppliers', mode,
    status: 'ready', version: mode === 'simulation' ? 'simulation-tests' : 'tests-v1',
    recordingVersion: mode === 'recorded' ? 'recorded-tests-v1' : undefined,
    retrievedAt: store.now(), digest: digest(payload), payload,
  });
  store.setCurrent(context.id, 'suppliers', snapshot.id);
  return snapshot;
}
function select(store, context, snapshot, price = 8, pieces = 3, changes = {}, salesUnit = pieces === 1 ? '单条' : '三条装') {
  const candidate = store.putRecord('candidate', {
    contextId: context.id, snapshotId: snapshot.id, itemId: '1', skuId: '2',
    quote: { priceCny: price, unit: '条', purchaseQuantity: context.purchaseQuantity, priceType: 'listing_reference' },
    conditions: { moq: 10 }, missing: [], ...changes,
  });
  const unitConversion = pieces === null ? null : { purchaseUnit: candidate.quote.unit, salesUnit, purchaseUnitsPerSalesUnit: pieces, source: 'user_confirmed' };
  const selection = store.putRecord('selection', {
    contextId: context.id, candidateId: candidate.id, snapshotId: snapshot.id,
    purchaseQuantity: context.purchaseQuantity, unitConversion, status: 'selected',
    priceSnapshotDigest: priceSnapshotDigest(snapshot, candidate),
    unitConversionDigest: digest(unitConversion),
  });
  store.setCurrent(context.id, 'selection', selection.id);
  return selection;
}

test('两份挂牌价各自进入贡献、资金与单一现货八因素', t => {
  const { store, context } = research(t, { modes: { community: 'simulation', sourcing: 'live' } });
  const snapshot = suppliers(store, context);
  const expected = [[8, 24, 960, 62.44, 2197.6], [9, 27, 1080, 59.26, 2324.8]];
  for (const [price, perSale, total, contribution, peak] of expected) {
    const selection = select(store, context, snapshot, price);
    const { status, handoff } = calculate(store, context, { selectionId: selection.id, options });
    assert.equal(status, 'ready');
    assert.equal(handoff.calculationInput.salesQuantity, 40);
    assert.equal(handoff.calculationInput.purchaseCnyPerSalesUnit, perSale);
    assert.equal(handoff.calculationInput.totalPurchaseCny, total);
    assert.equal(handoff.result.plans.length, 1);
    const [plan] = handoff.result.plans;
    assert.equal(plan.variant, 'base');
    assert.equal(plan.economics.contributionBeforeAdsCny, contribution);
    assert.equal(plan.economics.peakCashCny, peak);
    assert.equal(plan.economics.costs[0].source.mode, 'live');
    assert.equal(plan.economics.costs[0].simulated, false);
    assert.equal(plan.quotation.simulated, false);
    assert.equal(plan.economics.costs[1].simulated, true);
    assert.equal(plan.assumptions.conversionRate, 0.06);
    assert.equal(plan.scoring.factors.length, 8);
  }
});

test('实时参考试算持久化后端货款和未知费用，缺单位时不生成完整方案', t => {
  const {store, context} = research(t, {modes: {community: 'live', sourcing: 'live'}});
  const snapshot = suppliers(store, context);
  const {candidateId} = select(store, context, snapshot, 8.83, null, {
    quote: {priceCny: 8.83, unit: null, purchaseQuantity: 120, priceType: 'listing_reference'},
    conditions: {moq: 10, meetsMoq: true}, missing: ['unit'],
  });
  const {selection} = selectResearchSupplier(store, context, {candidateId, snapshotId: snapshot.id});
  const input = {selectionId: selection.id, costMode: 'live_reference'};
  const {status, handoff} = calculate(store, context, input);
  assert.equal(status, 'needs_inputs');
  assert.equal(handoff.calculationInput, null);
  assert.deepEqual(handoff.result.plans, []);
  assert.deepEqual(handoff.referenceCost, {
    currency: 'CNY', purchaseQuantity: 120, purchaseUnit: null, listingPriceCny: 8.83,
    merchandiseSubtotalCny: 1059.60, freightCny: null, taxCny: null, landedTotalCny: null,
  });
  assert.deepEqual(handoff.missingInputs, ['unit', 'unitConversion', 'freightCny', 'taxCny']);
  assert.equal(handoff.sourceMap.totalPurchaseCny.simulated, false);
  assert.equal(handoff.sourceMap.totalPurchaseCny.mode, 'live');
  assert.equal(handoff.sourceMap.salePriceUsd, undefined);
  const read = readResearchContext(store, context.id);
  assert.deepEqual(read.latestPlan.referenceCost, handoff.referenceCost);
  assert.deepEqual(read.workflow.evaluation.referenceCost, handoff.referenceCost);
  assert.throws(() => calculate(store, context, {...input, options}), {status: 400});
  suppliers(store, context);
  assert.throws(() => calculate(store, context, input), {status: 409, code: 'STALE_SUPPLIER_SELECTION'});
  assert.equal(readResearchContext(store, context.id).workflow.evaluation.referenceCost, undefined);
});

test('实时参考试算拒绝仿真与回放，低于起订量不计算参考货款', t => {
  for (const sourcing of ['simulation', 'recorded']) {
    const {store, context} = research(t, {modes: {community: 'live', sourcing}});
    const snapshot = suppliers(store, context);
    const selection = select(store, context, snapshot);
    assert.throws(() => calculate(store, context, {selectionId: selection.id, costMode: 'live_reference'}),
      {status: 409, code: 'SOURCE_MISMATCH'});
  }
  const {store, context} = research(t, {modes: {community: 'live', sourcing: 'live'}});
  const snapshot = suppliers(store, context);
  const selection = select(store, context, snapshot, 8, null, {
    conditions: {moq: 121, meetsMoq: false},
  });
  const {handoff} = calculate(store, context, {selectionId: selection.id, costMode: 'live_reference'});
  assert.equal(handoff.referenceCost.merchandiseSubtotalCny, null);
  assert.ok(handoff.missingInputs.includes('purchaseQuantityBelowMoq'));
});

test('单条销售、缺项、非整除及旧快照的约束', t => {
  const { store, context } = research(t);
  const snapshot = suppliers(store, context);
  const single = select(store, context, snapshot, 8, 1);
  assert.equal(calculate(store, context, { selectionId: single.id, options }).handoff.calculationInput.salesQuantity, 120);
  const missing = select(store, context, snapshot, null);
  const pending = calculate(store, context, { selectionId: missing.id, options });
  assert.equal(pending.status, 'needs_inputs');
  assert.deepEqual(pending.handoff.result.plans, []);
  assert.throws(() => calculate(store, context, { selectionId: single.id, options }), { status: 409 });
  const indivisible = select(store, context, snapshot, 8, 7);
  assert.equal(calculate(store, context, { selectionId: indivisible.id, options }).status, 'needs_inputs');
  suppliers(store, context);
  assert.throws(() => calculate(store, context, { selectionId: indivisible.id, options }), { status: 409 });
});

test('法规阻断及采购假设禁止客户端覆盖', t => {
  const { store, context } = research(t);
  const blocked = store.createContext({ ...context, status: 'blocked', marketSnapshot: { ...context.marketSnapshot, legal: { status: 'needs_review' } } });
  const snapshot = suppliers(store, blocked);
  const selection = select(store, blocked, snapshot);
  assert.equal(calculate(store, blocked, { selectionId: selection.id, options }).status, 'blocked');
  for (const invalidOptions of [{ quantity: 120 }, { assumptions: { moq: 1 } }, { budgetCny: '120' }, { assumptions: { returnRate: Infinity } }]) {
    assert.throws(() => calculate(store, blocked, { selectionId: selection.id, options: invalidOptions }), { status: 400 });
  }
});

test('社区文案只进入附件，保留存档采购来源及原评分', t => {
  const { store, context } = research(t, { modes: { community: 'simulation', sourcing: 'recorded' } });
  const snapshot = suppliers(store, context);
  const selection = select(store, context, snapshot);
  const request = { selectionId: selection.id, options };
  const first = calculate(store, context, request).handoff;
  const claim = store.putRecord('claim', {
    contextId: context.id, type: 'method', text: '作者声称转化率加倍', status: 'supported_excerpt', evidenceRefs: [],
  });
  const second = calculate(store, context, request).handoff;
  assert.deepEqual(first.result.plans, second.result.plans);
  assert.deepEqual(first.result.comparison, second.result.comparison);
  assert.equal(second.communityClaims[0].id, claim.id);
  assert.equal(second.result.plans[0].quotation.sourceMode, 'recorded');
  assert.equal(second.result.plans[0].economics.costs[0].source.recordingVersion, 'recorded-tests-v1');
  assert.equal(second.sourceMap.unitConversion.kind, 'user_confirmed');
  assert.equal(second.sourceMap.unitWeightKg.kind, 'user_supplied_simulation');
  assert.equal(store.getCurrent(context.id, 'plan'), second.id);
});

test('缺少必要输入或手工指定的销售包装数据时不生成利润，跨研究引用拒绝', t => {
  const { store, context } = research(t);
  const snapshot = suppliers(store, context);
  const cases = [
    { itemId: null },
    { skuId: null },
    { quote: { priceCny: 8, unit: null, purchaseQuantity: 120, priceType: 'listing_reference' } },
    { conditions: { moq: null } },
    { conditions: { moq: 121 } },
  ];
  for (const candidate of cases) {
    const selection = select(store, context, snapshot, 8, 3, candidate);
    const { handoff } = calculate(store, context, { selectionId: selection.id, options });
    assert.equal(handoff.status, 'needs_inputs');
    assert.deepEqual(handoff.result.plans, []);
    assert.ok(handoff.missingInputs.length);
  }
  const unpacked = select(store, context, snapshot, 8, 1);
  const input = { selectionId: unpacked.id };
  const result = calculate(store, context, input).handoff;
  assert.equal(result.status, 'needs_inputs');
  assert.ok(result.missingInputs.includes('assumptions.unitWeightKg'));
  const { context: foreign } = createResearchContext(store, contextInput());
  assert.throws(() => calculate(store, foreign, input), { status: 409, code: 'SOURCE_MISMATCH' });
});

test('供应选择拒绝100条按三条装换算', t => {
  const { store, context } = research(t, { purchaseQuantity: 100 });
  const snapshot = suppliers(store, context);
  const { candidateId } = select(store, context, snapshot, 8, null);
  assert.throws(() => selectResearchSupplier(store, context, {
    candidateId, snapshotId: snapshot.id,
    unitConversion: { purchaseUnit: '条', salesUnit: '三条装', purchaseUnitsPerSalesUnit: 3, source: 'user_confirmed' },
  }), { status: 400, code: 'INVALID_RESEARCH_INPUT' });
});

test('相同包装比例只在计价单位匹配时复用模板的包装费与重量', t => {
  const { store, context } = research(t);
  const snapshot = suppliers(store, context);
  const standard = select(store, context, snapshot);
  const defaultPackaging = { assumptions: { salePriceUsd: 20, dailyClicks: 0 } };
  assert.equal(calculate(store, context, { selectionId: standard.id, options: defaultPackaging }).status, 'ready');

  const quote = { priceCny: 8, unit: '箱', purchaseQuantity: 120, priceType: 'listing_reference' };
  const boxed = select(store, context, snapshot, 8, 3, { quote }, '三箱装');
  const request = { selectionId: boxed.id, options: defaultPackaging };
  const pending = calculate(store, context, request).handoff;
  assert.equal(pending.status, 'needs_inputs');
  assert.ok(pending.missingInputs.includes('assumptions.unitWeightKg'));
  assert.ok(pending.missingInputs.includes('assumptions.packagingCnyPerUnit'));
  assert.deepEqual(pending.result.plans, []);

  const withInputs = calculate(store, context, {
    ...request,
    options: { assumptions: { ...defaultPackaging.assumptions, unitWeightKg: 3, packagingCnyPerUnit: 4 } },
  }).handoff;
  assert.equal(withInputs.status, 'ready');
  assert.equal(withInputs.result.plans[0].shipping.actualWeightKg, 120);
  assert.equal(withInputs.result.plans[0].economics.packagingCnyPerUnit, 4);
  assert.equal(withInputs.sourceMap.unitWeightKg.kind, 'user_supplied_simulation');
});

test('法规阻断的研究没有供应选择时仍返回阻断交接', t => {
  const { store, context } = research(t);
  const blocked = store.createContext({
    ...context, status: 'blocked', marketSnapshot: { ...context.marketSnapshot, legal: { status: 'needs_review' } },
  });
  const selectionId = 'selection_unavailable';
  const { status, handoff } = calculate(store, blocked, { selectionId });
  assert.equal(status, 'blocked');
  assert.equal(handoff.contextId, blocked.id);
  assert.equal(handoff.selectionId, selectionId);
  assert.equal(handoff.sourceRef, null);
  assert.equal(handoff.calculationInput, null);
  assert.deepEqual(handoff.result.plans, []);
  assert.equal(store.getCurrent(blocked.id, 'plan'), handoff.id);
  assert.throws(() => calculate(store, blocked, { selectionId, options: { quantity: 120 } }), { status: 400 });
  assert.throws(() => calculate(store, context, { selectionId }), { status: 404 });
});

test('人工核对报价单位可试算且独立于实时挂牌价格来源', t => {
  const {store,context} = research(t, {modes:{community:'simulation',sourcing:'live'}});
  const snapshot = suppliers(store,context);
  const {candidateId} = select(store,context,snapshot,8,null,{
    quote:{priceCny:8,unit:null,purchaseQuantity:120,priceType:'listing_reference'},
    conditions:{moq:10,meetsMoq:true}, missing:['unit'],
    display:{url:'https://detail.1688.com/offer/23.html'},
  });
  const input = {candidateId,snapshotId:snapshot.id};
  const pending = selectResearchSupplier(store,context,input);
  const pendingPlan = calculate(store,context,{selectionId:pending.selection.id,options});
  assert.equal(pendingPlan.status,'needs_inputs');
  assert.deepEqual(pendingPlan.handoff.result.plans,[]);

  for (const [ratio,salesUnit,quantity,price] of [[1,'单条',120,8],[3,'三条装',40,24]]) {
    const {selection} = selectResearchSupplier(store,context,{
      ...input,
      quoteUnitConfirmation:{unit:'条',evidenceUrl:'https://detail.1688.com/offer/23.html?object_id=23',note:'我已在该商品页核对同一款的计价单位。'},
      unitConversion:{purchaseUnit:'条',salesUnit,purchaseUnitsPerSalesUnit:ratio,source:'user_confirmed'},
    });
    const {status,handoff} = calculate(store,context,{selectionId:selection.id,options});
    assert.equal(status,'ready');
    assert.equal(handoff.calculationInput.purchaseUnit,'条');
    assert.equal(handoff.calculationInput.salesQuantity,quantity);
    assert.equal(handoff.calculationInput.purchaseCnyPerSalesUnit,price);
    assert.equal(handoff.calculationInput.totalPurchaseCny,960);
    assert.equal(handoff.sourceMap.purchaseUnit.kind,'user_confirmed');
    assert.equal(handoff.sourceMap.purchaseUnit.sourceId,selection.id);
    assert.equal(handoff.sourceMap.purchaseUnit.snapshotId,snapshot.id);
    assert.equal(handoff.sourceMap.purchaseUnitPriceCny.mode,'live');
    assert.equal(handoff.sourceMap.purchaseUnitPriceCny.upstreamUnit,null);
    assert.equal(handoff.result.plans[0].quotation.provenance.unitSource.kind,'user_confirmed');
    assert.equal(handoff.sourceRef.quoteUnitConfirmationDigest,selection.quoteUnitConfirmationDigest);
    assert.equal(store.getRecord('candidate',candidateId,context.id).quote.unit,null);
  }
  const selectionId = store.getCurrent(context.id,'selection');
  suppliers(store,context);
  assert.throws(() => calculate(store,context,{selectionId,options}),{status:409,code:'STALE_SUPPLIER_SELECTION'});
});
