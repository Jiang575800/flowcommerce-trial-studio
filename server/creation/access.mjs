import http from 'node:http'
import {randomBytes} from 'node:crypto'
import {once} from 'node:events'
import {check,sha} from './domain.mjs'

export async function openEndpoint(local,token) {
  if(typeof token==='function')token=await token()
  const {default:ngrok}=await import('@ngrok/ngrok')
  const session=await new ngrok.SessionBuilder().authtoken(token).reconnectMaxAttempts(2).connect()
  try{
    const endpoint=await session.httpEndpoint().scheme('https').poolingEnabled(false).listenAndForward(local)
    const u=new URL(endpoint.url())
    check(u.protocol==='https:'&&/\.(?:ngrok-free\.(?:app|dev)|ngrok\.(?:app|dev|io))$/.test(u.hostname))
    return {origin:u.origin,async close(){try{await endpoint.close()}finally{await session.close()}}}
  }catch(e){await session.close();throw e}
}

// A production adapter supplies grant(images, ttl) -> {urls,expires,release}.
// Only already-authorized in-memory JPEGs can be looked up by the short-lived capability.
export function localPublisher(token,open=openEndpoint,verify=fetch,observe=()=>{}) {
  let server,endpoint,serial=Promise.resolve()
  const images=new Map()
  const exclusive=fn=>{
    const p=serial.then(fn)
    serial=p.catch(()=>{})
    return p
  }
  async function stop(){
    if(images.size)return
    server?.close();server?.closeAllConnections()
    const old=endpoint;server=endpoint=null
    await old?.close()
    if(old)observe({event:'closed',at:Date.now()})
  }
  async function grant(buffers,ttl=900000){
    check(token&&buffers.length&&ttl>0&&ttl<=900000,'请配置视频参考图访问服务')
    return exclusive(async()=>{
      const keys=[],expires=Date.now()+ttl
      let timer,released=false
      const clear=async()=>{
        if(released)return
        released=true;clearTimeout(timer)
        keys.forEach(k=>images.delete(k))
        await stop()
      }
      try{
        if(!server){
          server=http.createServer((req,res)=>{
            const img=images.get(req.url)
            if(!img||img.expires<=Date.now()||!['GET','HEAD'].includes(req.method)||++img.hits>100){
              res.writeHead(404);return res.end()
            }
            res.writeHead(200,{'Content-Type':'image/jpeg','Content-Length':img.buf.length,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'})
            res.once('finish',()=>observe({event:img.probe?'probe':'remote',at:Date.now(),
              method:req.method,status:res.statusCode,bytes:req.method==='HEAD'?0:img.buf.length,digest:sha(img.buf)}))
            res.end(req.method==='HEAD'?undefined:img.buf)
          }).listen(0,'127.0.0.1')
          await once(server,'listening')
          endpoint=await open('http://127.0.0.1:'+server.address().port,token)
        }
        for(const buf of buffers){
          check(buf[0]===255&&buf[1]===216&&buf.length<12000000)
          const key='/'+randomBytes(32).toString('hex')+'.jpg'
          keys.push(key);images.set(key,{buf,expires,hits:0,probe:true})
        }
        // Never probe an order's actual link. That way a completed GET for
        // that unguessable path cannot be confused with our own check.
        for(const [i,path] of keys.entries()){
          const res=await verify(endpoint.origin+path,{redirect:'error',signal:AbortSignal.timeout(30000)})
          check(res.status===200&&res.headers.get('content-type')?.startsWith('image/jpeg')&&
            Number(res.headers.get('content-length'))===buffers[i].length&&sha(Buffer.from(await res.arrayBuffer()))===sha(buffers[i]),'参考图片暂不可用')
        }
        const urls=keys.map((test,i)=>{
          images.delete(test)
          const key='/ref/'+randomBytes(24).toString('hex')+'.jpg'
          keys[i]=key;images.set(key,{buf:buffers[i],expires,hits:0})
          return endpoint.origin+key
        })
        check(expires-Date.now()>ttl*.86,'参考图片有效期不足')
        const release=()=>exclusive(clear)
        timer=setTimeout(()=>release().catch(()=>{}),expires-Date.now()).unref()
        return {urls,release,expires}
      }catch(e){await clear();throw e}
    })
  }
  return {grant,maxTtl:900000,size:()=>images.size,close:()=>exclusive(()=>{images.clear();return stop()})}
}
