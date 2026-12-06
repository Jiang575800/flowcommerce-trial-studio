import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';

const script = fileURLToPath(new URL('../../scripts/verify-offline-legal.mjs', import.meta.url));
const run = (...args) => promisify(execFile)(process.execPath, [script, ...args], {timeout: 10_000});

async function probe(t, health) {
  const dir = await mkdtemp(join(tmpdir(), 'offline-legal-test-'));
  t.after(() => rm(dir, {recursive: true, force: true}));
  const output = join(dir, '离线验收.json');
  const calls = [];
  const server = createServer((request, response) => {
    calls.push([request.method, request.url]);
    response.writeHead(200, {'content-type': 'application/json'});
    response.end(JSON.stringify(request.url === '/api/health' ? health
      : {httpStatus: 503, code: 'LEGAL_RESEARCH_DISABLED'}));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const args = ['--base-url', 'http://127.0.0.1:' + server.address().port, '--output', output];
  return {output, calls, args};
}

test('健康检查已关闭但任务端点返回 HTTP 200 时停止，不信任正文伪造的状态码', async t => {
  const {output, calls, args} = await probe(t, {status: 'ready', capabilities: {legal: {onlineResearchEnabled: false}}});
  await assert.rejects(run(...args), {code: 2});
  assert.deepEqual(calls, [['GET', '/api/health'], ['POST', '/api/v1/compliance/research']]);
  assert.equal(JSON.parse(await readFile(output, 'utf8')).chainCompleted, false);
});

test('离线法规验收先独占新回执路径，已有回执时连健康检查也不发送', async t => {
  const {output, calls, args} = await probe(t, {});
  await writeFile(output, '已冻结的回执');
  await assert.rejects(run(...args), error => error.stderr.includes('EEXIST'));
  assert.deepEqual(calls, []);
  assert.equal(await readFile(output, 'utf8'), '已冻结的回执');
});

for (const [label, legal] of [['联网服务', {onlineResearchEnabled: true}], ['旧服务', undefined]]) {
  test('离线验收遇到' + label + '只探测健康状态，禁止发出法规任务', async t => {
    const {output, calls, args} = await probe(t, {status: 'ready', capabilities: {legal}});
    await assert.rejects(run(...args), {code: 2});
    assert.deepEqual(calls, [['GET', '/api/health']]);
    const report = JSON.parse(await readFile(output, 'utf8'));
    assert.equal(report.chainCompleted, false);
    assert.match(report.error, /联网法规/);
  });
}
