const cents = value => Math.round(value * 100);
const positiveInteger = value => Number.isSafeInteger(value) && value > 0;

export function importPolicies(destination, entry) {
  return destination?.policies.filter(({trait}) => !trait || entry?.importTraits?.includes(trait)) ?? [];
}

export function screenSamples(samples, evidence, destination) {
  const eligible = [];
  const held = [];
  for (const product of samples) {
    const policy = importPolicies(destination, evidence[product.n]).find(rule => rule.demoHold);
    if (policy) held.push({product, policy});
    else eligible.push(product);
  }
  return {eligible, held};
}

export function rankSamples(samples, evidence, weights) {
  const weightUnits = weights.map(cents);
  return Array.from(samples, product => {
    const factors = evidence[product.n]?.factors;
    const weighted = factors?.length === weights.length
      ? factors.reduce((total, factor, i) => total + cents(factor) * weightUnits[i], 0)
      : null;
    return {product, weighted};
  }).sort((a, b) => (b.weighted ?? -1) - (a.weighted ?? -1) || a.product.n - b.product.n)
    .map(({product, weighted}) => ({
      product,
      score: weighted === null ? null : Math.round(weighted / 10000) / 100,
    }));
}

function officialLink(value, detail) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) return false;
    if (detail) return url.hostname === 'detail.1688.com' && /^\/offer\/\d+\.html$/.test(url.pathname);
    return url.hostname.endsWith('.1688.com') && url.hostname !== 'detail.1688.com';
  } catch {
    return false;
  }
}

export function hasVerifiedTiers(record) {
  if (record?.status !== 'verified' || !record.unit || !record.supplier ||
      !/^\d{4}-\d{2}-\d{2}$/.test(record.checkedAt) ||
      !officialLink(record.productUrl, true) || !officialLink(record.shopUrl, false) ||
      !Array.isArray(record.tiers) || record.tiers.length < 2) return false;
  return record.tiers.every((tier, i) => positiveInteger(tier.minQty) &&
    Number.isFinite(tier.price) && cents(tier.price) > 0 &&
    (i === 0 || record.tiers[i-1].minQty < tier.minQty));
}

export function calculateCost(record, quantity, fees = '') {
  if (!hasVerifiedTiers(record) || !positiveInteger(quantity)) return null;
  const tier = record.tiers.findLast(item => item.minQty <= quantity);
  if (!tier) return null;
  const result = costFromUnitPrice(tier.price, quantity, fees);
  return result && { ...result, tierStart: tier.minQty };
}

export function calculateSnapshotCost(record, quantity, fees = '') {
  if (record?.status !== 'lead' || !record.snapshotUnit || !record.skuId ||
      quantity !== record.referenceQuantity || !positiveInteger(record.minimum) ||
      quantity < record.minimum || !officialLink(record.productUrl, true)) return null;
  return costFromUnitPrice(record.listedPrice, quantity, fees);
}

export function costFromUnitPrice(unitPrice, quantity, fees = '') {
  if (!Number.isFinite(unitPrice) || cents(unitPrice) <= 0 || !positiveInteger(quantity)) return null;
  const subtotal = cents(unitPrice) * quantity;
  if (!Number.isSafeInteger(subtotal)) return null;
  const filledFees = String(fees).trim() !== '' && Number.isFinite(Number(fees)) && Number(fees) >= 0;
  return { unitPrice, subtotal: subtotal / 100, landed: filledFees ? (subtotal + cents(Number(fees))) / 100 : null };
}

export function quickQuote(offer, quantity) {
  if (!offer || !positiveInteger(quantity)) return {unitPrice:null, estimated:false};
  const matched = offer.priceAt(quantity);
  if (Number.isFinite(matched)) return {unitPrice:matched, estimated:false};
  const reference = costFromUnitPrice(offer.referencePrice, quantity);
  return {unitPrice:reference?.unitPrice ?? null, estimated:Boolean(reference)};
}

