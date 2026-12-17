import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

function studio(locale='zh-Hans'){
  const window={UII18n:{locale},FCStaticDemo:true};
  const localStorage={getItem(k){return this[k]}};
  const box=vm.createContext({window,localStorage,structuredClone,URL});
  for(const name of ['catalog','campaign-locale','promotion/catalog','promotion/model','promotion/book','promotion/view',
    'promotion/fc12','promotion/fc12-ads','promotion/fc12-creators','promotion/fc12-calendar']){
    vm.runInContext(readFileSync(new URL('../studio/'+name+'.js',import.meta.url),'utf8'),box,{filename:name});
  }
  const product=window.FCproducts.find(p=>p.n===12);
  return {...window,product,localStorage};
}

test('洗漱包方案只绑定原始 ASIN 和目录商品 ID 同时匹配的 FC-12',()=>{
  const {FCPlan,FCproducts,FCPlanView,product}=studio();
  for(const p of [...FCproducts.filter(p=>p.n!==12&&p.n<=25),{...product,id:'other'},{...product,original:'other'}]){
    const c=FCPlan.preview(p,false);
    assert.equal(c.custom,null);
    assert.equal(c.people.length,3);
    assert.doesNotMatch(FCPlanView.markdown(c),/出差打包与分区取物|两晚出差的装包清单/);
  }
});

test('Amazon 投放边界、不同定向方式和自定义关键词均来自最新设置',()=>{
  const {FCPlan,FCPlanView,FCPlanBook,product}=studio();
  const c=FCPlan.preview(product,false);
  assert.deepEqual([c.price,c.profit,c.available,c.cpc,c.bid,c.daily,c.budget],[15.99,1.6,5.14,.41,.29,15,105]);
  assert.ok(Math.abs(c.acos-32.145)<.01);
  assert.ok(FCPlanBook.build(c,'ads').sections.length>=8);
  Object.assign(c.p,{daily:'19',days:'3',terms:'carry on kit\ncarry on kit\nzip pouch',start:'2026-12-31'});
  const refresh=()=>FCPlan.context(product,false,FCPlan.read(product,false),c.p);
  assert.equal(refresh().end,'2027-01-02');
  assert.equal(refresh().budget,57);
  assert.equal(refresh().terms.length,2);
  assert.match(FCPlanView.markdown(refresh(),['ads']),/carry on kit\nzip pouch/);
  Object.assign(c.p,{mode:'product',targets:['B012345678'],custom:'bad\nB012345678\nB123456789'});
  const md=FCPlanView.markdown(refresh(),['ads']);
  assert.match(md,/B012345678\nB123456789/);
  assert.doesNotMatch(md,/carry on kit/);
  assert.doesNotMatch(md,/\$105\.00/);
});

test('TikTok 按计佣比例和实际价格测算，区分平台 ROI 与单件收入花费比',()=>{
  const {FCPlan,FCPlanView,product}=studio();
  const c=FCPlan.preview(product,true);
  assert.deepEqual([c.price,c.rate,c.share,c.commission,c.profit,c.available,c.roi],[14.99,12,50,.90,1.50,3.34,3.9]);
  assert.equal(c.ratio.toFixed(2),'4.49');
  let md=FCPlanView.markdown(c,['ads']);
  assert.match(md,/3\.9×/);
  assert.match(md,/4\.49×/);
  assert.match(md,/自然成交/);
  c.p.rate='15';c.p.daily='20';c.p.days='5';c.p.roi='5';
  const updated=FCPlan.context(product,true,{price:16.99},c.p);
  assert.deepEqual([updated.commission,updated.available,updated.budget],[1.27,4.97,100]);
  md=FCPlanView.markdown(updated,['ads']);
  assert.match(md,/\$500\.00/);
  assert.doesNotMatch(md,/\$3\.34|4\.49×|3\.9×/);
});

test('5 个方向只生成选中账号的一份邀约、任务书与跟进，品牌活动另行生成',()=>{
  const {FCPlan,FCPlanBook,FCPlanView,product}=studio();
  let c=FCPlan.preview(product,true);
  assert.equal(c.people.length,5);
  assert.equal(new Set(c.people.map((_,i)=>FCPlanBook.auto(c,i,'invite'))).size,5);
  assert.equal(FCPlanBook.build(c,'creators').sections.flatMap(s=>s.copies||[]).length,0);
  FCPlan.selectCreator(c.p,{handle:'@roadkit',topic:'travel'},0);
  c=FCPlan.context(product,true,FCPlan.read(product,true),c.p);
  const person=c.people[0];
  const copies=FCPlanBook.build(c,'creators').sections.flatMap(s=>s.copies||[]);
  assert.equal(copies.length,7);
  const live={...c,singleCreator:true};
  const direct=FCPlanBook.build(live,'creators').sections.flatMap(s=>s.copies||[]);
  const labels=['英文邀约','拍摄任务书','未回复跟进','确认条件','寄样通知','交稿确认','授权与续约'];
  assert.deepEqual(Array.from(direct,x=>x.label),labels);
  assert.equal(direct[0].text,FCPlanBook.auto(live,0,'invite'));
  assert.equal(direct[1].text,FCPlanBook.auto(live,0,'brief'));
  assert.ok(direct.every(x=>x.text.includes('@roadkit')));
  assert.ok(copies[0].text.includes('@roadkit'));
  for(const label of labels){
    const material=copies.filter(p=>p.label===label);
    assert.equal(material.length,1);
  }
  assert.match(FCPlanBook.auto(c,0,'invite'),/12%/);
  assert.match(FCPlanBook.auto(c,0,'brief'),/20–25 seconds/);
  person.handle='@roadkit';person.invite='An edited invitation';c.p.rate='18';c.p.due='2027-01-13';
  const updated=FCPlan.context(product,true,FCPlan.read(product,true),c.p);
  const md=FCPlanView.markdown(updated,['creators']);
  assert.match(md,/An edited invitation/);
  assert.match(FCPlanBook.auto(updated,0,'invite'),/18%/);
  assert.match(FCPlanBook.auto(updated,0,'brief'),/January 13, 2027/);
  const am=FCPlan.preview(product,false);
  am.p.route='cc';am.p.ccDraft='Open campaign copy';
  const cc=FCPlan.context(product,false,FCPlan.read(product,false),am.p);
  const open=FCPlanView.markdown(cc,['creators']);
  assert.match(open,/Open campaign copy/);
  assert.doesNotMatch(open,/An edited invitation|每人约稿费/);
});

