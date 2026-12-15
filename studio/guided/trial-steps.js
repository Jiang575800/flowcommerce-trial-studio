;(() => {
'use strict'
// The standalone trial engine replaces its entire shadow tree on each edit.
// Resolve controls on demand. Only native controls can modify application state.
const factors = ['市场需求', '竞争机会', '盈利空间', '供应可行性', '内容潜力']
const presets = {
  '40,15,20,15,10': 'demand', '20,15,40,15,10': 'profit',
  '20,10,20,40,10': 'supply', '20,10,20,10,40': 'content',
}
const options = rows => rows.map(([value, label]) => ({ value, label }))

function isStudioSample(product) {
  return product?.demo === true && product.source === 'flow' &&
    window.FCproducts?.some(sample => sample.id === product.flowId)
}

function selectGuideSample(app) {
  const catalog = app.catalog()
  const product = catalog.find(p => p.id === 'trial:shirt') ?? catalog.find(isStudioSample)
  return Boolean(product && app.select(product.id, 'US'))
}

function trialSteps(frame) {
  const win = window
  const app = win.Integration
  const trial = app.bridge.a
  const root = app.roots['trial-host']
  const state = () => trial.state()
  const project = () => trial.summary().project
  const products = trial.products()
  const demo = id => products.find(p => p.id === id)
  const retainedSample = () => {
    const product = app.current()
    return isStudioSample(product) && product.trialId === state().id
  }
  const find = selector => root.querySelector(selector)
  const all = selector => [...root.querySelectorAll(selector)]
  const button = (selector, field, value) => all(selector).find(b => b.dataset[field] === String(value))
  let stale = false
  win.addEventListener('storage', e => {
    if (!e.key || e.key === 'integration.v1.trial-store-v1') stale = true
  })

  function reveal(target) {
    if (!target) return null
    // The cost panel can be inside a light-DOM disclosure outside the shadow tree.
    for (let node = target; node; node = node.parentElement || node.getRootNode().host) {
      if (node.tagName === 'DETAILS' && !node.open) node.open = true
    }
    return target
  }
  function protect(flow, key) {
    if (stale || win.Integration !== app) throw Error('工作台数据有更新，请刷新后继续。')
    const retainedQuantity = flow === 'cost' && key === 'qty' && retainedSample()
    if (!(win.FlowBasicFrontend || win.FCStaticDemo) || app.route !== flow || app.engine !== 'trial' ||
        trial.viewPage() !== (flow === 'cost' ? 1 : 0) || trial.current().locked ||
        (!demo(state().id) && !retainedQuantity && !((win.FCStaticDemo || win.NativeBackend) && flow==='research'))) {
      throw Error('请先打开演示商品对应的试销页面。')
    }
    if (flow === 'cost') {
      const current = project()
      const hasCustomQuote = retainedQuantity ? trial.originalQuotes().length > 0 : ![0, 1].includes(current.offer)
      if (current.confirmed || hasCustomQuote) {
        throw Error('已确认选品或使用自有报价，请在原表单手动核对。')
      }
      if (key === 'qty' && (current.results?.length || current.searchNote?.includes('正在查询'))) {
        throw Error('改量会清除货源查询结果，请在原表单手动处理。')
      }
      const unsavedNumber = retainedQuantity
        ? numeric.some(step => {
            const input = find('#' + step.key)
            return input && input.value !== input.defaultValue
          })
        : numeric.some(step => find('#' + step.key)?.valueAsNumber !== step.read())
      if (all('#quote input').some(el => el.value !== el.defaultValue) || unsavedNumber) {
        throw Error('成本表单有未保存的输入，请先确认或取消编辑。')
      }
    } else if (all('#budgetFilter input, [data-weight-form] input').some(el => el.value !== el.defaultValue)) {
      throw Error('请先完成原页面的预算或权重编辑。')
    }
  }
  function checkNumber(step, raw) {
    const value = typeof raw === 'string' && raw.trim() ? Number(raw) : raw
    if (!Number.isFinite(value) || value < step.min || value > (step.max ?? Number.MAX_SAFE_INTEGER) ||
        !Number.isSafeInteger(Math.round(value / step.step)) ||
        Math.abs(value / step.step - Math.round(value / step.step)) > 1e-7) {
      throw Error('请检查' + step.label + '的范围和小数位。')
    }
    return value
  }
  function fill(input, value) {
    if (!input || input.disabled || input.readOnly) throw Error('原表单暂不可填，请先核对当前选项。')
    const previous = input.value
    input.value = String(value)
    if (!input.validity.valid) {
      input.value = previous
      throw Error('输入未通过原表单校验。')
    }
  }
  function editable(flow, step, apply) {
    const target = step.locate
    const visible = step.visible
    step.visible = () => (!visible || visible()) && !!target(step.read())
    step.locate = value => {
      const control = target(value ?? step.read())
      const row = control?.closest('[data-rw-field]')
      if (row && !row.classList.contains('rw-field-active')) {
        const choice = all('[data-rw-choose]').find(b => b.dataset.rwChoose === row.dataset.rwField)
        choice?.click()
        return reveal(target(value ?? step.read()))
      }
      return reveal(control)
    }
    step.canWrite = () => {try{protect(flow,step.key);return true}catch{return false}}
    step.write = async raw => {
      const value = step.options ? step.options.find(o => String(o.value) === String(raw))?.value : checkNumber(step, raw)
      if (value === undefined) throw Error('当前筛选条件下没有此选项。')
      if (step.read() === value) return
      protect(flow, step.key)
      const control = step.locate(value)
      if (!control || control.disabled || control.closest('[hidden]')) throw Error('原页面未显示对应控件。')
      if (apply) apply(value, control)
      else control.click()
      // Allow the original selection, scoring and compact layout hooks to finish.
      await Promise.resolve()
      if (step.read() !== value) throw Error(step.label + '未生效，请在原表单核对。')
    }
    return step
  }

  const filter = (key, label, question, hint, choices) => editable('research', {
    key, label, group: '筛选条件', question, hint, options: options(choices),
    read: () => state()[key] || 'all',
    locate: value => button('[data-filter="' + key + '"]', 'value', value === 'all' ? '' : value),
  })
  const autoPickHint = '同时输入市场和平台，助手将选用排名最靠前的可选商品，进入「货源与成本」。可随时换商品。'
  const market = filter('market', '销售市场', '准备在哪个市场试销？', win.FCStaticDemo || win.NativeBackend ? autoPickHint : '市场会影响商品评分、零售价币种和汇率。',
    [['US', '美国'], ['GB', '英国'], ['SG', '新加坡']])
  const platform = filter('platform', '销售平台', '准备在哪个平台试销？', '平台有各自的默认权重和成本记录。',
    [['Amazon', 'Amazon'], ['TikTok', 'TikTok Shop']])
  const category = filter('category', '销售品类', '想优先看哪类商品？', '选全部品类可以跨类比较，已有关键词筛选会保留。',
    [['all', '全部品类'], ...[...new Set(products.map(p => p.category))].map(c => [c, c])])
  const budget = editable('research', {
    key: 'budget', label: '投入预算', group: '筛选条件', unit: '元', min: 0, step: 0.01,
    question: '首批准备投入多少元？', hint: '选预设金额或点击「自定义」填入金额并应用，填 0 表示不限。这里只筛选样例起订成本。',
    read: () => Number(state().budget || 0),
    locate: value => button('[data-filter="budget"]', 'value', Number(value) === 0 ? '' : value) ||
      find('#filterNumber') || find('[data-edit-budget]'),
  }, (value, control) => {
    if (control.dataset.filter === 'budget') return control.click()
    if (!find('#filterNumber')) control.click()
    fill(find('#filterNumber'), value)
    find('#budgetFilter').requestSubmit()
  })

  const scheme = editable('research', {
    key: 'scheme', label: '评分方案', group: '评分权重',
    question: '想优先比较商品的哪项表现？', hint: '选择方案会同时更新五个评分权重。也可保留当前设置，逐项调整。',
    options: options([['platform', '平台推荐'], ['demand', '需求优先'], ['profit', '利润优先'], ['supply', '供货优先'], ['content', '内容优先']]),
    read: () => state().weightMode === 'custom' ? presets[state().weights.join(',')] || 'custom' : 'platform',
    locate: value => button('.quick-line [data-weight-scheme]', 'weightScheme', value) || find('.quick-line .chip-track'),
  })
  function weight(index) {
    if (state().weightMode === 'custom') return state().weights[index]
    const selected = find('[data-weight-value^="' + index + ':"][aria-pressed="true"]')
    return selected ? Number(selected.dataset.weightValue.split(':')[1]) : 0
  }
  const weights = factors.map((label, index) => {
    const editor = '[data-weight-edit="' + index + '"]'
    const input = '#weight-' + index
    return editable('research', {
      key: 'weight' + index, label: label + '权重', group: '评分权重', unit: '%', min: 0, max: 100, step: 0.01,
      question: label + '在总评分中占多少？', hint: '点百分比，或点「自定义」填写后应用。其余权重会按比例调整，合计保持 100%。',
      visible: () => !!find(editor) && (state().weightMode !== 'custom' || state().customFactors.length > 1),
      read: () => weight(index),
      locate: value => button('[data-weight-value]', 'weightValue', index + ':' + value) || find(input) || find(editor),
    }, (value, control) => {
      if (control.dataset.weightValue) return control.click()
      if (!find(input)) control.click()
      fill(find(input), value)
      find('[data-weight-form="' + index + '"]').requestSubmit()
    })
  })
  const candidates = () => all('.productGrid .product:not([hidden]) [data-prod]').filter(b => demo(b.dataset.prod))
  const candidate = editable('research', {
    key: 'product', label: '候选商品', group: '核对商品',
    question: '要查看哪款商品的选品依据？', hint: '点商品卡片的「查看选品依据」。这里只切换详情，不确认采购或搜索货源。',
    visible: () => candidates().length > 0,
    get options() { return candidates().map(b => ({ value: b.dataset.prod, label: demo(b.dataset.prod).name })) },
    read: () => state().id,
    locate: value => candidates().find(b => b.dataset.prod === value) || candidates()[0],
  })
  const review = {
    key: 'reviews', label: '买家反馈', group: '核对商品', manual: true,
    question: '买家反馈中有哪些问题需要向工厂核实？', hint: '查看差评原文与建议，确认尺寸、材质或做工风险。此处不发起货源查询。',
    visible: () => !!find('.grid.spaced .panel .item details'),
    read: () => all('.grid.spaced .panel .item details blockquote').length + ' 条反馈',
    locate: () => reveal(find('.grid.spaced .panel .item details summary')),
  }

  const quotes = () => trial.originalQuotes().slice(0, 2)
  const selectedQuote = () => quotes()[project().offer]
  const numeric = [
    ['qty', '首批数量', '采购方案', '首批计划采购多少件？', '先核对起订量，达到下一档时采购单价会自动调整。', '件'],
    ['retail', '零售价', '售价与汇率', '每件计划卖多少钱？', '按目标市场币种填写单件标价。'],
    ['fx', '换算汇率', '售价与汇率', '每单位外币折合多少元人民币？', '用本次试算汇率换算销售收入，原始数值为样例。'],
    ['freight', '头程与履约', '单件成本', '每件运输与履约共花多少元？', '合计头程和履约费用，按件分摊。', '元/件'],
    ['pack', '包装费', '单件成本', '单件包装成本是多少？', '计入纸箱、包装袋、标签和防护材料等费用。', '元/件'],
    ['customs', '预估税费', '单件成本', '预计每件需要承担多少税费？', '填写已核实的税费估算，按每件分摊。', '元/件'],
    ['rebate', '预估退税', '单件成本', '预计每件可退税多少元？', '退税会降低备货成本，尚未确认时可先保留 0。', '元/件'],
    ['fee', '平台费率', '销售支出', '平台费用占售价的百分之几？', '填 15 表示按售价扣除 15%。', '%'],
    ['loss', '售后损失', '销售支出', '每件为售后预留多少元？', '按单件平均计算退款、补发等预期损失。', '元/件'],
    ['fixed', '首批固定支出', '销售支出', '这一批还有多少固定支出？', '填整批总额，原表单会按采购件数分摊。', '元'],
  ].map(([key, label, group, question, hint, unit]) => editable('cost', {
    key, label, group, question, step: key === 'qty' ? 1 : 0.01,
    visible: () => key === 'qty' || !retainedSample(),
    get hint() {
      if (key === 'qty' && retainedSample()) return '填写计划采购量。供应商报价和费用请在原表单核实。'
      const supplier = selectedQuote()
      if (key !== 'qty' || !supplier) return hint
      return '当前' + supplier.name + '，' + supplier.moq + ' 件起每件 ¥' + supplier.low + '，满 ' + supplier.bulk + ' 件每件 ¥' + supplier.high + '。'
    },
    get tier() { return key === 'qty' ? selectedQuote()?.bulk : undefined },
    get unit() {
      const currency = { US: 'USD', GB: 'GBP', SG: 'SGD' }[state().market]
      return unit ?? (key === 'retail' ? currency : '元/' + currency)
    },
    get min() { return key === 'qty' ? selectedQuote()?.moq || 1 : ['retail', 'fx'].includes(key) ? 0.01 : 0 },
    ...(key === 'fee' ? { max: 100 } : {}),
    read: () => project()[key] == null || project()[key] === '' ? null : Number(project()[key]),
    locate: () => find('#' + key),
  }, (value, input) => {
    fill(input, value)
    input.dispatchEvent(new win.Event('change', { bubbles: true }))
  }))
  const supplier = editable('cost', {
    key: 'offer', label: '样例供应商', group: '采购方案',
    visible: () => !retainedSample() && quotes().length > 0,
    question: '使用哪家样例供应商的阶梯价？', hint: '切换后查看单价和首批资金变化。这里只试算，不会询价或下单。',
    get options() {
      return quotes().map((q, value) => ({
        value, label: q.name + ' · ' + q.moq + ' 件起 ¥' + q.low + '，满 ' + q.bulk + ' 件 ¥' + q.high,
      }))
    },
    read: () => project().offer,
    locate: value => button('[data-offer]', 'offer', value),
  }, (value, control) => {
    if (project().qty < quotes()[value].moq) throw Error('数量不足，请先将采购量调到该供应商的起订量。')
    control.click()
  })
  const result = {
    key: 'estimate', label: '核对测算结果', group: '测算复核', manual: true,
    question: '备货资金和每件可用营销金额是否符合预期？', get hint() {
      if (trial.summary().cost.capital == null) return '当前没有适用报价，请先核对高亮的采购量。' + (selectedQuote()?'这家供应商 '+selectedQuote().moq+' 件起订。':'请在原表单核实报价。')
      return '核对采购单价和首批资金，若每件可用营销金额为负，建议回看售价和费用。'
    },
    read: () => {
      const { capital, margin } = trial.summary().cost
      return capital == null ? '暂无适用报价' : '备货 ¥' + capital.toFixed(2) + ' · 单件可用 ¥' + margin.toFixed(2)
    },
    locate: () => reveal((trial.summary().cost.capital == null ? null : find('#qty')?.closest('.panel')?.querySelector('.metrics')) || find('#qty')),
  }
  const quote = {
    key: 'quote', label: '手工核价', group: '测算复核', manual: true,
    question: '有需要自行录入的供应商报价吗？', hint: '没有可直接跳过。有报价时请自行核实供应商、来源网址、起订量与单价，助手不会保存报价。',
    read: () => project().quotes.length + ' 条自有报价',
    locate: () => reveal(find('#vendor')),
  }
  const manual = (key, label, group, selector, hint) => ({
    key, label, group, manual:true, question:label, hint,
    visible:() => { const el=find(selector); return !!el && !el.closest('[hidden]') },
    read:() => find(selector)?.value ?? '人工核对',
    locate:() => reveal(find(selector))
  })
  const facts = [
    {...manual('outline','市场与平台','选品研究','#sharedFacts',(win.NativeBackend ? autoPickHint : '填写市场和平台，查看本机样品目录。')+'当前商品资料如有修改请先保存。'),
      question:'准备在哪个市场试销？',read:()=>market.options.find(o=>o.value===state().market)?.label+' · '+state().platform,
      locate:()=>find('[data-category-action="back"]') || find('#sharedFacts')},
    manual('basis','补充商品依据','商品资料','#sharedEn','按实际规格补充英文品名、尺寸、材质和已核实依据。历史资料不作为当前商品承诺。'),
    manual('saveBasis','保存商品依据','商品资料','#sharedFacts button.primary','核对并由你本人保存资料，再查看货源与成本。'),
  ]
  const history = [
    manual('results','加权推荐','选品研究','[data-destination-screening], [data-recommendation-content] [role]','按当前权重回读美国 Amazon 的历史来源和候选。其他站点单独标注数据缺口。'),
    {...manual('keyword','关键词研究','选品研究','[data-live-keyword-form] [name="keyword"]','检查采购数量和关键词。点击原页面查询按钮才会请求外部服务。'),
      locate:()=>find('[data-rw-view="sources"][aria-pressed="false"]') || find('[data-live-keyword-form] [name="keyword"]')}
  ]
  const staticResearch = [
    market, platform, category, budget, scheme, ...weights,
    manual('search','搜索候选商品','选品研究','[data-static-query]','输入商品名、类目或 SKU。'),
    manual('evidence','查看选品依据','选品研究','[data-static-search]:not([hidden]) [data-static-view]','选择商品后查看买家反馈、来源和评分。'),
    manual('confirm','核对选品并查看报价','选品研究','[data-static-evidence]:not([hidden]) [data-static-confirm]','核对依据后，可自行确认所选商品。')
  ]
  const quick = selector => find('[data-quick-cost] ' + selector)
  const numberField = (key,label,unit) => {
    const field = () => quick('[data-cost-value="' + key + '"]')
    return {
      key,label,unit,group:'成本速算',question:label,hint:'调整试算值，查看成本变化。',
      canWrite:()=>!win.FCStoreListings || !!app.current()?.demo,
      get min(){return Number(field()?.min || 0)},
      get max(){return Number(field()?.max || 99999999)},
      get step(){return Number(field()?.step || 1)},
      visible:() => !!field() && !field().disabled,
      read:() => field()?.value === '' ? null : Number(field()?.value),
      locate:() => reveal(field()),
      async write(value){
        if(!this.canWrite())throw Error('自有商品的成本请在原页面手动核对。')
        if (stale || app.route !== 'cost' || trial.current().locked || !field()) throw Error('成本速算已更新，请重新选择。')
        value = checkNumber(this,value)
        const input = field()
        fill(input,value)
        input.dispatchEvent(new win.Event('input',{bubbles:true,composed:true}))
        if (this.read() !== value) throw Error('请在原表单核对试算值。')
      }
    }
  }
  const quickNumbers = numeric.map(prev => {
    const step = numberField(prev.key,prev.label)
    Object.defineProperty(step,'unit',{get:() => {
      if(prev.key==='qty' || prev.key==='freight'){
        const caption=quick('[data-cost-label="'+prev.key+'"]')?.textContent || ''
        return caption.match(/[（(](.*)[）)]/)?.[1] || (prev.key==='qty'?'件':'元/件')
      }
      return prev.unit
    }})
    return step
  })
  const quickCost = [
    manual('quotes','比较供应商报价','选择货源','[data-quick-cost] [data-cost-quotes]','对照规格、计价单位和起订量，选择适合的报价。'),
    ...quickNumbers,
    manual('estimate','查看试算结果','测算复核','[data-quick-cost] [data-cost-hero]',win.FCStoreListings?'核对每件推广余量和首批备货资金。':'查看单件可用金额与首批备货资金。')
  ]
  if(win.FCHub?.costCompetitors)quickCost.push(manual('competitors','竞品分析','货源比价','[data-cost-competitors]','按平台查看竞品详情，勾选要在上架时参考的商品。'))
  if(win.FCStoreListings)quickCost.push(manual('listing','前往商品上架','测算复核','[data-quick-cost] [data-cost-next]','核价后，手动点击「下一步 · 商品上架」。核对上架资料并完成演示上架，再配置投流。'))
  return {
    research: [...facts, ...(win.FCStaticDemo ? staticResearch : [market, platform, category, budget, scheme, ...weights, candidate, review, ...history])],
    cost: win.FCStaticDemo ? quickCost : [numeric[0], supplier, ...numeric.slice(1), result, ...(win.FCStoreListings ? [] : [quote])],
  }
}

Object.assign(globalThis.FlowGuide ??= {}, {trialSteps, selectGuideSample})
})()
