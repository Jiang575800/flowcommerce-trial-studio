import {release} from './catalogue.mjs'
import {validateCut} from './contracts/creative.ts'
import {editionFor,editionPath,reviewCut,saveCut,suggestCut,acceptCut,planCut,submitCut,cutState} from './editions.mjs'
import {readListingImage} from '../listing-assets.mjs'
import {randomBytes} from 'node:crypto'
import {createReadStream,statSync} from 'node:fs'
import {Readable} from 'node:stream'
import {hash,uid,now} from './core/common.ts'
import {get,insert,all} from './core/storage/db.ts'
import {requireSettings} from './core/config.ts'
import {newBoard,revise,proposalHistory,dismissProposal} from './core/workflow/boards.ts'
import {startStory,recoverStories} from './core/workflow/storyOperations.ts'
import {recover} from './core/workflow/queue.ts'
import {review} from './core/workflow/review.ts'
import {filePath} from './core/media/files.ts'
import {workspace,hasHistory,owned,project,update,snapshot,inputs,materials,register,imageFile,fail,resource} from './library.mjs'
import {approve,approved,production,compile,submit} from './production.mjs'

recoverStories()
recover()

function state(p,preset=materials(p),ed) {
  const row=project(p),boards=all(p,'board')
  const proposals=ed?[]:proposalHistory(p,boards)
  const operations=all(p,'story_op').map(({operation_id,board_id,status,result_board_id,mode})=>
    ({operation_id,board_id,status,result_board_id,mode}))
  return {p,preset,boards,inputs:inputs(p),approved:approved(p),proposals,operations,
    feedback:all(p,'feedback'),adopted:row.adopted_video_id,archive:row.archive,
    active:row.active,links:row.links||{},accepted:row.accepted||[],draft:row.draft,revision:row.revision,...(ed?cutState(p,ed,preset,boards):production(p))}
}
function remember(p,film) {
  if(!film)return
  if(typeof film.src!=='string'||!film.src.endsWith('.mp4')||!Array.isArray(film.shots))fail('SOURCE_MISMATCH')
  resource(decodeURIComponent(film.src))
  const row=project(p)
  const id='film_'+hash([film.src,film.sha256,film.shots,film.poster,film.finishing])
  if(!row.archive.some(f=>f.id===id))update(p,{archive:[{...film,id},...row.archive]})
  return id
}
function draftCheck(p,d){
  if(project(p).revision!==d.revision)fail('STALE_BOARD')
}
async function action(p,name,d,ed){
  const ctx={request_id:uid('req'),p}
  const base=()=>get(p,'board',d.board)
  const saved=board=>{
    const row=project(p),revision=row.revision+1
    const links=row.links||{},accepted=row.accepted||[]
    const parent=links[board.parent_board_id]
    if(!links[board.board_id]){
      const prior=parent||{}
      const source=row.archive.find(f=>f.id===d.source)?.id
      links[board.board_id]={source:source||prior.source,originRevision:d.originRevision||prior.originRevision,
        reviewSource:d.reviewSource||prior.reviewSource,review:d.review||prior.review}
    }
    if(board.source==='deepseek'&&!accepted.includes(board.board_id))accepted.push(board.board_id)
    update(p,{active:board.board_id,draft:null,revision,links,accepted})
  }
  // The provider is chosen by trusted catalogue, never by a
  // model parameter. Fail closed: a missing master cannot place a paid order.
  if(ed){
    switch(name){
      case 'state':return state(p,undefined,ed)
      case 'save':draftCheck(p,d);saveCut(p,ed,d,saved);return state(p,undefined,ed)
      case 'suggest':
        if(d.authorized!==true)fail('CONFIRM')
        draftCheck(p,d)
        suggestCut(p,ed,d)
        return state(p,undefined,ed)
      case 'accept':
        draftCheck(p,d)
        acceptCut(p,ed,d,saved)
        return state(p,undefined,ed)
      case 'plan':
        draftCheck(p,d)
        planCut(p,ed,d)
        return state(p,undefined,ed)
      case 'submit':case 'retry':
        if(d.authorized!==true)fail('CONFIRM')
        draftCheck(p,d)
        submitCut(p,ed,d,name)
        return state(p,undefined,ed)
      case 'generate':case 'reconcile':fail('CUT_MISMATCH')
      case 'approve':case 'image':case 'draft':case 'feedback':case 'adopt':case 'reject':break
      default:fail('UNKNOWN',404)
    }
  }
  switch(name){
    case 'state':{
      const preset=materials(p)
      const films=preset.films?.map(release)||[d.film]
      // Imported history remains available after adding a replacement.
      if(preset.films&&d.film)remember(p,d.film)
      const current=films.map(v=>remember(p,v)).filter(Boolean)
      return {...state(p,preset),current}
    }
    case 'image':{
      if(typeof d.src!=='string')fail('IMAGE_FORMAT')
      if(!d.src.startsWith('studio/listing-media/'))return register(p,d.src)
      const bytes=await readListingImage(d.src)
      if(!bytes)fail('IMAGE_FORMAT')
      return register(p,bytes)
    }
    case 'draft':
      draftCheck(p,d)
      update(p,{revision:d.revision+1,draft:d.draft})
      return {revision:d.revision+1}
    case 'save':{
      draftCheck(p,d)
      const {input_id}=snapshot(p,d.input)
      const b=d.board?await revise(ctx,d.board,{base_hash:d.hash,input_id,creative:d.creative,locked_shot_ids:d.locks,
        video_id:d.video,feedback_id:d.feedback}):
        newBoard(p,input_id,d.creative,'manual',{locks:d.locks})
      draftCheck(p,d)
      saved(b)
      break
    }
    case 'approve':{
      draftCheck(p,d)
      const b=base()
      if(project(p).active!==b.board_id||b.content_hash!==d.hash)fail('STALE_BOARD')
      if(ed&&project(p).draft)fail('STALE_BOARD')
      approve(p,b,d.retained||[],ed?validateCut:undefined)
      update(p,{lastPlan:null})
      break
    }
    case 'generate':
    case 'suggest':{
      if(d.authorized!==true)fail('CONFIRM')
      requireSettings('deepseek')
      const spec=name==='generate'?{input_id:snapshot(p,d.input).input_id,requirements:d.requirements,
        parent_board_id:d.board||undefined,video_id:d.video}:d.scopeEdit
      const {operation,reused}=startStory(ctx,d.key,spec,name==='suggest'?d.board:undefined,d.repeatOf)
      const result=state(p)
      if(reused&&!['preparing','running'].includes(operation.status))result.previous=operation.operation_id
      return result
    }
    case 'accept':
    case 'reject':{
      draftCheck(p,d)
      const b=base()
      if(b.content_hash!==d.hash)fail('STALE_BOARD')
      if(d.proposal) {
        const q=get(p,'proposal',d.proposal)
        if(name==='reject')dismissProposal(p,d.board,d.proposal,{status:'rejected',base_hash:d.hash})
        else {
          const next=await revise(ctx,b.board_id,{base_hash:d.hash,proposal_id:d.proposal,patch:q.patch,video_id:q.scope.video_id})
          draftCheck(p,d)
          saved(next)
        }
      } else if(name==='accept')saved(b)
      else update(p,{dismissed:[...(project(p).dismissed||[]),b.board_id]})
      break
    }
    case 'plan':await compile(ctx,d);break
    case 'submit':case 'retry':case 'reconcile':await submit(ctx,name,d);break
    case 'adopt':
    case 'feedback':{
      if(ed)draftCheck(p,d)
      const archive=project(p).archive.find(a=>a.id===d.id)
      const adopting=name==='adopt'
      if(adopting&&d.confirmed!==true)fail('CONFIRM')
      if(archive) {
        if(adopting)update(p,{adopted_video_id:archive.id})
        else {
          const {at_ms,feedback,shot_ids}=d.body
          if(!feedback?.trim()||(at_ms!==undefined&&(!Number.isSafeInteger(at_ms)||at_ms<0||at_ms>Math.ceil(archive.duration*1000)+50))||
             !shot_ids.every(id=>archive.shots.some(s=>s.shot_id===id)))fail('FEEDBACK_TIME')
          insert('feedback',{project_id:p,video_id:d.id,board_id:archive.id,at_ms,feedback,shot_ids,
            feedback_id:uid('feedback'),created_at:now()},d.id)
        }
      }else{
        const result=await review(ctx,d.id,adopting?{confirmed:true}:d.body,adopting)
        if(ed&&!adopting)reviewCut(p,ed,result)
      }
      break
    }
    default:fail('UNKNOWN',404)
  }
  return state(p,undefined,ed)
}
function stream(request,path,film) {
  const size=statSync(path).size
  const type=film?'video/mp4':'image/'+path.split('.').pop().replace(/^jpg$/,'jpeg')
  const headers={'Accept-Ranges':'bytes','Content-Type':type,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}
  let start=0,end=size-1
  const range=request.headers.get('range')
  if(range){
    const m=/^bytes=(\d*)-(\d*)$/.exec(range)
    if(!m||!(m[1]||m[2]))fail('RANGE',416)
    start=m[1]?+m[1]:Math.max(0,size-Number(m[2]))
    if(m[1]&&m[2])end=Math.min(+m[2],end)
    if(start>end)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}})
    headers['Content-Range']='bytes '+start+'-'+end+'/'+size
  }
  headers['Content-Length']=String(end-start+1)
  return new Response(request.method==='HEAD'?null:Readable.toWeb(createReadStream(path,{start,end})),{status:range?206:200,headers})
}
export async function handle(request) {
  const url=new URL(request.url),headers={'Cache-Control':'no-store'}
  try {
    const [name,p,id]=url.pathname.split('/').slice(4)
    const token=request.headers.get('cookie')?.match(/(?:^|;\s*)fc_video_space=([a-f0-9]{64})(?:;|$)/)?.[1]
    const secret=token||randomBytes(32).toString('hex')
    const owner=hash(secret)
    if(['GET','HEAD'].includes(request.method)&&token&&['image','movie'].includes(name)){
      owned(owner,p)
      if(name==='image')return stream(request,imageFile(p,id),false)
      const video=get(p,'video',id)
      return stream(request,project(p).edition?editionPath(p,video):filePath(video.file_key),true)
    }
    if(request.method!=='POST'||request.headers.get('origin')!==url.origin||
       !request.headers.get('content-type')?.startsWith('application/json'))fail('WORKSPACE',403)
    if(!token){
      if(name!=='state')fail('WORKSPACE',403)
      headers['Set-Cookie']='fc_video_space='+secret+'; HttpOnly; SameSite=Strict; Path=/api/video-generation/lab/; Max-Age=31536000'+(url.protocol==='https:'?'; Secure':'')
    }
    const data=await request.json()
    const ed=editionFor(data.scope,data.listing)
    const scope=workspace(owner,data.scope,ed?.id)
    const result=await action(scope,name,data,ed)
    if(ed&&name==='state')result.hasHistory=hasHistory(owner,data.scope)
    if(result.operations)result.dismissed=project(scope).dismissed||[]
    return Response.json(result,{headers})
  } catch(e) {
    // Do not return vendor payloads, URLs, paths, stack traces or credentials.
    return Response.json({error:e.info?.code||'UNAVAILABLE'},{status:e.status||422,headers})
  }
}
