import assert from 'node:assert/strict'
import {readFile,mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import vm from 'node:vm'
import test from 'node:test'
import {createVideoGenerationHandler} from '../server/video-generation.mjs'

const window={}
const context=vm.createContext({window})
for(const file of ['data','catalog','video-iteration-model','video-lab/review-model','video-lab/review-titles','video-lab/review-frames']){
  vm.runInContext(await readFile(new URL('../studio/'+file+'.js',import.meta.url),'utf8'),context)
}
const R=window.FCFilmReview
function getCut(n=12,platform='amazon'){
  const product=window.FCproducts.find(p=>p.n===n)
  return R.legacy(window.FCVideoIterationModel.sampleContext(product,platform,'listing'))
}
test('archived film keeps its own frames, posters and nonuniform cut points',()=>{
  for(const platform of ['amazon','tiktok'])for(let id=1;id<=25;id++){
    const {film,shots}=getCut(id,platform)
    const raw=window.FCsampleData.films.products[window.FCproducts.find(p=>p.n===id).original].platforms[platform]
    assert.equal(film.sha256,raw.sha256)
    assert.equal(shots.length,raw.shots.length)
    for(const [i,row] of shots.entries()){
      assert.equal(row.thumb,raw.shots[i].thumb)
      assert.equal(row.representative,raw.shots[i].frame/raw.fps)
      assert.equal(R.at(shots,row.start),i)
      assert.equal(R.at(shots,row.end-.0001),i)
    }
    assert.equal(R.at(shots,film.duration),shots.length-1)
  }
})
test('review has half-open frame ranges even at a rounded playback position',()=>{
  const {film,shots}=getCut()
  assert.equal(R.clock(film.duration),'00:22.13')
  assert.equal(R.at(shots,11.9999),3)
  assert.equal(R.at(shots,12),4)
  assert.equal(R.at(shots,15),5)
  assert.equal(R.title(film,shots[4],4,zh=>zh),'内部网袋')
  assert.equal(R.at(getCut(12,'tiktok').shots,10.208333),4)
})
test('replacing a file under the archived path never reuses its older screenshots',()=>{
  const ctx=window.FCVideoIterationModel.sampleContext(window.FCproducts.find(p=>p.n===12),'amazon','listing')
  ctx.film.sha256='replacement'
  assert.ok(R.legacy(ctx).shots.every(s=>!s.thumb))
})
test('group timing follows measured durations and never exposes a reference photo',()=>{
  const plan=[2,6,3].map((n,i)=>({shot_id:String(i),duration_ms:n*1000,thumb:'product.jpg'}))
  const film={duration:10,segments:[{shots:['0','1'],start_ms:0,end_ms:7200},{shots:['2'],start_ms:7200,end_ms:10000}]}
  const rows=R.planned(film,plan)
  assert.equal(rows[0].end,1.8)
  assert.equal(rows[1].start,1.8)
  assert.equal(rows[1].estimate,true)
  assert.equal(rows[2].start,7.2)
  assert.equal(rows[2].estimate,false)
  assert.ok(rows.every(r=>!r.thumb))
  film.cuts=[{shot_id:'0',start_ms:0,end_ms:2000},{shot_id:'1',start_ms:2000,end_ms:7200}]
  assert.equal(R.planned(film,plan)[1].start,2)
  assert.equal(R.planned(film,plan)[1].estimate,false)
})
test('partial film cuts constrain the estimated ranges on either side',()=>{
  const plan=[1,2,1,1].map((n,i)=>({shot_id:i,duration_ms:n*1000}))
  const film={id:'movie',fps:24,duration:10,revision:'B',
    cuts:[{shot_id:2,frames:[72,120],frame:80},{shot_id:3,revision:'A',frames:[140,145]}]}
  const shots=R.planned(film,plan)
  assert.equal(shots[0].end,1)
  assert.equal(shots[1].end,3)
  assert.equal(shots[2].representative,80/24)
  assert.equal(shots[2].estimate,false)
  assert.equal(shots[3].start,5)
  assert.equal(shots[3].end,10)
  assert.equal(shots[3].estimate,true)
})
test('prefer representative frames, avoid cut boundaries and respect measured lengths',()=>{
  const shot={start:12,end:15,representative:13}
  assert.equal(R.positions(shot,21,24)[0],13)
  assert.equal(R.positions({...shot,representative:null},21,24)[0],13.5)
  assert.ok(R.positions({...shot,representative:12},12.05,24).every(x=>x>12&&x<12.05))
  assert.equal(R.positions(shot,12,24).length,0)
})
test('frame cache is scoped to the product, platform, movie revision, shot and timing',()=>{
  const film={id:'cut',src:'file.mp4',revision:'first'}
  const shot={shot_id:'a',start:0,end:2}
  const key=(f={},s={},p='A',platform='amazon')=>R.frameKey(R.key([p,platform],{...film,...f}),{...shot,...s})
  assert.equal(new Set([key(),key({revision:'other'}),key({id:'other'}),key({src:'new.mp4'}),
    key({},{shot_id:'b'}),key({},{end:2.1}),key({},{representative:1.5}),
    key({},{},'B'),key({},{},'A','tiktok')]).size,9)
  const cuts=[{shot_id:'a',film_id:'cut',start_ms:0,end_ms:2000,revision:'first',thumb:'cut.jpg'}]
  assert.equal(R.planned({...film,duration:2,cuts},[{...shot,duration_ms:2000}])[0].thumb,'cut.jpg')
  assert.equal(R.planned({...film,duration:2,cuts,revision:'new'},[{...shot,duration_ms:2000}])[0].thumb,undefined)
})
test('review records survive server restart without altering the storyboard or adoption',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'fc-review-'))
  let api=createVideoGenerationHandler({directory})
  t.after(async()=>{api.close();await rm(directory,{recursive:true,force:true})})
  let cookie
  const call=async(platform,body)=>{
    const res=await api(new Request('http://localhost/api/video-generation/listing/'+platform+'/FC-12'+(body?'/review':''),{
      method:body?'POST':'GET',headers:{'content-type':'application/json',cookie:cookie||''},body:body&&JSON.stringify(body)
    }),{})
    if(!cookie)cookie=res.headers.get('set-cookie').split(';')[0]
    return [res.status,await res.json()]
  }
  const [,before]=await call('amazon')
  const data={revision:before.revision,revisionKey:getCut().film.sha256,versionId:'original',atMs:12000,shotIds:['frame-5','frame-6'],text:'Show the mesh'}
  assert.equal((await call('amazon',{...data,text:' '}))[0],400)
  assert.equal((await call('amazon',data))[0],200)
  assert.equal((await call('amazon',data))[0],409)
  api.close()
  api=createVideoGenerationHandler({directory})
  const [,after]=await call('amazon')
  assert.equal(after.reviews.length,1)
  const {id,...note}=after.reviews[0]
  const {revision,...expected}=data
  assert.deepEqual(note,expected)
  assert.deepEqual(after.draft,before.draft)
  assert.equal(after.adoptedId,before.adoptedId)
  assert.equal((await call('tiktok'))[1].reviews,undefined)
  cookie=null
  assert.equal((await call('amazon'))[1].reviews,undefined)
})
