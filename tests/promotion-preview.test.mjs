import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {createStudioAssets} from '../server/studio-assets.mjs';

const root=new URL('../', import.meta.url);
const read=name=>readFile(new URL(name,root),'utf8');
const ctx=vm.createContext({window:{}});
vm.runInContext(await read('studio/catalog.js'),ctx);
vm.runInContext(await read('studio/promotion-previews/examples.js'),ctx);
const {FCproducts:products,FCPromotionExamples:examples}=ctx.window;
const manifest=JSON.parse(await read('成片与分镜/media-manifest.json'));
const serve=createStudioAssets(root);
const get=(path,method='GET')=>serve(new Request(new URL(path,'http://localhost/'),{method}));

test('25 curated examples bind to both the catalogue ID and original ASIN; no backpack or foreign-product fallback',()=>{
  const curated=products.filter(p=>p.n<=25);
  assert.equal(Object.keys(examples).length,25);
  for(const p of curated){
    assert.equal(examples[p.id].original,p.original);assert.equal(examples[p.id].name,p.name);assert.equal(examples[p.id].n,p.n);
  }
  assert.equal(examples[products.find(p=>p.n===26).id],undefined);
});

test('each of the 25 US photo posts keeps the archived copy and carries its own English display title and hashtags',async()=>{
  const labels=JSON.parse(await read('data/tiktok-photo-labels.json')), samples=products.filter(p=>p.n<=25);
  assert.deepEqual(new Set(Object.keys(labels)),new Set(samples.map(p=>p.original)));
  for(const p of samples){
    const {post,caption}=examples[p.id], original=ctx.window.FCbrief[p.id].tiktok, label=labels[p.original];
    assert.equal(caption,original.desc);assert.equal(post.fullTitle,original.title);assert.equal(post.shortTitle,label.shortTitle);
    assert.match(post.shortTitle,/[A-Za-z]/);assert.doesNotMatch(post.shortTitle,/[\u3400-\u9fff]/);assert(post.shortTitle.length<=original.title.length);
    if(p.brand)assert(post.shortTitle.startsWith(p.brand+' '));
    assert.deepEqual(Array.from(post.tags),label.tags);assert(post.tags.length>0);
    assert.equal(new Set(post.tags.map(t=>t.toLowerCase())).size,post.tags.length);
    for(const tag of post.tags)assert.match(tag,/^#(?=[A-Za-z0-9]*[A-Za-z])[A-Za-z0-9]+$/);
  }
  assert.deepEqual(labels.B08NSFV92Z,{shortTitle:'YGEOMER Floating Shelves, Set of 4',tags:['#FloatingShelves','#DeskSetup','#WallDecor']});
});

test('all selected formats point at finished, product-specific local media and original plan sections',async()=>{
  const sources=new Set();
  for(const p of products.filter(p=>p.n<=25)){
    const x=examples[p.id];
    for(const key of ['aplus','cards']){
      assert.equal(x[key].length,3);
      assert.equal(x[key].flatMap(frame=>frame.copy).length,key==='aplus'?5:3);
      for(const [i,frame] of x[key].entries()){
        assert.equal(frame.src,`studio/promotion-previews/${String(p.n).padStart(2,'0')}/${key}-${i+1}.jpg`);
        assert.equal(frame.width,key==='aplus'?1464:1000);assert.equal(frame.height,key==='aplus'?[630,650,536][i]:1130);
        assert(!sources.has(frame.src));sources.add(frame.src);assert(frame.copy.every(([a,b])=>a&&b));
        const res=await get(frame.src);assert.equal(res.status,200);assert.equal(res.headers.get('content-type'),'image/jpeg');
        const buf=Buffer.from(await res.arrayBuffer());assert.equal(buf.readUInt16BE(0),0xffd8);assert.equal(buf.readUInt16BE(buf.length-2),0xffd9);
      }
    }
    assert(x.caption);
    const film=manifest.find(f=>f.product===p.n&&f.platform==='TikTok');assert.equal(x.film.src,'成片与分镜/media/'+film.file);
    assert.equal((await get(x.film.poster,'HEAD')).status,200);
    assert.match(x.Amazon.ads,/Sponsored Products/);assert.match(x.TikTok.ads,/GMV Max/);
    assert.match(x.TikTok.partners,/英文邀约/);assert.match(x.TikTok.partners,/拍摄任务/);assert.match(x.TikTok.incubation,/### /);
    assert(x.TikTok.audience);assert(x.Amazon.audience);
  }
  assert.equal(sources.size,150);
});

test('the single-product result action consumes the click, uses the checked product, and leaves configuration and saving separate',async()=>{
  const listeners=new Map(),calls=[];
  const p=products[0],root={},scroller={scrollTop:670},doc={addEventListener:(type,fn)=>listeners.set(type,fn),querySelector:s=>s==='#content'?scroller:null};
  const integration={route:'work',engine:'trial',roots:{'trial-host':root},
    bridge:{a:{current:()=>({id:'trial-1',market:'US'})}},catalog:()=>[{trialId:'trial-1',flowId:p.id}]};
  const w={Integration:integration,FCproducts:products,FCPromotionExamples:examples,FCPromotionGallery:()=>{},FCPromotionPreview:{open:(r,read,opts)=>calls.push([r,read(),opts])}};
  root.querySelector=()=>null;
  vm.runInNewContext(await read('studio/tree.js'),{window:w,document:doc,Promise,console});
  function fire(scope,work){
    let prevented=false,stopped=false;
    const b={matches:s=>work==='generate'&&s.includes('button[data-work="generate"]'),getRootNode:()=>scope,dataset:{work},disabled:false,hasAttribute:()=>false};
    listeners.get('click')({composedPath:()=>[b],preventDefault:()=>prevented=true,stopImmediatePropagation:()=>stopped=true});
    return [prevented,stopped];
  }
  assert.deepEqual(fire(root,'generate'),[true,true]);await new Promise(r=>setImmediate(r));
  assert.equal(calls.length,1);assert.equal(calls[0][1].product.id,p.id);assert.equal(calls[0][2].reveal,true);
  fire(root,'generate');scroller.scrollTop-=100;await new Promise(r=>setImmediate(r));
  assert.equal(calls[1][2].reveal,false,'a pending open must respect scrolling that started before the viewer was ready');
  assert.deepEqual(fire({},'generate'),[false,false]);assert.deepEqual(fire(root,'saveRollout'),[false,false]);
  integration.engine='flow';assert.deepEqual(fire(root,'generate'),[false,false]);
});
