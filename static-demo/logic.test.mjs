import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { runInNewContext } from 'node:vm';
import { calculateCost, calculateSnapshotCost, hasVerifiedTiers, importPolicies, rankSamples, screenSamples } from './logic.mjs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const evidence = JSON.parse(read('./evidence.json'));
const {FCproducts: samples} = runInNewContext(read('../studio/catalog.js') + '\nwindow', {window: {}});
const {items: scoreRows} = JSON.parse(read('../data/selection-recommendation-scores.json'));
const referenceScores = new Map(scoreRows.map(row => [row.asin, Object.values(row.scores)]));

test('目录中的每一款都有选品理由、核对事项和可追溯的数据口径', () => {
  assert.equal(Object.keys(evidence.products).length, samples.length);
  const database = new DatabaseSync(new URL('../data/us-market-complete-36285.sqlite', import.meta.url), {readOnly:true});
  try {
    const lookup = database.prepare('SELECT price_cents, stars, reviews, purchase_signal FROM market_products WHERE asin = ?');
    function checkSnapshot(fact, asin) {
      const row = lookup.get(asin);
      assert.ok(row, asin);
      assert.equal(fact.asin, asin);
      assert.equal(fact.source, 'https://www.amazon.com/dp/' + asin);
      assert.deepEqual([fact.priceUsd, fact.stars, fact.reviews, fact.purchaseSignal],
        [row.price_cents / 100, row.stars, row.reviews, row.purchase_signal]);
    }
    for (const product of samples) {
      const entry = evidence.products[product.n];
      assert.ok(entry?.sourceSpec && entry.reason && entry.risk, product.sku);
      if (!product.original) {
        assert.equal(entry.relation, 'catalog_only');
        assert.equal(entry.factors, null);
        assert.equal(entry.asin, undefined);
        continue;
      }
      const comparison = product.asin !== product.original;
      assert.equal(entry.relation, comparison ? 'comparison' : 'same');
      assert.deepEqual(entry.factors, referenceScores.get(product.asin));
      checkSnapshot(entry, product.asin);
      if (comparison) checkSnapshot(entry.sampleHistory, product.original);
    }
  } finally {
    database.close();
  }
});

test('原始资料为每款样品保留至少两条可追溯的买家反馈和两条知乎资料', () => {
  assert.ok(evidence.exportSupport?.length > 0);

  function verifySources(items) {
    for (const { text, sourceLabel, url } of items ?? []) {
      assert.ok(text?.trim());
      assert.ok(sourceLabel?.trim());
      const source = new URL(url);
      assert.equal(source.protocol, 'https:');
      assert.equal(source.username + source.password, '');
    }
  }

  for (const product of samples) {
    const entry = evidence.products[product.n];
    assert.ok(entry.buyerFeedback?.length >= 2, `${product.sku} 的买家反馈少于两条`);
    assert.ok(entry.zhihu?.length >= 2, `${product.sku} 的知乎建议少于两条`);
    verifySources(entry.buyerFeedback);
    verifySources(entry.zhihu);
    for (const item of entry.zhihu ?? []) {
      assert.match(new URL(item.url).hostname, /(?:^|\.)zhihu\.com$/);
    }
  }
  verifySources(evidence.exportSupport);
  for (const policy of evidence.exportSupport) assert.ok(policy.conditions?.trim());
});

test('每条反馈绑定独立的改法、验样步骤和检索条件，知乎出处可以留空', () => {
  const plans = new Map();
  for (const [n, product] of Object.entries(evidence.products)) {
    for (const [i,{improvement:plan}] of product.buyerFeedback.entries()) {
      const id = 'fc-' + n.padStart(2, '0') + '-' + (i+1);
      assert.equal(plan.id, id);
      assert.ok(plan.query?.trim(), id);
      for (const terms of [plan.subject,plan.focus]) {
        assert.ok(terms.length && terms.every(word=>word.trim()), id);
      }
      if (plan.reference) {
        const url = new URL(plan.reference.url);
        assert.equal(url.protocol, 'https:');
        assert.equal(url.username + url.password + url.search, '');
        assert.match(url.hostname, /^(?:www\.|zhuanlan\.)?zhihu\.com$/);
        for (const copy of [plan.reference,plan.reference.en]) {
          assert.ok(copy.text.trim() && copy.sourceLabel.trim(), id);
        }
      }
      plans.set(id,plan);
    }
  }
  assert.equal(plans.size,57);
  assert.equal(plans.get('fc-09-2').reference,undefined);
  assert.equal(plans.get('fc-19-1').reference,undefined);
  assert.match(plans.get('fc-26-1').action,/提手.*织带/);
  assert.match(plans.get('fc-26-1').reference.text,/提手.*缝线/);
  assert.match(plans.get('fc-26-2').check,/顶袋.*书本/);
  assert.equal(plans.get('fc-26-2').reference.relatedCase,true);
  assert.match(plans.get('fc-25-2').issue,/堵料/);
  assert.match(plans.get('fc-25-3').action,/排线/);
});

