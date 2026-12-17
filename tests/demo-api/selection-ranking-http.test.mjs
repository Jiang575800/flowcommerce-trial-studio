import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import http from 'node:http';
import {join} from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {demoFetch} from '../../server/demo-api/http.mjs';
import {RequestError} from '../../server/demo-api/shared.mjs';
import {setupResearchMarket} from './research-test-utils.mjs';

const origin = 'http://127.0.0.1';
const base = '/api/v1/selection';
const routes = [
  ['score-metadata', 'GET', '评分说明'],
  ['rank', 'POST', '候选排序'],
  ['scores/read', 'POST', '读取评分'],
  ['scores', 'PUT', '更新评分'],
];

function request(path, method, options = {}) {
  return new Request(origin + base + '/' + path, {method, ...options});
}

async function createFetch(operations = {}) {
  const {createSelectionRankingFetch} = await import('../../server/demo-api/selection-ranking-http.mjs');
  return createSelectionRankingFetch({
    metadata: () => ({action: '评分说明'}),
    rank: input => ({action: '候选排序', input}),
    read: input => ({action: '读取评分', input}),
    update: async input => ({action: '更新评分', input}),
    ...operations,
  });
}

async function assertJson(response, status) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  const result = await response.json();
  assert.match(result.requestId, /^[0-9a-f-]{36}$/);
  return result;
}

test('演示入口识别四条精确路径并保留原选品评估入口', async () => {
  for (const [path, method] of routes) {
    const wrongMethod = method === 'GET' ? 'POST' : 'GET';
    const response = await demoFetch(request(path, wrongMethod));
    await assertJson(response, 405);
    assert.equal(response.headers.get('Allow'), method);
    assert.equal((await demoFetch(request(path + '/', method))).status, 404);
  }
  const evaluate = await demoFetch(request('evaluate', 'GET'));
  assert.equal(evaluate.status, 405);
  assert.equal(evaluate.headers.get('Allow'), 'POST');
});

test('评分元数据通过演示入口读取隔离市场快照', async t => {
  const market = setupResearchMarket();
  const previous = process.env.SELECTION_SCORES_DB_PATH;
  process.env.SELECTION_SCORES_DB_PATH = join(market.dir, 'scores.sqlite');
  t.after(() => {
    if (previous === undefined) delete process.env.SELECTION_SCORES_DB_PATH;
    else process.env.SELECTION_SCORES_DB_PATH = previous;
    market.cleanup();
  });
  const result = await assertJson(await demoFetch(request('score-metadata', 'GET')), 200);
  assert.deepEqual(result.factors.map(({key}) => key), ['demand', 'competition', 'margin', 'supply', 'content']);
  assert.equal(result.snapshot.rowCount, 108);
});

test('评分接口按路径调用对应操作并传递 JSON 内容', async () => {
  const handle = await createFetch();
  const input = {sourceAsin: 'B000000001', reason: '补充新的市场证据'};
  for (const [path, method, action] of routes) {
    const body = method === 'GET' ? undefined : JSON.stringify(input);
    const result = await assertJson(await handle(request(path, method, {body, headers: {Origin: origin}})), 200);
    assert.equal(result.action, action);
    assert.deepEqual(result.input, body ? input : undefined);
  }
  assert.equal(await handle(request('evaluate', 'POST')), null);
});

test('评分接口拒绝查询参数和非同源请求', async () => {
  const handle = await createFetch();
  for (const [path, method] of routes) {
    const body = method === 'GET' ? undefined : '{}';
    const query = await handle(request(path + '?unused=1', method, {body}));
    assert.equal((await assertJson(query, 400)).code, 'INVALID_INPUT');
    const crossOrigin = await handle(request(path, method, {body, headers: {Origin: 'https://example.org'}}));
    assert.equal((await assertJson(crossOrigin, 403)).code, 'INVALID_ORIGIN');
  }
});

test('评分接口拒绝缺失的 JSON 和损坏的 JSON', async () => {
  const handle = await createFetch();
  for (const body of [undefined, '  ', '{', new Uint8Array([34, 255, 34])]) {
    assert.equal((await assertJson(await handle(request('scores', 'PUT', {body})), 400)).code, 'INVALID_INPUT');
  }
});

