import { createHash } from 'node:crypto'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Board } from '../../server/video-lab/contracts/records.ts'
import type { Creative, Input, Shot } from '../../server/video-lab/contracts/schemas.ts'
import { emptyDraft } from '../../server/video-lab/contracts/input.ts'

// 仅由独立测试进程加载。先切换临时目录，再导入配置和 SQLite，多次运行不触碰工作台资料。
export const original=process.cwd()
const folder=mkdtempSync(join(realpathSync(tmpdir()),'flow-lab-test-'))
process.chdir(folder)
process.env.FC_VIDEO_LAB_DATA_DIR=join(folder,'data')
process.env.NIGUANG_API_KEY=''
process.env.DEEPSEEK_API_KEY=''
process.env.NG_API_KEY=''
process.env.OPENROUTER_API_KEY=''
export const cleanup=()=>{process.chdir(original);rmSync(folder,{force:true,recursive:true})}
const {config}=await import('../../server/video-lab/core/config.ts')
if(config.dbDir!==join(folder,'data')) throw new Error('测试存储未隔离')
const {insert}=await import('../../server/video-lab/core/storage/db.ts')
const {makePlan}=await import('../../server/video-lab/core/workflow/plan.ts')
export const p='test', ctx={p,request_id:'test-only'}
export const meta={project_id:p,created_at:new Date().toISOString()}
export const options={model:'ng-h3-dto',resolution:'768p'} as const
export function shot(i:number):Shot{
  return {shot_id:'t'+i,title:'T'+i,goal:'g',scene:'s',fact_ids:[],reference_ids:[],duration_ms:3000,
    composition:'f',camera:'c',initial_state:'i',beats:[{at_ms:0,action:'a'}],final_state:'e',
    continuity:'c',join_next:'free',constraints:[],acceptance:[]}
}
// 不导入商品。仅设置算法需要的目标约束，图片地址为不可路由的标识，不发网络请求。
export const input:Input={...emptyDraft,target:{platform:'amazon',purpose:'listing',aspect_ratio:'16:9',duration_ms:18000,market:'',language:''},
  assets:[{asset_id:'a',role:'core',revision:'1',url:'https://test.invalid/a'},{asset_id:'b',role:'detail',revision:'1',url:'https://test.invalid/b'}]}
export const creative:Creative={title:'T',global_visual:'v',warnings:[],subtitles:[],shots:Array.from({length:6},(_,i)=>shot(i))}
creative.shots[0].reference_ids=['b']
insert('project',{...meta,subject_key:input.subject_key,adopted_video_id:null})
insert('input',{...meta,input_id:'input',input})
export const board:Board=insert('board',{...meta,board_id:'root',parent_board_id:null,source_video_id:null,
  input_id:'input',creative,locked_shot_ids:[],content_hash:'root-hash',source:'manual'},'input')
export const originalPlan=insert('plan',makePlan(board,options),board.board_id)
export const run=insert('run',{...meta,run_id:'initial',board_id:board.board_id,plan_id:originalPlan.plan_id,
  confirmed_at:meta.created_at,video_id:'v',status:'succeeded',pending:[],plan_hash:originalPlan.plan_hash},originalPlan.plan_id)
// 字节串仅检查文件完整性，不是可播放素材。无需生成任何媒体或连接供应商。
const segments=originalPlan.units.map((u,i)=>{
  const bytes=Buffer.from('sha-'+i),file_key='check-'+i
  writeFileSync(join(config.dbDir,file_key),bytes)
  const clip=insert('clip',{...meta,file_key,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),
    clip_id:'c'+i,attempt_id:'a'+i,run_id:run.run_id,unit_id:u.unit_id,visual_hash:u.visual_hash,
    subject_key:input.subject_key,width:0,height:0,measured_ms:6100})
  return {clip_id:clip.clip_id,unit_id:u.unit_id,start_ms:i*6100,end_ms:(i+1)*6100}
})
export const video=insert('video',{...meta,video_id:'v',run_id:run.run_id,board_id:board.board_id,segments,
  measured_ms:segments.length*6100,file_key:'unused',bytes:0,sha256:'',width:0,height:0},run.run_id)
export const fromVideo={...options,source_video_id:video.video_id}
