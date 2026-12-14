// One editor for the catalog and the original backpack. Only confirmed edits
// cross the boundary into the product draft, previews and downstream modules.
(() => {
  'use strict';
  const text = (zh, en) => window.UII18n?.locale === 'en' ? en :
    window.UII18n?.locale === 'zh-Hant' ? window.UII18n.toT(zh) : zh;
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c =>
    ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const button = (action, label, attrs = '') =>
    '<button type="button" class="plain" data-copy-action="' + action + '" ' + attrs + '>' + escape(label) + '</button>';
  const presets = {
    amazon: [['精简标题','Shorten title'], ['只留三条卖点','Keep three bullets'], ['精简描述','Shorten description']],
    tiktok: [['规格放在开头','Specifications first'], ['用途优先','Usage first']]
  };
  const labels = tt => ({
    title: tt ? text('商品名称','Product Name') : text('商品标题','Item Name'),
    highlight: text('商品亮点','Item Highlights'),
    bullets: tt ? text('短卖点','Product Highlights') : text('商品卖点','About This Item'),
    desc: text('商品描述','Product Description'),
    keywords: text('搜索关键词',tt ? 'Search Keywords' : 'Search Terms')
  });
  const present = copy => window.FCListingCopy.present(copy);
  function point(value) {
    const [head, ...body] = value.split('\n');
    return body.length ? '<strong>' + escape(head) + '</strong>' + escape(body.join('\n')) : escape(head);
  }
  function paragraphs(value) {
    return value.split(/\n{2,}/).map(p => '<p>' + escape(p) + '</p>').join('');
  }
  function counter(key, value, rules) {
    const {count, min, max, short, over, near} = window.FCListingCopy.measure(key, value, rules);
    let message = key === 'desc' ? text(count + ' 个英文单词 · 至少 ' + min + ' 个', count + ' words · Minimum ' + min) :
      count + ' / ' + max;
    if (short && key === 'title') message += text(' · 至少 ' + min + ' 个字符',' · Minimum ' + min + ' characters');
    if (over) message += text(' · 超出 ' + (count - max) + ' 个字符',' · ' + (count - max) + ' over the limit');
    if (near) message += text(' · 剩余 ' + (max - count) + ' 个字符',' · ' + (max - count) + ' left');
    return {message, state: short || over ? 'invalid' : near ? 'near' : 'ok'};
  }

  function preview(m, copy) {
    const tt = m.platform === 'tiktok', l = labels(tt);
    const section = (title, content, css = '') => '<section class="' + css + '"><h4>' + title +
      '</h4><div data-user-content lang="en">' + content + '</div></section>';
    const bullets = copy.bullets.filter(v => v.trim());
    return '<article class="lc-copy-sheet"><div class="lc-copy-lead"><div class="lc-copy-image">' + m.hero +
      '</div><div><span class="lc-eyebrow" data-user-content>' + escape(m.brand) + '</span><h3 lang="en" data-user-content>' +
      escape(copy.title) + '</h3>' + (!tt && copy.highlight ? section(l.highlight, escape(copy.highlight),'lc-item-highlight') : '') +
      '</div></div>' + (bullets.length ? section(l.bullets, '<ul class="lc-highlights">' +
        bullets.map(b => '<li>' + point(b) + '</li>').join('') + '</ul>') : '') +
      (copy.desc ? section(l.desc, paragraphs(copy.desc),'lc-description') : '') +
      (copy.keywords ? section(l.keywords, '<span>' + escape(copy.keywords) + '</span>','lc-search-terms') : '') + '</article>';
  }

  function form(m, copy) {
    const tt = m.platform === 'tiktok', l = labels(tt);
    const rules = window.FCListingCopy.rules(m.platform, m.category, m.overrides);
    function field(key, rows, index) {
      const bullet = index != null;
      const value = bullet ? copy.bullets[index] || '' : copy[key] || '';
      const id = 'lc-copy-' + key + (bullet ? index : '');
      const count = key === 'title' || key === 'highlight' || (tt && key === 'desc');
      const meter = count && counter(key, value, rules);
      const label = bullet ? text('卖点 ','Point ') + (index + 1) : l[key];
      const lock = m.locks && (bullet ? m.locks.bullets[index] : m.locks[key]);
      return '<div class="lc-copy-field"><div><label for="' + id + '">' + label + '</label>' +
        (meter ? '<output id="' + id + '-counter" for="' + id + '" data-state="' + meter.state + '">' + meter.message + '</output>' : '') +
        (m.locks ? '<label class="lc-pin"><input type="checkbox" data-copy-lock="' + key + '" data-index="' + (index ?? '') + '" ' +
          (lock ? 'checked' : '') + '>' + text('锁定','Lock') + '</label>' : '') +
        '</div><textarea lang="en" data-user-content id="' + id + '" rows="' + rows + '" data-copy-field="' + key +
        '" data-index="' + (index ?? '') + '" ' + (meter ? 'aria-describedby="' + id + '-counter" aria-invalid="' +
          (meter.state === 'invalid') + '"' : '') + (lock ? ' readonly' : '') + '>' + escape(value) + '</textarea></div>';
    }
    return '<div class="lc-copy-form">' + field('title',1) + (tt ? '' : field('highlight',2)) +
      '<fieldset><legend>' + l.bullets + '</legend>' + Array.from({length:Math.max(rules.points,copy.bullets.length)},
        (_,i) => field('bullets',3,i)).join('') + '</fieldset>' +
      field('desc',6) + field('keywords',2) + '</div>';
  }

  // The source record is retained. Filter only known internal clauses of the
  // shipped brief, never free text that a merchant typed.
  function localizedDefault(m) {
    const base = m.defaults.prompt;
    const cleaned = base.replace('后台搜索词','搜索关键词').replace('搜索词','搜索关键词')
      .replace('倾角资料不一致，','').replace('，外罩件数等我核对包装','')
      .replace('，长宽等仓库复量','').replace('尺寸等量完再写，','')
      .replace('仓库这卷是黑盘丝绸紫，商品页换成纸盘了，不要混用。','')
      .replace('品牌两处不一致就先不写，','');
    return text(cleaned, m.promptEnglish || cleaned);
  }
  function convertPrompt(m, value, display) {
    const from = display ? m.defaults.prompt : localizedDefault(m);
    const to = display ? localizedDefault(m) : m.defaults.prompt;
    if (from && value.startsWith(from)) value = to + value.slice(from.length);
    return value.split('\n').map(line => {
      for (const [zh,en] of presets[m.platform]) {
        const shown = text(zh + '。', en + '.');
        if (display && line === zh + '。') return shown;
        if (!display && line === shown) return zh + '。';
      }
      return line;
    }).join('\n');
  }
  function updateLabel(m) {
    if (!present(m.copy)) return text('生成商品文案','Generate listing copy');
    return m.pending ? text('更新商品文案','Update listing copy') : text('重新生成文案','Regenerate copy');
  }
  function settings(m) {
    const options = presets[m.platform].map(([zh,en],i) => button('preset',text(zh,en),'data-index="' + i + '"')).join('');
    return '<aside class="lc-settings" id="lc-copy-settings"><div class="lc-settings-heading"><label for="v130-prompt">' +
      text('文案要求','Copy requirements') + '</label>' + button('restore',text('恢复默认','Restore defaults')) +
      '</div><textarea data-user-content rows="3" id="v130-prompt" data-copy-request>' + escape(convertPrompt(m,m.request,true)) +
      '</textarea><div class="v130-help">' + options + '</div>' + m.references +
      '<div class="lc-settings-actions">' + button('update',updateLabel(m)) + '</div></aside>';
  }

  function create({document, read, changeRequest, commit, prepare, download, render, next, toast, busy}) {
    const model = window.FCListingCopy;
    const views = new WeakMap();
    const viewFor = m => {
      if (!views.has(m.draft)) views.set(m.draft, {});
      return views.get(m.draft);
    };
    const state = (m,v) => v.edit ? text('编辑中','Editing') : m.pending ? text('待更新','Update pending') :
      m.saved ? text('已保存','Saved') : text('草稿','Draft');
    const primaryLabel = () => {
      const m = read();
      return viewFor(m).edit ? text('保存并继续','Save and continue') :
        present(m.copy) ? text('下一步 · 商品图片','Next · Product photos') : text('生成商品文案','Generate listing copy');
    };

    function workspace() {
      const m = read(), v = viewFor(m), copy = v.edit || m.copy;
      const actions = v.edit ?
        button('save',text('保存修改','Save changes')) + button('cancel',text('取消','Cancel')) +
        button('preview',v.preview ? text('继续编辑','Resume editing') : text('查看预览','Preview')) :
        button('edit',text('编辑文案','Edit copy')) + (present(copy) ? button('export',text('导出文案','Export copy')) : '') +
        button('settings',text('文案设置','Copy settings'),'aria-expanded="' + Boolean(v.settings) + '" aria-controls="lc-copy-settings"');
      return '<div class="lc-workspace lc-copy-workspace" data-no-i18n><section id="v130-output">' +
        '<header class="lc-output-head"><div><span class="lc-status">' + state(m,v) + '</span><h2>' +
        text('英文文案','English listing copy') + '</h2></div><div class="lc-output-actions">' + actions + '</div></header>' +
        (!v.edit && v.settings ? settings(m) : '') + (v.edit && !v.preview ? form({...m,locks:v.locks},copy) :
          present(copy) ? preview(m,copy) : '<p>' + text('可以直接编辑，也可以按文案要求生成。','Edit copy or generate it from your requirements.') + '</p>') +
        '</section></div>';
    }

    function begin(m, copy, proposal) {
      const v = viewFor(m);
      v.edit = structuredClone(copy || {title:'', highlight:'', bullets:[], desc:'', keywords:''});
      v.locks = structuredClone(m.locks);
      if (v.locks && proposal?.source) v.locks.bullets = proposal.source.bullets.map(b => b.locked);
      v.preview = !!proposal;
      v.proposal = proposal;
      render();
    }
    function finish(m, v) {
      const rules = model.rules(m.platform, m.category, m.overrides);
      for (const key of ['title',m.platform === 'amazon' ? 'highlight' : 'desc']) {
        const value = v.edit[key] || '';
        // Existing, untouched copy may predate a limit. Never truncate or
        // require a rewrite of unrelated fields to save an edit.
        if (present(m.copy) && value === (m.copy[key] || '')) continue;
        if (counter(key,value,rules).state === 'invalid') {
          v.preview = false;
          render();
          document.getElementById('lc-copy-' + key)?.focus();
          toast(text('请检查标注的文案长度。','Check the highlighted field length.'));
          return false;
        }
      }
      if (!commit(m,v.edit,v.proposal,v.locks)) {
        toast(text('未能保存，请检查本机存储或其他窗口的修改。','Could not save. Check storage or changes in another window.'));
        return false;
      }
      views.delete(m.draft);
      return true;
    }
    async function update(m) {
      if (!m.request.trim()) {
        const view = viewFor(m);
        if (!view.settings) {
          view.settings = true;
          render();
        }
        toast(text('请填写文案要求。','Enter your copy requirements.'));
        document.getElementById('v130-prompt')?.focus();
        return;
      }
      const lines = m.request.split('\n');
      const shortcut = presets[m.platform].some(([zh]) => lines.includes(zh + '。'));
      const proposal = await prepare(m,shortcut);
      if (!proposal || m.draft !== read().draft) return;
      if (JSON.stringify(proposal.copy) === JSON.stringify(m.copy)) {
        toast(text('文案没有变化。可使用快捷操作或直接编辑文案。','No changes. Use a shortcut or edit the copy directly.'));
        return;
      }
      // Stage the result. Even explicit regeneration cannot replace saved work
      // until the merchant reviews and saves the proposed text.
      begin(m,proposal.copy,proposal);
    }
    async function primary() {
      const m = read(), v = viewFor(m);
      if (v.edit) {
        if (!finish(m,v)) return;
      } else if (!present(m.copy)) return update(m);
      next();
    }
    function setRequest(el, value) {
      changeRequest(value);
      const now = read(), root = el.closest('.lc-copy-workspace');
      root.querySelector('.lc-status').textContent = state(now,viewFor(now));
      root.querySelector('[data-copy-action="update"]').textContent = updateLabel(now);
    }
    document.addEventListener('click', async event => {
      const el = event.target.closest('[data-copy-action]');
      if (!el || busy()) return;
      event.preventDefault();
      const m = read(), v = viewFor(m);
      switch (el.dataset.copyAction) {
        case 'edit': return begin(m,m.copy);
        case 'cancel': views.delete(m.draft); break;
        case 'save': if (!finish(m,v)) return; break;
        case 'preview': v.preview = !v.preview; break;
        case 'settings': v.settings = !v.settings; break;
        case 'export': return download(model.exportText(m.copy,m.platform));
        case 'restore':
          if (!window.confirm(text('恢复当前商品在此平台的默认文案和文案要求？已保存的文案将被替换。',
            'Restore the default copy and requirements for this product on this platform? This replaces your saved copy.'))) return;
          if (!commit(m,m.defaults.copy,{restore:true},m.locks)) {
            toast(text('无法保存默认文案。','Could not save the default copy.'));
            return;
          }
          break;
        case 'update': return update(m);
        case 'preset': {
          const input = document.getElementById('v130-prompt');
          const choice = presets[m.platform][Number(el.dataset.index)];
          const line = choice[0] + '。';
          if (!m.request.split('\n').includes(line)) {
            const value = [m.request.trim(),line].filter(Boolean).join('\n');
            setRequest(el,value);
            input.value = convertPrompt(m,value,true);
          }
          input.focus();
          return;
        }
      }
      render();
    });
    document.addEventListener('input', event => {
      const el = event.target;
      if (!el.closest('.lc-copy-workspace')) return;
      const m = read(), v = viewFor(m);
      if (el.hasAttribute('data-copy-request')) return setRequest(el,convertPrompt(m,el.value,false));
      const {copyField:key,copyLock:lock,index} = el.dataset;
      if (lock) {
        if (lock === 'bullets') v.locks.bullets[index] = el.checked;
        else v.locks[lock] = el.checked;
        el.closest('.lc-copy-field').querySelector('textarea').readOnly = el.checked;
        return;
      }
      if (!v.edit || !key || el.readOnly) return;
      if (key === 'bullets') {
        while (v.edit.bullets.length <= index) v.edit.bullets.push('');
        v.edit.bullets[index] = el.value;
      } else v.edit[key] = el.value;
      const output = document.getElementById(el.id + '-counter');
      if (output) {
        const meter = counter(key, el.value, model.rules(m.platform, m.category, m.overrides));
        output.textContent = meter.message;
        output.dataset.state = meter.state;
        el.setAttribute('aria-invalid',String(meter.state === 'invalid'));
      }
    });
    return {workspace, primaryLabel, primary};
  }
  window.FCListingCopyView = Object.freeze({create, text, point, paragraphs, counter});
})();
