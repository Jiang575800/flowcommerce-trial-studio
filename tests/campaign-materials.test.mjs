import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

class Element extends EventTarget {
  constructor(tag) { super(); this.tag = tag; this.children = []; this.textContent = ''; }
  append(...children) { this.children.push(...children); }
  prepend(child) { this.children.unshift(child); }
  replaceChildren() { this.children = []; }
  setAttribute(key, value) { this[key] = value; }
  removeAttribute(key) { delete this[key]; }
  pause() { this.paused = true; }
  load() { this.loaded = true; }
  get childElementCount() { return this.children.length; }
  get text() { return this.textContent + this.children.map(child => child.text).join(''); }
  querySelectorAll(tag) {
    return this.children.flatMap(child => [child, ...child.querySelectorAll(tag)]).filter(child => child.tag === tag);
  }
}

const window = {FCStoreListings: {text: (zh, en) => en}};
const scope = vm.createContext({window, document: {createElement: tag => new Element(tag)}});
for (const file of ['catalog.js', 'promotion-previews/examples.js', 'campaign-materials.js']) {
  vm.runInContext(await readFile(new URL('../studio/' + file, import.meta.url), 'utf8'), scope);
}
const [first, second] = window.FCproducts;
const catalogId = 'flow:' + first.id;
function render(product, id, assets = []) {
  const container = new Element('div');
  const release = window.FCCampaignMaterials.render(container, {product, catalogId:'flow:' + product.id, method:{id}, assets});
  return {container, release};
}

test('selected method displays the corresponding archive for each product without fetching videos', () => {
  for (const p of window.FCproducts.filter(p => p.n <= 25)) {
    const sample = window.FCPromotionExamples[p.id];
    const {container, release} = render(p, 'tt-video');
    const [clip] = container.querySelectorAll('video');
    assert.equal(clip.src, sample.film.src);
    assert.equal(clip.poster, sample.film.poster);
    assert.equal(clip.preload, 'none');
    assert.equal(clip.controls, true);
    assert.equal(clip.loaded, undefined);
    release();
    assert.equal(clip.paused, true);
    assert.equal(clip.src, undefined);
    for (const [method, group] of [['tt-image','cards'], ['am-aplus','aplus']]) {
      const view = render(p, method).container;
      assert.deepEqual(view.querySelectorAll('img').map(img => img.src), Array.from(sample[group], row => row.src));
      assert.ok(view.querySelectorAll('img').every(img => img.loading === 'lazy' && img.alt.includes(p.name)));
      assert.match(view.text, /Reference material/);
      assert.ok(view.text.includes(sample[group][0].copy[0][1]));
    }
    for (const [method, record] of [['tt-creator',sample.TikTok.partners], ['tt-own',sample.TikTok.incubation],
      ['tt-ads',sample.TikTok.ads], ['am-ads',sample.Amazon.ads]]) {
      const view = render(p, method).container;
      assert.match(view.text, /Reference plan/);
      assert.ok(view.text.includes(record.split('\n')[0].trim()));
    }
  }
});

test('mismatched catalogue identities and methods without a preview do not borrow other results', () => {
  for (const p of [{...first, n:second.n}, {...first, original:second.original}, {...first, id:second.id}, {id:'imported'}]) {
    assert.match(render(p, 'tt-image').container.text, /No matching content/);
  }
  assert.match(render(first, 'google-pmax').container.text, /No matching content/);
});

test('the exact saved version takes precedence over references and pending revisions', () => {
  const record = {productId:catalogId, platform:'Amazon', format:'ad', current:1, versions:[
    {version:1, confirmation:'confirmed', asset:{title:'Current source', lines:[['Bid', '$0.65']]}},
    {version:2, confirmation:'pending', asset:{title:'New pending revision'}},
  ]};
  const unrelated = { ...record, current:2 };
  const list = [{...unrelated, productId:'flow:' + second.id}, {...unrelated, platform:'TikTok'},
    {...unrelated, format:'aplus'}, record];
  const {container} = render(first, 'am-ads', list);
  assert.match(container.text, /v1 · Confirmed/);
  assert.match(container.text, /Current sourceBid\$0.65/);
  assert.doesNotMatch(container.text, /Reference|pending revision/);
  const missing = render(first, 'am-ads', [{...record, current:3}]);
  assert.match(missing.container.text, /No matching content/);
  assert.doesNotMatch(missing.container.text, /Reference|Current source/);
});

