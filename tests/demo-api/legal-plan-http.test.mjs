import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {after, test} from 'node:test';
import {demoFetch} from '../../server/demo-api/http.mjs';

const folder = mkdtempSync(join(tmpdir(), 'market-legal-plan-http-'));
const productsFile = join(folder, 'products.csv');
const categoriesFile = join(folder, 'categories.csv');
const sourceDb = join(folder, 'source.sqlite');
const partitionDb = join(folder, 'partitions.sqlite');
process.env.US_MARKET_DB_PATH = sourceDb;
process.env.SIMULATED_MARKET_DB_PATH = partitionDb;
process.env.DEMO_DB_PATH = join(folder, 'unused.sqlite');
after(() => rmSync(folder, {recursive: true, force: true}));

writeFileSync(categoriesFile, "id,category_name\n110,Men's Clothing\n170,Kitchen & Dining\n199,Outdoor Recreation\n200,Cell Phones & Accessories\n201,Office Products\n");
const groups = [
  ['Protective Phone Case', 200, 19.99], ['Ceramic Coffee Mug', 170, 24.99],
  ['Mens Boxer Briefs', 110, 29.99], ['Barbecue Charcoal', 199, 8],
  ['Unknown Product Binder', 201, 22], ['Unpriced Phone Case', 200, 0],
];
const rows = groups.flatMap(([title, category, price], group) => Array.from({length: 4}, (_, index) => {
  const asin = 'B4' + String(group * 4 + index + 1).padStart(8, '0');
  return `${asin},${title} ${index + 1},https://www.amazon.com/dp/${asin},4.2,12,${price},${category},100`;
}));
writeFileSync(productsFile, 'asin,title,productURL,stars,reviews,price,category_id,boughtInLastMonth\n' + rows.join('\n') + '\n');
execFileSync('python3', [fileURLToPath(new URL('../../scripts/seed-us-market.py', import.meta.url)),
  '--products', productsFile, '--categories', categoriesFile, '--output', sourceDb], {encoding: 'utf8'});
execFileSync('python3', [fileURLToPath(new URL('../../scripts/seed-simulated-market.py', import.meta.url)),
  '--source', sourceDb, '--output', partitionDb], {encoding: 'utf8'});
const sourceBefore = readFileSync(sourceDb);
const partitionBefore = readFileSync(partitionDb);

async function post(path, body, expected = 200) {
  const response = await demoFetch(new Request('http://127.0.0.1' + path, {
    method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body),
  }));
  const data = await response.json();
  assert.equal(response.status, expected, JSON.stringify(data).slice(0, 1200));
  assert.ok(data.requestId);
  return data;
}
const searchPath = '/api/v1/research/simulated-market';
const planPath = '/api/v1/research/product-plan';
const legalPath = '/api/v1/compliance/screen';
const generous = {quantity: 100, budgetCny: 100000, day: 7, assumptions: {cpcUsd: 0.02, conversionRate: 0.2}};

test('法规HTTP按中国加目的国规则执行，缺属性不能冒充禁止或合法', async () => {
  const products = [
    {productId: 'wood', title: '原木烧烤炭', attributes: {'商品类型': '木炭', '原料': '非竹木材', '工艺': '直接烧制'}, attributeSource: 'simulation'},
    {productId: 'unknown', title: '烧烤炭'},
    {productId: 'fur', title: '皮毛袋', attributes: {'材料物种': '家犬', '材料类型': '皮毛', '用途': '商业销售'}, attributeSource: 'simulation'},
    {productId: 'cotton', title: '普通成人内裤', attributes: {'材料类型': '棉布'}},
  ];
  const us = await post(legalPath, {market: 'US', products});
  assert.deepEqual(us.results.map(row => row.status), ['excluded', 'needs_review', 'excluded', 'not_flagged']);
  assert.equal(us.metadata.mode, 'offline');
  assert.equal(us.metadata.origin, 'CN');
  assert.ok(us.results[0].checks.some(check => check.source?.startsWith('https://')));
  const jp = await post(legalPath, {market: 'JP', products});
  assert.equal(jp.results[0].status, 'excluded');
  assert.ok(!jp.results[2].matchedRuleIds.includes('US-IMP-DOG-CAT-FUR'));
  const gb = await post(legalPath, {market: 'GB', products});
  assert.equal(gb.metadata.mode, 'unconfigured');
  assert.ok(gb.results.every(product => product.status === 'needs_review'));
});

