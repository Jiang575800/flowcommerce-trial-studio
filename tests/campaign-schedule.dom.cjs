// Optional JSDOM interaction suite. Uses the same setup as campaign-review.dom.cjs.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {JSDOM} = require(process.env.JSDOM_MODULE || 'jsdom');
const source = fs.readFileSync(require.resolve('../studio/campaign-schedule.js'),'utf8');

function setup() {
  const {window:w} = new JSDOM('<body><main></main><section id="campaign-comparison"><button data-cw="schedule"></button><div class="cr-stage"><dl class="cr-metrics"></dl><div class="cr-spread"></div></div></section></body>',{runScripts:'outside-only'});
  w.FCStoreListings = {text:(zh,en)=>en};
  w.eval(source);
  const page = w.document.querySelector('section'), trigger = page.querySelector('button');
  const root = w.document.querySelector('main').attachShadow({mode:'open'});
  const draft = {name:'<b>original</b>',budget:150,from:'2026-11-25',to:'2026-12-01',goal:'sales'};
  const stats = {applied:0,inputs:[],escaped:0};
  for (const key of Object.keys(draft)) {
    const input = w.document.createElement('input');
    input.dataset.config = key;
    input.value = draft[key];
    root.append(input);
  }
  root.addEventListener('input',e=>stats.inputs.push([e.target.dataset.config,e.target.value]));
  page.addEventListener('keydown',e=>{if (e.key==='Escape') stats.escaped++});
  const onApply = () => {stats.applied++; trigger.replaceWith(trigger.cloneNode())};
  w.FCCampaignSchedule.open({page,trigger,root,draft,onApply});
  const form = page.querySelector('form');
  const fill = (key,value) => {
    form.elements[key].value = value;
    form.elements[key].dispatchEvent(new w.Event('input',{bubbles:true}));
  };
  return {page,trigger,form,fill,draft,stats,w};
}
test('shared plan changes remain inline and update each native field only on Apply',()=>{
  const {form,fill,draft,stats,w,page} = setup();
  assert.equal(form.querySelector('b'), null);
  assert.equal(form.elements.name.value,draft.name);
  assert.match(form.querySelector('output').textContent,/7 days.*\$1,050/);
  fill('budget',120);
  fill('from','2026-12-02');
  form.requestSubmit();
  assert.equal(stats.applied,0);
  fill('to','2026-12-02');
  fill('name','  Revised  ');
  fill('goal','test');
  assert.equal(draft.budget,150);
  assert.match(form.querySelector('output').textContent,/1 day.*\$120/);
  form.requestSubmit();
  assert.equal(stats.applied,1);
  assert.deepEqual(draft,{name:'Revised',budget:120,from:'2026-12-02',to:'2026-12-02',goal:'test'});
  assert.deepEqual(Object.fromEntries(stats.inputs),{...draft,budget:'120'});
  assert.equal(w.document.activeElement,page.querySelector('[data-cw=schedule]'));
});
test('invalid budgets cannot submit, Escape closes only the inline editor and leaves the working draft alone',()=>{
  const {form,fill,draft,stats,w,trigger} = setup();
  for (const v of ['',0,1.5,100001]) {
    fill('budget',v);
    form.requestSubmit();
    assert.equal(stats.applied,0);
  }
  form.elements.from.dispatchEvent(new w.KeyboardEvent('keydown',{bubbles:true,cancelable:true,key:'Escape'}));
  assert.equal(stats.escaped,0);
  assert.equal(form.isConnected,false);
  assert.equal(w.document.activeElement,trigger);
  assert.equal(draft.budget,150);
  assert.deepEqual(stats.inputs,[]);
});
