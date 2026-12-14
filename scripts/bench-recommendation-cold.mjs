// Run from either checkout root after demo:setup. To compare byte-for-byte,
// point US_MARKET_HISTORICAL_DB_PATH and SELECTION_SCORES_DB_PATH at the same files.
// RUNS=5 node scripts/bench-recommendation-cold.mjs > cold.jsonl
import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {request} from 'node:http';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const scope = {destinationMarket:'US', destinationPlatform:'amazon'};
const preset = {...scope,page:1,pageSize:5};
const frontend = {
  weights:{demand:30,competition:20,margin:25,supply:15,content:10},page:1,pageSize:20,...scope,
};
const elapsed = start => Number((Number(process.hrtime.bigint()-start)/1e6).toFixed(3));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

function summarize(bytes, input) {
  const {requestId,...result} = JSON.parse(bytes);
  assert.equal(result.pagination.page,1);
  assert.equal(result.pagination.pageSize,input.pageSize);
  assert.equal(result.items.length,input.pageSize);
  return {sourceRows:result.snapshot.rowCount,eligible:result.pagination.total,revision:result.scoreRevision,
    firstAsin:result.items[0].asin,bytes:bytes.length,sha256:hash(bytes),
    // HTTP adds a random requestId. Drop only that envelope field for parity.
    digest:hash(JSON.stringify(result))};
}

// A child loads the actual ranking module from cwd and makes exactly one call.
async function direct(input, launch) {
  const {recommendSelection} = await import(pathToFileURL(resolve('server/demo-api/selection-ranking.mjs')));
  const startupMs = elapsed(launch);
  const start = process.hrtime.bigint();
  const result = recommendSelection(input);
  const ms = elapsed(start);
  process.send({startupMs,ms,...summarize(Buffer.from(JSON.stringify(result)),input)});
}

function firstPost(origin) {
  const body = Buffer.from(JSON.stringify(frontend));
  return new Promise((resolve,reject) => {
    const start = process.hrtime.bigint();
    const req = request(origin+'/api/v1/selection/recommendations',{
      method:'POST',agent:false,headers:{Origin:origin,'Content-Type':'application/json','Content-Length':body.length},
    }, response => {
      const chunks = [];
      response.on('error',reject);
      response.on('data',chunk => chunks.push(chunk));
      response.on('end',() => resolve({ms:elapsed(start),status:response.statusCode,
        handlerMs:Number(response.headers['server-timing']?.match(/selection;dur=([0-9.]+)/)?.[1]) || null,
        bytes:Buffer.concat(chunks)}));
    });
    req.on('error',reject);
    req.setTimeout(60_000,() => req.destroy(Error('First POST timed out')));
    req.end(body);
  });
}

async function measure(kind, iteration) {
  const http = kind === 'http20';
  const input = kind === 'direct5' ? preset : frontend;
  const launch = process.hrtime.bigint();
  const child = fork(http ? resolve('local.mjs') : import.meta.filename,
    http ? [] : ['--direct',kind,String(launch)], {
      silent:true,timeout:90_000,env:{...process.env,PORT:'0',FLOW_LISTEN_HOST:'127.0.0.1',
        FLOW_NATIVE_COMMUNITY_MODE:'simulation',FLOW_NATIVE_SOURCING_MODE:'simulation',FLOW_PUBLIC_STATIC_DEMO:'0'},
    });
  child.stderr.pipe(process.stderr);
  const exited = once(child,'exit');
  try {
    const ready = await new Promise((resolve,reject) => {
      child.once('error',reject);
      child.once('exit',code => reject(Error(kind+' exited before reporting readiness, code '+code)));
      if (!http) return child.once('message',resolve);
      let output = '';
      child.stdout.on('data',chunk => {
        output += chunk;
        const match = output.match(/http:\/\/127\.0\.0\.1:\d+\s/);
        if (match) resolve(match[0].trim());
      });
    });
    let report = ready;
    if (http) {
      const startupMs = elapsed(launch);
      const {ms,status,bytes,handlerMs} = await firstPost(ready);
      assert.equal(status,200,'Unexpected POST status '+status);
      report = {startupMs,ms,handlerMs,status,...summarize(bytes,input)};
    }
    console.log(JSON.stringify({iteration,kind,node:process.version,input,...report}));
    return report.digest;
  } finally {
    if (http && child.exitCode === null) child.kill();
    await exited;
  }
}

if (process.argv[2] === '--direct') {
  await direct(process.argv[3] === 'direct5' ? preset : frontend,BigInt(process.argv[4]));
} else {
  const runs = Number(process.env.RUNS ?? 5);
  assert.ok(Number.isSafeInteger(runs) && runs > 0,'RUNS must be a positive integer');
  for (let i=1;i<=runs;i++) {
    await measure('direct5',i);
    const expected = await measure('direct20',i);
    assert.equal(await measure('http20',i),expected,'HTTP and direct frontend results differ');
  }
}
