import test from 'node:test';
import assert from 'node:assert/strict';
import { appendFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { randomUUID } from 'node:crypto';
import { createVideoGenerationHandler } from '../server/video-generation.mjs';
import sample from '../server/video-storyboard/bagsmart-10s.mjs';

const base = 'https://shop.example/api/video-generation/listing/amazon/FC-01';
const env = { NIGUANG_API_KEY: 'fixture-only-no-network' };
const images = sample.references.map((r, i) => ({
  label: r.role,
  url: `https://m.media-amazon.com/images/I/test${i}.jpg`,
}));
const input = {
  duration: 10,
  ratio: '16:9',
  images,
  product: { name: 'Test bag', highlights: ['Has a pocket'] },
  requirements: 'A side view',
};
const mp4 = Buffer.from([0, 0, 0, 20, 102, 116, 121, 112, 105, 115, 111, 109, 0, 0, 0, 0]);
function session(handle, endpoint = base) {
  let cookie = '';
  return async (route = '', body, options = {}) => {
    const request = new Request(endpoint + route, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://shop.example',
        ...(cookie ? { Cookie: cookie } : {}),
        ...options.headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const res = await handle(request, env);
    const fresh = res.headers.get('set-cookie')?.split(';')[0];
    if (fresh) cookie = fresh;
    return {
      res,
      cookie,
      data: res.headers.get('content-type')?.includes('json') ? await res.json() : null,
    };
  };
}
async function fixture(t, overrides = {}) {
  const directory = await mkdtemp(path.join(tmpdir(), 'fc-video-test-'));
  const calls = [];
  let taskRead = 0;
  const options = {
    directory,
    fetchImpl: async (url, opts) => {
      const body = opts.body ? JSON.parse(opts.body) : null;
      calls.push({ url, opts, body });
      if (url.endsWith('/chat/completions'))
        return Response.json({
          choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(sample) } }],
        });
      if (opts.method === 'POST') return Response.json({ data: { task_id: 'task_mock' } });
      if (taskRead++ === 0)
        return Response.json({ status: 'running', progress: 67, task_id: 'task_mock' });
      return Response.json({
        data: {
          status: 'succeeded',
          progress: 100,
          task_id: 'task_mock',
          video_url: 'https://media.example/mock?signature=private-test',
        },
      });
    },
    openMedia: async () => ({ body: Readable.from([mp4]), length: mp4.length }),
    ...overrides,
  };
  let backend = createVideoGenerationHandler(options);
  const handle = (req, e) => backend(req, e);
  const restart = () => {
    backend.close();
    backend = createVideoGenerationHandler(options);
  };
  t.after(async () => {
    backend.close();
    await rm(directory, { recursive: true, force: true });
  });
  return { handle, session: session(handle), calls, restart, directory };
}

