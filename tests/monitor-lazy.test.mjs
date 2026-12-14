import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';
import {createStudioAssets} from '../server/studio-assets.mjs';

const read = file => readFile(new URL('../frontend/monitor/' + file, import.meta.url), 'utf8');

test('Studio retail archive loads only on demand, shares requests and retries after failure', async () => {
  const scripts = [], window = {};
  const document = {
    createElement: name => { assert.equal(name, 'script'); return {remove() {}}; },
    head: {append: script => scripts.push(script)},
  };
  runInNewContext(await read('retail-loader.js'), {document, window});
  assert.equal(scripts.length, 0);
  const first = window.loadRetailSnapshot();
  assert.equal(window.loadRetailSnapshot(), first);
  assert.equal(scripts.length, 1);
  scripts[0].onerror();
  await assert.rejects(first);
  assert.equal(window.FlowPublicSnapshot, undefined);

  const retry = window.loadRetailSnapshot();
  assert.equal(scripts.length, 2);
  const serve = createStudioAssets();
  const response = await serve(new Request(new URL(scripts[1].src, 'http://localhost/')));
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /javascript/);
  const code = await response.text();
  assert.equal(Buffer.byteLength(code), Number(response.headers.get('content-length')));
  assert.ok(code.includes(await read('public-snapshot.json')));
  runInNewContext(code, {window});
  scripts[1].onload();
  await retry;
  assert.equal(window.FlowPublicSnapshot.products.length, 3914);
  await window.loadRetailSnapshot();
  assert.equal(scripts.length, 2);
});