test('旧草稿扩展为 30 天排期，保留已发布内容、修改过的邀约和排期，重排不改动已发布日',()=>{
  const {FCPlan,FCPlanView,product,localStorage}=studio();
  const old=FCPlan.prepare({...product,id:'legacy'},true,{draft:{},price:14.99});
  delete old.planRevision;
  old.daily='31';old.roi='4.8';old.people[0].chosen=true;old.people[0].invite='Saved invitation';
  old.adName='GMV · DEMO-12 · '+product.name;
  const [first,second]=old.calendar.entries;
  Object.assign(first,{published:true,date:'2026-05-02',topic:'Posted topic',link:'https://www.tiktok.com/@test/video/33'});
  Object.assign(second,{hook:'Custom hook',date:'2027-03-11'});
  const key='tiktok/US/local-'+product.original+'/en-US';
  const snap={catalog25:product.original,channel:'tiktok',lang:'en-US',f:{sku:'DEMO-12'},
    drafts:{[key]:{presentationPromotion:old}},offers:{'presentation/tiktok/US':{price:'14.99'}}};
  localStorage['flowcommerce.studio.local.v1.draft.12']=JSON.stringify(snap);
  const c=FCPlan.preview(product,true);
  assert.equal(c.people.length,5);
  assert.equal(c.entries.length,14);
  assert.equal(c.p.daily,'31');assert.equal(c.roi,4.8);
  assert.equal(c.entries[1].date,'2027-03-11');
  assert.equal(c.entries[1].hook,'Custom hook');
  const md=FCPlanView.markdown(c);
  assert.doesNotMatch(md,/DEMO-12|可挂式/);assert.match(md,/Saved invitation/);
  assert.equal(c.posts,1);
  c.p.calendar.start='2027-02-01';FCPlan.reschedule(c.p.calendar);
  const rows=c.p.calendar.entries;
  assert.equal(rows[0].date,'2026-05-02');assert.equal(rows[1].date,'2027-02-03');
  assert.equal(rows.at(-1).date,'2027-03-02');
  assert.equal(rows[1].hook,'Custom hook');
  assert.ok(rows.every(r=>r.caption&&r.tags&&r.kpi&&r.body));
});

test('洗漱包双平台英文下载完整，缺失成本或无效预算时不输出伪精确数值',()=>{
  const {FCPlan,FCPlanView,product}=studio('en');
  for(const tt of [true,false]){
    const c=FCPlan.preview(product,tt);
    const md=FCPlanView.markdown(c);
    assert.doesNotMatch(md,/[\u4e00-\u9fff]|undefined|DEMO-|illustrative creators/);
    Object.assign(c.p,{days:'400',daily:'',cvr:'',cost:'',rate:''});
    const updated=FCPlan.context(product,tt,{price:null},c.p);
    assert.equal(updated.budget,null);
    assert.equal(updated.available,null);
    assert.doesNotMatch(FCPlanView.markdown(updated),/NaN|undefined|Infinity/);
  }
});

test('更换市场、名称或 SKU 不会把美国站成稿套到其他商品',()=>{
  const {FCPlan,product,FCproducts}=studio();
  assert.equal(FCPlan.preview({...product,market:'GB'},false).custom,null);
  assert.equal(FCPlan.preview({...FCproducts[0],name:product.name,sku:product.sku},true).custom,null);
  assert.ok(FCPlan.preview({...product,sku:'BAG-A'},true).custom);
});

test('同一版本下的残缺草稿只补缺项，带链接的未勾选内容也不改日期',()=>{
  const {FCPlan,product,FCPlanView}=studio();
  const p=FCPlan.preview(product,true).p;
  p.daily='';p.adName='Seller campaign';p.calendar.entries[1].link='https://www.tiktok.com/@pack/video/456';
  const date=p.calendar.entries[1].date;
  p.calendar.entries.splice(5);delete p.reports;delete p.people[0].memo;
  const source={draft:{presentationPromotion:p,w130:{res:{copy:{title:'Current listing'},gallery:[{},{}]}},
    adoptedFilm:{id:'adopted',src:'/video/owned',version:'V2'}},price:14.99,sku:'NEW-01'};
  const c=FCPlan.context(product,true,source);
  assert.equal(c.entries.length,14);assert.equal(c.people[0].memo,'');
  assert.equal(c.budget,null);assert.equal(c.adName,'Seller campaign');
  c.p.calendar.start='2028-01-01';FCPlan.reschedule(c.p.calendar);
  assert.equal(c.p.calendar.entries[1].date,date);
  const doc=FCPlanView.markdown(c,['home','reports']);
  assert.match(doc,/Current listing/);assert.match(doc,/已选商品图 [|] 2/);assert.match(doc,/上架已采用成片 [|] V2/);
  assert.match(doc,/尚未导入报表/);
});
