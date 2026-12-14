// Keep catalogue detail and media out of the editable, per-product listing draft.
(() => {
  'use strict';

  function productId(url, platform, market = 'US') {
    let u;
    try { u = new URL(url); } catch { return ''; }
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return '';
    const host = u.hostname;
    if (platform === 'tiktok') {
      const region = market === 'GB' ? 'uk' : market.toLowerCase();
      const path = u.pathname.toLowerCase();
      const valid = host === 'shop.tiktok.com' && path.startsWith('/'+region+'/pdp/') ||
        ['www.tiktok.com','tiktok.com'].includes(host) &&
        ['/shop/'+region+'/pdp/','/shop/pdp/','/view/product/'].some(prefix => path.startsWith(prefix));
      return valid ? path.match(/\/(\d{15,22})(?:\/|$)/)?.[1] || '' : '';
    }
    const domain = {US:'amazon.com',GB:'amazon.co.uk',UK:'amazon.co.uk',DE:'amazon.de',SG:'amazon.sg'}[market];
    if (!domain || !(host === domain || host.endsWith('.'+domain))) return '';
    return u.pathname.match(/\/(?:dp|gp\/(?:product|aw\/d)|exec\/obidos\/ASIN)\/([a-z0-9]{10})(?:\/|$)/i)?.[1].toUpperCase() || '';
  }

  // Restore missing archived rows without re-running a hidden search. A merchant may have
  // entered a filtered-out product by hand. Its draft ID and note must continue to work.
  function restore(records, previous, platform) {
    const remaining = [...(previous || [])];
    const rows = records.map(row => {
      const index = remaining.findIndex(old => old.id === row.id || old.catalogItem === row.id ||
        (old.url && (old.url === row.url || productId(old.url,platform) === row.id)));
      if (index < 0) return row;
      const [saved] = remaining.splice(index,1);
      return {...saved,...row,id:saved.id,...(saved.manual ? {
        manual:true,short:saved.short || row.short,insight:saved.insight || row.insight
      } : {})};
    });
    return rows.concat(remaining);
  }

  // Only interpret quantities from the platform's own measure, never from prose or ranks.
  function quantity(raw) {
    const match = String(raw ?? '').trim().match(/^(?:(?:近一周)?\s*(?:购买|購買|已售|sold)\s*)?(\d+(?:,\d{3})*(?:\.\d+)?)\s*([km千萬万亿億]?)\s*(\+?)\s*(?:已售|sold)?$/i);
    if (!match) return null;
    const [,digits,unit,plus] = match;
    const magnitude = {K:1e3,M:1e6,千:1e3,万:1e4,萬:1e4,亿:1e8,億:1e8}[unit.toUpperCase()] || 1;
    const value = Number(digits.replaceAll(',','')) * magnitude;
    if (!Number.isFinite(value)) return null;
    const scale = value >= 1e6 ? 1e6 : value >= 1e3 ? 1e3 : 1;
    const format = new Intl.NumberFormat('en-US',{maximumFractionDigits:9,useGrouping:false});
    return {value, label:format.format(value/scale) + ({1000:'K',1000000:'M'}[scale] || '') + plus};
  }

  function read(ref, record, platform) {
    const tt = platform === 'tiktok', facts = record?.facts || {}, detail = record?.detail || {};
    const rawRating = (tt ? facts['评分'] : detail.rating) || ref.rating;
    const rating = String(rawRating ?? '').match(/^([0-5](?:\.\d+)?)(?:\s+out of 5 stars)?$/i)?.[1];
    const count = (tt ? facts['评价数'] : detail.ratings) ?? ref.ratings;
    const seller = tt ? facts['店铺'] || ref.store : facts['品牌'] || facts.Brand || ref.brand;
    const short = ref.short || ref.title || '';
    const name = ref.manual ? short : short.replace(/（近似参考）$/,'').replace(/（配件参考）$/,'（配件）');
    return {
      ref, facts, detail, name,
      title:record?.cardTitle || detail.title || ref.title || name,
      seller:seller === '商家参考' || seller === 'TikTok Shop' ? '' : seller,
      price:(tt ? facts['页面显示价格'] : detail.price) || ref.price || '',
      rating:rating && Number(rating) <= 5 ? rating : '',
      ratings:String(count ?? '').replace(/^\((.+)\)$/,'$1'),
      sales:quantity(record?.metric ?? (tt ? ref.displayedSold : ref.metric)),
      date:facts['记录日期'] || (ref.manual && !record ? '' : ref.date),
      age:tt ? facts['检索时的快照标记'] || facts['索引标记'] || ref.salesSnapshotAge : '',
      pictures:ref.pictures?.length ? ref.pictures : (ref.pictureEvidence || []).map(p=>p.id)
    };
  }

  function missing(records,refs) {
    if (!Array.isArray(refs)) return true;
    const ids = new Set(refs.map(ref=>ref.catalogItem || ref.id));
    const urls = new Set(refs.map(ref=>ref.url).filter(Boolean));
    return records.some(record=>!ids.has(record.id) && !urls.has(record.url));
  }

  window.FCCompetitorModel = Object.freeze({productId,restore,missing,quantity,read});
})();
