import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { randomUUID } from 'node:crypto';
import { registerHooks } from 'node:module';
import sample from '../server/video-storyboard/bagsmart-10s.mjs';

// Isolate both credentials at import time, even if this checkout was packaged with one.
const fixtureModule = 'data:text/javascript,export const bundledDeepseekKey="bundled-chat-fixture",bundledNiguangKey="bundled-video-fixture";';
const keyHook = registerHooks({
  resolve(specifier, context, next) {
    return specifier === './video-generation-key.mjs'
      ? { url: fixtureModule, shortCircuit: true }
      : next(specifier, context);
  },
});
let createVideoGenerationHandler;
try {
  ({ createVideoGenerationHandler } = await import('../server/video-generation.mjs'));
} finally {
  keyHook.deregister();
}
const officialChat = 'https://api.deepseek.com/chat/completions';
const ngVideo = 'https://api.niguang.net/v1/video/generations';
const base = 'https://shop.example/api/video-generation/listing/amazon/FC-01';
const env = { DEEPSEEK_API_KEY: 'official-chat-test-only', NIGUANG_API_KEY: 'ng-video-test-only' };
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
function session(handle, endpoint = base, environment = env) {
  let cookie = '';
  return async (route = '', body, options = {}) => {
    const request = new Request(endpoint + route, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: new URL(endpoint).origin,
        ...(cookie ? { Cookie: cookie } : {}),
        ...options.headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const res = await handle(request, environment);
    const fresh = res.headers.get('set-cookie')?.split(';')[0];
    if (fresh) cookie = fresh;
    return {
      res,
      cookie,
      data: res.headers.get('content-type')?.includes('json') ? await res.json() : null,
    };
  };
}
async function fixture(t, { replyToChat = () => sample, ...overrides } = {}) {
  const directory = await mkdtemp(path.join(tmpdir(), 'fc-video-test-'));
  const calls = [];
  let taskRead = 0;
  const options = {
    directory,
    fetchImpl: async (url, opts) => {
      const body = opts.body ? JSON.parse(opts.body) : null;
      calls.push({ url, opts, body });
      if (url === officialChat && opts.method === 'POST')
        return Response.json({
          choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(replyToChat(body)) } }],
        });
      if (url === ngVideo && opts.method === 'POST') return Response.json({ data: { task_id: 'task_mock' } });
      assert.equal(url, ngVideo + '/task_mock');
      assert.equal(opts.method, 'GET');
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
  assert.equal(f.calls[0].body.model, 'deepseek-flash');
  assert.equal(f.calls[0].url, officialChat);
  assert.ok(f.calls[0].opts.headers.Authorization === 'Bearer ' + env.DEEPSEEK_API_KEY);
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
  assert.equal(f.calls[1].url, ngVideo);
  assert.ok(f.calls[1].opts.headers.Authorization === 'Bearer ' + env.NIGUANG_API_KEY);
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
  for (const poll of f.calls.slice(2)) {
    assert.equal(poll.url, ngVideo + '/task_mock');
    assert.ok(poll.opts.headers.Authorization === 'Bearer ' + env.NIGUANG_API_KEY);
  }
});

