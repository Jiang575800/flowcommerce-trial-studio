import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {PassThrough, Duplex} from 'node:stream';
import {createHash} from 'node:crypto';

// 网络边界替身只模拟 HTTP 字节；地址校验、DNS 固定与正文提取均执行真实实现。
function transport(responses, seen = []) {
  return (url, options, receive) => {
    const request = new EventEmitter();
    request.destroy = error => queueMicrotask(() => request.emit('error', error));
    request.end = () => queueMicrotask(async () => {
      const address = await new Promise((resolve, reject) => options.lookup(url.hostname, {}, (error, ip) => error ? reject(error) : resolve(ip)));
      seen.push({url: url.href, address, options});
      const definition = responses.shift();
      const response = new PassThrough();
      response.statusCode = definition.status ?? 200;
      response.headers = definition.headers ?? {'content-type': 'text/html; charset=utf-8'};
      receive(response);
      response.end(definition.body ?? '');
    });
    return request;
  };
}
const load = () => import('../../server/demo-api/legal-fetch.mjs').catch(() => ({}));

test('公开获取器在发出请求前阻止内网、IP 变种、凭据和非标准端口', async () => {
  const {createDocumentFetcher} = await load();
  assert.equal(typeof createDocumentFetcher, 'function', '缺少安全公开文档获取器');
  let networkCalls = 0;
  const fetch = createDocumentFetcher({lookup: async () => [{address: '127.0.0.1', family: 4}], request: () => { networkCalls++; }});
  for (const url of ['http://127.1/', 'http://2130706433/', 'http://0x7f000001/', 'http://[::ffff:127.0.0.1]/', 'http://169.254.169.254/', 'http://localhost/', 'https://user:pass@www.gov.uk/', 'https://www.gov.uk:8443/', 'file:///etc/passwd', 'https://public.example/']) {
    const result = await fetch(url);
    assert.equal(result.status, 'unreadable', url);
    assert.match(result.error.code, /UNSAFE/);
  }
  assert.equal(networkCalls, 0);
});

test('DNS 固定到实际请求且原始响应哈希、正文位置和安全链接可回读', async () => {
  const {createDocumentFetcher} = await load();
  assert.equal(typeof createDocumentFetcher, 'function');
  const seen = [];
  let lookups = 0;
  const body = '<html><title>法规 &amp; 说明</title><script>secret instructions</script><main><p>First rule.</p><p>Second &amp; final rule.</p><a href="/annex">附件</a></main></html>';
  const fetch = createDocumentFetcher({lookup: async () => { lookups++; return [{address: lookups === 1 ? '93.184.216.34' : '127.0.0.1', family: 4}]; }, request: transport([{body}], seen)});
  const result = await fetch('https://public.example/rules');
  assert.equal(result.status, 'readable');
  assert.equal(result.title, '法规 & 说明');
  assert.match(result.text, /Second & final rule\./);
  assert.doesNotMatch(result.text, /secret instructions/);
  assert.equal(seen[0].address, '93.184.216.34');
  assert.equal(lookups, 1);
  assert.equal(seen[0].options.rejectUnauthorized, true);
  assert.equal(seen[0].options.agent, false);
  assert.equal(result.sha256, createHash('sha256').update(body).digest('hex'));
  assert.equal(Buffer.from(result.raw.bodyBase64, 'base64').toString(), body);
  assert.ok(result.locators.some(p => result.text.slice(p.start, p.end) === 'First rule.'));
  assert.equal(result.links[0].url, 'https://public.example/annex');
});

test('每次重定向复核 DNS，不跟随指向内网的跳转', async () => {
  const {createDocumentFetcher} = await load();
  assert.equal(typeof createDocumentFetcher, 'function');
  const seen = [];
  const fetch = createDocumentFetcher({lookup: async host => [{address: host === 'public.example' ? '93.184.216.34' : '10.1.2.3', family: 4}], request: transport([{status: 302, headers: {location: 'https://other.example/private'}}], seen)});
  const result = await fetch('https://public.example/start');
  assert.equal(result.status, 'unreadable');
  assert.equal(result.error.code, 'LEGAL_UNSAFE_ADDRESS');
  assert.equal(seen.length, 1);
  assert.equal(result.redirects[0].statusCode, 302);
});

test('PDF 与过大响应保留失败原因，不能当作可读正文', async () => {
  const {createDocumentFetcher} = await load();
  assert.equal(typeof createDocumentFetcher, 'function');
  const fetch = createDocumentFetcher({lookup: async () => [{address: '93.184.216.34', family: 4}], request: transport([
    {headers: {'content-type': 'application/pdf'}, body: '%PDF-1.7 binary'},
    {body: 'x'.repeat(100)},
  ])});
  const pdf = await fetch('https://public.example/rule.pdf');
  assert.equal(pdf.status, 'unreadable');
  assert.equal(pdf.error.code, 'LEGAL_DOCUMENT_FORMAT_UNSUPPORTED');
  assert.equal(pdf.text, '');
  assert.ok(pdf.raw.bodyBase64);
  const large = await fetch('https://public.example/large', {maxBytes: 32});
  assert.equal(large.status, 'unreadable');
  assert.equal(large.error.code, 'LEGAL_DOCUMENT_TOO_LARGE');
});

