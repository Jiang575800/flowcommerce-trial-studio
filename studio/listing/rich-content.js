// Presentation helpers for the fifth listing step. Gallery and video labels
// continue to use their own source metadata.
(() => {
  'use strict';
  const text = (zh, en) => window.UII18n?.locale === 'en' ? en :
    window.UII18n?.locale === 'zh-Hant' ? window.UII18n.toT(zh) : zh;

  function photoLabel(item, id, index, label) {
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

  window.FCListingRich = Object.freeze({text, photoLabel, requestText});
})();