for (const entry of ['listing', 'promotion']) {
  for (const [platform, ratio] of [['amazon', '16:9'], ['tiktok', '9:16']]) {
    test(`${entry} / ${platform}: create and replace one shot with DeepSeek, then send the edited cut to NG`, async t => {
      const board = { ...structuredClone(sample), ratio };
      const revised = { ...board.shots[1], action: '松手后留在同一机位，保持一秒。' };
      const replies = [board, { replacements: [{ shotNumber: 2, shot: revised }] }];
      const f = await fixture(t, { replyToChat: () => replies.shift() });
      const s = session(f.handle, `https://shop.example/api/video-generation/${entry}/${platform}/FC-01`);
      await s();
      const common = { ...input, ratio };
      const first = await s('/storyboard', { ...common, revision: 0, requestId: randomUUID() });
      assert.equal(first.res.status, 200, JSON.stringify(first.data));
      assert.deepEqual(first.data.draft.storyboard, board);
      const next = await s('/storyboard', {
        ...common, revision: 1, requestId: randomUUID(), storyboard: first.data.draft.storyboard,
        feedback: '仅修改第二镜的离手动作。', targetShots: [2],
      });
      assert.equal(next.res.status, 200, JSON.stringify(next.data));
      const expected = structuredClone(board);
      expected.shots[1] = revised;
      assert.deepEqual(next.data.draft.storyboard, expected);
      assert.equal(f.calls.length, 2);
      for (const call of f.calls) {
        assert.equal(call.url, officialChat);
        assert.equal(call.opts.method, 'POST');
        assert.ok(call.opts.headers.Authorization === 'Bearer ' + env.DEEPSEEK_API_KEY);
        assert.equal(call.body.model, 'deepseek-flash');
        assert.equal(call.body.stream, false);
        assert.deepEqual(call.body.response_format, { type: 'json_object' });
      }
      assert.match(JSON.stringify(f.calls[1].body.messages), /仅修改第二镜的离手动作/);
      const movie = await s('/versions', { revision: 2, requestId: randomUUID() });
      assert.equal(movie.res.status, 200, JSON.stringify(movie.data));
      assert.equal(f.calls.length, 3);
      const video = f.calls[2];
      assert.equal(video.url, ngVideo);
      assert.equal(video.opts.method, 'POST');
      assert.ok(video.opts.headers.Authorization === 'Bearer ' + env.NIGUANG_API_KEY);
      assert.equal(video.body.model, 'ng-h3-dto');
      assert.equal(video.body.ratio, ratio);
      assert.ok(video.body.prompt.includes(revised.action));
    });
  }
}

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

