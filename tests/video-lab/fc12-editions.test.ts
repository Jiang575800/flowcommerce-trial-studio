import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {differences} from '../../server/video-lab/contracts/comparison.ts'

const url=new URL('../../server/video-lab/materials/fc12-us-listing/case.json',import.meta.url)
const data=JSON.parse(readFileSync(url,'utf8'))
const version=(v:string)=>data.versions.find((entry:any)=>entry.version===v)
test('FC-12 美国站上架两版素材原始字节、精确切点与逐镜差异',()=>{
  const hashes={V1:'dabd285e741bf77c2e700c09ef8208de1c540e812bbb0066313a31a1eb25024f',
    V2:'bddcfd70e01a2f089debecc8599552586e0879adac4b197dded2b3561aba0ba3'}
  for(const [v,sha] of Object.entries(hashes)){
    const {film,source_storyboard:board,suggested_thumb_ms:times}=version(v)
    assert.equal(film.sha256,sha)
    assert.equal(createHash('sha256').update(readFileSync(new URL(film.src,url))).digest('hex'),sha)
    assert.deepEqual(board.shots.map((s:any)=>s.duration_ms),[4000,3000,4000,2500,3000,3500])
    let cursor=0
    for(const shot of board.shots){
      const cut=film.shots.find((s:any)=>s.shot_id===shot.shot_id)
      assert.equal(cut.start*1000,cursor)
      assert.ok(times[shot.shot_id]>=cursor)
      cursor+=shot.duration_ms
      assert.equal(cut.end*1000,cursor)
      assert.ok(times[shot.shot_id]<cursor)
    }
    assert.equal(cursor,20000)
  }
  const start=version('V1').source_storyboard,end=version('V2').source_storyboard
  const diff=differences(start,end)
  assert.ok(diff.length>0&&diff.every(d=>d.kind==='shot'&&d.shot_ids.join()==='S5'))
  assert.deepEqual(start.subtitles,end.subtitles)
  assert.equal(version('V2').parent_version,'V1')
})
