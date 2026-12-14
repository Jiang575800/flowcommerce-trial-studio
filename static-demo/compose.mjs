import {readFile} from 'node:fs/promises';
import {createWarehouseBook} from './warehouse-book.mjs';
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

// The warehouse page reads and writes the selected book. Other Operations consumers use their own store.
export function connectWarehouseBook(html) {
  if (html.includes('id="fc-warehouse-book"')) return html;
  const patches = [
    ['<script>window.FCStaticDemo=true</script>', '<script>window.FCStaticDemo=true</script><script id="fc-warehouse-book">window.FCWarehouseBook=(' + createWarehouseBook.toString() + ')(window)</script>'],
    ['const O=Operations,I=Integration,E=ProductUI.esc,','const O=window.FCWarehouseBook.forUI(Operations),I=Integration,E=ProductUI.esc,'],
    ["lastContext=I.route+'|'+(I.current()?.id||'');","lastContext=I.route+'|'+(I.current()?.id||'')+(I.route==='warehouse'?'|'+window.FCWarehouseBook.mode():'');"],
    ["document.addEventListener('operations-updated',()=>{});","document.addEventListener('warehouse-book-change',()=>{Object.assign(ui,{search:'',warehouse:'',store:'',category:'',variant:'',filter:'all'});mount()});document.addEventListener('operations-updated',()=>{});"]
  ];
  for (const [original,replacement] of patches) {
    if (!html.includes(original) || html.indexOf(original)!==html.lastIndexOf(original)) throw Error('仓储入口已更改');
    html=html.replace(original,()=>replacement);
  }
  return html;
}

// Enable the same candidate ranking and quote calculator on either static host.
export function connectStaticProductPages(html) {
  return connectWarehouseBook(html
    .replace('</head>', '<script>window.FCStaticDemo=true</script></head>')
    .replace('function usesSelectionRecommendations(){return !!window.NativeBackend}',
      'function usesSelectionRecommendations(){return !!(window.NativeBackend||window.FCStaticDemo)}')
    .replace('选择市场和平台，初筛后按权重查看候选商品。', '查看样品的选品依据，按当前权重比较候选商品。')
    .replace('compact-pick-list">${I.catalog().map(p=>', 'compact-pick-list">${I.catalog().filter(p=>ids.includes(p.id)||!window.FCStaticHold?.(p.id)).map(p=>')
    .replace("case 'to-cost':if(!O.activeBatch()?.productIds.length)throw Error('selectProducts');",
      "case 'to-cost':if(!O.activeBatch()?.productIds.length)throw Error('selectProducts');if(I.route==='research'&&O.activeBatch().productIds.some(id=>window.FCStaticHold?.(id))){I.notify('试销清单中有当前市场暂缓的商品，请先在管理清单中取消勾选。');break;}I.select(CompactUI.activeProduct(),I.bridge.a.current().market);")
    .replace("await save('sourcing',b.id,pid);U.mount();",
      "await save('sourcing',b.id,pid);if(I.route==='cost'&&I.engine==='trial'&&I.select(pid,I.bridge.a.current().market)){I.bridge.a.open(1);I.refreshStudioContext();}U.mount();")
    // 速算直接接在商品标题后。保留共用风险提示，不生成旧单品表单和批次录价面板。
    .replace('[selection,supply,overview,kols,service,monitor]',
      '[selection,()=>headline(sellingProduct().name+" · "+pageNames[1],""),overview,kols,service,monitor]')
    .replace('const views={research,cost,work:', "const views={research,cost:()=>'',work:")
    .replace("if(I.route==='cost'&&O.activeBatch()?.productIds.length){if(!wrap){",
      "if(!window.FCStaticDemo&&I.route==='cost'&&O.activeBatch()?.productIds.length){if(!wrap){")
    .replace("window.NativeBackend&&['research','cost'].includes(next)",
      "(window.NativeBackend||window.FCStaticDemo)&&['research','cost'].includes(next)")
    .replace('if(!prod()._shared)return originalSelection();',
      'if(!prod()._shared||(window.FCStaticDemo&&prod()._demo))return originalSelection();')
    .replace("if(running||I.route!=='research')return;running=true;try{",
      "if(running||I.route!=='research'||window.FCStaticDemo)return;running=true;try{")
    .replace('</body>', '<script type="module" src="/static-demo/app.mjs"></script></body>'));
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
  return connectStaticProductPages(html)
    .replaceAll('money(p.price,2)', "(p.price == null ? '售价待填写' : money(p.price,2))")
    .replaceAll("p.price===null&&p.backendOrigin?.kind==='catalog'&&p.backendOrigin.productId&&p.backendOrigin.datasetVersion",
      "p.price===null&&(p.backendOrigin?.kind==='catalog'&&p.backendOrigin.productId&&p.backendOrigin.datasetVersion||window.FCproducts.some(sample=>sample.id===p.id&&sample.original))")
    .replace('price=+(p.price*(promotion>1?.92:1)).toFixed(2);', 'price=p.price==null?null:+(p.price*(promotion>1?.92:1)).toFixed(2);')
    .replace('storeRevenue:+(orders*price).toFixed(2),attributedRevenue:+(adOrders*price).toFixed(2)',
      'storeRevenue:price===null?null:+(orders*price).toFixed(2),attributedRevenue:price===null?null:+(adOrders*price).toFixed(2)')
    .replace("totals?money(totals.orders*p.price):'—'", "totals&&p.price!=null?money(totals.orders*p.price):'—'")
    .replace("totals?(totals.attributedOrders*p.price/totals.cost).toFixed(2):'—'",
      "totals&&p.price!=null?(totals.attributedOrders*p.price/totals.cost).toFixed(2):'—'")
    .replace('${(x.attributedOrders*p.price/x.cost).toFixed(2)}x',
      "${p.price==null?'—':(x.attributedOrders*p.price/x.cost).toFixed(2)+'x'}")
    .replace('(x.orders*p.price).toFixed(2),(x.attributedOrders*p.price).toFixed(2),(x.attributedOrders*p.price/x.cost).toFixed(2)',
      "...(p.price==null?['','','']:[(x.orders*p.price).toFixed(2),(x.attributedOrders*p.price).toFixed(2),(x.attributedOrders*p.price/x.cost).toFixed(2)])")
    .replace('price:A.number(j.retail),retailCurrency:scope.currency',
      'price:O.product(scope.productId)?.demo&&O.product(scope.productId).price==null?null:A.number(j.retail),retailCurrency:scope.currency')
    .replace("if(I.route!=='monitor'||window.FlowMonitorData.source()!=='live')return;",
      "if(I.route!=='monitor'||window.FlowMonitorData?.source()!=='live')return;");
}
