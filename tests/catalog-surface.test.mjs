import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {webcrypto} from 'node:crypto';
import vm from 'node:vm';

const [modelSource, surfaceSource, html] = await Promise.all([
  readFile(new URL('../studio/catalog-model.js', import.meta.url), 'utf8'),
  readFile(new URL('../studio/catalog-surface.js', import.meta.url), 'utf8'),
  readFile(new URL('../index.html', import.meta.url), 'utf8'),
]);

// Follow the existing inline-module tests: exercise the Operations actually
// shipped in index.html, not a test reimplementation of its validation rules.
const operationsStart = html.indexOf('window.Operations=(()=>{');
const operationsEnd = html.indexOf('</script>', operationsStart);
assert(operationsStart >= 0 && operationsEnd > operationsStart);
const operationsScript = new vm.Script(html.slice(operationsStart, operationsEnd));
const modelScript = new vm.Script(modelSource);
const listingsScript = new vm.Script(await readFile(new URL('../studio/store-listings.js',import.meta.url),'utf8'));

// Expose closed presentation functions only inside the VM. The shipped module
// and its public API are unchanged; no DOM/browser implementation is mocked.
const closureEnd = surfaceSource.lastIndexOf('})();');
assert(closureEnd > 0);
const surfaceScript = new vm.Script(surfaceSource.slice(0, closureEnd) + `
  window.__catalogTest = {
    handleAction, variantsHTML, productHTML, displaySwitch, schedule,
    replaceRenderer(fn) { render = fn; }
  };
` + surfaceSource.slice(closureEnd));

const plain = value => JSON.parse(JSON.stringify(value));
const product = (key, overrides = {}) => ({
  id:'flow:' + key, flowId:key, source:'flow', sourceId:key,
  name:'Product ' + key, sku:key.toUpperCase(), store:'Store',
  category:'Clothing', price:20, currency:'USD', demo:false,
  ...overrides,
});

function harness(catalog = [product('one')]) {
  let state, current = catalog[0];
  const calls = [], timers = [], draft = {productIds:[]};
  const integration = {
    route:'catalog',
    catalog:() => catalog,
    current:() => current,
    select(id) { current = catalog.find(row => row.id === id); return !!current; },
    operationsState:() => state,
    async mutateOperations(change) {
      const result = change(structuredClone(state));
      if (!result.skip) state = result.state;
      return result.result;
    },
    notify(message) { calls.push(['notify', message]); },
    show(route, engine) { calls.push(['show', route, engine]); this.route = route; },
    bridge:{a:{current:()=>({locked:false})},b:{
      products:() => [],
      modal(type) { calls.push(['modal', type]); },
      draft:() => draft,
    }},
  };
  const records = new Map();
  const context = vm.createContext({
    localStorage:{getItem:key=>records.get(key)??null,setItem:(key,value)=>records.set(key,value)},
    CustomEvent,
    Integration:integration, crypto:webcrypto, structuredClone, URL, Intl,
    location:{href:'https://example.test/'},
    document:{
      currentScript:{src:'https://example.test/studio/catalog-surface.js'},
      addEventListener() {}, dispatchEvent() {}, getElementById() { return null; },
    },
    addEventListener() {},
    setTimeout(fn) { timers.push(fn); return timers.length; },
    UII18n:{locale:'zh-Hans', productName:(_id, value) => value, toT:value => value},
  });
  context.window = context;
  listingsScript.runInContext(context);
  modelScript.runInContext(context);
  operationsScript.runInContext(context);
  state = context.Operations.blank();
  surfaceScript.runInContext(context); // No roots: retain all native UI mounting.
  return {
    context, M:context.FCCatalogModel, O:context.Operations,
    surface:context.__catalogTest, catalog, calls, draft,
    state:() => state,
    settle() {
      let frames = 0;
      while (timers.length && frames++ < 10) timers.shift()();
      assert.equal(timers.length, 0, 'presentation updates must settle');
    },
  };
}

