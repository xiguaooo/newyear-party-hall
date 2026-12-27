'use strict';

(function () {
  const Admin = window.Admin;
  if (!Admin) return;

  Admin.pages.settings = {
    render(root) {
      const s = Admin.ensureDraftSettings();
      const g = s.games || {};
      const backups = Admin.state.backups || [];
      const volPct = Math.round(Math.max(0, Math.min(1, Number(s.default_volume) || 0.82)) * 100);
      const backupRows = backups.map((b) => `<tr>
        <td class="tabular" style="font-size:12px;white-space:nowrap;">${Admin.esc(b.created_at || b.name)}</td>
        <td><span class="badge badge-soft">${Admin.esc(b.tag || 'manual')}</span></td>
        <td class="mono" style="font-size:11.5px;">${Admin.esc(b.name)}</td>
        <td class="tabular">${Admin.formatBytes(b.size_bytes)}</td>
        <td class="tabular">${Number(b.file_count) || 0}</td>
        <td><button class="btn btn-xs btn-danger" type="button" data-backup-restore="${Admin.esc(b.name)}">恢复此快照</button></td>
      </tr>`).join('');

      const gameFieldsHtml = Admin.GAME_FIELDS.map((f) => `<label class="field">
        <span>${Admin.esc(f.label)}</span>
        <input class="input input-num" type="number" min="0" step="1" data-game-field="${f.key}" value="${Number(g[f.key]) || 0}" />
      </label>`).join('');

      root.innerHTML = `
        ${Admin.pageHead('全局设置与备份恢复', '修改晚会文案、音量、管理 PIN，以及折叠在下方的高级游戏参数与备份快照。', `
          <button id="settings-save" class="btn btn-primary" type="button">保存生效</button>
        `)}
        <div class="card">
          <h3 class="card-title">基础设置</h3>
          <div class="form-grid">
            <label class="field span-2"><span>活动标题 *</span><input id="set-title" class="input" maxlength="40" value="${Admin.esc(s.event_title || '')}" /></label>
            <label class="field span-2"><span>活动副标题</span><input id="set-subtitle" class="input" maxlength="80" value="${Admin.esc(s.event_subtitle || '')}" /></label>
            <div class="field span-2">
              <span>默认音量</span>
              <div class="form-row">
                <input id="set-volume" type="range" min="0" max="100" step="1" value="${volPct}" style="flex:1;accent-color:var(--crimson);" />
                <span id="set-volume-val" class="badge badge-soft tabular">${volPct}%</span>
              </div>
            </div>
            <label class="check-row span-2"><input id="set-muted" type="checkbox" ${s.default_muted ? 'checked' : ''} /> 大屏默认静音</label>
            <label class="field span-2"><span>管理 PIN（留空表示不锁屏）</span>
              <input id="set-pin" class="input mono" type="text" maxlength="32" value="${Admin.esc(s.admin_pin || '')}" placeholder="留空则不启用锁屏" />
              <span class="field-hint">PIN 仅保存在 config/settings.json；大屏端已脱敏，不会拿到 PIN。</span>
            </label>
          </div>
        </div>

        <details class="collapse">
          <summary>高级：互动游戏参数（默认数字范围与回合时长）</summary>
          <div class="collapse-body">
            <div class="form-grid" style="grid-template-columns:repeat(3,minmax(0,1fr));">${gameFieldsHtml}</div>
            <p class="hint" style="margin-top:8px;">数字雷最小值需小于最大值；击鼓传福最短不少于 5 秒且需小于最长；其余回合时长需大于 0。</p>
          </div>
        </details>

        <details class="collapse" ${backups.length ? '' : ''}>
          <summary>备份与恢复（${backups.length} 个快照）</summary>
          <div class="collapse-body">
            <div class="toolbar">
              <div class="toolbar-left">
                <label class="field" style="flex-direction:row;align-items:center;gap:6px;">
                  <span>备份标签</span>
                  <input id="backup-tag-input" class="input input-sm" type="text" maxlength="24" value="manual" style="width:150px;" />
                </label>
                <button id="backup-create-btn" class="btn btn-primary btn-sm" type="button">立即创建备份</button>
              </div>
              <div class="toolbar-right">
                <button id="backup-refresh-btn" class="btn btn-sm" type="button">刷新快照列表</button>
              </div>
            </div>
            ${Admin.state.backupsLoading ? '<p class="hint">正在读取备份列表…</p>' : ''}
            ${Admin.state.backupsError ? `<p class="inline-error">读取备份失败：${Admin.esc(Admin.state.backupsError)}</p>` : ''}
            <div class="table-wrap">
              <table class="data-table">
                <thead><tr><th>创建时间</th><th>标签</th><th>快照目录</th><th>大小</th><th>文件数</th><th>操作</th></tr></thead>
                <tbody>${backupRows || '<tr><td colspan="6"><div class="empty-state"><h3>还没有备份快照</h3><p>点击“立即创建备份”可保存当前全部配置。</p></div></td></tr>'}</tbody>
              </table>
            </div>
            <p class="hint" style="margin-top:8px;">恢复快照前会自动生成一份 <span class="mono">pre_restore</span> 保护快照，恢复全部 8 个配置文件（含节目单）。</p>
          </div>
        </details>
      `;

      root.querySelector('#set-title')?.addEventListener('input', (e) => {
        Admin.ensureDraftSettings().event_title = e.target.value;
        Admin.markDirty('settings');
      });
      root.querySelector('#set-subtitle')?.addEventListener('input', (e) => {
        Admin.ensureDraftSettings().event_subtitle = e.target.value;
        Admin.markDirty('settings');
      });
      root.querySelector('#set-pin')?.addEventListener('input', (e) => {
        Admin.ensureDraftSettings().admin_pin = e.target.value;
        Admin.markDirty('settings');
      });
      root.querySelector('#set-volume')?.addEventListener('input', (e) => {
        const pct = Number(e.target.value);
        Admin.ensureDraftSettings().default_volume = Math.max(0, Math.min(1, pct / 100));
        const label = root.querySelector('#set-volume-val');
        if (label) label.textContent = `${pct}%`;
        Admin.markDirty('settings');
      });
      root.querySelector('#set-muted')?.addEventListener('change', (e) => {
        Admin.ensureDraftSettings().default_muted = !!e.target.checked;
        Admin.markDirty('settings');
      });
      root.querySelectorAll('[data-game-field]').forEach((input) => {
        input.addEventListener('change', () => {
          const draft = Admin.ensureDraftSettings();
          const key = input.dataset.gameField;
          const parsed = Admin.parseNonNegInt(input.value);
          if (parsed === null) {
            input.value = String(Number(draft.games[key]) || 0);
            Admin.showToast('error', '游戏参数必须是非负整数');
            return;
          }
          draft.games[key] = parsed;
          Admin.markDirty('settings');
        });
      });

      root.querySelector('#settings-save')?.addEventListener('click', async (e) => {
        const draft = Admin.ensureDraftSettings();
        const errors = Admin.validateSettingsLocal(draft);
        if (errors.length) { Admin.rejectLocalErrors(errors); return; }
        e.currentTarget.disabled = true;
        try {
          const payload = await Admin.invoke('save_settings', { settings: Admin.cloneData(draft) });
          Admin.applyPayload(payload, { resetSections: ['settings'] });
          await Admin.refreshValidation(true);
          await Admin.refreshSignature(true);
          Admin.renderAll();
          Admin.showToast('success', '全局设置已保存');
        } catch (err) {
          e.currentTarget.disabled = false;
          Admin.handleError('保存设置失败', err);
        }
      });

      root.querySelector('#backup-create-btn')?.addEventListener('click', async () => {
        const tag = String(root.querySelector('#backup-tag-input')?.value || '').trim() || 'manual';
        try {
          const info = await Admin.invoke('create_backup', { tag });
          Admin.showToast('success', `已创建备份：${info.name}`);
          await Admin.refreshBackups({ quiet: true });
          Admin.renderCurrentPage();
        } catch (err) { Admin.handleError('创建备份失败', err); }
      });
      root.querySelector('#backup-refresh-btn')?.addEventListener('click', async () => {
        await Admin.refreshBackups({ quiet: false });
        Admin.renderCurrentPage();
      });
      root.querySelectorAll('[data-backup-restore]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const name = btn.dataset.backupRestore;
          Admin.confirmModal({
            title: '恢复备份快照',
            message: `确定将全部配置恢复为快照 ${name} 吗？\n恢复前会自动生成一份 pre_restore 保护快照，当前所有未保存草稿将被丢弃。`,
            confirmLabel: '恢复此快照',
            danger: true,
            onConfirm: async () => {
              const payload = await Admin.invoke('restore_backup', { name });
              Admin.applyPayload(payload, { resetAll: true });
              await Admin.refreshSignature(true);
              await Admin.refreshValidation(true);
              await Admin.refreshBackups({ quiet: true });
              Admin.renderAll();
              Admin.showToast('success', '备份已恢复，大屏将自动同步');
            },
          });
        });
      });
    },
  };
})();
