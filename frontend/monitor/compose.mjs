import {readFile} from 'node:fs/promises';
import {connectListingRoute} from './listing-route.mjs';

import {createMonitorData} from './monitor-data.mjs';

async function read(name) {
  if (name === 'monitor-data.mjs') return 'window.FlowMonitorData = (' + createMonitorData.toString() + ')(window);';
  const text = await readFile(new URL(name, import.meta.url), 'utf8');
  return name === 'public-snapshot.json' ? 'window.FlowPublicSnapshot=' + text + ';' : text;
}
const styles = ['diagnosis.css', 'production-charts.css', 'monitor-surface.css'];
const scripts = [
  'original-data.js', 'public-snapshot.json', 'monitor-data.mjs', 'public-product-chart.js',
  'production-charts.js', 'monitor-surface.js', 'monitor-connect.js', 'initialize.js',
];

// Keep both independently maintained selection engines and their adapters verbatim.
// Abort on a changed shell rather than replacing an unknown section of the page.
function replaceScript(html, marker, replacement) {
  const at = html.indexOf(marker);
  const start = html.lastIndexOf('<script>', at);
  const end = html.indexOf('</script>', at);
  if (at < 0 || at !== html.lastIndexOf(marker) || start < 0 || end < 0 ||
      html.slice(start + 8, at).trim()) {
    throw new Error('无法唯一定位旧监控脚本 ' + marker);
  }
  return html.slice(0, start) + replacement + html.slice(end + 9);
}

export async function composeMonitor(html) {
  html = connectListingRoute(html);
  const css = (await Promise.all(styles.map(read))).join('\n');
  const bundle = (await Promise.all(scripts.map(read))).map((code, i) => {
    if (/<\/script\b/i.test(code)) throw new Error('不安全的脚本结束标记 ' + scripts[i]);
    return '<script data-monitor="' + scripts[i] + '">' + code + '\n</script>';
  }).join('\n');
  html = replaceScript(html, 'window.MonitorDemo=', '<script>' + await read('empty-state.js') + '</script>');
  html = replaceScript(html, '/* Monitoring binding only:', bundle);
  // The shared engines still need MonitorV3's state and math, but the ops panel
  // now owns all controls. Do not mount the old simulated chart or its listeners.
  const start = html.indexOf('window.MonitorV3=(()=>{');
  const end = html.indexOf('</script>', start);
  const legacy = html.slice(start, end);
  const view = legacy.indexOf(' function html(){');
  const api = legacy.indexOf(' return {html,install,rows,sum,metric,demo,state,refresh};');
  if (start < 0 || end < 0 || view < 0 || api < view || !html.includes('</head>')) {
    throw new Error('旧监控视图结构已变化');
  }
  const bridge = legacy.slice(0, view) +
    " function html(){return ''}\n function install(){}\n function refresh(){}\n" + legacy.slice(api);
  return (html.slice(0, start) + bridge + html.slice(end))
    .replace('</head>', () => '<style id="fc-monitor-production">' + css + '</style></head>');
}
