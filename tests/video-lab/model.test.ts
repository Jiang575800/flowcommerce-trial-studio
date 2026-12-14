import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {readFileSync} from 'node:fs'
const window:any={}
vm.runInNewContext(readFileSync(new URL('../../studio/video-lab/model.js',import.meta.url),'utf8'),{window,crypto,TextEncoder,structuredClone})
const m=window.FCVideoLab
test('相册顺序独立于稳定引用，已编辑资料优先，未指定的相册图片不自动全选',async()=>{
  const list=Array.from({length:13},(_,i)=>({file:'photo'+i,asset_id:'id'+i,revision:'r1',role:i===6?'core':'detail'}))
  const preset={album:list,order:['id6','id3','id1'],defaults:{product_title:'initial'}}
  const ctx={productId:'x',product:{facts:{name:'edited'},sku:'xx'},entry:'promotion',platform:'tiktok',
    intake:{album:list.map(x=>({url:x.file})).reverse(),variantId:'blue',shopId:'store'}}
  const photos=await m.album(ctx,preset)
  assert.equal(photos.length,13)
  const input=m.input(ctx,preset,photos)
  assert.equal(input.product_title,'edited')
  assert.equal(input.assets.map(a=>a.asset_id).join(','),preset.order.join(','))
  assert.equal(input.target.aspect_ratio,'9:16')
  assert.equal(m.identity(ctx).variant,'blue')
  assert.equal(m.identity(ctx).shop,'store')
})
test('把精确剪辑时长转换为可编辑秒数时不改写原成片',()=>{
  const f={shots:[{shot_id:'a',title:'A',start:0,end:1.54,caption:'A'}]}
  const draft=m.archiveCreative(f)
  m.retime(draft,draft.shots[0],2000)
  assert.equal(f.shots[0].end,1.54)
  assert.equal(draft.subtitles[0].out_ms,2000)
})

vm.runInNewContext(readFileSync(new URL('../../studio/video-lab/board.js',import.meta.url),'utf8'),{window,crypto,structuredClone})
test('调整镜头、逐镜选图、字幕、锁定与时长缩放',()=>{
  const edit={creative:{shots:[],subtitles:[]},locks:[],input:{assets:[{asset_id:'core',role:'core'}],target:{},facts:[]}}
  const v:any={edit,touch(){},index:0}
  const act=(action,id='')=>m.editAction(v,action,id)
  act('add')
  act('reference','0')
  act('addCue')
  act('lock')
  assert.deepEqual([...edit.locks],[edit.creative.shots[0].shot_id])
  act('lock')
  m.bind(v,{dataset:{num:'length'},value:'7'})
  assert.equal(edit.creative.subtitles[0].out_ms,7000)
  act('add')
  act('left')
  assert.equal(edit.creative.shots[1].reference_ids[0],'core')
  assert.equal(edit.input.target.duration_ms,11000)
})

vm.runInNewContext(readFileSync(new URL('../../studio/video-lab/film.js',import.meta.url),'utf8'),{window,crypto,structuredClone})
test('分组镜头共享实测片段起点，原片精确剪辑与制作方案独立',()=>{
  const b={board_id:'b',creative:{shots:['a','b'].map(shot_id=>({shot_id,beats:[],duration_ms:5000})),subtitles:[]}}
  const f={board:'b',segments:[{start_ms:0,end_ms:9820,shots:['a','b']}]}
  const list=m.source({state:{boards:[b],inputs:{undefined:{assets:[]}}}},f)
  assert.equal(list[1].start,5)
  assert.equal(m.position(list[1]),0)
  assert.equal(m.position(list[1],true),9.82)
  assert.equal(m.position(m.source({},{shots:[{start:3.024}]})[0]),3.024)
})

test('原片转整秒制作方案保留最接近的总时长，字幕时间随镜头同步',()=>{
  const clips=[1.54,1.29,4.80,2.58,1.12,1.63,1.70,1.30,1.45,1.38]
  let clock=0
  const shots=clips.map((n,i)=>{
    const start=clock
    clock+=n
    return {shot_id:String(i),title:'shot',start,end:clock,caption:'line'}
  })
  const cut=m.archiveCreative({shots})
  const lengths=m.wholeSeconds(cut)
  assert.equal(lengths.reduce((a,b)=>a+b,0),Math.round(clock))
  cut.shots.forEach((s,i)=>m.retime(cut,s,lengths[i]*1000))
  assert.ok(cut.shots.every((s,i)=>s.duration_ms>=1000&&s.duration_ms===cut.subtitles[i].out_ms))
  assert.equal(shots[0].end,1.54)
})