test('unknown prices remain unknown; explicit numeric zero remains zero', () => {
  const {M} = harness();
  for (const value of [null, undefined, '', '   ', false, [], {}, NaN, Infinity, -1]) {
    const row = M.products([product('one', {price:value})], [])[0];
    assert.equal(row.price, null, 'invalid price: ' + String(value));
    assert.equal(row.checks.price, false);
    assert.equal(M.money(value, 'USD', 'en-US'), '—');
  }
  for (const value of [0, '0', ' 0 ']) {
    const row = M.products([product('one', {price:value})], [])[0];
    assert.equal(row.price, 0);
    assert.equal(row.checks.price, true);
    assert.equal(M.money(value, 'USD', 'en-US'), '$0.00');
  }
});

test('a missing currency is not inferred as USD or a completed price field', () => {
  const {M} = harness();
  for (const currency of [null, undefined, '', ' ', 'usd']) {
    const row = M.products([product('one', {price:18, currency})], [])[0];
    assert.equal(row.price, 18);
    assert.equal(row.currency, null);
    assert.equal(row.checks.price, false);
    assert.equal(M.money(row.price, row.currency, 'en-US'), '18');
  }
});

test('price sorting groups currencies before comparing amounts and puts unknowns last', () => {
  const {M} = harness();
  const rows = M.products([
    product('usd-low', {price:2}), product('eur-high', {price:100, currency:'EUR'}),
    product('unknown-currency', {price:0, currency:null}), product('usd-high', {price:50}),
    product('eur-low', {price:10, currency:'EUR'}), product('unknown-price', {price:null}),
  ], []);
  assert.deepEqual(Array.from(M.filter(rows, {sort:'price-asc'}), p => p.flowId),
    ['eur-low','eur-high','usd-low','usd-high','unknown-currency','unknown-price']);
  assert.deepEqual(Array.from(M.filter(rows, {sort:'price-desc'}), p => p.flowId),
    ['eur-high','eur-low','usd-high','usd-low','unknown-currency','unknown-price']);
  assert.equal(rows[0].flowId, 'usd-low', 'sorting must not mutate the catalog projection');
});

test('source filtering does not mix demo, live, orphan or default rows into set specifications', () => {
  const catalog = [product('sample', {demo:true}), product('merchant')];
  const {M} = harness(catalog);
  const variants = [
    {id:'sample:default', productId:'flow:sample', sku:'SAMPLE', unspecified:true},
    {id:'sample:demo', productId:'flow:sample', sku:'SAMPLE-BLACK', mode:'demo', demo:true, color:'Black', size:'M'},
    {id:'sample:live', productId:'flow:sample', sku:'SAMPLE-LIVE', mode:'live', demo:false, color:'White', size:'L'},
    {id:'merchant:live', productId:'flow:merchant', sku:'M-LIVE', mode:'live', demo:false, color:'Blue', size:'S'},
    {id:'merchant:demo', productId:'flow:merchant', sku:'M-DEMO', mode:'demo', demo:true, color:'Red', size:'XL'},
    {id:'orphan', productId:'flow:removed', sku:'REMOVED', mode:'live'},
  ];
  const before = structuredClone(variants);
  const rows = M.products(catalog, [], {variants});
  assert.deepEqual(Array.from(rows[0].variants, v => v.id), ['sample:default','sample:demo']);
  assert.deepEqual(Array.from(rows[0].specified, v => v.id), ['sample:demo']);
  assert.deepEqual(Array.from(rows[1].specified, v => v.id), ['merchant:live']);
  assert.deepEqual(variants, before, 'projection must not rewrite record provenance');
});

