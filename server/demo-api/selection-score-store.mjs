import {createHash} from 'node:crypto';
import {accessSync, constants, existsSync, mkdirSync, statSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {marketSourcePath} from './market-product.mjs';
import {check, record, RequestError} from './shared.mjs';

export const SCORE_KEYS = Object.freeze(['demand', 'competition', 'margin', 'supply', 'content']);

const defaultScorePath = fileURLToPath(new URL('../../.demo-data/selection-scores.sqlite', import.meta.url));
const schemaVersion = 1;
const schema = {
  selection_score_meta: `CREATE TABLE selection_score_meta (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    dataset_key TEXT NOT NULL,
    revision INTEGER NOT NULL CHECK (revision >= 0),
    seeded INTEGER NOT NULL CHECK (seeded IN (0, 1))
  ) STRICT`,
  selection_scores: `CREATE TABLE selection_scores (
    asin TEXT PRIMARY KEY,
    ${SCORE_KEYS.map(key => `${key} REAL NOT NULL CHECK (${key} BETWEEN 0 AND 100)`).join(',\n    ')},
    mode TEXT NOT NULL CHECK (mode IN ('simulation', 'manual')),
    revision INTEGER NOT NULL CHECK (revision >= 0),
    updated_at TEXT NOT NULL,
    required_budget_cny REAL CHECK (required_budget_cny >= 0)
  ) STRICT, WITHOUT ROWID`,
  selection_score_audit: `CREATE TABLE selection_score_audit (
    revision INTEGER NOT NULL CHECK (revision > 0),
    asin TEXT NOT NULL,
    previous_json TEXT NOT NULL,
    next_json TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    note TEXT NOT NULL,
    PRIMARY KEY (revision, asin)
  ) STRICT, WITHOUT ROWID`,
  selection_score_delete: `CREATE TRIGGER selection_score_delete AFTER DELETE ON selection_scores
    BEGIN
      UPDATE selection_score_meta SET seeded = 0 WHERE id = 1;
    END`,
};

const isRevision = value => Number.isSafeInteger(value) && value >= 0;
const isAsin = value => typeof value === 'string' && /^[A-Z0-9]{10}$/.test(value);
const isHash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
function isDecimal(value) {
  if (!Number.isFinite(value) || value < 0) return false;
  const hundredths = Math.round(value * 100);
  return Number.isSafeInteger(hundredths) && hundredths / 100 === value;
}

function invalidStore() {
  return new RequestError(503, 'SELECTION_SCORE_STORE_INVALID', '评分库结构或元数据不符合当前版本。');
}

function invalidSource() {
  return new RequestError(503, 'US_MARKET_DATASET_INVALID', '美国站历史母表或原件元数据不完整。');
}

function sourceSnapshot(db, sourcePath) {
  try {
    const uri = pathToFileURL(sourcePath);
    uri.searchParams.set('mode', 'ro');
    db.prepare('ATTACH DATABASE ? AS market_source').run(uri.href);
    const snapshots = db.prepare('SELECT * FROM market_source.market_snapshot LIMIT 2').all();
    const [snapshot] = snapshots;
    if (snapshots.length !== 1 || !isRevision(snapshot.version) || snapshot.version === 0 ||
        !isRevision(snapshot.row_count) || !isRevision(snapshot.category_count) ||
        !isHash(snapshot.products_sha256) || !isHash(snapshot.categories_sha256)) throw invalidSource();
    db.prepare('SELECT asin FROM market_source.market_products LIMIT 0');
    return snapshot;
  } catch {
    throw invalidSource();
  }
}

function publicScore(row) {
  if (!row) return null;
  return {
    asin: row.asin,
    scores: Object.fromEntries(SCORE_KEYS.map(key => [key, row[key]])),
    scoreSource: {mode: row.mode, revision: row.revision, updatedAt: row.updated_at},
    requiredBudgetCny: row.required_budget_cny,
  };
}

function validateUpdate(items, options) {
  check(Array.isArray(items) && items.length > 0 && items.length <= 100, '每次须提交 1 至 100 条评分修改。');
  check(record(options) && Object.keys(options).every(key => ['expectedRevision', 'note'].includes(key)),
    '评分修改包含未支持的参数。');
  const {expectedRevision, note = ''} = options;
  check(expectedRevision === undefined || isRevision(expectedRevision), '评分修订号须为非负安全整数。');
  check(typeof note === 'string' && [...note].length <= 300, '评分修改说明须为最多 300 字的文本。');

  const asins = new Set();
  for (const item of items) {
    check(record(item) && Object.keys(item).every(key => ['asin', 'scores', 'requiredBudgetCny'].includes(key)),
      '评分修改包含未支持的商品字段。');
    check(isAsin(item.asin) && !asins.has(item.asin), '评分修改须使用不重复的十位大写 ASIN。');
    asins.add(item.asin);
    const hasBudget = Object.hasOwn(item, 'requiredBudgetCny');
    const scores = Object.hasOwn(item, 'scores') ? item.scores : {};
    check(record(scores) && Object.entries(scores).every(([key, value]) =>
      SCORE_KEYS.includes(key) && isDecimal(value) && value <= 100), '各维度评分须为 0 至 100 内最多两位小数的数字。');
    check(Object.keys(scores).length > 0 || hasBudget, '每条修改至少须提交一项评分或所需预算。');
    check(!hasBudget || item.requiredBudgetCny === null || isDecimal(item.requiredBudgetCny),
      '所需预算须为计算范围内的非负金额，最多两位小数，或用 null 表示未知。');
  }
}

function fileStamp(file, stats) {
  if (!stats?.isFile()) return null;
  return [file, stats.dev, stats.ino, stats.size, stats.mtimeNs, stats.ctimeNs].join('|');
}

// A prepared first page can be read without reopening SQLite only while
// both database files are unchanged and no transaction sidecar is present.
// WAL stores never generate an index. If the state is uncertain use SQLite.
export function preparedFiles() {
  const source = resolve(marketSourcePath('historical'));
  const scores = resolve(process.env.SELECTION_SCORES_DB_PATH || defaultScorePath);
  const files = [];
  for (const path of [source,scores]) {
    const stamp = fileStamp(path,statSync(path,{throwIfNoEntry:false,bigint:true}));
    if (!stamp || existsSync(path+'-wal') || existsSync(path+'-journal') || existsSync(path+'-shm')) return;
    accessSync(path,constants.R_OK);
    files.push(stamp);
  }
  return {path:scores+'.us-amazon.rank',files};
}

export class SelectionScoreStore {
  #openedFiles;

  constructor({
    sourcePath = marketSourcePath('historical'),
    scorePath = process.env.SELECTION_SCORES_DB_PATH || defaultScorePath,
  } = {}) {
    sourcePath = resolve(sourcePath);
    scorePath = resolve(scorePath);
    const source = statSync(sourcePath, {throwIfNoEntry: false, bigint: true});
    if (!source?.isFile()) {
      throw new RequestError(404, 'US_MARKET_DATASET_NOT_FOUND', '本机未准备美国站历史母表，请先运行 npm run demo:seed:us。');
    }
    const destination = statSync(scorePath, {throwIfNoEntry: false, bigint: true});
    if (destination?.dev === source.dev && destination.ino === source.ino) {
      throw new RequestError(409, 'SELECTION_SCORE_SOURCE_PATH_CONFLICT', '评分库与美国站历史母表须使用不同文件。');
    }

    this.rankingIndexPath = scorePath + '.us-amazon.rank';
    this.#openedFiles = [[sourcePath, fileStamp(sourcePath, source)], [scorePath, fileStamp(scorePath, destination)]];
    mkdirSync(dirname(scorePath), {recursive: true});
    this.db = new DatabaseSync(scorePath);
    try {
      this.db.exec('PRAGMA busy_timeout = 30000');
      this.snapshot = sourceSnapshot(this.db, sourcePath);
      const {version, products_sha256, categories_sha256} = this.snapshot;
      this.datasetKey = `kaggle-v${version}:${products_sha256}:${categories_sha256}`;
      this.#openSchema();
    } catch (error) {
      this.close();
      if (error instanceof RequestError) throw error;
      throw invalidStore();
    }
  }

  #transaction(run) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = run();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // SQLite 遇到部分磁盘错误时会自行回滚，保留触发失败的原始错误。
      }
      throw error;
    }
  }

  #openSchema() {
    const version = this.db.prepare('PRAGMA main.user_version');
    const definitions = this.db.prepare("SELECT name, sql FROM main.sqlite_schema WHERE name NOT GLOB 'sqlite_*'");
    if (version.get().user_version === 0) {
      this.#transaction(() => {
        if (version.get().user_version !== 0) return;
        if (definitions.get()) throw invalidStore();
        for (const sql of Object.values(schema)) this.db.exec(sql);
        this.db.prepare('INSERT INTO selection_score_meta (id, dataset_key, revision, seeded) VALUES (1, ?, 0, 0)').run(this.datasetKey);
        this.db.exec(`PRAGMA main.user_version = ${schemaVersion}`);
      });
    }
    const objects = definitions.all();
    if (version.get().user_version !== schemaVersion || objects.length !== Object.keys(schema).length ||
        objects.some(({name, sql}) => schema[name] !== sql)) throw invalidStore();
    const meta = this.db.prepare('SELECT dataset_key, revision, seeded FROM selection_score_meta WHERE id = 1').get();
    if (!meta || !isRevision(meta.revision) || ![0, 1].includes(meta.seeded) || typeof meta.dataset_key !== 'string' ||
        !/^kaggle-v[1-9]\d*:[a-f0-9]{64}:[a-f0-9]{64}$/.test(meta.dataset_key)) throw invalidStore();
    if (meta.dataset_key !== this.datasetKey) {
      throw new RequestError(409, 'SELECTION_SCORE_SOURCE_MISMATCH', '评分库绑定的母表版本或原件哈希与当前数据不一致。');
    }
  }

  close() {
    this.db.close();
  }

  // Compare with the identity BEFORE opening, after both databases have been
  // pinned by reads in BEGIN. A newly opened connection's PRAGMA data_version
  // is not comparable to the previous connection. WAL writes may not update
  // the main file, so use the ordinary uncached query in that mode.
  rankingFiles() {
    if (['main','market_source'].some(schema =>
      this.db.prepare('PRAGMA ' + schema + '.journal_mode').get().journal_mode === 'wal')) return null;
    for (const [file, stamp] of this.#openedFiles) {
      if (!stamp || stamp !== fileStamp(file, statSync(file, {bigint:true, throwIfNoEntry:false}))) return null;
    }
    return this.#openedFiles.map(([,stamp]) => stamp);
  }

  getRevision() {
    return this.db.prepare('SELECT revision FROM selection_score_meta WHERE id = 1').get().revision;
  }

  get(asin) {
    check(isAsin(asin), '评分查询须使用十位大写 ASIN。');
    return publicScore(this.db.prepare('SELECT * FROM selection_scores WHERE asin = ?').get(asin));
  }

  seed() {
    const metadata = this.db.prepare('SELECT revision, seeded FROM selection_score_meta WHERE id = 1');
    const done = meta => ({inserted: 0, total: this.snapshot.row_count, revision: meta.revision});
    const current = metadata.get();
    if (current.seeded) return done(current);

    return this.#transaction(() => {
      const meta = metadata.get();
      if (meta.seeded) return done(meta);
      const missing = this.db.prepare(`SELECT p.asin FROM market_source.market_products AS p
        LEFT JOIN selection_scores AS s ON s.asin = p.asin
        WHERE p.asin > ? AND s.asin IS NULL ORDER BY p.asin LIMIT 5000`);
      const insert = this.db.prepare(`INSERT INTO selection_scores
        (asin, ${SCORE_KEYS.join(', ')}, mode, revision, updated_at, required_budget_cny)
        VALUES (?, ?, ?, ?, ?, ?, 'simulation', 0, ?, NULL)`);
      const updatedAt = new Date().toISOString();
      let inserted = 0;
      let lastAsin = '';
      for (let rows = missing.all(lastAsin); rows.length; rows = missing.all(lastAsin)) {
        for (const {asin} of rows) {
          const digest = createHash('sha256').update(asin).digest();
          const scores = SCORE_KEYS.map((_, index) => 40 + digest[index] % 46);
          insert.run(asin, ...scores, updatedAt);
        }
        inserted += rows.length;
        lastAsin = rows.at(-1).asin;
      }
      const {total} = this.db.prepare('SELECT count(*) AS total FROM selection_scores').get();
      if (total !== this.snapshot.row_count) throw invalidSource();
      this.db.prepare('UPDATE selection_score_meta SET seeded = 1 WHERE id = 1').run();
      return {inserted, total, revision: meta.revision};
    });
  }

  update(items, options = {}) {
    validateUpdate(items, options);
    const {expectedRevision, note = ''} = options;
    return this.#transaction(() => {
      const currentRevision = this.getRevision();
      if (expectedRevision !== undefined && expectedRevision !== currentRevision) {
        throw new RequestError(409, 'SELECTION_SCORE_REVISION_CONFLICT', '评分已更新，请刷新后再提交。');
      }
      const source = this.db.prepare('SELECT 1 FROM market_source.market_products WHERE asin = ?');
      const previous = items.map(({asin}) => {
        if (!source.get(asin)) throw new RequestError(404, 'MARKET_PRODUCT_NOT_FOUND', '美国站历史母表中没有该 ASIN。');
        const score = this.get(asin);
        if (!score) throw new RequestError(404, 'SELECTION_SCORE_NOT_FOUND', '该商品尚无演示评分，请先生成评分库。');
        return score;
      });
      const revision = currentRevision + 1;
      if (!isRevision(revision)) throw invalidStore();
      const updatedAt = new Date().toISOString();
      const write = this.db.prepare(`UPDATE selection_scores SET ${SCORE_KEYS.map(key => `${key} = ?`).join(', ')},
        required_budget_cny = ?, mode = ?, revision = ?, updated_at = ? WHERE asin = ?`);
      const audit = this.db.prepare(`INSERT INTO selection_score_audit
        (revision, asin, previous_json, next_json, updated_at, note) VALUES (?, ?, ?, ?, ?, ?)`);
      const updated = items.map((item, index) => {
        const old = previous[index];
        const changes = item.scores ?? {};
        const scores = {...old.scores, ...changes};
        const scoreSource = Object.keys(changes).length ? {mode: 'manual', revision, updatedAt} : old.scoreSource;
        const requiredBudgetCny = Object.hasOwn(item, 'requiredBudgetCny') ? item.requiredBudgetCny : old.requiredBudgetCny;
        write.run(...SCORE_KEYS.map(key => scores[key]), requiredBudgetCny,
          scoreSource.mode, scoreSource.revision, scoreSource.updatedAt, item.asin);
        const next = this.get(item.asin);
        audit.run(revision, item.asin, JSON.stringify(old), JSON.stringify(next), updatedAt, note);
        return next;
      });
      this.db.prepare('UPDATE selection_score_meta SET revision = ? WHERE id = 1').run(revision);
      return {revision, items: updated};
    });
  }
}
