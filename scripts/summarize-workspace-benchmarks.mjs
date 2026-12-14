// node scripts/summarize-workspace-benchmarks.mjs [directory containing all four JSONL files]
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';

function read(file) {
  const text = readFileSync(join(process.argv[2] || 'docs/verification', file+'.jsonl'), 'utf8');
  return text.trim().split('\n').map(line => JSON.parse(line));
}
function median(numbers) {
  const sorted = numbers.slice().sort((a,b) => a-b);
  assert.ok(sorted.length && sorted.every(Number.isFinite));
  const mid = Math.floor(sorted.length / 2);
  return (sorted[mid] + sorted[sorted.length - mid - 1])/2;
}

const listing = [], queries = [];
const before = read('rec-before');
for (const version of ['before','after']) {
  const all = read('listing-'+version);
  for (const mode of ['public','native']) {
    const rows = all.filter(row => row.mode === mode);
    for (const r of rows) {
      assert.deepEqual([r.errors,r.calls,r.sqlBefore,r.sqlClick],[[],[],0,0]);
    }
    const columns = ['clickMs','clickBytes','readyMs','totalBytes','clickBytesAfter800ms'];
    listing.push({mode,version,runs:rows.length,...Object.fromEntries(columns.map(name =>
      [name,median(rows.map(row => row[name]))]))});
  }
  const records = read('rec-'+version);
  assert.equal(records.length,before.length);
  const signatures = run => run.records.map(r => [r.name,r.digest]);
  records.forEach((run,i) => assert.deepEqual(signatures(run),signatures(before[i]),
    'Response differs. Verify both checkouts use the same initialized datasets and score timestamps.'));
  const samples = records.flatMap(run => run.records);
  const times = name => median(samples.filter(r=>r.name===name).map(r=>r.ms));
  queries.push({version,runs:records.length,firstMs:times('first'),repeatMs:times('repeat'),
    secondMs:times('second'),newWeightsMs:times('different-weights'),
    pageTwoProductRows:median(records.map(r=>r.secondPageProductRows))});
}
console.table(listing);
console.table(queries);
console.log(before.flatMap(run => run.records).length, 'recommendation response digests match');
