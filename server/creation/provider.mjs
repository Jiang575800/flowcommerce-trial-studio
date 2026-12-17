import {lookup} from 'node:dns/promises'
import {request} from 'node:https'
import ip from 'ipaddr.js'
import sharp from 'sharp'
import {parseModel,check} from './domain.mjs'

export const models={text:'deepseek-v4-flash',vision:'qwen3.8-max',image:'gpt-image-2',video:'ng-h3-dto'}
const endpoints={text:'/v1/chat/completions',vision:'/v1/chat/completions',image:'/v1/images/generations',video:'/v1/video/generations'}
async function bytes(stream,max){
  let size=0
  const parts=[]
  for await(const buf of stream){size+=buf.length;check(size<=max,'文件过大');parts.push(buf)}
  return Buffer.concat(parts)
}
// The download is unauthenticated. Pin a public DNS result on each HTTPS hop.
// Some local network clients use the RFC 2544 benchmark block for HTTPS DNS
// mapping. Opt in only on loopback, only for a regional Tencent COS origin.
// The IP stays pinned per hop. HTTPS still authenticates the original hostname.
export function localMappedCOS(host,address){
  return /^[a-z0-9][a-z0-9-]{0,39}-\d{5,20}\.cos\.[a-z]{2}-[a-z]+(?:-\d+)?\.myqcloud\.com$/.test(host)&&
    ip.isValid(address)&&/^198\.(?:18|19)\./.test(address)
}
export async function download(remote,kind,localMapping=false){
  let url=new URL(remote)
  for(let hop=0;hop<4;hop++){
    check(url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&url.hostname.includes('.')&&!ip.isValid(url.hostname))
    const {address,family}=await lookup(url.hostname)
    check(ip.process(address).range()==='unicast'||localMapping&&localMappedCOS(url.hostname,address))
    const res=await new Promise((resolve,reject)=>{
      request(url,{agent:false,family,lookup:(_,opts,cb)=>cb(null,address,family),signal:AbortSignal.timeout(120000)},resolve).on('error',reject).end()
    })
    if([301,302,303,307,308].includes(res.statusCode)){url=new URL(res.headers.location,url);res.destroy();continue}
    if(res.statusCode!==200||!new RegExp('^(?:'+kind+'/|application/octet-stream)').test(res.headers['content-type']||'')){
      res.destroy();throw Error('download')
    }
    const data=await bytes(res,kind==='video'?250000000:30000000)
    if(kind==='video'){check(data.subarray(4,8).toString()==='ftyp');return data}
    const meta=await sharp(data,{limitInputPixels:40000000}).metadata()
    check(['jpeg','png','webp'].includes(meta.format)&&Math.min(meta.width,meta.height)>=256)
    return data
  }
  throw Error('download')
}
export async function jpeg(input,vision=false){
  const opts={failOn:'error',limitInputPixels:40000000}
  const meta=await sharp(input,opts).metadata()
  check(['jpeg','png','webp'].includes(meta.format)&&!meta.pages,'仅支持静态 JPEG、PNG 和 WebP')
  const size=vision?544:2048
  return sharp(input,opts).rotate().resize(size,size,{fit:'inside',withoutEnlargement:true}).flatten({background:'white'}).jpeg({quality:94}).toBuffer()
}

