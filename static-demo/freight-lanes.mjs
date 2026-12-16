// 仅作分票拼货试算。公司官网只用于询价，线路和单价均为模拟，并非承运承诺。
// 计价从深圳集货点开始，两种渠道分别送至同一仓。运输天数不含制作。
export const carriers = [
  {id:'dhl',name:'DHL Global Forwarding',url:'https://www.dhl.com/cn-zh/home/global-forwarding/mydhli/discover-quote-and-book.html'},
  {id:'kn',name:'Kuehne+Nagel',url:'https://www.kuehne-nagel.com/digital-services/mykn'},
  {id:'dsv',name:'DSV',url:'https://www.dsv.com/en/digital-solutions/mydsv/air'},
];
const shipbob='https://www.shipbob.com/shipbob-locations/';
const uk='https://product.shipbob.com/uk';
const freightos='https://www.freightos.com/routes/route/cn-shenzhen-guangdong/';
const amigo='https://www.freightamigo.com/en/blog/popular-route/shipping-from-shenzhen-to-';
export const portSource='https://www.yict.com.cn/service-vesselSchedule/vessel-schedule.html?locale=zh_CN';

// 费率单位为空运元/kg、海运元/m³。最后一段为仓库所在地区的陆运。
function service(airPath, airDays, kg, seaPath, seaDays, cbm) {
  return {airPath,airDays,kg,seaPath,seaDays,cbm};
}
function depot(monthly,freeDays,receiving,dispatch,ground,express) {
  return {basis:'volume',monthly,freeDays,receiving,dispatch,ground,express};
}
// 市场样本用于解释量级，货量、口岸及费用范围不同，不直接套用到单件试算。
export const lanes = {
  'WH-LA':{
    market:'US',region:['美西','US West'],city:['洛杉矶','Los Angeles'],
    location:'https://shipola.net/quote',benchmark:amigo+'united-states/',warehouse:{basis:'shipola'},
    reference:['FreightAmigo 2026 上半年深圳至美国空运参考为 US$3.5–8/kg，约 5–10 天。美西海运整柜约 18–25 天。','FreightAmigo, H1 2026, Shenzhen to US. Air US$3.5–8/kg in 5–10 days. West Coast FCL 18–25 days.'],
    services:{
      dhl:service('SZX → LAX',5,45.6,['盐田 → 洛杉矶港','Yantian → Los Angeles'],20,1260),
      kn:service('SZX → ICN → LAX',7,39,['盐田 → 长滩港','Yantian → Long Beach'],24,990),
      dsv:service('SZX → TPE → LAX',6,42,['盐田 → 洛杉矶港快线','Yantian → LA express'],17,1790),
    }
  },
  'WH-CHI':{
    market:'US',region:['美中','US Midwest'],city:['芝加哥','Chicago'],
    location:shipbob,benchmark:freightos+'us-chicago-il',warehouse:depot(168,30,1.1,7.2,29,68),
    reference:['Freightos 深圳至芝加哥参考，空运 100 kg 约 6–10 天，海运拼箱 1 m³ 约 42–57 天、US$1,015 起。','Freightos, Shenzhen to Chicago. 100 kg air in 6–10 days, 1 m³ LCL in 42–57 days from US$1,015.'],
    services:{
      dhl:service('SZX → ORD',6,56,['盐田 → 洛杉矶港 → 铁路','Yantian → LA → rail'],31,2250),
      kn:service('SZX → ICN → ORD',8,49,['盐田 → 塔科马港 → 铁路','Yantian → Tacoma → rail'],36,1920),
      dsv:service('SZX → ANC → ORD',7,53,['盐田 → 长滩港 → 卡车','Yantian → Long Beach → truck'],28,2580),
    }
  },
  'WH-NJ':{
    market:'US',region:['美东','US East'],city:['新泽西','New Jersey'],
    location:shipbob,benchmark:freightos+'us-newyork-ny',warehouse:depot(205,21,1.3,8,31,72),
    reference:['邻近口岸参考，Freightos 深圳至纽约空运 100 kg 约 6–10 天，海运拼箱 1 m³ 约 45–61 天、US$930 起。','Nearby gateway on Freightos, Shenzhen to New York. 100 kg air in 6–10 days, 1 m³ LCL in 45–61 days from US$930.'],
    services:{
      dhl:service('SZX → JFK',7,59,['盐田 → 纽约港','Yantian → New York'],40,2140),
      kn:service('SZX → ICN → JFK',9,52,['盐田 → 萨凡纳港 → 卡车','Yantian → Savannah → truck'],46,1880),
      dsv:service('SZX → ANC → EWR',8,56,['盐田 → 洛杉矶港 → 铁路','Yantian → LA → rail'],33,2860),
    }
  },
  'WH-MAN':{
    market:'GB',region:['英格兰西北','North West England'],city:['曼彻斯特','Manchester'],
    location:uk,benchmark:freightos+'gb-manchester',warehouse:depot(179,30,1.25,7.3,25,56),
    reference:['Freightos 深圳至曼彻斯特参考，空运 100 kg 约 6–10 天，海运拼箱 1 m³ 约 49–66 天、US$507 起。','Freightos, Shenzhen to Manchester. 100 kg air in 6–10 days, 1 m³ LCL in 49–66 days from US$507.'],
    services:{
      dhl:service('SZX → LHR',7,49,['盐田 → 费利克斯托港','Yantian → Felixstowe'],46,1950),
      kn:service('SZX → FRA → MAN',9,41,['盐田 → 鹿特丹港 → 利物浦港','Yantian → Rotterdam → Liverpool'],54,1610),
      dsv:service('SZX → DXB → MAN',8,45,['盐田 → 南安普顿港','Yantian → Southampton'],43,2220),
    }
  },
  'WH-BHX':{
    market:'GB',region:['英格兰中部','Midlands'],city:['伯明翰','Birmingham'],
    location:uk,benchmark:freightos+'gb-london',warehouse:depot(170,30,1.2,7.1,24,55),
    reference:['英国口岸参考，Freightos 深圳至伦敦空运 100 kg 约 6–10 天，海运拼箱 1 m³ 约 49–66 天、US$507 起。','UK gateway on Freightos, Shenzhen to London. 100 kg air in 6–10 days, 1 m³ LCL in 49–66 days from US$507.'],
    services:{
      dhl:service('SZX → LHR',6,48,['盐田 → 伦敦门户港','Yantian → London Gateway'],45,1820),
      kn:service('SZX → FRA → BHX',9,40,['盐田 → 费利克斯托港','Yantian → Felixstowe'],51,1580),
      dsv:service('SZX → DXB → BHX',8,44,['盐田 → 南安普顿港','Yantian → Southampton'],42,2090),
    }
  },
  'WH-SIN':{
    market:'SG',region:['新加坡东部','Singapore East'],city:['淡滨尼','Tampines'],
    location:'https://www.singpost.com/business/warehousing-fulfilment',benchmark:amigo+'singapore/',
    warehouse:depot(230,14,.85,5.2,18,32),
    reference:['FreightAmigo 深圳至新加坡港到港参考，空运约 1–4 天，海运约 4–11 天，未含清关和送仓。','FreightAmigo, Shenzhen to Singapore. Port to port, air 1–4 days and ocean 4–11 days. Excludes clearance and delivery.'],
    services:{
      dhl:service('SZX → SIN',2,31,['盐田 → 新加坡港','Yantian → Singapore'],9,820),
      kn:service('SZX → KUL → SIN',4,23,['盐田 → 巴生港 → 卡车','Yantian → Port Klang → truck'],12,660),
      dsv:service('SZX → BKK → SIN',3,27,['盐田 → 新加坡港快线','Yantian → Singapore express'],7,1050),
    }
  }
};

