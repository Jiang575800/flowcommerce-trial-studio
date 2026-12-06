// Preserve the current route and product. The dashboard is available from navigation.
(() => {
  const state = window.MonitorV3.state;
  const end = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Shanghai'}).format(new Date());
  Object.assign(state, {
    source:'live', metric:'units', end,
    start:new Date(Date.parse(end + 'T00:00:00Z') - 29 * 86400000).toISOString().slice(0, 10),
    period:30
  });
  window.FlowMonitorData.init();
  document.body.classList.toggle('fc-monitor-route', Integration.route === 'monitor');
  window.FlowMonitorSurface.refresh();
})();
