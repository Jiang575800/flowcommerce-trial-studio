import {readFileSync} from 'node:fs'
import {createHmac,timingSafeEqual} from 'node:crypto'

export function serviceKey(env) {
  if(env.NIGUANG_API_KEY?.trim())return env.NIGUANG_API_KEY.trim()
  if(env.FC_NIGUANG_FILE){
    try{
      const value=JSON.parse(readFileSync(env.FC_NIGUANG_FILE,'utf8')).NIGUANG_API_KEY
      if(typeof value==='string'&&value.trim()&&!/\s/.test(value.trim()))return value.trim()
    }catch{}
    throw Error('请检查拟光服务配置文件')
  }
  return env.NG_API_KEY?.trim()||''
}

// A trusted ingress strips browser-supplied assertions and signs each request
// after resolving its session. Neither a caller-supplied user nor a workspace
// cookie can enable paid operations.
export function verifiedIdentity(req,secret,now=Date.now()){
  if(!secret||Buffer.byteLength(secret)<32)return null
  const token=req.headers.get('x-fc-assertion')||''
  if(!/^[\w-]{10,2048}\.[\w-]{43}$/.test(token))return null
  const [payload,signature]=token.split('.')
  const path=new URL(req.url).pathname
  const mac=createHmac('sha256',secret).update([req.method,path,payload].join('\n')).digest('base64url')
  if(!timingSafeEqual(Buffer.from(mac),Buffer.from(signature)))return null
  try{
    const c=JSON.parse(Buffer.from(payload,'base64url'))
    if(![c.tenant,c.sub].every(s=>typeof s==='string'&&/^[\w.-]{1,100}$/.test(s))||
      c.aud!=='flowcommerce'||!Number.isSafeInteger(c.exp)||c.exp*1000<=now||c.exp*1000>now+90000||
      !Array.isArray(c.permissions)||!c.permissions.includes('creation:read'))return null
    return {tenant:c.tenant,subject:c.sub,write:c.permissions.includes('creation:write'),spend:c.permissions.includes('creation:spend')}
  }catch{return null}
}
export function originFor(env){
  const configured=env.FC_PUBLIC_ORIGIN
  if(!configured)return ''
  try{
    const u=new URL(configured)
    if(u.protocol==='https:'&&u.origin===configured)return configured
  }catch{}
  throw Error('请配置正确的 HTTPS 站点来源')
}
