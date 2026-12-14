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
  });
}
