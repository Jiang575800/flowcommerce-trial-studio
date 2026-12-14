import { createHash } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { imageSize } from 'image-size'
import {
  capabilities, parse, Problem, RouterSendSchema, SendSchema, videoProfiles,
  type Asset, type GenerationBody, type Input, type Model, type RouterBody,
} from '../../contracts/schemas.ts'
import type { ReferenceInfo, RequestInfo, Unit } from '../../contracts/records.ts'
import { localFile } from '../media/assets.ts'
import { remote } from '../media/remote.ts'
import { redact } from '../common.ts'

type RequestUnit=Pick<Unit,'ordered_refs'|'prompt'|'requested_ms'>
type ImageData={sha256:string;mime:string;width:number;height:number;bytes:number;data?:Buffer}
export type Sources=Map<string,ImageData>
export type Prepared={preview:RouterBody|GenerationBody;info:RequestInfo}
export type Submission=Prepared & ({provider:'openrouter';wire:string}|{provider:'ng';body:GenerationBody})

// BytePlus Seedance 2.5 input limits, conservatively counting MB in decimal bytes.
// The existing workbench uploader has its own independent 20 MiB cap.
const formats={jpg:'image/jpeg',png:'image/png',webp:'image/webp',gif:'image/gif'}
const sha=(value:Buffer|string)=>createHash('sha256').update(value).digest('hex')
const encodedLength=(n:number)=>4*Math.ceil(n/3)
function imageLimit(n:number,id:string){
  if(n>=30_000_000)throw new Problem('VIDEO_IMAGE_SIZE',id+' 单张原图必须小于 30 MB','assets')
}
export function checkBody(bytes:number){
  if(bytes>64_000_000)throw new Problem('VIDEO_BODY_SIZE','整组请求编码后为 '+bytes+' 字节，超出 64 MB。请调整引用或更换原图后重新预览。','input_references',413)
}
function inspect(data:Buffer,id:string,keep:boolean):ImageData{
  imageLimit(data.length,id)
  let size
  try {size=imageSize(data)} catch {throw new Problem('VIDEO_IMAGE_FORMAT',id+' 无法读取图片内容或尺寸','assets')}
  const {width,height,type}=size
  if(!type||!Object.hasOwn(formats,type))throw new Problem('VIDEO_IMAGE_FORMAT',id+' 请使用 JPEG、PNG、WebP 或 GIF 原图','assets')
  if(Math.min(width,height)<300||Math.max(width,height)>6000||height*0.4>width||height*2.5<width)
    throw new Problem('VIDEO_IMAGE_DIMENSIONS',id+' 为 '+width+'×'+height+'，每边需 300–6000 像素，宽高比 0.4–2.5。','assets')
  return {width,height,mime:formats[type as keyof typeof formats],bytes:data.length,sha256:sha(data),data:keep?data:undefined}
}
function local(asset:Asset,send:boolean){
  const id=asset.asset_id
  try {
    const file=localFile(asset.local_id!)
    imageLimit(statSync(file).size,id)
    return inspect(readFileSync(file),id,send)
  } catch(e){
    if(e instanceof Problem&&e.info.code!=='ASSET_MISSING')throw e
    throw new Problem('ASSET_MISSING','无法读取原图 '+id+'，请核对本地文件或替换后保存新快照。','assets',409)
  }
}

// 已保存的 HTTPS 图在服务端取回原字节。预览只保留摘要，提交只在内存中保留当前组。
// 使用现有公开地址检查，不向图片主机传递供应商凭据，也不依赖远程 URL 的内容稳定性。
export async function remoteSources(model:Model,assets:Asset[],send=false):Promise<Sources>{
  const images:Sources=new Map()
  if(videoProfiles[model].provider!=='openrouter')return images
  let total=0
  for(const a of assets){
    if(!a.url||images.has(a.asset_id))continue
    try {
      const stream=await remote(a.url)
      const chunks:Buffer[]=[]
      let bytes=0
      for await(const chunk of stream){
        bytes+=chunk.length
        imageLimit(bytes,a.asset_id)
        if(send)checkBody(total+encodedLength(bytes))
        chunks.push(chunk)
      }
      images.set(a.asset_id,inspect(Buffer.concat(chunks),a.asset_id,send))
      total+=encodedLength(bytes)
    } catch(e){
      if(e instanceof Problem&&e.info.code.startsWith('VIDEO_'))throw e
      throw new Problem('VIDEO_SOURCE','无法取回参考图 '+a.asset_id+'，请检查 HTTPS 原图或改用本地上传。','assets',422,true)
    }
  }
  return images
}

