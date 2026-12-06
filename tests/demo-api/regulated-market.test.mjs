import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';
import {after, test} from 'node:test';
import {searchUsMarket} from '../../server/demo-api/us-market.mjs';
import {searchSimulatedMarket} from '../../server/demo-api/simulated-market.mjs';

const folder = mkdtempSync(join(tmpdir(), 'flowcommerce-regulated-market-'));
const sourcePath = join(folder, 'source.sqlite');
const simulationPath = join(folder, 'simulation.sqlite');
process.env.US_MARKET_DB_PATH = sourcePath;
process.env.SIMULATED_MARKET_DB_PATH = simulationPath;
after(() => rmSync(folder, {recursive: true, force: true}));
const asin = id => 'B' + String(id).padStart(9, '0');
const facts = [
  {asin: asin(1), attributes: {'商品类型': '木炭', '原料': '非竹木材', '工艺': '直接烧制'}, source: 'provided'},
  {asin: asin(2), attributes: {'商品类型': '木炭', '原料': '椰壳', '工艺': '直接烧制'}, source: 'simulation'},
  {asin: asin(5), attributes: {'日本相关知识产权侵权状态': '已确认'}, source: 'simulation'},
];
const products = join(folder, 'products.csv');
const categories = join(folder, 'categories.csv');
writeFileSync(categories, 'id,category_name\n170,Kitchen & Dining\n');
writeFileSync(products, [
  'asin,title,stars,reviews,price,category_id,boughtInLastMonth',
  `${asin(1)},Sample Charcoal Wood,4.9,900,900,170,9000`,
  `${asin(2)},Sample Charcoal Coconut,4.1,10,10,170,100`,
  `${asin(3)},Sample Charcoal Unknown,4.8,700,700,170,7000`,
  `${asin(4)},Sample Ceramic Cup,4.3,30,30,170,300`,
  `${asin(5)},Japan Branded Item,4.9,999,999,170,9900`,
  `${asin(6)},Japan Ceramic Cup,4.5,50,50,170,500`,
  `${asin(7)},Video Ceramic Cup,4.7,70,70,170,700`,
  `${asin(8)},Japan Video Cup,4.8,80,80,170,800`,
  `${asin(9)},Longrecord ${'ordinary '.repeat(240)},4.1,1,1,170,10`,
].join('\n') + '\n');
execFileSync('python3', [fileURLToPath(new URL('../../scripts/seed-us-market.py', import.meta.url)),
  '--products', products, '--categories', categories, '--output', sourcePath], {encoding: 'utf8'});
const source = new DatabaseSync(sourcePath, {readOnly: true});
const snapshot = source.prepare('SELECT * FROM market_snapshot').get();
source.close();
const metadata = {
  version: 'SIM-MARKET-2026-12-04-v1', seed: 'regulated-market-test', generatedAt: '2026-12-04T00:00:00Z',
  source: {version: snapshot.version, rowCount: 9, categoryCount: 1,
    productsSha256: snapshot.products_sha256, categoriesSha256: snapshot.categories_sha256,
    month: '2023-09', market: 'US', platform: 'amazon'},
  markets: [
    {market: 'US', platform: 'amazon', rowCount: 5, categoryCount: 1},
    {market: 'JP', platform: 'amazon', rowCount: 2, categoryCount: 1},
    {market: 'US', platform: 'tiktok_shop', rowCount: 1, categoryCount: 1},
    {market: 'JP', platform: 'tiktok_shop', rowCount: 1, categoryCount: 1},
  ],
};
const simulation = new DatabaseSync(simulationPath);
simulation.exec(`CREATE TABLE market_assignments (product_id INTEGER PRIMARY KEY, source_asin TEXT UNIQUE, market TEXT, platform TEXT);
  CREATE TABLE simulation_snapshot (id INTEGER PRIMARY KEY, metadata_json TEXT NOT NULL);`);
const insert = simulation.prepare('INSERT INTO market_assignments VALUES (?, ?, ?, ?)');
for (const [id, market, platform] of [[1, 'US', 'amazon'], [2, 'US', 'amazon'], [3, 'US', 'amazon'], [4, 'US', 'amazon'],
  [5, 'JP', 'amazon'], [6, 'JP', 'amazon'], [7, 'US', 'tiktok_shop'], [8, 'JP', 'tiktok_shop'], [9, 'US', 'amazon']]) {
  insert.run(id, asin(id), market, platform);
}
simulation.prepare('INSERT INTO simulation_snapshot VALUES (1, ?)').run(JSON.stringify(metadata));
simulation.close();

