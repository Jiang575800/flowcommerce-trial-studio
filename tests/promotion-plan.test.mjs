import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const read=name=>readFileSync(new URL('../studio/'+name+'.js',import.meta.url),'utf8');

function studio(){
  const localStorage={getItem(k){return this[k]}};
  const window={UII18n:{locale:'zh-Hans'},FCStaticDemo:true};
  const box=vm.createContext({window,localStorage,structuredClone,URL});
  for(const name of ['catalog','campaign-locale','promotion/catalog','promotion/model','promotion/book','promotion/view'])
    vm.runInContext(read(name),box,{filename:name});
  return {...window,localStorage};
}

test('两平台共用同一份推广、预览和 Markdown 数据，旧演示标注不进入下载文件',()=>{
  const {FCproducts,FCPlan,FCPlanView,UII18n}=studio();
  for(const locale of ['zh-Hans','en']){
    UII18n.locale=locale;
    for(const product of FCproducts)for(const tt of [true,false]){
      const c=FCPlan.preview(product,tt);
      assert.equal(c.entries.length,3);
      assert.equal(c.people.length,3);
      assert.equal(c.sku,product.sku);
      const md=FCPlanView.markdown(c);
      assert.ok(md.includes(tt?'Product GMV Max':'Sponsored Products'));
      assert.doesNotMatch(md,/DEMO-\d+|离线演示|首周模拟|模拟人选|演示假设|NaN|undefined|\[object Object\]/);
    }
  }
});

test('按商品、平台和上架草稿读取最新数据，保留清空的售价，不修改原存储',()=>{
  const {FCPlan,FCproducts,localStorage}=studio(),product=FCproducts[3];
  const key='flowcommerce.studio.local.v1.draft.';
  function save(id,n,at,price){
    const state={savedAt:at,catalog25:n.original,f:{sku:'SKU-'+id},channel:'amazon',lang:'en-US',
      tiktok:{leaf:'local-'+n.original},drafts:{'US/en-US':{ref:id},['tiktok/US/local-'+n.original+'/en-US']:{ref:'tt-'+id}},
      offers:{'presentation/US':{price},'presentation/tiktok/US':{price:''},US:{price:'34'}}};
    localStorage[key+id]=JSON.stringify(state);
  }
  save('new',product,24,'25.99');
  save('old',product,2,'44.99');
  save('foreign',FCproducts[8],37,'99.99');
  localStorage[key+'invalid']='{';
  const before=JSON.stringify(localStorage),amazon=FCPlan.read(product,false),tt=FCPlan.read(product,true);
  assert.equal(amazon.price,25.99);
  assert.equal(amazon.draft.ref,'new');
  assert.equal(tt.draft.ref,'tt-new');
  assert.equal(tt.price,null);
  FCPlan.preview(product,true);
  assert.equal(JSON.stringify(localStorage),before);
});

test('推广素材校验同时检查选中状态、交付、视频链接和完整授权期间',()=>{
  const {FCPlan}=studio();
  const expiry=FCPlan.date(20),end=FCPlan.date(16);
  const r={chosen:true,use:true,stage:4,license:1,expiry,url:'https://www.tiktok.com/@bag/video/1234'};
  assert.ok(FCPlan.activeMedia(r,end));
  for(const patch of [{stage:1},{license:0},{chosen:false},{use:false},{expiry:FCPlan.date(5)},
    {url:'https://www.tiktok.com/@bag'},{url:'https://not-tiktok.com/@bag/video/1234'}]){
    assert.equal(FCPlan.activeMedia({...r,...patch},end),false);
  }
  assert.equal(FCPlan.activeMedia(r,''),false);
});

test('无报表与旧的演示报表都不生成业绩，导入后逐条复盘并还原利润核对',()=>{
  const {FCPlan,FCproducts,FCPlanView}=studio();
  const c=FCPlan.preview(FCproducts[2],true);
  const report=()=>FCPlanView.markdown(c,['reports']);
  assert.match(report(),/尚未导入报表/);
  c.p.reports.sets.ads={demo:true,source:'首周模拟数据',rows:[{label:'过期活动'}]};
  assert.doesNotMatch(report(),/过期活动|模拟/);
  c.p.reports.sets.ads={source:'CSV · campaign.csv',rows:[{label:'A|B',orders:3,spend:12,sales:60}],
    ledger:{receipts:'60',refunds:'4',costs:'18',commission:'6',fixed:'5'}};
  const md=report();
  assert.match(md,/campaign.csv/);
  assert.ok(md.includes('A\\|B'));
  assert.match(md,/ROI 5×/);
  assert.match(md,/扣除成本后的利润 \| \$15\.00/);
  assert.doesNotMatch(md,/尚未导入/);
});

