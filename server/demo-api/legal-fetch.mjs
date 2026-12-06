import {isIP} from 'node:net';
import {createHash} from 'node:crypto';
import {gunzipSync, inflateSync, brotliDecompressSync} from 'node:zlib';
import {createLegalNetwork, isPublicAddress, PINNED_TUNNEL} from './legal-network.mjs';
export {isPublicAddress};

const errorMessages = {
  LEGAL_UNSAFE_URL: '只允许无凭据、标准端口的公开 HTTP(S) 域名。',
  LEGAL_UNSAFE_ADDRESS: '域名解析或连接地址不是公开单播地址。',
  LEGAL_FETCH_TIMEOUT: '公开正文获取超过截止时间。',
  LEGAL_FETCH_ABORTED: '公开正文获取已取消。',
  LEGAL_FETCH_FAILED: '公开正文获取失败，可能是网络或 TLS 验证失败。',
  LEGAL_REDIRECT_LIMIT: '公开正文重定向次数超过上限。',
  LEGAL_DOCUMENT_TOO_LARGE: '正文响应超过大小上限；不能当作完整依据。',
  LEGAL_DOCUMENT_FORMAT_UNSUPPORTED: '此附件格式或编码无法可靠提取正文，需后续核查。',
  LEGAL_DOCUMENT_EMPTY: '响应没有可读正文。',
  LEGAL_DOCUMENT_PARTIAL: '来源只返回部分正文，可能缺少条件或例外；须取得完整材料。',
  LEGAL_HTTP_ERROR: '来源未返回成功的公开正文响应。',
};
const failure = code => Object.assign(new Error(errorMessages[code] ?? errorMessages.LEGAL_FETCH_FAILED), {code});
const sha256 = value => createHash('sha256').update(value).digest('hex');

export function validatePublicUrl(value) {
  if (typeof value !== 'string' || value.length > 4096 || /[\s\\\u0000-\u001f\u007f]/u.test(value)) throw failure('LEGAL_UNSAFE_URL');
  let url;
  try { url = new URL(value); } catch { throw failure('LEGAL_UNSAFE_URL'); }
  const host = url.hostname.toLowerCase();
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port ||
      isIP(host.replace(/^\[|\]$/g, '')) || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/i.test(host) ||
      /(?:^|\.)(?:localhost|local|internal|intranet|home|lan|test|invalid)$/i.test(host)) throw failure('LEGAL_UNSAFE_URL');
  url.hash = '';
  return url;
}

function abortable(promise, signal) {
  return new Promise((resolve, reject) => {
    const stop = () => reject(signal.reason ?? failure('LEGAL_FETCH_ABORTED'));
    if (signal.aborted) { stop(); return; }
    signal.addEventListener('abort', stop, {once: true});
    Promise.resolve(promise).then(resolve, reject).finally(() => signal.removeEventListener('abort', stop));
  });
}

function decodeEntities(text) {
  const names = {amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', hellip: '…', copy: '©'};
  return text.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (all, key) => {
    if (key[0] !== '#') return names[key.toLowerCase()] ?? all;
    const value = key[1].toLowerCase() === 'x' ? parseInt(key.slice(2), 16) : parseInt(key.slice(1), 10);
    return value > 0 && value <= 0x10ffff && !(value >= 0xd800 && value <= 0xdfff) ? String.fromCodePoint(value) : '�';
  });
}
const plain = html => decodeEntities(html.replace(/<[^>]*>/g, ' ')).replace(/[\t\r\n ]+/g, ' ').trim();

function parseDocument(html, url, isHtml) {
  if (!isHtml) return {title: '', text: html.trim(), links: []};
  const cleaned = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|template|noscript|svg|iframe|object)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '');
  const title = plain(cleaned.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '');
  const links = [];
  for (const match of cleaned.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi)) {
    const href = match[1].match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    if (!href) continue;
    try {
      const target = validatePublicUrl(new URL(decodeEntities(href[1] ?? href[2] ?? href[3]), url).href);
      links.push({url: target.href, text: plain(match[2]).slice(0, 300)});
    } catch { /* 非公开链接不进入后续获取队列。 */ }
    if (links.length >= 500) break;
  }
  const text = decodeEntities(cleaned.replace(/<\/?(?:p|div|section|article|main|h[1-6]|tr|li|br|table|ul|ol|dl|dd|dt)\b[^>]*>/gi, '\n')
    .replace(/<[^>]*>/g, ' ')).split('\n').map(line => line.replace(/[\t\r ]+/g, ' ').trim()).filter(Boolean).join('\n');
  return {title, text, links};
}

