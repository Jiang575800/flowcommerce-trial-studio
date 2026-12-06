import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';
import {after, test} from 'node:test';
import {demoFetch} from '../../server/demo-api/http.mjs';

const folder = mkdtempSync(join(tmpdir(), 'flowcommerce-simulated-market-test-'));
const sourcePath = join(folder, 'source.sqlite');
const simulationPath = join(folder, 'simulation.sqlite');
const endpoint = 'http://127.0.0.1/api/v1/research/simulated-market';
process.env.US_MARKET_DB_PATH = sourcePath;
process.env.SIMULATED_MARKET_DB_PATH = simulationPath;
after(() => rmSync(folder, {recursive: true, force: true}));

const request = (body, headers = {}) => new Request(endpoint, {
  method: 'POST', headers: {'Content-Type': 'application/json', ...headers}, body: JSON.stringify(body),
});
async function query(body, expectedStatus = 200, translateQuery) {
  const response = await demoFetch(request(body), {translateQuery});
  const result = await response.json();
  assert.equal(response.status, expectedStatus, JSON.stringify(result));
  assert.ok(result.requestId);
  return result;
}
const input = {query: 'coffee mug', market: 'US', platform: 'amazon'};
let metadata;

function seed() {
  const products = join(folder, 'products.csv');
  const categories = join(folder, 'categories.csv');
  writeFileSync(categories, "id,category_name\n110,Men's Clothing\n170,Kitchen & Dining\n");
  writeFileSync(products, [
    'asin,title,stars,reviews,price,category_id,boughtInLastMonth',
    'B000000001,Ceramic Coffee Mug,4.2,7,10,170,100',
    'B000000002,Glass Coffee Mug,4.3,6,20,170,0',
    'B000000003,Travel Coffee Mug,4.4,5,40,170,300',
    'B000000004,White Coffee Mug,0,0,0,170,',
    'B000000005,Japan Coffee Mug,4.5,8,100,170,500',
    'B000000006,Video Coffee Mug,4.6,9,200,170,700',
    'B000000007,Japan Video Coffee Mug,4.7,10,300,170,900',
    'B000000008,Mens Boxer Briefs,4.1,11,15,110,50',
  ].join('\n') + '\n');
  execFileSync('python3', [fileURLToPath(new URL('../../scripts/seed-us-market.py', import.meta.url)),
    '--products', products, '--categories', categories, '--output', sourcePath], {encoding: 'utf8'});
  const source = new DatabaseSync(sourcePath, {readOnly: true});
  const snapshot = source.prepare('SELECT * FROM market_snapshot').get();
  source.close();
  metadata = {
    version: 'SIM-MARKET-2026-12-04-v1', seed: 'crossborder-demo-v1', generatedAt: '2026-12-04T00:00:00Z',
    source: {version: snapshot.version, rowCount: snapshot.row_count, categoryCount: snapshot.category_count,
      productsSha256: snapshot.products_sha256, categoriesSha256: snapshot.categories_sha256,
      month: '2023-09', market: 'US', platform: 'amazon'},
    markets: [
      {market: 'US', platform: 'amazon', rowCount: 5, categoryCount: 2},
      {market: 'US', platform: 'tiktok_shop', rowCount: 1, categoryCount: 1},
      {market: 'JP', platform: 'amazon', rowCount: 1, categoryCount: 1},
      {market: 'JP', platform: 'tiktok_shop', rowCount: 1, categoryCount: 1},
    ],
  };
  const simulation = new DatabaseSync(simulationPath);
  simulation.exec(`CREATE TABLE market_assignments (product_id INTEGER PRIMARY KEY, source_asin TEXT UNIQUE, market TEXT, platform TEXT);
    CREATE TABLE simulation_snapshot (id INTEGER PRIMARY KEY, metadata_json TEXT NOT NULL);`);
  const insert = simulation.prepare('INSERT INTO market_assignments VALUES (?, ?, ?, ?)');
  for (const [id, market, platform] of [[1, 'US', 'amazon'], [2, 'US', 'amazon'], [3, 'US', 'amazon'],
    [4, 'US', 'amazon'], [5, 'JP', 'amazon'], [6, 'US', 'tiktok_shop'], [7, 'JP', 'tiktok_shop'], [8, 'US', 'amazon']]) {
    insert.run(id, 'B' + String(id).padStart(9, '0'), market, platform);
  }
  simulation.prepare('INSERT INTO simulation_snapshot VALUES (1, ?)').run(JSON.stringify(metadata));
  simulation.close();
}
seed();

test('仿真市场校验国家平台与请求，缺失数据不伪装成空市场', async () => {
  for (const invalid of [
    {...input, market: 'GB'}, {...input, market: 'us'}, {...input, platform: 'ebay'},
    {...input, platform: null}, {...input, query: ' '}, {...input, page: 0},
    {...input, pageSize: 101}, {...input, unexpected: true}, {query: 'coffee mug'},
  ]) assert.equal((await query(invalid, 400)).code, 'INVALID_INPUT');
  process.env.US_MARKET_DB_PATH = join(folder, 'absent-source.sqlite');
  try { assert.equal((await query(input, 404)).code, 'US_MARKET_DATASET_NOT_FOUND'); }
  finally { process.env.US_MARKET_DB_PATH = sourcePath; }
  process.env.SIMULATED_MARKET_DB_PATH = join(folder, 'absent.sqlite');
  try { assert.equal((await query(input, 404)).code, 'SIMULATED_MARKET_DATASET_NOT_FOUND'); }
  finally { process.env.SIMULATED_MARKET_DB_PATH = simulationPath; }
});

