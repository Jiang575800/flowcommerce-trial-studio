import {amazonInspect} from './server/amazon-inspect.mjs';
import {monitorFetch} from './server/monitor.mjs';
import {request1688, supplierRows} from './server/demo-api/supplier-adapter.mjs';

function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}})}
async function suppliers(request,env,supplierLookup){let input;try{input=await request.json()}catch{return json({error:"输入格式无效。"},400)}
if(typeof input?.query!=="string"||!input.query.trim()||input.query.length>120||!Number.isInteger(input.qty)||input.qty<1||input.qty>10000000)return json({error:"请检查商品关键词和采购数量。"},400);
if(!env.ALI_1688_AK)return json({error:"1688 实时查询尚未授权。可打开 1688 商品页核价，或录入供应商报价。"},503);
try {
  const result = await supplierLookup({query: input.query, purchaseQuantity: input.qty}, {accessKey: env.ALI_1688_AK, signal: request.signal, timeoutMs: 10000});
  const rows = supplierRows(result.response);
  if (!['ready', 'empty'].includes(result.status) || !rows) throw Error('upstream');
  return json({items:rows.slice(0,8).map(r=>({title:r.title,supplier:r.company||"",price:r.currentPrice,moq:r.quantityBegin,url:r.detailUrl||(/^\d+$/.test(String(r.itemId))?"https://detail.1688.com/offer/"+r.itemId+".html":"")}))});
} catch {return json({error:"1688 未返回有效报价，请检查授权状态或稍后再试。"},502)}}
export function createSite(html, {supplierLookup = request1688} = {}) {
  return {
    async fetch(request, env = {}) {
      const url = new URL(request.url);
      if (url.pathname === '/api/monitor/amazon-inspect') {
        const origin = request.headers.get('Origin');
        if (origin && origin !== url.origin) return json({error: '来源无效。'}, 403);
        return amazonInspect(request, env);
      }
      if (["/api/monitor/diagnose","/api/monitor/report"].includes(url.pathname)) return monitorFetch(request);
      if (url.pathname === "/api/suppliers") {
        if (request.method !== "POST") return json({error: "请使用 POST 提交查询。"}, 405);
        const origin = request.headers.get("Origin");
        if (origin && origin !== url.origin) return json({error: "来源无效。"}, 403);
        return suppliers(request, env, supplierLookup);
      }
      if (url.pathname === "/" || url.pathname === "/index.html") {
        return new Response(html, {headers: {
          "Content-Type": "text/html; charset=utf-8",
          "X-Content-Type-Options": "nosniff",
        }});
      }
      return new Response("未找到", {status: 404});
    },
  };
}
