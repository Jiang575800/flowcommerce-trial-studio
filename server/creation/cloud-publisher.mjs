import {check,sha,uuid} from './domain.mjs'
import {upload} from './cloud-store.mjs'

// Public, permanent object URLs are never accepted as video references.
// Persist only revocable file IDs, never the bearer URLs or a vendor payload.
export function cloudPublisher(app,db,verify=fetch,now=Date.now){
  const maxTtl=3600000
  async function remove(lease){
    if(!lease?.files.length)return
    const result=await app.deleteFile({fileList:lease.files})
    if(result.code||result.fileList?.length!==lease.files.length||
      result.fileList.some(x=>x.code&&!['SUCCESS','STORAGE_FILE_NONEXIST'].includes(x.code)))throw Error('Reference cleanup failed')
    db.put('cloudLease',{...lease,files:[],state:'done'})
  }
  async function sweep(){
    for(const lease of db.list('cloudLease',undefined,null,true)){
      const state=db.get('order',lease.order)?.state
      if(lease.expires<=now()||['failed','invalid','done','download','downloading','download_failed','cancelled'].includes(state)){
        try{await remove(lease)}catch{/* Retry on the next wake-up. */}
      }
    }
  }
  async function grant(buffers,ttl,{order,tenant}){
    check(order&&tenant&&buffers.length&&buffers.length<=9&&ttl>0&&ttl<=maxTtl)
    const lease={id:uuid(),owner:tenant,order,state:'active',expires:now()+ttl,files:[]}
    const release=()=>remove(lease)
    try{
      for(const buf of buffers){
        check(Buffer.isBuffer(buf)&&buf.length<12000000&&buf.readUInt16BE(0)===0xffd8)
        lease.files.push(await upload(app,'fc-temporary/'+uuid()+'.jpg',buf))
      }
      const maxAge=Math.ceil(ttl/1000)
      const result=await app.getTempFileURL({fileList:lease.files.map(fileID=>({fileID,maxAge}))})
      check(!result.code&&result.fileList.length===buffers.length)
      const urls=[]
      for(const [index,file] of lease.files.entries()){
        const entry=result.fileList.find(v=>(v.fileID||v.fileid||v.file_id)===file)
        check(entry&&(!entry.code||entry.code==='SUCCESS'))
        const url=new URL(entry.tempFileURL||entry.download_url)
        check(url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&url.search.length>10&&
          /\.(?:tcloudbase\.com|myqcloud\.com|tcb\.qcloud\.la|tcb-api\.tencentcloudapi\.com)$/.test(url.hostname))
        const effective=entry.maxAge??entry.max_age
        if(effective>0)lease.expires=Math.min(lease.expires,now()+effective*1000)
        const end=url.searchParams.get('q-sign-time')?.split(';')[1]
        if(end)lease.expires=Math.min(lease.expires,Number(end)*1000)
        const response=await verify(url.href,{redirect:'error',credentials:'omit',signal:AbortSignal.timeout(20000)})
        check(response.status===200&&response.headers.get('content-type')?.split(';')[0]==='image/jpeg'&&
          sha(Buffer.from(await response.arrayBuffer()))===sha(buffers[index]))
        urls.push(url.href)
      }
      db.put('cloudLease',lease)
      return {urls,expires:lease.expires,release}
    }catch{
      try{await release()}catch{db.put('cloudLease',{...lease,expires:now()})}
      throw Error('Temporary reference unavailable')
    }
  }
  return {maxTtl,grant,sweep,close(){}}
}
