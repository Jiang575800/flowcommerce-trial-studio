// 只比较有身份和来源的记录。一个变体从页面消失，本身不足以证明它脱离了父体。
export function parseIds(value) {
  const ids = String(value || '').trim().toUpperCase().split(/[\s,，;；、]+/).filter(Boolean);
  if (ids.length > 500 || ids.some(id => !/^[A-Z0-9]{10}$/.test(id))) throw Error('ASIN');
  return [...new Set(ids)];
}

export function members(page) {
  const result = new Map();
  for (const {asin, label} of page.children || []) {
    if (asin && asin !== (page.familyAsin || page.parentAsin)) result.set(asin, label || '');
  }
  if (page.parentAsin && page.asin && page.parentAsin !== page.asin && !result.has(page.asin)) {
    result.set(page.asin,'');
  }
  return result;
}

export function snapshot(page) {
  return {
    asin:page.asin, market:page.market, parentAsin:page.familyAsin || page.parentAsin || null,
    source:page.source, observedAt:page.observedAt, complete:page.complete === true,
    children:[...members(page)].map(([asin,label])=>({asin,label}))
  };
}

// 同一父链接可能默认选中另一种规格。只共享关系，标题和规格仍按原 ASIN 匹配。
export function familyReference(page, records) {
  if (!page.asin || !page.market || page.relationshipConflict) return;
  const current=page.familyAsin || page.parentAsin;
  const candidates=records.filter(record=>{
    const family=record.family;
    return record.market===page.market && family?.parentAsin &&
      (family.parentAsin===page.asin || family.parentAsin===current || members(family).has(page.asin));
  });
  if (new Set(candidates.map(row=>row.family.parentAsin)).size===1) return candidates[0].family;
}

export function checkFamily(page, base) {
  const before = base ? members(base) : new Map();
  const known = Boolean(base?.familyAsin || base?.parentAsin || before.size);
  const previous = base?.familyAsin || base?.parentAsin, current = page.familyAsin || page.parentAsin;
  const oldGroup=page.source==='catalog' && !current && page.noVariationObserved &&
    previous && page.previousGroup?.asin===previous ? page.previousGroup : null;
  const present = members(oldGroup || page);
  const group = oldGroup?.asin || current;
  const complete = !!oldGroup || page.complete;
  const mismatched = page.relationshipConflict || base?.relationshipConflict || (known && (base.market !== page.market ||
    (base.asin && base.asin !== page.asin && base.asin !== current && !(previous && current === previous) && !before.has(page.asin)) ||
    (base.source && base.source !== 'reference' && base.source !== page.source)));
  const checks = new Map((page.childObservations || []).map(row=>[row.asin,row]));
  const rows = [];
  const ids = new Set([...before.keys(),...present.keys()]);
  // 有些链接只提供父编号作基准，仍可核对该子 ASIN 当前指向的父体。
  if (previous && !before.size && page.asin !== previous) ids.add(page.asin);
  for (const asin of ids) {
    const wasMember = before.has(asin) || (previous && !before.size && asin === page.asin);
    const lookup = checks.get(asin);
    const observed = asin === page.asin ? page : lookup;
    const listed = present.has(asin);
    const parent = observed?.parentAsin || (listed ? group : null);
    const ambiguous = observed?.relationshipConflict || (lookup?.source && lookup.source !== page.source) ||
      (lookup?.market && lookup.market !== page.market) ||
      (listed && (observed?.verifiedStandalone || observed?.noVariationObserved)) ||
      (listed && group && observed?.parentAsin && group !== observed.parentAsin);
    let state;
    if (mismatched || ambiguous) state = 'unclear';
    else if (!known) state = 'observed';
    else if (!wasMember) state = before.size ? 'new' : 'observed';
    else if (previous && parent && parent !== previous) state = 'moved';
    else if (!listed && previous && group === previous && complete && (observed?.verifiedStandalone || observed?.noVariationObserved) && !parent) state = 'split';
    else if (previous && parent === previous && (listed || !complete)) state = 'same';
    else if (!previous && listed) state = 'present';
    else state = 'unclear';
    rows.push({asin, label:present.get(asin) || before.get(asin) || '',state,parent});
  }
  const count = state=>rows.filter(row=>row.state===state).length;
  const order = ['split','moved','unclear','new','present','same','observed'];
  rows.sort((a,b)=>order.indexOf(a.state)-order.indexOf(b.state));
  const state = mismatched ? 'incompatible' : !known ? 'initial' :
    count('split') ? 'split' : count('moved') ? 'moved' :
    count('unclear') || !rows.length ? 'unclear' :
    !before.size || !previous || !page.complete || !base.complete ? 'partial' : 'stable';
  return {state, rows, count, previous, current, size:present.size, oldSize:before.size};
}