test('preview uses edited copy and local image data, displays both account formats and ignores external media', () => {
  const entry = (format, data) => ({productId:catalogId, platform:'TikTok', format, current:1, versions:[
    {version:1, confirmation:'pending',asset:{title:'Original title'},...data},
  ]});
  const output = 'data:image/png;base64,AAAA';
  const layers = {text:{title:'Revised',body:'First\nSecond',footer:'Footer'}};
  const cards = render(first, 'tt-image', [entry('carousel',{output,layers})]).container;
  assert.match(cards.text, /Pending reviewRevisedFirst\nSecondFooter/);
  assert.doesNotMatch(cards.text, /Original title/);
  assert.equal(cards.querySelectorAll('img')[0].src, output);
  const own = render(first, 'tt-own', [entry('script',{asset:{title:'Script'}}),entry('growth',{asset:{title:'Schedule'}})]).container;
  assert.equal(own.childElementCount, 2);
  assert.match(own.text, /Schedule.*Script/);
  const unsafe = render(first, 'tt-video', [entry('clip',{videoOutput:'https://example.org/video.mp4',
    output:'https://example.org/photo.jpg',generation:'storyboard',asset:{title:'<img src=external>'}})]).container;
  assert.equal(unsafe.querySelectorAll('img').length, 0);
  assert.equal(unsafe.querySelectorAll('video').length, 0);
  assert.match(unsafe.text, /Storyboard<img src=external>/);
});

test('local videos use their own saved poster and script, broken versions never show a different result', () => {
  const output = 'data:image/png;base64,AAAA';
  const videoOutput = 'data:video/webm;codecs=vp9;base64,AAAA';
  const version = {version:1, output, videoOutput, asset:{id:'clip',platform:'TikTok',lines:[['0–3','Shot one']]}};
  const entry = {productId:catalogId, platform:'TikTok',format:'clip',current:1,versions:[version]};
  const {container, release} = render(first, 'tt-video', [entry]);
  const [movie] = container.querySelectorAll('video');
  assert.equal(movie.src, videoOutput);
  assert.equal(movie.poster, output);
  assert.match(container.text, /Shot one/);
  release();
  for (const versions of [null, {}, [null], [{...version, asset:{platform:'Amazon'}}]]) {
    const broken = render(first, 'tt-video', [{...entry, versions}]).container;
    assert.match(broken.text, /No matching content/);
    assert.equal(broken.querySelectorAll('video').length, 0);
  }
});

test('Amazon uses the corresponding horizontal video and poster only for verified samples', () => {
  for (const p of window.FCproducts.filter(p=>p.n<=25)) {
    const [clip] = render(p, 'am-video').container.querySelectorAll('video');
    const file = String(p.n).padStart(2, '0') + '-Amazon';
    assert.equal(clip.src, '成片与分镜/media/' + file + '.mp4');
    assert.equal(clip.poster, '成片与分镜/posters/' + file + '.jpg');
    assert.equal(clip.preload, 'none');
  }
  for (const p of [{...first, n:26}, {...first, id:second.id}, {...first, original:second.original}]) {
    assert.equal(render(p,'am-video').container.querySelectorAll('video').length, 0);
  }
});

