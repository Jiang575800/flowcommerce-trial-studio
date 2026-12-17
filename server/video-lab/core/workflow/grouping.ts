import { capabilities, videoProfiles, Problem, type Asset, type Input, type Model, type Shot } from '../../contracts/schemas.ts'
import type { Unit } from '../../contracts/records.ts'

export function orderedImages(input:Input,shots:Shot[]):Asset[] {
  const refs=new Map(input.assets.filter(a=>a.role==='core').map(a=>[a.asset_id,a]))
  const assets=new Map(input.assets.map(a=>[a.asset_id,a]))
  for(const s of shots) for(const id of s.reference_ids) {
    const a=assets.get(id)!
    if(a.role==='detail') refs.set(id,a)
  }
  return [...refs.values()]
}
type Range={shots:Shot[];ms:number;images:Asset[];reason:string}
type Choice={cost:number[]; ranges:Range[]}
function less(a:number[],b:number[]) {
  for(let i=0;i<a.length;i++) if(a[i]!==b[i]) return a[i]<b[i]
  return false
}

// 每个后缀自底向上求解，切点为右开下标。只有完全覆盖后缀的解可以成为前缀的后继。
export function partition(shots:Shot[],input:Input,model:Model,resolution:string,previous?:Unit[],reusable?:(range:Range,unit:Unit)=>boolean,roundOrderDuration=false) {
  const caps=capabilities[model], n=shots.length
  const resolutions=videoProfiles[model].resolutions
  if(!resolutions.includes(resolution) || !caps.ratios.includes(input.target.aspect_ratio))
    throw new Problem('PLAN_INFEASIBLE',model+' 需使用 '+resolutions.join('、')+' 和支持的画幅','resolution')
  const rejected=new Map<number,Set<string>>()
  const valid:Map<number,Range>[] = Array.from({length:n},()=>new Map())
  for(let i=0;i<n;i++) {
    if(i && shots[i-1].join_next==='must') continue
    const why=new Set<string>()
    rejected.set(i,why)
    let ms=0
    for(let end=i+1;end<=n;end++) {
      const last=shots[end-1]
      if(end>i+1 && shots[end-2].join_next==='break') {why.add(shots[end-2].shot_id+' 后必须断开');break}
      ms+=last.duration_ms
      const slice=shots.slice(i,end)
      const ids=slice.map(s=>s.shot_id).join(' + ')
      const images=orderedImages(input,slice)
      if(ms>caps.max*1000) {why.add(ids+' 共 '+ms/1000+' 秒，超过 '+caps.max+' 秒上限');break}
      if(images.length>caps.maxImages) {why.add(ids+' 需要 '+images.length+' 张图，上限 '+caps.maxImages);break}
      if(last.join_next==='must') {why.add(last.shot_id+' 后必须连组');continue}
      if(ms<caps.min*1000 || (!roundOrderDuration && (ms/1000-caps.min)%caps.step!==0)) {why.add(ids+' 时长不满足 '+caps.min+'–'+caps.max+' 秒、步长 '+caps.step+' 秒');continue}
      const joins=slice.slice(0,-1).map(s=>s.shot_id+' → '+s.join_next)
      const boundary=end===n?'片尾':last.join_next==='break'?'强制断开':last.join_next==='prefer'?'在此拆开 prefer':'可选切点'
      valid[i].set(end,{shots:slice,ms,images,reason:[...joins,boundary].join(' · ')})
    }
  }
  if(previous) {
    let start=0
    const ranges:Range[]=[]
    for(const unit of previous) {
      const end=start+unit.shot_ids.length, range=valid[start]?.get(end)
      if(!range || !range.shots.every((s,i)=>s.shot_id===unit.shot_ids[i])) break
      ranges.push({...range,reason:'沿用合法旧边界 · '+range.reason})
      start=end
    }
    if(start===n && ranges.length===previous.length) return {ranges,inherited:true}
  }
  // 局部插删等导致无法完整继承时，仍在所有合法切法中尽量保住未变整段。
  // 第一次编译这两项均为 0，沿用原有优先级和切点规则。
  const old=new Map(previous?.map(unit=>[JSON.stringify(unit.shot_ids),unit]))
  const dp:(Choice|undefined)[]=Array(n+1)
  dp[n]={cost:[0,0,0,0,0,0],ranges:[]}
  for(let i=n-1;i>=0;i--) {
    for(const [end,range] of valid[i]) {
      const tail=dp[end]
      if(!tail) continue
      const [saved,kept,splits,long,deviation,count,...cuts]=tail.cost
      const unit=old.get(JSON.stringify(range.shots.map(s=>s.shot_id)))
      const cost=[
        saved-(unit&&reusable?.(range,unit)?range.ms:0),kept-Number(!!unit),
        splits+Number(end<n && shots[end-1].join_next==='prefer'),
        long+Number(end-i>2),
        deviation+Math.max(0,5000-range.ms,range.ms-8000),
        count+1,end,...cuts,
      ]
      if(!dp[i]||less(cost,dp[i]!.cost)) dp[i]={cost,ranges:[
        unit?{...range,reason:'保留原组边界 · '+range.reason}:range,...tail.ranges,
      ]}
    }
  }
  if(!dp[0]) {
    const reachable=new Set([0])
    for(const i of reachable) for(const end of valid[i].keys()) reachable.add(end)
    const stranded=[...reachable].filter(i=>!valid[i].size)
    const issues=stranded.map(i=>({path:'shots.'+i,message:[...(rejected.get(i)??[])].join('，')}))
    throw new Problem('PLAN_INFEASIBLE',(issues[0]?.message??'没有完整有序覆盖')+'。请调整镜长、解除衔接或图片冲突，或切换可用模型。',issues[0]?.path??'shots',422,false,issues)
  }
  return {ranges:dp[0].ranges,inherited:false}
}
