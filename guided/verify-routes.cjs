// Start the local service first. Run with Node and Playwright installed.
// GUIDE_CHROMIUM=/path/to/chromium node guided/verify-routes.cjs http://127.0.0.1:43220/
const assert = require('node:assert/strict')
const {chromium} = require('playwright')

const routes = [
  'research','cost','fc-listing','catalog','work','fc-promotion','fc-materials',
  'creators','creative','plans','sources','monitor','service','data','stores','warehouse','risks'
]
const entry = new URL(process.argv[2] || 'http://127.0.0.1:43220/')
entry.hash = 'flow/research'

async function verify(browser, viewport) {
  const page = await browser.newPage({
    viewport, locale:'zh-CN', reducedMotion:viewport.width < 600 ? 'reduce' : 'no-preference'
  })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', msg => {
    if (msg.type()==='error' && !msg.text().startsWith('Failed to load resource')) errors.push(msg.text())
  })
  page.setDefaultTimeout(30000)
  try {
    await page.goto(entry.href,{timeout:90000})
    const guide = page.locator('#flow-guide')
    const flows = guide.locator('#flows')
    await guide.locator('#launch').click()
    await guide.locator('#answer').waitFor()
    await flows.click()
    const listed = await guide.locator('#items [data-route]').evaluateAll(buttons =>
      buttons.map(button => button.dataset.route))
    assert.deepEqual(listed.sort(), [...routes].sort(), 'Guide menu must include every workflow')
    const counts = {}
    for (const id of routes) {
      if (!await guide.locator('#sheet').isVisible()) await flows.click()
      const button = guide.locator('#items [data-route="' + id + '"]')
      // Ignore the optional step count and icons when comparing the destination title.
      const name = await button.evaluate(el => [...el.childNodes]
        .filter(node => node.nodeType === Node.TEXT_NODE).map(node => node.textContent).join('').trim())
      const previous = await guide.locator('#answer').elementHandle()
      await button.click()
      await previous.waitForElementState('hidden')
      await previous.dispose()
      await page.waitForFunction(({id,name}) => {
        const root = document.querySelector('#flow-guide')?.shadowRoot
        return window.Integration?.route===id && root?.querySelector('#flows')?.textContent.trim()===name &&
          root.querySelector('#sheet')?.hidden && root.querySelector('#steps .track .now')
      }, {id,name})
      // A fresh profile starts with a sample. Its product switcher can already
      // be interactive while the eight listing stages are being mounted.
      if (id==='fc-listing') await guide.locator('#steps .track span:nth-child(8)').waitFor()
      counts[id] = await guide.locator('#steps .track span').count()
      assert.ok(counts[id]>0, id+' has no steps')
      const input = guide.locator('#answer')
      assert.ok(await input.isEditable(), id+' prompt must be editable')
      assert.equal(await guide.locator('#feedback').innerText(), '', id+' failed to open')
      await guide.locator('[data-action=template]').click()
      const template = await input.inputValue()
      assert.ok(template.trim(), id+' has an empty template')
      await input.fill(template+'。')
      assert.equal(await input.inputValue(), template+'。', id+' edited template was lost')
      assert.equal(await guide.locator('#feedback').innerText(), '', id+' template failed')
    }
    assert.deepEqual(errors, [])
    console.log('PASS', viewport.width+'×'+viewport.height, JSON.stringify(counts))
  } finally {
    await page.close()
  }
}

async function main() {
  const browser = await chromium.launch({executablePath:process.env.GUIDE_CHROMIUM || undefined})
  try {
    for (const viewport of [{width:1400,height:850},{width:390,height:850}]) await verify(browser,viewport)
  } finally {
    await browser.close()
  }
}
main().catch(error=>{console.error(error);process.exitCode=1})
