import {check, checkMoney, hasText, missing, money, positiveInteger, range, record} from './shared.mjs';

const quoteEvidence = ['src-quote'];
const feeEvidence = ['src-fees'];
const fx = {fromCurrency: 'SGD', toCurrency: 'CNY', rate: '5', date: '2026-12-02', evidenceIds: ['src-fx']};
const expiry = '2026-12-31T23:59:59+08:00';

function inCny(value) {
  if (value.currency === 'CNY') return value.amountMinor;
  if (value.currency === fx.fromCurrency) return money(value.amountMinor * Number(fx.rate)).amountMinor;
  return null;
}

export function budgetStatus(budget, complete, known) {
  if (!budget) return 'not_set';
  const amount = inCny(budget);
  if (amount === null) return 'needs_evidence';
  if (known && amount < known.low.amountMinor) return 'exceeded';
  return complete && amount >= complete.high.amountMinor ? 'covered' : 'needs_evidence';
}

function quoteFor(product, quantity, asOf) {
  const {cost, productId} = product;
  if (!cost) return null;
  const moq = cost.tiers[0][0];
  const index = cost.tiers.findLastIndex(([start]) => quantity >= start);
  const tier = cost.tiers[index];
  const tierMaxQuantity = cost.tiers[index + 1]?.[0] - 1 || null;
  return {
    quoteId: 'quote-' + productId,
    supplier: cost.supplier,
    status: Date.parse(asOf) > Date.parse(expiry) ? 'expired' : tier ? 'applicable' : 'below_moq',
    moq, moqShortfall: Math.max(0, moq - quantity),
    unitPrice: tier ? money(tier[1]) : null,
    tierMinQuantity: tier?.[0] ?? null, tierMaxQuantity: tier ? tierMaxQuantity : null,
    validUntil: expiry, evidenceIds: quoteEvidence,
  };
}

function feeRows(product, purchase, revenue) {
  const {cost, productId} = product;
  const charge = (id, kind, amount, basis, timing, basisDefinition, extra = {}) => ({
    feeId: productId + ':' + id, kind, timing, basis, basisDefinition,
    amount: amount === null ? null : range(amount), payer: 'seller', evidenceIds: feeEvidence, ...extra,
  });
  const prepare = (id, kind, amount, basis, definition, extra) =>
    charge(id, kind, amount, basis, 'at_stocking', definition, extra);
  const order = (id, kind, amount, basis, definition) =>
    charge(id, kind, amount, basis, 'at_order', definition);
  return [
    prepare('purchase', 'procurement', purchase, 'unit', '每件供应商阶梯货款', {evidenceIds: quoteEvidence}),
    prepare('packaging', 'packaging', 400, 'unit', '每件包装'),
    prepare('domestic', 'domestic_freight', cost.domestic, 'batch', '该商品本批国内提货'),
    prepare('linehaul', 'linehaul', cost.linehaul, 'batch', '该商品本批海运'),
    prepare('customs', 'customs_tax', cost.customs, 'batch', '该商品本批税清演示金额'),
    prepare('receiving', 'warehouse_receiving', 20, 'unit', '海外仓按入库件数计费'),
    prepare('insurance', 'other', 10000, 'batch', '演示拼运保单，同批多款共用一张', {feeId: 'shipment-insurance'}),
    prepare('insurance-copy', 'other', 10000, 'batch', '账单中的同一笔保单列项', {includedInFeeId: 'shipment-insurance'}),
    order('storage', 'warehouse_storage', 0, 'unit_day', '演示含免费仓期；按 7 天归集'),
    order('handling', 'warehouse_handling', 80, 'order', '海外仓每单拣货打包'),
    order('last-mile', 'last_mile', 40, 'order', '每单尾程服务费'),
    order('postage', 'platform_shipping', Object.hasOwn(cost, 'platformShipping') ? cost.platformShipping : 500, 'order', '平台承担面单业务，按每笔订单扣费'),
    order('commission', 'commission', revenue === null ? null : Math.round(revenue * 0.15), 'revenue_share', '按订单商品销售额的 15% 计，邮费与税额不计入基数'),
  ];
}

function subtotal(fees, multiplier, seen = new Set(), deduplicated = new Set()) {
  let low = 0;
  let high = 0;
  let complete = true;
  for (const fee of fees) {
    if (fee.includedInFeeId || seen.has(fee.feeId)) {
      deduplicated.add(fee.includedInFeeId || fee.feeId);
      continue;
    }
    if (!fee.amount) {
      complete = false;
      continue;
    }
    seen.add(fee.feeId);
    const scale = multiplier(fee.basis);
    low += fee.amount.low.amountMinor * scale;
    high += fee.amount.high.amountMinor * scale;
  }
  return {known: seen.size ? range(Math.round(low), Math.round(high)) : null, complete};
}

