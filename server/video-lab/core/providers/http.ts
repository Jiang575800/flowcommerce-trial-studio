import { Problem } from '../../contracts/schemas.ts'
import { safeText } from '../common.ts'
import type { Recorder } from '../storage/trace.ts'

export async function providerJSON(opts:{
  base:string;path:string;key:string;body?:unknown;encoded?:{wire:string;traceBody:unknown};attempt?:string;ms:number
},note:Recorder):Promise<unknown> {
  const method=opts.encoded||opts.body?'POST':'GET'
  const headers:Record<string,string>={Authorization:'Bearer '+opts.key}
  if(method==='POST') headers['Content-Type']='application/json'
  if(opts.attempt) headers['Idempotency-Key']=opts.attempt
  const request={method,path:opts.path,headers:{...headers,Authorization:'[已隐藏]'},
    body:opts.encoded?opts.encoded.traceBody:opts.body,...(opts.encoded?{sent:true}:{})}
  note({request,...(opts.encoded?{api_started_at:new Date().toISOString()}:{})})
  const start=Date.now()
  try {
    const response=await fetch(opts.base+opts.path,{
      method,headers,body:opts.encoded?.wire??(opts.body?JSON.stringify(opts.body):undefined),
      signal:AbortSignal.timeout(opts.ms),redirect:'error',
    })
    const raw=await response.text()
    let data
    try {data=JSON.parse(raw)}
    catch {data=undefined}
    const elapsed_ms=Date.now()-start
    note({response:{http_status:response.status,body:data??raw,...(opts.encoded?{elapsed_ms}:{})},
      ...(opts.encoded?{api_elapsed_ms:elapsed_ms}:{})})
    if(!response.ok) {
      const message=data?.error?.message??data?.message
      const ambiguous=opts.attempt && (response.status>=500||[408,409].includes(response.status))
      throw new Problem(ambiguous?'SUBMISSION_UNKNOWN':'UPSTREAM_HTTP',
        '上游 HTTP '+response.status+(typeof message==='string'?' · '+safeText(message):''),
        null,502,!ambiguous)
    }
    if(data==null) throw new Problem(opts.attempt?'SUBMISSION_UNKNOWN':'UPSTREAM_FORMAT','上游未返回有效 JSON',null,502,!opts.attempt)
    return data
  } catch(e) {
    if(e instanceof Problem) throw e
    if(opts.encoded)note({api_elapsed_ms:Date.now()-start})
    const timed=e instanceof Error && ['TimeoutError','AbortError'].includes(e.name)
    throw new Problem(opts.attempt?'SUBMISSION_UNKNOWN':timed?'UPSTREAM_TIMEOUT':'UPSTREAM_NETWORK',
      (timed?'请求超时':'上游连接中断')+(opts.attempt?'，提交结果未知，请核对原订单':''),
      null,timed?504:502,!opts.attempt)
  }
}
