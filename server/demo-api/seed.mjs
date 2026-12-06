import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync} from 'node:fs';
import {dirname} from 'node:path';
import {dbPath, defaultVersion, mainProduct, normalize, openDb, scaleVersion} from './db.mjs';

const fixtures = new URL('../../tests/fixtures/demo-api/', import.meta.url);
const readFixture = (name) => JSON.parse(readFileSync(new URL(name, fixtures), 'utf8'));
const study = readFixture('sg-shirt.json');
const publicCatalog = readFixture('dummyjson-shirts.json');
const size = Number(process.argv[2] ?? 300);
assert.ok([300, 3000].includes(size), '目录规模须为 300 或 3000');
const version = size === 3000 ? scaleVersion : defaultVersion;

const sources = study.sources.map((source) => ({
  ...source, kind: 'demo', reference: `seed:${version}/${source.id}`, observedAt: study.asOf,
}));
const products = [...study.products];
for (const [index, sample] of publicCatalog.products.entries()) {
  const evidenceId = 'src-dummyjson-' + sample.id;
  sources.push({
    id: evidenceId, kind: 'demo', label: `DummyJSON 公开模拟商品 #${sample.id}`,
    reference: `DummyJSON products.json #${sample.id}`,
    url: `https://github.com/Ovi/DummyJSON/blob/${publicCatalog.commit}/database/products.json`,
    basis: '保留上游身份、评分及原始样例评论。商品经营数据与交易条件待核。',
  });
  products.push({
    productId: `FC-SG-TEE-00${index + 5}`, title: sample.title,
    categoryId: sample.id === 84 ? 'mens-tees' : 'mens-shirts',
    aliases: `${sample.sku} ${sample.id === 84 ? '印花男士 T 恤' : '男士短袖衬衫'}`,
    publicSample: {...sample, evidenceId},
  });
}

// 固定种子只扩充目录覆盖，缺少业务证据的目录行保持待核。
let randomState = 20261202;
function pick(values) {
  randomState = (Math.imul(1664525, randomState) + 1013904223) >>> 0;
  return values[Math.floor(randomState / 2 ** 32 * values.length)];
}
for (let i = products.length + 1; i <= size; i++) {
  const category = pick(study.categories);
  const color = pick(['米白', '藏青', '雾灰', '墨绿', '浅蓝', '黑色']);
  const fit = pick(['基础款', '直筒', '宽版', '轻量', '休闲']);
  products.push({
    productId: 'FC-SG-CAT-' + String(i).padStart(4, '0'),
    title: `${color}${fit}${category.label} ${i}`, categoryId: category.id,
  });
}

const ids = new Set(products.map(({productId}) => productId));
const categoryIds = new Set(study.categories.map(({id}) => id));
const sourceIds = new Set(sources.map(({id}) => id));
assert.equal(ids.size, size, '商品 ID 重复');
assert.equal(sourceIds.size, sources.length, '来源 ID 重复');
assert.ok(ids.has(mainProduct), '缺主商品');
assert.ok(study.categories.every(({id, label}) => id && label), '缺类目字段');
for (const product of products) {
  assert.ok(product.productId && product.title && categoryIds.has(product.categoryId), '商品基础字段无效');
  if (product.publicSample) assert.ok(sourceIds.has(product.publicSample.evidenceId), '缺公开样例来源');
  if (product.cost) {
    const {tiers, supplier, retailSgd, domestic, linehaul, customs} = product.cost;
    assert.ok(supplier && tiers.length && tiers.every(([quantity, amount], i) =>
      Number.isSafeInteger(quantity) && quantity > (tiers[i - 1]?.[0] ?? 0) &&
      Number.isSafeInteger(amount) && amount >= 0), '供应价档无效');
    assert.ok([retailSgd, domestic, linehaul, customs].every((value) => Number.isSafeInteger(value) && value >= 0), '费用金额无效');
  }
}
for (const row of [study.monitoring.activity, ...study.monitoring.metrics, ...Object.values(study.monitoring.listings)]) {
  assert.ok((!row.productId || ids.has(row.productId)) && row.evidenceIds.every((id) => sourceIds.has(id)), '监控商品或来源未关联');
}

const payload = {asOf: study.asOf, categories: study.categories, sources, monitoring: study.monitoring};
const digest = createHash('sha256').update(JSON.stringify({payload, products})).digest('hex');
mkdirSync(dirname(dbPath), {recursive: true});
const db = openDb(false);
try {
  db.exec(`
    CREATE TABLE IF NOT EXISTS datasets (
      version TEXT PRIMARY KEY, digest TEXT NOT NULL, payload TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS products (
      version TEXT NOT NULL REFERENCES datasets(version), id TEXT NOT NULL,
      market TEXT NOT NULL, platform TEXT NOT NULL, category TEXT NOT NULL,
      search TEXT NOT NULL, payload TEXT NOT NULL,
      PRIMARY KEY (version, id)
    );
    CREATE INDEX IF NOT EXISTS catalog_scope ON products(version, market, platform, category, id);
    BEGIN IMMEDIATE;
  `);
  try {
    const existing = db.prepare('SELECT digest FROM datasets WHERE version = ?').get(version);
    if (existing) {
      assert.equal(existing.digest, digest, '同名数据版本内容已变化，请使用新版本');
    } else {
      db.prepare('INSERT INTO datasets VALUES (?, ?, ?)').run(version, digest, JSON.stringify(payload));
      const add = db.prepare('INSERT INTO products VALUES (?, ?, ?, ?, ?, ?, ?)');
      for (const product of products) {
        const search = [product.productId, product.title, product.aliases ?? ''].map(normalize).join('|');
        add.run(version, product.productId, 'SG', 'amazon', product.categoryId, search, JSON.stringify(product));
      }
    }
    db.exec('COMMIT');
    console.log(`${version} · ${size} 条 · ${existing ? '已核对原版本' : '已导入'}`);
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
} finally {
  db.close();
}
