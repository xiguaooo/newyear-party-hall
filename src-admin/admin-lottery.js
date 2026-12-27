'use strict';

(function () {
  const Admin = window.Admin;
  if (!Admin) return;

  const MODE_DESCS = {
    wheel: '立体金边转盘 + 灯泡跑马灯 + 停驻烟花',
    redpack: '红包福气墙 + 满屏红包雨 + 铜钱爆裂',
    scratch: '香槟金拉丝金箔 + 碎金粒子，刮开 40% 揭晓',
    blindbox: '九宫格悬浮发光礼盒 + 掀盖光柱彩带',
    reel: '卷轴开箱 + 运动模糊 + 高稀有擦肩悬念',
    bag: '金属镭射盲袋 + 裂缝迸光 + 炸裂飞散',
    meteor: '星轨流星 + 稀有度变色爆屏 + 全屏冲击波',
  };

  function currentRarityPct() {
    const prizes = (Admin.state.drafts.prizes && Admin.state.drafts.prizes.length
      ? Admin.state.drafts.prizes
      : (Admin.state.payload && Admin.state.payload.prizes) || []);
    const drawable = prizes.filter((p) => Admin.isPrizeDrawable(p));
    const total = drawable.reduce((sum, p) => sum + Number(p.weight || 0), 0);
    const out = { R: 0, SR: 0, SSR: 0, UR: 0 };
    drawable.forEach((p) => {
      if (Object.prototype.hasOwnProperty.call(out, p.rarity)) out[p.rarity] += Number(p.weight || 0);
    });
    Object.keys(out).forEach((r) => { out[r] = total > 0 ? (out[r] / total) * 100 : 0; });
    return { pct: out, total, drawable: drawable.length };
  }

  Admin.pages.lottery = {
    render(root) {
      const s = Admin.ensureDraftSettings();
      const l = s.lottery;
      const modes = Array.isArray(l.enabled_modes) ? l.enabled_modes : [];
      const pct = currentRarityPct();
      const stateObj = (Admin.state.payload && Admin.state.payload.state) || {};
      const errors = Admin.validateSettingsLocal(s);

      const modeCards = Admin.MODE_LABELS.map(([key, label]) => {
        const on = modes.includes(key);
        return `<label class="card" style="margin:0;padding:12px 14px;cursor:pointer;border-color:${on ? 'var(--crimson-line)' : 'var(--line)'};background:${on ? '#fff9f3' : 'var(--paper-2)'};">
          <div class="form-row" style="justify-content:space-between;flex-wrap:nowrap;">
            <label class="check-row" style="font-weight:900;color:var(--crimson-dark);">
              <input type="checkbox" data-mode="${key}" ${on ? 'checked' : ''} /> ${Admin.esc(label)}
            </label>
            <span class="badge ${on ? 'badge-ok' : 'badge-soft'}">${on ? '已启用' : '未启用'}</span>
          </div>
          <p class="hint" style="margin-top:6px;">${Admin.esc(MODE_DESCS[key] || '')}</p>
        </label>`;
      }).join('');

      const batchBtns = [1, 5, 10].map((n) => `<button class="seg-btn ${Number(l.default_batch_size) === n ? 'is-active' : ''}" type="button" data-batch="${n}">${n === 1 ? '单抽' : n === 5 ? '五连' : '十连'}</button>`).join('');
      const legend = Admin.RARITIES.map((r) => `<span><i class="prob-dot" style="background:${{ R: '#48a7ff', SR: '#b57cff', SSR: '#ffb020', UR: '#ff3d3d' }[r]};"></i>${r} ${pct.pct[r].toFixed(2)}%</span>`).join('');
      const segs = Admin.RARITIES.filter((r) => pct.pct[r] > 0)
        .map((r) => `<span class="prob-seg" style="width:${pct.pct[r].toFixed(3)}%;background:${{ R: '#48a7ff', SR: '#b57cff', SSR: '#ffb020', UR: '#ff3d3d' }[r]};"></span>`).join('');

      root.innerHTML = `
        ${Admin.pageHead('抽奖规则与模式', '勾选大屏可用的抽奖玩法、默认连抽档位与保底阈值，修改后点击“保存生效”。', `
          <button id="lot-save" class="btn btn-primary" type="button">保存生效</button>
        `)}
        <div id="lot-errors" class="issue-list" style="margin-bottom:12px;${errors.length ? '' : 'display:none;'}">
          ${errors.map((e) => `<div class="issue-row issue-error"><span class="issue-sev">错误</span><div class="issue-main"><div class="issue-msg">${Admin.esc(e)}</div></div></div>`).join('')}
        </div>

        <div class="card">
          <div class="card-head"><h3 class="card-title">启用玩法（至少 1 个）</h3><span class="badge badge-soft">已启用 ${modes.length} / ${Admin.MODE_LABELS.length}</span></div>
          <div class="stat-grid" style="grid-template-columns:repeat(2,minmax(0,1fr));margin-bottom:0;">${modeCards}</div>
        </div>

        <div class="card">
          <h3 class="card-title">默认档位与连抽策略</h3>
          <div class="form-row" style="gap:20px;align-items:flex-end;">
            <div class="field"><span>默认连抽档位</span><div class="segmented" id="lot-batch">${batchBtns}</div></div>
            <label class="check-row"><input id="lot-repeat" type="checkbox" ${l.allow_repeat_in_batch !== false ? 'checked' : ''} /> 同一批连抽允许重复抽中同一奖品</label>
          </div>
          <p class="hint" style="margin-top:8px;">关闭“同批重复”时会优先排除本批已抽奖品，候选不足时自动回退并给出提示。</p>
        </div>

        <div class="card">
          <div class="card-head">
            <h3 class="card-title">保底机制</h3>
            <label class="check-row"><input id="lot-pity" type="checkbox" ${l.enable_pity !== false ? 'checked' : ''} /> 开启保底</label>
          </div>
          <div class="form-grid">
            <label class="field"><span>SSR 保底阈值（累计未出 SSR 后第 N 抽必出）</span>
              <input id="lot-ssr-threshold" class="input input-num" type="number" min="1" step="1" value="${Number(l.ssr_pity_threshold) || 8}" />
            </label>
            <label class="field"><span>UR 保底阈值（必须 ≥ SSR 阈值）</span>
              <input id="lot-ur-threshold" class="input input-num" type="number" min="1" step="1" value="${Number(l.ur_pity_threshold) || 20}" />
            </label>
          </div>
          <p class="hint" style="margin-top:8px;">当前计数：SSR ${Number(stateObj.pity_since_ssr) || 0} 抽未出 / 阈值 ${Number(l.ssr_pity_threshold) || 8}；UR ${Number(stateObj.pity_since_ur) || 0} 抽未出 / 阈值 ${Number(l.ur_pity_threshold) || 20}；累计抽数 ${Number(stateObj.total_draws) || 0}。</p>
        </div>

        <div class="card">
          <div class="card-head"><h3 class="card-title">稀有度概率预览（按当前奖品权重）</h3><span class="badge badge-soft">可抽 ${pct.drawable} 种 · 总权重 ${pct.total}</span></div>
          <div class="prob-bar">${segs || '<span class="prob-seg" style="width:100%;background:var(--paper-4);"></span>'}</div>
          <div class="prob-legend">${legend}</div>
          <p class="hint" style="margin-top:6px;">概率仅计算“启用 + 有库存 + 权重大于 0”的奖品；保底触发时会优先进入保底候选池。</p>
        </div>

        <details class="collapse">
          <summary>高级操作：重置保底计数</summary>
          <div class="collapse-body">
            <div class="form-row">
              <button id="lot-reset-pity" class="btn btn-danger" type="button">重置 SSR / UR 保底计数</button>
              <span class="hint">只清零 state.json 中保底计数，不清空中奖记录与库存。</span>
            </div>
          </div>
        </details>
      `;

      root.querySelectorAll('[data-mode]').forEach((cb) => {
        cb.addEventListener('change', () => {
          const draft = Admin.ensureDraftSettings();
          let current = (Array.isArray(draft.lottery.enabled_modes) ? draft.lottery.enabled_modes : []).filter((m) => Admin.MODE_MAP.has(m));
          const key = cb.dataset.mode;
          if (cb.checked) {
            if (!current.includes(key)) current.push(key);
          } else {
            if (current.length <= 1 && current.includes(key)) {
              cb.checked = true;
              Admin.showToast('error', '至少需要保留 1 个抽奖玩法');
              return;
            }
            current = current.filter((m) => m !== key);
          }
          draft.lottery.enabled_modes = Admin.MODE_LABELS.map(([m]) => m).filter((m) => current.includes(m));
          Admin.markDirty('settings');
          Admin.renderCurrentPage();
        });
      });

      root.querySelectorAll('[data-batch]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const n = Number(btn.dataset.batch);
          if (![1, 5, 10].includes(n)) return;
          const draft = Admin.ensureDraftSettings();
          draft.lottery.default_batch_size = n;
          Admin.markDirty('settings');
          Admin.renderCurrentPage();
        });
      });

      root.querySelector('#lot-repeat')?.addEventListener('change', (e) => {
        Admin.ensureDraftSettings().lottery.allow_repeat_in_batch = !!e.target.checked;
        Admin.markDirty('settings');
      });
      root.querySelector('#lot-pity')?.addEventListener('change', (e) => {
        Admin.ensureDraftSettings().lottery.enable_pity = !!e.target.checked;
        Admin.markDirty('settings');
        Admin.renderCurrentPage();
      });

      const onThreshold = () => {
        const draft = Admin.ensureDraftSettings();
        const ssr = Admin.parsePositiveInt(root.querySelector('#lot-ssr-threshold').value);
        const ur = Admin.parsePositiveInt(root.querySelector('#lot-ur-threshold').value);
        draft.lottery.ssr_pity_threshold = ssr === null ? 0 : ssr;
        draft.lottery.ur_pity_threshold = ur === null ? 0 : ur;
        Admin.markDirty('settings');
        const errorsNow = Admin.validateSettingsLocal(draft).filter((m) => /保底|阈值|玩法|连抽/.test(m));
        const box = root.querySelector('#lot-errors');
        if (box) {
          box.style.display = errorsNow.length ? '' : 'none';
          box.innerHTML = errorsNow.map((msg) => `<div class="issue-row issue-error"><span class="issue-sev">错误</span><div class="issue-main"><div class="issue-msg">${Admin.esc(msg)}</div></div></div>`).join('');
        }
      };
      root.querySelector('#lot-ssr-threshold')?.addEventListener('change', onThreshold);
      root.querySelector('#lot-ur-threshold')?.addEventListener('change', onThreshold);

      root.querySelector('#lot-reset-pity')?.addEventListener('click', () => {
        Admin.confirmModal({
          title: '重置保底计数',
          message: '确定清零 SSR / UR 保底计数吗？中奖记录与奖品库存不受影响。',
          confirmLabel: '重置保底',
          onConfirm: async () => {
            const payload = await Admin.invoke('reset_pity_state', {});
            Admin.applyPayload(payload, { resetSections: [] });
            await Admin.refreshValidation(true);
            await Admin.refreshSignature(true);
            Admin.renderAll();
            Admin.showToast('success', '保底计数已清零');
          },
        });
      });

      root.querySelector('#lot-save')?.addEventListener('click', async (e) => {
        const draft = Admin.ensureDraftSettings();
        const errs = Admin.validateSettingsLocal(draft);
        if (errs.length) { Admin.rejectLocalErrors(errs); return; }
        e.currentTarget.disabled = true;
        try {
          const payload = await Admin.invoke('save_settings', { settings: Admin.cloneData(draft) });
          Admin.applyPayload(payload, { resetSections: ['settings'] });
          await Admin.refreshValidation(true);
          await Admin.refreshSignature(true);
          Admin.renderAll();
          Admin.showToast('success', '抽奖规则已保存，大屏将自动同步');
        } catch (err) {
          e.currentTarget.disabled = false;
          Admin.handleError('保存抽奖规则失败', err);
        }
      });
    },
  };
})();