test('manual edit, paid actions, restart, polling, media range, adoption and scope isolation', async (t) => {
  const f = await fixture(t),
    s = f.session;
  const empty = await s();
  assert.equal(empty.data.revision, 0);
  assert.match(empty.res.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);
  assert.equal(f.calls.length, 0);
  const draftReq = { ...input, revision: 0, requestId: randomUUID() };
  const ds = await s('/storyboard', draftReq);
  assert.equal(ds.res.status, 200, JSON.stringify(ds.data));
  assert.deepEqual(ds.data.draft.storyboard, sample);
  assert.equal(f.calls[0].body.model, 'deepseek-v4-flash');
  assert.equal((await s('/storyboard', draftReq)).res.status, 200);
  assert.equal(f.calls.length, 1);
  const edit = structuredClone(sample);
  edit.shots[0].action = 'TEST final user hand movement';
  const saved = await s('/draft', { ...input, revision: 1, storyboard: edit });
  assert.equal(saved.data.revision, 2);
  assert.equal(f.calls.length, 1);
  const wrong = await s('/draft', { ...input, revision: 1, storyboard: sample });
  assert.equal(wrong.res.status, 409);
  const pay = { revision: 2, requestId: randomUUID() };
  const generated = await s('/versions', pay);
  assert.equal(generated.res.status, 200, JSON.stringify(generated.data));
  const version = generated.data.versions[0];
  assert.equal(version.status, 'queued');
  assert.match(f.calls[1].body.prompt, /TEST final user hand movement/);
  assert.equal(f.calls[1].opts.headers['Idempotency-Key'], version.id);
  assert.deepEqual(f.calls[1].body.content[0], { role: 'reference_image', url: images[0].url });
  assert.deepEqual(
    Object.keys(f.calls[1].body).sort(),
    ['content', 'duration', 'generate_audio', 'model', 'prompt', 'ratio', 'resolution'].sort(),
  );
  assert.equal(f.calls[1].body.model, 'ng-h3-dto');
  assert.equal(f.calls[1].body.resolution, '768p');
  f.restart();
  assert.equal((await s('/versions', pay)).data.versions.length, 1);
  assert.equal(f.calls.length, 2);
  const route = `/versions/${version.id}`;
  const running = await s(route + '/refresh', {});
  assert.equal(running.data.versions[0].progress, 67);
  const done = await s(route + '/refresh', {});
  assert.equal(done.data.versions[0].status, 'succeeded');
  assert.ok(!JSON.stringify(done.data).includes('signature='));
  const stamp = done.data.versions[0].mediaRevision;
  assert.ok(stamp);
  assert.equal((await s()).data.versions[0].mediaRevision, stamp);
  const media = await s(route + '/media', undefined, { headers: { Range: 'bytes=4-7' } });
  assert.equal(media.res.status, 206);
  assert.equal(await media.res.text(), 'ftyp');
  const download = await s(route + '/download');
  assert.match(download.res.headers.get('content-disposition'), /attachment/);
  const adopted = await s('/adopt', { revision: 3, versionId: version.id });
  assert.equal(adopted.data.adoptedId, version.id);
  assert.equal((await session(f.handle)()).data.versions.length, 0);
  assert.equal((await session(f.handle)(route + '/media')).res.status, 404);
  const promo = await f.handle(
    new Request(base.replace('/listing/', '/promotion/'), { headers: { Cookie: empty.cookie } }),
    env,
  );
  assert.equal((await promo.json()).adoptedId, null);
  assert.equal(f.calls.length, 4);
  const note = {versionId:version.id, revisionKey:stamp, revision:adopted.data.revision,
    shotIds:['shot-1'], atMs:250, text:'Focus on the zipper'};
  assert.equal((await s('/review',note)).data.reviews[0].versionId, version.id);
  await appendFile(path.join(f.directory, 'media', version.id + '.mp4'), Buffer.from([0]));
  const replaced = (await s()).data;
  assert.notEqual(replaced.versions[0].mediaRevision, stamp);
  assert.equal(replaced.reviews[0].revisionKey, stamp);
  assert.equal(f.calls.length, 4);
});

test('lost task receipt resumes with identical upstream idempotency key without resubmitting another version', async (t) => {
  const keys = [];
  const f = await fixture(t, {
    fetchImpl: async (url, opts) => {
      keys.push(opts.headers['Idempotency-Key']);
      if (keys.length === 1) throw Error('timeout');
      return Response.json({ task_id: 'existing_mock' });
    },
  });
  const s = f.session;
  await s();
  await s('/draft', { ...input, revision: 0, storyboard: sample });
  const v = (await s('/versions', { revision: 1, requestId: randomUUID() })).data.versions[0];
  assert.equal(v.status, 'unknown');
  f.restart();
  const recovery = await s(`/versions/${v.id}/refresh`, {});
  assert.equal(recovery.data.versions[0].status, 'queued');
  assert.deepEqual(keys, [v.id, v.id]);
});

