import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {nativeFetch} from '../../server/demo-api/native-compat.mjs';
import {setupResearchMarket} from './research-test-utils.mjs';

const origin = 'http://127.0.0.1:43220';
const request = (path, body, options = {}) => new Request(origin + path, {
  method: body === undefined ? 'GET' : 'POST',
  ...(body === undefined ? {} : {body: JSON.stringify(body), headers: {'Content-Type': 'application/json'}}),
  ...options,
});

async function result(input, status, env = {}) {
  const response = await nativeFetch(input, env);
  assert.equal(response.status, status);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  const body = await response.json();
  if (status >= 400) {
    assert.equal(typeof body.error, 'string');
    assert.ok(body.error.length);
    assert.equal(body.message, body.error);
    assert.equal(typeof body.code, 'string');
  }
  return {body, response};
}

test('能力检查不启用未实现服务，也不返回供应商凭据', async () => {
  const {body: empty} = await result(request('/api/health'), 200);
  assert.equal(empty.capabilities.suppliers.configured, false);
  assert.equal(empty.capabilities.collect.configured, false);
  assert.equal(empty.capabilities.publicSample.configured, false);
  assert.deepEqual(empty.capabilities.model, {configured: false, imageInput: false, kinds: []});
  const env = new Proxy({ALI_1688_AK: '仅为测试的配置标记'}, {
    get(target, key) {
      assert.ok(['ALI_1688_AK', 'FLOW_NATIVE_SOURCING_MODE', 'FLOW_NATIVE_COMMUNITY_MODE', 'LEGAL_RESEARCH_MODE'].includes(key));
      return target[key];
    },
  });
  const {body: configured} = await result(request('/api/health'), 200, env);
  assert.equal(configured.capabilities.suppliers.configured, true);
  assert.equal(JSON.stringify(configured).includes('仅为测试的配置标记'), false);
  assert.equal((await result(request('/api/health'), 200, {ALI_1688_AK: '  '})).body.capabilities.suppliers.configured, false);
});

test('健康接口仅在明确开启时报告联网法规研究可用', async () => {
  for (const mode of [undefined, '', 'offline', 'LIVE', ' live ', 'live']) {
    const {body} = await result(request('/api/health'), 200, {LEGAL_RESEARCH_MODE: mode});
    assert.deepEqual(body.capabilities.legal, {
      onlineResearchEnabled: mode === 'live', defaultScreeningMode: 'offline', offlineMarkets: ['US', 'JP'],
    });
    assert.equal(body.status, 'ready');
  }
});

test('来源模式默认实时，仿真与存档必须显式配置且不改变真实授权状态', async () => {
  const {body: defaults} = await result(request('/api/health'), 200);
  assert.deepEqual(defaults.nativeWorkflow, {sourcingMode: 'live', communityMode: 'live'});
  const {body: selected} = await result(request('/api/health'), 200, {
    FLOW_NATIVE_SOURCING_MODE: 'simulation', FLOW_NATIVE_COMMUNITY_MODE: 'recorded',
  });
  assert.deepEqual(selected.nativeWorkflow, {sourcingMode: 'simulation', communityMode: 'recorded'});
  assert.equal(selected.capabilities.suppliers.configured, false);
  const {body: simulated} = await result(request('/api/health'), 200, {
    FLOW_NATIVE_SOURCING_MODE: 'simulation', FLOW_NATIVE_COMMUNITY_MODE: 'simulation', ALI_1688_AK: '测试标记',
  });
  assert.deepEqual(simulated.nativeWorkflow, {sourcingMode: 'simulation', communityMode: 'simulation'});
  assert.equal(simulated.capabilities.suppliers.configured, true);
  for (const invalid of ['recorded', '', 'SIMULATION', ' simulation ', 1, null]) {
    const {body} = await result(request('/api/health'), 200, {
      FLOW_NATIVE_SOURCING_MODE: invalid, FLOW_NATIVE_COMMUNITY_MODE: 'invalid',
    });
    assert.deepEqual(body.nativeWorkflow, {sourcingMode: 'live', communityMode: 'live'});
  }
});

