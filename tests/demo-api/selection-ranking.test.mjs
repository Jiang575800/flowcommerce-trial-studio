import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {after, test} from 'node:test';

const folder = mkdtempSync(join(tmpdir(), 'five-factor-ranking-'));
process.env.US_MARKET_DB_PATH = join(folder, 'market.sqlite');
process.env.SELECTION_SCORES_DB_PATH = join(folder, 'scores.sqlite');
after(() => rmSync(folder, {recursive: true, force: true}));
const ids = ['B000000001', 'B000000002', 'B000000003', 'B000000004'];
const api = () => import('../../server/demo-api/selection-ranking.mjs');
const all = value => ({demand:value, competition:value, margin:value, supply:value, content:value});
const weights = key => ({...all(0), [key]:100});

test('五维接口提供完整可编辑字段与现有前端的平台预设', async () => {
  const p = join(folder,'products.csv'), c = join(folder,'categories.csv');
  writeFileSync(c,"id,category_name\n110,Men's Clothing\n170,Kitchen & Dining\n");
  writeFileSync(p, [
    'asin,title,price,stars,reviews,category_id,boughtInLastMonth',
    `${ids[0]},Cotton Boxer Briefs,25,4.5,12,110,50`,
    `${ids[1]},Ceramic Coffee Mug,15,4.2,60,170,500`,
    `${ids[2]},Stretch Boxer Briefs,30,4.0,1,110,`,
    `${ids[3]},Wood Charcoal,12,4.0,2,170,50`,
  ].join('\n'));
  execFileSync('python3',[fileURLToPath(new URL('../../scripts/seed-us-market.py',import.meta.url)),
    '--products',p,'--categories',c,'--output',process.env.US_MARKET_DB_PATH]);
  const {selectionScoreMetadata} = await api();
  const data = selectionScoreMetadata();
  assert.deepEqual(data.factors.map(f=>f.key),Object.keys(all(0)));
  assert.ok(data.factors.every(f=>f.editable && f.min===0 && f.max===100));
  assert.deepEqual(data.weightPresets.find(p=>p.id==='amazon').weights,{demand:30,competition:20,margin:25,supply:15,content:10});
  assert.deepEqual(data.weightPresets.find(p=>p.id==='tiktok_shop').weights,{demand:20,competition:15,margin:25,supply:15,content:25});
  assert.equal(data.snapshot.rowCount,4);
});

test('无关键词读取五列并按权重排序，排序发生在分页之前', async () => {
  const {rankSelection,updateSelectionScores,readSelectionScores} = await api();
  const before=readFileSync(process.env.US_MARKET_DB_PATH);
  rankSelection({});
  updateSelectionScores({items:[
    {asin:ids[0],scores:{...all(50),demand:90,content:10}},
    {asin:ids[1],scores:{...all(50),demand:10,content:90}},
    {asin:ids[2],scores:all(60)},
    {asin:ids[3],scores:all(100)},
  ],note:'隔离测试中的固定输入'});
  const demand=rankSelection({weights:weights('demand'),pageSize:1});
  assert.equal(demand.items[0].asin,ids[0]);
  assert.equal(demand.items[0].score,90);
  assert.equal(demand.pagination.total,3);
  assert.equal(demand.legalScreening.needsReviewCount,1);
  assert.equal(rankSelection({weights:weights('demand'),page:2,pageSize:1,scoreRevision:demand.scoreRevision}).items[0].asin,ids[2]);
  assert.equal(rankSelection({weights:weights('content')}).items[0].asin,ids[1]);
  const item=rankSelection({asins:[ids[0]],weights:{demand:30,competition:20,margin:25,supply:15,content:10}}).items[0];
  assert.equal(item.score,58);
  assert.deepEqual(item.contributions,{demand:27,competition:10,margin:12.5,supply:7.5,content:1});
  assert.equal(item.scoreSource.mode,'manual');
  assert.equal(readSelectionScores({asins:[ids[0]]}).items[0].scores.demand,90);
  assert.deepEqual(readFileSync(process.env.US_MARKET_DB_PATH),before);
});

test('统一改分后目标排第一且重开后保持，同分按较新修订优先', async () => {
  const {rankSelection,updateSelectionScores} = await api();
  const initial=rankSelection({});
  updateSelectionScores({items:[{asin:ids[0],scores:all(100)}],expectedRevision:initial.scoreRevision});
  const updated=updateSelectionScores({items:[{asin:ids[2],scores:all(100)}]});
  const result=rankSelection({});
  assert.equal(result.items[0].asin,ids[2]);
  assert.equal(result.items[0].score,100);
  assert.equal(result.scoreRevision,updated.revision);
  assert.equal(rankSelection({}).items[0].asin,ids[2]);
  assert.throws(()=>rankSelection({scoreRevision:initial.scoreRevision}),e=>e.status===409);
  assert.ok(!result.items.some(x=>x.asin===ids[3]));
});

