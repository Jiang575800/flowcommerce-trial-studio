const blank = value => value == null || (typeof value === 'string' && !value.trim());
function amount(value) {
  if (blank(value) || !['number','string'].includes(typeof value)) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function quantity(value) {
  const n = amount(value);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

export function shipment(p, quantityInput) {
  const qty = quantity(quantityInput);
  if (p.method === 'air') return {inbound:amount(p.air), airQty:qty, seaQty:0};
  if (p.method === 'sea') return {inbound:amount(p.sea), airQty:0, seaQty:qty};
  const airQty = quantity(p.airQty);
  if (p.method !== 'split' || qty === null || airQty === null || airQty >= qty) {
    return {inbound:null, airQty:null, seaQty:null};
  }
  const seaQty = qty - airQty, air = amount(p.air), sea = amount(p.sea);
  const inbound = air === null || sea === null ? null : (air * airQty + sea * seaQty) / qty;
  return {inbound, airQty, seaQty};
}

function manualWarehouse(p, onHand) {
  const monthly = amount(p.monthly), volume = amount(p.volume);
  const perDay = p.basis === 'piece' ? amount(p.daily)
    : p.basis === 'volume' && monthly !== null && volume > 0 ? monthly * volume / 30 : null;
  const days = amount(p.days), freeDays = blank(p.freeDays) ? 0 : amount(p.freeDays);
  const storage = [perDay, days, freeDays].includes(null) ? null : perDay * Math.max(0, days - freeDays);
  const monthlyRent = onHand === null || perDay === null ? null : onHand * perDay * 30;
  return {receiving:amount(p.receiving), dispatch:amount(p.dispatch), storage, perDay, monthlyRent};
}

// SHIPOLA 洛杉矶仓公开参考价 https://shipola.net/quote 。单位为美元/箱、美元/单、美元/立方米/天。
export const shipolaRates = Object.freeze({
  receiving:3, lb1:0.90, lb2:1, lb3:1.20, lb5:1.35, d91:1, d151:1.5, d181:2, d241:4,
});
const rentBands = [[90,150,'d91'], [150,180,'d151'], [180,240,'d181'], [240,Infinity,'d241']];

function shipolaWarehouse(p, onHand, units, airQty, seaQty) {
  // 只给缺键补参考价。用户主动清空时，该档费用待核。
  const rates = {...shipolaRates, ...p.rates};
  const fx = amount(p.usdFx), volume = amount(p.volume), age = amount(p.age);
  function rent(start, days) {
    if (start === null || days === null) return null;
    // 仅累计本期覆盖的天数，旧货已过的档位不再参与估算。
    let usd = 0;
    for (const [from, until, key] of rentBands) {
      const billed = Math.min(start + days, until) - Math.max(start, from);
      if (billed <= 0) continue;
      const rate = amount(rates[key]);
      if (rate === null) return null;
      usd += billed * rate;
    }
    if (usd === 0) return 0;
    return fx > 0 && volume > 0 ? usd * volume * fx : null;
  }
  const storage = rent(0, amount(p.days)), perDay = rent(age, 1);
  const nextMonth = rent(age, 30);
  const monthlyRent = onHand === 0 ? 0 : onHand === null || nextMonth === null ? null : onHand * nextMonth;

  // 两票各自按散箱向上取整。按实际装入件数校验最重箱，不足一箱时只计该票件数。
  const carton = quantity(p.carton), weight = amount(p.weight);
  let receiving = null;
  const perCarton = amount(rates.receiving);
  if (perCarton !== null && fx > 0 && weight > 0 && carton && units && airQty !== null && seaQty !== null &&
      Math.min(carton, Math.max(airQty, seaQty)) * weight <= 100) {
    const boxes = Math.ceil(airQty / carton) + Math.ceil(seaQty / carton);
    receiving = boxes * perCarton * fx / units;
  }
  // 一单一件采用单发操作费。超出报价范围时不借用最高档或续件价。
  let dispatch = null;
  if (fx > 0 && weight > 0 && weight <= 5) {
    const usd = amount(weight <= 1 ? rates.lb1 : weight <= 2 ? rates.lb2 : weight <= 3 ? rates.lb3 : rates.lb5);
    if (usd !== null) dispatch = usd * fx;
  }
  return {receiving, dispatch, storage, perDay, monthlyRent};
}

// 截至最后一批到仓前的最大缺口。按日期先扣需求再入库，迟到的货不能消除已发生的缺口。
function peakShortage(row, rate, airQty, seaQty) {
  if (!row?.balance?.known || rate === null || !Array.isArray(row.arrivals) ||
      airQty === null || seaQty === null || (!airQty && !seaQty)) return null;
  const available = amount(row.balance.available), backlog = amount(row.balance.backlog);
  const airDays = airQty ? amount(row.plan.airDays) : 0;
  const seaDays = seaQty ? amount(row.plan.seaDays) : 0;
  if ([available, backlog, airDays, seaDays].includes(null)) return null;
  const horizon = Math.max(airDays, seaDays);
  const receipts = [...row.arrivals];
  if (airQty) receipts.push({days:airDays, qty:airQty});
  if (seaQty) receipts.push({days:seaDays, qty:seaQty});
  let stock = available - backlog, gap = 0;
  for (const receipt of receipts.sort((a,b) => a.days - b.days)) {
    const days = amount(receipt.days);
    if (days === null) return null;
    if (days > horizon) break;
    // 有原始销量时沿用仓储页的计算次序，避免日均销量的小数误差多算一件。
    const demand = row.params?.window > 0 && Number.isFinite(row.params.units)
      ? row.params.units * days / row.params.window : rate * days;
    gap = Math.max(gap, Math.ceil(demand) - stock);
    if (days === horizon) break;
    const received = amount(receipt.qty);
    if (received === null) return null;
    stock += received;
  }
  return gap;
}

// 费用按单件人民币核算。头程取空运、海运或混发报价，尾程 delivery 已由调用方换算。
// 现有在库量的未来 30 天仓租只作压力提示，不分摊进新批次成本。
export function estimateLogistics(p, qty, row = null) {
  const units = quantity(qty);
  const {inbound, airQty, seaQty} = shipment(p, units);
  const onHand = row?.balance?.known && row.type !== 'local' ? amount(row.balance.onHand) : null;
  const {receiving, dispatch, storage, perDay, monthlyRent} = p.basis === 'shipola'
    ? shipolaWarehouse(p, onHand, units, airQty, seaQty) : manualWarehouse(p, onHand);
  const fulfillment = {inbound, receiving, storage, dispatch, delivery:amount(p.delivery)};
  const fees = Object.values(fulfillment);
  const total = fees.includes(null) ? null : fees.reduce((sum, fee) => sum + fee, 0);
  const rate = amount(row?.plan?.rate), cover = amount(row?.plan?.cover);
  const extraDays = units !== null && rate > 0 ? units / rate : null;
  const shortage = peakShortage(row, rate, airQty, seaQty);
  return {fulfillment, airQty, seaQty, perDay, monthlyRent, rate, cover, extraDays, shortage, total};
}