test('local product images reach official DeepSeek as data URIs; NG requires a public URL', async (t) => {
  const f = await fixture(t),
    s = session(f.handle, base.replace('https://shop.example', 'http://127.0.0.1:43220'));
  await s();
  const bytes = await readFile(new URL('../studio/thumbs/p01.jpg', import.meta.url));
  const expectedImage = 'data:image/jpeg;base64,' + bytes.toString('base64');
  const upload = await s('/references', {
    dataUrl: expectedImage,
  });
  assert.equal(upload.res.status, 200);
  const url = upload.data.url;
  assert.match(url, /references\/[a-f0-9]{64}\.jpg$/);
  const read = await f.handle(new Request('https://shop.example' + url), {});
  assert.deepEqual(Buffer.from(await read.arrayBuffer()), bytes);
  const refs = [{ url }, {url:'/studio/thumbs/p01.jpg'}, ...images.slice(2)];
  const created = await s('/storyboard', { ...input, images: refs, revision: 0, requestId:randomUUID() });
  assert.equal(created.res.status, 200, JSON.stringify(created.data));
  const [chat]=f.calls;
  assert.equal(chat.url,officialChat);
  const pictures=chat.body.messages.at(-1).content.filter(block=>block.type==='image_url');
  assert.ok(pictures[0].image_url.url === expectedImage);
  assert.ok(pictures[1].image_url.url === expectedImage);
  assert.equal(pictures[2].image_url.url,images[2].url);
  assert.equal(created.data.draft.images[0].url,url);
  const blocked = await s('/versions', { revision: 1, requestId: randomUUID() });
  assert.equal(blocked.res.status, 422);
  assert.equal(f.calls.length, 1);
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
      assert.equal(u, officialChat);
      assert.ok(opts.headers.Authorization === 'Bearer ' + env.DEEPSEEK_API_KEY);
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
  assert.equal(payloads.length, 2);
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

test('same-origin HTTPS supplies first-party reference URLs to both models without public-origin configuration', async (t) => {
  const f = await fixture(t);
  const s = f.session;
  await s();
  const jpeg = Buffer.from([255, 216, 255, 224, 42]);
  const { data: upload } = await s('/references', {
    dataUrl: 'data:image/jpeg;base64,' + jpeg.toString('base64'),
  });
  const refs = [
    { url: upload.url },
    { url: 'https://shop.example/studio/thumbs/p01.jpg' },
    ...images.slice(2),
  ];
  const generated = await s('/storyboard', {
    ...input,
    images: refs,
    revision: 0,
    requestId: randomUUID(),
  });
  assert.equal(generated.res.status, 200);
  const upstreamImages = f.calls[0].body.messages
    .at(-1)
    .content.filter((row) => row.type === 'image_url');
  assert.equal(upstreamImages[0].image_url.url, 'https://shop.example' + upload.url);
  assert.equal(upstreamImages[1].image_url.url, 'https://shop.example/studio/thumbs/p01.jpg');
  const submitted = await s('/versions', { revision: 1, requestId: randomUUID() });
  assert.equal(submitted.res.status, 200);
  assert.deepEqual(
    f.calls[1].body.content.slice(0, 2).map((row) => row.url),
    upstreamImages.slice(0, 2).map((row) => row.image_url.url),
  );
});

test('unverified origins, localhost and private network identifiers cannot supply NG video reference URLs', async (t) => {
  const f = await fixture(t);
  const refs = [{ url: '/studio/thumbs/p01.jpg' }, ...images.slice(1)];
  for (const host of [
    'http://127.0.0.1:43220',
    'https://127.0.0.1',
    'https://192.168.2.5',
    'https://[::1]',
    'https://printer.home.arpa',
    'https://app.internal',
    'https://shop.local.',
  ]) {
    const s = session(f.handle, base.replace('https://shop.example', host));
    await s();
    const saved=await s('/draft', {...input, images:refs, revision:0, storyboard:sample});
    assert.equal(saved.res.status,200);
    const r = await s('/versions', {revision:1,requestId:randomUUID()});
    assert.equal(r.res.status, 422, host);
  }
  const saved=await f.session('/draft',{...input,images:refs,revision:0,storyboard:sample});
  assert.equal(saved.res.status,200);
  const missing = await f.handle(
    new Request(base + '/versions', {
      method: 'POST',
      headers: { 'content-type': 'application/json',Cookie:saved.cookie },
      body: JSON.stringify({ revision: 1, requestId: randomUUID() }),
    }),
    env,
  );
  assert.equal(missing.status, 422);
  assert.equal(f.calls.length, 0);
});

test('official DeepSeek and NG independently select explicit or bundled test credentials', async t => {
  const f=await fixture(t);
  for (const [environment,chatKey,videoKey] of [
    [{}, 'bundled-chat-fixture', 'bundled-video-fixture'],
    [{DEEPSEEK_API_KEY:' ',NIGUANG_API_KEY:''}, 'bundled-chat-fixture', 'bundled-video-fixture'],
    [{DEEPSEEK_API_KEY:' official-override '}, 'official-override', 'bundled-video-fixture'],
    [{NIGUANG_API_KEY:' ng-override '}, 'bundled-chat-fixture', 'ng-override'],
  ]) {
    const s=session(f.handle,base,environment);
    const empty=await s();
    assert.equal(empty.data.storyboardConfigured,true);
    assert.equal(empty.data.videoConfigured,true);
    const first=await s('/storyboard',{...input,revision:0,requestId:randomUUID()});
    assert.equal(first.res.status,200);
    assert.ok(f.calls.at(-1).opts.headers.Authorization === 'Bearer '+chatKey);
    const movie=await s('/versions',{revision:1,requestId:randomUUID()});
    assert.equal(movie.res.status,200);
    assert.ok(f.calls.at(-1).opts.headers.Authorization === 'Bearer '+videoKey);
  }
});