test('draft survives malformed or truncated model output and rejects cross-origin and unsafe references before billing', async (t) => {
  let count = 0;
  const f = await fixture(t, {
    fetchImpl: async () => {
      count++;
      return Response.json({ choices: [{ finish_reason: 'length', message: { content: '{' } }] });
    },
  });
  const s = f.session;
  await s();
  await s('/draft', { ...input, revision: 0, storyboard: sample });
  const bad = await s('/storyboard', {
    ...input,
    revision: 1,
    requestId: randomUUID(),
    images: [{ url: 'http://127.0.0.1/private' }],
  });
  assert.equal(bad.res.status, 400);
  const cross = await s(
    '/versions',
    { revision: 1, requestId: randomUUID() },
    { headers: { Origin: 'https://attacker.example' } },
  );
  assert.equal(cross.res.status, 403);
  assert.equal(count, 0);
  const err = await s('/storyboard', { ...input, revision: 1, requestId: randomUUID() });
  assert.equal(err.res.status, 502);
  assert.deepEqual((await s()).data.draft.storyboard, sample);
  assert.equal(count, 1);
});

test('private image upload returns an opaque read-only reference, and local HTTP is not sent as a model input', async (t) => {
  const f = await fixture(t),
    s = f.session;
  await s();
  const bytes = Buffer.from([255, 216, 255, 224, 99, 100]);
  const upload = await s('/references', {
    dataUrl: 'data:image/jpeg;base64,' + bytes.toString('base64'),
  });
  assert.equal(upload.res.status, 200);
  const url = upload.data.url;
  assert.match(url, /references\/[a-f0-9]{64}\.jpg$/);
  const read = await f.handle(new Request('https://shop.example' + url), {});
  assert.deepEqual(Buffer.from(await read.arrayBuffer()), bytes);
  const refs = [{ url }, ...images.slice(1)];
  const saved = await s('/draft', { ...input, images: refs, revision: 0, storyboard: sample });
  assert.equal(saved.res.status, 200);
  const blocked = await s('/versions', { revision: 1, requestId: randomUUID() });
  assert.equal(blocked.res.status, 422);
  assert.equal(f.calls.length, 0);
});

test('concurrent generation clicks and polls reuse a single upstream task', async (t) => {
  let finish,
    started,
    creates = 0;
  const beginning = new Promise((r) => {
    started = r;
  });
  const gate = new Promise((r) => {
    finish = r;
  });
  const f = await fixture(t, {
    fetchImpl: async (url, opts) => {
      creates++;
      started();
      await gate;
      return Response.json({ task_id: 'already_submitted' });
    },
  });
  const s = f.session;
  await s();
  await s('/draft', { ...input, revision: 0, storyboard: sample });
  const req = { revision: 1, requestId: randomUUID() };
  const first = s('/versions', req);
  await beginning;
  const duplicate = await s('/versions', req);
  assert.equal(duplicate.data.versions[0].status, 'submitting');
  const freshClick = await s('/versions', { revision: 2, requestId: randomUUID() });
  assert.equal(freshClick.data.versions.length, 1);
  finish();
  const done = await first;
  assert.equal(done.data.versions[0].status, 'queued');
  assert.equal(creates, 1);
});

test('DeepSeek receives real references, and an explicit unsupported-vision rejection switches to item descriptions', async (t) => {
  const payloads = [];
  const f = await fixture(t, {
    fetchImpl: async (u, opts) => {
      payloads.push(JSON.parse(opts.body));
      if (payloads.length === 1)
        return Response.json(
          { error: { message: 'image_url inputs are not supported by this model' } },
          { status: 400 },
        );
      return Response.json({ choices: [{ message: { content: JSON.stringify(sample) } }] });
    },
  });
  const s = f.session;
  await s();
  const r = await s('/storyboard', { ...input, revision: 0, requestId: randomUUID() });
  assert.equal(r.res.status, 200);
  const pictures = payloads[0].messages
    .at(-1)
    .content.filter((block) => block.type === 'image_url');
  assert.equal(pictures.length, images.length);
  assert.equal(pictures[0].image_url.url, images[0].url);
  assert.equal(typeof payloads[1].messages.at(-1).content, 'string');
  assert.match(r.data.draft.imageInputNote, /参考图说明/);
});

