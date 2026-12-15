// From the repository root run node scripts/check-campaign-workspace.cjs with Playwright installed.
const assert = require('node:assert/strict');
const {openWorkspace, tab, runCampaignTests} = require('./campaign-test-utils.cjs');

async function checkWorkspace(page,url,viewport) {
  const narrow = viewport.width < 600;
  const field = selector => page.locator(selector).first();
  const click = sel => field(sel).click();
  const wait = sel => field(sel).waitFor({state:'visible'});
  const trial = '#trial-host ';
  const editor = '#fc-content ';
  const flow = '#flow-host ';
  const width = async name => {
    const delta = await field('.app-layout > #content').evaluate(el => el.scrollWidth - el.clientWidth);
    assert(delta <= 1,name + ' overflows the workspace by '+delta+'px');
    assert.equal(await page.locator('#subnav [role=tab]').count(),4);
    assert.equal(await page.locator('#subnav [role=tab][aria-selected=true]').count(),1);
  };
  const language = async value => {
    const index = await field('#ui-language').evaluate((el,v) => [...el.options].findIndex(o => o.value === v),value);
    await click('.site-header .language-control .unified-select-trigger');
    await click('.unified-select-popup [data-option-index="'+index+'"]');
    await page.waitForFunction(v => document.documentElement.lang === v,value);
    await width(value);
  };
  page.setDefaultTimeout(25000);
  await openWorkspace(page,url);
  await page.waitForFunction(() => window.FCHub?.ready);
  await wait(trial+'.tree-tactic .tree-config');
  const top = async selector => Math.round((await field(selector).boundingBox()).y);
  const firstControl = await top(trial+'.tree-config');
  assert(firstControl > 0 && firstControl < viewport.height-40);
  await width('Single product');
  const selected = field(trial+'.method-count');
  assert.equal(await selected.innerText(),'已选 0 项');
  const methodChoice = trial+'[data-tree-module="Amazon:ads"]';
  await click(methodChoice);
  await page.waitForFunction(() => Integration.roots['trial-host'].querySelector('.method-count')?.textContent === '已选 1 项');
  await click(methodChoice);
  assert.equal(await selected.innerText(),'已选 0 项');
  await field(trial+'.tree-root .workspace-market').waitFor();
  if (!narrow) {
    const product = await field(trial+'.tree-root img').boundingBox();
    const market = await field(trial+'.workspace-market').boundingBox();
    assert(Math.abs(product.y - market.y)<30,'Destination must be beside the product');
    const search = await field(trial+'#trial-library-search').boundingBox();
    const filter = await field(trial+'#trial-library-store + button').boundingBox();
    assert(search.y + search.height < filter.y,'Filters must clear the search');
  }
  await field('#content').evaluate(el => {el.scrollTop=0;});
  if (narrow) {
    await click('#subnav .pm-module-trigger');
    await page.keyboard.press('Escape');
    assert.equal(await field('#subnav .pm-module-trigger').getAttribute('aria-expanded'),'false');
    await click(trial+'.campaign-toggle');
    await wait(trial+'[data-store-product]');
    await click(trial+'.campaign-toggle');
    assert.equal(await field(trial+'.tree-config').evaluate(el => getComputedStyle(el).transitionDuration),'0s');
  } else {
    await field('#subnav [data-route=work]').press('ArrowRight');
    await wait(flow+'.campaign-plans');
    await page.keyboard.press('ArrowRight');
    await wait(flow+'.source-grid');
    await page.keyboard.press('Home');
    await wait(trial+'.tree-branches');
  }
  await tab(page,'sources');
  await wait(flow+'.source-card');
  assert(await page.locator(flow+'.source-card a[href^="https://"]').count() >= 3);
  await width('Platform strategies');
  await language('en');
  assert.equal(await field('#subnav [data-route=sources]').textContent(),'Platform strategies');
  await click(flow+'.page-heading [data-page=workbench]');
  await wait(trial+'.tree-branches');
  await language('zh-Hant');
  await language('zh-Hans');

  console.log(viewport.width,'navigation, strategies, language and keyboard checks complete');
  const method = (platform,key) => key === 'amazon-video' ? trial+'[data-vi-promo=amazon]' :
    trial+'[data-config="'+platform+'"][data-start-module="'+key+'"]';
  const enter = async (platform,key) => {
    await click(method(platform,key));
    await wait(editor+'.fc-tree-editor:visible');
    await wait(editor+'.fc-leaf-head [data-tree-back]');
    await width(platform+' '+key);
  };
  const back = async (platform,key,save) => {
    await click(editor+(save?'[data-tree-save]':'[data-tree-back]'));
    await wait(trial+'.rollout-map');
    await page.waitForFunction(sel => Integration.roots['trial-host'].activeElement?.matches(sel),method(platform,key).slice(trial.length));
  };
  for (const [platform,key,selector] of [
    ['Amazon','ads','[data-f140=adName]'], ['TikTok','traffic','[data-f140=adName]'],
    ['TikTok','images','#v130-prompt'], ['Amazon','detail','#v130-prompt']
  ]) {
    const input = field(editor+selector), value = 'Test · '+platform+' '+key;
    await enter(platform,key);
    if (selector.includes('f140')) {
      await wait(editor+'.fp-book');
      assert.equal(await input.count(),0);
      await click(editor+'[data-plan-edit]');
    }
    await input.fill(value);
    await language('en');
    assert.equal(await input.inputValue(),value);
    assert.equal(await field(editor+'[data-tree-save]').innerText(),'Save draft and return');
    await back(platform,key,true);
    await language('zh-Hans');
    await enter(platform,key);
    if (selector.includes('f140')) {
      assert.ok((await field(editor+'.fp-book').innerText()).includes(value));
      await click(editor+'[data-plan-edit]');
    }
    assert.equal(await input.inputValue(),value);
    await back(platform,key,false);
  }
  for (const [platform,key] of [['TikTok','partners'],['TikTok','incubation'],['TikTok','video'],['Amazon','amazon-video']]) {
    await enter(platform,key);
    if (key.endsWith('video')) {
      await click(editor+'.fc-steps [data-step="6"]');
      await wait(editor+'.fc-steps [data-step="6"][aria-current=step]');
      await width(platform+' finished video');
    } else {
      await wait(editor+'.fp-book .fp-chapter');
      await click(editor+'[data-plan-edit]');
      await wait(editor+'.p14-block');
      await click(editor+'[data-plan-cancel]');
    }
    await back(platform,key,false);
  }
  console.log(viewport.width,'eight editor entries checked');
  await click('#subnav [data-engine=flow]');
  await wait(flow+'[data-method]');
  const firstMulti = await top(flow+'.product-row');
  assert(firstMulti > 0 && firstMulti < viewport.height - 40);
  if (!narrow) assert(await top(flow+'[data-method]') < viewport.height - 40);
  const counts = await page.locator(flow+'.stats-row .stat-main').evaluateAll(
    fields => fields.map(el => parseInt(el.textContent,10)));
  assert.equal(await field(flow+'.stat-card .label').innerText(),'本地商品目录');
  assert.equal(counts[0],await page.locator(flow+'.product-row').count());
  assert.equal(counts[3],await page.evaluate(() => FCStoreListings.forRoute('monitor',Integration.catalog()).length));
  console.log(viewport.width,'catalog and monitor counts',counts[0],counts[3]);
  await width('Multiple products');
  const methodButton = field(flow+'[data-method=tt-image]');
  await methodButton.press('Enter');
  await page.waitForFunction(() => Integration.roots['flow-host'].activeElement?.matches('[data-method=tt-image]'));
  await click('#subnav .campaign-jump');
  await field(flow+'#budget').fill('169');
  await language('en');
  assert.equal(await field(flow+'#budget').inputValue(),'169');
  await language('zh-Hans');
  console.log(viewport.width,'first configuration button and multi-product row at y =',firstControl,firstMulti);

  const original = await page.evaluate(() => Integration.bridge.a.summary().campaign.choices);
  await tab(page,'promo');
  const notes = field('[name=promo-description]');
  await notes.fill('Foam texture · 画面保留原色');
  await language('en');
  await wait('#promotion-branch[lang=en]');
  assert.equal(await notes.inputValue(),'Foam texture · 画面保留原色');
  await click('[data-promo-save]');
  await wait('[data-promo-status]:not(:empty)');
  await click('[data-promo-generate]');
  await wait('[data-promo-edit]');
  await width('Generated image');
  assert.deepEqual(await page.evaluate(() => Integration.bridge.a.summary().campaign.choices),original);
  await click('[data-promo-edit]');
  await wait('#ops-page [data-studio-back]');
  await field('#ops-page [name=prompt]').fill('Keep natural light');
  await width('Creative editor');
  await click('#ops-page [data-studio-back]');
  await wait('#promotion-branch:not([hidden])');
  await click('[data-promo-edit]');
  assert.equal(await field('#ops-page [name=prompt]').inputValue(),'Keep natural light');
  await click('#ops-page [data-studio-back]');
  await click('[data-promo-back]');
  await wait(flow+'#budget:visible');
  assert.equal(await field(flow+'#budget').inputValue(),'169');
  await language('zh-Hans');
  await width('Return to multi-product setup');
}
runCampaignTests(checkWorkspace).catch(error => {console.error(error);process.exitCode = 1});
