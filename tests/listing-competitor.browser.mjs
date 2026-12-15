// Run against each local preview: node tests/listing-competitor.browser.mjs http://127.0.0.1:43220/
// Use an installed Playwright, or provide its ESM entry via PLAYWRIGHT_MODULE. No shared profile.
import assert from 'node:assert/strict';
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = new URL(process.argv[2] || 'http://127.0.0.1:43220/');
assert.ok(['localhost','127.0.0.1'].includes(base.hostname));
const browser = await chromium.launch({channel:process.env.CHROME_CHANNEL || 'chrome',args:['--disable-crashpad-for-testing']});
const errors = [];
const page = await browser.newPage({viewport:{width:1440,height:980},locale:'zh-CN'});
page.on('pageerror',error=>errors.push(error.stack));
page.setDefaultTimeout(10000);
const cost = p=>p.locator('#trial-host [data-cost-competitors]');
const find = selector=>cost(page).locator(selector);
const studio = selector=>page.locator('#fc-content').locator(selector);
const first = selector=>find(selector).first();
const click = selector=>first(selector).click();
const key = name=>page.keyboard.press(name);
const route = async (n,platform,step)=>{
  await page.waitForFunction(([n,platform,step])=>{
    const current = window.FCHub?.status;
    return Integration.route==='fc-listing' && current?.i===n && current.platform===platform && current.stage===step &&
      location.hash==='#studio/'+n+'/'+platform+'/'+step;
  },[n,platform,step]);
};
async function costRoute(n,platform) {
  await page.waitForFunction(([n,platform])=>{
    const app=window.Integration, item=window.FCproducts?.find(p=>p.n===n);
    const panel=app?.roots['trial-host']?.querySelector('[data-cost-competitors]');
    return app?.route==='cost' && location.hash==='#flow/cost' && item &&
      app.current()?.id==='flow:'+item.id && panel?.dataset.sku===item.sku &&
      panel.dataset.platform===platform && !!panel.shadowRoot?.querySelector('.cmp-view');
  },[n,platform]);
  await first('.cmp-view').waitFor();
  assert.equal(await find('#footstep').count(),0);
}
async function listing(p) {
  const next=p.locator('#trial-host [data-cost-next]');
  if (await p.evaluate(()=>!!window.FCStaticDemo)) {
    const above=await next.evaluate(button=>{
      const host=Integration.roots['trial-host'].querySelector('[data-cost-competitors]');
      return button.getBoundingClientRect().bottom<=host.getBoundingClientRect().top+1;
    });
    assert.ok(above,'competitor analysis should follow the cost actions');
    await next.click();
  } else await p.evaluate(()=>Integration.show('fc-listing','flow'));
}
async function facts(n,platform,selected) {
  const before=await page.evaluate(()=>Integration.current().id);
  await listing(page);
  await route(n,platform,0);
  assert.equal(await page.evaluate(()=>Integration.current().id),before);
  assert.deepEqual(await studio('.pw-steps button[data-step]').evaluateAll(buttons=>buttons.map(b=>Number(b.dataset.step))),[0,2,3,4,5,6,7]);
  assert.equal(await page.evaluate(()=>FCHub.status.selected),selected);
}
async function copy(n,platform,selected) {
  await facts(n,platform,selected);
  await studio('#primary').click();
  await route(n,platform,2);
}
async function visit(n=12,platform='amazon') {
  await page.goto(base.href+'#studio/'+n+'/'+platform+'/1',{waitUntil:'domcontentloaded'});
  await costRoute(n,platform);
}
async function locale(value) {
  await page.evaluate(async value=>{
    if (UII18n.locale!==value) await UII18n.set(value);
    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
  },value);
}
const geometry = ()=>find('.cmp-card').evaluateAll(cards=>[document.querySelector('#content').scrollTop,
  ...cards.map(c=>
    [c.offsetLeft,c.offsetTop,c.offsetWidth,c.offsetHeight])]);
const checked = async count=>{
  assert.equal(await find('[data-ref]:checked').count(),count);
  assert.equal(await page.evaluate(()=>FCHub.snapshot.references),count);
  assert.match(await first('.cmp-filter button+button').textContent(),new RegExp('\\D'+count+'\\D'));
};

