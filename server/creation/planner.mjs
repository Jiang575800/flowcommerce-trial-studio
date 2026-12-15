import {fileURLToPath} from 'node:url'
import {readFileSync} from 'node:fs'
import {applyChanges,blocks,check,compileText,sha,uuid,targets} from './domain.mjs'
import {assemble,masters,planFilm} from './film.mjs'
import {models} from './provider.mjs'

export function planner(db){
  function plan(scope,base,spec){
    const {owner,key,snap}=scope,asset=id=>db.asset(owner,key.product,id)
    const orders=[],rows=base.blocks,selected=rows.filter(b=>b.section===spec.section&&(!spec.ids.length||spec.ids.includes(b.id)))
    check(selected.length&&(!spec.ids.length||selected.length===spec.ids.length),'请选择当前章节内的内容')
    const observations=rows.filter(b=>b.kind==='vision'&&b.refs[0]===snap.sources[0]).map(b=>b.fields)
    const add=order=>orders.push({id:uuid(),section:spec.section,...order})
    const result={orders,units:[],snap,base:base.id,spec,source:sha(snap)}
    if(spec.mode==='vision'){
      check(spec.section==='vision'&&snap.sources.length,'请先添加商品图片')
      const source=snap.sources[0],cache=sha([scope.id,asset(source).digest,models.vision,'visible-v1'])
      const prior=db.get('vision',cache,owner)
      if(prior&&spec.reuse)result.observation=prior.fields
      else add({kind:'vision',refs:[source],cache})
    }else if(spec.mode==='image'){
      check(['gallery','rich'].includes(spec.section))
      for(const b of selected){
        check(!b.locked.includes('prompt'),'所选图片已锁定')
        const refs=b.refs.length?b.refs:snap.sources.slice(0,1)
        check(refs.length>0,'请先选择参考图')
        refs.forEach(asset)
        add({kind:'image',refs,block:b.id,ratio:b.section==='gallery'?'1:1':'16:9',
          prompt:['Photograph this exact product. Preserve details, color and silhouette. No added text, graphics or extra product.',
            key.platform,b.fields.role,b.fields.prompt,b.fields.headline,spec.instruction].filter(Boolean).join('\n')})
      }
    }else if(spec.mode==='produce'){
      check(spec.section==='film'&&base.confirmed===sha(rows.filter(b=>b.kind==='shot')),'请先确认当前分镜')
      if(spec.music)check(asset(spec.music).ext==='audio','请选择已授权音乐')
      const archive=masters(key).find(a=>a.version===base.master)
      const verified=base.originalSource===snap.sources[0]?archive:null
      const previous=spec.reuse?(base.units||[]).filter(x=>x.file&&asset(x.file)):[]
      result.units=planFilm(rows,snap,asset,previous,verified,!spec.reuse)
      for(const u of result.units)if(!u.master&&!u.file)add({...u,unit:u.fingerprint})
      result.baked=result.units.some(u=>u.master)
      result.full=!!(base.master||base.units||scope.archived)&&!result.units.some(u=>u.file||u.master)
    }else{
      check(['edit','regenerate','fill'].includes(spec.mode)&&!['vision','film'].includes(spec.section))
      check(spec.mode!=='edit'||spec.instruction,'请输入修改要求')
      const allowed=targets(rows,spec)
      check(allowed.length,'该范围没有可改内容')
      // "Edit" needs the full set for natural-language targeting. Independent blank blocks can be generated in parallel.
      const size=spec.mode==='edit'?allowed.length:({calendar:2,creators:1}[spec.section]||8)
      for(let n=0;n<allowed.length;n+=size){
        const ids=allowed.slice(n,n+size).map(b=>b.id)
        const part={...spec,ids,...key}
        add({kind:'text',ids,prompt:compileText(rows,snap,part,observations),patch:spec.mode==='edit',
          long:ids.length>3||['calendar','creators','story','ads'].includes(spec.section)})
      }
    }
    return result
  }
  async function finish(job,orders){
    const {owner,scope,product,base,spec,snap}=job
    const original=db.require('edition',base,owner),rows=structuredClone(original.blocks)
    const proposal={id:job.id,owner,scope,base,spec,state:'pending',created:Date.now(),changed:[],blocks:rows}
    const find=id=>rows.find(b=>b.id===id)
    if(spec.mode==='produce'){
      const units=job.units.map(unit=>{
        const order=orders.find(o=>o.unit===unit.fingerprint)
        return order?{...unit,file:order.file,seconds:order.seconds,order:order.id}:unit
      })
      const key=db.require('scope',scope,owner).key
      const locate=unit=>{
        if(!unit.master)return db.path(db.asset(owner,product,unit.file))
        const archive=masters(key).find(a=>a.version===unit.master)
        check(archive&&sha(readFileSync(archive.file))===archive.digest)
        return fileURLToPath(archive.file)
      }
      const music=spec.music?db.path(db.asset(owner,product,spec.music)):null
      const file=await assemble(units,snap.ratio,locate,(p,m)=>db.save(owner,product,readFileSync(p),'mp4',m),music)
      Object.assign(rows.find(b=>b.kind==='film'),{asset:file.id})
      proposal.units=units
    }else if(spec.mode==='vision'){
      const o=orders[0],fields=job.observation||o.output
      if(o)db.put('vision',{owner,id:o.cache,scope,fields})
      Object.assign(rows.find(b=>b.kind==='vision'),{fields,refs:snap.sources.slice(0,1)})
    }else if(spec.mode==='image'){
      for(const o of orders){
        const b=find(o.block)
        b.asset=o.file;b.baked=false
      }
    }else{
      const other=orders.find(o=>o.output.status==='clarify')
      if(other)return db.put('proposal',{...proposal,state:'clarify',question:other.output.question})
      for(const o of orders){
        if(o.output.status==='no_change')continue
        const p=applyChanges(proposal.blocks,snap,{...spec,ids:o.ids},o.output)
        proposal.blocks=p.blocks
        proposal.diff=[...(proposal.diff||[]),...p.diff]
      }
    }
    proposal.blocks=blocks.parse(proposal.blocks)
    proposal.changed=proposal.blocks.filter((b,i)=>sha(b)!==sha(original.blocks[i])).map(b=>b.id)
    if(!proposal.changed.length)proposal.state='no_change'
    return db.put('proposal',proposal)
  }
  return {plan,finish}
}
