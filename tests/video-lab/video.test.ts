import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { crc32, deflateSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { truncateSync, writeFileSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { defaultVideoModel, Problem, RouterModelSchema, videoProfiles, type Model } from '../../server/video-lab/contracts/schemas.ts'
import { retryAction, type Board, type Frozen, type Plan } from '../../server/video-lab/contracts/records.ts'
import { board, cleanup, creative, ctx, input, meta, options, originalPlan, p } from './fixture.ts'

const {config,status}=await import('../../server/video-lab/core/config.ts')
const {all,get,insert,save,once}=await import('../../server/video-lab/core/storage/db.ts')
const {storeImage,localFile}=await import('../../server/video-lab/core/media/assets.ts')
const {makePlan,verifyPreview}=await import('../../server/video-lab/core/workflow/plan.ts')
const {prepareVideo,checkBody}=await import('../../server/video-lab/core/providers/videoRequest.ts')
const {frozenRequest,videoAdapter}=await import('../../server/video-lab/core/providers/video.ts')
const {confirm,dispatch,recover,retry,reconcile}=await import('../../server/video-lab/core/workflow/queue.ts')
const {singleShotTrial}=await import('../../server/video-lab/core/workflow/trial.ts')
const {confirmBoard}=await import('../../server/video-lab/core/workflow/edits.ts')
const {hash}=await import('../../server/video-lab/core/common.ts')
const realFetch=globalThis.fetch
const blocked=async()=>{throw Error('No network in video tests')}
globalThis.fetch=blocked
after(()=>{globalThis.fetch=realFetch;cleanup()})
const code=(c:string)=>(e:unknown)=>e instanceof Problem&&e.info.code===c
const sha=(v:Buffer)=>createHash('sha256').update(v).digest('hex')
function png(size:number,fill=0){
  const n=(v:number)=>{const b=Buffer.alloc(4);b.writeUInt32BE(v);return b}
  const chunk=(type:string,data:Buffer)=>{
    const raw=Buffer.concat([Buffer.from(type),data])
    return Buffer.concat([n(data.length),raw,n(crc32(raw))])
  }
  const rows=Buffer.alloc(size*(size+1),fill)
  for(let i=0;i<size;i++)rows[i*(size+1)]=0
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
    chunk('IHDR',Buffer.concat([n(size),n(size),Buffer.from([8,0,0,0,0])])),
    chunk('IDAT',deflateSync(rows)),chunk('IEND',Buffer.alloc(0))])
}
const one=png(300),two=png(320,77)
const assets=[{...storeImage(two),asset_id:'b',role:'detail' as const},{...storeImage(one),asset_id:'a',role:'core' as const}]
const product={...input,assets}
const snapshot=insert('input',{...meta,input_id:'local',input:product})
const source=insert('board',{...board,input_id:'local',board_id:'local-board',content_hash:hash(creative)},'local')
const standard={model:defaultVideoModel,resolution:'720p'}
const flash='bytedance/seedance-2.5-flash'
const planFor=(b:Board=source,model:Model=defaultVideoModel,resolution='720p')=>makePlan(b,{model,resolution})
const freeze=(plan:Plan):Frozen=>({...meta,run_id:'test-run',board:source,plan,snapshot,
  settings:{provider:'openrouter',model:plan.model,resolution:plan.resolution,compiler_version:plan.compiler_version,config_hash:plan.config_hash}})
const key='test-only-intercept'
const root='https://openrouter.ai/api/v1/videos'
const json=(value:unknown,status=200)=>Response.json(value,{status})
const note=()=>{}
const confirmation=(b:Board)=>confirmBoard(p,b.board_id,{confirmed:true,input_id:b.input_id,content_hash:b.content_hash,retained_proposal_ids:[]})
const withKey=async(fn:()=>Promise<void>)=>{
  config.openrouter.key=key
  try {await fn()} finally {config.openrouter.key='';globalThis.fetch=blocked}
}

