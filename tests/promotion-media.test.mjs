import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {setImmediate as tick} from 'node:timers/promises';

const script=async name=>new vm.Script(await readFile(new URL('../studio/'+name+'.js',import.meta.url),'utf8'));
const [catalog,examples,model,media]=await Promise.all(['catalog','promotion-previews/examples','promotion/model','promotion/media'].map(script));
const ctx=vm.createContext({window:{}});
catalog.runInContext(ctx);
examples.runInContext(ctx);
const product=ctx.window.FCproducts.find(p=>p.n===12),data=ctx.window.FCPromotionExamples[product.id];
const key='flowcommerce.studio.local.v1';
const rich=(...order)=>({look:'paper',left:false,rows:order.map(p=>({p,t:'Title '+p,b:'Body '+p}))});
const draft=res=>({w130:{res}});

function fixture({amazon,tiktok,photos=[],assetMeta={}}={}) {
  const saved={catalog25:product.original,savedAt:12,f:{brand:'Travel Shop'},tiktok:{leaf:'bag'},photos,assetMeta,
    drafts:{'US/en-US':draft(amazon),'tiktok/US/bag/en-US':draft(tiktok)}};
  const localStorage={
    [key]:JSON.stringify({...saved,catalog25:'ANOTHER',savedAt:20,f:{brand:'Wrong product'}}),
    [key+'.draft.bag']:JSON.stringify(saved),
    getItem(k){return this[k]}
  };
  const calls=[],views=[],events=[],errors=[],urls=[];
  const URL={createObjectURL(blob){const id='blob:'+blob;urls.push(id);return id},revokeObjectURL(id){events.push(id)}};
  const item={asin:product.original,n:12,photos:Array(8).fill(['photo'])};
  const art={byID:{[item.asin]:item},async file(x,tt,work,kind,i){calls.push({x,tt,work,kind,i});return i}};
  const scope=vm.createContext({window:{FCHub:{async promotionArt(p){assert.equal(p,product);return art}}},localStorage,URL});
  model.runInContext(scope);
  media.runInContext(scope);
  const panel={append(error){errors.push(error)},setAttribute(){this.busy=true},removeAttribute(){this.busy=false}};
  const viewer={
    cards(_,value,state){views.push({type:'cards',value,state})},
    aplus(_,value){views.push({type:'aplus',value});return ()=>events.push('dismiss')}
  };
  const show=tt=>scope.window.FCPromotionMedia.show({panel,product,data,tt,viewer,state:{slide:1},readError:()=>'missing'});
  return {show,art,views,events,errors,calls,urls,panel,localStorage};
}

test('Amazon uses saved A+ order, grouping and placement from the matching product without changing storage',async()=>{
  const amazon={rich:rich(7,2,3,1,6)};
  const f=fixture({amazon,tiktok:{rich:rich(4,5,2)}});
  const initial=JSON.stringify(f.localStorage);
  const close=f.show(false);
  await tick();
  assert.deepEqual(f.calls.map(r=>[r.x.asin,r.tt,r.kind,r.i]),[0,1,2].map(i=>[product.original,false,'r',i]));
  assert.deepEqual(structuredClone(f.calls[0].work.rich),amazon.rich);
  const [{type,value}]=f.views;
  assert.equal(type,'aplus');
  assert.deepEqual(structuredClone(value.aplus.map(r=>r.copy.map(([t])=>t))),[['Title 7'],['Title 2','Title 3','Title 1'],['Title 6']]);
  assert.deepEqual(Array.from(value.aplus,r=>r.src),['blob:0','blob:1','blob:2']);
  assert.equal(value.cards,data.cards);
  assert.equal(f.panel.busy,false);
  assert.equal(JSON.stringify(f.localStorage),initial);
  close();
  assert.deepEqual(f.events,['dismiss',...f.urls]);
});

