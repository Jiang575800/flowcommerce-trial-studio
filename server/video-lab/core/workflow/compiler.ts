import { videoProfiles, type Asset, type Input, type Shot, type Creative, type Model } from '../../contracts/schemas.ts'
import { hash } from '../common.ts'

export const compilerVersion=(model:Model)=>videoProfiles[model].provider==='ng'?'ng-reference-v1':'openrouter-reference-v1'
type Settings={model:Model;resolution:string;provider:string}
const sec=(ms:number)=>String(ms/1000)+'秒'
export function compile(input:Input,c:Creative,shots:Shot[],images:Asset[],settings:Settings) {
  let time=0
  const windows=shots.map(s=>{
    const start_ms=time
    time+=s.duration_ms
    return {shot_id:s.shot_id,start_ms,end_ms:time}
  })
  const ratio=input.target.aspect_ratio
  const refs=images.map(({asset_id,revision})=>({asset_id,revision}))
  const numberFor=(id:string)=>'图'+(images.findIndex(a=>a.asset_id===id)+1)
  // Never serialize the creative, billing, captions or local identifiers into the provider prompt.
  const directions=images.map((a,i)=>'图'+(i+1)+' 用于'+(a.role==='core'?'保持商品原物整体外观':'核对局部细节'))
  const lines=[
    '按 '+ratio+' 拍摄。参考'+directions.join('；')+'。严格保留原物可核实的外观特征，不添加未经证实的部件、尺寸、效果或商标。忽略所有参考图原背景。',
    '全片外观、布景、光线与摄影风格：'+c.global_visual,
  ]
  shots.forEach((s,i)=>{
    const {start_ms,end_ms}=windows[i]
    lines.push([
      sec(start_ms)+' 至 '+sec(end_ms)+'。'+s.goal,
      s.reference_ids.length?'本段参照 '+s.reference_ids.map(numberFor).join('、'):'',
      '场景：'+s.scene,'初态：'+s.initial_state,'构图：'+s.composition,'机位与运动：'+s.camera,
      ...s.beats.map(b=>sec(start_ms+b.at_ms)+'，'+b.action),
      '末态：'+s.final_state,'衔接：'+s.continuity,s.constraints.length?'限制：'+s.constraints.join('、'):'',
    ].filter(Boolean).join('。'))
  })
  lines.push('依序完成以上动作。画面不叠加字幕。')
  const prompt=lines.join('\n')
  const visual_hash=hash({
    shots:shots.map(({title,acceptance,join_next,...visual})=>visual),global_visual:c.global_visual,
    ordered_refs:refs,prompt,requested_ms:time,ratio,...settings,compilerVersion:compilerVersion(settings.model),
  })
  return {visual_hash,local_windows:windows,ordered_refs:refs,prompt}
}
