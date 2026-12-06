import {execFileSync} from 'node:child_process';
import {lookup as dnsLookup} from 'node:dns/promises';
import {request as httpRequest, Agent as HttpAgent} from 'node:http';
import {request as httpsRequest, Agent as HttpsAgent} from 'node:https';
import {connect as tlsConnectDefault} from 'node:tls';
import {isIP} from 'node:net';
import {readFileSync} from 'node:fs';
import * as tls from 'node:tls';

export const PINNED_TUNNEL = Symbol('legal-pinned-tunnel');

let certificates;
function trustedCertificates() {
  if (certificates) return certificates;
  certificates = [...(tls.getCACertificates?.('default') ?? tls.rootCertificates)];
  // 使用机器已经安装的系统信任库，不信任网络临时获取的证书，也不关闭验证。
  if (process.platform === 'darwin') {
    try { const pem = readFileSync('/etc/ssl/cert.pem', 'utf8'); if (pem.length < 2_097_152 && pem.includes('-----BEGIN CERTIFICATE-----')) certificates.push(pem); }
    catch { /* 系统库不存在时保持 Node 原有信任库。 */ }
  }
  return certificates;
}

// 只接受全球单播；保留地址、文档地址、映射/隧道地址均不用于正文请求。
export function isPublicAddress(address) {
  const family = isIP(address);
  if (family === 4) {
    const [a,b,c] = address.split('.').map(Number);
    return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2)) || (b === 88 && c === 99))) ||
      (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) || (a === 203 && b === 0 && c === 113));
  }
  if (family !== 6 || address.includes('%')) return false;
  const first = parseInt(address.split(':')[0], 16);
  const second = parseInt(address.split(':')[1] || '0', 16);
  return first >= 0x2000 && first <= 0x3fff && first !== 0x2002 &&
    !(first === 0x2001 && (second <= 0x1ff || second === 0xdb8)) && !(first === 0x3fff && second <= 0x0fff);
}

function proxySettings(value) {
  if (!value) return null;
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new Error('法规代理须为无凭据的 HTTP(S) 代理入口。');
  return url;
}

export function discoverLegalProxy({env = process.env, platform = process.platform, readSettings = () => execFileSync('/usr/sbin/scutil', ['--proxy'], {encoding: 'utf8', timeout: 1_000, stdio: ['ignore', 'pipe', 'ignore']})} = {}) {
  const explicit = env.LEGAL_HTTPS_PROXY ?? env.HTTPS_PROXY ?? env.https_proxy;
  if (explicit !== undefined) return proxySettings(explicit)?.href ?? null;
  if (platform !== 'darwin') return null;
  try {
    const settings = readSettings();
    if (!/^\s*HTTPSEnable\s*:\s*1\s*$/m.test(settings)) return null;
    const host = settings.match(/^\s*HTTPSProxy\s*:\s*([^\s]+)\s*$/m)?.[1];
    const port = settings.match(/^\s*HTTPSPort\s*:\s*(\d+)\s*$/m)?.[1];
    if (!host || !port || !/^[\da-z.:[\]-]+$/i.test(host)) return null;
    return proxySettings(`http://${host}:${port}`)?.href ?? null;
  } catch { return null; }
}

export function createProxyConnector({proxyUrl, request, tlsConnect = tlsConnectDefault} = {}) {
  const proxy = proxySettings(proxyUrl);
  if (!proxy) throw new Error('法规代理未配置。');
  request ??= proxy.protocol === 'https:' ? httpsRequest : httpRequest;
  return ({address, hostname, port, secure, signal, timeoutMs = 10_000}) => new Promise((resolve, reject) => {
    if (!isPublicAddress(address) || ![80, 443].includes(port) || (secure && port !== 443) || (!secure && port !== 80)) { reject(new Error('代理目的地址必须是公开单播地址和标准端口。')); return; }
    let req, rawSocket, tlsSocket, settled = false;
    const finish = (error, socket) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      if (error) { req?.destroy(); rawSocket?.destroy(); tlsSocket?.destroy(); reject(error); }
      else { socket[PINNED_TUNNEL] = {address, hostname}; resolve(socket); }
    };
    const abort = () => finish(new Error('法规代理连接已取消。'));
    const timer = setTimeout(() => finish(new Error('法规代理连接超时。')), Math.max(1, Math.min(timeoutMs, 10_000)));
    if (signal?.aborted) { abort(); return; }
    signal?.addEventListener('abort', abort, {once: true});
    // 代理只收到数值 IP 的 CONNECT，不能重新解析外部资料所给的主机名。
    const destination = `${isIP(address) === 6 ? `[${address}]` : address}:${port}`;
    req = request({hostname: proxy.hostname.replace(/^\[|\]$/g, ''), port: Number(proxy.port) || (proxy.protocol === 'https:' ? 443 : 80),
      method: 'CONNECT', path: destination, headers: {host: destination}, agent: false, rejectUnauthorized: true, ca: trustedCertificates(), maxHeaderSize: 16_384});
    req.on('error', error => finish(error));
    req.on('connect', (response, socket, head) => {
      rawSocket = socket;
      if (settled) { socket.destroy(); return; }
      if (response.statusCode !== 200 || head.length) { finish(new Error('可信代理未建立预期的公开地址隧道。')); return; }
      socket.on('error', error => finish(error));
      if (!secure) { finish(null, socket); return; }
      tlsSocket = tlsConnect({socket, servername: hostname, rejectUnauthorized: true, ca: trustedCertificates(), minVersion: 'TLSv1.2', ALPNProtocols: ['http/1.1']});
      tlsSocket.on('error', error => finish(error));
      tlsSocket.once('secureConnect', () => finish(null, tlsSocket));
    });
    req.end();
  });
}