test('无密钥能预览全部模型，前端状态与后端付费门禁分别生效；历史拟光版本保持原指纹',()=>{
  assert.deepEqual(status().openrouter,{model:defaultVideoModel,resolution:'720p',missing:['OPENROUTER_API_KEY'],poll_ms:30000})
  assert.equal(Object.keys(videoProfiles).length,4)
  const plan=insert('plan',planFor(),source.board_id)
  assert.equal(plan.blockers.length,0)
  assert.equal(plan.model_calls,3)
  assert.equal(verifyPreview(plan).plan.plan_hash,plan.plan_hash)
  assert.throws(()=>confirm(ctx,plan.plan_id,plan.board_id,plan.plan_hash),code('CONFIG_MISSING'))
  assert.equal(all(p,'run',plan.plan_id).length,0)
  const legacy=makePlan(board,options)
  assert.deepEqual(legacy.units.map(u=>u.reuse_clip_id),['c0','c1','c2'])
  assert.equal(legacy.units[0].visual_hash,originalPlan.units[0].visual_hash)
  assert.ok(legacy.requests[0]&&'content' in legacy.requests[0])
  assert.equal(makePlan(source,options).blockers[0].code,'ASSET_PUBLIC_URL_REQUIRED')
})

test('标准和 Flash 用单一图文构造器。原字节、编号、MIME、去重、核心图、静音、脱敏 JSON 及字节数一致',async()=>{
  const c=structuredClone(creative)
  c.shots[1].reference_ids=['a','b']
  for(const model of RouterModelSchema.options){
    const plan=planFor({...source,creative:c},model)
    const [u,other]=plan.units
    assert.deepEqual(u.ordered_refs.map(r=>r.asset_id),['a','b'])
    assert.deepEqual(other.ordered_refs.map(r=>r.asset_id),['a'])
    assert.match(u.prompt,/图1 用于保持.*图2 用于核对/)
    assert.match(u.prompt,/本段参照 图2/)
    const req=await frozenRequest(freeze(plan),u)
    assert.ok(req.provider==='openrouter')
    assert.deepEqual(req.preview,plan.requests[0])
    assert.equal(Buffer.byteLength(req.wire),u.request_info?.request_bytes)
    const body=JSON.parse(req.wire)
    assert.deepEqual(Object.keys(body).sort(),['aspect_ratio','duration','generate_audio','input_references','model','prompt','resolution'])
    assert.equal(body.model,model)
    assert.equal(body.duration,6)
    assert.equal(body.generate_audio,false)
    assert.equal(body.prompt,u.prompt)
    for(const [i,bytes] of [one,two].entries()){
      const r=body.input_references[i]
      assert.equal(r.type,'image_url')
      assert.match(r.image_url.url,/^data:image\/png;base64,/)
      assert.deepEqual(Buffer.from(r.image_url.url.split(',')[1],'base64'),bytes)
      assert.equal(u.request_info?.images[i].sha256,sha(bytes))
    }
    assert.doesNotMatch(JSON.stringify(plan),/base64,|data:image|frame_images|img_/)
  }
})

