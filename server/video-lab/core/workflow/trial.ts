import { parse, Problem, TrialSchema } from '../../contracts/schemas.ts'
import { now, uid } from '../common.ts'
import { atomic, get, insert } from '../storage/db.ts'
import { begin, type Context } from '../storage/trace.ts'
import { newBoard } from './boards.ts'
import { requireConfirmation } from './edits.ts'

// Separate project and confirmation. A full-length source can never be submitted via this plan.
export function singleShotTrial(ctx:Context,id:string,raw:unknown){
  const {shot_id,confirmation_id}=parse(TrialSchema,raw)
  const source=get(ctx.p,'board',id)
  requireConfirmation(source,confirmation_id)
  const {shots,subtitles}=source.creative
  const i=shots.findIndex(s=>s.shot_id===shot_id),shot=shots[i]
  if(!shot)throw new Problem('SHOT_NOT_FOUND','请指定来源分镜中的一个镜头。','shot_id')
  if(source.locked_shot_ids.includes(shot_id)||shot.join_next==='must'||shots[i-1]?.join_next==='must')
    throw new Problem('TRIAL_SCOPE','镜头已锁定或必须与相邻镜头连组，不能单独试片。','shot_id',409)
  const input=get(ctx.p,'input',source.input_id).input
  const trial={project_id:ctx.p,board_id:id,input_id:source.input_id,shot_id,duration_ms:shot.duration_ms}
  const project_id=uid('project'),input_id=uid('input'),created_at=now()
  return atomic(()=>{
    insert('project',{project_id,created_at,subject_key:input.subject_key,adopted_video_id:null,trial})
    insert('input',{project_id,input_id,created_at,input:{...input,target:{...input.target,duration_ms:shot.duration_ms}}})
    const board=newBoard(project_id,input_id,{...source.creative,shots:[{...shot,join_next:'free'}],
      title:'单镜试片 · '+shot_id+' · '+shot.title,subtitles:subtitles.filter(c=>c.shot_id===shot_id)},
      'manual',{fields:source.locked_fields?.filter(f=>f.shot_id===shot_id)})
    const result={project_id,input_id,board_id:board.board_id}
    begin({p:project_id,request_id:ctx.request_id},'编译','从已确认分镜创建单镜试片',trial,
      {input_id,board_id:board.board_id,shot_ids:[shot_id]}).finish(result)
    return result
  })
}
