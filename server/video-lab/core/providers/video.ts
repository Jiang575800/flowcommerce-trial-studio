import { Problem, videoProfiles, type Model } from '../../contracts/schemas.ts'
import type { Frozen, Unit } from '../../contracts/records.ts'
import { hash } from '../common.ts'
import { config } from '../config.ts'
import { remote } from '../media/remote.ts'
import type { Recorder } from '../storage/trace.ts'
import * as ng from './niguang.ts'
import * as openrouter from './openrouter.ts'
import { prepareVideo, remoteSources, unitAssets, type Submission } from './videoRequest.ts'

export function videoAdapter(model:Model){
  const profile=videoProfiles[model]
  const isRouter=profile.provider==='openrouter'
  return {
    ...profile,
    base:config[profile.provider].base,
    pollMs:isRouter?config.openrouter.pollMs:config.pollMs,
    async submit(request:Submission,attempt:string,note:Recorder){
      if(request.provider!==profile.provider||request.preview.model!==model)
        throw new Problem('STALE_PLAN','供应商或模型已改变，已停止提交')
      if(request.provider==='openrouter')return openrouter.submit(request,note)
      const task_id=await ng.submit(request.body,attempt,note)
      return {task_id}
    },
    async query(id:string,polling:string|undefined,note:Recorder){
      if(isRouter)return openrouter.query(id,polling,note)
      const state=await ng.query(id,note)
      return {...state,provider_status:state.status,polling_url:undefined,generation_id:undefined,usage:undefined}
    },
    stream:(id:string,url:string)=>isRouter?openrouter.stream(id,url):remote(url),
  }
}

// Only transient submission objects carry wire data. Never pass them to trace or SQLite.
export async function frozenRequest(f:Frozen,u:Unit):Promise<Submission>{
  const {snapshot:{input},plan}=f
  const sources=await remoteSources(plan.model,unitAssets(input,u),true)
  const request=prepareVideo(input,u,plan.model,plan.resolution,sources,true)
  const saved=plan.requests[u.ordinal-1]
  const matches=u.request_info?
    hash({preview:request.preview,info:request.info})===hash({preview:saved,info:u.request_info}):
    request.provider==='ng'&&hash(request.body)===hash(saved)
  if(!matches)throw new Problem('STALE_PLAN','原图内容、顺序、参数或提示词与确认时不一致，已阻止提交。','requests',409)
  return request
}
