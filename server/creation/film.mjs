import {partition} from '../video-lab/core/workflow/grouping.ts'
import {check,sha} from './domain.mjs'
import {readFileSync} from 'node:fs'
import {execFile} from 'node:child_process'
import {createRequire} from 'node:module'
import {access,chmod,copyFile} from 'node:fs/promises'
import {constants} from 'node:fs'
import {promisify} from 'node:util'
import {mkdtemp,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import sharp from 'sharp'
const exec=promisify(execFile)
const require=createRequire(import.meta.url)
// Existing images keep their system tools. On minimal Linux images use only
// the matching locked binary. The publisher installs npm packages without scripts.
async function run(command,args,options){
  try{return await exec(command,args,options)}catch(error){
    if(error.code!=='ENOENT'||process.platform!=='linux'||!['x64','arm64'].includes(process.arch))throw error
  }
  const binary=require.resolve('@'+command+'-installer/linux-'+process.arch+'/'+command)
  try{await access(binary,constants.X_OK)}catch{
    const dir=await mkdtemp(join(tmpdir(),'fc-tool-'))
    try{
      const filename=join(dir,command)
      await copyFile(binary,filename)
      await chmod(filename,0o700)
      return await exec(filename,args,options)
    }finally{await rm(dir,{recursive:true,force:true})}
  }
  return exec(binary,args,options)
}
const materials=new URL('../video-lab/materials/fc12-us-listing/',import.meta.url)
const {versions}=JSON.parse(readFileSync(new URL('case.json',materials)))
export function masters(scope){
  if(scope.product!=='demo-B08JTPNQP1'||scope.market!=='US'||scope.purpose!=='listing'||scope.platform!=='amazon')return []
  return versions.map(({version,film})=>({
    version,file:new URL(film.src,materials),digest:film.sha256,
    shots:film.shots.map((s,i)=>({id:s.shot_id,label:'镜头 '+(i+1),kind:'shot',section:'story',refs:[],locked:[],
      fields:{title:s.title,action:s.action,camera:s.camera,seconds:String(s.end-s.start),subtitle:s.caption,voice:'',join:'free',prompt:s.action}}))
  }))
}
// Keep archived cue sheets out of editable blocks, generation inputs and visual fingerprints.
export function archivedTiming(scope,edition){
  if(!edition.master||!masters(scope).some(v=>v.version===edition.master))return
  const {film,source_storyboard:source}=versions.find(v=>v.version===edition.master)
  const board=edition.blocks.filter(b=>b.kind==='shot')
  const matches=board.length===film.shots.length&&board.every((b,i)=>b.id===film.shots[i].shot_id&&
    Math.round(+b.fields.seconds*1000)===source.shots[i].duration_ms)
  if(!matches)return
  return Object.fromEntries(board.map((b,i)=>{
    const original=film.shots[i],shot=source.shots[i]
    const same=b.fields.action===original.action&&b.fields.camera===original.camera&&b.fields.prompt===original.action&&!b.refs.length
    const cues=b.fields.subtitle===original.caption?source.subtitles.filter(x=>x.shot_id===b.id):[]
    return [b.id,{beats:same?shot.beats:[],cues,same}]
  }))
}
export function planFilm(rows,snap,asset,previous=[],archive,force=false){
  const board=rows.filter(b=>b.kind==='shot'),ratio=snap.ratio
  check(board.length&&board.every(b=>b.fields.action||b.fields.prompt),'请先完善并确认分镜')
  const core=snap.sources.slice(0,1)
  check(core.length,'请选择经授权的商品主图')
  const refs=[...new Set([...core,...board.flatMap(b=>b.refs)])]
  const assets=refs.map(asset).map(({id,revision,digest},i)=>({asset_id:id,revision,digest,role:i?'detail':'core'}))
  const shots=board.map(b=>({shot_id:b.id,duration_ms:Math.round(Number(b.fields.seconds)*1000),join_next:b.fields.join,reference_ids:b.refs,fields:b.fields}))
  const input={assets,target:{aspect_ratio:ratio}}
  function describe({shots,ms,images}){
    const prompt=['Match the same reference product throughout. Preserve proportions, colors, closures and markings. No added lettering, subtitles, logos or sound.',
      ...shots.map((s,i)=>[i+1,s.duration_ms/1000+'s',s.fields.title,s.fields.action,s.fields.camera,s.fields.prompt,
        'reference order '+s.reference_ids.map(id=>images.findIndex(a=>a.asset_id===id)+1)].join(' · '))].join('\n')
    const args={model:'ng-h3-dto',resolution:'768p',ratio,duration:Math.max(3,Math.ceil(ms/1000)),generate_audio:false,prompt,images,shot_ids:shots.map(s=>s.shot_id)}
    return {...args,kind:'video',refs:images.map(i=>i.asset_id),fingerprint:sha(args)}
  }
  // Old cuts can be retained only at audited edit boundaries, including fractional PTS.
  const matched=archive&&ratio==='16:9'&&!force&&archive.shots.length===board.length&&board.every((b,i)=>b.id===archive.shots[i].id)
  const same=board.map((b,i)=>matched&&sha(b.fields)===sha(archive.shots[i].fields)&&!b.refs.length)
  const offsets=[0]
  for(const b of archive?.shots||[])offsets.push(offsets.at(-1)+Number(b.fields.seconds))
  function split(start,end){
    const history=previous.filter(u=>shots.slice(start,end).some(s=>u.shot_ids[0]===s.shot_id))
    const seq=shots.slice(start,end),matches=(r,u)=>describe(r).fingerprint===u.fingerprint
    let grouped
    try{grouped=partition(seq,input,'ng-h3-dto','768p',history,matches)}
    catch{
      // Frame-authored source timings are fractional. Round only the order duration up, never the storyboard.
      grouped=partition(seq,input,'ng-h3-dto','768p',history,matches,true)
    }
    return grouped.ranges.map(r=>{
        const a=describe(r),prior=!force&&previous.find(p=>p.fingerprint===a.fingerprint&&p.file)
        return prior?{...a,file:prior.file,seconds:prior.seconds,reused:prior.order||prior.reused}:a
      })
  }
  let parts
  if(matched){
    // Search all valid runs; minimize the amount of baked material to replace.
    const best=new Map([[shots.length,{cost:0,units:[]}]])
    for(let i=shots.length-1;i>=0;i--){
      if(i&&shots[i-1].join_next==='must')continue
      for(let j=shots.length;j>i;j--){
        if(!best.has(j)||shots[j-1].join_next==='must')continue
        const keep=same.slice(i,j).every(Boolean)
        let units
        try{units=keep?[{master:archive.version,start:offsets[i],seconds:offsets[j]-offsets[i],shot_ids:board.slice(i,j).map(b=>b.id)}]:split(i,j)}
        catch{continue}
        const cost=best.get(j).cost+units.reduce((sum,u)=>sum+(u.master||u.file?0:u.duration*1000)+1,0)
        if(cost<(best.get(i)?.cost??Infinity))best.set(i,{cost,units:[...units,...best.get(j).units]})
      }
    }
    parts=best.get(0)?.units
  }
  if(!parts){try{parts=split(0,shots.length)}catch{check(false,'镜头时长、相邻衔接或参考图数量不满足制作条件，请调整分镜')}}
  let at=1
  for(const unit of parts){
    unit.range=[at,at+unit.shot_ids.length-1]
    unit.titles=unit.shot_ids.map(id=>board.find(b=>b.id===id).fields).map(f=>({text:f.subtitle,seconds:+f.seconds}))
    at+=unit.shot_ids.length
  }
  return parts
}
export async function probe(path){
  const {stdout}=await run('ffprobe',['-v','error','-of','json','-show_streams','-show_format',path],{timeout:30000})
  const info=JSON.parse(stdout),v=info.streams.find(s=>s.codec_type==='video')
  check(v&&Number(info.format.duration)>0&&Number(info.format.duration)<3600,'视频无法解析')
  return {seconds:Number(v.duration||info.format.duration),width:v.width,height:v.height,audio:info.streams.some(s=>s.codec_type==='audio')}
}
const ff=(...args)=>run('ffmpeg',['-nostdin','-loglevel','error','-y',...args],{timeout:300000})
export async function mute(src,dest,ratio,duration){
  const meta=await probe(src)
  check(Math.abs(meta.width/meta.height-(ratio==='9:16'?9/16:16/9))<.06&&Math.abs(meta.seconds-duration)<Math.max(.85,duration*.14),'视频比例或时长不符')
  await ff('-i',src,'-map','0:v:0','-c:v','copy','-an','-movflags','+faststart',dest)
  const clean=await probe(dest)
  check(!clean.audio)
  return {...clean,removedAudio:meta.audio}
}
async function titleCard(text,width,path){
  const escaped=text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  const glyph=await sharp({text:{text:'<span foreground="white">'+escaped+'</span>',font:'sans bold '+Math.floor(width*.032),width:Math.floor(width*.85),align:'center',rgba:true}}).png().toBuffer()
  const {height}=await sharp(glyph).metadata()
  await sharp({create:{width,height:height+36,channels:4,background:'#101919bc'}}).composite([{input:glyph}]).png().toFile(path)
}
export async function assemble(units,ratio,locate,save,music){
  const dir=await mkdtemp(join(tmpdir(),'fc-film-'))
  try{
    const [w,h]=ratio==='9:16'?[768,1376]:[1376,768],list=[]
    let total=0
    for(const [index,unit] of units.entries()){
      const src=locate(unit),target=join(dir,index+'.mp4')
      const duration=unit.master?unit.seconds:(await probe(src)).seconds
      const args=['-i',src],filters=[]
      const trim=unit.master?'trim=start='+unit.start+':end='+(unit.start+duration)+',':''
      filters.push('[0:v]'+trim+'setpts=PTS-STARTPTS,scale='+w+':'+h+':force_original_aspect_ratio=decrease,pad='+w+':'+h+':(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30[v0]')
      if(!unit.master){
        let at=0
        for(const cue of unit.titles){
          const end=at+cue.seconds/unit.titles.reduce((sum,x)=>sum+x.seconds,0)*duration
          if(cue.text){
            const n=filters.length,path=join(dir,index+'-'+n+'.png')
            await titleCard(cue.text,w,path);args.push('-i',path)
            filters.push('[v'+(n-1)+']['+n+":v]overlay=0:H-h-H*0.09:enable='gte(t,"+at+')*lt(t,'+end+")'[v"+n+']')
          }
          at=end
        }
      }
      await ff(...args,'-filter_complex',filters.join(';'),'-map','[v'+(filters.length-1)+']','-an','-c:v','libx264','-preset','veryfast','-pix_fmt','yuv420p',target)
      list.push("file '"+index+".mp4'");total+=(await probe(target)).seconds
    }
    const manifest=join(dir,'sequence.txt'),result=join(dir,'film.mp4')
    await writeFile(manifest,list.join('\n'))
    await ff('-f','concat','-safe','1','-i',manifest,...(music?['-stream_loop','-1','-i',music,'-map','0:v','-map','1:a:0','-c:a','aac','-shortest']:['-an']),'-c:v','copy','-movflags','+faststart',result)
    const meta=await probe(result)
    check(Math.abs(meta.seconds-total)<.3&&meta.audio===!!music,'合成后时长或音轨异常')
    return await save(result,meta)
  }finally{await rm(dir,{recursive:true,force:true})}
}
