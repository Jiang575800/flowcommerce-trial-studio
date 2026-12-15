// SocialCrawl 作品字段与地区口径见 https://www.socialcrawl.dev/platforms/tiktok/search
// https://www.socialcrawl.dev/blog/tiktok-video-search-api
const clean = value => typeof value==='string' ? value.replace(/[\x00-\x1f\x7f<>\s]+/gu,' ').trim() : '';
const count = value => Number.isSafeInteger(value) && value>=0 ? value : null;
const ignored = new Set('a an the my our your for and or by at with on in how to of is i me you this that best review reviews tips ideas product products tiktok amazon'.split(' '));
const tokens = text => (text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}\p{M}]+/gu)||[])
  .filter(word=>!ignored.has(word))
  .map(word=>word.replace(/^([a-z]{3,})ies$/,'$1y').replace(/^([a-z]{2,}[^s])s$/,'$1'));

function relevance(text, queries) {
  const words = tokens(text), present = new Set(words), phrase = ' '+words.join(' ')+' ';
  const matches = [];
  let strength = 0;
  for (const {keyword,terms} of queries) {
    // 合并书写的话题标签可命中完整短语。英文单词按词界匹配，避免用 cat 命中 catalog。
    const exact = present.has(terms.join('')) || phrase.includes(' '+terms.join(' ')+' ');
    // 如“travel #toiletrybag”，相邻两词可能写在同一个话题里。
    const hits = exact ? terms.length : terms.filter((word,i)=>present.has(word) ||
      (i>0 && present.has(terms[i-1]+word)) || (i+1<terms.length && present.has(word+terms[i+1])) ||
      (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u.test(word) && phrase.includes(word))).length;
    if (hits < Math.min(terms.length,2) || hits*2 < terms.length) continue;
    matches.push(keyword);
    strength = Math.max(strength,60*hits/terms.length + (exact ? 5 : 0));
  }
  return {strength,matches};
}

function timestamp(post, now) {
  const epoch = count(post.ext?.published_at_epoch);
  const iso = typeof post.published_at==='string' && /^\d{4}-\d\d-\d\dT/.test(post.published_at)
    ? Date.parse(post.published_at) : NaN;
  const ms = Number.isFinite(iso) ? iso : epoch*1000;
  return ms>0 && ms<=now ? ms : 0;
}

function readVideo(row, queries, market, now) {
  const post = row?.post;
  if (typeof post?.url!=='string' || post.flags?.deleted || post.flags?.nsfw ||
      row.computed?.relevance?.spam>=0.9) return null;
  const link = /^https:\/\/(?:www\.)?tiktok\.com\/@([\w.]{1,24})\/video\/([1-9]\d{0,19})\/?(?:[?#][^\s]*)?$/i.exec(post.url);
  if (!link) return null;
  const [,username,id] = link;
  // 大整数经 JSON.parse 后可能丢精度。链接中的原始十进制串用于去重和回链。
  if (post.id!=null && (typeof post.id==='number' ? Number(id)!==post.id : id!==post.id)) return null;
  const handle = '@'+username.toLowerCase();
  const author = clean(post.author?.username || post.author?.handle).replace(/^@/,'').toLowerCase();
  if (handle!=='@'+author || !/\w/.test(author) || author.endsWith('.')) return null;
  const name = clean(post.author?.display_name).slice(0,80) || handle;
  if (/(?:official[._ ]*(?:shop|store)|旗舰店|官方商城|工厂直营)/i.test(handle+' '+name)) return null;
  const ext = post.ext || {};
  const text = clean(post.content?.text).slice(0,5000);
  const tags = Array.isArray(ext.hashtags) ? ext.hashtags.slice(0,40).map(clean).filter(Boolean) : [];
  const {strength,matches} = relevance([text,...tags].join(' '),queries);
  if (!matches.length) return null;

  const region = typeof ext.region==='string' && /^[a-z]{2}$/i.test(ext.region) ? ext.region.toUpperCase() : '';
  const views = count(post.engagement?.views), likes = count(post.engagement?.likes);
  const videoLikes = views!==null && likes>views ? null : likes;
  const published = timestamp(post,now);
  const video = {
    url:'https://www.tiktok.com/'+handle+'/video/'+id,
    caption:(text || tags.map(t=>'#'+t.replace(/^#/,'')).join(' ')).slice(0,180),
    views,likes:videoLikes,posted:published ? new Date(published).toISOString() : ''
  };
  // 作品内容占 65 分。地区是作品登记地，不推断受众。低播放时用较大分母抑制偶然高赞。
  const freshness = published ? 11*Math.exp((published-now)/(45*86400000)) : 0;
  const locality = region && market===region ? 4 : 0;
  const reach = views ? 3*Math.min(1,Math.log10(views)/6) : 0;
  const reaction = views && videoLikes ? 3*Math.min(1,videoLikes/Math.max(views,1000)/0.1) : 0;
  const storePenalty = /(?:[_.]shop|store|factory|official)$/i.test(author) || /\b(?:shop|store|wholesale|factory)\b/i.test(name) ? 20 : 0;
  const points = strength + freshness + locality + reach + reaction - storePenalty;
  const authorId = typeof ext.author_id==='string' ? ext.author_id : String(count(ext.author_id));
  return {id,authorId:/^[1-9]\d{0,19}$/.test(authorId)?authorId:'',points,matches,
    profile:{handle,name,followers:count(ext.author_followers),region,video}};
}

export function rankCreators(pages,{market,keywords,now=Date.now()}={}) {
  const queries = [...new Set(Array.isArray(keywords) ? keywords.map(clean) : [])]
    .map(keyword=>({keyword,terms:[...new Set(tokens(keyword))]})).filter(q=>q.terms.length);
  if (!queries.length || !Array.isArray(pages)) return [];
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

  // 部分作品缺作者编号时先按账号补全归属，再按稳定编号合并同一作者的旧昵称。
  const creators = new Map();
  for (const row of videos.values()) {
    const key = authorIds.get(row.profile.handle) || row.profile.handle;
    if (!creators.has(key)) creators.set(key,[]);
    creators.get(key).push(row);
  }
  return [...creators.values()].map(rows=>{
    rows.sort((a,b)=>b.points-a.points || a.id.localeCompare(b.id));
    const best = rows[0], videoCount = rows.length;
    const matchedKeywords = queries.map(q=>q.keyword).filter(k=>rows.some(row=>row.matches.includes(k)));
    // 相关作品数量最多加 10 分，多关键词覆盖最多加 4 分。播放和点赞只展示代表作实测值。
    const bonus = Math.min(10,(videoCount-1)*5) + Math.min(4,(matchedKeywords.length-1)*2);
    const score = Math.max(0,Math.min(100,Math.round(best.points+bonus)));
    const followers = rows.find(row=>row.profile.followers!==null)?.profile.followers ?? null;
    return {...best.profile,followers,score,matchedKeywords,videoCount};
  }).sort((a,b)=>b.score-a.score || a.handle.localeCompare(b.handle)).slice(0,12);
}
