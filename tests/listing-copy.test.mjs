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
  assert.match(exportText(profile.copyDefaults.amazon.copy,'amazon'),/Item Highlights\nHighlight/);
});
