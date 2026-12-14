import { lookup } from 'node:dns/promises'
import { get } from 'node:https'
import type { IncomingMessage } from 'node:http'
import { Transform } from 'node:stream'
import ipaddr from 'ipaddr.js'
import { Problem } from '../../contracts/schemas.ts'

const invalid=()=>new Problem('MEDIA_URL','资源须为公开可访问的 HTTPS 地址','url',422)
export async function remote(raw:string,redirects=0):Promise<IncomingMessage> {
  let u:URL
  try{u=new URL(raw)}catch{throw invalid()}
  if(u.protocol!=='https:'||u.username||u.password||redirects>4) throw invalid()
  const host=u.hostname.replace(/^\[|\]$/g,'')
  const addresses=await lookup(host,{all:true}).catch(()=>[])
  if(!addresses.length) throw new Problem('DOWNLOAD_UNAVAILABLE','无法解析媒体地址','url',502,true)
  if(addresses.some(a=>ipaddr.process(a.address).range()!=='unicast')) throw invalid()
  const [addr]=addresses
  const stream=await new Promise<IncomingMessage>((resolve,reject)=>{
    const req=get(u,{
      agent:false,family:addr.family,lookup:(_name,_options,done)=>done(null,addr.address,addr.family),
      signal:AbortSignal.timeout(300000),
    },resolve)
    req.on('error',()=>reject(new Problem('DOWNLOAD_UNAVAILABLE','取回媒体失败，请检查资源有效期','url',502,true)))
  })
  if([301,302,303,307,308].includes(stream.statusCode??0)&&stream.headers.location) {
    stream.destroy()
    return remote(new URL(stream.headers.location,u).href,redirects+1)
  }
  if(stream.statusCode!==200) {
    stream.destroy()
    throw new Problem('DOWNLOAD_HTTP','媒体服务 HTTP '+stream.statusCode,'url',502,true)
  }
  return stream
}
export function sizeLimit(bytes:number){
  let received=0
  return new Transform({transform(chunk,_encoding,cb){
    received+=chunk.length
    if(received>bytes) cb(new Problem('MEDIA_TOO_LARGE','媒体超过本地下载上限'))
    else cb(null,chunk)
  }})
}
