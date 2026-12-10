import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, readFile, rm, stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createVideoLocalAccess} from '../server/video-local-access.mjs';
import {createVideoGenerationHandler} from '../server/video-generation.mjs';

const address = {address:'127.0.0.1', port:43221};
const origin = 'http://127.0.0.1:43221';
const endpoint = '/api/video-generation/listing/amazon/item-1';
const user = '0123456789abcdef'.repeat(2);
async function fixture(t) {
  const directory = await mkdtemp(path.join(tmpdir(), 'fc-local-file-'));
  t.after(() => rm(directory, {recursive:true, force:true}));
  const access = createVideoLocalAccess();
  async function enable() {
    await access.enable(address, directory);
    const bootstrap = await readFile(path.join(directory,'video-local.js'), 'utf8');
    return JSON.parse(/^window\.FCProjectVideoConnection=(\{[^\n]+\});\n$/.exec(bootstrap)[1]);
  }
  return {directory, access, enable};
}
function request(headers, url = endpoint, method = 'GET') {
  return {
    method, url, headers:{host:new URL(origin).host, ...headers},
    socket:{remoteAddress:'127.0.0.1', localAddress:'127.0.0.1', localPort:address.port},
  };
}

test('file access requires an enabled loopback listener, matching Host, origin and paired browser', async t => {
  const {directory, access, enable} = await fixture(t);
  const empty = request({origin:'null'});
  assert.equal(access.inspect(empty).status, 403);
  await assert.rejects(access.enable({...address, address:'0.0.0.0'}, directory));
  const {token} = await enable();
  assert.match(token, /^[a-f0-9]{64}$/);
  assert.equal((await stat(path.join(directory, 'video-local.js'))).mode & 0o777, 0o600);
  const h = {origin:'null', 'x-fc-video-pair':token, 'x-fc-video-user':user};
  const session = access.inspect(request(h));
  assert.ok(session.sessionId);
  assert.equal(session.headers['Access-Control-Allow-Origin'], 'null');
  for (const change of [
    {host:'localhost:43221'}, {host:'public.example:43221'}, {origin:'https://public.example'},
    {origin:undefined}, {'x-fc-video-pair':'0'.repeat(64)}, {'x-fc-video-user':user.slice(1)},
    {'x-forwarded-for':'192.0.2.1'},
  ]) assert.equal(access.inspect(request({...h,...change})).status, 403);
  const remote = request(h);
  remote.socket.remoteAddress = '192.0.2.1';
  assert.equal(access.inspect(remote).status, 403);
  const preflight = {origin:'null', 'access-control-request-method':'POST',
    'access-control-request-headers':'content-type, X-FC-Video-User, X-FC-Video-Pair',
    'access-control-request-private-network':'true'};
  const pre = access.inspect(request(preflight, endpoint, 'OPTIONS'));
  assert.equal(pre.status, 204);
  assert.equal(pre.headers['Access-Control-Allow-Private-Network'], 'true');
  assert.equal(pre.headers['Access-Control-Allow-Credentials'], undefined);
  assert.equal(access.inspect(request({...preflight,'access-control-request-headers':'authorization'},endpoint,'OPTIONS')).status,403);
  const reference = '/api/video-generation/references/' + '1'.repeat(64) + '.jpg';
  assert.equal(access.inspect(request({origin:'null'},reference)).headers['Access-Control-Allow-Origin'],'null');
  assert.equal(access.inspect(request({origin:'null'},reference,'POST')).status,403);
  assert.equal(access.inspect(request({origin})), null);
});

test('browser workspaces survive a rotated pairing secret, and signed media grants only its exact local resource', async t => {
  const {directory, access, enable} = await fixture(t);
  const {token} = await enable();
  const h = {origin:'null', 'x-fc-video-pair':token, 'x-fc-video-user':user};
  const first = access.inspect(request(h));
  const second = access.inspect(request({...h,'x-fc-video-user':'0'.repeat(32)}));
  assert.notEqual(first.sessionId, second.sessionId);
  const handle = createVideoGenerationHandler({directory, fetchImpl:()=>{throw Error('fixture prohibits network')}});
  t.after(()=>handle.close());
  const post = await handle(new Request(origin+endpoint+'/adopt', {
    method:'POST', headers:{Origin:'null','Content-Type':'application/json'},
    body:JSON.stringify({revision:0,versionId:'original'}),
  }), {}, first);
  assert.equal(post.status,200);
  assert.equal(post.headers.has('Set-Cookie'),false);
  const read = async local => (await handle(new Request(origin+endpoint), {}, local)).json();
  assert.equal((await read(second)).adoptedId, null);
  const filePath = endpoint+'/versions/01234567-0123-4123-8123-0123456789ab/media';
  const signed = first.mediaUrl(filePath);
  assert.ok(signed.startsWith(origin+filePath+'?fc_media='));
  assert.ok(!signed.includes(user) && !signed.includes(token));
  const location = new URL(signed);
  const relative = location.pathname + location.search;
  assert.equal(access.inspect(request({}, relative)).sessionId, first.sessionId);
  assert.equal(access.inspect(request({origin:'null'}, relative, 'HEAD')).sessionId, first.sessionId);
  for (const url of [
    relative.replace('/media?', '/download?'), relative.replace('item-1', 'item-2'),
    relative.replace('listing', 'promotion'), relative.replace('amazon', 'tiktok'),
    relative.slice(0,-1), relative.replace('/media?', '/refresh?'),
  ]) assert.equal(access.inspect(request({}, url)).status,403);
  assert.equal(access.inspect(request({origin:'https://public.example'}, relative)).status,403);

  const next = await enable();
  assert.notEqual(next.token, token);
  assert.equal(access.inspect(request(h)).status,403);
  assert.equal(access.inspect(request({},relative)).status,403);
  const resumed = access.inspect(request({...h,'x-fc-video-pair':next.token}));
  assert.equal((await read(resumed)).adoptedId,'original');
});