test('a visible column reads its own saved editor draft without scanning storage or leaking other methods', () => {
  const {readSettings, render} = window.FCCampaignMaterials;
  const key = 'flowcommerce.studio.local.v1.draft.testing';
  const plan = {edition:140, adName:'My sponsored product', daily:'23', bid:'0.46', editedTabs:{ads:true}};
  const stock = {edition:140, adName:'Unedited sample'};
  const state = {
    catalog25:first.original, channel:'tiktok', site:'US', lang:'en-US',
    tiktok:{leaf:'local-' + first.original}, markets:{amazon:{site:'US',lang:'en-US'}},
    drafts:{
      'US/en-US':{promotion:plan, presentationPromotion:stock},
      ['tiktok/US/local-' + first.original + '/en-US']:{
        promotion:{...plan,adName:'Other platform',people:[{chosen:true,handle:'Creator name'}],
          calendar:{entries:[{topic:'Day one'}]},editedTabs:{creators:true,calendar:true}},
        w130:{edited:{4:true},res:{rich:{rows:[{t:'New image title',b:'New text'}]}}}
      }
    }
  };
  const reads = [];
  window.localStorage = {getItem(k) {
    reads.push(k);
    if (k === key) return JSON.stringify(state);
    for (const platform of ['amazon','tiktok']) {
      if (k === 'fc-handoff.' + first.id + '-' + platform)
        return JSON.stringify({id:first.id,n:first.n,platform,studioDraftKey:key,
          studioDraftScope:platform === 'amazon' ? 'US/en-US' : 'tiktok/US/local-' + first.original + '/en-US'});
    }
    return null;
  }};
  function view(id) {
    const method = {id};
    const settings = readSettings([first],method).get(first.id);
    const node = new Element('div');
    render(node,{product:first,method,settings});
    return node;
  }
  try {
    const ads = view('am-ads');
    assert.deepEqual(reads,['fc-handoff.' + first.id + '-amazon', key]);
    assert.match(ads.children[0].text,/My sponsored product.*23 USD.*0.46 USD/);
    assert.doesNotMatch(ads.children[0].text,/Other platform/);
    assert.equal(ads.children[1].tag,'details');
    assert.match(ads.children[1].text,/Reference plan/);
    assert.match(view('tt-creator').children[0].text,/Creator name/);
    assert.match(view('tt-own').children[0].text,/Day one/);
    assert.match(view('tt-image').children[0].text,/New image titleNew text/);
    assert.equal(readSettings([first,second],{id:'tt-ads'}).size,0);
    window.FCStaticDemo = true;
    assert.equal(readSettings([first],{id:'am-ads'}).size,0);
    stock.editedTabs = {ads:true};
    stock.adName = 'Presentation draft';
    assert.match(view('am-ads').children[0].text,/Presentation draft/);
    state.catalog25 = second.original;
    assert.equal(readSettings([first],{id:'am-ads'}).size,0);
    window.localStorage = {getItem(){throw Error('not accessible')}};
    assert.equal(readSettings([first],{id:'am-ads'}).size,0);
  } finally {
    delete window.FCStaticDemo;
    delete window.localStorage;
  }
});

test('market and product scope isolate merchant settings, archived examples and saved media', () => {
  const {readSettings,render} = window.FCCampaignMaterials;
  const merchant={id:'merchant'};
  const catalog=[first,merchant].map(p=>({trialId:'trial-'+p.id,flowId:p.id}));
  let market='GB', reads=0;
  const sampleOptions={trafficBudget:'51',trafficObjective:'sale',adBudget:'22',objective:'visit','angle-traffic':'issue',voice:'guide'};
  window.Integration={catalog:()=>catalog,bridge:{a:{
    current:()=>({market}),campaignRegion:()=>market==='GB'?'英国（大不列颠）':'美国',
    campaignSettings:(trialId,site)=>{
      assert.equal(site,market);
      return {market,currency:site==='GB'?'GBP':'USD',options:trialId==='trial-'+first.id?sampleOptions:{adBudget:'49'}};
    },
  }}};
  window.localStorage={getItem(){reads++;return null}};
  function view(p,id,oldSettings,assets){
    const node=new Element('div'),method={id};
    const settings=oldSettings||readSettings([p],method).get(p.id);
    render(node,{product:p,catalogId:'flow:'+p.id,method,settings,assets});
    return {node,settings};
  }
  try{
    const {node,settings}=view(first,'am-ads');
    assert.match(node.text,/Product page visits.*22 GBP/);
    assert.doesNotMatch(node.text,/51|Reference/);
    assert.match(view(first,'tt-ads').node.text,/Buyer questions.*Product sales.*51 GBP/);
    assert.match(view(first,'tt-own').node.text,/Buying guides/);
    assert.match(view(merchant,'am-ads').node.text,/49 GBP/);
    const assets=[{productId:catalogId,platform:'TikTok',format:'clip',current:1,
      versions:[{version:1,asset:{region:'美国',title:'Not in GB'},videoOutput:'data:video/webm;base64,AAAA'}]}];
    const film=view(first,'tt-video',null,assets).node;
    assert.equal(film.querySelectorAll('video').length,0);
    assert.doesNotMatch(film.text,/Not in GB|Reference material/);
    assert.equal(reads,0);
    market='US';
    assert.match(view(merchant,'am-ads').node.text,/49 USD/);
    assert.doesNotMatch(view(first,'am-ads',settings).node.text,/22 GBP/);
    assert.equal(view(first,'tt-video').node.querySelectorAll('video').length,1);
  }finally{delete window.Integration;delete window.localStorage;}
});
