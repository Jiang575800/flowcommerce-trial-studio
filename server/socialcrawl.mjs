import {rankCreators} from './creator-ranking.mjs';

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
      !Array.isArray(input.keywords) || !input.keywords.length || input.keywords.length>3) return null;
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

async function searchPage(keyword,market,key,signal) {
  // 不指定 limit 或 cursor。每个词只查标准第一页，避免大页计费或重复扣费。
  const params = new URLSearchParams({query:keyword,region:market,date_posted:'this-month',sort_by:'relevance'});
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
  const signal = AbortSignal.any([request.signal,AbortSignal.timeout(21000)]);
  const results = await Promise.all(keywords.map(keyword=>searchPage(keyword,market,key,signal)));
  if (request.signal.aborted) return failure(504,'TIMEOUT');
  const pages = results.filter(result=>result.page).map(result=>result.page);
  if (!pages.length) {
    const status = [...upstreamErrors.keys()].find(s=>results.some(result=>result.status===s));
    return failure(status,upstreamErrors.get(status));
  }
  const credits = results.some(r=>r.credits===null) ? null : results.reduce((total,r)=>total+r.credits,0);
  const items = rankCreators(pages,{market,keywords});
  return reply({items,successCount:pages.length,credits});
}
