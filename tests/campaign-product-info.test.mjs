import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {runInNewContext} from 'node:vm';

// Exercise the actual flow engine, including the native review, save and copy handlers.
const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('window.mount_flow=');
const source = html.slice(start, html.indexOf('</script>', start));
const noop = () => {};
const products = ['a', 'b', 'c'].map(id => ({
  id, sku: 'same-sku', name: 'Item ' + id, store: id, platforms: ['Amazon'], price: 24.99,
}));
function workspace(storage = new Map()) {
  const modal = {}, clicks = [], snapshots = [];
  const document = {
    body: {style: {}},
    querySelector: key => key === '#modal-root' ? modal :
      {classList: {add: noop, remove: noop}, setAttribute: noop, style: {}},
    addEventListener(type, fn) { if (type === 'click') clicks.push(fn); },
  };
  const window = {
    FCproducts: products, scrollTo: noop, MonitorV3: {html: () => ''},
    Integration: {db: () => ({plans: []}), select: () => true},
    FCCampaignReview: {detailsHTML: (plan, item) => plan.productDetails?.[item.id]?.headline || ''},
  };
  const bridge = {
    changed: noop, navigate: noop,
    catalog: () => products.map(p => ({id: 'flow:' + p.id, flowId: p.id})),
    snapshotFlow: plan => snapshots.push(structuredClone(plan)),
  };
  runInNewContext(source, {
    window, document, structuredClone, setTimeout: noop, clearTimeout: noop,
    UII18n: {locale: 'en', translate: t => t}, ProductUI: {filter: items => items},
    FCStoreListings: {forRoute: () => [], text: zh => zh},
  });
  window.mount_flow(document, {getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v)}, bridge);
  function click(dataset) {
    const target = {dataset, closest: selector => selector === 'button' ? target : null, hasAttribute: () => false};
    for (const handler of clicks) handler({target});
  }
  return {flow: bridge.b, storage, snapshots, click, modal};
}

test('campaign details follow the selection, including filtered rows, without changing the catalogue', () => {
  const {flow, storage, click, modal} = workspace();
  const a = {price: '16.90', headline: 'Travel', audience: 'Commuters', note: 'Copy A'};
  const b = {price: '', headline: 'Office', audience: '', note: 'Copy B'};
  const d = flow.draft();
  d.productIds = ['b', 'a'];
  d.productDetails = {a, b, c: {headline: 'Unselected'}};
  flow.viewState().search = 'Item a';
  click({action: 'review'});
  assert.match(modal.innerHTML, /review-product[\s\S]*?Item a[\s\S]*?\$16\.90[\s\S]*?Travel/);
  assert.match(modal.innerHTML, /Item b[\s\S]*?\$24\.99[\s\S]*?Office/);
  assert.doesNotMatch(modal.innerHTML, /Unselected/);
  assert.equal(storage.size, 0);
  click({action: 'close-modal'});
  click({action: 'save-draft'});
  assert.deepEqual(JSON.parse(storage.get('flow.draft.v1')).productDetails, {a, b});
  assert.equal(d.productDetails.c.headline, 'Unselected');
  assert.deepEqual(structuredClone(workspace(storage).flow.draft().productDetails), {a, b});
  assert.equal(products[0].price, 24.99);
});

test('saved campaign, persisted draft and reopened copy retain separate per-product values', () => {
  const {flow, storage, click, modal, snapshots} = workspace();
  const d = flow.draft();
  d.productIds = ['b', 'a'];
  d.productDetails = {b: {price: '20', headline: 'Original'}, c: {price: '2'}};
  click({action: 'review'});
  click({action: 'confirm-plan'});
  const [plan] = flow.plans();
  d.productDetails.b.headline = 'Edited';
  for (const record of [plan, snapshots[0], JSON.parse(storage.get('flow.draft.v1')), JSON.parse(storage.get('flow.plans.v1'))[0]]) {
    assert.deepEqual(structuredClone(record.productDetails), {b: {price: '20', headline: 'Original'}});
    assert.deepEqual([...record.productIds], ['b', 'a']);
    assert.equal(record.budget, 150);
  }
  click({plan: plan.id});
  assert.match(modal.innerHTML, /compact-product[\s\S]*?Item b[\s\S]*?\$20\.00[\s\S]*?Original/);
  click({loadPlan: plan.id});
  assert.equal(flow.draft().productDetails.b.headline, 'Original');
  assert.equal(flow.draft().id, undefined);
  flow.draft().productDetails.b.headline = 'Copy';
  assert.equal(plan.productDetails.b.headline, 'Original');
  click({action: 'reset'});
  assert.deepEqual(Object.keys(flow.draft().productDetails), []);
});

test('legacy plans without product details can still be viewed and copied', () => {
  const storage = new Map([['flow.plans.v1', JSON.stringify([{
    id: 'legacy', name: 'Legacy', productIds: ['a'], budget: 100, channels: ['amazon'], methods: ['am-ads'],
  }])]]);
  const {flow, click, modal} = workspace(storage);
  click({plan: 'legacy'});
  assert.match(modal.innerHTML, /\$24\.99/);
  assert.doesNotMatch(modal.innerHTML, /campaign-product-details/);
  click({loadPlan: 'legacy'});
  assert.deepEqual(Object.keys(flow.draft().productDetails), []);
  assert.equal(flow.draft().budget, 100);
});
