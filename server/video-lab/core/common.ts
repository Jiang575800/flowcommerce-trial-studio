import { randomUUID, createHash } from 'node:crypto'
import { hideInlineImages } from '../contracts/vision.ts'
import { config } from './config.ts'
import { Problem, type ErrorInfo } from '../contracts/schemas.ts'

export const uid=(kind:string)=>kind+'_'+randomUUID()
export const now=()=>new Date().toISOString()
export function hash(value:unknown) {
  const canonical=JSON.stringify(value,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])) : v)
  return createHash('sha256').update(canonical).digest('hex')
}
export function safeText(text:string) {
  let s=hideInlineImages(text)
    .replace(/https?:[\\/]+[^\s"'<>]+/gi,'[地址已隐藏]').replace(/Bearer\s+[^\s"',}]+/gi,'Bearer [已隐藏]')
  for(const key of [config.ng.key,config.deepseek.key,config.openrouter.key]) if(key) s=s.replaceAll(key,'[已隐藏]')
  return s
}
export function redact<T>(value:T):T {
  if(value===undefined) return value
  return JSON.parse(JSON.stringify(value,(key,v)=>{
    if(key==='url'&&typeof v==='string'&&/^\[图 [0-9]+ · (Base64|HTTPS) 已隐藏\]$/.test(v))return v
    if(/^(authorization|proxy-authorization|cookie|set-cookie|.*api[_-]?key|access_token|secret|signature)$/i.test(key)) return '[已隐藏]'
    if(typeof v==='string') return /^(url|video_url|download_url)$/i.test(key)?'[地址已隐藏]':safeText(v)
    return v
  }))
}
export function asProblem(e:unknown) {
  if(e instanceof Problem) return e
  if(e instanceof Error && (e.name==='AbortError'||e.name==='TimeoutError')) return new Problem('TIMEOUT','请求超时',null,504,true)
  return new Problem('INTERNAL_ERROR','本地处理出错，请检查存储、配置与节点记录',null,500)
}
export function errorInfo(e:unknown):ErrorInfo {return redact(asProblem(e).info)}
