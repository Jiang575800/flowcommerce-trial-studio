;(() => {
'use strict'
const historical = source => source === 'original' || source === 'public'
const day = 86400000

// Resolve controls on every call. FlowCommerce replaces the whole panel on refresh.
function monitor(frame) {
  function app() {
    const win = window
    if (!win?.Integration || !win.FlowMonitorData || !win.FlowMonitorSurface) {
      throw new Error('监控页面尚未加载完成。')
    }
    return win
  }

  function historyData() {
    if (window.FCStoreListings) throw new Error('请在监控概览手动选择店铺、平台和商品。助手不会切换店铺数据或模拟示例。')
    const data = app().FlowMonitorData
    if (!historical(data.source())) {
      throw new Error('助手仅支持历史数据。请在原页面切回原页面数据或公开零售数据。')
    }
    return data
  }

  function panel() {
    if (window?.Integration?.route !== 'monitor') return null
    return document?.querySelector('.fc-monitor[data-fc-active-source]') ?? null
  }

  function element(_flow, key, value) {
    const root = panel()
    if (!root || !historical(root.dataset.fcActiveSource)) return null
    if (key === 'source') {
      const select = root.querySelector('select[data-fc-source]')
      return select?.closest('.unified-select')?.querySelector('.unified-select-trigger') ?? select
    }
    const attr = key === 'period' ? 'data-analytics-period' : key === 'metric' ? 'data-fc-metric' : null
    if (!attr) return null
    const buttons = root.querySelectorAll(`button[${attr}]`)
    if (value == null) return buttons[0]?.closest('[role="group"]') ?? null
    return Array.from(buttons).find(button => button.getAttribute(attr) === String(value)) ?? null
  }

  function read() {
    const data = historyData()
    const { start, end } = data.state()
    const report = data.report()
    const { units = null, orders = null, revenue = null } = report?.summary ?? {}
    const conclusion = data.analyze()?.conclusion ?? '当前筛选条件下暂无可分析的数据。'
    const currencies = report?.currencies ?? []
    return {
      source: data.source(),
      period: 1 + Math.round((Date.parse(end) - Date.parse(start)) / day),
      metric: app().FlowMonitorSurface.ui.metric,
      start, end, units, orders, revenue,
      currency: report?.metadata?.selectedCurrency ?? (currencies.length === 1 ? currencies[0] : null),
      daily: (report?.daily ?? []).map(row => ({ ...row })),
      conclusion
    }
  }

  function open() {
    // The store dashboard loads its scripts on first navigation.
    if (window.FCStoreListings && window.Integration) {
      if (window.Integration.route!=='monitor') window.Integration.show('monitor',window.Navigation?.engineFor('monitor'))
      return null
    }
    const { Integration, Navigation, FlowMonitorData: data, FlowMonitorSurface: surface } = app()
    if (Integration.route !== 'monitor') Integration.show('monitor', Navigation?.engineFor('monitor'))
    if (panel()?.dataset.fcActiveSource !== data.source()) surface.refresh()
    if (panel()?.dataset.fcActiveSource !== data.source()) throw new Error('未能进入监控概览，请检查原页面。')
    return historical(data.source()) ? read() : null
  }

  async function write(flow, key, value) {
    const win = app()
    const data = historyData()
    const source = data.source()
    const root = panel()
    if (root?.dataset.fcActiveSource !== source) throw new Error('监控页面已切换，请重新打开操作流程。')
    if (key === 'source' && historical(value)) {
      const select = root.querySelector('select[data-fc-source]')
      if (!select || select.disabled) throw new Error('数据来源控件不可用。')
      if (value !== source) {
        select.value = value
        if (select.value !== value) throw new Error('当前页面不支持该数据来源。')
        select.dispatchEvent(new win.Event('change', { bubbles: true }))
      }
    } else if (key === 'period' && [7, 30, '7', '30'].includes(value)) {
      value = Number(value)
      const range = data.meta().period
      // If a custom end date is too early, move it just enough to fit the entire period.
      const span = (value - 1) * day
      const endTime = Math.max(Date.parse(data.state().end), Date.parse(range.start) + span)
      if (endTime > Date.parse(range.end)) throw new Error('该数据源没有足够的历史天数。')
      const date = stamp => new Date(stamp).toISOString().slice(0, 10)
      await data.setView({ period: value, start: date(endTime - span), end: date(endTime) })
      if (panel() !== root || data.source() !== source) throw new Error('监控页面已切换，已停止操作。')
      win.FlowMonitorSurface.refresh()
    } else if (key === 'metric' && ['units', 'revenue'].includes(value)) {
      const button = element(flow, key, value)
      if (!button || button.disabled) throw new Error('当前页面不支持该趋势指标。')
      button.click()
    } else {
      throw new Error('该监控参数不在助手可操作范围内。')
    }

    const result = read()
    const rendered = key === 'source'
      ? panel()?.querySelector('select[data-fc-source]')?.value === value
      : element(flow, key, value)?.getAttribute('aria-pressed') === 'true'
    if (!rendered || panel()?.dataset.fcActiveSource !== result.source || result[key] !== value) {
      throw new Error('监控条件未生效，请检查原页面。')
    }
    return result
  }

  return { open, read, write, element }
}

Object.assign(globalThis.FlowGuide ??= {}, {monitor})
})()
