// The setup command writes one derived index beside the score DB. The HTTP
// request only reads it. The first 20 items are a projection of
// the same transaction as the rest of the ASIN order. No paths or handles.
import {createHash, randomUUID} from 'node:crypto';
import {readFileSync, renameSync, statSync, unlinkSync, writeFileSync} from 'node:fs';

const digestSize = 32;
const asinSize = 10;
let implementation, verifiedHeader;
function digest(key, payload) {
  // Unlike the process-local cache, a file can survive a code or policy update.
  // Include the actual title rules, priority pool and ordering implementation.
  if (!implementation) {
    const hash = createHash('sha256');
    for (const file of ['selection-ranking.mjs','selection-country-screening.mjs','selection-recommendation-pool.mjs','selection-index.mjs',
      'selection-score-store.mjs','market-product.mjs','us-market.mjs','legal-screening.mjs',
      '法规初筛离线样例/中国出口规则.json','法规初筛离线样例/美国进口规则.json']) {
      hash.update(readFileSync(import.meta.dirname + '/' + file));
    }
    implementation = hash.digest();
  }
  return createHash('sha256').update(implementation).update(key).update(payload).digest();
}

export function writeSelectionIndex(path, key, {order,...metadata}, firstPage, hasDetails) {
  // SHA-256 | single JSON line | fixed-width ASCII identifiers. Read the
  // metadata once, decode identifiers only for the requested page.
  if (!order.every(asin => /^[A-Z0-9]{10}$/.test(asin))) throw Error('索引中存在格式无效的 ASIN。');
  const payload = Buffer.from(JSON.stringify({metadata,firstPage,hasDetails}) + '\n' + order.join(''));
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
    const file = statSync(path,{throwIfNoEntry:false,bigint:true});
    if (!file?.isFile() || file.size < digestSize || file.size > 2 * 1024 * 1024) return;
    // Only the first-page path passes a function: it derives the live key
    // from the request and both file identities. Retain only the verified
    // JSON text so callers can never mutate a subsequent response.
    const firstOnly = typeof key === 'function';
    const stamp = [path,file.dev,file.ino,file.size,file.mtimeNs,file.ctimeNs].join('|');
    if (firstOnly && verifiedHeader?.stamp === stamp) {
      const {firstPage,hasDetails} = JSON.parse(verifiedHeader.text);
      if (key(firstPage,hasDetails) === verifiedHeader.identity) return {firstPage};
      return;
    }
    const bytes = readFileSync(path);
    const payload = bytes.subarray(digestSize);
    const separator = payload.indexOf(10);
    if (separator < 0) return;
    const text = payload.toString('utf8',0,separator);
    const {metadata,firstPage,hasDetails} = JSON.parse(text);
    const identity = firstOnly ? key(firstPage,hasDetails) : key;
    if (!digest(identity,payload).equals(bytes.subarray(0,digestSize))) return;
    const order = payload.subarray(separator+1);
    if (order.length !== asinSize * metadata.counts.retainedCount) return;
    verifiedHeader = {text,identity,stamp};
    return firstOnly ? {firstPage} : {...metadata,order};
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
