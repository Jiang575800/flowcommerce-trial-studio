import assert from 'node:assert/strict';
import {execFileSync, spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {before, after, test} from 'node:test';

const folder = mkdtempSync(join(tmpdir(), 'flowcommerce-test-'));
const db = join(folder, 'catalog.sqlite');
const env = {...process.env, PORT: '0', DEMO_DB_PATH: db, ALI_1688_AK: ''};
const context = {datasetVersion: 'demo-sg-shirt-v1', market: 'SG', platform: 'amazon'};
const main = 'FC-SG-TEE-001';
let server, origin;
const endpoint = (path) => '/api/v1/' + path;
const json = (body) => ({method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
const money = (amountMinor) => ({amountMinor, currency: 'CNY'});

async function call(path, body, status = 200) {
  const response = await fetch(origin + endpoint(path), body === undefined ? {} : json({...context, ...body}));
  assert.equal(response.status, status, path);
  const result = await response.json();
  assert.ok(result.requestId);
  return result;
}

function seed(size) {
  return execFileSync(process.execPath, ['server/demo-api/seed.mjs', String(size)], {env, encoding: 'utf8'});
}

before(async () => {
  server = spawn(process.execPath, ['local.mjs'], {env});
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.once('exit', (code) => reject(new Error('本机服务退出 ' + code)));
    server.stdout.on('data', (chunk) => {
      const address = String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
      if (address) { origin = address; resolve(); }
    });
  });
});

after(() => {
  server?.kill();
  rmSync(folder, {recursive: true, force: true});
});

test('本机演示闭环、输入边界与稳定回放', async () => {
  assert.match((await call('catalog/metadata', undefined, 404)).code, /DATASET/);
  seed(300);
  seed(300);
  seed(3000);
  const hash = () => createHash('sha256').update(readFileSync(db)).digest('hex');
  const before = hash();
  const metadata = await call('catalog/metadata');
  assert.equal(metadata.productCount, 300);
  assert.equal((await call('catalog/metadata?datasetVersion=demo-sg-shirt-scale-v1')).productCount, 3000);
  const query = {categoryId: 'mens-tees', quantity: 500};
  const selection = await call('selection/evaluate', query);
  assert.equal(selection.pageSize, 20);
  assert.deepEqual((await call('selection/evaluate', {productQuery: '宽松棉 T 恤', quantity: 500})).items.map((row) => row.status), ['eligible', 'eligible', 'needs_evidence', 'blocked']);
  assert.equal(selection.items[0].product.productId, main);
  assert.equal(selection.items[0].score, 73);
  assert.equal(selection.items[0].reviewSummary.negative.length, 1);
  const rerun = await call('selection/evaluate', query);
  assert.notEqual(rerun.requestId, selection.requestId);
  assert.deepEqual({...rerun, requestId: selection.requestId}, selection);
  const secondPage = await call('selection/evaluate', {...query, page: 2});
  assert.equal(secondPage.items.some((row) => selection.items.some((previous) => previous.product.productId === row.product.productId)), false);
  assert.equal((await call('selection/evaluate', {...query, weightOverrides: {competition: 10, margin: 30}})).items[0].score, 76);
  assert.equal((await call('selection/evaluate', {...query, weightOverrides: {demand: 30}}, 400)).code, 'INVALID_INPUT');
  assert.equal((await call('selection/evaluate', {...query, pageSize: 101}, 400)).code, 'INVALID_INPUT');
  assert.equal((await call('selection/evaluate', {quantity: 1}, 400)).code, 'INVALID_INPUT');
  const list = await call('selection/evaluate', {...query, categoryId: undefined, categoryText: '男士 T 恤'});
  assert.equal(list.total, selection.total);
  const unmapped = await call('selection/evaluate', {categoryText: '自定义服装', quantity: 500, pageSize: 1});
  assert.equal(unmapped.items[0].categoryStatus, 'needs_classification');
  assert.equal((await call('selection/evaluate', {...query, datasetVersion: 'unknown'}, 404)).code, 'DATASET_NOT_FOUND');
  const fromPublic = await call('selection/evaluate', {productQuery: 'MEN-GIG-GIG-084', quantity: 500});
  assert.ok(fromPublic.sources.some((source) => source.id === 'src-dummyjson-84'));
  assert.equal(fromPublic.items[0].reviewSummary.sampleSize, 3);

  const item = (productId, quantity = 500, unitsPerOrder = 1) => ({productId, quantity, unitsPerOrder});
  const costs = await call('cost/estimate', {items: [item(main), item('FC-SG-TEE-002', 100)], budget: money(1200000)});
  assert.deepEqual(costs.items[0].purchaseTotal, money(600000));
  assert.deepEqual(costs.items[0].stockingCash.high, money(950000));
  assert.equal(costs.items[0].contributionPerOrder.low.amountMinor, 1135);
  assert.equal(costs.items[1].quantity, 100);
  const smaller = await call('cost/estimate', {items: [item(main, 100)]});
  assert.deepEqual(smaller.items[0].quotes[0].unitPrice, money(1450));
  assert.ok(costs.items[0].fees.some(({kind, amount}) => kind === 'warehouse_storage' && amount.low.amountMinor === 0));
  assert.equal(costs.items[0].taxAdjustments[0].affectsStockingCash, false);
  assert.equal(costs.combined.budgetStatus, 'covered');
  assert.ok(costs.combined.deduplicatedFees.includes('shipment-insurance'));
  const two = await call('cost/estimate', {items: [item(main, 500, 2)]});
  assert.equal(two.items[0].contributionPerOrder.low.amountMinor, 2890);
  const partial = await call('cost/estimate', {items: [item(main), item('FC-SG-TEE-003'), item('FC-SG-TEE-005')]});
  assert.equal(partial.items[1].contributionPerOrder, null);
  assert.ok(partial.items[1].knownFeesSubtotal);
  assert.equal(partial.items[2].purchaseTotal, null);
  assert.equal(partial.combined.stockingCash, null);
  assert.equal((await call('cost/estimate', {items: [item(main), item(main, 100)]}, 400)).code, 'INVALID_INPUT');

  const plan = await call('promotion/plan', {productId: main});
  const conversion = await call('promotion/plan', {productId: main, stage: 'conversion_test'});
  assert.notDeepEqual(plan.organic[0].metrics, conversion.organic[0].metrics);
  assert.equal(plan.creativeReview.aiVideoNoVisibleFace, true);
  assert.equal(plan.creativeReview.amazonAiImageVideoDisclosure, true);
  assert.ok((await fetch(origin + plan.assets[0].url)).ok);
  const media = await fetch(origin + plan.assets[1].url, {headers: {Range: 'bytes=0-7'}});
  assert.equal(media.status, 206);
  assert.equal((await media.arrayBuffer()).byteLength, 8);
  assert.equal((await call('promotion/plan', {productId: 'unknown'}, 404)).code, 'PRODUCT_NOT_FOUND');

  const monitor = await call('monitoring/check', {productId: main, markets: ['SG', 'US', 'GB']});
  assert.deepEqual(monitor.listingDiffs.map((row) => row.status), ['comparable', 'comparable', 'needs_source']);
  assert.ok(monitor.listingDiffs[0].variants.length);
  assert.ok(monitor.listingDiffs[1].keywords.length);
  assert.deepEqual(monitor.metricComparisons.slice(0, 2).map((row) => row.change), [15, 4]);
  const zero = monitor.metricComparisons.find((row) => row.before === 0);
  assert.equal(zero.changePct, null);
  assert.equal(monitor.metricComparisons.find((row) => row.status === 'needs_source').after, null);
  const snapshot = await call('monitoring/check', {productId: main, beforeWindow: {
    start: '2026-11-16T00:00:00+08:00',
    endExclusive: '2026-11-24T00:00:00+08:00',
    timezone: 'Asia/Singapore',
  }, afterWindow: monitor.metricComparisons[0].afterWindow});
  assert.equal(snapshot.metricComparisons[0].status, 'incompatible');
  assert.equal(snapshot.metricComparisons[0].change, null);
  assert.equal(snapshot.listingDiffs[0].status, 'comparable');
  assert.equal((await call('monitoring/check', {productId: main, markets: ['US', 'GB', 'AU']}, 400)).code, 'INVALID_INPUT');

  assert.equal((await fetch(origin + '/api/suppliers', json({query: 'T 恤', qty: 500}))).status, 503);
  assert.equal((await fetch(origin + '/')).status, 200);
  assert.equal((await fetch(origin + '/index.html')).status, 200);
  const scaleContext = {datasetVersion: 'demo-sg-shirt-scale-v1'};
  for (const [endpoint, input] of [
    ['selection/evaluate', {...query, pageSize: 100}],
    ['promotion/plan', {productId: main}],
    ['monitoring/check', {productId: main, markets: ['US', 'GB']}],
    ['cost/estimate', {items: [item(main), item('FC-SG-TEE-002', 100)]}],
  ]) {
    assert.equal((await call(endpoint, {...scaleContext, ...input})).datasetVersion, scaleContext.datasetVersion);
  }
  assert.equal(hash(), before);
});
