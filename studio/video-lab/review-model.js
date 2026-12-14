// Review media is keyed to a cut, never to the mutable storyboard or product album.
(() => {
  'use strict'
  const R=window.FCFilmReview={}
  const number=i=>String(i+1).padStart(2,'0')
  function clock(seconds) {
    const ticks=Math.round(Math.max(0,seconds||0)*100)
    return String(Math.floor(ticks/6000)).padStart(2,'0')+':'+(ticks%6000/100).toFixed(2).padStart(5,'0')
  }
  function at(shots,time) {
    // Frame boundaries are exclusive at the right edge. Do not compare displayed times.
    let i=shots.length-1
    while(i>0 && time<shots[i].start-1e-6)i--
    return i
  }
  function key(scope,film) {
    return JSON.stringify([scope,film.id,film.sha256,film.revision,film.time,film.src,film.duration,film.fps])
  }
  function archive(ctx,film) {
    const original=ctx.original||window.FCproducts?.find(p=>p.id===ctx.productId)?.original
    const raw=window.FCsampleData?.films?.products?.[original]?.platforms?.[ctx.platform]
    const verified=raw?.file===film.src && (!film.sha256 || film.sha256===raw.sha256) &&
      (!film.revision || film.revision===raw.sha256)
    return verified?raw:null
  }
  function archived(ctx,film) {
    const raw=archive(ctx,film)
    const fps=raw?.fps||film.fps
    let end=0
    return (raw?.shots||film.shots||[]).map((shot,i)=>{
      const frames=raw?[shot.start,shot.end]:shot.frames
      const exact=Array.isArray(frames)&&fps>0
      const start=exact?frames[0]/fps:(shot.start??end)
      end=exact?frames[1]/fps:(shot.end??(start+shot.seconds))
      const saved=film.shots?.[i]
      return {...shot,shot_id:saved?.shot_id||'frame-'+(shot.id??i),start,end,
        title:shot.title||shot.name||shot.type,caption:shot.caption?.en||shot.caption||'',
        estimate:!exact&&shot.start==null,representative:Number.isFinite(shot.frame)&&fps>0?shot.frame/fps:shot.representative,
        // Outside the matched archive, a generic thumb can be an intake or storyboard photo.
        thumb:raw?shot.thumb:undefined}
    })
  }
  function planned(film,shots) {
    const segments=film.segments?.length?film.segments:[{
      start_ms:0,end_ms:film.duration*1000,shots:shots.map(s=>s.shot_id),planned:true
    }]
    const byId=new Map(shots.map(s=>[s.shot_id,s]))
    const timed=new Map()
    for(const segment of segments) {
      const group=segment.shots.map(id=>byId.get(id)).filter(Boolean)
      if(!group.length||!(segment.end_ms>segment.start_ms))continue
      const cuts=group.map(s=>film.cuts?.find(c=>c.shot_id===s.shot_id &&
        (c.film_id==null||c.film_id===film.id) &&
        (c.revision==null||c.revision===(film.sha256||film.revision))))
      function record(i,start,end,estimate) {
        const shot=group[i],cut=cuts[i]
        timed.set(shot.shot_id,{...shot,segment,start:start/1000,end:end/1000,estimate,
          representative:cut?.frame!=null&&film.fps>0?cut.frame/film.fps:undefined,
          thumb:cut?.film_id===film.id&&cut?.revision!=null?cut.thumb:undefined})
      }
      // A measured cut anchors both its neighbours. Only interpolate the unmeasured gap.
      let first=0,from=segment.start_ms
      function fill(until,to) {
        const weight=group.slice(first,until).reduce((sum,s)=>sum+s.duration_ms,0)
        if(!(weight>0))return
        let used=0,start=from
        for(let i=first;i<until;i++){
          used+=group[i].duration_ms
          const end=from+(to-from)*used/weight
          record(i,start,end,!!segment.planned||group.length>1)
          start=end
        }
      }
      cuts.forEach((cut,i)=>{
        if(!cut)return
        const frames=Array.isArray(cut.frames)&&film.fps>0
        const start=frames?cut.frames[0]*1000/film.fps:cut.start_ms
        const end=frames?cut.frames[1]*1000/film.fps:cut.end_ms
        if(!(end>start&&start>=from&&end<=segment.end_ms))return
        if((i>first&&start===from)||(i+1<group.length&&end===segment.end_ms))return
        fill(i,start)
        record(i,start,end,false)
        first=i+1;from=end
      })
      fill(group.length,segment.end_ms)
    }
    // Some imports only have a plan. Use its relative durations, not equal divisions.
    if(timed.size!==shots.length&&film.segments?.length)return planned({...film,segments:[]},shots)
    return [...timed.values()].sort((a,b)=>a.start-b.start)
  }
  function legacy(ctx,version) {
    if(version) {
      const b=version.storyboard
      const film={id:version.id,revision:version.mediaRevision||version.createdAt,sha256:version.sha256,
        cuts:version.cuts,segments:version.segments,src:version.mediaUrl,duration:version.duration,
        fps:b?.fps,vertical:version.ratio==='9:16'}
      const shots=(b?.shots||[]).map((s,i)=>({...s,shot_id:'shot-'+(i+1),
        duration_ms:(s.endFrame-s.startFrame+1)*1000/b.fps}))
      return {film,shots:planned(film,shots)}
    }
    const raw=archive(ctx,ctx.film)
    const film={...ctx.film,id:'original',sha256:raw?.sha256||ctx.film.sha256,fps:raw?.fps||ctx.film.fps,vertical:raw?raw.h>raw.w:ctx.platform==='tiktok'}
    return {film,shots:archived(ctx,film)}
  }
  function identify(scope,ctx) {
    const user=window.Integration?.db?.()?.context||{}
    return [scope,user.workspaceId||user.userId,user.shopId,ctx.productId,ctx.product?.variant,ctx.platform,ctx.entry]
  }
  Object.assign(R,{at,clock,number,key,archive,archived,planned,legacy,identify})
})()
