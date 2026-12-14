// Only the review mount owns a decoder. It never seeks or reads pixels from the visible player.
(() => {
  'use strict'
  const R=window.FCFilmReview
  const limit=160
  let opening
  function database() {
    if(!opening)opening=new Promise((resolve,reject)=>{
      const req=indexedDB.open('fc-review-frames',1)
      req.onupgradeneeded=()=>req.result.createObjectStore('frames').createIndex('age','time')
      req.onerror=req.onblocked=()=>reject(Error('storage'))
      req.onsuccess=()=>{
        const db=req.result
        db.onversionchange=()=>{db.close();opening=null}
        resolve(db)
      }
    }).catch(()=>null)
    return opening
  }
  async function read(id) {
    try{
      const db=await database()
      if(!db)return
      return await new Promise(resolve=>{
        const req=db.transaction('frames').objectStore('frames').get(id)
        req.onsuccess=()=>resolve(req.result?.blob)
        req.onerror=()=>resolve()
      })
    }catch{/* A restricted browser can still extract this frame. */}
  }
  async function write(id,blob) {
    if(blob.size>150000)return
    try{
      const db=await database()
      if(!db)return
      const store=db.transaction('frames','readwrite').objectStore('frames')
      store.put({time:Date.now(),blob},id)
      const count=store.count()
      count.onsuccess=()=>{
        let excess=count.result-limit
        if(excess<=0)return
        const cursor=store.index('age').openKeyCursor()
        cursor.onsuccess=()=>{
          const oldest=cursor.result
          if(!oldest||excess--<=0)return
          store.delete(oldest.primaryKey)
          oldest.continue()
        }
      }
    }catch{/* Quota errors never block playback. */}
  }
  function positions(shot,duration,fps) {
    const start=Math.max(0,shot.start),end=Math.min(duration,shot.end)
    if(!(end>start))return []
    const span=end-start
    const inset=Math.min(span*.25,1/(fps||24))
    const targets=[.5,.35,.65,.22,.78].map(t=>start+span*t)
    const frame=shot.representative
    if(frame>=start&&frame<end)targets.unshift(frame)
    return [...new Set(targets.map(t=>Math.min(end-inset,Math.max(start+inset,t))))]
  }
  function wait(video,event,signal,begin) {
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(fail,10000)
      function finish() {
        clearTimeout(timer)
        signal.removeEventListener('abort',fail)
        video.removeEventListener(event,done)
        video.removeEventListener('error',fail)
      }
      function done(){finish();resolve()}
      function fail(){finish();reject(Error('media'))}
      if(signal.aborted)return fail()
      signal.addEventListener('abort',fail)
      video.addEventListener(event,done)
      video.addEventListener('error',fail)
      try{begin()}catch{fail()}
    })
  }
  function usable(ctx,w,h) {
    // Reject fades to black/white and nearly uniform images, including blank frames.
    const pixels=ctx.getImageData(0,0,w,h).data
    let count=0,sum=0,squares=0
    for(let i=0;i<pixels.length;i+=4*13) {
      const light=(pixels[i]+2*pixels[i+1]+pixels[i+2])/4
      count++;sum+=light;squares+=light*light
    }
    const mean=sum/count
    return mean>6&&mean<252&&squares/count-mean*mean>20
  }
  function decoder(film,signal) {
    const video=document.createElement('video')
    video.muted=true
    video.playsInline=true
    video.preload='auto'
    if(new URL(film.src,document.baseURI).origin!==location.origin)video.crossOrigin='anonymous'
    const canvas=document.createElement('canvas')
    const ctx=canvas.getContext('2d',{willReadFrequently:true})
    let ready
    async function capture(row) {
      ready??=wait(video,'loadeddata',signal,()=>{video.src=film.src})
      await ready
      if(!video.videoWidth||!video.videoHeight||!ctx)return
      const scale=Math.min(1,416/Math.max(video.videoWidth,video.videoHeight))
      canvas.width=Math.max(1,Math.round(video.videoWidth*scale))
      canvas.height=Math.max(1,Math.round(video.videoHeight*scale))
      for(const time of positions(row,video.duration,film.fps)) {
        await wait(video,'seeked',signal,()=>{video.currentTime=time})
        if(signal.aborted)return
        ctx.drawImage(video,0,0,canvas.width,canvas.height)
        if(usable(ctx,canvas.width,canvas.height))
          return new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.87))
      }
    }
    function dispose() {
      video.pause()
      video.removeAttribute('src')
      video.load()
      canvas.width=canvas.height=0
    }
    return {capture,dispose}
  }
  const frameKey=(key,row)=>JSON.stringify([key,row.shot_id,row.start,row.end,row.representative])
  function thumbnails({key,film,rows,imgs,t}) {
    const cancel=new AbortController()
    const {signal}=cancel
    const urls=[]
    const queue=[]
    let source,busy=false
    const alive=img=>!signal.aborted&&img.isConnected
    function failure(img) {
      img.removeAttribute('src')
      img.parentNode.classList.add('fr-unavailable')
      img.title=t('暂时无法预览此画面','Frame preview unavailable')
    }
    async function run() {
      busy=true
      try{
        while(queue.length&&!signal.aborted){
          const i=queue.shift(),img=imgs[i],row=rows[i]
          if(!alive(img))continue
          try{
            const id=frameKey(key,row)
            let blob=await read(id)
            if(!alive(img))return
            if(!blob) {
              source??=decoder(film,signal)
              blob=await source.capture(row)
              if(!alive(img))return
              if(blob)void write(id,blob)
            }
            if(!blob){failure(img);continue}
            const src=URL.createObjectURL(blob)
            urls.push(src)
            img.onerror=()=>{if(alive(img))failure(img)}
            img.src=src
          }catch{if(alive(img))failure(img)}
        }
      }finally{
        busy=false
        source?.dispose()
        source=null
      }
    }
    const enqueue=i=>{
      if(!alive(imgs[i]))return
      queue.push(i)
      if(!busy)void run()
    }
    rows.forEach((row,i)=>{
      const img=imgs[i]
      if(!row.thumb){enqueue(i);return}
      // Real film stills take precedence. Missing files can be recovered from the movie.
      img.onerror=()=>{
        img.onerror=null
        img.removeAttribute('src')
        enqueue(i)
      }
      img.src=row.thumb
    })
    return ()=>{
      cancel.abort()
      for(const img of imgs)img.onerror=null
      for(const url of urls)URL.revokeObjectURL(url)
    }
  }
  Object.assign(R,{thumbnails,frameKey,positions})
})()
