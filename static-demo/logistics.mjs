import {carriers,freightQuote,marketDestinations,stockOptions,transit,trialLane} from './freight-lanes.mjs';
import {mountFreightComparison} from './freight-comparison.mjs';
import {estimateLogistics, shipolaRates} from './logistics-math.mjs';
import {quickCost} from './logic.mjs';

const money = new Intl.NumberFormat('zh-CN',{style:'currency',currency:'CNY'});
const amount = n => Number.isFinite(n) ? money.format(n) : '—';
const num = n => Number.isFinite(n) ? String(Math.round(n*10)/10) : '—';
export const stockKey = r => JSON.stringify([r.book,r.productId,r.variantId,r.warehouseId]);
const routes = ['air','sea','split'];
const readNumber = x => x != null && String(x).trim() && Number.isFinite(+x) && +x>=0 ? +x : null;

// 仅使用已保存的费率和单件成本，库存变化后按当前实物数量重新估算。
export function savedPressure(stored,ref,balance) {
  const saved = stored?.shipping?.profiles?.[stockKey(ref)]?.saved;
  if (!saved || !balance?.known || ref.type==='local') return null;
  const {perDay,monthlyRent}=estimateLogistics(saved,saved.qty,{type:ref.type,balance});
  const capital=Number.isFinite(saved.landed) ? saved.landed*balance.onHand : null;
  return {capital,monthlyRent,perDay:perDay===null ? null : perDay*balance.onHand,simulated:saved.simulated};
}

export function deliveryCost(ground,express,percent) {
  const ratio=readNumber(percent), slow=readNumber(ground), fast=readNumber(express);
  if (ratio===null || ratio>100 || (ratio<100 && slow===null) || (ratio>0 && fast===null))return null;
  return ((slow??0)*(100-ratio)+(fast??0)*ratio)/100;
}

// 同一规格固定种子，按包装大小调整试算运价。这里只生成表单初值，不创建库存或订单。
export function sampleProfile(key,sku,qty,plan) {
  let seed=53;
  for(const c of key)seed=(Math.imul(seed,31)+c.charCodeAt(0))>>>0;
  const random=(a,b)=>a+((seed=(Math.imul(1664525,seed)+1013904223)>>>0) % (b-a+1));
  const size=Number(String(sku||'').split('-')[1]);
  const bulky=[1,5,7,8,9,10,11,18,20,21,26].includes(size);
  const small=[2,4,13,16,17,19].includes(size);
  const weight=(bulky?random(21,46):small?random(4,10):random(10,20))/10;
  const volume=(bulky?random(85,180):small?random(10,32):random(34,74))/10000;
  const airQty=qty>1 ? Math.min(qty-1,plan?.airUnits || Math.ceil(qty*0.25)) : 0;
  return {method:qty>1?'split':'sea',basis:'shipola',airQty,weight,volume,carton:Math.min(40,Math.floor(.065/volume),Math.floor(45/weight)),
    air:+(weight*random(19,26)+3).toFixed(2),sea:+(volume*random(680,1000)+weight*3).toFixed(2),
    ground:+(random(25,32)+weight*5).toFixed(2),express:+(random(58,78)+weight*8).toFixed(2),
    expressPct:random(8,22),usdFx:7.1,days:random(45,138),age:random(75,165),rates:{...shipolaRates}};
}

export function excessDays(row,shipment=null) {
  const rate=row?.plan?.rate, target=row?.params?.target;
  if(!row?.balance?.known || !(rate>0) || !Number.isFinite(target))return null;
  let excess=row.balance.available-target;
  if(shipment){
    const {airQty,seaQty}=shipment;
    const days=seaQty>0?row.plan.seaDays:row.plan.airDays;
    if (!Number.isFinite(days) || !Number.isInteger(airQty) || !Number.isInteger(seaQty))return null;
    const incoming=row.arrivals.reduce((sum,r)=>sum+(r.days<=days?r.qty:0),0);
    // 与补货建议相同，先满足待履约订单，再核对最后一批到仓时超出目标的可售量。
    const demand=Math.ceil(row.params.units*days/row.params.window);
    excess+=airQty+seaQty+incoming-row.balance.backlog-demand;
  }
  return Math.max(0,excess)/rate;
}

