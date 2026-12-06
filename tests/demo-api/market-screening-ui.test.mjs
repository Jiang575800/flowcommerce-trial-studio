import test from 'node:test';
import assert from 'node:assert/strict';
import {marketScreeningMarkup} from '../../frontend/v0.5.0/connection-ui.mjs';
import {screenLegal} from '../../server/demo-api/legal-screening.mjs';
const L=(zh)=>zh;
const E=(v)=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
test('market screening uses the backend counts and distinct outcomes without offering goods that are not candidates',()=>{
  const products=[
    {productId:'test-excluded',title:'测试猫皮毛围巾',attributes:{材料类型:'皮毛',材料物种:'家猫',用途:'商业销售'},attributeSource:'provided'},
    {productId:'test-review',title:'测试未知物种围巾',attributes:{材料类型:'皮毛',材料物种:null,用途:'商业销售'},attributeSource:'provided'},
    {productId:'test-retained',title:'测试人造毛围巾',attributes:{材料类型:'人造毛',材料物种:null,用途:'商业销售'},attributeSource:'provided'},
  ];
  const {results,metadata}=screenLegal({market:'US',products});
  assert.deepEqual(results.map(x=>x.status),['excluded','needs_review','not_flagged']);
  const html=marketScreeningMarkup({snapshot:{month:'2023-09'},legalScreening:{...metadata,rawCount:3,retainedCount:1,needsReviewCount:1,excludedCount:1,examples:{excluded:[{title:products[0].title,legal:results[0]}],needsReview:[{title:products[1].title,legal:results[1]}]}}},L,E);
  assert.match(html,/匹配 <strong>3/);
  for(const label of ['保留','待核','排除'])assert.match(html,new RegExp(label+' <strong>1'));
  assert.match(html,/測試|测试猫皮毛围巾/);
  assert.match(html,/测试未知物种围巾/);
  assert.match(html,/材料物种/);
  assert.match(html,/href="https:\/\/uscode\.house\.gov/);
  assert.match(html,/不代表合規/);
  assert.doesNotMatch(html,/<button|data-category-action/);
});
test('market screening rejects invalid totals and escapes example text and URLs',()=>{
  const summary={rawCount:1,retainedCount:0,needsReviewCount:0,excludedCount:1,examples:{excluded:[{title:'<img onerror=alert(1)>',legal:{status:'excluded',checks:[{status:'excluded',reason:'<script>',source:'javascript:alert(1)'}]}}]}};
  const html=marketScreeningMarkup({legalScreening:summary},L,E);
  assert.match(html,/&lt;img/);
  assert.doesNotMatch(html,/<img|<script|javascript:/);
  assert.equal(marketScreeningMarkup({legalScreening:{...summary,rawCount:2}},L,E),'');
});