test('模型时长、分辨率、图片数、尺寸、文件和编码后请求上限均拒绝越界值',()=>{
  const u=planFor().units[0]
  assert.throws(()=>planFor(source,flash,'1080p'),code('PLAN_INFEASIBLE'))
  for(const res of ['480p','720p','1080p'])assert.equal(planFor(source,defaultVideoModel,res).blockers.length,0)
  for(const ms of [3000,4500,31000])assert.throws(()=>prepareVideo(product,{...u,requested_ms:ms},flash,'720p'),code('VIDEO_PARAMETER'))
  for(const ms of [4000,30000])assert.ok(prepareVideo(product,{...u,requested_ms:ms},flash,'720p'))
  for(const [model,n] of [[defaultVideoModel,30],[flash,10]] as const){
    const many=Array.from({length:n+1},(_,i)=>({...assets[1],asset_id:String(i)}))
    const prep=(count:number)=>prepareVideo({...product,assets:many},{...u,ordered_refs:many.slice(0,count)},model,'720p')
    assert.equal(prep(n).info.images.length,n)
    assert.throws(()=>prep(n+1),code('VIDEO_REFERENCE_COUNT'))
  }
  const file=localFile(assets[1].local_id)
  try {
    writeFileSync(file,png(299))
    assert.equal(planFor().blockers[0].code,'VIDEO_IMAGE_DIMENSIONS')
    writeFileSync(file,'not an image')
    assert.equal(planFor().blockers[0].code,'VIDEO_IMAGE_FORMAT')
    writeFileSync(file,one);truncateSync(file,30_000_000)
    assert.equal(planFor().blockers[0].code,'VIDEO_IMAGE_SIZE')
    truncateSync(file,17_000_000)
    const large=Array.from({length:3},(_,i)=>({...assets[1],asset_id:String(i)}))
    assert.throws(()=>prepareVideo({...product,assets:large},{...u,ordered_refs:large},flash,'720p'),code('VIDEO_BODY_SIZE'))
    checkBody(64_000_000)
    assert.throws(()=>checkBody(64_000_001),code('VIDEO_BODY_SIZE'))
  }finally{writeFileSync(file,one)}
})

test('已预览或冻结后替换相同 ID 的实际字节、调换顺序或篡改提示词，提交均被拦截',async()=>{
  const plan=planFor(),f=freeze(plan)
  const file=localFile(assets[0].local_id)
  try{
    writeFileSync(file,png(320,22))
    assert.throws(()=>verifyPreview(plan),code('STALE_PLAN'))
    await assert.rejects(frozenRequest(f,plan.units[0]),code('STALE_PLAN'))
  }finally{writeFileSync(file,two)}
  const u=plan.units[0]
  await assert.rejects(frozenRequest(f,{...u,ordered_refs:[...u.ordered_refs].reverse()}),code('STALE_PLAN'))
  await assert.rejects(frozenRequest(f,{...u,prompt:u.prompt+' !'}),code('STALE_PLAN'))
  assert.throws(()=>verifyPreview({...plan,requests:[]}),code('STALE_PLAN'))
})

test('跨模型、分辨率及供应商隔离。独立字幕标题全部复用，改单镜或替换局部图仅重做所属组',()=>{
  const first=planFor()
  first.units.forEach((u,i)=>{
    const clip=get(p,'clip','c'+i)
    insert('clip',{...clip,clip_id:'or-'+i,unit_id:u.unit_id,visual_hash:u.visual_hash})
  })
  const c=structuredClone(creative)
  c.title='独立标题';c.shots[2].title='镜头标题'
  c.subtitles=[{cue_id:'caption',shot_id:'t0',in_ms:0,out_ms:2000,text:'独立字幕'}]
  assert.equal(planFor({...source,creative:c}).model_calls,0)
  c.shots[3].camera='变更'
  assert.deepEqual(planFor({...source,creative:c}).affected_shot_ids,['t2','t3'])
  assert.equal(planFor(source,flash).model_calls,3)
  assert.equal(planFor(source,defaultVideoModel,'1080p').model_calls,3)
  assert.equal(makePlan(board,options).units[0].reuse_clip_id,'c0')
  const file=localFile(assets[0].local_id)
  try{writeFileSync(file,png(320,26));assert.deepEqual(planFor().affected_shot_ids,['t0','t1'])}
  finally{writeFileSync(file,two)}
})

