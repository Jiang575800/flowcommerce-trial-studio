import {screenCreators} from './creator-ranking.mjs';

// https://www.socialcrawl.dev/platforms/tiktok/search
// https://www.socialcrawl.dev/docs/caching
// https://www.socialcrawl.dev/docs/errors
const endpoint = 'https://www.socialcrawl.dev/v1/tiktok/search';
const reply = (data,status=200) => Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const failure = (status,code) => reply({code:'SOCIALCRAWL_'+code},status);
const upstreamErrors = new Map([
  [401,'UNAUTHORIZED'], [403,'UNAUTHORIZED'], [402,'NO_CREDITS'],
  [429,'RATE_LIMITED'], [504,'TIMEOUT'], [502,'UPSTREAM_ERROR'],
]);

function parseKeywords(input) {
  if (typeof input?.market!=='string' || !/^[A-Z]{2}$/.test(input.market) ||
      Object.keys(input).some(k=>k!=='keywords' && k!=='market') ||
      !Array.isArray(input.keywords) || !input.keywords.length || input.keywords.length>5) return null;
  const terms = new Map();
  for (const raw of input.keywords) {
    if (typeof raw!=='string' || raw.length>120 || /[\x00-\x1f\x7f]|\bsc_[\w-]{16,}/i.test(raw)) return null;
    const term = raw.trim().replace(/\s+/g,' ');
    if (!term) return null;
    const key = term.toLowerCase();
    if (!terms.has(key)) terms.set(key,term);
  }
  return [...terms.values()];
}

// 同一台服务的多个标签页共用余额。每页可能预扣 32 积分，最多同时占用两个名额。
let active = 0;
const waiting = new Set();
function takeSlot(signal) {
  if (active<2) { active++; return true; }
  return new Promise(resolve=>{
    function start() {
      signal.removeEventListener('abort',cancel);
      resolve(true);
    }
    function cancel() {
      waiting.delete(start);
      resolve(false);
    }
    waiting.add(start);
    signal.addEventListener('abort',cancel,{once:true});
  });
}
function releaseSlot() {
  const next = waiting.values().next().value;
  if (!next) { active--; return; }
  waiting.delete(next);
  next();
}

async function searchPage(keyword,market,sort,key,signal) {
  // 不指定 limit 或 cursor。每个词只查标准第一页，避免大页计费或重复扣费。
  const params = new URLSearchParams({query:keyword,region:market,date_posted:'this-month',sort_by:sort});
  try {
    signal.throwIfAborted();
    const response = await fetch(endpoint+'?'+params,{
      method:'GET', redirect:'error', credentials:'omit', signal,
      headers:{'x-api-key':key,'Cache-Control':'no-cache',Accept:'application/json'},
    });
    const body = await response.json().catch(()=>null);
    signal.throwIfAborted();
    // 失败响应也可能发生扣费。没有可靠计费信息时不能按零计算。
    const credits = Number.isSafeInteger(body?.credits_used) && body.credits_used>=0 ? body.credits_used : null;
    if (response.status===404 && body?.error?.type==='RESOURCE_NOT_FOUND') {
      return {page:{keyword,items:[]},credits};
    }
    if (!response.ok || body?.success!==true || !Array.isArray(body.data?.items)) {
      return {status:upstreamErrors.has(response.status)?response.status:502,credits};
    }
    return {page:{keyword,items:body.data.items},credits};
  } catch {
    return {status:signal.aborted?504:502,credits:null};
  }
}

export async function discoverCreators(request,env) {
  const input = await request.json().catch(()=>null);
  const key = env.SOCIALCRAWL_API_KEY?.trim();
  if (input?.check===true && Object.keys(input).length===1) return reply({configured:Boolean(key)});
  const keywords = parseKeywords(input);
  if (!keywords) return failure(400,'INVALID_INPUT');
  if (!key) return failure(503,'NOT_CONFIGURED');

  const {market} = input;
  const deadline = AbortSignal.any([request.signal,AbortSignal.timeout(50000)]);
  const results = [];
  let next = 0, stopped = false;
  async function worker() {
    while (next<keywords.length && !deadline.aborted && !stopped) {
      const i = next++;
      if (!await takeSlot(deadline)) return;
      try {
        if (deadline.aborted || stopped) return;
        const signal = AbortSignal.any([deadline,AbortSignal.timeout(18000)]);
        const sort = i<2 ? 'most-liked' : 'relevance';
        results[i] = await searchPage(keywords[i],market,sort,key,signal);
        // 授权、余额和限流错误会影响同一密钥的后续查询，保留已发出的请求即可。
        if ([401,402,403,429].includes(results[i].status)) stopped = true;
      } finally {
        releaseSlot();
      }
    }
  }
  await Promise.all([worker(),worker()]);
  if (request.signal.aborted || !results.length) return failure(504,'TIMEOUT');
  const pages = results.filter(result=>result.page).map(result=>result.page);
  if (!pages.length) {
    const status = [...upstreamErrors.keys()].find(s=>results.some(result=>result.status===s));
    return failure(status,upstreamErrors.get(status));
  }
  const credits = results.some(r=>r.credits===null) ? null : results.reduce((total,r)=>total+r.credits,0);
  const {items,stats} = screenCreators(pages,{market,keywords});
  return reply({items,stats,successCount:pages.length,credits});
}
