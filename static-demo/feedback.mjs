// 试销措施、出处和新检索的候选资料分开显示。请求状态按原始反馈编号隔离。
export function createFeedbackView(root, {text:t, esc, link}) {
  const states = new Map();
  const copy = (record, field) => esc(t(record[field], record.en?.[field] ?? record[field]));
  const source = record => link(record.url, t(record.sourceLabel, record.en?.sourceLabel), 'static-evidence-source');
  const label = state => state?.loading ? t('查询中…','Searching…')
    : state?.items?.length ? (state.closed ? t('查看检索结果','Show results') : t('收起结果','Hide results'))
    : state?.error ? t('重新查询知乎','Retry Zhihu') : t('查询知乎','Search Zhihu');

  function resultHTML(state) {
    if (!state || state.closed) return '';
    if (state.loading) return t('正在按这条反馈检索知乎…','Searching Zhihu for this feedback…');
    if (state.error) {
      const messages = {
        rate_limited:t('知乎查询频率受限，请稍后再试。','Zhihu rate limit reached. Try again later.'),
        quota:t('今日知乎查询额度已用完。','Daily Zhihu search quota reached.'),
        unavailable:t('知乎查询尚未配置或授权已失效。','Zhihu search is unavailable or needs authorization.'),
        busy:t('查询间隔过短或上一条仍在查询，请稍后再试。','A recent search is still active. Please try again shortly.'),
        timeout:t('知乎查询超时，请稍后再试。','Zhihu search timed out. Please try again later.'),
      };
      return esc(messages[state.error] || t('暂时无法读取知乎内容，请稍后再试。','Could not load Zhihu results. Try again later.'));
    }
    if (!state.items.length) return t('没找到同时涉及商品和当前问题的内容。','No result matched both the product and this issue.');
    const info = state.cached ? t(' · 15 分钟内的缓存',' · Cached within 15 min') : '';
    return `<div class="feedback-result-title">${t('知乎检索结果 · 相关性待核对','Zhihu matches · Relevance not verified')}${info}</div><div class="feedback-result-items">` +
      state.items.map(item=>`<article lang="zh-Hans">${link(item.url,item.title,'feedback-link')}
        <p>${item.author ? '<b>'+esc(item.author)+'</b> · ' : ''}${esc(item.excerpt)}</p></article>`).join('') + '</div>';
  }
  function paint(id, state) {
    states.set(id,state);
    const row = root.querySelector('[data-static-evidence] li[data-feedback-id="'+CSS.escape(id)+'"]');
    if (!row) return;
    const button = row.querySelector('[data-zhihu-search]');
    const results = row.querySelector('[data-zhihu-results]');
    button.disabled = !!state.loading;
    button.textContent = label(state);
    button.setAttribute('aria-expanded',String(!state.closed));
    results.innerHTML = resultHTML(state);
    results.hidden = !!state.closed;
  }
  root.addEventListener('click', async event=>{
    const button = event.target.closest('button[data-zhihu-search]');
    if (!button) return;
    const id = button.closest('li[data-feedback-id]').dataset.feedbackId;
    const state = states.get(id);
    if (state?.loading) return;
    if (state?.items?.length && (!state.closed || Date.now()-state.received < 900000)) {
      paint(id,{...state,closed:!state.closed});
      return;
    }
    paint(id,{loading:true});
    try {
      const response=await fetch('/api/selection/zhihu',{
        method:'POST',headers:{'X-Feedback-Id':id},redirect:'error',signal:AbortSignal.timeout(42000),
      });
      const data=await response.json();
      if (!response.ok) {
        const code = data.code==='DEMO_RATE_LIMIT' ? 'rate_limited' : data.code;
        paint(id,{error:code || 'upstream'});
      } else if (data.id!==id || !Array.isArray(data.items)) {
        paint(id,{error:'upstream'});
      } else {
        const received = Number.isFinite(data.queriedAt) ? Math.min(Date.now(),data.queriedAt) : Date.now();
        paint(id,{items:data.items, cached:data.cached, received});
      }
    } catch (e) {
      paint(id,{error:e.name==='TimeoutError'?'timeout':'upstream'});
    }
  });

  function improvement(review,ref,index) {
    const plan=review.improvement;
    const id=esc(plan.id);
    const state=states.get(plan.id);
    const results=resultHTML(state);
    const refLabel = ref?.relatedCase ? t('知乎相近案例','Similar case on Zhihu') : t('知乎参考','Zhihu reference');
    return `<li data-feedback-id="${id}" tabindex="-1">
      <div class="feedback-review">
        <h4><span>${String(index+1).padStart(2,'0')}</span> ${copy(plan,'issue')}</h4>
        <p>${copy(review,'text')}</p>
        ${source(review)}
      </div>
      <div class="feedback-plan">
        <div class="feedback-action"><strong>${t('试销建议','Proposed change')}</strong><p>${copy(plan,'action')}</p></div>
        <div class="feedback-check"><strong>${t('如何验样','Sample check')}</strong><p>${copy(plan,'check')}</p></div>
        <div class="feedback-notes">
          ${ref ? `<div class="feedback-reference"><p><b>${refLabel}</b> · ${copy(ref,'text')}</p>${source(ref)}</div>`
            : `<span class="feedback-no-reference">${t('根据买家反馈提出，暂无直接对应的知乎依据。','Based on buyer feedback. No direct Zhihu reference found.')}</span>`}
          <button type="button" data-zhihu-search="${id}" aria-expanded="${!!results}" aria-controls="matches-${id}" ${state?.loading?'disabled':''}>${label(state)}</button>
        </div>
      </div>
      <div id="matches-${id}" data-zhihu-results role="status" ${results?'':'hidden'}>${results}</div>
    </li>`;
  }

  return entry=>{
    const feedback=entry.buyerFeedback || [];
    const refs=new Map((entry.zhihu || []).map(ref=>[ref.feedbackId,ref]));
    const plans=feedback.filter(item=>item.improvement);
    return `<div class="static-evidence-columns">
      <section class="static-evidence-reviews">
        <h3>${t('差评与负面反馈','Negative buyer feedback')} · ${feedback.length}</h3>
        <ul class="static-evidence-items">${feedback.map(item=>`<li>
          <p>${copy(item,'text')}</p>
          <div class="feedback-links">${source(item)}
            ${item.improvement?`<button type="button" data-show-improvement="${esc(item.improvement.id)}">${t('查看对应建议','View improvement')} →</button>`:''}</div>
        </li>`).join('')}</ul>
      </section>
      <section class="static-evidence-community">
        <h3>${t('针对买家反馈的改进建议','Improvements by buyer issue')}</h3>
        ${plans.length ? `<ol class="feedback-pairs">${plans.map((item,i)=>improvement(item,refs.get(item.improvement.id),i)).join('')}</ol>`
          : `<p class="hint">${t('暂无与当前反馈对应的改进建议。','No improvements linked to these reviews yet.')}</p>`}
      </section>
    </div>`;
  };
}
