// CloudBase is authoritative. Each request or worker gets its own synchronous
// view, so mutations made while awaiting an upstream service are never shared.
import {gzipSync,gunzipSync} from 'node:zlib'
import {mkdtempSync,readFileSync,writeFileSync,existsSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {sha} from './domain.mjs'
import {operations} from './store.mjs'

const collection='fc_creation'
const keyOf=(type,id)=>sha([type,id]).slice(0,32)
const done=new Set(['done','failed','cancelled','held','invalid','download_failed','post_failed'])
export class Changed extends Error {}
function ok(result){
  if(!result||result.code)throw Error('CloudBase operation failed')
  return result
}
// CloudBase can reject a missing document instead of returning an empty array.
// Only the explicit not-found code is safe to treat as absence.
export async function optionalDocument(ref){
  let result
  try{result=await ref.get()}catch(error){
    if(error?.code==='DOCUMENT_NOT_FOUND')return
    throw error
  }
  if(result?.code==='DOCUMENT_NOT_FOUND')return
  const {data}=ok(result)
  if(data===undefined)throw Error('Missing data')
  return Array.isArray(data)?data[0]:data
}
async function head(db){
  const value=await optionalDocument(db.collection(collection).doc('head'))
  if(!value)return {seq:0,count:0,billingSeq:0}
  if(value.schema!==1||!Number.isSafeInteger(value.cursor)||!Number.isSafeInteger(value.count))throw Error('Unknown record schema')
  const billingSeq=value.billingSeq??0
  if(!Number.isSafeInteger(billingSeq)||billingSeq<0||billingSeq>value.cursor)throw Error('Invalid billing cursor')
  return {seq:value.cursor,count:value.count,billingSeq}
}
export async function upload(app,cloudPath,fileContent){
  // A buffer has no file name for MIME inference. The model fetch must
  // receive the verified JPEG, not an untyped object or a download page.
  const headers=cloudPath.endsWith('.jpg')?{'Content-Type':'image/jpeg'}:{}
  const {fileID}=ok(await app.uploadFile({cloudPath,fileContent,headers}))
  if(!fileID?.startsWith('cloud://'))throw Error('Missing storage id')
  return fileID
}
async function download(app,fileID,digest){
  const {fileContent}=ok(await app.downloadFile({fileID}))
  const buf=Buffer.from(fileContent)
  if(sha(buf)!==digest)throw Error('Cloud storage checksum mismatch')
  return buf
}
async function encode(app,entry){
  const buffer=gzipSync(entry.value)
  if(buffer.length<96000)return {data:buffer.toString('base64')}
  // A large edition is immutable and addressable before the transaction commits.
  const digest=sha(buffer)
  return {digest,file:await upload(app,'fc-private/records/'+digest+'.gz',buffer)}
}
async function decode(app,doc){
  const bytes=doc.file?await download(app,doc.file,doc.digest):Buffer.from(doc.data,'base64')
  const value=gunzipSync(bytes,{maxOutputLength:32000000}).toString()
  const row=JSON.parse(value)
  if(keyOf(doc.type,row.id)!==doc._id)throw Error('Unexpected document key')
  return {type:doc.type,value,seq:doc.seq,birth:doc.birth}
}

export function cloudStore(app){
  const database=app.database()
  let cached={seq:0,billingSeq:0,rows:new Map()},loading
  async function load(){
    // Cursor pagination on unique, monotonically increasing sequence numbers.
    // Each document contains only its latest value. A cold start never replays
    // old poll events or downloads historical media files.
    const start=await head(database)
    if(start.seq<cached.seq)throw Error('Cloud database is behind the last read')
    if(start.seq===cached.seq&&cached.rows.size===start.count)return cached
    const rows=new Map(cached.rows)
    let cursor=cached.seq
    while(cursor<start.seq){
      const result=ok(await database.collection(collection).where({seq:database.command.gt(cursor)})
        .orderBy('seq','asc').limit(16).get())
      if(!result.data?.length)throw new Changed()
      for(const doc of result.data){
        if(doc.seq>start.seq)throw new Changed()
        if(doc.seq<=cursor)throw new Changed()
        rows.set(doc._id,await decode(app,doc))
        cursor=doc.seq
      }
    }
    if(rows.size!==start.count||(await head(database)).seq!==start.seq)throw new Changed()
    cached={seq:start.seq,billingSeq:start.billingSeq,rows}
    return cached
  }
  async function open(){
    loading??=load().finally(()=>{loading=null})
    const snapshot=await loading
    const rows=new Map(snapshot.rows)
    let dirty=new Map(),scratch,position=snapshot.seq
    const get=(type,id,owner)=>{
      if(!id)return
      const item=rows.get(keyOf(type,id))
      if(!item)return
      const row=JSON.parse(item.value)
      if(owner===undefined||owner===row.owner)return row
    }
    const put=(type,row)=>{
      const key=keyOf(type,row.id),old=rows.get(key)
      const entry={value:JSON.stringify(row),type,birth:old?.birth??++position,seq:old?.seq}
      if(entry.value!==old?.value){dirty.set(key,entry);rows.set(key,entry)}
      return row
    }
    const list=(type,owner,scope,active=false)=>[...rows.values()].filter(x=>x.type===type)
      .sort((a,b)=>b.birth-a.birth).map(x=>JSON.parse(x.value))
      .filter(r=>(owner===undefined||owner===r.owner)&&(!scope||scope===r.scope)&&(!active||!done.has(r.state)))
    const atomic=fn=>{
      const before=new Map(dirty)
      try{return fn()}catch(error){
        for(const key of dirty.keys()){
          const prior=before.get(key)||snapshot.rows.get(key)
          if(prior)rows.set(key,prior)
          else rows.delete(key)
        }
        dirty=before
        throw error
      }
    }
    function path(a){
      if(!/^[a-f0-9]{64}$/.test(a.digest)||!['original','jpg','mp4','audio'].includes(a.ext))throw Error('Invalid file')
      scratch??=mkdtempSync(join(tmpdir(),'fc-media-'))
      return join(scratch,a.digest+'.'+a.ext)
    }
    async function ensure(a){
      if(!existsSync(path(a))){
        const bytes=await download(app,a.fileID,a.digest)
        writeFileSync(path(a),bytes,{mode:0o600})
      }
      return a
    }
    async function flush(strict=true,submitting=false){
      if(!dirty.size)return
      const docs=[]
      for(const [key,entry] of dirty){
        if(entry.type==='asset'){
          const a=JSON.parse(entry.value)
          if(!a.fileID){
            const buf=readFileSync(path(a))
            if(sha(buf)!==a.digest)throw Error('Invalid asset')
            a.fileID=await upload(app,'fc-private/assets/'+a.id+'.'+a.ext,buf)
            entry.value=JSON.stringify(a)
          }
        }
        docs.push({key,entry,data:await encode(app,entry)})
      }
      // Enqueue and claim compare the entire snapshot (budgets, limits, leases).
      // After provider I/O only unrelated writes may be merged.
      const billed=docs.some(({entry})=>entry.type==='order'&&JSON.parse(entry.value).cost!=null)
      const written=await database.runTransaction(async tx=>{
        const current=await head(tx),table=tx.collection(collection)
        if(strict&&current.seq!==snapshot.seq)throw new Changed()
        // An unrelated reconciliation may have increased the total after claim.
        if(submitting&&current.billingSeq!==snapshot.billingSeq)throw new Changed()
        if(!strict)for(const {key,entry} of docs){
          const prior=await optionalDocument(table.doc(key))
          if(prior?.seq!==entry.seq)throw new Changed()
        }
        let {seq,count}=current
        for(const {key,entry,data} of docs){
          seq++
          if(!entry.seq)count++
          ok(await table.doc(key).set({...data,type:entry.type,seq,birth:entry.seq?entry.birth:seq}))
        }
        ok(await table.doc('head').set({schema:1,cursor:seq,count,billingSeq:billed?seq:current.billingSeq}))
        return seq
      })
      if(!Number.isSafeInteger(written))throw Error('Unconfirmed transaction')
      docs.forEach(({entry},i)=>{
        const seq=written-docs.length+i+1
        if(!entry.seq)entry.birth=seq
        entry.seq=seq
      })
      dirty.clear()
    }
    return {...operations({atomic,get,put,list,path}),ensure,flush,checkpoint:()=>flush(false,true),
      writable:()=>true,close(){if(scratch)rmSync(scratch,{recursive:true,force:true})}}
  }
  return {open}
}
