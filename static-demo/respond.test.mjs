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

test('按反馈从选品路由检索知乎，查询使用服务端预设内容，结果不改原有资料', async () => {
  const calls = [];
  const serve = await createStaticDemoResponse({adapter:async (stage,{query})=>{
    calls.push([stage,query]);
    return {status:'ready',response:{Code:0,Data:{Items:[{
      Title:'背包的测试记录',ContentText:'把提手的受力端加固。',
      Url:'https://zhuanlan.zhihu.com/p/123',
    }]}}};
  }});
  const base = 'http://localhost';
  const getData = async ()=>(await serve(new Request(base+'/static-demo/evidence.json'))).text();
  const before = await getData();
  const post = id=>serve(new Request(base+'/api/selection/zhihu',{
    method:'POST', headers:{origin:base, 'X-Feedback-Id':id},
  }));
  assert.equal((await post('fc-26-99')).status,400);
  assert.deepEqual(calls,[]);
  const response = await post('fc-26-1');
  assert.equal(response.status,200);
  const data = await response.json();
  assert.equal(data.id,'fc-26-1');
  assert.equal(data.items[0].excerpt,'把提手的受力端加固。');
  assert.deepEqual(calls,[['zhihu_search','双肩包 提手 加固 车线']]);
  assert.equal(await getData(),before);
});

test('展示证据只提供样品依据、演示分和已有来源', async () => {
  const response = await request('/static-demo/evidence.json');
  const data = await response.json();
  assert.equal(Object.keys(data.products).length, 26);
  assert.equal(data.products[13].factors[0], 94);
  assert.ok(data.exportSupport.length);
  assert.deepEqual(Object.keys(data.destinationMarkets), ['US', 'GB', 'SG']);
  assert.deepEqual(data.products[22].importTraits, ['bluetooth']);
  assert.equal(data.snapshot, undefined);
  for (const item of Object.values(data.products)) {
    assert.ok(item.buyerFeedback.length >= 2);
    assert.ok(item.buyerFeedback.every(review=>review.improvement?.id));
    assert.equal(new Set(item.zhihu.map(ref=>ref.feedbackId)).size,item.zhihu.length);
    for (const ref of item.zhihu) {
      assert.ok(item.buyerFeedback.some(review=>review.improvement.id===ref.feedbackId));
      assert.match(new URL(ref.url).hostname,/(?:^|\.)zhihu\.com$/);
    }
    for (const field of ['priceUsd', 'stars', 'reviews', 'purchaseSignal', 'sampleHistory']) {
      assert.equal(item[field], undefined);
    }
    assert.doesNotMatch(item.reason, /历史快照|条评价/);
  }
});

