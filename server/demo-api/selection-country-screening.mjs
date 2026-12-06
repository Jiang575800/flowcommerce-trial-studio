import {check} from './shared.mjs';

function laserPointerNeedsReview(title) {
  if (!/\blaser[\s-]+(?:pointers?|pens?)\b/i.test(title)) return false;
  if (/\b(?:class\s*(?:3b|4|iiib|iv)|high[\s-]+power)\b/i.test(title)) return true;
  const powers = [...title.matchAll(/\b(\d+(?:\.\d+)?)\s*mw\b/gi)].map(match => Number(match[1]));
  return powers.length ? powers.some(power => power > 5) : !/\bclass\s*(?:1|2|i|ii|3r|iiia)\b/i.test(title);
}

const rulesByMarket = {
  US: [
    {label: '功率待核或标称超限的激光指示器', authority: '美国 FDA 激光指示器要求',
      url: 'https://www.fda.gov/radiation-emitting-products/laser-products-and-instruments/important-information-laser-pointer-manufacturers',
      matches: laserPointerNeedsReview},
  ],
  GB: [
    {label: '婴儿自助喂奶枕及奶瓶支撑器', authority: '英国 OPSS 产品安全警示 PSA3',
      url: 'https://www.gov.uk/product-safety-alerts-reports-recalls/product-safety-alert-baby-self-feeding-pillows-slash-prop-feeders-psa3',
      matches: title => /\b(?:baby|infant|newborn)\b/i.test(title) &&
        (/\bself[\s-]+feeding\b/i.test(title) && /\b(?:pillows?|bottle|pads?)\b/i.test(title) ||
         /\bprop[\s-]+feeders?\b/i.test(title))},
  ],
  SG: [
    {label: '等级或许可待核的激光指示器', authority: '新加坡 NEA 高功率激光装置许可要求',
      url: 'https://www.nea.gov.sg/our-services/radiation-safety/general-information-on-laser-pointers-and-laser-pointer-safety',
      matches: laserPointerNeedsReview},
  ],
};

export function recommendationDestination(market, platform) {
  if (market === undefined && platform === undefined) return null;
  check(Object.hasOwn(rulesByMarket, market) && ['amazon', 'tiktok_shop'].includes(platform),
    '目的市场仅支持美国、英国和新加坡，平台仅支持 Amazon 和 TikTok Shop。');
  return {market, platform};
}

export function screenRecommendationCatalog(store, destination) {
  const rules = rulesByMarket[destination.market].map(rule => ({...rule, excludedCount: 0}));
  const excluded = new Set();
  let scannedCount = 0;
  // Node 23 的 SQLite 游标不会持有 Statement，需要在扫描结束前保留引用。
  store.activeRankingStatement = store.db.prepare('SELECT asin, title FROM market_source.market_products');
  try {
    for (const {asin, title} of store.activeRankingStatement.iterate()) {
      scannedCount++;
      for (const rule of rules) {
        if (!rule.matches(title)) continue;
        rule.excludedCount++;
        excluded.add(asin);
      }
    }
  } finally {
    store.activeRankingStatement = null;
  }
  return {excluded, summary: {...destination, evidenceBasis: 'listing_title', scannedCount,
    excludedCount: excluded.size, rules: rules.map(({matches, ...rule}) => rule)}};
}