export function mountLogistics(view,{draft,productId,text:t,changed,currency,market}) {
  const root=view.querySelector('[data-cost-logistics]');
  const freight=view.querySelector('[data-cost-value="freight"]').closest('.quick-slider');
  const summary=view.querySelector('[data-shipping-summary]');
  const state=draft.shipping ??= {selection:{},profiles:{}};
  const modes={air:t('空运','Air'),sea:t('海运','Sea'),split:t('空海混发','Split')};
  const $ = selector=>root.querySelector(selector);
  const field=(name,label,step='0.01',min=0)=>'<label class="lg-field"><span>'+label+'</span><input type="number" inputmode="'+(step==='1'?'numeric':'decimal')+'" min="'+min+'" step="'+step+'" placeholder="—" data-lg="'+name+'"></label>';
  const metric=(key,label)=>'<div><dt>'+label+'</dt><dd data-lg-value="'+key+'">—</dd></div>';
  const out=(key,value)=>{$('[data-lg-value="'+key+'"]').textContent=value;};
  const button=(key,label)=>'<button type="button" data-lg-action="'+key+'">'+label+'</button>';
  const setting=(key,hidden)=>{const input=$('[data-lg="'+key+'"]');input.disabled=hidden;input.closest('label').hidden=hidden;};
  let rows=[],row,stockRow,lane,p,book,calc,unitOK,unitToken,activeRates;
  const headline=t('发货与仓储','Shipping & storage');
  const newTitle=t('国内供应商 → 海外仓','Supplier → overseas warehouse');
  const pricing=t('海外仓费用','Warehouse charges');
  const lastMile=t('海外仓 → 买家','Warehouse → buyer');
  root.innerHTML='<div class="lg-head"><h3>'+headline+'</h3>'+button('locate',t('查看仓储','Open stock'))+'</div>'+
    '<div class="lg-target"><select data-lg-stock aria-label="'+t('仓库和规格','Warehouse and SKU')+'"></select></div>'+
    '<div class="lg-stock"><dl>'+metric('onHand',t('在库','On hand'))+metric('available',t('可售','Available'))+metric('cover',t('可售天数','Days left'))+metric('inbound',t('已在途及待到','Inbound'))+'</dl>'+
    '<div class="lg-callout"><span data-lg-plan></span>'+button('adopt',t('采用建议','Use plan'))+'</div></div>'+
    '<p data-lg-missing class="lg-note"></p>'+
    '<div class="lg-mode">'+button('legacy',t('运费合计','Single estimate'))+button('detail',t('分段核算','Itemized costs'))+'</div>'+
    '<div data-lg-detail>'+
      '<label class="lg-unit"><input type="checkbox" data-lg-unit><span></span></label>'+
      '<div class="lg-step"><h4><span>1</span>'+newTitle+'</h4><div class="od-compare" hidden></div><div class="lg-inputs">'+
        field('air',t('空运（元/件）','Air (CNY/unit)'))+field('sea',t('海运（元/件）','Sea (CNY/unit)'))+
        field('airQty',t('混发中空运件数','Units by air in split'),'1',1)+'</div>'+
        '<div class="lg-routes">'+routes.map(key=>'<button type="button" data-lg-route="'+key+'"><strong>'+modes[key]+'</strong><span></span><small></small></button>').join('')+'</div>'+
        '<p data-lg-split class="lg-note"></p></div>'+
      '<div class="lg-step"><h4><span>2</span>'+pricing+'</h4>'+
        '<div class="lg-inputs">'+field('days',t('本批预计存放（天）','New stock stay (days)'),'1')+
        field('age',t('现货平均库龄（天）','Current stock age (days)'),'1')+
        field('volume',t('单件体积（m³）','Unit volume (m³)'),'any',0.000001)+
        field('weight',t('单件计费重（磅）','Billable weight (lb)'),'any',0.0001)+
        field('carton',t('每箱件数','Units per carton'),'1',1)+
        field('usdFx',t('元 / 美元','CNY / USD'),'any',0.0001)+
        field('daily',t('仓租（元/件/天）','CNY/unit/day'),'any')+
        field('monthly',t('仓租（元/m³/月）','CNY/m³/month'),'any')+
        field('freeDays',t('免租天数','Free days'),'1')+
        field('receiving',t('入库（元/件）','Receiving (CNY/unit)'))+
        field('dispatch',t('出库（元/件）','Handling (CNY/unit)'))+'</div>'+
        '<p class="lg-note lg-warn" data-lg-weight></p>'+
        '<dl>'+metric('receiving',t('单件入库','Receiving/unit'))+metric('storage',t('单件仓租','Storage/unit'))+metric('dispatch',t('单件出库','Handling/unit'))+'</dl></div>'+
      '<div class="lg-step"><h4><span>3</span>'+lastMile+'</h4><div data-lg-delivery></div></div>'+
      '<div class="lg-exposure"><h4>'+t('库存压力','Stock exposure')+'</h4>'+
      '<dl>'+metric('shortage',t('到货前缺口（件）','Peak shortfall'))+metric('excess',t('到齐后积压天数','Excess days on arrival'))+metric('capital',t('在库占资估算','Stock capital'))+metric('rent',t('现货未来 30 天租金','30-day storage'))+'</dl>'+
      '<p class="lg-note" data-lg-pressure></p></div>'+
    '</div>';

  const priceLabels={receiving:t('散箱入库 / 箱','Inbound / carton'),lb1:'≤ 1 lb',lb2:'1–2 lb',lb3:'2–3 lb',lb5:'3–5 lb',
    d91:t('91–150 天','Days 91–150'),d151:t('151–180 天','Days 151–180'),d181:t('181–240 天','Days 181–240'),d241:t('241 天起','Day 241+')};
  const ratesMarkup=Object.keys(shipolaRates).map(k=>{
    const unit=k.startsWith('d')?t('（$/m³/天）',' ($/m³/day)'):k.startsWith('lb')?t(' 出库 / 单',' / order'):'';
    return field('rate-'+k,priceLabels[k]+unit);
  }).join('');
  $('[data-lg-weight]').insertAdjacentHTML('beforebegin','<details class="lg-prices"><summary>'+t('调整费率（美元）','Edit rates (USD)')+'</summary>'+
    '<div class="lg-inputs">'+ratesMarkup+'</div>'+button('rates',t('恢复默认费率','Reset rates'))+'</details>');
  $('[data-lg-delivery]').innerHTML='<div class="lg-delivery-rows"><div class="lg-delivery-row"><span>'+t('本地陆运','Ground')+'</span>'+
    field('groundPct',t('订单占比（%）','Orders (%)'))+field('ground',t('元 / 单','CNY / order'))+'</div>'+
    '<div class="lg-delivery-row"><span>'+t('加急空运','Express air')+'</span>'+field('expressPct',t('订单占比（%）','Orders (%)'))+
    field('express',t('元 / 单','CNY / order'))+'</div></div><p class="lg-note" data-lg-average></p>';
  $('[data-lg="expressPct"]').max='100';
  $('[data-lg="groundPct"]').max='100';
  const compare=mountFreightComparison($('.od-compare'),t);
  const stock=$('[data-lg-stock]'), checkbox=$('[data-lg-unit]');
  const fields=[...root.querySelectorAll('[data-lg]')];
  function write(input,value) {
    if (view.getRootNode().activeElement!==input) input.value=value??'';
  }
  const share = x=>readNumber(x)!==null && +x<=100 ? +(100-x).toFixed(2) : '';
  const product = window.Integration.catalog().find(item=>item.id===productId);
  const current = () => rows.find(r=>stockKey(r)===state.selection[book]);
  const manual = () => stockKey({book,productId,variantId:null,warehouseId:null});
  function choose(key) {
    state.selection[book]=key;
    const target=current();
    stockRow=target?.unlinked ? null : target;
    lane=trialLane(target);
    const activeKey=target ? stockKey(target) : manual();
    if(!state.profiles[activeKey]) {
      // 同规格跨仓沿用相同的模拟包装，避免切仓后商品计费重随机改变。
      const packageKey=lane?stockKey({...target,warehouseId:'WH-LA'}):activeKey;
      const defaults=product?.demo ? sampleProfile(packageKey,product.sku,+draft.qty,stockRow?.plan)
        : {method:'sea',basis:'shipola',expressPct:0,rates:{...shipolaRates}};
      state.profiles[activeKey]={...defaults,...lane?.warehouse,legacy:!!state.legacy,simulated:!!product?.demo,
        carrier:lane ? carriers[0].id : undefined};
    }
    p=state.profiles[activeKey];
    if(lane && !carriers.some(c=>c.id===p.carrier)){
      // 旧草稿没有运输商。将先前录入的单价保留为第一家运输商的覆盖值。
      p.carrier=carriers[0].id;
      p.overrides={[p.carrier]:{air:p.air,sea:p.sea}};
    }
    // 仓点决定计费方式。旧草稿只补缺失的费率，保留已编辑的金额和空值。
    if(lane) {
      p.basis=lane.warehouse.basis;
      for(const [field,value] of Object.entries(lane.warehouse))p[field]??=value;
    } else if(market && market!=='US' && p.basis==='shipola') {
      p.basis='volume';
      const localRates=trialLane({book:'trial',warehouseId:marketDestinations(market)[0]})?.warehouse;
      if(p.simulated && localRates)for(const [field,value] of Object.entries(localRates))p[field]??=value;
    }
    p.rates??={...shipolaRates};
    stock.value=activeKey;
    for(const input of fields){
      const k=input.dataset.lg;
      write(input,k.startsWith('rate-')?p.rates[k.slice(5)]:k==='groundPct'?share(p.expressPct):p[k]);
    }
  }
  function refresh(target) {
    book=window.FCWarehouseBook?.mode() || 'own';
    rows=stockOptions(window.FCWarehouseWorkspace?.costRows(productId)||[],book,productId,market,product?.demo);
    const fromStock=target && rows.find(r=>stockKey(r)===stockKey(target));
    const selected=state.selection[book];
    const options=rows.map(r=>{
      const zone=trialLane(r);
      const warehouse=r.unlinked ? t(...zone.city)+t('仓 · 仅试算',' warehouse · estimate only') : r.warehouseName;
      return new Option([zone && t(...zone.region),warehouse,r.sku,r.spec].filter(Boolean).join(' · '),stockKey(r));
    });
    options.push(new Option(t('独立试算 · 不关联库存','Standalone · no stock link'),manual()));
    if (stock.length!==options.length || options.some((o,i)=>stock.options[i]?.value!==o.value || stock.options[i]?.text!==o.text))stock.replaceChildren(...options);
    const first=rows.find(r=>trialLane(r)) || (rows.length===1 && !selected ? rows[0] : null);
    const initial=first ? stockKey(first) : manual();
    const restored=current() || selected===manual() ? selected : initial;
    choose(fromStock ? stockKey(fromStock) : restored);
    stock.setAttribute('aria-label',book==='trial'?t('试销仓库和规格','Trial warehouse and SKU'):t('自有仓库和规格','Own warehouse and SKU'));
  }
  function setLayout() {
    const ref=p.basis==='shipola';
    $('[data-lg-detail]').hidden=p.legacy;
    for(const key of ['legacy','detail'])$('[data-lg-action="'+key+'"]').setAttribute('aria-pressed',String(key==='legacy'?p.legacy:!p.legacy));
    freight.hidden=!p.legacy;
    for(const input of freight.querySelectorAll('input')) input.disabled=!p.legacy;
    setting('weight',!ref && !lane);
    setting('carton',!ref);
    setting('age',!ref || !row);
    setting('usdFx',!ref || currency==='USD');
    setting('volume',!lane && p.basis==='piece');
    setting('daily',p.basis!=='piece');
    setting('monthly',p.basis!=='volume');
    for(const k of ['receiving','dispatch','freeDays'])setting(k,ref);
    $('.lg-prices').hidden=!ref;
  }
  function calculate(unit,offer) {
    row=stockRow;
    if(lane){
      const q=freightQuote(lane,p.carrier,p);
      p.air=q.air;
      p.sea=q.sea;
      for(const key of ['air','sea'])write($('[data-lg="'+key+'"]'),p[key]);
      if(row && !p.legacy){
        const {air,sea}=transit(lane,p.carrier);
        const params={...row.params,air,sea};
        row={...row,params,plan:window.FCWarehouseWorkspace.recommend(row.balance,params,row.arrivals)};
      }
    }
    setLayout();
    const one=[t('件','unit'),t('个','piece')].includes(unit);
    unitToken=JSON.stringify([draft.selected,offer]);
    // 未确认的计价单位只允许样品使用明示的 1:1 试算假设。
    unitOK=one || (p.check?.token===unitToken ? p.check.accept : p.simulated);
    $('.lg-unit').hidden=one;
    checkbox.checked=unitOK;
    $('.lg-unit span').textContent=t('暂按一个采购单位对应一个销售包装试算，请核实换算。','Assume one purchase unit per saleable pack. Verify the conversion.');
    const {saved,check,overrides,...inputs}=p;
    activeRates={...inputs,usdFx:currency==='USD'?draft.fx:p.usdFx,delivery:deliveryCost(p.ground,p.express,p.expressPct)};
    calc=estimateLogistics(activeRates,draft.qty,row);
    if(p.legacy)return undefined;
    return unitOK ? calc.fulfillment : {inbound:null,receiving:null,dispatch:null,storage:null,delivery:null};
  }


  function render(result,unitPrice) {
    const b=row?.balance, plan=row?.plan;
    $('.lg-stock').hidden=!row;
    $('[data-lg-missing]').hidden=!!row;
    $('[data-lg-missing]').textContent=t('未关联库存','No linked stock');
    $('[data-lg-action="locate"]').textContent=row?t('查看该库存 ↗','View stock ↗'):t('仓储管理 ↗','Warehouse ↗');
    if(row) {
      out('onHand',num(b.known?b.onHand:null));
      out('available',num(b.known?b.available:null));
      out('cover',num(plan.cover));
      out('inbound',num(row.arrivals.reduce((n,x)=>n+x.qty,0)));
      const recommend=plan.total>0;
      const msg= recommend
        ? t('建议补 '+plan.total+' 件 · 空运 '+plan.airUnits+' / 海运 '+plan.seaUnits,
            'Replenish '+plan.total+' · '+plan.airUnits+' air / '+plan.seaUnits+' sea')
        : calc.rate===0 ? t('近 7 天无销量，留意积压。','No sales in 7 days. Review slow-moving stock.')
        : plan.total===0 ? t('当前无需补货。','No replenishment needed.')
        : t('补货待核，检查分仓销量、制作周期和目标量。','Review sales, production time and stock target.');
      $('[data-lg-plan]').textContent=msg;
      $('[data-lg-action="adopt"]').hidden=!recommend;
      $('[data-lg-action="adopt"]').disabled=!unitOK;
    }
    summary.textContent=p.legacy ? t('切换分段核算','Use itemized costs') :
      t('发货与仓储 / 件','Shipping & storage / unit')+'   '+(unitOK?amount(calc.total):'—');
    if(p.legacy)return;
    compare(lane,p,draft.qty,unitOK);
    const days=n=>Number.isFinite(n)?num(n)+t(' 天',' d'):'—';
    const deficit=n=>n===0?t('无缺口','No shortfall'):Number.isFinite(n)?t('缺 '+n+' 件',n+' short'):t('缺口待核','Unknown shortage');
    for(const method of routes) {
      const btn=$('[data-lg-route="'+method+'"]');
      const opt=method===p.method ? calc : estimateLogistics({...activeRates,method},draft.qty,row);
      btn.setAttribute('aria-pressed',String(p.method===method));
      btn.querySelector('span').textContent=amount(opt.fulfillment.inbound)+t(' / 件',' / unit');
      const profit=unitOK ? quickCost(unitPrice,{...draft,fulfillment:opt.fulfillment})?.afterPromotion : null;
      btn.querySelector('small').textContent=(row?deficit(unitOK?opt.shortage:null)+' · ':'')+t('每件利润 ','Profit/unit ')+amount(profit);
    }
    const invalid=calc.airQty===null || calc.seaQty===null;
    const arrival=plan && Number.isFinite(plan.airDays)
      ? [calc.airQty && modes.air+' '+days(plan.airDays),calc.seaQty && modes.sea+' '+days(plan.seaDays)].filter(Boolean).join(' · ') : '';
    const summaryLines=[];
    if(!lane && !invalid)summaryLines.push(t('空运 '+calc.airQty+' 件 · 海运 '+calc.seaQty+' 件',calc.airQty+' air / '+calc.seaQty+' ocean'));
    if(arrival)summaryLines.push(t('到仓（含制作）','Arrival incl. production · ')+arrival);
    $('[data-lg-split]').classList.toggle('lg-warn',invalid);
    $('[data-lg-split]').textContent=invalid && p.method!=='split' ? t('请填写有效的首批数量。','Enter a valid batch size.')
      : invalid ? t('混发空运件数须为正整数，且小于首批数量。','For a split, use whole air units between 1 and batch size minus 1.')
      : summaryLines.join(' · ');
    const f=calc.fulfillment;
    for(const k of ['receiving','storage','dispatch'])out(k,amount(f[k]));
    const issues=[];
    if(p.basis==='shipola'){
      if(+p.weight>5)issues.push(t('出库超过 5 磅报价范围。','Dispatch exceeds the 5 lb rate card.'));
      if(Math.min(+p.carton,Math.max(calc.airQty,calc.seaQty))*p.weight>100)issues.push(t('单箱超过 100 磅，请减小装箱量。','Over 100 lb per carton. Reduce the carton count.'));
    }
    $('[data-lg-weight]').textContent=issues.join(' ');
    $('[data-lg-average]').textContent=t('加权配送费 ','Weighted delivery ')+amount(f.delivery)+t(' / 单',' / order');
    $('.lg-exposure').hidden=!row;
    if(!row)return;
    out('shortage',unitOK?num(calc.shortage):'—');
    out('excess',calc.rate===0?t('无动销','No sales'):num(unitOK?excessDays(row,calc):null));
    out('capital',amount(unitOK && b.known && Number.isFinite(result?.landed)?b.onHand*result.landed:null));
    out('rent',amount(calc.monthlyRent));
    const info=[];
    if(calc.rate===null)info.push(t('缺少分仓销量','Missing sales by warehouse'));
    else if(!calc.rate)info.push(t('近 7 天无销量','No sales in 7 days'));
    else {
      info.push(t('近 7 天日均 '+num(calc.rate)+' 件','7-day average '+num(calc.rate)+' units/day'));
      if(Number.isFinite(excessDays(row)))info.push(t('当前积压 '+days(excessDays(row)),'Current excess '+days(excessDays(row))));
      if(unitOK && Number.isFinite(calc.extraDays))info.push(t('本批增加 '+days(calc.extraDays),'Added cover '+days(calc.extraDays)));
    }
    $('[data-lg-pressure]').textContent=info.join(' · ');
  }

  stock.addEventListener('change',()=>{choose(stock.value);changed();});
  checkbox.addEventListener('change',()=>{p.check={token:unitToken,accept:checkbox.checked};changed();});
  root.addEventListener('input',event=>{
    const input=event.target, key=input.dataset.lg;
    if (!key)return;
    const value=input.validity.valid ? input.value : '';
    if(lane && (key==='air'||key==='sea')){
      p.overrides ??= {};
      (p.overrides[p.carrier] ??= {})[key]=value;
    } else if(key.startsWith('rate-'))p.rates[key.slice(5)]=value;
    else if(key==='groundPct' || key==='expressPct') {
      p.expressPct=key==='groundPct'?share(value):value;
      write($('[data-lg="expressPct"]'),p.expressPct);
      write($('[data-lg="groundPct"]'),share(p.expressPct));
    } else p[key]=value;
    changed();
  });
  summary.addEventListener('click',()=>{
    if(p.legacy){p.legacy=false;changed();}
    root.scrollIntoView({block:'start'});
  });
  root.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(!button)return;
    const action=button.dataset.lgAction;
    if(action==='locate'){
      if(row)window.FCWarehouseWorkspace.locate(row);
      else window.Integration.show('warehouse','flow');
      return;
    }
    if(lane && carriers.some(c=>c.id===button.dataset.carrier)) {
      p.carrier=button.dataset.carrier;
    } else if(lane && action==='restore-freight'){
      delete p.overrides?.[p.carrier];
    } else if(action==='adopt' && row?.plan.total>0 && unitOK){
      const {total,airUnits,seaUnits}=row.plan;
      draft.qty=total;
      p.method=airUnits && seaUnits ? 'split' : airUnits?'air':'sea';
      if(p.method==='split') {
        p.airQty=airUnits;
        write($('[data-lg="airQty"]'),p.airQty);
      }
      p.legacy=false;
    } else if(action==='rates'){
      p.rates={...shipolaRates};
      for(const k in shipolaRates)write($('[data-lg="rate-'+k+'"]'),shipolaRates[k]);
    } else if(action==='legacy' || action==='detail') p.legacy=action==='legacy';
    else if(routes.includes(button.dataset.lgRoute))p.method=button.dataset.lgRoute;
    else return;
    changed();
  });

  function prepareSave(result) {
    if(!p.legacy){
      for(const input of fields) {
        if(input.disabled || (input.dataset.lg.startsWith('rate-') && p.basis!=='shipola'))continue;
        if(!input.checkValidity()){
          if(input.closest('details'))input.closest('details').open=true;
          input.reportValidity();
          return false;
        }
      }
      if(p.method==='split' && calc.airQty===null) {
        const input=$('[data-lg="airQty"]');
        input.setCustomValidity(t('请填写少于本批数量的空运件数。','Air units must be less than the batch size.'));
        input.reportValidity();input.setCustomValidity('');return false;
      }
      p.saved={...activeRates,rates:{...p.rates},qty:draft.qty,landed:unitOK?result?.landed??null:null};
    } else delete p.saved;
    return true;
  }
  return {refresh,calculate,render,prepareSave};
}
