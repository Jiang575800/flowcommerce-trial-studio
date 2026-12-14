import { hideInlineImages, type ModelValidation, type PromptMode, type VisionRequestPreview } from '../../contracts/vision.ts'
import { ChatResponse, CreativeSchema, PatchSchema, Problem, parse, type Creative, type Patch } from '../../contracts/schemas.ts'
import type { Recorder } from '../storage/trace.ts'
import { config, requireSettings } from '../config.ts'
import type { Snapshot } from '../../contracts/records.ts'
import { get } from '../storage/db.ts'
import { visionRequest } from './vision.ts'
import { exampleIdPath } from './templates.ts'
import { providerJSON } from './http.ts'

const path='/chat/completions'
type Outputs={draft:Creative;patch:Patch}
export type StoryboardCall={mode:PromptMode;snapshot:Snapshot;params:object}

// 预览与正式请求只组装一次。调用方必须显式选择发送，wire 永远不会交给路由或 Recorder。
async function prepare({mode,snapshot,params}:StoryboardCall){
  const encoded=await visionRequest(mode,snapshot,params,id=>get(snapshot.project_id,'input',id).input.assets)
  const preview:VisionRequestPreview={method:'POST',path,sent:false,
    headers:{Authorization:'[已隐藏]','Content-Type':'application/json'},body:encoded.traceBody}
  return {encoded,preview}
}
export async function previewRequest(call:StoryboardCall) {
  return (await prepare(call)).preview
}

// 校验失败时也能从 shots.N、changes.N、字幕引用等路径定位模型原文中的镜头。
function issueShots(value:unknown,error:unknown) {
  if(!(error instanceof Problem)||!value||typeof value!=='object') return []
  const rows=value as Record<string,unknown>
  const paths=error.info.issues?.map(i=>i.path)??[error.info.field_path]
  const ids=paths.flatMap(path=>{
    const match=path?.match(/^(shots|changes|related|subtitles|target_shot_ids)\.(\d+)(?:\.|$)/)
    if(!match)return []
    const list=rows[match[1]]
    const item=Array.isArray(list)?list[Number(match[2])]:undefined
    const id=match[1]==='target_shot_ids'?item:item?.shot_id
    return typeof id==='string'?[id]:[]
  })
  return [...new Set(ids)]
}

// 原始正文、finish_reason 和完整 usage 沿用 response.body。阶段结果独立保存，
// 防止流程返回 Board 或 Proposal 时将解析、校验记录一并覆盖。缺省表示尚未执行。
export function acceptCompletion<M extends PromptMode,T>(mode:M,data:unknown,note:Recorder,accept:(value:Outputs[M])=>T):T {
  const parsed=ChatResponse.safeParse(data)
  if(!parsed.success) throw new Problem('UPSTREAM_FORMAT','无法读取 DeepSeek 返回的正文','choices.0.message.content',502,true)
  const {message,finish_reason}=parsed.data.choices[0]
  const text=message.content
  if(finish_reason==='length') throw new Problem('OUTPUT_TRUNCATED','分镜输出被截断，请缩短要求后重试','choices.0.finish_reason',502,true)
  if(finish_reason && finish_reason!=='stop') throw new Problem('OUTPUT_INTERRUPTED','模型未正常结束 '+finish_reason,'choices.0.finish_reason',502,true)
  if(!text?.trim()) throw new Problem('OUTPUT_EMPTY','模型返回了空正文，请检查要求后手动重试','choices.0.message.content',502,true)
  if(hideInlineImages(text)!==text)
    throw new Problem('OUTPUT_IMAGE','分镜正文中含内联图片，请只返回素材 ID。','choices.0.message.content',502,true)
  const validation:ModelValidation={}
  try {
    try {validation.parsed=JSON.parse(text);validation.json=true}
    catch {
      validation.json=false
      throw new Problem('OUTPUT_JSON','正文不是完整 JSON，请查看原文并手动重试','choices.0.message.content',502,true)
    }
    validation.schema=false
    const result=parse(mode==='draft'?CreativeSchema:PatchSchema,validation.parsed) as Outputs[M]
    validation.schema=true
    validation.business=false
    if('shots' in result){
      const path=exampleIdPath(result)
      if(path)throw new Problem('EXAMPLE_ID','返回内容含教学样例编号，请使用当前商品与分镜的真实引用。',path)
    }
    const accepted=accept(result)
    validation.business=true
    return accepted
  } catch(e) {
    const ids=issueShots(validation.parsed,e)
    if(ids.length) note({shot_ids:ids})
    throw e
  } finally {
    note({validation})
  }
}

export async function createJSON<M extends PromptMode,T>(call:StoryboardCall & {mode:M},note:Recorder,accept:(value:Outputs[M])=>T) {
  const {encoded,preview}=await prepare(call)
  note({request:preview})
  requireSettings('deepseek')
  const data=await providerJSON({...config.deepseek,path,encoded,ms:180000},note)
  return acceptCompletion(call.mode,data,note,accept)
}
