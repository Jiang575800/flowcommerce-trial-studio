/* Read-only catalogue projections. Native Integration / Operations own persistence. */
(() => {
  'use strict';
  const present = value => value !== null && value !== undefined && value !== '';
  const numeric = value => (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) && Number.isFinite(Number(value));
  const unique = values => [...new Set(values.filter(present).map(String))];
  const normalize = value => String(value ?? '').normalize('NFKC').toLocaleLowerCase().trim();

  function products(catalog, originals, operations = {}) {
    const originalMap = new Map(originals.map(item => [item.id, item]));
    return catalog.map(item => {
      const original = originalMap.get(item.flowId) || {};
      const mode = item.demo ? 'demo' : 'live';
      const allVariants = (operations.variants || []).filter(variant => variant.productId === item.id &&
        ((variant.unspecified && !variant.mode && variant.demo === undefined) || (variant.mode || (variant.demo ? 'demo' : 'live')) === mode));
      const specified = allVariants.filter(variant => !variant.unspecified);
      const variants = allVariants;
      const image = original.id ? original.image || '' : item.image || '';
      const platforms = unique([...(original.platforms || []), ...Object.keys(item.platformProductIds || {}).filter(key => present(item.platformProductIds[key]))])
        .filter(platform => !['未指定平台','未指定','未知','待补充','待補充','unknown','not specified'].includes(platform.trim().toLowerCase()));
      const price = numeric(item.price) && Number(item.price) >= 0 ? Number(item.price) : null;
      const currency = typeof item.currency === 'string' && /^[A-Z]{3}$/.test(item.currency) ? item.currency : null;
      const checks = { image: !!image, sku: !!String(item.sku || '').trim(), price: price !== null && !!currency, platforms: platforms.length > 0 };
      return {
        ...item, original, image, platforms, price, currency, checks,
        variants, specified, allVariants,
        skuCount: unique(variants.map(v => v.sku)).length || (checks.sku ? 1 : 0),
        complete: Object.values(checks).filter(Boolean).length,
        searchText: normalize([item.name, item.sku, item.store, item.category, original.brand, original.asin,
          ...Object.values(item.platformProductIds || {}), ...allVariants.flatMap(v => [v.sku, v.color, v.size])].join(' '))
      };
    });
  }

  function filter(items, state = {}) {
    const terms = normalize(state.search).split(/\s+/).filter(Boolean);
    const result = items.filter(item =>
      (!state.store || state.store === 'all' || item.store === state.store) &&
      (!state.category || state.category === 'all' || item.category === state.category) &&
      (!state.incomplete || item.complete < 4) && terms.every(term => item.searchText.includes(term)));
    const collator = new Intl.Collator(state.locale || 'zh-Hans', { numeric: true });
    if (state.sort === 'name') result.sort((a, b) => collator.compare(a.name, b.name));
    // Different currencies are grouped, never treated as directly comparable prices.
    if (state.sort === 'price-asc' || state.sort === 'price-desc') result.sort((a, b) => {
      if (a.price === null || !a.currency) return b.price === null || !b.currency ? 0 : 1;
      if (b.price === null || !b.currency) return -1;
      return collator.compare(a.currency, b.currency) || (a.price - b.price) * (state.sort === 'price-desc' ? -1 : 1);
    });
    return result;
  }

  function summary(items) {
    return { products: items.length, skus: items.reduce((sum, item) => sum + item.skuCount, 0),
      incomplete: items.filter(item => item.complete < 4).length,
      completeFields: items.reduce((sum, item) => sum + item.complete, 0),
      categories: unique(items.map(item => item.category)).map(name => ({ name, count: items.filter(item => item.category === name).length })) };
  }

  function matrix(variants) {
    if (!variants.length || variants.some(v => !String(v.color ?? '').trim() || !String(v.size ?? '').trim() || v.unspecified)) return null;
    const colors = unique(variants.map(v => String(v.color))), sizes = unique(variants.map(v => String(v.size)));
    if (colors.length > 12 || sizes.length > 12) return null;
    return { colors, sizes, cells: colors.map(color => sizes.map(size => variants.filter(v => String(v.color) === color && String(v.size) === size))) };
  }

  function money(value, currency, locale = 'zh-Hans', empty = '—') {
    if (!numeric(value) || Number(value) < 0) return empty;
    if (!currency || !/^[A-Z]{3}$/.test(currency)) return new Intl.NumberFormat(locale, { maximumFractionDigits:2 }).format(Number(value));
    try { return new Intl.NumberFormat(locale, { style:'currency', currency, currencyDisplay:'narrowSymbol', minimumFractionDigits:2, maximumFractionDigits:2 }).format(Number(value)); }
    catch { return `${currency} ${Number(value).toFixed(2)}`; }
  }

  function prepareVariantImport(rows, existing, catalog) {
    return rows.map(row => {
      const previous = row.id ? existing.find(variant => variant.id === row.id) : null;
      const product = catalog.find(item => item.id === (row.productId || previous?.productId));
      const priorMode = previous && (previous.mode || (previous.demo ? 'demo' : 'live'));
      const suppliedMode = row.mode || (present(row.demo) ? (row.demo === true || row.demo === 'true' ? 'demo' : 'live') : null);
      if (suppliedMode && !['demo','live'].includes(suppliedMode)) throw Error('invalidMode');
      if (priorMode && suppliedMode && priorMode !== suppliedMode) throw Error('variantModeChanged');
      const mode = priorMode || suppliedMode || (product?.demo ? 'demo' : 'live');
      const merged = { ...previous, ...row, mode, demo:mode === 'demo' };
      if (previous?.unspecified) merged.unspecified = true;
      if (!Object.hasOwn(row, 'price')) merged.price = previous?.price ?? null;
      else if (row.price === null || (typeof row.price === 'string' && row.price.trim() === '')) merged.price = null;
      return merged;
    });
  }

  globalThis.FCCatalogModel = Object.freeze({ products, filter, summary, matrix, money, prepareVariantImport });
})();
