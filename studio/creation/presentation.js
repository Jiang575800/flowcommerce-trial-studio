// One local renderer for the editor, adopted buyer view and downloaded files.
window.FCArt=(()=>{
  const {h,btn,layout,file,assetUrl}=FCCreation,{text:t}=FCBook
  const defaults={layout:'auto',tone:'auto',font:'sans'}
  const styleFor=(s,e)=>s.section==='rich'&&s.styling?.base===e.id?s.styling.value:e.style||defaults
  const source=(s,section)=>s.adoptedEditions[s.adopted[section]]||s.head
  function styleTools(s){
    const style=styleFor(s,s.current)
    const pick=(key,name,opts)=>'<label>'+name+'<select data-style="'+key+'">'+Object.entries(opts).map(([k,v])=>
      '<option value="'+k+'" '+(k===style[key]?'selected':'')+'>'+v+'</option>').join('')+'</select></label>'
    return '<details class="fc-style"><summary>排版、配色与字体</summary><div class="fc-grid">'+
      pick('layout','模板',{auto:'自动 · 首屏 / 三列细节 / 收尾',left:'左图右文',right:'左文右图',columns:'三列图文'})+
      pick('tone','文字区背景',{auto:'自动取色',light:'浅色',dark:'深色',white:'白底'})+
      pick('font','字体',{sans:'现代无衬线',serif:'经典衬线'})+
      '<label><span><input data-style="custom" type="checkbox" '+(style.color?'checked':'')+'> 自选主题色</span><input data-style="color" type="color" value="'+h(style.color||'#374963')+'"></label></div>'+
      btn('saveStyle','保存排版为新版本','','dark')+' '+btn('resetStyle','还原当前版本')+'</details>'
  }
  function change(s,el){
    const get=k=>s.node.querySelector('[data-style="'+k+'"]')
    if(el===get('color'))get('custom').checked=true
    const value=Object.fromEntries(['layout','tone','font'].map(k=>[k,get(k).value]))
    if(get('custom').checked)value.color=get('color').value
    s.styling={base:s.current.id,value}
    paint(s)
  }
  function theme(images,color){
    if(color)return color.match(/[a-f0-9]{2}/gi).map(hex=>parseInt(hex,16))
    const cv=document.createElement('canvas'),ctx=cv.getContext('2d',{willReadFrequently:true})
    cv.width=cv.height=36
    const buckets=new Map()
    for(const im of images.filter(Boolean)){
      ctx.clearRect(0,0,36,36);ctx.drawImage(im,0,0,36,36)
      const data=ctx.getImageData(0,0,36,36).data
      for(let i=0;i<data.length;i+=4){
        const [r,g,b,a]=data.subarray(i,i+4),hi=Math.max(r,g,b),lo=Math.min(r,g,b)
        if(a<170||lo>218||hi<36||hi-lo<14)continue
        const key=[r,g,b].map(v=>v>>5).join(''),old=buckets.get(key)||[0,r,g,b]
        old[0]+=hi-lo;buckets.set(key,old)
      }
    }
    return [...buckets.values()].sort((a,b)=>b[0]-a[0])[0]?.slice(1)||[51,74,83]
  }
  function groups(rows,style,amazon){
    if(style.layout==='auto'&&amazon&&rows.length===5)return [[rows[0]],rows.slice(1,4),[rows[4]]]
    if(style.layout==='columns')return rows.filter((_,i)=>i%3===0).map((_,i)=>rows.slice(i*3,i*3+3))
    return rows.map(b=>[b])
  }
  function render(panel,index,last,images,rgb,style){
    // This canvas is read back for both downloads and previews. Keep the same raster path after navigation.
    const cv=document.createElement('canvas'),ctx=cv.getContext('2d',{willReadFrequently:true})
    const col=panel.length>1||style.layout==='columns',width=1500/panel.length
    const right=style.layout==='right'||style.layout==='auto'&&index%2===0&&index===last&&index>0
    const dark=style.tone==='dark'||style.tone==='auto'&&!col
    const tint=(percent,base)=>'rgb('+rgb.map(v=>Math.round(v*percent+base*(1-percent))).join(',')+')'
    const background=style.tone==='white'?'#fff':dark?tint(.45,10):tint(.11,255)
    const ink=dark?'#fff':tint(.25,4),family=style.font==='serif'?'Georgia,"Songti SC",serif':'Arial,"PingFang SC",sans-serif'
    const space=col?width-80:558
    function lines(value,big){
      const size=col?(big?34:27):(big?51:30),font=(big?'bold ':'')+size+'px '+family
      ctx.font=font
      const lines=[]
      for(const part of String(value||'').split('\n')){
        let line=''
        for(const word of part.match(/[a-zA-Z0-9’'-]+|./gu)||[]){
          for(const token of ctx.measureText(word).width>space?[...word]:[word]){
            if(line&&ctx.measureText(line+token).width>space){lines.push(line.trim());line=''}
            if(line||token.trim())line+=token
          }
        }
        if(line.trim())lines.push(line.trim())
      }
      const step=Math.ceil(size*(big?1.22:1.42))
      return {lines,step,font,height:lines.length*step}
    }
    const pairs=panel.map(b=>[lines(b.fields.headline,true),lines(b.fields.body,false)])
    const heights=pairs.map(([a,b])=>a.height+b.height+(a.height&&b.height?24:0))
    cv.width=1500;cv.height=Math.max(col?540:630,(col?572:128)+Math.max(...heights))
    if(cv.height>16000)throw Error('图文过长，请缩短文案后排版。')
    ctx.fillStyle=background;ctx.fillRect(0,0,cv.width,cv.height)
    ctx.textBaseline='top';ctx.imageSmoothingQuality='high'
    panel.forEach((b,i)=>{
      const im=images.get(b.id),x=col?width*i+12:right?830:0,y=col?16:0,w=col?width-24:670,H=col?455:cv.height
      ctx.fillStyle='#fff';ctx.fillRect(x,y,w,H)
      if(im){
        const k=Math.min(w/im.width,H/im.height)
        ctx.drawImage(im,x+(w-im.width*k)/2,y+(H-im.height*k)/2,im.width*k,im.height*k)
      }
      const X=col?width*i+40:right?130:790
      let Y=col?510:(cv.height-heights[i])/2
      ctx.fillStyle=ink
      if(!col){ctx.fillRect(X,Y-32,68,4)}
      for(const block of pairs[i]){
        ctx.font=block.font
        for(const line of block.lines){ctx.fillText(line,X,Y,space);Y+=block.step}
        if(block.height)Y+=24
      }
    })
    return cv.toDataURL('image/png')
  }
  async function panels(s,e){
    const style=styleFor(s,e),key=e.id+JSON.stringify(style)
    if(s.panelCache?.key===key)return s.panelCache.result
    const result=(async()=>{
      const rows=e.blocks.filter(b=>b.kind==='rich')
      await document.fonts.ready
      const images=new Map(await Promise.all(rows.map(async b=>{
        const url=await layout(s,b,e)
        if(!url)return [b.id,null]
        const im=new Image();im.src=url;await im.decode()
        return [b.id,im]
      })))
      const rgb=theme([...images.values()],style.color)
      const sets=groups(rows,style,s.key.platform==='amazon')
      return sets.map((panel,i)=>render(panel,i,sets.length-1,images,rgb,style))
    })()
    s.panelCache={key,result}
    return result
  }
  function slots(){return '<div class="fc-panels" aria-live="polite">正在排版…</div>'}
  async function paint(s){
    const el=s.node.querySelector('.fc-panels')
    if(!el)return
    const version=s.paintSeq=(s.paintSeq||0)+1
    try{
      const pics=await panels(s,s.section==='preview'?source(s,'rich'):s.current)
      if(version!==s.paintSeq||!el.isConnected)return
      el.innerHTML=pics.map((pic,i)=>'<figure><img alt="图文版面 '+(i+1)+'" src="'+pic+'">'+(s.section==='preview'?'':btn('panel','下载版面 '+(i+1),String(i)))+'</figure>').join('')
    }catch{el.textContent='底图或字体读取失败，请检查素材后重新排版。';s.panelCache=null}
  }
  function attributes(s){
    const am=s.key.platform==='amazon',facts=s.snap.facts,price=s.source.price
    return '<strong>'+h(s.source.p.brand||facts.brand)+' '+(Number(price)?'$'+Number(price).toFixed(2):'')+'</strong>'+
      (am?'<h3>Top highlights</h3>':'')+'<dl>'+Object.entries(facts).filter(([k,v])=>v&&/^(brand|color|style|material|size|weight|capacity|dimensions)$/i.test(k)).map(([k,v])=>'<dt>'+h(k[0].toUpperCase()+k.slice(1))+'</dt><dd>'+h(v)+'</dd>').join('')+'</dl>'
  }
  function buyer(s){
    const blocks=k=>source(s,k).blocks.filter(b=>b.section===k)
    const copy=blocks('copy'),get=k=>h(copy.find(x=>x.id===k)?.fields.text)
    const am=s.key.platform==='amazon',price=s.source.price,photos=blocks('gallery').filter(b=>file(s,b))
    const edit=(k,b)=>btn('origin','编辑'+FCBook.label(k),k+'/'+(b||''))
    const flags=[!Number(price)&&btn('facts','补充价格'),!get('title')&&btn('origin','补充标题','copy/title'),
      !photos.length&&btn('origin','补充图片','gallery/'),!get('description')&&btn('origin','补充商品描述','copy/description'),
      s.pendingCount>0&&btn('tasks',s.pendingCount+' 项待审核未纳入')].filter(Boolean).join(' ')
    return '<div class="fc-line"><h2>详情预览</h2><div class="fc-buttons">'+btn('desktop','电脑','',s.mobile?'':'dark')+
      btn('mobile','手机','',s.mobile?'dark':'')+btn('fullscreen','全屏')+btn('export','下载素材包')+btn('jump','转推广','home','solid')+'</div></div>'+
      '<p class="fc-sub">已采用内容优先，无采用时使用最新保存稿。 '+flags+'</p>'+
      '<p hidden class="fc-error" data-fc-error></p><div class="fc-buyer '+(s.mobile?'mobile':'')+'"><div class="fc-cover"><div>'+
      edit('gallery')+photos.map((b,i)=>'<button class="fc-go" data-fc-action="origin" data-key="gallery/'+b.id+'"><img '+(i?'loading="lazy" ':'')+'data-fc-layout="'+b.id+'" src="'+h(file(s,b))+'" alt="'+h(b.label)+'"></button>').join('')+
      '</div><section>'+edit('copy','title')+'<h2>'+get('title')+'</h2>' +attributes(s)+
      '<h3>'+(am?'About this item':'Product highlights')+'</h3><ul>'+copy.filter(b=>/^B\d+$/.test(b.id)&&b.fields.text).map(b=>'<li><button class="fc-go" data-fc-action="origin" data-key="copy/'+b.id+'">'+h(b.fields.text)+'</button></li>').join('')+'</ul>'+
      '<h3>Product description</h3><button class="fc-go" data-fc-action="origin" data-key="copy/description">'+get('description')+'</button></section></div>'+
      edit('rich')+slots()+edit('film')+blocks('film').map(b=>FCCreationView.content(s,b,source(s,'film'),true)).join('')+'</div>'
  }
  const time=v=>(Math.round(v*1000)/1000)+'s'
  function cues(e,b){
    const rows=e.blocks.filter(v=>v.kind==='shot'),i=rows.indexOf(b)
    if(i<0)return ''
    const from=rows.slice(0,i).reduce((n,x)=>n+Number(x.fields.seconds),0)
    const range=time(from)+' – '+time(from+Number(b.fields.seconds))
    const original=e.timing?.[b.id]
    return '<div class="fc-cues"><strong>分镜时间 · '+range+'</strong>'+
      (original?.beats||[]).map(x=>'<p><time>'+time(from+x.at_ms/1000)+'</time>'+h(x.action)+'</p>').join('')+
      (original?.cues||[]).map(x=>'<p><time>字幕 '+time(from+x.in_ms/1000)+' – '+time(from+x.out_ms/1000)+'</time>'+h(x.text)+'</p>').join('')+'</div>'
  }
  function timeline(s,review=false){
    const e=s.current,rows=e.blocks.filter(b=>b.kind==='shot')
    let start=0
    const items=rows.map((b,i)=>{
      const from=start;start+=Number(b.fields.seconds)
      const src=b.refs?.length?assetUrl(s,b.refs[0]):s.source.photos[i%s.source.photos.length]
      return {b,from,to:start,src}
    })
    const current=items.find(x=>x.b.id===s.shot)||items[0]
    if(!current)return ''
    const {b,from,to,src}=current
    const bar='<div class="fc-line"><strong>分镜计划 · '+time(start)+' · '+items.length+' 镜</strong><small>时间为计划值，实际时长以成片播放器为准</small></div><nav class="fc-strip">'+
      items.map(({b,from,to,src},i)=>'<button data-fc-action="'+(review?'seek':'shot')+'" data-key="'+b.id+'" data-at="'+from+'" aria-pressed="'+(review?b.id===s.shot:b===current.b)+'">'+
        (src?'<img src="'+h(src)+'" alt="">':'')+'<b>'+String(i+1).padStart(2,'0')+' · '+time(to-from)+'</b><small>'+h(b.fields.title||b.label)+(b.locked.length?' · 锁定':'')+'</small></button>').join('')+'</nav>'
    if(review)return bar+btn('jump','返回分镜','story')+btn('jump','详情预览','preview')
    const archive=e.timing?.[b.id]?.same?'/api/creation/v1/'+FCCreation.path(s,'masters/'+e.master)+'#t='+(from+.05)+','+to:''
    return bar+'<div class="fc-board"><aside><small>镜头参考 · '+time(from)+' – '+time(to)+'</small>'+
      (archive?'<video preload="metadata" muted controls playsinline src="'+h(archive)+'" aria-label="原成片片段"></video>':
        src?'<img src="'+h(src)+'" alt="当前镜头参考">':'')+'<div class="fc-photos">'+[...new Set([...(b.refs||[]).map(id=>assetUrl(s,id)),...s.source.photos])].map(u=>'<img src="'+h(u)+'" alt="商品参考">').join('')+'</div></aside>'+
      '<article data-fc-block="'+b.id+'">'+FCCreationView.content(s,b,e)+'</article></div>'
  }
  return {buyer,cues,attributes,source,styleTools,change,slots,paint,panels,timeline}
})()
