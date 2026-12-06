export const factors = ['demand', 'competition', 'margin', 'supply', 'content'];
export const schemes = {
  platform: {label: '平台推荐', weights: [30, 20, 20, 20, 10]},
  demand: {label: '需求优先', focus: 'demand', weights: [40, 15, 20, 15, 10]},
  profit: {label: '利润优先', focus: 'margin', weights: [30, 10, 30, 20, 10]},
  supply: {label: '供货优先', focus: 'supply', weights: [20, 10, 20, 40, 10]},
  content: {label: '内容优先', focus: 'content', weights: [20, 10, 20, 10, 40]},
};

export function checkPreferences(value) {
  if (!value || typeof value.budget !== 'string' || !Array.isArray(value.weights) ||
      value.weights.length !== factors.length ||
      !(value.scheme === 'custom' || Object.hasOwn(schemes, value.scheme))) return null;
  const budget = value.budget.trim();
  if (budget !== '' && (!/^\d+(\.\d{1,2})?$/.test(budget) ||
      !Number.isSafeInteger(Math.round(Number(budget) * 100)))) return null;
  if (value.weights.some(weight => !Number.isFinite(weight) || weight < 0 || weight > 100)) return null;
  const cents = value.weights.map(weight => Math.round(weight * 100));
  if (cents.reduce((sum, weight) => sum + weight, 0) !== 10000) return null;
  return {budget, scheme: value.scheme, weights: cents.map(weight => weight / 100)};
}

export function preferenceFocus(preference) {
  const focus = schemes[preference.scheme]?.focus;
  if (focus) return focus;
  const gains = preference.weights.map((weight, i) => weight - schemes.platform.weights[i]);
  return factors[gains.indexOf(Math.max(...gains))];
}

export function scenarioOverrides(preference, preset) {
  if (!preset || preference.scheme === 'platform') return undefined;
  const editable = preset.editableFactors;
  const wanted = editable.map(factor => Math.round(preference.weights[factors.indexOf(factor)] * 100));
  const sum = wanted.reduce((total, weight) => total + weight, 0);
  if (sum === 0) return undefined;
  const available = editable.reduce((total, factor) => total + Math.round(preset.weights[factor] * 100), 0);
  const shares = wanted.map(weight => weight * available / sum);
  const points = shares.map(Math.floor);
  const order = points.map((point, i) => ({i, remainder: shares[i] - point}))
    .sort((a, b) => b.remainder - a.remainder || a.i - b.i);
  const leftover = available - points.reduce((total, point) => total + point, 0);
  for (const {i} of order.slice(0, leftover)) points[i]++;
  return Object.fromEntries(editable.map((factor, i) => [factor, points[i] / 100]));
}