test('类目关键词与预算均在排序前筛选，未知预算不填零', async () => {
  const {rankSelection,updateSelectionScores} = await api();
  updateSelectionScores({items:[{asin:ids[0],requiredBudgetCny:1500},{asin:ids[1],requiredBudgetCny:3000}]});
  const r=rankSelection({budgetCny:1500});
  assert.deepEqual(r.items.map(x=>x.asin),[ids[0]]);
  assert.equal(r.budgetScreening.unknownCount,1);
  assert.equal(r.budgetScreening.overBudgetCount,1);
  assert.equal(rankSelection({categoryId:170}).items[0].asin,ids[1]);
  assert.equal(rankSelection({query:'男士平角内裤'}).pagination.total,2);
  assert.equal(rankSelection({query:'coffee mug'}).items[0].asin,ids[1]);
  assert.equal(rankSelection({query:'未配置中文词'}).pagination.total,0);
  assert.equal(rankSelection({budgetCny:0}).pagination.total,0);
});

test('无效权重、参数、跨市场和非法读写被明确拒绝', async () => {
  const {rankSelection,readSelectionScores,updateSelectionScores} = await api();
  for(const input of [{weights:null},{weightPresetId:null},{weightPresetId:['amazon']},{weightPresetId:{toString:1}},
    {weights:{...all(20),demand:20.0000000005}},{weights:all(0)},{weights:{demand:100}},{weights:{...all(20),extra:0}},
    {weights:{...all(20),content:'20'}},{budgetCny:-1},{categoryId:999999},{page:0},{page:10001},
    {platform:'tiktok_shop'},{market:'GB'},{unknown:true},{asins:['B000000001','B000000001']}]){
    assert.throws(()=>rankSelection(input),e=>e.status>=400 && e.status<500,JSON.stringify(input));
  }
  assert.throws(()=>readSelectionScores({asins:[]}),e=>e.status===400);
  assert.throws(()=>readSelectionScores({asins:['B999999999']}),e=>e.status===404);
  const rev=rankSelection({}).scoreRevision;
  assert.throws(()=>updateSelectionScores({items:[{asin:ids[0],scores:{demand:1}},{asin:'B999999999',scores:all(2)}]}),e=>e.status===404);
  assert.equal(rankSelection({}).scoreRevision,rev);
  assert.equal(readSelectionScores({asins:[ids[0]]}).items[0].scores.demand,100);
});

test('超过万条时能连续全表排名，10000窗口尾页允许不足一页', async () => {
  const source=new DatabaseSync(process.env.US_MARKET_DB_PATH);
  source.exec('BEGIN');
  const insert=source.prepare('INSERT INTO market_products VALUES (?,?,?,?,?,?,?,?)');
  for(let i=5;i<=10002;i++) insert.run(i,'B'+String(i).padStart(9,'0'),'Small Cup',170,1000,4,1,50);
  source.exec("UPDATE market_snapshot SET row_count=10002, products_sha256='"+'f'.repeat(64)+"'; COMMIT");
  source.close();
  const scorePath=join(folder,'large-scores.sqlite');
  // 小堆与显式 GC 复现 Node 23 的 Statement 生命周期问题；不依赖任务耗时。
  const script=`
    import assert from 'node:assert/strict';
    import {rankSelection} from './server/demo-api/selection-ranking.mjs';
    const get=Map.prototype.get;
    let count=0;
    Map.prototype.get=function(key){
      if(typeof key==='string' && /^B[0-9]{9}$/.test(key) && ++count%1000===0) global.gc();
      return get.call(this,key);
    };
    try {
      for(let i=0;i<3;i++) assert.equal(rankSelection({pageSize:3}).items.length,3);
      const before=rankSelection({page:333,pageSize:30});
      const last=rankSelection({page:334,pageSize:30,scoreRevision:before.scoreRevision});
      assert.equal(before.pagination.hasMore,true);
      assert.equal(last.items.length,10);
      assert.equal(last.items[0].rank,9991);
      assert.equal(last.items.at(-1).rank,10000);
      assert.equal(last.pagination.hasMore,false);
    } finally {Map.prototype.get=get;}
  `;
  execFileSync(process.execPath,['--expose-gc','--max-semi-space-size=1','--input-type=module','-e',script],{
    cwd:fileURLToPath(new URL('../../',import.meta.url)),env:{...process.env,SELECTION_SCORES_DB_PATH:scorePath},stdio:'pipe'});
});
