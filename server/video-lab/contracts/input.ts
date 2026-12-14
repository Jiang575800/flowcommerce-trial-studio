import { AssetSchema, type Asset, type InputDraft } from './schemas.ts'

export const emptyDraft:InputDraft={
  subject_key:'',product_title:'',product_info:{},assets:[],facts:[],
  target:{platform:'',purpose:'',market:'',language:'',aspect_ratio:'',duration_ms:null},
}

export const newId=(prefix:'asset'|'rev'|'fact')=>prefix+'_'+crypto.randomUUID()
const object=(x:unknown):x is Record<string,unknown>=>x!==null&&typeof x==='object'&&!Array.isArray(x)

// 图文请求只需要可用于分镜引用的身份字段。位置由快照数组决定。
export function imageIdentity({asset_id,revision,role}:Asset) {
  return {asset_id,revision,role}
}

// 纯 JSON 编辑时，移除旧图片字段后也要立即同步原文。保留商品属性等其他对象的全部内容。
export function imageFields(row:unknown) {
  if(!object(row)||Object.keys(row).every(k=>Object.hasOwn(AssetSchema.shape,k))) return row
  return Object.fromEntries(Object.entries(row).filter(([k])=>Object.hasOwn(AssetSchema.shape,k)))
}

// 只补齐缺失的标识。编辑器立即把新增标识写回 JSON，后续改文案和排序都沿用原值。
export function identifyInput(raw:unknown) {
  if(!object(raw)) return raw
  let changed=false
  function identify(row:unknown,key:string,prefix:Parameters<typeof newId>[0]){
    if(!object(row)||Object.hasOwn(row,key)) return row
    changed=true
    return {...row,[key]:newId(prefix)}
  }
  const facts=Array.isArray(raw.facts)?raw.facts.map(f=>identify(f,'fact_id','fact')):raw.facts
  const assets=Array.isArray(raw.assets)?raw.assets.map(a=>{
    const fields=imageFields(a)
    if(fields!==a) changed=true
    return identify(identify(fields,'asset_id','asset'),'revision','rev')
  }):raw.assets
  if(!changed) return raw
  return {...raw,...(facts!==undefined?{facts}:{}),...(assets!==undefined?{assets}:{})}
}

// 上游可以只提供已收集的字段，其余留给用户确认。保存仍以完整 Input 校验。
export function fillDraft(raw:unknown){
  if(!object(raw)) return raw
  const draft={...emptyDraft,...raw}
  return object(raw.target)?{...draft,target:{...emptyDraft.target,...raw.target}}:draft
}
