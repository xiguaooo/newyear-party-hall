'use strict';

(function () {
  const Admin = window.Admin;
  if (!Admin) return;

  const TYPE_LABELS = { video: '视频', audio: '音频', none: '报幕' };

  function nextProgramId(programs) {
    let max = 0;
    programs.forEach((p) => {
      const m = /^prog_(\d+)$/.exec(String(p.id || ''));
      if (m) max = Math.max(max, Number(m[1]));
    });
    return `prog_${String(max + 1).padStart(3, '0')}`;
  }

  function normalizeOrder(list) {
    list.forEach((p, idx) => { p.order = idx + 1; });
    return list;
  }

  function openProgramModal(index, rerender) {
    const draft = Admin.ensureDraftPrograms();
    const isEdit = index >= 0 && index < draft.length;
    const current = isEdit
      ? Admin.cloneData(draft[index])
      : {
          id: nextProgramId(draft.concat((Admin.state.payload && Admin.state.payload.programs) || [])),
          order: draft.length + 1,
          title: '',
          author: '',
          category: '',
          duration: '',
          description: '',
          media_type: 'none',
          media_path: '',
          cover_path: '',
          enabled: true,
        };
    const body = `<div class="form-grid">
      <label class="field span-2"><span>节目标题 *</span><input id="prog-title" class="input" maxlength="60" value="${Admin.esc(current.title)}" placeholder="例如：开场大片：我们的 2026 回顾" /></label>
      <label class="field"><span>作者 / 表演者</span><input id="prog-author" class="input" maxlength="60" value="${Admin.esc(current.author)}" placeholder="例如：宣传委员 · 全班供稿" /></label>
      <label class="field"><span>分类</span><input id="prog-category" class="input" maxlength="24" value="${Admin.esc(current.category)}" placeholder="视频 / 歌舞 / 朗诵" /></label>
      <label class="field"><span>时长</span><input id="prog-duration" class="input" maxlength="12" value="${Admin.esc(current.duration)}" placeholder="例如 03:45" /></label>
      <label class="field"><span>节目类型</span>
        <select id="prog-media-type" class="select">
          <option value="video" ${current.media_type === 'video' ? 'selected' : ''}>视频节目</option>
          <option value="audio" ${current.media_type === 'audio' ? 'selected' : ''}>音频节目（黑胶唱片 + 频谱）</option>
          <option value="none" ${current.media_type === 'none' ? 'selected' : ''}>纯报幕（鎏金报幕卡）</option>
        </select>
      </label>
      <label class="field span-2"><span>节目简介</span><textarea id="prog-desc" class="textarea" maxlength="200" placeholder="一句话介绍节目亮点">${Admin.esc(current.description)}</textarea></label>
      <div class="field span-2" id="prog-media-field">
        <span>视频 / 音频文件（相对部署根目录的 media/... 路径）</span>
        <div class="form-row" style="flex-wrap:nowrap;">
          <input id="prog-media-path" class="input mono" type="text" value="${Admin.esc(current.media_path)}" placeholder="media/videos/prog_001.mp4" />
          <button class="btn btn-sm" type="button" id="prog-import-media">导入本地文件</button>
        </div>
        <div class="field-hint">点击“导入本地文件”会自动复制进 media/videos 或 media/audio，并自动填入相对路径。</div>
      </div>
      <div class="field span-2">
        <span>封面图片（可选，相对路径 media/covers/...）</span>
        <div class="form-row" style="flex-wrap:nowrap;">
          <input id="prog-cover-path" class="input mono" type="text" value="${Admin.esc(current.cover_path)}" placeholder="media/covers/prog_001.jpg" />
          <button class="btn btn-sm" type="button" id="prog-import-cover">导入封面</button>
        </div>
      </div>
      <label class="check-row span-2"><input id="prog-enabled" type="checkbox" ${current.enabled !== false ? 'checked' : ''} /> 启用该节目（显示在大屏节目单）</label>
    </div>
    <p class="hint" style="margin-top:10px;">节目 ID：<span class="mono">${Admin.esc(current.id)}</span></p>`;

    Admin.openModal({
      title: isEdit ? '编辑节目' : '新增节目',
      wide: true,
      bodyHtml: body,
      footerHtml: '<button class="btn" type="button" data-modal-close>取消</button><button class="btn btn-primary" type="button" id="prog-modal-save">保存到节目单</button>',
      onMount(wrap, close) {
        const q = (sel) => wrap.querySelector(sel);
        const titleEl = q('#prog-title');
        const authorEl = q('#prog-author');
        const categoryEl = q('#prog-category');
        const durationEl = q('#prog-duration');
        const descEl = q('#prog-desc');
        const typeEl = q('#prog-media-type');
        const mediaField = q('#prog-media-field');
        const mediaPathEl = q('#prog-media-path');
        const coverPathEl = q('#prog-cover-path');
        const enabledEl = q('#prog-enabled');
        const importMediaBtn = q('#prog-import-media');
        const importCoverBtn = q('#prog-import-cover');

        const syncMediaVisibility = () => {
          const t = typeEl.value;
          const needs = t === 'video' || t === 'audio';
          mediaField.classList.toggle('hidden', !needs);
          importMediaBtn.textContent = t === 'audio' ? '导入本地音频' : '导入本地视频';
        };
        typeEl.addEventListener('change', syncMediaVisibility);
        syncMediaVisibility();
        setTimeout(() => titleEl?.focus?.(), 30);

        async function importMedia(kind, targetInput) {
          try {
            const sourcePath = await Admin.invoke('pick_media_file', { kind });
            if (!sourcePath) return;
            const imported = await Admin.invoke('import_media', {
              sourcePath,
              kind,
              stem: current.id || titleEl.value.trim() || 'media',
            });
            targetInput.value = imported.media_path;
            Admin.showToast('success', `已导入：${imported.media_path}（${Admin.formatBytes(imported.size_bytes)}）`);
          } catch (err) {
            Admin.handleError('导入媒体失败', err);
          }
        }
        importMediaBtn.addEventListener('click', () => {
          const t = typeEl.value === 'audio' ? 'audio' : 'video';
          importMedia(t, mediaPathEl);
        });
        importCoverBtn.addEventListener('click', () => importMedia('cover', coverPathEl));

        q('#prog-modal-save').addEventListener('click', () => {
          const updated = {
            id: current.id,
            order: current.order,
            title: titleEl.value.trim(),
            author: authorEl.value.trim(),
            category: categoryEl.value.trim(),
            duration: durationEl.value.trim(),
            description: descEl.value.trim(),
            media_type: typeEl.value,
            media_path: mediaPathEl.value.trim(),
            cover_path: coverPathEl.value.trim(),
            enabled: !!enabledEl.checked,
          };
          const candidate = draft.slice();
          if (isEdit) candidate[index] = updated;
          else candidate.push(updated);
          const errors = Admin.validateProgramsLocal(candidate);
          if (errors.length) {
            Admin.rejectLocalErrors(errors, '节目信息有误');
            return;
          }
          Admin.state.drafts.programs = candidate;
          Admin.markDirty('programs');
          close();
          Admin.renderCurrentPage();
          Admin.showToast('success', isEdit ? '节目已更新，记得点击“保存生效”' : '节目已添加，记得点击“保存生效”');
        });
        wrap.querySelector('.modal-foot [data-modal-close]')?.addEventListener('click', close);
      },
    });
  }

  function previewProgram(program) {
    const type = program.media_type === 'video' || program.media_type === 'audio' ? program.media_type : 'none';
    const url = Admin.resolveMediaUrl(program.media_path);
    let mediaHtml = '';
    if (type === 'video') {
      mediaHtml = `<div class="preview-media-wrap"><video controls autoplay playsinline src="${Admin.esc(url)}"></video></div>`;
    } else if (type === 'audio') {
      mediaHtml = `<div class="preview-media-wrap"><audio controls autoplay src="${Admin.esc(url)}"></audio></div>`;
    } else {
      mediaHtml = `<div class="preview-announce">
        <div class="badge badge-type-none">纯报幕</div>
        <h3>${Admin.esc(program.title || '未命名节目')}</h3>
        <p>${Admin.esc(program.author || '全体同学')}</p>
        <p>${Admin.esc(program.description || '掌声有请！')}</p>
      </div>`;
    }
    Admin.openModal({
      title: `试播 · ${program.title || '未命名节目'}`,
      wide: true,
      bodyHtml: `${mediaHtml}
        <p class="hint" style="margin-top:10px;">媒体路径：<span class="mono">${Admin.esc(program.media_path || '（无）')}</span></p>`,
      onClose() {
        const el = document.querySelector('#modal-root video, #modal-root audio');
        if (el) {
          try { el.pause(); el.removeAttribute('src'); el.load?.(); } catch (_err) {}
        }
      },
    });
  }

  Admin.pages.programs = {
    render(root) {
      const draft = Admin.ensureDraftPrograms();
      draft.sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
      normalizeOrder(draft);
      const enabledCount = draft.filter((p) => p.enabled !== false).length;
      const items = draft.map((p, idx) => {
        const type = p.media_type === 'video' || p.media_type === 'audio' ? p.media_type : 'none';
        const cover = String(p.cover_path || '').trim();
        const thumbImg = cover ? `<img src="${Admin.esc(Admin.resolveMediaUrl(cover))}" alt="" />` : '';
        const paths = [];
        if (type === 'video' || type === 'audio') paths.push(`媒体：${p.media_path || '（未设置）'}`);
        if (cover) paths.push(`封面：${cover}`);
        return `<div class="prog-item ${p.enabled === false ? 'is-disabled' : ''}" data-prog-index="${idx}">
          <div class="prog-thumb">
            ${thumbImg}
            <span class="prog-num">${String(idx + 1).padStart(2, '0')}</span>
            <span>${Admin.esc((String(p.title || '节').trim()[0]) || '节')}</span>
          </div>
          <div class="prog-info">
            <div class="prog-title-row">
              <h3 class="prog-title">${Admin.esc(p.title || '未命名节目')}</h3>
              <span class="badge badge-type-${type}">${TYPE_LABELS[type]}</span>
              ${p.category ? `<span class="badge badge-soft">${Admin.esc(p.category)}</span>` : ''}
              ${p.duration ? `<span class="badge badge-soft tabular">${Admin.esc(p.duration)}</span>` : ''}
            </div>
            <div class="prog-meta">${Admin.esc(p.author || '表演者待定')}${p.enabled === false ? ' · 已停用' : ''}</div>
            ${p.description ? `<p class="prog-desc">${Admin.esc(p.description)}</p>` : ''}
            <div class="prog-paths">${Admin.esc(paths.join(' ｜ ')) || '纯报幕节目'}</div>
            <label class="check-row" style="margin-top:2px;"><input type="checkbox" data-prog-toggle="${idx}" ${p.enabled !== false ? 'checked' : ''} /> 启用</label>
          </div>
          <div class="prog-actions">
            <button class="btn btn-sm" type="button" data-prog-action="preview" data-index="${idx}">试播</button>
            <button class="btn btn-sm" type="button" data-prog-action="edit" data-index="${idx}">编辑</button>
            <div class="form-row" style="gap:4px;flex-wrap:nowrap;">
              <button class="btn btn-xs" type="button" data-prog-action="up" data-index="${idx}" ${idx === 0 ? 'disabled' : ''}>↑</button>
              <button class="btn btn-xs" type="button" data-prog-action="down" data-index="${idx}" ${idx === draft.length - 1 ? 'disabled' : ''}>↓</button>
            </div>
            <button class="btn btn-sm btn-danger" type="button" data-prog-action="delete" data-index="${idx}">删除</button>
          </div>
        </div>`;
      }).join('');

      root.innerHTML = `
        ${Admin.pageHead('节目单', `管理大屏默认首页的节目展演。共 ${draft.length} 个节目，已启用 ${enabledCount} 个。`, `
          <button id="prog-add" class="btn btn-primary" type="button">＋ 新增节目</button>
          <button id="prog-save" class="btn btn-primary" type="button">保存生效</button>
        `)}
        ${draft.length
          ? `<div class="prog-list">${items}</div>`
          : `<div class="card empty-state">
              <h3>还没有节目</h3>
              <p>点击“新增节目”，导入视频、音频或纯报幕，保存后大屏首页就会显示华丽节目单。</p>
              <button id="prog-add-empty" class="btn btn-primary" type="button">＋ 新增节目</button>
            </div>`}
        <p class="hint" style="margin-top:12px;">媒体路径必须是相对部署根目录的 <span class="mono">media/...</span> 路径；保存前会校验路径安全，导出 U 盘包时会自动预检缺失媒体。</p>
      `;

      root.querySelectorAll('.prog-thumb img').forEach((img) => {
        img.addEventListener('error', () => img.remove());
      });
      const bindAdd = () => openProgramModal(-1);
      root.querySelector('#prog-add')?.addEventListener('click', bindAdd);
      root.querySelector('#prog-add-empty')?.addEventListener('click', bindAdd);

      root.querySelector('#prog-save')?.addEventListener('click', async (e) => {
        const list = normalizeOrder(Admin.ensureDraftPrograms().map((p) => Admin.cloneData(p)));
        const errors = Admin.validateProgramsLocal(list);
        if (errors.length) { Admin.rejectLocalErrors(errors); return; }
        e.currentTarget.disabled = true;
        try {
          const payload = await Admin.invoke('save_programs', { programs: list });
          Admin.applyPayload(payload, { resetSections: ['programs'] });
          await Admin.refreshValidation(true);
          await Admin.refreshSignature(true);
          Admin.renderAll();
          Admin.showToast('success', '节目单已保存，大屏将自动刷新');
        } catch (err) {
          e.currentTarget.disabled = false;
          Admin.handleError('保存节目单失败', err);
        }
      });

      root.querySelectorAll('[data-prog-toggle]').forEach((cb) => {
        cb.addEventListener('change', () => {
          const idx = Number(cb.dataset.progToggle);
          const p = Admin.state.drafts.programs[idx];
          if (!p) return;
          p.enabled = !!cb.checked;
          Admin.markDirty('programs');
          cb.closest('.prog-item')?.classList.toggle('is-disabled', !cb.checked);
        });
      });

      root.querySelectorAll('[data-prog-action]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const action = btn.dataset.progAction;
          const idx = Number(btn.dataset.index);
          const draftNow = Admin.ensureDraftPrograms();
          const target = draftNow[idx];
          if (!target) return;
          if (action === 'preview') {
            previewProgram(target);
            return;
          }
          if (action === 'edit') {
            openProgramModal(idx);
            return;
          }
          if (action === 'delete') {
            Admin.confirmModal({
              title: '删除节目',
              message: `确定删除节目《${target.title || target.id}》吗？删除后仍需点击“保存生效”才会写入磁盘。`,
              confirmLabel: '删除',
              danger: true,
              onConfirm: async () => {
                Admin.state.drafts.programs.splice(idx, 1);
                normalizeOrder(Admin.state.drafts.programs);
                Admin.markDirty('programs');
                Admin.renderCurrentPage();
              },
            });
            return;
          }
          if (action === 'up' && idx > 0) {
            const tmp = draftNow[idx - 1];
            draftNow[idx - 1] = draftNow[idx];
            draftNow[idx] = tmp;
            normalizeOrder(draftNow);
            Admin.markDirty('programs');
            Admin.renderCurrentPage();
            return;
          }
          if (action === 'down' && idx < draftNow.length - 1) {
            const tmp = draftNow[idx + 1];
            draftNow[idx + 1] = draftNow[idx];
            draftNow[idx] = tmp;
            normalizeOrder(draftNow);
            Admin.markDirty('programs');
            Admin.renderCurrentPage();
          }
        });
      });
    },
  };
})();
