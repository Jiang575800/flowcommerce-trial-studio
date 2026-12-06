import {fields, textField, requireInput, validId, MODES, RequestError} from './research-common.mjs';
import {loadMarketProduct, openMarketDatabase, validateProductFacts} from './market-product.mjs';
import {searchUsMarket, resolveQuery, readMatchingRows, withMarketQuery} from './us-market.mjs';
import {searchSimulatedMarket} from './simulated-market.mjs';
import {readResearchWorkflow} from './research-workflow.mjs';

export function createResearchContext(store, input, resolveFilter = resolveQuery) {
  fields(input, ['kind','query','productType','selectionRef','productFacts','purchaseQuantity','modes','entryDirectionId']);
  const query = textField(input.query,'query');
  const productType = textField(input.productType,'productType',60);
  requireInput(Number.isSafeInteger(input.purchaseQuantity) && input.purchaseQuantity >= 1 && input.purchaseQuantity <= 100000,'purchaseQuantity');
  fields(input.modes,['community','sourcing'],'modes');
  for (const key of ['community','sourcing']) requireInput(MODES.includes(input.modes[key]),`modes.${key}`);
  if (input.kind !== undefined) {
    fields(input, ['kind','query','productType','purchaseQuantity','modes']);
    requireInput(input.kind === 'product_keyword','kind');
    requireInput(query === productType && /[\p{L}\p{N}]/u.test(productType),'productType','请提供明确商品关键词');
    requireInput(input.modes.community === 'live' && input.modes.sourcing === 'live','modes','关键词研究仅支持实时来源');
    const status = 'ready';
    const context = store.createContext({kind: input.kind, query, productType, selectionRef: null, purchaseQuantity: input.purchaseQuantity,
      modes: input.modes, marketSnapshot: {status: 'not_assessed', source: {kind: 'product_keyword'}, legal: {status: 'not_assessed'}}, status});
    return {context,status,contextId:context.id,revision:context.revision,modes:context.modes};
  }
  requireInput(/\p{Script=Han}/u.test(productType),'productType','须明确中文商品类型');
  const ref = input.selectionRef;
  fields(ref,['sourceAsin','market','platform','sourceMode','sourceVersion','simulationVersion','ruleVersion','factsDigest'],'selectionRef');
  for (const key of ['sourceAsin','market','platform','sourceMode','sourceVersion','ruleVersion','factsDigest']) textField(ref[key],`selectionRef.${key}`,200);
  if (ref.sourceMode === 'simulated') textField(ref.simulationVersion,'selectionRef.simulationVersion',200);
  const productFacts = input.productFacts === undefined ? [] : input.productFacts;
  let resolved;
  try { resolved = resolveFilter(query); }
  catch (error) {
    if (error.status === 400) throw new RequestError(400,'INVALID_RESEARCH_INPUT',error.message);
    throw error;
  }
  return withMarketQuery(resolved, filter => saveResearchContext(store, input, {query, productType, ref, productFacts}, filter));
}

function saveResearchContext(store, input, {query, productType, ref, productFacts}, filter) {
  let loaded, marketSnapshot;
  try {
    loaded = loadMarketProduct({...ref,productFacts});
    const parameters = {query,productFacts,pageSize:1,ruleVersion:ref.ruleVersion};
    marketSnapshot = ref.sourceMode === 'historical' ? searchUsMarket(parameters,()=>filter)
      : searchSimulatedMarket({...parameters,market:ref.market,platform:ref.platform},()=>filter);
    const {db} = openMarketDatabase(ref.sourceMode);
    try {
      const rows = readMatchingRows(db,filter,1,1,ref.sourceMode === 'simulated' ? {market:ref.market,platform:ref.platform} : null,
        validateProductFacts(productFacts,ref.market,ref.ruleVersion),ref.sourceAsin,false,ref.ruleVersion);
      requireInput(rows.selectedMatched,'query','所选商品不属于该查询的完整匹配集');
    } finally { db.close(); }
  } catch (error) {
    if (error.status === 400 && error.code !== 'INVALID_RESEARCH_INPUT') throw new RequestError(400,'INVALID_RESEARCH_INPUT',error.message);
    throw error;
  }
  let selectedDirection = null;
  if (input.entryDirectionId !== undefined) {
    const directionId = validId(input.entryDirectionId,'entryDirectionId');
    const direction = marketSnapshot.entryScreening?.directions.find(item => item.id === directionId);
    requireInput(Boolean(direction),'entryDirectionId','所选方向不属于本次市场分析，请重新获取市场方向');
    requireInput(direction.representatives.some(item => item.asin === loaded.selectionRef.sourceAsin),
      'entryDirectionId','所选商品不是该方向返回的代表商品');
    selectedDirection = structuredClone(direction);
  }
  const {products, ...statistics} = marketSnapshot;
  const status = loaded.legal.status === 'not_flagged' ? 'ready' : 'blocked';
  const context = store.createContext({query,productType,selectionRef:loaded.selectionRef,productFacts,purchaseQuantity:input.purchaseQuantity,
    modes:input.modes, marketSnapshot:{...statistics,product:loaded.product,legal:loaded.legal},selectedDirection,status});
  return {context,status,contextId:context.id,revision:context.revision,modes:context.modes};
}

export function readResearchContext(store, id, query = {}) {
  validId(id); fields(query,['view','snapshotId'],'query');
  const context = store.getContext(id);
  const view = query.view ?? 'summary';
  requireInput(['summary','evidence'].includes(view),'view');
  const base = {contextId:id,revision:context.revision,modes:context.modes,status:context.status};
  if (view === 'evidence') {
    validId(query.snapshotId,'snapshotId');
    const snapshot = store.getRecord('snapshot',query.snapshotId,id);
    return {...base,snapshot,evidence:store.listRecords('evidence',id).filter(item=>item.snapshotIds.includes(snapshot.id))};
  }
  requireInput(query.snapshotId === undefined,'snapshotId','仅evidence视图支持');
  const stages = store.listRecords('snapshot',id).map(({payload,...summary})=>summary);
  const selectionId = store.getCurrent(id,'selection');
  const selection = selectionId ? store.getRecord('selection',selectionId,id) : null;
  if (selection && store.getCurrent(id,'suppliers') !== selection.snapshotId) selection.status='stale';
  const planId = store.getCurrent(id,'plan');
  const latestPlan = planId ? store.getRecord('handoff',planId,id) : null;
  if (latestPlan) latestPlan.current = latestPlan.selectionId === selectionId && selection?.status !== 'stale';
  const summary = {...base,context,stages,claimCount:store.listRecords('claim',id).length,candidateCount:store.listRecords('candidate',id).length,
    selection,latestPlan,missingInputs:selection?.status==='stale' ? ['货源已刷新，请重新选择']
      : latestPlan?.current ? latestPlan.missingInputs ?? latestPlan.result?.missingInputs ?? []
      : selection?.missingInputs ?? ['尚未选择货源']};
  return {...summary,workflow:readResearchWorkflow(store,context,summary)};
}
