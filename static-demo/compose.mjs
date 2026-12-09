import {readFile} from 'node:fs/promises';
import {composeStudio} from '../frontend/monitor/compose-studio.mjs';

function withoutScript(html, marker) {
  const at = html.indexOf(marker);
  const start = html.lastIndexOf('<script', at);
  const end = html.indexOf('</script>', at);
  if (at < 0 || at !== html.lastIndexOf(marker) || start < 0 || end < 0) {
    throw Error('未找到唯一的监控资源 ' + marker);
  }
  return html.slice(0, start) + html.slice(end + '</script>'.length);
}

export async function composeStaticDemo() {
  const source = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const fontStart = source.indexOf("@font-face{font-family:'Trial Sans'");
  const fontEnd = source.indexOf('}', fontStart);
  if (fontStart < 0 || fontEnd < 0) throw Error('未找到内嵌演示字体');
  let shell = source.slice(0, fontStart) + source.slice(fontEnd + 1);
  for (const marker of ['root.FlowOriginalData=', 'window.FlowPublicSnapshot=', 'window.FlowMonitorData = (() => {',
    'window.FlowMonitorSurface = (() => {', 'window.FlowPublicProductChart = Object.freeze({render})']) {
    shell = withoutScript(shell, marker);
  }
  let html = await composeStudio(shell);
  for (const name of ['original-data.js', 'public-snapshot.json', 'monitor-data.mjs', 'initialize.js']) {
    html = withoutScript(html, '<script data-monitor="' + name + '">');
  }
  return html
    .replace('</head>', '<script>window.FCStaticDemo=true</script></head>')
    .replace('function usesSelectionRecommendations(){return !!window.NativeBackend}',
      'function usesSelectionRecommendations(){return !!(window.NativeBackend||window.FCStaticDemo)}')
    .replace("window.NativeBackend&&['research','cost'].includes(next)",
      "(window.NativeBackend||window.FCStaticDemo)&&['research','cost'].includes(next)")
    .replace('if(!prod()._shared)return originalSelection();',
      'if(!prod()._shared||(window.FCStaticDemo&&prod()._demo))return originalSelection();')
    .replace("if(I.route!=='monitor'||window.FlowMonitorData.source()!=='live')return;",
      "if(I.route!=='monitor'||window.FlowMonitorData?.source()!=='live')return;")
    .replace("if(running||I.route!=='research')return;running=true;try{",
      "if(running||I.route!=='research'||window.FCStaticDemo)return;running=true;try{")
    .replace('</body>', '<script type="module" src="/static-demo/app.mjs"></script></body>');
}
