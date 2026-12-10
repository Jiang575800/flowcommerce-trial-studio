import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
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


async function timelineHarness() {
  const source = await readFile(new URL('../studio/home-experience.js',import.meta.url),'utf8');
  const document = {
    currentScript:{src:'https://example.test/studio/home-experience.js'},
    head:{append() {}}, createElement:() => ({}), addEventListener() {},
    getElementById:() => null, querySelector:() => null
  };
  const scope = {document, window:{}, URL};
  vm.runInNewContext(source.replace('  init();\n})();', '  globalThis.connect = connectTimeline;\n})();'),scope);
  const video = Object.assign(new EventTarget(),{
    currentTime:0, duration:NaN, readyState:0, seekable:{length:0}
  });
  const attributes = new Map();
  const slider = Object.assign(new EventTarget(),{
    style:{setProperty() {}}, setAttribute:(key,value) => attributes.set(key,value)
  });
  const timecode = {textContent:''};
  const chapters = Array.from({length:7},() => ({setAttribute(key,value) { this[key] = value; }}));
  const seek = scope.connect(video,slider,timecode,{children:chapters});
  return {video,slider,timecode,chapters,seek,attributes};
}

test('the last chapter or slider choice made before metadata is applied once the film can seek',async() => {
  const {video,slider,timecode,chapters,seek} = await timelineHarness();
  assert.equal(timecode.textContent,'0:00 / 1:04');
  seek(13);
  seek(54);
  assert.equal(timecode.textContent,'0:54 / 1:04');
  assert.equal(chapters[6]['aria-pressed'],'true');
  assert.equal(video.currentTime,0);
  video.duration = 64;
  video.readyState = 1;
  let downloaded = 8;
  video.seekable = {length:2,start:i => i ? 60 : 0,end:i => i ? 64 : downloaded};
  video.dispatchEvent(new Event('loadedmetadata'));
  assert.equal(video.currentTime,0);
  assert.equal(video.preload,'auto');
  slider.value = '40';
  slider.dispatchEvent(new Event('change'));
  downloaded = 64;
  video.dispatchEvent(new Event('progress'));
  assert.equal(video.currentTime,40);
  assert.equal(chapters[4]['aria-pressed'],'true');
  video.currentTime = 42;
  video.dispatchEvent(new Event('timeupdate'));
  assert.equal(timecode.textContent,'0:42 / 1:04');
});

test('a drag keeps its preview through playback ticks and can seek backwards, to zero, or to the end',async() => {
  const {video,slider,timecode,chapters,attributes} = await timelineHarness();
  Object.assign(video,{duration:64,currentTime:30,readyState:4});
  video.dispatchEvent(new Event('loadedmetadata'));
  slider.value = '13';
  slider.dispatchEvent(new Event('input'));
  video.currentTime = 31;
  video.dispatchEvent(new Event('timeupdate'));
  assert.equal(slider.value,'13');
  assert.equal(video.currentTime,31);
  assert.equal(timecode.textContent,'0:13 / 1:04');
  slider.dispatchEvent(new Event('change'));
  assert.equal(video.currentTime,13);
  assert.equal(chapters[1]['aria-pressed'],'true');
  for (const seconds of [0,64]) {
    slider.value = String(seconds);
    slider.dispatchEvent(new Event('input'));
    slider.dispatchEvent(new Event('change'));
    assert.equal(video.currentTime,seconds);
    assert.equal(attributes.get('aria-valuetext'),timecode.textContent);
  }
  slider.value = '16';
  slider.dispatchEvent(new Event('input'));
  slider.dispatchEvent(new Event('pointercancel'));
  assert.equal(slider.value,'64');
  assert.equal(timecode.textContent,'1:04 / 1:04');
});

test('releasing the thumb at its original position resumes the clock even without a change event',async() => {
  const {video,slider,timecode} = await timelineHarness();
  Object.assign(video,{duration:64,currentTime:12,readyState:4});
  video.dispatchEvent(new Event('loadedmetadata'));
  for (const value of ['24','12']) {
    slider.value = value;
    slider.dispatchEvent(new Event('input'));
  }
  video.currentTime = 13;
  slider.dispatchEvent(new Event('pointerup'));
  assert.equal(video.currentTime,12);
  video.currentTime = 14;
  video.dispatchEvent(new Event('timeupdate'));
  assert.equal(timecode.textContent,'0:14 / 1:04');
});
