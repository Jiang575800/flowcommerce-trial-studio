const route = '/api/alibaba.1688.find.product/1.0.0/github';
const encoder = new TextEncoder();
const tlsErrors = new Set([
  'UNABLE_TO_GET_ISSUER_CERT_LOCALLY', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'DEPTH_ZERO_SELF_SIGNED_CERT', 'SELF_SIGNED_CERT_IN_CHAIN',
  'CERT_HAS_EXPIRED', 'CERT_NOT_YET_VALID', 'ERR_TLS_CERT_ALTNAME_INVALID',
  'UNABLE_TO_GET_ISSUER_CERT', 'CERT_SIGNATURE_FAILURE',
]);
const headerErrors = new Set(['ERR_INVALID_CHAR', 'ERR_INVALID_HTTP_TOKEN', 'ERR_HTTP_INVALID_HEADER_VALUE']);
const transportErrors = new Map([
  ['ECONNRESET', ['SUPPLIER_NETWORK_CONNECTION_RESET', '连接被对端重置。']],
  ['ECONNREFUSED', ['SUPPLIER_NETWORK_CONNECTION_REFUSED', '网关连接被拒绝。']],
  ['ENOTFOUND', ['SUPPLIER_NETWORK_DNS_ERROR', '无法解析网关地址。']],
  ['EAI_AGAIN', ['SUPPLIER_NETWORK_DNS_ERROR', '暂时无法解析网关地址。']],
  ['ENETUNREACH', ['SUPPLIER_NETWORK_UNREACHABLE', '无法连接网关网络。']],
  ['EHOSTUNREACH', ['SUPPLIER_NETWORK_UNREACHABLE', '无法连接网关地址。']],
  ['UND_ERR_SOCKET', ['SUPPLIER_NETWORK_SOCKET_ERROR', '网关连接意外关闭。']],
  ['EPIPE', ['SUPPLIER_NETWORK_SOCKET_ERROR', '向网关写入请求时连接关闭。']],
]);
const networkTimeouts = new Set(['ETIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT']);
const requestPhase = {request: '发出请求', response: '读取响应'};

function base64(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)));
}

export function supplierRows(response) {
  const rows = (response?.model || response?.data)?.data;
  return response?.success !== false && Array.isArray(rows) ? rows : null;
}

function failure(status, code, message, retryable, response = null) {
  return {status, response, error: {code, message, retryable}};
}

function unauthorized(response, context = '') {
  return failure('authorization_required', 'SUPPLIER_AUTHORIZATION_REQUIRED', `1688 实时接口尚未授权。${context}`, false, response);
}

function redirected() {
  return failure('upstream_error', 'SUPPLIER_REDIRECT_REJECTED', '1688 网关返回重定向，未转发请求。', false);
}

function classifyError(error, phase, statusLabel) {
  const codes = [error?.code, error?.cause?.code];
  const during = requestPhase[phase];
  if (phase === 'md5') return failure('upstream_error', 'SUPPLIER_MD5_ERROR', '计算 1688 请求正文的 MD5 失败。', false);
  if (phase === 'sign') return failure('upstream_error', 'SUPPLIER_SIGNING_ERROR', '生成 1688 请求签名失败。', false);
  if (codes.some(code => tlsErrors.has(code))) {
    return failure('upstream_error', 'SUPPLIER_TLS_ERROR', '1688 网关证书校验失败，尚未验证授权。', false);
  }
  if (codes.includes('SUPPLIER_REDIRECT_REJECTED')) return redirected();
  if (codes.includes('UPSTREAM_PAYLOAD_TOO_LARGE')) {
    return failure('upstream_error', 'UPSTREAM_PAYLOAD_TOO_LARGE', '1688 网关响应超过 4MiB，未保存原文。', false);
  }
  if (codes.includes('SUPPLIER_GATEWAY_REJECTED')) {
    return failure('upstream_error', 'SUPPLIER_GATEWAY_REJECTED', '1688 请求地址不属于已登记的网关。', false);
  }
  if (codes.some(code => headerErrors.has(code))) {
    return failure('upstream_error', 'SUPPLIER_REQUEST_HEADERS_INVALID', '1688 请求头格式无效，尚未验证授权。', false);
  }
  if (codes.includes('ERR_INVALID_ARG_TYPE') || codes.includes('ERR_INVALID_ARG_VALUE')) {
    return failure('upstream_error', 'SUPPLIER_REQUEST_ARGUMENT_INVALID', `1688 ${during}时本地参数无效。${statusLabel}`, false);
  }
  if (codes.some(code => networkTimeouts.has(code))) {
    return failure('timeout', 'SUPPLIER_TIMEOUT', `1688 ${during}时网络超时。${statusLabel}`, true);
  }
  const networkError = codes.map(code => transportErrors.get(code)).find(Boolean);
  if (networkError) {
    const [code, message] = networkError;
    return failure('upstream_error', code, `1688 ${during}时${message}${statusLabel}`, true);
  }
  return failure('upstream_error', 'SUPPLIER_UPSTREAM_ERROR', `1688 ${during}时发生未知错误。${statusLabel}`, true);
}

