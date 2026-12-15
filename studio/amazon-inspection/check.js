import {parseAmazonUrl} from './parse.js';

const fail = code => { throw Object.assign(new Error(code),{code}); };

// 查询只依赖当前链接，避免把已选店铺的资料带到另一个商品或站点。
export async function readListing(input,{request=globalThis.fetch,signal}={}) {
  const link=parseAmazonUrl(input);
  signal?.throwIfAborted();
  let response,listing;
  try {
    response=await request('/api/monitor/amazon-inspect',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:link.url}),signal
    });
    listing=await response.json();
  } catch (error) {
    signal?.throwIfAborted();
    if (error.name==='AbortError') throw error;
    fail('AMAZON_UNAVAILABLE');
  }
  signal?.throwIfAborted();
  if (!response.ok) fail(listing?.code || 'AMAZON_UNAVAILABLE');
  let resolved;
  try { resolved=parseAmazonUrl(listing?.url); } catch { fail('NO_PRODUCT'); }
  if (!resolved.asin || resolved.market!==listing.market || resolved.asin!==listing.asin ||
      typeof listing.title!=='string' || !listing.title.trim()) fail('NO_PRODUCT');
  if (link.market && link.market!==resolved.market) fail('MARKET_CHANGED');
  return {
    listing:{...listing,url:resolved.url},
    redirected:Boolean(link.asin && link.asin!==resolved.asin && link.asin!==listing.familyAsin)
  };
}
