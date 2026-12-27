'use strict';

(function () {
  const Admin = window.Admin;
  if (!Admin) return;

  const ID_PREFIX = 'stu_';

  function nextRosterId(roster) {
    let max = 0;
    roster.forEach((m) => {
      const s = String(m.id || '');
      if (s.startsWith(ID_PREFIX)) {
        const n = Number(s.slice(ID_PREFIX.length));
        if (Number.isInteger(n)) max = Math.max(max, n);
      }
    });
    return `${ID_PREFIX}${String(max + 1).padStart(3, '0')}`;
  }

  function groupsOf(roster) {
    const set = new Set();
    roster.forEach((m) => {
      const g = String(m.group || '').trim();
      if (g) set.add(g);
    });
    return Array.from(set).sort();
  }

  function parseRosterImport(text, existing) {
    const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const items = [];
    const errors = [];
    const usedIds = new Set(existing.map((m) => String(m.id || '')));
    let seq = existing.length;
    lines.forEach((line, idx) => {
      const parts = line.split(/\t|,|，/).map((s) => s.trim());
      let id = '';
      let name = '';
      let group = '';
      if (parts.length === 1) {
        name = parts[0];
        if (!name) { errors.push(`第 ${idx + 1} 行：姓名为空`); return; }
        seq += 1;
        do {
          id = `${ID_PREFIX}${String(seq).padStart(3, '0')}`;
          if (usedIds.has(id)) seq += 1;
        } while (usedIds.has(id));
      } else if (parts.length === 2) {
        id = parts[0];
        name = parts[1];
        if (!id || !name) { errors.push(`第 ${idx + 1} 行：学号或姓名为空`); return; }
      } else {
        id = parts[0];
        name = parts[1];
        group = parts.slice(2).join(' ');
        if (!id || !name) { errors.push(`第 ${idx + 1} 行：学号或姓名为空`); return; }
      }
      if (usedIds.has(id)) { errors.push(`第 ${idx + 1} 行：学号/ID 重复（${id}）`); return; }
      usedIds.add(id);
      items.push({
        id,
        name,
        group,
        seat_no: parts.length === 1 ? '' : id,
        won_count: 0,
        excluded: false,
      });
    });
    return { items, errors };
  }

  function openRosterModal(index) {
    const draft = Admin.ensureDraftRoster();
    const isEdit = index >= 0 && index < draft.length;
    const current = isEdit
      ? Admin.cloneData(draft[index])
      : { id: nextRosterId(draft), name: '', group: '', seat_no: '', won_count: 0, excluded: false };
    const body = `<div class="form-grid">
      <label class="field"><span>姓名 *</span><input id="roster-name" class="input" maxlength="24" value="${Admin.esc(current.name)}" /></label>
      <label class="field"><span>学号 / ID *（唯一）</span><input id="roster-id" class="input mono" maxlength="32" value="${Admin.esc(current.id)}" /></label>
      <label class="field"><span>分组 / 小队</span><input id="roster-group" class="input" maxlength="24" value="${Admin.esc(current.group || '')}" /></label>
      <label class="field"><span>座位号</span><input id="roster-seat" class="input" maxlength="16" value="${Admin.esc(current.seat_no || '')}" /></label>
      <label class="field"><span>已中奖次数</span><input id="roster-won" class="input" type="number" min="0" step="1" value="${Number(current.won_count) || 0}" /></label>
      <label class="check-row" style="align-self:end;padding-bottom:8px;"><input id="roster-excluded" type="checkbox" ${current.excluded ? 'checked' : ''} /> 排除（不参与抽奖/随机点人）</label>
    </div>`;
    Admin.openModal({
      title: isEdit ? '编辑同学' : '新增同学',
      bodyHtml: body,
      footerHtml: '<button class="btn" type="button" data-cancel>取消</button><button class="btn btn-primary" type="button" id="roster-modal-save">加入名单</button>',
      onMount(wrap, close) {
        const q = (s) => wrap.querySelector(s);
        q('[data-cancel]')?.addEventListener('click', close);
        q('#roster-modal-save')?.addEventListener('click', () => {
          const won = Admin.parseNonNegInt(q('#roster-won').value);
          if (won === null) { Admin.showToast('error', '已中奖次数必须是非负整数'); return; }
          const updated = {
            id: q('#roster-id').value.trim(),
            name: q('#roster-name').value.trim(),
            group: q('#roster-group').value.trim(),
            seat_no: q('#roster-seat').value.trim(),
            won_count: won,
            excluded: q('#roster-excluded').checked,
          };
          const candidate = draft.slice();
          if (isEdit) candidate[index] = updated;
          else candidate.push(updated);
          const errors = Admin.validateRosterLocal(candidate);
          if (errors.length) { Admin.rejectLocalErrors(errors, '名单信息有误'); return; }
          Admin.state.drafts.roster = candidate;
          Admin.markDirty('roster');
          close();
          Admin.renderCurrentPage();
          Admin.showToast('success', isEdit ? '同学信息已更新，记得点击“保存生效”' : '已添加同学，记得点击“保存生效”');
        });
      },
    });
  }

  function openImportModal(mode) {
    const isReplace = mode === 'replace';
    const body = `<div class="field">
      <span>每行一位同学，支持以下格式：</span>
      <p class="hint">1）<span class="mono">姓名</span>（自动分配 ID）　2）<span class="mono">学号,姓名</span>　3）<span class="mono">学号,姓名,分组</span>（逗号或 Tab 分隔均可）</p>
      <textarea id="roster-import-text" class="textarea mono" rows="9" placeholder="王小明,三班一组\n李小红,三班一组\n张三"></textarea>
    </div>
    <div id="roster-import-preview" class="hint" style="margin-top:8px;"></div>`;
    Admin.openModal({
      title: isReplace ? '覆盖导入班级名单' : '批量粘贴导入名单',
      wide: true,
      bodyHtml: body,
      footerHtml: `<button class="btn" type="button" data-cancel>取消</button><button class="btn" type="button" id="roster-preview">解析预览</button><button class="btn btn-primary" type="button" id="roster-commit">${isReplace ? '解析并覆盖名单' : '解析并追加到名单'}</button>`,
      onMount(wrap, close) {
        const q = (s) => wrap.querySelector(s);
        const textarea = q('#roster-import-text');
        const previewEl = q('#roster-import-preview');
        const existing = isReplace ? [] : Admin.ensureDraftRoster();
        const runPreview = () => {
          const parsed = parseRosterImport(textarea.value, existing);
          if (parsed.errors.length) {
            previewEl.style.color = 'var(--error)';
            previewEl.innerHTML = `发现 ${parsed.errors.length} 处问题：<br>${parsed.errors.slice(0, 10).map((e) => Admin.esc(e)).join('<br>')}`;
          } else {
            previewEl.style.color = 'var(--ink-soft)';
            previewEl.innerHTML = `可导入 <b>${parsed.items.length}</b> 位同学：${parsed.items.slice(0, 6).map((m) => `${Admin.esc(m.name)}（${Admin.esc(m.group || '未分组')}）`).join('、')}${parsed.items.length > 6 ? ' …' : ''}`;
          }
          return parsed;
        };
        q('[data-cancel]')?.addEventListener('click', close);
        q('#roster-preview')?.addEventListener('click', runPreview);
        q('#roster-commit')?.addEventListener('click', () => {
          const parsed = runPreview();
          if (parsed.errors.length) { Admin.showToast('error', '请先修正预览中的格式问题'); return; }
          if (!parsed.items.length) { Admin.showToast('error', '请先粘贴至少一行名单'); return; }
          const next = isReplace ? parsed.items : Admin.ensureDraftRoster().concat(parsed.items);
          const errors = Admin.validateRosterLocal(next);
          if (errors.length) { Admin.rejectLocalErrors(errors, '导入名单有冲突'); return; }
          Admin.state.drafts.roster = next;
          Admin.state.ui.pickedMember = null;
          Admin.markDirty('roster');
          close();
          Admin.renderCurrentPage();
          Admin.showToast('success', `已导入 ${parsed.items.length} 位同学，记得点击“保存生效”`);
        });
        setTimeout(() => textarea?.focus?.(), 30);
      },
    });
  }

  Admin.pages.roster = {
    render(root) {
      const draft = Admin.ensureDraftRoster();
      const groups = groupsOf(draft);
      if (Admin.state.ui.rosterGroup && !groups.includes(Admin.state.ui.rosterGroup)) {
        Admin.state.ui.rosterGroup = '';
      }
      const filterGroup = Admin.state.ui.rosterGroup || '';
      const rowsData = draft.map((m, idx) => ({ m, idx })).filter(({ m }) => !filterGroup || String(m.group || '').trim() === filterGroup);
      const filteredWon = rowsData.filter(({ m }) => Number(m.won_count) > 0).length;
      const picked = Admin.state.ui.pickedMember;

      const rows = rowsData.map(({ m, idx }) => `<tr class="${m.excluded ? 'is-muted' : ''}">
        <td class="mono">${Admin.esc(m.id)}</td>
        <td style="font-weight:800;">${Admin.esc(m.name)}</td>
        <td>${Admin.esc(m.group || '未分组')}</td>
        <td class="mono">${Admin.esc(m.seat_no || '—')}</td>
        <td class="tabular">${Number(m.won_count) || 0}</td>
        <td><label class="check-row"><input type="checkbox" data-roster-excluded="${idx}" ${m.excluded ? 'checked' : ''} /> 排除</label></td>
        <td><div class="row-actions">
          <button class="btn btn-xs" type="button" data-roster-action="edit" data-index="${idx}">编辑</button>
          <button class="btn btn-xs btn-danger" type="button" data-roster-action="delete" data-index="${idx}">删除</button>
        </div></td>
      </tr>`).join('');

      root.innerHTML = `
        ${Admin.pageHead('班级名单', `共 ${draft.length} 位同学 · 当前筛选显示 ${rowsData.length} 位${filteredWon ? ` · 已中奖 ${filteredWon} 位` : ''}。`, `
          <button id="roster-add" class="btn btn-primary" type="button">＋ 新增同学</button>
          <button id="roster-save" class="btn btn-primary" type="button">保存生效</button>
        `)}
        ${picked ? `<div class="card" style="display:flex;align-items:center;justify-content:space-between;gap:12px;background:linear-gradient(135deg,#fff6dc,#fbe6bf);border-color:#e2c17a;">
          <div>
            <div class="stat-label">随机点人结果</div>
            <div style="font-size:20px;font-weight:900;color:var(--crimson-dark);">${Admin.esc(picked.name)} ${picked.group ? `<span style="font-size:13px;color:var(--ink-soft);font-weight:700;">（${Admin.esc(picked.group)}）</span>` : ''}</div>
          </div>
          <button class="btn btn-sm" type="button" id="roster-clear-pick">收起</button>
        </div>` : ''}
        <div class="card" style="padding:12px;">
          <div class="toolbar">
            <div class="toolbar-left">
              <label class="field" style="flex-direction:row;align-items:center;gap:6px;">
                <span>按分组筛选</span>
                <select id="roster-group-filter" class="select" style="width:170px;">
                  <option value="">全部分组</option>
                  ${groups.map((g) => `<option value="${Admin.esc(g)}" ${g === filterGroup ? 'selected' : ''}>${Admin.esc(g)}</option>`).join('')}
                </select>
              </label>
            </div>
            <div class="toolbar-right"><span class="badge badge-soft">显示 ${rowsData.length} / ${draft.length}</span></div>
          </div>
          <div class="table-wrap" style="max-height:58vh;">
            <table class="data-table">
              <thead><tr><th>学号 / ID</th><th>姓名</th><th>分组</th><th>座位</th><th>已中奖</th><th>排除</th><th>操作</th></tr></thead>
              <tbody>${rows || '<tr><td colspan="7"><div class="empty-state"><h3>名单为空或该分组无人</h3><p>点击右上角“新增同学”，或展开下方批量粘贴导入。</p></div></td></tr>'}</tbody>
            </table>
          </div>
        </div>
        <details class="collapse">
          <summary>更多工具：批量粘贴导入 / 随机试抽 / 清零中奖次数</summary>
          <div class="collapse-body">
            <div class="form-row" style="margin-bottom:12px;">
              <button id="roster-import" class="btn btn-primary btn-sm" type="button">批量粘贴导入</button>
              <button id="roster-import-replace" class="btn btn-sm btn-danger" type="button">粘贴覆盖名单</button>
            </div>
            <div class="card" style="margin-bottom:0;background:var(--paper-3);box-shadow:none;">
              <div class="card-title">随机试抽一位同学</div>
              <div class="form-row">
                <span class="badge badge-soft">分组：${Admin.esc(filterGroup || '全部')}</span>
                <label class="check-row"><input id="roster-exclude-won" type="checkbox" ${Admin.state.ui.rosterExcludeWon ? 'checked' : ''} /> 只抽尚未中奖的同学</label>
                <button id="roster-random-pick" class="btn btn-primary btn-sm" type="button">随机点一位</button>
              </div>
              <p class="hint" style="margin-top:6px;">随机点人会计入该同学“已中奖次数”，名单需先保存再点人。</p>
            </div>
            <div class="form-row" style="margin-top:12px;">
              <button id="roster-reset-wins" class="btn btn-sm btn-danger" type="button">清零全部中奖次数</button>
              <span class="hint">把所有同学的“已中奖次数”恢复为 0，立即保存生效。</span>
            </div>
          </div>
        </details>
      `;

      root.querySelector('#roster-clear-pick')?.addEventListener('click', () => {
        Admin.state.ui.pickedMember = null;
        Admin.renderCurrentPage();
      });
      root.querySelector('#roster-add')?.addEventListener('click', () => openRosterModal(-1));
      root.querySelector('#roster-group-filter')?.addEventListener('change', (e) => {
        Admin.state.ui.rosterGroup = e.target.value || '';
        Admin.renderCurrentPage();
      });
      root.querySelectorAll('[data-roster-excluded]').forEach((cb) => {
        cb.addEventListener('change', () => {
          const idx = Number(cb.dataset.rosterExcluded);
          const m = Admin.state.drafts.roster[idx];
          if (!m) return;
          m.excluded = !!cb.checked;
          Admin.markDirty('roster');
          cb.closest('tr')?.classList.toggle('is-muted', !!cb.checked);
        });
      });
      root.querySelectorAll('[data-roster-action]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const idx = Number(btn.dataset.index);
          const target = Admin.state.drafts.roster[idx];
          if (!target) return;
          if (btn.dataset.rosterAction === 'edit') { openRosterModal(idx); return; }
          Admin.confirmModal({
            title: '删除同学',
            message: `确定从名单删除 ${target.name}（${target.id}）吗？保存后生效。`,
            confirmLabel: '删除',
            danger: true,
            onConfirm: async () => {
              Admin.state.drafts.roster.splice(idx, 1);
              Admin.markDirty('roster');
              Admin.renderCurrentPage();
            },
          });
        });
      });

      root.querySelector('#roster-save')?.addEventListener('click', async (e) => {
        const list = Admin.cloneData(Admin.ensureDraftRoster());
        const errors = Admin.validateRosterLocal(list);
        if (errors.length) { Admin.rejectLocalErrors(errors); return; }
        e.currentTarget.disabled = true;
        try {
          const payload = await Admin.invoke('save_roster', { roster: list });
          Admin.applyPayload(payload, { resetSections: ['roster'] });
          Admin.state.ui.pickedMember = null;
          await Admin.refreshValidation(true);
          await Admin.refreshSignature(true);
          Admin.renderAll();
          Admin.showToast('success', '班级名单已保存');
        } catch (err) {
          e.currentTarget.disabled = false;
          Admin.handleError('保存名单失败', err);
        }
      });

      root.querySelector('#roster-import')?.addEventListener('click', () => openImportModal('append'));
      root.querySelector('#roster-import-replace')?.addEventListener('click', () => openImportModal('replace'));
      root.querySelector('#roster-exclude-won')?.addEventListener('change', (e) => {
        Admin.state.ui.rosterExcludeWon = !!e.target.checked;
      });
      root.querySelector('#roster-random-pick')?.addEventListener('click', async () => {
        if (Admin.state.dirty.roster) {
          Admin.showToast('error', '名单有未保存修改，请先点击“保存生效”再随机点人');
          return;
        }
        try {
          const res = await Admin.invoke('pick_random_member', {
            group: Admin.state.ui.rosterGroup || null,
            excludeWon: !!Admin.state.ui.rosterExcludeWon,
          });
          Admin.state.ui.pickedMember = res.member;
          if (Admin.state.payload && Array.isArray(res.roster)) {
            Admin.state.payload.roster = res.roster;
          }
          Admin.resetDraft('roster');
          await Admin.refreshSignature(true);
          Admin.renderAll();
          Admin.showToast('success', `随机点到：${res.member.name}`);
        } catch (err) {
          Admin.handleError('随机点人失败', err);
        }
      });
      root.querySelector('#roster-reset-wins')?.addEventListener('click', () => {
        Admin.confirmModal({
          title: '清零全部中奖次数',
          message: '确定把所有同学的“已中奖次数”清零并立即保存吗？',
          confirmLabel: '清零并保存',
          danger: true,
          onConfirm: async () => {
            const list = Admin.ensureDraftRoster().map((m) => ({ ...Admin.cloneData(m), won_count: 0 }));
            const payload = await Admin.invoke('save_roster', { roster: list });
            Admin.applyPayload(payload, { resetSections: ['roster'] });
            await Admin.refreshValidation(true);
            await Admin.refreshSignature(true);
            Admin.renderAll();
            Admin.showToast('success', '已清零全部中奖次数');
          },
        });
      });
    },
  };
})();
