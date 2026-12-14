import type { Asset } from './schemas.ts'

// 仅可追溯元数据。无 API 密钥、磁盘路径、图片内容或实际地址。
export type VisionImage=Pick<Asset,'asset_id'|'revision'|'role'> & {
  order:number; source_input_id?:string
} & (
  | {transport:'Base64';mime:string;width:number;height:number;bytes:number;sha256:string}
  | {transport:'HTTPS';url_sha256:string}
)
export type PromptMode='draft'|'patch'
// 本地追溯字段不进供应商请求，旧记录可能没有版本和策略。
export type VisionPreview={
  prompt_version?:string;mode?:PromptMode;strategy?:string
  model:string; body_bytes:number; image_count:number; max_tokens:number; stream:false; response_format:{type:'json_object'}
  messages:[{role:'system';content:string},{role:'user';content:(
    {type:'text';text:string}|{type:'image_url';image_url:VisionImage}
  )[]}]
}

export type VisionRequestPreview={
  method:'POST';path:string;headers:Record<string,string>;sent:false;body:VisionPreview
}
export type ModelValidation={
  json?:boolean;schema?:boolean;business?:boolean;parsed?:unknown
}

// 包含服务端错误回显中的 JSON 转义斜杠。传输中的 image_url 不经过此函数。
export function hideInlineImages(text:string) {
  return text.replace(/data:image[\\/]+[\w.+-]+;base64,[\w+/=\\-]*/gi,'[内联图片已隐藏]')
}
