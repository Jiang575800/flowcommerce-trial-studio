import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('window.Navigation=(()=>{');
const end = html.indexOf('</script>', start);
assert(start >= 0 && end > start);
const navigation = new vm.Script(html.slice(start, end));

function load(last = {}) {
  const calls = [];
  const context = {
    window: {}, document: {addEventListener() {}},
    localStorage: {
      getItem: () => JSON.stringify(last),
      setItem: (_key, value) => { last = JSON.parse(value); }
    },
    ProductUI: {signal: () => ''},
    Integration: {show: (route, engine) => calls.push([route, engine])}
  };
  navigation.runInNewContext(context);
  return {nav: context.window.Navigation, calls};
}

test('商品中心紧跟商品管理，列表和上架沿用原路由并且只在商品中心选中', () => {
  const {nav} = load();
  assert.deepEqual(Array.from(nav.groups, g => g.id), ['products', 'product-center', 'campaigns', 'insights', 'stores']);
  assert.equal(nav.group('catalog').label, '商品中心');
  assert.equal(nav.label('catalog'), '商品列表');
  assert.equal(nav.label('fc-listing'), '商品上架');
  assert.equal(nav.label('cost'), '貨源與成本');
  for (const [area, routes] of Object.entries({
    products: ['research', 'cost'],
    'product-center': ['catalog', 'fc-listing'],
    stores: ['stores', 'warehouse', 'risks']
  })) {
    for (const route of routes) {
      assert.equal(nav.resolve(route), route);
      assert.equal(nav.group(route).id, area);
      assert.deepEqual([...nav.sidebar(route).matchAll(/data-area="([^"]+)" aria-current="page"/g)].map(m => m[1]), [area]);
      const tabs = nav.secondary(route);
      assert.deepEqual([...tabs.matchAll(/data-route="([^"]+)"/g)].map(m => m[1]), routes);
      assert.ok(tabs.includes(`data-route="${route}" aria-selected="true" tabindex="0"`));
      assert.equal(tabs.match(/aria-selected="true"/g).length, 1);
    }
  }
});

test('旧版店铺管理记忆不会跳进商品中心，各一级入口独立记忆', () => {
  for (const stores of ['catalog', 'fc-listing']) {
    const {nav, calls} = load({stores});
    nav.goArea('stores');
    nav.goArea('product-center');
    nav.remember('fc-listing', 'trial');
    nav.remember('warehouse', 'trial');
    nav.goArea('product-center');
    nav.goArea('stores');
    assert.deepEqual(calls.map(([id]) => id), ['stores', 'catalog', 'fc-listing', 'warehouse']);
  }
});

test('插入一级入口后，投流分支仍指向投流工作台并保留多商品模式', () => {
  const {nav, calls} = load();
  nav.remember('work', 'flow');
  for (const id of ['work', 'plans', 'sources', 'creators', 'creative', 'fc-promotion', 'fc-materials']) {
    assert.equal(nav.group(id).id, 'campaigns');
  }
  nav.remember('catalog', 'flow');
  nav.goArea('campaigns');
  assert.deepEqual(calls, [['work', 'flow']]);
});
