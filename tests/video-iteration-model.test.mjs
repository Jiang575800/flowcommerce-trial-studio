import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {validateStoryboard} from '../server/video-storyboard.mjs';

const context = vm.createContext({window:{}});
for (const name of ['catalog', 'data', 'video-iteration-model']) {
  const source = await readFile(new URL('../studio/' + name + '.js', import.meta.url), 'utf8');
  vm.runInContext(source, context);
}
const {FCVideoIterationModel:model, FCproducts:catalog} = context.window;

test('each archived cut remains accessible by both entries and supports a validated first manual edit', () => {
  for (const p of catalog.slice(0,25)) {
    for (const platform of ['amazon','tiktok']) {
      const ctx = model.sampleContext(p, platform, 'listing');
      const promo = model.sampleContext(p, platform, 'promotion');
      assert.equal(ctx.film.src, promo.film.src);
      assert.ok(ctx.film.shots.length > 0);
      assert.ok(ctx.product.highlights.length > 0);
      assert.ok(ctx.images.length > 0);
      assert.notEqual(ctx.entry, promo.entry);
      for (const duration of [3, 30]) {
        const board = model.archiveBoard(ctx, duration, model.platformRatio(platform));
        assert.equal(board.shots[0].action, ctx.film.shots[0].action);
        assert.equal(board.shots.length, ctx.film.shots.length);
        validateStoryboard(board, {duration, ratio: model.platformRatio(platform), referenceCount: ctx.images.length});
      }
    }
  }
});

test('retiming edited beats preserves camera, cut order and user-authored text', () => {
  const ctx = model.sampleContext(catalog[3], 'tiktok', 'listing');
  const b = model.archiveBoard(ctx, 30, '9:16');
  const s = b.shots[0];
  s.camera = '保持原构图，手指从右侧进入。';
  s.beats.push({frame:s.endFrame, action:'拉链停在画面中央。'});
  model.retime(b, 3);
  validateStoryboard(b,{duration:3,ratio:'9:16',referenceCount:ctx.images.length});
  assert.equal(s.camera, '保持原构图，手指从右侧进入。');
  assert.match(s.beats.at(-1).action, /拉链停在画面中央/);
});

test('merchant photos and copy follow the selected product and platform', () => {
  const p = {id:'merchant-4',name:'布包',sku:'M4'};
  const draft = {platform:'tiktok',facts:{fabric:'棉'},copy:{highlight:'可折叠',bullets:[{text:'内袋'}]},
    images:[{assetId:'photo1',label:'布包正面'}]};
  const ctx = model.merchantContext(p,draft,'promotion',r=>'/images/'+r.assetId);
  assert.equal(ctx.platform,'tiktok');
  assert.equal(ctx.productId,p.id);
  assert.deepEqual([...ctx.product.highlights],['可折叠','内袋']);
  assert.equal(ctx.images[0].url,'/images/photo1');
  assert.equal(ctx.film,null);
  assert.equal(model.merchantContext(p,{story:[],images:[]},'listing',()=>null).legacyNotes,'');
  assert.equal(model.merchantContext(p,{story:[{text:'拿起商品'}]},'listing',()=>null).legacyNotes,'拿起商品');
  assert.ok(!model.durationOK(2.5) && !model.durationOK(3.1) && !model.durationOK(31));
});