const webContentMd5 = async bytes => base64(await crypto.subtle.digest('MD5', bytes));

export async function request1688({query, purchaseQuantity}, {
  accessKey, fetcher = fetch, signal, timeoutMs = 15_000, contentMd5 = webContentMd5,
} = {}) {
  let raw = accessKey?.trim();
  if (!raw) return unauthorized();
  try {
    const decoded = atob(raw.replace(/-/g, '+').replace(/_/g, '/'));
    // 用前 32 位识别编码凭据，并对解码后的 ID 执行与明文相同的检查。
    if (decoded.length > 32 && /^[\x20-\x7e]{32}/.test(decoded)) raw = decoded;
  } catch {
    // 不符合 Base64URL 表示形式时，按原始凭据协议解析。
  }
  const secret = raw.slice(0, 32);
  const id = raw.slice(32);
  if (!id) return unauthorized();
  if (!/^[\x20-\x7e]+$/.test(id)) {
    return failure('authorization_required', 'SUPPLIER_AK_FORMAT_INVALID',
      '1688 凭据格式无效。请在本机服务的终端重新配置官方提供的完整 AK。', false);
  }

  const deadline = AbortSignal.timeout(timeoutMs);
  const requestSignal = signal ? AbortSignal.any([signal, deadline]) : deadline;
  let phase = 'md5';
  let statusLabel = '';
  try {
    const body = JSON.stringify({query, pageSize: 8, purchaseAmount: purchaseQuantity, scoreLevel: 'high', tags: '4306497'});
    const time = String(Math.floor(Date.now() / 1000));
    const md5 = await contentMd5(encoder.encode(body));
    phase = 'sign';
    const headers = {
      'x-csk-ak': id, 'x-csk-content-md5': md5, 'x-csk-time': time,
      'x-csk-version': '1.7.0', 'x-csk-nonce': crypto.randomUUID().replaceAll('-', '').slice(0,8),
    };
    const canonical = Object.keys(headers).sort().map(key => key + ':' + headers[key] + '\n').join('');
    const message = 'POST\n' + md5 + '\napplication/json\n' + time + '\n' + canonical + route;
    const key = await crypto.subtle.importKey('raw', encoder.encode(secret), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']);
    headers['x-csk-sign'] = base64(await crypto.subtle.sign('HMAC', key, encoder.encode(message)));
    Object.assign(headers, {
      'Content-Type': 'application/json', 'x-skill-code': '1688-product-find',
      'x-skill-version': '1.7.0', 'x-request-id': crypto.randomUUID().replaceAll('-', ''),
    });
    requestSignal.throwIfAborted();
    phase = 'request';
    const result = await fetcher('https://gateway.1688.com' + route, {
      method: 'POST', headers, body, signal: requestSignal, redirect: 'manual',
    });
    phase = 'response';
    const status = result.status;
    statusLabel = Number.isInteger(status) && status >= 100 && status <= 599 ? `（HTTP ${status}）` : '';
    if (status >= 300 && status < 400) {
      await result.body?.cancel().catch(() => {});
      return redirected();
    }
    let response;
    let nonJson = false;
    try { response = await result.json(); }
    catch (error) {
      if (error?.name !== 'SyntaxError') throw error;
      response = null;
      nonJson = true;
    }
    requestSignal.throwIfAborted();
    const code = String(response?.errorCode ?? response?.code ?? '').toLowerCase();
    if ([401,403].includes(status) || /unauthori[sz]ed|forbidden|invalid[_-]?ak/.test(code)) return unauthorized(response, statusLabel);
    if (status === 429 || /rate[_-]?limit|throttl/.test(code)) return failure('rate_limited', 'SUPPLIER_RATE_LIMITED', `1688 请求受限。${statusLabel}`, true, response);
    if ([408,504].includes(status)) return failure('timeout', 'SUPPLIER_TIMEOUT', `1688 请求超时。${statusLabel}`, true, response);
    if (!result.ok || response?.success === false) {
      const code = nonJson ? 'SUPPLIER_HTTP_NON_JSON' : 'SUPPLIER_UPSTREAM_ERROR';
      const message = nonJson ? '1688 网关返回非 JSON 错误响应。' : '1688 无法完成找货请求。';
      return failure('upstream_error', code, message + statusLabel, status >= 500, response);
    }
    const rows = supplierRows(response);
    if (!rows) return failure('needs_review', 'SUPPLIER_INVALID_RESPONSE', `1688 响应结构无法识别。${statusLabel}`, false, response);
    return {status: rows.length ? 'ready' : 'empty', response, error: null};
  } catch (error) {
    if (requestSignal.aborted) return failure('timeout', 'SUPPLIER_TIMEOUT', '1688 请求已截止。', true);
    return classifyError(error, phase, statusLabel);
  }
}
