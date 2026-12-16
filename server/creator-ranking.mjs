// SocialCrawl 作品字段与地区口径见 https://www.socialcrawl.dev/platforms/tiktok/search
const clean = value => typeof value==='string' ? value.replace(/[\x00-\x1f\x7f<>\s]+/gu,' ').trim() : '';
const count = value => Number.isSafeInteger(value) && value>=0 ? value : null;
const ignored = new Set('a an the my our your for and or by at with on in how to of is i me you this that best review reviews tips ideas product products tiktok amazon'.split(' '));
const tokens = text => (text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}\p{M}]+/gu)||[])
  .filter(word=>!ignored.has(word))
  .map(word=>word.replace(/^([a-z]{3,})ies$/,'$1y').replace(/^([a-z]{2,}[^s])s$/,'$1').replace(/^packing$/,'pack'));

function unpackTags(text) {
  return text.replace(/\bpackwithme\b/gi,'pack with me').replace(/\bbusinesstrip\b/gi,'business trip')
    .replace(/\bcarry[ -]?ons?(packing)?\b/gi,'carry on $1').replace(/\bpacking(essentials|hacks|tips)\b/gi,'packing $1')
    .replace(/\b(travel)?toiletrybags?\b/gi,'$1 toiletry bag');
}

// 保留单词边界，兼顾以话题形式连写的搜索短语，如 #ToiletryBag 和 #PackWithMe。
function relevance(text, queries) {
  const words = tokens(text), present = new Set(words), phrase = ' '+words.join(' ')+' ';
  const matches = [];
  let strength = 0, direct = false;
  for (const {keyword,terms,product} of queries) {
    const exact = present.has(terms.join('')) || phrase.includes(' '+terms.join(' ')+' ');
    const hits = exact ? terms.length : terms.filter((word,i)=>present.has(word) ||
      (i>0 && present.has(terms[i-1]+word)) || (i+1<terms.length && present.has(word+terms[i+1])) ||
      (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u.test(word) && phrase.includes(word))).length;
    if (hits < Math.min(terms.length,2) || hits*2 < terms.length) continue;
    // "travel bag" 本身无法说明是洗漱包，单独提到出差也无法说明在打包。
    if (terms.includes('toiletry') && !words.some(w=>w.includes('toiletry')||w.includes('toiletries'))) continue;
    if (terms.includes('pack') && !present.has('pack') && !exact) continue;
    matches.push(keyword);
    if(product)direct=true;
    strength = Math.max(strength,(product?15:0)+30*hits/terms.length + (exact ? 5 : 0));
  }
  return {strength,matches,direct};
}

function timestamp(post, now) {
  const epoch = count(post.ext?.published_at_epoch);
  const iso = typeof post.published_at==='string' && /^\d{4}-\d\d-\d\dT/.test(post.published_at)
    ? Date.parse(post.published_at) : NaN;
  const ms = Number.isFinite(iso) ? iso : epoch*1000;
  return ms>0 && ms<=now ? ms : 0;
}

