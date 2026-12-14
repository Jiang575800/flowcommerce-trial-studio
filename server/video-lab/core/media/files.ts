import { createHash } from 'node:crypto'
import { closeSync, createWriteStream, mkdirSync, openSync, readSync, renameSync, statSync, unlinkSync } from 'node:fs'
import { dirname, resolve, sep } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { config, requireSettings } from '../config.ts'
import { Problem } from '../../contracts/schemas.ts'
import type { Clip, Frozen, Media, Video, Attempt } from '../../contracts/records.ts'
import { now, uid } from '../common.ts'
import { sizeLimit } from './remote.ts'
import { videoAdapter } from '../providers/video.ts'

const exec=promisify(execFile)
export function filePath(key:string) {
  const path=resolve(config.dbDir,key)
  if(!path.startsWith(config.dbDir+sep)) throw new Problem('FILE_PATH','素材路径无效')
  return path
}
function digest(path:string) {
  const fd=openSync(path,'r'), chunk=Buffer.allocUnsafe(1024*1024), sha=createHash('sha256')
  try {
    let n
    while((n=readSync(fd,chunk))>0) sha.update(chunk.subarray(0,n))
    return sha.digest('hex')
  } finally {closeSync(fd)}
}
export function intact(file:Media) {
  try {
    const path=filePath(file.file_key)
    return statSync(path).size===file.bytes && digest(path)===file.sha256
  } catch {return false}
}
async function tool(command:string,args:string[],stage:string) {
  try {
    const {stdout}=await exec(command,args,{encoding:'utf8',timeout:1800000,maxBuffer:4*1024*1024})
    return stdout
  } catch(e) {
    const err=e as {stderr?:string;code?:string}
    const detail=err.stderr?.split('\n').find(s=>s.trim()&&!s.includes('/')&&!s.includes('file:'))
    throw new Problem('MEDIA_'+stage,stage+' 失败'+(detail?' · '+detail.slice(0,300):'，请核对源文件和媒体工具'),null,422,true)
  }
}
async function inspect(path:string,ratio:string) {
  const data=JSON.parse(await tool(config.ffprobe,['-v','error','-protocol_whitelist','file,pipe',
    '-select_streams','v:0','-show_entries','stream=width,height,duration,display_aspect_ratio,avg_frame_rate:stream_side_data=rotation:format=duration',
    '-of','json',path],'PROBE'))
  const track=data.streams?.[0]
  if(!track?.width||!track.height) throw new Problem('VIDEO_TRACK','没有可用的视频轨')
  const rotated=Math.abs(Number(track.side_data_list?.[0]?.rotation??0))%180===90
  const width=Number(rotated?track.height:track.width), height=Number(rotated?track.width:track.height)
  const [a,b]=ratio.split(':').map(Number)
  const [dw,dh]=String(track.display_aspect_ratio).split(':').map(Number)
  const aspect=dw&&dh?(rotated?dh/dw:dw/dh):width/height
  const measured_ms=Math.round((Number(track.duration)||Number(data.format?.duration))*1000)
  if(!Number.isSafeInteger(measured_ms)||measured_ms<=0) throw new Problem('VIDEO_LENGTH','实测时长无效')
  if(Math.abs(aspect/(a/b)-1)>0.02) throw new Problem('VIDEO_RATIO','视频显示比例与目标 '+ratio+' 不一致')
  await tool(config.ffmpeg,['-nostdin','-v','error','-xerror','-protocol_whitelist','file,pipe','-i',path,
    '-map','0:v:0','-an','-f','null','-'],'DECODE')
  const [num,den]=String(track.avg_frame_rate).split('/').map(Number)
  return {measured_ms,width,height,fps:den?num/den:undefined,bytes:statSync(path).size,sha256:digest(path)}
}
function paths(f:Frozen,name:string) {
  const file_key=[f.project_id,f.board.board_id,f.run_id,name+'.mp4'].join('/')
  const dest=filePath(file_key)
  mkdirSync(dirname(dest),{recursive:true,mode:0o700})
  return {file_key,dest,temp:dest+'.partial.mp4'}
}
export async function download(f:Frozen,attempt:Attempt,url:string):Promise<Clip> {
  requireSettings('media')
  const clip_id=uid('clip'), unit=f.plan.units.find(u=>u.unit_id===attempt.unit_id)!
  const {file_key,temp,dest}=paths(f,attempt.attempt_id+'-'+clip_id)
  const source=await videoAdapter(f.plan.model).stream(attempt.task_id!,url)
  let meta
  try {
    await pipeline(source,sizeLimit(2*1024**3),createWriteStream(temp,{flags:'wx',mode:0o600}))
    meta=await inspect(temp,f.snapshot.input.target.aspect_ratio)
    renameSync(temp,dest)
  } catch(e){
    // The temporary file belongs only to this new clip UUID. Never remove a registered clip.
    try{unlinkSync(temp)}catch{}
    if(e instanceof Problem)throw e
    throw new Problem('DOWNLOAD_FAILED','源片段下载或校验中断，请检查网络和磁盘空间',null,502,true)
  }
  return {clip_id,file_key,...meta,created_at:now(),project_id:f.project_id,subject_key:f.snapshot.input.subject_key,
    visual_hash:unit.visual_hash,attempt_id:attempt.attempt_id,unit_id:unit.unit_id,run_id:f.run_id}
}
export async function assemble(f:Frozen,byUnit:Map<string,Clip>):Promise<Video> {
  requireSettings('media')
  const video_id=uid('video'),{file_key,dest,temp}=paths(f,video_id)
  const segments:Video['segments']=[]
  const args=['-nostdin','-n','-v','error','-xerror']
  const filters:string[]=[]
  let end=0, width=0, height=0
  const ordered=[...f.plan.units].sort((a,b)=>a.ordinal-b.ordinal)
  for(const [i,u] of ordered.entries()) {
    const clip=byUnit.get(u.unit_id)
    if(!clip || clip.project_id!==f.project_id || clip.visual_hash!==u.visual_hash || !intact(clip))
      throw new Problem('INCOMPLETE_CLIP','整组素材缺失或损坏，请恢复源文件','units.'+i,409,true)
    if(!i){ width=Math.ceil(clip.width/2)*2; height=Math.ceil(clip.height/2)*2 }
    args.push('-protocol_whitelist','file,pipe','-i',filePath(clip.file_key))
    filters.push('['+i+':v:0]scale='+width+':'+height+':force_original_aspect_ratio=decrease:force_divisible_by=2,'+
      'pad='+width+':'+height+':(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p,settb=AVTB,setpts=PTS-STARTPTS[v'+i+']')
    segments.push({unit_id:u.unit_id,clip_id:clip.clip_id,start_ms:end,end_ms:end+clip.measured_ms})
    end+=clip.measured_ms
  }
  // Each input is mapped once in full. No shot windows, seeking, duration limits or frame padding.
  filters.push(ordered.map((_,i)=>'[v'+i+']').join('')+'concat=n='+ordered.length+':v=1:a=0[out]')
  args.push('-filter_complex',filters.join(';'),'-map','[out]','-an','-c:v','libx264','-pix_fmt','yuv420p',
    '-fps_mode','vfr','-movflags','+faststart',temp)
  await tool(config.ffmpeg,args,'CONCAT')
  const meta=await inspect(temp,f.snapshot.input.target.aspect_ratio)
  renameSync(temp,dest)
  return {video_id,project_id:f.project_id,board_id:f.board.board_id,run_id:f.run_id,
    created_at:now(),file_key,...meta,segments}
}
