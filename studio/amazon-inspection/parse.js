// 只读解析商品页，不挂载 DOM、不执行脚本、不加载任何资源。
const markets = new Set(('com ca com.mx com.br co.uk ie de fr it es nl se com.be pl com.tr in ae sa eg co.za sg com.au co.jp').split(' ').map(t => 'amazon.' + t));
const shortDomains = new Set(['a.co', 'amzn.to', 'amzn.eu', 'amzn.asia', 'amzn.in']);
const asinOf = value => typeof value === 'string' && /^[a-z0-9]{10}$/i.test(value.trim()) ? value.trim().toUpperCase() : null;
const error = (code, message, status = 400) => Object.assign(new Error(message), {code, status});

export function parseAmazonUrl(input) {
  const bad = () => error('INVALID_AMAZON_URL', '请粘贴亚马逊商品详情页的 HTTPS 链接或官方短链接。');
  if (typeof input !== 'string' || input.length > 4096) throw bad();
  const raw = input.trim();
  // 先检查原始域名，避免 URL 标准化接受用户信息、端口、反斜杠或编码后的主机名。
  if (!/^https:\/\/[A-Za-z0-9.-]+\//i.test(raw) || /[\\\x00-\x1f\x7f]/.test(raw)) throw bad();
  let target;
  try { target = new URL(raw); } catch { throw bad(); }
  const {hostname, pathname} = target;
  if (shortDomains.has(hostname)) {
    const match = /^\/(?:d\/|dp\/|s\/)?[a-zA-Z0-9_-]{3,48}\/?$/.exec(pathname);
    if (!match) throw bad();
    return {market:null, asin:null, url:target.origin + pathname, short:true};
  }
  const market = hostname.replace(/^(?:www|m|smile)\./, '');
  if (!markets.has(market)) throw bad();
  const product = /^\/(?:[^/]+\/)?(?:dp|clp|gp\/product|gp\/aw\/d|gp\/offer-listing)\/([a-z0-9]{10})(?:\/|$)/i.exec(pathname);
  if (!product) throw bad();
  const asin = asinOf(product[1]);
  return {market, asin, url:'https://www.' + market + '/dp/' + asin, short:false};
}

const names = {amp:'&', lt:'<', gt:'>', quot:'"', apos:"'", nbsp:' ', ndash:'–', mdash:'—', rsquo:'’', lsquo:'‘', reg:'®', trade:'™', copy:'©', hellip:'…'};
function decode(text) {
  return text.replace(/&(#x[\da-f]+|#\d+|\w{2,12});/gi,(all,key) => {
    if (!key.startsWith('#')) return Object.hasOwn(names,key) ? names[key] : all;
    const n = key[1].toLowerCase()==='x' ? parseInt(key.slice(2),16) : Number(key.slice(1));
    return n>0 && n<=0x10ffff && !(n>=0xd800 && n<=0xdfff) ? String.fromCodePoint(n) : '';
  });
}
function plain(text, max = 2000) {
  if (typeof text !== 'string') return '';
  return decode(text.replace(/<[^<>]*>/g,' ')).replace(/[\s\u200b-\u200f\ufeff]+/g,' ').trim().slice(0,max);
}
function attr(tag, key) {
  const found = new RegExp('\\s' + key + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i').exec(tag);
  return found ? decode(found[1] ?? found[2] ?? found[3]) : '';
}
function section(html, id) {
  // 仅在已知商品区域内读文字。用同名标签深度处理嵌套 div。
  const start = new RegExp('<([a-z][a-z0-9]*)\\b[^<>]*?\\sid\\s*=\\s*["\']' + id + '["\'][^<>]*>', 'i').exec(html);
  if (!start) return '';
  const pos = start.index + start[0].length, body = html.slice(pos,pos+220000);
  const tags = new RegExp('</?'+start[1]+'\\b[^<>]*>','gi');
  let depth = 1;
  for (const match of body.matchAll(tags)) {
    depth += match[0][1] === '/' ? -1 : 1;
    if (!depth) return body.slice(0,match.index);
  }
  return '';
}
function jsonObjectAfter(text, key) {
  // 仅读取 JSON 对象，不求值 JS 表达式。Amazon 变体数据通常嵌入页面脚本中。
  const start = new RegExp('"' + key + '"\\s*:\\s*\\{').exec(text);
  if (!start) return null;
  const at = start.index + start[0].length - 1;
  let depth = 0, quoted = false;
  for (let i=at;i<Math.min(at+600000,text.length);i++) {
    const c=text[i];
    if (quoted && c==='\\') { i++; continue; }
    if (c==='"') quoted=!quoted;
    if (quoted) continue;
    if (c==='{') depth++;
    if (c==='}' && --depth===0) {
      try {return JSON.parse(text.slice(at,i+1));} catch {return null;}
    }
  }
  return null;
}
function productJson(html) {
  for (const m of html.matchAll(/<script\b[^<>]*type=["']application\/ld\+json["'][^<>]*>([^<]*)<\/script>/gi)) {
    if (m[1].length > 500000) continue;
    try {
      const data=JSON.parse(m[1]);
      const product=[data].flat().concat(data?.['@graph'] || []).find(x=>x?.['@type']==='Product');
      if (product) return product;
    } catch { /* 非 JSON 的结构化标签不读取。 */ }
  }
  return {};
}

// 不依赖浏览器 DOMParser。按顺序跳过注释、脚本和样式，未闭合时停止，避免反复扫描大文件。
function visibleMarkup(html) {
  const open=/<!--|<(script|style|noscript)\b[^<>]*>/gi;
  const parts=[];
  let from=0, match;
  while ((match=open.exec(html))) {
    parts.push(html.slice(from,match.index));
    const close=match[1] ? new RegExp('</'+match[1]+'\\s*>','gi') : /-->/g;
    close.lastIndex=open.lastIndex;
    if (!close.test(html)) return parts.join(' ');
    from=open.lastIndex=close.lastIndex;
  }
  parts.push(html.slice(from));
  return parts.join(' ');
}
function idsAndLabels(html, body) {
  const results = new Map();
  const add = (key, label) => {
    const id=asinOf(key);
    if (!id || results.get(id)?.label || (results.size>=500 && !results.has(id))) return;
    results.set(id, {asin:id,label:plain(label,160)});
  };
  const dimensions = jsonObjectAfter(html,'dimensionValuesDisplayData');
  const combinations = jsonObjectAfter(html,'asinVariationValues');
  const values = jsonObjectAfter(html,'variationValues');
  for (const [key, display] of Object.entries(dimensions || {})) {
    if (Array.isArray(display)) add(key,display.filter(v=>typeof v==='string').join(' / '));
  }
  for (const [key, indexes] of Object.entries(combinations || {})) {
    if (!indexes || typeof indexes!=='object') continue;
    const labels = Object.entries(indexes).map(([dimension,index])=>Array.isArray(values?.[dimension]) ? values[dimension][index] : null);
    add(key,labels.filter(v=>typeof v==='string').join(' / '));
  }
  const swatches = section(body,'twister') || section(body,'twisterPlus') ||
    ['variation_color_name','variation_size_name','variation_style_name'].map(k=>section(body,k)).join(' ');
  const hasDimensions = results.size>0;
  for (const [tag] of swatches.matchAll(/<(?:li|option|button)\b[^<>]*>/gi)) {
    const id=asinOf(attr(tag,'data-defaultasin') || attr(tag,'data-asin') || attr(tag,'value').split(',').pop());
    // 有明确的规格表时，选择器只补充缺失的名称，避免将推荐商品混入同组。
    if (!hasDimensions || results.has(id)) add(id,attr(tag,'title') || attr(tag,'aria-label'));
  }
  return [...results.values()];
}

export function parseAmazonHtml(html, url) {
  if (typeof html!=='string' || html.length > 12 * 1024 * 1024) throw error('PAGE_SIZE','商品网页过大，请换用商品链接。',413);
  if (/\/errors\/validateCaptcha|id=["']captchacharacters["']|<title>\s*(?:Robot Check|Amazon Captcha|Amazon Sign-In)|<form[^<>]+name=["']signIn["']/i.test(html)) {
    throw error('AMAZON_BLOCKED','亚马逊要求登录或验证，暂时无法读取商品。',502);
  }
  const body=visibleMarkup(html);
  const meta={};
  let canonical='';
  for (const [tag] of body.matchAll(/<(?:link|meta)\b[^<>]*>/gi)) {
    if (attr(tag,'rel').toLowerCase()==='canonical') canonical=attr(tag,'href');
    const key=attr(tag,'property') || attr(tag,'name');
    if (['og:url','og:title','og:description','description','og:brand'].includes(key)) meta[key]=attr(tag,'content');
  }
  const schema=productJson(html);
  const declared=canonical || meta['og:url'] || schema.url;
  const link = parseAmazonUrl(url || declared);
  if (link.short) throw error('SHORT_LINK','请用浏览器地址栏中的完整商品链接。');
  const pageLink=declared && /^https?:\/\//i.test(declared) ? parseAmazonUrl(declared) : null;
  if (pageLink && pageLink.market!==link.market) throw error('MARKET_CHANGED','商品页面与提交的链接站点不一致，请核对商品地址。',422);
  const parents=new Set(), current=new Set();
  for (const [tag] of body.matchAll(/<input\b[^<>]*>/gi)) {
    const key=attr(tag,'id') || attr(tag,'name');
    const id=asinOf(attr(tag,'value'));
    if (!id) continue;
    if (key==='ASIN') current.add(id);
    if (/^parent[_-]?asin$/i.test(key)) parents.add(id);
  }
  for (const m of html.matchAll(/["'](parent|current)_?asin["']\s*:\s*["']([A-Z0-9]{10})["']/gi)) {
    (m[1].toLowerCase()==='parent' ? parents : current).add(asinOf(m[2]));
    if (parents.size>1 && current.size>1) break;
  }
  const asin=(current.size===1 && current.values().next().value) || asinOf(schema.asin) || pageLink?.asin || link.asin;
  const title=plain(section(body,'productTitle') || schema.name || meta['og:title'],700);
  if (!title) throw error('NO_PRODUCT','页面没有可核实的商品标题，请确认链接指向可访问的商品详情页。',422);
  const bullets=[];
  for (const match of section(body,'feature-bullets').matchAll(/<li\b[^<>]*>([\s\S]*?)<\/li>/gi)) {
    const value=plain(match[1]);
    if (value && !/^(?:see more product details|report an issue|make sure this fits)/i.test(value) && !bullets.includes(value)) bullets.push(value);
    if (bullets.length>=10) break;
  }
  const description=plain(section(body,'productDescription') || schema.description || meta['og:description'] || meta.description,6000);
  const byline=plain(section(body,'bylineInfo'),180).replace(/^Visit the (.+) Store$/i,'$1').replace(/^Brand:\s*/i,'');
  const brand=plain(schema.brand?.name || schema.brand || meta['og:brand'] || byline,160);
  // 同一页面有时出现推荐商品的父编号，存在冲突时不猜测。
  const relationshipConflict=parents.size>1 || current.size>1;
  const parent=relationshipConflict ? null : parents.values().next().value;
  const children=relationshipConflict ? [] : idsAndLabels(html,body).filter(child=>child.asin!==parent);
  const parentAsin=parent && parent!==asin ? parent : null;
  const familyAsin=parent===asin && children.length ? asin : parentAsin;
  const selected=children.find(child=>child.asin===asin);
  // 明确读到了父编号，当前子 ASIN 即使没有出现在选择器中也属于该组。
  if (parentAsin && !selected) {
    children.unshift({asin,label:''});
    if (children.length>500) children.pop();
  }
  return {asin,market:link.market,url:'https://www.'+link.market+'/dp/'+asin,title,bullets,description,brand,
    parentAsin,familyAsin,relationshipConflict,children,label:selected?.label||'',observedAt:new Date().toISOString(),source:'public',complete:false};
}
