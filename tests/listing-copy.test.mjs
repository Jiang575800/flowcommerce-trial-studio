import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const window = {};
const source = await readFile(new URL('../studio/listing/copy-model.js', import.meta.url), 'utf8');
vm.runInNewContext(source, {window, structuredClone});
const {rules, measure, defaults, upgrade, adapt, exportText} = window.FCListingCopy;
const am = {title:'Travel Organizer with Compartments, Large, Black', desc:'First line. Second line.', keywords:'pouch', bullets:['one','two','three','four','five']};
const tt = {title:'A separate product name', desc:'Mobile copy.', keywords:'travel', bullets:['a','b','c']};
const item = {am, tt, features:[['Travel','Pack a bag.']], facts:['Black','Large'], prompts:[['old'],['mobile']]};

test('US counters include spaces, count English words and allow category overrides', () => {
  const amazon = rules('amazon'), tiktok = rules('tiktok');
  assert.equal(measure('title','x '.repeat(37)+'y',amazon).near,true);
  assert.equal(measure('title','x '.repeat(38),amazon).over,true);
  assert.equal(measure('highlight','a'.repeat(125),amazon).over,false);
  assert.equal(measure('highlight','a'.repeat(126),amazon).over,true);
  assert.equal(measure('title','a'.repeat(24),tiktok).short,true);
  assert.equal(measure('title','a'.repeat(25),tiktok).short,false);
  assert.equal(measure('title','a'.repeat(201),tiktok).over,true);
  assert.equal(measure('desc',"中文 10.5\nall-day don't it’s",tiktok).count,3);
  assert.equal(measure('desc','hello '.repeat(29),tiktok).short,true);
  assert.equal(measure('desc','hello '.repeat(30),tiktok).short,false);
  assert.equal(rules('amazon','Book',{amazon:{US:{Book:{max:150}}}}).max,150);
  assert.equal(amazon.max,75);
});

test('shortening, ordering and explicit replacements never import copy from another platform', () => {
  const result = adapt(item,'amazon','old\n精简标题。精简描述。只留三条卖点。');
  assert.equal(result.title,'Travel Organizer with Compartments');
  assert.equal(result.desc,'First line.');
  assert.deepEqual(result.bullets,['one','two','three']);
  const modified = adapt(item,'amazon','标题改为“New title”\n第一条改为“New point”',result);
  assert.equal(modified.title,'New title');
  assert.equal(modified.bullets[0],'New point');
  assert.equal(result.bullets[0],'one');
  const mobile = adapt(item,'tiktok','mobile\n规格放在开头。用途优先。');
  assert.equal(mobile.desc,'Black · Large\n\nPack a bag.\n\nMobile copy.');
  assert.deepEqual(adapt(item,'tiktok','规格放在开头。用途优先。',mobile),mobile);
  assert.deepEqual(defaults(item,'amazon').copy,am);
  assert.deepEqual(defaults(item,'tiktok').copy,tt);
});

test('copy revisions preserve manual fields, blanks, reduced lists, prompts and independent assets', () => {
  const profile = {...item,copyDefaults:{amazon:{revision:1,prompt:'revised',copy:{...am,highlight:'Highlight',bullets:['A','B','C'],desc:'New',title:'Latest'}}}};
  const saved = {...am, title:'Manual title',keywords:'',bullets:['one','edited','three']};
  const work = {p:['old\ncustom','art'],ran:{2:'old'},res:{copy:saved,rich:{rows:['mine']},gallery:[1]}};
  assert.equal(upgrade(work,profile,'tiktok'),false);
  assert.equal(upgrade(work,profile,'amazon'),true);
  assert.deepEqual(saved,{title:'Manual title',highlight:'Highlight',keywords:'',bullets:['A','edited','C'],desc:'New'});
  assert.equal(work.p[0],'revised\ncustom');
  assert.equal(work.ran[2],'revised');
  saved.highlight = '';
  saved.desc = am.desc;
  const before = JSON.stringify(work);
  assert.equal(upgrade(work,profile,'amazon'),false);
  assert.equal(JSON.stringify(work),before);
  assert.deepEqual(work.res.rich,{rows:['mine']});
  assert.deepEqual(work.res.gallery,[1]);
  assert.doesNotMatch(exportText(saved,'amazon'),/Item Highlights/);
  assert.doesNotMatch(exportText(profile.copyDefaults.amazon.copy,'amazon'),/Item Highlights\nHighlight/);
});

test('video and promotion read saved US listing fields without mixing platforms or replacing the archived cut', async () => {
  const window = {FCbrief:{bag:{amazon:{title:'Default',highlight:'Item highlight'},tiktok:{title:'Mobile',bullets:['One']}}}};
  const source = await readFile(new URL('../studio/video-iteration-model.js',import.meta.url),'utf8');
  vm.runInNewContext(source,{window});
  const product = {id:'bag',name:'Bag',facts:{spec:'Medium'}};
  const {sampleContext} = window.FCVideoIterationModel;
  const edited = {title:'Edited',highlight:'My highlight',description:'My description',bullets:['Pocket','Handle'],
    facts:{color:'Black'},film:{file:'film.mp4',fps:24,frames:72,shots:[]}};
  const ctx = sampleContext(product,'amazon','listing',edited);
  assert.equal(ctx.product.title,'Edited');
  assert.equal(ctx.product.highlight,'My highlight');
  assert.equal(ctx.product.description,'My description');
  assert.deepEqual([...ctx.product.highlights],['My highlight','Pocket','Handle']);
  assert.equal(ctx.product.facts.color,'Black');
  assert.equal(ctx.film.src,'film.mp4');
  window.localStorage = {getItem:() => JSON.stringify({...edited,id:'bag',platform:'amazon',desc:edited.description})};
  assert.equal(sampleContext(product,'amazon','promotion').product.title,'Edited');
  assert.equal(sampleContext(product,'tiktok','promotion').product.title,'Mobile');
  assert.equal(sampleContext(product,'tiktok','promotion').product.highlight,'');
  assert.equal(sampleContext(product,'amazon','promotion',{...edited,highlight:''}).product.highlight,'');
});