test('四个市场检索结果的引用直接连接商品方案，不借用别的品类或源价格', async () => {
  for (const market of ['US', 'JP']) for (const platform of ['amazon', 'tiktok_shop']) {
    const result = await post(searchPath, {query: 'protective phone case', market, platform});
    assert.equal(result.products.length, 1);
    const product = result.products[0];
    assert.equal(product.legal.status, 'not_flagged');
    assert.equal(product.selectionRef.sourceAsin, product.asin);
    assert.ok(product.selectionRef.factsDigest);
    const plan = await post(planPath, {selectionRef: product.selectionRef, options: generous});
    assert.equal(plan.sourceAsin, product.asin);
    assert.equal(plan.market, market);
    assert.equal(plan.platform, platform);
    assert.equal(plan.product.price, 19.99);
    assert.deepEqual(plan.selectionRef, product.selectionRef);
    assert.ok(plan.plans.length > 0);
    assert.ok(plan.plans.every(item => item.sourceAsin === product.asin && item.market === market && item.platform === platform));
    assert.ok(!JSON.stringify(plan.plans).includes('三条装'));
    assert.ok(plan.audit);
  }
});

test('法规待核先从分母移除，明确属性后可排除或保留，省略已用属性不能沿用引用', async () => {
  const historical = await post('/api/v1/research/us-market', {query: 'barbecue charcoal'});
  assert.equal(historical.products.length, 0);
  assert.equal(historical.match.count, 0);
  assert.equal(historical.legalScreening.rawCount, 4);
  const asin = 'B400000013';
  const facts = [{asin, source: 'simulation', attributes: {'商品类型': '木炭', '原料': '椰壳', '工艺': '直接烧制'}}];
  const retained = await post('/api/v1/research/us-market', {query: 'barbecue charcoal', productFacts: facts});
  assert.equal(retained.match.count, 1);
  assert.equal(retained.products[0].asin, asin);
  assert.equal(retained.metrics.priceMedian, 8);
  const ref = retained.products[0].selectionRef;
  await post(planPath, {selectionRef: ref}, 409);
  const prohibited = [{asin, source: 'simulation', attributes: {'商品类型': '木炭', '原料': '非竹木材', '工艺': '直接烧制'}}];
  await post(planPath, {selectionRef: ref, productFacts: prohibited}, 409);
  const next = await post(planPath, {selectionRef: ref, productFacts: facts});
  assert.equal(next.status, 'needs_inputs');
  assert.equal(next.plans.length, 0);
});

test('来源版本、规则版本和市场归属错配被拒绝，客户端不能伪造价格或放行', async () => {
  const result = await post(searchPath, {query: 'protective phone case', market: 'US', platform: 'amazon'});
  const ref = result.products[0].selectionRef;
  await post(planPath, {selectionRef: {...ref, sourceVersion: 'kaggle-v0'}}, 409);
  await post(planPath, {selectionRef: {...ref, ruleVersion: 'stale'}}, 409);
  await post(planPath, {selectionRef: {...ref, platform: 'tiktok_shop'}}, 404);
  await post(planPath, {selectionRef: ref, price: 999, legal: {status: 'not_flagged'}}, 400);
  await post(planPath, {selectionRef: {...ref, productFacts: []}}, 400);
  await post(planPath, {selectionRef: {...ref, factsDigest: undefined}}, 400);
});

