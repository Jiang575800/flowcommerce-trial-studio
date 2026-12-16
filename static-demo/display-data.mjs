export function displayEvidence(source) {
  const {weightLabels, exportSupport, destinationMarkets, products} = JSON.parse(source);
  const items = Object.entries(products).map(([id, item]) => {
    const {relation, factors, importTraits, risk, reason, displayReason, en} = item;
    // 原有按品类整理的文章保留在资料库，页面只接收核对到具体反馈的出处。
    const zhihu = [];
    const buyerFeedback = item.buyerFeedback.map(({improvement, ...review}) => {
      if (!improvement) return review;
      const {id, issue, action, check, en, reference} = improvement;
      if (reference) zhihu.push({feedbackId:id, ...reference});
      return {...review, improvement:{id, issue, action, check, en}};
    });
    return [id, {relation, factors, buyerFeedback, zhihu, importTraits, risk, reason:displayReason ?? reason, en}];
  });
  return JSON.stringify({weightLabels, exportSupport, destinationMarkets, products:Object.fromEntries(items)});
}

export function displayCatalog(source) {
  const assignment = 'window.FCproducts=';
  const [catalog, ...rest] = source.split('\n');
  if (!catalog.startsWith(assignment) || !catalog.endsWith(';')) throw Error('无法读取展示样品目录。');
  const products = JSON.parse(catalog.slice(assignment.length, -1));
  for (const product of products) {
    if (product.original) {
      // An archived price can seed the campaign calculator only. Never present
      // it as a live quote in market research.
      product.planningPrice = product.price;
      product.price = null;
    }
  }
  return [assignment + JSON.stringify(products) + ';', ...rest].join('\n');
}

export function displayStudio(source) {
  const assignment = 'window.FCsampleData=';
  const script = source.trimEnd();
  if (!script.startsWith(assignment) || !script.endsWith(';')) throw Error('无法读取展示上架资料。');
  const studio = JSON.parse(script.slice(assignment.length, -1), (key, value) =>
    key.startsWith('2023-09 ') ? undefined : value);
  for (const item of studio.cat.items) {
    const {workingTitle141, live, name} = item;
    item.original = workingTitle141 || live?.title || name;
    item.price = '';
    delete item.tier;
    delete item.rating;
    delete item.reviews;
  }
  for (const item of studio.art.items) item.price = '';
  return assignment + JSON.stringify(studio) + ';\n';
}
