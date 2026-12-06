import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdir, mkdtemp, open, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {runSelectionWorkflow} from './verify-selection-workflow.mjs';

const project = fileURLToPath(new URL('../', import.meta.url));
const samples = new URL('../server/demo-api/法规初筛离线样例/仿真商品样例.json', import.meta.url);
const marketPath = '/api/v1/research/us-market';
const contexts = '/api/v1/research/contexts';
const expectedScope = {rawCount: 810, excludedCount: 0, needsReviewCount: 2, retainedCount: 808};

function loopbackRequest(baseUrl) {
  const url = new URL(baseUrl);
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) && ['http:', 'https:'].includes(url.protocol) &&
    !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash, '只接受本机回环服务根地址');
  return async (path, body, key) => {
    const response = await fetch(url.origin + path, {
      method: body === undefined ? 'GET' : 'POST', redirect: 'error', signal: AbortSignal.timeout(125_000),
      headers: {'content-type': 'application/json', ...(key ? {'Idempotency-Key': key} : {})},
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return {...await response.json(), httpStatus: response.status};
  };
}

async function verifyScreens(request) {
  const health = await request('/api/health');
  assert.ok(health.httpStatus === 200 && health.status === 'ready' &&
    health.capabilities?.legal?.onlineResearchEnabled === false, '未确认联网法规检索已关闭，停止验收');
  const disabled = [];
  for (const refresh of [false, true]) {
    const body = {market: 'US', productScope: {category: "Men's Clothing"}, ...(refresh ? {refresh} : {})};
    const {httpStatus, code, researchId} = await request('/api/v1/compliance/research', body, randomUUID());
    assert.deepEqual([httpStatus, code, researchId], [503, 'LEGAL_RESEARCH_DISABLED', undefined],
      '普通与刷新请求均不得启动联网法规研究');
    disabled.push({refresh, httpStatus, code});
  }

  const products = JSON.parse(await readFile(samples, 'utf8')).商品.map(row => ({
    productId: row.商品编号, title: row.标题, attributes: row.属性, attributeSource: 'simulation',
  }));
  assert.equal(products.length, 11);
  const screens = {};
  for (const market of ['US', 'JP']) {
    const {httpStatus, metadata, results, counts} = await request('/api/v1/compliance/screen', {market, products});
    assert.equal(httpStatus, 200);
    assert.deepEqual([metadata.origin, metadata.market, metadata.mode], ['CN', market, 'offline']);
    assert.match(metadata.version, new RegExp('^offline-CN-' + market + '-[a-f0-9]{64}$'));
    assert.deepEqual(counts, {total: 11, excluded: 2, needs_review: market === 'US' ? 2 : 4, not_flagged: market === 'US' ? 7 : 5});
    const statuses = Object.fromEntries(results.map(item => [item.productId, item.status]));
    assert.deepEqual(results.map(item => item.productId).sort(), products.map(item => item.productId).sort());
    for (const status of ['excluded', 'needs_review', 'not_flagged']) {
      assert.equal(results.filter(row => row.status === status).length, counts[status]);
    }
    assert.deepEqual([statuses['SIM-P01'], statuses['SIM-P03'], statuses['SIM-P02']], ['excluded', 'needs_review', 'not_flagged']);
    assert.ok(results.every(item => item.attributeSource === 'simulation'));
    screens[market] = {mode: metadata.mode, version: metadata.version, checkedAt: metadata.checkedAt,
      ruleIds: metadata.coverage.ruleIds, counts, statuses};
  }
  return {onlineResearchEnabled: false, disabled, screens};
}

async function verify(request) {
  const legal = await verifyScreens(request);
  const ruleVersion = legal.screens.US.version;
  const mismatch = await request(marketPath, {query: '男士平角内裤', ruleVersion: legal.screens.JP.version});
  assert.deepEqual([mismatch.httpStatus, mismatch.code], [409, 'LEGAL_RULE_VERSION_MISMATCH']);
  const checkVersion = metadata => {
    assert.deepEqual([metadata?.mode, metadata?.version], ['offline', ruleVersion], '美国离线法规版本未贯穿研究与试算');
  };
  const checkPlan = result => {
    assert.equal(result.selectionRef.ruleVersion, ruleVersion);
    assert.equal(result.audit.legalCoverage, 'limited_offline');
    assert.equal(result.audit.complianceApproval, false);
    checkVersion(result.audit.legalMetadata);
  };
  const workflow = await runSelectionWorkflow({request: async (path, body, key) => {
    const response = await request(path, path === marketPath ? {...body, ruleVersion} : body, key);
    if (path === marketPath) {
      assert.equal(response.httpStatus, 200);
      checkVersion(response.legalScreening);
      assert.deepEqual(response.entryScreening.scope, expectedScope);
      assert.equal(response.entryScreening.legalRuleVersion, ruleVersion);
      assert.equal(response.products[0].selectionRef.ruleVersion, ruleVersion);
    } else if (path === contexts || body === undefined) {
      assert.equal(response.context.selectionRef.ruleVersion, ruleVersion);
      checkVersion(response.context.marketSnapshot.legalScreening);
      if (body === undefined) {
        assert.equal(response.workflow.market.entryScreening.legalRuleVersion, ruleVersion);
        if (response.workflow.evaluation.current) checkPlan(response.workflow.evaluation.result);
      }
    } else if (path.endsWith('/plan') && response.httpStatus === 200) {
      checkPlan(response.handoff.result);
    }
    return response;
  }});
  return {version: 'offline-legal-verification-v1', chainCompleted: workflow.chainCompleted,
    scope: '仅验证内置离线法规示例和模拟商品。美国历史市场、知乎真实存档、仿真货源与经营试算不构成真实合规放行或采购验证。',
    legal: {...legal, mismatchedVersion: mismatch.code, boundRuleVersion: ruleVersion,
      legalCoverage: 'limited_offline', complianceApproval: false}, workflow};
}

async function isolatedRun() {
  const dir = await mkdtemp(join(tmpdir(), 'offline-legal-'));
  let service;
  try {
    service = spawn(process.execPath, ['local.mjs'], {cwd: project, stdio: ['ignore', 'pipe', 'ignore'],
      env: {...process.env, PORT: '0', RESEARCH_DB_PATH: join(dir, 'research.sqlite'), LEGAL_DB_PATH: join(dir, 'legal.sqlite'),
        LEGAL_RESEARCH_MODE: 'offline', FLOW_NATIVE_COMMUNITY_MODE: 'recorded', FLOW_NATIVE_SOURCING_MODE: 'simulation',
        ZHIHU_CLI_PATH: join(dir, 'disabled-cli'), ALI_1688_AK: ''}});
    const signal = AbortSignal.timeout(15_000);
    const address = await Promise.race([
      once(service.stdout, 'data', {signal}).then(([data]) => data.toString().trim()),
      once(service, 'exit', {signal}).then(() => { throw new Error('临时离线服务启动失败'); }),
    ]);
    return await verify(loopbackRequest(address));
  } finally {
    if (service?.pid && service.exitCode === null && service.signalCode === null) {
      const closed = once(service, 'exit');
      service.kill();
      await closed;
    }
    await rm(dir, {recursive: true, force: true});
  }
}

async function main() {
  const {values} = parseArgs({options: {'base-url': {type: 'string'}, output: {type: 'string'}, help: {type: 'boolean'}}});
  if (values.help) {
    console.log('用法：node scripts/verify-offline-legal.mjs [--base-url 本机服务] [--output 新建JSON路径]\n默认使用临时研究库和法规库；指定回环服务时会在该服务创建验收研究。仅允许已关闭联网法规检索的服务。');
    return;
  }
  let file;
  try {
    if (values.output !== undefined) {
      const output = resolve(values.output);
      await mkdir(dirname(output), {recursive: true});
      file = await open(output, 'wx');
    }
    let report;
    try {
      report = values['base-url'] === undefined ? await isolatedRun() : await verify(loopbackRequest(values['base-url']));
    } catch (error) {
      process.exitCode = 2;
      report = {chainCompleted: false, error: error.message};
    }
    const json = JSON.stringify({...report, executedAt: new Date().toISOString()}, null, 2) + '\n';
    if (file) await file.writeFile(json);
    else process.stdout.write(json);
  } finally { await file?.close(); }
}

await main();
