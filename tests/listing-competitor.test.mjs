import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {displayStudio} from '../static-demo/display-data.mjs';

const read = file => readFile(new URL('../studio/'+file,import.meta.url),'utf8');
const window = {};
vm.runInNewContext(await read('listing-competitor-model.js'),{window,URL});
const {productId,restore,missing,quantity,read:present} = window.FCCompetitorModel;
const data = await read('data.js');

test('a hidden brand filter cannot remove candidates, manual IDs, notes or older references', () => {
  const catalogue = [{id:'A123456789',brand:'A',url:'https://www.amazon.com/dp/A123456789'},
    {id:'B123456789',brand:'B',url:'https://www.amazon.com/dp/B123456789'}];
  const saved = [catalogue[1],{id:'ref-7',manual:true,short:'mine',insight:'note',url:catalogue[0].url+'?ref=test'},
    {id:'ref-8',manual:true,short:'other'},{id:'earlier',title:'original'}];
  const before = JSON.stringify(saved);
  const rows = restore(catalogue,saved,'amazon');
  assert.deepEqual([...rows.map(r=>r.id)],['ref-7','B123456789','ref-8','earlier']);
  assert.equal(rows[0].insight,'note');
  assert.equal(rows[0].brand,'A');
  assert.equal(rows[0].short,'mine');
  assert.equal(JSON.stringify(saved),before);
  assert.equal(JSON.stringify(restore(catalogue,rows,'amazon')),JSON.stringify(rows));
});

test('quantities preserve lower bounds and magnitude and reject unrelated numbers', () => {
  for (const [raw,label] of [['购买 2K+','2K+'],['1.1k 已售','1.1K'],['2.05 万+','20.5K+'],
    ['已售 3千','3K'],['0 sold','0'],['1,250','1.25K'],['3M+','3M+'],['1萬','10K']]) {
    assert.equal(quantity(raw).label,label);
  }
  for (const raw of [null,undefined,'','未核验','第 10 名','10 个样本','-1']) assert.equal(quantity(raw),null);
  for (const platform of ['amazon','tiktok']) {
    const empty = present({id:'mine',manual:true,brand:'商家参考',metric:'商家提供'},null,platform);
    assert.equal(empty.sales,null);
    for (const key of ['price','rating','ratings','seller']) assert.ok(!empty[key]);
  }
});

for (const [mode,source] of [['public',displayStudio(data)],['local',data]]) {
  test(mode+' maps original records from both platforms without using historical prices', () => {
    vm.runInNewContext(source,{window});
    const {cat,bundle} = window.FCsampleData;
    for (const platform of ['amazon','tiktok']) {
      for (const item of cat.items) {
        const records = item[platform];
        for (const row of records) {
          const view = present(row,row,platform);
          assert.equal(productId(row.url,platform),row.id,row.url);
          assert.ok(view.sales,row.metric);
          assert.doesNotMatch(view.name,/近似参考|配件参考|新增参考/);
          assert.equal(view.price,(platform === 'amazon' ? row.detail.price : row.facts['页面显示价格']) || '');
        }
        assert.equal(missing(records,records.slice(-2)),true);
        const restored = restore(records,records.slice(-2),platform);
        assert.equal(missing(records,restored),false);
        assert.deepEqual([...restored.map(r=>r.id)],[...records.map(r=>r.id)]);
      }
    }
    const bag = cat.items.find(item=>item.n===12);
    const amazon = present(bag.amazon[1],bag.amazon[1],'amazon');
    assert.deepEqual([amazon.price,amazon.rating,amazon.ratings,amazon.sales.label],['$11.33','4.8','20,635','2K+']);
    assert.equal(amazon.title,bag.amazon[1].cardTitle);
    assert.equal(present(bag.tiktok[0],bag.tiktok[0],'tiktok').sales.label,'1.1K');
    assert.equal(present(bundle.refs[0],null,'amazon').sales,null);
    assert.equal(present(bundle.ttRefs[0],null,'tiktok').sales.label,'97.4K');
  });
}

test('manual product IDs are stable across slugs, hosts and tracking parameters', () => {
  for (const link of ['https://www.amazon.com/X/dp/B0CMLFBTHK?tag=test',
    'https://amazon.com/gp/product/b0cmlfbthk','https://m.amazon.com/gp/aw/d/B0CMLFBTHK']) {
    assert.equal(productId(link,'amazon'),'B0CMLFBTHK');
    assert.equal(productId(link,'tiktok'),'');
  }
  const id = '1731830171066208472';
  for (const link of ['https://shop.tiktok.com/us/pdp/bag/'+id,'https://www.tiktok.com/view/product/'+id+'?a=1']) {
    assert.equal(productId(link,'tiktok'),id);
    assert.equal(productId(link,'amazon'),'');
  }
  for (const link of ['','abc','http://amazon.com/dp/B0CMLFBTHK','https://amazon.com/',
    'https://amazon.com.evil.example/dp/B0CMLFBTHK','https://amazon.com/dp/X','https://amazon.de/dp/B0CMLFBTHK',
    'https://www.tiktok.com/view/product/123','https://shop.tiktok.com/uk/pdp/'+id]) {
    for (const platform of ['amazon','tiktok']) assert.equal(productId(link,platform),'');
  }
});
