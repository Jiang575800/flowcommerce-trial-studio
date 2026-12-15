// node scripts/check-insights-desktop.cjs [URL of the static or connected homepage]
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {runCampaignTests} = require('./campaign-test-utils.cjs');

const viewports = [{width:1366,height:768},{width:1440,height:900}];

async function insights(page,url,{width}) {
  const reduced = width === 1440;
  await page.emulateMedia({reducedMotion:reduced?'reduce':'no-preference'});
  page.setDefaultTimeout(20000);
  const missing=[];
  page.on('response',response=>{
    const path=new URL(response.url()).pathname;
    if (response.status()>=400 && /\/studio\/insight[^/]*\.(js|css)$/.test(path))
      missing.push([path,response.status()]);
  });
  // Capture even short Web Animations that finish while the data loads.
  await page.addInitScript(()=>{
    const animate = Element.prototype.animate;
    window.insightMoves=[];
    Element.prototype.animate = function (...args) {
      const move=animate.apply(this,args);
      queueMicrotask(()=>{ if (move.id.startsWith('insight-')) window.insightMoves.push(move.id); });
      return move;
    };
  });
  const checkMoves = async (expected) => {
    const moves=await page.evaluate(()=>window.insightMoves.splice(0));
    if (reduced) assert.deepEqual(moves,[],'Reduced motion');
    else assert.equal(moves.filter(id=>id==='insight-route').length,expected,'Route animation count');
  };
  const field = s => page.locator(s).first();
  const route = async name => {
    await page.waitForFunction(r=>window.Integration?.route === r,name);
    await field('.app-layout > #content').waitFor();
  };
  const layout = async name => {
    // The entering pane may still be translated by a few pixels.
    await page.evaluate(()=>Promise.allSettled(document.getAnimations()
      .filter(move=>move.id==='insight-route').map(move=>move.finished)));
    const clipped = await page.evaluate(() => {
      const targets = [document.documentElement,...document.querySelectorAll(
        '.app-layout > #content,.site-header,#subnav,.fc-monitor,.fc-filters,.fc-overview-grid')];
      return targets.filter(el=>el.clientWidth && el.scrollWidth>el.clientWidth+1)
        .map(el=>[el.id||el.className||el.tagName,el.scrollWidth-el.clientWidth]);
    });
    assert.deepEqual(clipped,[],name+' horizontal overflow '+JSON.stringify(clipped));
  };
  const language = async (index,lang) => {
    await field('.site-header .language-control .unified-select-trigger').click();
    await field('.unified-select-popup [data-option-index="'+index+'"]').click();
    await page.waitForFunction(l=>document.documentElement.lang===l,lang);
  };

  await page.goto(url,{waitUntil:'domcontentloaded',timeout:90000});
  await field('button[data-route=research]:visible').click();
  await field('#primary [data-area=insights]').click();
  await route('monitor');
  const example=field('.fc-monitor [data-fc-example]');
  const source = async value => {
    await field('.fc-monitor[data-fc-active-source="'+value+'"] [data-fc-example][aria-pressed="'+(value==='example')+'"]').waitFor();
    assert.equal(await page.evaluate(()=>window.FlowMonitorData.source()),value);
  };
  await source('live');
  await layout('store');
  await checkMoves(1);
  await example.hover();
  await page.mouse.down();
  const pressed = await example.evaluate(async el=>{
    const scale = () => getComputedStyle(el).scale;
    scale(); // Flush the active state before reading the CSS transition.
    await Promise.allSettled(el.getAnimations().filter(a=>a.transitionProperty==='scale').map(a=>a.finished));
    return scale();
  });
  await page.mouse.up();
  if (reduced) assert(['none','1'].includes(pressed),'Reduced motion keeps button size stable');
  else assert(Number(pressed)<1 && Number(pressed)>0.9,'Pressed feedback is visible and subtle');
  await source('example');
  const point=field('.fc-trend-plot [data-fc-series=total] [data-fc-point]');
  await point.waitFor();
  await field('.fc-trend-plot[data-probe-ready]').waitFor();
  assert.equal(await page.locator('[data-fc-series=total] [tabindex="0"]').count(),1);
  await point.focus();
  await page.keyboard.press('ArrowRight');
  const focused=field('[data-fc-series=total] [data-fc-point]:focus');
  assert.notEqual(await focused.getAttribute('data-fc-point'),await point.getAttribute('data-fc-point'));
  assert.equal(await field('.fc-trend-plot output').textContent(),await focused.getAttribute('data-fc-point'));
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.fc-trend-plot[data-probing]').count(),0);
  const graph=field('.fc-trend-plot > svg');
  await graph.hover();
  await field('.fc-trend-plot[data-probing]').waitFor();
  const tooltip=field('.fc-trend-plot output');
  const plotBox=await graph.boundingBox(), hintBox=await tooltip.boundingBox();
  assert(hintBox.x>=plotBox.x && hintBox.x+hintBox.width<=plotBox.x+plotBox.width);
  assert(await field('.fc-transaction-card').evaluate(n=>n.getBoundingClientRect().bottom<=innerHeight),
    'Transaction breakdown should fit next to the trend');
  const sku=await page.evaluate(()=>FlowMonitorData.report().metadata.retailSample.sku);
  assert(sku);
  await layout('example');
  for (const engine of ['flow','trial']) {
    const selector='#subnav .workspace-tabs [data-engine="'+engine+'"]';
    await field(selector).click();
    await field(selector+'[aria-pressed=true]').waitFor();
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    assert.equal(await field(selector).evaluate(button=>button.hasAttribute('data-glide')),!reduced);
    await source('example');
  }
  await page.evaluate(()=>{window.insightMoves=window.insightMoves.filter(id=>id==='insight-route')});
  await field('[data-analytics-period="7"]').click();
  await field('[data-analytics-period="7"][aria-pressed=true]').waitFor();
  const dates = await page.locator('.fc-date-range input').evaluateAll(items=>items.map(i=>i.valueAsNumber));
  assert.equal(dates[1]-dates[0],6*86400000,'7 days including both endpoints');
  await field('[data-fc-metric=revenue]').press('Enter');
  await field('[data-fc-metric=revenue][aria-pressed=true]').waitFor();
  assert(await field('[data-fc-metric=revenue]').evaluate(el=>el.matches(':focus-visible')
    && getComputedStyle(el).outlineStyle!=='none'),'Keyboard focus stays visible after rendering');
  await point.focus();
  assert.equal(await field('.fc-trend-plot output').textContent(),await point.getAttribute('data-fc-point'));
  const moves=await page.evaluate(()=>window.insightMoves.filter(id=>id==='insight-series').length);
  assert.equal(moves,reduced?0:2,'Only date range and trend metric animate the chart');
  await field('[data-fc-peer-metric=price]').click();
  await field('[data-fc-peer-metric=price][aria-pressed=true]').waitFor();
  const info=field('.fc-monitor [data-fc-source-info]');
  await info.press('Enter');
  const dialog=field('#fc-data-dialog[open]');
  await dialog.waitFor();
  const details=await dialog.innerText();
  assert(details.includes(sku) && details.includes('UCI'),'Source details match the selected retail sample');
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  await language(2,'en');
  await source('example');
  await field('[data-fc-metric=revenue][aria-pressed=true]').waitFor();
  await layout('English example');
  await language(1,'zh-Hans');
  await example.click();
  await source('live');
  await checkMoves(0);

  await field('#subnav [data-route=service]').click();
  await route('service');
  await field('[data-act=sampleQ]').click();
  assert(await field('#trial-host #ask #query').inputValue(),'Sample question is filled');
  await layout('service');
  await checkMoves(1);
  await field('.site-header [data-route=data]').click();
  await route('data');
  await field('#data [data-backup]').waitFor({state:'attached'});
  await page.locator('#data .ir-index button').nth(1).press('Enter');
  assert(await field('#data .data-section :is(h1,h2):focus').isVisible());
  await layout('data');
  await checkMoves(1);
  const back=field('#subnav [data-route=monitor]:visible');
  if (await back.isVisible()) await back.click();
  else {
    // The area switcher restores the last section, e.g. customer feedback.
    await field('#primary [data-area=insights]').click();
    await page.waitForFunction(()=>window.Integration.route!=='data');
    if (await page.evaluate(()=>window.Integration.route==='service')) {
      await checkMoves(1);
      await back.click();
    }
  }
  await route('monitor');
  await source('live');
  await layout('return to store');
  await checkMoves(1);
  assert.deepEqual(missing,[],'Insights runtime assets');
  console.log(width,reduced?'reduced':'normal','store → example',sku,'→ 7 days, revenue, peer price, source, English → store → service → data → monitor');
}

async function runHosted(url) {
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined});
  try {
    for (const viewport of viewports) {
      const page=await browser.newPage({viewport,locale:'zh-CN'});
      const errors=[];
      page.on('pageerror',error=>errors.push(error.message));
      await insights(page,url,viewport);
      assert.deepEqual(errors,[]);
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
const url=process.argv[2];
(url ? runHosted(url) : runCampaignTests(insights,viewports))
  .catch(error=>{console.error(error);process.exitCode=1;});
