import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewKeywords,extractTitleTerms,listingKeywords} from '../studio/amazon-inspection/keywords.js';

const reference = 'Northbay 20L Travel Backpack • Nylon • Black • Laptop compartment';
const title = 'Northbay 20L Travel Backpack, Black, Water-Resistant Nylon';
const bullet = '40L capacity with a genuine leather exterior.';
const find = (result, term) => result.items.find(item => item.term === term);

test('链接查询按品类、标题属性和正文特征提取原文，不重复显示等价单位、品牌与其他规格',()=>{
  const terms=listingKeywords({
    title:title+', 20000 mL',brand:'Northbay',
    bullets:['Water-resistant nylon. Foldable. Also available in 40L, Blue.',
      'Compatible with 2L water bottles. Not waterproof. Leather straps available.'],
    description:'Lightweight. FOLDABLE. Other backpacks available in genuine leather.'
  });
  assert.deepEqual(terms,['Travel Backpack','20L','Black','Water-Resistant','Nylon','Foldable','Lightweight']);
});

test('商品词保留完整短语和组合尺寸，不展示配件或未确认的卖点',()=>{
  const terms=listingKeywords({brand:'rabbitgoo',
    title:'rabbitgoo Rainbow Window Privacy Film, Stained Glass Cling, 17.5" x 78.7"',
    bullets:['Made of premium vinyl. This window film uses static cling.'],
    description:'Non-Adhesive Reusable Window Tint, Heat Control UV Blocking Coverings'});
  assert.match(terms[0],/Window Privacy Film/);
  for(const term of ['Stained Glass Cling','17.5" x 78.7"','vinyl','static cling'])assert.ok(terms.includes(term),term);
  assert.ok(!terms.includes('window film'));
  assert.deepEqual(listingKeywords({title:'背包 ２０Ｌ',bullets:['适配 2 升水瓶，非真皮，带红色肩带。','可折叠']}),['背包','２０Ｌ','可折叠']);
});

test('未收录的中外文品类保留原始商品短语，忽略容量前缀、兼容对象和冗长词条',()=>{
  for(const [title,term] of [['Northpine Ceramic Dog Bowl with Silicone Base','Ceramic Dog Bowl'],
    ['Northpine 20L Bamboo Desk Organizer','Bamboo Desk Organizer'],
    ['Northpine 3D Printer, 100W','3D Printer'],
    ['Northpine Shoe Rack, Metal Organizer','Shoe Rack'],
    ['Northpine 竹製デスクオーガナイザー','竹製デスクオーガナイザー'],
    ['Northpine 园艺修枝剪，黑色','园艺修枝剪']]){
    assert.equal(listingKeywords({title,brand:'Northpine'})[0],term);
  }
  assert.deepEqual(listingKeywords({title:'Compatible with water bottles'}),[]);
  assert.deepEqual(listingKeywords({title:'Northpine',brand:'Northpine'}),[]);
  assert.deepEqual(listingKeywords({title:'字'.repeat(100)}),[]);
  assert.deepEqual(listingKeywords(),[]);
  const many=listingKeywords({title:'Black nylon travel backpack 20L, 700g, foldable, lightweight, waterproof, RFID, laptop compartment, canvas, 2 pack'});
  assert.equal(many.length,10);
  assert.ok(many.every(t=>typeof t==='string'&&t.length<=42));
});

test('商品资料与标题、要点和描述逐项对照，保留原文与冲突依据', () => {
  const description = 'Includes a padded laptop compartment.';
  const result = reviewKeywords({reference, title, bullets:[bullet], description, brand:'Northbay'});
  assert.equal(result.basis, 'reference');
  assert.equal(result.status, 'conflict');
  assert.equal(find(result, 'Travel Backpack').verdict, 'match');
  assert.equal(find(result, 'Water-Resistant').verdict, 'review');
  assert.equal(find(result, '40L').verdict, 'conflict');
  assert.match(find(result, '40L').reason, /20L/);
  assert.equal(find(result, 'genuine leather').verdict, 'conflict');
  assert.match(find(result, 'genuine leather').reason, /Nylon/);
  assert.equal(find(result, 'laptop compartment').verdict, 'match');
  for (const {term,field,snippet} of result.items) {
    assert.ok(({title,bullets:bullet,description})[field].includes(snippet));
    assert.ok(snippet.includes(term));
  }
});

test('无独立资料时只对照标题和正文，标题不能自证', () => {
  const result = reviewKeywords({title,bullets:[bullet],locale:'en'});
  assert.equal(result.basis,'title');
  assert.equal(result.status,'conflict');
  assert.match(find(result,'40L').reason,/title.*20L/i);
  assert.ok(!result.items.some(i => i.field === 'title' && i.verdict === 'match'));
  assert.equal(reviewKeywords({title}).status,'unknown');
  assert.equal(reviewKeywords({}).basis,'none');
  assert.equal(reviewKeywords({bullets:['40L'],title:'   '}).status,'unknown');
});

