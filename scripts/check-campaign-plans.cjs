// node scripts/check-campaign-plans.cjs — opens the normal homepage in a new browser context.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const {openWorkspace, campaigns, tab, runCampaignTests} = require('./campaign-test-utils.cjs');

async function checkPlans(page,url) {
  const first = selector => page.locator(selector).first();
  const click = selector => first(selector).click();
  const draft = () => page.evaluate(() => Integration.bridge.b.draft());
  const single = ['[data-tree-module="Amazon:ads"]','[data-tree-module="TikTok:video"]','[data-native-method="ebay-priority"]'];
  const selected = async () => {
    for (const selector of single) assert(await first('#trial-host '+selector).isChecked(),selector);
  };
  const checkWidth = async () => {
    const overflow = await page.locator('.app-layout > #content').evaluate(el => el.scrollWidth - el.clientWidth);
    assert(overflow <= 1, 'Workspace overflows by '+overflow+'px');
  };
  const language = async value => {
    const index = await page.locator('#ui-language').evaluate((el,v) => [...el.options].findIndex(o => o.value === v), value);
    await click('.site-header .language-control .unified-select-trigger');
    await click(`.unified-select-popup [data-option-index="${index}"]`);
    await page.waitForFunction(v => document.documentElement.lang === v, value);
    await checkWidth();
  };
  const plans = async () => {
    await campaigns(page);
    await tab(page,'plans');
    await page.locator('.campaign-plans').waitFor();
  };

  await openWorkspace(page,url);
  await tab(page,'plans');
  await page.locator('.campaign-plans').waitFor();
  assert.equal(await page.locator('.campaign-plan').count(), 0);
  await click('[data-create-rollout]');
  const productId = await page.evaluate(() => Integration.current().id);
  for (const selector of single) await click('#trial-host '+selector);
  await click('#trial-host [data-work=saveRollout]');
  await page.waitForFunction(() => Integration.route === 'monitor');
  const scope = await page.evaluate(() => FCStoreListings.forRoute('monitor',Integration.catalog()).map(p => p.id));
  if (scope.includes(productId)) await plans();
  else await click('.campaign-monitor-notice button');
  await click('.campaign-single summary');
  await language('en');
  assert.equal(await first('[data-reopen-rollout]').innerText(), 'Reopen setup');
  await language('zh-Hant');
  await language('zh-Hans');

  // Cancelling leaves the current product and all choices untouched.
  page.once('dialog', dialog => dialog.dismiss());
  await click('[data-reopen-rollout]');
  assert.equal(await page.evaluate(() => Integration.route), 'plans');
  page.once('dialog', dialog => dialog.accept());
  await click('[data-reopen-rollout]');
  assert.equal(await page.evaluate(() => Integration.current().id), productId);
  await selected();
  // Reopening a US plan must restore the market too, not only its checkboxes.
  await click('#trial-host .workspace-market .unified-select-trigger');
  await click('.unified-select-popup [data-option-index="1"]');
  await page.waitForFunction(() => Integration.bridge.a.current().market === 'GB');
  await tab(page,'plans');
  await click('.campaign-single summary');
  page.once('dialog', dialog => dialog.accept());
  await click('[data-reopen-rollout]');
  assert.equal(await page.evaluate(() => Integration.db().context.market), 'US');
  await selected();
  await click('#trial-host '+single[0]);
  await tab(page,'plans');
  await click('#flow-host #main-content [data-page=workbench]');

  await click('#flow-host .product-row[aria-pressed=false]');
  await page.locator('#flow-host #budget').fill('147');
  await page.locator('#flow-host #plan-name').fill('Review <A> & B');
  const original = await draft();
  assert.equal(original.productIds.length,2);
  assert.equal(Number(original.budget),147);
  await click('#flow-host [data-action=save-draft]');
  await click('#flow-host [data-action=review]');
  await click('#flow-host [data-action=confirm-plan]');
  await page.waitForFunction(() => Integration.route === 'monitor');
  await plans();
  await checkWidth();

  const download = page.waitForEvent('download');
  await click('[data-action=export-plans]');
  const backup = JSON.parse(await fs.readFile(await (await download).path(),'utf8'));
  assert.equal(backup.singlePlans.length,1);
  assert.equal(backup.singlePlans[0].snapshot.tactics.length,3);
  assert.equal(backup.plans.length,1);
  assert.deepEqual(backup.plans[0].productIds,original.productIds);
  await language('en');
  assert.equal(await first('.campaign-plan [data-plan-ref]').innerText(),original.name);
  await language('zh-Hans');

  await click('#flow-host [data-plan]');
  await page.waitForFunction(() => Integration.roots['flow-host'].activeElement?.matches('.dialog-close'));
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => Integration.roots['flow-host'].activeElement?.matches('[data-plan]'));
  await page.keyboard.press('Enter');
  await click('#flow-host [data-load-plan]');
  const copy = await draft();
  assert.equal(copy.id,undefined);
  assert.equal(copy.operationsSnapshot,undefined);
  assert.deepEqual(copy.productIds,original.productIds);
  assert.deepEqual(copy.methods,original.methods);
  assert.equal(Number(copy.budget),147);
  assert.notEqual(copy.name,original.name);

  // Revisit the original plan after changing the live selection and reloading the app.
  await page.reload({waitUntil:'domcontentloaded',timeout:90000});
  // The shell briefly reports home before the studio restores the hash route.
  await page.waitForFunction(() => window.FlowBasicReady && window.FCCampaignPlans && window.FCHub?.ready);
  if (await page.evaluate(() => Integration.route === 'home')) await click('button[data-route=research]:visible');
  await plans();
  assert.deepEqual((await draft()).productIds,original.productIds);
  assert.equal((await draft()).name,original.name);
  assert.equal(await page.locator('.campaign-plan').count(),2);
  await click('.campaign-single summary');
  page.once('dialog', dialog => dialog.accept());
  await click('[data-reopen-rollout]');
  await selected();
}

runCampaignTests(checkPlans).catch(error => {console.error(error);process.exitCode=1});
