import https from 'node:https';
import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import { randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rename, stat, unlink } from 'node:fs/promises';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import path from 'node:path';
import { fault } from './video-generation-store.mjs';

const maxVideoBytes = 256 * 1024 * 1024;
const blocked = new BlockList();
for (const [address, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
])
  blocked.addSubnet(address, bits, 'ipv4');

const globalIPv6 = new BlockList();
globalIPv6.addSubnet('2000::', 3, 'ipv6');
const specialIPv6 = new BlockList();
for (const [address, bits] of [
  ['2001::', 23],
  ['2001:db8::', 32],
  ['2002::', 16],
  ['3fff::', 20],
]) {
  specialIPv6.addSubnet(address, bits, 'ipv6');
}
function publicAddress(address) {
  if (address.family === 4) return !blocked.check(address.address, 'ipv4');
  return (
    address.family === 6 &&
    globalIPv6.check(address.address, 'ipv6') &&
    !specialIPv6.check(address.address, 'ipv6')
  );
}

// Only the gateway can supply a download URL. Pin each connection (including redirects)
// to the public address we checked, retaining the original hostname for TLS validation.
async function openProviderMedia(value, signal) {
  let url = new URL(value);
  for (let hops = 0; hops < 5; hops++) {
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      (url.port && url.port !== '443') ||
      isIP(url.hostname) ||
      !url.hostname.includes('.')
    )
      throw fault(502, '模型返回的媒体地址无效。');
    const answers = await lookup(url.hostname, { all: true });
    const address =
      answers.find((row) => row.family === 4 && publicAddress(row)) || answers.find(publicAddress);
    if (!address) throw fault(502, '模型返回的媒体地址不可用。');
    const incoming = await new Promise((resolve, reject) => {
      https
        .get(
          url,
          {
            agent: false,
            family: address.family,
            signal,
            headers: { Accept: 'video/mp4,application/octet-stream' },
            lookup: (name, opts, done) =>
              opts.all ? done(null, [address]) : done(null, address.address, address.family),
          },
          resolve,
        )
        .on('error', reject);
    });
    if ([301, 302, 303, 307, 308].includes(incoming.statusCode)) {
      incoming.destroy();
      if (!incoming.headers.location) throw fault(502, '成片下载地址不完整。');
      url = new URL(incoming.headers.location, url);
      continue;
    }
    if (incoming.statusCode !== 200) {
      incoming.destroy();
      throw fault(502, '成片暂时无法下载，可续查原任务。');
    }
    return { body: incoming, length: incoming.headers['content-length'] };
  }
  throw fault(502, '成片下载重定向过多。');
}

export async function cacheVideo(directory, id, source, openMedia = openProviderMedia) {
  const mediaDir = path.join(directory, 'media');
  await mkdir(mediaDir, { recursive: true, mode: 0o700 });
  const file = path.join(mediaDir, id + '.mp4');
  try {
    const saved = await stat(file);
    if (saved.size > 0) return saved.size;
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  const tmp = path.join(mediaDir, `${id}.${randomUUID()}.part`);
  const signal = AbortSignal.timeout(120_000);
  const { body, length } = await openMedia(source, signal);
  const expected = length == null ? null : Number(length);
  let size = 0,
    header = Buffer.alloc(0);
  const guard = new Transform({
    transform(chunk, encoding, next) {
      size += chunk.length;
      if (size > maxVideoBytes) return next(fault(502, '成片超过可缓存大小。'));
      if (header.length < 12)
        header = Buffer.concat([header, chunk.subarray(0, 12 - header.length)]);
      next(null, chunk);
    },
  });
  try {
    if (
      expected !== null &&
      (!Number.isSafeInteger(expected) || expected <= 0 || expected > maxVideoBytes)
    )
      throw fault(502, '成片大小无效。');
    await pipeline(body, guard, createWriteStream(tmp, { flags: 'wx', mode: 0o600 }), { signal });
    if (
      size < 12 ||
      header.toString('ascii', 4, 8) !== 'ftyp' ||
      (expected !== null && size !== expected)
    )
      throw fault(502, '成片文件不完整，可续查原任务。');
    await rename(tmp, file);
    return size;
  } finally {
    body.destroy?.();
    await unlink(tmp).catch(() => {});
  }
}

export async function serveVideo(request, directory, version, download) {
  if (version.status !== 'succeeded') throw fault(404, '成片尚未就绪。');
  const file = path.join(directory, 'media', version.id + '.mp4');
  let size;
  try {
    ({ size } = await stat(file));
  } catch {
    throw fault(404, '本机成片缓存不可用，请续查原任务。');
  }
  const headers = {
    'Content-Type': 'video/mp4',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${version.id}.mp4"`,
  };
  const range = request.headers.get('range');
  let start = 0,
    end = size - 1;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (match && (match[1] || match[2])) {
      start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
      end = match[1] && match[2] ? Math.min(end, Number(match[2])) : end;
    } else start = size;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end)
      return new Response(null, {
        status: 416,
        headers: { ...headers, 'Content-Range': `bytes */${size}` },
      });
    headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
  }
  headers['Content-Length'] = String(end - start + 1);
  const stream =
    request.method === 'HEAD' ? null : Readable.toWeb(createReadStream(file, { start, end }));
  return new Response(stream, { status: range ? 206 : 200, headers });
}