function rawSnapshot(body, headers = {}) {
  return {bodyBase64: body.toString('base64'), sha256: sha256(body), bytes: body.length,
    headers: Object.fromEntries(['content-type', 'content-encoding', 'content-range', 'last-modified', 'etag'].filter(key => typeof headers[key] === 'string').map(key => [key, headers[key]]))};
}

export function createDocumentFetcher({lookup, request, now = () => new Date()} = {}) {
  if (!lookup || !request) {
    const network = createLegalNetwork();
    lookup ??= network.lookup;
    request ??= network.request;
  }
  return async function fetchDocument(value, {signal, timeoutMs = 12_000, maxBytes = 1_048_576, maxRedirects = 4} = {}) {
    timeoutMs = Math.max(1, Math.min(Number(timeoutMs) || 12_000, 30_000));
    maxBytes = Math.max(1, Math.min(Number(maxBytes) || 1_048_576, 2_097_152));
    maxRedirects = Math.max(0, Math.min(Number(maxRedirects) || 0, 5));
    const controller = new AbortController();
    const stop = () => controller.abort(failure('LEGAL_FETCH_ABORTED'));
    if (signal?.aborted) stop();
    else signal?.addEventListener('abort', stop, {once: true});
    const timer = setTimeout(() => controller.abort(failure('LEGAL_FETCH_TIMEOUT')), timeoutMs);
    const redirects = [];
    let url, response, raw;
    try {
      url = validatePublicUrl(value);
      while (true) {
        const addresses = await abortable(lookup(url.hostname, {all: true, verbatim: true, signal: controller.signal}), controller.signal);
        if (!Array.isArray(addresses) || !addresses.length || addresses.some(item => !isPublicAddress(item.address))) throw failure('LEGAL_UNSAFE_ADDRESS');
        const pinned = addresses.find(item => item.family === 4) ?? addresses[0];
        response = await new Promise((resolve, reject) => {
          let req;
          let res;
          let done = false;
          const finish = (error, result) => {
            if (done) return;
            done = true;
            controller.signal.removeEventListener('abort', abort);
            if (error) { reject(error); res?.destroy(); req?.destroy(); }
            else resolve(result);
          };
          const abort = () => finish(controller.signal.reason ?? failure('LEGAL_FETCH_ABORTED'));
          if (controller.signal.aborted) { abort(); return; }
          controller.signal.addEventListener('abort', abort, {once: true});
          req = request(url, {
            method: 'GET', agent: false, rejectUnauthorized: true, maxHeaderSize: 16_384,
            servername: url.hostname, family: pinned.family, autoSelectFamily: false,
            headers: {'user-agent': 'CrossborderLegalResearch/1.0 (public document research)', accept: 'text/html,application/xhtml+xml,text/plain,application/xml;q=0.8,*/*;q=0.1', 'accept-encoding': 'identity'},
            lookup: (_hostname, options, callback) => options?.all ? callback(null, [{address: pinned.address, family: pinned.family}]) : callback(null, pinned.address, pinned.family),
          }, incoming => {
            res = incoming;
            const chunks = [];
            let size = 0;
            res.on('error', error => finish(error));
            res.on('aborted', () => finish(failure('LEGAL_FETCH_FAILED')));
            if (Number(res.headers['content-length']) > maxBytes) { finish(failure('LEGAL_DOCUMENT_TOO_LARGE')); return; }
            res.on('data', chunk => {
              if (done) return;
              size += chunk.length;
              if (size > maxBytes) { finish(failure('LEGAL_DOCUMENT_TOO_LARGE')); return; }
              chunks.push(Buffer.from(chunk));
            });
            res.on('end', () => finish(null, {statusCode: res.statusCode, headers: res.headers, body: Buffer.concat(chunks)}));
          });
          req.on('error', error => finish(error));
          req.on('socket', socket => {
            if (socket[PINNED_TUNNEL]) {
              if (socket[PINNED_TUNNEL].address !== pinned.address || socket[PINNED_TUNNEL].hostname !== url.hostname) finish(failure('LEGAL_UNSAFE_ADDRESS'));
              return;
            }
            socket.once('connect', () => {
              const remote = socket.remoteAddress?.replace(/^::ffff:/i, '');
              if (remote && (!isPublicAddress(remote) || remote !== pinned.address)) finish(failure('LEGAL_UNSAFE_ADDRESS'));
            });
          });
          req.end();
        });
        raw = rawSnapshot(response.body, response.headers);
        if (![301, 302, 303, 307, 308].includes(response.statusCode)) break;
        redirects.push({url: url.href, statusCode: response.statusCode, location: response.headers.location ?? null});
        if (redirects.length > maxRedirects) throw failure('LEGAL_REDIRECT_LIMIT');
        if (!response.headers.location) throw failure('LEGAL_HTTP_ERROR');
        url = validatePublicUrl(new URL(response.headers.location, url).href);
      }
      if (response.statusCode < 200 || response.statusCode >= 300) throw failure('LEGAL_HTTP_ERROR');
      if (response.statusCode === 206 || Object.hasOwn(response.headers, 'content-range')) throw failure('LEGAL_DOCUMENT_PARTIAL');
      const contentType = String(response.headers['content-type'] ?? '').toLowerCase();
      if (!/^(?:text\/(?:html|plain|xml)|application\/(?:xhtml\+xml|xml))(?:;|$)/.test(contentType)) throw failure('LEGAL_DOCUMENT_FORMAT_UNSUPPORTED');
      let decoded = response.body;
      const encoding = String(response.headers['content-encoding'] ?? 'identity').toLowerCase();
      const decompressor = {gzip: gunzipSync, deflate: inflateSync, br: brotliDecompressSync}[encoding];
      if (decompressor) {
        try { decoded = decompressor(decoded, {maxOutputLength: maxBytes}); }
        catch { throw failure('LEGAL_DOCUMENT_TOO_LARGE'); }
      } else if (encoding !== 'identity') throw failure('LEGAL_DOCUMENT_FORMAT_UNSUPPORTED');
      const charset = contentType.match(/charset\s*=\s*["']?([^;"'\s]+)/)?.[1] ?? 'utf-8';
      let html;
      try { html = new TextDecoder(charset, {fatal: true}).decode(decoded); }
      catch { throw failure('LEGAL_DOCUMENT_FORMAT_UNSUPPORTED'); }
      const parsed = parseDocument(html, url, !contentType.startsWith('text/plain'));
      if (!parsed.text) throw failure('LEGAL_DOCUMENT_EMPTY');
      let offset = 0;
      const locators = parsed.text.split('\n').map((text, index) => { const locator = {id: `p${index + 1}`, start: offset, end: offset + text.length, text}; offset += text.length + 1; return locator; });
      return {url: url.href, requestedUrl: value, status: 'readable', ...parsed, locators, raw, sha256: raw.sha256,
        retrievedAt: new Date(now()).toISOString(), contentType, statusCode: response.statusCode, redirects};
    } catch (error) {
      const code = Object.hasOwn(errorMessages, error?.code) ? error.code : 'LEGAL_FETCH_FAILED';
      return {url: url?.href ?? value, requestedUrl: value, status: 'unreadable', title: '', text: '', links: [], locators: [], raw: raw ?? null,
        sha256: raw?.sha256 ?? sha256(''), retrievedAt: new Date(now()).toISOString(), statusCode: response?.statusCode ?? null, redirects,
        error: {code, message: errorMessages[code], retryable: ['LEGAL_FETCH_TIMEOUT', 'LEGAL_FETCH_FAILED', 'LEGAL_HTTP_ERROR'].includes(code)}};
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', stop);
    }
  };
}

let defaultFetcher;

export async function fetchOfficialDocument(url, options) {
  defaultFetcher ??= createDocumentFetcher();
  return defaultFetcher(url, options);
}