export async function payload(order,refs,urls){
  const {kind,prompt,duration,ratio}=order,model=models[kind]
  if(kind==='video') {
    check(Number.isInteger(duration)&&duration>=3&&duration<=30&&urls?.length&&urls.length<=9&&urls.every(u=>/^https:\/\//.test(u)))
    return {model,prompt,duration,ratio,resolution:'768p',generate_audio:false,content:urls.map(url=>({role:'reference_image',url}))}
  }
  const images=refs.map(buf=>'data:image/jpeg;base64,'+buf.toString('base64'))
  if(kind==='image'){
    check(images.length>0)
    return {model,prompt,n:1,ratio:ratio||'16:9',resolution:'1K',images}
  }
  if(kind==='vision'){
    check(images.length===1)
    const text='只看照片，用中文给出紧凑 JSON，七个字段的值都用简短字符串。item 物品类别（不确定则用上位类），shape 形状和主色，left 画面左侧细节，front 正面结构、颜色和位置，bottom 下缘和两角，background 背景，uncertain 看不出的信息。不猜材质、品牌和内部构造。只给 JSON，共不超过120个汉字。'
    return {model,stream:false,max_tokens:560,messages:[{role:'user',content:[{type:'text',text},{type:'image_url',image_url:{url:images[0]}}]}]}
  }
  return {model,messages:[{role:'user',content:prompt}],max_tokens:order.long?10000:2200,temperature:0.25,stream:false}
}
export function retryAfter(raw){
  if(!raw)return 0
  return Math.max(0,Number.isFinite(Number(raw))?Number(raw)*1000:Date.parse(raw)-Date.now()||0)
}
export function provider(key,send=fetch,localMapping=false){
  async function call(path,body,op){
    const res=await send('https://api.niguang.net'+path,{
      method:body?'POST':'GET',redirect:'error',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json',...(op?{'Idempotency-Key':op}:{})},
      body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(body?300000:25000)
    })
    const wait=retryAfter(res.headers.get('retry-after'))
    if(!res.ok){await res.body?.cancel();throw Object.assign(Error('provider'),{http:res.status,wait})}
    const json=JSON.parse((await bytes(res.body,4000000)).toString())
    return {json,wait}
  }
  async function account(){
    const [{json:{data:d}},{json:{data:list}}]=await Promise.all([call('/api/usage/token/'),call('/v1/models')])
    check(Number.isFinite(d.total_available)&&Array.isArray(list),'暂时无法核对可用额度')
    return {limited:d.unlimited_quota===false,available:Math.floor(d.total_available*2),expires:d.expires_at>0?d.expires_at*1000:null,
      allowed:Object.keys(models).filter(k=>list.some(m=>m.id===models[k]))}
  }
  async function prices(){
    const r=await send('https://api.niguang.net/api/pricing?page_size=100',{redirect:'error',signal:AbortSignal.timeout(20000)})
    check(r.ok,'暂时无法核对服务报价')
    const {data}=JSON.parse((await bytes(r.body,4000000)).toString())
    return Object.fromEntries(Object.entries(models).map(([k,name])=>[k,data?.items?.find(x=>x.model_name===name)?.display_price||null]))
  }
  async function submit(order,body){
    const {json:j,wait}=await call(endpoints[order.kind],body,order.kind==='video'?order.id:undefined)
    const upstream=j.task_id||j.id||j.data?.task_id||j.data?.id
    if(['text','vision'].includes(order.kind)){
      try{return {upstream,output:parseModel(j.choices[0].message.content,order.kind==='vision'),usage:j.usage?.total_tokens}}
      catch{throw Object.assign(Error('schema'),{invalid:true,upstream})}
    }
    check(typeof upstream==='string'&&/^[-A-Za-z0-9_:]{3,160}$/.test(upstream))
    return {upstream,wait}
  }
  async function query({kind,upstream}){
    const {json:j,wait}=await call(endpoints[kind]+'/'+encodeURIComponent(upstream))
    const state=String(j.status||j.data?.status||j.state||'').toLowerCase()
    if(['failed','expired','cancelled','canceled','error'].includes(state))return {failed:true}
    if(!['succeeded','completed','success'].includes(state))return {pending:true,wait}
    const url=kind==='image'?(j.data?.[0]?.url||j.url||j.result?.url||j.images?.[0]?.url):(j.video_url||j.data?.video_url||j.data?.[0]?.url)
    return {url}
  }
  // Reconcile only entries explicitly tied to this provider request. Never infer a
  // price from a nearby timestamp when several products are generating together.
  async function charge(upstream){
    if(!upstream)return null
    const {json}=await call('/api/log/token')
    const rows=Array.isArray(json.data)?json.data:json.data?.items||[]
    const found=rows.filter(r=>r.type===2&&[r.request_id,r.task_id].includes(upstream))
    if(found.length!==1||!Number.isSafeInteger(found[0].quota)||found[0].quota<0||!Number.isSafeInteger(found[0].quota*2))return null
    return found[0].quota*2
  }
  return {account,submit,query,download:(url,kind)=>download(url,kind,localMapping),charge,prices}
}
