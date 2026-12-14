import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

const source = await readFile(new URL('../studio/store-listings.js',import.meta.url),'utf8');
const samples = runInNewContext((await readFile(new URL('../studio/catalog.js',import.meta.url),'utf8')) + '\nwindow.FCproducts',{window:{}});
function open(storage = new Map()) {
  const catalog = samples.map(({id,sku}) => ({id:'flow:'+id,flowId:id,sku,store:'样品库'}));
  const draft = {productIds:[]}, messages = [];
  const app = {
    route:'fc-listing', catalog:()=>catalog, current:()=>catalog.at(-1),
    bridge:{a:{current:()=>({locked:false})}, b:{draft:()=>draft}},
    show(route){ this.route=route; }, notify(message){ messages.push(message); }
  };
  const document = new EventTarget();
  document.getElementById = () => null;
  const window = new EventTarget();
  Object.assign(window,{document, Integration:app, FCproducts:samples,
    localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)}});
  runInNewContext(source,{window,document,CustomEvent});
  const api = window.FCStoreListings;
  return {api,storage,draft,app,window,messages,catalog,skus:()=>Array.from(api.listedProducts(),p=>p.sku)};
}

test('两店只在 Amazon 预置三款样品，不改选品库和原始店铺字段',()=>{
  const {api,skus,catalog} = open();
  assert.equal(catalog.length,26);
  assert.equal(api.currentStore(),'Maple & Loom');
  assert.deepEqual(skus(),['FC-02','FC-04']);
  api.switchStore('B');
  assert.equal(api.currentStore(),'Pawberry Co.');
  assert.deepEqual(skus(),['FC-08']);
  api.switchPlatform('tiktok');
  assert.deepEqual(skus(),[]);
  api.switchStore('A');
  assert.deepEqual(skus(),[]);
  assert.equal(api.forRoute('research',catalog),catalog);
  assert.ok(catalog.every(p=>p.store==='样品库'));
});

test('同款双平台合并展示，分平台下架，切店和刷新不会补回已下架商品',()=>{
  const {api,catalog,storage,skus} = open();
  const id = catalog[1].id;
  api.switchPlatform('tiktok');
  assert.ok(api.setListed(id,true));
  assert.ok(api.setListed(id,true));
  assert.deepEqual(skus(),['FC-02']);
  assert.equal(api.forRoute('catalog',catalog).length,2);
  api.switchPlatform('all');
  assert.deepEqual(skus(),['FC-02','FC-04']);
  assert.deepEqual(Array.from(api.listedProducts()[0].listingPlatforms),['amazon','tiktok']);
  assert.equal(api.setListed(id,false),false);
  assert.ok(api.setListed(id,false,'A.amazon'));
  assert.deepEqual(Array.from(api.allListings()[0].listingPlatforms),['tiktok']);
  assert.ok(api.setListed(id,false,'A.tiktok'));
  assert.deepEqual(skus(),['FC-04']);
  api.switchStore('B');
  assert.equal(api.setListed(id,true,'A.amazon'),false);
  assert.ok(api.setListed(catalog[7].id,false,'B.amazon'));
  const next = open(storage);
  assert.deepEqual(next.skus(),[]);
  next.api.switchStore('A');
  assert.deepEqual(next.skus(),['FC-04']);
});

test('只有正在编辑的商品能一键上架，投流承接本店本平台，拒绝过时按钮',()=>{
  const {api,app,draft,catalog,skus} = open();
  const backpack = catalog.at(-1), stale = api.scopeKey();
  api.switchPlatform('tiktok');
  api.listAndPromote(backpack.id,stale);
  api.listAndPromote(catalog[1].id,api.scopeKey());
  assert.deepEqual(skus(),[]);
  assert.equal(app.route,'fc-listing');
  api.listAndPromote(backpack.id,api.scopeKey());
  assert.equal(app.route,'work');
  assert.deepEqual(skus(),['FC-26']);
  assert.deepEqual(Array.from(draft.productIds),[backpack.flowId]);
  api.switchStore('B','monitor');
  assert.deepEqual(skus(),[]);
  assert.equal(api.forRoute('work',catalog),catalog);
  assert.deepEqual(Array.from(draft.productIds),[backpack.flowId]);
});

test('浏览器写入失败时不跳转，不展示虚假的上架成功',()=>{
  const {api,window,app,skus,messages} = open();
  window.localStorage.setItem = ()=>{throw Error('quota')};
  api.listAndPromote(app.current().id,api.scopeKey());
  assert.equal(app.route,'fc-listing');
  assert.deepEqual(skus(),['FC-02','FC-04']);
  assert.equal(api.switchPlatform('tiktok'),false);
  assert.equal(api.platform(),'amazon');
  assert.match(messages.at(-1),/未能保存/);
});

test('同一浏览器的另一个标签页下架后，监控列表移除该款且不改动投流草稿，另一家店保持不变',()=>{
  const {api,app,draft,catalog,storage,window,skus} = open();
  app.route='monitor';
  draft.productIds = [catalog[1].flowId,catalog[3].flowId];
  assert.deepEqual(skus(),['FC-02','FC-04']);
  const another = open(storage);
  assert.ok(another.api.setListed(catalog[1].id,false));
  const key = [...storage.keys()].find(k=>k.endsWith('A.amazon'));
  window.dispatchEvent(Object.assign(new Event('storage'),{key}));
  assert.deepEqual(skus(),['FC-04']);
  assert.deepEqual(Array.from(draft.productIds),[catalog[1].flowId,catalog[3].flowId]);
  assert.equal(app.route,'monitor');
  api.switchStore('B');
  assert.deepEqual(skus(),['FC-08']);
});

test('当前平台的记录损坏时不自动恢复预置商品，也不覆盖原始记录',()=>{
  const storage = new Map([['fc.demo.listings.v2.A.amazon','{']]);
  const {api,catalog,skus,messages} = open(storage);
  assert.deepEqual(skus(),[]);
  assert.equal(api.setListed(catalog[1].id,true),false);
  assert.match(messages.at(-1),/原数据已保留/);
  assert.equal(storage.get('fc.demo.listings.v2.A.amazon'),'{');
  assert.ok(api.switchPlatform('tiktok'));
  assert.ok(api.setListed(catalog[1].id,true));
  assert.deepEqual(skus(),['FC-02']);
});