test('未接入的模型、任务状态和固定样本返回明确失败，不伪造结果', async () => {
  for (const [path, body] of [['/api/model', {stage: 'copy', prompt: '测试'}], ['/api/model/status', {id: 'test'}], ['/api/public-sample', undefined]]) {
    const {body: failure} = await result(request(path, body), 503);
    assert.equal(failure.code, 'CAPABILITY_NOT_CONFIGURED');
    assert.equal(failure.result, undefined);
    assert.equal(failure.rows, undefined);
  }
});

test('未知路径交回原路由，已有路径拒绝错误HTTP方法和查询参数', async () => {
  assert.equal(await nativeFetch(request('/api/v1/research/us-market', {query: '内裤'}), {}), null);
  for (const input of [request('/api/health', {}), request('/api/collect'), request('/api/model'), request('/api/public-sample', {})]) {
    const {response} = await result(input, 405);
    assert.ok(response.headers.get('Allow'));
  }
  await result(request('/api/health?key=value'), 400);
  await result(request('/api/collect?query=内裤', {method: 'search', query: '内裤'}), 400);
});

test('写操作拒绝跨源和null来源，同源请求正常返回能力状态', async () => {
  for (const suppliedOrigin of ['http://localhost:43220', 'http://127.0.0.1:43221', 'null']) {
    const {body} = await result(request('/api/model', {}, {headers: {Origin: suppliedOrigin}}), 403);
    assert.equal(body.code, 'INVALID_ORIGIN');
  }
  await result(request('/api/model', {}, {headers: {Origin: origin}}), 503);
});

test('正文限制在解析前执行，并拒绝非法JSON及非对象', async () => {
  const tooLarge = new Request(origin + '/api/model', {method: 'POST', body: '{', headers: {'Content-Length': '65537'}});
  assert.equal((await result(tooLarge, 413)).body.code, 'REQUEST_TOO_LARGE');
  await result(request('/api/model', {prompt: '中'.repeat(22000)}), 413);
  await result(new Request(origin + '/api/collect', {method: 'POST', body: '{'}), 400);
  for (const body of [null, [], 'query']) await result(request('/api/collect', body), 400);
});

test('历史检索不冒充URL采集或其他平台服务，拒绝多余字段', async () => {
  for (const method of ['url', 'rank', 'social', 'supply', 'creator']) {
    const {body} = await result(request('/api/collect', {method, query: '男士平角内裤'}), 400);
    assert.equal(body.code, 'UNSUPPORTED_COLLECTION_METHOD');
  }
  for (const body of [{}, {method: 'search', query: ''}, {method: 'search', query: 12}, {method: 'search', query: 'a'.repeat(121)}, {method: 'search', query: '男士平角内裤', market: 'JP'}]) {
    await result(request('/api/collect', body), 400);
  }
});

test('历史母表查询保留月份、来源、引用和原价，不生成可导入的日观察', async t => {
  const market = setupResearchMarket();
  t.after(() => market.cleanup());
  const before = readFileSync(market.sourcePath);
  const {body} = await result(request('/api/collect', {method: 'search', query: '男士平角内裤'}), 200);
  assert.match(body.source, /2023-09/);
  assert.match(body.source, /历史/);
  assert.equal(body.sourceMode, 'historical');
  assert.equal(body.sourceMonth, '2023-09');
  assert.equal(body.importable, false);
  assert.equal(body.rows.length, 20);
  assert.equal(body.pagination.total, 105);
  const row = body.rows[0];
  assert.equal(row.name, 'Men Boxer Briefs 105');
  assert.equal(row.price, 114);
  assert.equal(row.currency, 'USD');
  assert.equal(row.market, 'US');
  assert.equal(row.platform, 'Amazon');
  assert.equal(row.sourceDate, null);
  assert.equal(row.sourceMonth, '2023-09');
  assert.equal(row.sourceDatePrecision, 'month');
  assert.equal(row.comparable, false);
  assert.equal(row.url, 'https://www.amazon.com/dp/B000000105');
  assert.equal(row.selectionRef.sourceAsin, 'B000000105');
  assert.ok(body.limitations.length);
  assert.equal(body.rows.every(item => item.sourceDate === null && item.comparable === false), true);
  assert.deepEqual(readFileSync(market.sourcePath), before);
});