async function matrix() {
  await visit();
  let cases=0;
  for (const platform of ['amazon','tiktok']) {
    await click('[data-cost-platform='+platform+']');
    await costRoute(12,platform);
    for (const lang of ['zh-Hans','zh-Hant','en']) {
      await locale(lang);
      await costRoute(12,platform);
      const contents = await first('.cmp-view').innerText();
      assert.doesNotMatch(contents,/检索|檢索|资料来源|素材与依据|新增参考|新增參考|示例|快照|存档|本地参考|Search criteria|Reload candidates|Assets and sources/);
      assert.equal(await find('[data-prompt=research]').count(),0);
      if (lang==='en') assert.doesNotMatch(contents,/\p{Script=Han}/u);
      if (lang==='zh-Hant') assert.match(contents,/查看詳情/);
      assert.match(contents,platform==='amazon' ? /2K\+/ : /1\.1K/);
      for (const width of [1600,1280,1024,768,390,320]) {
        await page.setViewportSize({width,height:900});
        await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
        const result = await first('.cmp-view').evaluate(root=>{
          const cards=[...root.querySelectorAll('.cmp-card')];
          const sizes=cards.map(card=>{
            const box=card.getBoundingClientRect();
            return [box.width,box.height,...['.cmp-name','.cmp-seller','.cmp-numbers','.cmp-actions'].map(key=>
              card.querySelector(key).getBoundingClientRect().top-box.top)];
          });
          const maxDelta=Math.max(...sizes.flatMap(row=>row.map((v,i)=>Math.abs(v-sizes[0][i]))));
          const overflow=[document.documentElement,document.querySelector('#content'),root,...root.querySelectorAll('.cmp-grid,.cmp-card,.cmp-actions,.cmp-sales')]
            .filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.className);
          const ratio=cards[0].querySelector('.cmp-cover').getBoundingClientRect();
          return {count:cards.length,cols:cards.filter(c=>c.offsetTop===cards[0].offsetTop).length,
            maxDelta,overflow,ratio:ratio.width/ratio.height};
        });
        const context = [platform,lang,width,JSON.stringify(result)].join(' ');
        assert.equal(result.count,10,context);
        if (width>=1280) assert.equal(result.cols,4,context);
        assert.ok(result.maxDelta<1 && Math.abs(result.ratio-4/3)<0.01,context);
        assert.deepEqual(result.overflow,[],context);
        cases++;
      }
    }
  }
  console.log(cases+' responsive layouts verified');
  await page.setViewportSize({width:1440,height:980});
  await locale('zh-Hans');
}

