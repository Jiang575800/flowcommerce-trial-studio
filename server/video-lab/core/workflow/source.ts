import type { Board, Video } from '../../contracts/records.ts'
import { lineage, locateTime } from '../../contracts/comparison.ts'
import { Problem } from '../../contracts/schemas.ts'
import { get } from '../storage/db.ts'

// 只接受当前分镜自己的成片或已绑定的历史分支，不能拿任意复用来源改写比较基准。
export function origin(p:string,board:Board,videoId?:string|null) {
  const root=lineage(board,id=>get(p,'board',id))
  const source=videoId||root.source_video_id
  if(!source) return {baseline:root}
  const video=get(p,'video',source)
  if(video.board_id!==board.board_id&&source!==root.source_video_id)
    throw new Problem('SOURCE_MISMATCH','来源成片与分镜分支不匹配','video_id',409)
  const run=get(p,'run',video.run_id),plan=get(p,'plan',run.plan_id)
  const baseline=get(p,'board',video.board_id)
  if(run.video_id!==source||run.board_id!==video.board_id||plan.board_id!==video.board_id||plan.input_id!==baseline.input_id)
    throw new Problem('SOURCE_MISMATCH','成片、运行、分镜与输入快照的关联不一致','video_id',409)
  return {baseline,video,plan}
}

export function timeHint(video:Video,at?:number) {
  if(at===undefined) return
  const p=video.project_id,plan=get(p,'plan',get(p,'run',video.run_id).plan_id)
  const hint=locateTime(video,plan,at)
  if(!hint) throw new Problem('FEEDBACK_TIME','时间标记超出成片实测范围','at_ms')
  return hint
}
