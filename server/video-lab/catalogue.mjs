// Builds an immutable MP4 revision from a versioned catalogue entry. Source
// cuts are supplied by the editor. ffprobe measures the media, never invents cuts.
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {openSync,readSync,closeSync,statSync} from 'node:fs'
import {config} from './core/config.ts'
import {resource,fail} from './library.mjs'

const measurements=new Map()
export function measure(src){
  if(!/^(?:studio\/video-lab\/materials|成片与分镜\/media)\/[^?#]+\.mp4$/i.test(src)||src.includes('..'))fail('SOURCE_MISMATCH')
  return measureFile(resource(src))
}
export function measureFile(path){
  const stat=statSync(path),fingerprint=[path,stat.size,stat.mtimeMs,stat.ctimeMs].join('|')
  if(measurements.has(fingerprint))return measurements.get(fingerprint)
  const metadata=JSON.parse(execFileSync(config.ffprobe,['-v','error','-protocol_whitelist','file,pipe','-show_entries',
    'stream=codec_type,width,height,duration,avg_frame_rate:format=duration','-of','json',path],{encoding:'utf8',timeout:30000}))
  const track=metadata.streams.find(s=>s.codec_type==='video')
  if(!track?.width||!track.height)fail('SOURCE_MISMATCH')
  const [n,d]=track.avg_frame_rate.split('/').map(Number)
  const duration=Number(track.duration)||Number(metadata.format.duration)
  if(!(n/d>0&&Number.isFinite(n/d)&&duration>0))fail('SOURCE_MISMATCH')
  const digest=createHash('sha256'),chunk=Buffer.allocUnsafe(1024*1024),file=openSync(path,'r')
  try{
    let length
    while((length=readSync(file,chunk))>0)digest.update(chunk.subarray(0,length))
  }finally{closeSync(file)}
  const info={w:track.width,h:track.height,duration,fps:n/d,sha256:digest.digest('hex'),
    audio:metadata.streams.some(s=>s.codec_type==='audio')}
  measurements.set(fingerprint,info)
  return info
}
export function release(film){
  const meta=measure(film.src)
  if(film.sha256&&film.sha256!==meta.sha256)fail('SOURCE_MISMATCH')
  const ids=new Set()
  let end=0
  for(const shot of film.shots){
    if(!shot.shot_id||ids.has(shot.shot_id)||!Number.isFinite(shot.start)||!Number.isFinite(shot.end)||
      shot.start<end||shot.end<=shot.start||shot.end>meta.duration+1/meta.fps)fail('SOURCE_MISMATCH')
    ids.add(shot.shot_id)
    end=shot.end
  }
  return {...film,...meta}
}
