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
