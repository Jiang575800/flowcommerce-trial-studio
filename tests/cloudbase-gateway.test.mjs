import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createCloudbaseGateway } from '../server/cloudbase-gateway.mjs';
import { createVideoHttpHandler } from '../server/video-http.mjs';

test('same-site video drafts reach validation through the CloudBase gateway', async (t) => {
  const publicOrigin = 'https://trial.example';
  const previousOrigin = process.env.FLOW_VIDEO_PUBLIC_ORIGIN;
  process.env.FLOW_VIDEO_PUBLIC_ORIGIN = publicOrigin;
  const directory = await mkdtemp(join(tmpdir(), 'fc-origin-'));
  const app = createServer(createVideoHttpHandler({ directory })).listen(0, '127.0.0.1');
  await once(app, 'listening');
  const gateway = createCloudbaseGateway({ internalPort: app.address().port, publicOrigin });
  gateway.listen(0, '127.0.0.1');
  await once(gateway, 'listening');
  t.after(async () => {
    gateway.close();
    app.close();
    if (previousOrigin === undefined) delete process.env.FLOW_VIDEO_PUBLIC_ORIGIN;
    else process.env.FLOW_VIDEO_PUBLIC_ORIGIN = previousOrigin;
    await rm(directory, { recursive: true, force: true });
  });

  const url = 'http://127.0.0.1:' + gateway.address().port + '/api/video-generation/listing/amazon/fc-test/draft';
  const save = (origin) => fetch(url, {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json' },
    body: '{}',
  });
  const foreign = await save('https://other.example');
  assert.equal(foreign.status, 403);
  assert.equal((await foreign.json()).code, 'INVALID_ORIGIN');
  const sameSite = await save(publicOrigin);
  assert.equal(sameSite.status, 400);
  assert.match((await sameSite.json()).error, /商品/);
});

test('达人搜索经云托管网关仅使用同源请求和演示密钥', async () => {
  const publicOrigin = 'https://trial.example';
  for (const configured of [false, true]) {
    // 在真实服务入口禁用外部查询。配置检查意外发起 fetch 时让测试立即失败。
    const app = spawn(process.execPath, ['--input-type=module', '--eval',
      "globalThis.fetch = () => process.exit(78); await import('./local.mjs');"], {
      cwd: new URL('../', import.meta.url),
      env: {
        PORT: '0', FLOW_LISTEN_HOST: '127.0.0.1', FLOW_PUBLIC_STATIC_DEMO: '1',
        SOCIALCRAWL_API_KEY: 'test-private-key',
        ...(configured ? { SOCIALCRAWL_DEMO_API_KEY: 'test-demo-key' } : {}),
      },
      stdio: ['ignore', 'pipe', 'inherit'],
      timeout: 30_000,
    });
    const closed = once(app, 'close');
    let gateway;
    try {
      const internalPort = await new Promise((resolve, reject) => {
        let output = '';
        app.stdout.on('data', chunk => {
          output += chunk;
          const match = output.match(/http:\/\/127\.0\.0\.1:(\d+)\s/);
          if (match) resolve(Number(match[1]));
        });
        closed.then(([code]) => reject(Error('服务启动前退出，退出码 ' + code)), reject);
      });
      gateway = createCloudbaseGateway({ internalPort, publicOrigin, researchLimit: 1 });
      gateway.listen(0, '127.0.0.1');
      await once(gateway, 'listening');
      const url = 'http://127.0.0.1:' + gateway.address().port + '/api/creators/discover';
      const check = origin => fetch(url, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5_000),
        headers: { 'content-type': 'application/json', ...(origin ? { origin } : {}) },
        body: JSON.stringify({ check: true }),
      });
      const sameSite = await check(publicOrigin);
      assert.equal(sameSite.status, 200);
      assert.deepEqual(await sameSite.json(), { configured });
      for (const origin of ['https://other.example', undefined]) {
        const denied = await check(origin);
        assert.equal(denied.status, 403);
        await denied.body?.cancel();
      }
      const throttled = await check(publicOrigin);
      assert.equal(throttled.status, 429);
      assert.ok(throttled.headers.has('retry-after'));
      await throttled.body?.cancel();
    } finally {
      gateway?.close();
      gateway?.closeAllConnections();
      if (app.exitCode === null && app.signalCode === null) app.kill();
      await closed;
    }
  }
});
