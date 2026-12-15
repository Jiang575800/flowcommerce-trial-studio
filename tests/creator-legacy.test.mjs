import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {readFileSync} from 'node:fs';
import {composeStaticDemo} from '../static-demo/compose.mjs';

const html=await composeStaticDemo();
const start=html.indexOf('window.mount_trial=');
const script=html.slice(start,html.indexOf('</script>',start));
function setup(seed){
  const fields={},clicks=[];
  let picker,download,stored=JSON.stringify(seed);
  const document={
    addEventListener(type,fn){if(type==='click')clicks.push(fn)},
    querySelector:s=>s==='[data-creator-picker]'?{isConnected:true}:null,
    querySelectorAll:()=>[],
    getElementById:id=>fields[id]??={},
    createElement:()=>({click(){}}),
  };
  const window={addEventListener(){},FCCreatorPicker:{mount(host,config){picker=config}}};
  const storage={getItem:key=>key==='trial-store-v1'?stored:null,setItem(key,value){if(key==='trial-store-v1')stored=value}};
  const Operations={data:()=>({briefs:{}})};
  const bridge={catalog:()=>[],changed(){},navigate(){},suppliers:{}};
  // 复用实际入口，仅给测试暴露生成保存签名的纯读取操作。
  const code=script.slice(0,script.lastIndexOf('};'))+
    'bridge.snapshot=()=>planDraft(campaign(),[{platform:"TikTok",label:"达人投放",formats:["partner"]}]);};';
  const url=class extends URL {static createObjectURL(blob){download=blob;return 'blob:test'}};
  runInNewContext(code,{window,document,Operations,structuredClone,Blob,URL:url,setTimeout(){},clearTimeout(){}});
  window.mount_trial(document,storage,bridge);
  const api=bridge.a;
  async function click(dataset,edits=[]){
    const form={querySelectorAll:s=>s==='[data-local-copy]'?edits:[]};
    const target={dataset,hasAttribute:()=>false,closest:s=>s==='button'?target:s==='.module-content'?form:null};
    for(const handler of clicks)await handler({target});
  }
  return {api,window,click,snapshot:bridge.snapshot,view:()=>fields.app.innerHTML,picker:()=>picker,
    download:()=>download.text(),stored:()=>JSON.parse(stored)};
}

test('商家与区域商品需先选人，生成、导出及刷新始终对应同一账号', async()=>{
  const t=setup();
  const {api}=t, {id}=api.current();
  api.select(id,'GB');api.open(2,'TikTok','partners');
  assert.doesNotMatch(t.view(),/Hi |data-report="download"/);
  api.open(3);
  assert.equal(t.picker().market,'GB');
  assert.equal(t.picker().selected,'');
  assert.doesNotMatch(t.view(),/Hi |data-act="brief"/);
  const generate=t.picker().onGenerate;
  generate({handle:'@amy',topic:'travel',region:'GB',source:'shop'});
  assert.match(t.view(),/Hi @amy,.*Great Britain/);
  assert.equal(t.picker().selected,'@amy');
  await t.click({act:'brief'});
  assert.match(await t.download(),/Hi @amy,/);
  api.open(2,'TikTok','partners');
  await t.click({report:'edit'});
  await t.click({report:'save'},[{dataset:{localCopy:'partner.0'},value:'Custom for @amy',defaultValue:'Old'}]);
  await t.click({report:'download'});
  assert.match(await t.download(),/Custom for @amy/);
  api.open(3);
  t.picker().onGenerate({handle:'@bob',source:'manual'});
  await t.click({act:'brief'});
  assert.match(await t.download(),/Hi @bob,/);
  assert.doesNotMatch(await t.download(),/@amy/);
  const reports=api.campaignSettings(id,'GB').reports;
  assert.match(JSON.stringify(reports),/Hi @bob,/);
  assert.doesNotMatch(JSON.stringify(reports),/@amy/);
  const restored=setup(t.stored());
  restored.api.open(3);
  assert.equal(restored.picker().selected,'@bob');
  restored.picker().onGenerate({handle:'@amy'});
  assert.match(restored.view(),/Custom for @amy/);
  assert.equal(restored.api.state().creators.length,2);
  api.select(id,'SG');api.open(3);
  generate({handle:'@stale'});
  assert.equal(t.picker().selected,'');
  assert.doesNotMatch(t.view(),/@amy|@bob|@stale/);
});

