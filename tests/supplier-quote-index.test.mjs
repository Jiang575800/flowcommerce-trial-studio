import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {runInNewContext} from 'node:vm';

const source = await readFile(new URL('../static-demo/app.mjs', import.meta.url), 'utf8');
const start = source.indexOf('function renderQuoteIndex(');
assert.ok(start >= 0);
const renderSource = source.slice(start, source.indexOf('\nfunction renderCost(', start));

function quoteIndex() {
  const samples = Array.from({length: 26}, (_, n) => ({n, id:`sample-${n}`, name:`样品 ${n}`, image:`studio/${n}.jpg`}));
  const catalog = samples.map(sample => ({id:`flow:${sample.id}`, flowId:sample.id, name:sample.name}));
  catalog.push({id:'merchant:custom', name:'自有商品'});
  const quotes = Object.fromEntries(samples.map(({n}) => [n, [{}, {}, {}]]));
  let batch;
  let panel;
  const area = {
    querySelector: selector => selector === '[data-supplier-index]' ? panel : null,
    prepend: element => { panel = element; },
  };
  const document = {createElement: () => ({setAttribute() {}, remove: () => { panel = null; }})};
  const app = {catalog: () => catalog, current: () => catalog[2]};
  const window = {Operations:{activeBatch: () => batch}};
  const render = runInNewContext(renderSource + '\nrenderQuoteIndex', {
    app, document, window, quotes, samples, sample:() => samples[2],
    text:value => value, i18n:{productName:(_, fallback) => fallback},
    esc:String, rootAsset:String, sampleName:product => product.name,
  });
  return ids => {
    batch = ids && {productIds:ids};
    render(area);
    return panel?.innerHTML;
  };
}

test('报价索引按当前批次顺序列出所有已选商品，包括尚无预录报价的商品', () => {
  const render = quoteIndex();
  const markup = render(['flow:sample-24', 'flow:sample-2', 'merchant:custom']);
  const items = Array.from(markup.matchAll(/<strong>(.*?)<\/strong>/g), match => match[1]);
  assert.deepEqual(items, ['样品 24', '样品 2', '自有商品']);
  assert.match(markup, /aria-pressed="true"[^>]*>\s*(?:<img[^>]*>\s*)?<span><strong>样品 2/);
});

test('切换到单选或清空批次时移除报价索引', () => {
  const render = quoteIndex();
  assert.equal(render(['flow:sample-2']), undefined);
  assert.ok(render(['flow:sample-2', 'flow:sample-24']));
  assert.equal(render(['flow:sample-2']), undefined);
  assert.equal(render(['flow:sample-4','flow:sample-24']), undefined, '旧清单不包含本次单选商品');
  assert.equal(render([]), undefined);
  assert.equal(render(null), undefined);
});

test('成本页保留单独确认的商品，直接进入时恢复清单中的商品', () => {
  let selected = {id:'flow:new-item'};
  const back = {};
  const calls = [];
  const batch = {productIds:['flow:frame', 'flow:bag']};
  const app = {
    current: () => selected,
    select: (id, market) => { calls.push(['select', id, market]); return true; },
    show: (...args) => calls.push(['show', ...args]),
    bridge:{a:{current:() => ({market:'US', platform:'Amazon'}), summary:() => ({project:{}, product:{}})}},
  };
  const costStart = source.indexOf('function renderCost()');
  const draftStart = source.indexOf('  const currency =', costStart);
  const render = confirmedProductId => runInNewContext(source.slice(costStart, draftStart) + '}\nrenderCost()', {
    confirmedProductId,
    app, samples:[], text:value=>value,
    root:{querySelector:() => ({querySelector:() => ({querySelector:() => back})})},
    window:{Operations:{activeBatch:() => batch}, CompactUI:{activeProduct:() => 'flow:bag'}},
    costStatus:() => ({}), renderCostStatus(){},
    renderQuoteIndex() { calls.push(['index',selected.id]); },
  });
  render(selected.id);
  assert.deepEqual(calls, [['index','flow:new-item']]);
  assert.equal(back.textContent, '返回补选');
  for (selected of [{id:'flow:old-item'},null]) {
    calls.length = 0;
    render(null);
    assert.deepEqual(calls, [['select', 'flow:bag', 'US'], ['show', 'cost', 'trial']]);
  }
});

test('批次切换卡省略未选报价占位，并保留实际已选供应商', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const start = html.indexOf('function sourceTabs(');
  assert.ok(start >= 0);
  const render = runInNewContext(html.slice(start, html.indexOf('\n function enhance()', start)) + '\nsourceTabs', {
    activeProduct:() => 'bag', O:{product:pid => ({sku:pid})},
    L:chinese => chinese, P:pid => ({bed:'窗挂猫吊床', bag:'旅行分装瓶'})[pid], E:String,
    btn:(action, content, attrs) => `<button data-action="${action}" ${attrs || ''}>${content}</button>`,
  });
  const markup = render({productIds:['bed', 'bag'], snapshots:{bed:{quote:{supplier:'途锦'}, costComplete:false}}});
  assert.doesNotMatch(markup, /未選報價|未选报价|No quote selected/);
  assert.match(markup, /窗挂猫吊床<small>已選來源：途锦 · 資料待補<\/small>/);
  assert.match(markup, /aria-pressed="true"[^>]*><span>旅行分装瓶<\/span>/);
});

test('刷新时保留已保存的挂牌价选择，直到该商品的报价加载完成', () => {
  const start = source.indexOf('  const currentNative =');
  const end = source.indexOf('  const placeholder =', start);
  assert.ok(start >= 0 && end > start);
  const draft = {selected:'reference-1', qty:100};
  const render = (quotes, offers) => runInNewContext(source.slice(start, end), {
    native:[], project:{}, draft, active:{n:12}, quotes, quotesFailed:false, offers,
  });
  render(undefined, []);
  assert.equal(draft.selected, 'reference-1');
  render({12:[{}, {}]}, [{id:'reference-1', selectable:true}]);
  assert.equal(draft.selected, 'reference-1');
  render({12:[]}, []);
  assert.equal(draft.selected, '');
});
