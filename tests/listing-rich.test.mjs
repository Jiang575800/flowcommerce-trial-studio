import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';

const read = file => readFile(new URL('../studio/' + file + '.js', import.meta.url), 'utf8');
const source = await read('listing/rich-content');
function load(locale='zh-Hans') {
  const window = {UII18n:{locale, toT:str=>str.replaceAll('图','圖')}};
  vm.runInNewContext(source,{window, structuredClone});
  return window.FCListingRich;
}

test('图文选择器保留可读商品照片名称，隐藏内部来源及素材编号', () => {
  const ui = load(), item = {mock141:11};
  for (const label of ['原详情图 1','模拟拍摄','同款演示画面 2','Video Lab','old12_g4','FC-12-A03','素材编号 04']) {
    assert.equal(ui.photoLabel(item, 'stored', 1, label), '商品照片 2');
  }
  assert.equal(ui.photoLabel(item,11,11,'AI 白底候选图'),'白底图');
  assert.equal(ui.photoLabel(item,'upload',5,'洗手台场景'),'洗手台场景');
  assert.equal(load('en').photoLabel(item,6,6,'详情首图'),'Opening image');
  assert.equal(load('zh-Hant').photoLabel(item,7,7,'详情收尾'),'收尾配圖');
});

test('图文要求切换界面语言时保留商家文字及独立快捷操作', () => {
  const ui = load('en');
  const original = '首屏展示商品', en = 'Start with the product.';
  const extra = '\nKeep my note.\n图在右。';
  assert.equal(ui.requestText(original+extra,original,en),en+'\nKeep my note.\nImage on the right.');
  assert.equal(ui.requestText('保留我的要求',original,en),'保留我的要求');
  assert.equal(load().requestText(original+extra,original,en),original+extra);
});