test('同类短语跨语言匹配，容量及长度统一计量单位', () => {
  for (const [reference,title] of [
    ['黑色尼龙旅行背包 20 升','ブラック ナイロン リュックサック ２０Ｌ'],
    ['不锈钢水瓶 0.5L','Stainless Steel Water Bottle, 500 ml'],
    ['硅胶旅行分装瓶 100毫升','Silicone travel bottles, 100mL'],
    ['8×10 英寸相框','8 x 10 inch Picture Frame'],
    ['12V 车载便携轮胎充气泵','12 V Tire Inflator']
  ]) {
    const report = reviewKeywords({title,reference});
    assert.equal(report.status,'aligned', JSON.stringify(report));
    assert.ok(report.items.length >= 2);
  }
  const report = reviewKeywords({title:'旅行背包４０Ｌ',reference:'背包20升',locale:'zh-Hant'});
  assert.equal(find(report,'４０Ｌ').verdict,'conflict');
  assert.match(find(report,'４０Ｌ').reason,/資料.*20升/);
});

test('主体品类不符应显示差异；否定、适配对象、配件、其他规格的线索只提示核对', () => {
  const mismatch = reviewKeywords({reference,title:'Stainless Steel Water Bottle'});
  assert.equal(find(mismatch,'Water Bottle').verdict,'conflict');
  for (const copy of [
    'Not genuine leather. Not a water bottle.',
    'Compatible with 2L water bottles and 15 inch laptops.',
    'Side pocket holds a 1L water bottle.',
    'With leather trim and red straps.',
    'Leather-free. Includes a phone case.',
    'Also available in 40L.',
    '适配 2 升水瓶，非真皮，带红色肩带。',
    '２Ｌボトル対応、革製ではありません。'
  ]) {
    const report = reviewKeywords({reference,title:'20L Backpack',description:copy});
    assert.ok(!report.items.some(i=>i.verdict==='conflict'),JSON.stringify(report));
  }
});

test('重复正文仅保留一次，其他功能或无证据的承诺留给商家复核', () => {
  const result = reviewKeywords({reference,title:'Black backpack',bullets:['100% waterproof','100% waterproof']});
  assert.equal(result.status,'review');
  assert.equal(result.items.filter(i=>i.term==='waterproof').length,1);
  assert.equal(reviewKeywords({title:'12 V Tire Inflator',description:'24V Tire Inflator'}).status,'conflict');
});

test('未知品类保留完整标题短语，不能用标题自证', () => {
  for (const [title,term] of [
    ['Northpine Ceramic Dog Bowl with Silicone Base','Ceramic Dog Bowl'],
    ['Bamboo Desk Organizer','Bamboo Desk Organizer'],
    ['竹製デスクオーガナイザー','竹製デスクオーガナイザー']
  ]) {
    const report = reviewKeywords({title});
    assert.equal(report.status,'unknown');
    assert.equal(report.basis,'title');
    assert.equal(find(report,term).verdict,'review');
    assert.equal(find(report,term).field,'title');
    const second = reviewKeywords({title,description:'A '+term+'.'});
    assert.equal(find(second,term).field,'description');
    assert.equal(find(second,term).verdict,'match');
    assert.match(find(second,term).reason,/标题/);
  }
});

test('置物架宽度和深度分别核对，不能把深度与标题中的单个长度判为冲突', () => {
  const title = 'BAYKA Black Floating Shelves 15.7in, Set of 3, Wall Mount Wood Shelf';
  const bullets = ['Measuring 15.7 inches wide and 6.7 inches deep.',
    'This set includes three matching black floating shelves.',
    'Use them to display photo frames.'];
  const terms = extractTitleTerms(title,'BAYKA');
  assert.deepEqual(terms,['Black','Floating Shelves','15.7in','Set of 3','Wood']);
  const report = reviewKeywords({title,bullets,brand:'BAYKA'});
  assert.equal(find(report,'15.7 inches').verdict,'match');
  assert.equal(find(report,'6.7 inches').verdict,'review');
  assert.equal(find(report,'floating shelves').verdict,'match');
  assert.notEqual(report.status,'conflict');
  const sameAxis = reviewKeywords({title:'Floating Shelves 15.7in wide',bullets:['18 inches wide and 6 inches deep']});
  assert.equal(find(sameAxis,'18 inches').verdict,'conflict');
  assert.equal(find(sameAxis,'6 inches').verdict,'review');
  assert.deepEqual(extractTitleTerms('Bamboo Desk Organizer'),['Bamboo Desk Organizer']);
  assert.deepEqual(extractTitleTerms('Northpine Ceramic Dog Bowl with Silicone Base','Northpine'),['Ceramic Dog Bowl','Silicone']);
  assert.equal(reviewKeywords({title:'Storage Box 20L',description:'40L capacity'}).status,'conflict');
});

test('商品类别未知时只凭品牌一致不能判定通过，附件容量也不能代表整件容量', () => {
  const limited=reviewKeywords({reference:'Acme 20L Backpack',brand:'Acme',title:'Acme Space Telescope'});
  assert.equal(limited.status,'unknown');
  assert.equal(find(limited,'Space Telescope').verdict,'review');
  const accessory=reviewKeywords({reference:'20L Backpack',title:'20 L Backpack with a 500ml water bottle holder'});
  assert.equal(find(accessory,'500ml').verdict,'review');
  assert.equal(accessory.status,'review');
  assert.deepEqual(extractTitleTerms('Bamboo Desk Organizer 15.7in'),['Bamboo Desk Organizer','15.7in']);
});

test('组合尺寸两侧分写英寸与合写单位等价，单独长度没有方向时不报冲突',()=>{
  const result=reviewKeywords({reference:'window film 17.5 × 78.7 in',title:'Window Privacy Film, 17.5" x 78.7"',bullets:['Width varies. 22 inches.']});
  assert.equal(find(result,'17.5" x 78.7"').verdict,'match');
  assert.equal(find(result,'22 inches').verdict,'review');
});
