import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';

const script = fileURLToPath(new URL('../../scripts/seed-simulated-market.py', import.meta.url));
const pairs = ['US/amazon', 'US/tiktok_shop', 'JP/amazon', 'JP/tiktok_shop'];
const fixtures = [
  [11, 'B000000014', 110], [4, 'B000000003', 110], [6, 'B000000006', 110],
  [2, 'B000000012', 110], [1, 'B000000001', 110],
  [3, 'B000000002', 170], [5, 'B000000004', 170], [7, 'B000000005', 170],
  [8, 'B000000007', 170], [9, 'B000000008', 170], [10, 'B000000009', 170],
  [12, 'B000000010', 170], [13, 'B000000011', 170], [14, 'B000000013', 199],
];

function withFolder(t) {
  const folder = mkdtempSync(join(tmpdir(), 'flowcommerce-simulated-seed-'));
  t.after(() => rmSync(folder, {recursive: true, force: true}));
  return folder;
}

function sourceDatabase(path, {wrongCount = false, reverse = false} = {}) {
  const db = new DatabaseSync(path);
  try {
    db.exec(`
      CREATE TABLE market_products (id INTEGER PRIMARY KEY, asin TEXT UNIQUE NOT NULL,
        title TEXT NOT NULL, category_id INTEGER NOT NULL, price_cents INTEGER,
        stars REAL, reviews INTEGER, purchase_signal INTEGER);
      CREATE TABLE market_categories (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
      CREATE TABLE market_snapshot (version INTEGER PRIMARY KEY, row_count INTEGER NOT NULL,
        category_count INTEGER NOT NULL, products_sha256 TEXT NOT NULL, categories_sha256 TEXT NOT NULL);
      INSERT INTO market_categories VALUES (110, '服装'), (170, '厨房'), (199, '户外');
    `);
    const insert = db.prepare('INSERT INTO market_products VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    for (const [id, asin, category] of reverse ? fixtures.toReversed() : fixtures) {
      insert.run(id, asin, '仿真导入测试商品 ' + asin, category, id === 1 ? null : id * 100,
        id === 1 ? null : 4.5, id === 1 ? 0 : 10, id === 1 ? null : 50);
    }
    db.prepare('INSERT INTO market_snapshot VALUES (?, ?, ?, ?, ?)').run(
      17, wrongCount ? 15 : 14, 3, 'a'.repeat(64), 'b'.repeat(64));
  } finally { db.close(); }
}

function run(source, output) {
  return spawnSync('python3', [script, '--source', source, '--output', output], {encoding: 'utf8'});
}

function generate(source, output) {
  const result = run(source, output);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.ok(existsSync(output), '成功后应存在分配库');
  const db = new DatabaseSync(output, {readOnly: true});
  try {
    return {
      rows: db.prepare('SELECT * FROM market_assignments ORDER BY product_id').all().map(row => ({...row})),
      metadata: JSON.parse(db.prepare('SELECT metadata_json FROM simulation_snapshot WHERE id = 1').get().metadata_json),
      tables: db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all().map(row => row.name),
    };
  } finally { db.close(); }
}