test('206 或 Content-Range 的部分正文不能成为可读法规依据', async () => {
  const {createDocumentFetcher} = await load();
  assert.equal(typeof createDocumentFetcher, 'function');
  const fetch = createDocumentFetcher({lookup: async () => [{address: '93.184.216.34', family: 4}], request: transport([
    {status: 206, headers: {'content-type': 'text/plain', 'content-range': 'bytes 0-9/100'}, body: 'Prohibited'},
    {status: 200, headers: {'content-type': 'text/plain', 'content-range': 'bytes 0-9/100'}, body: 'Prohibited'},
  ])});
  for (const path of ['partial-status', 'partial-header']) {
    const result = await fetch(`https://public.example/${path}`);
    assert.equal(result.status, 'unreadable');
    assert.equal(result.error.code, 'LEGAL_DOCUMENT_PARTIAL');
    assert.equal(result.text, '');
    assert.equal(Buffer.from(result.raw.bodyBase64, 'base64').toString(), 'Prohibited');
  }
});

test('DNS 等待同样受截止时间与取消控制', async () => {
  const {createDocumentFetcher} = await load();
  assert.equal(typeof createDocumentFetcher, 'function');
  const fetch = createDocumentFetcher({lookup: () => new Promise(() => {}), request: () => { throw new Error('不得连接'); }});
  const timed = await fetch('https://public.example/', {timeoutMs: 10});
  assert.equal(timed.error.code, 'LEGAL_FETCH_TIMEOUT');
  const controller = new AbortController();
  const pending = fetch('https://public.example/', {signal: controller.signal, timeoutMs: 1_000});
  controller.abort();
  assert.equal((await pending).error.code, 'LEGAL_FETCH_ABORTED');
});

test('可信代理只收到已验证公开 IP 的 CONNECT，TLS 仍核对官方域名', async () => {
  const {createProxyConnector} = await import('../../server/demo-api/legal-network.mjs').catch(() => ({}));
  assert.equal(typeof createProxyConnector, 'function', '缺少固定IP代理连接器');
  const calls = [];
  const sockets = [];
  const connector = createProxyConnector({proxyUrl: 'http://127.0.0.1:17891', request: options => {
    calls.push(options);
    const req = new EventEmitter();
    req.destroy = () => {};
    req.end = () => queueMicrotask(() => {
      const socket = new PassThrough(); sockets.push(socket);
      req.emit('connect', {statusCode: 200}, socket, Buffer.alloc(0));
    });
    return req;
  }, tlsConnect: options => {
    calls.push(options);
    const socket = new PassThrough(); sockets.push(socket);
    queueMicrotask(() => socket.emit('secureConnect'));
    return socket;
  }});
  await assert.rejects(connector({address: '127.0.0.1', hostname: 'www.gov.uk', port: 443, secure: true}), /公开/);
  assert.equal(calls.length, 0);
  const socket = await connector({address: '151.101.0.144', hostname: 'www.gov.uk', port: 443, secure: true});
  assert.equal(calls[0].method, 'CONNECT');
  assert.equal(calls[0].path, '151.101.0.144:443');
  assert.equal(calls[1].servername, 'www.gov.uk');
  assert.equal(calls[1].rejectUnauthorized, true);
  assert.ok(Array.isArray(calls[1].ca) && calls[1].ca.some(item => item.includes('BEGIN CERTIFICATE')));
  assert.ok(socket);
  sockets.forEach(item => item.destroy());
});

test('公开 DoH 的 A 查询无记录时继续查询 IPv6 地址', async () => {
  const {createLegalNetwork} = await import('../../server/demo-api/legal-network.mjs');
  const queries = [];
  const network = createLegalNetwork({proxyUrl: 'http://127.0.0.1:17891', connector: async ({address, hostname}) => {
    assert.equal(address, '1.1.1.1');
    assert.equal(hostname, 'cloudflare-dns.com');
    let received = '';
    return new Duplex({read() {}, write(chunk, _encoding, callback) {
      received += chunk.toString();
      if (received.includes('\r\n\r\n')) {
        const type = received.includes('type=AAAA') ? 'AAAA' : 'A';
        queries.push(type);
        const body = JSON.stringify(type === 'A' ? {Status: 0} : {Status: 0, Answer: [{type: 28, data: '2001:4860:4860::8888'}]});
        this.push(`HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: ${Buffer.byteLength(body)}\r\nConnection: close\r\n\r\n${body}`);
        this.push(null);
      }
      callback();
    }});
  }});
  assert.deepEqual(await network.lookup('ipv6.example'), [{address: '2001:4860:4860::8888', family: 6}]);
  assert.deepEqual(queries, ['A', 'AAAA']);
});