test('选品依据提供买家反馈、知乎建议与政策说明的英文版本', async () => {
  const data = await (await request('/static-demo/evidence.json')).json();
  const products = Object.values(data.products);
  for (const item of products) {
    assert.ok(item.en?.reason?.trim() && item.en?.risk?.trim());
    assert.doesNotMatch(item.en.reason + item.en.risk, /\p{Script=Han}/u);
  }
  const reviews = products.flatMap(item => item.buyerFeedback);
  const suggestions = products.flatMap(item => item.zhihu);
  const policies = [...data.exportSupport, ...Object.values(data.destinationMarkets).flatMap(market => market.policies)];
  assert.deepEqual([reviews.length, suggestions.length, policies.length], [57, 48, 12]);
  assert.equal(new Set(reviews.map(r=>r.improvement.id)).size,57);
  for (const {improvement} of reviews) {
    for (const field of ['issue','action','check']) {
      assert.ok(improvement[field].trim() && improvement.en[field].trim());
      assert.doesNotMatch(improvement.en[field], /\p{Script=Han}/u);
    }
    for (const field of ['subject','focus','query','reference']) assert.equal(improvement[field],undefined);
  }

  for (const item of [...reviews, ...suggestions, ...policies]) {
    assert.equal(new URL(item.url).protocol, 'https:');
    for (const field of ['text', 'sourceLabel', 'conditions', 'demoHold']) {
      if (!item[field]) continue;
      assert.ok(item.en?.[field]?.trim(), item.sourceLabel + ' 缺少英文 ' + field);
      assert.doesNotMatch(item.en[field], /\p{Script=Han}/u);
    }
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

test('供货报价保留已核实的规格，同时提供 26 款比价样例', async () => {
  const quotes = await (await request('/static-demo/supplier-quotes.json')).json();
  for (const item of Object.values(quotes).flat()) {
    if (item.offerId && item.quoteOrigin !== 'manual') {
      // 第三方报价的供应商名称与 SKU 保留原文，方便在 1688 核对同一规格。
      assert.equal(item.status, 'lead');
      assert.ok(item.en?.sourceNote?.includes('Listed SKU price'));
      assert.doesNotMatch(item.en.sourceNote, /\p{Script=Han}/u);
      continue;
    }
    for (const field of ['supplier', 'officialSku', 'title', 'unit', 'snapshotUnit', 'packageSize', 'variantNote', 'sourceNote', 'snapshotNote', 'productLabel', 'shopLabel']) {
      if (!item[field]) continue;
      assert.ok(item.en?.[field]?.trim(), item.supplier + ' 缺少英文 ' + field);
      assert.doesNotMatch(item.en[field], /\p{Script=Han}/u);
    }
  }
  const shelf = quotes[1].find(quote => quote.quoteOrigin === 'manual');
  const sleeve = quotes[21].find(quote => quote.quoteOrigin === 'manual');
  assert.deepEqual([shelf?.listedPrice, shelf?.packageSize, sleeve?.listedPrice, sleeve?.packageSize],
    [42, '4 块置物架 / 套', 19.4, '100 张塑封袋 / 套']);

  const response = await request('/static-demo/supplier-price-examples.json');
  assert.equal(response?.status, 200);
  const {source, currency, quantity, products} = await response.json();
  assert.deepEqual([source, currency, quantity, products.length], ['simulation', 'CNY', 100, 26]);
  const {FCproducts} = await script('/studio/catalog.js');
  for (const product of products) {
    assert.equal(FCproducts.find(item => item.n === product.n)?.sku, product.sku);
    assert.equal(product.quotes.length, 3);
    for (const quote of product.quotes) {
      assert.equal(quote.source, source);
      assert.equal(quote.referenceQuantity, quantity);
      assert.equal(quote.unit, product.unit);
      assert.equal(quote.packageSize, product.packageSize);
      assert.equal(quote.subtotal, Math.round(quote.unitPrice * 100) * quantity / 100);
    }
  }
});

test('货源索引来自可追溯的商品报价，可供量只用于供应商的库存下界', async () => {
  const quotes = await (await request('/static-demo/supplier-quotes.json')).json();
  const {FCproducts} = await script('/studio/catalog.js');
  assert.equal(Object.keys(quotes).length, FCproducts.length);
  const availability = [];
  for (const [n, rows] of Object.entries(quotes)) {
    assert.ok(FCproducts.some(product => product.n === Number(n)));
    const found = rows.filter(item => item.offerId);
    assert.equal(found.length, 3);
    assert.equal(new Set(found.map(item => item.supplier)).size, 3);
    for (const item of found) {
      const productUrl = new URL(item.productUrl);
      assert.equal(productUrl.origin + productUrl.pathname, `https://detail.1688.com/offer/${item.offerId}.html`);
      assert.match(String(item.skuId), /^\d+$/);
      assert.ok(Number.isFinite(item.listedPrice) && item.listedPrice > 0);
      assert.equal(item.tiers, undefined);
    }
    for (const record of rows) {
      assert.match(record.productUrl, /^https:\/\//);
      if (record.availableAtLeast == null) continue;
      assert.match(record.sourceNote, /库存.{0,8}覆盖 100 套/);
      assert.ok(record.skuId && record.officialSku);
      availability.push([n, record.availableAtLeast, record.unit, record.checkedAt]);
    }
  }
  assert.deepEqual(availability, [
    ['1', 100, '套', '2026-12-10'], ['21', 100, '套', '2026-12-10'],
  ]);
  const client = await (await request('/static-demo/app.mjs')).text();
  assert.doesNotMatch(client, /supplier-price-examples|exampleOffers|模拟阶梯价/);
});

test('初始商品快照通过原始变体关联读取，保留数据性质与观察日期', async () => {
  const {FlowOriginalData: archive} = await script('/frontend/monitor/original-data.js');
  const rows = archive.records('inventory'), variants = new Map(archive.records('variants').map(item=>[item.id,item]));
  const ids = new Set(archive.products().map(p=>p.id));
  assert.equal(rows.length,26);
  assert.equal(new Set(rows.map(row=>row.productId)).size,12);
  for (const row of rows) {
    assert.ok(ids.has(row.productId));
    assert.equal(variants.get(row.variantId).productId,row.productId);
    assert.equal(row.physicalLedger,false);
    assert.equal(row.mode,'demo');
    assert.equal(row.observedAt.slice(0,10),'2026-12-05');
  }
  const shirt = rows.find(row=>row.productId==='trial:shirt' && variants.get(row.variantId).color==='black'
    && variants.get(row.variantId).size==='L');
  assert.deepEqual([shirt.onHand,shirt.available,shirt.reserved],[159,157,2]);
});

test('静态入口的补选与批量确认复用当前市场的暂缓检查', async () => {
  const html = await (await request('/')).text();
  assert.match(html, /ids\.includes\(p\.id\)\|\|!window\.FCStaticHold\?\.\(p\.id\)/);
  assert.match(html, /I\.route==='research'&&O\.activeBatch\(\)\.productIds\.some\(id=>window\.FCStaticHold\?\.\(id\)\)/);
});

test('演示页的货源与成本只挂载速算，单品表单和批次录价不再渲染', async () => {
  const html = await (await request('/')).text();
  const pages = html.match(/\$\("app"\)\.innerHTML=\[(selection,.*?,overview,kols,service,monitor)\]\[page\]\(\)/)[1];
  const header = runInNewContext('[' + pages + '][1]()', {
    selection(){}, overview(){}, kols(){}, service(){}, monitor(){},
    sellingProduct:() => ({name:'当前商品'}), pageNames:['选品研究','货源与成本'],
    headline:title => '<h1>' + title + '</h1>',
  });
  assert.equal(header, '<h1>当前商品 · 货源与成本</h1>');
  const panel = html.match(/const views=\{research,cost:(.*?),work:/)[1];
  assert.equal(runInNewContext('(' + panel + ')()'), '');
  const client = await (await request('/static-demo/app.mjs')).text();
  assert.doesNotMatch(client, /quick-raw|quick-batch-comparison|#qty|mountBatchComparison/);
  assert.match(client, /data-supplier-product/);
  assert.match(client, /mountQuickCost\(view/);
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
