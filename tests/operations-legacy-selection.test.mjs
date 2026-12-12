import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('window.Operations=(()=>{');
assert.ok(start >= 0);
const source = html.slice(start, html.indexOf('</script>', start));

test('adding a current product preserves recorded stock for a product removed from the catalog', async () => {
  const retired = {id:'trial:pouch', sku:'TRIAL-POUCH', store:'Original sample store', sourceId:'pouch', source:'trial'};
  const current = {id:'flow:demo-example', sku:'FC-13', store:'Sample library', sourceId:'demo-example', source:'flow'};
  let catalog = [retired, current];
  let state;
  const Integration = {
    catalog: () => catalog,
    operationsState: () => state,
    mutateOperations: async change => {
      const {state: next, result} = change(structuredClone(state));
      state = next;
      return result;
    },
    bridge: {a:{products:()=>[]}},
  };
  const window = {};
  runInNewContext(source, {window, Integration, structuredClone, crypto:globalThis.crypto});
  const op = window.Operations;
  state = op.blank();
  op.saveWarehouse(state, {id:'WH',name:'Warehouse',type:'local'});
  op.saveVariant(state, {id:'V-OLD',productId:retired.id,sku:'OLD-RED',price:null});
  op.move(state, {id:'OPEN-OLD',variantId:'V-OLD',warehouseId:'WH',actor:'Operator',reason:'Opening stock',delta:{onHand:4},verified:true});
  const variant = structuredClone(state.variants[0]);
  const ledger = structuredClone(state.ledger[0]);

  catalog = [current];
  await op.tx(draft => op.batch(draft, [current.id]));

  assert.deepEqual([...op.activeBatch().productIds], [current.id]);
  assert.deepEqual(structuredClone(state.variants[0]), variant);
  assert.deepEqual(structuredClone(state.ledger[0]), ledger);
  assert.equal(op.balance(state, 'V-OLD', 'WH').available, 4);
  assert.throws(() => op.saveVariant(state, {productId:'flow:unknown',sku:'NEW',price:null}), /productMissing/);
  assert.throws(() => op.batch(state, ['flow:unknown']), /productMissing/);
  state.variants.push({...variant, id:'V-OLD-DUPLICATE'});
  assert.throws(() => op.validate(state), /duplicateSKU/);
});
