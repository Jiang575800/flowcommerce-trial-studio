import { mkdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ImageUrlSchema, LocalIdSchema, Problem, parse, type Asset } from '../../contracts/schemas.ts'
import { uid } from '../common.ts'
import { config } from '../config.ts'

const library=join(config.dbDir,'assets')
const mime={jpg:'image/jpeg',png:'image/png',webp:'image/webp',gif:'image/gif',avif:'image/avif'}
function format(data:Buffer):keyof typeof mime {
  if(!Buffer.isBuffer(data)||data.length<12) throw invalid()
  const head=data.subarray(0,12)
  if(head.subarray(0,8).toString('hex')==='89504e470d0a1a0a') return 'png'
  if(head.subarray(0,3).toString('hex')==='ffd8ff') return 'jpg'
  if(['GIF87a','GIF89a'].includes(head.toString('ascii',0,6))) return 'gif'
  if(head.toString('ascii',0,4)==='RIFF'&&head.toString('ascii',8,12)==='WEBP') return 'webp'
  if(['ftypavif','ftypavis'].includes(head.toString('ascii',4,12))) return 'avif'
  throw invalid()
}
function invalid(){return new Problem('IMAGE_FORMAT','请选择 JPG、PNG、WebP、GIF 或 AVIF 图片','assets')}
export function storeImage(data:Buffer) {
  const local_id=uid('img')+'.'+format(data)
  mkdirSync(library,{recursive:true,mode:0o700})
  writeFileSync(join(library,local_id),data,{flag:'wx',mode:0o600})
  return {local_id,asset_id:uid('asset'),revision:uid('rev')}
}
export function localFile(id:string) {
  const file=join(library,parse(LocalIdSchema,id,'local_id'))
  if(!statSync(file,{throwIfNoEntry:false})?.isFile())
    throw new Problem('ASSET_MISSING','本机没有这张原图，请重新上传或替换','assets',404)
  return file
}
// 后续接入公网存储时，在创建新快照前显式发布，编译和重试期间不上传。
export interface PublicAssetStorage {
  publish(source:{local_id:string;asset_id:string;revision:string}):Promise<{url:string}>
}
export async function publishImage(asset:Asset,storage:PublicAssetStorage):Promise<Asset>{
  if(!asset.local_id) return asset
  const {local_id,...metadata}=asset
  localFile(local_id)
  const result=await storage.publish({local_id,asset_id:asset.asset_id,revision:asset.revision})
  return {...metadata,url:parse(ImageUrlSchema,result.url,'url')}
}

// 历史编辑稿可能只有来源快照。保留当前角色，仅沿同项目同 ID 和版本寻找原图。
export function resolveSnapshotAsset(asset:Asset,lookup:(id:string)=>Asset[]) {
  let source=asset
  const seen=new Set<string>()
  while(source.source_input_id) {
    const id=source.source_input_id
    if(seen.has(id)) throw new Problem('ASSET_REFERENCE','来源快照存在循环引用','assets')
    seen.add(id)
    const next=lookup(id).find(a=>a.asset_id===asset.asset_id&&a.revision===asset.revision)
    if(!next) throw new Problem('ASSET_REFERENCE','历史快照中的素材 ID 或版本不匹配','assets')
    source=next
  }
  return source
}
