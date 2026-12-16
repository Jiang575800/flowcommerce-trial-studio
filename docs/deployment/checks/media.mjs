// Mounted read-only at /app/.fc-check, invoked with --network none. All inputs here are synthetic.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'
import {readdirSync,existsSync,writeFileSync,readFileSync,statSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import sharp from 'sharp'
import {jpeg,payload} from '../server/creation/provider.mjs'
import {probe,mute,assemble} from '../server/creation/film.mjs'
import {partition} from '../server/video-lab/core/workflow/grouping.ts'
import {grantWindow} from '../server/creation/queue.mjs'
import {sha} from '../server/creation/domain.mjs'
const bare=process.argv[2]==='bare'
const out=(name,details)=>console.log(JSON.stringify({name,details}))
const cmd=(bin,...args)=>execFileSync(bin,args,{encoding:'utf8',maxBuffer:8e6,timeout:60000})
const work=mkdtempSync(join(tmpdir(),'fc-docker-'))
process.chdir(work)
try {
 const db=new DatabaseSync(':memory:')
 const sqlite=db.prepare('select sqlite_version() as version').get().version
 db.exec('CREATE TABLE probe(n INTEGER); INSERT INTO probe VALUES(1)')
 assert.equal(db.prepare('SELECT n FROM probe').get().n,1)
 db.close()
 const info={node:process.version,npm:cmd('npm','-v').trim(),platform:process.platform,arch:process.arch,uid:process.getuid(),os:readFileSync('/etc/os-release','utf8').split('\n')[0],sqlite,typescript:process.features.typescript,vips:sharp.versions.vips,sharp:sharp.versions.sharp,glibc:process.report.getReport().header.glibcVersionRuntime}
 out('environment',info)
 assert.ok(info.uid!==0)
 const deps={}
 for (const name of ['sharp','@ngrok/ngrok','zod','image-size','ipaddr.js','cos-nodejs-sdk-v5','opencc-js','@huggingface/transformers']) {
   const mod=await import(name)
   const ver=JSON.parse(readFileSync('/app/node_modules/'+name+'/package.json')).version
   assert.ok(Object.keys(mod).length>0)
   if(name==='@ngrok/ngrok') assert.equal(typeof mod.default.SessionBuilder,'function')
   if(name==='@huggingface/transformers') assert.equal(typeof mod.pipeline,'function')
   deps[name]=ver
 }
 out('imports',deps)
 const group=partition([{shot_id:'shot-1',duration_ms:3000,join_next:'free',reference_ids:[]}],{assets:[{role:'core',asset_id:'image-1'}],target:{aspect_ratio:'16:9'}},'ng-h3-dto','768p')
 assert.equal(group.ranges[0].ms,3000)
 out('ts.partition + reference window (ms)',{groups:group.ranges.length,short:grantWindow({kind:'video',duration:3}),long:grantWindow({kind:'video',duration:30})})
 const paint={create:{width:2400,height:1200,channels:4,background:'#275aaa9f'}}
 const tile=await sharp({create:{width:180,height:140,channels:3,background:'#ffbc20'}}).png().toBuffer()
 const input=await sharp(paint).composite([{input:tile,left:10,top:10}]).png().toBuffer()
 const pix=await sharp(input).extract({left:30,top:30,width:1,height:1}).raw().toBuffer()
 assert.equal(pix[0],255);assert.equal(pix[1],188)
 out('sharp.composite',{pixel:[...pix]})
 for (const type of ['jpeg','png','webp']) {
   const orig=await sharp(input).toFormat(type).toBuffer()
   assert.equal((await sharp(orig).metadata()).format,type)
   const b64=orig.toString('base64')
   assert.deepEqual(Buffer.from(b64,'base64'),orig)
   const sizes=[]
   for(const vision of [false,true]){
     const f=await jpeg(orig,vision), m=await sharp(f).metadata()
     assert.equal(m.format,'jpeg');assert.equal(m.hasAlpha,false)
     assert.deepEqual([m.width,m.height],vision?[544,272]:[2048,1024])
     const req=await payload({kind:vision?'vision':'image',prompt:'offline'},[f])
     const uri=vision?req.messages[0].content[1].image_url.url:req.images[0]
     assert.ok(uri.startsWith('data:image/jpeg;base64,'))
     assert.equal(sha(Buffer.from(uri.split(',')[1],'base64')),sha(f))
     sizes.push(m.width+'x'+m.height)
   }
   out('provider.jpeg + payload',{type,bytes:orig.length,sizes,base64:'exact'})
 }
 const sys={}
 for(const binary of ['ffmpeg','ffprobe','fc-list']) {
   try{sys[binary]=cmd(binary,binary==='fc-list'?'--version':'-version').split('\n')[0]||'installed'}catch(e){sys[binary]=e.code}
 }
 out('tools',sys)
 const glyph=async text=>sharp({text:{text:'<span foreground="white">'+text+'</span>',font:'sans bold 48',width:960,align:'center',rgba:true}}).png().toBuffer()
 const labels=['中文上架','FlowCommerce']
 for(const text of labels){
   try{
     const buf=await glyph(text),m=await sharp(buf).metadata()
     assert.ok(m.hasAlpha&&m.width>20&&m.height>10)
     out('text',{text,size:[m.width,m.height],hasAlpha:m.hasAlpha})
   }catch(e){out('text-failed',{text,message:e.message.slice(0,160)});if(!bare)throw e}
 }
 if(bare) {
   try {await probe('synthetic-file-not-required.mp4')}catch(e){out('film.probe without tools',e.code)}
   out('bare-fonts',existsSync('/usr/share/fonts')?readdirSync('/usr/share/fonts',{recursive:true}).length:0)
 }else{
   for(const lang of ['zh-cn','en']){
     const families=cmd('fc-list',':lang='+lang,'family').trim().split('\n').filter(Boolean)
     assert.ok(families.length>0)
     const match=cmd('fc-match','sans:lang='+lang,'-f','%{family}').trim()
     out('font-coverage',{lang,match,count:families.length})
   }
   for(const code of ['4e2d','6587','4e0a','67b6','0041'])assert.ok(cmd('fc-list',':charset='+code,'file').trim().length>0)
   out('deb',cmd('dpkg-query','-W','-f='+String.fromCharCode(36)+'{Package}='+String.fromCharCode(36)+'{Version}\\n','ffmpeg','fontconfig','fonts-dejavu-core','fonts-noto-cjk','ca-certificates').trim().split('\n'))
   out('ffmpeg-codecs',cmd('ffmpeg','-hide_banner','-encoders').split('\n').filter(x=>/\b(libx264|aac)\b/.test(x)))
   const srcs=[],ff=(...args)=>cmd('ffmpeg','-hide_banner','-nostdin','-loglevel','error','-y',...args)
   const streams=path=>JSON.parse(cmd('ffprobe','-v','error','-show_entries','stream=codec_name,pix_fmt,width,height,sample_rate,channels,nb_frames,duration','-of','json',path)).streams
   for (const [i,colour] of ['blue','red'].entries()){
     const file='src'+i+'.mp4',quiet='mute'+i+'.mp4'
     ff('-f','lavfi','-i','color=c='+colour+':s=640x360:r=30:d=1','-f','lavfi','-i','sine=frequency='+(i?880:440)+':sample_rate=48000:duration=1','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-shortest',file)
     const before=await probe(file),after=await mute(file,quiet,'16:9',1)
     assert.deepEqual(streams(file).map(s=>s.codec_name),['h264','aac'])
     assert.equal(before.audio,true);assert.ok(after.removedAudio&&!after.audio)
     assert.deepEqual(streams(quiet).map(s=>s.codec_name),['h264'])
     srcs.push({path:quiet,titles:[{text:labels[i],seconds:1}]})
     out('film.probe+mute',{i,before,after})
   }
   ff('-f','lavfi','-i','sine=frequency=660:sample_rate=48000:duration=0.6','-c:a','libmp3lame','bg.mp3')
   const result='result.mp4'
   const meta=await assemble(srcs,'16:9',u=>u.path,(file,m)=>{writeFileSync(result,readFileSync(file));return m},'bg.mp3')
   const tracks=streams(result)
   assert.deepEqual(tracks.map(s=>s.codec_name),['h264','aac'])
   assert.deepEqual([meta.width,meta.height,meta.audio],[1376,768,true])
   assert.equal(tracks[0].nb_frames,'60');assert.ok(Math.abs(meta.seconds-2)<0.1)
   ff('-xerror','-i',result,'-map','0:v','-map','0:a','-f','null','-')
   out('film.assemble+full decode',{meta,bytes:statSync(result).size,digest:sha(readFileSync(result)),tracks})
   for (const [i,pos] of ['0.40','1.40'].entries()){
     const frame='frame'+i+'.png'
     ff('-ss',pos,'-i',result,'-frames:v','1','-threads','1',frame)
     const data=await sharp(frame).removeAlpha().raw().toBuffer()
     const pixel=(x,y)=>[...data.subarray((1376*y+x)*3,(1376*y+x)*3+3)]
     const channel=i?0:2,body=pixel(100,300),band=pixel(100,680)
     assert.ok(body[channel]>230&&band[channel]>35&&band[channel]<165&&band[channel]>band[1]+25)
     let white=0
     for(let y=590;y<705;y++)for(let x=330;x<1040;x++){const k=(1376*y+x)*3;if(data[k]>205&&data[k+1]>205&&data[k+2]>205)white++}
     assert.ok(white>100)
     out('segment + translucent title',{i,pos,body,band,whitePixels:white})
     if(process.env.FC_PROBE_PREVIEW==='1')await sharp(frame).extract({left:380,top:584,width:616,height:144}).png().toFile('/tmp/title-'+i+'.png')
   }
   const pcm=execFileSync('ffmpeg',['-v','error','-i',result,'-vn','-ac','1','-ar','48000','-f','s16le','pipe:1'])
   for(const s of [0.2,1.2]){
     function level(hz){
       let a=0,b=0
       for(let i=0;i<9600;i++){
         const sample=pcm.readInt16LE(2*(Math.round(s*48000)+i))
         const theta=2*Math.PI*hz*i/48000
         a+=sample*Math.cos(theta);b+=sample*Math.sin(theta)
       }
       return Math.round(2*Math.hypot(a,b)/9600)
     }
     const tones=[440,660,880].map(level)
     out('sound [440,660,880] Hz',{s,tones})
     assert.ok(tones[1]>200&&tones[1]>10*Math.max(tones[0],tones[2]))
   }
   assert.equal(readdirSync(tmpdir()).filter(p=>p.startsWith('fc-film-')).length,0)
   out('film scratch cleaned',true)
 }
}finally{process.chdir('/app');rmSync(work,{recursive:true,force:true})}