test('评分接口按字节限制正文并在流式超限时停止读取', async () => {
  const handle = await createFetch();
  const body = JSON.stringify({value: '中'.repeat(21841) + ' '});
  assert.equal(Buffer.byteLength(body), 65536);
  await assertJson(await handle(request('rank', 'POST', {body})), 200);

  const declared = await handle(request('rank', 'POST', {body: '{}', headers: {'Content-Length': '65537'}}));
  assert.equal((await assertJson(declared, 413)).code, 'REQUEST_TOO_LARGE');

  let cancelled = false;
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(65536));
      controller.enqueue(new Uint8Array(1));
    },
    cancel() {
      cancelled = true;
    },
  });
  const oversized = await handle(request('rank', 'POST', {body: stream, duplex: 'half', signal: AbortSignal.timeout(2000)}));
  assert.equal((await assertJson(oversized, 413)).code, 'REQUEST_TOO_LARGE');
  assert.equal(cancelled, true);
});

test('评分接口保留已知错误状态并隐藏意外异常内容', async () => {
  const handle = await createFetch({
    rank() {
      throw new RequestError(400, 'INVALID_WEIGHTS', '评分权重无效。');
    },
    read() {
      throw Object.assign(new Error('评分记录不存在。'), {statusCode: 404, code: 'SCORES_NOT_FOUND'});
    },
    update() {
      throw new Error('/private/selection.sqlite 机密诊断信息');
    },
  });
  const body = '{}';
  const rank = await assertJson(await handle(request('rank', 'POST', {body})), 400);
  assert.equal(rank.code, 'INVALID_WEIGHTS');
  assert.equal(rank.message, '评分权重无效。');
  const read = await assertJson(await handle(request('scores/read', 'POST', {body})), 404);
  assert.equal(read.code, 'SCORES_NOT_FOUND');
  const update = await assertJson(await handle(request('scores', 'PUT', {body})), 503);
  assert.equal(update.code, 'SELECTION_RANKING_UNAVAILABLE');
  assert.doesNotMatch(JSON.stringify(update), /private|sqlite|机密/);
});

test('本地 HTTP 服务在评分请求正文传输完毕前拒绝超限和错误方法', async t => {
  const child = spawn(process.execPath, ['local.mjs', '--historical-market'], {
    cwd: fileURLToPath(new URL('../../', import.meta.url)),
    env: {...process.env, PORT: '0'},
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(async () => {
    if (child.exitCode !== null || child.signalCode !== null) return;
    const exited = once(child, 'exit');
    child.kill();
    await exited;
  });
  const [address] = await once(child.stdout, 'data', {signal: AbortSignal.timeout(10000)});
  const cases = [
    {method: 'PUT', headers: {}, status: 413, code: 'REQUEST_TOO_LARGE'},
    {method: 'PUT', headers: {'Content-Length': '65537'}, status: 413, code: 'REQUEST_TOO_LARGE'},
    {method: 'POST', headers: {'Content-Length': '65537'}, status: 405, code: 'METHOD_NOT_ALLOWED', allow: 'PUT'},
  ];
  for (const {method, headers, status, code, allow} of cases) {
    const response = await new Promise((resolve, reject) => {
      const pending = http.request(address.toString().trim(), {path: base + '/scores', method, headers}, incoming => {
        const chunks = [];
        incoming.on('data', chunk => chunks.push(chunk));
        incoming.on('error', reject);
        incoming.on('end', () => {
          pending.destroy();
          resolve(new Response(Buffer.concat(chunks), {status: incoming.statusCode, headers: incoming.headers}));
        });
      });
      pending.on('error', reject);
      pending.setTimeout(3000, () => pending.destroy(new Error('服务在正文结束前未拒绝请求。')));
      pending.write(headers['Content-Length'] ? '{' : 'x'.repeat(65537));
    });
    assert.equal((await assertJson(response, status)).code, code);
    if (allow) assert.equal(response.headers.get('Allow'), allow);
  }
});

test('本机缓冲正文与 Fetch 入口的来源、编码、参数和错误行为相同', async () => {
  const {selectionRankingBuffer,selectionRankingFetch} = await import('../../server/demo-api/selection-ranking-http.mjs');
  for (const [path,method,from,bytes] of [
    ['recommendations','POST','https://example.org','{}'],
    ['recommendations?x=1','POST',origin,'{}'],
    ['recommendations','POST',origin,Buffer.from([34,255,34])],
    ['recommendations','POST',origin,'{"page":0}'],
    ['recommendations','POST',origin,' '.repeat(65537)],
    ['recommendations','GET',origin,undefined],
  ]) {
    const req = request(path,method,{headers:{Origin:from},body:bytes});
    const fetchResult = await selectionRankingFetch(req);
    const result = await selectionRankingBuffer({url:new URL(req.url),method,origin:from,
      body:bytes && Buffer.from(bytes),signal:req.signal});
    assert.equal(result.status,fetchResult.status);
    assert.equal(result.headers['Cache-Control'],'no-store');
    const data = await fetchResult.json();
    assert.deepEqual({...result.body, requestId:data.requestId},data);
  }
});
