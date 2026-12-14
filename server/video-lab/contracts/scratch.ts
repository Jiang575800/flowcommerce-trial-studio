import { z } from 'zod'
import { EditableSchema, ShotSchema, CueSchema, CreativeSchema } from './schemas.ts'

// 编辑中允许空文案、零镜头、空时间框和未对齐的时长。正式保存仍走 CreativeSchema。
const text=z.string(), strings=z.array(text)
const number=z.number().nullable().transform(n=>n??NaN)
const shot=ShotSchema.extend({
  title:text,goal:text,duration_ms:number,scene:text,composition:text,camera:text,initial_state:text,
  beats:z.array(z.strictObject({at_ms:number,action:text})),final_state:text,continuity:text,
  constraints:strings,acceptance:strings,
})
const creative=CreativeSchema.extend({
  title:text,global_visual:text,shots:z.array(shot),warnings:strings,
  subtitles:z.array(CueSchema.extend({text,in_ms:number,out_ms:number})),
})
export const ScratchData=z.strictObject({
  edit:z.strictObject({id:text,input_id:text,creative,locks:strings,
    fieldLocks:z.array(z.strictObject({shot_id:text,field:EditableSchema}))}),
  advice:text,requirements:text,authShots:strings,fields:z.array(EditableSchema),globalEdit:z.boolean(),
  atMs:z.number().optional(),video_id:text.optional(),feedback_id:text.optional(),
})
export type ScratchContent=z.infer<typeof ScratchData>
export const ScratchWrite=z.strictObject({
  scratch_id:z.uuid(),revision:z.number().int().nonnegative(),project_id:text,
  board_id:text,base_hash:text,input_id:text,data:ScratchData,
})
export type ScratchWrite=z.infer<typeof ScratchWrite>
export type Scratch=ScratchWrite & {updated_at:string}
