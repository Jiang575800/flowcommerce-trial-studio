import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {createVideoGenerationHandler, videoGenerationBodyLimit} from './video-generation.mjs';

// Used by both Node entry points, including the public CloudBase demo.
export function createVideoHttpHandler({localAccess, env = process.env, ...options} = {}) {
  const handle = createVideoGenerationHandler(options);
  async function serveVideo(req, res) {
    if (!req.url?.startsWith('/api/video-generation/')) return false;
    const controller = new AbortController();
    req.once('aborted', () => controller.abort());
    res.once('close', () => { if (!res.writableEnded) controller.abort(); });
    let local;
    const fail = (status, message) => {
      res.writeHead(status, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...local?.headers});
      res.end(JSON.stringify({error: message, message}));
      return true;
    };
    try {
      local = localAccess?.inspect(req);
      if (local?.status === 204) {
        res.writeHead(204, {...local.headers, 'Cache-Control': 'no-store'});
        res.end();
        return true;
      }
      if (local?.status) {
        req.resume();
        return fail(local.status, '本机视频连接无效，请重新打开项目页面。');
      }
      const limit = videoGenerationBodyLimit(new URL(req.url, 'http://localhost').pathname);
      const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
      if (hasBody && Number(req.headers['content-length']) > limit) {
        req.resume();
        return fail(413, '分镜请求过大，请减少素材说明或图片大小。');
      }
      const chunks = [];
      let size = 0;
      if (hasBody) {
        for await (const chunk of req.iterator({destroyOnReturn: false})) {
          size += chunk.length;
          if (size > limit) {
            req.resume();
            return fail(413, '分镜请求过大，请减少素材说明或图片大小。');
          }
          chunks.push(chunk);
        }
      }
      const secure = req.socket.encrypted || req.headers['x-forwarded-proto']?.split(',')[0].trim() === 'https';
      const base = local?.origin || env.FLOW_VIDEO_PUBLIC_ORIGIN || `${secure ? 'https' : 'http'}://${req.headers.host}`;
      const request = new Request(new URL(req.url, base), {
        method: req.method, headers: req.headers, signal: controller.signal,
        body: hasBody ? Buffer.concat(chunks) : undefined,
      });
      const response = await handle(request, env, local);
      if (!response) return fail(404, '视频接口不存在。');
      const headers = Object.fromEntries(response.headers);
      if (local) {
        delete headers.vary;
        Object.assign(headers, local.headers);
      }
      res.writeHead(response.status, headers);
      if (response.body) await pipeline(Readable.fromWeb(response.body), res);
      else res.end();
      return true;
    } catch {
      if (res.headersSent || res.destroyed) {
        if (!res.writableEnded) res.destroy();
        return true;
      }
      return fail(500, '视频服务暂时无法处理该请求。');
    }
  }
  serveVideo.close = handle.close;
  return serveVideo;
}
