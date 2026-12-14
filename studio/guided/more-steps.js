;(() => {
'use strict'
// Extra flows use only existing controls. Never submit forms, call a generator,
// accept risks, change inventory, contact a creator or publish an ad.
function moreSteps(frame) {
  const win = window
  const doc = document
  const I = win.Integration
  const trial = I.roots['trial-host'], flow = I.roots['flow-host']
  const tick = () => new Promise(resolve => win.requestAnimationFrame(resolve))
  const str = value => String(value ?? '')
  const option = ([value, label]) => ({value, label})
  const options = el => [...(el?.options || [])].filter(o => !o.disabled && !o.hidden)
    .map(o => ({value:o.value, label:o.textContent.trim()}))
  let stale = false
  win.addEventListener('storage',event=>{
    if (!event.key || event.key.startsWith('integration.')) stale=true
  })
  function verify(route) {
    if (stale || win.Integration!==I || !(win.FlowBasicFrontend || win.FCStaticDemo)) throw Error('原工作台数据有更新，请刷新页面再继续。')
    if (I.route !== route || I.bridge.a.current().locked) throw Error('工作台已切换或正在运行任务，请重新打开这一步。')
    if (route === 'creators' && (I.bridge.a.state().creators||[]).some(c=>c.id===trial.querySelector('[data-person].active')?.dataset.person)) {
      throw Error('这是手动录入的达人档案，请自行修改合作信息。')
    }
    if ((route === 'work' || route === 'creators') && !I.current()?.demo) {
      throw Error('当前为自有商品，请在原页面手动修改。')
    }
  }
  function section(route, name, engine, steps) {
    return [route, {name, steps, async open() {
      if (I.bridge.a.current().locked) throw Error('请先等待当前任务完成。')
      if (!I.current() && ['work','creators','service'].includes(route)) {
        if (!win.FlowGuide.selectGuideSample(I)) throw Error('请先选择试销商品。')
      }
      // The area and its first tab share the same id. Resolve the explicit tab.
      if (route==='stores') win.Navigation.remember(route,engine)
      if (I.route !== route || I.engine !== engine || (route==='work' && !trial.querySelector('.tree-root'))) I.show(route,engine)
      await tick()
      await tick()
      if (I.route !== route) throw Error('未能打开' + name + '，请从原页面进入。')
    }}]
  }
  function reveal(el) {
    if (!el) return null
    const folds = []
    for (let p=el.parentElement; p; p=p.parentElement) if (p.matches('details:not([open])')) folds.push(p)
    for (const p of folds.reverse()) p.open = true
    return el.closest('.unified-select')?.querySelector('.unified-select-trigger') ?? el
  }
  function available(el){
    if(!el || el.disabled || el.closest('[hidden],[inert]')) return false
    if(!win.innerWidth) return true
    // A native select or a closed disclosure has a different visible trigger.
    const target=el.closest('.unified-select')?.querySelector('.unified-select-trigger') || el
    const closed=target.closest('details:not([open])')
    return (closed || target).getClientRects().length > 0
  }
  function guide(key, label, group, question, hint, root, selector) {
    const field = () => root.querySelector(selector)
    return {key,label,group,question,hint,manual:true,read:()=> '人工核对',locate:()=>reveal(field()),visible:()=>available(field())}
  }
  function allowed(route){
    try{verify(route);return true}catch{return false}
  }
  function control(route,root,selector,key,label,group,question,hint,config={}) {
    const field = () => root.querySelector(selector)
    const read = () => {
      const el = field()
      if (!el) return ''
      return el.type === 'number' ? el.valueAsNumber : el.value
    }
    return {key,label,group,question,hint,read,canWrite:()=>allowed(route),locate:()=>reveal(field()),visible:()=>available(field()),
      get options(){return config.options || (field()?.tagName === 'SELECT' ? options(field()) : undefined)},
      ...config,
      async write(value) {
        verify(route)
        const el = field()
        if (!el || el.disabled || el.readOnly) throw Error('请先在原页面打开对应的编辑区。')
        if (str(read()) === str(value)) return
        if (this.options && !this.options.some(o => str(o.value) === str(value))) throw Error('请选择当前页面提供的选项。')
        if (el.type==='number' && (!Number.isFinite(Number(value)) || !str(value).trim() ||
          Number(value)<this.min || Number(value)>this.max)) throw Error('请检查数值范围。')
        if (route === 'service' && el.value && !this.options.some(o=>o.value===el.value)) throw Error('已保留手写的买家问题，请在原页面自行编辑。')
        if (selector.includes('brief-') && root.querySelector('[name=brief-reference]')?.files?.length) throw Error('请先手动完成含参考图的设计需求。')
        const old = el.value
        el.value = str(value)
        if (el.value!==str(value) || (!el.validity.valid && !(route==='service' && value===''))) { el.value=old; throw Error('该值不符合原表单的要求。') }
        el.dispatchEvent(new win.Event(route==='service'?'input':'change',{bubbles:true,composed:true}))
        if (selector.includes('brief-')) await win.FlowListing?.flush?.()
        await tick()
        win.UnifiedSelect?.refresh()
        if (str(read()) !== str(value)) throw Error('工作台没有采用这个值，请重新确认。')
      }
    }
  }
  function tabs(route,root,selector,attribute,key,label,group,question,hint) {
    const current = ()=>root.querySelector(selector+'[aria-pressed="true"]')
    const read = ()=>current()?.getAttribute(attribute) ?? ''
    return {key,label,group,question,hint,read,canWrite:()=>allowed(route),locate:()=>reveal(current() || root.querySelector(selector)),visible:()=>available(current()),
      get options(){return [...root.querySelectorAll(selector)].map(b=>({value:b.getAttribute(attribute),label:b.textContent.trim()}))},
      async write(value) {
        verify(route)
        const button=[...root.querySelectorAll(selector)].find(b=>b.getAttribute(attribute)===str(value))
        if (!button || button.disabled) throw Error('当前视图暂不可用。')
        if (read()!==str(value)) button.click()
        await tick()
        if(read()!==str(value))throw Error('页面未切换到所选视图。')
      }
    }
  }

  const tactic = (key,label,platform,question,hint) => {
    const field = () => trial.getElementById('tactic-'+key)
    const read = () => field()?.checked ? 'yes':'no'
    return {key,label,group:platform+' 推广',question,hint,
      options:[['yes','加入方案'],['no','暂不加入']].map(option), read,
      locate:()=>field()?.closest('.tree-tactic'),visible:()=>available(field()),
      async write(value) {
        verify('work')
        const el=field()
        if (!el || el.disabled || !['yes','no'].includes(value)) throw Error('请先返回单商品推广方式导图。')
        if(read()===value)return
        const formats=I.bridge.a.summary().campaign.choices[platform]
        if (value==='no' && ((key==='ads' && formats.includes('demo')) || (key==='incubation' && formats.includes('script')))) {
          throw Error('此方式包含自定义素材组合，请到原页面的配置面板修改。')
        }
        await win.FlowListing?.flush?.()
        verify('work')
        if (field()!==el || !el.isConnected) throw Error('推广方式已更新，请重试。')
        el.click()
        await tick()
        await tick()
        if (read()!==value) throw Error('该推广方式未生效。')
      }}
  }
  const brief = (key,label,question,hint,config)=>control('work',trial,'[data-listing-brief] [name=brief-'+key+']','brief-'+key,label,'画面与文案',question,hint,config)
  const campaign = [
    guide('product','当前商品','开始前','这次要推广的是哪件商品？','核对商品名称和主图。需要更换商品时，先在工作台选好，再继续配置。',trial,'.tree-root'),
    guide('market','目标市场','开始前','推广面向哪个市场？','在目标市场中确认销售地区。切换市场会关联该地区的商品档案和素材草稿。',trial,'#campaignMarket'),
    tactic('video','视频生产','TikTok','这轮需要竖屏短视频吗？','适合演示使用过程。勾选后可自行进入配置查看分镜要求，不会自动生成影片。'),
    tactic('images','图文生成','TikTok','需要滑动查看的商品图卡吗？','适合分开展示商品特点和使用场景。选择只会改变本地方案。'),
    tactic('incubation','自营账号','TikTok','计划用自己的账号持续发布吗？','适合规划账号定位和选题。只有本次素材需求时可以跳过。'),
    tactic('partners','达人投放','TikTok','要把达人合作放进方案吗？','这里只选择推广方式。可在达人合作中另行试算佣金和样品费，不会发送邀约。'),
    tactic('traffic','流量投放','TikTok','本轮需要规划付费流量吗？','仅把 GMV Max 加入本地配置，不会开广告或扣费。'),
    tactic('detail','A+ 商品页','Amazon','需要准备 Amazon A+ 详情页吗？','勾选后可以规划详情模块和卖点。请先核对账号资格与商品信息。'),
    tactic('ads','商品广告','Amazon','需要规划 Amazon 商品推广吗？','只会加入广告草案，不会提交投放、设置真实预算或扣费。'),
    guide('brief-scope','设计范围','设计需求','要为哪个平台和素材类型准备需求？','先核对当前的平台和类型。修改后，后面的设计参数会应用到所选范围。',trial,'[name=brief-platform]'),
    guide('description','设计描述','设计需求','希望画面呈现什么场景？','亲自填写使用场景、主体位置和卖点。例如“浅色背景，主体居中，展示面料纹理”。',trial,'[name=brief-description]'),
    guide('keep','保留元素','设计需求','哪些商品细节必须保留？','注明要保留的颜色、剪裁或纹样，以免设计与实物不符。',trial,'[name=brief-keep]'),
    guide('avoid','避开内容','设计需求','画面中有哪些内容不要出现？','填写不希望出现的道具、文字和未经验证的效果承诺。',trial,'[name=brief-avoid]'),
    brief('template','模板方向','想用哪种展示模板？','商品展示适合主视觉，细节特写适合突出材质和做工。'),
    brief('ratio','画面比例','画面要用什么比例？','方图可以选 1:1，竖屏可以选 9:16。原平台格式限制仍然有效。'),
    brief('language','内容语言','文案面向哪种语言的买家？','记录文案需求。当前预览不会调用翻译服务。'),
    brief('tone','背景色调','希望背景偏暖还是偏冷？','让主体与背景有足够对比。色调仅影响素材草稿。'),
    brief('layout','排版','内容靠左还是居中？','文字较多时可选靠左，强调单一主体时可选居中。'),
    brief('weight','文字粗细','标题要用多粗的字？','从 400 到 800 之间选整百数。数值越高，文字越粗。',{min:400,max:800,step:100,unit:''}),
    guide('summary','复核方案','人工确认','平台和推广方式都确认了吗？','核对已选渠道及方式数量。生成、确认、加入监控均由你决定，助手不会自动点击。',trial,'.rollout-summary-heading')
  ]
  const catalog = [
    guide('search','搜索商品或 SKU','商品目录','查找哪件商品？','输入商品名、SKU 或品牌。',flow,'[data-fc-catalog-search]'),
    control('catalog',flow,'[data-fc-catalog-filter=store]','catalogStore','所属店铺','商品目录','选择店铺','按店铺查看目录。'),
    tabs('catalog',flow,'[data-fc-catalog-category]','data-fc-catalog-category','catalogCategory','商品类目','商品目录','按哪个类目筛选？','选中后更新目录。'),
    control('catalog',flow,'[data-fc-catalog-filter=sort]','catalogSort','商品排序','商品目录','按什么顺序查看？','可按名称或价格排序。'),
    guide('listing','编辑上架资料','商品详情','核对商品资料','从所选商品详情打开上架编辑。',flow,'[data-fc-catalog-action=listing]')
  ]
  const creators = [
    guide('creator','候选达人','合作评估','这位达人的受众与商品匹配吗？','核对候选人的地区、内容品类和风格。试算会写入当前选中的演示达人记录。',trial,'[data-person].active'),
    control('creators',trial,'#rate','rate','分佣比例','合作试算','每笔销售愿意分给达人多少？','填写 0 至 100 之间的百分比。修改后观察扣除佣金的单件空间。',{min:0,max:100,step:0.01,unit:'%'}),
    control('creators',trial,'#dealFixed','dealFixed','样品及固定费','合作试算','样品和固定合作费合计多少元？','只填固定支出，佣金已单独计算。留意覆盖固定成本所需的订单数。',{min:0,max:99999999,step:0.01,unit:'元'}),
    guide('views','回填播放量','成效核对','已有可核实的播放量吗？','请依据原始报表手动回填。没有观测数据时请保留原值。',trial,'#views'),
    guide('orders','归因订单','成效核对','哪些订单可以归因到这次合作？','请核对归因窗口和订单口径后再录入，避免与其他渠道重复计算。',trial,'#orders')
  ]
  const service = [
    control('service',trial,'#query','query','买家问题','准备回复','先用哪类问题练习客服回复？','只在输入框内填入样例，不会生成回复或向买家发送消息。',{options:[['','清空样例'],['这款商品用的是什么材质？','询问材质'],['这款商品的尺寸是多少？','询问尺寸'],['What are the measurements?','英文尺寸问题']].map(option)}),
    guide('facts','核对商品资料','准备回复','哪些事实可以写进回复？','先看商品档案中的尺寸、材质。对适配性、售后或质量承诺，资料不足时请人工核实。',trial,'.panel:has(#ask) + .panel > p'),
    guide('draft','草稿复核','人工确认','需要自行起草回复吗？','确认问题完整后，可手动生成草稿。核实内容再决定是否采用。',trial,'#ask button.primary'),
    guide('feedback','反馈回流','人工确认','是否值得带回选品环节？','核对已记录的反馈。只有你亲自决定后才把问题记入选品反馈。',trial,'[data-act=back]')
  ]
  const warehouse = [
    guide('balances','库存结构','核对库存','在库数量中有多少能马上卖？','先对比实体在库、可售、预留与不可售。未知库存不能按零处理。',doc,'#ops-page .wh-stock-overview, #ops-page .ops-metrics'),
    guide('forecast','到货与出货','核对库存','未来 7 天和 30 天是否有缺货风险？','结合预计到货、出货和可售余量核对。预计到货未经验收时不能视为现货。',doc,'#ops-page .wh-forecast, #ops-page .ops-section table'),
    tabs('warehouse',doc,'#ops-page [data-op=warehouse-tab]','data-tab','stockTab','库存视图','库存明细','要查清单、单据还是流水？','只切换查看范围，不会创建单据或变动库存。选择库存清单可以继续筛选。'),
    ...[['warehouse','仓库','要看哪个仓库？'],['store','店铺','要看哪家店铺？'],['category','类目','要筛选哪个类目？'],['variant','商品规格','要核对哪个 SKU？']].map(([k,label,q])=>control('warehouse',doc,'#ops-page .ops-grid select[name='+k+']:not(form *)','stock-'+k,label,'库存明细',q,'选择后查看匹配的库存记录。仅筛选，不会改动库存或单据。'))
  ]
  const risks = [
    control('risks',doc,'#ops-page [name=risk-status]','riskStatus','处理状态','检查待办','优先看哪个状态的通知？','选择待确认或已逾期可优先排查。没有通知也请核对平台后台。'),
    guide('owner','负责人','检查待办','是否需要按负责人筛选？','可在这里填写负责人，缩小结果范围。筛选本身不会指派任务。',doc,'#ops-page [name=risk-assignee]'),
    guide('notice','平台原文','人工登记','手头有需要录入的官方通知吗？','如需登记，请依据原文填写，不凭推测补充。没有通知可以直接跳过。',doc,'#ops-page [data-ops-form=risk] [name=notice]'),
    guide('deadline','官方截止时间','人工登记','平台要求最迟什么时候处理？','核对通知里的时间和时区。无明确期限时请留空，助手不会保存通知。',doc,'#ops-page [data-ops-form=risk] [name=officialDeadline]')
  ]
  const plans = [
    guide('library','历史方案','方案复核','要复查哪一次试销方案？','检查商品和方案版本。如果还没有记录，可以回投流配置准备方案。',flow,'.section-card .section-heading'),
    guide('backup','方案备份','方案复核','需要留存本地方案吗？','方案保存在当前浏览器。如需导出，请确认内容后自行操作。',flow,'[data-action=export-plans]')
  ]
  const sources = [
    guide('platform','平台资料','方式核对','推广方式适用于目标平台吗？','先核对平台名称、投放方式和支持范围。资料会更新，请以实际账号为准。',flow,'.source-grid .source-card:first-child'),
    guide('scope','适用范围','方式核对','确认资料日期和数据口径了吗？','核对资料适用范围。规划预算不会产生广告扣费。',flow,'.source-grid .source-card:last-child')
  ]
  const stores = [
    guide('accounts','账户状态','店铺核对','需要连接哪些商品或广告账户？','先核对平台支持范围。演示目录不代表已授权，助手不发起连接。',flow,'.store-grid .store-card:first-child'),
    guide('owned','商品归属','店铺核对','商品是否归在正确的店铺？','根据商品数量和数据状态检查店铺归属，再决定是否查看具体商品。',flow,'.section-card .table-wrap')
  ]
  const studio={querySelector:selector=>doc.querySelector('#fc-content')?.shadowRoot?.querySelector(selector)}
  const listing=[
    ['marketplace','销售平台','在哪个平台上架？','选择 Amazon 或 TikTok Shop，后续必填信息会随平台调整。','.fc-platform'],
    ['search','查找商品','准备上架哪件商品？','按商品名称或 SKU 搜索，再点商品卡进入上架工作台。','#fc-search'],
    ['sample','选择商品','选择上架商品','点击商品卡打开上架资料。','[data-sample]'],
    ['identity','当前商品','商品和 SKU 一致吗？','核对商品名、品牌和 SKU。需要切换时打开商品库。','[data-library]'],
    ...['核对规格、价格和库存','比较竞品卖点与目标价格','检查标题和卖点是否有商品资料支撑','核对商品主图与规格','检查详情页图文','逐项复核分镜内容','检查成片是否符合发布要求','预览商品详情并核对平台'].map((hint,i)=>
      ['listing'+i,['商品信息','竞品分析','商品文案','商品图片','详情图文','视频分镜','视频成片','详情页预览'][i],hint+'了吗？','点击高亮的步骤，'+hint+'。核对后再继续。','.fc-steps [data-step="'+i+'"]'])
  ].map(([key,label,question,hint,selector])=>guide(key,label,'商品上架',question,hint,studio,selector))
  listing.push(
    guide('merchantTabs','上架资料','商品上架','核对上架内容','选择详情、素材或平台草稿。',doc,'#listing-panel .listing-tabs'),
    guide('draft','平台草稿','商品上架','检查平台草稿','自行核对平台和草稿内容后再保存。',doc,'#listing-panel [data-listing-brief]')
  )
  if (win.FCStoreListings) {
    catalog.unshift(guide('scope','当前店铺与平台','商品目录','要查看哪家店铺的上架商品？','在顶部选择店铺，可查看该店在各平台的上架商品。未上架样品请到选品研究查看。',flow,'h1'))
    catalog.push(guide('monitor','查看监控','商品详情','要查看这款商品的销量吗？','手动点击「查看监控」，核对当前店铺、平台和商品。',flow,'[data-fc-catalog-action=monitor]'))
    listing.push(guide('publish','上架后配置投流','商品上架','上架资料都核对好了吗？','确认店铺和平台后，手动完成演示上架，再配置投流。助手不会代为发布或投放。',studio,'[data-fc-list-product]'))
  }
  return Object.fromEntries([
    section('fc-listing','商品上架','flow',listing),
    section('catalog','商品中心','flow',catalog), section('warehouse','仓储管理','trial',warehouse),
    section('work','投流配置','trial',campaign), section('creators','达人合作','trial',creators),
    section('plans','我的方案','flow',plans), section('sources','平台策略','flow',sources),
    section('service','客服反馈','trial',service), section('stores','店铺与账户','flow',stores),
    section('risks','风险与待处理','trial',risks)
  ])
}

Object.assign(globalThis.FlowGuide ??= {}, {moreSteps})
})()