export function trialLane(ref) {
  return ref?.book==='trial' && Object.hasOwn(lanes,ref.warehouseId) ? lanes[ref.warehouseId] : null;
}
export function marketDestinations(market) {
  return Object.keys(lanes).filter(id=>lanes[id].market===market);
}
export function transit(lane,id) {
  const carrier=carriers.find(c=>c.id===id) || carriers[0];
  const service=lane?.services[carrier.id];
  return service ? {carrier:carrier.name,air:service.airDays,sea:service.seaDays} : null;
}
export function freightQuote(lane,id,p) {
  const {kg,cbm}=lane.services[id];
  const weight=Number(p.weight)*.45359237, volume=Number(p.volume);
  const valid=Number.isFinite(weight) && weight>0 && Number.isFinite(volume) && volume>0;
  const overrides=p.overrides?.[id] || {};
  const airKg=valid?Math.max(weight,volume*1000/6):null;
  const seaCbm=valid?Math.max(volume,weight/1000):null;
  const air=overrides.air ?? (valid ? +(airKg*kg+2).toFixed(2) : '');
  const sea=overrides.sea ?? (valid ? +(seaCbm*cbm+.6).toFixed(2) : '');
  return {air,sea,airKg,seaCbm,manual:Object.hasOwn(overrides,'air')||Object.hasOwn(overrides,'sea')};
}

// 无库存的样品也能试算本市场的仓配费用，但不为其伪造库存或动销。
export function stockOptions(rows,book,productId,market,simulate) {
  const options=rows.filter(row=>['overseas','platform'].includes(row.type) &&
    (!trialLane(row) || trialLane(row).market===market));
  if(book==='trial' && simulate) {
    for(const warehouseId of marketDestinations(market)) {
      if(!options.some(row=>row.warehouseId===warehouseId)){
        options.push({book,productId,warehouseId,variantId:null,unlinked:true});
      }
    }
  }
  return options;
}