test('旧输入、授权和手改文本按合作对象保留，新选达人不会继承', ()=>{
  const t=setup(),{api}=t,{id}=api.current();
  const {campaign,project}=api.summary();
  api.state().creators=[{id:'manual',name:'Zed',markets:['US'],rate:19,url:'https://www.tiktok.com/@zed'}];
  project.creator='manual';
  project.kol.manual={stage:'已发布',rate:17,orders:2,views:100,fixed:0,listingDeliverables:[{link:'old'}]};
  campaign.moduleOptions={edits:{'partner.0':'Custom for Zed','ad.4':'Other copy'}};
  campaign.reports={partners:[{lines:[['合作邀约','Custom for Zed']]}]};
  api.open(3);
  assert.match(t.view(),/Custom for Zed/);
  t.picker().onGenerate({handle:'@next'});
  const next=project.kol[project.creator];
  assert.equal(next.listingDeliverables,undefined);
  assert.equal(next.orders,0);
  assert.doesNotMatch(t.view(),/Custom for Zed/);
  assert.doesNotMatch(JSON.stringify(api.campaignSettings(id,'US')),/Custom for Zed/);
  assert.doesNotMatch(JSON.stringify(t.snapshot()),/Custom for Zed/);
  assert.ok(api.selectBusinessCreator('manual'));
  assert.match(t.view(),/Custom for Zed/);
  assert.equal(project.kol.manual.listingDeliverables[0].link,'old');
  assert.equal(campaign.moduleOptions.edits['ad.4'],'Other copy');
});

test('同一作者在两个商品中的代表作品、历史人选和导出邀约彼此独立',async()=>{
  const t=setup(),{api}=t;
  const win={};
  runInNewContext(readFileSync(new URL('../studio/promotion/creator-picker.js',import.meta.url),'utf8'),{window:win});
  const videoUrl=win.FCCreatorPicker.videoUrl;
  t.window.FCCreatorPicker.videoUrl=videoUrl;
  const candidate=id=>({handle:'@travel',name:'Travel',source:'socialcrawl',region:'US',
    video:{url:'https://www.tiktok.com/@travel/video/'+id}});
  assert.equal(videoUrl({...candidate('123'),handle:'@another'}),'');
  assert.equal(videoUrl(candidate('123?redirect=external')),'');
  for(const [product,id] of [['pouch','101'],['stand','102']]){
    api.select(product,'GB');api.open(3);
    assert.equal(t.picker().saved.length,0);
    t.picker().onGenerate(candidate(id));
    assert.ok(t.view().includes(candidate(id).video.url));
    assert.equal(api.businessInputs().creators.find(p=>p.name==='@travel').audience,'');
  }
  api.select('pouch','GB');api.open(3);
  assert.equal(t.picker().saved[0].video.url,candidate('101').video.url);
  await t.click({act:'brief'});
  const text=await t.download();
  assert.ok(text.includes(candidate('101').video.url));
  assert.ok(!text.includes(candidate('102').video.url));
});

test('美国站单品保存签名区分人数相同的不同收件人',()=>{
  const t=setup();
  let handle='@amy';
  Object.assign(t.window,{
    FCTree:{currentProduct:{n:1}},FCPromotionCatalog:{1:{}},
    FCPlan:{preview:()=>({selected:[0],people:[{handle},{handle:'@excluded'}]})},
    FCPlanBook:{build:()=>({stats:[['合作意向','1']]})}
  });
  const first=JSON.stringify(t.snapshot());
  assert.match(first,/@amy/);
  assert.doesNotMatch(first,/@excluded/);
  handle='@bob';
  assert.notEqual(JSON.stringify(t.snapshot()),first);
});
