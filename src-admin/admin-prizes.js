'use strict';

(function () {
  const Admin = window.Admin;
  if (!Admin) return;

  const RARITY_COLORS = { R: '#48a7ff', SR: '#b57cff', SSR: '#ffb020', UR: '#ff3d3d' };

  function nextPrizeId(prizes) {
    let max = 0;
    prizes.forEach((p) => {
      const m = /^prize_(\d+)$/.exec(String(p.id || ''));
      if (m) max = Math.max(max, Number(m[1]));
    });
    return `prize_${String(max + 1).padStart(3, '0')}`;
  }

  function probabilityStats(prizes) {
    const drawable = prizes.filter((p) => Admin.isPrizeDrawable(p));
    const totalWeight = drawable.reduce((sum, p) => sum + Number(p.weight || 0), 0);
    const perPrize = new Map();
    drawable.forEach((p) => {
      perPrize.set(p.id, totalWeight > 0 ? (Number(p.weight) / totalWeight) * 100 : 0);
    });
    const rarityWeights = { R: 0, SR: 0, SSR: 0, UR: 0 };
    drawable.forEach((p) => {
      if (Object.prototype.hasOwnProperty.call(rarityWeights, p.rarity)) rarityWeights[p.rarity] += Number(p.weight || 0);
    });
    const rarityPct = {};
    Object.keys(rarityWeights).forEach((r) => {
      rarityPct[r] = totalWeight > 0 ? (rarityWeights[r] / totalWeight) * 100 : 0;
    });
    return { totalWeight, perPrize, rarityPct, drawableCount: drawable.length };
  }

  function openPrizeModal(index) {
    const draft = Admin.ensureDraftPrizes();
    const isEdit = index >= 0 && index < draft.length;
    const current = isEdit
      ? Admin.cloneData(draft[index])
      : {
          id: nextPrizeId(draft.concat((Admin.state.payload && Admin.state.payload.prizes) || [])),
          name: '',
          rarity: 'R',
          initial_stock: 1,
          stock: 1,
          weight: 10,
          enabled: true,
          group: '',
          description: '',
          allow_in_batch: true,
          pity_eligible: true,
          sort_order: draft.length + 1,
        };
    const body = `<div class="form-grid">
      <label class="field"><span>奖品名称 *</span><input id="prize-name" class="input" maxlength="60" value="${Admin.esc(current.name)}" placeholder="例如：复古烫金手账本套装" /></label>
      <label class="field"><span>奖品 ID *（唯一）</span><input id="prize-id" class="input mono" maxlength="48" value="${Admin.esc(current.id)}" /></label>
      <label class="field"><span>稀有度</span>
        <select id="prize-rarity" class="select">
          ${Admin.RARITIES.map((r) => `<option value="${r}" ${current.rarity === r ? 'selected' : ''}>${r}</option>`).join('')}
        </select>
      </label>
      <label class="field"><span>分组（如 特等奖 / 三等奖）</span><input id="prize-group" class="input" maxlength="24" value="${Admin.esc(current.group)}" /></label>
      <label class="field"><span>当前库存</span><input id="prize-stock" class="input" type="number" min="0" step="1" value="${Number(current.stock) || 0}" /></label>
      <label class="field"><span>初始库存（补满依据）</span><input id="prize-init" class="input" type="number" min="0" step="1" value="${Number(current.initial_stock ?? current.stock) || 0}" /></label>
      <label class="field"><span>权重（越大越容易抽中）</span><input id="prize-weight" class="input" type="number" min="0" step="1" value="${Number(current.weight) || 0}" /></label>
      <div class="field"><span>资格开关</span>
        <div class="form-row" style="gap:14px;">
          <label class="check-row"><input id="prize-enabled" type="checkbox" ${current.enabled !== false ? 'checked' : ''} /> 启用</label>
          <label class="check-row"><input id="prize-batch" type="checkbox" ${current.allow_in_batch !== false ? 'checked' : ''} /> 可连抽</label>
          <label class="check-row"><input id="prize-pity" type="checkbox" ${current.pity_eligible !== false ? 'checked' : ''} /> 参与保底</label>
        </div>
      </div>
      <label class="field span-2"><span>奖品说明（大屏中奖卡片展示）</span><textarea id="prize-desc" class="textarea" maxlength="160">${Admin.esc(current.description || '')}</textarea></label>
    </div>`;
    Admin.openModal({
      title: isEdit ? '编辑奖品' : '新增奖品',
      wide: true,
      bodyHtml: body,
      footerHtml: '<button class="btn" type="button" data-cancel>取消</button><button class="btn btn-primary" type="button" id="prize-modal-save">加入奖品池</button>',
      onMount(wrap, close) {
        const q = (s) => wrap.querySelector(s);
        const stockEl = q('#prize-stock');
        const initEl = q('#prize-init');
        let initTouched = false;
        initEl.addEventListener('input', () => { initTouched = true; });
        stockEl.addEventListener('input', () => {
          if (!isEdit && !initTouched) initEl.value = stockEl.value;
        });
        q('[data-cancel]')?.addEventListener('click', close);
        q('#prize-modal-save').addEventListener('click', () => {
          const stock = Admin.parseNonNegInt(stockEl.value);
          const initStock = Admin.parseNonNegInt(initEl.value);
          const weight = Admin.parseNonNegInt(q('#prize-weight').value);
          if (stock === null || initStock === null || weight === null) {
            Admin.showToast('error', '库存与权重必须是非负整数');
            return;
          }
          const updated = {
            id: q('#prize-id').value.trim(),
            name: q('#prize-name').value.trim(),
            rarity: q('#prize-rarity').value,
            stock,
            initial_stock: initStock,
            weight,
            enabled: q('#prize-enabled').checked,
            group: q('#prize-group').value.trim(),
            description: q('#prize-desc').value.trim(),
            allow_in_batch: q('#prize-batch').checked,
            pity_eligible: q('#prize-pity').checked,
            sort_order: current.sort_order || index + 1,
          };
          const candidate = draft.slice();
          if (isEdit) candidate[index] = updated;
          else candidate.push(updated);
          const errors = Admin.validatePrizesLocal(candidate);
          if (errors.length) {
            Admin.rejectLocalErrors(errors, '奖品信息有误');
            return;
          }
          Admin.state.drafts.prizes = candidate;
          Admin.markDirty('prizes');
          close();
          Admin.renderCurrentPage();
          Admin.showToast('success', isEdit ? '奖品已更新，记得点击“保存生效”' : '奖品已添加，记得点击“保存生效”');
        });
      },
    });
  }

  Admin.pages.prizes = {
    render(root) {
      const draft = Admin.ensureDraftPrizes();
      draft.sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0));
      draft.forEach((p, idx) => { p.sort_order = idx + 1; });
      const stats = probabilityStats(draft);
      const totalStock = draft.reduce((s, p) => s + (Number(p.stock) || 0), 0);

      const legend = Admin.RARITIES.map((r) => `<span><i class="prob-dot" style="background:${RARITY_COLORS[r]};"></i>${r} ${stats.rarityPct[r].toFixed(2)}%</span>`).join('');
      const barSegs = Admin.RARITIES
        .filter((r) => stats.rarityPct[r] > 0)
        .map((r) => `<span class="prob-seg" style="width:${stats.rarityPct[r].toFixed(3)}%;background:${RARITY_COLORS[r]};"></span>`)
        .join('');
      const rows = draft.map((p, idx) => {
        const pct = stats.perPrize.get(p.id);
        const drawable = Admin.isPrizeDrawable(p);
        return `<tr class="${p.enabled === false ? 'is-muted' : ''}">
          <td class="tabular">${idx + 1}</td>
          <td>
            <div style="font-weight:900;">${Admin.esc(p.name || '未命名奖品')}</div>
            <div class="hint">${Admin.esc(p.id)}${p.group ? ` · ${Admin.esc(p.group)}` : ''}</div>
          </td>
          <td><span class="badge badge-${String(p.rarity).toLowerCase()}">${Admin.esc(p.rarity)}</span></td>
          <td class="tabular">${p.stock} <span style="color:var(--ink-faint);">/ ${p.initial_stock ?? p.stock}</span></td>
          <td class="tabular">${p.weight}</td>
          <td class="tabular">${drawable && pct !== undefined ? `${pct.toFixed(2)}%` : '—'}</td>
          <td>
            <label class="check-row"><input type="checkbox" data-prize-toggle="${idx}" ${p.enabled !== false ? 'checked' : ''} /> 启用</label>
          </td>
          <td class="tabular" style="font-size:12px;">${p.allow_in_batch !== false ? '连抽✓' : '连抽✗'}<br>${p.pity_eligible !== false ? '保底✓' : '保底✗'}</td>
          <td>
            <div class="row-actions">
              <button class="btn btn-xs" type="button" data-prize-action="edit" data-index="${idx}">编辑</button>
              <button class="btn btn-xs" type="button" data-prize-action="up" data-index="${idx}" ${idx === 0 ? 'disabled' : ''}>↑</button>
              <button class="btn btn-xs" type="button" data-prize-action="down" data-index="${idx}" ${idx === draft.length - 1 ? 'disabled' : ''}>↓</button>
              <button class="btn btn-xs btn-danger" type="button" data-prize-action="delete" data-index="${idx}">删除</button>
            </div>
          </td>
        </tr>`;
      }).join('');

      root.innerHTML = `
        ${Admin.pageHead('奖品池', `共 ${draft.length} 种奖品 · 库存 ${totalStock} 份 · 当前可抽 ${stats.drawableCount} 种。概率随权重与库存实时计算。`, `
          <button id="prize-add" class="btn btn-primary" type="button">＋ 新增奖品</button>
          <button id="prize-save" class="btn btn-primary" type="button">保存生效</button>
        `)}
        <div class="card">
          <div class="card-head">
            <h3 class="card-title">实时稀有度概率</h3>
            <span class="badge badge-soft">总权重 ${stats.totalWeight}</span>
          </div>
          <div class="prob-bar">${barSegs || '<span class="prob-seg" style="width:100%;background:var(--paper-4);"></span>'}</div>
          <div class="prob-legend">${legend}</div>
          <p class="hint" style="margin-top:6px;">仅统计“启用 + 有库存 + 权重 &gt; 0”的奖品；实际抽奖还会受保底规则影响。</p>
        </div>
        <div class="card" style="padding:12px;">
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>#</th><th>奖品</th><th>稀有度</th><th>库存 / 初始</th><th>权重</th><th>当前概率</th><th>启用</th><th>资格</th><th>操作</th></tr></thead>
              <tbody>${rows || '<tr><td colspan="9"><div class="empty-state"><h3>奖品池为空</h3><p>点击“新增奖品”开始配置。</p></div></td></tr>'}</tbody>
            </table>
          </div>
        </div>
        <details class="collapse">
          <summary>更多工具：按初始库存补满 / 权重说明</summary>
          <div class="collapse-body">
            <div class="form-row">
              <button id="prize-restock" class="btn" type="button">按初始库存补满</button>
              <span class="hint">补满会直接把后端所有奖品库存重置为初始库存（草稿未保存时会覆盖当前奖品草稿）。</span>
            </div>
            <p class="hint" style="margin-top:8px;">命中概率 ≈ 该奖品权重 ÷ 所有可抽奖品权重之和；权重填 0 表示不参与普通抽取。</p>
          </div>
        </details>
      `;

      root.querySelector('#prize-add')?.addEventListener('click', () => openPrizeModal(-1));

      root.querySelector('#prize-save')?.addEventListener('click', async (e) => {
        const list = Admin.ensureDraftPrizes().map((p, idx) => ({ ...Admin.cloneData(p), sort_order: idx + 1 }));
        const errors = Admin.validatePrizesLocal(list);
        if (errors.length) { Admin.rejectLocalErrors(errors); return; }
        e.currentTarget.disabled = true;
        try {
          const payload = await Admin.invoke('save_prizes', { prizes: list });
          Admin.applyPayload(payload, { resetSections: ['prizes'] });
          await Admin.refreshValidation(true);
          await Admin.refreshSignature(true);
          Admin.renderAll();
          Admin.showToast('success', '奖品池已保存');
        } catch (err) {
          e.currentTarget.disabled = false;
          Admin.handleError('保存奖品池失败', err);
        }
      });

      root.querySelectorAll('[data-prize-toggle]').forEach((cb) => {
        cb.addEventListener('change', () => {
          const idx = Number(cb.dataset.prizeToggle);
          const p = Admin.state.drafts.prizes[idx];
          if (!p) return;
          p.enabled = !!cb.checked;
          Admin.markDirty('prizes');
          Admin.renderCurrentPage();
        });
      });

      root.querySelectorAll('[data-prize-action]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const action = btn.dataset.prizeAction;
          const idx = Number(btn.dataset.index);
          const list = Admin.ensureDraftPrizes();
          const target = list[idx];
          if (!target) return;
          if (action === 'edit') { openPrizeModal(idx); return; }
          if (action === 'delete') {
            Admin.confirmModal({
              title: '删除奖品',
              message: `确定从奖品池删除《${target.name || target.id}》吗？保存后生效，历史记录仍会保留奖品名。`,
              confirmLabel: '删除',
              danger: true,
              onConfirm: async () => {
                Admin.state.drafts.prizes.splice(idx, 1);
                Admin.state.drafts.prizes.forEach((p, i) => { p.sort_order = i + 1; });
                Admin.markDirty('prizes');
                Admin.renderCurrentPage();
              },
            });
            return;
          }
          if (action === 'up' && idx > 0) {
            const arr = Admin.state.drafts.prizes;
            const tmp = arr[idx - 1]; arr[idx - 1] = arr[idx]; arr[idx] = tmp;
            arr.forEach((p, i) => { p.sort_order = i + 1; });
            Admin.markDirty('prizes');
            Admin.renderCurrentPage();
            return;
          }
          if (action === 'down' && idx < list.length - 1) {
            const arr = Admin.state.drafts.prizes;
            const tmp = arr[idx + 1]; arr[idx + 1] = arr[idx]; arr[idx] = tmp;
            arr.forEach((p, i) => { p.sort_order = i + 1; });
            Admin.markDirty('prizes');
            Admin.renderCurrentPage();
          }
        });
      });

      root.querySelector('#prize-restock')?.addEventListener('click', async () => {
        const run = async () => {
          try {
            const payload = await Admin.invoke('restock_prizes', {});
            Admin.applyPayload(payload, { resetSections: ['prizes'] });
            await Admin.refreshValidation(true);
            await Admin.refreshSignature(true);
            Admin.renderAll();
            Admin.showToast('success', '已按初始库存补满');
          } catch (err) { Admin.handleError('补满库存失败', err); }
        };
        if (Admin.state.dirty.prizes) {
          Admin.confirmModal({
            title: '补满库存',
            message: '当前奖品池有未保存草稿，补满将直接重置后端库存并放弃当前奖品草稿。确定继续吗？',
            confirmLabel: '补满并放弃草稿',
            danger: true,
            onConfirm: run,
          });
        } else {
          await run();
        }
      });
    },
  };
})();
