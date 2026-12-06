import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ResearchStore } from '../../server/demo-api/research-store.mjs';
import { readResearchWorkflow } from '../../server/demo-api/research-workflow.mjs';

function setup(t, { blocked = false } = {}) {
  const store = new ResearchStore(':memory:');
  t.after(() => store.close());
  const source = { mode: 'historical', market: 'US', platform: 'amazon', month: '2023-09' };
  const selectedDirection = { id: 'entry_cotton', status: 'research_candidate' };
  const context = store.createContext({
    status: blocked ? 'blocked' : 'ready',
    modes: { community: 'simulation', sourcing: 'simulation' },
    selectedDirection,
    marketSnapshot: {
      legal: { status: blocked ? 'needs_review' : 'not_flagged' },
      product: { asin: 'B000000001', title: 'Mens Cotton Boxer Briefs' },
      entryScreening: { status: 'leads_available', source, directions: [selectedDirection] },
    },
  });
  const summary = { stages: [], selection: null, latestPlan: null, missingInputs: [] };
  const read = () => readResearchWorkflow(store, context, summary);
  function saveSnapshot(stage, status, requestKey, payload = {}, error = null) {
    const snapshot = store.saveSnapshot({
      contextId: context.id, stage, status, requestKey, payload, error,
      mode: 'simulation', version: 'simulation-test', retrievedAt: '2026-12-05T00:00:00Z',
    });
    const { payload: _payload, ...metadata } = snapshot;
    summary.stages.push(metadata);
    return snapshot;
  }
  function saveCommunity(status, {
    snapshot = saveSnapshot('zhihu_search', status === 'partial' ? 'ready' : status, 'collect'), claims = [],
  } = {}) {
    const result = store.putRecord('community_result', {
      contextId: context.id, status, stages: [{ id: snapshot.id }], claims, coverage: { calls: 1 },
    });
    store.setCurrent(context.id, 'community', result.id);
    return { snapshot, result };
  }
  function saveSuppliers({ tags = [], status = 'ready', error = null } = {}) {
    const snapshot = saveSnapshot('suppliers', status, 'search', {
      request: { tags }, response: { platformPrivatePayload: '原始回包不进入工作流' },
    }, error);
    store.setCurrent(context.id, 'suppliers', snapshot.id);
    const candidate = status === 'ready' ? store.putRecord('candidate', {
      contextId: context.id, snapshotId: snapshot.id, skuId: 'sku_1',
      quote: { priceCny: 8, unit: '条' }, conditions: { moq: 100, meetsMoq: true }, missing: [],
    }) : null;
    return { snapshot, candidate };
  }
  return { store, context, read, summary, saveSnapshot, saveCommunity, saveSuppliers };
}

test('初次回读推荐收集知乎，也允许直接找货，并返回选中的市场切入方向', t => {
  const { context, read } = setup(t);
  const state = read();
  assert.equal(state.version, 'selection-workflow-v1');
  assert.equal(state.status, 'awaiting_community');
  assert.equal(state.nextAction.code, 'collect_community');
  assert.equal(state.nextAction.method, 'POST');
  assert.equal(state.nextAction.path, '/api/v1/research/contexts/' + context.id + '/community');
  assert.ok(state.availableActions.some(action => action.code === 'search_suppliers'));
  assert.equal(state.market.source.month, '2023-09');
  assert.equal(state.market.selectedDirection.id, 'entry_cotton');
  assert.equal(state.market.product.asin, 'B000000001');
  assert.equal(state.community.status, 'not_requested');
  assert.equal(state.evaluation.status, 'not_requested');
});

test('法规待核时引导回查依据，关闭社区和找货操作', t => {
  const { read } = setup(t, { blocked: true });
  const state = read();
  assert.equal(state.status, 'blocked');
  assert.equal(state.market.legal.status, 'needs_review');
  assert.equal(state.nextAction.code, 'review_legal');
  assert.ok(state.availableActions.every(action => action.method === 'GET'));
});

test('可读回部分成功、同研究观点、已选属性和当前供应候选，读操作没有写入或网络请求', t => {
  const { store, context, read, saveSnapshot, saveCommunity, saveSuppliers } = setup(t);
  const snapshot = saveSnapshot('zhihu_search', 'ready', 'collect');
  const fragment = { fragmentId: 'fragment_1', text: '跑步时裤脚会卷边' };
  const evidence = store.putRecord('evidence', {
    contextId: context.id, snapshotIds: [snapshot.id], fragments: [fragment],
  });
  const quote = { evidenceId: evidence.id, fragmentId: fragment.fragmentId, quote: '裤脚会卷边' };
  const claim = store.putRecord('claim', {
    contextId: context.id, text: '运动时会卷边', type: 'problem', status: 'supported_excerpt', evidenceRefs: [quote],
  });
  const otherContext = store.createContext({});
  const otherEvidence = store.putRecord('evidence', { contextId: otherContext.id, fragments: [fragment] });
  const broken = store.putRecord('claim', {
    contextId: context.id, status: 'supported_excerpt',
    evidenceRefs: [{ ...quote, evidenceId: otherEvidence.id }, { ...quote, fragmentId: 'missing_fragment' }],
  });
  const { result } = saveCommunity('partial', { snapshot, claims: [claim, broken] });
  const tags = [{ text: '不卷边', claimId: claim.id }];
  saveSuppliers();
  const current = saveSuppliers({ tags });
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('读取工作流不应访问网络'));
  const changes = store.db.prepare('SELECT total_changes() AS count').get().count;
  const state = read();
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(store.db.prepare('SELECT total_changes() AS count').get().count, changes);
  assert.equal(state.community.status, 'partial');
  assert.equal(state.community.resultId, result.id);
  assert.deepEqual(state.community.claims.find(item => item.id === claim.id).evidenceRefs, [quote]);
  assert.deepEqual(state.community.claims.find(item => item.id === broken.id).evidenceRefs, []);
  assert.equal(state.community.claims.find(item => item.id === broken.id).status, 'needs_review');
  assert.equal(state.status, 'awaiting_selection');
  assert.equal(state.nextAction.code, 'select_supplier');
  assert.equal(state.suppliers.snapshotId, current.snapshot.id);
  assert.deepEqual(state.suppliers.selectedTags, tags);
  assert.deepEqual(state.suppliers.candidates.map(item => item.id), [current.candidate.id]);
  assert.ok(!JSON.stringify(state).includes('原始回包不进入工作流'));
});