test('分配覆盖全部源商品且每条只归属一个国家平台，不复制商品与倒排表', t => {
  const folder = withFolder(t);
  const source = join(folder, 'source.sqlite');
  sourceDatabase(source);
  const {rows, metadata, tables} = generate(source, join(folder, 'derived.sqlite'));
  assert.equal(rows.length, 14);
  assert.equal(new Set(rows.map(row => row.product_id)).size, 14);
  assert.equal(new Set(rows.map(row => row.source_asin)).size, 14);
  assert.deepEqual(rows.map(row => [row.product_id, row.source_asin]),
    fixtures.map(([id, asin]) => [id, asin]).sort((a, b) => a[0] - b[0]));
  for (const row of rows) assert.ok(pairs.includes(`${row.market}/${row.platform}`));
  assert.deepEqual(tables, ['market_assignments', 'simulation_snapshot']);
  assert.equal(metadata.source.rowCount, 14);
  assert.equal(metadata.source.categoryCount, 3);
  assert.equal(metadata.source.productsSha256, 'a'.repeat(64));
  assert.equal(metadata.source.categoriesSha256, 'b'.repeat(64));
  assert.equal(metadata.source.month, '2023-09');
  assert.equal(metadata.source.market, 'US');
  assert.equal(metadata.source.platform, 'amazon');
  assert.equal(metadata.source.version, 17);
  assert.equal(metadata.version, 'SIM-MARKET-2026-12-04-v1');
  assert.equal(metadata.seed, 'crossborder-demo-v1');
  assert.ok(Number.isFinite(Date.parse(metadata.generatedAt)));
  assert.equal(metadata.markets.reduce((sum, market) => sum + market.rowCount, 0), 14);
  assert.deepEqual(metadata.markets.map(m => `${m.market}/${m.platform}`).sort(), pairs.toSorted());
  for (const market of metadata.markets) {
    const selected = rows.filter(row => row.market === market.market && row.platform === market.platform);
    assert.equal(market.rowCount, selected.length);
    assert.equal(market.categoryCount, new Set(selected.map(row => fixtures.find(p => p[0] === row.product_id)[2])).size);
  }
});

test('每类目四份人数差不超过一，固定种子重建不受数据库插入顺序影响', t => {
  const folder = withFolder(t);
  const source = join(folder, 'source.sqlite');
  const reverseSource = join(folder, 'reverse.sqlite');
  sourceDatabase(source);
  sourceDatabase(reverseSource, {reverse: true});
  const first = generate(source, join(folder, 'first.sqlite'));
  const second = generate(source, join(folder, 'second.sqlite'));
  const reversed = generate(reverseSource, join(folder, 'reversed.sqlite'));
  assert.deepEqual(first.rows, second.rows);
  assert.deepEqual(first.rows, reversed.rows);
  for (const category of [110, 170, 199]) {
    const ids = new Set(fixtures.filter(row => row[2] === category).map(row => row[0]));
    const counts = pairs.map(pair => first.rows.filter(row => ids.has(row.product_id) && `${row.market}/${row.platform}` === pair).length);
    assert.ok(Math.max(...counts) - Math.min(...counts) <= 1, JSON.stringify({category, counts}));
    if (category === 170) assert.deepEqual(counts, [2, 2, 2, 2]);
  }
});

test('生成不改动源库，拒绝覆盖已有输出、源库及指向源库的链接', t => {
  const folder = withFolder(t);
  const source = join(folder, 'source.sqlite');
  const output = join(folder, 'derived.sqlite');
  sourceDatabase(source);
  const before = readFileSync(source);
  generate(source, output);
  const generated = readFileSync(output);
  assert.deepEqual(readFileSync(source), before);
  assert.notEqual(run(source, output).status, 0);
  assert.deepEqual(readFileSync(output), generated);
  assert.notEqual(run(source, source).status, 0);
  assert.deepEqual(readFileSync(source), before);
  const alias = join(folder, 'source-link.sqlite');
  symlinkSync(source, alias);
  assert.notEqual(run(source, alias).status, 0);
  assert.deepEqual(readFileSync(source), before);
  const sentinel = join(folder, 'existing.sqlite');
  writeFileSync(sentinel, '原有文件不得覆盖');
  assert.notEqual(run(source, sentinel).status, 0);
  assert.equal(readFileSync(sentinel, 'utf8'), '原有文件不得覆盖');
});

test('源库缺失或快照计数不符时不发布不完整分配库', t => {
  const folder = withFolder(t);
  const source = join(folder, 'source.sqlite');
  sourceDatabase(source, {wrongCount: true});
  const output = join(folder, 'derived.sqlite');
  const mismatch = run(source, output);
  assert.notEqual(mismatch.status, 0);
  assert.match(mismatch.stderr, /快照|记录数/);
  assert.equal(existsSync(output), false);
  const missing = join(folder, 'missing.sqlite');
  const result = run(missing, output);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /源|不存在/);
  assert.equal(existsSync(missing), false);
  assert.equal(existsSync(output), false);
});
