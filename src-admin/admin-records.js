'use strict';

(function () {
  const Admin = window.Admin;
  if (!Admin) return;

  const PAGE_SIZE = 10;
  const RARITY_ORDER = ['R', 'SR', 'SSR', 'UR'];

  function showPathModal(title, path) {
    Admin.openModal({
      title,
      bodyHtml: `<div class="field"><span>文件已生成</span>
        <div class="mono" style="padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:var(--paper-3);word-break:break-all;font-size:12px;">${Admin.esc(path)}</div></div>
        <p class="hint" style="margin-top:8px;">已写入 config/exports/ 目录，可直接用 Excel 打开（UTF-8 BOM，中文不乱码）。</p>`,
      footerHtml: '<button class="btn btn-primary" type="button" data-close-path>知道了</button>',
      onMount(wrap, close) {
        wrap.querySelector('[data-close-path]')?.addEventListener('click', close);
      },
    });
  }

  function applyUndoResult(result) {
    const p = Admin.state.payload;
    if (!p || !result) return;
    if (Array.isArray(result.prizes)) p.prizes = result.prizes;
    if (Array.isArray(result.history)) p.history = result.history;
    if (result.state) p.state = result.state;
    if (!Admin.state.dirty.prizes) Admin.resetDraft('prizes');
  }

  function filteredHistory(history) {
    const ui = Admin.state.ui;
    const rows = [];
    history.forEach((h, idx) => {
      if (ui.historyRarity && h.rarity !== ui.historyRarity) return;
      if (ui.historyMode && h.mode !== ui.historyMode) return;
      if (ui.historyStatus === 'active' && h.undone) return;
      if (ui.historyStatus === 'undone' && !h.undone) return;
      rows.push({ h, idx });
    });
    return rows.reverse();
  }

  function filteredBlessings(blessings) {
    const ui = Admin.state.ui;
    const q = String(ui.blessingSearch || '').trim().toLowerCase();
    return blessings.filter((b) => {
      if (ui.blessingStatus === 'pending' && b.approved) return false;
      if (ui.blessingStatus === 'approved' && !b.approved) return false;
      if (!q) return true;
      return [b.author, b.content, b.keyword, b.id].some((x) => String(x || '').toLowerCase().includes(q));
    });
  }

  function renderHistoryPanel(root) {
    const p = Admin.state.payload;
    const history = p.history || [];
    const ui = Admin.state.ui;
    const activeCount = history.filter((h) => !h.undone).length;
    const undoneCount = history.length - activeCount;
    const modes = Array.from(new Set(history.map((h) => h.mode).filter(Boolean)));
    const rowsAll = filteredHistory(history);
    const totalPages = Math.max(1, Math.ceil(rowsAll.length / PAGE_SIZE));
    if (ui.historyPage > totalPages) ui.historyPage = totalPages;
    if (ui.historyPage < 1) ui.historyPage = 1;
    const pageRows = rowsAll.slice((ui.historyPage - 1) * PAGE_SIZE, ui.historyPage * PAGE_SIZE);

    const rows = pageRows.map(({ h, idx }) => {
      const rar = String(h.rarity || 'R').toLowerCase();
      const active = !h.undone;
      return `<tr class="${h.undone ? 'is-muted' : ''}">
        <td class="tabular" style="font-size:12px;white-space:nowrap;">${Admin.esc(h.timestamp || '—')}</td>
        <td><span class="badge badge-${rar}">${Admin.esc(h.rarity || 'R')}</span></td>
        <td style="font-weight:800;">${Admin.esc(h.prize_name || h.prize_id || '—')}</td>
        <td>${Admin.esc(h.mode || '—')}</td>
        <td>${Admin.esc(h.winner_name || '现场幸运儿')}${h.pity_triggered ? ' <span class="badge badge-ssr">保底</span>' : ''}</td>
        <td>${h.undone ? '<span class="badge badge-soft">已撤销</span>' : '<span class="badge badge-ok">有效</span>'}</td>
        <td>${active ? `<button class="btn btn-xs btn-danger" type="button" data-undo-idx="${idx}">撤销并补回库存</button>` : '—'}</td>
      </tr>`;
    }).join('');

    return `
      <div class="card">
        <div class="toolbar">
          <div class="toolbar-left">
            <select id="rec-rarity" class="select" style="width:120px;">
              <option value="">全部稀有度</option>
              ${RARITY_ORDER.map((r) => `<option value="${r}" ${ui.historyRarity === r ? 'selected' : ''}>${r}</option>`).join('')}
            </select>
            <select id="rec-mode" class="select" style="width:150px;">
              <option value="">全部玩法</option>
              ${modes.map((m) => `<option value="${Admin.esc(m)}" ${ui.historyMode === m ? 'selected' : ''}>${Admin.esc(m)}</option>`).join('')}
            </select>
            <select id="rec-status" class="select" style="width:120px;">
              <option value="all" ${ui.historyStatus === 'all' ? 'selected' : ''}>全部状态</option>
              <option value="active" ${ui.historyStatus === 'active' ? 'selected' : ''}>仅有效记录</option>
              <option value="undone" ${ui.historyStatus === 'undone' ? 'selected' : ''}>仅已撤销</option>
            </select>
            <span class="badge badge-soft">共 ${history.length} 条 · 有效 ${activeCount} · 已撤销 ${undoneCount}</span>
          </div>
          <div class="toolbar-right">
            <button id="rec-export-history" class="btn btn-sm" type="button">导出中奖 CSV</button>
            <button id="rec-clear-history" class="btn btn-sm btn-danger" type="button">清空中奖记录</button>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>时间</th><th>稀有度</th><th>奖品</th><th>玩法</th><th>中奖人</th><th>状态</th><th>操作</th></tr></thead>
            <tbody>${rows || '<tr><td colspan="7"><div class="empty-state"><h3>还没有中奖记录</h3><p>大屏抽奖后，这里会实时显示记录，可撤销并自动补回库存。</p></div></td></tr>'}</tbody>
          </table>
        </div>
        <div class="toolbar" style="margin:10px 0 0;">
          <div class="toolbar-left"><span class="hint">筛选后 ${rowsAll.length} 条 · 第 ${ui.historyPage} / ${totalPages} 页</span></div>
          <div class="toolbar-right">
            <button id="rec-prev-page" class="btn btn-sm" type="button" ${ui.historyPage <= 1 ? 'disabled' : ''}>上一页</button>
            <button id="rec-next-page" class="btn btn-sm" type="button" ${ui.historyPage >= totalPages ? 'disabled' : ''}>下一页</button>
          </div>
        </div>
      </div>
    `;
  }

  function renderBlessingsPanel(root) {
    const p = Admin.state.payload;
    const blessings = p.blessings || [];
    const ui = Admin.state.ui;
    const pending = blessings.filter((b) => !b.approved).length;
    const approved = blessings.length - pending;
    const rowsData = filteredBlessings(blessings);

    const body = rowsData.map((b) => `<tr data-blessing-id="${Admin.esc(b.id)}">
      <td style="font-weight:800;">${Admin.esc(b.author || '匿名同学')}</td>
      <td><span class="badge badge-soft">${Admin.esc(b.keyword || '如愿')}</span></td>
      <td style="line-height:1.6;">${Admin.esc(b.content || '')}</td>
      <td class="tabular" style="font-size:12px;white-space:nowrap;">${Admin.esc((b.timestamp || '').slice(0, 16))}</td>
      <td>${b.approved ? '<span class="badge badge-ok">已展示</span>' : '<span class="badge badge-warn">待审核</span>'}</td>
      <td><div class="row-actions">
        <button class="btn btn-xs ${b.approved ? '' : 'btn-primary'}" type="button" data-bless-toggle="${Admin.esc(b.id)}" data-approved="${b.approved ? '0' : '1'}">${b.approved ? '隐藏' : '通过展示'}</button>
        <button class="btn btn-xs btn-danger" type="button" data-bless-delete="${Admin.esc(b.id)}">删除</button>
      </div></td>
    </tr>`).join('');

    root.innerHTML = `
      <div class="card">
        <div class="toolbar">
          <div class="toolbar-left">
            <select id="bless-status" class="select" style="width:130px;">
              <option value="all" ${ui.blessingStatus === 'all' ? 'selected' : ''}>全部祈愿</option>
              <option value="pending" ${ui.blessingStatus === 'pending' ? 'selected' : ''}>待审核 (${pending})</option>
              <option value="approved" ${ui.blessingStatus === 'approved' ? 'selected' : ''}>已展示 (${approved})</option>
            </select>
            <input id="bless-search" class="input search-input" type="search" placeholder="搜索作者 / 内容 / 关键词…" value="${Admin.esc(ui.blessingSearch || '')}" />
            <span class="badge badge-soft">共 ${blessings.length} 条 · 待审 ${pending}</span>
          </div>
          <div class="toolbar-right">
            <button id="bless-export" class="btn btn-sm" type="button">导出祈愿 CSV</button>
            <button id="bless-clear" class="btn btn-sm btn-danger" type="button">清空全部祈愿</button>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>作者</th><th>关键词</th><th>祝福内容</th><th>时间</th><th>状态</th><th>操作</th></tr></thead>
            <tbody>${body || '<tr><td colspan="6"><div class="empty-state"><h3>暂无符合条件的祈愿</h3><p>大屏「新年祈愿签」提交的祝福会先进入待审核，通过后自动上墙。</p></div></td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  function bindBlessingsEvents(root) {
    const repaint = () => {
      const host = root.querySelector('#records-panel-host');
      if (!host) return;
      host.innerHTML = renderBlessingsPanel(root);
      bindBlessingsEvents(root);
    };
    root.querySelector('#bless-status')?.addEventListener('change', (e) => {
      Admin.state.ui.blessingStatus = e.target.value || 'all';
      repaint();
    });
    root.querySelector('#bless-search')?.addEventListener('input', (e) => {
      Admin.state.ui.blessingSearch = e.target.value;
      repaint();
      const input = root.querySelector('#bless-search');
      if (input) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); }
    });
    root.querySelectorAll('[data-bless-toggle]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.blessToggle;
        const approved = btn.dataset.approved === '1';
        try {
          const list = await Admin.invoke('toggle_blessing_approved', { id, approved });
          if (Admin.state.payload) Admin.state.payload.blessings = list;
          await Admin.refreshSignature(true);
          await Admin.refreshValidation(true);
          Admin.renderAll();
          Admin.showToast('success', approved ? '已通过并展示到大屏灯笼墙' : '已隐藏该祈愿');
        } catch (err) { Admin.handleError('更新祈愿状态失败', err); }
      });
    });
    root.querySelectorAll('[data-bless-delete]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.blessDelete;
        Admin.confirmModal({
          title: '删除祈愿',
          message: '确定永久删除这条祈愿吗？',
          confirmLabel: '删除',
          danger: true,
          onConfirm: async () => {
            const list = await Admin.invoke('delete_blessing', { id });
            if (Admin.state.payload) Admin.state.payload.blessings = list;
            await Admin.refreshSignature(true);
            await Admin.refreshValidation(true);
            Admin.renderAll();
            Admin.showToast('success', '祈愿已删除');
          },
        });
      });
    });
    root.querySelector('#bless-export')?.addEventListener('click', async () => {
      try {
        const path = await Admin.invoke('export_blessings_csv', {});
        showPathModal('导出祈愿 CSV 完成', path);
      } catch (err) { Admin.handleError('导出祈愿 CSV 失败', err); }
    });
    root.querySelector('#bless-clear')?.addEventListener('click', () => {
      Admin.confirmModal({
        title: '清空全部祈愿',
        message: '确定清空全部祈愿卡片吗？此操作不可恢复（中奖记录不受影响）。',
        confirmLabel: '清空全部',
        danger: true,
        onConfirm: async () => {
          const list = await Admin.invoke('clear_blessings', {});
          if (Admin.state.payload) Admin.state.payload.blessings = list;
          await Admin.refreshSignature(true);
          await Admin.refreshValidation(true);
          Admin.renderAll();
          Admin.showToast('success', '已清空全部祈愿');
        },
      });
    });
  }

  function bindHistoryEvents(root) {
    const ui = Admin.state.ui;
    root.querySelector('#rec-rarity')?.addEventListener('change', (e) => {
      ui.historyRarity = e.target.value || '';
      ui.historyPage = 1;
      Admin.renderCurrentPage();
    });
    root.querySelector('#rec-mode')?.addEventListener('change', (e) => {
      ui.historyMode = e.target.value || '';
      ui.historyPage = 1;
      Admin.renderCurrentPage();
    });
    root.querySelector('#rec-status')?.addEventListener('change', (e) => {
      ui.historyStatus = e.target.value || 'all';
      ui.historyPage = 1;
      Admin.renderCurrentPage();
    });
    root.querySelector('#rec-prev-page')?.addEventListener('click', () => {
      ui.historyPage = Math.max(1, ui.historyPage - 1);
      Admin.renderCurrentPage();
    });
    root.querySelector('#rec-next-page')?.addEventListener('click', () => {
      ui.historyPage += 1;
      Admin.renderCurrentPage();
    });
    root.querySelectorAll('[data-undo-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.undoIdx);
        const h = (Admin.state.payload && Admin.state.payload.history || [])[idx];
        if (!h) return;
        Admin.confirmModal({
          title: '撤销中奖记录',
          message: `确定撤销这条记录并补回 1 份库存吗？\n${h.prize_name || h.prize_id} · ${h.winner_name || '现场幸运儿'}`,
          confirmLabel: '撤销并补回库存',
          danger: true,
          onConfirm: async () => {
            const result = h.record_id
              ? await Admin.invoke('undo_draw_by_id', { recordId: h.record_id })
              : await Admin.invoke('undo_last_draw', {});
            applyUndoResult(result);
            await Admin.refreshSignature(true);
            await Admin.refreshValidation(true);
            Admin.renderAll();
            Admin.showToast('success', result.stock_restored ? '已撤销记录并补回 1 份库存' : (result.message || '已撤销记录'));
          },
        });
      });
    });
    root.querySelector('#rec-export-history')?.addEventListener('click', async () => {
      try {
        const path = await Admin.invoke('export_history_csv', {});
        showPathModal('导出中奖记录 CSV 完成', path);
      } catch (err) { Admin.handleError('导出中奖 CSV 失败', err); }
    });
    root.querySelector('#rec-clear-history')?.addEventListener('click', () => {
      Admin.openModal({
        title: '清空中奖记录（自动备份）',
        bodyHtml: `<p style="margin:0 0 10px;color:var(--ink-soft);line-height:1.7;">清空前会自动生成备份快照，可在“全局设置与备份”恢复。</p>
          <label class="check-row"><input id="rec-clear-restore" type="checkbox" checked /> 恢复库存到初始值，并清零保底计数与累计抽数</label>
          <p class="hint" style="margin-top:8px;">不勾选时仅清空记录，库存、保底计数与累计抽数保持不变。</p>`,
        footerHtml: '<button class="btn" type="button" data-cancel-clear>取消</button><button class="btn btn-danger" type="button" data-confirm-clear>确认清空</button>',
        onMount(wrap, close) {
          wrap.querySelector('[data-cancel-clear]')?.addEventListener('click', close);
          wrap.querySelector('[data-confirm-clear]')?.addEventListener('click', async (e) => {
            const restoreStock = !!wrap.querySelector('#rec-clear-restore')?.checked;
            e.currentTarget.disabled = true;
            try {
              const payload = await Admin.invoke('reset_history', { restoreStock });
              Admin.applyPayload(payload, { resetSections: [] });
              await Admin.refreshSignature(true);
              await Admin.refreshValidation(true);
              close();
              Admin.renderAll();
              Admin.showToast('success', restoreStock ? '已清空记录，库存已补满，保底计数与累计抽数已清零' : '已清空记录，库存与保底保持不变');
            } catch (err) {
              e.currentTarget.disabled = false;
              Admin.handleError('清空记录失败', err);
            }
          });
        },
      });
    });
  }

  Admin.pages.records = {
    render(root) {
      const p = Admin.state.payload;
      const history = p.history || [];
      const blessings = p.blessings || [];
      const active = history.filter((h) => !h.undone).length;
      const pending = blessings.filter((b) => !b.approved).length;
      const tab = Admin.state.ui.recordsTab === 'blessings' ? 'blessings' : 'history';
      root.innerHTML = `
        ${Admin.pageHead('中奖记录与祈愿审核', `有效中奖 ${active} 条 · 待审祈愿 ${pending} 条。撤销会自动补回库存，审核通过后祈愿自动上墙。`, '')}
        <div class="tabs">
          <button class="tab-btn ${tab === 'history' ? 'is-active' : ''}" type="button" data-rec-tab="history">中奖记录 (${history.length})</button>
          <button class="tab-btn ${tab === 'blessings' ? 'is-active' : ''}" type="button" data-rec-tab="blessings">祈愿审核${pending ? ` (${pending} 待审)` : ''}</button>
        </div>
        <div id="records-panel-host"></div>
      `;
      const host = root.querySelector('#records-panel-host');
      root.querySelectorAll('[data-rec-tab]').forEach((btn) => {
        btn.addEventListener('click', () => {
          Admin.state.ui.recordsTab = btn.dataset.recTab;
          Admin.renderCurrentPage();
        });
      });
      if (tab === 'history') {
        host.innerHTML = renderHistoryPanel(root);
        bindHistoryEvents(root);
      } else {
        host.innerHTML = renderBlessingsPanel(root);
        bindBlessingsEvents(root);
      }
    },
  };
})();
