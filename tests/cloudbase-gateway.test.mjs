import assert from 'node:assert/strict';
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
