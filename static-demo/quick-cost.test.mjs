import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {calculateCost, calculateSnapshotCost, costFromUnitPrice, hasVerifiedTiers, quickCost, quickQuote} from './logic.mjs';
import {costUnit, createCostDraft} from './quick-cost.mjs';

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

test('数量变化时可借用已知查询单价，同时保留报价适用范围', () => {
  const offer = {priceAt:qty => qty === 100 ? 20.5 : null, referencePrice:20.5};
  assert.deepEqual(quickQuote(offer, 100), {unitPrice:20.5, estimated:false});
  const reference = quickQuote(offer, 77);
  assert.deepEqual(reference, {unitPrice:20.5, estimated:true});
  const result = quickCost(reference.unitPrice, {...assumptions, qty:77, freight:1.51, retail:22.21});
  assert.equal(round(result.capital), 1848.77);
  assert.equal(round(result.margin), 106.03);
  assert.equal(quickQuote(offer, 0).unitPrice, null);
  assert.equal(quickQuote({priceAt:() => null}, 77).unitPrice, null);
});


test('未填采购草稿可先试算，已存的空值和零值保持原样', () => {
  const project = Object.freeze({retail:'', freight:0, quotes:[]});
  const defaults = {...assumptions, manualPrice:18, manualUnit:'件'};
  const fresh = createCostDraft(project, null, defaults);
  assert.equal(fresh.retail, assumptions.retail);
  assert.equal(fresh.freight, 0);
  assert.equal(fresh.manualPrice, 18);
  const result = quickCost(fresh.manualPrice,fresh);
  assert.ok(Number.isFinite(result.breakEven) && Number.isFinite(result.margin));
  const restored = createCostDraft(project, {manualUnit:'包',manualPrice:'',qty:30,retail:'',fee:0,rebate:''}, defaults);
  assert.deepEqual([restored.manualUnit,restored.manualPrice,restored.qty,restored.retail,restored.fee,restored.rebate],
    ['包','',30,'',0,'']);
  assert.deepEqual(project, {retail:'',freight:0,quotes:[]});
});

test('未核计价单位的 1688 SKU 挂牌价可切换试算，仍标为参考价', async () => {
  const source = await readFile(new URL('./app.mjs', import.meta.url), 'utf8');
  const start = source.indexOf('function staticOffers(');
  assert.ok(start >= 0);
  const staticOffers = runInNewContext(source.slice(start, source.indexOf('\nfunction nativeOffers(', start)) + '\nstaticOffers', {
    calculateCost, calculateSnapshotCost, costFromUnitPrice, hasVerifiedTiers, costUnit,
    evidenceCopy:record => record, text:chinese => chinese, link:() => '', number:String, money:{format:String},
  });
  const origin = {
    status:'lead', productUrl:'https://detail.1688.com/offer/1088032089772.html',
    skuId:'12345', officialSku:'8×10 英寸相框', minimum:1,
  };
  const [first, second, pending] = staticOffers([
    {...origin, supplier:'甲', listedPrice:9},
    {...origin, supplier:'乙', listedPrice:46, unit:'套', skuId:'67890'},
    {...origin, supplier:'丙'},
  ]);
  assert.equal(first.selectable, true);
  assert.equal(second.selectable, true);
  assert.equal(pending.selectable, false);
  assert.equal(first.unit, '采购单位');
  assert.equal(second.unit, '套');
  assert.match(first.estimateNote, /计价单位待核/);
  assert.equal(first.priceAt(100), null);
  assert.ok(first.exactQuantity == null);
  assert.deepEqual(quickQuote(first, 100), {unitPrice:9, estimated:true});
  assert.deepEqual(quickQuote(second, 100), {unitPrice:46, estimated:true});
  assert.equal(quickCost(quickQuote(second, 100).unitPrice, assumptions).capital - quickCost(quickQuote(first, 100).unitPrice, assumptions).capital, 3700);
});
