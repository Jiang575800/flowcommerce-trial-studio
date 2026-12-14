import { randomUUID } from 'node:crypto';
import { bundledNiguangKey } from './video-generation-key.mjs';
import path from 'node:path';
import { stat } from 'node:fs/promises';
import { createGenerationStore, digest, fault } from './video-generation-store.mjs';
import {
  buildStoryboardMessages,
  parseStoryboardResponse,
  validateStoryboard,
  compileVideoPrompt,
} from './video-storyboard.mjs';
import {
  referenceUrl,
  serveReference,
  storeReference,
  videoGenerationBodyLimit,
} from './video-generation-references.mjs';
import { cacheVideo, serveVideo } from './video-generation-media.mjs';
export {
  videoGenerationBodyLimit,
  VIDEO_GENERATION_BODY_LIMIT,
} from './video-generation-references.mjs';

const prefix = '/api/video-generation/';
const host = 'https://api.niguang.net';
const ratios = ['16:9', '9:16'];
const terminal = new Set(['failed', 'cancelled', 'expired']);
const uuid = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
const json = (data, status = 200) =>
  Response.json(data, {
    status,
    headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' },
  });
const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
function input(condition, message) {
  if (!condition) throw fault(400, message);
}
function limitedText(value, limit) {
  input(typeof value === 'string' && value.length <= limit, '文字长度或格式无效。');
  return value;
}
function checkRevision(state, revision) {
  if (!Number.isSafeInteger(revision) || state.revision !== revision)
    throw fault(409, '该工作区已更新，请刷新后再提交。');
}
function configuredKey(env) {
  return (env.NIGUANG_API_KEY ?? bundledNiguangKey).trim();
}
function key(env) {
  const value = configuredKey(env);
  if (!value) throw fault(503, '服务端尚未配置拟光密钥。');
  return value;
}
function findVersion(state, id) {
  const v = state.versions.find((v) => v.id === id);
  if (!v) throw fault(404, '找不到此版本。');
  return v;
}
function draftInput(body, env, platform) {
  input(
    record(body.product) &&
      typeof body.product.name === 'string' &&
      body.product.name.trim() &&
      JSON.stringify(body.product).length < 65536,
    '需要当前商品的名称和资料。',
  );
  const duration = body.duration,
    ratio = body.ratio || body.storyboard?.ratio || (platform === 'amazon' ? '16:9' : '9:16');
  input(
    Number.isInteger(duration) && duration >= 3 && duration <= 30,
    '新视频总时长为 3–30 整秒。',
  );
  input(ratios.includes(ratio), '请选择可用的视频画幅。');
  const refs = body.images || [];
  input(Array.isArray(refs) && refs.length <= 9, '最多支持 9 张参考图。');
  const images = refs.map((item) => {
    const image = typeof item === 'string' ? { url: item } : item;
    input(record(image), '图片格式无效。');
    return {
      url: referenceUrl(image.url, env),
      label: limitedText(image.label || '', 240),
      description: limitedText(image.description || '', 2400),
    };
  });
  return {
    product: body.product,
    images,
    duration,
    ratio,
    requirements: limitedText(body.requirements || '', 12000),
    feedback: limitedText(body.feedback || '', 12000),
    storyboard: body.storyboard || null,
  };
}
const boardOptions = (draft) => ({
  duration: draft.duration,
  ratio: draft.ratio,
  referenceCount: draft.images.length,
});
function publicState(state, base, env) {
  return {
    revision: state.revision,
    draft: state.draft,
    adoptedId: state.adoptedId,
    ...(state.reviews ? {reviews:state.reviews} : {}),
    configured: Boolean(configuredKey(env)),
    versions: state.versions.map((v) => ({
      id: v.id,
      createdAt: v.createdAt,
      ...(v.mediaRevision ? {mediaRevision:v.mediaRevision} : {}),
      duration: v.draft.duration,
      ratio: v.draft.ratio,
      storyboard: v.draft.storyboard,
      draft: v.draft,
      feedback: v.draft.feedback,
      status: v.status,
      progress: v.progress,
      error: v.error || null,
      mediaUrl: v.status === 'succeeded' ? `${base}/versions/${v.id}/media` : null,
      downloadUrl: v.status === 'succeeded' ? `${base}/versions/${v.id}/download` : null,
    })),
  };
}
function pollState(status) {
  return {
    queued: 'queued',
    pending: 'queued',
    running: 'running',
    processing: 'running',
    succeeded: 'succeeded',
    failed: 'failed',
    canceled: 'cancelled',
    cancelled: 'cancelled',
    expired: 'expired',
  }[status];
}
async function parseBody(request, path) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || ''))
    throw fault(415, '请使用 JSON 请求。');
  const buf = await request.arrayBuffer();
  if (buf.byteLength > videoGenerationBodyLimit(path)) throw fault(413, '请求正文过大。');
  let body;
  try {
    body = JSON.parse(new TextDecoder().decode(buf));
  } catch {
    throw fault(400, 'JSON 请求无效。');
  }
  input(record(body), '请求须为 JSON 对象。');
  return body;
}
async function callProvider(
  fetcher,
  env,
  route,
  { method = 'GET', body, idem, chat = false } = {},
) {
  let resp;
  try {
    resp = await fetcher(host + route, {
      method,
      redirect: 'error',
      signal: AbortSignal.timeout(chat ? 480000 : 25000),
      headers: {
        Accept: 'application/json',
        Authorization: 'Bearer ' + key(env),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(idem ? { 'Idempotency-Key': idem } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw fault(502, '拟光网络请求未得到确认。');
  }
  if (!resp.ok) {
    const err = fault(
      502,
      `拟光返回 HTTP ${resp.status}。${chat ? '分镜草稿已保留。' : '请检查服务配置及任务状态。'}`,
    );
    err.rejected =
      resp.status >= 400 && resp.status < 500 && ![408, 409, 425, 429].includes(resp.status);
    if (chat && [400, 415, 422].includes(resp.status)) {
      let detail;
      try {
        detail = await resp.json();
      } catch {}
      const explanation = String(detail?.error?.message || detail?.message || '');
      err.unsupportedImages =
        /(?:image[_ -]?url|image inputs?|vision|multimodal|图片输入|图像输入|视觉|多模态)/i.test(
          explanation,
        ) &&
        /(?:not supported|unsupported|does not support|only supports? text|only text|不支持|仅支持文本|不接受)/i.test(
          explanation,
        );
    } else await resp.body?.cancel().catch(() => {});
    throw err;
  }
  let value;
  try {
    value = await resp.json();
  } catch {
    throw fault(502, '拟光回复不是有效 JSON。');
  }
  if (!record(value)) throw fault(502, '拟光回复格式无效。');
  return record(value.data) ? { ...value, ...value.data } : value;
}

export function createVideoGenerationHandler({
  directory,
  fetchImpl = globalThis.fetch,
  openMedia,
  now = () => Date.now(),
} = {}) {
  let store, root;
  const active = new Map();
  function inspectReceipt(scope, id, fingerprint) {
    const previous = store.receipt(scope, id);
    if (!previous) return null;
    if (previous.fingerprint !== fingerprint) throw fault(409, '同一请求编号不能用于不同内容。');
    if (previous.status === 'failed')
      throw fault(422, previous.error || '分镜尝试失败，草稿已保留。');
    return previous;
  }
  // The catalog and generated media may be restored separately from backup.
  // A cached file disappearing must not leave a permanent broken player.
  async function inspectWorkspace(scope, listing) {
    const state = store.get(scope);
    const mediaRevisions = new Map();
    for (const v of state.versions.filter((item) => item.status === 'succeeded')) {
      try {
        const file = await stat(path.join(root, 'media', v.id + '.mp4'));
        // Distinguish even a restored file under the original version ID, without hashing the full MP4 on every read.
        if (listing) mediaRevisions.set(v.id, digest([v.id, file.size, file.mtimeMs, file.ctimeMs].join('/')));
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        store.change(scope, (current) => {
          const missing = findVersion(current, v.id);
          if (missing.status === 'succeeded') {
            missing.status = 'running';
            missing.progress = null;
            missing.error = '本机缓存缺失，可续查原任务恢复成片。';
          }
        });
      }
    }
    const latest = store.get(scope);
    if (listing) for (const v of latest.versions) v.mediaRevision = mediaRevisions.get(v.id);
    return latest;
  }
  async function makeBoard(scope, platform, body, env) {
    key(env);
    input(uuid.test(body.requestId), '缺少有效的请求编号。');
    const fingerprint = digest(JSON.stringify(['storyboard', body]));
    const previous = inspectReceipt(scope, body.requestId, fingerprint);
    if (previous) {
      if (previous.status === 'pending') throw fault(409, '同一分镜请求已提交，请稍后刷新草稿。');
      return;
    }
    const draft = draftInput(body, env, platform),
      opts = boardOptions(draft);
    const previousStoryboard = draft.storyboard;
    if (body.targetShots !== undefined)
      input(
        Array.isArray(body.targetShots) &&
          body.targetShots.length <= 100 &&
          body.targetShots.every((i) => Number.isSafeInteger(i) && i >= 1),
        '待修改镜号无效。',
      );
    const revisionShotNumbers = body.targetShots || [];
    const visionMode = env.FLOW_VIDEO_CHAT_VISION || 'auto';
    const visionEnabled = !!draft.images.length && visionMode !== '0';
    const images = visionEnabled
      ? draft.images.map((img) => ({ ...img, url: referenceUrl(img.url, env, true) }))
      : draft.images;
    const messagesFor = (enabled) =>
      buildStoryboardMessages({
        ...draft,
        images,
        platform,
        previousStoryboard,
        revisionNotes: draft.feedback,
        revisionShotNumbers,
        visionEnabled: enabled,
      });
    const messages = messagesFor(visionEnabled);
    if (draft.images.length && !visionEnabled)
      draft.imageInputNote = '本轮分镜按服务配置使用参考图说明；生成视频时仍发送所选原图。';
    store.change(scope, (state) => {
      checkRevision(state, body.revision);
      store.beginReceipt(scope, body.requestId, fingerprint);
    });
    try {
      const chat = (messages) =>
        callProvider(fetchImpl, env, '/v1/chat/completions', {
          method: 'POST',
          chat: true,
          body: {
            model: env.NIGUANG_CHAT_MODEL || 'deepseek-v4-flash',
            messages,
            // A complete 30-second shot plan can exceed the default 8K text output.
            max_tokens: 32768,
            stream: false,
            response_format: { type: 'json_object' },
          },
        });
      let result;
      try {
        result = await chat(messages);
      } catch (error) {
        if (!visionEnabled || visionMode !== 'auto' || !error.unsupportedImages) throw error;
        result = await chat(messagesFor(false));
        draft.imageInputNote =
          '该分镜通道不支持图片输入，本轮按参考图说明和商品资料编写；生成视频时仍发送所选原图。';
      }
      const choice = result.choices?.[0];
      if (choice?.finish_reason === 'length')
        throw fault(502, '分镜超过模型输出长度，原稿已保留。');
      if (!choice?.message?.content) throw fault(502, '分镜模型没有返回正文。');
      draft.storyboard = parseStoryboardResponse(choice.message.content, {
        ...opts,
        previousStoryboard,
        revisionShotNumbers,
      });
      store.change(scope, (state) => {
        checkRevision(state, body.revision);
        state.draft = draft;
        state.revision++;
        store.finishReceipt(scope, body.requestId, 'done');
      });
    } catch (error) {
      const message =
        error.code === 'invalid_storyboard'
          ? `生成的分镜未通过校验：${error.message}`
          : error.status
            ? error.message
            : '创作模型请求失败，原稿已保留。';
      store.finishReceipt(scope, body.requestId, 'failed', message);
      throw fault(error.status || 422, message);
    }
  }
  function videoBody(draft, env) {
    input(draft.images.length > 0, '请至少选择一张当前商品的参考图。');
    return {
      model: 'ng-h3-dto',
      prompt: compileVideoPrompt(draft.storyboard, boardOptions(draft)),
      duration: draft.duration,
      resolution: '768p',
      ratio: draft.ratio,
      generate_audio: true,
      content: draft.images.map((image) => ({
        url: referenceUrl(image.url, env, true),
        role: 'reference_image',
      })),
    };
  }
  async function submitVersion(scope, version, env) {
    const reply = await callProvider(fetchImpl, env, '/v1/video/generations', {
      method: 'POST',
      body: version.payload,
      idem: version.id,
    });
    if (typeof reply.task_id !== 'string' || !/^[-a-zA-Z0-9_:.]{1,180}$/.test(reply.task_id))
      throw fault(502, '拟光未返回可续查的任务号。');
    store.change(scope, (state) => {
      const v = findVersion(state, version.id);
      if (!v.taskId) {
        v.taskId = reply.task_id;
        v.status = 'queued';
        v.error = null;
      }
    });
  }
  async function submitOrMark(scope, version, env) {
    try {
      await submitVersion(scope, version, env);
    } catch (error) {
      store.change(scope, (state) => {
        const v = findVersion(state, version.id);
        if (!v.taskId) {
          v.status = error.rejected ? 'failed' : 'unknown';
          v.error = error.rejected ? error.message : '提交回执未确认，可用原版本和同一幂等键续查。';
        }
      });
    }
  }
  async function singleFlight(id, fn) {
    if (active.has(id)) return active.get(id);
    const promise = Promise.resolve()
      .then(fn)
      .finally(() => active.delete(id));
    active.set(id, promise);
    return promise;
  }
  async function makeVersion(scope, body, env) {
    key(env);
    input(uuid.test(body.requestId), '缺少有效的生成请求编号。');
    const fingerprint = digest(JSON.stringify(['version', body.revision]));
    if (inspectReceipt(scope, body.requestId, fingerprint)) return;
    const version = store.change(scope, (state) => {
      checkRevision(state, body.revision);
      if (!state.draft?.storyboard) throw fault(400, '请先保存完整分镜。');
      const payload = videoBody(state.draft, env);
      const fingerprintOfPayload = digest(JSON.stringify(payload));
      const twin = state.versions.find(
        (v) =>
          v.payloadHash === fingerprintOfPayload &&
          ['submitting', 'queued', 'running', 'unknown'].includes(v.status),
      );
      store.beginReceipt(scope, body.requestId, fingerprint);
      store.finishReceipt(scope, body.requestId, 'done');
      if (twin) return null;
      const v = {
        id: randomUUID(),
        draftRevision: state.revision,
        draft: state.draft,
        payload,
        payloadHash: fingerprintOfPayload,
        status: 'submitting',
        progress: null,
        createdAt: new Date(now()).toISOString(),
      };
      state.versions.push(v);
      state.revision++;
      return v;
    });
    if (version) await singleFlight(version.id, () => submitOrMark(scope, version, env));
  }
  async function refresh(scope, id, env) {
    const v = findVersion(store.get(scope), id);
    if (terminal.has(v.status)) return;
    if (v.status === 'succeeded') {
      try {
        await stat(path.join(root, 'media', id + '.mp4'));
        return;
      } catch {}
    }
    key(env);
    await singleFlight(id, async () => {
      if (!v.taskId) {
        await submitOrMark(scope, v, env);
        return;
      }
      const row = await callProvider(
        fetchImpl,
        env,
        '/v1/video/generations/' + encodeURIComponent(v.taskId),
      );
      if (row.task_id && row.task_id !== v.taskId) throw fault(502, '拟光回执的任务号不匹配。');
      const status = pollState(row.status);
      if (typeof status !== 'string') throw fault(502, '拟光返回了未知任务状态，可稍后续查。');
      if (status === 'succeeded') {
        if (typeof row.video_url !== 'string' || !row.video_url)
          throw fault(502, '成片地址尚未返回，可稍后续查。');
        try {
          await cacheVideo(root, id, row.video_url, openMedia);
        } catch {
          throw fault(502, '成片缓存暂未完成，可续查原任务。');
        }
      }
      store.change(scope, (state) => {
        const current = findVersion(state, id);
        if (current.status === 'succeeded' || terminal.has(current.status)) return;
        current.status = status;
        current.error =
          status === 'expired'
            ? '拟光原任务已过期。历史分镜已保留，可手动重新生成。'
            : terminal.has(status)
              ? '拟光任务已结束，未生成可用成片。'
              : null;
        current.progress =
          Number.isFinite(row.progress) && row.progress >= 0 && row.progress <= 100
            ? row.progress
            : null;
      });
    });
  }
  async function handle(request, env = process.env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith(prefix)) return null;
    let cookie;
    try {
      if (!store) {
        root = path.resolve(directory || env.FLOW_VIDEO_DATA_DIR || '.demo-data/video-generation');
        store = createGenerationStore(root);
      }
      const parts = url.pathname.slice(prefix.length).split('/').map(decodeURIComponent);
      if (parts[0] === 'references' && parts.length === 2)
        return await serveReference(request, root, parts[1]);
      const [entry, platform, pid, ...action] = parts;
      if (
        !['listing', 'promotion'].includes(entry) ||
        !['amazon', 'tiktok'].includes(platform) ||
        !pid ||
        pid.length > 160 ||
        /[\x00-\x1f/\\]/.test(pid)
      )
        throw fault(404, '视频工作区不存在。');
      if (
        request.method === 'POST' &&
        (request.headers.get('sec-fetch-site') === 'cross-site' ||
          (request.headers.has('origin') && request.headers.get('origin') !== url.origin))
      )
        throw fault(403, '来源无效。');
      const session = store.session(request.headers.get('cookie'));
      if (session.token)
        cookie = `fc_video_session=${session.token}; Path=/api/video-generation/; HttpOnly; SameSite=Strict; Max-Age=31536000${url.protocol === 'https:' ? '; Secure' : ''}`;
      const scope = JSON.stringify([session.id, entry, platform, pid]),
        base = prefix + [entry, platform, encodeURIComponent(pid)].join('/');
      let response;
      if (!action.length && request.method === 'GET')
        response = json(publicState(await inspectWorkspace(scope, entry === 'listing'), base, env));
      else if (
        action.length === 3 &&
        action[0] === 'versions' &&
        ['media', 'download'].includes(action[2]) &&
        ['GET', 'HEAD'].includes(request.method)
      ) {
        response = await serveVideo(
          request,
          root,
          findVersion(store.get(scope), action[1]),
          action[2] === 'download',
        );
      } else {
        if (request.method !== 'POST') throw fault(405, '该操作需要 POST。');
        const body = await parseBody(request, url.pathname),
          route = action.join('/');
        if (route === 'references')
          response = json(await storeReference(root, session.id, body.dataUrl));
        else if (route === 'draft') {
          const draft = draftInput(body, env, platform);
          validateStoryboard(draft.storyboard, boardOptions(draft));
          store.change(scope, (state) => {
            checkRevision(state, body.revision);
            if (state.draft?.imageInputNote) draft.imageInputNote = state.draft.imageInputNote;
            state.draft = draft;
            state.revision++;
          });
        } else if (route === 'storyboard') await makeBoard(scope, platform, body, env);
        else if (route === 'versions') await makeVersion(scope, body, env);
        else if (action.length === 3 && action[0] === 'versions' && action[2] === 'refresh')
          await refresh(scope, action[1], env);
        else if (route === 'review' && entry === 'listing')
          store.change(scope, (state) => {
            checkRevision(state, body.revision);
            const {versionId, atMs, shotIds} = body;
            const text = limitedText(body.text, 2000).trim();
            const revisionKey = limitedText(body.revisionKey, 512);
            input(text && revisionKey && Number.isSafeInteger(atMs) && atMs >= 0 && atMs <= 86400000, '请核对时间和意见。');
            input(Array.isArray(shotIds) && shotIds.length > 0 && shotIds.length <= 256 &&
              new Set(shotIds).size === shotIds.length, '请选择镜头。');
            const version = versionId === 'original' ? null : findVersion(state, versionId);
            if (version) input(version.status === 'succeeded', '请先选择已完成的视频。');
            input(shotIds.every(id => typeof id === 'string' && (version ?
              /^shot-[1-9]\d*$/.test(id) && Number(id.slice(5)) <= version.draft.storyboard.shots.length :
              /^frame-[\w-]{1,90}$/.test(id))), '请核对当前成片的镜头。');
            state.reviews ??= [];
            state.reviews.unshift({id:randomUUID(), versionId, revisionKey, atMs, shotIds, text});
            state.revision++;
          });
        else if (route === 'adopt')
          store.change(scope, (state) => {
            checkRevision(state, body.revision);
            if (
              body.versionId !== 'original' &&
              findVersion(state, body.versionId).status !== 'succeeded'
            )
              throw fault(409, '只能采纳已完成的视频。');
            state.adoptedId = body.versionId;
            state.revision++;
          });
        else throw fault(404, '视频接口不存在。');
        response ??= json(publicState(entry === 'listing' ? await inspectWorkspace(scope, true) : store.get(scope), base, env));
      }
      if (cookie) response.headers.set('Set-Cookie', cookie);
      return response;
    } catch (error) {
      const known = error.code === 'invalid_storyboard' || error.status;
      const response = json(
        { error: known ? error.message : '视频服务暂时无法处理请求。' },
        error.status || (error.code === 'invalid_storyboard' ? 422 : 500),
      );
      if (cookie) response.headers.set('Set-Cookie', cookie);
      return response;
    }
  }
  handle.close = () => store?.close();
  return handle;
}
