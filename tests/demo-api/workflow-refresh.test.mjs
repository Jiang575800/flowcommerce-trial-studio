import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createResearchFetch } from '../../server/demo-api/research-http.mjs';
import { ResearchStore } from '../../server/demo-api/research-store.mjs';
import { contextInput, setupResearchMarket } from './research-test-utils.mjs';

const market = setupResearchMarket();
after(market.cleanup);
const root = 'http://localhost/api/v1/research/contexts';

async function setup(t, { communityAdapter, supplierAdapter } = {}) {
  const store = new ResearchStore(':memory:');
  t.after(() => store.close());
  const handler = createResearchFetch({ store, communityAdapter, supplierAdapter });
  const request = async (path, body, key) => {
    const options = body === undefined ? {} : {
      method: 'POST', body: JSON.stringify(body), headers: key ? { 'Idempotency-Key': key } : {},
    };
    const response = await handler(new Request(root + path, options));
    const value = await response.json();
    assert.ok(response.ok, JSON.stringify(value));
    return value;
  };
  const created = await request('', contextInput('男士平角内裤', {
    modes: { community: communityAdapter ? 'live' : 'simulation', sourcing: supplierAdapter ? 'live' : 'simulation' },
  }));
  return (suffix = '', body, key) => request('/' + created.contextId + suffix, body, key);
}

const claimIds = claims => claims.map(claim => claim.id).sort();
const searchResult = items => ({ response: { Code: 0, Data: { Items: items } } });
const upstreamError = () => ({ status: 'authorization_required', response: null,
  error: { code: 'AUTH_REQUIRED', message: '授权不可用', retryable: false } });

function communitySource(stage, request) {
  if (stage === 'zhihu_search' || stage === 'global_search') {
    const text = stage === 'zhihu_search' ? '男士平角内裤走路时裤腿会卷边。' : '男士平角内裤长裤腿走路时更少卷边。';
    const url = stage === 'zhihu_search' ? 'https://www.zhihu.com/question/123/answer/456' : 'https://example.com/product-evidence';
    return searchResult([{ Title: '男士平角内裤走路体验', ContentType: 'Answer', ContentID: '456',
      Url: url, ContentText: text }]);
  }
  if (stage === 'claim_extract') {
    const fragment = request.fragments.find(item => item.text.includes('走路时'));
    assert.ok(fragment, '生成观点应收到本次证据片段');
    const claim = { type: 'problem', text: fragment.text, evidenceId: fragment.evidenceId,
      fragmentId: fragment.fragmentId, quote: fragment.text, stance: 'support' };
    return { response: { choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ claims: [claim] }) } }] } };
  }
  return searchResult([]);
}

test('真实研究入口刷新后仅回读最新采集，历史和补证保留原 ID 与证据出处', async t => {
  const request = await setup(t, { communityAdapter: communitySource });
  const first = await request('/community', { action: 'collect' });
  assert.ok(first.claims.length);
  const supplement = await request('/community', {
    action: 'supplement', source: 'global', claimIds: [first.claims[0].id],
  });
  assert.ok(supplement.claims.length);
  const second = await request('/community', { action: 'collect', refresh: true }, 'community_refresh_second');
  assert.ok(second.claims.length);
  const { community } = (await request()).workflow;
  assert.deepEqual(claimIds(community.claims), claimIds(second.claims));
  assert.deepEqual(claimIds(community.historicalClaims), claimIds(first.claims));
  assert.deepEqual(claimIds(community.supplementalClaims), claimIds(supplement.claims));
  for (const [actual, operation] of [
    [community.claims, second], [community.historicalClaims, first], [community.supplementalClaims, supplement],
  ]) {
    assert.deepEqual(actual[0].evidenceRefs, operation.claims[0].evidenceRefs);
    assert.equal(actual[0].status, operation.claims[0].status);
    assert.ok(actual[0].snapshotIds.length);
    assert.ok(actual[0].snapshotIds.every(id => operation.stages.some(stage => stage.id === id)));
  }
});

