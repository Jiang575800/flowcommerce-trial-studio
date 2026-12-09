import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateCost, hasVerifiedTiers } from './logic.mjs';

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

test('指定 SKU 的挂牌参考价仅用于已查采购量的估算', async () => {
  const { calculateSnapshotCost } = await import('./logic.mjs');
  const snapshot = { ...listing, status:'lead', skuId:'765', listedPrice:19.4,
    referenceQuantity:100, minimum:2, snapshotUnit:'包（100 张）' };
  assert.deepEqual(calculateSnapshotCost(snapshot,100,''),{unitPrice:19.4,subtotal:1940,landed:null});
  assert.equal(calculateSnapshotCost(snapshot,160,''),null);
  assert.equal(calculateSnapshotCost({...snapshot,snapshotUnit:null},100,''),null);
});
