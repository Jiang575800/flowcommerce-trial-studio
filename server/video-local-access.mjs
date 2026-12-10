import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdir, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

const pairHeader = 'x-fc-video-pair';
const userHeader = 'x-fc-video-user';
const mediaParam = 'fc_media';
const ownerPattern = /^[a-f0-9]{64}$/;
const referencePath = /^\/api\/video-generation\/references\/[a-f0-9]{64}\.(?:jpg|png|webp)$/;
const mediaPath = /^\/api\/video-generation\/(?:listing|promotion)\/(?:amazon|tiktok)\/[^/]+\/versions\/[a-f0-9-]{36}\/(?:media|download)$/;
const cors = {
  'Access-Control-Allow-Origin': 'null',
  'Vary': 'Origin, Access-Control-Request-Method, Access-Control-Request-Headers, Access-Control-Request-Private-Network',
};
const blocked = () => ({ status: 403 });
const containsPairHeaders = (headers) => pairHeader in headers || userHeader in headers;
const validHex = (value, length) =>
  typeof value === 'string' && value.length === length && /^[0-9a-f]+$/.test(value);
const equalHex = (value, expected) =>
  validHex(value, expected.length) && timingSafeEqual(Buffer.from(value, 'hex'), Buffer.from(expected, 'hex'));

export function createVideoLocalAccess() {
  let connection;
  async function enable(address, directory) {
    if (address?.address !== '127.0.0.1' || !Number.isInteger(address.port) ||
        address.port < 1 || address.port > 65535) throw Error('本地视频服务仅允许监听回环端口。');
    const token = randomBytes(32).toString('hex');
    const origin = 'http://127.0.0.1:' + address.port;
    const bootstrap = 'window.FCProjectVideoConnection=' + JSON.stringify({origin, token}) + ';\n';
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const temp = path.join(directory, '.video-local-' + randomBytes(16).toString('hex'));
    await writeFile(temp, bootstrap, { mode: 0o600, flag: 'wx' });
    try {
      await rename(temp, path.join(directory, 'video-local.js'));
    } finally {
      await unlink(temp).catch(() => {});
    }
    connection = { origin, token, port: address.port, signingKey: randomBytes(32) };
  }

  function sign(owner, pathname) {
    return createHmac('sha256', connection.signingKey).update(owner + '\n' + pathname).digest('hex');
  }

  function inspect(req) {
    const h = req.headers;
    const url = new URL(req.url, 'http://127.0.0.1');
    const ticket = url.searchParams.get(mediaParam);
    const readable = ['GET', 'HEAD', 'OPTIONS'].includes(req.method);
    const nativeMedia = readable && ticket !== null && mediaPath.test(url.pathname);
    const nativeReference = readable && ticket === null && referencePath.test(url.pathname);
    const nativeRead = nativeMedia || nativeReference;
    if (h.origin !== 'null' && !containsPairHeaders(h) && ticket === null) return null;
    if (!connection || req.socket.localAddress !== '127.0.0.1' ||
        req.socket.remoteAddress !== '127.0.0.1' || req.socket.localPort !== connection.port ||
        h.host !== '127.0.0.1:' + connection.port || req.url.startsWith('//') ||
        Object.keys(h).some(k => k === 'forwarded' || k.startsWith('x-forwarded-')) ||
        !(h.origin === 'null' || (nativeMedia && h.origin === undefined))) return blocked();

    if (req.method === 'OPTIONS') {
      const method = h['access-control-request-method'];
      const requested = (h['access-control-request-headers'] || '').toLowerCase()
        .split(',').map(s => s.trim()).filter(Boolean);
      const allowed = nativeMedia ? ['range'] : [pairHeader, userHeader, 'content-type'];
      if (h.origin !== 'null' || !(nativeRead ? ['GET', 'HEAD'] : ['GET', 'POST']).includes(method) ||
          requested.some(k => !allowed.includes(k)) ||
          (!nativeRead && (!requested.includes(pairHeader) || !requested.includes(userHeader)))) return blocked();
      return { status: 204, headers: { ...cors,
        'Access-Control-Allow-Methods': nativeRead ? 'GET, HEAD' : 'GET, POST',
        'Access-Control-Allow-Headers': allowed.join(', '),
        ...(h['access-control-request-private-network'] === 'true' ? {'Access-Control-Allow-Private-Network':'true'} : {}),
      } };
    }

    const headers = { ...(h.origin === 'null' ? cors : {}), 'Referrer-Policy': 'no-referrer' };
    if (nativeReference) return { origin: connection.origin, headers };
    let owner;
    if (ticket !== null) {
      const [id, mac, ...extra] = ticket.split('.');
      if (!nativeMedia || !ownerPattern.test(id) || extra.length || !equalHex(mac, sign(id, url.pathname)))
        return blocked();
      owner = id;
    } else {
      if (!['GET', 'POST'].includes(req.method) || !equalHex(h[pairHeader], connection.token) ||
          !validHex(h[userHeader], 32)) return blocked();
      owner = createHash('sha256').update('desktop-file-browser:' + h[userHeader]).digest('hex');
    }
    const sessionId = 'file-' + owner;
    function mediaUrl(pathname) {
      return connection.origin + pathname + '?' + mediaParam + '=' + owner + '.' + sign(owner, pathname);
    }
    return { origin: connection.origin, headers, sessionId, mediaUrl };
  }
  return { enable, inspect };
}
