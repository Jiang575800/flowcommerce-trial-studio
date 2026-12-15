// A scope belongs to one browser workspace. No project identifier from the client
// is used as an authority. Stable product/variant identities survive copy edits.
import {createHash} from 'node:crypto'
import {readFileSync,realpathSync,existsSync} from 'node:fs'
import {resolve,sep} from 'node:path'
import {fileURLToPath} from 'node:url'
import {imageSize} from 'image-size'
import {z} from 'zod'
import {hash,now,uid} from './core/common.ts'
import {insert,save,all,get} from './core/storage/db.ts'
import {InputSchema,Problem,parse} from './contracts/schemas.ts'
import {storeImage,localFile} from './core/media/assets.ts'

const key=z.string().min(1).max(250)
const Scope=z.strictObject({workspace:key,shop:key,product:key,variant:key,
  platform:z.enum(['amazon','tiktok']),entry:z.enum(['listing','promotion'])})
export const root=fileURLToPath(new URL(existsSync(new URL('../../studio/thumbs/',import.meta.url))?'../../':'../../../public/',import.meta.url))
export const fail=(code,status=409)=>{throw new Problem(code,code,null,status)}
export function hasHistory(owner,raw) {
  const scope=parse(Scope,raw), p='project_'+hash({owner,scope,edition:undefined})
  const [row]=all(p,'project')
  return !!(row&&(row.active||row.draft||row.adopted_video_id||all(p,'feedback').length||all(p,'video').length))
}
export function workspace(owner,raw,edition) {
  const scope=parse(Scope,raw), p='project_'+hash({owner,scope,edition})
  if(!all(p,'project').length) insert('project',{project_id:p,scope,owner,edition,created_at:now(),
    subject_key:scope.product,adopted_video_id:null,registry:[],archive:[],active:null,revision:0})
  return p
}
export const project=p=>get(p,'project',p)
export function update(p,changes) {
  const row=project(p)
  save('project',{...row,...changes})
}
export function owned(owner,p) {
  const row=project(p)
  if((row.trial?project(row.trial.project_id):row).owner!==owner)fail('WORKSPACE',403)
  return p
}
export function resource(file) {
  const path=realpathSync(resolve(root,file))
  if(!['studio/thumbs/','studio/video-lab/materials/','成片与分镜/','商品视频/'].some(dir=>path.startsWith(resolve(root,dir)+sep)))fail('IMAGE_FORMAT')
  return path
}
export const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
export function register(p,src,id,revision,expected) {
  let bytes
  if(Buffer.isBuffer(src)) bytes=src
  else if(/^data:image\/(png|jpeg|webp|gif|avif);base64,/i.test(src)) bytes=Buffer.from(src.split(',')[1],'base64')
  else {
    const file=decodeURIComponent(src.split(/[?#]/)[0]).replace(/^\.?\//,'')
    if(!/\.(png|jpe?g|webp|gif|avif)$/i.test(file)) fail('IMAGE_FORMAT')
    bytes=readFileSync(resource(file))
  }
  if(bytes.length>24*1024*1024) fail('IMAGE_SIZE')
  const sha=digest(bytes),{registry}=project(p)
  if(expected&&expected!==sha)fail('STALE_IMAGE')
  const asset_id=id||'photo_'+sha
  const found=registry.find(r=>r.sha===sha&&(!id||r.asset_id===id&&r.revision===revision))
  if(found)return photo(p,found)
  if(registry.some(r=>r.asset_id===asset_id&&r.revision===revision))fail('STALE_IMAGE')
  const {width,height}=imageSize(bytes)
  const row={asset_id,revision:revision||sha,sha,width,height,local_id:storeImage(bytes).local_id}
  update(p,{registry:[...registry,row]})
  return photo(p,row)
}
export function photo(p,row){
  const {asset_id,revision,width,height,sha}=row
  return {asset_id,revision,width,height,sha,url:fileUrl(p,'image',sha)}
}
export const fileUrl=(p,type,id)=>'/api/video-generation/lab/'+type+'/'+encodeURIComponent(p)+'/'+encodeURIComponent(id)
export function imageFile(p,id){
  const row=project(p).registry.find(r=>r.sha===id)
  if(!row)fail('IMAGE_FORMAT',404)
  return localFile(row.local_id)
}
export function snapshot(p,raw){
  const {scope,registry}=project(p)
  const assets=raw.assets.map(({asset_id,revision,role,url})=>{
    const row=registry.find(r=>r.asset_id===asset_id&&r.revision===revision)
    if(!row&&!/^https:\/\//.test(url))fail('STALE_IMAGE')
    return {asset_id,revision,role,...(row?{local_id:row.local_id}:{url})}
  })
  const input=parse(InputSchema,{...raw,subject_key:scope.product,assets})
  if(input.target.platform!==scope.platform||input.target.purpose!==scope.entry) fail('WORKSPACE')
  const fingerprint=hash(input)
  return all(p,'input').find(r=>hash(r.input)===fingerprint)||
    insert('input',{project_id:p,created_at:now(),input_id:uid('input'),input})
}
export function inputs(p) {
  const {registry}=project(p)
  return Object.fromEntries(all(p,'input').map(({input_id,input})=>[input_id,{...input,
    assets:input.assets.map(({local_id,role,...a})=>local_id?{...photo(p,registry.find(r=>r.local_id===local_id)),role}:{...a,role})}]))
}

// Presets are read-only. No seed is ever upserted into the merchant's boards.
const json=url=>JSON.parse(readFileSync(url,'utf8'))
const index=new URL('./materials/index.json',import.meta.url)
export function materials(p) {
  const {scope,registry}=project(p)
  const file=json(index)[scope.product]
  if(!file)return {}
  const manifest=json(new URL(file,index))
  const preset=manifest[scope.platform]?.[scope.entry]||{}
  const album=(manifest.album||[]).map(({file,sha256,asset_id,revision,...item})=>{
    const row=registry.find(a=>a.asset_id===asset_id&&a.revision===revision&&a.sha===sha256)
    return {...item,...(row?photo(p,row):register(p,file,asset_id,revision,sha256)),file}
  })
  const {defaults,storyFile,...context}=preset
  const story=storyFile?json(new URL(storyFile,index)):{}
  return {album,order:manifest.order,defaults:{...manifest.defaults,...defaults},...context,...story}
}