export function unitAssets(input:Input,unit:RequestUnit){
  return unit.ordered_refs.map(r=>{
    const a=input.assets.find(a=>a.asset_id===r.asset_id&&a.revision===r.revision)
    if(!a)throw new Problem('STALE_PLAN','素材 '+r.asset_id+' 或版本已变化，请重新预览','ordered_refs',409)
    return a
  })
}

export function prepareVideo(input:Input,unit:RequestUnit,model:Model,resolution:string,sources:Sources,send:true):Submission
export function prepareVideo(input:Input,unit:RequestUnit,model:Model,resolution:string,sources?:Sources,send?:false):Prepared
export function prepareVideo(input:Input,unit:RequestUnit,model:Model,resolution:string,sources:Sources=new Map(),send=false):Prepared|Submission{
  const assets=unitAssets(input,unit)
  const profile=videoProfiles[model],caps=capabilities[model]
  const prompt=unit.prompt,duration=unit.requested_ms/1000,aspect_ratio=input.target.aspect_ratio
  if(!Number.isInteger(duration)||duration<caps.min||duration>caps.max||!profile.resolutions.includes(resolution)||!caps.ratios.includes(aspect_ratio))
    throw new Problem('VIDEO_PARAMETER',model+' 的生成时长、分辨率或画幅无效','model')
  if(!assets.length||assets.length>caps.maxImages||new Set(assets.map(a=>a.asset_id)).size!==assets.length)
    throw new Problem('VIDEO_REFERENCE_COUNT','必须有 1–'+caps.maxImages+' 张不重复的原图','ordered_refs')
  const images:ReferenceInfo[]=[]
  const identity=({asset_id,revision,role}:Asset,i:number)=>({asset_id,revision,role,order:i+1})
  if(profile.provider==='ng'){
    const content=assets.map((a,i)=>{
      if(!a.url)throw new Problem('ASSET_PUBLIC_URL_REQUIRED','拟光需要公网 HTTPS 图片 '+a.asset_id+'，请替换后保存新快照或选择 OpenRouter。','assets',409)
      images.push({...identity(a,i),transport:'HTTPS',url_sha256:sha(a.url)})
      return {role:'reference_image',url:a.url}
    })
    const body=parse(SendSchema,{model,prompt,duration,resolution,ratio:aspect_ratio,generate_audio:false,content})
    const preview=redact(body),info={images,request_bytes:Buffer.byteLength(JSON.stringify(body))}
    return send?{provider:'ng',body,preview,info}:{preview,info}
  }

  let base64Bytes=0
  const input_references=assets.map((a,i)=>{
    const image=a.local_id?local(a,send):sources.get(a.asset_id)
    if(!image||send&&!image.data)throw new Problem('VIDEO_SOURCE','无法读取参考图 '+a.asset_id,'assets')
    const {data,...meta}=image
    images.push({...identity(a,i),transport:'Base64',...meta})
    base64Bytes+=encodedLength(image.bytes)
    checkBody(base64Bytes)
    const url='data:'+image.mime+';base64,'+(data?.toString('base64')??'')
    return {type:'image_url',image_url:{url}}
  })
  const body=parse(RouterSendSchema,{model,prompt,duration,aspect_ratio,resolution,generate_audio:false,input_references})
  // Base64 alphabet needs no JSON escaping. At preview count the exact omitted characters.
  // At submit measure the full UTF-8 wire string itself before exposing it to the HTTP adapter.
  const wire=JSON.stringify(body)
  const request_bytes=Buffer.byteLength(wire)+(send?0:base64Bytes)
  checkBody(request_bytes)
  const preview:RouterBody={...body,input_references:images.map(r=>({
    type:'image_url',image_url:{url:'[图 '+r.order+' · Base64 已隐藏]'},
  }))}
  const info={images,request_bytes}
  return send?{provider:'openrouter',wire,preview,info}:{preview,info}
}
