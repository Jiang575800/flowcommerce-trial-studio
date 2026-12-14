// Presentation helpers for the fifth listing step. Gallery and video labels
// continue to use their own source metadata.
(() => {
  'use strict';
  const text = (zh, en) => window.UII18n?.locale === 'en' ? en :
    window.UII18n?.locale === 'zh-Hant' ? window.UII18n.toT(zh) : zh;

  const profiles = new Map();
  function register(asin, profile) {
    profiles.set(asin, profile);
  }
  const profile = (item, tt) => profiles.get(item.asin)?.[tt ? 'tiktok' : 'amazon'];
  const brief = (item, tt) => profile(item, tt)?.brief ?? item.prompts[Number(tt)][2];

  function defaults(item, tt, original) {
    const rows = profile(item, tt)?.rows;
    return rows ? {look:'original', rows:structuredClone(rows)} : original;
  }

  // Keep the merchant's layout, custom fields (including deliberate blanks),
  // gallery and copy intact. Compare individual fields only once per revision.
  function upgrade(work, item, tt, previous) {
    const entry = profiles.get(item.asin), next = profile(item, tt);
    if (!next || (work.richRevision ?? 0) >= entry.revision) return false;
    const saved = work.res?.rich;
    if (saved?.rows) {
      const old = previous().rows;
      saved.rows.forEach((row,i) => {
        if (!row || !old[i] || !next.rows[i]) return;
        for (const key of ['t','b','p']) {
          if (row[key] === old[i][key]) row[key] = next.rows[i][key];
        }
      });
    }
    if (next.brief) {
      const old = item.prompts[Number(tt)][2];
      const migrate = value => value === old || value?.startsWith(old + '\n')
        ? next.brief + value.slice(old.length) : value;
      work.p[2] = migrate(work.p[2]);
      if (work.ran?.[4] != null) work.ran[4] = migrate(work.ran[4]);
    }
    work.richRevision = entry.revision;
    return true;
  }

  function photoLabel(item, id, index, label) {
    const source = profiles.get(item.asin);
    const detail = source?.detailNames?.[id];
    if (detail) return text(...detail);
    if (source?.photoNames?.[id]) return text(label,source.photoNames[id]);
    const n = index + 1;
    const fallback = text('商品照片 ' + n, 'Product photo ' + n);
    if (typeof id === 'number') {
      if (id === item.mock141) return text('白底图', 'White background');
      if (id === 0) return text('主图', 'Main image');
      if (id === 6) return text('首屏配图', 'Opening image');
      if (id === 7) return text('收尾配图', 'Closing image');
    }
    if (!label || /原详情图|原款主图|素材编号|样稿|演示|模拟|存档|视频截图|Video\s*Lab|^(?:old\d+_|mock141_|asset_|FC-\d+-)|原始素材|AI 白底/i.test(label)) return fallback;
    if (window.UII18n?.locale === 'en' && /\p{Script=Han}/u.test(label)) return fallback;
    return text(label, label);
  }

  // Translate the built-in brief and shortcuts only. Merchant additions remain
  // verbatim and switching the UI language never writes to the saved brief.
  function requestText(value, original, english) {
    const translated = text(original, english || original);
    const display = value === original || value.startsWith(original + '\n')
      ? translated + value.slice(original.length) : value;
    const shortcuts = {'白色背景':'White background','深色背景':'Dark background',
      '图在左':'Image on the left','图在右':'Image on the right','精简说明':'Shorten the copy'};
    return display.replace(/\n(白色背景|深色背景|图在左|图在右|精简说明)。(?=\n|$)/g,
      (_, key) => '\n' + text(key + '。', shortcuts[key] + '.'));
  }

  window.FCListingRich = Object.freeze({text, photoLabel, requestText, register, profile, brief, defaults, upgrade});
})();