test('清空与越界值不产生无穷金额，不将无广告空间计作正收益',()=>{
  const {FCPlan}=studio();
  const p={cost:7,profit:'2',rate:'',share:'0',cvr:10};
  assert.equal(FCPlan.economy(p,10).cpc,.1);
  assert.equal(FCPlan.economy(p,8).ratio,null);
  assert.equal(FCPlan.economy({...p,share:'101'},10).avail,undefined);
  assert.equal(FCPlan.economy({...p,share:'50'},10).avail,undefined);
  assert.equal(FCPlan.economy({...p,cost:''},10).avail,undefined);
  assert.equal(FCPlan.economy(p,'').avail,undefined);
});


test('编辑页与下载使用相同的有效授权区间与报表列，CSV 重复项目合并、合计行跳过',()=>{
  const {FCPlan}=studio();
  assert.equal(FCPlan.endDate({days:'',start:'2027-01-02'}),'');
  assert.equal(FCPlan.endDate({days:'1.2',start:'2027-01-02'}),'');
  assert.equal(FCPlan.endDate({days:'7',start:'2026-12-31'}),'2027-01-06');
  const engine=read('engine');
  const block=(a,b)=>engine.slice(engine.indexOf(a),engine.indexOf(b,engine.indexOf(a)));
  const box=vm.createContext({tt:()=>false,state:()=>({mode:'keyword'})});
  const parse=vm.runInContext(block('function columns(k){','const reportLabel=')+
    '\nconst pmReportColumns=columns;\n'+block('const pmAliases=','async function pmReadReport(')+'\npmParseReport',box);
  const am=parse('搜索词,展示量,点击量,花费,订单,归因销售额\nfront zip,30,4,1,0,0\nfront zip,50,3,1.20,1,15.99\n合计,80,7,2.2,1,15.99','ads');
  assert.equal(am.length,1);assert.equal(am[0].clicks,7);assert.equal(am[0].spend,2.2);
  const people=parse('达人名称,合作成本,订单,归因销售额\n"Jo, Pat",30,3,50','creators');
  assert.equal(people[0].label,'Jo, Pat');
  assert.equal(people[0].spend,30);
  assert.throws(()=>parse('内容标题,观看量,商品点击,订单\nWeekend,-12,3,2','content'),/数值/);
});

test('空值、超限金额和不完整授权不得参与预算和投放计算',()=>{
  const {FCPlan,FCproducts,FCPlanView}=studio();
  const product=FCproducts[0],c=FCPlan.preview(product,true);
  const end=FCPlan.date(5);
  for(const bad of ['','  ',null,undefined,'-1','Infinity','1e309','1e100','n/a']){
    c.p.daily=bad;
    const next=FCPlan.context(product,true,{price:bad},c.p);
    assert.equal(next.budget,null);assert.equal(next.available,null);
    assert.doesNotMatch(FCPlanView.markdown(next),/NaN|Infinity|undefined/);
  }
  const person={chosen:true,stage:4,license:1,url:'https://www.tiktok.com/@x/video/42'};
  for(const expiry of ['bad','2100-02-31','2099-14-01',''])
    assert.equal(FCPlan.eligibleMedia({...person,expiry},end),false);
});

test('双肩包读取自己的旧方案，保留旧结构及其他商品的存储',()=>{
  const {FCPlan,FCproducts,localStorage}=studio();
  const product=FCproducts.find(p=>p.n===26);
  const draft={promotion:{shared:{audience:'Custom audience'},ads:{daily:'43'},creators:{rate:'7'}}};
  const key='flowcommerce.studio.local.v1.draft.backpack';
  localStorage[key]=JSON.stringify({sample:true,f:{sku:'PACK'},drafts:{'US/en-US':draft},offers:{US:{price:'35'}}});
  const c=FCPlan.preview(product,false);
  assert.equal(c.daily,43);assert.equal(c.rate,7);assert.equal(c.price,35);assert.equal(c.audience,'Custom audience');
  assert.equal(c.sku,'PACK');assert.ok(!JSON.parse(localStorage[key]).drafts['US/en-US'].samplePromotion);
});

