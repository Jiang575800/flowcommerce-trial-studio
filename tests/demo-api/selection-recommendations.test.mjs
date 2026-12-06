import assert from 'node:assert/strict';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {test} from 'node:test';
import {selectionRankingMethod, selectionRankingFetch} from '../../server/demo-api/selection-ranking-http.mjs';
import {updateSelectionScores} from '../../server/demo-api/selection-ranking.mjs';

const path = '/api/v1/selection/recommendations';
const weights = (demand, content) => ({demand, competition:0, margin:0, supply:0, content});
const request = body => selectionRankingFetch(new Request('http://localhost' + path, {
  method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body),
}));

test('加权推荐的固定前五与全表分页', async t => {
  assert.equal(selectionRankingMethod(path), 'POST');
  const {approvedRecommendationPool: pool} = await import('../../server/demo-api/selection-recommendation-pool.mjs');
  const poolAsins = pool.items.map(item => item.asin);
  assert.equal(poolAsins.length, 25);
  assert.equal(new Set(poolAsins).size, 25);
  assert.equal(new Set(pool.items.map(item => item.productType)).size, 25);

  const folder = mkdtempSync(join(tmpdir(), 'selection-recommendations-'));
  t.after(() => rmSync(folder, {recursive:true, force:true}));
  process.env.US_MARKET_DB_PATH = join(folder, 'market.sqlite');
  process.env.SELECTION_SCORES_DB_PATH = join(folder, 'scores.sqlite');
  const source = new DatabaseSync(process.env.US_MARKET_DB_PATH);
  source.exec(`
    CREATE TABLE market_snapshot (version INTEGER, row_count INTEGER, category_count INTEGER, products_sha256 TEXT, categories_sha256 TEXT);
    CREATE TABLE market_categories (id INTEGER PRIMARY KEY, name TEXT);
    CREATE TABLE market_products (id INTEGER PRIMARY KEY, asin TEXT UNIQUE, title TEXT, category_id INTEGER, price_cents INTEGER, stars REAL, reviews INTEGER, purchase_signal INTEGER);
    CREATE TABLE market_complete_details (asin TEXT PRIMARY KEY, product_url TEXT NOT NULL, image_url TEXT NOT NULL);
    INSERT INTO market_categories VALUES (1, '测试类目');
  `);
  const [, productsHash, categoriesHash] = pool.datasetKey.split(':');
  source.prepare('INSERT INTO market_snapshot VALUES (17, 27, 1, ?, ?)').run(productsHash, categoriesHash);
  const insert = source.prepare("INSERT INTO market_products VALUES (?, ?, 'Storage case', 1, 1999, 4.5, 40, 50)");
  const outside = 'Z000000000';
  const incomplete = 'Z000000001';
  [...poolAsins, outside, incomplete].forEach((asin, index) => insert.run(index + 1, asin));
  const imageUrl = 'https://m.media-amazon.com/images/I/test.jpg';
  const insertDetails = source.prepare('INSERT INTO market_complete_details VALUES (?, ?, ?)');
  [...poolAsins, outside].forEach(asin => insertDetails.run(asin, `https://www.amazon.com/dp/${asin}`, imageUrl));
  source.close();

  updateSelectionScores({items:[...poolAsins.map((asin, index) => ({asin, scores:weights(75-index, 45+index)})),
    {asin:outside, scores:weights(100, 100)}, {asin:incomplete, scores:weights(100, 100)}]});
  const first = await request({weights:weights(100, 0)});
  assert.equal(first.status, 200);
  const demand = await first.json();
  assert.deepEqual(demand.items.map(item => item.asin), poolAsins.slice(0, 5));
  assert.deepEqual(demand.items.map(item => item.score), [75, 74, 73, 72, 71]);
  assert.deepEqual(demand.items.map(item => item.productType), pool.items.slice(0, 5).map(item => item.productType));
  assert.equal(demand.items[0].imageUrl, 'https://m.media-amazon.com/images/I/71th-m6UKOL._AC_UL320_.jpg');
  assert.equal(demand.items[0].url, 'https://www.amazon.com/dp/B0BQHV84H6');
  for (const item of demand.items) {
    assert.equal(new URL(item.imageUrl).origin, 'https://m.media-amazon.com');
    assert.equal(item.url, `https://www.amazon.com/dp/${item.asin}`);
  }
  assert.equal(demand.pool.count, 25);
  assert.equal(demand.pagination.accessibleTotal, 5);
  assert.equal(demand.pagination.hasMore, false);

  const second = await request({weights:weights(0, 100)});
  assert.equal(second.status, 200);
  const content = await second.json();
  assert.deepEqual(content.items.map(item => item.asin), poolAsins.slice(-5).reverse());
  const entries = new Map(pool.items.map(item => [item.asin, item]));
  for (const item of content.items) {
    assert.equal(item.imageUrl, entries.get(item.asin).imageUrl);
    assert.equal(item.url, entries.get(item.asin).url);
  }
  assert.equal((await request({asins:[outside]})).status, 400);
  assert.equal((await request({pageSize:10})).status, 400);

  await t.test('前五名优先，其余完整商品按同一权重分页且不重复', async () => {
    const pagedInput = {page:1, pageSize:6, weights:weights(100, 0)};
    const paged = await request(pagedInput);
    assert.equal(paged.status, 200);
    const firstPage = await paged.json();
    assert.deepEqual(firstPage.items.map(item => item.asin), [...poolAsins.slice(0, 5), outside]);
    assert.deepEqual(firstPage.items.map(item => item.rank), [1, 2, 3, 4, 5, 6]);
    assert.equal(firstPage.items[5].score, 100);
    assert.equal(firstPage.items[5].imageUrl, imageUrl);
    assert.equal(firstPage.items[5].url, `https://www.amazon.com/dp/${outside}`);
    assert.equal(firstPage.items[0].imageUrl, pool.items[0].imageUrl);
    assert.equal(firstPage.pool.featuredCount, 5);
    assert.equal(firstPage.pagination.total, 26);
    assert.equal(firstPage.pagination.accessibleTotal, 26);
    assert.equal(firstPage.pagination.hasMore, true);

    const nextInput = {...pagedInput, page:2, scoreRevision:firstPage.scoreRevision};
    const nextResponse = await request(nextInput);
    assert.equal(nextResponse.status, 200);
    const nextPage = await nextResponse.json();
    assert.deepEqual(nextPage.items.map(item => item.asin), poolAsins.slice(5, 11));
    assert.deepEqual(nextPage.items.map(item => item.rank), [7, 8, 9, 10, 11, 12]);
    const lastResponse = await request({...nextInput, page:5});
    const lastPage = await lastResponse.json();
    assert.deepEqual(lastPage.items.map(item => item.asin), poolAsins.slice(-2));
    assert.equal(lastPage.pagination.hasMore, false);

    const split = await request({...nextInput, pageSize:4});
    assert.deepEqual((await split.json()).items.map(item => item.asin), [poolAsins[4], outside, ...poolAsins.slice(5, 7)]);

    const newWeights = await request({...pagedInput, weights:weights(0, 100)});
    assert.deepEqual((await newWeights.json()).items.map(item => item.asin), [...poolAsins.slice(-5).reverse(), outside]);
    updateSelectionScores({items:[{asin:outside, scores:{demand:99}}]});
    const stale = await request(nextInput);
    assert.equal(stale.status, 409);
    assert.equal((await stale.json()).code, 'SELECTION_SCORE_REVISION_MISMATCH');
  });
  const catalogue = new DatabaseSync(process.env.US_MARKET_DB_PATH);
  const setTitle = catalogue.prepare('UPDATE market_products SET title=? WHERE asin=?');
  setTitle.run('Baby Bottle Holder, Baby Self-Feeding Support Pillow', poolAsins[0]);
  setTitle.run('Handheld Laser Pointer, 5 mW', poolAsins[1]);
  setTitle.run('High Power Handheld Laser Pointer', outside);
  catalogue.close();

  const uk = await request({weights:weights(100, 0), destinationMarket:'GB', destinationPlatform:'tiktok_shop'});
  assert.equal(uk.status, 200);
  const ukResult = await uk.json();
  assert.equal(ukResult.destinationScreening.scannedCount, 27);
  assert.equal(ukResult.destinationScreening.excludedCount, 1);
  assert.equal(ukResult.destinationScreening.market, 'GB');
  assert.equal(ukResult.destinationScreening.platform, 'tiktok_shop');
  assert.equal(ukResult.items[0].asin, poolAsins[1]);
  assert.equal(ukResult.items.some(item => item.asin === poolAsins[0]), false);

  const us = await request({weights:weights(100, 0), destinationMarket:'US', destinationPlatform:'amazon'});
  assert.equal(us.status, 200);
  const usResult = await us.json();
  assert.equal(usResult.destinationScreening.excludedCount, 1);
  assert.equal(usResult.items[0].asin, poolAsins[0]);
  assert.equal(usResult.items[1].asin, poolAsins[1]);

  const paged = await request({page:1, pageSize:20, weights:weights(100, 0), destinationMarket:'US', destinationPlatform:'amazon'});
  assert.equal(paged.status, 200);
  const pagedResult = await paged.json();
  assert.equal(pagedResult.destinationScreening.scannedCount, 27);
  assert.equal(pagedResult.pagination.total, 25);
  assert.equal(pagedResult.items.some(item => item.asin === outside), false);
  const next = await request({page:2, pageSize:20, scoreRevision:pagedResult.scoreRevision,
    weights:weights(100, 0), destinationMarket:'US', destinationPlatform:'amazon'});
  assert.equal(next.status, 200);
  assert.equal((await next.json()).items[0].rank, 21);
});
