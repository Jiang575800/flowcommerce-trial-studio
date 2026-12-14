import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {displayStudio} from '../static-demo/display-data.mjs';
import {createStudioAssets} from '../server/studio-assets.mjs';
import {referenceUrl} from '../server/video-generation-references.mjs';

const root = new URL('../', import.meta.url);
const read = name => readFile(new URL(name, root), 'utf8');
const sources = JSON.parse(await read('data/fc12-listing-sources.json'));
const data = await read('studio/data.js');
const profile = await read('studio/listing/fc12.js');
const originalPhotos = ['ownB08NC27SNG','old12_g1','old12_a2','old12_a5','old12_g4','old12_v1-12','old12_v1-11'];
const photoIds = ['O01','O02','O03','O04','O05','A01','A02','A03','A04'].map(id => 'FC-12-' + id);
const authoringKey = platform => platform === 'amazon' ? 'US' : 'tiktok/US';
const publicKey = platform => 'presentation/' + authoringKey(platform);

function load(presentation) {
  const context = vm.createContext({window:{}});
  vm.runInContext(presentation ? displayStudio(data) : data, context);
  vm.runInContext(profile, context);
  const {cat,bundle} = context.window.FCsampleData;
  const item = cat.items.find(x => x.asin === sources.originalAsin);
  assert.equal(item.n, 12);
  assert.equal(cat.items.filter(x => x.listing).length, 1);
  const state = {
    catalog25:item.asin, f:{name:item.original, color:item.color, material:item.material, size:item.spec},
    specs25:{...item.specs}, photos:originalPhotos.slice(), photos122:item.asin,
    exampleFields:['sku','price'], offers:{US:{price:item.price,stock:''},'tiktok/US':{price:item.price,stock:''}}
  };
  return {state, assets:bundle.assets, prepare:key => item.listing.prepare(state, originalPhotos, key)};
}

for (const [mode,key] of [['authoring',authoringKey],['public',publicKey]]) {
  test('FC-12 '+mode+' uses separate US offers and upgrades only once', () => {
    const {state,prepare} = load(key === publicKey);
    prepare(key);
    assert.equal(state.f.name,'Vorspack Medium Black Travel Toiletry Bag');
    assert.equal(state.f.gtin,'040000000129');
    assert.equal(state.f.brief.split('\n\n').length,3);
    assert.equal(state.specs25.使用方式,'手提、通过侧提环悬挂、行李箱内收纳');
    assert.deepEqual([...state.photos],photoIds);
    const amazon = state.offers[key('amazon')], tiktok = state.offers[key('tiktok')];
    assert.deepEqual({...amazon},{price:'15.99',stock:'120',condition:'New',fulfillment:'FBA'});
    assert.deepEqual({...tiktok},{price:'14.99',stock:'80'});
    state.photos = [];
    state.f.manufacturer = '';
    state.specs25.用途 = '';
    tiktok.price = '';
    amazon.stock = 0;
    const before = JSON.stringify(state);
    prepare(key);
    assert.equal(JSON.stringify(state),before);
  });
}

test('FC-12 preserves edited legacy facts, album order, zero inventory and other drafts', () => {
  const {state,prepare} = load(true);
  Object.assign(state.f,{name:'Merchant name',sku:'CUSTOM',modelNumber:'Existing',brief:'Description'});
  state.specs25.用途 = '已有用途';
  state.photos = ['uploaded',...state.photos.reverse()];
  const before = state.photos.slice();
  state.drafts = {amazon:{copy:{title:'Existing copy'}}};
  state.offers['presentation/US'] = {price:'22.50',stock:0,fulfillment:'FBM'};
  state.offers['presentation/tiktok/US'] = {price:'15.99',stock:'0'};
  prepare(publicKey);
  assert.equal(state.f.name,'Merchant name');
  assert.equal(state.f.sku,'CUSTOM');
  assert.equal(state.f.modelNumber,'Existing');
  assert.equal(state.f.brief,'Description');
  assert.equal(state.specs25.用途,'已有用途');
  assert.deepEqual(state.photos,before);
  assert.deepEqual(state.offers['presentation/US'],{price:'22.50',stock:0,fulfillment:'FBM',condition:'New'});
  assert.deepEqual(state.offers['presentation/tiktok/US'],{price:'15.99',stock:'0'});
  assert.deepEqual(state.offers.US,{price:'',stock:''});
  assert.equal(state.drafts.amazon.copy.title,'Existing copy');
});

test('FC-12 source catalogue matches all nine full-resolution studio assets', async () => {
  const {assets} = load(true);
  const serve = createStudioAssets(root);
  assert.deepEqual(sources.images.map(r => r.key),photoIds);
  for (const image of sources.images) {
    const url = assets[image.key].src;
    assert.equal(url,image.file);
    assert.equal(referenceUrl(url,{}),'/'+url);
    const response = await serve(new Request(new URL(url,'http://localhost/')));
    assert.equal(response.status,200);
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.equal(bytes.length,image.byte_size);
    assert.equal(createHash('sha256').update(bytes).digest('hex'),image.sha256);
  }
});