test('Operations default SKUs remain available without being counted as configured specifications', () => {
  const catalog = [product('sample', {demo:true}), product('merchant')];
  const {M, O, surface} = harness(catalog);
  const state = O.ensure(O.blank());
  const rows = M.products(catalog, [], state);
  assert.equal(state.variants.length, 2);
  for (const row of rows) {
    assert.equal(row.skuCount, 1);
    assert.equal(row.specified.length, 0);
    assert.equal(M.matrix(row.specified), null);
    assert.doesNotMatch(surface.variantsHTML(row), /data-fc-catalog-variant=/,
      'a default placeholder must not expose an edit-specific-dimensions action');
  }
});

test('generated fallback art is not treated as an uploaded product image', () => {
  const {M} = harness();
  const row = M.products([product('one', {image:'data:image/svg+xml,fallback'})], [{id:'one', image:''}])[0];
  assert.equal(row.image, '');
  assert.equal(row.checks.image, false);
});

test('the native unspecified-platform placeholder does not complete the platform field', () => {
  const {M} = harness();
  const missing = M.products([product('one')], [{id:'one',platforms:['未指定平台','unknown']}])[0];
  assert.deepEqual(plain(missing.platforms), []);
  assert.equal(missing.checks.platforms, false);
  const known = M.products([product('one', {platformProductIds:{TikTok:'123'}})],
    [{id:'one',platforms:['未指定平台','Amazon']}])[0];
  assert.deepEqual(plain(known.platforms), ['Amazon','TikTok']);
  assert.equal(known.checks.platforms, true);
});

test('the color-size matrix contains only recorded pairs, including numeric size labels', () => {
  const {M} = harness();
  const variants = [
    {id:'black-42', color:'Black', size:42},
    {id:'white-m', color:'White', size:'M'},
    {id:'black-m', color:'Black', size:'M'},
  ];
  const grid = M.matrix(variants);
  assert.deepEqual(plain(grid.colors), ['Black','White']);
  assert.deepEqual(plain(grid.sizes), ['42','M']);
  assert.deepEqual(plain(grid.cells.map(row => row.map(cell => cell.map(v => v.id)))),
    [[['black-42'],['black-m']],[[],['white-m']]]);
  assert.equal(grid.cells.flat(2).length, variants.length, 'no synthetic combination is created');
});

test('missing dimensions use the list view instead of invented matrix labels', () => {
  const {M} = harness();
  for (const variant of [
    {color:'Black',size:''}, {color:' ',size:'M'}, {color:null,size:'M'},
    {color:'Black',size:'M',unspecified:true},
  ]) assert.equal(M.matrix([variant]), null);
  assert.equal(M.matrix([]), null);
});

test('legacy SKU imports inherit a saved source identity and preserve unknown prices', async () => {
  const catalog = [product('sample', {demo:true})];
  const {M, O, state} = harness(catalog);
  await O.tx(s => O.saveVariant(s, {id:'kept-id',productId:catalog[0].id,sku:'SAMPLE-M',
    color:'Black',size:'M',price:null,status:'active',mode:'demo',demo:true}));
  const input = [{id:'kept-id',productId:catalog[0].id,sku:'SAMPLE-M',price:'',status:'inactive'}];
  const before = structuredClone(input);
  await O.tx(s => O.importRows(s, 'variants', M.prepareVariantImport(input, s.variants, catalog)));
  const saved = state().variants.find(v => v.id === 'kept-id');
  assert.deepEqual([saved.id,saved.productId,saved.mode,saved.demo,saved.price,saved.size,saved.color],
    ['kept-id',catalog[0].id,'demo',true,null,'M','Black']);
  assert.equal(saved.status, 'inactive');
  assert.deepEqual(input, before, 'import preparation must not mutate caller rows');
});

