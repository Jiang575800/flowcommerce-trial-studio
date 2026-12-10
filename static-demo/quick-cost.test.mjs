import test from 'node:test';
import assert from 'node:assert/strict';
import {quickCost} from './logic.mjs';

const assumptions = {
  qty:100, retail:24.99, fx:7.1, freight:14, pack:2,
  customs:0, rebate:0, fee:15, loss:4, fixed:0,
};
const round = value => Number(value.toFixed(2));

test('成本拆解与原试算一致，并显示首批资金及保本售价', () => {
  const result = quickCost(13.5, assumptions);
  assert.equal(result.landed, 29.5);
  assert.equal(result.capital, 2950);
  assert.equal(round(result.margin), 117.31);
  assert.equal(round(result.breakEven), 5.55);
  assert.equal(round(result.parts.reduce((sum, part) => sum + part.amount, result.margin)), round(result.revenue));
});

test('未填售价仍能看备货成本，报价不适用时停止计算', () => {
  const empty = quickCost(13.5, {...assumptions, retail:''});
  assert.equal(empty.capital, 2950);
  assert.equal(empty.margin, null);
  assert.equal(empty.parts.find(part => part.key === 'platform').amount, null);
  assert.equal(quickCost(null, assumptions), null);
  assert.equal(quickCost(13.5, {...assumptions, qty:0}), null);
});

test('亏损、退税抵扣和首批固定支出单独计入', () => {
  const result = quickCost(13.5, {...assumptions, retail:1, customs:1, rebate:5, fixed:300});
  assert.ok(Math.abs(result.margin - (-26.465)) < 1e-10);
  assert.equal(result.parts.find(part => part.key === 'rebate').amount, -5);
  assert.equal(result.parts.find(part => part.key === 'fixed').amount, 3);
  assert.equal(quickCost(13.5, {...assumptions, fee:100}).breakEven, null);
});
