import {composeStudio as composeMonitor} from '../../frontend/monitor/compose-studio.mjs';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';

test('首页保留选品、整合监控且只加载一次原连接层', async () => {
  const project = fileURLToPath(new URL('../../', import.meta.url));
  const child = spawn(process.execPath, ['local.mjs', '--historical-market'], {
    cwd: project, env: {...process.env, PORT: '0'}, stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    const address = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('本地服务启动超时')), 15000);
      child.once('error', error => {clearTimeout(timer); reject(error);});
      child.once('exit', code => {clearTimeout(timer); reject(Error(`本地服务退出：${code}`));});
      child.stdout.on('data', chunk => {
        const url = String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
        if (url) {clearTimeout(timer); resolve(url);}
      });
    });
    const source = await readFile(new URL('../../index.html', import.meta.url), 'utf8');
    const expected = await composeMonitor(source);
    assert.ok(expected.includes('data-selection-recommendations'));
    assert.ok(expected.includes('src="studio/tree.js"'));
    assert.ok(expected.includes('src="studio/catalog.js"'));
    assert.ok(expected.includes('window.FlowMonitorSurface ='));
    const bootstrap = '<script type="module" src="/native-backend/client.mjs"></script>';
    for (const path of ['/', '/index.html']) {
      const response = await fetch(address + path);
      assert.equal(response.status, 200);
      const actual = await response.text();
      assert.equal(actual.includes('/demo-api/client.mjs'), false, '不得再注入新增演示按钮的旧连接脚本');
      assert.equal(actual.split(bootstrap).length, 2, '只加载一次无新增界面的连接模块');
      const withoutBootstrap = actual.replace(bootstrap, '');
      assert.equal(createHash('sha256').update(withoutBootstrap).digest('hex'),
        createHash('sha256').update(expected).digest('hex'), '仅替换监控并注入连接层');
    }
    const client = await fetch(address + '/native-backend/client.mjs');
    assert.equal(client.status, 200);
    assert.match(client.headers.get('content-type'), /javascript/);
    const healthResponse = await fetch(address + '/api/health');
    assert.equal(healthResponse.status, 200);
    const health = await healthResponse.json();
    assert.equal(typeof health.capabilities.suppliers.configured, 'boolean');
    assert.ok(['live', 'simulation'].includes(health.nativeWorkflow.sourcingMode));
    const blocked = await fetch(address + '/api/model', {
      method: 'POST', headers: {'Content-Type': 'application/json', Origin: 'https://foreign.example'}, body: '{}',
    });
    assert.equal(blocked.status, 403);
    assert.equal((await blocked.json()).code, 'INVALID_ORIGIN');
  } finally {
    const done = new Promise(resolve => child.once('exit', resolve));
    if (child.exitCode === null) {child.kill('SIGTERM'); await done;}
  }
});
