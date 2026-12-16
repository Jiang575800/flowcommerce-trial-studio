// https://partner.tiktokshop.com/docv2/page/search-creators-in-creator-marketplace-202608
const path = '/affiliate_seller/202608/marketplace_creators/search';
// https://partner.tiktokshop.com/docv2/page/678e3a45786253031531b942
const accessErrors = new Set([101000,105001,105002,105005,106001,16032007,16901007,36009004,36009033]);
const reply = (status, data) => Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const error = (status, code, message) => reply(status,{code,message});
const invalid = () => error(400,'CREATOR_INVALID_INPUT','请检查店铺地区、达人关键词和翻页信息。');
const unavailable = () => error(502,'CREATOR_UPSTREAM_ERROR','暂时无法获取达人信息，请稍后再试。');
const cursor = v => typeof v==='string' && v.length<=1024 && !/[\s\x00-\x1f]/.test(v);
const count = n => Number.isSafeInteger(n) && n>=0 ? n : null;

// 签名使用未编码的查询值和发出的原始请求正文，签名本身及请求头不参与。
async function signedUrl(params, body, secret) {
  const query = Object.keys(params).sort().map(k=>k+params[k]).join('');
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const bytes = await crypto.subtle.sign('HMAC',key,encoder.encode(secret+path+query+body+secret));
  const sign = Array.from(new Uint8Array(bytes),byte=>byte.toString(16).padStart(2,'0')).join('');
  return 'https://open-api.tiktokglobalshop.com'+path+'?'+new URLSearchParams({...params,sign});
}

function results(data) {
  if (!Array.isArray(data?.creators)) return unavailable();
  const items = [], seen = new Set();
  for (const row of data.creators.slice(0,12)) {
    if (typeof row?.username!=='string' || !/^@?[\w.]{1,24}$/.test(row.username)) continue;
    const handle = '@'+row.username.replace(/^@/,'');
    if (seen.has(handle.toLowerCase())) continue;
    seen.add(handle.toLowerCase());
    const name = typeof row.nickname==='string' ? row.nickname.trim().slice(0,80) : '';
    const region = typeof row.selection_region==='string' && /^[A-Z]{2}$/.test(row.selection_region) ? row.selection_region : '';
    items.push({handle,name:name||handle,followers:count(row.follower_count),avgViews:count(row.avg_ec_video_view_count),region});
  }
  if (data.creators.length && !items.length) return unavailable();
  const {next_page_token:pageToken,search_key:searchKey} = data;
  const more = pageToken && searchKey && cursor(pageToken) && cursor(searchKey);
  return reply(200,more?{items,pageToken,searchKey}:{items});
}

export async function creatorSearch(request,env) {
  let input;
  try { input = await request.json(); } catch { return invalid(); }
  if (input?.market!=='US' || Object.keys(input).some(k=>!['market','keyword','pageToken','searchKey'].includes(k))) return invalid();
  const {keyword='',pageToken='',searchKey=''} = input;
  if (typeof keyword!=='string' || keyword.length>120 || /[\x00-\x1f]/.test(keyword) ||
      !cursor(pageToken) || !cursor(searchKey) || Boolean(pageToken)!==Boolean(searchKey)) return invalid();

  const appKey = env.TIKTOK_SHOP_APP_KEY?.trim(), secret = env.TIKTOK_SHOP_APP_SECRET?.trim();
  const token = env.TIKTOK_SHOP_ACCESS_TOKEN?.trim(), cipher = env.TIKTOK_SHOP_CIPHER?.trim();
  if (!appKey || !secret || !token || !cipher) {
    return error(503,'CREATOR_NOT_CONFIGURED','尚未连接 TikTok Shop 达人广场。');
  }

  const params = {app_key:appKey,shop_cipher:cipher,page_size:12,timestamp:Math.floor(Date.now()/1000)};
  if (pageToken) params.page_token = pageToken;
  const term = keyword.trim().replace(/^@/,'');
  const body = JSON.stringify({keyword:term||undefined,search_key:searchKey||undefined});
  const signal = AbortSignal.any([request.signal,AbortSignal.timeout(10000)]);
  try {
    const url = await signedUrl(params,body,secret);
    signal.throwIfAborted();
    const response = await fetch(url,{
      method:'POST',body,signal,redirect:'error',credentials:'omit',
      headers:{'content-type':'application/json','x-tts-access-token':token},
    });
    const payload = await response.json().catch(()=>null);
    signal.throwIfAborted();
    if (response.status===429 || [36009002,45101004].includes(payload?.code)) {
      return error(429,'CREATOR_RATE_LIMITED','达人查询已达上限，请稍后再试。');
    }
    if ([401,403].includes(response.status) || accessErrors.has(payload?.code)) {
      return error(403,'CREATOR_UNAUTHORIZED','请检查 TikTok Shop 店铺授权和达人广场读取权限。');
    }
    if (!response.ok || payload?.code!==0) return unavailable();
    return results(payload.data);
  } catch {
    if (signal.aborted) return error(504,'CREATOR_TIMEOUT','达人查询超时，请稍后再试。');
    return unavailable();
  }
}
