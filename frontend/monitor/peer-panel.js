/* Market observations are scoped by the product's catalog identity. */
window.FlowMonitorPeers = (() => {
  'use strict';
  const escape = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const productName = p => window.FlowMonitorData?.productLabel?.(p) || window.UII18n?.productName?.(p.id,p.name) || p.name;
  const en = () => (window.UII18n?.locale || '').startsWith('en');
  const text = (zh,english) => en() ? english : window.UII18n?.translate?.(zh) || zh;
  function verifiedKey(item) {
    if (!item || !item.demo) return null;
    if (item.sourceKey === 'original') return item.id;
    const sample = window.FCproducts?.find(p => item.id === 'flow:' + p.id && item.flowId === p.id);
    return sample?.id || null;
  }
  function dataset() { return window.FlowPeerSnapshots || {byProduct:{},sources:{}}; }
  function link(value) {
    if (!value) return '';
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
    } catch { return ''; }
  }
  const available = n => typeof n === 'number' && Number.isFinite(n) && n >= 0;
  const count = n => new Intl.NumberFormat(en()?'en-US':'zh-CN').format(n);
  const comparable = p => p.metric?.key === 'monthly_purchase_floor' ? p.metric.value : p.purchaseSignal;
  const scopeMatch = (value, selected) => !selected || selected === 'all' || String(value || '').toLowerCase() === String(selected).toLowerCase();
  function snapshot(subject, {market,platform,verified=[],usReference=false,example=false}) {
    if(example){
      const peers=verified.filter(p=>p.productId===subject?.id&&p.demo===true&&scopeMatch(p.platform,platform));
      return {productId:subject?.id,market,platform,peers,example:true};
    }
    const key = verifiedKey(subject);
    const group = key && Object.hasOwn(dataset().byProduct,key) ? dataset().byProduct[key] : null;
    const saved = verified.filter(p=>subject && p.productId===subject.id && p.decision==='confirmed' && p.demo!==true && p.mode!=='demo' && p.name)
      .map(p=>({id:p.asin || p.id, recordId:p.id, name:p.name, platform:p.platform, market:p.market, sourceUrl:link(p.sourceUrl || p.url),
        price:available(p.price)?p.price:null, currency:p.currency, asOf:(p.observedAt || p.updatedAt || '').slice(0,10) || null}));
    const requestedScope = {market:market || null,platform:platform || 'all'};
    if(usReference){market='US';platform='Amazon';}
    const peers = [...saved,...(group?.peers || [])].filter(p => scopeMatch(p.market,market) && scopeMatch(p.platform,platform));
    const seen = new Set();
    return {productId:subject?.id || null, market:market || null, platform:platform || 'all', requestedScope, usReference,
      peers:peers.filter(p=>{const id=JSON.stringify([p.market,p.platform,p.id]);if(seen.has(id))return false;seen.add(id);return true;})};
  }
  const scopes = items => [...new Set(items.filter(Boolean))].join(' · ');
  function marketplace(p) {
    const markets = {US:text('美国站','US'), GB:text('英国站','UK'), SG:text('新加坡站','Singapore')};
    return [p.platform,markets[p.market] || p.market].filter(Boolean).join(' ');
  }
  function metricConfig(rows) {
    const currencies = [...new Set(rows.filter(p=>available(p.price)).map(p=>p.currency).filter(c=>typeof c==='string' && /^[A-Z]{3}$/.test(c)))];
    return [
      ['purchases',text('近月购买档位','Monthly purchases'),comparable,v=>count(v)+'+'],
      ...(currencies.length===1 ? [['price',text('价格','Price'),p=>p.currency===currencies[0]?p.price:null,
        v=>new Intl.NumberFormat(en()?'en-US':'zh-CN',{style:'currency',currency:currencies[0],currencyDisplay:'code'}).format(v)]] : []),
      ['reviews',text('评论数','Reviews'),p=>p.reviews,count],
      ['rating',text('评分','Rating'),p=>p.rating,v=>v.toFixed(1)+' / 5']
    ].filter(([, ,get])=>rows.some(p=>available(get(p))));
  }
  function activityList(peer,number,activities){
    const rows=activities.filter(row=>
      row.productId===peer.productId && row.competitorId && [peer.id,peer.recordId].includes(row.competitorId)
      && (!row.platform||!peer.platform||row.platform===peer.platform)
      && (!row.market||!peer.market||row.market===peer.market)
    ).sort((a,b)=>String(a.start||a.checkedAt||'').localeCompare(String(b.start||b.checkedAt||'')) || String(a.id).localeCompare(String(b.id)));
    if(!rows.length)return '';
    const labels=window.FlowMonitorCharts.activityTypes();
    const buttons=rows.map((row,i)=>{
      const start=String(row.start||row.checkedAt||'').slice(0,10);
      const end=String(row.end||'').slice(0,10);
      const compact=start&&end&&start.slice(0,4)===end.slice(0,4);
      const dates=start&&end&&start!==end?(compact?start.slice(5).replace('-','/')+'–'+end.slice(5).replace('-','/'):start+' – '+end):start||end||text('日期待补充','Date unavailable');
      const type=Object.hasOwn(labels,row.type)?labels[row.type]:row.type||text('活动','Activity');
      const body='<span class="fc-peer-code">#'+number+'-'+escape(String(row.sequence||i+1).padStart(2,'0'))+'</span> '+escape(dates)+' · '+escape(type);
      return row.id?'<button type="button" data-fc-peer-activity="'+escape(row.id)+'" data-fc-peer-platform="'+escape(row.platform)+'">'+body+'</button>':'<span>'+body+'</span>';
    });
    return '<small class="fc-peer-activity-list">'+buttons.join('')+'</small>';
  }
  function render({subject, market, platform, metric, subjects, verified, usReference=false,example=false,activities=[]}) {
    const {peers} = snapshot(subject, {market,platform,verified,usReference,example});
    const subjectText = subject && (productName(subject));
    const picker = subjects?.length ? '<label class="fc-peer-subject"><span>'+text('对照商品','Compare product')+'</span><select data-fc-peer-subject>'+
      (!subject?'<option value="">'+text('选择商品','Choose a product')+'</option>':'') + subjects.map(p=>'<option value="'+escape(p.id)+'" '+(p.id===subject?.id?'selected':'')+'>'+escape(productName(p))+'</option>').join('')+'</select></label>' : '';
    const header = '<header class="fc-peer-header"><div><h2>'+text('同类竞品','Comparable products')+'</h2>'+
      (!picker && subjectText ? '<p>'+escape(subjectText)+'</p>':'')+'</div>'+picker+'</header>';
    if (!peers.length) {
      const conditions = [subjectText, market, platform && platform!=='all'?platform:null].filter(Boolean).join(' · ');
      const canShowUS=!(window.FCStoreListings && platform==='TikTok') && subject && snapshot(subject,{market:'US',platform:'Amazon',verified}).peers.length>0;
      return '<section class="fc-card fc-peer-panel" data-fc-peer-area>'+header+'<div class="fc-peer-empty">'+
        (subject ? escape(conditions)+'<small>'+text('暂无匹配的竞品观察记录','No matched product observations')+'</small>' :text('选择商品后查看同类竞品','Choose a product to see its peers'))+
        (canShowUS?'<button type="button" data-fc-peer-reference="us">'+text('查看 Amazon 美国站参考','View Amazon US reference')+'</button>':'')+'</div></section>';
    }
    const fields = metricConfig(peers), field = fields.find(f=>f[0]===metric) || fields[0];
    const max = field ? (field[0]==='rating' ? 5 : Math.max(1,...peers.map(field[2]).filter(available))) : 1;
    const rows = [...peers];
    if (field) rows.sort((a,b)=>(available(field[2](b))?field[2](b):-1)-(available(field[2](a))?field[2](a):-1));
    const controls = fields.length ? '<div class="fc-peer-controls" role="group" aria-label="'+text('竞品对比指标','Comparison metric')+'">'+
      fields.map(([k,label])=>'<button type="button" data-fc-peer-metric="'+k+'" aria-pressed="'+(field?.[0]===k)+'">'+label+'</button>').join('')+'</div>':'';
    const dates = new Set(peers.map(p=>p.asOf || '').filter(Boolean));
    const sourceInfo = scopes([scopes(peers.map(marketplace)), dates.size === 1 ? [...dates][0] : '',
      peers.some(p=>p.sourceId)?text('历史快照','Historical snapshot'):example?'':text('来源记录','Recorded observations'),
      activities.some(a=>a.demo)?text('活动示例','Sample activities'):'']);
    const sources = [...new Set(peers.map(p=>p.sourceId).filter(Boolean))].map(id=>dataset().sources[id]).filter(Boolean);
    const footer = sources.map(s=>{
      const label=s.license&&s.label.endsWith(' · '+s.license)?s.label.slice(0,-s.license.length-3):s.label;
      const name=link(s.url)?'<a href="'+escape(link(s.url))+'" target="_blank" rel="noopener noreferrer">'+escape(label)+'</a>':escape(label);
      const license=link(s.licenseUrl) && s.license?'<a href="'+escape(link(s.licenseUrl))+'" target="_blank" rel="noopener noreferrer">'+escape(s.license)+'</a>':'';
      return [name,s.author && !String(s.label).toLowerCase().includes(String(s.author).toLowerCase())?escape(s.author):'',license].filter(Boolean).join(' · ');
    }).join(' · ');
    const list = rows.map(p=>{
      const peerNumber=String(example?p.number:peers.indexOf(p)+1).padStart(2,'0');
      const history=activityList({...p,productId:subject?.id},peerNumber,activities);
      const v=field?.[2](p), href=link(p.sourceUrl), image=link(p.imageUrl);
      const title=example&&!p.sourceId?text('演示竞品 ','Sample competitor ')+peerNumber:en()?(p.title || p.name):(p.name || p.title);
      const name=href?'<a href="'+escape(href)+'" target="_blank" rel="noopener noreferrer" title="'+escape(p.title || title)+'">'+escape(title)+'</a>':'<strong>'+escape(title)+'</strong>';
      const photo=image?'<img loading="lazy" decoding="async" referrerpolicy="no-referrer" alt="" src="'+escape(image)+'">':'';
      const annotation = example&&!p.sourceId?(p.platform==='TikTok'?'TikTok Shop':p.platform):[platform==='all'&&window.FCStoreListings?p.platform:'',activities.length?'#'+peerNumber:'',p.id,dates.size>1?p.asOf:''].filter(Boolean).join(' · ');
      return '<li'+(history?' class="fc-peer-with-activity"':'')+'><div class="fc-peer-item">'+(photo?'<span class="fc-peer-photo">'+photo+'</span>':'')+'<div class="fc-peer-name">'+name+'<small>'+escape(annotation)+'</small></div></div>'+
        (field?'<div class="fc-peer-track" aria-hidden="true"><i style="width:'+(available(v)?Math.max(0,Math.min(100,100*v/max)):0)+'%"></i></div><b class="fc-peer-value">'+
        (available(v)?escape(field[3](v)) :'—')+'</b>':'')+history+'</li>';
    }).join('');
    const note=field?.[0]==='purchases'?text('购买档位取商品页披露的近一个月购买量下限。','Purchase bands show the monthly minimum reported on the listing.'):'';
    const back=usReference?'<button type="button" data-fc-peer-reference="current">'+text('返回当前站点筛选','Return to selected market')+'</button>':'';
    return '<section class="fc-card fc-peer-panel" data-fc-peer-area>'+header+back+
      '<div class="fc-peer-toolbar"><span>'+escape(sourceInfo)+'</span>'+controls+'</div><ul class="fc-peer-list" aria-label="'+text('竞品观察','Peer observations')+'">'+list+
      '</ul><footer>'+escape(note)+(note && footer?' ':'')+footer+'</footer></section>';
  }
  return {verifiedKey,snapshot,render};
})();