test('bad media bytes can be refetched for the same task and do not create a playable version', async (t) => {
  let submitted = 0,
    downloads = 0;
  const f = await fixture(t, {
    fetchImpl: async (u, opts) => {
      if (opts.method === 'POST') {
        submitted++;
        return Response.json({ task_id: 'keep_task' });
      }
      return Response.json({
        status: 'succeeded',
        progress: 100,
        video_url: 'https://media.example/file',
      });
    },
    openMedia: async () => ({
      body: Readable.from([++downloads === 1 ? Buffer.from('error page') : mp4]),
    }),
  });
  const s = f.session;
  await s();
  await s('/draft', { ...input, revision: 0, storyboard: sample });
  const v = (await s('/versions', { revision: 1, requestId: randomUUID() })).data.versions[0];
  const route = '/versions/' + v.id;
  assert.equal((await s(route + '/refresh', {})).res.status, 502);
  assert.equal((await s(route + '/media')).res.status, 404);
  assert.equal((await s(route + '/refresh', {})).data.versions[0].status, 'succeeded');
  assert.equal(submitted, 1);
});

test('uploaded reference is externally readable by its opaque HTTPS URL and only selected images reach NG', async (t) => {
  const f = await fixture(t),
    s = f.session;
  const first = await s();
  const b = Buffer.from([255, 216, 255, 224, 0, 2, 3, 4]);
  const { data: upload } = await s('/references', {
    dataUrl: 'data:image/jpeg;base64,' + b.toString('base64'),
  });
  const configuration = { ...env, FLOW_VIDEO_PUBLIC_ORIGIN: 'https://shop.example' };
  const refs = [{ url: upload.url }, ...images.slice(1)];
  await s('/draft', { ...input, revision: 0, storyboard: sample, images: refs });
  const req = new Request(base + '/versions', {
    method: 'POST',
    headers: {
      Cookie: first.cookie,
      'Content-Type': 'application/json',
      Origin: 'https://shop.example',
    },
    body: JSON.stringify({ revision: 1, requestId: randomUUID() }),
  });
  const generated = await f.handle(req, configuration);
  assert.equal(generated.status, 200);
  const url = f.calls[0].body.content[0].url;
  assert.equal(url, 'https://shop.example' + upload.url);
  const anonymous = await f.handle(new Request(url), configuration);
  assert.equal(anonymous.status, 200);
  assert.deepEqual(Buffer.from(await anonymous.arrayBuffer()), b);
});

test('missing local cache recovers from the same completed task, and expired provider task remains terminal', async (t) => {
  let submitted = 0,
    expired = false;
  const f = await fixture(t, {
    fetchImpl: async (u, opts) => {
      if (opts.method === 'POST') {
        submitted++;
        return Response.json({ task_id: 'keep_task' });
      }
      return Response.json(
        expired
          ? { status: 'expired' }
          : { status: 'succeeded', video_url: 'https://media.example/mock' },
      );
    },
  });
  const s = f.session;
  await s();
  await s('/draft', { ...input, revision: 0, storyboard: sample });
  const v = (await s('/versions', { revision: 1, requestId: randomUUID() })).data.versions[0];
  const route = '/versions/' + v.id + '/refresh';
  await s(route, {});
  await rm(path.join(f.directory, 'media', v.id + '.mp4'));
  assert.equal((await s()).data.versions[0].status, 'running');
  assert.equal((await s(route, {})).data.versions[0].status, 'succeeded');
  await rm(path.join(f.directory, 'media', v.id + '.mp4'));
  await s();
  expired = true;
  assert.equal((await s(route, {})).data.versions[0].status, 'expired');
  assert.equal((await s(route, {})).data.versions[0].status, 'expired');
  assert.equal(submitted, 1);
});