test('分区在统计分页前执行，保留美元原价和未知购买信号及来源', async () => {
  const sourceBefore = readFileSync(sourcePath);
  const simulationBefore = readFileSync(simulationPath);
  const first = await query({...input, pageSize: 2});
  assert.equal(first.market, 'US');
  assert.equal(first.platform, 'amazon');
  assert.equal(first.currency, 'USD');
  assert.equal(first.snapshot.rowCount, 8);
  assert.equal(first.snapshot.month, '2023-09');
  assert.equal(first.match.count, 4);
  assert.equal(first.status, 'insufficient_sample');
  assert.deepEqual(first.metrics, {pricedCount: 3, priceP25: 15, priceMedian: 20, priceP75: 30,
    purchaseSignalCount: 2, purchaseTiers: [{value: 100, count: 1}, {value: 300, count: 1}]});
  assert.deepEqual(first.pagination, {page: 1, pageSize: 2, total: 4});
  assert.deepEqual(first.products.map(item => item.asin), ['B000000003', 'B000000001']);
  assert.equal(first.products[0].sourceAsin, 'B000000003');
  assert.equal(first.products[0].simulationId, 'SIM-US-amazon-B000000003');
  assert.equal(first.products[0].url, 'https://www.amazon.com/dp/B000000003');
  assert.deepEqual(first.simulation, {
    version: metadata.version, seed: metadata.seed, generatedAt: metadata.generatedAt,
    marketRowCount: 5, marketCategoryCount: 2, markets: metadata.markets,
    syntheticFields: ['market', 'platform', 'simulationId'],
    source: {market: 'US', platform: 'amazon', month: '2023-09', currency: 'USD'},
  });
  assert.ok(first.evidenceGaps.some(gap => gap.code === 'SYNTHETIC_MARKET_ASSIGNMENT'));
  assert.ok(first.evidenceGaps.some(gap => gap.code === 'SOURCE_VALUES_UNCHANGED'));
  const second = await query({...input, page: 2, pageSize: 2});
  assert.deepEqual(second.metrics, first.metrics);
  assert.deepEqual(second.products.map(item => item.asin), ['B000000002', 'B000000004']);
  assert.equal(second.products[0].purchaseSignal, null);
  assert.equal(second.products[1].price, null);
  assert.equal(second.products[1].stars, null);
  assert.equal(second.products[1].reviews, null);
  assert.equal(second.products[1].purchaseSignal, null);
  assert.deepEqual(readFileSync(sourcePath), sourceBefore);
  assert.deepEqual(readFileSync(simulationPath), simulationBefore);
});

test('四个市场互不串数据，中文映射和无命中语义沿用历史查询', async () => {
  for (const [market, platform, asin, price] of [
    ['JP', 'amazon', 'B000000005', 100], ['US', 'tiktok_shop', 'B000000006', 200],
    ['JP', 'tiktok_shop', 'B000000007', 300],
  ]) {
    const result = await query({...input, market, platform});
    assert.equal(result.match.count, 1);
    assert.equal(result.products[0].sourceAsin, asin);
    assert.equal(result.metrics.priceMedian, price);
    assert.equal(result.products[0].url, `https://www.amazon.com/dp/${asin}`);
  }
  assert.equal((await query({...input, query: '咖啡马克杯'})).match.count, 4);
  assert.equal((await query({...input, query: '男士平角内裤'})).products[0].asin, 'B000000008');
  const translated = await query({...input, query: '玻璃咖啡杯'}, 200, async () => 'Glass coffee mug');
  assert.equal(translated.match.mode, 'translated_chinese');
  assert.deepEqual(translated.products.map(item => item.asin), ['B000000002']);
  const unknown = await query({...input, query: '未映射的中文'}, 200, async () => 'nonexistent widget');
  assert.equal(unknown.match.mode, 'translated_chinese');
  assert.equal(unknown.status, 'no_match');
  assert.equal(unknown.metrics.priceMedian, null);
  assert.deepEqual((await query({...input, query: 'no-such-product'})).products, []);
});

test('分配按行ID及ASIN双重匹配，错位记录不能泄漏商品', async () => {
  const db = new DatabaseSync(simulationPath);
  db.prepare('UPDATE market_assignments SET source_asin = ? WHERE product_id = 1').run('B999999999');
  db.close();
  try {
    const result = await query(input);
    assert.equal(result.match.count, 3);
    assert.ok(result.products.every(item => item.asin !== 'B000000001'));
  } finally {
    const restore = new DatabaseSync(simulationPath);
    restore.prepare('UPDATE market_assignments SET source_asin = ? WHERE product_id = 1').run('B000000001');
    restore.close();
  }
});

test('来源版本、行数、类目数及哈希不一致时拒绝使用分配库', async () => {
  for (const patch of [
    {version: 18}, {rowCount: 9}, {categoryCount: 3}, {productsSha256: 'f'.repeat(64)},
    {categoriesSha256: 'f'.repeat(64)},
  ]) {
    const db = new DatabaseSync(simulationPath);
    db.prepare('UPDATE simulation_snapshot SET metadata_json = ? WHERE id = 1')
      .run(JSON.stringify({...metadata, source: {...metadata.source, ...patch}}));
    db.close();
    assert.equal((await query(input, 409)).code, 'SIMULATED_MARKET_SOURCE_MISMATCH');
  }
  const restore = new DatabaseSync(simulationPath);
  restore.prepare('UPDATE simulation_snapshot SET metadata_json = ? WHERE id = 1').run(JSON.stringify(metadata));
  restore.close();
});

test('新接口沿用方法、同源和JSON校验', async () => {
  assert.equal((await demoFetch(new Request(endpoint))).status, 405);
  assert.equal((await demoFetch(request(input, {Origin: 'https://unrelated.example'}))).status, 403);
  assert.equal((await demoFetch(new Request(endpoint, {method: 'POST', body: '{'}))).status, 400);
});