test('采集刷新授权失败时当前观点为空，旧观点仍可从原快照回查', async t => {
  let authorized = true;
  const request = await setup(t, { communityAdapter: (stage, body) =>
    authorized ? communitySource(stage, body) : upstreamError() });
  const first = await request('/community', { action: 'collect' });
  assert.ok(first.claims.length);
  authorized = false;
  const failed = await request('/community', { action: 'collect', refresh: true }, 'community_auth_failure');
  assert.equal(failed.status, 'authorization_required');
  const { community, nextAction } = (await request()).workflow;
  assert.equal(community.status, 'authorization_required');
  assert.deepEqual(community.claims, []);
  assert.deepEqual(claimIds(community.historicalClaims), claimIds(first.claims));
  assert.equal(nextAction.code, 'search_suppliers');
  const [historical] = community.historicalClaims;
  const historicalEvidence = await request('?view=evidence&snapshotId=' + historical.snapshotIds[0]);
  assert.ok(historicalEvidence.evidence.some(item => item.id === historical.evidenceRefs[0].evidenceId));
});

const offer = { itemId: 'item_1', skuId: 'sku_1', title: '男士平角内裤', currentPrice: 8, unit: '条', quantityBegin: 100 };
const supplierResponse = rows => ({ status: 'ready', response: { model: { data: rows } } });

test('当前候选缺计价单位、价格或起订量且无可用替代时，下一步能执行刷新', async t => {
  let ready = false;
  const request = await setup(t, { supplierAdapter: () => supplierResponse(ready ? [offer] : [
    { ...offer, unit: null }, { ...offer, skuId: 'sku_2', currentPrice: null },
    { ...offer, skuId: 'sku_3', quantityBegin: null },
  ]) });
  const collection = await request('/community', { action: 'collect' });
  const tags = [{ text: '透气', claimId: collection.claims.find(claim => claim.status === 'supported_excerpt').id }];
  const first = await request('/suppliers', { tags });
  const missingUnit = first.candidates.find(candidate => candidate.missing.includes('unit'));
  await request('/supplier-selection', { snapshotId: first.snapshot.id, candidateId: missingUnit.id });
  const { status, nextAction, availableActions } = (await request()).workflow;
  assert.equal(status, 'needs_inputs');
  assert.equal(nextAction.code, 'search_suppliers');
  assert.ok(!availableActions.some(action => action.code === 'select_supplier'));
  assert.deepEqual(nextAction.requestTemplate, {
    body: { refresh: true, tags }, requiredHeaders: ['Idempotency-Key'],
  });
  ready = true;
  const refreshed = await request('/suppliers', nextAction.requestTemplate.body, 'supplier_refresh_fixed');
  assert.notEqual(refreshed.snapshot.id, first.snapshot.id);
  assert.equal((await request()).workflow.nextAction.code, 'select_supplier');
});

test('候选可替换时仍可重新选款，找货失败后刷新模板不会重放原来的失败', async t => {
  let authorized = true;
  const request = await setup(t, { supplierAdapter: () => authorized
    ? supplierResponse([offer, { ...offer, skuId: 'sku_moq', quantityBegin: 150 }]) : upstreamError() });
  const first = await request('/suppliers', {});
  const highMoq = first.candidates.find(candidate => !candidate.conditions.meetsMoq);
  await request('/supplier-selection', { snapshotId: first.snapshot.id, candidateId: highMoq.id });
  assert.equal((await request()).workflow.nextAction.code, 'select_supplier');
  authorized = false;
  const failed = await request('/suppliers', { refresh: true }, 'supplier_refresh_failed');
  assert.equal(failed.status, 'authorization_required');
  const { status, nextAction } = (await request()).workflow;
  assert.equal(status, 'supplier_unavailable');
  assert.equal(nextAction.code, 'search_suppliers');
  assert.deepEqual(nextAction.requestTemplate.body, { refresh: true, tags: [] });
  assert.deepEqual(nextAction.requestTemplate.requiredHeaders, ['Idempotency-Key']);
  authorized = true;
  const refreshed = await request('/suppliers', nextAction.requestTemplate.body, 'supplier_after_authorization');
  assert.equal(refreshed.status, 'ready');
  assert.notEqual(refreshed.snapshot.id, failed.snapshot.id);
});
