import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

const source=await readFile(new URL('../studio/tree.js',import.meta.url),'utf8');
const sample={id:'sample',n:3};
const products=[sample.id,'merchant','other'].map(flowId=>({flowId,id:'flow:'+flowId,trialId:'trial-'+flowId}));

function setup(market='US',allowHistory=true){
 const draft={productIds:['merchant','sample'],budget:218,methods:['am-ads','tt-creator'],productDetails:{merchant:{price:73}}};
 const before=structuredClone(draft), calls=[],events={},button={dataset:{}};
 const root={querySelector:()=>null,querySelectorAll:()=>[button]};
 const document={addEventListener:(name,fn)=>events[name]=fn};
 let current=products[1],tree;
 const app={
  route:'work',engine:'flow',roots:{'trial-host':root},
  catalog:()=>products,current:()=>current,db:()=>({context:{market}}),
  select(id,m,sync){assert.equal(sync,false);assert.equal(m,market);current=products.find(p=>p.id===id);return true},
  show(route,engine){app.route=route;app.engine=engine;tree.onRoute()},
  bridge:{a:{current:()=>({id:current.trialId,market}),open(...args){calls.push(args);return true}},b:{draft:()=>draft}},
 };
 const location={hash:'#flow/multi'};
 const stack=[];
 const history={
  state:{},
  replaceState(state,_,hash){this.state=state;location.hash=hash},
  pushState(state,_,hash){
   if(!allowHistory)throw Error('history disabled');
   stack.push({state:this.state,hash:location.hash});this.replaceState(state,'',hash);
  },
  back(){
   const entry=stack.pop();
   assert.equal(entry.hash,'#flow/multi');
   this.replaceState(entry.state,'',entry.hash);
   app.show('work','flow');
  },
 };
 const FCHub={ready:true,open(...args){
  calls.push(args);app.show(args[3]||'fc-promotion','flow');
  history.replaceState(history.state,'',tree.leafURL(tree.active,args[2]));
 }};
 const window={Integration:app,FCproducts:[sample],FCHub,FCStoreListings:{text:zh=>zh}};
 runInNewContext(source,{document,window,location,history,FCHub,MutationObserver:class{observe(){}},requestAnimationFrame:fn=>fn()});
 tree=window.FCTree;
 function click(work){
  let stopped=false;
  const target={getRootNode:()=>root,dataset:{work},matches:s=>s.includes('button[data-work]')};
  events.click({composedPath:()=>[target],preventDefault(){},stopImmediatePropagation(){stopped=true}});
  return stopped;
 }
 function check(){
  assert.equal(app.route,'work');assert.equal(app.engine,'flow');assert.equal(tree.active,null);
  assert.deepEqual(draft,before);
 }
 return {app,button,calls,click,check,history,location,tree,window,root};
}

test('多商品八种推广方式均打开对应商品的原生编辑器，保存返回与浏览器后退都保留方案',()=>{
 const {tree,calls,history,check,location}=setup();
 for(const [index,[platform,module,stage]] of [
  ['TikTok','video',5],['TikTok','images',4],['TikTok','traffic','ads'],
  ['TikTok','partners','creators'],['TikTok','incubation','calendar'],
  ['Amazon','detail',4],['Amazon','ads','ads'],['Amazon','video',5],
 ].entries()){
  assert.equal(tree.openFromMulti('sample',platform,module),true);
  assert.equal(tree.active.fromMulti,true);
  assert.deepEqual(calls.pop(),[3,platform.toLowerCase(),stage,typeof stage==='number'?'fc-materials':undefined,true]);
  if(index%2)history.back();else tree.back();
  assert.equal(location.hash,'#flow/multi');
  check();
 }
});

test('商家与非美区沿用单品配置，不载入美国样品；返回仅作用于本次编辑',()=>{
 for(const [market,id] of [['US','merchant'],['GB','sample']]){
  const {tree,calls,click,button,app,check,location}=setup(market);
  assert.equal(tree.openFromMulti(id,'Amazon','ads'),true);
  assert.equal(app.current().flowId,id);
  assert.deepEqual(calls,[[2,'Amazon','ads']]);
  assert.match(button.textContent,/多商品/);
  assert.equal(click('back'),true);
  assert.equal(location.hash,'#flow/multi');
  check();
  app.show('work','trial');
  assert.equal(click('back'),false);
 }
});

