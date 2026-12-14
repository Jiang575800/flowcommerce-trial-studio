// Loaded with the FC-12 pack only. The catalogue, research and finished media keep
// their original identities. Provenance and usage limits live in data/fc12-listing-sources.json.
(() => {
  'use strict';
  const {cat, bundle} = window.FCsampleData;
  const item = cat.items.find(row => row.n === 12 && row.asin === 'B08NC27SNG');
  if (!item) throw new Error('无法匹配洗漱包商品资料。');

  const revision = 1;
  const fields = {
    name: 'Vorspack Medium Black Travel Toiletry Bag',
    brand: 'Vorspack', sku: 'FC-12',
    color: '黑色，棕色饰边', material: '帆布、PU 合成革',
    size: '中号（M），10 × 5 × 5.5 英寸', modelNumber: 'VP-TB12-M-BK',
    pack: '黑色中号旅行洗漱包 × 1',
    manufacturer: 'Vorspack Travel Goods', style: 'Classic Travel Dopp Kit',
    weight: '160 g', capacity: '3.5 L',
    idType: 'UPC', gtin: '040000000129',
    brief: '中号旅行洗漱包，采用黑色帆布包身，搭配棕色 PU 合成革侧提环、拉链饰片及底部拼接。顶部拉链开合，主仓可容纳洗面奶、旅行装洗发水、沐浴露及电动剃须刀等个人护理用品。\n\n' +
      '主仓内侧设有三个独立小网袋和一个带拉链的长网袋，方便分类收纳瓶装用品及小型配件。正面配有独立拉链口袋，无需打开主仓即可取用牙膏、梳子等常用物品。\n\n' +
      '侧面提环方便手提和悬挂，适用于商务出差、短途旅行、健身及日常浴室收纳。商品仅包含洗漱包，展示中的洗漱用品及其他道具均不随附。'
  };
  const specs = {
    使用方式: '手提、通过侧提环悬挂、行李箱内收纳',
    用途: '旅行洗漱用品、剃须用品及个人护理用品分类收纳'
  };
  const offers = {
    amazon: {price: '15.99', stock: '120', condition: 'New', fulfillment: 'FBA'},
    tiktok: {price: '14.99', stock: '80'}
  };
  // Keep the native studio reference URL format. These files contain the full,
  // unmodified originals. Register URLs only, leaving image loading to the browser.
  const album = [
    ['FC-12-O01', 'p121.jpg', '白底商品主图', 'Full view on white'],
    ['FC-12-O02', 'p122.jpg', '洗手台使用场景', 'Bag by the sink'],
    ['FC-12-O03', 'p123.jpg', '主仓内部收纳展示', 'Packed bag from above'],
    ['FC-12-O04', 'p124.jpg', '双手操作洗漱包', 'Using the bag'],
    ['FC-12-O05', 'p125.jpg', '放入行李箱场景', 'Packing in a suitcase'],
    ['FC-12-A01', 'p126.png', '空主仓及内部网袋细节', 'Mesh pockets inside'],
    ['FC-12-A02', 'p127.png', '装满洗漱用品的内部展示', 'Filled main compartment'],
    ['FC-12-A03', 'p128.png', '前拉链袋收纳展示', 'Front zip pocket'],
    ['FC-12-A04', 'p129.png', '底面及侧提环展示', 'Base and side handle']
  ];
  for (const [key, file, name, english] of album) {
    const asset = {src: 'studio/thumbs/' + file, name, english, kind: 'own'};
    cat.assets[key] = bundle.assets[key] = asset;
  }

  const oldTitles = [
    'Vorspack Toiletry Bag Hanging Dopp Kit for Men Water Resistant Canvas Shaving Bag with Large Capacity for Travel- Black',
    item.live?.title, item.original
  ];
  const previous = {name: oldTitles, brand: [item.brand], sku: ['FC-12'], color: [item.color], material: [item.material], size: [item.spec]};
  const empty = value => value == null || value === '';
  function prepare(state, previousPhotos, offerKey) {
    if (state.catalog25 !== item.asin) return;
    // Earlier drafts did not track edits per field. Migrate known defaults once.
    // A saved empty album and a reordered or extended album are merchant choices.
    if ((state.intakeRevision ?? 0) < revision) {
      for (const [key, value] of Object.entries(fields)) {
        const current = state.f[key];
        const defaults = previous[key] ?? [''];
        if (current == null || defaults.includes(current)) state.f[key] = value;
      }
      state.specs25 ??= {};
      for (const [key, value] of Object.entries(specs)) {
        if (state.specs25[key] == null || state.specs25[key] === item.specs[key]) state.specs25[key] = value;
      }
      const old = state.photos;
      if (!Array.isArray(old) || (old.length === previousPhotos.length && old.every((id, i) => id === previousPhotos[i])) ||
          (!state.photos122 && old.length === 1 && old[0] === item.img)) {
        state.photos = album.map(([key]) => key);
      }
      state.photos122 = item.asin;
      state.intakeRevision = revision;
    }
    // Public presentation and local authoring have different offer namespaces.
    // Never infer one platform's price or quantity from the other platform.
    state.intakeOfferRevisions ??= {};
    for (const [platform, defaults] of Object.entries(offers)) {
      const key = offerKey(platform, 'US');
      if (state.intakeOfferRevisions[key] >= revision) continue;
      const offer = state.offers[key] ??= {};
      const initialPrice = state.exampleFields?.includes('price') && key === 'tiktok/US' && offer.price === '15.99';
      for (const [field, value] of Object.entries(defaults)) {
        if (empty(offer[field]) || (field === 'price' && initialPrice)) offer[field] = value;
      }
      state.intakeOfferRevisions[key] = revision;
    }
  }
  // The source files and their identities belong to the intake album above.
  // The fourth step stores only its order, framing and editable captions.
  const galleryOrder = ['FC-12-O01', 'FC-12-O02', 'FC-12-A01', 'FC-12-A02', 'FC-12-A03', 'FC-12-O05'];
  const suggestions = {
    'FC-12-O02': {t: 'At the sink', trim: [0.23, 0, 0.66, 1]},
    'FC-12-A01': {t: 'Four mesh pockets', b: 'Three open pockets and one zippered pocket.', plain: false, style: 'nw', light: true},
    'FC-12-A02': {t: 'Room for daily essentials'},
    'FC-12-A03': {t: 'Quick-access front pocket', b: 'Keep small essentials within reach.', plain: false, style: 'nw', light: true},
    'FC-12-O05': {t: 'Packed for travel', b: 'Medium · 10 × 5 × 5.5 in', plain: false, style: 'head', trim: [0.15, 0, 0.60, 1]},
    'FC-12-O03': {t: 'Inside the main compartment'},
    'FC-12-O04': {t: 'Front zip pocket'},
    'FC-12-A04': {t: 'Side handle and base'}
  };
  const gallery = {
    revision: 1,
    defaults: () => galleryOrder.map(id => gallery.row(id)),
    prompt: '白底主图完整展示包身和侧提环，不加文字。副图依次展示洗手台场景、内部网袋、主仓收纳、前置拉链袋和行李箱场景。用简短英文标注网袋结构、前袋用途和中号尺寸，避开商品主体。',
    promptEnglish: 'Show the entire bag and side handle on white with no text. Follow with the sink, mesh pockets, packed compartment, front pocket and suitcase. Keep English labels for the pockets and medium dimensions clear of the bag.',
    row(id) {
      const row = {p: id, t: '', b: '', plain: true, fit: true, place: 'auto', ...suggestions[id]};
      if (row.trim) row.trim = row.trim.slice();
      return row;
    },
    prepare(work, prompts, originalGallery) {
      if ((work.galleryRevision ?? 0) >= gallery.revision) return false;
      work.p ??= [...prompts];
      work.ran ??= {};
      work.edited ??= {};
      const previous = prompts[1];
      const update = value => typeof value === 'string' && (value === previous || value.startsWith(previous + '\n'))
        ? gallery.prompt + value.slice(previous.length) : value;
      work.p[1] = update(work.p[1] ?? previous);
      if (work.ran[3] != null) work.ran[3] = update(work.ran[3]);

      // Some earlier drafts have no edit flag. Require the full old row, in its
      // original position, before replacing any part of a saved album.
      const saved = work.res.gallery;
      if (Array.isArray(saved) && !work.edited[3]) {
        const original = originalGallery();
        const untouched = saved.length === original.length && original.every((row, i) => {
          const current = saved[i];
          return current && Object.keys(current).length === Object.keys(row).length &&
            Object.keys(row).every(k => JSON.stringify(current[k]) === JSON.stringify(row[k]));
        });
        if (untouched) work.res.gallery = gallery.defaults();
        else work.edited[3] = true;
      }
      work.galleryRevision = gallery.revision;
      return true;
    }
  };
  item.listing = {prepare, photoIds: album.map(([key]) => key), gallery};
})();
