// Run against the local service. Every scenario has its own browser storage.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = new URL(process.argv[2] || 'http://127.0.0.1:44121/').origin + '/';
assert.ok(['localhost', '127.0.0.1'].includes(new URL(base).hostname));
const dir = process.env.ACCEPTANCE_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'campaign-'));
console.log('Evidence', dir);
const b = await chromium.launch({ executablePath: process.env.VIDEO_LAB_CHROMIUM, headless: true });
try {
  for (const scenario of process.argv[3] ? [process.argv[3]] : ['reports', 'history', 'product']) {
    console.log('Run', scenario);
    const c = await b.newContext({
      viewport: { width: 1440, height: 1000 },
      locale: 'zh-CN',
      permissions: ['clipboard-read', 'clipboard-write'],
      acceptDownloads: true,
    });
    const p = await c.newPage(),
      errors = [],
      O = path.join(dir, scenario);
    fs.mkdirSync(O, { recursive: true });
    const wait = (t) => p.waitForTimeout(t),
      l = (s) => p.locator(s).first(),
      click = (s) => l(s).click(),
      vis = (s) => l(s).waitFor(),
      cap = async (name) => {
        await wait(290);
        await p.screenshot({ path: O + '/' + name + '.png', animations: 'disabled' });
      };
    p.setDefaultTimeout(15000);
    await c.route('**/*', (r) =>
      r.request().url().startsWith(base) || /^(data|blob):/.test(r.request().url())
        ? r.continue()
        : r.abort(),
    );
    p.on('pageerror', (e) => {
      errors.push(e.message);
      console.log('pageerror', e.stack?.slice(0, 480));
    });
    p.on('response', (r) => {
      if (r.status() >= 400 && r.status() !== 416) {
        console.log('HTTP', r.status(), r.url().slice(0, 140));
        errors.push(r.status());
      }
    });
    p.on('console', (m) => {
      if (m.type() === 'error') {
        console.log('console', m.text().slice(0, 170));
        errors.push(m.text().slice(0, 110));
      }
    });
    const tr = '#trial-host ',
      ed = '#fc-content ',
      fl = '#flow-host ',
      txt = (s) => l(s).innerText();
    try {
      await p.goto(base, { waitUntil: 'domcontentloaded' });
      await click('button[data-route=research]:visible');
      await click('#primary [data-area=campaigns]');
      await vis(tr + '.rollout-map');
      await vis(tr + '[data-store-product]');
      await wait(500);
      const pick = async (id = 'B08JTPNQP1') => {
        await click(tr + '[data-store-product*="' + id + '"]');
        await wait(300);
      };
      const open = async (channel = 'Amazon', method = 'ads') => {
        await click(tr + '[data-config="' + channel + '"][data-start-module="' + method + '"]');
        await vis(ed + '.fp-book');
        await wait(370);
      };
      const book = () => txt(ed + '.fp-holder'),
        save = async () => {
          await click(ed + '[data-plan-save]');
          await vis(ed + '.fp-book');
          await wait(170);
        },
        edit = async () => {
          await click(ed + '[data-plan-edit]');
          await vis(ed + '.fp-editor');
        },
        cancel = async () => {
          await click(ed + '[data-plan-cancel]');
          await vis(ed + '.fp-book');
        },
        back = async () => {
          await click(ed + '[data-tree-back]');
          await vis(tr + '.rollout-map');
          await wait(350);
        },
        tab = async (id) => {
          await click(ed + '[data-step="' + id + '"]');
          await vis(ed + '[data-plan-section="' + id + '"]');
          await wait(220);
        },
        f = (id) => l(ed + '[data-f140="' + id + '"]'),
        fill = async (id, v) => {
          await f(id).fill(v);
        },
        shot = async (name) => {
          await cap(name);
          console.log(name, (await book()).slice(0, 120).replaceAll('\n', ' '));
        };
      const download = async (selector, name) => {
        const down = p.waitForEvent('download');
        await click(selector);
        const file = await down;
        await file.saveAs(O + '/' + name + '.md');
        const md = fs.readFileSync(O + '/' + name + '.md', 'utf8');
        console.log('download', name, md.length);
        return md;
      };
      const multi = async () => {
        await click('#subnav [data-engine=flow]');
        await vis(fl + '.product-row');
        await wait(400);
      };
      await pick();
      await open();
      if (scenario === 'reports') {
        const check = (value, ...matches) => {
          for (const literal of matches)
            assert.ok(value.includes(literal), literal + ' missing from ' + value.slice(0, 160));
          assert.doesNotMatch(
            value,
            /NaN|Infinity|undefined|演示值|均为模拟人选|材质记录有出入|待补充有效的 Shop|离线演示|模拟人选|DEMO-12/,
          );
        };
        const clean = async () =>
          assert.equal(await p.locator(ed + '.fp-holder :is(details,textarea,input,select)').count(), 0);
        const full = () => click(ed + '.fp-tabs button:last-child'),
          exportPlan = (name) => download(ed + '.fp-nav .fp-primary', name);
        const ads = [
          '出差打包与分区取物',
          '美国站关键词候选',
          '下一轮如何处理搜索词',
          '透明液体袋',
          '硬壳化妆箱',
        ];
        const ttWords = [
          '前袋取物',
          '周末打包',
          'Where did my toothpaste go? Right here.',
          '3.9×',
          '4.49×',
          '$3.34',
        ];
        const topics = ['早上先拿到牙膏', '小瓶放进三个网袋', '酒店小台面，打开后还剩多少空间'];
        const creators = async () => {
          assert.equal(await p.locator(ed + '.fp-copy').count(), 0);
          assert.ok(await l(ed + '.cp-generate').isDisabled());
          await click(ed + '[data-source=public]');
          await click(ed + '.cp-row:nth-child(2) input');
          assert.equal(await p.locator(ed + '.fp-copy').count(), 0);
          await click(ed + '.cp-generate');
          await vis(ed + '.fp-editor');
          await save();
          const content = await book();
          check(content, '短途旅行', '极简收纳', '酒店商务', '男士护理', '健身',
            '未回复跟进', '确认条件', '寄样通知', '交稿确认', '授权与续约');
          assert.equal(await p.locator(ed + '.fp-copy').count(), 7);
          await clean();
        };
        const cal = async () => {
          check(await book(), ...topics);
          assert.equal(
            await p
              .locator(ed + '.fp-chapter')
              .filter({ hasText: /\d{4}-\d\d-\d\d · / })
              .count(),
            14,
          );
          await clean();
        };
        const bottom = async (name) => {
          await p
            .locator(ed + '.fp-chapter')
            .last()
            .scrollIntoViewIfNeeded();
          await cap(name);
        };
        const reload = async () => {
          await p.reload();
          await vis(ed + '.fp-book');
          await wait(450);
        };
        check(await book(), ...ads, '$105.00', '$0.41', '$0.29');
        await clean();
        await shot('01-amazon');
        await bottom('02-search');
        await edit();
        await fill('daily', '19');
        await fill('days', '3');
        check(await txt(ed + '#p14-adfig'), '$57.00');
        await save();
        await shot('03-budget');
        check(await book(), '$57.00');
        await edit();
        await fill('daily', '');
        assert.doesNotMatch(await txt(ed + '#p14-adfig'), /57\.00|NaN|Infinity/);
        await fill('daily', '-2');
        assert.doesNotMatch(await txt(ed + '#p14-adfig'), /57\.00|NaN|Infinity/);
        p.once('dialog', async (d) => {
          assert.equal(d.type(), 'confirm');
          await d.dismiss();
        });
        await click(ed + '[data-step="calendar"]');
        await vis(ed + '.fp-editor');
        await cancel();
        await reload();
        check(await book(), '$57.00');
        await tab('home');
        check(await book(), '$5.14', '$15.99', '$9.25', '$1.60');
        await edit();
        await fill('price', '');
        await save();
        await reload();
        assert.doesNotMatch(await book(), /15\.99|5\.14|NaN|Infinity/);
        await edit();
        assert.equal(await f('price').inputValue(), '');
        await fill('price', '15.99');
        await save();
        await tab('creators');
        await creators();
        await shot('04-creator');
        await bottom('05-followup');
        await tab('calendar');
        await cal();
        await shot('06-calendar');
        await tab('reports');
        check(await book(), '尚未导入报表');
        await edit();
        await l(ed + '#pmReportFile').setInputFiles({
          name: 'search.csv',
          mimeType: 'text/csv',
          buffer: Buffer.from('搜索词,展示量,点击量,花费,订单,归因销售额\nkit trace,240,19,7.32,2,31.98\n'),
        });
        await vis(ed + 'td:has-text("kit trace")');
        await save();
        await reload();
        check(await book(), 'kit trace', '$31.98', '$7.32');
        await shot('07-csv');
        await full();
        await clean();
        check(await book(), ...ads, ...topics, '$57.00', 'kit trace');
        const am = await exportPlan('Amazon-US');
        check(am, ...ads, ...topics, '$57.00', 'kit trace');
        assert.ok(!am.includes('$105.00'));
        await back();
        await click(tr + '[data-tree-module="Amazon:ads"]');
        await click(tr + '.rollout-summary button[data-work="generate"]');
        await click(tr + '#fc-preview-Amazon-ads');
        await vis(tr + '.fc-result-panel .fp-book');
        check(await txt(tr + '.fc-result-panel'), ...ads, '$57.00');
        await cap('08-map');
        const fromMap = await download(tr + '.fc-result-panel .fp-primary', 'Amazon-map');
        assert.equal(fromMap.length, am.length);
        assert.ok(fromMap === am);
        await open('TikTok', 'traffic');
        await shot('09-tiktok');
        check(await book(), ...ttWords);
        await clean();
        const take = p
          .locator(ed + '.fp-copy')
          .filter({ hasText: 'Where did my toothpaste' })
          .first();
        await take.locator('button').click();
        await wait(200);
        assert.equal(
          await p.evaluate(() => navigator.clipboard.readText()),
          await take.locator('.fp-text').textContent(),
        );
        await cap('10-script');
        await tab('home');
        check(await book(), '$14.99', '$0.90', '$3.34', '$1.50', '50%');
        await tab('creators');
        await creators();
        await shot('11-tt-creators');
        await tab('calendar');
        await cal();
        await shot('12-tt-calendar');
        const tt = await exportPlan('TikTok-US');
        check(tt, ...ttWords, ...topics, '12%');
        assert.ok(!tt.includes('kit trace'));
        await tab('creators');
        await click(ed + '.cp-switch summary');
        await click(ed + '[data-source=public]');
        await click(ed + '.cp-row:first-child input');
        await click(ed + '.cp-generate');
        await fill('rate', '18');
        await fill('due', '2028-01-13');
        check(await f('people.0.invite').inputValue(), '@thewandercoach', '18%', 'January 13, 2028');
        await fill('people.0.invite', 'Hello @thewandercoach, my own invitation.');
        await fill('rate', '17');
        await fill('due', '2028-01-14');
        assert.equal(await f('people.0.invite').inputValue(), 'Hello @thewandercoach, my own invitation.');
        check(await f('people.0.brief').inputValue(), 'January 14, 2028');
        await f('people.0.stage').selectOption('4');
        await fill('people.0.url', 'https://www.tiktok.com/@rae/video/1248');
        await f('people.0.license').selectOption('1');
        await fill('people.0.expiry', '2020-03-01');
        await save();
        await reload();
        check(await book(), 'Hello @thewandercoach, my own invitation.', '17%', 'January 14, 2028', '已失效');
        await shot('13-renew');
        await tab('calendar');
        await edit();
        await fill('calendar.entries.0.date', '2026-11-22');
        await fill('calendar.entries.0.topic', 'Custom day one');
        await fill('calendar.entries.0.link', 'https://www.tiktok.com/@rae/video/1248');
        await click(ed + '[data-c140="calendar.entries.0.published"]');
        await fill('calendar.start', '2028-02-01');
        await click(ed + '[data-p140=reschedule]');
        await save();
        await reload();
        check(await book(), 'Custom day one', '2026-11-22', '2028-02-03', '/video/1248');
        await tab('ads');
        await p.setViewportSize({ width: 395, height: 841 });
        await wait(350);
        await shot('14-mobile');
        await bottom('15-mobile-lower');
        assert.ok(
          await l(ed + '.fp-book').evaluate(
            (e) => e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().right <= innerWidth,
          ),
        );
        await p.setViewportSize({ width: 1440, height: 1000 });
        await p.locator('#ui-language').selectOption('en');
        await wait(800);
        await shot('16-en');
        check(await book(), 'Where did my toothpaste go? Right here.');
        await p.locator('#ui-language').selectOption('zh-Hant');
        await wait(550);
        check(await book(), '預算', 'Where did my toothpaste go? Right here.');
        await cap('16-traditional');
        await p.locator('#ui-language').selectOption('zh-Hans');
        await wait(500);
        await back();
        await open();
        check(await book(), '$57.00', ...ads);
        await back();
        await multi();
        await click(fl + '[data-product="demo-B0BQHV84H6"]');
        await l(fl + '#budget').fill('147');
        await click(fl + '[data-cw=compare]');
        await click('[data-method-key=am-ads]');
        await vis('.cr-spread .fp-book');
        await wait(500);
        await cap('17-multi');
        const pair = () => p.locator('.cr-spread .fp-book').allInnerTexts();
        let [first, second] = await pair();
        check(first, '$57.00', ...ads);
        check(second, 'FC-01');
        assert.ok(!second.includes(ads[0]));
        assert.ok((await download('.cr-spread .fp-primary', 'Amazon-multi')) === am);
        await click('[data-cw=schedule]');
        await vis('[data-schedule-cancel]');
        check(await txt('.cr-metrics'), '147');
        await cap('18-combined');
        await click('[data-schedule-cancel]');
        await click('.cs-switch summary');
        await click('[data-method-key=tt-creator]');
        await vis('.cr-spread [data-plan-section=creators]');
        check((await pair())[0], 'Hello @thewandercoach, my own invitation.', '17%');
        await click('.cs-switch summary');
        await click('[data-method-key=am-aplus]');
        await vis('.cr-spread .cs-store');
        await vis('.cr-spread .cm-media');
        await cap('19-photos');
        await click('[data-cw=back]');
        await vis(fl + '.product-row');
        const item12 = fl + '[data-product="demo-B08JTPNQP1"]';
        await click(item12);
        await click(item12);
        await click(fl + '[data-cw=compare]');
        await click('[data-method-key=am-ads]');
        await vis('.cr-spread .fp-book');
        [first, second] = await pair();
        check(second, '$57.00', ...ads);
        check(first, 'FC-01');
        assert.ok(!first.includes(ads[0]));
        await cap('20-reordered');
        console.log('PASS individual, map, clipboard, downloads, shared budget and reversed selection');
      } else if (scenario === 'history') {
        const prepareLegacy = async (edited) =>
          p.evaluate((edited) => {
            const entry = Object.keys(localStorage).find(
              (key) =>
                key.startsWith('flowcommerce.studio.local.v1.draft.') &&
                JSON.parse(localStorage[key]).catalog25 === 'B08NC27SNG',
            );
            const s = JSON.parse(localStorage.getItem(entry)),
              product = window.FCproducts[11],
              legacy = { ...product, id: 'old' },
              key = window.FCPlan.slot(legacy);
            for (const tt of [false, true]) {
              const scope = tt ? 'tiktok/US/' + s.tiktok.leaf + '/en-US' : 'US/en-US',
                d = s.drafts[scope];
              if (!d) throw Error(scope);
              const price = tt ? 14.99 : 15.99,
                plan = window.FCPlan.prepare(legacy, tt, { price, draft: {}, sku: 'DEMO-12' });
              delete plan.planRevision;
              delete plan.defaultAdName;
              delete plan.calendarNotes;
              plan.adName = (tt ? 'GMV' : 'SP') + ' · DEMO-12 · ' + product.name;
              plan.roi = tt ? '4.5' : plan.roi;
              if (edited) {
                plan.people[0].chosen = true;
                plan.people[0].invite = 'Keep my invitation';
                plan.adName = 'Campaign Aurora';
                plan.daily = '28';
                plan.roi = '5.6';
                plan.calendar.entries[0].topic = 'Archive edit';
                plan.calendar.entries[1].link = 'https://www.tiktok.com/@owner/video/711';
              }
              d[key] = plan;
            }
            localStorage.setItem(entry, JSON.stringify(s));
            return s.tiktok.leaf;
          }, edited);
        await back();
        await open('TikTok', 'traffic');
        for (const edited of [false, true]) {
          console.log('restoring', edited, await prepareLegacy(edited));
          await p.reload();
          await vis(ed + '.fp-book');
          await wait(420);
          await click(ed + '.fp-tabs button:last-child');
          const value = await book();
          assert.match(value, /Where did my toothpaste go\? Right here\./);
          assert.doesNotMatch(value, /DEMO-12/);
          assert.match(value, edited ? /酒店小台面/ : /小瓶放进三个网袋/);
          for (const label of edited
            ? ['Keep my invitation', 'Archive edit', '5.6×', 'Campaign Aurora', '$196.00', '/video/711']
            : ['3.9×', '早上先拿到牙膏'])
            assert.ok(value.includes(label), label + ' not found');
          await shot(edited ? 'legacy-edited' : 'legacy-default');
          await back();
          await open();
          const words = await book();
          assert.ok(words.includes('出差打包与分区取物'));
          assert.ok(words.includes(edited ? 'Campaign Aurora' : '$105.00'));
          await back();
          await open('TikTok', 'traffic');
        }
        await back();
        await click(tr + '.workspace-market .unified-select-trigger');
        await click('.unified-select-popup [data-option-index="1"]');
        await p.waitForFunction(() => Integration.bridge.a.current().market === 'GB');
        await wait(450);
        await click(tr + '[data-config=Amazon][data-start-module=ads]');
        await wait(650);
        await cap('gb');
        console.log('GB', (await txt(tr + '.module-content')).slice(0, 225));
        assert.deepEqual(errors, []);
        await vis(tr + '[data-regional-report]');
        assert.doesNotMatch(
          await txt(tr + '[data-regional-report]'),
          /出差打包与分区取物|美国站关键词候选|undefined|NaN/,
        );
        await click(tr + '[data-report=edit]');
        await l(tr + '[data-module-option=adBudget]').fill('26');
        await l(tr + '[data-local-copy="ad.3"]').fill('Market headline');
        await click(tr + '[data-report=save]');
        await vis(tr + '[data-regional-report]');
        await cap('gb-saved');
        for (const piece of ['GBP 26', 'Market headline'])
          assert.ok((await txt(tr + '[data-regional-report]')).includes(piece));
        await click(tr + '[data-report=edit]');
        await l(tr + '[data-module-option=adBudget]').fill('41');
        await click(tr + '[data-report=cancel]');
        assert.ok((await txt(tr + '[data-regional-report]')).includes('GBP 26'));
        await click(tr + '[data-work=back]');
        await click(tr + '[data-config=TikTok][data-start-module=partners]');
        await vis(tr + '[data-regional-report]');
        console.log((await txt(tr + '[data-regional-report]')).slice(0, 250));
        assert.doesNotMatch(
          await txt(tr + '[data-regional-report]'),
          /Hi (Mia|Lea|Noah|Evelyn)|undefined|NaN/,
        );
        assert.deepEqual(errors, []);
        await click(tr + '[data-report=edit]');
        await click(tr + '[data-work=partners]');
        await click(tr + '[data-terms=edit]');
        await l(tr + '#rate').fill('18');
        await click(tr + '[data-terms=save]');
        assert.match(await txt(tr + '.panel:has([data-terms])'), /18%/);
        await click(tr + '[data-terms=edit]');
        await l(tr + '#rate').fill('25');
        await click(tr + '[data-terms=cancel]');
        assert.match(await txt(tr + '.panel:has([data-terms])'), /18%/);
        await cap('gb-partnership');
        console.log('PASS legacy and GB');
      } else if (scenario === 'product') {
        await back();
        await pick('fieldwork');
        await open();
        await shot('backpack');
        assert.doesNotMatch(await book(), /美国站关键词候选/);
        await edit();
        await fill('daily', '22');
        await save();
        await tab('creators');
        await shot('b-creators');
        await back();
        await open('TikTok', 'traffic');
        await shot('b-tt');
        await back();
        await pick('B0BQHV84H6');
        await open();
        await shot('other');
        assert.doesNotMatch(await book(), /美国站关键词候选/);
        assert.match(await book(), /FC-01/);
        await back();
        await click('#primary [data-area=product-center]');
        await click('#subnav [data-route=fc-listing]');
        await click(ed + 'button[data-library]:visible');
        await click(ed + '[data-sample="12"]');
        await vis(ed + '[data-f=sku]');
        await l(ed + '[data-f=sku]').fill('CASE-TRAVEL-24');
        await wait(800);

        await click('#primary [data-area=campaigns]');
        await vis(tr + '.rollout-map');
        await pick();
        await open();
        await shot('sku');
        assert.match(await txt(ed + '.fc-leaf-head'), /CASE-TRAVEL-24/);
        assert.match(await book(), /美国站关键词候选/);
        assert.match(await book(), /SP · CASE-TRAVEL-24/);
        console.log('PASS product switch and SKU change');
        assert.deepEqual(errors, []);
      } else throw Error('Unknown scenario');
      assert.deepEqual(errors, []);
    } catch (e) {
      await cap('failure');
      console.error(p.url());
      throw e;
    } finally {
      await c.close();
    }
  }
} finally {
  await b.close();
}
