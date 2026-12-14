// The setup command writes one derived index beside the score DB. The HTTP
// request only reads it. Store no product details, SQLite handles or paths.
import {createHash, randomUUID} from 'node:crypto';
import {readFileSync, renameSync, statSync, unlinkSync, writeFileSync} from 'node:fs';

const digestSize = 32;
const asinSize = 10;
let implementation;
function digest(key, payload) {
  // Unlike the process-local cache, a file can survive a code or policy update.
  // Include the actual title rules, priority pool and ordering implementation.
  if (!implementation) {
    const hash = createHash('sha256');
    for (const file of ['selection-ranking.mjs','selection-country-screening.mjs','selection-recommendation-pool.mjs','selection-index.mjs']) {
      hash.update(readFileSync(new URL(file, import.meta.url)));
    }
    implementation = hash.digest();
  }
  return createHash('sha256').update(implementation).update(key).update(payload).digest();
}

export function writeSelectionIndex(path, key, {order,...metadata}) {
  // SHA-256 | single JSON line | fixed-width ASCII identifiers. Read the
  // metadata once, decode identifiers only for the requested page.
  if (!order.every(asin => /^[A-Z0-9]{10}$/.test(asin))) throw Error('索引中存在格式无效的 ASIN。');
  const payload = Buffer.from(JSON.stringify(metadata) + '\n' + order.join(''));
  const bytes = Buffer.concat([digest(key,payload),payload]);
  const tmp = path + '.' + randomUUID() + '.tmp';
  try {
    writeFileSync(tmp,bytes,{flag:'wx',mode:0o600});
    renameSync(tmp,path);
  } finally {
    try { unlinkSync(tmp); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  return bytes.length;
}

export function readSelectionIndex(path, key) {
  try {
    const file = statSync(path,{throwIfNoEntry:false});
    if (!file?.isFile() || file.size < digestSize || file.size > 2 * 1024 * 1024) return;
    const bytes = readFileSync(path);
    const payload = bytes.subarray(digestSize);
    if (!digest(key,payload).equals(bytes.subarray(0,digestSize))) return;
    const separator = payload.indexOf(10);
    if (separator < 0) return;
    const metadata = JSON.parse(payload.toString('utf8',0,separator));
    const order = payload.subarray(separator+1);
    if (order.length === asinSize * metadata.counts.retainedCount) return {...metadata,order};
  } catch {
    // A missing, corrupt or unreadable derived file never replaces live data.
  }
}

export function selectionPage(order, start, end) {
  if (!Buffer.isBuffer(order)) return order.slice(start,end);
  const page = [];
  const limit = Math.min(end * asinSize, order.length);
  for (let offset = start * asinSize; offset < limit; offset += asinSize) {
    page.push(order.toString('ascii',offset,offset+asinSize));
  }
  return page;
}
