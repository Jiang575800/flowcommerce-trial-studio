import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {createContext,runInContext} from 'node:vm';
import {createWarehouseBook} from './warehouse-book.mjs';
import {connectWarehouseBook} from './compose.mjs';

const raw=await readFile(new URL('../index.html',import.meta.url),'utf8');
const begin=raw.indexOf('window.Operations=(()=>{');
assert.ok(begin>=0);
const operations=raw.slice(begin,raw.indexOf('</script>',begin));
const storage=()=>{const values=new Map();return {getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v))};};
function workspace({shared=storage(),existing=false}={}) {
  const products=[1,2,3,4,8,13,21].map(n=>({id:'flow:sku'+n,sku:'FC-'+String(n).padStart(2,'0'),demo:true,price:25,store:'catalog'}));
  let own;
  const app={route:'warehouse',catalog:()=>products,operationsState:()=>own,
    mutateOperations:async fn=>{const outcome=fn(structuredClone(own??null));own=outcome.state;return outcome.result;}};
  const env={Integration:app,localStorage:shared,sessionStorage:storage(),document:new EventTarget(),addEventListener(){},
    navigator:{locks:{request:async(_key,fn)=>fn()}}};
  const vm=createContext({window:env,Integration:app,structuredClone,crypto:globalThis.crypto});
  runInContext(operations,vm);
  if(existing){own=env.Operations.blank();env.Operations.saveWarehouse(own,{id:'MAIN',name:'Shop warehouse'});}
  const book=createWarehouseBook(env), ui=book.forUI(env.Operations);
  return {book,ui,app,op:env.Operations,own:()=>own};
}

test('the static warehouse has balanced inventory, complete policies, dated documents and movements',()=>{
  const {book,op,own}=workspace();
  const s=book.data();
  assert.equal(book.mode(),'trial');assert.equal(s.warehouseBook.source,'simulation');
  assert.deepEqual([s.variants.length,s.warehouses.length,s.policies.length],[8,2,16]);
  assert.deepEqual([s.purchases.length,s.outbounds.length,s.transfers.length,s.returns.length],[3,3,2,2]);
  assert.equal(s.ledger.length,31);
  assert.equal(s.ledger.every(row=>row.actor&&row.at&&row.reason&&row.sourceType==='simulation'),true);
  const sku=s.variants[0].id;
  assert.deepEqual({...op.balance(s,sku,'WH-LA')},{known:true,onHand:42,reserved:0,inspection:2,frozen:0,damaged:0,unavailable:2,available:40});
  assert.deepEqual({...op.balance(s,sku,'WH-SZ')},{known:true,onHand:132,reserved:0,inspection:0,frozen:0,damaged:0,unavailable:0,available:132});
  for(const v of s.variants)for(const w of s.warehouses){
    const b=op.balance(s,v.id,w.id);
    assert.equal(b.known,true);assert.ok(b.available>=0);
    assert.ok(Number.isFinite(op.forecast(s,v.id,w.id,30).available));
  }
  assert.deepEqual([...s.ledger].map(x=>x.at),[...s.ledger].map(x=>x.at).sort());
  assert.equal(op.validate(s),true);
  assert.equal(own(),undefined);
});

test('receiving a trial order persists only to its own book and resumes after refresh',async()=>{
  const shared=storage(),a=workspace({shared});
  const apply=()=>a.ui.tx(s=>a.op.receive(s,'PO-1003',0,6,'Operator','receipt-test'));
  await apply();await apply();
  const b=workspace({shared});
  assert.equal(b.book.data().purchases.find(p=>p.id==='PO-1003').lines[0].received,6);
  assert.equal(b.book.data().ledger.filter(r=>r.id==='receipt-test').length,1);
  a.book.select('own');
  assert.equal(a.ui.data().warehouses.length,0);
  await a.ui.tx(s=>a.op.saveWarehouse(s,{id:'REAL',name:'My warehouse'}));
  assert.deepEqual([...a.own().warehouses].map(w=>w.id),['REAL']);
  a.book.select('trial');assert.equal(a.ui.data().warehouses.length,2);
  a.app.route='monitor';assert.equal(a.ui.data().warehouses[0].id,'REAL');
  assert.equal(workspace({existing:true}).book.mode(),'own');
});

test('composition connects only the static warehouse renderer and preserves the ordinary shell',()=>{
  const base=raw.replace('</head>','<script>window.FCStaticDemo=true</script></head>');
  const result=connectWarehouseBook(base);
  assert.ok(result.includes('window.FCWarehouseBook.forUI(Operations)'));
  assert.equal(connectWarehouseBook(result),result);
  assert.ok(!raw.includes('id="fc-warehouse-book"'));
});
