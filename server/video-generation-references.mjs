import path from 'node:path';
import { mkdir, readFile, writeFile, link, unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { isIP } from 'node:net';
import { digest, fault } from './video-generation-store.mjs';

const prefix = '/api/video-generation/references/';
const types = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const tokenPattern = /^[a-f0-9]{64}\.(jpg|png|webp)$/;
const staticImage = /^\/?studio\/thumbs\/p\d{1,3}\.(?:jpg|png|webp)$/i;
const megabyte = 1024 * 1024;
export const VIDEO_GENERATION_BODY_LIMIT = megabyte;
export function videoGenerationBodyLimit(pathname) {
  return pathname.endsWith('/references') ? 6 * megabyte : megabyte;
}

export async function storeReference(directory, owner, value) {
  const match =
    typeof value === 'string' &&
    /^data:image\/(jpeg|png|webp);base64,([a-z0-9+/]+={0,2})$/i.exec(value);
  if (!match) throw fault(400, '请选择 JPEG、PNG 或 WebP 商品图。');
  const bytes = Buffer.from(match[2], 'base64');
  if (!bytes.length || bytes.length > 4 * megabyte) throw fault(413, '每张参考图上限为 4 MiB。');
  const ext = bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))
    ? 'jpg'
    : bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      ? 'png'
      : bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP'
        ? 'webp'
        : null;
  if (!ext || types[ext] !== `image/${match[1].toLowerCase()}`)
    throw fault(400, '参考图文件格式不符。');
  const token = digest(owner + ':' + digest(bytes)) + '.' + ext;
  const dir = path.join(directory, 'references');
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const target = path.join(dir, token),
    temp = path.join(dir, randomUUID() + '.part');
  await writeFile(temp, bytes, { flag: 'wx', mode: 0o600 });
  try {
    await link(temp, target);
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
  } finally {
    await unlink(temp).catch(() => {});
  }
  return { url: prefix + token, previewUrl: prefix + token };
}

async function readReference(directory, token) {
  if (!tokenPattern.test(token)) throw fault(404, '参考图不存在。');
  try {
    return await readFile(path.join(directory, 'references', token));
  } catch {
    throw fault(404, '参考图不存在。');
  }
}

export async function serveReference(request, directory, token) {
  if (!['GET', 'HEAD'].includes(request.method)) throw fault(405, '参考图仅支持读取。');
  const bytes = await readReference(directory, token);
  return new Response(request.method === 'HEAD' ? null : bytes, {
    headers: {
      'Content-Type': types[token.split('.')[1]],
      'Content-Length': String(bytes.length),
      'Cache-Control': 'private, no-store',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function publicHttpsDomain(url) {
  const hostname = url.hostname.toLowerCase().replace(/\.$/, '');
  return (
    url.protocol === 'https:' &&
    !url.username &&
    !url.password &&
    hostname.includes('.') &&
    !isIP(hostname) &&
    !hostname.includes(':') &&
    !/(?:^|\.)(?:localhost|local|localdomain|internal|intranet|lan|home|corp)$/.test(hostname) &&
    !/(?:^|\.)home\.arpa$/.test(hostname)
  );
}

// Only the verified browser Origin may become a public base. Host and forwarded
// headers by themselves are insufficient, particularly on the loopback server.
export function requestReferenceEnv(request, url, env) {
  if (request.method !== 'POST' || request.headers.get('origin') !== url.origin) return env;
  const siteOrigin = publicHttpsDomain(url) ? url.origin : undefined;
  return { ...env, referenceSiteOrigin: siteOrigin };
}

function publicOrigin(env) {
  const configured = env.FLOW_VIDEO_PUBLIC_ORIGIN?.trim();
  const value = configured || env.referenceSiteOrigin;
  if (!value) throw fault(422, '请从公开 HTTPS 工作台使用站内图片，或改用公网商品图。');
  let url;
  try {
    url = new URL(value);
  } catch {
    throw fault(503, '服务端参考图域名配置无效。');
  }
  if (!publicHttpsDomain(url)) throw fault(503, '服务端参考图域名需为公开 HTTPS 域名。');
  return url.origin;
}
function localImagePath(value) {
  return (
    staticImage.test(value) ||
    (value.startsWith(prefix) && tokenPattern.test(value.slice(prefix.length)))
  );
}
export function referenceUrl(value, env, forProvider = false) {
  if (typeof value !== 'string' || value.length > 8192) throw fault(400, '参考图地址无效。');
  if (localImagePath(value)) {
    const local = '/' + value.replace(/^\//, '');
    return forProvider ? publicOrigin(env) + local : local;
  }
  let u;
  try {
    u = new URL(value);
  } catch {
    throw fault(400, '图片须为商品图 HTTPS 地址或已上传的参考图。');
  }
  if (
    u.origin === env.referenceSiteOrigin &&
    publicHttpsDomain(u) &&
    !u.search &&
    !u.hash &&
    localImagePath(u.pathname)
  ) {
    return forProvider ? publicOrigin(env) + u.pathname : u.pathname;
  }
  const extra = String(env.FLOW_VIDEO_REFERENCE_HOSTS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const approved = [
    'm.media-amazon.com',
    'images-na.ssl-images-amazon.com',
    'images.amazon.com',
    'p16-oec-general-useast5.ttcdn-us.com',
    'p16-oec-general-useast8.ttcdn-us.com',
    ...extra,
  ];
  if (!publicHttpsDomain(u) || u.port || u.hash || !approved.includes(u.hostname))
    throw fault(400, '商品图来源尚未配置，可上传参考图或选择商品原图。');
  return u.href;
}

export async function storyboardReferenceUrl(value, env, directory) {
  const image = referenceUrl(value, env);
  if (!localImagePath(image)) return image;
  if (env.FLOW_VIDEO_PUBLIC_ORIGIN || env.referenceSiteOrigin) return referenceUrl(image, env, true);

  let bytes;
  if (image.startsWith(prefix)) {
    bytes = await readReference(directory, image.slice(prefix.length));
  } else {
    try {
      bytes = await readFile(new URL('..' + image, import.meta.url));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      try {
        bytes = await readFile(new URL('../../public' + image, import.meta.url));
      } catch { throw fault(404, '未找到商品参考图。'); }
    }
  }
  return 'data:' + types[path.extname(image).slice(1).toLowerCase()] + ';base64,' + bytes.toString('base64');
}
