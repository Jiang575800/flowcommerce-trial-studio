import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { createStaticDemoResponse } from './respond.mjs';

const respond = await createStaticDemoResponse();
const request = (path, method = 'GET') => respond(new Request(new URL(path, 'http://localhost'), {method}));

async function script(path) {
  const response = await request(path);
  assert.equal(response?.status, 200);
  const context = {window:{}};
  runInNewContext(await response.text(), context);
  return context.window;
}

test('展示证据只提供样品依据、演示分和已有来源', async () => {
  const response = await request('/static-demo/evidence.json');
  const data = await response.json();
  assert.equal(Object.keys(data.products).length, 26);
  assert.equal(data.products[13].factors[0], 94);
  assert.ok(data.products[13].buyerFeedback.length);
  assert.ok(data.products[13].zhihu.length);
  assert.ok(data.exportSupport.length);
  assert.equal(data.snapshot, undefined);
  for (const item of Object.values(data.products)) {
    for (const field of ['priceUsd', 'stars', 'reviews', 'purchaseSignal', 'sampleHistory']) {
      assert.equal(item[field], undefined);
    }
    assert.doesNotMatch(item.reason, /历史快照|条评价/);
  }
});

test('共享目录与上架、投流资料都能读取，旧售价和历史指标退出展示', async () => {
  const catalog = await script('/studio/catalog.js');
  assert.equal(catalog.FCproducts.length, 26);
  assert.ok(catalog.FCbrief);
  assert.ok(catalog.FCproducts.slice(0, 25).every(item => item.price === null));
  const studio = (await script('/studio/data.js')).FCsampleData;
  for (const item of studio.cat.items) {
    assert.equal(item.price, '');
    for (const field of ['tier', 'rating', 'reviews']) assert.equal(item[field], undefined);
  }
  assert.ok(studio.art.items.every(item => item.price === ''));
  assert.ok(studio.films.products);
  const head = await request('/studio/data.js', 'HEAD');
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
});

test('展示模式在历史查询、排名与初筛进入业务后端前返回提示', async () => {
  for (const [path, method] of [
    ['/api/collect', 'POST'],
    ['/api/v1/selection/recommendations', 'POST'],
    ['/api/v1/selection/score-metadata', 'GET'],
    ['/api/v1/research/us-market', 'POST'],
    ['/api/v1/research/simulated-market', 'POST'],
    ['/api/v1/research/product-plan', 'POST'],
    ['/api/v1/research/contexts/example/plan', 'POST'],
    ['/api/v1/compliance/import-bans/screen', 'POST'],
  ]) {
    const response = await request(path, method);
    assert.equal(response?.status, 410, path);
    assert.equal((await response.json()).code, 'PRESENTATION_HISTORY_DISABLED');
  }
  assert.equal(await request('/api/health'), null);
});
