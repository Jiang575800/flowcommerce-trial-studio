import {request as httpsRequest} from 'node:https';
import tls from 'node:tls';

const gatewayOrigin = 'https://gateway.1688.com';
const responseLimit = 4 * 1024 * 1024;

function transportError(code, message) {
  return Object.assign(new Error(message), {code});
}

export function createSupplierTransport({request = httpsRequest} = {}) {
  return async function supplierTransport(url, {method, headers, body, signal} = {}) {
    const target = new URL(url);
    if (target.origin !== gatewayOrigin || target.username || target.password) {
      throw transportError('SUPPLIER_GATEWAY_REJECTED', '1688 找货只允许官方 HTTPS 网关。');
    }
    signal?.throwIfAborted();

    const response = await new Promise((resolve, reject) => {
      const outgoing = request(target, {
        method,
        headers: {
          ...headers,
          'Accept-Encoding': 'identity',
          ...(body === undefined ? {} : {'Content-Length': Buffer.byteLength(body)}),
        },
        signal,
        // 只在本次网关连接显式使用 Node 已信任的 CA，保留证书和主机名校验。
        ca: tls.getCACertificates?.('default') ?? tls.rootCertificates,
        rejectUnauthorized: true,
      }, resolve);
      outgoing.once('error', reject);
      outgoing.end(body);
    });

    const status = response.statusCode;
    if (status >= 300 && status < 400) {
      response.destroy();
      throw transportError('SUPPLIER_REDIRECT_REJECTED', '1688 网关返回重定向，未转发请求。');
    }

    function oversized() {
      response.destroy();
      return transportError('UPSTREAM_PAYLOAD_TOO_LARGE', '1688 网关响应超过 4MiB。');
    }

    if (Number(response.headers['content-length']) > responseLimit) throw oversized();
    const abort = () => response.destroy();
    signal?.addEventListener('abort', abort, {once: true});
    const chunks = [];
    let size = 0;
    try {
      if (signal?.aborted) abort();
      signal?.throwIfAborted();
      for await (const chunk of response) {
        const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        size += bytes.length;
        if (size > responseLimit) throw oversized();
        chunks.push(bytes);
      }
    } catch (error) {
      signal?.throwIfAborted();
      throw error;
    } finally {
      signal?.removeEventListener('abort', abort);
    }
    signal?.throwIfAborted();

    return {
      status,
      ok: status >= 200 && status < 300,
      async json() { return JSON.parse(Buffer.concat(chunks, size).toString('utf8')); },
    };
  };
}

export const supplierGatewayFetch = createSupplierTransport();
