// Shared by check-campaign-plans.cjs and check-campaign-workspace.cjs.
// Run from the repository root with Playwright installed and Chromium available.
const {chromium} = require('playwright');
const {fork} = require('node:child_process');
const {resolve} = require('node:path');
const assert = require('node:assert/strict');

async function campaigns(page) {
  const button = page.locator('#primary [data-area=campaigns]');
  if (!await button.isVisible()) await page.locator('#menu').click();
  await button.click();
  await page.locator('#subnav .pm-product-nav').waitFor();
}

async function openWorkspace(page, url) {
  await page.goto(url, {waitUntil:'domcontentloaded',timeout:90000});
  await page.locator('button[data-route=research]:visible').first().click();
  await campaigns(page);
  await page.locator('#trial-host .rollout-map').waitFor();
  await page.locator('#subnav .campaign-jump').waitFor({state:'attached'});
}

async function tab(page, name) {
  const selector = name === 'promo' ? '[data-promo-open]' : `[data-route="${name}"]`;
  const button = page.locator('#subnav .area-tabs ' + selector);
  if (!await button.isVisible()) await page.locator('#subnav .pm-module-trigger:visible').click();
  await button.click();
}

async function runCampaignTests(check, viewports = [{width:1366,height:900},{width:390,height:844}]) {
  const server = fork(resolve('local.mjs'), [], {
    silent:true, env:{...process.env, PORT:'0', FLOW_LISTEN_HOST:'127.0.0.1',
      FLOW_PUBLIC_STATIC_DEMO:'0', FLOW_NATIVE_COMMUNITY_MODE:'simulation',
      FLOW_NATIVE_SOURCING_MODE:'simulation'}
  });
  server.stderr.pipe(process.stderr);
  let browser;
  try {
    const url = await new Promise((resolve,reject) => {
      server.stdout.on('data',chunk => {
        const base = /http:\/\/127\.0\.0\.1:\d+/.exec(String(chunk));
        if (base) resolve(base[0] + '/');
      });
      server.once('exit', code => reject(new Error('Server exited with ' + code)));
      server.once('error', reject);
    });
    browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined,headless:true});
    for (const viewport of viewports) {
      if (process.env.CAMPAIGN_DESKTOP_ONLY === '1' && viewport.width < 1024) continue;
      const page = await browser.newPage({viewport,locale:'zh-CN',reducedMotion:viewport.width < 600 ? 'reduce' : 'no-preference'});
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.setDefaultTimeout(12000);
      try {
        await check(page, url, viewport);
        assert.deepEqual(errors, []);
        console.log(`PASS ${check.name} · Chromium ${browser.version()} · ${viewport.width}×${viewport.height}`);
      } finally {
        await page.close();
      }
    }
  } finally {
    server.kill();
    await browser?.close();
  }
}

module.exports = {openWorkspace, campaigns, tab, runCampaignTests};
