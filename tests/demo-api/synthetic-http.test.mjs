import assert from 'node:assert/strict';
import {mkdtempSync, existsSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {after, test} from 'node:test';

const folder = mkdtempSync(join(tmpdir(), 'flowcommerce-synthetic-http-'));
process.env.DEMO_DB_PATH = join(folder, 'absent.sqlite');
const {demoFetch} = await import('../../server/demo-api/http.mjs');
after(() => rmSync(folder, {recursive: true, force: true}));
const address = 'http://127.0.0.1:43220/api/v1/research/simulation';
const post = (body, headers = {}) => new Request(address, {
  method: 'POST', headers: {'Content-Type': 'application/json', ...headers}, body: JSON.stringify(body),
});

test('仿真页面与本地资源不依赖数据库，HEAD保留类型且无正文', async () => {
  for (const [path, contentType] of [
    ['/simulation', 'text/html'],
    ['/simulation/', 'text/html'],
    ['/simulation/client.mjs', 'text/javascript'],
    ['/simulation/style.css', 'text/css'],
  ]) {
    const url = new URL(path, address);
    const response = await demoFetch(new Request(url));
    assert.equal(response.status, 200, path);
    assert.ok(response.headers.get('Content-Type').startsWith(contentType));
    assert.ok((await response.text()).length > 100);
    const head = await demoFetch(new Request(url, {method: 'HEAD'}));
    assert.equal(head.status, 200);
    assert.equal(await head.text(), '');
  }
  assert.equal(existsSync(process.env.DEMO_DB_PATH), false);
});

test('仿真全链路在没有历史或新加坡数据库时仍能运行', async () => {
  const response = await demoFetch(post({}));
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.synthetic, true);
  assert.equal(data.supported, true);
  assert.deepEqual(data.stages.map(stage => stage.id), ['scope', 'market', 'zhihu', 'sourcing', 'compliance', 'economics', 'trial']);
  assert.equal(Object.hasOwn(data.data, 'reviews'), false);
  assert.equal(data.plans.length, 3);
  assert.ok(data.requestId);
  assert.equal(existsSync(process.env.DEMO_DB_PATH), false);
});

test('取消的Amazon评价情景不能再通过接口影响方案', async () => {
  const response = await demoFetch(post({evidenceScenario: 'conflict'}));
  assert.equal(response.status, 400);
});

test('未覆盖关键词不能获得内裤经营结论', async () => {
  const response = await demoFetch(post({query: '咖啡机'}));
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.supported, false);
  assert.equal(data.summary.status, 'unsupported');
  assert.equal(data.plans.length, 0);
});

test('仿真接口拒绝错误方法、异源、损坏JSON和非法数值', async () => {
  assert.equal((await demoFetch(new Request(address))).status, 405);
  assert.equal((await demoFetch(post({}, {Origin: 'https://unrelated.example'}))).status, 403);
  assert.equal((await demoFetch(new Request(address, {method: 'POST', body: '{'}))).status, 400);
  assert.equal((await demoFetch(post({quantity: -1}))).status, 400);
  assert.equal((await demoFetch(post({quantity: '100'}))).status, 400);
});
