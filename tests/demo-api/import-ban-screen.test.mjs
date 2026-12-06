import test from 'node:test';
import assert from 'node:assert/strict';
import {createLegalFetch} from '../../server/demo-api/legal-http.mjs';
import {importBanScreen,importBanStatus} from '../../server/demo-api/import-ban-screen.mjs';
const banned={材料类型:'皮毛',材料物种:'家猫',用途:'商业销售'};
const readData=()=>({products:[{asin:'real',title:'Example scarf'},{asin:'demo',title:'Example mat'}],verified:new Map([['real',banned]]),demo:new Map([['demo',banned]])});
const live=async url=>({status:'readable',url,text:'It is unlawful to import into the United States any dog or cat fur product.',retrievedAt:'2026-12-06T09:00:00Z'});
test('country lookup drops only evidence-backed real exclusions and reports demo separately',async()=>{
 const result=await importBanScreen({country:'US',includeDemo:true},{fetcher:live,readData});
 assert.equal(result.rule.source.status,'official_text_confirmed');
 assert.equal(result.screening.excludedCount,1);
 assert.deepEqual(result.screening.excludedAsins,['real']);
 assert.equal(result.screening.candidatePage.items[0].asin,'demo');
 assert.equal(result.demo.wouldExclude,1);
 assert.equal(result.demo.appliedToRealProducts,false);
});
test('unverified passage does not run exclusions or fabricate counts',async()=>{
 const result=await importBanScreen({country:'US'},{fetcher:async url=>({url,status:'readable',text:'Unrelated source'}),readData});
 assert.equal(result.screening.excludedCount,null);
 assert.deepEqual(result.screening.excludedAsins,[]);
 assert.equal(result.demo,undefined);
});
test('registered AU, DE and Japan exceptions require matching facts',()=>{
 assert.equal(importBanStatus('AU',banned),'needs_review');
 assert.equal(importBanStatus('AU',{...banned,许可证有效且出示:false}),'excluded');
 assert.equal(importBanStatus('AU',{...banned,许可证有效且出示:true}),'not_flagged');
 assert.equal(importBanStatus('DE',banned),'needs_review');
 assert.equal(importBanStatus('DE',{...banned,教育或标本例外:false}),'excluded');
 assert.equal(importBanStatus('JP',{},'organic potting soil'),'needs_review');
 assert.equal(importBanStatus('JP',{土壤:true,特殊进口许可:false}),'excluded');
});
test('real HTTP handler verifies destination and rejects injected source URL',async()=>{
 const path='http://127.0.0.1:43220/api/v1/compliance/import-bans/screen';
 const route=createLegalFetch({researchMode:'live',importBan:(input,o)=>importBanScreen(input,{...o,fetcher:live,readData})});
 const post=(value)=>route(new Request(path,{method:'POST',body:JSON.stringify(value),headers:{'content-type':'application/json'}}));
 assert.equal((await post({country:'FR'})).status,422);
 assert.equal((await post({country:'US',url:'https://example.com'})).status,400);
 assert.equal((await post({country:'US'})).status,200);
});
