import { assertShots } from '../../contracts/creative.ts'
import { timeHint } from './source.ts'
import { AdoptSchema, FeedbackSchema, Problem, parse } from '../../contracts/schemas.ts'
import { get, insert, save } from '../storage/db.ts'
import { type Context, observe } from '../storage/trace.ts'
import { uid, now } from '../common.ts'

export function review(ctx:Context,id:string,raw:unknown,adopting:boolean) {
  const p=ctx.p,video=get(p,'video',id),{run_id,board_id}=video
  const run=get(p,'run',run_id)
  return observe(ctx,'审片',adopting?'采用成片':'记录反馈',raw,{board_id,video_id:id,run_id,plan_id:run.plan_id},note=>{
    if(adopting) {
      parse(AdoptSchema,raw)
      const project=get(p,'project',p)
      note({changes:{before:project.adopted_video_id,after:id}})
      save('project',{...project,adopted_video_id:id})
      return {adopted_video_id:id}
    }
    const body=parse(FeedbackSchema,raw)
    if(body.board_id!==board_id) throw new Problem('SOURCE_MISMATCH','请确认分镜与成片的对应关系','board_id',409)
    assertShots(get(p,'board',board_id).creative,body.shot_ids,'shot_ids')
    const hint=timeHint(video,body.at_ms)
    note({unit_id:hint?.unit_id,shot_ids:body.shot_ids})
    return insert('feedback',{...body,...hint,feedback_id:uid('feedback'),created_at:now(),project_id:p,video_id:id},id)
  })
}
