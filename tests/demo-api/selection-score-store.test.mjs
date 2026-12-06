import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {SCORE_KEYS, SelectionScoreStore} from '../../server/demo-api/selection-score-store.mjs';

const firstAsin = 'B000000001';
const secondAsin = 'B000000002';

function fixture(t, productsHash = 'a'.repeat(64)) {
  const folder = mkdtempSync(join(tmpdir(), 'selection-scores-'));
  t.after(() => rmSync(folder, {recursive: true, force: true}));
  const sourcePath = join(folder, '美国母表 ? test.sqlite');
  const scorePath = join(folder, 'scores', 'selection-scores.sqlite');
  const db = new DatabaseSync(sourcePath);
  db.exec(`
    CREATE TABLE market_products (id INTEGER PRIMARY KEY, asin TEXT NOT NULL UNIQUE);
    INSERT INTO market_products VALUES (1, '${firstAsin}'), (2, '${secondAsin}');
    CREATE TABLE market_snapshot (version INTEGER PRIMARY KEY, row_count INTEGER NOT NULL, category_count INTEGER NOT NULL,
      products_sha256 TEXT NOT NULL, categories_sha256 TEXT NOT NULL);
  `);
  db.prepare('INSERT INTO market_snapshot VALUES (17, 2, 1, ?, ?)').run(productsHash, 'b'.repeat(64));
  db.close();
  return {sourcePath, scorePath};
}

function withStore(paths, run) {
  const store = new SelectionScoreStore(paths);
  try {
    return run(store);
  } finally {
    store.close();
  }
}

test('空评分库可读，导入后按 ASIN 逐行实存五项演示评分', t => {
  withStore(fixture(t), store => {
    assert.equal(store.snapshot.version, 17);
    assert.equal(store.getRevision(), 0);
    assert.equal(store.get(firstAsin), null);
    assert.deepEqual(store.seed(), {inserted: 2, total: 2, revision: 0});
    assert.deepEqual(SCORE_KEYS, ['demand', 'competition', 'margin', 'supply', 'content']);
    const rows = store.db.prepare(`SELECT asin, demand, competition, margin, supply, content, mode,
      revision, required_budget_cny FROM selection_scores ORDER BY asin`).all();
    assert.deepEqual(rows.map(row => row.asin), [firstAsin, secondAsin]);
    for (const row of rows) {
      const expected = Object.fromEntries(SCORE_KEYS.map(key => [key, row[key]]));
      for (const score of Object.values(expected)) assert.ok(Number.isInteger(score) && score >= 40 && score <= 85);
      const result = store.get(row.asin);
      assert.deepEqual(result.scores, expected);
      assert.equal(result.requiredBudgetCny, null);
      assert.equal(row.required_budget_cny, null);
      assert.equal(row.mode, 'simulation');
      assert.equal(row.revision, 0);
      assert.equal(result.scoreSource.mode, 'simulation');
      assert.equal(result.scoreSource.revision, 0);
      assert.ok(Number.isFinite(Date.parse(result.scoreSource.updatedAt)));
    }
  });
});

