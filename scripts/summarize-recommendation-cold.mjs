import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';

const directory = process.argv[2] || 'docs/verification/cold';
function read(name) {
  return readFileSync(join(directory,name+'.jsonl'),'utf8').trim().split('\n').map(line => JSON.parse(line));
}
function median(values) {
  assert.ok(values.length && values.every(Number.isFinite));
  const sorted = values.toSorted((a,b)=>a-b);
  const center = (sorted[Math.floor((sorted.length-1)/2)] + sorted[Math.floor(sorted.length/2)])/2;
  return Number(center.toFixed(4));
}
const before = read('before'), after = read('after');
const signature = ({kind,input,digest}) => [kind,input,digest];
assert.deepEqual(after.map(signature),before.map(signature),'Ranking results changed. Both runs must use the same SQLite files.');
console.log(before.length, 'matching response digests');
const result = [];
for (const [label,group] of [['before',before],['after',after]]) {
  for (const kind of ['direct5','direct20','http20']) {
    const rows = group.filter(row=>row.kind===kind);
    const ms = rows.map(row=>row.ms);
    result.push({label,kind,count:rows.length,medianMs:median(ms),minMs:Math.min(...ms),maxMs:Math.max(...ms),
      under5:ms.filter(value=>value<5).length, within30:ms.filter(value=>value<=30).length, startupMs:median(rows.map(row=>row.startupMs)),
      handlerMs:rows.every(row=>Number.isFinite(row.handlerMs)) ? median(rows.map(row=>row.handlerMs)) : null});
  }
}
console.table(result);
