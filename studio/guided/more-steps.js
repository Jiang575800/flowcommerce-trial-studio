;(() => {
'use strict'
// The combination workspace is a shadow root. Its comparison and editors
// live outside that root. Resolve products in draft order, never by the
// filtered list or by Integration.current(), which is a single product.
function campaignContext(win) {
  const app=win.Integration
  if (app?.route!=='work'||app.engine!=='flow') return
  const root=app.roots['flow-host'], page=win.document.querySelector('#campaign-comparison')
  if (!page && !root?.querySelector('.map-card')) return
  const flow=app.bridge.b,draft=flow.draft()
  const byId=new Map(flow.products().map(p=>[p.id,p]))
  const products=[...new Set(draft.productIds)].map(id=>byId.get(id)).filter(Boolean)
  const methods=flow.listingMethods().filter(m=>draft.channels.includes(m.channel)&&draft.methods.includes(m.id))
  const current=page?.querySelector('[data-method-key][aria-pressed=true]')?.dataset.methodKey
  const channels=win.FlowGuide.campaignChannels.filter(([id])=>methods.some(m=>m.id===id))
  const editing=page?.querySelector('.cs-edit,.cr-schedule') || win.document.querySelector('#campaign-info[open]') ||
    root.querySelector('#modal-root > *')
  return {products,methods,channels,current,editing,root,page}
}

// Controllers here can navigate or open a form only. No selection toggles,
// form submissions, drafts or ad-publishing controls are in this allowlist.
function campaignNavigate(win,request) {
  const ctx=campaignContext(win)
  if (!ctx || win.Integration.bridge.a.current().locked) throw Error('请先打开多商品投流配置，等待页面就绪。')
  const {products,methods,channels,current,editing,root}=ctx
  let {page}=ctx
  if (editing) throw Error('请先在原页面应用或取消正在编辑的内容。')
  const {action,index,view}=request
  if (!products.length) throw Error('请先手动勾选要投流的商品。')
  if (index!=null && !products[index]) throw Error('当前选中了 '+products.length+' 款商品，请按勾选顺序指定序号。')
  const needsMethod=['copy','configure','view'].includes(action)
  const method=request.method || (needsMethod && (current || (methods.length===1 ? methods[0].id : '')))
  if (request.method && !methods.some(m=>m.id===method)) throw Error('当前方案没有勾选该推广方式。请先在配置页核对平台与方式。')
  if (needsMethod && !method) {
    const sample=channels[0]?.[1]
    throw Error(sample?'请指定一种已选推广方式，例如“查看'+sample+'”。':'请先在配置页勾选推广方式。')
  }
  if (['view','configure'].includes(action) && !channels.some(([id])=>id===method)) throw Error('当前方式没有对应的预览或配置，请在原页面核对。')
  if (['copy','configure'].includes(action) && index==null && products.length>1) throw Error('请指定要编辑第几款商品，例如“配置第2款”。')
  function click(node) {
    if (!node?.isConnected || node.disabled || node.closest('[hidden],[inert]') || node.getAttribute('aria-busy')==='true') {
      throw Error('当前入口不可用，请先在原页面确认已选商品和推广方式。')
    }
    node.click()
  }
  if (action==='back') {
    if (page) click(page.querySelector('[data-cw=back]'))
    return 'multiPreview'
  }
  if (!page) {
    click(root.querySelector('.cr-selection > [data-cw=compare]'))
    page=win.document.querySelector('#campaign-comparison')
    if (!page) throw Error('联合预览暂时无法打开，请稍后重试。')
  }
  if (action==='open') return 'previewProducts'
  if (action==='overview' || (method && method!==current)) {
    const key=action==='overview'?'':method
    const tab=[...page.querySelectorAll('[data-method-key]')].find(b=>b.dataset.methodKey===key)
    if (tab?.getAttribute('aria-pressed')!=='true') click(tab)
    if (tab?.getAttribute('aria-pressed')!=='true') throw Error('推广方式没有切换，请检查当前页面。')
  }
  if (action==='schedule') {
    click(page.querySelector('[data-cw=schedule]'))
    return 'previewSchedule'
  }
  if (action==='info') {
    click(page.querySelector('[data-cw=edit]'))
    if (index!=null) click(win.document.querySelector('#campaign-info[open] [data-item="'+index+'"]'))
    return 'previewInfo'
  }
  if (action==='view') {
    const selector=view==='plan'?'[data-view=plan]':'button[data-device="'+view+'"]'
    click(page.querySelector(selector))
    if (page.querySelector(selector)?.getAttribute('aria-pressed')!=='true') throw Error('预览未切换，请核对当前视图。')
  }
  if (index!=null || ['copy','configure'].includes(action)) {
    const position=index??0
    if (!win.FCCampaignReview?.focusProduct?.(position)) throw Error('该商品暂未显示，请重新打开预览。')
    if (action==='copy' || action==='configure') {
      const name=action==='copy'?'data-copy':'data-configure-item'
      click(page.querySelector('['+name+'="'+position+'"]'))
      return action==='copy'?'previewCopyForm':'previewConfigure'
    }
  }
  return action==='view'?'previewView':'previewProducts'
}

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
    if (['work','creators','fc-promotion'].includes(route) && !I.current()?.demo) {
      throw Error('当前为自有商品，请在原页面手动修改。')
    }
    if (route==='work' && I.engine==='flow') {
      const selected=I.bridge.b.draft().productIds
      if (!selected.length || !selected.every(id=>I.catalog().some(p=>p.flowId===id && p.demo))) {
        throw Error('请先核对多商品方案，只有全部选择演示商品时才可代填。')
      }
    }
    if (route==='fc-promotion' && (!win.FCHub?.visible || win.FCHub.current?.id!==I.current()?.flowId || win.FCHub.status?.busy)) {
      throw Error('推广编辑器正在切换，请等待商品资料就绪。')
    }
  }
  function section(route, name, engine, steps) {
    return [route, {name, steps, async open() {
      if (I.bridge.a.current().locked) throw Error('请先等待当前任务完成。')
      if (I.route==='cost' && route==='fc-listing') {
        const reason=win.FCStaticCosts?.listingBlock()
        if(reason)throw Error(reason)
      }
      if (!I.current() && ['work','creators','service'].includes(route)) {
        if (!win.FlowGuide.selectGuideSample(I)) throw Error('请先选择试销商品。')
      }
      // The area and its first tab share the same id. Resolve the explicit tab.
      if (route==='stores') win.Navigation.remember(route,engine)
      // A multi-product plan shares the work route. Preserve its draft on re-entry.
      if (I.route !== route) I.show(route,route==='work' ? win.Navigation.engineFor(route) : engine)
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
  const checks = (root,group,rows) => rows.map(([key,label,selector,hint]) =>
    guide(key,label,group,label,hint,root,selector))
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
        const inputEvent = route==='service' || (route==='fc-promotion' && el.type==='number')
        el.dispatchEvent(new win.Event(inputEvent?'input':'change',{bubbles:true,composed:true}))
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
    return {key,label,group:platform+' 推广',question,hint,canWrite:()=>allowed('work'),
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
  const workRoot = {querySelector:selector=>(I.engine==='flow'?flow:trial).querySelector(selector)}
  const brief = (key,label,question,hint,config)=>control('work',workRoot,'[data-listing-brief] [name=brief-'+key+']','brief-'+key,label,'画面与文案',question,hint,config)
  const previewGuide = (key,label,selector,hint,prompt) => ({
    ...guide(key,label,'联合预览',label,hint,doc,'#campaign-comparison '+selector),
    prompt
  })
  const campaign = [
    ...checks(doc,'生成推广图',[
      ['promoFormat','图片格式','#promotion-branch [name=promo-format]','按当前商品和平台选择图文格式。多品方案也只会处理当前一件商品。'],
      ['promoPrompt','推广图要求','#promotion-branch [name=promo-description]','写清场景、版式和要保留的商品细节。此处使用本地模板。'],
      ['promoSave','保存描述','#promotion-branch [data-promo-save]','核对商品和格式后手动保存本次需求。生成素材需要单独操作。'],
      ['promoEdit','编辑推广图','#promotion-branch [data-promo-edit]','查看版本和适用平台，再打开素材创作工作区。'],
      ['promoBack','返回推广配置','#promotion-branch [data-promo-back]','核对描述和结果后，返回方案检查所选推广方式。']
    ]),
    guide('mode','单品或多品','开始前','本次要推广几件商品？','单商品逐一编辑推广方式。多商品共用每日广告预算，切换前请核对草稿。',doc,'#subnav [data-engine][aria-pressed=true]'),
    guide('product','当前商品','开始前','这次要推广的是哪件商品？','核对商品名称和主图。需要更换商品时，先在工作台选好，再继续配置。',trial,'.tree-root'),
    guide('market','目标市场','开始前','推广面向哪个市场？','在目标市场中确认销售地区。切换市场会关联该地区的商品档案和素材草稿。',trial,'#campaignMarket'),
    ...checks(trial,'单品配置',[
      ['module','推广模块','.module-menu [data-module][aria-current=page]','核对当前商品、平台与推广方式。'],
      ['formats','素材格式','.module-content [data-format]','逐项勾选要加入本轮方案的素材类型。'],
      ['moduleBudget','广告日预算','.module-content input[data-module-option]','核对目标市场的币种和可用营销金额后手动填写。'],
      ['angle','内容重点','.module-content [data-module-option^="angle-"]','根据商品依据选择尺寸、材质、买家疑问或生活场景。'],
      ['moduleBack','完成配置','.module-content [data-work=back]','核对配置后，手动返回推广导图。']
    ]),
    tactic('video','视频生产','TikTok','这轮需要竖屏短视频吗？','适合演示使用过程。勾选后可自行进入配置查看分镜要求，不会自动生成影片。'),
    tactic('images','图文生成','TikTok','需要滑动查看的商品图卡吗？','适合分开展示商品特点和使用场景。选择只会改变本地方案。'),
    tactic('incubation','自营账号','TikTok','计划用自己的账号持续发布吗？','适合规划账号定位和选题。只有本次素材需求时可以跳过。'),
    tactic('partners','达人投放','TikTok','要把达人合作放进方案吗？','这里只选择推广方式。可在达人合作中另行试算佣金和样品费，不会发送邀约。'),
    tactic('traffic','流量投放','TikTok','本轮需要规划付费流量吗？','仅把 GMV Max 加入本地配置，不会开广告或扣费。'),
    tactic('detail','A+ 商品页','Amazon','需要准备 Amazon A+ 详情页吗？','勾选后可以规划详情模块和卖点。请先核对账号资格与商品信息。'),
    tactic('ads','商品广告','Amazon','需要规划 Amazon 商品推广吗？','只会加入广告草案，不会提交投放、设置真实预算或扣费。'),
    guide('otherPlatform','其他平台','推广方式','还需要其他平台吗？','选择平台后核对适用方式及账户条件。',trial,'#nativePlatform'),
    guide('editMethod','编辑推广方式','推广方式','需要修改广告或素材吗？','点击对应方式的配置按钮。编辑器内也可继续使用助手。',trial,'[data-start-module]'),
    {...guide('multiPreview','联合预览','多商品','想一起查看已选商品吗？','按勾选顺序查看全部商品，也可以直接说“查看第3款”。',flow,'.cr-selection > [data-cw=compare]'),prompt:'打开联合预览'},
    {...guide('multiInfo','编辑商品资讯','多商品','要补充哪一款的商品资讯？','填写本次投放使用的售价、卖点和受众，核对后手动应用。',flow,'.cr-topcopy [data-edit]'),prompt:'编辑第1款商品资讯'},
    guide('multiConfigure','逐款配置','多商品','需要单独设置某款商品吗？','点推广方式旁的配置，再选择商品。打开配置不会改变勾选状态。',flow,'[data-configure-method]:enabled'),
    guide('multiSearch','搜索投流商品','多商品','需要组合哪些商品？','按名称或 SKU 筛选。筛选不会移除已经勾选的商品。',flow,'#product-search'),
    guide('multiProducts','商品组合','多商品','各商品都适合本次投流吗？','逐件勾选，核对 SKU、平台和选中状态。',flow,'[data-product]'),
    guide('multiMethods','平台和方式','多商品','组合商品适合哪些推广方式？','核对涉及的渠道和素材要求，再点击需要的方式。',flow,'[data-method]'),
    control('work',flow,'[data-config=budget]','multiBudget','整体日预算','多商品','这组商品共用多少美元日预算？','所有入选商品共用，按整美元填写。仅修改方案草稿。',{min:1,max:100000,step:1,unit:'USD'}),
    guide('dates','计划周期','多商品','开始日和结束日正确吗？','请按实际排期填写，并检查开始日不晚于结束日。',flow,'[data-config=from]'),
    control('work',flow,'[data-config=goal]','multiGoal','投流目标','多商品','最希望改善哪项表现？','选择本轮推广的主要目标。'),
    previewGuide('previewProducts','查看已选商品','.cr-spread','商品按勾选顺序显示。说“查看第3款”可定位该款，不改变选择。','查看全部商品'),
    previewGuide('previewIndex','按序号定位','.cr-index summary','从商品目录定位任意一款。请按勾选顺序填写商品序号。',()=> '查看第'+campaignContext(win).products.length+'款'),
    previewGuide('previewMethod','切换推广方式','.cr-rail .cr-menu, #campaign-comparison .cs-switch:not([hidden]) summary','查看已勾选的推广方式。进入单项后，可通过左上角的菜单切换。',()=> {
      const ctx=campaignContext(win)
      const channel=ctx?.channels.find(([id])=>id!==ctx.current) || ctx?.channels[0]
      return channel?'查看'+channel[1]:'查看全部商品'
    }),
    previewGuide('previewView','切换预览方式','.cs-tabs','电脑、手机、原素材可直接切换。方案明细用于核对参数。', '切换到手机预览'),
    previewGuide('previewCopy','编辑投放文案','[data-copy]','按款修改当前推广方式下的标题和文案。请自行决定是否应用。','修改第1款文案'),
    previewGuide('previewConfigure','编辑当前推广方式','[data-configure-item]','按款进入对应编辑器。编辑完成后可返回组合预览。','配置第1款'),
    previewGuide('previewInfo','补充商品资讯','[data-cw=edit]','可在商品列表中切换商品，逐款填写后再应用。','编辑第1款商品资讯'),
    previewGuide('previewSchedule','预算与排期','[data-cw=schedule]','检查整组预算和日期。单品草稿金额与整组预算分开。','打开预算与排期'),
    previewGuide('previewCopyForm','核对当前文案','.cs-edit','修改标题或文案后，请手动应用或取消，再切换视图。'),
    previewGuide('previewScheduleForm','核对预算和日期','.cr-schedule','检查每日预算、起止日期和目标，再手动应用或取消。'),
    previewGuide('previewReview','核对方案','[data-cw=review]','核对商品和方案状态，确认和保存需你手动处理。'),
    previewGuide('previewBack','返回多商品配置','[data-cw=back]','返回配置可调整勾选的商品或推广方式。','返回多商品配置'),
    guide('planName','方案名称','多商品','如何识别这轮推广？','建议填写目标市场、商品组合和排期，方便重开方案时查找。',flow,'[data-config=name]'),
    guide('brief-scope','设计范围','设计需求','要为哪个平台和素材类型准备需求？','先核对当前的平台和类型。修改后，后面的设计参数会应用到所选范围。',workRoot,'[name=brief-platform]'),
    guide('description','设计描述','设计需求','希望画面呈现什么场景？','亲自填写使用场景、主体位置和卖点。例如“浅色背景，主体居中，展示面料纹理”。',workRoot,'[name=brief-description]'),
    guide('keep','保留元素','设计需求','哪些商品细节必须保留？','注明要保留的颜色、剪裁或纹样，以免设计与实物不符。',workRoot,'[name=brief-keep]'),
    guide('avoid','避开内容','设计需求','画面中有哪些内容不要出现？','填写不希望出现的道具、文字和未经验证的效果承诺。',workRoot,'[name=brief-avoid]'),
    brief('template','模板方向','想用哪种展示模板？','商品展示适合主视觉，细节特写适合突出材质和做工。'),
    brief('ratio','画面比例','画面要用什么比例？','方图可以选 1:1，竖屏可以选 9:16。原平台格式限制仍然有效。'),
    brief('language','内容语言','文案面向哪种语言的买家？','记录文案需求。当前预览不会调用翻译服务。'),
    brief('tone','背景色调','希望背景偏暖还是偏冷？','让主体与背景有足够对比。色调仅影响素材草稿。'),
    brief('layout','排版','内容靠左还是居中？','文字较多时可选靠左，强调单一主体时可选居中。'),
    brief('weight','文字粗细','标题要用多粗的字？','从 400 到 800 之间选整百数。数值越高，文字越粗。',{min:400,max:800,step:100,unit:''}),
    guide('assets','生成所选素材','人工确认','所选素材和要求一致吗？','检查素材适用平台与商品，再自行决定是否生成或查看演示成品。',workRoot,'[data-work=generate],[data-flow-generate]'),
    guide('saveDraft','保存草稿','人工确认','需要保留当前配置吗？','检查商品组合、预算和周期，再自行保存草稿。',flow,'[data-action=save-draft]'),
    guide('summary','复核方案','人工确认','平台和推广方式都确认了吗？','核对已选渠道及方式数量。生成、确认、加入监控均由你决定，助手不会自动点击。',workRoot,'.rollout-summary-heading,[data-action=review]')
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
    ...checks(flow,'方案复核',[
      ['single','单品方案','details.campaign-single summary','展开查看商品、市场和推广方式。'],
      ['restore','重开单品方案','[data-reopen-rollout]','重开会替换当前商品的推广选择。请核对现有草稿，再决定是否继续。'],
      ['multi','多品方案','[data-plan]','打开方案，核对商品组合、周期和每日预算。']
    ]),
    guide('backup','方案备份','方案复核','需要留存本地方案吗？','方案保存在当前浏览器。如需导出，请确认内容后自行操作。',flow,'[data-action=export-plans]')
  ]
  const sources = [
    guide('platform','平台资料','方式核对','推广方式适用于目标平台吗？','先核对平台名称、投放方式和支持范围。资料会更新，请以实际账号为准。',flow,'.source-grid .source-card:first-child'),
    guide('scope','适用范围','方式核对','确认资料日期和数据口径了吗？','核对资料适用范围。规划预算不会产生广告扣费。',flow,'.source-grid .source-card:last-child')
  ]
  const stores = [
    guide('accounts','账户状态','店铺核对','需要连接哪些商品或广告账户？','先核对平台支持范围。演示目录不代表已授权，助手不发起连接。',flow,'.store-grid .store-card:first-child'),
    guide('storeCatalog','店铺商品','店铺核对','要查看哪家店铺？','找到对应店铺并打开商品列表，核对商品、平台和上架记录。',flow,'[data-store-catalog]'),
    guide('owned','商品归属','店铺核对','商品是否归在正确的店铺？','根据商品数量和数据状态检查店铺归属，再决定是否查看具体商品。',flow,'.section-card .table-wrap')
  ]
  const studio={querySelector:selector=>doc.querySelector('#fc-content')?.shadowRoot?.querySelector(selector)}
  const backup = checks(doc,'数据与备份',[
    ['backup','备份工作台','#data [data-backup]','导出后请妥善保管本地数据。恢复备份前先保存当前版本。'],
    ['reports','业绩报表','#data [data-template=reports]','按模板核对商品、市场、平台、日期和币种。缺失的观测值保持留空。'],
    ['activity','执行记录','#data [name=planId]','仅在实际执行后关联相应方案、平台和活动编号。'],
    ['costs','成本记录','#data [data-template=costs]','比对成本模板、货币、数量和计价单位，再手动导入。']
  ])
  const creative = checks(doc,'素材创作',[
    ['tools','编辑方式','#ops-page [data-studio-tool]','按素材类型选择排版、文案与图片或分镜影片。'],
    ['prompt','修改要求','#ops-page [data-studio-form] [name=prompt]','写明使用场景、保留的商品细节和需要修订的内容。'],
    ['template','选择模板','#ops-page [data-studio-template]','对照商品和目标平台，确认模板、比例和文字位置。'],
    ['compare','版本比较','#ops-page #studio-result','对照原始版本，核实外观、文字和授权后再自行确认。'],
    ['back','返回投流配置','#ops-page [data-studio-back]','从已选素材的修改入口进入，可带入商品和版本。离开前核对草稿。']
  ])
  const videoChecks = [
    ['revise','修改分镜或视频','[data-vi-act=open]','查看原分镜和参考图，确认是否需要修改。'],
    ['instructions','视频制作要求','.vi-editor','核对商品参考图、时长和修改要求。请求生成前请核对服务配置与费用。'],
    ['version','成片版本','[data-vi-field=selected]','比较原片和各版本，核实内容与授权后再决定是否采纳。']
  ]
  const samples = checks(studio,'样品库',[
    ['sampleSearch','查找样品','#fc-search','这里提供演示样品。自有商品请返回投流配置核对，选择样品会切换当前商品。'],
    ['sample','选择样品','[data-sample]','核对样品 SKU 和平台后手动选择。']
  ])
  const returnToMap = checks(studio,'核对与返回',[
    ['save','保存草稿并返回','[data-tree-save]','核对商品和平台，再手动保存编辑并返回推广导图。'],
    ['return','返回推广导图','[data-tree-back]','返回导图检查所选方式。返回不会发布。']
  ])
  const materials = [...samples,...checks(studio,'素材编辑',[
    ['content','素材类型','.fc-steps [data-step][aria-current=step]','核对素材所属商品、平台和类型。'],
    ['prompt','图文要求','#v130-prompt','填写所需场景和布局，保留商品真实外观。'],
    ['art','图片与文案','[data-open-a],[data-w130=bigg]','放大图片，核对文案、细节和商品外观。'],
    ['storyboard','镜头时间线','[data-f31=select-shot]','按顺序查看每个镜头，核对时长、字幕和展示内容。'],
    ...videoChecks,
    ['review','当前素材','#heading','核对图片、文案及参考来源，生成和保存由你决定。']
  ]),...returnToMap]
  const promoNumber=(key,field,label,unit,hint)=>control('fc-promotion',studio,'[data-f140="'+field+'"]',
    key,label,'推广试算',label,hint,{min:0.01,step:0.01,max:unit==='%'?100:99999999,unit})
  const promotion = [...samples,...checks(studio,'推广设置',[
    ['current','推广方式','#heading','核对当前商品、平台和推广方式。这里只编辑本地方案，不会投放或扣费。'],
    ['audience','目标受众','[data-f140=audience],#pm-shared-audience','说明主要买家和使用场景，核对本轮推广目标。'],
    ['cost','单件成本','[data-f140=cost],#pm-shared-cost','按同一币种核对实际费用，示例数值只用于试算。'],
    ['creator','选择合作达人','.cp-picker,.cp-switch,.pm-creator','对比达人主页、粉丝和均播，选择一位达人和拍摄方向，再生成邀约。'],
    ['rights','合作授权','[data-f140=rights]','核对可用渠道、使用期限和素材归属，确认后再自行联系。'],
    ['position','账号定位','[data-f140=position]','明确面向谁、持续分享什么内容。'],
    ['schedule','内容排期','[data-f140="calendar.entries.0.date"]','逐条检查发布时间、制作要求和链接，实际发布后才勾选已发布。'],
    ['adName','广告活动','[data-f140=adName],#pm-ads-name','按商品和市场命名，另行核对真实的在售商品标识。'],
    ['dates','观察周期','[data-f140=start],#pm-ads-start','核对开始日和周期，排期变化后请重新检查素材授权。']
  ]),
    promoNumber('adDaily','daily','广告日预算','USD','结合天数核对总额。这里只会修改本地演示草稿。'),
    promoNumber('adBid','bid','默认竞价','USD','对照可承受的单次点击费用，设置起始竞价。'),
    promoNumber('adConversion','cvr','预估转化率','%','按百分数填写预估点击转化率。试算结果不代表实际成交。'),
    promoNumber('adRoi','roi','目标 ROI','','按倍数设置目标，结合成本和利润复核。'),
    ...checks(studio,'投放复核',[
      ['budget','日预算与出价','#pm-ads-daily','确认广告币种，核对日预算、出价或目标 ROI。'],
      ['targeting','定向方式','[data-f140=mode],#pm-ads-target','核对定向方式、关键词和排除项。同类商品只用于定向。'],
      ['media','广告素材','[data-c140=media]','仅选择已获授权且与商品一致的素材。'],
      ['objective','投放前核对','[data-f140=objective]','核实在售状态、库存、投放资格和本次要验证的目标。'],
      ['report','数据复盘','[data-f140="reports.kind"]','区分演示报表与实际数据，避免重复计算自然成交和归因订单。']
    ]),...returnToMap]
  const listing=[
    ['marketplace','销售平台','在哪个平台上架？','选择 Amazon 或 TikTok Shop，后续必填信息会随平台调整。','.fc-platform'],
    ['kind','商品来源','使用自有商品还是样品？','筛选商品来源，演示样品与自有商品的资料分开维护。','[data-listing-kind]'],
    ['search','查找商品','准备上架哪件商品？','按商品名称或 SKU 搜索，再点商品卡进入上架工作台。','#fc-search'],
    ['sample','选择商品','选择上架商品','点击商品卡打开上架资料。','[data-sample],[data-listing-owner]'],
    ['identity','当前商品','商品和 SKU 一致吗？','核对商品名、品牌和 SKU。需要切换时打开商品库。','[data-library]'],
    ...[
      [0,'商品信息','核对规格、价格和库存'],
      [2,'商品文案','检查标题和卖点是否有商品资料支撑'],
      [3,'商品图片','核对商品主图与规格'],
      [4,'详情图文','检查详情页图文'],
      [5,'视频分镜','逐项复核分镜内容'],
      [6,'视频成片','检查成片是否符合发布要求'],
      [7,'详情页预览','预览商品详情并核对平台']
    ].map(([stage,label,hint])=>
      ['listing'+stage,label,hint+'了吗？','点击高亮的步骤，'+hint+'。核对后再继续。','.fc-steps [data-step="'+stage+'"]'])
  ].map(([key,label,question,hint,selector])=>guide(key,label,'商品上架',question,hint,studio,selector))
  listing.push(
    ...checks(studio,'视频制作',videoChecks),
    ...checks(doc,'商品上架',[
      ['variant','上架规格','#listing-panel [name=scope-variant]','核对父商品和当前 SKU。历史商品的实际可售规格需要补充。'],
      ['platform','上架平台','#listing-panel [name=scope-platform]','检查当前商品的平台、站点和内容语言。'],
      ['site','销售站点','#listing-panel [name=scope-market]','检查站点是否与研究市场及上架资料一致。'],
      ...[['facts','商品资料','逐项核对规格、来源、价格和库存，缺少依据时保留待核实状态。'],
        ['copy','商品文案','检查标题、卖点和描述，避免无依据的承诺。'],
        ['images','商品图片','检查主图和各规格配图，确认图片使用权。'],
        ['details','详情图文','逐项检查图片和文字是否对应实际商品。'],
        ['video','商品视频','检查拍摄要求、分镜和成片，核对授权。'],
        ['promotion','推广资料','分别核对达人交付与账号排期。'],
        ['report','商品业绩','比对对应站点与期间的原始报表。'],
        ['receipt','发布记录','实际发布后再填写平台链接与时间。']
      ].map(([key,label,hint])=>['merchant-'+key,label,'#listing-panel .listing-tabs [data-tab='+key+']',hint]),
      ['draft','保存草稿','#listing-panel [data-listing=save]','检查资料后手动保存，版本确认由你决定。'],
      ['buyer','买家预览','#listing-panel [data-listing=preview]','核对预览内容、商品与目标平台。'],
      ['merchantPublish','演示上架','#listing-panel [data-fc-list-product]','核对店铺和平台，手动完成演示上架后配置投流。']
    ])
  )
  if (win.FCStoreListings) {
    catalog.unshift(guide('scope','当前店铺与平台','商品目录','要查看哪家店铺的上架商品？','在顶部选择店铺，可查看该店在各平台的上架商品。未上架样品请到选品研究查看。',flow,'h1'))
    catalog.push(guide('monitor','查看监控','商品详情','要查看这款商品的销量吗？','手动点击「查看监控」，核对当前店铺、平台和商品。',flow,'[data-fc-catalog-action=monitor]'))
    listing.push(guide('publish','上架后配置投流','商品上架','上架资料都核对好了吗？','确认店铺和平台后，手动完成演示上架，再配置投流。助手不会代为发布或投放。',studio,'[data-fc-list-product]'))
  }
  return Object.fromEntries([
    section('fc-listing','商品上架','flow',listing),
    section('fc-materials','商品素材','flow',materials), section('fc-promotion','商品推广','flow',promotion),
    section('creative','素材创作工作区','trial',creative), section('data','数据与备份','trial',backup),
    section('catalog','商品列表','flow',catalog), section('warehouse','仓储管理','trial',warehouse),
    section('work','投流配置','trial',campaign), section('creators','达人合作','trial',creators),
    section('plans','我的方案','flow',plans), section('sources','平台策略','flow',sources),
    section('service','客服反馈','trial',service), section('stores','店铺与账户','flow',stores),
    section('risks','风险与待处理','trial',risks)
  ])
}

Object.assign(globalThis.FlowGuide ??= {}, {moreSteps,campaignContext,campaignNavigate})
})()
