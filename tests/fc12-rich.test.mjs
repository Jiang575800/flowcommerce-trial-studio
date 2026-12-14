import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {displayStudio} from '../static-demo/display-data.mjs';

const file = name => new URL('../' + name,import.meta.url);
const read = name => readFile(file(name),'utf8');
const [data,model,config] = await Promise.all(['studio/data.js','studio/listing/rich-content.js','studio/listing/fc12-rich.js'].map(read));
const plain = value => JSON.parse(JSON.stringify(value));
const asin = 'B08NC27SNG';

function setup(mode='public') {
  const window = {};
  const sandbox = vm.createContext({window,structuredClone});
  vm.runInContext(mode==='public' ? displayStudio(data) : data,sandbox);
  const items = window.FCsampleData.art.items;
  const before = JSON.stringify(items);
  vm.runInContext(model+'\n'+config,sandbox);
  assert.ok(JSON.stringify(items) === before,'unmodified catalog, gallery photos, copy and facts');
  return {api:window.FCListingRich,item:items.find(x=>x.asin===asin),items};
}

function oldRich(x,tt) {
  const rows = tt ? plain(x.mobile) : x.features.map(([t,b],i)=>({t,b,p:i+1}));
  if (!tt) {
    Object.assign(rows[0],{p:6,b:x.more[0]});
    Object.assign(rows[4],{p:7,b:x.more[1]});
  }
  return {look:'original',rows};
}

for (const mode of ['public','local']) {
  test('FC-12 第五步按原始 ASIN 载入双平台内容，隔离相册与其他商品 · '+mode, () => {
    const {api,item,items} = setup(mode);
    for (const other of items.filter(x=>x.asin!==asin)) {
      const draft = {res:{rich:{rows:[]}}};
      for (const tt of [false,true]) {
        const base = oldRich(other,tt);
        assert.equal(api.defaults(other,tt,base),base);
        assert.equal(api.upgrade(draft,other,tt),false);
      }
      assert.equal(draft.richRevision,undefined);
    }
    const amazon = api.defaults({...item,n:2},false);
    assert.deepEqual(plain(amazon.rows.map(r=>r.p)),['FC-12-O02','FC-12-A01','FC-12-A03',4,'FC-12-O05']);
    assert.deepEqual(plain(amazon.rows.map(r=>r.t)),['From suitcase to sink','Everything in Its Place','Quick-Access Front Pocket','Easy to Carry','Ready for Your Next Trip']);
    assert.match(amazon.rows[1].b,/Three mesh pockets.+a zippered mesh pocket/);
    assert.match(amazon.rows[2].b,/without opening the main compartment/);
    assert.deepEqual(plain(item.facts),['Medium','10 × 5 × 5.5 in','Black']);
    assert.equal(item.photos[4][0],'old12_g4');
    assert.equal(item.photos[5][0],'old12_v1-12');
    const tiktok = api.defaults(item,true);
    assert.deepEqual(plain(tiktok.rows.map(r=>r.p)),['FC-12-A02','FC-12-A03',5]);
    assert.deepEqual(plain(tiktok.rows.map(r=>r.t)),['Pack More, Dig Less','Grab What You Need','Pack Up and Go']);
    const contents = JSON.stringify([amazon,tiktok]);
    assert.doesNotMatch(contents,/styling examples|waterproof|leakproof|genuine leather|hook|antibacterial/i);
    amazon.rows[0].t='Custom';
    assert.equal(api.defaults(item,false).rows[0].t,'From suitcase to sink');
  });
}

test('旧稿逐字段升级，保留商家修改、留空、选图、布局及其他步骤', () => {
  const {api,item} = setup();
  for(const tt of [false,true]) {
    const original = oldRich(item,tt), fresh = api.defaults(item,tt);
    const work = {res:{rich:structuredClone(original),gallery:[{p:5}],copy:{title:'Custom'}},
      p:[...item.prompts[+tt]],ran:{4:item.prompts[+tt][2]},edited:{4:true}};
    const unchanged = structuredClone(work);
    assert.equal(api.upgrade(unchanged,item,tt,()=>original),true);
    assert.deepEqual(plain(unchanged.res.rich),plain(fresh));
    Object.assign(work.res.rich,{look:'paper',left:false});
    const rows = work.res.rich.rows;
    rows[0].t='My title';
    rows[1].b='';
    rows[1].p='my-upload';
    rows[2].b='My text';
    work.p[2]+='\nMy requirement';
    assert.equal(api.upgrade(work,item,tt,()=>original),true);
    assert.equal(work.res.rich.look,'paper');
    assert.equal(work.res.rich.left,false);
    assert.equal(rows[0].t,'My title');
    assert.equal(rows[0].b,fresh.rows[0].b);
    assert.equal(rows[1].t,fresh.rows[1].t);
    assert.equal(rows[1].b,'');
    assert.equal(rows[1].p,'my-upload');
    assert.equal(rows[2].b,'My text');
    assert.equal(rows[2].p,fresh.rows[2].p);
    assert.equal(work.p[2],api.brief(item,tt)+'\nMy requirement');
    assert.equal(work.ran[4],api.brief(item,tt));
    assert.deepEqual(work.res.gallery,[{p:5}]);
    assert.equal(work.res.copy.title,'Custom');
    rows[0].b=original.rows[0].b;
    assert.equal(api.upgrade(work,item,tt,()=>original),false);
    assert.equal(rows[0].b,original.rows[0].b);
  }
});

test('复用商品信息与视频登记的九张原始素材，按相对路径校验文件内容', async () => {
  const source = JSON.parse(await read('data/fc12-listing-sources.json'));
  const lab = JSON.parse(await read('server/video-lab/materials/fc12.json'));
  const {api,item} = setup();
  assert.equal(source.originalAsin,asin);
  assert.equal(lab.asin,asin);
  assert.equal(source.images.length,9);
  for (const row of source.images) {
    const match = lab.album.find(f=>f.asset_id===row.asset.asset_id);
    assert.equal(match.file,row.file);
    assert.equal(match.sha256,row.sha256);
    assert.equal(createHash('sha256').update(await readFile(file(row.file))).digest('hex'),row.sha256);
  }
  for(const tt of [false,true]) {
    for(const {p} of api.defaults(item,tt).rows) {
      if (typeof p==='string') assert.ok(source.images.some(x=>x.key===p));
    }
    const [id,[x,y,w,h]] = api.profile(item,tt).frames[4];
    assert.equal(id,item.photos[4][0]);
    assert.ok(y>=14 && y+h<47 && x>2 && x+w<48);
  }
});
