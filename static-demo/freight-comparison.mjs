import {carriers,freightQuote,portSource} from './freight-lanes.mjs';
import {shipment} from './logistics-math.mjs';

const yuan=new Intl.NumberFormat('zh-CN',{style:'currency',currency:'CNY'});
const price=value=>value==null||value===''||!Number.isFinite(+value)?'—':yuan.format(+value);

export function mountFreightComparison(el,t) {
  const link=(url,label)=>'<a href="'+url+'" target="_blank" rel="noopener noreferrer">'+label+' ↗</a>';
  const name=t('运输商','Forwarder');
  const air=t('空运 / 件','Air / unit');
  const sea=t('海运 / 件','Ocean / unit');
  const total=t('本批头程','Batch freight');
  const buttons=carriers.map(c=>'<button type="button" data-carrier="'+c.id+'" aria-pressed="false">'+
    '<span class="od-company"><strong>'+c.name+'</strong><small></small></span>'+
    '<span class="od-leg"><em>'+air+'</em><b></b><small></small></span>'+
    '<span class="od-leg"><em>'+sea+'</em><b></b><small></small></span>'+
    '<span class="od-total"><em>'+total+'</em><b></b><small></small></span></button>').join('');
  el.innerHTML='<div class="od-trip"><strong data-od-title></strong><small data-od-qty></small></div>'+
    '<div class="od-list" role="group" aria-label="'+t('比较运输商','Compare forwarders')+'">'+
    '<div class="od-columns"><span>'+name+'</span><span>'+air+'</span><span>'+sea+'</span><span>'+total+'</span></div>'+buttons+'</div>'+
    '<div class="od-more"><details><summary>'+t('计费依据与询价','Pricing and quote links')+'</summary>'+
    '<p data-od-math></p>'+
    '<div class="od-links">'+carriers.map(c=>link(c.url,c.name)).join('')+'</div><div class="od-links" data-od-sources></div></details>'+
    '<button type="button" data-lg-action="restore-freight">'+t('恢复默认运价','Reset rates')+'</button></div>';
  const rows=[...el.querySelectorAll('[data-carrier]')];
  const sources=el.querySelector('[data-od-sources]');
  let previous;
  return (lane,p,qty,unitOK)=>{
    el.hidden=!lane;
    if(!lane)return;
    if(previous!==lane){
      el.querySelector('[data-od-title]').textContent=t('深圳 → ','Shenzhen → ')+t(...lane.city)+t('仓',' warehouse');
      sources.innerHTML=link('https://www.dhl.com/cn-zh/home/global-forwarding/freight-forwarding-education-center/calculating-chargeable-weights.html',t('计费重说明','Billable weight'))+
        link(portSource,t('盐田港航线','Yantian services'))+
        link(lane.benchmark,t('市场运价参考','Market reference'))+link(lane.location,t('仓点参考','Warehouse network'));
      previous=lane;
    }
    const day=n=>n+t(' 天',' d');
    for(const button of rows) {
      const {carrier:id}=button.dataset,active=id===p.carrier, route=lane.services[id];
      const q=freightQuote(lane,id,p);
      const result=shipment({method:p.method,airQty:p.airQty,air:q.air,sea:q.sea},qty);
      const cost=result.inbound;
      const valid=unitOK && cost!==null && Number.isSafeInteger(+qty) && +qty>0;
      button.setAttribute('aria-pressed',String(active));
      const cells=button.children;
      cells[0].querySelector('small').textContent=q.manual?t('手填运价','Edited rate'):'';
      const line=(cell,text,sub)=>{cell.querySelector('b').textContent=text;cell.querySelector('small').textContent=sub;};
      line(cells[1],price(q.air)+' · '+day(route.airDays),route.airPath);
      line(cells[2],price(q.sea)+' · '+day(route.seaDays),t(...route.seaPath));
      line(cells[3],valid?price(cost*qty):'—',valid?price(cost)+t(' / 件',' / unit'):t('待核算','Pending'));
      if(active) {
        el.querySelector('[data-od-qty]').textContent=result.airQty===null || result.seaQty===null
          ? t('请确认本批数量','Check batch quantities')
          : t('本批空运 '+result.airQty+' 件 · 海运 '+result.seaQty+' 件','Batch · '+result.airQty+' air / '+result.seaQty+' ocean');
        el.querySelector('[data-lg-action="restore-freight"]').hidden=!q.manual;
        const fmt=(n,precision)=>n==null?'—':+n.toFixed(precision);
        el.querySelector('[data-od-math]').textContent=t('默认单价 · 空运 ','Base rates · Air ')+fmt(q.airKg,4)+' kg × ¥'+route.kg+'/kg + ¥2'+
          t(' · 海运 ',' · Ocean ')+fmt(q.seaCbm,6)+' m³ × ¥'+route.cbm+'/m³ + ¥0.60';
      }
    }
  };
}
