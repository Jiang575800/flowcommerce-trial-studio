import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import * as preferences from '../../frontend/selection-preferences.mjs';

const script = readFileSync(new URL('../../frontend/demo-api.mjs', import.meta.url), 'utf8')
  .replace(/^import[^\n]+\n/, '');

function frontend() {
  const elements = [];
  const element = () => {
    const item = {style: {}, dataset: {}, innerHTML: '', hidden: false,
      setAttribute() {}, toggleAttribute() {}, before() {}, append() {}, prepend() {},
      addEventListener() {}, querySelector() { return null; }};
    elements.push(item);
    return item;
  };
  const context = vm.createContext({
    ...preferences, URL, URLSearchParams, Intl, console,
    document: {createElement: element, querySelector: element, head: element()},
    localStorage: {getItem() { return null; }, setItem() {}},
    MutationObserver: class { observe() {} },
    FormData: class extends Map { constructor(form) { super(Object.entries(form.values ?? {})); } },
    location: {search: ''}, window: {},
    fetch: async () => { throw new Error('测试未设置请求回执'); },
  });
  vm.runInContext(script + '\nglobalThis.testView = {state, panel, requestFor, usMarketResult, run, render, setResearchMode, setMarketSelection: typeof setMarketSelection === "function" ? setMarketSelection : undefined};', context);
  return {context, ...context.testView};
}

const plain = (value) => JSON.parse(JSON.stringify(value));
const result = {
  query: 'coffee mug', market: 'JP', platform: 'tiktok_shop', status: 'simulation_lead',
  snapshot: {month: '2023-09', rowCount: 1426337, datasetUrl: 'https://www.kaggle.com/datasets/example', version: 'kaggle-v17'},
  simulation: {version: 'SIM-v1', marketRowCount: 356000, marketCategoryCount: 248},
  match: {count: 1, terms: ['coffee', 'mug'], category: null, mode: 'english'},
  metrics: {pricedCount: 1, priceP25: 10, priceMedian: 10, priceP75: 10, purchaseSignalCount: 0, purchaseTiers: []},
  products: [{asin: 'B000000001', sourceAsin: 'B000000001', simulationId: 'SIM-JP-tiktok_shop-B000000001', title: 'Coffee mug', price: 10, stars: null, reviews: null, purchaseSignal: null}],
  evidenceGaps: [], pagination: {page: 1, pageSize: 12, total: 1},
};

test('仿真检索请求携带国家平台，历史检索保持旧参数', () => {
  const app = frontend();
  Object.assign(app.state.usMarket, {query: ' coffee mug ', page: 2, sourceMode: 'simulated', market: 'JP', platform: 'tiktok_shop'});
  assert.deepEqual(plain(app.requestFor('usMarket')), {query: 'coffee mug', page: 2, pageSize: 12, market: 'JP', platform: 'tiktok_shop'});
  app.state.usMarket.sourceMode = 'historical';
  assert.deepEqual(plain(app.requestFor('usMarket')), {query: 'coffee mug', page: 2, pageSize: 12});
});

test('切换国家平台会清除旧结果并重置页码', () => {
  const app = frontend();
  Object.assign(app.state.usMarket, {sourceMode: 'simulated', market: 'US', platform: 'amazon', page: 9});
  app.state.results.set('usMarket', {data: result});
  app.setMarketSelection({market: 'JP', platform: 'tiktok_shop'});
  assert.equal(app.state.usMarket.page, 1);
  assert.equal(app.state.results.has('usMarket'), false);
  assert.equal(app.state.usMarket.market, 'JP');
  assert.equal(app.state.usMarket.platform, 'tiktok_shop');
});

test('仿真结果明确展示母表、分区、美元历史来源及模拟标识', () => {
  const app = frontend();
  const html = app.usMarketResult(result);
  for (const value of ['日本', 'TikTok Shop', '仿真', '1,426,337', '356,000', 'USD', '2023 年 09 月', 'ODC-By', 'SIM-JP-tiktok_shop-B000000001', '美国历史来源商品']) assert.ok(html.includes(value), value);
  assert.ok(html.includes('https://www.amazon.com/dp/B000000001'));
  assert.ok(!html.includes('amazon.co.jp'));
  assert.ok(html.includes('购买信号 未知'));
});

test('切换选择后，在途的旧市场响应不能恢复旧结果', async () => {
  const app = frontend();
  Object.assign(app.state, {route: 'research', researchMode: 'usMarket'});
  Object.assign(app.state.usMarket, {sourceMode: 'simulated', market: 'US', platform: 'amazon'});
  const form = {values: {usQuery: 'coffee mug', usCountry: 'US', usPlatform: 'amazon'}, reportValidity: () => true};
  app.panel.querySelector = (selector) => selector === 'form[data-demo-evaluate]' ? form : null;
  let finish;
  let requestedPath;
  app.context.fetch = (path) => {
    requestedPath = path;
    return new Promise(resolve => { finish = resolve; });
  };
  const pending = app.run('usMarket');
  assert.equal(requestedPath, '/api/v1/research/simulated-market');
  app.setMarketSelection({market: 'JP'});
  finish({ok: true, json: async () => result});
  await pending;
  assert.equal(app.state.results.has('usMarket'), false);
  assert.equal(app.state.usMarket.market, 'JP');
});
