import { CreativeSchema, PatchSchema, ShotSchema, schemaOf, type Creative, type Field, type Input } from '../../contracts/schemas.ts'
import type { PromptMode } from '../../contracts/vision.ts'
import { audit, demonstration, director, editingGuide, planning, revision, strategies, writing } from './promptSections.ts'

export const promptVersion='storyboard-v0.9.1'

// 单镜样例取自常春藤第三镜。独立闭合时末镜为 free，字幕时间相对本镜。
export const ivyExample:Creative=CreativeSchema.parse({
  title:'窗角的支点',
  global_visual:'仿真常春藤，保持叶形与叶柄连接位置一致。暖白窗框，窗外侧光，写实固定机位。',
  shots:[{
    shot_id:'EX-S3',duration_ms:4000,title:'越过钩尖后松手',
    goal:'手离开后，布景钩仍从下方托住绿藤。',
    fact_ids:['EX-F2'],reference_ids:['EX-DETAIL'],
    scene:'暖白窗框右上角固定一个开口向上的浅色布景钩。',
    composition:'近景，钩口居中偏左，裸茎和右侧捏点同框，白墙衬出间隙。',
    camera:'与钩同高，侧前方固定，看清槽口。',
    initial_state:'上段搭在窗沿。右手拇指与食指在钩尖右侧捏住两叶间的茎，藤尾垂下。',
    beats:[
      {at_ms:0,action:'抬起裸茎高过钩尖，上段保持不动。'},
      {at_ms:1000,action:'右手向窗框送，茎越过钩尖向下落槽，指腹留在钩口右侧。'},
      {at_ms:2200,action:'两指张开，指腹和茎之间露出白墙，手向右撤。'},
      {at_ms:3000,action:'保持无手近景，藤茎搭在槽底，下方叶片轻摆趋稳。'},
    ],
    final_state:'手离画，槽底和茎的接触处清晰可见。',
    continuity:'上沿藤段位置不变，同一根茎经右上角支点沿竖框垂下。',
    join_next:'free',constraints:['茎不能穿过钩身','布景钩不可表现为商品附件'],
    acceptance:['茎从钩尖上方越过并落槽','手退出后钩仍固定且托住茎'],
  }],
  subtitles:[{cue_id:'EX-C1',shot_id:'EX-S3',in_ms:0,out_ms:1800,text:'Faux Ivy Garland'}],
  warnings:[],
})

// 示例和拦截规则同源，仅核对编号位置，避免把商品文案中偶合的字符串当成引用。
const exampleIds=new Set([
  ...ivyExample.shots.flatMap(s=>[s.shot_id,...s.fact_ids,...s.reference_ids]),
  ...ivyExample.subtitles.map(s=>s.cue_id),
])
export function exampleIdPath(c:Creative){
  for(const [i,shot] of c.shots.entries()){
    if(exampleIds.has(shot.shot_id))return 'shots.'+i+'.shot_id'
    for(const key of ['fact_ids','reference_ids'] as const){
      const j=shot[key].findIndex(id=>exampleIds.has(id))
      if(j>=0)return 'shots.'+i+'.'+key+'.'+j
    }
  }
  for(const [i,cue] of c.subtitles.entries()){
    if(exampleIds.has(cue.cue_id))return 'subtitles.'+i+'.cue_id'
    if(exampleIds.has(cue.shot_id))return 'subtitles.'+i+'.shot_id'
  }
}

const creativeSchema=JSON.stringify(schemaOf(CreativeSchema))
const shotSchema=JSON.stringify(schemaOf(ShotSchema))
const patchSchema=JSON.stringify(schemaOf(PatchSchema))

export function buildPrompt(mode:PromptMode,target:Input['target'],options:{allowed_fields?:Field[];global?:boolean}={}){
  const meta={mode,prompt_version:promptVersion}
  if(mode==='patch'){
    return {meta,system:[
      '[A · 共用导演规则]',director,
      '[D · 只在获准字段内应用以下写法]',editingGuide(options.allowed_fields??[],!!options.global),
      '[G · 局部修订]',revision,
      '[Shot JSON Schema · 仅供核对字段值]',shotSchema,
      '[Patch JSON Schema · 唯一返回契约]',patchSchema,
    ].join('\n\n')}
  }
  const {platform,purpose}=target
  const strategy=platform+' × '+purpose
  return {meta:{...meta,strategy},system:[
    '[A · 共用导演规则]',director,
    '[B · 选题与创作]',planning,
    '[C · '+strategy+']',strategies[platform][purpose],
    '[D · 逐镜拍摄说明]',writing,
    '[E · 跨品类写作样例]',demonstration,
    '[单镜 Creative JSON 示例]',
    '示例仅演示结构。假定本例总时长为 4000 毫秒，EX-F2 是可自然垂下的事实，EX-DETAIL 是茎段局部图。EX- 编号只属于样例，禁止复制。请依据本次实际商品重新选择内容、道具、镜数、时长、语言和真实引用。',
    JSON.stringify(ivyExample),
    '[F · 完整输出与自检]',audit,
    '[Creative JSON Schema · 唯一返回契约]',creativeSchema,
  ].join('\n\n')}
}
