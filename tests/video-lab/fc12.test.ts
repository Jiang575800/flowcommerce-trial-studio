import {test,after} from 'node:test'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {cleanup} from './fixture.ts'
import {validateCreative} from '../../server/video-lab/contracts/creative.ts'
const {workspace,materials,snapshot,root}=await import('../../server/video-lab/library.mjs')
const {newBoard}=await import('../../server/video-lab/core/workflow/boards.ts')
const {makePlan}=await import('../../server/video-lab/core/workflow/plan.ts')
after(cleanup)

test('FC-12 首稿逐字校验、九图哈希、选图顺序、分场景加载与无订单编译',()=>{
  const src=JSON.parse(readFileSync(root+'data/fc12-listing-sources.json','utf8'))
  const scope={workspace:'local',product:src.productId,variant:'default',shop:'s',platform:'amazon',entry:'listing'}
  const p=workspace('test',scope)
  const {album,order,defaults,target,creative}=materials(p)
  const names=new Map(src.images.map(im=>[im.asset.asset_id,im.key]))
  assert.equal(album.length,9)
  assert.deepEqual(order.map(id=>names.get(id)),['FC-12-O01','FC-12-O02','FC-12-O03','FC-12-O05','FC-12-A01','FC-12-A02','FC-12-A03'])
  const {input,input_id}=snapshot(p,{...defaults,target,assets:order.map(id=>album.find(a=>a.asset_id===id))})
  assert.equal(input.assets.filter(a=>a.role==='core').length,1)
  const story=validateCreative(creative,input)
  const normalized=JSON.stringify(story,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v)
  assert.equal(createHash('sha256').update(normalized).digest('hex'),'8666b56c66118831504682ffe7501ea124b48325a656bc362d483b75c7ca6b28')
  assert.equal(story.subtitles.length,4)
  assert.deepEqual(story.shots.map(s=>s.reference_ids.map(id=>names.get(id))),[['FC-12-A01'],['FC-12-A01'],['FC-12-A03']])
  const board=newBoard(p,input_id,story,'manual')
  const plan=makePlan(board,{model:'bytedance/seedance-2.5',resolution:'720p'})
  assert.deepEqual(plan.blockers,[])
  assert.deepEqual(plan.units.flatMap(u=>u.shot_ids),story.shots.map(s=>s.shot_id))
  for(const [platform,entry] of [['tiktok','listing'],['amazon','promotion'],['tiktok','promotion']]){
    const preset=materials(workspace('test',{...scope,platform,entry}))
    assert.equal(preset.creative,undefined)
    assert.equal(preset.album.length,9)
  }
  assert.deepEqual(materials(workspace('test',{...scope,product:'another'})),{})
})