test('有阶段快照的中断采集保留进度，知乎失败也可以无标签找货', t => {
  const { read, saveSnapshot, saveCommunity } = setup(t);
  saveSnapshot('zhihu_search', 'ready', 'cutoff');
  let state = read();
  assert.equal(state.community.status, 'partial');
  assert.equal(state.community.resultId, null);
  assert.equal(state.nextAction.code, 'search_suppliers');
  saveCommunity('authorization_required');
  state = read();
  assert.equal(state.community.status, 'authorization_required');
  assert.equal(state.status, 'awaiting_suppliers');
  assert.equal(state.nextAction.code, 'search_suppliers');
  assert.deepEqual(state.nextAction.requiredInputs, []);
  saveSnapshot('zhihu_search', 'timeout', 'refreshed');
  state = read();
  assert.equal(state.community.status, 'timeout');
  assert.equal(state.community.resultId, null);
  assert.equal(state.community.stages.length, 1);
});

test('供应刷新后仅报告当前失败，并保留旧试算的历史引用', t => {
  const { read, summary, saveSuppliers } = setup(t);
  const previous = saveSuppliers();
  summary.selection = { id: 'selection_old', snapshotId: previous.snapshot.id, status: 'stale' };
  summary.latestPlan = {
    id: 'handoff_old', status: 'ready', current: false, calculationInput: { totalPurchaseCny: 960 },
    sourceMap: { label: '旧价格' }, result: { plans: [] },
  };
  const error = { code: 'AUTH_REQUIRED', message: '当前授权不可用', retryable: false };
  const refreshed = saveSuppliers({ status: 'authorization_required', error });
  const state = read();
  assert.equal(state.status, 'supplier_unavailable');
  assert.equal(state.suppliers.snapshotId, refreshed.snapshot.id);
  assert.deepEqual(state.suppliers.candidates, []);
  assert.deepEqual(state.suppliers.error, error);
  assert.equal(state.selection.status, 'stale');
  assert.equal(state.evaluation.status, 'stale');
  assert.equal(state.evaluation.handoffId, 'handoff_old');
  for (const key of ['result', 'calculationInput', 'sourceMap', 'trialDecision', 'recommendedPlanId']) {
    assert.equal(state.evaluation[key], null);
  }
});

test('缺单位时要求补齐，合法选择完成后等待试算', t => {
  const { read, summary, saveSuppliers } = setup(t);
  const { snapshot, candidate } = saveSuppliers();
  summary.selection = { id: 'selection_1', snapshotId: snapshot.id, candidateId: candidate.id,
    status: 'needs_inputs', missingInputs: ['unitConversion'] };
  assert.equal(read().status, 'needs_inputs');
  assert.equal(read().nextAction.code, 'select_supplier');
  assert.deepEqual(read().selection.missingInputs, ['unitConversion']);
  summary.selection = { ...summary.selection, status: 'selected', missingInputs: [] };
  assert.equal(read().status, 'awaiting_plan');
  assert.equal(read().nextAction.code, 'calculate_plan');
  assert.deepEqual(read().nextAction.requiredInputs, ['selectionId']);
});

test('当前试算可以计算完成但因止损不给推荐，缺试算字段则停留在待补输入', t => {
  const { read, summary, saveSuppliers } = setup(t);
  const { snapshot, candidate } = saveSuppliers();
  summary.selection = { id: 'selection_1', snapshotId: snapshot.id, candidateId: candidate.id, status: 'selected' };
  summary.latestPlan = { id: 'handoff_1', current: true, status: 'needs_inputs',
    result: { missingInputs: ['assumptions.unitWeightKg'], plans: [] } };
  assert.equal(read().status, 'needs_inputs');
  assert.equal(read().nextAction.code, 'calculate_plan');
  summary.latestPlan = {
    id: 'handoff_2', status: 'ready', current: true, calculationInput: { totalPurchaseCny: 960 },
    sourceMap: { totalPurchaseCny: { mode: 'simulation' } },
    result: { summary: { recommendedPlanId: null }, plans: [
      { trial: { action: 'stop', reason: '达到损失上限', simulationOnly: true } },
    ] },
  };
  const state = read();
  assert.equal(state.status, 'evaluated');
  assert.equal(state.nextAction.code, 'review_evaluation');
  assert.equal(state.evaluation.trialDecision.action, 'stop');
  assert.equal(state.evaluation.recommendedPlanId, null);
  assert.equal(state.evaluation.calculationInput.totalPurchaseCny, 960);
  assert.equal(state.evaluation.sourceMap.totalPurchaseCny.mode, 'simulation');
});