async function interactions(platform,manualURL) {
  await visit(12,platform);
  await checked(0);
  await click('.cmp-filter button+button');
  await first('.cmp-empty').waitFor();
  await click('.cmp-filter button');
  await click('.cmp-check');
  await find('.cmp-check').nth(1).check();
  await checked(2);
  await click('.cmp-filter button+button');
  assert.equal(await find('.cmp-card:visible').count(),2);
  await click('.cmp-details');
  await click('.cmp-options button');
  await checked(1);
  await key('Escape');
  await first('.cmp-drawer').waitFor({state:'detached'});
  assert.equal(await find('.cmp-card:visible').count(),1);
  assert.equal(await first('.cmp-filter button+button').getAttribute('aria-pressed'),'true');
  await click('.cmp-filter button');
  const trigger=find('.cmp-details').nth(1);
  await trigger.scrollIntoViewIfNeeded();
  await trigger.focus();
  const before=await geometry();
  await key('Enter');
  await first('.cmp-drawer').waitFor();
  assert.deepEqual(await geometry(),before);
  const original=await first('.cmp-photo img').getAttribute('src');
  if (await find('.cmp-thumb').count()>1) {
    await find('.cmp-thumb').nth(1).click();
    assert.notEqual(await first('.cmp-photo img').getAttribute('src'),original);
  }
  await click('.cmp-photo');
  await click('.cmp-enlarge');
  assert.ok(await first('.cmp-zoom .cmp-body').evaluate(el=>el.scrollWidth>el.clientWidth));
  await key('Escape');
  await first('.cmp-zoom').waitFor({state:'detached'});
  assert.ok(await first('.cmp-photo').evaluate(el=>el.matches(':focus')));
  if (platform==='amazon') {
    assert.ok(await find('.cmp-clip').count());
    for (const label of ['核心卖点','商品规格','A+ 图文','评价分析']) {
      const section=find('.cmp-section').filter({hasText:label}).first();
      await section.locator('summary').click();
      assert.ok(await section.evaluate(el=>el.open && el.children.length>1));
    }
  }
  const drawerText=await first('.cmp-drawer').textContent();
  assert.doesNotMatch(drawerText,/快照|来源|未核验|同编号|示例|存档|索引|新增参考/);
  await click('.cmp-close');
  await first('.cmp-drawer').waitFor({state:'detached'});
  assert.ok(await trigger.evaluate(el=>el.matches(':focus')));
  assert.deepEqual(await geometry(),before);
  await checked(1);
  await trigger.click();
  await page.mouse.click(45,190);
  await first('.cmp-drawer').waitFor({state:'detached'});
  const originalLink=await first('.cmp-actions a').getAttribute('href');
  // Verify the actual new tab and target without depending on a live storefront.
  await page.context().route(originalLink,route=>route.fulfill({status:200,body:'Product'}));
  const [popup]=await Promise.all([page.waitForEvent('popup'),click('.cmp-actions a')]);
  await popup.waitForURL(originalLink,{waitUntil:'domcontentloaded'});
  assert.equal(popup.url(),originalLink);
  await popup.close();
  await checked(1);
  await click('[data-cmp-add]');
  const submit=()=>click('.cmp-add [type=submit]');
  await submit();
  assert.match(await first('.cmp-error').innerText(),/名称/);
  const id='Manual '+platform;
  await first('#manualRefName').fill(id+' — '+'long name '.repeat(20));
  for (const bad of ['bad link',platform==='amazon'?'https://shop.tiktok.com/us/pdp/1731830171066208472':'https://www.amazon.com/dp/B0CMLFBTHK',originalLink+'?ref=again']) {
    await first('#manualRefUrl').fill(bad);
    await submit();
    assert.match(await first('.cmp-error').innerText(),bad.includes('again')?/已在/:/HTTPS/);
  }
  await first('#manualRefUrl').fill(manualURL);
  await first('#manualRefNote').fill('Notes & <original>');
  await submit();
  await first('.cmp-add').waitFor({state:'detached'});
  await checked(2);
  const sizes = await geometry();
  assert.equal(sizes.length,12);
  assert.ok(sizes.slice(1).every(row=>row[3]===sizes[1][3]));
  await page.reload({waitUntil:'domcontentloaded'});
  await costRoute(12,platform);
  await first('.cmp-missing').waitFor();
  await checked(2);
  await find('.cmp-details').last().click();
  assert.match(await first('.cmp-drawer').textContent(),/Notes & <original>/);
  assert.equal(await find('.cmp-drawer .cmp-stage').count(),0);
  await key('Escape');
  await copy(12,platform,2);
  for (const step of [2,3,5]) {
    await studio('button[data-step="'+step+'"]').click();
    await route(12,platform,step);
    if (step===2) await studio('[data-copy-action="settings"]').click();
    if (step===3) await studio('[data-w130=visual-settings]').click();
    const proof=step===5?'.f31-refs':'.v130-proof';
    assert.ok((await studio(proof).allTextContents()).join('').includes(id),'missing selection on step '+step);
  }
  await studio('button[data-step="2"]').click();
  await route(12,platform,2);
  await studio('#back').click();
  await route(12,platform,0);
  await studio('.lr-intake').waitFor();
  await page.evaluate(platform=>FCHub.open(12,platform,1),platform);
  await costRoute(12,platform);
  await checked(2);
  console.log(platform+' selection, modal, drawer, persistence, links and downstream references verified');
}

async function legacy() {
  await visit();
  await page.evaluate(()=>{
    const key=history.state.listingStudioDraft, state=JSON.parse(localStorage[key]);
    const draft=state.drafts['US/en-US'];
    draft.prompts.research='只看 NISHEL';
    draft.ranPrompts.research='只看 HOTOR';
    draft.refs=draft.refs.filter(row=>row.brand==='NISHEL' || row.manual);
    draft.catalogRevision=120;
    localStorage[key]=JSON.stringify(state);
  });
  await page.reload({waitUntil:'domcontentloaded'});
  await costRoute(12,'amazon');
  await first('.cmp-missing').waitFor();
  assert.equal(await find('.cmp-card').count(),11);
  await checked(2);
  await click('[data-cost-platform=tiktok]');
  await costRoute(12,'tiktok');
  await checked(2);
  assert.match(await find('.cmp-name').last().textContent(),/Manual tiktok/);
  await visit(2);
  await checked(0);
  await copy(2,'amazon',0);
  await visit(26,'tiktok');
  assert.ok(await find('.cmp-card').count()>0);
  // The legacy product only hands deliberate selections to its listing copy.
  const card = first('.cmp-card');
  const box = card.locator('.cmp-check');
  const href = await card.locator('.cmp-actions a').evaluate(a=>a.href);
  await box.uncheck();
  await box.check();
  const copyReferences = async()=>{
    await copy(26,'tiktok',await find('.cmp-check:checked').count());
    const settings = studio('[data-copy-action="settings"]');
    if (await settings.getAttribute('aria-expanded')!=='true') await settings.click();
    await studio('#lc-copy-settings').waitFor();
    return studio('#lc-copy-settings .v130-proof a').evaluateAll(links=>links.map(a=>a.href));
  };
  assert.ok((await copyReferences()).includes(href));
  await visit(26,'tiktok');
  await box.uncheck();
  assert.ok(!(await copyReferences()).includes(href));
  await visit(12);
  await checked(2);
  const selected = await page.evaluate(()=>Integration.current().id);
  await facts(12,'amazon',2);
  await studio('[data-fc-list-product]').click();
  await page.waitForURL('**/#tree/12');
  const handoff = await page.evaluate(()=>({
    id: Integration.current().id,
    listed: FCStoreListings.isListed(Integration.current().id),
    promoted: Integration.bridge.b.draft().productIds
  }));
  assert.deepEqual(handoff,{id:selected, listed:true, promoted:[selected.slice('flow:'.length)]});
  console.log('legacy restore, product/platform isolation, empty selection, promotion routing verified');
}