test('补齐缺少的评分采用稳定初值并保留人工改分和审计', t => {
  const paths = fixture(t);
  let initialSecond;
  let edited;
  withStore(paths, store => {
    store.seed();
    initialSecond = store.get(secondAsin).scores;
    const result = store.update([{asin: firstAsin, scores: {demand: 94.25}, requiredBudgetCny: 88.99}],
      {expectedRevision: 0, note: '人工演示校准'});
    assert.equal(result.revision, 1);
    [edited] = result.items;
    assert.equal(edited.scores.demand, 94.25);
    assert.equal(edited.requiredBudgetCny, 88.99);
    assert.equal(edited.scoreSource.mode, 'manual');
    assert.equal(edited.scoreSource.revision, 1);
    store.db.prepare('DELETE FROM selection_scores WHERE asin = ?').run(secondAsin);
  });
  withStore(paths, store => {
    assert.equal(store.getRevision(), 1);
    assert.deepEqual(store.seed(), {inserted: 1, total: 2, revision: 1});
    assert.deepEqual(store.seed(), {inserted: 0, total: 2, revision: 1});
    assert.deepEqual(store.get(firstAsin), edited);
    assert.deepEqual(store.get(secondAsin).scores, initialSecond);
    store.update([{asin: firstAsin, requiredBudgetCny: null}], {expectedRevision: 1});
    const audit = store.db.prepare(`SELECT revision, previous_json, next_json, updated_at, note
      FROM selection_score_audit WHERE asin = ? ORDER BY revision`).all(firstAsin);
    assert.deepEqual(audit.map(row => row.revision), [1, 2]);
    assert.equal(audit[0].note, '人工演示校准');
    assert.equal(JSON.parse(audit[0].previous_json).requiredBudgetCny, null);
    assert.deepEqual(JSON.parse(audit[0].next_json), edited);
    assert.equal(audit[0].updated_at, edited.scoreSource.updatedAt);
    assert.deepEqual(JSON.parse(audit[1].previous_json), edited);
    assert.equal(JSON.parse(audit[1].next_json).requiredBudgetCny, null);
    assert.deepEqual(store.get(firstAsin).scores, edited.scores);
    assert.deepEqual(store.get(firstAsin).scoreSource, edited.scoreSource);
  });
});

test('仅调整预算保留演示评分来源和行修订号，同时追加预算审计', t => {
  withStore(fixture(t), store => {
    store.seed();
    const before = store.get(firstAsin);
    const result = store.update([{asin: firstAsin, requiredBudgetCny: 78.25}],
      {expectedRevision: 0, note: '更新备货预算'});
    const expected = {...before, requiredBudgetCny: 78.25};
    assert.deepEqual(result, {revision: 1, items: [expected]});
    assert.deepEqual(store.get(firstAsin), expected);
    assert.equal(store.getRevision(), 1);
    const audit = store.db.prepare(`SELECT revision, previous_json, next_json, note
      FROM selection_score_audit WHERE asin = ?`).get(firstAsin);
    assert.equal(audit.revision, 1);
    assert.deepEqual(JSON.parse(audit.previous_json), before);
    assert.deepEqual(JSON.parse(audit.next_json), expected);
    assert.equal(audit.note, '更新备货预算');
  });
});

test('一批更新共用同一修订号，遇到失效 ASIN 时整批保留原值', t => {
  withStore(fixture(t), store => {
    store.seed();
    const original = store.get(firstAsin);
    assert.throws(() => store.update([
      {asin: firstAsin, scores: {demand: 100}},
      {asin: 'B000000099', scores: {supply: 0}},
    ]), {status: 404});
    assert.deepEqual(store.get(firstAsin), original);
    assert.equal(store.getRevision(), 0);
    assert.equal(store.db.prepare('SELECT count(*) AS total FROM selection_score_audit').get().total, 0);
    const batch = store.update([
      {asin: firstAsin, scores: {demand: 100}},
      {asin: secondAsin, scores: {supply: 0}},
    ]);
    assert.equal(batch.revision, 1);
    assert.deepEqual(batch.items.map(item => item.scoreSource.revision), [1, 1]);
    assert.equal(batch.items[0].scores.demand, 100);
    assert.equal(batch.items[1].scores.supply, 0);
  });
});