test('an empty copy can be generated explicitly without replacing saved edits or exporting blank points', () => {
  const blank = {title:'', highlight:'', desc:' ', keywords:'', bullets:['', '']};
  const before = structuredClone(blank);
  assert.equal(window.FCListingCopy.present(blank),false);
  for (const platform of ['amazon','tiktok']) {
    const proposal = adapt(item,platform,'',blank);
    assert.deepEqual(proposal,defaults(item,platform).copy);
    assert.deepEqual(blank,before);
    const custom = {...blank, title:'My saved title'};
    assert.deepEqual(adapt(item,platform,'',custom),custom);
    assert.doesNotMatch(exportText(custom,platform),/•/);
  }
});

test('title suggestions respect the current category and Unicode character boundary', () => {
  const book = {...item,cat:'Book',copyRules:{amazon:{US:{Book:{max:100}}}}};
  const current = {...am,title:'𐐀'.repeat(105)};
  assert.equal(adapt(book,'amazon','精简标题',current).title,'𐐀'.repeat(100));
  assert.equal(adapt(item,'amazon','精简标题',current).title,'𐐀'.repeat(75));
  assert.equal(current.title,'𐐀'.repeat(105));
});

test('a requirements-only upgrade leaves saved fields, user additions and independent settings intact', () => {
  const draft = {copyRevision:1, p:['My intro\nold + my change','photos'], ran:{2:'old'},res:{copy:structuredClone(am)}};
  const product = {...item,copyDefaults:{amazon:{revision:1,promptRevision:2,prompt:'new',copy:{...am,title:'Changed'}}}};
  assert.equal(upgrade(draft,product,'amazon'),true);
  assert.deepEqual(draft.p,['My intro\nnew + my change','photos']);
  assert.equal(draft.ran[2],'new');
  assert.deepEqual(draft.res.copy,am);
  draft.p[0]='old';
  assert.equal(upgrade(draft,product,'amazon'),false);
  assert.equal(draft.p[0],'old');
});

test('promotion can read current defaults before Studio loads and upgrade old summaries without writing them', async () => {
  const product = {id:'test-bag',original:'TEST-BAG',name:'Bag'};
  const window = {FCproducts:[product],FCbrief:{'test-bag':{amazon:am,tiktok:tt}}};
  const video = await readFile(new URL('../studio/video-iteration-model.js',import.meta.url),'utf8');
  vm.runInNewContext(source + '\n' + video,{window,structuredClone});
  const revised = {...am,title:'New default',highlight:'Top pocket',bullets:['One','Two']};
  const model = window.FCListingCopy;
  model.register(product.original,{amazon:{revision:1,copy:revised}});
  const promo = platform => window.FCVideoIterationModel.sampleContext(product,platform,'promotion').product;
  assert.equal(promo('amazon').title,revised.title);
  assert.equal(promo('tiktok').title,tt.title);
  const previous = {...am,bullets:['one','Custom'],desc:'Saved',id:product.id,platform:'amazon',facts:{size:'Large'}};
  window.localStorage = {getItem:() => JSON.stringify(previous)};
  const value = promo('amazon');
  assert.equal(value.title,revised.title);
  assert.equal(value.highlight,revised.highlight);
  assert.deepEqual([...value.bullets],['One','Custom']);
  assert.equal(value.description,'Saved');
  assert.equal(value.facts.size,'Large');
  assert.equal(promo('tiktok').title,tt.title);
  assert.equal(previous.title,am.title);
  previous.copyRevision = 1;
  previous.highlight = '';
  assert.equal(promo('amazon').title,am.title);
  assert.equal(promo('amazon').highlight,'');
  const target = {...item,asin:product.original};
  model.bind([target]);
  assert.deepEqual(target.am,am);
  assert.deepEqual(model.defaults(target,'amazon').copy,revised);
});

test('shortcuts change the targeted field and move existing usage sentences without duplication', () => {
  const {revise} = window.FCListingCopy;
  const short = revise(am,'amazon','精简标题。');
  assert.ok(short.title.length < am.title.length);
  assert.deepEqual(short.bullets,am.bullets);
  const mobile = {...tt,desc:'First. Pack your bag. Last.'};
  const opts = {intro:'Pack your bag.',specs:'Black · Medium'};
  const req = '规格放在开头。用途优先。';
  const edited = revise(mobile,'tiktok',req,opts);
  assert.equal(edited.desc,'Black · Medium\n\nPack your bag.\n\nFirst. Last.');
  assert.deepEqual(revise(edited,'tiktok',req,opts),edited);
  assert.equal(mobile.desc,'First. Pack your bag. Last.');
});
