;(() => {
'use strict'
const {monitor}=globalThis.FlowGuide

const fmt = n => Number.isFinite(n) ? n.toLocaleString('zh-CN', {maximumFractionDigits: 2}) : '—'
const historyOnly = source => source === 'original' || source === 'public'
const option = (value, label) => ({ value, label })

// The historical dashboard remounts on every edit. Keep selectors, never cached elements.
function monitorSteps(frame) {
  const legacy = monitor(frame)
  const win = () => window
  const doc = () => document
  function root() {
    const w = win()
    if (w?.Integration?.route !== 'monitor') return null
    const source = w.FlowMonitorData?.source()
    if (!historyOnly(source)) return null
    const panel = doc().querySelector('.fc-monitor[data-fc-active-source]')
    return panel?.dataset.fcActiveSource === source ? panel : null
  }
  function data() {
    if (!root()) throw Error('请在监控概览中选择原页面数据或公开零售数据，助手不会操作真实店铺。')
    return win().FlowMonitorData
  }
  const find = selector => root()?.querySelector(selector) ?? null
  const all = selector => Array.from(root()?.querySelectorAll(selector) ?? [])
  const isPublic = () => root()?.dataset.fcActiveSource === 'public'
  const dialog = () => doc().querySelector('#fc-data-dialog[open]')
  function guard() {
    const source = data().source()
    if (dialog()) throw Error('请先关闭工作台的详情窗口，再调整监控条件。')
    const current = data().state()
    if (all('.fc-date-range input[data-analytics]').some(input => input.value !== current[input.dataset.analytics])) {
      throw Error('请先在工作台确认正在编辑的起止日期。')
    }
    return source
  }
  function locateControl(selector) {
    const node = find(selector)
    if (!node) return null
    for (let el = node.parentElement; el; el = el.parentElement) {
      if (el.tagName === 'DETAILS') el.open = true
    }
    return node.closest('.unified-select')?.querySelector('.unified-select-trigger') ?? node
  }

  function selectorStep(key, label, question, hint) {
    const selector = 'select[data-analytics="' + key + '"]'
    function choices() {
      const input = find(selector)
      if (!input) return []
      if (key === 'product' && isPublic()) {
        // Limit guide choices; the source selector continues to offer every invoice SKU.
        const ids = new Set(['all', input.value, ...Array.from(input.options).slice(1,6).map(o=>o.value)])
        const names = new Map(data().catalog().filter(p => ids.has(p.id)).map(p => [p.id, p.name]))
        return [...ids].filter(id => names.has(id)).map(id => option(id, names.get(id)))
      }
      return Array.from(input.options).filter(o => o.value && !o.disabled).map(o => option(o.value, o.textContent.trim()))
    }
    return {
      key, label, group: '筛选范围', question,
      get hint() { return key === 'product' && isPublic()
        ? '可看全部历史交易或指定 SKU。工作台的历史交易商品列表可选择其他商品。' : hint },
      get options() { return choices() },
      visible: () => !!find(selector) && find(selector).options.length > 1,
      locate: () => locateControl(selector),
      read: () => find(selector)?.value ?? '',
      async write(value) {
        const source = guard()
        const input = find(selector)
        if (!input || input.disabled || !value || !Array.from(input.options).some(o => o.value === value && !o.disabled)) {
          throw Error('请从当前筛选项中选择。')
        }
        if (input.value === value) return
        input.value = value
        input.dispatchEvent(new (win().Event)('change', { bubbles: true }))
        // The native handler awaits selectProduct/setView before remounting.
        await Promise.resolve()
        if (data().source() !== source || data().state()[key] !== value || find(selector)?.value !== value) {
          throw Error('筛选条件已变化，请重新检查工作台。')
        }
      }
    }
  }

  function segment(key, attr, group, label, question, hint) {
    const selector = 'button[' + attr + ']'
    const readValue = el => {
      const raw = el.getAttribute(attr)
      if (key === 'period') return Number(raw)
      return key === 'activityType' && !raw ? 'all' : raw
    }
    const read = () => {
      if (!root()) return ''
      if (key === 'period') {
        const { start, end } = data().state()
        return Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1
      }
      const active = find(selector + '[aria-pressed="true"]')
      return active ? readValue(active) : ''
    }
    return {
      key, label, group, question, hint, read,
      get options() {
        return all(selector).filter(b => !b.disabled).map(b => option(readValue(b),
          readValue(b) === 'cancelledValue' ? '冲销金额' : b.textContent.trim()))
      },
      visible: () => !!find(selector),
      locate: value => all(selector).find(b => String(readValue(b)) === String(value)) ??
        find(selector)?.closest('[role="group"]') ?? find(selector),
      async write(value) {
        const source = guard()
        if (key === 'period' && ['7','30','90'].includes(value)) value = Number(value)
        const button = all(selector).find(b => !b.disabled && readValue(b) === value)
        if (!button) throw Error('当前数据源不支持这个选项。')
        if (key === 'period' && (value === 7 || value === 30)) {
          await legacy.write('monitor', key, value)
        } else {
          if (key === 'period') {
            const { end } = data().state()
            const first = data().meta().period.start
            if (Date.parse(end) - Date.parse(first) < (value - 1) * 86400000) {
              throw Error('截止日期太早，无法展示完整周期。请先在工作台调整结束日期。')
            }
          }
          button.click()
          await Promise.resolve()
        }
        if (data().source() !== source || read() !== value) throw Error('未能应用选项，请核对工作台当前状态。')
      }
    }
  }

  function guide(key, group, label, question, selector, read, hint, detail) {
    return {
      key, group, label, question, manual: true,
      visible: () => !!find(selector),
      read: () => find(selector) ? read() : '',
      get hint() { return typeof hint === 'function' ? (find(selector) ? hint() : '') : hint },
      locate: () => (root() && detail && dialog()?.querySelector(detail)) || locateControl(selector)
    }
  }

  function diagnosisHint() {
    const result = data().analyze()
    const units = result?.anomalies?.find(a => a.metric === 'units')
    if (!units) return '点击「查看分析」。需要连续 14 天的数据才能比较两周。若数据不足，返回统计周期选 30 天，再查看分析。'
    return '点击「查看分析」，对比最近 7 天和前 7 天。销量从 ' + fmt(units.baseline) + ' 件变为 ' +
      fmt(units.current) + ' 件。再看订单和销售额是否同向变化，核对完关闭窗口。'
  }

  function nextAction() {
    const d = data().analyze()
    if (!d?.anomalies?.length) return '先把统计周期调至 30 天，确认所选商品有两周完整数据，再比较销量和订单。'
    const recommended = d.recommendations?.map(r => r.text).filter(Boolean).join('') || ''
    const visits = d.anomalies.find(a => a.metric === 'visits')
    if (visits?.status === 'drop') return recommended + '访问量也在下降，可切回访问量趋势核对起始日期。'
    if (isPublic()) return recommended + '在历史交易商品列表选定一款，再检查同一期间的冲销金额。'
    return recommended || '查看分析中的销量、订单和销售额，逐项核对变化。'
  }

  const liveReview = (key,label,selector,hint) => {
    const target=()=>win().Integration?.route==='monitor' && doc().querySelector('.fc-monitor[data-fc-active-source="live"] '+selector)
    return {key,label,group:'经营监控',question:label,hint,manual:true,
      visible:()=>!!target(),read:()=>'',locate:target}
  }
  return [
    liveReview('liveTrend','核对销售趋势','.fc-trend-card','选择时段，查看销量与流量的变化。'),
    liveReview('liveRisk','核对风险','.fc-risk-card','查看店铺通知、商品下架和关键词变更记录。'),
    liveReview('liveDiagnosis','查看诊断','.fc-diagnosis','核对当前商品和日期后，可自行运行分析。'),
    {
      key:'source', label:'数据来源', group:'筛选范围', question:'查看哪组交易数据？',
      hint:'原页面数据包含商品规格、库存与竞品记录。公开零售数据可查看历史交易和冲销。',
      get options(){return Array.from(find('select[data-fc-source]')?.options || [])
        .filter(o=>historyOnly(o.value) && !o.disabled).map(o=>option(o.value,o.textContent.trim()))},
      visible:()=>!!find('select[data-fc-source]:not(:disabled)'),
      read: () => data().source(), locate: () => locateControl('select[data-fc-source]'),
      async write(value) {
        guard()
        if (!historyOnly(value)) throw Error('助手仅支持历史数据。')
        await legacy.write('monitor', 'source', value)
      }
    },
    selectorStep('product', '监控商品', '想查看哪款商品？', '选择商品后，按同一范围核对销量、库存和规格。'),
    selectorStep('platform', '销售平台', '要限定销售平台吗？', '选择全部平台查看汇总，或限定平台后核对销量和竞品活动。'),
    selectorStep('currency', '交易币种', '按哪个币种查看销售额？', '选择同一种货币后再比较金额。不同币种不会自动换算。'),
    segment('period', 'data-analytics-period', '筛选范围', '统计周期', '想看多长时间？', '按当前截止日期向前统计。选 30 天可比较最后两周，选 7 天适合逐日复盘。'),
    guide('dates', '筛选范围', '起止日期', '需要对齐某次活动的日期吗？', '.fc-date-range',
      () => data().state().start + ' 至 ' + data().state().end,
      '可以保留当前范围，或在工作台的日历中手动选择起止日期。向后移动整段区间时先改结束日期，向前移动时先改开始日期。'),
    segment('metric', 'data-fc-metric', '读懂变化', '趋势指标', '先看哪个指标的波动？', '切换指标后，悬停或用键盘聚焦折线上的圆点，即可查看当天的数值。'),
    guide('analysis', '读懂变化', '变化分析', '这次变化主要发生在哪里？', '[data-fc-analysis]',
      () => data().analyze()?.conclusion || '暂无诊断结果', diagnosisHint, '.fc-diagnostic-body'),
    guide('transactions', '核查证据', '交易构成', '销售额扣除冲销后还剩多少？', '.fc-transaction-card',
      () => '净开票额 ' + fmt(data().report()?.summary?.netRevenue) + ' GBP',
      '用销售额减去冲销金额，核对净开票额。冲销记录可能来自取消交易，不能直接当作已结算退款。'),
    segment('peerMetric', 'data-fc-peer-metric', '核查证据', '同类竞品', '先比价格、近月购买档位还是评论？', '只比较所选商品的同类竞品。近月购买档位是来源披露的下限。'),
    guide('peerDetail', '核查证据', '商品来源', '要核对当前竞品的规格吗？', '.fc-peer-name a',
      () => find('.fc-peer-name a')?.textContent?.trim(),
      '点击竞品名称可在新标签页查看商品原始链接。快照采样日期标在图表上方。'),
    segment('variantMetric', 'data-fc-variant-metric', '核查证据', '颜色与尺码', '要看哪些规格卖得好，还是哪些规格有库存？', '先在热力图里找到销量高的颜色和尺码，再切到库存看同一格。横杠表示缺少数据。'),
    guide('risks', '核查证据', '风险记录', '商品信息是否发生过变动？', '.fc-risk-card [data-fc-risks]',
      () => find('.fc-risk-ring strong')?.textContent.trim() + ' 条待核查',
      '点击「查看记录」，先核对通知时间，再比对变更前后的关键词。时间重合只是一条线索，核对后关闭详情。', '.fc-record-card'),
    segment('activityType', 'data-fc-activity-type', '核查证据', '竞品活动', '要核查哪类竞品活动？', '选择优惠券、折扣或达人活动，查看时间条是否覆盖销量波动日期。没有记录时可切回全部。'),
    guide('evidence', '核查证据', '活动证据', '活动日期、原价和活动价是否吻合？', 'button[data-mon="evidence"]',
      () => all('button[data-mon="evidence"]').length + ' 条活动',
      '点击时间轴左侧的竞品名称，查看活动起止时间、门槛与活动价。对照趋势图核查，避免仅凭同期发生就判定原因。看完关闭窗口。', '.fc-activity-detail-meta'),
    guide('recommendation', '复盘建议', '下一步建议', '根据本次证据，下一步先查什么？', '.fc-diagnosis',
      () => data().analyze()?.conclusion || '暂无诊断结果', nextAction)
  ]
}

Object.assign(globalThis.FlowGuide ??= {}, {monitorSteps})
})()