test('拒绝越界、超精度、不安全金额、非数值、未知字段、空更新及重复 ASIN', t => {
  withStore(fixture(t), store => {
    store.seed();
    const invalidItems = [
      ...[-0.01, 100.01, 2.345, Infinity, NaN, '80', null].map(demand => ({scores: {demand}})),
      {scores: {unknown: 50}}, {scores: {}}, {scores: null}, {unknown: 3},
      {requiredBudgetCny: -0.01}, {requiredBudgetCny: 2.345}, {requiredBudgetCny: '80'},
      {requiredBudgetCny: Infinity}, {requiredBudgetCny: 90_071_992_547_410}, {requiredBudgetCny: 1e100},
      {asin: 'b000000001'},
    ];
    for (const item of invalidItems) {
      assert.throws(() => store.update([{asin: firstAsin, ...item}]), {status: 400, code: 'INVALID_INPUT'});
    }
    const valid = {asin: firstAsin, scores: {demand: 50}};
    for (const items of [[], [valid, valid], Array(101).fill(valid)]) {
      assert.throws(() => store.update(items), {status: 400});
    }
    for (const options of [{extra: true}, {expectedRevision: -1}, {expectedRevision: '0'}, {note: null}, {note: '分'.repeat(301)}]) {
      assert.throws(() => store.update([valid], options), {status: 400});
    }
    assert.equal(store.getRevision(), 0);
  });
});

test('同库另一连接已提交的修订会阻止过期写入', t => {
  const paths = fixture(t);
  withStore(paths, one => {
    one.seed();
    withStore(paths, two => {
      const expectedRevision = two.getRevision();
      one.update([{asin: firstAsin, scores: {demand: 80}}], {expectedRevision});
      assert.throws(() => two.update([{asin: firstAsin, scores: {demand: 90}}], {expectedRevision}), {status: 409});
      assert.equal(two.get(firstAsin).scores.demand, 80);
    });
  });
});

test('全量评分齐备后，其他连接持有写锁时仍能读取播种摘要', t => {
  const paths = fixture(t);
  withStore(paths, one => {
    one.seed();
    withStore(paths, two => {
      two.db.exec('PRAGMA busy_timeout = 0');
      one.db.exec('BEGIN IMMEDIATE');
      try {
        assert.deepEqual(two.seed(), {inserted: 0, total: 2, revision: 0});
      } finally {
        one.db.exec('ROLLBACK');
      }
    });
  });
});

test('美国母库的只读附加阻止写入，播种与改分保持文件字节相同', t => {
  const paths = fixture(t);
  const before = readFileSync(paths.sourcePath);
  assert.throws(() => new SelectionScoreStore({...paths, scorePath: paths.sourcePath}), {status: 409});
  withStore(paths, store => {
    assert.throws(() => store.db.exec(`DELETE FROM market_source.market_products`), /readonly/);
    store.seed();
    store.update([{asin: firstAsin, scores: {content: 100}}]);
  });
  assert.deepEqual(readFileSync(paths.sourcePath), before);
});

test('缺母库报未找到，评分库拒绝不同原件哈希和未知的评分库版本', t => {
  const paths = fixture(t);
  assert.throws(() => new SelectionScoreStore({...paths, sourcePath: paths.sourcePath + '.missing'}),
    {status: 404, code: 'US_MARKET_DATASET_NOT_FOUND'});
  const other = fixture(t, 'c'.repeat(64));
  const key = withStore(paths, store => {
    store.seed();
    return store.datasetKey;
  });
  assert.notEqual(withStore(other, store => store.datasetKey), key);
  assert.throws(() => new SelectionScoreStore({...paths, sourcePath: other.sourcePath}), {status: 409});
  assert.equal(withStore(paths, store => store.db.prepare('SELECT count(*) AS total FROM selection_scores').get().total), 2);
  const db = new DatabaseSync(paths.scorePath);
  db.exec('PRAGMA user_version = 99');
  db.close();
  assert.throws(() => new SelectionScoreStore(paths), {status: 503});
});

test('命令行按环境变量路径写评分库，输出中文数量摘要', t => {
  const paths = fixture(t);
  const output = execFileSync(process.execPath, [fileURLToPath(new URL('../../scripts/seed-selection-scores.mjs', import.meta.url))], {
    env: {...process.env, US_MARKET_DB_PATH: paths.sourcePath, SELECTION_SCORES_DB_PATH: paths.scorePath},
    encoding: 'utf8',
  });
  assert.match(output, /演示评分.*新增 2 条.*共 2 条/);
  assert.deepEqual(withStore(paths, store => store.seed()), {inserted: 0, total: 2, revision: 0});
});
