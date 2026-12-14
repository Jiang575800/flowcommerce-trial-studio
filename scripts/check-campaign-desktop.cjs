// Verify the desktop campaign columns and the guide at common laptop and monitor sizes.
const assert = require('node:assert/strict');
const {openWorkspace,runCampaignTests} = require('./campaign-test-utils.cjs');

async function desktop(page,url,{width,height}) {
  page.setDefaultTimeout(24000);
  await openWorkspace(page,url);
  // Observe real animations in both engines as well as the tablist pseudo-elements.
  await page.evaluate(() => {
    window.feedbackEvents = [];
    for (const scope of [document,...Object.values(Integration.roots)]) {
      scope?.addEventListener('animationstart',event => {
        if (event.animationName === 'campaign-update' && !event.target.matches('[data-choice-feedback=summary]')) return;
        if (['campaign-choice','campaign-update','campaign-mode','desk-tab-slide'].includes(event.animationName))
          window.feedbackEvents.push(event.animationName);
      });
    }
  });
  const expectFeedback = async (...names) => {
    if (names.length) await page.waitForFunction(n => window.feedbackEvents.length >= n,names.length,{timeout:3000});
    else await page.waitForTimeout(320);
    const observed = await page.evaluate(() => window.feedbackEvents.splice(0));
    assert.deepEqual(observed.sort(),names.sort());
  };
  const field = selector => page.locator(selector).first();
  const box = selector => field(selector).boundingBox();
  const verify = async () => {
    for (const selector of ['.app-layout > #content','.site-header']) {
      assert(await field(selector).evaluate(el=>el.scrollWidth <= el.clientWidth+1),selector);
    }
    const backup = await box('.site-header [data-route=data]');
    const guide = await box('#flow-guide #launch');
    assert(backup.x+backup.width <= guide.x && guide.y < 80,'Guide and backup must not overlap');
  };
  await field('#flow-guide #launch').waitFor();
  await verify();
  const methods = await box('#trial-host .rollout-map');
  const summary = await box('#trial-host .rollout-summary');
  assert(summary.x >= methods.x+methods.width && Math.abs(summary.y-methods.y)<2);
  const picker = await box('#trial-host .native-picker .unified-select-trigger');
  assert(picker.x+picker.width <= methods.x+methods.width,'The platform selector must stay inside the editor');
  await field('#trial-host [data-tree-module="Amazon:ads"]').click();
  assert(await field('#trial-host [data-work=saveRollout]').isEnabled());
  assert.match(await field('#trial-host .rollout-pills').innerText(),/Amazon/);
  await expectFeedback('campaign-choice','campaign-update');
  assert.equal(await page.locator('#trial-host .campaign-network path.connected').count(),1);
  const amazon = field('#trial-host .campaign-node.connected');
  assert.match(await amazon.innerText(),/Amazon/);
  await amazon.press('Enter');
  assert(await field('#trial-host [data-tree-module="Amazon:detail"]').evaluate(el => el.matches(':focus')));
  const other = field('#trial-host .campaign-related');
  await other.press('Enter');
  assert(await field('#trial-host .rollout-summary .listing-actions button').isVisible());
  await other.press('Enter');
  assert(!(await field('#trial-host .rollout-summary .listing-actions button').isVisible()));
  assert.equal(await page.evaluate(()=>window.scrollX),0,'The rail should stay in view');
  await page.evaluate(()=>document.querySelector('#content').scrollTop=0);
  await field('#subnav [data-engine=flow]').click();
  await field('#flow-host #budget').waitFor();
  await expectFeedback('campaign-mode');
  const budget = await box('#flow-host #budget');
  const review = await box('#flow-host [data-action=review]');
  const channels = await box('#flow-host .map-card');
  const firstMethodY = Math.round((await box('#flow-host [data-method]')).y);
  assert(firstMethodY > 0 && firstMethodY < height-40);
  assert(budget.x >= channels.x + channels.width);
  assert(review.y+review.height < height,'Review button should fit the workspace');
  const method = field('#flow-host [data-method=tt-image]');
  await method.click();
  await expectFeedback('campaign-choice','campaign-update');
  await page.emulateMedia({reducedMotion:'reduce'});
  await method.click();
  await expectFeedback();
  await page.emulateMedia({reducedMotion:'no-preference'});
  const daily = field('#flow-host #budget');
  const dates = page.locator('#flow-host .date-pair input');
  const estimate = field('#flow-host .campaign-estimate strong');
  const checkEstimate = async expected => assert.equal(await estimate.innerText(),expected);
  const start = await dates.first().inputValue();
  const end = await dates.last().inputValue();
  await daily.fill('135');
  await dates.first().fill('2026-03-07');
  await dates.last().fill('2026-03-09');
  await checkEstimate('$405');
  await dates.last().fill('2026-03-06');
  await checkEstimate('—');
  await dates.last().fill('2026-03-07');
  await checkEstimate('$135');
  await daily.fill('');
  await checkEstimate('—');
  await daily.fill('135');
  await dates.first().fill(start);
  await dates.last().fill(end);
  const beforeTranslation = await estimate.innerText();
  await field('.site-header .language-control .unified-select-trigger').click();
  await field('.unified-select-popup [data-option-index="2"]').click();
  await page.waitForFunction(()=>document.documentElement.lang==='en');
  await verify();
  assert.equal(await field('#flow-host #budget').inputValue(),'135');
  assert.equal(await field('#flow-host .config-panel .input-unit span').innerText(),'USD / day');
  await checkEstimate(beforeTranslation);
  await field('#flow-guide #launch').click();
  await field('#flow-guide #collapse').click();
  await verify();
  await field('#subnav [data-route=work]').press('ArrowRight');
  await field('#flow-host .campaign-plans').waitFor();
  await expectFeedback('desk-tab-slide');
  await page.emulateMedia({reducedMotion:'reduce'});
  await field('#subnav [data-route=plans]').press('ArrowRight');
  await field('#flow-host .source-grid').waitFor();
  await expectFeedback();
  console.log(width,{firstMethodY,
    budgetY:Math.round(budget.y),reviewY:Math.round(review.y)});
}
runCampaignTests(desktop,[{width:1280,height:800},{width:1366,height:768},{width:1440,height:900},{width:1920,height:1080}])
  .catch(error=>{console.error(error);process.exitCode=1});
