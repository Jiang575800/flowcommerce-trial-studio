// TikTok oEmbed 只核对已知公开账号。绝不把第三方 HTML、脚本或任意 URL 交给浏览器。
const cache = new Map();
const reply = (body,status=200) => Response.json(body,{status,headers:{'Cache-Control':'no-store'}});

async function lookup(handle, request, fetchImpl) {
  const cached = cache.get(handle);
  if (cached?.expires > Date.now() && fetchImpl === globalThis.fetch) return cached.item;
  const profile = 'https://www.tiktok.com/' + handle;
  try {
    const res = await fetchImpl('https://www.tiktok.com/oembed?url=' + profile, {
      headers: {Accept:'application/json'}, redirect:'error',
      signal:AbortSignal.any([request.signal,AbortSignal.timeout(6500)])
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (typeof data.author_url !== 'string' || data.author_url.toLowerCase().replace(/\/$/,'') !== profile ||
        typeof data.author_name !== 'string' || !data.author_name.trim()) return null;
    const item = {handle, name:data.author_name.trim().slice(0,80)};
    if (fetchImpl === globalThis.fetch) {
      if (cache.size >= 256) cache.delete(cache.keys().next().value);
      cache.set(handle,{expires:Date.now()+900000,item});
    }
    return item;
  } catch {
    return null;
  }
}

export async function creatorProfiles(request,fetchImpl=globalThis.fetch) {
  const {handles} = await request.json().catch(()=>null) || {};
  if (!Array.isArray(handles) || !handles.length || handles.length>6 ||
      handles.some(h=>typeof h!=='string' || !/^@[a-zA-Z0-9_.]{1,24}$/.test(h))) {
    return reply({code:'CREATOR_INVALID_HANDLES'},400);
  }
  const unique = [...new Set(handles.map(h=>h.toLowerCase()))];
  const rows = await Promise.all(unique.map(handle=>lookup(handle,request,fetchImpl)));
  return reply({items:rows.filter(Boolean),unavailable:unique.filter((_,i)=>!rows[i])});
}
