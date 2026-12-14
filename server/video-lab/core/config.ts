import { existsSync, accessSync, constants } from 'node:fs'
import { resolve, delimiter } from 'node:path'
import { capabilities, NgModelSchema, defaultVideoModel, Problem } from '../contracts/schemas.ts'
import type { ConfigStatus } from '../contracts/records.ts'
import { promptVersion } from './providers/templates.ts'

const env=process.env
const option=(k:string,fallback:string)=>env[k]?.trim() || fallback
function numberSetting(name:string,fallback:number,min:number,max:number) {
  const n=Number(option(name,String(fallback)))
  if(!Number.isSafeInteger(n)||n<min||n>max) throw new Error('无效的 '+name+'，应在 '+min+' 至 '+max+' 之间')
  return n
}
function endpoint(name:string,fallback:string){
  const value=option(name,fallback).replace(/\/+$/,'')
  const url=new URL(value)
  if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash) throw new Error('请检查 HTTPS 地址 '+name)
  return value
}
const model=NgModelSchema.parse(option('NG_MODEL','ng-h3-dto'))
export const config={
  dbDir:resolve(option('FC_VIDEO_LAB_DATA_DIR','.demo-data/video-lab')),
  deepseek:{
    base:endpoint('DEEPSEEK_BASE_URL','https://api.deepseek.com'),
    model:option('DEEPSEEK_MODEL','deepseek-flash'), key:option('DEEPSEEK_API_KEY',''),
  },
  openrouter:{base:'https://openrouter.ai',key:option('OPENROUTER_API_KEY',''),pollMs:30000},
  ng:{
    base:endpoint('NG_BASE_URL','https://api.niguang.net'), model,
    resolution:option('NG_RESOLUTION',capabilities[model].resolution),key:option('NG_API_KEY',option('NIGUANG_API_KEY','')),
  },
  concurrency:numberSetting('VIDEO_CONCURRENCY',3,1,1000),
  pollMs:numberSetting('POLL_INTERVAL_MS',7000,5000,10000),
  ffmpeg:option('FFMPEG_PATH','ffmpeg'), ffprobe:option('FFPROBE_PATH','ffprobe'),
}
function executable(path:string) {
  const paths=path.includes('/')?[path]:(env.PATH??'').split(delimiter).map(p=>resolve(p,path))
  return paths.some(p=>{try {if(!existsSync(p)) return false; accessSync(p,constants.X_OK);return true}catch{return false}})
}
export function status():ConfigStatus {
  return {
    capabilities,prompt_version:promptVersion,
    deepseek:{model:config.deepseek.model,missing:config.deepseek.key?[]:['DEEPSEEK_API_KEY']},
    openrouter:{model:defaultVideoModel,resolution:capabilities[defaultVideoModel].resolution,
      missing:config.openrouter.key?[]:['OPENROUTER_API_KEY'],poll_ms:config.openrouter.pollMs},
    ng:{model,resolution:config.ng.resolution,missing:config.ng.key?[]:['NG_API_KEY']},
    media:{ffmpeg:executable(config.ffmpeg),ffprobe:executable(config.ffprobe)},
    concurrency:config.concurrency,poll_ms:config.pollMs,
  }
}
export function requireSettings(provider:'deepseek'|'ng'|'openrouter'|'media') {
  const s=status()
  const missing=provider==='media'?[...(!s.media.ffmpeg?['FFMPEG_PATH']:[]),...(!s.media.ffprobe?['FFPROBE_PATH']:[])]:s[provider].missing
  if(missing.length) throw new Problem('CONFIG_MISSING','请在服务端配置 '+missing.join('、'),missing[0],409)
}
