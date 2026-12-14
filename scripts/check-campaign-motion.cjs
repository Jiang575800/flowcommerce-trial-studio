// Check browser-generated animation events on the actual cards, including inside the two shadow roots.
const assert = require('node:assert/strict');
const {openWorkspace,tab,runCampaignTests} = require('./campaign-test-utils.cjs');

async function checkMotion(page,url,{width}) {
  page.setDefaultTimeout(25000);
  await page.addInitScript(() => {
    window.entries = [];
    const seen = new WeakSet();
    function capture(event) {
      if (event.animationName !== 'campaign-card-in') return;
      const card = event.target;
      const kind = ['store-catalog','tree-branch','stat-card','product-panel','branch',
        'section-card','source-grid','promo-editor','promo-results'].find(name => card.classList.contains(name));
      const animation = card.getAnimations().find(item => item.animationName === event.animationName);
      const frames = animation?.effect.getKeyframes().map(item => [Number(item.opacity),item.transform]);
      window.entries.push({kind, event:event.type, seconds:event.elapsedTime,frames});
    }
    document.addEventListener('integration-route-change', () => {
      for (const root of [document, ...Object.values(window.Integration.roots)]) {
        if (!root || seen.has(root)) continue;
        seen.add(root);
        for (const event of ['animationstart','animationend','animationcancel']) root.addEventListener(event,capture);
      }
    });
  });
  let reduced = false;
  const single = ['store-catalog','tree-branch','tree-branch','tree-branch'];
  const multi = ['stat-card','stat-card','stat-card','stat-card','product-panel','branch','branch','branch'];
  const take = async (label,cards=[]) => {
    const expected = reduced ? [] : [...cards].sort();
    // First render may still be loading the shadow stylesheet. Wait for real completion.
    if (expected.length) {
      await page.waitForFunction(n => window.entries.filter(e=>e.event==='animationend').length >= n,
        expected.length,{timeout:6000});
    } else {
      await page.waitForTimeout(300);
    }
    const events = await page.evaluate(() => window.entries.splice(0));
    const starts = events.filter(e => e.event === 'animationstart');
    const ends = events.filter(e => e.event === 'animationend');
    assert.deepEqual(starts.map(e=>e.kind).sort(),expected,label+' entry starts');
    assert.deepEqual(ends.map(e=>e.kind).sort(),expected,label+' entry ends');
    assert.equal(events.length,2*expected.length,label+' unexpected cancellation');
    for (const row of ends) assert.equal(row.seconds,.18);
    for (const row of starts) {
      assert.equal(row.frames[0][0],.72);
      assert.match(row.frames[0][1],/translateY\(5px\)/);
      assert.equal(row.frames[1][0],1);
    }
    console.log(width,reduced?'reduce':'normal',label,starts.length,'entries');
  };
  const click = selector => page.locator(selector).first().click();
  const trial = '#subnav [data-engine=trial]';
  const flow = '#subnav [data-engine=flow]';
  await page.emulateMedia({reducedMotion:'no-preference'});
  await openWorkspace(page,url);
  for (reduced of [false,true]) {
    if (reduced) {
      await page.emulateMedia({reducedMotion:'reduce'});
      await click(trial);
    }
    await page.locator('#trial-host .tree-branches').waitFor();
    await take('single',single);
    await click('#trial-host [data-tree-module="Amazon:ads"]');
    await take('single selection');
    await page.locator(trial).focus();
    await page.keyboard.press('Tab');
    assert(await page.locator(flow).evaluate(el => el.matches(':focus-visible') &&
      getComputedStyle(el).outlineStyle==='solid' && parseFloat(getComputedStyle(el).outlineWidth)>=2));
    await page.keyboard.press('Enter');
    await page.locator('#flow-host .product-panel').waitFor();
    await take('multiple',multi);
    const method = page.locator('#flow-host [data-method=tt-image]').first();
    await method.hover();
    await page.mouse.down();
    await page.waitForTimeout(120);
    const pressed = await method.evaluate(el => {
      const s = getComputedStyle(el);
      return {active:el.matches(':active'),shadow:s.boxShadow,transform:s.transform};
    });
    await page.mouse.up();
    assert.ok(pressed.active);
    assert.match(pressed.shadow,/inset/);
    if (reduced) assert.equal(pressed.transform,'none');
    else assert.match(pressed.transform,/matrix\(0\.98/);
    const search = page.locator('#flow-host #product-search');
    await search.fill('FC-02');
    await search.press('Enter');
    await page.waitForFunction(() => Integration.roots['flow-host'].querySelectorAll('.product-row').length === 1);
    await click('#flow-host .product-row');
    await search.fill('');
    await search.press('Enter');
    await take('method, filter and product selection');
    await tab(page,'plans');
    await take('plans',['section-card','section-card']);
    await tab(page,'sources');
    await take('sources',['source-grid']);
    await tab(page,'promo');
    await take('promotional images',['promo-editor','promo-results']);
    await click('[data-promo-back]');
    await take('return to multiple',multi);
  }
}

runCampaignTests(checkMotion).catch(error => {console.error(error);process.exitCode=1});