test('单镜试片在独立项目中创建，同一分镜只保留相关字幕，限制范围与再次确认',()=>{
  const c=structuredClone(creative)
  c.shots=c.shots.slice(0,3).map(s=>({...s,duration_ms:6000}))
  c.subtitles=c.shots.map(s=>({cue_id:s.shot_id,shot_id:s.shot_id,in_ms:0,out_ms:2000,text:s.title}))
  const b=insert('board',{...source,board_id:'for-trial',creative:c,content_hash:hash(c)},source.input_id)
  const args={shot_id:'t1',confirmation_id:confirmation(b).confirmation_id}
  const result=singleShotTrial(ctx,b.board_id,args)
  assert.notEqual(result.project_id,p)
  const trial=get(result.project_id,'board',result.board_id)
  assert.equal(all(result.project_id,'confirmation').length,0)
  assert.deepEqual(trial.creative.shots,[c.shots[1]])
  assert.deepEqual(trial.creative.subtitles,[c.subtitles[1]])
  assert.deepEqual(get(p,'board',b.board_id),b)
  const plan=planFor(trial)
  assert.equal(plan.generated_ms,6000)
  assert.equal(plan.model_calls,1)
  const different={...trial.creative,shots:[c.shots[2]],subtitles:[]}
  assert.throws(()=>planFor({...trial,creative:different}),code('TRIAL_SCOPE'))
  assert.throws(()=>singleShotTrial(ctx,b.board_id,{...args,shot_id:'other'}),code('SHOT_NOT_FOUND'))
})

test('异步接口按原地址带认证查询和下载，六种状态、真实零费用与缺失用量分开处理',async()=>withKey(async()=>{
  const plan=planFor(),req=await frozenRequest(freeze(plan),plan.units[0])
  const v=videoAdapter(plan.model)
  const id='job-a',polling_url=root+'/'+id,link=polling_url+'/content?index=3'
  let phase='pending'
  const seen:string[]=[],logs:unknown[]=[]
  globalThis.fetch=async (path,opts)=>{
    seen.push(String(path))
    assert.equal(new Headers(opts?.headers).get('Authorization'),'Bearer '+key)
    assert.equal(opts?.redirect,'error')
    if(opts?.method==='POST'){
      assert.ok(req.provider==='openrouter')
      assert.equal(opts.body,req.wire)
      return json({id,polling_url,status:'pending'},202)
    }
    if(String(path)===link)return new Response('bytes')
    return json({id,polling_url,status:phase,generation_id:'gen-01',
      usage:phase==='completed'?{cost:0,is_byok:false}:undefined,urls:['https://hidden.invalid/signed?token=never-print'],
      unsigned_urls:[link],echo:'data:image/png;base64,FAKE',error:phase==='failed'?'error '+key:undefined})
  }
  const record=(v:unknown)=>{logs.push(v)}
  const job=await v.submit(req,'attempt',record)
  assert.equal(job.task_id,id)
  assert.ok('polling_url' in job&&job.polling_url===polling_url)
  for(const [external,internal] of Object.entries({pending:'queued',in_progress:'running',completed:'succeeded',
    failed:'failed',cancelled:'cancelled',expired:'expired'})){
    phase=external
    const state=await v.query(id,polling_url,record)
    assert.equal(state.status,internal)
    assert.equal(state.provider_status,external)
    assert.equal(state.usage?.cost,phase==='completed'?0:undefined)
    if(phase==='completed'){
      assert.equal(state.generation_id,'gen-01')
      let bytes=''
      for await(const chunk of await v.stream(id,state.video_url!))bytes+=chunk
      assert.equal(bytes,'bytes')
    }
  }
  assert.deepEqual(seen,[root,polling_url,polling_url,polling_url,link,polling_url,polling_url,polling_url])
  assert.doesNotMatch(JSON.stringify(logs),/test-only-intercept|never-print|data:image|;base64,|content\?index|Authorization/)
  phase='unknown'
  await assert.rejects(v.query(id,polling_url,note),code('UPSTREAM_FORMAT'))
  const n=seen.length
  for(const link of ['https://else.invalid/api/v1/videos/job-a/content',polling_url+'/content?sig=bad',root+'/different/content']){
    await assert.rejects(v.stream(id,link),code('UPSTREAM_URL'))
  }
  await assert.rejects(v.query(id,root+'/different',note),code('UPSTREAM_URL'))
  assert.equal(seen.length,n)
}))

