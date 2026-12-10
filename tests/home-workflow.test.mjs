import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {connectHomeEntry} from '../frontend/monitor/compose-studio.mjs';
import {createStudioAssets} from '../server/studio-assets.mjs';

test('home entry points route to research before the tutorial loads',async()=>{
  const original=await readFile(new URL('../index.html',import.meta.url),'utf8');
  const html=connectHomeEntry(original);
  assert.ok(html.includes('<button class="primary" data-route="research">進入工作台</button>'));
  assert.ok(html.includes('<button data-route="research">進入工作台探索</button>'));
  assert.equal(connectHomeEntry(html),html);
});

test('the home tutorial, poster and timed captions are available to the player',async()=>{
  const serve=createStudioAssets();
  const url=name=>'http://localhost/studio/tutorial/'+name;
  const part=await serve(new Request(url('workflow.mp4'),{headers:{Range:'bytes=0-31'}}));
  assert.equal(part.status,206);
  assert.equal(part.headers.get('content-type'),'video/mp4');
  assert.equal(Buffer.from(await part.arrayBuffer()).toString('ascii',4,8),'ftyp');
  const poster=await serve(new Request(url('poster.jpg'),{method:'HEAD'}));
  assert.equal(poster.status,200);
  assert.equal(poster.headers.get('content-type'),'image/jpeg');
  const captions=await serve(new Request(url('workflow.zh.vtt')));
  assert.match(captions.headers.get('content-type'),/^text\/vtt/);
  const content=await captions.text();
  assert.ok(content.startsWith('WEBVTT'));
  assert.ok(content.includes('00:01:04.000'));
});
