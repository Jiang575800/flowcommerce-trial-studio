import assert from 'node:assert/strict';
import test from 'node:test';
import {createResearchFetch} from '../../server/demo-api/research-http.mjs';
import {ResearchStore} from '../../server/demo-api/research-store.mjs';

test('无历史 ASIN 的商品可用同一关键词查询现实来源，并回读知乎摘录和货源', async t => {
  const store = new ResearchStore(':memory:');
  t.after(() => store.close());
  const keyword = '婴儿降噪耳罩';
  const queries = [];
  const fetchResearch = createResearchFetch({
    store,
    communityAdapter: async (stage, request) => {
      if (stage === 'claim_extract') return {status: 'needs_review', response: null};
      if (request.query) queries.push(request.query);
      return {status: 'ready', response: {Code: 0, Data: {Items: stage !== 'zhihu_search' ? [] : [{
        Title: keyword, ContentType: 'Answer', ContentID: '777',
        Url: 'https://www.zhihu.com/question/888/answer/777', ContentText: '婴儿降噪耳罩需要注意夹力。',
      }]}}};
    },
    supplierAdapter: async request => {
      queries.push(request.query);
      return {status: 'ready', response: {model: {data: [{
        itemId: 23, skuId: 45, title: keyword, currentPrice: 6.5, quantityBegin: 2,
      }]}}};
    },
  });
  const api = async (path, body) => {
    const response = await fetchResearch(new Request('http://127.0.0.1/api/v1/research/contexts' + path,
      body ? {method: 'POST', body: JSON.stringify(body)} : {}));
    return [response.status, await response.json()];
  };
  const input = {kind: 'product_keyword', query: keyword, productType: keyword, purchaseQuantity: 100,
    modes: {community: 'live', sourcing: 'live'}};
  assert.equal((await api('', {...input, modes: {...input.modes, sourcing: 'simulation'}}))[0], 400);
  const [status, created] = await api('', input);
  assert.equal(status, 201);
  assert.equal(created.context.selectionRef, null);
  const base = '/' + created.contextId;
  const [[, community], [, suppliers]] = await Promise.all([api(base + '/community', {action: 'collect'}), api(base + '/suppliers', {})]);
  assert.equal(queries.length, 3);
  assert(queries.every(query => query === keyword));
  assert.equal(community.status, 'partial');
  assert.equal(suppliers.snapshot.mode, 'live');
  assert.equal(suppliers.candidates.length, 1);
  const [, read] = await api(base);
  assert.equal(read.workflow.market.status, 'not_assessed');
  assert.equal(read.workflow.community.evidence[0].excerpt, '婴儿降噪耳罩需要注意夹力。');
  assert.equal(read.workflow.community.evidence[0].url, 'https://www.zhihu.com/question/888/answer/777');
  assert.deepEqual(read.workflow.community.claims, []);
  const [, choice] = await api(base + '/supplier-selection', {
    candidateId: suppliers.candidates[0].id, snapshotId: suppliers.snapshot.id,
  });
  const [, costs] = await api(base + '/plan', {selectionId: choice.selection.id, costMode: 'live_reference'});
  assert.equal(costs.handoff.referenceCost.merchandiseSubtotalCny, 650);
  const [, estimate] = await api(base + '/plan', {selectionId: choice.selection.id});
  assert.equal(estimate.status, 'blocked');
});
