'use strict';

(function () {
  const Admin = window.Admin;
  if (!Admin) return;

  function wordTotal(words) {
    const w = words || {};
    return Admin.WORD_TABS.reduce((sum, t) => sum + (Array.isArray(w[t.key]) ? w[t.key].length : 0), 0);
  }

  Admin.pages.overview = {
    render(root) {
      const p = Admin.state.payload;
      const v = Admin.state.validation;
      const prizes = p.prizes || [];
      const stock = prizes.reduce((s, x) => s + (Number(x.stock) || 0), 0);
      const activeHistory = (p.history || []).filter((h) => !h.undone).length;
      const pendingBlessings = (p.blessings || []).filter((b) => !b.approved).length;
      const programs = p.programs || [];
      const enabledPrograms = programs.filter((x) => x.enabled !== false).length;
      const state = p.state || {};
      const lottery = (p.settings && p.settings.lottery) || {};
      const issues = v ? v.details || [] : [];
      const ok = v && v.ok;
      const issueRows = issues.length
        ? issues.map((issue) => {
            const sev = issue.severity === 'error' ? 'error' : 'warning';
            const loc = [issue.file, issue.field].filter(Boolean).join(' · ');
            const page = ({ settings: 'settings', lottery: 'lottery', prizes: 'prizes', words: 'words', roster: 'roster', history: 'records', blessings: 'records', programs: 'programs' })[issue.page] || 'overview';
            return `<div class="issue-row issue-${sev}">
              <span class="issue-sev">${sev === 'error' ? '错误' : '警告'}</span>
              <div class="issue-main"><div class="issue-msg">${Admin.esc(issue.message)}</div>${loc ? `<div class="issue-loc">${Admin.esc(loc)}</div>` : ''}</div>
              <button class="btn btn-xs" type="button" data-jump="${page}">前往处理</button>
            </div>`;
          }).join('')
        : '<div class="empty-state" style="padding:20px;"><h3>校验全部通过</h3><p>配置完整，可直接启动大屏。</p></div>';

      root.innerHTML = `
        ${Admin.pageHead('总览与校验', '一屏看懂当前晚会配置，点击卡片即可直达对应管理页。', `<button id="ov-revalidate" class="btn btn-primary" type="button">重新校验</button>`)}
        <div class="stat-grid">
          <div class="stat-card"><div class="stat-label">节目单</div><div class="stat-value">${enabledPrograms}<span style="font-size:13px;color:var(--ink-soft);font-weight:700;"> / ${programs.length}</span></div><div class="stat-sub">已启用 / 总数</div></div>
          <div class="stat-card"><div class="stat-label">奖池库存</div><div class="stat-value">${stock}</div><div class="stat-sub">${prizes.length} 种奖品 · 有效中奖 ${activeHistory} 份</div></div>
          <div class="stat-card"><div class="stat-label">保底进度</div><div class="stat-value" style="font-size:20px;">SSR ${state.pity_since_ssr || 0}/${lottery.ssr_pity_threshold || 8}</div><div class="stat-sub">UR ${state.pity_since_ur || 0}/${lottery.ur_pity_threshold || 20} · 累计 ${state.total_draws || 0} 抽</div></div>
          <div class="stat-card"><div class="stat-label">题库与名单</div><div class="stat-value">${wordTotal(p.words)}</div><div class="stat-sub">题库词条 · 名单 ${(p.roster || []).length} 人</div></div>
          <div class="stat-card"><div class="stat-label">待审祈愿</div><div class="stat-value">${pendingBlessings}</div><div class="stat-sub">已通过 ${(p.blessings || []).filter((b) => b.approved).length} 条</div></div>
          <div class="stat-card"><div class="stat-label">最近备份</div><div class="stat-value" style="font-size:16px;">${Admin.esc(state.last_backup_at || '暂无')}</div><div class="stat-sub">可在“全局设置与备份”创建或恢复</div></div>
          <div class="stat-card"><div class="stat-label">活动标题</div><div class="stat-value" style="font-size:17px;line-height:1.3;">${Admin.esc((p.settings && p.settings.event_title) || '—')}</div><div class="stat-sub">${Admin.esc((p.settings && p.settings.event_subtitle) || '')}</div></div>
          <div class="stat-card"><div class="stat-label">配置目录</div><div class="stat-value" style="font-size:13px;word-break:break-all;line-height:1.5;">${Admin.esc(Admin.state.configDir || '—')}</div><div class="stat-sub">大屏端 3 秒内自动同步</div></div>
        </div>

        <div class="card">
          <div class="card-head">
            <h3 class="card-title">${ok ? '校验结果 · 通过' : '校验结果 · 需处理'}</h3>
            <span class="badge ${ok ? 'badge-ok' : 'badge-error'}">${ok ? `${(v && v.warnings || []).length} 条警告` : `${(v && v.errors || []).length} 个错误 / ${(v && v.warnings || []).length} 条警告`}</span>
          </div>
          <div class="issue-list">${issueRows}</div>
        </div>

        <div class="card">
          <h3 class="card-title">快捷入口</h3>
          <div class="form-row" style="gap:10px;">
            <button class="btn" type="button" data-go="programs">节目单管理</button>
            <button class="btn btn-bundle" type="button" id="ov-export-bundle">一键导出 U 盘部署包</button>
            <button class="btn" type="button" data-go="prizes">奖品池与概率</button>
            <button class="btn" type="button" data-go="lottery">抽奖规则与模式</button>
            <button class="btn" type="button" data-go="words">题库与词库</button>
            <button class="btn" type="button" data-go="roster">班级名单</button>
            <button class="btn" type="button" data-go="records">中奖记录与祈愿审核</button>
            <button class="btn" type="button" data-go="settings">全局设置与备份</button>
          </div>
        </div>
      `;
      root.querySelector('#ov-revalidate')?.addEventListener('click', () => Admin.handleValidateNow(true));
      root.querySelector('#ov-export-bundle')?.addEventListener('click', () => Admin.exportBundleFlow());
      root.querySelectorAll('[data-go]').forEach((btn) => btn.addEventListener('click', () => Admin.navigateTo(btn.dataset.go)));
      root.querySelectorAll('[data-jump]').forEach((btn) => btn.addEventListener('click', () => Admin.navigateTo(btn.dataset.jump)));
    },
  };
})();