export function createLegalNetwork({proxyUrl = discoverLegalProxy(), connector} = {}) {
  if (!proxyUrl) return {lookup: dnsLookup, request: (url, options, receive) => (url.protocol === 'https:' ? httpsRequest : httpRequest)(url, {...options, ca: trustedCertificates()}, receive)};
  connector ??= createProxyConnector({proxyUrl});
  const request = (url, options, receive) => {
    const secure = url.protocol === 'https:';
    const controller = new AbortController();
    const agent = new (secure ? HttpsAgent : HttpAgent)({keepAlive: false});
    agent.createConnection = (_connection, callback) => {
      options.lookup(url.hostname, {}, (error, address) => {
        if (error) { callback(error); return; }
        connector({address, hostname: url.hostname, port: secure ? 443 : 80, secure, signal: controller.signal})
          .then(socket => callback(null, socket), callback);
      });
    };
    const req = (secure ? httpsRequest : httpRequest)(url, {...options, agent}, receive);
    req.once('close', () => { controller.abort(); agent.destroy(); });
    return req;
  };
  // 已配置可信代理时，系统 fake-IP 不能用于固定连接。固定公共 DoH 入口及 TLS 身份。
  const lookup = async (hostname, {signal} = {}) => {
    if (!/^[a-z0-9.-]+$/i.test(hostname)) throw new Error('DNS 主机名无效。');
    const query = type => new Promise((resolve, reject) => {
      let req, finished = false;
      const finish = (error, data) => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
        if (error) { req?.destroy(); reject(error); } else resolve(data);
      };
      const abort = () => finish(new Error('公开 DNS 查询已取消。'));
      const timer = setTimeout(() => finish(new Error('公开 DNS 查询超时。')), 6_000);
      if (signal?.aborted) { abort(); return; }
      signal?.addEventListener('abort', abort, {once: true});
      const url = new URL(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(hostname)}&type=${type}`);
      req = request(url, {method: 'GET', rejectUnauthorized: true, headers: {accept: 'application/dns-json'}, lookup: (_host, _options, callback) => callback(null, '1.1.1.1', 4)}, response => {
        let length = 0;
        const chunks = [];
        response.on('error', error => finish(error));
        response.on('aborted', () => finish(new Error('公开 DNS 响应中断。')));
        response.on('data', chunk => {
          length += chunk.length;
          if (length > 65_536) { response.destroy(); finish(new Error('公开 DNS 响应过大。')); return; }
          chunks.push(chunk);
        });
        response.on('end', () => {
          try {
            const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
            if (response.statusCode !== 200 || data.Status !== 0 || (data.Answer !== undefined && !Array.isArray(data.Answer))) throw new Error('公开 DNS 未返回可用地址。');
            const records = (data.Answer ?? []).filter(item => item.type === (type === 'A' ? 1 : 28)).map(item => ({address: item.data, family: type === 'A' ? 4 : 6}));
            if (records.some(item => !isPublicAddress(item.address))) throw new Error('公开 DNS 返回了禁止连接的地址。');
            finish(null, records);
          } catch (error) { finish(error); }
        });
      });
      req.on('error', error => finish(error));
      req.end();
    });
    const addresses = await query('A');
    return addresses.length ? addresses : query('AAAA');
  };
  return {lookup, request};
}
