import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {test} from 'node:test';

test('demo setup installs both catalog versions without replacing local databases', t => {
  const root = mkdtempSync(join(tmpdir(), 'flow-catalog-'));
  t.after(() => rmSync(root, {recursive:true, force:true}));
  for (const dir of ['scripts','data','.demo-data']) mkdirSync(join(root, dir));
  for (const path of ['scripts/setup-demo-data.py','data/catalog.sqlite']) {
    copyFileSync(new URL('../../' + path, import.meta.url), join(root, path));
  }
  const working = join(root,'.demo-data');
  const markets = ['selection-scores.sqlite','us-market-complete-36285.sqlite','simulated-market-complete-36285.sqlite'];
  for (const file of markets) writeFileSync(join(working,file),'existing');
  const setup = () => execFileSync('python3',['scripts/setup-demo-data.py'],{cwd:root});
  setup();
  const catalog = join(working,'catalog.sqlite');
  assert.deepEqual(readFileSync(catalog),readFileSync(join(root,'data/catalog.sqlite')));
  const db = new DatabaseSync(catalog);
  try {
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
    const rows = db.prepare('SELECT version, count(*) AS n FROM products GROUP BY version ORDER BY n').all();
    assert.deepEqual(rows.map(r=>[r.version,r.n]),[['demo-sg-shirt-v1',300],['demo-sg-shirt-scale-v1',3000]]);
    db.exec('PRAGMA user_version=42');
  } finally {
    db.close();
  }
  const edited = readFileSync(catalog);
  setup();
  assert.deepEqual(readFileSync(catalog),edited);
  for (const file of markets) assert.equal(readFileSync(join(working,file),'utf8'),'existing');
});