test('快捷方案和单因素自定义权重都可重排，缺分样品仍可查看', () => {
  const rank = weights => rankSamples(samples, evidence.products, weights);
  const initial = rank([30, 20, 25, 15, 10]);
  const supplyFirst = rank([20, 10, 20, 40, 10]);
  const contentOnly = rank([0, 0, 0, 0, 100]);
  assert.equal(initial[0].product.n, 13);
  assert.equal(initial[0].score.toFixed(2), '95.51');
  assert.deepEqual(supplyFirst.slice(0, 5).map(item => item.product.n), [13, 21, 8, 16, 1]);
  assert.equal(contentOnly[0].product.n, 18);
  assert.equal(contentOnly[0].score, 99);
  assert.equal(initial.length, 26);
  assert.equal(initial.at(-1).product.n, 26);
  assert.equal(initial.at(-1).score, null);
});

test('名次按未舍入分数排序，同分按样品编号排序', () => {
  const products = [{n: 3}, {n: 2}, {n: 1}];
  const scores = {1:{factors:[94, 93]}, 2:{factors:[94, 93]}, 3:{factors:[94, 93.01]}};
  const result = rankSamples(products, scores, [99.99, 0.01]);
  assert.deepEqual(result.map(item => item.product.n), [3, 1, 2]);
  assert.deepEqual(result.map(item => item.score.toFixed(2)), ['94.00', '94.00', '94.00']);
});

test('销售市场先按模拟规则暂缓相关样品，再给其余样品排序', () => {
  const heldByMarket = {US:[1, 23, 24], GB:[22, 24], SG:[7]};
  for (const [market, expected] of Object.entries(heldByMarket)) {
    const destination = evidence.destinationMarkets[market];
    const {eligible, held} = screenSamples(samples, evidence.products, destination);
    assert.deepEqual(held.map(({product}) => product.n), expected);
    assert.ok(held.every(({policy}) => policy.demoHold && policy.sourceLabel));
    const ranked = rankSamples(eligible, evidence.products, [30, 20, 25, 15, 10]);
    assert.equal(ranked.length, samples.length - expected.length);
    assert.ok(ranked.every(({product}) => !expected.includes(product.n)));
  }
  assert.equal(screenSamples(samples, evidence.products, undefined).eligible.length, 26);
});

test('进口政策按市场及商品特征匹配，通用报关政策覆盖全部样品', () => {
  const {US, GB, SG} = evidence.destinationMarkets;
  const products = evidence.products;
  const radio = products[22];
  const handTool = products[16];
  for (const destination of [US, GB, SG]) {
    assert.equal(importPolicies(destination, handTool).length, 1);
    assert.equal(importPolicies(destination, radio).length, 2);
    assert.ok(destination.policies.every(({url}) => new URL(url).protocol === 'https:'));
  }
  assert.equal(importPolicies(SG, products[7]).filter(({demoHold}) => demoHold).length, 1);
  assert.ok(importPolicies(SG, radio).every(({demoHold}) => !demoHold));
});

const listing = {
  status: 'verified', supplier: '测试供应商', unit: '套', checkedAt: '2026-12-09',
  productUrl: 'https://detail.1688.com/offer/123.html', shopUrl: 'https://test.1688.com/',
  tiers: [{ minQty: 20, price: 8.8 }, { minQty: 100, price: 7.4 }, { minQty: 500, price: 6.9 }]
};
test('同一规格的最高适用阶梯和参考到货成本按分计算', () => {
  assert.deepEqual(calculateCost(listing, 100, ''), {
    unitPrice: 7.4, subtotal: 740, landed: null, tierStart: 100
  });
  assert.deepEqual(calculateCost(listing, 160, '48.29'), {
    unitPrice: 7.4, subtotal: 1184, landed: 1232.29, tierStart: 100
  });
});
test('低于起订量、缺少店铺或只核到一个挂牌价时留空', () => {
  assert.equal(calculateCost(listing, 19, ''), null);
  assert.equal(calculateCost({...listing, shopUrl: ''}, 100, ''), null);
  assert.equal(calculateCost({...listing, tiers: listing.tiers.slice(0,1)}, 100, ''), null);
  assert.equal(calculateCost({...listing, status:'lead'}, 100, ''), null);
});
test('拒绝异常价格、重复起订数量、非官方链接及非法采购量', () => {
  assert.equal(hasVerifiedTiers({...listing, tiers:[{minQty:1,price:5},{minQty:1,price:4}]}), false);
  assert.equal(hasVerifiedTiers({...listing, tiers:[{minQty:1,price:5},{minQty:2,price:-1}]}), false);
  assert.equal(hasVerifiedTiers({...listing, shopUrl:'https://1688.com.invalid/'}), false);
  assert.equal(calculateCost(listing, 100.5, ''), null);
});

test('指定 SKU 的挂牌参考价仅用于已查采购量的估算', () => {
  const snapshot = { ...listing, status:'lead', skuId:'765', listedPrice:19.4,
    referenceQuantity:100, minimum:2, snapshotUnit:'包（100 张）' };
  assert.deepEqual(calculateSnapshotCost(snapshot,100,''),{unitPrice:19.4,subtotal:1940,landed:null});
  assert.equal(calculateSnapshotCost(snapshot,160,''),null);
  assert.equal(calculateSnapshotCost({...snapshot,snapshotUnit:null},100,''),null);
});