test('POST 中断、缺失任务标识、格式异常或 5xx 都保留未知状态且不自动重发',async()=>withKey(async()=>{
  const plan=planFor(),req=await frozenRequest(freeze(plan),plan.units[0]),v=videoAdapter(plan.model)
  let count=0
  const replies=[
    ()=>json({status:'pending'}),()=>new Response('not json'),()=>json({},502),
    ()=>json({id:'job',status:'pending',polling_url:'https://else.invalid/api/v1/videos/job'}),
    ()=>{throw new DOMException('timeout','TimeoutError')},()=>{throw Error('offline')},
  ]
  for(const create of replies){
    globalThis.fetch=async()=>{count++;return create()}
    await assert.rejects(v.submit(req,'local',note),code('SUBMISSION_UNKNOWN'))
  }
  assert.equal(count,replies.length)
  globalThis.fetch=async()=>json({error:{message:'rate limit'}},429)
  await assert.rejects(v.submit(req,'local',note),code('UPSTREAM_HTTP'))
}))

const singleInput={...product,target:{...product.target,duration_ms:6000}}
insert('input',{...meta,input_id:'short',input:singleInput})
const single=insert('board',{...source,board_id:'short',input_id:'short',creative:{
  ...creative,shots:[{...creative.shots[0],duration_ms:6000,goal:'single'}],
}},'short')
async function waitRun(id:string,status:string){
  for(let i=0;i<250;i++){
    const run=get(p,'run',id)
    if(run.status===status)return all(p,'attempt',id)[0]
    await delay(12)
  }
  assert.fail('expected '+status+', got '+get(p,'run',id).status)
}
function start(){
  const plan=insert('plan',makePlan(single,{...standard,force_shot_ids:['t0']}),single.board_id)
  const go=()=>once(p,plan.plan_id,{plan:plan.plan_id},()=>confirm(ctx,plan.plan_id,plan.board_id,plan.plan_hash))
  const result=go()
  assert.deepEqual(go(),result)
  assert.throws(()=>confirm(ctx,plan.plan_id,plan.board_id,plan.plan_hash),code('ALREADY_CONFIRMED'))
  return result.run_id
}
function again(run:string,stage:'units'|'query'|'download'){
  return retry(p,run,{confirmed:true,stage,unit_ids:[get(p,'frozen',run).plan.units[0].unit_id]})
}
const mockQueue=async(fn:()=>Promise<void>)=>withKey(async()=>{
  // These tests stop before media decoding, regardless of FFmpeg availability.
  const {ffprobe,ffmpeg}=config,ms=config.openrouter.pollMs
  config.ffprobe=config.ffmpeg=process.execPath
  config.openrouter.pollMs=1
  try{await fn()}finally{config.ffprobe=ffprobe;config.ffmpeg=ffmpeg;config.openrouter.pollMs=ms}
})

test('已提交订单断线恢复，未知状态只能查原单，下载失败只能重新下载，记录保留费用且不含敏感信息',async()=>mockQueue(async()=>{
  const id='job-resume',polling_url=root+'/'+id
  let mode='mystery',posts=0,gets=0,downloads=0
  globalThis.fetch=async (path,opts)=>{
    if(opts?.method==='POST'){posts++;return json({id,polling_url,status:'pending'},202)}
    if(String(path)===polling_url){
      gets++
      return json({id,status:mode,generation_id:'gen-test',usage:{cost:0.123},
        unsigned_urls:[polling_url+'/content?index=0'],urls:['https://hidden.invalid/signed?token=never-print']})
    }
    downloads++
    return new Response('not stored',{status:503})
  }
  const run=start()
  dispatch()
  const first=await waitRun(run,'partial_failed')
  assert.equal(first.polling_url,polling_url)
  assert.equal(retryAction(first),'query')
  assert.throws(()=>again(run,'units'),code('RETRY_SCOPE'))
  mode='completed'
  again(run,'query');dispatch()
  const second=await waitRun(run,'partial_failed')
  assert.equal(second.attempt_id,first.attempt_id)
  assert.equal(second.generation_id,'gen-test')
  assert.equal(second.usage?.cost,0.123)
  assert.equal(retryAction(second),'download')
  assert.throws(()=>again(run,'units'),code('RETRY_SCOPE'))
  assert.throws(()=>again(run,'query'),code('RETRY_SCOPE'))
  again(run,'download');dispatch()
  await waitRun(run,'partial_failed')
  assert.equal(downloads,2)
  assert.equal(posts,1)
  assert.equal(gets,3)
  // Simulate a restart with an accepted order that was downloading.
  save('attempt',{...second,status:'downloading'})
  save('run',{...get(p,'run',run),status:'running'})
  recover()
  await waitRun(run,'partial_failed')
  assert.equal(posts,1)
  assert.equal(downloads,3)
  assert.equal(all(p,'attempt',run).length,1)
  const rows=JSON.stringify([get(p,'frozen',run),all(p,'attempt',run),all(p,'trace',run)])
  assert.doesNotMatch(rows,/test-only-intercept|never-print|data:image|;base64,|content\?index|Authorization/)
  assert.match(rows,/gen-test/)
}))