test('new sample and merchant SKU imports receive different explicit modes', async () => {
  const catalog = [product('sample', {demo:true}), product('merchant')];
  const {M, O, state} = harness(catalog);
  const rows = catalog.map((p, i) => ({id:'new-'+i,productId:p.id,sku:'NEW-'+i,price:'   ',size:'M',color:'Black'}));
  await O.tx(s => O.importRows(s, 'variants', M.prepareVariantImport(rows, s.variants, catalog)));
  assert.deepEqual(state().variants.filter(v => v.id.startsWith('new-')).map(v => [v.mode,v.demo,v.price]),
    [['demo',true,null],['live',false,null]]);
});

test('an omitted import price preserves existing zero while an explicit blank remains unknown', async () => {
  const catalog = [product('merchant')];
  const {M, O, state} = harness(catalog);
  await O.tx(s => O.saveVariant(s, {id:'zero-price',productId:catalog[0].id,sku:'ZERO',price:0,mode:'live',demo:false}));
  await O.tx(s => O.importRows(s, 'variants', M.prepareVariantImport([
    {id:'zero-price',status:'inactive'},
  ], s.variants, catalog)));
  assert.equal(state().variants.find(v => v.id === 'zero-price').price, 0);
  await O.tx(s => O.importRows(s, 'variants', M.prepareVariantImport([
    {id:'zero-price',price:''},
  ], s.variants, catalog)));
  const row = state().variants.find(v => v.id === 'zero-price');
  assert.equal(row.price, null);
  assert.deepEqual([row.mode,row.demo,row.id], ['live',false,'zero-price']);
});

test('imports reject source reassignment and actual Operations rejects product reassignment', async () => {
  const catalog = [product('sample', {demo:true}), product('merchant')];
  const {M, O, state} = harness(catalog);
  await O.tx(s => O.saveVariant(s, {id:'kept-id',productId:catalog[0].id,sku:'VARIANT',price:12,mode:'demo',demo:true}));
  const before = plain(state());
  await assert.rejects(O.tx(s => O.importRows(s, 'variants', M.prepareVariantImport([
    {id:'kept-id',mode:'live'},
  ], s.variants, catalog))), /variantModeChanged/);
  await assert.rejects(O.tx(s => O.importRows(s, 'variants', M.prepareVariantImport([
    {id:'kept-id',productId:catalog[1].id},
  ], s.variants, catalog))), /productMismatch/);
  assert.deepEqual(plain(state()), before, 'rejected imports must not partially commit');
});

test('native validation keeps SKU uniqueness and protects the unspecified placeholder', async () => {
  const catalog = [product('merchant')];
  const {O, state} = harness(catalog);
  await O.tx(s => true);
  const placeholder = state().variants[0];
  await assert.rejects(O.tx(s => O.saveVariant(s, {...placeholder,color:'Black',size:'M'})), /invalidVariant/);
  await O.tx(s => O.saveVariant(s, {id:'merchant-m',productId:catalog[0].id,sku:'MERCHANT-M',price:0,mode:'live'}));
  await assert.rejects(O.tx(s => O.saveVariant(s, {id:'merchant-m-copy',productId:catalog[0].id,sku:'MERCHANT-M',price:5,mode:'live'})), /duplicateSKU/);
  assert.equal(state().variants.find(v => v.id === 'merchant-m').price, 0);
  assert.equal(state().variants.find(v => v.id === placeholder.id).unspecified, true);
});

test('changing catalog layout preserves selection and only one layout is pressed', async () => {
  const {surface,context,calls} = harness();
  const selected = context.Integration.current();
  const selectedView = () => [...surface.displaySwitch().matchAll(/data-fc-catalog-action="layout-(\w+)" aria-pressed="true"/g)].map(m => m[1]);
  assert.deepEqual(selectedView(), ['list']);
  await surface.handleAction('layout-grid');
  assert.deepEqual(selectedView(), ['grid']);
  await surface.handleAction('layout-list');
  assert.deepEqual(selectedView(), ['list']);
  assert.equal(context.Integration.current(), selected);
  assert.deepEqual(calls, []);
});

