import {createRequire} from 'node:module'
const require=createRequire(import.meta.url)
import {readFileSync} from 'node:fs'
import {check,sha,uuid} from './domain.mjs'
import sharp from 'sharp'

function settings(env){
  const {FC_COS_BUCKET:Bucket,FC_COS_REGION:Region,FC_COS_PREFIX:prefix='fc/refs'}=env
  const maxTtl=Number(env.FC_COS_TTL_SECONDS||3600)*1000
  check(/^[a-z0-9][a-z0-9-]{0,39}-\d{5,20}$/.test(Bucket||'')&&/^[a-z]{2}-[a-z]+(?:-\d+)?$/.test(Region||'')&&
    /^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(prefix)&&prefix.length<=120&&
    Number.isSafeInteger(maxTtl)&&maxTtl>=600000&&maxTtl<=86400000,'请检查参考图存储配置')
  return {Bucket,Region,prefix,maxTtl,host:Bucket+'.cos.'+Region+'.myqcloud.com'}
}
function credentials(env){
  const c=env.FC_COS_CREDENTIAL_FILE?JSON.parse(readFileSync(env.FC_COS_CREDENTIAL_FILE,'utf8')):{
    SecretId:env.FC_COS_ID,SecretKey:env.FC_COS_SECRET,SecurityToken:env.FC_COS_TOKEN,ExpiredTime:env.FC_COS_EXPIRES}
  const {SecretId,SecretKey,SecurityToken}=c
  const expiry=SecurityToken?Number(c.ExpiredTime)*1000:Infinity
  check([SecretId,SecretKey].every(s=>typeof s==='string'&&s.trim())&&
    (!SecurityToken?!c.ExpiredTime:Number.isSafeInteger(expiry))&&expiry>Date.now()+60000,'请检查参考图访问凭据')
  return {SecretId,SecretKey,SecurityToken,expiry}
}

export function officialClients(options,writeDomain){
  const COS=require('cos-nodejs-sdk-v5')
  const {expiry,...auth}=options
  const cfg={...auth,Protocol:'https:',Timeout:20000,RetryTimes:0}
  const write=new COS(writeDomain?{...cfg,Domain:writeDomain}:cfg)
  const read=new COS(cfg)
  return {
    put:args=>write.putObject(args),remove:args=>write.deleteObject(args),
    url:args=>new Promise((resolve,reject)=>read.getObjectUrl({...args,Method:'GET',Sign:true},(err,r)=>err?reject(err):resolve(r.Url)))
  }
}

// Each grant owns its keys. Consumers never share a signed URL across orders.
// The durable journal contains object identifiers only, never request URLs.
export function cosPublisher(env,db,{clients=officialClients,verify=fetch,now=Date.now}={}){
  const {Bucket,Region,prefix,maxTtl,host}=settings(env)
  // Same-region SDK writes resolve privately. Only sign the public origin.
  const client=auth=>clients(auth,host)
  const params=Key=>({Bucket,Region,Key})
  const pending=new Set()
  let sweeping=false
  const valid=()=>credentials(env).expiry>now()+120000
  if(clients===officialClients)require.resolve('cos-nodejs-sdk-v5')
  valid()
  async function remove(row){
    if(pending.has(row.id)||row.state==='removed')return
    pending.add(row.id)
    db.put('cosLease',{...row,state:'deleting'})
    try{
      const sdk=client(credentials(env))
      for(const key of row.keys)await sdk.remove(params(key))
      db.put('cosLease',{...row,state:'removed',keys:[],removed:now()})
    }catch{/* Retain the journal for the next sweep. */}
    finally{pending.delete(row.id)}
  }
  async function sweep(){
    if(sweeping)return
    sweeping=true
    try{
      for(const row of db.list('cosLease')){
        if(row.state==='removed'||row.bucket!==Bucket||row.region!==Region)continue
        const order=db.get('order',row.order)
        if(row.expires<=now()||row.state==='deleting'||['done','failed','invalid','cancelled','download','downloading','download_failed'].includes(order?.state))await remove(row)
      }
    }finally{sweeping=false}
  }
  async function grant(buffers,ttl,context={}){
    const {tenant,job,order}=context
    check(tenant&&job&&order&&buffers.length>0&&buffers.length<=9&&Number.isSafeInteger(ttl)&&ttl>0&&ttl<=maxTtl)
    const auth=credentials(env),sdk=client(auth),seconds=Math.ceil(ttl/1000)
    check(auth.expiry>now()+seconds*1000+60000,'临时授权有效期不足，请更新后重试')
    const row={id:uuid(),bucket:Bucket,region:Region,order,state:'uploading',expires:now()+ttl+300000,
      keys:buffers.map(()=>[prefix,sha(tenant),sha(job),uuid()+'.jpg'].join('/'))}
    db.put('cosLease',row)
    const release=async()=>remove(db.get('cosLease',row.id))
    try{
      for(const [i,Body] of buffers.entries()){
        check(Buffer.isBuffer(Body)&&Body.length<12000000&&(await sharp(Body,{limitInputPixels:40000000}).metadata()).format==='jpeg')
        await sdk.put({...params(row.keys[i]),Body,ContentType:'image/jpeg',ContentLength:Body.length,CacheControl:'private, no-store'})
      }
      // COS signs in whole seconds. Round down when calculating the shortest grant.
      const expires=Math.floor(now()/1000)*1000+ttl
      check(auth.expiry>expires+60000,'临时授权有效期不足')
      const urls=[]
      for(const [i,key] of row.keys.entries()){
        const url=await sdk.url({...params(key),Expires:seconds})
        const u=new URL(url)
        check(u.origin==='https://'+host&&u.pathname==='/'+key&&!u.username&&!u.password&&u.search.length>20)
        const res=await verify(url,{redirect:'error',signal:AbortSignal.timeout(20000)})
        check(res.status===200&&res.headers.get('content-type')?.split(';')[0]==='image/jpeg'&&
          Number(res.headers.get('content-length'))===buffers[i].length&&sha(Buffer.from(await res.arrayBuffer()))===sha(buffers[i]),'参考图读回不一致')
        urls.push(url)
      }
      check(expires>now())
      db.put('cosLease',{...row,state:'leased',expires})
      return {urls,expires,release}
    }catch{await release();throw Error('参考图暂不可用')}
  }
  const timer=setInterval(()=>sweep().catch(()=>{}),30000).unref()
  const recovery=sweep().catch(()=>{})
  return {grant,maxTtl,valid,sweep,async close(){
    clearInterval(timer);await recovery
    while(sweeping)await new Promise(resolve=>setTimeout(resolve,30))
    await sweep()
  }}
}
