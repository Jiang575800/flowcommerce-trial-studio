const valid = id => typeof id==='string' && /^[A-Z0-9]{10}$/.test(id);
const label = value => typeof value==='string' ? value.trim() : '';

export function currentFamily(page) {
  const parents=new Set([page.familyAsin,page.parentAsin].filter(valid));
  if (page.relationshipConflict || parents.size>1) {
    return {parent:null,children:[],conflict:true};
  }
  const parent=[...parents][0] || null;
  const children=new Map();
  function add(asin,name) {
    if (!valid(asin) || asin===parent || children.get(asin)?.label) return;
    children.set(asin,{asin,label:label(name)});
  }
  // 子页不一定列出自身。只有确认了父关系或在规格清单中找到时才置顶。
  const rows=Array.isArray(page.children) ? page.children : [];
  if (parent || rows.some(row=>row?.asin===page.asin)) add(page.asin,page.label);
  for (const row of rows) add(row?.asin,row?.label);
  return {parent,children:[...children.values()],conflict:false};
}