export function calculateItem(product, input, asOf) {
  const {productId} = product;
  const {quantity, unitsPerOrder = 1, quoteId, retailPrice} = input;
  const quote = quoteFor(product, quantity, asOf);
  const quotes = quote ? [quote] : [];
  const selected = quote && (quoteId === undefined || quote.quoteId === quoteId) ? quote : null;
  const problems = [];
  const note = (field, code, reason) => problems.push(missing(field, code, reason, {productId}));
  if (!selected) note('quotes', 'MISSING_QUOTE', '当前商品或指定报价缺少可核的供应商价档。');
  else if (selected.status === 'expired') note('quotes', 'EXPIRED_QUOTE', '数据冻结日已超过报价有效期。');
  const purchase = selected?.status === 'applicable' ? selected.unitPrice.amountMinor : null;
  const price = product.cost ? inCny(retailPrice ?? money(product.cost.retailSgd, 'SGD')) : null;
  const revenue = price === null ? null : Math.round(price * unitsPerOrder);
  if (price === null && product.cost) note('retailPrice', 'MISSING_FX', '零售价币种暂无对应换算依据。');
  const fees = product.cost ? feeRows(product, purchase, revenue) : [];
  const stocking = fees.filter(({timing}) => timing === 'at_stocking');
  const order = fees.filter(({timing}) => timing === 'at_order');
  const stockingScale = (basis) => basis === 'unit' ? quantity : 1;
  const orderScale = (basis) => ({unit: unitsPerOrder, unit_day: unitsPerOrder * 7, batch: unitsPerOrder / quantity}[basis] ?? 1);
  const prep = subtotal(stocking, stockingScale);
  const selling = subtotal(order, orderScale);
  const stockingCash = stocking.length && prep.complete ? prep.known : null;
  const knownFeesSubtotal = fees.length ? subtotal(fees, orderScale).known : null;
  for (const fee of order.filter(({amount}) => amount === null)) note('fees.' + fee.feeId, 'MISSING_FEE', '缺少该项费用或计费基数。');
  const contributionPerOrder = revenue !== null && stockingCash && selling.complete
    ? range(
      revenue - Math.round(stockingCash.high.amountMinor * unitsPerOrder / quantity) - selling.known.high.amountMinor,
      revenue - Math.round(stockingCash.low.amountMinor * unitsPerOrder / quantity) - selling.known.low.amountMinor,
    ) : null;
  const contributionPerUnit = contributionPerOrder
    ? range(Math.round(contributionPerOrder.low.amountMinor / unitsPerOrder), Math.round(contributionPerOrder.high.amountMinor / unitsPerOrder)) : null;
  const taxAdjustments = productId === 'FC-SG-TEE-001' ? [{
    label: '模拟出口后到账优惠', timing: 'after_order', status: 'conditional',
    amount: money(50000), affectsStockingCash: false, evidenceIds: feeEvidence,
  }] : [];
  return {
    result: {
      productId, title: product.title, quantity, unitsPerOrder,
      status: selected?.status === 'below_moq' ? 'not_feasible' : contributionPerOrder ? 'calculated' : 'needs_evidence',
      quotes, selectedQuoteId: selected?.quoteId,
      purchaseTotal: purchase === null ? null : money(purchase * quantity),
      stockingCash, contributionPerOrder, contributionPerUnit, knownFeesSubtotal,
      fees, taxAdjustments, fx: product.cost ? fx : undefined, missing: problems,
    },
    stocking, stockingScale,
  };
}

export function estimateCosts(input, dataset, loadProduct) {
  const {items, budget} = input;
  check(Array.isArray(items) && items.length >= 1 && items.length <= 100, '请提供 1 至 100 项核价商品。');
  if (budget !== undefined) checkMoney(budget, '联合预算');
  const productIds = new Set();
  for (const item of items) {
    check(record(item) && hasText(item.productId) && positiveInteger(item.quantity), '核价商品须含商品 ID，采购量须为正整数。');
    check(!productIds.has(item.productId), '同一个商品本次只能提交一次。');
    productIds.add(item.productId);
    check(item.unitsPerOrder === undefined || (Number.isFinite(item.unitsPerOrder) && item.unitsPerOrder > 0), '每单件数须为正数。');
    check(item.quoteId === undefined || hasText(item.quoteId), '报价 ID 须为非空字符串。');
    if (item.retailPrice !== undefined) checkMoney(item.retailPrice, '零售价');
  }
  const calculated = items.map((item) => calculateItem(loadProduct(item.productId), item, dataset.asOf));
  const seen = new Set();
  const deduplicated = new Set();
  let low = 0;
  let high = 0;
  for (const {stocking, stockingScale} of calculated) {
    const {known} = subtotal(stocking, stockingScale, seen, deduplicated);
    low += known?.low.amountMinor ?? 0;
    high += known?.high.amountMinor ?? 0;
  }
  const results = calculated.map(({result}) => result);
  const known = seen.size ? range(low, high) : null;
  const complete = results.every(({stockingCash}) => stockingCash) ? known : null;
  const status = budgetStatus(budget, complete, known);
  const problems = results.flatMap((result) => result.missing);
  if (budget && inCny(budget) === null) problems.push(missing('budget', 'MISSING_FX', '联合预算暂无币种换算依据。'));
  return {
    items: results,
    combined: {budget: budget ?? null, budgetStatus: status, stockingCash: complete, knownStockingSubtotal: known, deduplicatedFees: [...deduplicated]},
    missing: problems,
    dataStatus: problems.length || results.some((result) => result.status !== 'calculated') ? 'partial' : 'complete',
  };
}
