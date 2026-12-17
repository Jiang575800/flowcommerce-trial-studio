import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const window={UII18n:{locale:'zh-Hans'},FCStaticDemo:true};
const box=vm.createContext({window,structuredClone,URL});
for(const file of ['catalog','campaign-locale','promotion/catalog','promotion/field-notes',
  'promotion/scripts','promotion/editorial','promotion/fc12-creators','promotion/fc12-ads',
  'promotion/fc12-calendar','promotion/fc12','promotion/model','promotion/book','promotion/view']){
  vm.runInContext(readFileSync(new URL('../studio/'+file+'.js',import.meta.url),'utf8'),box,{filename:file});
}
const {FCPlan,FCPlanBook,FCPlanView,FCproducts}=window;
const followups={noReply:'未回复跟进',confirm:'确认条件',dispatch:'寄样通知',delivery:'交稿确认',renew:'授权与续约'};
const labels=['英文邀约','拍摄任务书',...Object.values(followups)];
const copies=c=>FCPlanBook.build(c,'creators').sections.flatMap(section=>section.copies||[]);
const markdown=c=>FCPlanView.markdown(c,['creators']);

test('26 款商品的两个平台和五个拍摄方向都只为选中达人提供七份可下载文案',()=>{
  assert.equal(FCproducts.length,26);
  for(const product of FCproducts)for(const tt of [true,false]){
    const source={draft:{},price:product.price,brand:product.brand};
    const plan=FCPlan.prepare(product,tt,source);
    const current=()=>({...FCPlan.context(product,tt,source,plan),singleCreator:true});
    assert.equal(copies(current()).length,0);
    for(let i=0;i<5;i++){
      const handle='@creator_'+i;
      FCPlan.selectCreator(plan,{handle},i);
      const c=current(),items=copies(c),md=markdown(c);
      const scope=[product.sku,tt?'TikTok':'Amazon',i].join('/');
      assert.deepEqual(Array.from(c.selected),[i],scope);
      assert.deepEqual(Array.from(items,x=>x.label),labels,scope);
      assert.ok(items[0].text.includes(handle),scope);
      for(const {label,text} of items.slice(2)){
        assert.ok(text.trim(),scope+' '+label);
        assert.ok(text.includes(handle),scope+' '+label);
        assert.doesNotMatch(text,/[\u3400-\u9fff]|undefined|\[object Object\]/u,scope);
        assert.ok(md.includes('#### '+label+'\n\n'),scope+' '+label);
      }
    }
    if(!tt){
      plan.route='cc';
      assert.deepEqual(Array.from(copies(current()),x=>x.label),['英文活动说明']);
      assert.doesNotMatch(markdown(current()),/@creator_/);
    }
  }
});

test('寄样情况和合作条件只更新未手改的跟进稿，未计划寄样时不会通知已发货',()=>{
  for(const product of FCproducts)for(const tt of [true,false]){
    const source={draft:{},price:product.price,brand:product.brand};
    const plan=FCPlan.prepare(product,tt,source);
    FCPlan.selectCreator(plan,{handle:'@creator_one'},0);
    const current=()=>({...FCPlan.context(product,tt,source,plan),singleCreator:true});
    const person=plan.people[0];
    Object.assign(person,{sample:'0',rate:'17',fee:'65',noReply:'My reminder'});
    const drafts=()=>FCPlanBook.followUps(current(),0);
    assert.match(drafts()[1].text,tt?/17%/:/\$65/);
    assert.doesNotMatch(drafts()[2].text,/on (its|the) way|shipped/i);
    assert.match(drafts()[2].hint,/未安排寄样/);
    person.sample='1';
    assert.match(drafts()[2].text,/on (its|the) way/i);
    assert.equal(drafts()[0].text,'My reminder');
  }
});

test('五条手改跟进稿按达人和方向独立保存，切换后不串稿，重载后可以恢复并导出',()=>{
  for(const product of FCproducts)for(const tt of [true,false]){
    const source={draft:{},price:product.price,brand:product.brand};
    let plan=FCPlan.prepare(product,tt,source);
    const select=(handle,index)=>{
      FCPlan.selectCreator(plan,{handle},index);
      return {...FCPlan.context(product,tt,source,plan),singleCreator:true};
    };
    select('@first',0);
    const edits=Object.keys(followups).map(k=>'Edited for @first on angle zero, '+k);
    Object.keys(followups).forEach((k,i)=>{plan.people[0][k]=edits[i]});
    assert.doesNotMatch(markdown(select('@second',0)),/Edited for @first/);
    assert.doesNotMatch(markdown(select('@first',1)),/Edited for @first/);
    source.draft[FCPlan.slot(product)]=JSON.parse(JSON.stringify(plan));
    plan=FCPlan.prepare(product,tt,source);
    const restored=select('@first',0),md=markdown(restored);
    assert.deepEqual(Array.from(copies(restored).slice(2),x=>x.text),edits);
    for(const text of edits)assert.ok(md.includes(text));
  }
});
