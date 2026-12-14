import { createHash } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import { imageSize } from 'image-size'
import { ChatSchema, ImageUrlSchema, Problem, parse, type Asset, type ChatBlock } from '../../contracts/schemas.ts'
import type { Snapshot } from '../../contracts/records.ts'
import type { PromptMode, VisionImage, VisionPreview } from '../../contracts/vision.ts'
import { config } from '../config.ts'
import { redact } from '../common.ts'
import { localFile, resolveSnapshotAsset } from '../media/assets.ts'
import { imageIdentity } from '../../contracts/input.ts'
import { buildPrompt } from './templates.ts'

// https://api-docs.deepseek.com/zh-cn/guides/vision/ · Chat Completions，不使用 Files API。
const MiB=1024**2
const maxBody=48*MiB
const mime={jpg:'image/jpeg',png:'image/png',gif:'image/gif',webp:'image/webp'}
const sha256=(data:Buffer|string)=>createHash('sha256').update(data).digest('hex')
const bodyLimit=()=>new Problem('VISION_BODY_SIZE','图文请求编码后超过 48 MiB。请压缩图片后另存快照，或改用可访问的 HTTPS 原图。','assets')
function checkSize(bytes:number,total:number) {
  if(bytes>32*MiB) throw new Problem('VISION_IMAGE_SIZE','单张图片超过 32 MiB')
  if(bytes+total>64*MiB) throw new Problem('VISION_TOTAL_SIZE','本次图片文件合计超过 64 MiB')
  // 先限制申请的内存，最后还要验算整份 UTF-8 请求（含正文、标识、前缀、JSON 转义）。
  if(4*Math.ceil((total+bytes)/3)>maxBody) throw bodyLimit()
}
async function localImage(id:string,count:number,total:number) {
  const file=localFile(id)
  checkSize((await stat(file)).size,total)
  const bytes=await readFile(file)
  checkSize(bytes.length,total)
  let size
  try {size=imageSize(bytes)} catch {
    throw new Problem('VISION_FORMAT','无法识别图片内容或尺寸，请检查文件是否损坏。仅支持 JPEG、PNG、GIF、WebP。')
  }
  const {width,height,type}=size
  if(!type||!Object.hasOwn(mime,type)||!width||!height)
    throw new Problem('VISION_FORMAT','不支持的图片内容（'+(type||'未知')+'）。请使用 JPEG、PNG、GIF、WebP。')
  const edge=count>=15?4096:8192
  if(Math.max(width,height)>edge)
    throw new Problem('VISION_DIMENSIONS',width+'×'+height+' 像素超限，本次共 '+count+' 张，单边最多 '+edge+' 像素。')
  const media=mime[type as keyof typeof mime]
  return {
    url:'data:'+media+';base64,'+bytes.toString('base64'),
    info:{transport:'Base64',mime:media,width,height,bytes:bytes.length,sha256:sha256(bytes)} as const,
  }
}
function remoteImage(raw?:string) {
  if(raw&&Array.from(raw).length>8192) throw new Problem('VISION_URL_LENGTH','HTTPS 地址超过 8192 个字符。')
  if(!raw||!ImageUrlSchema.safeParse(raw).success)
    throw new Problem('VISION_URL','缺少有效的 HTTPS 原图地址，请核对快照。')
  // 不探测或改写签名 URL。文件内容、尺寸、下载时限及包含远程图的合计由供应商读取时校验。
  return {url:raw,info:{transport:'HTTPS',url_sha256:sha256(raw)} as const}
}

export async function visionRequest(mode:PromptMode,snapshot:Snapshot,params:object,
  history:(inputId:string)=>Asset[]=()=>[]) {
  const {input}=snapshot
  const count=input.assets.length
  if(!count) throw new Problem('VISION_IMAGES_REQUIRED','快照没有商品图，请先添加图片并保存快照。','assets')
  if(count>600) throw new Problem('VISION_COUNT','当前快照含 '+count+' 张图片，DeepSeek 最多支持 600 张。','assets')
  const {model}=config.deepseek
  if(!['deepseek-flash','deepseek-v4-flash','deepseek-v4-flash-vision-exp'].includes(model))
    throw new Problem('VISION_MODEL','当前模型未确认支持图像理解，请将 DEEPSEEK_MODEL 设为 deepseek-flash。','DEEPSEEK_MODEL',409)

  const assets=input.assets.map(imageIdentity)
  const product={...input,assets}
  const first={type:'text',text:JSON.stringify(redact({product,...params}))} as const
  const content:ChatBlock[]=[first]
  const preview:VisionPreview['messages'][1]['content']=[first]
  let total=0
  for(const [i,asset] of input.assets.entries()) {
    try {
      const source=resolveSnapshotAsset(asset,history)
      const image=source.local_id?await localImage(source.local_id,count,total):remoteImage(source.url)
      if(image.info.transport==='Base64') total+=image.info.bytes
      const identity=redact({order:i+1,...assets[i]})
      const identityBlock={type:'text',text:JSON.stringify(identity)} as const
      const info:VisionImage={...identity,source_input_id:asset.source_input_id,...image.info}
      content.push(identityBlock,{type:'image_url',image_url:{url:image.url}})
      preview.push(identityBlock,{type:'image_url',image_url:info})
    } catch(error) {
      const issue=error instanceof Problem?error:new Problem('VISION_READ','无法读取本地图片，请检查文件及读取权限。')
      throw new Problem(issue.info.code,'第 '+(i+1)+' 张图（'+asset.asset_id+'）· '+issue.message,'assets.'+i)
    }
  }
  const {system,meta}=buildPrompt(mode,input.target,params)
  const body=parse(ChatSchema,{
    model,stream:false,max_tokens:65536,response_format:{type:'json_object'},
    messages:[{role:'system',content:system},{role:'user',content}],
  })
  const wire=JSON.stringify(body)
  const body_bytes=Buffer.byteLength(wire,'utf8')
  if(body_bytes>maxBody) throw bodyLimit()
  const traceBody:VisionPreview={...body,...meta,body_bytes,image_count:count,
    messages:[body.messages[0],{role:'user',content:preview}]}
  return {wire,traceBody}
}