test('达人编辑嵌套返回仍回到本次多商品方案',()=>{
 const {tree,click,app,check}=setup();
 tree.openFromMulti('merchant','TikTok','partners');
 click('partners');app.show('creators','trial');
 click('backToPartners');app.show('work','trial');
 assert.equal(click('back'),true);
 check();
});

test('失效选择、未选中商品、未知方式和编辑器锁定时不跳转',()=>{
 const {tree,check,app,calls}=setup();
 for(const args of [['other','TikTok','traffic'],['sample','Amazon','missing'],['merchant','Google','ads']]){
  assert.equal(tree.openFromMulti(...args),false);
 }
 app.select=()=>false;
 assert.equal(tree.openFromMulti('merchant','Amazon','ads'),false);
 assert.deepEqual(calls,[]);
 check();
});

test('浏览器拒绝写历史时仍可返回多商品配置',()=>{
 const {tree,check}=setup('US',false);
 assert.equal(tree.openFromMulti('sample','TikTok','video'),true);
 tree.back();check();
});

test('商家双平台视频配置复用当前商品，英国站不套用美国样品或美国商品资料',()=>{
 for(const [market,id,platform] of [['US','merchant','Amazon'],['GB','sample','TikTok'],['SG','sample','Amazon']]){
  const {tree,click,window,root,calls,check}=setup(market);
  const slot={dataset:{viMerchantPromotion:platform.toLowerCase()}};
  root.querySelector=selector=>selector==='[data-vi-merchant-promotion]'?slot:null;
  window.FlowListing={scope:{productId:'flow:'+id,platform:platform.toLowerCase(),market:'US'},getDraft:()=>({title:'US only'})};
  window.FCVideoIterationModel={merchantContext:(product,draft,entry)=>({id:product.id,...draft,entry})};
  window.FCVideoIteration={mount:(target,ctx,mode)=>calls.push([target,ctx,mode])};
  assert.equal(tree.openFromMulti(id,platform,'video'),true);
  assert.deepEqual(calls[0],[2,platform,'video']);
  assert.deepEqual(calls[1],[slot,{id:'flow:'+id,...(market==='US'?{title:'US only'}:{}),market,platform:platform.toLowerCase(),entry:'promotion'},'standalone']);
  assert.equal(click('back'),true);
  check();
 }
});

test('真实单品表单单独配置双平台视频，按当前市场读取，不改变选择或创建其他商品草稿',async()=>{
 const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
 const start=html.indexOf('window.mount_trial=');
 const window={addEventListener(){}}, elements={}, changes=[];
 const document={
  addEventListener(type,handler){if(type==='change')changes.push(handler)},
  querySelector:()=>null,querySelectorAll:()=>[],
  getElementById(id){return elements[id]??={}},
 };
 const bridge={changed(){},navigate(){},suppliers:{}};
 runInNewContext(html.slice(start,html.indexOf('</script>',start)),{window,document,structuredClone});
 window.mount_trial(document,{getItem:()=>null,setItem(){}},bridge);
 const api=bridge.a, {id}=api.current();
 api.select(id,'GB');
 for(const [platform,key,value] of [['Amazon','angle-amazon-video','issue'],['TikTok','angle-video','scene']]){
  api.open(2,platform,'video');
  assert.ok(elements.app.innerHTML.includes('data-vi-merchant-promotion="'+platform.toLowerCase()+'"'));
  assert.ok(elements.app.innerHTML.includes('data-module-option="'+key+'"'));
  for(const handle of changes)await handle({target:{dataset:{moduleOption:key},value,closest:()=>null}});
 }
 const before=structuredClone(api.state());
 const settings=api.campaignSettings(id,'GB');
 assert.equal(settings.currency,'GBP');
 assert.deepEqual(structuredClone(settings.options),{'angle-amazon-video':'issue','angle-video':'scene'});
 settings.options['angle-video']='spec';
 assert.equal(api.campaignSettings(id,'US'),undefined);
 assert.equal(api.campaignSettings('missing','GB'),undefined);
 assert.deepEqual(structuredClone(api.state()),before);
});
