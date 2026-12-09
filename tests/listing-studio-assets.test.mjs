import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createStudioAssets} from '../server/studio-assets.mjs';
const root=new URL('../',import.meta.url),serve=createStudioAssets(root);
const req=(name,options={})=>new Request(new URL(name,'http://localhost/'),options);
test('published film catalog contains 26 Amazon and 26 TikTok files',async()=>{
 const catalog=JSON.parse(await readFile(new URL('成片与分镜/media-manifest.json',root)));
 assert.equal(catalog.length,52);assert.equal(new Set(catalog.map(x=>x.file)).size,52);
 for(const f of catalog){
  assert.equal(f.audio,true,f.file);
  const bytes=await readFile(new URL('成片与分镜/media/'+f.file,root));
  assert.equal(createHash('sha256').update(bytes).digest('hex'),f.sha256,f.file);
  assert.equal(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'),f.gitBlob,f.file);
  assert(bytes.includes(Buffer.from('soun'))&&bytes.includes(Buffer.from('vide')),f.file);
  const p='成片与分镜/media/'+f.file;
  const head=await serve(req(p,{method:'HEAD'}));
  assert.equal(head?.status,200,p);assert.equal(head.headers.get('content-type'),'video/mp4');assert.equal(+head.headers.get('content-length'),f.bytes);assert.equal(head.body,null);
  const prefix=await serve(req(p,{headers:{range:'bytes=0-11'}}));
  assert.equal(prefix.status,206);assert.equal(prefix.headers.get('content-range'),'bytes 0-11/'+f.bytes);
  const buf=Buffer.from(await prefix.arrayBuffer());assert.equal(buf.length,12);assert.equal(buf.toString('ascii',4,8),'ftyp');
 }
 for(let n=1;n<=26;n++){const rows=catalog.filter(x=>x.product===n);assert.deepEqual(rows.map(x=>x.platform).sort(),['Amazon','TikTok'])}
});
test('asset server serves final bytes and rejects invalid ranges and private paths',async()=>{
 const n='成片与分镜/media/18-TikTok.mp4';const last=await serve(req(n,{headers:{Range:'bytes=-16'}}));assert.equal(last.status,206);assert.equal((await last.arrayBuffer()).byteLength,16);
 const err=await serve(req(n,{headers:{Range:'bytes=9999999999-'}}));assert.equal(err.status,416);
 assert.equal((await serve(req('studio/not-present.js'))).status,404);
 assert.equal((await serve(req(n,{method:'POST'}))).status,405);
 for(const n of ['.git/config','server/demo-api/db.mjs','studio/%2e%2e/.env','studio/%2e%2e%2fserver/db.js','/api/suppliers'])assert.equal(await serve(req(n)),null);
});

test('the regular Studio asset route serves assistant scripts and styles', async () => {
  const assets = [
    ...['icons', 'commands', 'monitor', 'monitor-steps', 'trial-steps', 'more-steps', 'spotlight', 'dock']
      .map(name => [name + '.js', 'text/javascript; charset=utf-8']),
    ['layout.css', 'text/css; charset=utf-8'],
    ['dock.css', 'text/css; charset=utf-8'],
  ];
  for (const [file, contentType] of assets) {
    const response = await serve(req('studio/guided/' + file, { method: 'HEAD' }));
    assert.equal(response?.status, 200, file);
    assert.equal(response.headers.get('content-type'), contentType, file);
    assert.ok(Number(response.headers.get('content-length')) > 0, file);
  }
});
