import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const digest = (value) => createHash('sha256').update(value).digest('hex');
export function fault(status, message) {
  return Object.assign(new Error(message), { status });
}

export function createGenerationStore(directory) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path.join(directory, 'workspace.sqlite'));
  db.exec(`PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS workspaces (scope TEXT PRIMARY KEY, state TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS receipts (scope TEXT, id TEXT, fingerprint TEXT NOT NULL, status TEXT NOT NULL, error TEXT, PRIMARY KEY(scope,id));`);
  const read = db.prepare('SELECT state FROM workspaces WHERE scope=?');
  const save = db.prepare(
    'INSERT INTO workspaces VALUES (?,?) ON CONFLICT(scope) DO UPDATE SET state=excluded.state',
  );
  const receipt = db.prepare(
    'SELECT fingerprint,status,error FROM receipts WHERE scope=? AND id=?',
  );
  const insert = db.prepare('INSERT INTO receipts(scope,id,fingerprint,status) VALUES (?,?,?,?)');
  const finish = db.prepare('UPDATE receipts SET status=?, error=? WHERE scope=? AND id=?');
  const getSession = db.prepare('SELECT 1 FROM sessions WHERE id=?');
  const putSession = db.prepare('INSERT INTO sessions VALUES (?)');
  function get(scope) {
    const row = read.get(scope);
    return row
      ? JSON.parse(row.state)
      : { revision: 0, draft: null, versions: [], adoptedId: null };
  }
  return {
    session(cookie) {
      const candidate = /(?:^|;\s*)fc_video_session=([a-f0-9]{64})(?:;|$)/.exec(cookie || '')?.[1];
      if (candidate && getSession.get(digest(candidate))) return { id: digest(candidate) };
      const token = randomBytes(32).toString('hex');
      const id = digest(token);
      putSession.run(id);
      return { id, token };
    },
    get,
    receipt: (scope, id) => receipt.get(scope, id),
    beginReceipt: (scope, id, fingerprint) => insert.run(scope, id, fingerprint, 'pending'),
    finishReceipt: (scope, id, status, error = null) => finish.run(status, error, scope, id),
    change(scope, operation) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const state = get(scope);
        const result = operation(state);
        save.run(scope, JSON.stringify(state));
        db.exec('COMMIT');
        return result;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    close: () => db.close(),
  };
}