test('每款商品的 TikTok 定向邀请和 Amazon 站外约稿都先选人，选人后才出现一份邀约',()=>{
  const {FCPlan,FCPlanView,FCproducts}=studio();
  for(const product of FCproducts)for(const tt of [true,false]){
    const src=FCPlan.read(product,tt), p=FCPlan.prepare(product,tt,src);
    const exportPlan=()=>FCPlanView.markdown(FCPlan.context(product,tt,src,p),['creators']);
    assert.doesNotMatch(exportPlan(),/英文邀约|Hi there/);
    FCPlan.selectCreator(p,{handle:'@first',source:'manual'},0);
    assert.match(exportPlan(),/Hi @first,/);
    FCPlan.selectCreator(p,{handle:'@second',source:'shop'},1);
    const md=exportPlan();
    assert.match(md,/Hi @second,/);
    assert.doesNotMatch(md,/@first/);
    assert.equal(md.match(/#### 英文邀约/g)?.length,1);
    assert.equal(p.editedTabs.creators,true);
  }
});

test('同方向更换达人不串用手改稿或投流授权，切回时恢复原稿并要求重新选择广告素材',()=>{
  const {FCPlan,FCPlanView,FCproducts}=studio(),product=FCproducts[0];
  const src=FCPlan.read(product,true),p=FCPlan.prepare(product,true,src);
  const select=handle=>FCPlan.selectCreator(p,{handle,source:'public',topic:'diy'},1);
  select('@first');
  Object.assign(p.people[1],{invite:'Custom A',brief:'Brief A',memo:'A memo',use:true,stage:4,license:1,
    expiry:FCPlan.date(80),url:'https://www.tiktok.com/@first/video/123'});
  select('@second');
  const second=FCPlan.context(product,true,src,p);
  assert.equal(second.authorized,0);
  assert.equal(second.people[1].license,0);
  assert.doesNotMatch(FCPlanView.markdown(second),/@first|Custom A|Brief A|A memo/);
  p.people[1].invite='Custom B';
  select('@FIRST');
  assert.equal(p.people[1].invite,'Custom A');
  assert.equal(p.people[1].memo,'A memo');
  assert.equal(p.people[1].use,false);
  assert.equal(p.people[1].stage,4);
  select('@second');
  assert.equal(p.people[1].invite,'Custom B');
  assert.equal(p.creatorHistory.length,1);
  assert.throws(()=>select('badurl'));
});

test('清理历史自动勾选时保留商家已经填写的合作记录',()=>{
  const {FCPlan,FCproducts}=studio(),product=FCproducts[2];
  const p=FCPlan.prepare(product,true,{draft:{}});
  p.people[0].chosen=true;
  const source={draft:{presentationPromotion:p}};
  assert.equal(FCPlan.prepare(product,true,source).people[0].chosen,false);
  p.people[0].invite='A previous draft';
  assert.equal(FCPlan.prepare(product,true,source).people[0].chosen,true);
});

test('旧版用称呼手填的合作稿在同方向换人和重新加载后仍能恢复',()=>{
  const {FCPlan,FCproducts}=studio(),product=FCproducts[3];
  const p=FCPlan.prepare(product,true,{draft:{}});
  Object.assign(p.people[0],{chosen:true,handle:'A. Green',invite:'Saved copy',memo:'Original note'});
  FCPlan.selectCreator(p,{handle:'@someone_else'},0);
  const stored=JSON.parse(JSON.stringify(p));
  const reloaded=FCPlan.prepare(product,true,{draft:{presentationPromotion:stored}});
  const position=FCPlan.creatorRecords(reloaded).findIndex(r=>r.person.handle==='A. Green');
  FCPlan.restoreCreator(reloaded,position);
  assert.equal(reloaded.people[0].invite,'Saved copy');
  assert.equal(reloaded.people[0].memo,'Original note');
  assert.equal(reloaded.people[0].creator,undefined);
  assert.equal(reloaded.creatorHistory[0].person.handle,'@someone_else');
});
