import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {runSelectionWorkflow} from '../../scripts/verify-selection-workflow.mjs';
import {demoFetch} from '../../server/demo-api/http.mjs';
import {createResearchFetch} from '../../server/demo-api/research-http.mjs';
import {ResearchStore} from '../../server/demo-api/research-store.mjs';
import {setupResearchMarket} from './research-test-utils.mjs';

function setupRequest(t, supplierAdapter) {
  const market = setupResearchMarket();
  t.after(() => market.cleanup());
  const db = new DatabaseSync(market.sourcePath);
  try {
    // 测试母表的已有内裤检索词保持不变，新增一个不在首页的棉弹代表组。
    db.exec("UPDATE market_products SET title = title || ' Cotton Stretch', price_cents = 2499 WHERE id BETWEEN 21 AND 34");
  } finally { db.close(); }

  const store = new ResearchStore(':memory:');
  t.after(() => store.close());
  const research = createResearchFetch({store, supplierAdapter});
  return async (path, body, key) => {
    const input = new Request('http://localhost' + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {'content-type': 'application/json', ...(key ? {'Idempotency-Key': key} : {})},
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const response = await (path.startsWith('/api/v1/research/contexts') ? research(input) : demoFetch(input));
    return {httpStatus: response.status, ...await response.json()};
  };
}

test('市场代表、知乎存档和两条仿真货源沿同一研究进入成本、评分与试销', async t => {
  const request = setupRequest(t);
  const report = await runSelectionWorkflow({request});
  assert.equal(report.chainCompleted, true);
  assert.equal(report.market.asin, 'B000000021');
  assert.equal(report.market.direction.priceBand.id, 'usd-20-30');
  assert.equal(report.market.direction.metrics.sampleCount, 14);
  assert.equal(report.community.mode, 'recorded');
  assert.equal(report.community.status, 'partial');
  assert.equal(report.community.calls, 0);
  assert.equal(report.community.supportedClaimCount, 11);
  assert.equal(report.suppliers.mode, 'simulation');
  assert.equal(report.suppliers.selectedTag.text, '卷边');
  assert.deepEqual(report.estimates.map(item => [item.totalPurchaseCny, item.salesQuantity, item.purchaseCnyPerSalesUnit]),
    [[960, 40, 24], [1080, 40, 27]]);
  assert.ok(report.estimates.every(item => item.factors.length === 8 && item.peakCashCny > item.totalPurchaseCny));
  assert.deepEqual(report.blockedBudget, {status: 'blocked', trialDecision: 'blocked', trialExecuted: false, recommendedPlanId: null});
  assert.equal(report.soldOut.trialDecision, 'stop');
  assert.equal(report.soldOut.remainingInventory, 0);
  assert.equal(report.soldOut.recommendedPlanId, null);
  assert.equal(report.staleSelection, 'STALE_SUPPLIER_SELECTION');
});

test('同一研究库复跑两次分别创建研究，避免回读上一轮的供应和试销', async t => {
  const request = setupRequest(t);
  const first = await runSelectionWorkflow({request});
  const second = await runSelectionWorkflow({request});
  assert.equal(first.chainCompleted, true);
  assert.equal(second.chainCompleted, true);
  assert.notEqual(first.contextId, second.contextId);
  assert.notEqual(first.suppliers.snapshotId, second.suppliers.snapshotId);
  assert.deepEqual(first.estimates.map(item => item.totalPurchaseCny), second.estimates.map(item => item.totalPurchaseCny));
});

test('计划用同数量的外部观点替换本研究引文时验收失败', async t => {
  const request = setupRequest(t);
  const corruptHandoff = async (...args) => {
    const response = await request(...args);
    if (response.handoff) {
      response.handoff.communityClaims = response.handoff.communityClaims.map((claim, index) => ({
        ...claim, id: `foreign_claim_${index}`, evidenceRefs: [],
      }));
    }
    return response;
  };
  await assert.rejects(runSelectionWorkflow({request: corruptHandoff}), /社区引文/);
});

test('缺价候选只留作线索，不能报选品链路完成', async t => {
  const request = setupRequest(t, async () => ({status: 'ready', response: {success: true, model: {data: [
    {itemId: 'simulation-item', skuId: 'simulation-sku', title: '男士平角内裤', unit: '条', quantityBegin: 10},
  ]}}}));
  await assert.rejects(runSelectionWorkflow({request}), /缺少.*仿真候选/);
});

test('实时模式在发出请求前被拒绝', async () => {
  await assert.rejects(runSelectionWorkflow({communityMode: 'live', request: () => assert.fail('发起了请求')}), /社区模式/);
});

test('输出文件已存在时 CLI 不访问指定服务，也不修改原回执', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'selection-output-test-'));
  t.after(() => rm(directory, {recursive: true, force: true}));
  const output = join(directory, '已有验收.json');
  await writeFile(output, '原回执\n');
  let calls = 0;
  const server = createServer((request, response) => {
    calls += 1;
    response.writeHead(500, {'content-type': 'application/json'});
    response.end('{}');
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const script = fileURLToPath(new URL('../../scripts/verify-selection-workflow.mjs', import.meta.url));
  await assert.rejects(promisify(execFile)(process.execPath,
    [script, '--base-url', `http://127.0.0.1:${server.address().port}`, '--output', output], {timeout: 5000}),
  error => error.code === 1 && error.stderr.includes('EEXIST'));
  assert.equal(await readFile(output, 'utf8'), '原回执\n');
  assert.equal(calls, 0, '拒绝覆盖必须发生在服务收到第一条请求前');
});
