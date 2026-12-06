import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';

export const defaultVersion = 'demo-sg-shirt-v1';
export const scaleVersion = 'demo-sg-shirt-scale-v1';
export const mainProduct = 'FC-SG-TEE-001';
export const dbPath = process.env.DEMO_DB_PATH || fileURLToPath(new URL('../../.demo-data/catalog.sqlite', import.meta.url));

export const preset = {
  id: 'balanced',
  label: '均衡',
  weights: {demand: 30, competition: 20, margin: 20, supply: 20, content: 10},
  editableFactors: ['competition', 'margin', 'content'],
};

export function openDb(readOnly = true) {
  return new DatabaseSync(dbPath, {readOnly, timeout: 5000});
}

export const normalize = (value) => value.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]+/gu, '');

export function getDataset(db, version) {
  const row = db.prepare('SELECT payload FROM datasets WHERE version = ?').get(version);
  return row && JSON.parse(row.payload);
}

export function getProduct(db, version, productId) {
  const row = db.prepare('SELECT payload FROM products WHERE version = ? AND id = ?').get(version, productId);
  return row && JSON.parse(row.payload);
}

export function getProducts(db, version, market, platform, category, query) {
  return db.prepare(`
    SELECT payload FROM products
    WHERE version = ? AND market = ? AND platform = ?
      AND (? IS NULL OR category = ?) AND instr(search, ?) > 0
    ORDER BY id
  `).all(version, market, platform, category, category, normalize(query))
    .map(({payload}) => JSON.parse(payload));
}
