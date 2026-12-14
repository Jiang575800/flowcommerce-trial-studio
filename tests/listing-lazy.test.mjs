import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {createListingAssets, projectListing} from '../server/listing-assets.mjs';

const serve = createListingAssets();
const fetchAsset = (url, init) => serve(new Request('http://localhost/' + url, init));
const gzip = {headers:{'Accept-Encoding':'gzip'}};

test('HTTP sample editor preserves originals but ships no inline photos or other products’ references', async () => {
  const [data, pack] = await Promise.all(['studio/data.js','studio/packs/1.js'].map(url=>fetchAsset(url,gzip)));
  const common = gunzipSync(await data.arrayBuffer()).toString();
  const code = gunzipSync(await pack.arrayBuffer()).toString();
  assert.ok(Number(data.headers.get('content-length')) < 600000);
  assert.ok(Number(pack.headers.get('content-length')) < 100000);
  // A bundled example connector contains literal MIME prefixes but no binary payloads.
  for (const script of [common,code]) assert.doesNotMatch(script,/data:image\/\w+;base64,[A-Za-z0-9+/]{24}/);
  const catalog = JSON.parse(common.slice('window.FCsampleData='.length,-1));
  const sample = JSON.parse(code.slice('window.FCpack(1,'.length,-2));
  assert.equal(catalog.cat.items.length,25);
  assert.ok(catalog.cat.items.every(item=>!item.amazon&&!item.tiktok));
  const source = await readFile(new URL('../studio/data.js',import.meta.url),'utf8');
  const first = JSON.parse(source.trim().slice('window.FCsampleData='.length,-1)).cat.items[0];
  assert.deepEqual(sample.references,{amazon:first.amazon,tiktok:first.tiktok});
  const name = Object.keys(sample.assets)[0];
  const image = sample.assets[name].src;
  const raw = await readFile(new URL('../studio/packs/1.js',import.meta.url),'utf8');
  const inline = JSON.parse(raw.trim().slice('window.FCpack(1,'.length,-2)).assets[name].src;
  const r = await fetchAsset(image);
  assert.equal(r.headers.get('content-type'),inline.slice(5,inline.indexOf(';')));
  assert.match(r.headers.get('cache-control'),/immutable/);
  assert.deepEqual(Buffer.from(await r.arrayBuffer()),Buffer.from(inline.split(',')[1],'base64'));
  const head=await fetchAsset(image,{method:'HEAD'});
  assert.equal(head.body,null);
  assert.equal(head.headers.get('content-length'),r.headers.get('content-length'));
  assert.equal((await fetchAsset(image.replace(/\w{32}\./,'0'.repeat(32)+'.'))).status,404);
});

test('only known pack numbers and methods are projected; corrupt input is rejected',async()=>{
  assert.equal(await fetchAsset('studio/packs/26.js'),null);
  assert.equal(await fetchAsset('studio/packs/01.js'),null);
  assert.equal(await fetchAsset('studio/data.js',{method:'POST'}),null);
  assert.throws(()=>projectListing('alert(1)',0),/Unexpected/);
  const r=await fetchAsset('studio/data.js',{headers:{'Accept-Encoding':'gzip;q=0, identity'}});
  assert.equal(r.headers.get('content-encoding'),null);
});
