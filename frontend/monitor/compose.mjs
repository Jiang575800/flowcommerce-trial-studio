import {readFile} from 'node:fs/promises';

import {createMonitorData} from './monitor-data.mjs';

async function read(name) {
  if (name === 'monitor-data.mjs') return 'window.FlowMonitorData = (' + createMonitorData.toString() + ')(window);';
  if (name === 'monitor-peers.js') return readFile(new URL('../../studio/monitor-peers.js',import.meta.url),'utf8');
  const text = await readFile(new URL(name, import.meta.url), 'utf8');
  return name === 'public-snapshot.json' ? 'window.FlowPublicSnapshot=' + text + ';' : text;
}
const styles = ['diagnosis.css', 'production-charts.css', 'monitor-surface.css', 'peer-panel.css', 'listing-risks.css'];
const scripts = [
  'original-data.js', 'public-snapshot.json', 'monitor-data.mjs', 'monitor-peers.js', 'peer-panel.js',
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

// Standalone HTML carries an offline copy at the end of the document. A composed
// page must have just one presenter and one set of delegated event listeners.
const offlineStarts = [
  '/* Extracted read-only original catalog and preserved monitoring observations. */',
  'window.FlowPublicSnapshot=',
  '/* Separate display sources; never copy historical or embedded records into the live store. */',
  '/* Public retail product ranking. Inputs are already scoped product aggregates. */',
  '/* FlowCommerce monitoring charts. Renderers consume scoped records; no fixtures or fallback metrics. */',
  '/* Merchant-facing monitoring surface with isolated original, public and merchant sources. */',
];
function removeOfflineCopies(html) {
  return html.replace(/<script>([\s\S]*?)<\/script>/g,(tag,code)=>offlineStarts.some(prefix=>code.trimStart().startsWith(prefix))?'':tag);
}
async function monitorAssets({lazyRetail = false} = {}) {
  const css = (await Promise.all(styles.map(read))).join('\n');
  // Keep the source slot so the static demo can continue supplying its own loader.
  const bundle = (await Promise.all(scripts.map(name =>
    read(lazyRetail && name === 'public-snapshot.json' ? 'retail-loader.js' : name)
  ))).map((code,i)=>{
    if (/<\/script\b/i.test(code)) throw new Error('不安全的脚本结束标记 '+scripts[i]);
    return '<script data-monitor="'+scripts[i]+'">'+code+'\n</script>';
  }).join('\n');
  return {css,bundle};
}

// Static hosting can retain its existing font/media optimizations and snapshot.
export async function refreshComposedMonitor(html) {
  const first = '<script data-monitor="original-data.js">', last = '<script data-monitor="initialize.js">';
  const a=html.indexOf(first), b=html.indexOf(last,a);
  const style='<style id="fc-monitor-production">', c=html.indexOf(style);
  if(a<0 || b<a || c<0 || a!==html.lastIndexOf(first) || b!==html.lastIndexOf(last) || c!==html.lastIndexOf(style)) {
    throw new Error('无法确认监控组件边界');
  }
  const {css,bundle}=await monitorAssets();
  const close=html.indexOf('</script>',b);
  html=html.slice(0,a)+bundle+html.slice(close+9);
  return removeOfflineCopies(html.replace(/<style id="fc-monitor-production">[\s\S]*?<\/style>/,()=>style+css+'</style>'));
}
export async function composeMonitor(html, options) {
  html = removeOfflineCopies(html);
  const {css,bundle}=await monitorAssets(options);
  // Only the raw portable entry uses the legacy sample ledger. Leave the two
  // older integrated pages on the original, strictly matched inline path.
  const portable = '<script src="studio/portable-monitor-data.js"></script>';
  const empty = '<script>' + await read('empty-state.js') + '</script>';
  html = html.includes(portable) && html.indexOf(portable) === html.lastIndexOf(portable)
    ? html.replace(portable, () => empty)
    : replaceScript(html, 'window.MonitorDemo=', empty);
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
