import assert from 'node:assert/strict';
import {copyFileSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync, StatementSync} from 'node:sqlite';
import {test} from 'node:test';
import {prepareRecommendationIndex, recommendSelection, updateSelectionScores} from '../../server/demo-api/selection-ranking.mjs';
import {approvedRecommendationPool as pool} from '../../server/demo-api/selection-recommendation-pool.mjs';

const featured = pool.items.map(item => item.asin);
const others = ['Z000000001', 'Z000000002', 'Z000000003', 'Z000000004'];
const factors = (demand, content) => ({demand, competition:0, margin:0, supply:0, content});
const query = options => recommendSelection({
  destinationMarket:'US', destinationPlatform:'amazon', page:1, pageSize:5, weights:factors(100,0), ...options,
});
const ids = result => result.items.map(item => item.asin);

function edit(path, fn) {
  const db = new DatabaseSync(path);
  try { fn(db); } finally { db.close(); }
}

function fixture(t) {
  const folder = mkdtempSync(join(tmpdir(), 'recommendation-cache-'));
  const market = join(folder, 'market.sqlite'), scores = join(folder, 'scores.sqlite');
  const paths = {US_MARKET_HISTORICAL_DB_PATH:market, US_MARKET_DB_PATH:market, SELECTION_SCORES_DB_PATH:scores};
  const previous = Object.keys(paths).map(key => [key, process.env[key]]);
  Object.assign(process.env, paths);
  t.after(() => {
    for (const [key,value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    rmSync(folder, {recursive:true, force:true});
  });
  edit(market, db => {
    db.exec(`
      CREATE TABLE market_snapshot (version INTEGER, row_count INTEGER, category_count INTEGER, products_sha256 TEXT, categories_sha256 TEXT);
      CREATE TABLE market_categories (id INTEGER PRIMARY KEY, name TEXT);
      CREATE TABLE market_products (id INTEGER PRIMARY KEY, asin TEXT UNIQUE, title TEXT, category_id INTEGER, price_cents INTEGER, stars REAL, reviews INTEGER, purchase_signal INTEGER);
      INSERT INTO market_categories VALUES (1, 'Home');
    `);
    const [, products, categories] = pool.datasetKey.split(':');
    db.prepare('INSERT INTO market_snapshot VALUES (17, ?, 1, ?, ?)').run(featured.length + others.length, products, categories);
    const insert = db.prepare('INSERT INTO market_products VALUES (NULL, ?, ?, 1, 1899, 4.5, 100, 25)');
    for (const asin of [...featured, ...others]) insert.run(asin, asin === featured[0] ? 'Baby self-feeding pillow' : 'Storage case');
  });
  updateSelectionScores({items:[
    ...featured.map((asin,i) => ({asin, scores:factors(80-i, 50+i)})),
    ...others.map((asin,i) => ({asin, scores:factors(i === 1 ? 97.01 : 97, 98)})),
  ]});
  return {market, scores};
}

function countRows(t) {
  // Count product rows crossing the SQLite boundary, independently of CPU speed.
  let rows = 0;
  const {iterate, all} = StatementSync.prototype;
  t.mock.method(StatementSync.prototype, 'iterate', function* (...args) {
    const products = this.sourceSQL.includes('market_products');
    for (const row of iterate.apply(this,args)) {
      if (products) rows++;
      yield row;
    }
  });
  t.mock.method(StatementSync.prototype, 'all', function (...args) {
    const result = all.apply(this,args);
    if (this.sourceSQL.includes('market_products')) rows += result.length;
    return result;
  });
  return () => { const count = rows; rows = 0; return count; };
}

test('相同条件重复查询和翻页只取所需商品行，不重新遍历整个母表', t => {
  fixture(t);
  const count = countRows(t);
  const first = query();
  assert.ok(count() >= first.pagination.total);
  for (const page of [1,2,4]) {
    const result = query({page, scoreRevision:first.scoreRevision});
    const rows = count();
    assert.equal(result.items.length, 5);
    assert.ok(rows <= result.items.length, `page ${page} read ${rows} product rows`);
  }
});

test('复用跨页排序仍按优先池、未舍入分、评分修订和 ASIN 排序，返回值互不影响', t => {
  fixture(t);
  updateSelectionScores({items:[{asin:others[2], scores:{demand:97}}]});
  const weights = factors(1,99);
  const first = query({weights, pageSize:3});
  const second = query({weights, pageSize:3, page:2, scoreRevision:first.scoreRevision});
  const third = query({weights, pageSize:3, page:3});
  const items = [...first.items, ...second.items, ...third.items];
  assert.deepEqual(items.map(x => x.asin), [
    ...featured.slice(-5).reverse(), others[1], others[2], others[0], others[3],
  ]);
  assert.equal(items[5].score, items[6].score);
  assert.ok(items[5].unroundedScore > items[6].unroundedScore);
  assert.ok(items[6].scoreSource.revision > items[7].scoreSource.revision);
  assert.deepEqual(query({weights, pageSize:9}).items, items);
  assert.deepEqual(query({weights, page:100}).items, []);

  const original = structuredClone(first);
  first.items[0].scores.demand = -10;
  first.destinationScreening.rules[0].excludedCount = 100;
  first.items.pop();
  assert.deepEqual(query({weights, pageSize:3}), original);
});

test('权重、目的地规则与平台独立，修改评分后旧分页版本仍返回冲突', t => {
  fixture(t);
  const us = query();
  assert.deepEqual(ids(us), featured.slice(0,5));
  assert.deepEqual(ids(query({weights:factors(0,100)})), featured.slice(-5).reverse());
  const uk = query({destinationMarket:'GB'});
  assert.deepEqual(ids(uk), featured.slice(1,6));
  assert.equal(uk.destinationScreening.excludedCount, 1);
  assert.equal(query({destinationPlatform:'tiktok_shop'}).destinationScreening.platform, 'tiktok_shop');
  assert.deepEqual(query(), us);
  const preset = query({weights:undefined});
  const explicit = query({weights:preset.scoring.effectiveWeights});
  assert.deepEqual(explicit.items, preset.items);
  assert.equal(preset.scoring.mode, 'preset');
  assert.equal(explicit.scoring.mode, 'custom');

  const change = updateSelectionScores({expectedRevision:us.scoreRevision, items:[{asin:featured[12], scores:{demand:99}}]});
  assert.throws(() => query({page:2, scoreRevision:us.scoreRevision}), {code:'SELECTION_SCORE_REVISION_MISMATCH'});
  const refreshed = query({scoreRevision:change.revision});
  assert.equal(refreshed.items[0].asin, featured[12]);
  assert.equal(refreshed.items[0].score, 99);
  assert.equal(refreshed.scoreRevision, change.revision);
});

test('同一路径替换母表或评分库，即使数据集标识与评分修订相同也须重新计算', t => {
  const {market, scores} = fixture(t);
  const first = query();
  copyFileSync(market, market+'.new');
  edit(market+'.new', db => db.prepare('UPDATE market_products SET purchase_signal=0 WHERE asin=?').run(others[1]));
  renameSync(market+'.new', market);
  assert.equal(query().pagination.total, first.pagination.total-1);
  assert.ok(!ids(query({page:2})).includes(others[1]));

  copyFileSync(scores, scores+'.new');
  edit(scores+'.new', db => db.prepare('UPDATE selection_scores SET demand=100 WHERE asin=?').run(featured[8]));
  renameSync(scores+'.new', scores);
  const replaced = query({scoreRevision:first.scoreRevision});
  assert.equal(replaced.datasetKey, first.datasetKey);
  assert.equal(replaced.items[0].asin, featured[8]);
});

test('原地修改导致优先池不完整时报告错误，恢复数据后不使用旧结果或失败结果', t => {
  const {market} = fixture(t);
  assert.equal(query().items[0].asin, featured[0]);
  const price = cents => edit(market, db => db.prepare('UPDATE market_products SET price_cents=? WHERE asin=?').run(cents, featured[0]));
  price(0);
  assert.throws(() => query(), {code:'SELECTION_RECOMMENDATION_SOURCE_MISMATCH'});
  price(1234);
  assert.equal(query().items[0].price, 12.34);
});

test('WAL 中的已提交变更立即生效，母表版本错误和缺失不回退到旧缓存，修复后可重试', t => {
  const {market, scores} = fixture(t);
  edit(market, db => {
    db.exec('PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0');
    const uk = () => query({destinationMarket:'GB'});
    assert.equal(uk().items[0].asin, featured[1]);
    db.prepare("UPDATE market_products SET title='Storage case' WHERE asin=?").run(featured[0]);
    assert.equal(uk().items[0].asin, featured[0]);
    db.exec('UPDATE market_snapshot SET version=18');
    assert.throws(uk, {code:'SELECTION_SCORE_SOURCE_MISMATCH'});
    db.exec('UPDATE market_snapshot SET version=17');
    assert.equal(uk().destinationScreening.excludedCount, 0);
  });
  edit(scores, db => {
    db.exec('PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0');
    assert.equal(query().items[0].asin, featured[0]);
    db.prepare('UPDATE selection_scores SET demand=100 WHERE asin=?').run(featured[14]);
    assert.equal(query().items[0].asin, featured[14]);
  });
  renameSync(market, market+'.offline');
  assert.throws(() => query(), {code:'US_MARKET_DATASET_NOT_FOUND'});
  renameSync(market+'.offline', market);
  assert.equal(query().items[0].asin, featured[14]);
});

test('准备索引后直接读取首屏，按默认预设与显式等效权重跨页，并能回退到现场排序', t => {
  const {scores} = fixture(t);
  const request = {weights:undefined,pageSize:20};
  const live = query(request);
  const rest = query({...request,page:2});
  query({destinationMarket:'GB'}); // evict the in-process order
  const info = prepareRecommendationIndex();
  assert.equal(info.count,live.pagination.total);
  const count = countRows(t);
  assert.deepEqual(query(request),live);
  assert.equal(count(),0);
  assert.deepEqual(query({...request,page:2}),rest);
  assert.equal(count(),rest.items.length);
  assert.deepEqual(query({...request,page:3}).items,[]);
  assert.equal(count(),0);
  const beyond = query({...request,pageSize:21});
  assert.equal(count(),21);
  assert.deepEqual(beyond.items,[...live.items,rest.items[0]]);
  query({weightPresetId:'tiktok_shop',weights:undefined});
  assert.ok(count() >= info.count);
  const explicit = query({weights:live.scoring.effectiveWeights,pageSize:5});
  assert.equal(count(),0);
  assert.equal(explicit.scoring.mode,'custom');
  assert.deepEqual(explicit.items,live.items.slice(0,5));
  const file = scores + '.us-amazon.rank';
  const valid = readFileSync(file);
  const corrupt = Buffer.from(valid);
  corrupt[corrupt.length-3] ^= 1;
  const changed = Buffer.from(valid);
  const title = changed.indexOf('Storage case');
  assert.ok(title > 0);
  changed[title] = 0x41; // valid JSON with different product details
  for (const bytes of [changed,corrupt,valid.subarray(0,12)]) {
    query({destinationMarket:'GB'});
    count();
    writeFileSync(file,bytes);
    assert.deepEqual(query(request),live);
    assert.ok(count() >= info.count);
  }
});

test('已落盘的顺序随换库、改分、规则范围变化而失效，旧评分版本不能读取', t => {
  const {market,scores} = fixture(t);
  const prepared = prepareRecommendationIndex();
  const count = countRows(t);
  const request = {weights:undefined};
  const first = query(request);
  assert.equal(count(),0);
  assert.equal(first.items[0].asin,featured[0]);
  assert.equal(query({...request,destinationMarket:'GB'}).items[0].asin,featured[1]);
  assert.ok(count() >= prepared.count);
  copyFileSync(market,market+'.next');
  edit(market+'.next',db=>db.prepare('UPDATE market_products SET purchase_signal=0 WHERE asin=?').run(others[0]));
  renameSync(market+'.next',market);
  assert.equal(query(request).pagination.total,prepared.count-1);
  assert.ok(count() >= prepared.count);
  prepareRecommendationIndex();
  updateSelectionScores({items:[{asin:featured[18], scores:factors(100,100)}]});
  assert.throws(()=>query({...request,scoreRevision:prepared.revision}),{code:'SELECTION_SCORE_REVISION_MISMATCH'});
  assert.equal(query(request).items[0].asin,featured[18]);
  prepareRecommendationIndex();
  edit(scores,db=>db.exec('PRAGMA journal_mode=WAL'));
  assert.equal(prepareRecommendationIndex(),null);
  count();
  assert.equal(query(request).items[0].asin,featured[18]);
  assert.ok(count() >= prepared.count);
});

test('首页投影按请求截断，保留分页、评分元数据和独立副本，不能绕过输入检查', t => {
  fixture(t);
  const base = {weights:undefined};
  const live = query(base);
  const weights = live.scoring.effectiveWeights;
  const custom = query({weights,pageSize:1,scoreRevision:live.scoreRevision});
  prepareRecommendationIndex();
  const count = countRows(t);
  const first = query(base);
  assert.deepEqual(first,live);
  first.items[0].scores.demand = -1;
  first.items[0].selectionRef.sourceAsin = 'INVALID';
  first.destinationScreening.rules.length = 0;
  first.pagination.total = 0;
  assert.deepEqual(query({weights,pageSize:1,scoreRevision:live.scoreRevision}),custom);
  assert.deepEqual(query(base),live);
  assert.equal(count(),0);
  for (const invalid of [{scoreRevision:-1},{scoreRevision:'1'},{pageSize:0},{pageSize:'5'},
    {pageSize:1.1},{pageSize:101},{weights:{...weights,margin:26}},{weightPresetId:'other'}]) {
    assert.throws(() => query({...base,...invalid}), error => error.status === 400);
  }
});

test('已验证首页不覆盖直接改价、未提交事务和同版本评分文件替换', t => {
  const {market,scores} = fixture(t);
  const base = {weights:undefined};
  prepareRecommendationIndex();
  const first = query(base);
  const count = countRows(t);
  edit(market, db => {
    db.exec('BEGIN IMMEDIATE');
    db.prepare('UPDATE market_products SET price_cents=900 WHERE asin=?').run(first.items[0].asin);
    assert.deepEqual(query(base),first);
    assert.ok(count() > 0);
    db.exec('COMMIT');
  });
  assert.equal(query(base).items[0].price,9);
  assert.ok(count() >= first.pagination.total);
  prepareRecommendationIndex();
  assert.equal(query(base).items[0].price,9);
  copyFileSync(scores,scores+'.new');
  edit(scores+'.new',db=>db.prepare('UPDATE selection_scores SET demand=100,content=100 WHERE asin=?').run(featured[16]));
  renameSync(scores+'.new',scores);
  const replaced = query(base);
  assert.equal(replaced.scoreRevision,first.scoreRevision);
  assert.equal(replaced.items[0].asin,featured[16]);
});
