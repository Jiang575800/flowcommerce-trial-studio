import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const window={};
for(const file of ['catalog','promotion/catalog','promotion/creator-keywords']){
  runInNewContext(readFileSync(new URL('../studio/'+file+'.js',import.meta.url),'utf8'),{window});
}
const suggest=input=>Array.from(window.FCCreatorKeywords.suggest(input));

test('现有 26 款商品的中英文名称均能生成 4–5 组不重复的商品和内容搜索词',()=>{
  const targets=[
    /floating shelves/,/window privacy film/,/picture frames/,/pillow covers/,/curtain rod/,/artificial ivy/,
    /cat water fountain/,/cat scratcher/,/cat window perch/,/cat bowls/,/cat litter mat/,/toiletry bag/,
    /travel toiletry bottles/,/garment travel bag/,/crossbody bag/,/nail files/,/tire pressure gauge/,
    /tire inflator/,/trim removal tools/,/truck bed cargo net/,/laminating pouches/,/label maker/,
    /colored pencils/,/crochet kit/,/3d printer filament/,/backpack/
  ];
  assert.equal(window.FCproducts.length,targets.length);
  for(const {n,name,brand} of window.FCproducts){
    const {english,kw:keywords}=window.FCPromotionCatalog[n];
    for(const input of [{product:name},{english},{product:name,english,keywords}]){
      const phrases=suggest(input);
      assert.ok(phrases.length>=4&&phrases.length<=5,name);
      assert.equal(phrases.length,new Set(phrases.map(s=>s.replace(/s$/,''))).size);
      assert.ok(phrases.some(word=>targets[n-1].test(word)),name+' '+phrases);
      assert.ok(phrases.slice(-2).every(word=>word.split(' ').length>=3),name);
      for(const word of phrases){
        assert.match(word,/^[a-z0-9]+(?: [a-z0-9]+){0,4}$/);
        assert.doesNotMatch(word,/\b(?:black|teal|white|gray|purple|d110|demo|sku|set|inch|medium)\b|\d(?!d)/);
        if(brand)assert.ok(!word.includes(brand.toLowerCase()));
      }
    }
  }
});

test('按洗漱包品类固定五组词，保留打包与出差场景，不按商品编号判断',()=>{
  const expected=['travel toiletry bag','dopp kit','pack my toiletry bag','carry on packing essentials','pack with me business trip'];
  const {english,kw:keywords}=window.FCPromotionCatalog[12];
  for(const input of [{english,keywords},{product:'旅行洗漱包'},{product:'旅行盥洗包'},
    {product:'Vorspack Black Travel Toiletry Bag'},{english:'mens Dopp Kit',keywords:'mens dopp kit;cotton toiletry organizer'},
    {keywords:'toiletry bags;travel bottles'},{product:'wash bag'}])assert.deepEqual(suggest(input),expected);
  assert.deepEqual(suggest({product:'FC-12'}),[]);
});

test('从商品词组提取真实修饰词，区分同场景不同商品，不受语言和品牌影响',()=>{
  assert.deepEqual(suggest({product:'數顯胎壓計',keywords:'digital tire pressure gauge;portable tire pump'}),
    ['digital tire pressure gauge','tire pressure gauge','digital tire gauge','tire pressure check','road trip tire inspection']);
  assert.match(suggest({product:'手持式標籤列印機'}).join(' '),/label maker/);
  assert.doesNotMatch(suggest({product:'矽膠旅行分裝瓶'}).join(' '),/bag|backpack/);
  assert.doesNotMatch(suggest({product:'雙肩包'}).join(' '),/toiletry|kit/);
  assert.match(suggest({product:'旅行西裝收納袋'}).join(' '),/packing suits for travel/);
  assert.match(suggest({product:'貓飲水機'}).join(' '),/pet fountain cleaning/);
});

test('自定义商品保留同行业关键词，剔除品牌型号、颜色、尺寸与无关词',()=>{
  const phrases=suggest({english:'CoolBrand M123 Black 8×10 Ceramic Coffee Mug',keywords:'stoneware coffee mug；cat bowls|toiletry bag'});
  assert.deepEqual(phrases,['ceramic coffee mug','stoneware coffee mug','ceramic coffee mug review']);
  assert.ok(suggest({product:'藍牙耳機'}).includes('earbuds'));
  assert.ok(suggest({keywords:'portable blender; mini blender'}).includes('portable blender'));
  assert.deepEqual(suggest({product:'Blender'}),['blender','smoothie blender','blender review','making fruit smoothies']);
  assert.deepEqual(suggest({english:'picture frame',keywords:'gallery wall frame'}),suggest({product:'相框'}));
  assert.deepEqual(suggest({english:'throw pillow covers',keywords:'pillow covers'}),suggest({product:'抱枕套'}));
});

test('兼容旧入口的四个商品',()=>{
  for(const [product,term] of [['數碼收納包','tech pouch'],['折叠笔记本支架','laptop stand'],
    ['旅行收納袋','packing cubes'],['宽松棉 T 恤','t shirt']]){
    const phrases=suggest({product});
    assert.ok(phrases.includes(term));
    assert.ok(phrases.length>=4&&phrases.length<=5);
  }
});

test('资料缺失、内部标识、账号和链接不会作为商品搜索词',()=>{
  for(const input of [undefined,{}, {product:'待補充',english:'N/A'}, {product:'FC-12 DEMO-1234'},
    {keywords:'https://shop.example.com/backpack;@private_handle;internal notes;token=abc'},
    {product:'商品资料待补充',english:null,keywords:{}}])assert.deepEqual(suggest(input),[]);
});
