/* Recompose the warehouse views around the same balances, documents and native transaction forms. */
(() => {
  'use strict';
  if (window.FCWarehouseWorkspace) return;
  const sheet = document.createElement('link');
  sheet.rel = 'stylesheet';
  sheet.href = new URL('warehouse-workspace.css', document.currentScript.src).href;
  document.head.append(sheet);
  const supplierRecordsUrl = new URL('../static-demo/supplier-quotes.json', sheet.href);
  let stockReferences;

  async function loadStockReferences() {
    if (!stockReferences) {
      stockReferences = fetch(supplierRecordsUrl).then(response => {
        if (!response.ok) throw Error('Supplier availability could not be loaded');
        return response.json();
      }).catch(error => { stockReferences = null; throw error; });
    }
    return stockReferences;
  }


  const L = (zh, en) => window.OperationsUI.L(zh, en);
  const isEnglish = () => window.UII18n?.locale === 'en';
  const trialLocations = {
    'WH-SZ':['深圳备货仓','Shenzhen stocking warehouse'],
    'WH-LA':['洛杉矶履约仓','Los Angeles fulfillment warehouse'],
    'WH-CHI':['芝加哥地区仓','Chicago area warehouse'],
    'WH-NJ':['新泽西仓','New Jersey warehouse'],
    'WH-MAN':['曼彻斯特仓','Manchester warehouse'],
    'WH-BHX':['伯明翰仓','Birmingham warehouse'],
    'WH-SIN':['淡滨尼仓','Tampines warehouse']
  };
  const trialSuppliers = {
    'PO-1001':['汇森家居供货中心','Huisen Home Supply Center'],
    'PO-1002':['青禾生活用品','Qinghe Household Goods'],
    'PO-1003':['远帆包装用品','Yuanfan Packaging Supplies']
  };
  const trialSpecs = {
    '胡桃木':'Walnut', '原木':'Natural wood', '磨砂':'Frosted', '黑色':'Black',
    '米白':'Off-white', '牛皮色':'Kraft brown', '雾蓝':'Mist blue', '透明':'Clear',
    '四件套':'Set of four', '标准款':'Standard'
  };
  const trialReasons = {
    '期初盘点':'Opening stock count', '包装复核':'Packaging review', '外观检验':'Visual inspection',
    receipt:'Purchase receipt', 'inspection:saleable':'Inspection passed',
    'inspection:damaged':'Damaged on inspection', reserve:'Stock reserved', shipment:'Shipped',
    'transfer-out':'Transfer dispatched', 'transfer-in':'Transfer received', return:'Return received'
  };
  function trialName(entries, record, value, generated) {
    const translation = entries[record?.id];
    return isEnglish() && generated && translation && translation[0] === value ? translation[1] : value;
  }
  function warehouseName(model, id) {
    const warehouse = model.locations.get(id);
    return trialName(trialLocations, warehouse, warehouse?.name, model.s.warehouseBook?.id === 'trial');
  }
  function variantSpecs(variant, fields) {
    const localize = isEnglish() && variant.sourceType === 'simulation';
    return fields.map(field => {
      const value = variant[field];
      return localize && Object.hasOwn(trialSpecs, value) ? trialSpecs[value] : value;
    }).filter(Boolean);
  }
  function archiveName(product) {
    return isEnglish() ? window.DemoEntities?.products[product.id]?.[1] || product.name : product.name;
  }
  function localizeOptions(root, model) {
    if (!isEnglish()) return;
    for (const select of root.querySelectorAll('select[name]')) {
      for (const option of select.options) {
        if (['warehouse','warehouseId','from','to'].includes(select.name)) {
          const name = warehouseName(model, option.value);
          if (name) option.textContent = name;
        } else if (['variant','variantId'].includes(select.name)) {
          const variant = model.variants.get(option.value);
          if (variant?.sourceType === 'simulation' && !variant.unspecified)
            option.textContent = [variant.sku, variantSpecs(variant,['size','color']).join(' / ')].filter(Boolean).join(' · ');
        }
      }
    }
  }
  const number = n => n == null ? '—' : new Intl.NumberFormat(window.UII18n?.locale || 'zh-Hans').format(n);
  const node = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  };
  const paths = {
    warehouse:'M3 10 12 4l9 6v10H3V10ZM7 20V11h10v9M7 14h10m-10 3h10',
    box:'m3 7 9-4 9 4v10l-9 4-9-4V7Zm0 0 9 4 9-4m-9 4v10',
    documents:'M7 3h9l3 3v15H7zM16 3v4h4M10 11h6m-6 4h6',
    ledger:'M5 5h14M5 12h14M5 19h14M8 3v4m7 3v4m-5 3v4',
    variants:'M3 4h7v7H3zM14 4h7v7h-7zM3 15h7v6H3zM14 15h7v6h-7z',
    purchase:'M12 3v11m-4-4 4 4 4-4M4 14v6h16v-6',
    outbound:'M12 15V4m-4 4 4-4 4 4M4 14v6h16v-6',
    transfer:'M3 8h16l-4-4M21 16H5l4 4', return:'M4 9h12a5 5 0 0 1 0 10h-4M9 4 4 9l5 5',
    clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-5v5l4 2',
    alert:'m12 4 9 16H3L12 4Zm0 5v5m0 3h.01', edit:'m5 16 10-10 3 3L8 19l-5 1 2-4Zm8-8 3 3',
    plus:'M12 4v16M4 12h16', close:'M5 5l14 14M5 19 19 5',
    search:'M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0Zm-1 5 5 5',
    trend:'M3 19h18M6 16v-5m6 5V4m6 12V8', approve:'m5 12 4 4L19 6',
    barcode:'M3 5v14M6 5v14m4-14v14m4-14v14m3-14v14m4-14v14'
  };
  function icon(key) {
    const el = document.createElementNS('http://www.w3.org/2000/svg','svg');
    el.setAttribute('viewBox','0 0 24 24'); el.setAttribute('aria-hidden','true');
    const path = document.createElementNS(el.namespaceURI,'path'); path.setAttribute('d',paths[key] || paths.box);
    el.append(path); return el;
  }
  function action(label, glyph, handler, cls = '') {
    const b = node('button','wh-button '+cls);
    b.type = 'button';
    if (glyph) b.append(icon(glyph));
    b.append(node('span','',label));
    if (handler) b.addEventListener('click',handler);
    return b;
  }
  function nativeButton(label, op, key, val, cls) {
    const b = action(label,null,null,cls);
    b.dataset.op = op; b.dataset[key] = val;
    // Let the native table apply its search/store/warehouse filters only.
    // The displayed status must use the same outstanding-order deductions as the rows.
    if(op==='inventory-filter')b.addEventListener('click',event=>{
      event.stopPropagation();
      window.OperationsUI.mount();
    });
    return b;
  }
  function title(text, glyph) {
    const h = node('h3','wh-section-title');
    if (glyph) h.append(icon(glyph));
    h.append(node('span','',text));
    return h;
  }
  const segments = [
    ['available','可售','Available'],['reserved','待發佔用','Committed'],['inspection','待檢','Inspection'],
    ['frozen','凍結','Frozen'],['damaged','破損','Damaged']
  ];
  const types = [
    ['purchase','purchases','採購入庫','Purchases'],['outbound','outbounds','訂單出庫','Outbound'],
    ['transfer','transfers','倉間調撥','Transfers'],['return','returns','退貨驗收','Returns']
  ];
  const tabs = {
    stock:['庫存','Stock','box'],documents:['單據','Documents','documents'],
    ledger:['流水','Ledger','ledger'],variants:['變體與倉庫','SKUs & warehouses','variants']
  };
  let docType = 'purchase', horizon = 7, activeFilter = 'all', pendingForm = '';
  const pagerKeys = new Map();
  let returnFocus = null, locateKey = null;
  const pieces = (p,v) => JSON.stringify([p,v]);
  const stockKey = (book,productId,variantId,warehouseId) => JSON.stringify([book,productId,pieces(variantId,warehouseId)]);
  // Adjustable previews. Keeping them outside the operations book prevents a
  // what-if calculation from changing orders, sales, or warehouse policy.
  const scenarios = new Map();
  const preview = {window:7,warning:14,urgent:7,air:5,sea:20};
  const dayMs = 86400000;
  const today = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date());
  const offsetDay = (date,offset) => new Date(Date.parse(date)+offset*dayMs).toISOString().slice(0,10);

  function sellable(balance, orders, vid, wid) {
    let pending=0, unallocated=0;
    for(const order of orders) {
      if(order.warehouseId!==wid || ['draft','cancelled','shipped'].includes(order.status))continue;
      for(const line of order.lines) {
        if(line.variantId!==vid)continue;
        const left=Math.max(0,line.qty-line.shipped);
        pending+=left;
        unallocated+=Math.max(0,left-line.reserved);
      }
    }
    // The native ledger already removes reserved, inspection, frozen and damaged units.
    // Charge only the rest of open orders. Excess demand is a backlog, not physical stock.
    const held=Math.min(balance.available,unallocated);
    return {...balance,pending,unallocated,allocated:balance.reserved,
      reserved:balance.reserved+held, available:balance.available-held, backlog:unallocated-held};
  }

  function recentSales(s, variant, wid, days, end) {
    const start=offsetDay(end,-days), trial=s.warehouseBook?.id==='trial';
    const sales=s.sales.filter(r=>r.variantId===variant.id && r.productId===variant.productId &&
      (r.warehouseId===wid || (!r.warehouseId && s.warehouses.length===1)) &&
      (trial || (!r.demo && r.mode!=='demo' && r.mode!=='trial' && r.sourceType!=='simulation')) &&
      r.date>=start && r.date<end);
    if(new Set(sales.map(r=>r.date)).size===days) {
      return {source:'sales',units:sales.reduce((sum,row)=>sum+row.units,0)};
    }
    // 试销示例只补足指定仓和规格的七天窗口，不写入销售或出库记录。
    if(trial && variant.sourceType==='simulation' && s.warehouseBook.openingDate<=start) {
      const weekly=wid==='WH-LA' && variant.id==='W-FC-02-03' ? 21 : s.warehouseBook.weeklySales?.[wid]?.[variant.id];
      if(days===7 && Number.isSafeInteger(weekly) && weekly>=0)return {source:'example',units:weekly};
      // 其余试销规格按订单创建日期统计，同一笔发货不再另计销量。
      let units=0;
      for(const doc of s.outbounds) {
        if(doc.warehouseId!==wid || ['cancelled','draft'].includes(doc.status) || !doc.createdAt)continue;
        const sold=new Date(Date.parse(doc.createdAt)+8*3600000).toISOString().slice(0,10);
        if(sold>=start && sold<end) for(const line of doc.lines)if(line.variantId===variant.id)units+=line.qty;
      }
      return {source:'trial',units};
    }
    return {source:'missing',units:null};
  }

  function incomingStock(s,vid,wid,end) {
    const arrivals=[];
    function add(eta,line) {
      const days=(Date.parse(eta)-Date.parse(end))/dayMs, qty=line.qty-line.received;
      if(line.variantId===vid && days>=0 && qty>0)arrivals.push({days,qty});
    }
    for(const order of s.purchases)if(order.warehouseId===wid && !['closed','draft','cancelled','received'].includes(order.status))
      for(const line of order.lines)add(order.eta,line);
    for(const t of s.transfers)if(t.to===wid && ['transit','partial'].includes(t.status))add(t.eta,t);
    return arrivals.sort((a,b)=>a.days-b.days);
  }

  function scheduleFor({productionDays=0,air,sea,warning,urgent}) {
    const known=Number.isInteger(productionDays) && productionDays>=0 && productionDays<=365;
    return {
      airDays:known ? productionDays+air : null,
      seaDays:known ? productionDays+sea : null,
      warningAt:known ? productionDays+warning : warning,
      urgentAt:known ? productionDays+urgent : urgent
    };
  }

  function recommend(b,params,arrivals) {
    const {units,window:days,target,moq}=params;
    const schedule=scheduleFor(params);
    const {airDays,seaDays,warningAt,urgentAt}=schedule;
    const rate=units==null ? null : units/days;
    const cover=!b.known ? null : b.available===0 ? 0 : rate>0 ? b.available*days/units : null;
    const alert=cover==null ? '' : cover===0 ? 'out' : cover<=urgentAt ? 'urgent' : cover<=warningAt ? 'warning' : '';
    const base={rate,cover,alert,...schedule};
    if(!b.known || !rate || target==null || seaDays==null)return base;
    const stock=b.available-b.backlog;
    // Measure the peak uncovered demand *before* each receipt. A late shipment
    // cannot cover an earlier interruption. Receipts on sea day reduce the target only.
    function gapUntil(horizon) {
      let received=0, gap=0;
      for(const entry of arrivals) {
        if(entry.days>horizon)break;
        gap=Math.max(gap,Math.ceil(units*entry.days/days)-stock-received);
        received+=entry.qty;
      }
      const net=Math.ceil(units*horizon/days)-stock-received;
      return {gap:Math.max(gap,net),net,received};
    }
    // 只有新下单的货需要制作，原有采购单、调拨单沿用各自的预计到货日。
    const {gap,net,received}=gapUntil(seaDays);
    const need=alert ? Math.max(gap,net+target,0) : 0;
    const total=need>0 ? Math.max(moq||1,need) : 0;
    const airUnits=Math.min(total,gap);
    return {...base,received,total,airUnits,seaUnits:total-airUnits,earlyGap:gapUntil(airDays).gap};
  }

  function scenario(m,v,w,b,{includePreview=true}={}) {
    const key=pieces(v.id,w.id), policy=m.policies.get(key);
    const id=stockKey(m.s.warehouseBook?.id||'own',v.productId,v.id,w.id);
    const configured=policy?.productionDays;
    const hasCycle=configured!=null && configured!=='';
    const simulated=!hasCycle && m.s.warehouseBook?.id==='trial' && v.sourceType==='simulation';
    const productionDays=hasCycle ? Number(configured) : simulated ? (v.id==='W-FC-02-03' ? 3 : 0) : null;
    const target=policy?.target??null;
    let saved=includePreview ? scenarios.get(id) : null;
    // 保存新的补货设置后，清掉基于旧设置的临时试算。
    if(saved && (saved.productionDays!==productionDays || saved.target!==target)){
      scenarios.delete(id);
      saved=null;
    }
    // 运输商提供的是在途天数。制作周期只由 scheduleFor 叠加，不改动已经发出的单据。
    const route=m.s.warehouseBook?.id==='trial' && v.sourceType==='simulation' && w.type==='overseas'
      ? window.FCStaticCosts?.transit?.(costReference(m,v,w)) : null;
    const transit=Number.isInteger(route?.air) && Number.isInteger(route.sea) &&
      route.air>0 && route.air<route.sea && route.sea<=365 ? route : null;
    const params={...preview,air:transit?.air??preview.air,sea:transit?.sea??preview.sea,
      productionDays,target,...saved?.values,moq:policy?.moq};
    if(params.source!=='manual')Object.assign(params,recentSales(m.s,v,w.id,params.window,m.today));
    const arrivals=b.arrivals;
    return {params,id,arrivals,productionDays,target,simulated,transit,plan:recommend(b,params,arrivals)};
  }

  function model(s) {
    const op = window.Operations, live = s.variants.filter(v=>!v.demo && v.mode!=='demo');
    const zeros = () => Object.fromEntries(segments.map(([key])=>[key,0]));
    const totals = zeros(), balances = new Map(), warehouses = new Map();
    const latest = new Map(), policies = new Map(), date=today();
    for (const l of s.ledger) latest.set(pieces(l.variantId,l.warehouseId),l);
    for (const p of s.policies) policies.set(pieces(p.variantId,p.warehouseId),p);
    let known = 0, unknown = 0;
    for (const w of s.warehouses) {
      const rollup = {known:0,unknown:0,units:0}; warehouses.set(w.id,rollup);
      for (const v of live) {
        const b = sellable(op.balance(s,v.id,w.id),s.outbounds,v.id,w.id);
        b.arrivals=incomingStock(s,v.id,w.id,date);
        balances.set(pieces(v.id,w.id),b);
        if (!b.known) { unknown++; rollup.unknown++; continue; }
        known++; rollup.known++; rollup.units += b.onHand;
        for (const [key] of segments) totals[key] += b[key];
      }
    }
    return {s, today:date, totals, balances, warehouses, known, unknown, latest, policies,
      variants:new Map(s.variants.map(v=>[v.id,v])),locations:new Map(s.warehouses.map(w=>[w.id,w]))};
  }
  function costRows(productId) {
    const account=window.FCWarehouseBook;
    if(!productId || !window.Operations || (window.FCStaticDemo && !account?.snapshot))return [];
    const s=account ? account.snapshot() : window.Operations.data();
    const variants=s.variants.filter(v=>v.productId===productId);
    if(!variants.length)return [];
    const book=account?.mode() || 'own', m=model({...s,variants}), rows=[];
    for(const v of variants)for(const w of s.warehouses) {
      const balance=m.balances.get(pieces(v.id,w.id));
      if(!balance)continue;
      // 仓储页的临时试算仅供本页预览，成本只使用账本和已保存的补货设置。
      const {arrivals,params,plan}=scenario(m,v,w,balance,{includePreview:false});
      rows.push({book,productId,variantId:v.id,sku:v.sku,spec:variantSpecs(v,['color','size']).join(' · '),
        warehouseId:w.id,warehouseName:warehouseName(m,w.id),type:w.type,balance,arrivals,params,plan});
    }
    return rows;
  }
  function locate({book,productId,variantId,warehouseId}={}) {
    const account=window.FCWarehouseBook, app=window.Integration;
    if(!app || !account || !['trial','own'].includes(book) || !productId || !variantId || !warehouseId)return false;
    // 沿用切换账套时的筛选重置，避免上次选中的仓库、SKU 或搜索词挡住目标行。
    if(account.mode()!==book)account.select(book);
    else document.dispatchEvent(new CustomEvent('warehouse-book-change'));
    activeFilter='all';
    archiveProduct='';
    pagerKeys.delete('stock:all');
    locateKey=stockKey(book,productId,variantId,warehouseId);
    app.show('warehouse','flow');
    if(app.route!=='warehouse'){locateKey=null;return false;}
    document.querySelector('#ops-page [data-op="warehouse-tab"][data-tab="stock"][aria-pressed="false"]')?.click();
    returnFocus=null;
    return true;
  }

  function costReference(m,v,w) {
    return {book:m.s.warehouseBook?.id||'own',productId:v.productId,variantId:v.id,warehouseId:w.id,type:w.type};
  }
  function costButton(m,v,w,dialog,missing=false) {
    const label=missing ? L('去成本頁填寫','Enter costs') : L('核算成本','Check cost');
    const button=action(label,null,()=>{
      if(dialog?.open)dialog.close();
      window.FCStaticCosts.open(costReference(m,v,w));
    },'wh-cost-open');
    button.setAttribute('aria-label',[label,v.sku,warehouseName(m,w.id)].join(' · '));
    return button;
  }
  const yuan = new Intl.NumberFormat('zh-CN',{style:'currency',currency:'CNY'});
  function showPressure(m,v,w,b,dialog,anchor) {
    if(!window.FCStaticCosts || !['overseas','platform'].includes(w.type))return;
    dialog.querySelector('.wh-pressure')?.remove();
    const costs=b.known ? window.FCStaticCosts.pressure(costReference(m,v,w),b) : null;
    const fields=[
      [L('庫存佔用資金','Capital tied up'),costs?.capital],
      [L('明日倉租','Storage tomorrow'),costs?.perDay],
      [L('未來 30 天倉租','Storage over 30 days'),costs?.monthlyRent]
    ];
    const missing=fields.some(([,value])=>!Number.isFinite(value));
    const section=node('section','wh-pressure'), head=node('div','wh-plan-line');
    head.append(node('strong','',L('在庫成本估算','Stock cost estimate')),costButton(m,v,w,dialog,missing));
    section.append(head);
    const notes=[];
    if(!b.known)notes.push(L('請先核實在庫量。','Verify on-hand stock first.'));
    else if(!fields.some(([,value])=>Number.isFinite(value)))notes.push(L('此倉庫與規格暫無已保存的成本。','No costs saved for this warehouse and SKU.'));
    else {
      const metrics=node('div','wh-cost-metrics');
      for(const [label,value] of fields) {
        const amount=!Number.isFinite(value)?'—':value>0 && value<.01?'<¥0.01':yuan.format(value);
        metrics.append(fact(label,amount));
      }
      section.append(metrics);
      if(costs.simulated)notes.push(L('試算含模擬參數。','Includes simulated inputs.'));
      notes.push(L('假設在庫量保持 '+number(b.onHand)+' 件。','Assumes '+number(b.onHand)+' units stay in stock.'));
      if(Number.isFinite(costs.capital))notes.push(L('佔用資金按上次保存的到手成本計算。','Capital uses the last saved landed cost.'));
      if(Number.isFinite(costs.monthlyRent))notes.push(L('沿用成本頁的倉租費率。階梯價按代表庫齡逐日估算。','Storage uses the saved rates. Tiered charges use the assumed stock age for each day.'));
    }
    const sales=recentSales(m.s,v,w.id,preview.window,m.today);
    if(sales.units==null)notes.push(L('近 7 天分倉銷量不完整，暫無法估算可售時長。','Incomplete warehouse sales for the last 7 days. Stock cover unavailable.'));
    else if(sales.units===0)notes.push(L('近 7 天銷量為零，暫不推算售罄日期。','No sales in the last 7 days. No projected sell-out date.'));
    else if(b.known) {
      const target=m.policies.get(pieces(v.id,w.id))?.target;
      if(Number.isFinite(target)) {
        const excess=number(Math.round(Math.max(0,b.available-target)*preview.window*10/sales.units)/10);
        notes.push(b.available>target
          ? L('超出目標庫存的部分預計積壓 '+excess+' 天。','Selling stock above target would take '+excess+' days.')
          : L('目前可售量未超過目標庫存。','Available stock is within target.'));
      }
    }
    section.append(node('p','wh-plan-note',notes.join(isEnglish()?' ':'')));
    anchor.after(section);
  }
  const statusText = () => L('待核實','Unverified');
  function group(label) {const n=node('div','wh-group');n.setAttribute('role','group');n.setAttribute('aria-label',label);return n;}
  function rackCard(m) {
    const card=node('section','wh-card wh-stock-overview');
    card.append(title(L('現有庫存','Current inventory'),'warehouse'));
    const counts=node('div','wh-rack-content'), totalBlock=node('div','wh-balance-total');
    const total = Object.values(m.totals).reduce((sum, qty) => sum + qty, 0);
    const balanceButton = nativeButton('', 'inventory-filter','filter','stock','wh-balance-value');
    balanceButton.replaceChildren(node('strong','', number(m.known ? total : null)));
    balanceButton.setAttribute('aria-label', L('篩選實體在庫','Filter on-hand stock') + ' · ' + balanceButton.textContent);
    const availableButton=nativeButton('', 'inventory-filter','filter','available','wh-balance-value');
    availableButton.append(node('strong','',number(m.known ? m.totals.available : null)));
    availableButton.setAttribute('aria-label',L('篩選可售庫存','Filter available stock')+' · '+availableButton.textContent);
    for(const [label,button] of [[L('在庫量','On hand'),balanceButton],[L('可售量','Available'),availableButton]]) {
      const item=node('div');item.append(node('small','',label),button);totalBlock.append(item);
    }
    const strip=node('div','wh-stock-strip');
    strip.setAttribute('aria-hidden','true');
    if (total > 0) for (const [key] of segments) {
      const qty = m.totals[key];
      if (!qty) continue;
      const piece = node('i');piece.style.background='var(--wh-'+key+')';
      piece.style.flexGrow=String(qty);strip.append(piece);
    }
    const legend=node('ul','wh-key');
    for (const [key,zh,en] of segments) {
      const li=node('li'), dot=node('i','wh-dot');dot.style.background='var(--wh-'+key+')';
      li.append(dot,node('span','',L(zh,en)),node('b','',number(m.known?m.totals[key]:null)));legend.append(li);
    }
    counts.append(totalBlock,strip,legend);card.append(counts);
    const foot=node('div','wh-stock-foot');
    foot.append(node('span','',L('倉庫','Warehouses')+' '+number(m.s.warehouses.length)),
      node('span','',L('已核實組合','Verified pairs')+' '+number(m.known)),
      nativeButton(L('待核實','Unverified')+' '+number(m.unknown),'inventory-filter','filter','unknown','wh-text'));
    card.append(foot);return card;
  }
  let archiveProduct = '';
  function inventoryArchive() {
    const source = window.FlowOriginalData;
    if (!source) return null;
    const products = new Map(source.products().map(product => [product.id, product]));
    const variants = new Map(source.records('variants').map(variant => [variant.id, variant]));
    const latest = new Map();
    for (const row of source.records('inventory')) {
      if (row.physicalLedger !== false || !row.observedAt || !products.has(row.productId) || !variants.has(row.variantId)) continue;
      const key = pieces(row.variantId,row.warehouseId), previous = latest.get(key);
      if (!previous || previous.observedAt < row.observedAt) latest.set(key,row);
    }
    const lines = [...latest.values()];
    if (!lines.length) return null;
    const byProduct = new Map();
    for (const row of lines) {
      const group=byProduct.get(row.productId) || [];
      group.push(row);
      byProduct.set(row.productId,group);
    }
    function total(rows,key) {
      return rows.every(r=>Number.isFinite(r[key])) ? rows.reduce((sum,r)=>sum+r[key],0) : null;
    }
    const rollups = Array.from(byProduct,([id,rows]) => ({
      product:products.get(id), rows,
      onHand:total(rows,'onHand'), available:total(rows,'available'), reserved:total(rows,'reserved')
    })).sort((a,b)=>(b.onHand ?? -1)-(a.onHand ?? -1));
    const card = node('section','wh-panel wh-archive');
    const heading=node('div','wh-row-head');
    heading.append(title(L('原文件庫存快照','Original inventory snapshot'),'box'));
    const select=node('select','wh-archive-select');
    function option(value,text) {
      const item=node('option','',text);
      item.value=value;
      item.selected=value===archiveProduct;
      return item;
    }
    select.setAttribute('aria-label',L('快照商品','Snapshot product'));
    select.append(option('',L('全部商品','All products')));
    for(const {product} of rollups)select.append(option(product.id,archiveName(product)));
    heading.append(select);card.append(heading);
    const info=node('p','wh-archive-note'),body=node('div','wh-archive-content');
    card.append(info,body);
    const keys=['onHand','available','reserved'];
    const metricNames=[L('在庫','On hand'),L('可售','Available'),L('預留','Reserved')];
    const colors={black:L('黑','Black'),white:L('白','White'),green:L('綠','Green'),grey:L('灰','Grey'),purple:L('紫','Purple')};
    function draw() {
      const product=products.get(archiveProduct), selected=byProduct.get(archiveProduct);
      const rows=selected || lines, tableRows=selected || rollups;
      const dates=Array.from(new Set(rows.map(row=>row.observedAt.slice(0,10)))).sort();
      const period=dates.length===1 ? dates[0] : dates[0]+' – '+dates.at(-1);
      const skuCount=new Set(rows.map(r=>r.variantId)).size;
      info.textContent=[period,number(skuCount)+' SKU',L('獨立於本倉台帳','Separate from the warehouse ledger')].join(' · ');
      body.replaceChildren();
      const stats=node('dl','wh-archive-stats');
      for(const [i,key] of keys.entries()) {
        const group=node('div');
        group.append(node('dt','',metricNames[i]),node('dd','',number(total(rows,key))));
        stats.append(group);
      }
      const table=node('table','wh-archive-table');
      table.setAttribute('aria-label',product ? archiveName(product) : L('各商品庫存','Stock by product'));
      const head=node('thead'), labels=node('tr');
      for (const text of [selected?L('規格','Variant'):L('商品','Product'),...metricNames]) {
        const col=node('th','',text);col.scope='col';labels.append(col);
      }
      head.append(labels);table.append(head);
      const grid=node('tbody'),entries=[];
      const max=tableRows.reduce((n,r)=>Math.max(n,r.onHand || 0),0);
      for(const row of tableRows) {
        const tr=node('tr'), id=node('th');
        id.scope='row';
        if(selected) {
          const variant=variants.get(row.variantId);
          const specs=[colors[variant.color] || variant.color,variant.size].filter(Boolean);
          id.append(node('b','',specs.join(' · ') || archiveName(product)));
          if(variant.color && Object.hasOwn(colors,variant.color)){
            const swatch=node('i','wh-swatch');
            swatch.dataset.color=variant.color;swatch.setAttribute('aria-hidden','true');
            id.firstElementChild.prepend(swatch);
          }
          if(variant.sku)id.title=variant.sku;
        } else {
          const name=archiveName(row.product);
          const open=action(name,null,()=>{
            archiveProduct=row.product.id;
            for(const entry of select.options)entry.selected=entry.value===archiveProduct;
            pagerKeys.delete('archive-stock:'+archiveProduct);
            window.UnifiedSelect?.refresh();
            draw();
            (select.parentElement?.querySelector('.unified-select-trigger') || select).focus();
          },'wh-archive-product');
          open.setAttribute('aria-label',L('查看規格','View variants')+' · '+name);
          id.append(open,node('small','',new Set(row.rows.map(r=>r.variantId)).size+' SKU'));
        }
        tr.append(id);
        for(const key of keys) {
          const td=node('td','',number(row[key]));
          if(key==='onHand' && row[key]!=null && max>0) {
            const track=node('span','wh-qty-track'),fill=node('i');
            track.setAttribute('aria-hidden','true');fill.style.width=(row[key]*100/max)+'%';
            track.append(fill);td.append(track);
          }
          tr.append(td);
        }
        entries.push(tr);grid.append(tr);
      }
      table.append(grid);body.append(stats,table);
      paginate(table,entries,'archive-stock:'+archiveProduct,6);
    }
    select.addEventListener('change',event => {
      event.stopPropagation();
      archiveProduct = select.value || '';
      pagerKeys.delete('archive-stock:'+archiveProduct);
      draw();
    });
    draw();return card;
  }
  function supplierAvailability() {
    const card = node('section','wh-card wh-supply-stock');
    card.setAttribute('aria-label', L('供應商可供量','Supplier availability'));
    card.hidden = true;
    // Inventory balances belong exclusively to Operations. These are dated supplier listings.
    if (typeof fetch !== 'function' || !/^https?:$/.test(supplierRecordsUrl.protocol)) return card;
    loadStockReferences().then(records => {
      const list = node('div','wh-supply-list');
      for (const [productNumber, offers] of Object.entries(records)) {
        const product = window.FCproducts?.find(item => item.n === Number(productNumber));
        for (const offer of offers) {
          if (!Number.isSafeInteger(offer.availableAtLeast) || offer.availableAtLeast < 1 ||
              !offer.unit || !offer.checkedAt || !offer.officialSku || !/^https:\/\/detail\.1688\.com\/offer\/\d+\.html$/.test(offer.productUrl)) continue;
          const row = node('article','wh-supply-row');
          if (product?.image) {
            const image = node('img','wh-supply-image'); image.alt = ''; image.loading = 'lazy';
            image.src = new URL('../' + product.image, sheet.href).href;
            row.append(image);
          }
          const details = node('div','wh-identity');
          const copy = isEnglish() ? offer.en : null;
          const link = node('a','',copy?.supplier || offer.supplier);
          link.href = offer.productUrl; link.target = '_blank'; link.rel = 'noopener noreferrer';
          const stamp = node('time','',offer.checkedAt); stamp.dateTime = offer.checkedAt;
          const source = node('small','wh-supply-source');
          source.append(link, stamp);
          details.append(node('strong','',copy?.officialSku || offer.officialSku),source);
          const units = offer.unit === '套' ? L('套','sets') : offer.unit;
          const available = node('div','wh-supply-amount');
          available.append(node('b','','≥ ' + number(offer.availableAtLeast)),node('small','',units));
          row.append(details,available); list.append(row);
        }
      }
      if (list.children.length) {
        card.append(title(L('供應商可供量','Supplier availability'),'purchase'),list);
        card.hidden = false;
      }
    }).catch(() => {}); // A missing external price sheet must not block warehouse operations.
    return card;
  }
  function projections(m) {
    const card=node('section','wh-card wh-forecast'), head=node('div','wh-row-head');
    const chooser=group(L('預估期間','Forecast period'));chooser.classList.add('wh-segments');
    head.append(title(L('庫存預測','Stock forecast'),'trend'),chooser);card.append(head);
    const content=node('div','wh-forecast-content');
    const rows=[0,7,30].map(days=>{
      let incoming=0,outgoing=0,available=m.totals.available;
      // All open orders, including those due after the selected date, already
      // consume sellable units. Dispatch does not release the commitment.
      for(const b of m.balances.values()) {
        const due=b.arrivals.filter(t=>t.days<=days).reduce((n,t)=>n+t.qty,0);
        incoming+=due;
        available+=Math.max(0,due-b.backlog);
      }
      const end=offsetDay(m.today,days);
      for(const order of m.s.outbounds) {
        if(!order.date || order.date>end || ['draft','cancelled','shipped'].includes(order.status))continue;
        for(const line of order.lines)if(m.balances.has(pieces(line.variantId,order.warehouseId)))outgoing+=line.qty-line.shipped;
      }
      return {days,incoming,outgoing,available};
    });
    const max=Math.max(0,...rows.flatMap(r=>[r.incoming,r.outgoing]));
    function draw() {
      const {incoming,outgoing,available}=rows.find(r=>r.days===horizon);
      content.replaceChildren();
      const plots=node('div','wh-flow-bars');
      for(const [zh,en,key,n] of [['預計到貨','Inbound','purchase',incoming],['預計出貨','Outbound','outbound',outgoing]]){
        const line=node('div','wh-flow-line'), label=node('span','wh-flow-label');label.append(icon(key),node('span','',L(zh,en)));
        const track=node('div','wh-track');const bar=node('i','wh-fill wh-'+key);bar.style.width=(max&&n?100*n/max:0)+'%';track.append(bar);
        line.append(label,track,node('b','',number(n)));plots.append(line);
      }
      const projected=node('div','wh-projected');
      projected.append(node('small','',L('預計可售','Projected available')),node('strong','',number(m.known && !m.unknown ? available:null)));
      if(m.unknown || !m.known)projected.append(node('span','',statusText()));
      content.append(projected,plots);
      for(const b of chooser.children)b.setAttribute('aria-pressed',String(+b.dataset.days===horizon));
    }
    for(const [d,zh,en] of [[0,'今日','Today'],[7,'7 天','7d'],[30,'30 天','30d']]) {
      const b=action(L(zh,en),null,()=>{horizon=d;draw();});b.dataset.days=String(d);chooser.append(b);
    }
    content.setAttribute('aria-live','polite');card.append(content,node('p','wh-forecast-note',L('待發訂單已扣減可售量。預測假設按期到貨並驗收通過。','Open orders are already deducted. Forecasts assume on-time receipt and inspection.')));draw();return card;
  }
  function toolPanel(kind,count) {
    const base=node('section','wh-panel'), head=node('div','wh-row-head');
    head.append(title(kind),node('span','wh-counter',number(count)));
    base.append(head);return base;
  }
  function empty(label, glyph='box', button) {
    const line=node('div','wh-empty'), stamp=node('span','wh-empty-icon');
    stamp.append(icon(glyph));line.append(stamp,node('strong','',label));if(button)line.append(button);
    return line;
  }
  let formId=0;
  function formControl(details, label, glyph='edit', primary=false) {
    const wrap=node('div','wh-form-control');
    const heading=details.querySelector('summary').textContent;
    const dialog=node('dialog','wh-dialog'), caption=node('div','wh-dialog-head'), id='wh-form-'+(++formId);
    const h=title(heading);h.id=id;dialog.setAttribute('aria-labelledby',id);
    const open=() => {
      details.open=true;
      // The shell's custom select menu lives outside the modal top layer. Use its retained native control here.
      for (const select of details.querySelectorAll('select')) { select.removeAttribute('aria-hidden'); select.tabIndex=0; }
      if(dialog.showModal)dialog.showModal();else dialog.setAttribute('open','');
      const field=details.querySelector('input:not([type=hidden]),select,textarea');field?.focus();
    };
    const trigger=action(label||heading,glyph,open,primary?'wh-primary':'');
    trigger.dataset.whEdit=details.querySelector('form').dataset.opsForm;
    const close=action(L('關閉','Close'),'close',()=>{if(dialog.close)dialog.close();else dialog.removeAttribute('open');trigger.focus();},'wh-icon-button');
    caption.append(h,close);dialog.append(caption,details);details.open=true;
    wrap.append(trigger,dialog);return wrap;
  }
  function paginate(list, rows, key, perPage=12) {
    if(rows.length<=perPage)return;
    const nav=node('nav','wh-pages');nav.setAttribute('aria-label',L('分頁','Pagination'));
    const prev=action(L('上一頁','Previous'),null,()=>show(n-1));
    const count=node('span',''),next=action(L('下一頁','Next'),null,()=>show(n+1));
    const max=Math.ceil(rows.length/perPage);let n=Math.max(0,Math.min(pagerKeys.get(key)||0,max-1));
    function show(page) {
      n=page;pagerKeys.set(key,n);rows.forEach((r,i)=>r.hidden=i<n*perPage || i>=(n+1)*perPage);
      count.textContent=(n+1)+' / '+max;prev.disabled=n===0;next.disabled=n===max-1;
    }
    nav.append(prev,count,next);list.after(nav);show(n);
  }
  function fact(label,value) {
    const el=node('div','wh-fact');el.append(node('small','',label),node('strong','',value));return el;
  }
  function emptySetup(id) {
    return action(id==='warehouse'?L('新增倉庫','Add warehouse'):L('新增變體','Add SKU'),'plus',()=>{
      pendingForm=id;document.querySelector('#ops-page [data-op="warehouse-tab"][data-tab="variants"]')?.click();
    });
  }
  function csvTools(el) {if(!el)return;el.classList.add('wh-csv');return el;}
  const filteredTabs = [['all','全部','All'],['warning','售罄預警','Stockout alerts'],['stock','在庫','On hand'],['available','可售','Available'],['low','低庫存','Low'],['out','缺貨','Out of stock'],
    ['stale','積壓','Ageing'],['reserved','待發','Pending'],['held','不可售','Unavailable'],['unknown','待核實','Unverified']];
  const decimal = n => number(Math.round(n*10)/10);
  const coverText = (b,plan) => !b.known ? statusText() : plan.cover!=null ?
    (plan.cover>0 && plan.cover<.1 ? '<0.1' : decimal(plan.cover))+L(' 天',' d') :
    plan.rate===0 ? L('無銷量','No sales') : L('暫無法估算','Insufficient data');
  const alertText = alert => L(...({
    out:['已售罄','Out of stock'],urgent:['緊急補貨','Urgent'],warning:['售罄預警','Stockout alert']
  }[alert] || ['補貨試算','Plan stock']));

  function productionField(days) {
    const label=node('label','',L('商品製作週期（天）','Production time (days)'));
    const input=node('input');
    Object.assign(input,{type:'number',name:'productionDays',min:0,max:365,step:1,
      defaultValue:days??'',placeholder:L('現貨填 0','0 if ready')});
    label.append(input);
    return label;
  }

  function addProductionSetting(details,days) {
    const grid=details.querySelector('[data-ops-form=policy] .ops-grid');
    grid.append(productionField(days));
    grid.after(node('p','wh-production-note',L('現貨填 0。空海運到貨時間按製作週期加運輸天數計算，原補貨交期僅作記錄。',
      'Enter 0 for ready stock. Air and sea estimates add production and transit times. The original lead time is kept for reference.')));
  }

  function planningDialog(m,v,w,b,trial,product,location) {
    const {params,id,arrivals,plan,transit}=trial;
    const dialog=node('dialog','wh-dialog wh-plan'),heading=title(L('補貨建議','Replenishment plan'),'trend');
    heading.id='wh-plan-'+(++formId);dialog.setAttribute('aria-labelledby',heading.id);
    const trigger=action(alertText(plan.alert),plan.alert?'alert':null,openPlan,'wh-open-plan');
    trigger.dataset.alert=plan.alert;
    trigger.setAttribute('aria-label',[trigger.textContent,v.sku,location].join(' · '));
    const head=node('div','wh-dialog-head');
    head.append(heading,action(L('關閉','Close'),'close',()=>dialog.close(),'wh-icon-button'));
    const body=node('div','wh-read-body'),summary=node('div','wh-plan-summary');
    summary.append(node('strong','',product),node('small','',v.sku+' · '+location));
    const data=node('div','wh-detail-metrics');
    for(const [name,qty] of [[L('在庫量','On hand'),b.onHand],[L('已售未發','Sold, unshipped'),b.pending],[L('可售量','Available'),b.available]])
      data.append(fact(name,number(b.known?qty:null)));
    const result=node('div','wh-plan-result');result.setAttribute('aria-live','polite');
    const form=node('form','wh-plan-form');
    const legend=node('strong','',L('試算參數','What-if settings'));
    const fields=node('div','wh-plan-fields'),inputs={};
    const cycleField=productionField(params.productionDays);
    inputs.productionDays=cycleField.querySelector('input');
    inputs.productionDays.required=true;
    fields.append(cycleField);
    for(const [key,zh,en,minimum] of [
      ['air','空運天數','Air transit (days)',1],['sea','海運天數','Sea transit (days)',1],
      ['target','到貨後目標（件）','Target on arrival',0],
      ['window','統計天數','Sales window (days)',1],['units','期間銷量（件）','Units sold',0],
      ['warning','基礎預警（天）','Base alert (days)',1],['urgent','基礎緊急（天）','Base urgent (days)',1]
    ]) {
      const label=node('label','',L(zh,en)),input=node('input');
      Object.assign(input,{type:'number',name:key,min:minimum,max:['units','target'].includes(key)?1e9:365,required:true,defaultValue:params[key]??''});
      inputs[key]=input;label.append(input);fields.append(label);
    }
    const actions=node('div','wh-plan-actions'),save=node('button','wh-button wh-primary',L('應用試算','Apply preview'));
    actions.append(action(L('還原','Reset'),null,()=>{scenarios.delete(id);finish();}),save);
    const note=node('p','wh-plan-source',L('現貨填 0。試算僅本頁有效，長期使用請在「補貨設定」保存製作週期。',
      'Enter 0 for ready stock. This preview is temporary. Save production time in Replenishment settings to keep it.'));
    form.append(legend,note,fields,actions);
    let source;
    function openPlan() {
      // 关闭后放弃未应用的输入，重开时与库存行保持一致。
      form.reset();
      source=params.source;
      calculate();
      showPressure(m,v,w,b,dialog,result);
      dialog.showModal();
      dialog.scrollTop=0;
    }
    function finish() {
      dialog.close();window.OperationsUI.mount();
      requestAnimationFrame(()=>{
        const row=Array.from(document.querySelectorAll('.wh-stock-row')).find(el=>el.dataset.stockKey===id && !el.hidden);
        (row?.querySelector('.wh-open-plan') || document.querySelector('.wh-chip[aria-pressed=true]'))?.focus();
      });
    }
    function calculate() {
      const values=Object.fromEntries(Object.entries(inputs).map(([k,input])=>[k,input.valueAsNumber]));
      const {window:days,units,air,sea,warning,urgent,target,productionDays}=values;
      const error=inputs.productionDays.validity.valueMissing ? L('暫無法估算。請填寫商品製作週期，現貨填 0。','Enter production time to estimate delivery. Use 0 for ready stock.') :
        !inputs.productionDays.validity.valid ? L('製作週期請填 0 到 365 之間的整數。','Enter 0–365 whole production days.') :
        air>=sea ? L('空運天數應少於海運天數。','Air delivery must be faster than sea.') :
        urgent>warning ? L('緊急天數不能高於預警天數。','Urgent days must not exceed alert days.') : '';
      const sourceText=L(...({
        example:['試算銷量','Sales estimate'],
        manual:['手動試算銷量','Manually entered sales'],
        trial:['試銷帳訂單','Trial book orders'],
        sales:['分倉銷量記錄','Warehouse sales history'],
        missing:['缺少完整的分倉銷量','Incomplete warehouse sales history']
      }[source]));
      const timing=scheduleFor(values);
      const origin=node('div','wh-plan-line');
      origin.append(node('span','wh-plan-origin',sourceText));
      if(!error && ['productionDays','air','sea','warning','urgent'].every(k=>inputs[k].validity.valid)) {
        origin.append(node('span','wh-plan-note',L('剩餘 '+timing.warningAt+' 天預警，'+timing.urgentAt+' 天緊急',
          'Alert at '+timing.warningAt+' days · Urgent at '+timing.urgentAt+' days')));
      }
      result.replaceChildren(origin);
      if(transit?.carrier) {
        const label=air===transit.air && sea===transit.sea
          ? L('沿用貨源與成本的時效','Transit from sourcing costs')
          : L('本次按手動時效試算','Using manual transit times');
        result.append(node('p','wh-plan-note wh-carrier',L('運輸商','Carrier')+' · '+transit.carrier+' · '+label));
      }
      if(!error && ['productionDays','air','sea'].every(k=>inputs[k].validity.valid)) {
        const timingLine=node('div','wh-plan-timing');
        const productionLabel=trial.simulated && productionDays===trial.productionDays ?
          L('預估製作週期','Estimated production') : L('製作週期','Production');
        timingLine.append(node('span','',productionLabel+' '+productionDays+L(' 天',' d')));
        for(const [label,transit,total] of [[L('空運','Air'),air,timing.airDays],[L('海運','Sea'),sea,timing.seaDays]]) {
          timingLine.append(node('span','',label+' '+productionDays+' + '+transit+' = '+total+L(' 天',' d')));
        }
        result.append(timingLine);
        if(transit) {
          const airDate=offsetDay(m.today,timing.airDays), seaDate=offsetDay(m.today,timing.seaDays);
          result.append(node('p','wh-plan-note wh-arrival-dates',
            L('預計到倉 · 空運 '+airDate+' · 海運 '+seaDate,'Expected arrival · Air '+airDate+' · Sea '+seaDate)));
        }
      }
      save.disabled=!!error || !form.checkValidity() || !b.known;
      if(save.disabled) {
        result.append(node('p','wh-plan-note',!b.known ? L('請先核實在庫量。','Verify on-hand stock first.') :
          error || (source==='missing' ? L('暫無法估算。可填入期間銷量和目標庫存進行試算。','Insufficient data. Enter sales and target stock for a preview.') :
            L('請填寫有效銷量和目標庫存。','Enter sales and target stock to calculate.'))));
        return;
      }
      const next={...params,...values,source};
      const calc=recommend(b,next,arrivals);
      if(!calc.rate) {
        result.append(node('p','wh-plan-note',L('近 '+days+' 天銷量為零，暫不推算補貨量。','No sales in the last '+days+' days. No volume estimate.')));
        return next;
      }
      result.append(node('p','wh-rate',L('近 '+days+' 天售出 '+units+' 件，日均 '+number(calc.rate)+' 件，預計可售 '+coverText(b,calc)+'。',
        units+' sold in '+days+' days · '+number(calc.rate)+' per day · '+coverText(b,calc)+' of cover')));
      const metrics=node('div','wh-detail-metrics wh-split');
      metrics.append(fact(L('建議補貨（件）','Reorder units'),number(calc.total)),
        fact(L('空運 · '+calc.airDays+' 天到貨','Air · in '+calc.airDays+' days'),number(calc.airUnits)),
        fact(L('海運 · '+calc.seaDays+' 天到貨','Sea · in '+calc.seaDays+' days'),number(calc.seaUnits)));
      result.append(metrics);
      const demand=Math.ceil(units*calc.seaDays/days);
      let explanation;
      if(!calc.alert) {
        explanation=L('可售時長高於預警線，暫不補貨。','Cover exceeds the alert threshold. No order needed.');
      } else if(!calc.received && !b.backlog && calc.airUnits>0) {
        const gap=number(demand)+' − '+number(b.available)+' = '+number(calc.airUnits);
        explanation=L('海運到達前預計售出 '+number(demand)+' 件，需空運 '+gap+' 件。海運到貨後目標留存 '+number(target)+' 件。',
          'Expected demand before sea delivery is '+number(demand)+' units. Send '+gap+' units by air. Target stock after sea delivery is '+number(target)+' units.');
      } else {
        explanation=L('海運到達前預計售出 '+number(demand)+' 件，另有 '+number(calc.received)+' 件預計到貨。空運補足期間缺口，其餘走海運，目標留存 '+number(target)+' 件。',
          'Expect '+number(demand)+' sales and '+number(calc.received)+' inbound units by day '+calc.seaDays+'. Air covers the interim gap. Ship the balance by sea to keep '+number(target)+' units on hand.');
      }
      result.append(node('p','wh-plan-note',explanation));
      if(calc.earlyGap>0 && calc.alert)result.append(node('p','wh-plan-risk',L('空運到達前仍可能短缺 '+calc.earlyGap+' 件，建議先調撥現貨。',
        'You may be short by '+calc.earlyGap+(calc.earlyGap===1?' unit':' units')+' before air delivery. Consider a stock transfer.')));
      if(params.moq>1 && calc.total>0)result.append(node('small','wh-metadata',L('台帳最低起訂量 '+params.moq+' 件。','Minimum order from this book: '+params.moq+' units.')));
      return next;
    }
    form.addEventListener('input',event=>{
      if(event.target===inputs.window) {
        const days=inputs.window.valueAsNumber;
        const recent=inputs.window.validity.valid ? recentSales(m.s,v,w.id,days,m.today) : {source:'missing'};
        inputs.units.value=recent.units??'';source=recent.source;
      }else if(event.target===inputs.units)source='manual';
      calculate();
    });
    form.addEventListener('submit',event=>{
      event.preventDefault();
      const values=calculate();
      if(values){
        // 未修改时效时，后续切换运输商应继承新时效。手动试算则保留成对的空海运天数。
        if(transit && values.air===transit.air && values.sea===transit.sea){
          delete values.air;delete values.sea;
        }
        scenarios.set(id,{productionDays:trial.productionDays,target:trial.target,values});finish();
      }
    });
    body.append(summary,data,result,form);dialog.append(head,body);
    dialog.addEventListener('close',()=>trigger.focus({preventScroll:true}));
    return [trigger,dialog];
  }
  function inventory(view,after,m,source) {
    const panel=node('section','wh-panel'), head=node('div','wh-row-head');
    const rows=[...source.querySelectorAll('tbody tr')].filter(r=>r.querySelector('form[data-ops-form="stock-action"]'));
    head.append(title(L('庫存清單','Stock register')),node('span','wh-counter',number(rows.length)));
    const tools=after.find(el=>el.classList.contains('ops-grid')),csv=after.find(el=>el.querySelector('input[data-ops-import]'));
    if(csv) {
      const files=node('details','wh-register-files');
      const trigger=node('summary','',L('匯入／匯出','Import / export'));
      files.append(trigger,csvTools(csv));head.append(files);
    }
    panel.append(head);
    if(tools){tools.classList.add('wh-filters');panel.append(tools);}
    const filterGroup=group(L('庫存狀態','Stock status'));filterGroup.classList.add('wh-filters-row');
    for(const [id,zh,en] of filteredTabs){
      const b=nativeButton(L(zh,en),'inventory-filter','filter',id,'wh-chip');
      b.setAttribute('aria-pressed',String(id===activeFilter));filterGroup.append(b);
    }
    panel.append(filterGroup);
    const headers=node('div','wh-stock-columns');
    headers.setAttribute('aria-hidden','true');
    const columnLabels=[L('在庫量','On hand'),L('已售未發','Unshipped'),L('可售量','Available'),L('預計可售時長','Est. cover')];
    const quantities=node('div','wh-stock-units');
    for(const label of columnLabels)quantities.append(node('span','',label));
    headers.append(node('span','',L('商品／倉庫','Product / warehouse')),quantities,node('span','',L('補貨建議','Replenishment')),node('span','',L('操作','Actions')));
    panel.append(headers);
    const list=node('div','wh-stock-list');panel.append(list);view.append(panel);
    const entries=[];
    let alerts=0;
    for(const row of rows){
      const form=row.querySelector('[data-ops-form="stock-action"]'), vid=form.querySelector('[name=variantId]').value,wid=form.querySelector('[name=warehouseId]').value;
      const key=pieces(vid,wid),v=m.variants.get(vid),w=m.locations.get(wid),b=m.balances.get(key);
      if(!v||!w||!b)continue;
      const trial=scenario(m,v,w,b), policy=m.policies.get(key), last=m.latest.get(key);
      const risk=trial.plan.alert;
      if(risk)alerts++;
      const low=b.known && b.available<(policy?.safety||0);
      if(!({all:true,warning:risk,stock:b.onHand>0,available:b.known && b.available>0,low,
        out:b.known && b.available===0,unknown:!b.known,held:b.unavailable>0,reserved:b.pending>0,
        stale:b.onHand>0 && last && Date.now()-Date.parse(last.at)>90*dayMs})[activeFilter])continue;
      const cells=[...row.children],card=node('article','wh-stock-row');
      card.dataset.stockKey=trial.id;
      const first=node('div','wh-stock-id'), mark=node('span','wh-mark');mark.append(icon('barcode'));
      const id=node('div','wh-identity'),product=cells[0].firstChild?.textContent || v.productId;
      const location=warehouseName(m,w.id);
      id.append(node('strong','',product),node('small','',[v.sku,...variantSpecs(v,['color','size']),location].filter(Boolean).join(' · ')));
      const attributes=[...variantSpecs(v,['size','color']),location].filter(Boolean).join(' · ');
      first.append(mark,id);
      const units=node('div','wh-stock-units');
      [b.onHand,b.pending,b.available].forEach((qty,index)=>units.append(fact(columnLabels[index],number(b.known?qty:null))));
      const cover=fact(columnLabels[3],coverText(b,trial.plan));
      cover.dataset.alert=risk;
      if(trial.params.source==='manual')cover.append(node('span','wh-source',L('手動試算','Manual preview')));
      units.append(cover);
      const flow=node('div','wh-detail-metrics');
      const move=cells[2]?.textContent.trim().split(/\s*\/\s*/)||[];
      [[L('在途','In transit'),move[0]],[L('待到','Expected in'),move[1]],[L('待出','Expected out'),move[2]]].forEach(([text,value])=>flow.append(fact(text,value||'—')));
      const safety=node('div','wh-stock-detail'), switches=group(L('庫存操作','Inventory actions'));
      const metrics=node('div','wh-detail-metrics');
      for(const [k,zh,en] of segments)metrics.append(fact(L(zh,en),number(b.known?b[k]:null)));
      metrics.append(fact(L('安全庫存','Safety stock'),number(policy?.safety)));
      const detailDialog=node('dialog','wh-dialog wh-detail-dialog'); const heading=title(v.sku);heading.id='wh-record-'+(++formId);detailDialog.setAttribute('aria-labelledby',heading.id);
      const close=action(L('關閉','Close'),'close',()=>{if(detailDialog.close)detailDialog.close();else detailDialog.removeAttribute('open');read.focus();},'wh-icon-button');
      const dialogHead=node('div','wh-dialog-head');dialogHead.append(heading,close);
      const rest=node('div','wh-read-body');rest.append(node('p','',attributes),metrics);
      rest.append(node('p','',L('已售未發 '+number(b.pending)+' 件，含已預留 '+number(b.allocated)+' 件、待分配 '+number(b.unallocated)+' 件。待發佔用只扣一次。',
        number(b.pending)+' unshipped, including '+number(b.allocated)+' reserved and '+number(b.unallocated)+' unallocated. Each is deducted once.')));
      if(b.known && b.backlog>0)rest.append(node('p','wh-plan-risk',L('現貨還差 '+b.backlog+' 件。',b.backlog+' units still to fill.')));
      rest.append(title(L('未來 30 天的單據','Next 30 days')),flow,node('small','wh-metadata',last?.at||'—'));
      detailDialog.append(dialogHead,rest);
      const read=action(L('庫存明細','Stock details'),'trend',()=>{
        showPressure(m,v,w,b,detailDialog,metrics);
        if(detailDialog.showModal)detailDialog.showModal();else detailDialog.setAttribute('open','');
      });
      read.setAttribute('title',L('庫存明細','Stock details'));
      read.setAttribute('aria-label',read.title+' · '+v.sku);
      read.classList.add('wh-stock-action');
      if(window.FCStaticCosts)switches.append(costButton(m,v,w));
      switches.append(read,detailDialog);
      for(const d of cells.at(-1).querySelectorAll('details')) {
        const k=d.querySelector('form').dataset.opsForm;
        if(k==='policy')addProductionSetting(d,trial.productionDays);
        const label=k==='policy'?L('補貨設定','Replenishment'):L('庫存作業','Adjust stock');
        const control=formControl(d,label,k==='policy'?'clock':'edit');
        const btn=control.querySelector('button');btn.classList.add('wh-stock-action');
        btn.title=label;btn.setAttribute('aria-label',label+' · '+v.sku);
        switches.append(control);
      }
      const advise=node('div','wh-plan-cell');
      advise.append(...planningDialog(m,v,w,b,trial,product,location));
      if(low && !risk)advise.prepend(node('small','wh-source',L('低庫存','Low stock')));
      safety.append(switches);card.append(first,units,advise,safety);entries.push(card);
    }
    head.querySelector('.wh-counter').textContent=number(entries.length);
    headers.hidden=!entries.length;
    const warning=filterGroup.querySelector('[data-filter=warning]');
    warning.append(node('b','',number(alerts)));
    if(alerts)warning.classList.add('wh-has-risk');
    entries.sort((a,b)=>Number(!!b.querySelector('.wh-open-plan').dataset.alert)-Number(!!a.querySelector('.wh-open-plan').dataset.alert));
    list.append(...entries);
    if(!entries.length) list.append(empty(!m.s.warehouses.length?L('尚未建立倉庫','No warehouses yet'):!m.variants.size?L('尚未建立變體','No SKUs yet'):L('沒有符合條件的庫存','No matching stock'),'warehouse',!m.s.warehouses.length?emptySetup('warehouse'):!m.variants.size?emptySetup('variant'):null));
    const pageKey='stock:'+activeFilter, pageSize=12;
    if(locateKey) {
      const index=entries.findIndex(row=>row.dataset.stockKey===locateKey);
      if(index<0) {
        locateKey=null;
        window.Integration.notify(L('未找到對應的庫存記錄。','No matching stock record.'));
      } else {
        pagerKeys.set(pageKey,Math.floor(index/pageSize));
        const row=entries[index];
        row.tabIndex=-1;
        row.classList.add('wh-located');
        requestAnimationFrame(()=>{
          if(locateKey!==row.dataset.stockKey || !row.isConnected || window.Integration.route!=='warehouse')return;
          locateKey=null;
          row.focus({preventScroll:true});
          row.scrollIntoView({block:'center',inline:'nearest'});
        });
      }
    }
    paginate(list,entries,pageKey,pageSize);
  }
  function movementProgress(actual,total,parts) {
    const wrap=node('div','wh-progress');
    const track=node('div','wh-track');const bar=node('i','wh-fill');bar.style.width=(total>0?Math.max(0,Math.min(100,actual/total*100)):0)+'%';
    track.append(bar);wrap.append(track,node('small','',parts));return wrap;
  }
  function documentItems(m,kind,rec,row) {
    const article=node('article','wh-doc-entry'), head=node('div','wh-doc-heading');
    const mark=node('span','wh-mark');mark.append(icon(kind));
    const info=node('div','wh-identity');info.append(node('strong','',rec.id));
    const subtitle=kind==='purchase'?trialName(trialSuppliers,rec,rec.supplier,rec.sourceType==='simulation'):
      kind==='outbound'||kind==='return'?rec.orderId:
      [warehouseName(m,rec.from),warehouseName(m,rec.to)].filter(Boolean).join(' → ');
    if(subtitle)info.append(node('span','',subtitle));
    const statusCell = row.children[kind==='return'?1:2];
    const status=kind==='return'?(statusCell?.textContent.split(' / ').slice(1).join(' / ')||rec.status):statusCell?.firstChild?.textContent||rec.status;
    const badge=node('span','wh-badge',status);badge.dataset.state=['cancelled','closed','received','shipped'].includes(rec.status)?'closed':'active';
    head.append(mark,info,badge);article.append(head);
    const progressList=node('div','wh-order-lines');
    const lines=rec.lines || [rec];
    for (const line of lines) {
      const nums=kind==='outbound'?[line.shipped||0,line.qty]:[line.received||0,line.qty];
      const entry=node('div','wh-order-line'),sku=m.variants.get(line.variantId)?.sku||line.variantId;
      entry.append(node('b','',sku));
      const hint=(kind==='outbound'?L('已出','Shipped'):L('已收','Received'))+' '+number(nums[0])+' / '+number(nums[1]);
      entry.append(movementProgress(...nums,hint));
      if(kind==='outbound')entry.append(node('small','wh-line-note',L('已預留','Reserved')+' '+number(line.reserved||0)));
      progressList.append(entry);
    }
    article.append(progressList);
    const location=warehouseName(m,rec.warehouseId);
    const when=rec.eta||rec.date;const meta=[location,when,rec.tracking].filter(Boolean);
    if(meta.length)article.append(node('p','wh-metadata',meta.join(' · ')));
    const actions=group(L('單據操作','Document actions'));
    for(const d of row.querySelectorAll('details')){
      const f=d.querySelector('form'),index=f.querySelector('[name="index"]')?.value;
      const sku=index!=null && lines.length>1?m.variants.get(lines[index]?.variantId)?.sku:'';
      const label=(sku?sku+' · ':'')+d.querySelector('summary').textContent;
      actions.append(formControl(d,label));
    }
    article.append(actions);return article;
  }
  function documents(view,after,m) {
    const picker=group(L('單據類型','Document type'));picker.classList.add('wh-doc-selector');view.append(picker);
    const panels={};
    function select(id){
      docType=id;for(const [k,p] of Object.entries(panels))p.hidden=k!==id;
      for(const b of picker.children)b.setAttribute('aria-pressed',String(b.dataset.docKind===id));
    }
    for(const [kind,collection,zh,en] of types){
      const index=after.findIndex(d=>d.matches('details') && d.querySelector('form')?.dataset.opsForm===kind);
      if(index===-1)continue;
      const recs=m.s[collection],b=action(L(zh,en),kind,()=>select(kind),'wh-doc-kind');
      b.dataset.docKind=kind;b.append(node('b','',number(recs.length)));picker.append(b);
      const panel=toolPanel(L(zh,en),recs.length), bar=node('div','wh-doc-tools');
      const form=after[index], next=after[index+1],csv=next?.querySelector('input[data-ops-import]')?next:null;
      const table=csv?after[index+2]:next;
      const create=formControl(form,null,'plus',true);bar.append(create);if(csv)bar.append(csvTools(csv));
      panel.append(bar);const list=node('div','wh-doc-list'),entries=[];
      const trs=table?[...table.querySelectorAll('tbody tr')]:[];
      recs.forEach((rec,i)=>{if(!trs[i])return;const item=documentItems(m,kind,rec,trs[i]);list.append(item);entries.push(item);});
      if(!entries.length)list.append(empty(L('尚無單據','No documents yet'),kind));
      panel.append(list);view.append(panel);paginate(list,entries,'doc:'+kind);panels[kind]=panel;
    }
    select(docType);
  }
  function ledger(view,after,m) {
    const records=[...m.s.ledger].reverse(),panel=toolPanel(L('出入庫流水','Inventory movements'),records.length);
    view.append(panel);
    const csv=after.find(el=>el.querySelector('input[data-ops-import]'));if(csv)panel.append(csvTools(csv));
    const list=node('div','wh-timeline');panel.append(list);const entries=[];
    const dkeys=[['onHand','在庫','On hand'],...segments.filter(([key])=>key!=='available')];
    for(const rec of records) {
      const item=node('article','wh-timeline-row'),mark=node('span','wh-mark');mark.append(icon('ledger'));
      const id=node('div','wh-identity');id.append(node('strong','',m.variants.get(rec.variantId)?.sku||rec.variantId),node('span','',warehouseName(m,rec.warehouseId)||rec.warehouseId));
      const demoEnglish=isEnglish() && rec.sourceType==='simulation';
      const reason=demoEnglish && Object.hasOwn(trialReasons,rec.reason) ? trialReasons[rec.reason] : rec.reason;
      const actor=demoEnglish && rec.actor==='仓储组' ? 'Warehouse team' : rec.actor;
      const info=node('div','wh-ledger-meta'); info.append(node('b','',reason),node('small','',[actor,rec.at].filter(Boolean).join(' · ')));
      info.append(node('small','',[rec.id,rec.documentId].filter(Boolean).join(' · ')));
      const values=node('div','wh-deltas');
      for(const [key,zh,en] of dkeys){const n=rec.delta[key];if(n){const tag=node('span','wh-change',L(zh,en)+' '+(n>0?'+':'')+number(n));tag.dataset.sign=n>0?'plus':'minus';values.append(tag);}}
      if(!values.children.length)values.append(node('span','wh-change',L('在庫','On hand')+' 0'));
      item.append(mark,id,values,info);list.append(item);entries.push(item);
    }
    if(!entries.length)list.append(empty(L('尚無庫存流水','No inventory movements yet'),'ledger'));
    paginate(list,entries,'ledger',16);
  }
  function locationPanels(view,after,m) {
    const panel=toolPanel(L('倉庫','Warehouses'),m.s.warehouses.length);
    const form=after.find(el=>el.matches('details')&&el.querySelector('[data-ops-form=warehouse]'));
    if(form)panel.firstElementChild.append(formControl(form,L('新增倉庫','Add warehouse'),'plus',true));
    const locations=node('div','wh-warehouses');
    const t={local:['本地倉','Local'],overseas:['海外倉','Overseas'],platform:['平台倉','Platform']};
    for(const w of m.s.warehouses){
      const item=node('article','wh-location'),id=node('div','wh-identity'),mark=node('span','wh-mark');
      mark.append(icon('warehouse'));id.append(node('strong','',warehouseName(m,w.id)),node('small','',(t[w.type]?L(...t[w.type]):w.type||'')+' · '+w.id));
      const r=m.warehouses.get(w.id);
      item.append(mark,id,fact(L('已核實在庫','Verified units'),number(r.known?r.units:null)));locations.append(item);
    }
    if(!locations.children.length)locations.append(empty(L('尚未建立倉庫','No warehouses yet'),'warehouse'));
    panel.append(locations);view.append(panel);
    const variants=toolPanel(L('商品變體','Product variants'),m.s.variants.length);
    const variant=after.find(el=>el.matches('details')&&el.querySelector('[data-ops-form=variant]'));
    if(variant)variants.firstElementChild.append(formControl(variant,L('新增 / 更新變體','Add / update SKU'),'edit'));
    const csv=after.find(el=>el.querySelector('input[data-ops-import]'));if(csv)variants.append(csvTools(csv));
    const table=after.find(el=>el.classList.contains('ops-table-wrap')),list=node('div','wh-variants'), entries=[];
    if(table){[...table.querySelectorAll('tbody tr')].forEach((row,i)=>{
      const v=m.s.variants[i];if(!v)return;
      const item=node('article','wh-variant'), mark=node('span','wh-mark');mark.append(icon('barcode'));
      const first=node('div','wh-identity');first.append(node('strong','',v.sku),node('span','',row.children[0].querySelector('small')?.textContent || v.productId),node('small','',v.id));
      const raw=row.children[2]?.textContent.split(' / ').at(-1);
      const badges=node('div','wh-specs');for(const spec of [...variantSpecs(v,['size','color']),raw].filter(Boolean))badges.append(node('span','wh-badge',spec));
      item.append(mark,first,badges);list.append(item);entries.push(item);
    });}
    if(!entries.length)list.append(empty(L('尚無商品變體','No variants yet'),'barcode'));
    variants.append(list);view.append(variants);paginate(list,entries,'variants');
  }
  function refresh() {
    const i=window.Integration,op=window.Operations;
    if(i?.route!=='warehouse'||!op||!window.OperationsUI)return;
    const page=document.getElementById('ops-page');
    if(!page)return;
    if(!observed.has(page)){observed.add(page);new MutationObserver(refresh).observe(page,{childList:true});}
    const tabBar=page.querySelector(':scope > .ops-tabs');
    const previous=page.querySelector(':scope > .wh-shell');
    if(previous && window.FCStaticCosts && !previous.classList.contains('wh-with-costs'))window.OperationsUI.mount();
    if(!tabBar || previous)return;
    const after=Array.from(page.children).slice(Array.from(page.children).indexOf(tabBar)+1);
    const overview=page.querySelector('.ops-section');if(!overview)return;
    const active=tabBar.querySelector('[aria-pressed=true]')?.dataset.tab||'stock';
    const book=window.FCStaticDemo ? window.FCWarehouseBook : null;
    const m=model(book?.data() || op.data()), shell=node('div','wh-shell');shell.dataset.noI18n='';
    if(window.FCStaticCosts)shell.classList.add('wh-with-costs');
    const head=node('div','wh-page-head'),identity=node('div','wh-page-identity'),mark=node('span','wh-page-mark');
    mark.append(icon('warehouse'));identity.append(mark,node('h2','',L('倉儲管理','Warehouse management')));
    if(book){
      const picker=node('label','wh-book-picker');
      const name=L('倉儲帳套','Warehouse book');
      const select=node('select');
      select.setAttribute('aria-label',name);select.dataset.whBook='';
      for(const [key,label] of [['trial',L('試銷備貨帳','Trial stock book')],['own',L('自有倉庫','Own warehouse')]]) {
        const option=node('option','',label);option.value=key;option.selected=key===book.mode();select.append(option);
      }
      select.addEventListener('change',()=>{
        if (select.value===book.mode()) return;
        archiveProduct='';activeFilter='all';pagerKeys.clear();
        book.select(select.value);
        requestAnimationFrame(()=>{
          const next=page.querySelector('.wh-book-picker');
          (next?.querySelector('.unified-select-trigger') || next?.querySelector('select'))?.focus({preventScroll:true});
        });
      });
      picker.append(select);identity.append(picker);
    }
    head.append(identity);shell.append(head);
    const nav=node('nav','wh-tabs');nav.setAttribute('aria-label',L('倉儲管理','Warehouse management'));
    for(const b of tabBar.querySelectorAll('[data-op="warehouse-tab"]')){
      const [zh,en,glyph]=tabs[b.dataset.tab];b.className='wh-button';b.replaceChildren(icon(glyph),node('span','',L(zh,en)));
      nav.append(b);
    }
    head.append(nav);
    if(active==='stock'){
      const dashboard=node('div','wh-dashboard');dashboard.append(rackCard(m),projections(m));shell.append(dashboard);
      const notes=[...overview.querySelectorAll(':scope > .ops-note')].slice(1);
      const undated=Array.from(page.children).find(el=>el.matches('p.ops-note') && el.previousElementSibling?.matches('.ops-section,.fco-inventory-overview'));
      if(undated)notes.push(undated);
      if(notes.length){const alerts=node('div','wh-alerts');alerts.append(icon('alert'));for(const n of notes)alerts.append(node('span','',n.textContent));shell.append(alerts);}
    }
    const body=node('div','wh-body');shell.append(body);
    if(active==='stock'){
      const warehouse = after.find(el => el.classList.contains('ops-grid'))?.querySelector('select[name="warehouse"]');
      const scoped = Boolean(warehouse?.value || warehouse?.querySelector('option[selected]')?.value);
      const source=after.find(el=>el.classList.contains('ops-table-wrap'));if(source)inventory(body,after,m,source);
      if (!scoped) {
        const archive = inventoryArchive(), availability = supplierAvailability();
        if (!m.known && archive) shell.querySelector('.wh-dashboard').before(archive);
        else if (archive) body.append(archive);
        body.append(availability);
      }
    }else if(active==='documents')documents(body,after,m);
    else if(active==='ledger')ledger(body,after,m);
    else if(active==='variants')locationPanels(body,after,m);
    localizeOptions(shell,m);
    page.replaceChildren(shell);
    if(returnFocus) {
      const target=Array.from(shell.querySelectorAll('[data-op]')).find(b=>b.dataset.op===returnFocus.op&&b.dataset[returnFocus.key]===returnFocus.value&&b.classList.contains(returnFocus.cls));
      target?.focus({preventScroll:true});returnFocus=null;
    }
    if(pendingForm && active==='variants'){
      const trigger=shell.querySelector('[data-wh-edit="'+pendingForm+'"]');pendingForm='';trigger?.click();
    }
  }
  const observed=new WeakSet();
  function schedule(){queueMicrotask(refresh);}
  document.addEventListener('click',e=>{
    const button=e.target.closest?.('.wh-shell [data-op]');
    if(button?.dataset.op==='warehouse-tab')returnFocus={op:button.dataset.op,key:'tab',value:button.dataset.tab,cls:'wh-button'};
    if(button?.dataset.op==='inventory-filter'){
      activeFilter=button.dataset.filter;pagerKeys.delete('stock:'+activeFilter);
      const cls=['wh-chip','wh-text','wh-balance-value'].find(name=>button.classList.contains(name));
      returnFocus={op:button.dataset.op,key:'filter',value:activeFilter,cls};
    }
  },true);
  document.addEventListener('change',e=>{if(e.target.closest?.('.wh-filters'))pagerKeys.delete('stock:'+activeFilter);},true);
  for(const event of ['integration-route-change','flow-basic-ready','DOMContentLoaded','ui-language-change'])document.addEventListener(event,schedule);
  window.FCWarehouseWorkspace=Object.freeze({refresh:schedule,sellable,recentSales,incomingStock,recommend,costRows,locate});
  schedule();
})();