test('品类和缺价格改变方案结果，低预算阻断实际试销情景', async () => {
  const find = async query => (await post('/api/v1/research/us-market', {query})).products[0].selectionRef;
  const mug = await post(planPath, {selectionRef: await find('ceramic coffee mug'), options: generous});
  const boxer = await post(planPath, {selectionRef: await find('mens boxer briefs'), options: generous});
  assert.notEqual(mug.profile.id, boxer.profile.id);
  const unknown = await post(planPath, {selectionRef: await find('unknown product binder')});
  assert.equal(unknown.status, 'needs_inputs');
  const unpriced = await post(planPath, {selectionRef: await find('unpriced phone case')});
  assert.equal(unpriced.status, 'needs_inputs');
  const blocked = await post(planPath, {selectionRef: await find('protective phone case'), options: {...generous, budgetCny: 0}});
  assert.equal(blocked.status, 'blocked');
  assert.ok(blocked.plans.every(item => item.trial.executed === false));
  assert.deepEqual(readFileSync(sourceDb), sourceBefore);
  assert.deepEqual(readFileSync(partitionDb), partitionBefore);
});

test('新接口维持输入与来源边界，未请求网页也能运行', async () => {
  for (const path of [legalPath, planPath]) {
    const url = 'http://127.0.0.1' + path;
    assert.equal((await demoFetch(new Request(url))).status, 405);
    assert.equal((await demoFetch(new Request(url, {method: 'POST', body: '{'}))).status, 400);
    assert.equal((await demoFetch(new Request(url, {method: 'POST', body: '{}', headers: {Origin: 'https://unrelated.example'}}))).status, 403);
    await post(path, null, 400);
  }
  const ref = (await post('/api/v1/research/us-market', {query: 'protective phone case'})).products[0].selectionRef;
  for (const options of [{quantity: '100'}, {budgetCny: null}, {day: 0}, {options: {}}, {assumptions: {dutyRate: -1}}]) {
    await post(planPath, {selectionRef: ref, options}, 400);
  }
});

test('母表引用贯通八因素比较，改变权重能反转推荐且HTTP拒绝错误权重', async () => {
  const market = await post('/api/v1/research/us-market', {query: 'mens boxer briefs'});
  const selectionRef = market.products[0].selectionRef;
  const keys = ['demand', 'profitability', 'entryOpportunity', 'differentiation', 'replicability', 'supplyChain', 'growth', 'operationalRisk'];
  const weights = key => Object.fromEntries(keys.map(name => [name, name === key ? 100 : 0]));
  // 固定明确的演示售价，确保利润未碰到归一化上限；其余字段仍回读此 ASIN。
  const options = {...generous, assumptions: {salePriceUsd: 20}};
  const profit = await post(planPath, {selectionRef, options: {...options, scoring: {weights: weights('profitability')}}});
  const difference = await post(planPath, {selectionRef, options: {...options, scoring: {weights: weights('differentiation')}}});
  const winner = result => result.plans.find(p => p.planId === result.summary.recommendedPlanId);
  assert.equal(winner(profit).variant, 'base');
  assert.equal(winner(difference).variant, 'improved');
  assert.equal(profit.sourceAsin, selectionRef.sourceAsin);
  assert.equal(profit.audit.price.source, 'user_supplied_simulation');
  assert.deepEqual(profit.plans.map(p => p.planId), difference.plans.map(p => p.planId));
  assert.notEqual(profit.comparison.comparisonId, difference.comparison.comparisonId);
  assert.ok(difference.plans.every(p => p.scoring.factors.every(f => f.simulated && f.missingEvidence.length)));
  for (const scoring of [{weights: {profitability: 100}}, {weights: {...weights('profitability'), profitability: 99}}, {marketAssumptions: {top5Share: 2}}]) {
    await post(planPath, {selectionRef, options: {...options, scoring}}, 400);
  }
  assert.deepEqual(readFileSync(sourceDb), sourceBefore);
  assert.deepEqual(readFileSync(partitionDb), partitionBefore);
});
