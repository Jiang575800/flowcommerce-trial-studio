import {fileURLToPath} from 'node:url'
import {readFileSync} from 'node:fs'
import {applyChanges,blocks,check,compileText,sha,uuid,targets} from './domain.mjs'
import {assemble,masters,planFilm} from './film.mjs'
import {models} from './provider.mjs'

export function planner(db){
  function plan(scope,base,spec){
    const {owner,key,snap}=scope,asset=id=>db.asset(owner,key.product,id)
    const orders=[],rows=base.blocks.filter(b=>!(key.platform==='amazon'&&b.id==='highlight')),selected=rows.filter(b=>b.section===spec.section&&(!spec.ids.length||spec.ids.includes(b.id)))
    check(selected.length&&(!spec.ids.length||selected.length===spec.ids.length),'请选择当前章节内的内容')
    const observations=rows.filter(b=>b.kind==='vision'&&b.refs[0]===snap.sources[0]).map(b=>b.fields)
    const add=order=>orders.push({id:uuid(),section:spec.section,...order})
    const result={orders,units:[],snap,base:base.id,spec,source:sha(snap)}
    function pictures(items){
      check(['gallery','rich'].includes(spec.section))
      if(spec.retouch)check(spec.instruction,'请填写图片修改意见')
      for(const b of items){
        check(!b.locked.length,'所选图片已锁定')
        const current=spec.retouch&&(b.asset||spec.current?.[b.id])
        check(!spec.retouch||current,'请先添加要修改的原图')
        const refs=[...new Set([current,...b.refs,...snap.sources.slice(0,1)].filter(Boolean))]
        check(refs.length>0,'请先选择参考图')
        refs.forEach(id=>check(asset(id).ext==='jpg','请选择可读取的图片'))
        add({kind:'image',refs,block:b.id,ratio:b.section==='gallery'?'1:1':'16:9',
          prompt:[current?'Edit the FIRST image. Change only the requested region. Preserve other caps, object positions, colors, shape, lighting and packaging labels. Other references are for product identity.':
            'Photograph this exact product using a fresh composition. Preserve details, color, silhouette and actual labels.',
            'Do not add marketing text, graphics or extra products.',key.platform,b.fields.role,b.fields.prompt,b.fields.headline,
            spec.instruction,spec.answer,spec.history?.length?JSON.stringify(spec.history):''].filter(Boolean).join('\n')})
      }
    }
    if(spec.mode==='vision'){
      check(spec.section==='vision'&&snap.sources.length,'请先添加商品图片')
      const source=snap.sources[0],cache=sha([scope.id,asset(source).digest,models.vision,'visible-v1'])
      const prior=db.get('vision',cache,owner)
      if(prior&&spec.reuse)result.observation=prior.fields
      else add({kind:'vision',refs:[source],cache})
    }else if(spec.mode==='image'){
      pictures(selected)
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
      if(spec.includeImages){
        check(spec.section==='rich'&&['fill','regenerate'].includes(spec.mode))
        pictures(selected.filter(b=>!b.locked.length&&(spec.mode!=='fill'||!b.asset&&spec.missingImages?.includes(b.id))))
      }
      const allowed=targets(rows,{...spec,platform:key.platform})
      check(allowed.length||orders.length,'所选内容已完整或已锁定，无需补齐')
      // "Edit" needs the full set for natural-language targeting. Independent blank blocks can be generated in parallel.
      const size=spec.mode==='edit'?allowed.length:({calendar:2,creators:1}[spec.section]||8)
      for(let n=0;n<allowed.length;n+=size){
        const ids=allowed.slice(n,n+size).map(b=>b.id)
        const part={...spec,ids,...key}
        const first=spec.mode==='regenerate'&&allowed.slice(n,n+size).every(b=>Object.values(b.fields).every(v=>!v))
        add({kind:'text',ids,mode:first?'draft':spec.mode,fields:allowed.slice(n,n+size).reduce((sum,x)=>sum+Object.keys(x.fields).length,0),prompt:compileText(rows,snap,part,observations),patch:spec.mode==='edit',
          long:ids.length>3||['calendar','creators','story','ads'].includes(spec.section)})
      }
    }
    return result
  }
  async function finish(job,orders){
    const {owner,scope,product,base,spec,snap}=job
    const original=db.require('edition',base,owner),rows=structuredClone(spec.parent?db.require('proposal',spec.parent,owner).blocks:original.blocks)
    const proposal={id:job.id,owner,scope,base,spec,state:'pending',created:Date.now(),changed:[],blocks:rows}
    const find=id=>rows.find(b=>b.id===id)
    if(spec.mode==='image'&&orders.length===1&&orders[0].output?.status==='clarify'){
      return db.put('proposal',{...proposal,state:'clarify',question:orders[0].output.question})
    }
    if(spec.mode==='produce'){
      const units=job.units.map(unit=>{
        const order=orders.find(o=>o.unit===unit.fingerprint)
        return order?{...unit,file:order.file,seconds:order.seconds,order:order.id}:unit
      })
      const key=db.require('scope',scope,owner).key
      if(db.ensure){
        const ids=units.filter(unit=>!unit.master).map(unit=>unit.file)
        if(spec.music)ids.push(spec.music)
        for(const id of new Set(ids))await db.ensure(db.asset(owner,product,id))
      }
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
        check(o.file,'图片未完成，请核对结果')
        b.asset=o.file;b.baked=false
      }
    }else{
      const other=orders.find(o=>o.output?.status==='clarify')
      if(other)return db.put('proposal',{...proposal,state:'clarify',question:other.output.question})
      for(const o of orders){
        if(o.kind==='image'){Object.assign(find(o.block),{asset:o.file,baked:false});continue}
        if(o.output.status==='no_change')continue
        const p=applyChanges(proposal.blocks,snap,{...spec,ids:o.ids},o.output)
        proposal.blocks=p.blocks
        proposal.diff=[...(proposal.diff||[]),...p.diff]
      }
    }
    proposal.blocks=blocks.parse(proposal.blocks)
    proposal.changed=proposal.blocks.filter((b,i)=>sha(b)!==sha(original.blocks[i])).map(b=>b.id)
    if(spec.parent){
      proposal.diff=proposal.blocks.flatMap((b,i)=>Object.entries(b.fields)
        .filter(([k,v])=>original.blocks[i].fields[k]!==v)
        .map(([field,value])=>({block_id:b.id,field,value,before:original.blocks[i].fields[field],
          reason:proposal.diff?.find(c=>c.block_id===b.id&&c.field===field)?.reason||'沿用上一轮建议'})))
    }
    if(!proposal.changed.length)proposal.state='no_change'
    return db.put('proposal',proposal)
  }
  return {plan,finish}
}
