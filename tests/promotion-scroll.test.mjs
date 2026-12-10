import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

// The standalone workbench ships this module inline. Exercise the same mount callback
// that its subtree observer schedules for the next animation frame.
const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
const moduleStart=html.indexOf('async function installListing(');
const start=html.indexOf(' function mount(){',moduleStart);
const end=html.indexOf(' function target(e,selector)',start);
assert(moduleStart>=0 && start>moduleStart && end>start);
const script=new vm.Script('('+html.slice(start,end).trim()+')');

test('an out-of-date saved brief settles after one warning update, including after a locale change',()=>{
  let locale='zh-Hant',current='photos',pending=false,writes=0,node={text:'Saved.'};
  const status={
    get textContent(){return node.text},
    set textContent(text){node={text};writes++;pending=true}
  };
  const scope={productId:'shelf'},anchor={};
  const form={dataset:{product:'shelf'},querySelector:s=>s==='[data-brief-status]'?status:null};
  const root={querySelector:s=>({'[data-listing-style]':{},'[data-work=generate]':{},'[data-listing-brief]':form}[s]||null)};
  const mount=script.runInNewContext({
    w:{},
    I:{current:()=>({id:'shelf'}),route:'work',engine:'trial',roots:{'trial-host':root}},
    document:{querySelector:()=>anchor},panel:{previousElementSibling:anchor},scope,showListing:false,
    O:{data:()=>({briefs:{shelf:{contexts:{photos:{configuration:{mode:'photos'}}}}}})},
    M:{fingerprint:JSON.stringify},initialScope:()=>scope,currentConfig:()=>({mode:current}),
    briefScope:()=>({platform:'tiktok',format:'photos'}),briefKey:(_platform,format)=>format,
    L:(zh,en)=>locale==='en'?en:zh
  });
  function settle(){
    pending=true;
    for(let frame=0;frame<10 && pending;frame++){pending=false;mount()}
    assert.equal(pending,false,'updating the warning must not schedule another frame indefinitely');
  }
  settle();assert.equal(writes,0);assert.equal(status.textContent,'Saved.');
  current='photos+video';settle();assert.equal(writes,1);assert.match(status.textContent,/已變更/);
  const first=node;
  for(let i=0;i<36;i++)mount();
  assert.equal(node,first,'the warning text node stays in place while the page is revisited');
  assert.equal(writes,1);
  locale='en';settle();assert.equal(writes,2);assert.match(status.textContent,/settings changed/i);
  const translated=node;settle();assert.equal(node,translated);assert.equal(writes,2);
});
