export class RequestError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function check(condition, message) {
  if (!condition) throw new RequestError(400, 'INVALID_INPUT', message);
}

export const record = (value) => value != null && typeof value === 'object' && !Array.isArray(value);
export const hasText = (value) => typeof value === 'string' && value.trim().length > 0;
export const positiveInteger = (value) => Number.isSafeInteger(value) && value > 0;
export const unique = (values) => [...new Set(values)];

export function checkMoney(value, label) {
  check(record(value) && Object.keys(value).length === 2 &&
    Number.isSafeInteger(value.amountMinor) && value.amountMinor >= 0 &&
    typeof value.currency === 'string' && /^[A-Z]{3}$/.test(value.currency), label + '须含非负最小单位整数与三位币种。');
}

export function money(amountMinor, currency = 'CNY') {
  check(Number.isSafeInteger(amountMinor), '金额超出演示计算范围，请减少数量或单价。');
  return {amountMinor, currency};
}

export const range = (low, high = low) => ({low: money(low), high: money(high)});
export const missing = (field, code, reason, context = {}) => ({field, code, reason, ...context});
export const publicProduct = ({productId, title, categoryId, imageUrl}) => ({productId, title, categoryId, imageUrl});

// 子记录在整个回包中共用来源 ID，只回传实际引用的来源。
export function evidenceFor(dataset, result) {
  const referenced = new Set();
  function visit(value) {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value.evidenceIds)) {
      for (const id of value.evidenceIds) referenced.add(id);
    }
    for (const child of Object.values(value)) visit(child);
  }
  visit(result);
  return dataset.sources.filter(({id}) => referenced.has(id));
}
