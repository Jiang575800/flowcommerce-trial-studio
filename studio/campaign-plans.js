// The trial and multi-product engines intentionally keep separate storage and save checks.
// Render their saved plans together without copying mutable records between engines.
(() => {
  'use strict';
  const stylesheet = new URL('campaign-plans.css', document.currentScript.src);
  const app = () => window.Integration;
  const esc = value => window.ProductUI.esc(value);
  const singlePlans = () => (app()?.db().plans || []).filter(row => row.id.startsWith('trial:') && Array.isArray(row.snapshot?.tactics));
  const strings = {
    '单商品方案': 'Single-product plans',
    '多商品方案': 'Multi-product plans',
    '配置单商品': 'Set up one product',
    '配置多商品': 'Set up multiple products',
    '查看推广方式': 'Review promotion methods',
    '重新配置': 'Reopen setup',
    '重新配置将替换该商品在此市场的推广选择，素材和广告编辑器沿用当前草稿。': 'Reopening replaces the promotion choices for this product and market. Asset and ad editors keep their current drafts.',
    '旧方案仅恢复商品、市场和推广方式。': 'Older plans only restore the product, market and promotion methods.',
    '此商品或推广方式已不可用。': 'This product or promotion method is no longer available.',
    '历史方案和执行记录将保留。': 'Saved plans and execution records will be preserved.',
    '尚未保存单商品方案。': 'No single-product plans saved yet.',
    '尚未保存多商品方案。': 'No multi-product plans saved yet.',
    '方案已保存。部分商品未在当前店铺和平台上架，监控只显示当前范围内的商品。': 'Plan saved. Some products are not listed in this store and platform. Monitoring only shows products in the current scope.',
    '商品不存在': 'Product unavailable',
    '查看历史记录，或从已有方案继续配置。': 'Review past plans or reopen a saved setup.',
  };
  const message = '重新配置将替换该商品在此市场的推广选择，素材和广告编辑器沿用当前草稿。';
  const failed = '此商品或推广方式已不可用。';

  function restoreSelection(plan, channels, native, market) {
    const choices = {Amazon: [], TikTok: []}, methods = [];
    if (!plan?.tactics?.length) return null;
    for (const {platform, formats} of plan.tactics) {
      if (!Array.isArray(formats) || !formats.length) return null;
      if (Object.hasOwn(choices, platform)) {
        if (formats.some(id => !Object.hasOwn(channels[platform].items, id))) return null;
        choices[platform].push(...formats);
      } else {
        if (!Object.hasOwn(native, platform) || !native[platform].markets.includes(market)) return null;
        const supported = native[platform].methods.filter(([, , , , scope]) => !scope || scope.includes(market));
        if (formats.some(id => !supported.some(row => row[0] === id))) return null;
        methods.push(...formats);
      }
    }
    const next = {choices, channels: Object.keys(choices).filter(k => choices[k].length), native: methods};
    if (plan.settings?.angles && plan.settings?.moduleOptions) {
      next.angles = structuredClone(plan.settings.angles);
      next.moduleOptions = structuredClone(plan.settings.moduleOptions);
    }
    return next;
  }

  function reopen(id) {
    const api = app(), row = singlePlans().find(p => p.id === id);
    if (!row || !api.catalog().some(p => p.id === row.productIds[0])) return api.notify(UII18n.translate(failed));
    if (!window.confirm(UII18n.translate(message) + '\n' + UII18n.translate('历史方案和执行记录将保留。'))) return;
    if (!api.bridge.a.loadRollout(row)) return api.notify(UII18n.translate(failed));
    api.show('work', 'trial');
    api.roots['trial-host'].querySelector('.tree-tactic input:checked')?.focus({preventScroll:true});
  }

  function singleCard(row) {
    const product = row.productSnapshot?.[0], snapshot = row.snapshot;
    const title = product?.name || row.productIds[0];
    const time = new Date(row.createdAt);
    const savedAt = Number.isFinite(time.valueOf()) ? time.toLocaleString(UII18n.locale) : row.createdAt;
    return `<article class="campaign-plan">
      <div class="cp-meta"><span>${esc(row.market)}</span><time datetime="${esc(row.createdAt)}">${esc(savedAt)}</time></div>
      <h3 data-user-content data-product-ref="${esc(row.productIds[0])}">${esc(title)}</h3>
      <div class="cp-tags">${snapshot.tactics.map(t => `<span>${esc(t.platform)} · ${esc(t.label)}</span>`).join('')}</div>
      <details class="campaign-single">
        <summary>查看推广方式</summary>
        <ul>${snapshot.tactics.map(t => `<li><strong>${esc(t.platform)} · ${esc(t.label)}</strong>
          ${(t.details || []).map(detail => `<span>${esc(detail)}</span>`).join('')}</li>`).join('')}</ul>
        <p>${snapshot.settings ? '' : '<span>旧方案仅恢复商品、市场和推广方式。</span>'}<span>${message}</span></p>
        <button type="button" class="btn primary" data-reopen-rollout="${esc(row.id)}">重新配置</button>
      </details>
    </article>`;
  }

  function multiCard(plan, methods, market) {
    const selected = plan.methods.map(id => methods.get(id)).filter(Boolean);
    const budget = new Intl.NumberFormat(UII18n.locale, {style:'currency', currency:'USD', currencyDisplay:'code'}).format(plan.budget);
    return `<article class="campaign-plan">
      <div class="cp-meta"><span>${esc(market)} · ${plan.productIds.length} 件商品</span><time>${esc(plan.from)} — ${esc(plan.to)}</time></div>
      <h3 data-user-content data-plan-ref="${esc(plan.id)}">${esc(plan.name)}</h3>
      <div class="cp-tags">${selected.map(m => `<span>${esc(m.name)}</span>`).join('')}</div>
      <div class="cp-budget"><span>整体每日广告预算</span><strong>${esc(budget)}</strong></div>
      <div class="cp-footer"><span>待接入</span><button class="btn" data-plan="${esc(plan.id)}">查看</button></div>
    </article>`;
  }

  function render(plans, methods, heading, icon) {
    const singles = singlePlans().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    const markets = new Map(app().db().plans.map(row => [row.id, row.market]));
    const byId = new Map(methods.map(method => [method.id, method]));
    const emptyState = (message,multiple) => `<div class="cp-empty">
      <svg aria-hidden="true" viewBox="0 0 76 54" fill="none" stroke-width="1.4" stroke-linejoin="round">
        <path d="M4 49h68" stroke="#d9d8df"/>
        ${multiple ? '<rect x="25" y="7" width="43" height="39" rx="5" fill="#f1ecfb" stroke="#f1ecfb" transform="rotate(8 46 27)"/>' : ''}
        <rect x="11" y="10" width="45" height="39" rx="5" fill="white" stroke="#6b6976"/>
        <path d="M18 19h20" stroke="#201e26"/>
        <path d="M18 26h30M18 32h22M18 38h15" stroke="#d9d8df"/>
        <circle cx="54" cy="38" r="10" fill="#6941b2" stroke="#6941b2"/>
        <path d="M54 33v10M49 38h10" stroke="#ffffff"/>
      </svg>
      <span>${message}</span>
      <button type="button" class="btn" ${multiple ? 'data-page="workbench"' : 'data-create-rollout'}>${multiple ? '配置多商品' : '配置单商品'}</button>
    </div>`;
    const group = (title, rows, empty, multiple = false) => `<section class="card section-card">
      <div class="section-heading"><h2>${title} <span class="badge">${rows.length}</span></h2></div>
      ${rows.length ? `<div class="cp-list">${rows.join('')}</div>` : emptyState(empty,multiple)}
    </section>`;
    return heading('CAMPAIGN LIBRARY','我的方案','查看历史记录，或从已有方案继续配置。',
      `<button class="btn" data-action="export-plans">${icon('download')} 导出方案</button>
       ${singles.length ? `<button class="btn" data-create-rollout>${icon('plus')} 配置单商品</button>` : ''}
       ${plans.length ? `<button class="btn primary" data-page="workbench">${icon('plus')} 配置多商品</button>` : ''}`) +
      `<div class="data-notice">${icon('info')} 方案保存在当前浏览器，不会自动发布广告或产生扣费。清除浏览器数据前，请导出备份。</div>
       <div class="campaign-plans">
        ${group('单商品方案', singles.map(singleCard), '尚未保存单商品方案。')}
        ${group('多商品方案', plans.map(p => multiCard(p, byId, markets.get('flow:' + p.id) || '—')), '尚未保存多商品方案。',true)}
       </div>`;
  }

  function monitorNotice(ids, engine) {
    const api = app();
    if (api.route !== 'monitor') return;
    const listed = FCStoreListings.forRoute('monitor', api.catalog());
    const key = engine === 'trial' ? 'trialId' : 'flowId';
    if (ids.every(id => listed.some(p => p[key] === id))) return;
    const notice = document.createElement('div');
    notice.className = 'campaign-monitor-notice';
    notice.setAttribute('role', 'status');
    notice.innerHTML = '<span>方案已保存。部分商品未在当前店铺和平台上架，监控只显示当前范围内的商品。</span><button type="button" data-route="plans">查看我的方案</button>';
    document.querySelector('#content').prepend(notice);
    document.addEventListener('integration-route-change', () => notice.remove(), {once:true});
  }

  function attach() {
    const api = app(), root = api?.roots['flow-host'];
    if (!root || root.querySelector('link[data-campaign-plans]')) return;
    UII18n.configure(strings);
    for (const target of [root, document.head]) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = stylesheet.href;
      link.dataset.campaignPlans = '';
      target.append(link);
    }
    root.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button || api.route !== 'plans') return;
      if (button.hasAttribute('data-create-rollout')) api.show('work', 'trial');
      if (button.dataset.reopenRollout) reopen(button.dataset.reopenRollout);
    });
    // A direct link to the library can render before this optional script finishes.
    if (api.route === 'plans' && !root.querySelector('.campaign-plans')) api.bridge.b.refresh();
  }

  window.FCCampaignPlans = Object.freeze({render, singlePlans, restoreSelection, monitorNotice});
  document.addEventListener('flow-basic-ready', attach, {once:true});
  attach();
})();