for (const [label, query] of [
  ['历史', input => searchUsMarket(input)],
  ['仿真', input => searchSimulatedMarket({...input, market: 'US', platform: 'amazon'})],
]) {
  test(`${label}查询在完整匹配集先排除禁令及待核，价格信号与分页仅计保留商品`, () => {
    const before = [readFileSync(sourcePath), readFileSync(simulationPath)];
    const first = query({query: 'sample', productFacts: facts, pageSize: 1});
    assert.equal(first.match.count, 2);
    assert.deepEqual(first.pagination, {page: 1, pageSize: 1, total: 2});
    assert.deepEqual(first.metrics, {pricedCount: 2, priceP25: 15, priceMedian: 20, priceP75: 25,
      purchaseSignalCount: 2, purchaseTiers: [{value: 100, count: 1}, {value: 300, count: 1}]});
    assert.equal(first.products[0].asin, asin(4));
    assert.equal(first.products[0].legal.status, 'not_flagged');
    assert.equal(first.products[0].selectionRef.sourceVersion, 'kaggle-v17');
    assert.match(first.products[0].selectionRef.factsDigest, /^[a-f0-9]{64}$/);
    const legal = first.legalScreening;
    assert.equal(legal.rawCount, 4);
    assert.equal(legal.excludedCount, 1);
    assert.equal(legal.needsReviewCount, 1);
    assert.equal(legal.retainedCount, 2);
    assert.equal(legal.rawCount, legal.excludedCount + legal.needsReviewCount + legal.retainedCount);
    assert.equal(legal.examples.excluded[0].asin, asin(1));
    assert.equal(legal.examples.needsReview[0].asin, asin(3));
    assert.ok(legal.examples.excluded[0].legal.checks.some(check => check.reason && check.source));
    const second = query({query: 'sample', productFacts: facts, pageSize: 1, page: 2});
    assert.equal(second.products[0].asin, asin(2));
    assert.equal(second.products[0].legal.attributeSource, 'simulation');
    assert.deepEqual(second.metrics, first.metrics);
    assert.equal(query({query: 'sample', productFacts: facts, pageSize: 1, page: 3}).products.length, 0);
    assert.deepEqual([readFileSync(sourcePath), readFileSync(simulationPath)], before);
  });
  test(`${label}全部被法规筛除仍报告原始匹配，且禁止误报样本内无匹配`, () => {
    const result = query({query: 'wood', productFacts: facts});
    assert.equal(result.match.count, 0);
    assert.equal(result.legalScreening.rawCount, 1);
    assert.equal(result.legalScreening.excludedCount, 1);
    assert.equal(result.metrics.priceMedian, null);
    assert.ok(result.evidenceGaps.some(item => item.code === 'LEGAL_SCREENING_NO_RETAINED'));
    assert.ok(result.evidenceGaps.every(item => item.code !== 'NO_MATCH'));
  });
  test(`${label}属性只影响本次查询，无属性木炭待核，长源标题也保守待核`, () => {
    assert.equal(query({query: 'coconut', productFacts: facts}).match.count, 1);
    const unknown = query({query: 'coconut'});
    assert.equal(unknown.match.count, 0);
    assert.equal(unknown.legalScreening.needsReviewCount, 1);
    assert.equal(query({query: 'longrecord'}).legalScreening.needsReviewCount, 1);
  });
  test(`${label}拒绝重复、未知键、非法属性和超量属性，空匹配也先校验`, () => {
    for (const invalid of [
      {productFacts: [facts[0], facts[0]]}, {productFacts: [{...facts[0], asin: 'invalid'}]},
      {productFacts: [{...facts[0], source: 'unknown'}]}, {productFacts: [{...facts[0], extra: true}]},
      {productFacts: [{...facts[0], attributes: {'原料': 3}}]},
      {productFacts: [{...facts[0], attributes: {'unknown': 'value'}}]},
      {productFacts: null}, {productFacts: Array.from({length: 1001}, (_, i) => ({...facts[0], asin: asin(i + 20)}))},
      {price: 1},
    ]) assert.throws(() => query({query: 'nomatchingword', ...invalid}), error => error.status === 400);
  });
}

test('日本仿真分区只用本分区商品执行日本规则', () => {
  const result = searchSimulatedMarket({query: 'japan', market: 'JP', platform: 'amazon', productFacts: facts});
  assert.equal(result.legalScreening.rawCount, 2);
  assert.equal(result.legalScreening.excludedCount, 1);
  assert.equal(result.match.count, 1);
  assert.equal(result.metrics.priceMedian, 50);
  assert.equal(result.products[0].asin, asin(6));
  assert.equal(result.products[0].selectionRef.simulationVersion, metadata.version);
});

