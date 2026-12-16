// Static workspaces get an independent practice ledger. The connected store stays authoritative elsewhere.
export function createWarehouseBook(env) {
  const storeKey = 'flowcommerce.trial-warehouse.v1', preferenceKey = storeKey + '.view';
  const core = () => env.Operations;
  const app = () => env.Integration;
  let lastRaw, cached, currentMode;

  function mode() {
    if (currentMode) return currentMode;
    const saved = env.sessionStorage.getItem(preferenceKey);
    if (saved === 'trial' || saved === 'own') return currentMode = saved;
    const existing = core().data();
    return currentMode = ['warehouses','purchases','outbounds','transfers','returns','ledger','policies']
      .some(key => existing[key]?.length) || existing.variants.some(v => !v.unspecified && !v.demo)
      ? 'own' : 'trial';
  }

  function openingBook() {
    const op = core(), s = op.blank(), actor = '仓储组';
    const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date());
    const day = offset => new Date(Date.parse(today+'T12:00:00Z')+offset*86400000).toISOString().slice(0,10);
    const at = (offset,hour) => day(offset)+'T'+String(hour).padStart(2,'0')+':00:00Z';
    const catalog = new Map(app().catalog().filter(p => p.demo).map(p => [p.sku,p]));
    const lines = [
      ['FC-01','胡桃木','四件套',96,48], ['FC-01','原木','四件套',65,24],
      ['FC-02','磨砂','45 cm',80,30], ['FC-03','黑色','8 × 10 in',56,20],
      ['FC-04','米白','18 × 18 in',45,12], ['FC-08','牛皮色','标准款',72,18],
      ['FC-13','雾蓝','四件套',90,35], ['FC-21','透明','A4',120,6]
    ].filter(([sku]) => catalog.has(sku));
    if (!lines.length) return s;
    const home = 'WH-SZ', west = 'WH-LA';
    s.warehouseBook = {id:'trial',source:'simulation',openingDate:day(-8)};
    op.saveWarehouse(s,{id:home,name:'深圳备货仓',type:'local'});
    op.saveWarehouse(s,{id:west,name:'洛杉矶履约仓',type:'overseas'});
    const variants = lines.map(([sku,color,size,a,b],i) => {
      const product = catalog.get(sku);
      const id = 'W-'+sku+'-'+String(i+1).padStart(2,'0');
      op.saveVariant(s,{id,sku:id,productId:product.id,mode:'trial',sourceType:'simulation',price:product.price ?? null,color,size});
      for (const [warehouseId,qty] of [[home,a],[west,b]]) {
        op.adjust(s,{id:'OPEN-'+warehouseId+'-'+id,variantId:id,warehouseId,qty,action:'opening',
          reason:'期初盘点',actor,sourceType:'simulation',at:at(-8,9)});
        op.policy(s,{warehouseId,variantId:id,safety:12,leadDays:7,moq:12,target:60});
      }
      return id;
    });
    const v = i => variants[i % variants.length];
    const supplier = '汇森家居供货中心';
    const po = (id, wh, supplierName, due, items) => op.createPurchase(s,{id,warehouseId:wh,
      supplier:supplierName,eta:day(due),status:'ordered',lines:items.map(([variantId,qty])=>({variantId,qty}))});
    const so = (id, wh, order, platform, due, variantId, qty) => op.outbound(s,{id,warehouseId:wh,
      orderId:order,platform,date:day(due),lines:[{variantId,qty}]});
    const transfer = (id,variantId,qty,due) => op.transfer(s,{id,variantId,qty,from:home,to:west,eta:day(due)});
    // Use the same transactions as the editable warehouse forms. Every status has matching movements.
    po('PO-1001',home,supplier,-5,[[v(0),36],[v(1),24]]);
    op.receive(s,'PO-1001',0,36,actor,'IN-1001-1');
    op.receive(s,'PO-1001',1,24,actor,'IN-1001-2');
    op.inspect(s,v(0),home,36,'saleable',actor,'QC-1001-1');
    op.inspect(s,v(1),home,24,'saleable',actor,'QC-1001-2');
    so('SO-2001',west,'WEB-8101','Amazon',-4,v(0),8);
    op.fulfill(s,'SO-2001',0,'reserve',8,actor,'PICK-2001');
    op.fulfill(s,'SO-2001',0,'ship',8,actor,'SHIP-2001');
    transfer('TR-3001',v(3),12,-2);
    op.transferStep(s,'TR-3001','dispatch',12,actor,'MOVE-3001');
    op.transferStep(s,'TR-3001','receive',12,actor,'ARR-3001');
    op.inspect(s,v(3),west,12,'saleable',actor,'QC-3001');
    po('PO-1002',home,'青禾生活用品',2,[[v(5),60]]);
    op.receive(s,'PO-1002',0,20,actor,'IN-1002');
    po('PO-1003',west,'远帆包装用品',4,[[v(7),48],[v(6),24]]);
    so('SO-2002',west,'WEB-8102','TikTok Shop',1,v(2),7);
    op.fulfill(s,'SO-2002',0,'reserve',7,actor,'PICK-2002');
    so('SO-2003',home,'WEB-8103','Amazon',2,v(4),5);
    transfer('TR-3002',v(6),10,3);
    op.transferStep(s,'TR-3002','dispatch',10,actor,'MOVE-3002');
    const returns = {variantId:v(0),warehouseId:west,orderId:'WEB-8101'};
    op.returnStep(s,{...returns,id:'RT-4001',qty:2,action:'receive',actor,eventId:'RETURN-4001'});
    op.returnStep(s,{...returns,id:'RT-4002',qty:1});
    op.adjust(s,{id:'HOLD-5001',variantId:v(5),warehouseId:home,qty:3,actor,action:'freeze',reason:'包装复核'});
    op.adjust(s,{id:'DMG-5002',variantId:v(1),warehouseId:home,qty:1,actor,action:'damage',reason:'外观检验'});

    // Give generated transactions a coherent chronology on first opening. User edits keep native timestamps.
    const schedule = [
      [-5,['IN-1001-1','IN-1001-2','QC-1001-1','QC-1001-2']],
      [-4,['PICK-2001','SHIP-2001']], [-3,['MOVE-3001']], [-2,['ARR-3001','QC-3001']],
      [-1,['IN-1002','PICK-2002','MOVE-3002','RETURN-4001','HOLD-5001','DMG-5002']]
    ];
    const dates = new Map(schedule.flatMap(([offset,ids])=>ids.map((id,index)=>[id,at(offset,8+index)])));
    for (const row of s.ledger) {
      if (dates.has(row.id)) row.at=dates.get(row.id);
      row.sourceType='simulation';
    }
    const movements = new Map(s.ledger.map(row => [row.id,row]));
    for (const row of [...s.purchases,...s.outbounds,...s.transfers,...s.returns]) {
      row.sourceType='simulation';
      const moves=s.ledger.filter(entry=>entry.documentId===row.id);
      row.createdAt=moves[0]?.at || at(-1,7);
      row.updatedAt=moves.at(-1)?.at || row.createdAt;
      for (const event of row.history || []) {
        event.at=movements.get(event.eventId)?.at || moves.find(entry =>
          entry.reason===({ship:'shipment',reserve:'reserve'}[event.action]))?.at || row.createdAt;
      }
    }
    s.revision=1; s.updatedAt=at(-1,13);
    op.validate(s);
    return s;
  }

  // 旧试销账只在内存中补齐新仓，下一次正常的库存交易才会与原账一起保存。
  // 仓库已存在时保留它的名称、核实结果、补货设置和用户操作，不再入账。
  function addRegionalWarehouses(s) {
    const book=s.warehouseBook;
    if (book.id!=='trial' || book.source!=='simulation' || !book.openingDate) return;
    const locations=[
      ['WH-CHI','芝加哥地区仓'],['WH-NJ','新泽西仓'],['WH-MAN','曼彻斯特仓'],
      ['WH-BHX','伯明翰仓'],['WH-SIN','淡滨尼仓']
    ];
    // 依次为以上五个地区的 [期初实物数量，近七日模拟销量]，按稳定规格编号匹配。
    const rows={
      'W-FC-01-01':[[39,9],[46,12],[25,8],[21,6],[18,4]],
      'W-FC-01-02':[[29,7],[32,8],[18,4],[24,6],[12,3]],
      'W-FC-02-03':[[32,21],[24,28],[19,14],[29,16],[11,14]],
      'W-FC-03-04':[[26,8],[30,7],[22,5],[16,5],[14,4]],
      'W-FC-04-05':[[28,7],[33,9],[20,8],[24,6],[16,5]],
      'W-FC-08-06':[[22,5],[25,6],[19,4],[16,5],[13,3]],
      'W-FC-13-07':[[42,12],[44,11],[38,9],[27,8],[20,6]],
      'W-FC-21-08':[[35,8],[31,6],[26,4],[24,7],[15,4]]
    };
    const op=core(),at=book.openingDate+'T09:00:00Z',before=s.ledger.length;
    for(const [index,[warehouseId,name]] of locations.entries()) {
      if(s.warehouses.some(w=>w.id===warehouseId))continue;
      op.saveWarehouse(s,{id:warehouseId,name,type:'overseas'});
      const weekly={};
      for(const {id:variantId,sourceType} of s.variants) {
        if(sourceType!=='simulation' || !Object.hasOwn(rows,variantId))continue;
        const [qty,sales]=rows[variantId][index];
        op.adjust(s,{id:'OPEN-'+warehouseId+'-'+variantId,variantId,warehouseId,qty,action:'opening',
          reason:'期初盘点',actor:'仓储组',sourceType:'simulation',at});
        op.policy(s,{warehouseId,variantId,safety:12,leadDays:7,moq:12,target:60});
        weekly[variantId]=sales;
      }
      (book.weeklySales??={})[warehouseId]=weekly;
    }
    if(s.ledger.length===before)return;
    // 只将新期初记录插入原期初记录之后，旧流水相对顺序不变。
    const index=s.ledger.findIndex(row=>row.at>at);
    if(index>=0 && index<before)s.ledger.splice(index,0,...s.ledger.splice(before));
  }

  function trialData() {
    const raw = env.localStorage.getItem(storeKey);
    if (raw !== lastRaw || !cached) {
      const state = raw ? JSON.parse(raw) : openingBook();
      if (!state.warehouseBook) return state; // Product library is still loading.
      addRegionalWarehouses(state);
      lastRaw=raw; cached=state;
    }
    return cached;
  }
  const inTrial = () => app().route === 'warehouse' && mode() === 'trial';
  const data = () => inTrial() ? trialData() : core().data();
  function transact(change) {
    if (!inTrial()) return core().tx(change);
    const run = () => {
      const original=trialData();
      if (!original.warehouseBook) throw Error('productMissing');
      const draft=structuredClone(original);
      const result=change(draft);
      if (JSON.stringify(draft)===JSON.stringify(original)) return result;
      core().validate(draft);
      draft.updatedAt=new Date().toISOString(); draft.revision++;
      const raw=JSON.stringify(draft);
      env.localStorage.setItem(storeKey,raw); lastRaw=raw; cached=draft;
      env.document.dispatchEvent(new CustomEvent('operations-updated'));
      return structuredClone(result ?? null);
    };
    if (env.navigator.locks) return env.navigator.locks.request(storeKey,run);
    // A persistent ledger requires the same cross-tab protection as the original stock forms.
    return Promise.reject(Error('concurrencyUnavailable'));
  }
  env.addEventListener('storage',event=>{
    if ((event.key===storeKey || event.key===null) && inTrial()) env.OperationsUI?.mount();
  });
  return {
    data,mode,
    // 成本页按当前账套读取副本，不改变其他页面交易所使用的账本。
    snapshot() {return structuredClone(mode()==='trial' ? trialData() : core().data());},
    select(next) {
      if (!['own','trial'].includes(next) || mode()===next) return;
      currentMode=next; env.sessionStorage.setItem(preferenceKey,next);
      env.document.dispatchEvent(new CustomEvent('warehouse-book-change'));
    },
    forUI(operations) {return Object.assign(Object.create(operations),{data,tx:transact});}
  };
}
