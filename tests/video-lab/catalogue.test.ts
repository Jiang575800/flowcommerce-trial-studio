import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {cleanup} from './fixture.ts'
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
const {root}=await import('../../server/video-lab/library.mjs')
const {release}=await import('../../server/video-lab/catalogue.mjs')
after(cleanup)
let hasProbe=true
try{execFileSync('ffprobe',['-version'])}catch{hasProbe=false}
test('版本清单切换媒体时自动实测尺寸、时长、帧率和音轨，拒绝错误时序和文件突变',{skip:!hasProbe},()=>{
  const data=JSON.parse(readFileSync(root+'studio/data.js','utf8').trim().slice('window.FCsampleData='.length,-1))
  const films=Object.values(data.films.products)[0].platforms
  for(const f of [films.amazon,films.tiktok]){
    const item={src:f.file,poster:f.poster,sha256:f.sha256,shots:f.shots.map(s=>({shot_id:String(s.id),start:s.start/f.fps,end:s.end/f.fps}))}
    const film=release(item)
    assert.equal(film.w,f.w)
    assert.equal(film.h,f.h)
    assert.equal(film.fps,f.fps)
    assert.equal(film.audio,true)
    assert.ok(Math.abs(film.duration-f.frames/f.fps)<1/f.fps)
    assert.throws(()=>release({...item,sha256:'different'}))
    assert.throws(()=>release({...item,shots:item.shots.toReversed()}))
  }
})
