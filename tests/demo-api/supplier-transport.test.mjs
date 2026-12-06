import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {Readable} from 'node:stream';
import test from 'node:test';

import {createSupplierTransport} from '../../server/demo-api/supplier-transport.mjs';

const gateway = 'https://gateway.1688.com/';

function simulatedRequest({status = 200, headers = {}, stream = Readable.from([])} = {}) {
  const calls = [];
  const request = (url, options, onResponse) => {
    const outgoing = new EventEmitter();
    stream.statusCode = status;
    stream.headers = headers;
    outgoing.end = body => {
      calls.push({url, options, body});
      onResponse(stream);
    };
    return outgoing;
  };
  return {call: createSupplierTransport({request}), calls};
}

test('网关请求显式使用 Node CA 并在严格验证下读取业务 JSON', async () => {
  const {call, calls} = simulatedRequest({stream: Readable.from(['{"model":', '{"data":[]}}'])});
  const signal = new AbortController().signal;
  const headers = {'x-skill-code': '1688-product-find'};
  const response = await call(gateway, {method: 'POST', headers, body: '{}', signal});
  assert.equal(calls.length, 1);
  const [{url, options, body}] = calls;
  assert.equal(url.origin, 'https://gateway.1688.com');
  assert.equal(options.rejectUnauthorized, true);
  assert(options.ca.length > 0);
  assert.equal(options.signal, signal);
  assert.equal(options.headers['x-skill-code'], '1688-product-find');
  assert.equal(body, '{}');
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {model: {data: []}});
});

test('重定向不会转发请求，非网关地址不会收到请求', async () => {
  const {call, calls} = simulatedRequest({status: 302, headers: {location: 'https://external.invalid/'}});
  await assert.rejects(call(gateway, {method: 'POST'}), {code: 'SUPPLIER_REDIRECT_REJECTED'});
  await assert.rejects(call('https://external.invalid/', {method: 'POST'}), {code: 'SUPPLIER_GATEWAY_REJECTED'});
  assert.equal(calls.length, 1);
});

test('响应超过 4MiB 时停止读取，不返回截断的 JSON', async () => {
  const limit = 4 * 1024 * 1024;
  for (const declared of [true, false]) {
    const stream = Readable.from([Buffer.alloc(limit), Buffer.from('x')]);
    const headers = declared ? {'content-length': String(limit + 1)} : {};
    const {call} = simulatedRequest({stream, headers});
    await assert.rejects(call(gateway), {code: 'UPSTREAM_PAYLOAD_TOO_LARGE'});
    assert(stream.destroyed);
  }
});

test('中止会停止读取已到达的响应', async () => {
  const controller = new AbortController();
  let reading = false;
  const stream = new Readable({read() { reading = true; }});
  const {call} = simulatedRequest({stream});
  const result = assert.rejects(call(gateway, {signal: controller.signal}), {name: 'AbortError'});
  await new Promise(resolve => setImmediate(resolve));
  assert(reading);
  controller.abort();
  await result;
  assert(stream.destroyed);
});