const costNumber = (value, min = 0, max = Infinity) => {
  if (value == null || String(value).trim() === '') return null;
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= min && amount <= max ? amount : null;
};

function fulfillmentCosts({fulfillment, freight}) {
  // 旧试算只有合计运费。切换到明细后，即使有待填项也不能再叠加或借用旧值。
  if (!fulfillment || typeof fulfillment !== 'object') {
    const amount = costNumber(freight);
    return {stocking:amount, selling:0, parts:[['freight', '头程履约', amount]]};
  }
  const inbound = costNumber(fulfillment.inbound);
  const receiving = costNumber(fulfillment.receiving);
  const storage = costNumber(fulfillment.storage);
  const dispatch = costNumber(fulfillment.dispatch);
  const delivery = costNumber(fulfillment.delivery);
  return {
    stocking:[inbound, receiving].includes(null) ? null : inbound + receiving,
    selling:[storage, dispatch, delivery].includes(null) ? null : storage + dispatch + delivery,
    parts:[
      ['inbound', '头程运输', inbound], ['receiving', '入库费', receiving],
      ['storage', '预计仓租', storage], ['dispatch', '出库操作', dispatch], ['delivery', '配送费', delivery],
    ],
  };
}

export function quickCost(unitPrice, assumptions) {
  const qty = Number(assumptions.qty);
  if (!costFromUnitPrice(unitPrice, qty)) return null;
  const fx = costNumber(assumptions.fx, 0.01);
  const retail = costNumber(assumptions.retail, 0.01);
  const fee = costNumber(assumptions.fee, 0, 100);
  const fulfillment = fulfillmentCosts(assumptions);
  const pack = costNumber(assumptions.pack);
  const tax = costNumber(assumptions.customs);
  const rebate = costNumber(assumptions.rebate);
  const loss = costNumber(assumptions.loss);
  const fixed = costNumber(assumptions.fixed);
  const revenue = retail !== null && fx !== null ? retail * fx : null;
  const platform = fee !== null && revenue !== null ? revenue * fee / 100 : null;
  const landed = [fulfillment.stocking, pack, tax, rebate].includes(null)
    ? null : unitPrice + pack + tax - rebate + fulfillment.stocking;
  const capital = landed !== null && fixed !== null ? landed * qty + fixed : null;
  const overhead = fixed !== null ? fixed / qty : null;
  const base = [landed, fulfillment.selling, loss, overhead].includes(null)
    ? null : landed + fulfillment.selling + loss + overhead;
  const margin = base !== null && platform !== null ? revenue - platform - base : null;
  const breakEven = base !== null && fx !== null && fee !== null && fee < 100
    ? Math.max(0, base) / (fx * (1 - fee / 100)) : null;
  // 推广预算按采购计价单位以人民币分摊。原来的推广余量、资金和费用构成保持推广前口径。
  const promotion = costNumber(assumptions.promotion ?? 0);
  const afterPromotion = margin !== null && promotion !== null ? margin - promotion : null;
  const floor = breakEven !== null && promotion !== null
    ? Math.max(0, base + promotion) / (fx * (1 - fee / 100)) : null;
  // 保本价向上取到当地货币的分，避免显示的售价仍导致亏损。
  const floorCents = floor === null ? null : floor * 100;
  const promotedBreakEven = floorCents === null ? null
    : Math.ceil(floorCents - 4 * Number.EPSILON * floorCents) / 100;
  const parts = [
    ['purchase', '采购', unitPrice], ['pack', '包装', pack], ['tax', '税费', tax],
    ['rebate', '退税抵扣', rebate ? -rebate : rebate], ...fulfillment.parts,
    ['platform', '平台费', platform], ['loss', '售后预留', loss], ['fixed', '固定支出分摊', overhead],
  ].map(([key, label, amount]) => ({key, label, amount}));
  return {unitPrice, landed, capital, revenue, margin, breakEven, promotion, afterPromotion, promotedBreakEven, parts};
}
