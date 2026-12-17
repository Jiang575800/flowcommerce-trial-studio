window.FCEditorial=(()=>{
  const days=[1,3,6,8,10,13,15,17,20,22,24,27,29,30]
  const formats=['实景演示','对照实拍','选购答疑','使用日记','微距观察','定格拆解','反向演示','观众提问','场景迁移','三步教学','选前核对','两种拍法','开场对照','月末合集']
  const formatEN=['Demonstration','Side by side','Buyer question','Field diary','Close study','Freeze frame','Reverse reveal','Q&A','Second setting','Walkthrough','Shopping check','Two angles','Opening comparison','Monthly recap']
  function ideas(n){
    const q=window.FCPromotionCatalog[n],notes=window.FCFieldNotes[n]
    return [...q.ideas.map((r,i)=>({...r,line:window.FCSpoken[n][i]})),
      ...notes.slice(3).map(([niche,topic,am,tt,brief,line])=>({niche,topic,am,tt,brief,line,shoot:brief,
        amazonShot:am+'. '+brief,end:'What would you check before trying this at home?'}))]
  }
  function series(n,tt,en=false){
    if(n===12)return window.FC12PromotionCalendar.entries(tt,en)
    const [tag,tag2]=window.FCFieldNotes[n],q=window.FCPromotionCatalog[n],scenes=ideas(n)
    const order=[0,1,2,3,4,2,0,4,3,1,0,2,1,4]
    const posts=[]
    for(const [i,day] of days.entries()){
      const s=scenes[order[i]],other=scenes[(order[i]+2)%5]
      const intro=tt?s.tt:s.am
      const end=tt?'See the item in the Shop card.':'Compare the details on the Amazon product page.'
      const opening=tt?'Start in motion. Keep the product visible in the first two seconds.':'Open on the entire item with a clear size reference. Hold the proof frame for a still.'
      const angles=[
        [intro,s.line,s.end],
        [intro,s.line,'Pause on both views before you choose.'],
        [intro,s.line,'Check the same detail on yours.'],
        [intro,s.line,'How would this look in your routine?'],
        [intro,s.line,'Save this angle for a closer look.'],
        ['Pause right here. '+s.am,'Look at the edge of the frame. '+s.line,'Which detail did you notice first?'],
        ['Here is the result first. '+s.tt,'Let’s go back to the start. '+s.line,'Replay the first frame to compare.'],
        ['Could you tell from a single photo? '+s.am,s.line+' That is the angle I wanted to see before choosing.','Leave a question about the part you still want to see.'],
        ['A second look at '+s.am.replace(/[?!.]$/,'')+'.',s.line+' I also tried this view: '+other.line,'Which view is closer to your space?'],
        ['Three frames to save. '+intro,'Start with the full view. '+s.line+' The last frame shows the setup again.','Save the middle frame for your next comparison.'],
        ['Before you choose '+q.english+', look here.',s.line+' One more thing I check: '+other.line,'Make your own two-point checklist.'],
        ['One setup, two angles. '+s.tt,s.line+' Now switch to the wider view. '+other.line,'Would you keep the close view or the wide shot?'],
        ['Watch the first two seconds: '+s.tt,s.line,s.end],
        ['Three views of '+q.english+' in one place.',scenes[0].line+' '+scenes[3].line+' '+s.line,'Which part should we film next?']
      ]
      const [hook,spoken,cta]=angles[i]
      const technique=[
        'Keep the original sound through the reveal.','Use the same lens and distance on both sides.','Hold the answer in frame for a slow count of three.',
        'Show the item in its usual place first and last.','Rack focus from the outline to the detail.',
        'Freeze at the most informative point, circle it in the edit and return to motion.',
        'Show the end state, cut to the start, then play the entire action forward.',
        'Read the question over the wide view and answer from the side.',
        'Film the second setup under the same light. '+other.brief,
        'Record three cuts: preparation, action and a still showing the outcome.',
        'Add a second check. '+other.brief,'Alternate a close shot and a wide setup. '+other.brief,
        'Replace only the first two seconds of day 3. Retain its approved body, caption and ending.',
        scenes[0].brief+' Then: '+scenes[3].brief+' Finish on the last detail.'
      ][i]
      const topic=en?s.am:s.topic
      const entry={day,topic:(i>4?(en?formatEN:formats)[i]+' · ':'')+topic,
        format:(en?formatEN:formats)[i]+(tt?' · 9:16':' · 4:5'),
        hook,shot:[opening,tt?s.shoot:s.amazonShot,technique].join(' '),
        body:tt?spoken:spoken+' '+cta,caption:[tt?hook:s.am,spoken.split(/(?<=[.!?]) /)[0],tt?cta:'Save this view for comparison.'].join(' '),
        tags:'#'+tag+' #'+tag2+' '+(tt?'#ShopFinds':'#BuyingGuide'),end:(tt?cta+' ':'')+end,
        kpi:tt?['2 秒留存与商品点击','两种镜头的看完率','商品卡点击后下单率','评论提问数','收藏与回看率'][i%5]:
          ['分渠道链接点击与详情访问','对照图收藏和出站率','商品页访问与加购','跟踪链接访问成本','详情页转化'][i%5]}
      if(en)entry.kpi=tt?'Two-second retention, product clicks and orders':'Tracked clicks, product views and attributed orders'
      if(day===29){
        const base=posts[1]
        for(const field of ['body','caption','tags','end'])entry[field]=base[field]
        entry.shot=technique+' '+base.shot
        entry.kpi=en?'Compare first-frame retention with day 3.':'同受众、同观察窗对照第 3 天，只比较首段留存和点击。'
      }
      posts.push(entry)
    }
    return posts
  }
  function creator(n,i,tt,person={},contract,en=false){
    const q=window.FCPromotionCatalog[n],r=ideas(n)[i],channel=tt?'TikTok Shop':'Amazon'
    const hook=tt?r.tt:r.am
    const focus=tt?r.shoot:r.amazonShot
    const pitch='“'+hook+'”'
    const printer=q.id==='22'
    const niche=printer?['厨房收纳','办公整理','数码开箱','手作材料','家庭归档'][i]:r.niche
    const audience=printer?['厨房里需要迅速分辨相似调料罐的人','需要在同一排文件夹中按名称找资料的办公用户','下单前想确认耗材与使用位置是否匹配的人','需要在相近色号中找到指定线轴的人','需要按年份从书架上取回资料的家庭用户'][i]:q.audience
    const pitchLine=printer?[
      'Could you label two similar spice jars, including one marked BASIL, then show how you tell them apart while cooking?',
      'Could you compare a short and a long file name on two adjacent folders? Hold the same viewing distance so readers can judge both labels.',
      'Could you unbox the D110 and show the actual roll next to a ruler and the place you intend to label?',
      'Could you mark one spool B07, put it back among similar colors and find it again from above?',
      'Could you label the narrow spines of three folders with sample years and find one from across the shelf?'
    ][i]:r.brief
    const effective=contract&&window.FCPlan.effective(contract)
    const offer=effective?termsEnglish(effective):''
    const greeting='Hi '+(person.handle?.trim()||'there')+',\n\n'
    const follow={
      noReply:'Just checking in about the '+q.english+'. Would this opening work for your audience?\n\n'+pitch+'\n\nIf you’re interested, when could you share a first draft?',
      confirm:'Thanks for your interest in the '+q.english+' collaboration. Here’s the opening we discussed: '+pitch+'\n\n'+offer+'\n\nDoes that work for you? Please let us know what you’d like to change before we book.',
      dispatch:(effective?.samples>0
        ?'Your sample shipment is on its way. Please let us know when it arrives and check that it matches the brief.'
        :'Before filming, could you confirm that you have the exact item in the brief?')+
        '\n\nProduct: '+q.english+'\nPlanned opening: '+pitch,
      delivery:'How is the '+q.english+' shoot going? We had this opening in mind: '+pitch+'\n\n'+
        (effective?.dueDate?'Does '+effective.dueDate+' still work for the first draft? ':'')+
        'Please share the video, caption, disclosure placement and planned posting date. Once it’s live, please send the post link and dated results.',
      renew:'Could we license your post about the '+q.english+' for a separate US '+(tt?'TikTok Shop':'off-site')+' ad test? We mean the post that opens with '+pitch+
        '\n\nCould you quote a 30-day license and specify the start date and permitted edits? We’ll wait for written approval. If you’re interested in a follow-up post, please quote it separately.'
    }
    const deliver=tt?'one vertical 9:16 video, 18–25 seconds, with an unobstructed product card area':'one 20–30 second demo and two clean detail stills for a tracked off-site post'
    const rights='Organic use on your agreed account only. Paid use, edits, reposts and a longer term require a separate written agreement.'
    return {
      profile:person.profile??(en?hook:niche+' · '+r.topic),
      screen:en?'Look for an audience interested in '+q.english+'. Check ten comparable posts, US audience mix, real comments and clear disclosure. Look for this demonstration: '+r.brief:
        '适合受众：'+audience+'。优先选择常做「'+niche+'」内容、能拍清「'+r.topic+'」的账号。核对最近 10 条同类作品的美国受众分布、真实提问和合作披露。'+focus,
      avoid:(en?'Exclude reposts or edits that obscure the demonstration. Confirm dates, rights and delivery area. '+q.risk:'排除搬运、跳剪遮挡关键动作或拒绝披露合作的账号。确认收样地区、交期与使用权。'+(window.FCFieldNotes[n]?.[2]||'')),
      invite:person.invite??['Hi'+(person.handle?' '+person.handle:'')+'! Would you be interested in '+(tt?'a ':'an ')+channel+' collaboration featuring the '+q.english+'?',pitchLine,
        'We have in mind '+deliver+'. '+offer+' Could you share your availability and any questions about the terms? We welcome your honest opinion and ask for clear disclosure.'].join('\n\n'),
      brief:person.brief??['Deliver '+deliver+'.','Open with '+pitch,r.brief,
        'Suggested voice line, only if it matches your experience: '+r.line,'Close with: '+r.end,
        'Show the whole item and the detail in natural light. Send a clean edit and caption draft for a factual check before posting. Keep music licensed. '+q.risk,
        'Disclose the partnership at the start. '+(tt?'Check the linked Shop item.':'Use only the approved tracking link. Do not solicit reviews.'),rights,
        effective?.dueDate?'Please share a draft by '+effective.dueDate+'.':''].filter(Boolean).join('\n'),
      ...Object.fromEntries(Object.entries(follow).map(([k,v])=>[k,person[k]??(greeting+v)]))
    }
  }
  function termsEnglish(v){
    return [v.rateBp!=null?'Proposed commission on attributed orders: '+(v.rateBp/100)+'%.':'',
      v.fee!=null?'Fixed fee: $'+(v.fee/100).toFixed(2)+'.':'',
      v.samples!=null?'Sample units: '+v.samples+'.':'',v.dueDate?'Proposed draft date: '+v.dueDate+'.':''].filter(Boolean).join(' ')
  }
  function strategy(n,tt,c){
    const q=window.FCPromotionCatalog[n],r=ideas(n),[tag,,question]=window.FCFieldNotes[n]
    const scripts=series(n,tt)
    const model=window.FCPlan
    if(!c){
      const product=window.FCproducts?.find(p=>p.n===n)||{n,id:'product-'+n,name:q.english}
      c=model.context(product,tt,{draft:{}})
    }
    const blocks=model.strategy(c)
    // Pre-1216 identifiers are owned by their original business items, not array positions.
    const offset={ads:4,calendar:tt?11:8,reports:tt?13:10}
    const add=(section,title,body,evidence='',next='',id=section+'-'+offset[section]++)=>blocks.push({id,section,kind:'offer',label:title,fields:{title,body,evidence,next}})
    if(tt){
      add('ads','Product GMV Max · 商品与素材','核对店铺商品、库存、到手价和可用地区。'+q.request,
        '按原帖记录使用主体、期限和授权范围；将下列五条开场分别绑定商品演示。仅勾选有广告使用权的素材。','先观察完整归因窗口，分清商品总成交和广告成交。')
      r.forEach((s,i)=>add('ads','开场 '+(i+1)+' · '+s.topic,s.tt,s.shoot,i<2?[scripts[i].body,scripts[i].end].join(' '):s.end))
      add('ads','预算节奏与止损','前 2 天维持目标与日限额，核对消耗和可用素材。第 3–4 天留存好但少点击时只换商品露出，第 5–7 天结合退款复核成交。',q.risk,
        '低于利润要求先核算佣金和寄样；连续两个完整窗口低于目标暂停扩量。达标且预算用尽时每次试增 10%，保留对照组。')
    }else{
      add('ads','自动探索 · 40%','以紧密匹配为主，宽泛、同类、关联分开观察。搜索词按购买意图分栏。',q.kw,'首两天只排除明显错品类，核对详情页与主图匹配。')
      add('ads','手动关键词 · 40%',q.kw.split(';').map((v,i)=>v+' / '+r[i%3].am).join('\n'),r[0].amazonShot,'把有订单且可承受的词转入精准，词组单独拓展。待精准有曝光后再在探索活动否定精准。')
      add('ads','商品投放 · 20%','对照同用途、规格、售价及评价区间，只录入已核对的同站商品。排除自身和不匹配规格。',r[1].amazonShot,'逐个详情页检查消耗，单独下调高花费低转化目标。')
      add('ads','否定词与调整','候选否定词：'+q.neg+'。先核对搜索报告，避免误伤长尾。',q.risk,'第 3–4 天看点击和详情转化，第 7 天按完整归因复查。无单消耗超过单件可用广告费时先降价排查，达标且预算受限才逐步扩量。')
    }
    add('calendar','账号定位',q.position,'Real-life checks for '+q.english+'. Follow for close-ups, comparisons and practical answers. #'+tag,
      '第一周回答购买疑问，第二周近拍关键动作，第三周采集问答，第四周复测开场。')
    add('calendar','非发布日安排','第 2、4、5 天整理评论和补拍，第 7 天复盘首轮。第 9、11、12 天拍两版对照，第 14 天核查素材授权。','第 16、18、19 天整理高频提问，第 21 天比较同窗数据。第 23、25、26 天录制新开场，第 28 天冻结第 3 天底稿。','最后一天汇总成效，保留来源、日期与授权范围。')
    add('reports','下一轮验证',q.test[+tt],tt?'对照同一素材的停留、商品点击、下单和退款。':'对照同一搜索意图的点击、花费、归因订单和净销售。','先核对币种、周期、退货与归因窗口。只保留一个变量。')
    // Amazon has no video opener rows. Keep its three complete creative references with the ads.
    if(!tt)r.slice(0,3).forEach((s,i)=>add('ads','广告素材 · '+s.topic,s.am+' · '+s.niche,s.amazonShot,[s.line,s.end].join(' '),'home-'+(i+1)))
    else r.slice(0,3).forEach((s,i)=>{const row=blocks.find(b=>b.id==='ads-'+(5+i));if(!row.fields.next.includes(s.line))row.fields.next+=' '+s.line})
    if(c.en)for(const row of blocks.filter(b=>b.section!=='home')){
      const i=Number(row.id.split('-').at(-1))
      let data
      if(row.id.startsWith('home-')){const s=r[i-1];data=['Ad creative · '+s.am,s.amazonShot,s.line,s.end]}
      else if(row.section==='calendar')data=i===offset.calendar-2?['Account positioning',c.position,row.fields.evidence,'Compare openings, questions and results over four weeks.']:['Between posts','Review comments and reshoot details on days 2, 4 and 5. Review results on day 7.','Check variants, permissions and questions on days 9, 11, 12, 14, 16, 18, 19 and 21.','Record new openings on days 23, 25 and 26. Keep the day 3 control on day 28.']
      else if(row.section==='reports')data=['Next review',c.objective,'Check the attribution window and deduct returns.','Change one variable per cycle.']
      else if(tt&&i>=5&&i<=9){const v=r[i-5];data=['Opening '+(i-4),v.tt,v.brief,row.fields.next]}
      else if(tt)data=i===4?['Product GMV Max','Verify the product, delivery regions, stock and price.',q.risk,'Select ad-cleared posts only.']:['Rotation and stop rules','Keep the first two days stable. Compare visibility and clicks before changing creative.',q.risk,'Pause expansion after two windows below target.']
      else data=[['Automatic discovery · 40%',q.kw,'Separate close, loose, substitute and complement intent.','Exclude irrelevant searches.'],['Manual keywords · 40%',q.kw,r[0].amazonShot,'Move converting queries to exact before adding negatives.'],['Product targeting · 20%','Compare price, specifications and use.',r[1].amazonShot,'Lower bids on expensive, weak targets.'],['Negatives and review',q.neg,q.risk,'Check clicks on days 3–4 and attribution on day 7.']][i-4]
      if(data){const [title,body,evidence,next]=data;row.label=title;row.fields={title,body,evidence,next}}
    }
    return blocks
  }
  return {series,ideas,creator,strategy,days,termsEnglish}
})()
