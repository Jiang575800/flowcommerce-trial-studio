// From each checkout root (after demo:setup), run this same script in a new
// Node process. Use the same two SQLite files for byte-identical timestamps.
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';

const {recommendSelection} = await import(pathToFileURL(resolve('server/demo-api/selection-ranking.mjs')));
const request = {destinationMarket:'US', destinationPlatform:'amazon', page:1, pageSize:5};
const records = [];
function timed(name, input) {
  const start = performance.now();
  const result = recommendSelection(input);
  const ms = Number((performance.now()-start).toFixed(3));
  const digest = createHash('sha256').update(JSON.stringify(result)).digest('hex');
  records.push({name,ms,digest});
  return result;
}
const first = timed('first', request);
const next = {...request,page:2,scoreRevision:first.scoreRevision};
const repeated = timed('repeat', request);
assert.deepEqual(first,repeated);
const second = timed('second',next);
for (let i=1;i<5;i++) {
  assert.deepEqual(first,timed('repeat',request));
  assert.deepEqual(second,timed('second',next));
}
for (const page of [11, Math.ceil(first.pagination.total/5), Math.ceil(first.pagination.total/5)+1]) {
  timed('page-'+page,{...next,page});
}
timed('different-weights',{...request,weightPresetId:'tiktok_shop'});
// Count market_products rows exchanged with SQLite on a new ranking vs the next page.
// Install the observer AFTER the clocked run to keep timing comparable.
const db = new DatabaseSync(':memory:');
const prototype = Object.getPrototypeOf(db.prepare('SELECT 1'));
db.close();
const {iterate,all} = prototype;
let rows = 0;
prototype.iterate = function* (...args) {
  const product = this.sourceSQL.includes('market_products');
  for (const row of iterate.apply(this,args)) { if (product) rows++; yield row; }
};
prototype.all = function (...args) {
  const result = all.apply(this,args);
  if (this.sourceSQL.includes('market_products')) rows += result.length;
  return result;
};
try {
  assert.deepEqual(first,recommendSelection(request));
  const firstPageProductRows = rows;
  rows=0;
  assert.deepEqual(second,recommendSelection(next));
  console.log(JSON.stringify({node:process.version,sourceRows:first.snapshot.rowCount,eligible:first.pagination.total,
    revision:first.scoreRevision,firstAsins:first.items.map(p=>p.asin),firstPageProductRows,secondPageProductRows:rows,records}));
} finally { prototype.iterate = iterate; prototype.all = all; }
