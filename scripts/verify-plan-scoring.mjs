// 用已运行的本机后端验证母表引用、八因素来源及权重排序。可选参数为新建验收文件路径。
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

const baseUrl = 'http://127.0.0.1:43220';
const db = fileURLToPath(new URL('../.demo-data/us-market.sqlite', import.meta.url));
async function hashFile(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}
async function post(path, body, expected = 200) {
  const response = await fetch(baseUrl + path, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body)});
  const data = await response.json();
  assert.equal(response.status, expected, JSON.stringify(data).slice(0, 1000));
  return data;
}

const sourceHashBefore = await hashFile(db);
const query = {query: '男士平角内裤', market: 'US', platform: 'amazon', pageSize: 20};
const market = await post('/api/v1/research/simulated-market', query);
const product = market.products[0];
assert.equal(product.asin, 'B09R82W413', '冻结演示样本改变时应复核验收，而非改用另一商品');
assert.equal(product.price, 18.98);
const options = {quantity: 100, budgetCny: 20000, shipping: 'sea', day: 7};
const profitWeights = {demand: 15, profitability: 50, entryOpportunity: 10, differentiation: 5, replicability: 5, supplyChain: 5, growth: 5, operationalRisk: 5};
const differentiationWeights = {demand: 15, profitability: 5, entryOpportunity: 15, differentiation: 40, replicability: 10, supplyChain: 5, growth: 5, operationalRisk: 5};
const request = overrides => post('/api/v1/research/product-plan', {selectionRef: product.selectionRef, options: {...options, ...overrides}});
const defaults = await request({});
const profit = await request({scoring: {weights: profitWeights}});
const differentiation = await request({scoring: {weights: differentiationWeights}});
const winner = result => result.plans.find(p => p.planId === result.summary.recommendedPlanId).variant;
assert.equal(winner(profit), 'base');
assert.equal(winner(differentiation), 'improved');
assert.notEqual(profit.comparison.comparisonId, differentiation.comparison.comparisonId);
assert.equal(profit.audit.price.source, 'mother_table');
for (let i = 0; i < profit.plans.length; i++) {
  const {scoring: a, ...physicalA} = profit.plans[i];
  const {scoring: b, ...physicalB} = differentiation.plans[i];
  assert.deepEqual(physicalA, physicalB);
  assert.deepEqual(a.factors.map(f => f.score), b.factors.map(f => f.score));
  assert.ok(a.factors.every(f => f.simulated && !f.realEvidenceComplete && f.missingEvidence.length > 0));
}
const blocked = await request({budgetCny: 0, scoring: {weights: differentiationWeights}});
const stopped = await request({assumptions: {lossLimitCny: 1}, scoring: {weights: differentiationWeights}});
for (const result of [blocked, stopped]) {
  assert.equal(result.summary.recommendedPlanId, null);
  assert.deepEqual(result.comparison.ranking, []);
}
const invalid = await post('/api/v1/research/product-plan', {selectionRef: product.selectionRef, options: {...options, scoring: {weights: {profitability: 100}}}}, 400);
const sourceHashAfter = await hashFile(db);
assert.equal(sourceHashBefore, sourceHashAfter);
const compact = result => ({summary: result.summary, comparison: result.comparison,
  plans: result.plans.map(p => ({planId: p.planId, variant: p.variant, status: p.status, trialAction: p.trial.action, scoring: p.scoring}))});
const record = {
  verifiedAt: new Date().toISOString(), description: '母表只读连接后端八因素比较的实际HTTP验收；成本、需求和差异化等均为仿真，非真实经营结论',
  query, source: {asin: product.asin, title: product.title, priceUsd: product.price, sourceDate: '2023-09', selectionRef: product.selectionRef},
  options, sourceHashBefore, sourceHashAfter,
  checks: {weightsReverseRanking: true, economicPlansUnchanged: true, factorScoresUnchanged: true, missingEvidencePreserved: true, budgetCannotBeOverridden: true, stopCannotBeOverridden: true, partialWeightsStatus: 400, sourceUnchanged: true},
  defaults: compact(defaults), profit: compact(profit), differentiation: compact(differentiation),
  blocked: {summary: blocked.summary, ranking: blocked.comparison.ranking},
  stopped: {summary: stopped.summary, ranking: stopped.comparison.ranking},
  invalid: {code: invalid.error?.code ?? invalid.code, requestId: invalid.requestId},
};
if (process.argv[2]) await writeFile(process.argv[2], JSON.stringify(record, null, 2) + '\n', {flag: 'wx'});
console.log(JSON.stringify({checks: record.checks, source: record.source, rankings: Object.fromEntries([['默认', defaults], ['盈利优先', profit], ['差异化优先', differentiation]].map(([label, r]) => [label, r.comparison.ranking.map(row => ({variant: r.plans.find(p => p.planId === row.planId).variant, score: row.displayTotalScore}))])), output: process.argv[2] ?? null}, null, 2));