test('提交超时进入人工核对，重启和关联旧任务不会重新下单，终态失败需明确重做',async()=>mockQueue(async()=>{
  let posts=0
  const id='job-lookup'
  globalThis.fetch=async (_path,opts)=>{
    if(opts?.method==='POST'){posts++;throw new DOMException('lost','TimeoutError')}
    return json({id,status:'expired',error:'expired'})
  }
  const run=start()
  dispatch()
  const unknown=await waitRun(run,'needs_review')
  assert.equal(unknown.status,'unknown')
  assert.throws(()=>again(run,'units'),code('RETRY_SCOPE'))
  recover()
  assert.equal(posts,1)
  await reconcile(ctx,run,{attempt_id:unknown.attempt_id,task_id:id,confirmed:true})
  const terminal=await waitRun(run,'partial_failed')
  assert.equal(terminal.provider_status,'expired')
  assert.equal(retryAction(terminal),'generate')
  assert.equal(posts,1)
  again(run,'units')
  dispatch()
  await waitRun(run,'needs_review')
  assert.equal(posts,2)
  assert.equal(all(p,'attempt',run).length,2)
}))

test('队列等待期间文件被替换则在 POST 之前停止',async()=>mockQueue(async()=>{
  let count=0
  globalThis.fetch=async()=>{count++;throw Error('unexpected')}
  const run=start(),file=localFile(assets[1].local_id)
  try{
    writeFileSync(file,two)
    dispatch()
    const result=await waitRun(run,'partial_failed')
    assert.equal(result.error_code,'STALE_PLAN')
    assert.equal(count,0)
  }finally{writeFileSync(file,one)}
}))

test('拟光继续按 HTTPS 和原幂等键提交，视频接口不接收 OpenRouter 协议',async()=>{
  config.ng.key=key
  try{
    const plan=makePlan(board,options)
    const u=plan.units[0],v=videoAdapter(plan.model)
    const f={...freeze(plan),snapshot:get(p,'input',board.input_id)}
    const req=await frozenRequest(f,u)
    assert.equal(req.provider,'ng')
    // Prior to v0.10.0 the confirmed plan stored the NG body without request_info.
    const {request_info,...old}=u
    const previous=structuredClone(f)
    previous.plan.requests[0]=req.body
    assert.equal((await frozenRequest(previous,old)).provider,'ng')
    const logs:unknown[]=[]
    globalThis.fetch=async(path,opts)=>{
      assert.equal(String(path),config.ng.base+'/v1/video/generations')
      assert.equal(new Headers(opts?.headers).get('Idempotency-Key'),'attempt-id')
      const body=JSON.parse(String(opts?.body))
      assert.equal(body.content[0].url,input.assets[0].url)
      assert.equal(body.ratio,'16:9')
      assert.equal(body.input_references,undefined)
      return json({task_id:'order'})
    }
    assert.equal((await v.submit(req,'attempt-id',v=>logs.push(v))).task_id,'order')
    assert.doesNotMatch(JSON.stringify(logs),/test-only-intercept|authorization/i)
  }finally{config.ng.key='';globalThis.fetch=blocked}
})
