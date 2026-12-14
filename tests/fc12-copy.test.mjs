import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {displayStudio, displayCatalog} from '../static-demo/display-data.mjs';

const read = name => readFile(new URL('../studio/' + name + '.js',import.meta.url),'utf8');
const [data,catalog,model,overlay] = await Promise.all(['data','catalog','listing/copy-model','listing/fc12-copy'].map(read));
const hash = o => createHash('sha256').update(JSON.stringify(o)).digest('hex');
const asin = 'B08NC27SNG';

for (const mode of ['public','local']) {
  test('FC-12 copy defaults and legacy edits in ' + mode + ' Studio', () => {
    const window = {};
    const sandbox = vm.createContext({window, structuredClone});
    vm.runInContext(mode === 'public' ? displayStudio(data) : data, sandbox);
    vm.runInContext(mode === 'public' ? displayCatalog(catalog) : catalog, sandbox);
    const items = window.FCsampleData.art.items;
    const target = items.find(row => row.asin === asin);
    const product = window.FCproducts.find(p => p.original === asin);
    const others = () => hash(items.filter(x => x.asin !== asin).map(x => [x.am,x.tt,x.prompts,x.copyDefaults]));
    const before = others();
    items.reverse();
    vm.runInContext(model + '\n' + overlay, sandbox);
    items.reverse();
    assert.equal(others(),before);
    const copy = window.FCListingCopy;
    const am = copy.defaults(target,'amazon');
    assert.equal(am.copy.title,'Vorspack Travel Toiletry Bag with 4 Mesh Pockets, Medium, Black');
    assert.equal(am.copy.title.length,63);
    assert.equal(am.copy.highlight.length,110);
    assert.equal(am.copy.bullets.length,5);
    assert.equal(am.copy.desc.split('\n\n').length,4);
    assert.doesNotMatch(am.prompt,/皮包|材质/);
    assert.equal(hash(am),'2d8c109d736dbdd78890ecf2381bd93f8dc67aad04463743616abed684330925');
    assert.deepEqual(window.FCbrief[product.id].amazon,am.copy);
    const legacy = {p:[target.prompts[0][0]],ran:{2:target.prompts[0][0]},res:{copy:structuredClone(target.am)}};
    legacy.res.copy.bullets[1] = 'Edited by the merchant';
    copy.upgrade(legacy,target,'amazon');
    assert.equal(legacy.p[0],am.prompt);
    assert.equal(legacy.ran[2],am.prompt);
    assert.equal(legacy.res.copy.bullets[1],'Edited by the merchant');
    assert.equal(legacy.res.copy.bullets[0],am.copy.bullets[0]);
    assert.equal(legacy.res.copy.highlight,am.copy.highlight);
    assert.equal(legacy.res.copy.title,am.copy.title);
    assert.equal(copy.adapt(target,'amazon',am.prompt + '\n精简描述。').desc,am.copy.desc.split('\n')[0]);

    const tt = copy.defaults(target,'tiktok');
    assert.equal(tt.copy.title,'Vorspack Travel Toiletry Bag with Mesh Pockets and a Front Zip Pocket');
    assert.equal(tt.copy.bullets.length,3);
    assert.equal(tt.copy.desc.split('\n\n').length,6);
    assert.equal(copy.measure('desc',tt.copy.desc,copy.rules('tiktok')).count,84);
    assert.doesNotMatch(tt.prompt,/皮革/);
    assert.equal(hash(tt),'9d5cf960f8e11e42d0ad9fc46af54ed0e2fbb40ec727b81c0209247c4423ae44');
    assert.deepEqual(window.FCbrief[product.id].tiktok,tt.copy);
    assert.ok(target.facts.includes('Black') && target.facts.includes('Medium'));
    const mobile = {p:[target.prompts[1][0] + '\n用途优先。'],ran:{2:target.prompts[1][0]},res:{copy:structuredClone(target.tt)}};
    const original = JSON.stringify(legacy);
    mobile.res.copy.desc = 'My own description.';
    copy.upgrade(mobile,target,'tiktok');
    assert.equal(mobile.p[0],tt.prompt + '\n用途优先。');
    assert.equal(mobile.ran[2],tt.prompt);
    assert.equal(mobile.res.copy.title,tt.copy.title);
    assert.equal(mobile.res.copy.desc,'My own description.');
    assert.equal(mobile.res.copy.highlight,undefined);
    assert.equal(JSON.stringify(legacy),original);

    for (const platform of ['amazon','tiktok']) {
      const i = Number(platform === 'tiktok');
      const custom = target.prompts[i][0].replace('三个小网袋','3 个小网袋').replace('两三天','两天');
      const chosen = {title:'My edit',keywords:'',bullets:[],desc:'',highlight:''};
      const work = {copyRevision:1,p:[custom + '\nKeep this note.'],ran:{2:custom},res:{copy:structuredClone(chosen)}};
      assert.equal(copy.upgrade(work,target,platform),true);
      assert.equal(work.p[0], work.ran[2] + '\nKeep this note.');
      assert.doesNotMatch(work.p[0],/材质资料对不上|别写皮革/);
      assert.match(work.p[0], i ? /出差两天/ : /3 个小网袋/);
      assert.deepEqual(work.res.copy,chosen);
      work.p[0] = '这是我写的要求，别写皮革。';
      assert.equal(copy.upgrade(work,target,platform),false);
      assert.equal(work.p[0], '这是我写的要求，别写皮革。');
    }
  });
}

test('FC-12 catalog supplies promotion copy before the lazy Studio pack is loaded', () => {
  const window = {};
  const context = vm.createContext({window,structuredClone});
  vm.runInContext(displayCatalog(catalog),context);
  const product = window.FCproducts.find(p => p.original === asin);
  const brief = window.FCbrief[product.id];
  const previous = structuredClone(brief.amazon);
  vm.runInContext(model + '\n' + overlay,context);
  assert.equal(window.FCsampleData,undefined);
  assert.equal(brief.amazon.highlight.length,110);
  assert.equal(brief.tiktok.title,'Vorspack Travel Toiletry Bag with Mesh Pockets and a Front Zip Pocket');
  const partial = {...previous,id:product.id,platform:'amazon',desc:'Saved by the merchant'};
  const upgraded = window.FCListingCopy.handoff(product,'amazon',partial);
  assert.equal(upgraded.title,brief.amazon.title);
  assert.equal(upgraded.desc,partial.desc);
  assert.equal(upgraded.highlight,brief.amazon.highlight);
  assert.equal(partial.title,previous.title);
  vm.runInContext(displayStudio(data),context);
  window.FCListingCopy.bind(window.FCsampleData.art.items);
  const target = window.FCsampleData.art.items.find(x => x.asin === asin);
  assert.deepEqual(window.FCListingCopy.defaults(target,'amazon').copy,brief.amazon);
});
