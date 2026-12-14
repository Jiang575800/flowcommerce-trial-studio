import { z } from 'zod'

const text = z.string().min(1).regex(/\S/, '不能为空白')
const id = text
const time = z.number().int().nonnegative()
const length = z.number().int().positive().multipleOf(1000)
const unique = (ids: string[]) => new Set(ids).size === ids.length
const ids = z.array(id).refine(unique, '标识不可重复')
const strings = z.array(text)
export const ImageUrlSchema=z.url({protocol:/^https$/}).refine(value=>{
  try { const u=new URL(value);return !u.username&&!u.password } catch { return false }
},'需使用无用户信息的 HTTPS 地址')
export const LocalIdSchema=z.string().regex(/^img_[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.(?:png|jpg|webp|gif|avif)$/)
// 图片只接收标识、角色和唯一图源。旧版扩展字段在解析时丢弃，不写入新快照。
export const AssetSchema=z.object({
  asset_id:id,revision:text,role:z.enum(['core','detail']),
  url:ImageUrlSchema.optional(),local_id:LocalIdSchema.optional(),
  // 已保存的远程图在编辑器中用快照引用回传。只在服务端还原原地址。
  source_input_id:id.optional(),
}).refine(a=>[a.url,a.local_id,a.source_input_id].filter(Boolean).length===1,
  '每张图须且只能有一个来源（HTTPS 地址、本地图片或已有快照）')
export const FactKindSchema=z.enum(['top_highlight','selling_point','feature','use_case','other'])
export const FactSchema=z.strictObject({fact_id:id,text,kind:FactKindSchema.optional()})
const target=z.strictObject({
  platform:z.enum(['amazon','tiktok']),purpose:z.enum(['listing','promotion']),
  market:text,language:text,aspect_ratio:z.enum(['16:9','9:16']),duration_ms:length,
})
const baseInput=z.strictObject({
  subject_key:text,product_title:text,product_info:z.record(text,z.string()),
  facts:z.array(FactSchema),assets:z.array(AssetSchema),target,
  visual_brief:text.optional(),focus:text.optional(),avoid:text.optional(),creative_notes:text.optional(),
})
const uniqueReferences=(value:z.infer<typeof baseInput>|z.infer<typeof draftFields>,ctx:z.RefinementCtx)=>{
  if(!unique(value.assets.map(a=>a.asset_id))) ctx.addIssue({code:'custom',path:['assets'],message:'图片 ID 必须唯一'})
  if(!unique(value.facts.map(f=>f.fact_id))) ctx.addIssue({code:'custom',path:['facts'],message:'事实 ID 必须唯一'})
}
// 草稿允许未填写的必填控件。保存快照、生成分镜仍走严格的 InputSchema。
const draftFields=baseInput.extend({
  subject_key:z.string(),product_title:z.string(),facts:z.array(FactSchema.extend({text:z.string()})),
  target:target.extend({
    platform:target.shape.platform.or(z.literal('')),purpose:target.shape.purpose.or(z.literal('')),
    aspect_ratio:target.shape.aspect_ratio.or(z.literal('')),market:z.string(),language:z.string(),duration_ms:z.number().nullable(),
  }),
  visual_brief:z.string().optional(),focus:z.string().optional(),avoid:z.string().optional(),creative_notes:z.string().optional(),
})
export const InputDraftSchema=draftFields.superRefine(uniqueReferences)
export type InputDraft=z.infer<typeof InputDraftSchema>
export type Fact=z.infer<typeof FactSchema>
export type FactKind=z.infer<typeof FactKindSchema>
export const InputSchema=baseInput.superRefine(uniqueReferences)
export const ShotSchema = z.strictObject({
  shot_id: id, duration_ms: length, title: text, goal: text, fact_ids: ids, reference_ids: ids,
  scene: text, composition: text, camera: text, initial_state: text,
  beats: z.array(z.strictObject({ at_ms: time, action: text })).min(1),
  final_state: text, continuity: text, join_next: z.enum(['must','prefer','free','break']),
  constraints: strings, acceptance: strings,
})
export const CueSchema = z.strictObject({ cue_id: id, shot_id: id, in_ms: time, out_ms: time, text })
export const CreativeSchema = z.strictObject({
  title: text, global_visual: text, shots: z.array(ShotSchema).min(1),
  subtitles: z.array(CueSchema), warnings: strings,
})
export const EditableSchema = ShotSchema.omit({shot_id:true, duration_ms:true}).keyof()
const lockedFields=z.array(z.strictObject({shot_id:id,field:EditableSchema}))
  .refine(rows=>unique(rows.map(x=>JSON.stringify([x.shot_id,x.field]))),'字段锁不可重复')
export type FieldLock=z.infer<typeof lockedFields>[number]
export const PatchSchema = z.strictObject({
  base_board_id:id, target_shot_ids:ids,
  changes:z.array(z.strictObject({shot_id:id,field:EditableSchema,value:z.json(),reason:text})),
  global_visual:z.strictObject({value:text,reason:text}).optional(),
  conflicts:strings, questions:strings,
  related:z.array(z.strictObject({shot_id:id,reason:text})),
  requires_global:z.boolean().optional(),
})
export const DraftSchema = z.strictObject({
  input_id:id, requirements:z.string(), parent_board_id:id.optional(), video_id:id.optional(),
})
export const ProposalSchema = z.strictObject({
  feedback:text, shot_ids:ids.default([]), allowed_fields:z.array(EditableSchema).refine(unique,'字段不可重复').default([]),
  video_id:id.optional(), at_ms:time.optional(), global:z.boolean().default(false),
})
export const ScratchRef=z.strictObject({scratch_id:z.uuid(),revision:z.number().int().positive()})
const revision = {base_hash:text,video_id:id.optional(),feedback_id:id.optional(),scratch:ScratchRef.optional()}
export const RevisionSchema = z.union([
  z.strictObject({...revision,reviewed_ids:ids.optional(),creative:CreativeSchema,input_id:id.optional(),locked_shot_ids:ids.optional(),locked_fields:lockedFields.optional()}),
  z.strictObject({...revision,patch:PatchSchema,proposal_id:id}),
])
export const NgModelSchema=z.enum(['ng-h3-dto','doubao-seedance-2-5'])
export const RouterModelSchema=z.enum(['bytedance/seedance-2.5','bytedance/seedance-2.5-flash'])
export const ModelSchema=z.enum([...RouterModelSchema.options,...NgModelSchema.options])
export const defaultVideoModel=RouterModelSchema.enum['bytedance/seedance-2.5']
export const capabilities = {
  'bytedance/seedance-2.5': {min:4,max:30,step:1,resolution:'720p',ratios:['16:9','9:16'],maxImages:30},
  'bytedance/seedance-2.5-flash': {min:4,max:30,step:1,resolution:'720p',ratios:['16:9','9:16'],maxImages:10},
  'ng-h3-dto': {min:3, max:30, step:1, resolution:'768p', ratios:['16:9','9:16'], maxImages:9},
  'doubao-seedance-2-5': {min:4, max:30, step:1, resolution:'720p', ratios:['16:9','9:16'], maxImages:9},
} as const
const router={provider:'openrouter',name:'OpenRouter',path:'/api/v1/videos'} as const
const ng={provider:'ng',name:'拟光',path:'/v1/video/generations'} as const
export const videoProfiles={
  'bytedance/seedance-2.5':{...router,label:'Seedance 2.5',resolutions:['480p','720p','1080p']},
  'bytedance/seedance-2.5-flash':{...router,label:'Seedance 2.5 Flash',resolutions:['480p','720p']},
  'ng-h3-dto':{...ng,label:'ng-h3-dto',resolutions:['768p']},
  'doubao-seedance-2-5':{...ng,label:'Seedance 2.5',resolutions:['720p']},
} satisfies Record<z.infer<typeof ModelSchema>,{provider:'ng'|'openrouter';name:string;path:string;label:string;resolutions:string[]}>
export const videoLabel=(model:Model)=>videoProfiles[model].name+' / '+videoProfiles[model].label
export const TrialSchema=z.strictObject({shot_id:id,confirmation_id:id})
export const RouterSendSchema=z.strictObject({
  model:RouterModelSchema,prompt:text,duration:z.number().int().positive(),aspect_ratio:z.enum(['16:9','9:16']),
  resolution:text,generate_audio:z.literal(false),
  input_references:z.array(z.strictObject({type:z.literal('image_url'),image_url:z.strictObject({url:text})})).min(1),
})
export type RouterBody=z.infer<typeof RouterSendSchema>
export const RouterStatus=z.enum(['pending','in_progress','completed','failed','cancelled','expired'])
export const RouterJob=z.object({
  id:z.string().regex(/^[a-zA-Z0-9_-]+$/),status:RouterStatus,polling_url:z.string().nullish(),
  generation_id:z.string().regex(/^[a-zA-Z0-9_.:-]+$/).nullish(),unsigned_urls:z.array(z.string()).nullish(),
  progress:z.number().min(0).max(100).nullish(),expires_at:z.number().int().nullish(),
  status_detail:z.enum(['submitting','queued_at_provider','generating','finalizing']).nullish(),
  usage:z.object({cost:z.number().nonnegative().nullish(),is_byok:z.boolean().nullish()}).nullish(),
  error:z.union([z.string(),z.object({message:z.string().optional()})]).nullish(),
})
export const PlanSchema = z.strictObject({
  model: ModelSchema, resolution: text, source_video_id:id.nullable().optional(), base_video_id:id.nullable().optional(), force_shot_ids: ids.optional(),
})
export const ConfirmSchema = z.strictObject({board_id:id, plan_hash:text, confirmed:z.literal(true)})
export const RetrySchema = z.strictObject({
  stage:z.enum(['units','assembly','query','download']), unit_ids:ids, confirmed:z.literal(true),
}).refine(v => (v.stage !== 'assembly') === (v.unit_ids.length > 0), '失败组需明确选择，拼接阶段的 unit_ids 必须为空')
export const ReconcileSchema = z.strictObject({
  attempt_id:id, task_id:text, confirmed:z.literal(true),
})
export const FeedbackSchema = z.strictObject({board_id:id, at_ms:time.optional(), shot_ids:ids.default([]), feedback:text})
export const AdoptSchema = z.strictObject({confirmed:z.literal(true)})
export const SendSchema = z.strictObject({
  model:NgModelSchema, prompt:text, duration:z.number().int().positive(), resolution:text,
  ratio:z.enum(['16:9','9:16']), generate_audio:z.literal(false),
  content:z.array(z.strictObject({url:z.url({protocol:/^https$/}),role:z.literal('reference_image')})).min(1).max(9),
})
const chatBlock=z.discriminatedUnion('type',[
  z.strictObject({type:z.literal('text'),text}),
  z.strictObject({type:z.literal('image_url'),image_url:z.strictObject({
    url:z.string().regex(/^data:image\/(?:jpeg|png|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/).or(ImageUrlSchema),
  })}),
])
export const ChatSchema = z.strictObject({
  model:text, stream:z.literal(false), max_tokens:z.number().int().positive(),
  response_format:z.strictObject({type:z.literal('json_object')}),
  messages:z.tuple([
    z.strictObject({role:z.literal('system'),content:text}),
    z.strictObject({role:z.literal('user'),content:z.array(chatBlock).min(3)}),
  ]),
})
export type ChatBlock = z.infer<typeof chatBlock>
export const ChatResponse = z.object({
  model:z.string().optional(),usage:z.looseObject({
    prompt_tokens:time.optional(),completion_tokens:time.optional(),total_tokens:time.optional(),
    prompt_cache_hit_tokens:time.optional(),prompt_cache_miss_tokens:time.optional(),
  }).nullish(),
  choices:z.array(z.object({finish_reason:z.string().nullish(),message:z.object({content:z.string().nullish()})})).min(1),
})
export const TaskCreated = z.object({task_id:text})
export const TaskState = z.object({
  status:z.enum(['queued','running','succeeded','failed','cancelled','expired']),
  progress:z.union([z.string(),z.number()]).nullish(), video_url:z.string().nullish(),
  error:z.object({message:z.string().nullish()}).nullish(),
})
export type Input = z.infer<typeof InputSchema>
export type Asset = z.infer<typeof AssetSchema>
export type Shot = z.infer<typeof ShotSchema>
export type Creative = z.infer<typeof CreativeSchema>
export type Cue = z.infer<typeof CueSchema>
export type Patch = z.infer<typeof PatchSchema>
export type Field = z.infer<typeof EditableSchema>
export type ProposalInput = z.infer<typeof ProposalSchema>
export type PlanInput = z.infer<typeof PlanSchema>
export type Model = z.infer<typeof ModelSchema>
export type GenerationBody = z.infer<typeof SendSchema>
export type Retry = z.infer<typeof RetrySchema>
export type ErrorInfo = {code:string; message:string; field_path:string|null; retryable:boolean; issues?:Issue[]}
export type Issue = {path:string; message:string}
export class Problem extends Error {
  status: number
  info: ErrorInfo
  constructor(code:string, message:string, field:string|null=null, status=422, retryable=false, issues?:Issue[]) {
    super(message)
    this.status=status
    this.info={code,message,field_path:field,retryable,issues}
  }
}
export function parse<T extends z.ZodType>(schema:T, input:unknown, prefix=''):z.infer<T> {
  const result=schema.safeParse(input)
  if (result.success) return result.data
  const issues:Issue[]=result.error.issues.flatMap(issue => {
    if (issue.code==='invalid_union') {
      const group=issue.errors.find(items=>!items.some(i=>i.code==='unrecognized_keys')) ?? issue.errors[0]
      return group.map(i=>({path:[prefix,...issue.path,...i.path].filter(x=>x!=='').join('.'), message:i.message}))
    }
    return [{path:[prefix,...issue.path].filter(x=>x!=='').join('.'),message:issue.message}]
  })
  throw new Problem('VALIDATION_ERROR',issues[0].message,issues[0].path||null,422,false,issues)
}
export function schemaOf(schema:z.ZodType) {
  const {$schema,...shape}=z.toJSONSchema(schema,{io:'input',unrepresentable:'any'})
  return shape
}
