'use strict';

(function () {
  const Admin = window.Admin;
  if (!Admin) return;

  const HIDDEN_LEGACY_WORD_TABS = new Set(['would_you_rather', 'blessings_presets']);

  function visibleWordTabs() {
    return Admin.WORD_TABS.filter((t) => !HIDDEN_LEGACY_WORD_TABS.has(t.key));
  }

  function currentMeta() {
    const tabs = visibleWordTabs();
    const key = Admin.state.ui.wordsTab;
    const found = tabs.find((t) => t.key === key);
    if (found) return found;
    Admin.state.ui.wordsTab = tabs[0] ? tabs[0].key : 'draw_guess';
    return tabs[0] || Admin.WORD_META.draw_guess;
  }

  function itemText(meta, item) {
    if (meta.kind === 'plain') return String(item === null || item === undefined ? '' : item);
    const o = item && typeof item === 'object' ? item : {};
    if (meta.kind === 'quiz') return [o.question, o.answer, o.category].filter(Boolean).join(' ｜ ');
    if (meta.kind === 'emoji') return [o.clue, o.answer, o.hint, o.category].filter(Boolean).join(' ｜ ');
    if (meta.kind === 'wyr') return [o.option_a, o.option_b, o.tag].filter(Boolean).join(' ｜ ');
    return '';
  }

  function parseImport(meta, rawText) {
    const lines = String(rawText || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const items = [];
    const errors = [];
    lines.forEach((line, idx) => {
      if (meta.kind === 'plain') {
        items.push(line);
        return;
      }
      const parts = (line.includes('\t') ? line.split('\t') : line.split('|')).map((s) => s.trim());
      if (parts.length < 2) {
        errors.push(`第 ${idx + 1} 行：至少需要 ${meta.columns.length} 列中的前 2 列，用 | 或 Tab 分隔`);
        return;
      }
      if (parts.length > meta.columns.length) {
        errors.push(`第 ${idx + 1} 行：列数超过 ${meta.columns.length} 列（当前 ${parts.length} 列）`);
        return;
      }
      while (parts.length < meta.columns.length) parts.push('');
      if (meta.kind === 'quiz') {
        if (!parts[0] || !parts[1]) { errors.push(`第 ${idx + 1} 行：题目或答案为空`); return; }
        items.push({ question: parts[0], answer: parts[1], category: parts[2] || '' });
      } else if (meta.kind === 'emoji') {
        if (!parts[0] || !parts[1]) { errors.push(`第 ${idx + 1} 行：线索或答案为空`); return; }
        items.push({ clue: parts[0], answer: parts[1], hint: parts[2] || '', category: parts[3] || '' });
      } else if (meta.kind === 'wyr') {
        if (!parts[0] || !parts[1]) { errors.push(`第 ${idx + 1} 行：A 或 B 选项为空`); return; }
        items.push({ option_a: parts[0], option_b: parts[1], tag: parts[2] || '' });
      }
    });
    return { items, errors };
  }

  function emptyWordItem(meta) {
    if (meta.kind === 'plain') return '';
    if (meta.kind === 'quiz') return { question: '', answer: '', category: '' };
    if (meta.kind === 'emoji') return { clue: '', answer: '', hint: '', category: '' };
    if (meta.kind === 'wyr') return { option_a: '', option_b: '', tag: '' };
    return '';
  }

  function openWordModal(tabKey, index) {
    const meta = Admin.WORD_META[tabKey];
    const draft = Admin.ensureDraftWords();
    const list = draft[tabKey];
    const isEdit = index >= 0 && index < list.length;
    const current = isEdit ? Admin.cloneData(list[index]) : emptyWordItem(meta);
    let body = '';
    if (meta.kind === 'plain') {
      body = `<label class="field"><span>${Admin.esc(meta.label)}词条 *</span>
        <textarea id="word-plain" class="textarea" rows="3" maxlength="200">${Admin.esc(current || '')}</textarea></label>`;
    } else if (meta.kind === 'quiz') {
      body = `<div class="form-grid">
        <label class="field"><span>题目 *</span><input id="word-q" class="input" maxlength="160" value="${Admin.esc(current.question || '')}" /></label>
        <label class="field"><span>答案 *</span><input id="word-a" class="input" maxlength="120" value="${Admin.esc(current.answer || '')}" /></label>
        <label class="field span-2"><span>分类</span><input id="word-c" class="input" maxlength="24" value="${Admin.esc(current.category || '')}" placeholder="例如：常识 / 诗词 / 音乐" /></label>
      </div>`;
    } else if (meta.kind === 'emoji') {
      body = `<div class="form-grid">
        <label class="field"><span>Emoji 线索 *</span><input id="word-clue" class="input" maxlength="60" value="${Admin.esc(current.clue || '')}" /></label>
        <label class="field"><span>答案 *</span><input id="word-answer" class="input" maxlength="60" value="${Admin.esc(current.answer || '')}" /></label>
        <label class="field"><span>提示</span><input id="word-hint" class="input" maxlength="80" value="${Admin.esc(current.hint || '')}" /></label>
        <label class="field"><span>分类</span><input id="word-cat" class="input" maxlength="24" value="${Admin.esc(current.category || '')}" /></label>
      </div>`;
    } else if (meta.kind === 'wyr') {
      body = `<div class="form-grid">
        <label class="field span-2"><span>A 选项 *</span><input id="word-a1" class="input" maxlength="80" value="${Admin.esc(current.option_a || '')}" /></label>
        <label class="field span-2"><span>B 选项 *</span><input id="word-a2" class="input" maxlength="80" value="${Admin.esc(current.option_b || '')}" /></label>
        <label class="field span-2"><span>标签</span><input id="word-tag" class="input" maxlength="24" value="${Admin.esc(current.tag || '')}" /></label>
      </div>`;
    }
    Admin.openModal({
      title: `${isEdit ? '编辑' : '新增'} · ${meta.label}`,
      bodyHtml: body,
      footerHtml: '<button class="btn" type="button" data-cancel>取消</button><button class="btn btn-primary" type="button" id="word-modal-save">加入词库</button>',
      onMount(wrap, close) {
        const q = (s) => wrap.querySelector(s);
        q('[data-cancel]')?.addEventListener('click', close);
        q('#word-modal-save')?.addEventListener('click', () => {
          let item;
          if (meta.kind === 'plain') {
            item = q('#word-plain').value.trim();
            if (!item) { Admin.showToast('error', '词条内容不能为空'); return; }
          } else if (meta.kind === 'quiz') {
            const question = q('#word-q').value.trim();
            const answer = q('#word-a').value.trim();
            if (!question || !answer) { Admin.showToast('error', '题目和答案不能为空'); return; }
            item = { question, answer, category: q('#word-c').value.trim() };
          } else if (meta.kind === 'emoji') {
            const clue = q('#word-clue').value.trim();
            const answer = q('#word-answer').value.trim();
            if (!clue || !answer) { Admin.showToast('error', '线索和答案不能为空'); return; }
            item = { clue, answer, hint: q('#word-hint').value.trim(), category: q('#word-cat').value.trim() };
          } else {
            const option_a = q('#word-a1').value.trim();
            const option_b = q('#word-a2').value.trim();
            if (!option_a || !option_b) { Admin.showToast('error', 'A 和 B 选项不能为空'); return; }
            item = { option_a, option_b, tag: q('#word-tag').value.trim() };
          }
          const listNow = Admin.state.drafts.words[tabKey];
          if (isEdit) listNow[index] = item;
          else listNow.push(item);
          Admin.markDirty('words');
          close();
          Admin.renderCurrentPage();
          Admin.showToast('success', isEdit ? '词条已更新，记得点击“保存生效”' : '词条已添加，记得点击“保存生效”');
        });
      },
    });
  }

  Admin.pages.words = {
    render(root) {
      const draft = Admin.ensureDraftWords();
      let meta = currentMeta();
      if (!Admin.state.ui.wordsSearch[meta.key]) Admin.state.ui.wordsSearch[meta.key] = '';
      const search = Admin.state.ui.wordsSearch[meta.key];
      const list = draft[meta.key] || [];
      const filtered = list.filter((item) => {
        if (!search.trim()) return true;
        return itemText(meta, item).toLowerCase().includes(search.trim().toLowerCase());
      });

      const tabsHtml = visibleWordTabs().map((t) => {
        const count = Array.isArray(draft[t.key]) ? draft[t.key].length : 0;
        return `<button class="tab-btn ${t.key === meta.key ? 'is-active' : ''}" type="button" data-word-tab="${t.key}">${Admin.esc(t.label)} (${count})</button>`;
      }).join('');

      root.innerHTML = `
        ${Admin.pageHead('题库与词库', '7 个分类题库集中管理，支持逐条编辑与批量粘贴导入。', `
          <button id="word-add" class="btn btn-primary" type="button">＋ 新增词条</button>
          <button id="word-save" class="btn btn-primary" type="button">保存生效</button>
        `)}
        <div class="tabs" id="word-tabs">${tabsHtml}</div>
        <div class="card" style="padding:12px;">
          <div class="toolbar">
            <div class="toolbar-left">
              <input id="word-search" class="input search-input" type="search" placeholder="搜索当前分类…" value="${Admin.esc(search)}" />
            </div>
            <div class="toolbar-right">
              <span id="word-count" class="badge badge-soft"></span>
            </div>
          </div>
          <div class="word-list" id="word-list"></div>
        </div>
        <details class="collapse">
          <summary>批量粘贴导入（当前分类：${Admin.esc(meta.label)}）</summary>
          <div class="collapse-body">
            <p class="hint">${Admin.esc(meta.help)}；示例：<span class="mono">${Admin.esc(meta.example)}</span></p>
            <textarea id="word-import-text" class="textarea mono" rows="6" placeholder="每行一条，粘贴后点击下方按钮"></textarea>
            <div class="form-row" style="margin-top:8px;">
              <button id="word-import-append" class="btn btn-primary btn-sm" type="button">追加到当前分类</button>
              <button id="word-import-replace" class="btn btn-sm btn-danger" type="button">覆盖当前分类</button>
            </div>
            <div id="word-import-result" class="hint" style="margin-top:8px;"></div>
          </div>
        </details>
      `;

      function paintList() {
        const countEl = root.querySelector('#word-count');
        const listEl = root.querySelector('#word-list');
        if (!listEl) return;
        const q = Admin.state.ui.wordsSearch[meta.key] || '';
        const allList = Admin.state.drafts.words[meta.key] || [];
        const items = allList
          .map((item, idx) => ({ item, idx }))
          .filter(({ item }) => !q.trim() || itemText(meta, item).toLowerCase().includes(q.trim().toLowerCase()));
        if (countEl) countEl.textContent = `共 ${allList.length} 条 · 显示 ${items.length} 条`;
        if (!items.length) {
          listEl.innerHTML = `<div class="empty-state" style="padding:24px;"><h3>${q.trim() ? '没有匹配的词条' : '这个分类还没有词条'}</h3><p>${q.trim() ? '换个关键词试试，或清空搜索框。' : '点击右上角“新增词条”或展开批量粘贴导入。'}</p></div>`;
          return;
        }
        listEl.innerHTML = items.map(({ item, idx }) => {
          const realIdx = idx;
          return `<div class="word-row">
            <span class="word-row-idx">${String(realIdx + 1).padStart(2, '0')}</span>
            <span class="word-row-text">${Admin.esc(itemText(meta, item))}</span>
            <span class="row-actions">
              <button class="btn btn-xs" type="button" data-word-edit="${realIdx}">编辑</button>
              <button class="btn btn-xs btn-danger" type="button" data-word-delete="${realIdx}">删除</button>
            </span>
          </div>`;
        }).join('');
        listEl.querySelectorAll('[data-word-edit]').forEach((btn) => {
          btn.addEventListener('click', () => openWordModal(meta.key, Number(btn.dataset.wordEdit)));
        });
        listEl.querySelectorAll('[data-word-delete]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const idx = Number(btn.dataset.wordDelete);
            const target = Admin.state.drafts.words[meta.key][idx];
            Admin.confirmModal({
              title: '删除词条',
              message: `确定删除这条${meta.label}词条吗？\n${itemText(meta, target)}`,
              confirmLabel: '删除',
              danger: true,
              onConfirm: async () => {
                Admin.state.drafts.words[meta.key].splice(idx, 1);
                Admin.markDirty('words');
                Admin.renderCurrentPage();
              },
            });
          });
        });
      }
      paintList();

      root.querySelectorAll('[data-word-tab]').forEach((btn) => {
        btn.addEventListener('click', () => {
          Admin.state.ui.wordsTab = btn.dataset.wordTab;
          Admin.renderCurrentPage();
        });
      });
      root.querySelector('#word-search')?.addEventListener('input', (e) => {
        Admin.state.ui.wordsSearch[meta.key] = e.target.value;
        paintList();
      });
      root.querySelector('#word-add')?.addEventListener('click', () => openWordModal(meta.key, -1));
      root.querySelector('#word-save')?.addEventListener('click', async (e) => {
        const listNow = Admin.cloneData(Admin.ensureDraftWords());
        const errors = Admin.validateWordsLocal(listNow);
        if (errors.length) { Admin.rejectLocalErrors(errors); return; }
        e.currentTarget.disabled = true;
        try {
          const payload = await Admin.invoke('save_words', { words: listNow });
          Admin.applyPayload(payload, { resetSections: ['words'] });
          await Admin.refreshValidation(true);
          await Admin.refreshSignature(true);
          Admin.renderAll();
          Admin.showToast('success', `${meta.label}词库已保存`);
        } catch (err) {
          e.currentTarget.disabled = false;
          Admin.handleError('保存词库失败', err);
        }
      });

      const doImport = (mode) => {
        const textarea = root.querySelector('#word-import-text');
        const resultEl = root.querySelector('#word-import-result');
        const parsed = parseImport(meta, textarea?.value || '');
        if (parsed.errors.length) {
          if (resultEl) {
            resultEl.style.color = 'var(--error)';
            resultEl.innerHTML = `发现 ${parsed.errors.length} 行格式问题：<br>${parsed.errors.slice(0, 8).map((e) => Admin.esc(e)).join('<br>')}${parsed.errors.length > 8 ? '<br>…' : ''}`;
          }
          return;
        }
        if (!parsed.items.length) {
          if (resultEl) { resultEl.style.color = 'var(--error)'; resultEl.textContent = '请先粘贴至少一行内容。'; }
          return;
        }
        const draftNow = Admin.ensureDraftWords();
        if (mode === 'replace') draftNow[meta.key] = parsed.items.slice();
        else draftNow[meta.key] = draftNow[meta.key].concat(parsed.items);
        Admin.markDirty('words');
        Admin.showToast('success', `已${mode === 'replace' ? '覆盖' : '追加'} ${parsed.items.length} 条，记得点击“保存生效”`);
        Admin.renderCurrentPage();
      };
      root.querySelector('#word-import-append')?.addEventListener('click', () => doImport('append'));
      root.querySelector('#word-import-replace')?.addEventListener('click', () => {
        Admin.confirmModal({
          title: '覆盖当前分类',
          message: `确定用粘贴内容覆盖「${meta.label}」当前 ${draft[meta.key].length} 条词条吗？（仍需点击“保存生效”才会写入磁盘）`,
          confirmLabel: '覆盖草稿',
          danger: true,
          onConfirm: async () => doImport('replace'),
        });
      });
    },
  };
})();
