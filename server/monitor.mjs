import {createMonitorData} from '../frontend/monitor/monitor-data.mjs';

const filters = new Set(['mode', 'start', 'end', 'productId', 'platform', 'currency']);
let publicData;
async function historicalReport(input) {
  if (input?.mode !== 'public' || Object.keys(input).some(key =>
    !filters.has(key) || typeof input[key] !== 'string' || !input[key] || input[key].length > 80)) return null;
  if (!publicData) {
    const {default: snapshot} = await import('../frontend/monitor/public-snapshot.json', {with:{type:'json'}});
    publicData = createMonitorData({FlowPublicSnapshot:snapshot});
  }
  return publicData.publicReport({productId:'all', ...input});
}

// Compare the newest day's sales with its three nearest historical neighbours.
// Score against leave-one-out distances, never including the target in training.
function distance(value, history) {
  const nearest = history.map(x => Math.abs(value - x)).sort((a, b) => a - b).slice(0, 3);
  return nearest.reduce((a, b) => a + b, 0) / nearest.length;
}

export function detectSalesAnomaly(units) {
  const history = units.slice(0, -1);
  const scores = history.map((x, i) => distance(x, history.filter((_, j) => i !== j)));
  scores.sort((a, b) => a - b);
  const threshold = scores[Math.ceil(scores.length * 0.95) - 1];
  const score = distance(units.at(-1), history);
  return {method:'knn-3', historyDays:history.length, score, threshold, unusual:score > threshold};
}

export async function monitorFetch(request) {
  const reply = (body, status = 200, headers = {}) => Response.json(body, {
    status, headers:{'Cache-Control':'no-store', ...headers},
  });
  if (request.method !== 'POST') return reply({code:'METHOD_NOT_ALLOWED'}, 405, {Allow:'POST'});
  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin) return reply({code:'INVALID_ORIGIN'}, 403);
  if (request.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json') {
    return reply({code:'INVALID_CONTENT_TYPE'}, 415);
  }
  const input = await request.json().catch(() => null);
  if (new URL(request.url).pathname === '/api/monitor/report') {
    const data = await historicalReport(input);
    return data ? reply({data}) : reply({code:'INVALID_PUBLIC_FILTER'}, 400);
  }
  const units = input?.units;
  if (!Array.isArray(units) || Object.keys(input).length !== 1 || units.length < 14 ||
      units.length > 90 || !units.every(x => Number.isSafeInteger(x) && x >= 0)) {
    return reply({code:'INVALID_DAILY_UNITS'}, 400);
  }
  return reply({data:detectSalesAnomaly(units)});
}