test('the list and gallery share a product button with escaped store metadata and prices', () => {
  const item = product('one', {name:'Label <img>', category:'A & B', sku:'SKU"1', price:0});
  const {surface,M} = harness([item]);
  const [row] = M.products([item], [{id:'one', brand:'<brand>', platforms:['Amazon']}]);
  const markup = surface.productHTML(row, item.id);
  assert.match(markup,/aria-pressed="true"/);
  assert.match(markup,/aria-label="[^"]*Label &lt;img&gt;[^"]*SKU&quot;1[^"]*&lt;brand&gt;[^"]*A &amp; B[^"]*Amazon[^"]*\$0.00[^"]*USD"/);
  assert.doesNotMatch(markup,/<img>|<brand>/);
  assert.match(surface.productHTML(row, 'another'), /aria-pressed="false"/);
});

test('new add and import buttons call the retained native modal API', async () => {
  const {surface, calls} = harness();
  await surface.handleAction('add');
  await surface.handleAction('import');
  assert.deepEqual(calls, [['modal','add-product'],['modal','import']]);
});

test('promotion and monitoring use the selected canonical product and native routes', async () => {
  const catalog = [product('merchant')];
  for (const [action, route] of [['promote','work'],['monitor','monitor']]) {
    const {context, surface, calls, draft} = harness(catalog);
    context.FlowListing = {async flush() { calls.push(['flush']); }};
    const listings = context.FCStoreListings;
    assert.ok(listings.setListed(catalog[0].id, true,'A.amazon'));
    assert.ok(listings.setListed(catalog[0].id, true,'A.tiktok'));
    calls.length = 0;
    await surface.handleAction(action);
    assert.equal(listings.scopeKey(),'A.all');
    assert.deepEqual(Array.from(draft.productIds), action === 'promote' ? [catalog[0].flowId] : []);
    assert.deepEqual(calls, [['flush'],['show',route,'flow']]);
  }
});

test('商品未上架时，旧的投流与监控按钮不会进入工作台', async () => {
  const {surface, calls, draft} = harness();
  for (const action of ['promote','monitor']) await surface.handleAction(action);
  assert.deepEqual(calls,[]);
  assert.deepEqual(Array.from(draft.productIds),[]);
});

test('leaving the catalog while a draft flush is pending does not navigate back or change the plan', async () => {
  for (const action of ['promote','monitor']) {
    const {context, surface, calls, draft} = harness();
    let finishFlush;
    context.FlowListing = {flush() {
      calls.push(['flush']);
      return new Promise(resolve => { finishFlush = resolve; });
    }};
    const pending = surface.handleAction(action);
    assert.equal(typeof finishFlush, 'function');
    context.Integration.route = 'risks';
    finishFlush();
    await pending;
    assert.deepEqual(calls, [['flush']], action + ' must respect the later navigation');
    assert.deepEqual(Array.from(draft.productIds), []);
    assert.equal(context.Integration.route, 'risks');
  }
});

test('同款在两店均已上架，保存期间切换店铺会取消前一家店的跳转',async () => {
  const {context,surface,calls,catalog,draft} = harness();
  const api = context.FCStoreListings;
  api.setListed(catalog[0].id,true);
  api.switchStore('B');
  api.setListed(catalog[0].id,true);
  api.switchStore('A');
  let resume;
  context.FlowListing={flush:()=>new Promise(resolve=>{resume=resolve;})};
  const pending=surface.handleAction('promote');
  api.switchStore('B');
  calls.length=0;
  resume();
  await pending;
  assert.deepEqual(calls,[]);
  assert.deepEqual(Array.from(draft.productIds),[]);
});

test('a queued data refresh cannot swallow the full repaint required by a locale change', () => {
  const {surface, settle} = harness();
  const renders = [];
  surface.replaceRenderer(full => renders.push(full));
  surface.schedule(false);
  surface.schedule(true);
  surface.schedule(false);
  settle();
  assert.deepEqual(renders, [true]);
});