const load = async input => (await import('../../server/demo-api/market-product.mjs')).loadMarketProduct(input);
const reference = {sourceAsin: asin(2), market: 'US', platform: 'amazon', sourceMode: 'historical'};
test('按ASIN加载仅使用母库字段，引用可直接回读并核对所有版本', async () => {
  const result = await load({...reference, productFacts: facts});
  assert.equal(result.product.asin, asin(2));
  assert.equal(result.product.price, 10);
  assert.equal(result.product.purchaseSignal, 100);
  assert.equal(result.legal.status, 'not_flagged');
  assert.equal(result.selectionRef.sourceVersion, 'kaggle-v17');
  const repeated = await load({...result.selectionRef, productFacts: facts.map(f => ({...f,
    attributes: Object.fromEntries(Object.entries(f.attributes).reverse())}))});
  assert.deepEqual(repeated.selectionRef, result.selectionRef);
  for (const patch of [{sourceVersion: 'kaggle-v18'}, {ruleVersion: 'stale'}, {factsDigest: '0'.repeat(64)}]) {
    await assert.rejects(load({...result.selectionRef, productFacts: facts, ...patch}), error => error.status === 409);
  }
  await assert.rejects(load(result.selectionRef), error => error.status === 409);
  const blocked = await load({...reference, sourceAsin: asin(1), productFacts: facts});
  assert.equal(blocked.legal.status, 'excluded');
  assert.equal((await load(reference)).legal.status, 'needs_review');
});

test('按ASIN加载拒绝外部分区、错误模式、客户端价格及失效仿真版本', async () => {
  const selected = await load({sourceAsin: asin(6), market: 'JP', platform: 'amazon', sourceMode: 'simulated'});
  assert.equal(selected.product.price, 50);
  assert.equal(selected.selectionRef.simulationVersion, metadata.version);
  for (const patch of [{market: 'US'}, {platform: 'tiktok_shop'}]) {
    await assert.rejects(load({...selected.selectionRef, ...patch}), error => error.status === 404);
  }
  await assert.rejects(load({...selected.selectionRef, simulationVersion: 'stale'}), error => error.status === 409);
  await assert.rejects(load({...reference, sourceAsin: 'B999999999'}), error => error.status === 404);
  for (const patch of [{market: 'JP'}, {platform: 'tiktok_shop'}, {sourceMode: 'live'},
    {price: 1}, {legal: {status: 'not_flagged'}}, {simulationVersion: 'unexpected'}, {factsDigest: 'bad'}]) {
    await assert.rejects(load({...reference, ...patch}), error => error.status === 400);
  }
});

test('按ASIN加载核对分区行ID与ASIN双键，不接受错位记录', async () => {
  const db = new DatabaseSync(simulationPath);
  db.prepare('UPDATE market_assignments SET source_asin = ? WHERE product_id = 6').run('B999999998');
  db.close();
  try {
    await assert.rejects(load({sourceAsin: asin(6), market: 'JP', platform: 'amazon', sourceMode: 'simulated'}),
      error => error.status === 404);
  } finally {
    const restore = new DatabaseSync(simulationPath);
    restore.prepare('UPDATE market_assignments SET source_asin = ? WHERE product_id = 6').run(asin(6));
    restore.close();
  }
});

test('源字段按法规接口实际长度校验，补充平面字符超长与空分类不会中断整次查询', () => {
  const db = new DatabaseSync(sourcePath);
  const originalTitle = db.prepare('SELECT title FROM market_products WHERE id = 9').get().title;
  db.prepare('UPDATE market_products SET title = ? WHERE id = 9').run('Longrecord ' + '🧪'.repeat(1200));
  db.close();
  try {
    assert.equal(searchUsMarket({query: 'longrecord'}).legalScreening.needsReviewCount, 1);
    const changeCategory = new DatabaseSync(sourcePath);
    changeCategory.prepare('UPDATE market_categories SET name = ? WHERE id = 170').run('');
    changeCategory.close();
    assert.equal(searchUsMarket({query: 'sample', productFacts: facts}).legalScreening.needsReviewCount, 4);
  } finally {
    const restore = new DatabaseSync(sourcePath);
    restore.prepare('UPDATE market_products SET title = ? WHERE id = 9').run(originalTitle);
    restore.prepare('UPDATE market_categories SET name = ? WHERE id = 170').run('Kitchen & Dining');
    restore.close();
  }
});