test('TikTok uses its own saved rows, brand and opening paragraph and loads the selected upload once, read-only',async()=>{
  const copy={title:'My travel kit',desc:'Ready to pack.\n\nFull description here.'};
  const f=fixture({tiktok:{rich:rich('u1','FC-12-A01','u1'),copy},amazon:{rich:rich(6,2,3,1,7)},
    photos:['u1','FC-12-A01'],assetMeta:{u1:{kind:'own'},u2:{kind:'own'}}});
  const reads=[];
  const photo='data:image/jpeg;base64,AAAA';
  f.art.getDB=async()=>({transaction(name,mode){
    assert.equal(name,'images');assert.equal(mode,'readonly');
    return {objectStore:()=>({get(id){
      reads.push(id);const req={result:photo};
      queueMicrotask(()=>req.onsuccess());
      return req;
    }})};
  }});
  const close=f.show(true);
  await tick();
  assert.deepEqual(reads,['u1']);
  assert.equal(f.calls.length,3);
  assert(f.calls.every(({tt,work})=>tt && work.uploads.get('u1')===photo));
  const [{type,value,state}]=f.views;
  assert.equal(type,'cards');assert.equal(state.slide,1);
  assert.equal(value.publisher,'Travel Shop');
  assert.equal(value.caption,'Ready to pack.');
  assert.equal(value.post.fullTitle,copy.title);assert.equal(value.post.shortTitle,copy.title);
  assert.equal(value.post.tags,data.post.tags);
  assert.equal(value.cards[1].copy[0][1],'Body FC-12-A01');
  assert.equal(value.aplus,data.aplus);
  close();assert.deepEqual(f.events,f.urls);
});

test('with no rich edits on this platform the matching archived set remains available',()=>{
  const f=fixture({amazon:{rich:rich(6,3,2,1,7)}});
  f.show(true);
  assert.equal(f.views[0].value.cards,data.cards);
  assert.equal(f.views[0].value.caption,data.caption);
  assert.equal(f.calls.length,0);
  const g=fixture({tiktok:{rich:rich(1,2,3)}});
  g.show(false);
  assert.equal(g.views[0].value.aplus,data.aplus);
  assert.equal(g.calls.length,0);
});

test('cleared copy stays empty without discarding the product hashtags',()=>{
  const f=fixture({tiktok:{copy:{title:'',desc:''}}});
  f.show(true);
  const [{value}]=f.views;
  assert.equal(value.caption,'');
  assert.equal(value.post.shortTitle,'');
  assert.equal(value.post.tags,data.post.tags);
});

test('leaving a preview during export never replaces the next tab or leaks image URLs',async()=>{
  const f=fixture({tiktok:{rich:rich(5,4,1)}});
  let finish;
  f.art.file=()=>new Promise(resolve=>{(finish??=[]).push(resolve)});
  const close=f.show(true);
  await tick();
  assert.equal(finish.length,3);
  close();
  finish.forEach(resolve=>resolve('abandoned'));
  await tick();
  assert.equal(f.panel.busy,false);
  assert.deepEqual([f.views,f.errors,f.urls],[[],[],[]]);
});

test('incorrect product, platform or album references cannot draw from the open editor',async()=>{
  for(const issue of ['item','platform','photo']) {
    const rows=issue==='platform'?rich(1,2,3,4,5):rich(1,2,issue==='photo'?'foreign-upload':3);
    const f=fixture({tiktok:{rich:rows}});
    if(issue==='item')f.art.byID[product.original].n=5;
    f.show(true);
    await tick();
    assert.deepEqual(f.errors,['missing'],issue);
    assert.equal(f.views.length+f.calls.length,0);
  }
});

test('a promotion video keeps its own adopted cut for the product and platform, separate from the listing',async()=>{
  const scope=vm.createContext({window:{},URL,crypto:{randomUUID:()=>'request'},
    document:{currentScript:{src:'https://localhost/studio/video-lab/controller.js'},addEventListener(){}}});
  const [iteration,lab,controller]=await Promise.all(['video-iteration-model','video-lab/model','video-lab/controller'].map(script));
  iteration.runInContext(scope);
  lab.runInContext(scope);
  const calls=[];
  scope.window.FCVideoLab.request=async identity=>{
    calls.push([identity.product,identity.platform,identity.entry]);
    const src=identity.product+'/'+identity.platform+'/'+identity.entry;
    return {current:['recent'],adopted:'adopted',archive:[],videos:[{id:'recent',src:'uncut'},{id:'adopted',src}]};
  };
  controller.runInContext(scope);
  for(const platform of ['amazon','tiktok']) {
    const ctx=scope.window.FCVideoIterationModel.sampleContext(product,platform,'promotion');
    const video={dataset:{},isConnected:true,closest:()=>null,getAttribute:()=>null,querySelectorAll:()=>[],load(){}};
    await scope.window.FCVideoIteration.preview(video,ctx);
    assert.equal(video.src,product.id+'/'+platform+'/promotion');
  }
  assert.deepEqual(calls,[[product.id,'amazon','promotion'],[product.id,'tiktok','promotion']]);
});
