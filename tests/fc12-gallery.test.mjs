import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {displayStudio} from '../static-demo/display-data.mjs';

const read = name => readFile(new URL('../studio/' + name, import.meta.url), 'utf8');
const data = await read('data.js');
const setup = await read('listing/fc12.js');
const expected = ['O01','O02','A01','A02','A03','O05'].map(id => 'FC-12-' + id);

for (const mode of ['local', 'public']) {
  const context = vm.createContext({window:{}});
  vm.runInContext(mode === 'public' ? displayStudio(data) : data, context);
  vm.runInContext(setup, context);
  const {cat, art} = context.window.FCsampleData;
  const product = cat.items.find(x => x.asin === 'B08NC27SNG');
  const {gallery, photoIds} = product.listing;
  const item = art.items.find(x => x.asin === product.asin);

  test(mode + ' FC-12 gallery reuses intake IDs and keeps independent work copies', () => {
    assert.equal(cat.items.filter(x => x.listing?.gallery).length, 1);
    const rows = gallery.defaults();
    assert.deepEqual(Array.from(rows, r => r.p), expected);
    assert.equal(photoIds.length, 9);
    assert.deepEqual(Array.from(photoIds).filter(id => !expected.includes(id)), ['FC-12-O03','FC-12-O04','FC-12-A04']);
    assert.deepEqual(Array.from(rows, r => cat.assets[r.p].src.split('/').pop()),
      ['p121.jpg','p122.jpg','p126.png','p127.png','p128.png','p125.jpg']);
    assert.deepEqual(Array.from(rows, r => r.plain), [true,true,false,true,false,false]);
    assert.equal(rows[0].t + rows[0].b, '');
    assert.match(rows[2].b, /Three open pockets and one zippered pocket/);
    assert.match(rows[5].b, /10 × 5 × 5.5 in/);
    assert.doesNotMatch(JSON.stringify(rows), /waterproof|resistant|canvas|hook|capacity/i);
    rows[1].trim[0] = 1;
    rows[2].t = 'Merchant text';
    assert.notEqual(gallery.defaults()[1].trim[0], 1);
    assert.notEqual(gallery.defaults()[2].t, rows[2].t);
    assert.equal(gallery.row('uploaded').plain, true);
  });

  for (const [index, platform] of ['amazon','tiktok'].entries()) {
    const prompts = item.prompts[index];
    const legacy = () => [0,1,2,...(index ? [4,3] : [3,4]),5].map(p => ({
      p, t: p ? item.ah[p-1] : '', plain: !p, trim: [0,0,1,1]
    }));
    const prepare = work => gallery.prepare(work, prompts, legacy);
    test(mode + ' ' + platform + ' defaults upgrade once without adopting an unstarted step', () => {
      const work = {res: {copy: {title:'Saved copy'}, rich: {look:'paper'}}};
      const saved = structuredClone(work.res);
      assert.equal(prepare(work), true);
      assert.deepEqual(work.res, saved);
      assert.equal(work.p[1], gallery.prompt);
      const draft = {res: {gallery:legacy()}, ran:{3:prompts[1]}, p:['Custom copy', prompts[1]+'\n只留四张。','Custom layout']};
      assert.equal(prepare(draft), true);
      assert.deepEqual(Array.from(draft.res.gallery, r => r.p), expected);
      assert.equal(draft.ran[3], gallery.prompt);
      assert.deepEqual(draft.p, ['Custom copy', gallery.prompt+'\n只留四张。','Custom layout']);
      draft.res.gallery = legacy();
      assert.equal(prepare(draft), false);
      assert.deepEqual(draft.res.gallery, legacy());
    });

    test(mode + ' ' + platform + ' preserves any merchant edits even without an old edit flag', () => {
      for (const change of [
        rows => {rows[1].p = 'upload-1'}, rows => {rows[1].p = 6},
        rows => rows.splice(1,1), rows => rows.reverse(), rows => {rows.length = 0},
        rows => {rows[2].t = ''}, rows => {rows[4].trim[3] = 0.9},
        rows => {rows[1].plain = true}, rows => {rows[2].place = 'nw'}, null
      ]) {
        const rows = legacy();
        if (change) change(rows);
        const saved = structuredClone(rows);
        const work = {p:['','My requirements',''], res:{gallery:rows}};
        if (!change) work.edited = {3:true};
        prepare(work);
        assert.deepEqual(work.res.gallery, saved);
        assert.equal(work.p[1], 'My requirements');
        assert.equal(work.edited[3], true);
      }
    });
  }
}