// 结合账号标识、第一方销售话术和品牌标签判断自营。普通达人提及其他品牌或挂车不构成自营。
function likelySeller(handle,name,text) {
  const identity = handle+' '+name;
  if (/official[._ ]*(?:shop|store)|\b(?:factory direct|manufacturer|wholesale|flagship store)\b|[._](?:factory|store|shop)(?=\s|$)|旗舰店|官方商城|工厂直营/i.test(identity)) return true;
  if (/\b(?:factory|store|shop)$/i.test(name) && !/\btiktok shop$/i.test(name)) return true;
  if (/\b(?:our (?:new |own )?(?:brand|collection|shop|store|products?|website)|we (?:design|make|sell|ship|manufacture) (?:our|these|this)|shop (?:my|our) (?:collection|brand)|made by us|order (?:directly )?from us)\b|自家品牌|本店出品|工厂直销/i.test(text)) return true;
  const base=handle.slice(1).replace(/(?:[._](?:us|usa|uk|gb|sg|global|life|official|shop|store|co|inc))+$/i,'').replace(/[._]/g,'');
  const label=name.toLowerCase().replace(/[^a-z0-9]/g,'');
  const shared=base.length>=5 && (label.includes(base) || name.toLowerCase().split(/[^a-z0-9]+/).some(w=>w.length>=5 && base.startsWith(w)));
  if (shared && /[._]official$/.test(handle) && /\bofficial\b/i.test(name)) return true;
  const selfTag=(text.toLowerCase().match(/#[a-z0-9_]+/g)||[]).some(tag=>tag.slice(1).replaceAll('_','')===base);
  if (shared && selfTag && (/[._](?:us|usa|uk|gb|sg|global|official)\b/i.test(identity) || /\b(?:shop now|new arrivals?|our|restock)\b/i.test(text))) return true;
  const custom=/\b(?:personalization available|made to order|custom orders?|handcrafted by|dm (?:us |me )?to order|hand stamped)\b/i.test(text);
  return custom && (shared || /(?:leathercraft|workshop|atelier|handmade|factory|customs)\b/i.test(identity));
}

function readVideo(row,queries,market,now) {
  const post = row?.post;
  if (typeof post?.url!=='string' || post.flags?.deleted || post.flags?.nsfw ||
      row.computed?.relevance?.spam>=0.9) return null;
  const link = /^https:\/\/(?:www\.)?tiktok\.com\/@([\w.]{1,24})\/video\/([1-9]\d{0,19})\/?(?:[?#][^\s]*)?$/i.exec(post.url);
  if (!link) return null;
  const [,username,id] = link;
  if (post.id!=null && (typeof post.id==='number' ? Number(id)!==post.id : id!==post.id)) return null;
  const handle = '@'+username.toLowerCase();
  const author = clean(post.author?.username || post.author?.handle).replace(/^@/,'').toLowerCase();
  if (handle!=='@'+author || !/\w/.test(author) || author.endsWith('.')) return null;
  const name = clean(post.author?.display_name).slice(0,80) || handle;
  const ext = post.ext || {};
  const text = clean(post.content?.text).slice(0,5000);
  const tags = Array.isArray(ext.hashtags) ? ext.hashtags.slice(0,40).map(clean).filter(Boolean) : [];
  const full=[text,...tags.map(t=>'#'+t.replace(/^#/,''))].join(' ').trim();
  const {strength,matches,direct} = relevance(unpackTags(full),queries);
  if (!matches.length) return null;

  const region = typeof ext.region==='string' && /^[a-z]{2}$/i.test(ext.region) ? ext.region.toUpperCase() : '';
  const views = count(post.engagement?.views), likes = count(post.engagement?.likes);
  const published = timestamp(post,now);
  const video = {
    url:'https://www.tiktok.com/'+handle+'/video/'+id,
    caption:(text || full).slice(0,180),views,likes,posted:published ? new Date(published).toISOString() : ''
  };
  // 单条作品需同时达到播放、赞数与点赞率下限，不能把不同视频的最佳数值拼起来。
  const active=views>=500 && likes>=10 && likes<=views && likes/views>=0.01;
  const freshness = published ? 10*Math.exp((published-now)/(35*86400000)) : 0;
  const locality = region && market===region ? 6 : 0;
  const reach = active ? 10*Math.min(1,Math.log10(views/500)/2.3) : 0;
  const reaction = active ? 15*Math.min(1,likes/views/0.08) : 0;
  const body = text.replace(/[#@][\p{L}\p{N}_.]+/gu,' ');
  const content = Math.max(relevance(unpackTags(body),queries).strength,strength*0.84);
  const points = content + freshness + locality + reach + reaction;
  const authorId = typeof ext.author_id==='string' ? ext.author_id : String(count(ext.author_id));
  return {id,authorId:/^[1-9]\d{0,19}$/.test(authorId)?authorId:'',points,matches,active,published,
    seller:likelySeller(handle,name,full),copy:(text||full).toLowerCase(),
    profile:{handle,name,followers:count(ext.author_followers),region,video,matchType:direct?'product':'scene'}};
}

export function screenCreators(pages,{market,keywords,now=Date.now()}={}) {
  // 前两个输入是商品与同义词，其余用于扩展场景。相同含义的变体不重复加分。
  const queries = [...new Set(Array.isArray(keywords) ? keywords.map(clean) : [])]
    .map((keyword,i)=>({keyword,product:i<2,terms:[...new Set(tokens(keyword))]})).filter(q=>q.terms.length);
  const stats={matched:0,brand:0,followers:0,activity:0,qualified:0};
  if (!queries.length || !Array.isArray(pages)) return {items:[],stats};
  const videos = new Map(), authorIds = new Map();
  for (const page of pages) {
    if (!Array.isArray(page?.items)) continue;
    for (const row of page.items) {
      const candidate = readVideo(row,queries,market,now);
      if (!candidate) continue;
      const {id,authorId,profile} = candidate;
      if (authorId) authorIds.set(profile.handle,authorId);
      if (!videos.has(id) || candidate.points>videos.get(id).points) videos.set(id,candidate);
    }
  }
  const creators = new Map();
  for (const row of videos.values()) {
    const key = authorIds.get(row.profile.handle) || row.profile.handle;
    if (!creators.has(key)) creators.set(key,[]);
    creators.get(key).push(row);
  }
  const items=[];
  stats.matched=creators.size;
  for(const rows of creators.values()){
    if(rows.some(row=>row.seller)){stats.brand++;continue}
    rows.sort((a,b)=>b.published-a.published || a.id.localeCompare(b.id));
    const followers=rows.find(row=>row.profile.followers!==null)?.profile.followers;
    if(!(followers>=1000 && followers<=500000)){stats.followers++;continue}
    const eligible=rows.filter(row=>row.active);
    if(!eligible.length || eligible.length*2<rows.length){stats.activity++;continue}
    eligible.sort((a,b)=>b.points-a.points || a.id.localeCompare(b.id));
    const best=eligible[0],videoCount=new Set(eligible.map(r=>r.copy)).size;
    const covered=queries.filter(q=>eligible.some(row=>row.matches.includes(q.keyword)));
    const coverage=new Set(covered.map(q=>q.terms.join(' '))).size;
    const bonus=Math.min(6,(videoCount-1)*3)+Math.min(3,(coverage-1)*1.5);
    const score=Math.min(100,Math.round(best.points+bonus));
    items.push({...best.profile,followers,score,matchedKeywords:covered.map(q=>q.keyword),videoCount});
  }
  items.sort((a,b)=>b.score-a.score || b.video.views-a.video.views || a.handle.localeCompare(b.handle));
  stats.qualified=items.length;
  return {items:items.slice(0,12),stats};
}

export function rankCreators(pages,options){
  return screenCreators(pages,options).items;
}
