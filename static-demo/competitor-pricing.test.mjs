import test from 'node:test';
import assert from 'node:assert/strict';
import {readPrice, priceBand} from './competitor-pricing.mjs';
import {quickCost} from './logic.mjs';
import {createCostDraft} from './quick-cost.mjs';

test('竞品价按市场和币种识别为整数分，台币与美元不混算', () => {
  assert.equal(readPrice('$11.33', 'US', 'USD'), 1133);
  assert.equal(readPrice('$0.29', 'US', 'USD'), 29);
  assert.equal(readPrice('TWD1,055.06', 'TW', 'TWD'), 105506);
  assert.equal(readPrice('£19.99', 'GB', 'GBP'), 1999);
  assert.equal(readPrice('S$15.90', 'SG', 'SGD'), 1590);
  for (const raw of ['TWD196.90', 'TWD1,055.06', '£19.99', 'S$15.90']) {
    assert.equal(readPrice(raw, 'US', 'USD'), null, raw);
  }
  assert.equal(readPrice('$11.33', 'US', 'GBP'), null);
  assert.equal(readPrice('$11.33', 'GB', 'GBP'), null);
  assert.equal(readPrice('$11.33', 'SG', 'USD'), null);
});

test('缺价、非正价和多义价格不进入竞品区间', () => {
  for (const raw of [null, undefined, '', '—', '9.99', '$0.00', '$-5', '$1.234', '$1,23.45', '$9.99–$15.99', '已售 100+']) {
    assert.equal(readPrice(raw, 'US', 'USD'), null, String(raw));
  }
  const invalid = [null, undefined, 0, -50, NaN, Infinity, 1.5];
  assert.deepEqual(priceBand(invalid), {low:null, high:null, median:null, count:0});
  assert.deepEqual(priceBand([...invalid, 1499]), {low:14.99, high:14.99, median:14.99, count:1});
});

test('区间保留相同报价的不同竞品，奇数取中位价，偶数均值向上到分', () => {
  assert.deepEqual(priceBand([]), {low:null, high:null, median:null, count:0});
  assert.deepEqual(priceBand([1999, 975, 1133]), {low:9.75, high:19.99, median:11.33, count:3});
  assert.deepEqual(priceBand([1999, 1133, 1133, 975]), {low:9.75, high:19.99, median:11.33, count:4});
  assert.deepEqual(priceBand([1999, 1133, 1698, 975]), {low:9.75, high:19.99, median:14.16, count:4});
});

const assumptions = Object.freeze({
  qty:20, retail:10, fx:7, fee:15, freight:6, pack:2,
  customs:2, rebate:1, loss:3, fixed:40,
});

test('按竞品建议价重算平台费，每件人民币推广费只扣一次且不增加备货资金', () => {
  const draft = Object.freeze({...assumptions, promotion:'7'});
  const current = quickCost(17, draft);
  assert.equal(current.landed, 26);
  assert.equal(current.capital, 560);
  assert.equal(current.margin, 28.5);
  assert.equal(current.afterPromotion, 21.5);
  const {median} = priceBand(['$9.00', '$7.00', 'TWD196.90'].map(raw => readPrice(raw, 'US', 'USD')));
  const suggested = quickCost(17, {...draft, retail:median});
  assert.equal(suggested.revenue, 56);
  assert.equal(suggested.parts.find(part => part.key === 'platform').amount, 8.4);
  assert.ok(Math.abs(suggested.afterPromotion - 9.6) < 1e-9);
  assert.equal(suggested.capital, current.capital);
  assert.equal(suggested.promotedBreakEven, current.promotedBreakEven);
});

test('含推广保本价按当地货币向上取到分，少一分会亏损，整分不再加价', () => {
  const draft = {...assumptions, promotion:7};
  const price = quickCost(17, draft).promotedBreakEven;
  assert.equal(price, 6.39);
  assert.ok(quickCost(17, {...draft, retail:price}).afterPromotion >= 0);
  assert.ok(quickCost(17, {...draft, retail:price - 0.01}).afterPromotion < 0);
  assert.equal(quickCost(17, {...draft, fee:0, fx:10, promotion:0.1}).promotedBreakEven, 3.11);
});

test('旧草稿未设推广费时默认零，已填预算与显式留空分别恢复', () => {
  const old = Object.freeze({...assumptions, manualPrice:17, manualUnit:'套', selected:'manual'});
  const restored = createCostDraft({}, old);
  assert.equal(restored.selected, 'manual');
  assert.equal(restored.manualUnit, '套');
  for (const draft of [old, restored]) {
    const cost = quickCost(draft.manualPrice, draft);
    assert.equal(cost.promotion, 0);
    assert.equal(cost.afterPromotion, cost.margin);
    assert.equal(cost.promotedBreakEven, 5.22);
  }
  assert.equal(createCostDraft({}, {...old, promotion:'7'}).promotion, '7');
  assert.equal(createCostDraft({}, {...old, promotion:''}).promotion, '');
});

test('预算缺失或无效时保留推广前试算，其他关键费用未填时不显示利润', () => {
  for (const promotion of ['', -1, 'abc', Infinity]) {
    const cost = quickCost(17, {...assumptions, promotion});
    assert.equal(cost.margin, 28.5);
    assert.equal(cost.afterPromotion, null);
    assert.equal(cost.promotedBreakEven, null);
  }
  for (const change of [{fx:0}, {fee:101}, {freight:''}, {fixed:''}]) {
    const cost = quickCost(17, {...assumptions, ...change});
    assert.equal(cost.afterPromotion, null);
    assert.equal(cost.promotedBreakEven, null);
  }
  const unpriced = quickCost(17, {...assumptions, retail:'', promotion:7});
  assert.equal(unpriced.afterPromotion, null);
  assert.equal(unpriced.promotedBreakEven, 6.39);
});

test('平台费率 100% 时无法保本，仍显示实际亏损', () => {
  const cost = quickCost(17, {...assumptions, fee:100, promotion:7});
  assert.equal(cost.breakEven, null);
  assert.equal(cost.promotedBreakEven, null);
  assert.equal(cost.afterPromotion, -38);
});
