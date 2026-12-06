import {execFileSync} from 'node:child_process';
import {mkdtempSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';
import {searchUsMarket} from '../../server/demo-api/us-market.mjs';
import {searchSimulatedMarket} from '../../server/demo-api/simulated-market.mjs';

export function setupResearchMarket() {
  const dir = mkdtempSync(join(tmpdir(), 'research-market-'));
  const products = join(dir, 'products.csv'), categories = join(dir, 'categories.csv');
  const sourcePath = join(dir, 'market.sqlite'), simulationPath = join(dir, 'simulation.sqlite');
  const rows = Array.from({length: 105}, (_, i) => [`B${String(i + 1).padStart(9, '0')}`, `Men Boxer Briefs ${i + 1}`, 110]);
  rows.push(['B000000106', 'iPhone 14 Case', 1], ['B000000107', 'Sample Charcoal Wood', 1], ['B000000108', 'Sample Ceramic Cup', 1]);
  writeFileSync(categories, "id,category_name\n110,Men's Clothing\n1,Accessories\n");
  writeFileSync(products, 'asin,title,stars,reviews,price,category_id,boughtInLastMonth\n' + rows.map(([asin,title,category], i) => `${asin},${title},4.5,${i+1},${i+10},${category},100`).join('\n'));
  execFileSync('python3', [fileURLToPath(new URL('../../scripts/seed-us-market.py', import.meta.url)), '--products', products, '--categories', categories, '--output', sourcePath], {stdio: 'pipe'});
  const db = new DatabaseSync(sourcePath, {readOnly: true});
  const s = db.prepare('SELECT * FROM market_snapshot').get(); db.close();
  const sim = new DatabaseSync(simulationPath);
  sim.exec('CREATE TABLE market_assignments (product_id INTEGER PRIMARY KEY, source_asin TEXT UNIQUE, market TEXT, platform TEXT); CREATE TABLE simulation_snapshot (id INTEGER PRIMARY KEY, metadata_json TEXT NOT NULL);');
  rows.forEach(([asin], i) => sim.prepare('INSERT INTO market_assignments VALUES (?,?,?,?)').run(i+1, asin, i === 105 ? 'JP' : 'US', 'amazon'));
  sim.prepare('INSERT INTO simulation_snapshot VALUES (1,?)').run(JSON.stringify({version:'SIM-RESEARCH-v1',seed:'fixed',generatedAt:'2026-12-05T00:00:00Z',source:{version:s.version,rowCount:rows.length,categoryCount:2,productsSha256:s.products_sha256,categoriesSha256:s.categories_sha256,month:'2023-09',market:'US',platform:'amazon'},markets:[{market:'US',platform:'amazon',rowCount:107,categoryCount:2},{market:'JP',platform:'amazon',rowCount:1,categoryCount:1},{market:'US',platform:'tiktok_shop',rowCount:0,categoryCount:0},{market:'JP',platform:'tiktok_shop',rowCount:0,categoryCount:0}]})); sim.close();
  const previous = [process.env.US_MARKET_DB_PATH, process.env.SIMULATED_MARKET_DB_PATH];
  process.env.US_MARKET_DB_PATH = sourcePath; process.env.SIMULATED_MARKET_DB_PATH = simulationPath;
  return {dir, sourcePath, simulationPath, cleanup() { [process.env.US_MARKET_DB_PATH,process.env.SIMULATED_MARKET_DB_PATH] = previous; for (const key of ['US_MARKET_DB_PATH','SIMULATED_MARKET_DB_PATH']) if (process.env[key] === 'undefined') delete process.env[key]; rmSync(dir,{recursive:true,force:true}); }};
}
export function contextInput(productType = '男士平角内裤', overrides = {}) {
  const market = productType === '手机壳' ? searchSimulatedMarket({query:'手机壳',market:'JP',platform:'amazon'}) : searchUsMarket({query:'男士平角内裤'});
  return {query:productType,productType,selectionRef:market.products[0].selectionRef,purchaseQuantity:120,modes:{community:'simulation',sourcing:'simulation'},...overrides};
}