async function merchant() {
  const p=await browser.newPage({viewport:{width:1440,height:980},locale:'zh-CN'});
  p.on('pageerror',error=>errors.push(error.stack));
  const q=s=>p.locator('#listing-panel '+s).first();
  const cmp=s=>cost(p).locator(s).first();
  const scope=async platform=>{
    await p.waitForFunction(platform=>{
      const app=window.Integration, editor=window.FlowListing;
      const host=app?.roots['trial-host']?.querySelector('[data-cost-competitors]');
      return app?.route==='cost' && app.current()?.sku==='CMP-M001' &&
        editor?.scope?.productId===app.current().id && editor.scope.platform===platform &&
        host?.dataset.platform===platform && !!host.shadowRoot?.querySelector('.cmp-view');
    },platform);
    await cmp('.cmp-view').waitFor();
  };
  await p.goto(base.href+'#flow/catalog',{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>window.FCHub?.ready && window.FCCatalog?.ready);
  await p.evaluate(()=>Integration.bridge.b.modal('import'));
  await p.locator('#import-file').first().setInputFiles({
    name:'qa.csv',mimeType:'text/csv',
    buffer:Buffer.from('name,sku,price,store,category,platforms\nTest pouch,CMP-M001,16.00,Local QA,Bags,Amazon;TikTok Shop\n')
  });
  await p.locator('[data-action="do-import"]').first().click();
  await p.waitForFunction(()=>Integration.catalog().some(row=>row.sku==='CMP-M001'));
  await p.evaluate(()=>{
    Integration.select(Integration.catalog().find(row=>row.sku==='CMP-M001').id);
    Integration.show('cost','trial');
  });
  await scope('amazon');
  await cmp('.cmp-empty').waitFor();
  await cmp('[data-cmp-add]').click();
  await cmp('#manualRefName').fill('Personal reference');
  await cmp('#manualRefUrl').fill('https://www.amazon.com/dp/B000000008');
  await cmp('#manualRefNote').fill('Short packaging');
  await cmp('.cmp-add [type=submit]').click();
  await cmp('.cmp-details').click();
  assert.match(await cmp('.cmp-drawer').innerText(),/Short packaging/);
  await p.keyboard.press('Escape');
  await cmp('.cmp-drawer').waitFor({state:'detached'});
  await listing(p);
  await q('[data-tab=facts][aria-pressed=true]').waitFor();
  assert.equal(await p.locator('#listing-panel [data-tab=competitors]').count(),0);
  for (const tab of ['copy','images','video']) {
    await q('[data-tab='+tab+']').click();
    await q('[data-tab='+tab+'][aria-pressed=true]').waitFor();
    assert.match(await q('.lm-reference-notes').textContent(),/Personal reference/);
  }
  await p.evaluate(()=>Integration.show('cost','trial'));
  await scope('amazon');
  await cmp('.cmp-check:checked').waitFor();
  await cmp('[data-cost-platform=tiktok]').click();
  await scope('tiktok');
  await cmp('.cmp-empty').waitFor();
  assert.equal(await cost(p).locator('.cmp-card').count(),0);
  await cmp('[data-cost-platform=amazon]').click();
  await scope('amazon');
  await cmp('.cmp-check:checked').waitFor();
  await p.reload({waitUntil:'domcontentloaded'});
  await scope('amazon');
  await cmp('.cmp-check:checked').waitFor();
  assert.equal(await p.evaluate(()=>FlowListing.getDraft().competitors.selected.length),1);
  await p.close();
  console.log('merchant draft, copy, platform change and reload verified');
}

try {
  await matrix();
  await interactions('amazon','https://www.amazon.com/dp/B000000001');
  await interactions('tiktok','https://shop.tiktok.com/us/pdp/sample/1730000000000000012');
  await legacy();
  await merchant();
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
}
