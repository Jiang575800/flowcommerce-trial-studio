// Inline edits stay local until Apply. The existing workbench still owns
// validation for review and persistence for saved drafts and plans.
window.FCCampaignSchedule = (() => {
  'use strict';
  const t = (zh,en) => window.FCStoreListings.text(zh,en);
  const currency = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:0});
  function escape(event) {
    if (event.key !== 'Escape' || event.defaultPrevented || document.fullscreenElement) return;
    const cancel = event.currentTarget.querySelector('.cr-schedule [data-schedule-cancel]');
    if (cancel) {
      event.preventDefault();
      event.stopPropagation();
      cancel.click();
    }
  }

  function open({page,root,draft,onApply,trigger}) {
    const stage = page.querySelector('.cr-stage');
    if (!stage || !page.isConnected) return;
    const existing = stage.querySelector('.cr-schedule');
    if (existing) return existing.querySelector('input').focus();

    const form = document.createElement('form');
    form.className = 'cr-schedule';
    form.setAttribute('aria-label',t('编辑投流计划','Edit campaign'));
    form.innerHTML = `
      <label>${t('方案名称','Plan name')}<input name="name" maxlength="60" placeholder="${t('选填','Optional')}"></label>
      <label>${t('整体日预算','Daily budget')} (USD)<input type="number" name="budget" required min="1" max="100000" step="1"></label>
      <label>${t('开始日期','Start date')}<input type="date" name="from" required></label>
      <label>${t('结束日期','End date')}<input type="date" name="to" required></label>
      <label>${t('投流目标','Objective')}<select name="goal" required>
        <option value="sales">${t('提升商品销量','Increase sales')}</option>
        <option value="conversion">${t('提升购买转化','Improve conversion')}</option>
        <option value="awareness">${t('扩大品牌曝光','Brand awareness')}</option>
        <option value="test">${t('新品素材测试','Test creatives')}</option>
      </select></label>
      <div class="cr-schedule-actions">
        <output aria-live="polite"></output>
        <button type="button" data-schedule-cancel>${t('取消','Cancel')}</button>
        <button type="submit" class="cr-primary">${t('应用到方案','Apply to plan')}</button>
      </div>`;
    const controls = form.querySelectorAll('input,select');
    for (const field of controls) field.value = draft[field.name] ?? '';
    const {budget,from,to} = form.elements;
    function estimate() {
      const days = 1 + (to.valueAsNumber-from.valueAsNumber)/86400000;
      to.setCustomValidity(days < 1 ? t('结束日期不能早于开始日期。','End date cannot precede start date.') : '');
      const valid = budget.validity.valid && days >= 1;
      form.querySelector('output').textContent = valid
        ? t('计划总预算 · '+days+' 天','Planned · '+days+(days===1?' day':' days'))+'　'+currency.format(days*budget.valueAsNumber)
        : t('请核对日预算和日期','Check daily budget and dates');
    }
    function close() {
      page.removeEventListener('keydown',escape,true);
      form.remove();
      trigger.setAttribute('aria-expanded','false');
      trigger.focus({preventScroll:true});
    }
    form.querySelector('[data-schedule-cancel]').onclick = close;
    form.oninput = estimate;
    form.onsubmit = event => {
      event.preventDefault();
      estimate();
      if (!form.isConnected || !form.reportValidity()) return;
      for (const field of controls) {
        const key = field.name;
        const value = field.value.trim();
        draft[key] = key==='budget' ? Number(value) : value;
        const original = root.querySelector('[data-config="'+key+'"]');
        if (original && original.value!==value) {
          original.value = value;
          original.dispatchEvent(new Event('input',{bubbles:true}));
        }
      }
      close();
      onApply();
      page.querySelector('[data-cw="schedule"]')?.focus({preventScroll:true});
    };
    estimate();
    page.addEventListener('keydown',escape,true);
    trigger.setAttribute('aria-expanded','true');
    stage.prepend(form);
    budget.focus({preventScroll:true});
  }
  return {open};
})();
