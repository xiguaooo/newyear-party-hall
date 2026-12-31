'use strict';

/* admin-programs.js — PPT 式放映项目管理与可视化排版工作室 */
(function () {
  const Admin = window.Admin;
  if (!Admin) return;

  const TYPE_LABELS = { video: '视频', audio: '音频', none: '纯报幕' };
  const studio = {
    root: null,
    projectId: null,
    slideIdx: 0,
    elId: null,
    undoStack: [],
    filter: 'all',
    aiBusy: false,
  };

  function DR() { return window.DeckRenderer; }

  function nextProgramId(list) {
    let max = 0;
    list.forEach((p) => {
      const m = /^prog_(\d+)$/.exec(String(p.id || ''));
      if (m) max = Math.max(max, Number(m[1]));
    });
    return `prog_${String(max + 1).padStart(3, '0')}`;
  }

  function normalizeOrder(list) {
    list.forEach((p, idx) => { p.order = idx + 1; });
  }

  function stampProject(p) {
    p.updated_at = new Date().toISOString();
  }

  function newDeckProject(list, title) {
    const DR = window.DeckRenderer;
    const theme = 'cinnabar';
    const cover = DR.defaultSlide('cover', theme, theme);
    cover.title = title || '未命名放映片';
    cover.elements.forEach((e) => { if (e.text === '新岁序章') e.text = cover.title; });
    const body = DR.defaultSlide('title-body', theme, theme);
    const end = DR.defaultSlide('closing', theme, theme);
    const slides = [cover, body, end].map((s, i) => {
      s.id = DR.uid('sl');
      s.elements.forEach((el, j) => { el.id = `el_${i}_${j}_${Math.random().toString(36).slice(2, 6)}`; });
      return s;
    });
    return {
      id: nextProgramId(list),
      order: list.length + 1,
      title: title || '未命名放映片',
      author: '导演组 · 全班共创',
      category: '放映片',
      duration: `${slides.length} 页`,
      description: '双击画布文字可直接改字，选中素材后可在右侧调样式。',
      media_type: 'none',
      media_path: '',
      cover_path: '',
      enabled: true,
      project_kind: 'deck',
      theme,
      loop_play: false,
      updated_at: new Date().toISOString(),
      slides,
    };
  }

  function currentProject() {
    const list = Admin.ensureDraftPrograms();
    return list.find((p) => p.id === studio.projectId) || null;
  }

  function currentSlides(p) {
    if (!p) return [];
    if (!Array.isArray(p.slides)) p.slides = [];
    return p.slides;
  }

  function currentSlide(p) {
    const slides = currentSlides(p);
    if (!slides.length) return null;
    if (studio.slideIdx < 0) studio.slideIdx = 0;
    if (studio.slideIdx >= slides.length) studio.slideIdx = slides.length - 1;
    return slides[studio.slideIdx];
  }

  function selectedElement(p) {
    const s = currentSlide(p);
    if (!s || !Array.isArray(s.elements) || !studio.elId) return null;
    return s.elements.find((e) => e.id === studio.elId) || null;
  }

  function snapshotUndo() {
    const p = currentProject();
    if (!p) return;
    studio.undoStack.push(JSON.stringify(p.slides || []));
    if (studio.undoStack.length > 40) studio.undoStack.shift();
  }

  function undo() {
    const p = currentProject();
    if (!p || !studio.undoStack.length) return;
    try {
      p.slides = JSON.parse(studio.undoStack.pop());
      if (studio.slideIdx >= p.slides.length) studio.slideIdx = Math.max(0, p.slides.length - 1);
      studio.elId = null;
      Admin.markDirty('programs');
      renderStudioBody();
      Admin.showToast('info', '已撤销上一步操作');
    } catch (_e) {}
  }

  function touchProject(mark = true) {
    const p = currentProject();
    if (p) {
      stampProject(p);
      p.duration = `${currentSlides(p).length} 页`;
    }
    if (mark) Admin.markDirty('programs');
  }

  async function saveProgramsNow(btn) {
    const list = Admin.ensureDraftPrograms();
    normalizeOrder(list);
    const errors = Admin.validateProgramsLocal(list);
    if (errors.length) { Admin.rejectLocalErrors(errors, '节目与放映片还有需要调整的地方'); return; }
    const oldText = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = '正在保存…'; }
    try {
      const payload = await Admin.invoke('save_programs', { programs: Admin.cloneData(list) });
      Admin.applyPayload(payload, { resetSections: ['programs'] });
      await Admin.refreshValidation(true);
      await Admin.refreshSignature(true);
      Admin.renderAll();
      Admin.showToast('success', '已保存并热同步到大屏（大屏无需重启）');
    } catch (err) {
      Admin.handleError('保存失败', err);
    } finally {
      if (btn && document.body.contains(btn)) { btn.disabled = false; btn.textContent = oldText || '保存生效'; }
    }
  }

  async function ensureMediaBase() {
    try { await Admin.getMediaBaseUrl(); } catch (_e) {}
  }

  async function importAsset(kind, stem, onPath) {
    try {
      if (!Admin.bridge.isTauri()) {
        // 浏览器预览模式：使用本地文件 Data URL（仅图片可写入配置，视频音频仅供临时预览）
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = kind === 'image' ? 'image/*' : kind === 'video' ? 'video/*' : 'audio/*';
        input.onchange = () => {
          const file = input.files && input.files[0];
          if (!file) return;
          if (kind === 'image') {
            const reader = new FileReader();
            reader.onload = () => {
              onPath(String(reader.result || ''));
              Admin.showToast('success', '浏览器预览图片已载入（保存到配置内嵌预览）');
            };
            reader.readAsDataURL(file);
          } else {
            onPath(URL.createObjectURL(file));
            Admin.showToast('info', '浏览器预览模式临时预览此媒体；导出正式放映请在桌面配置端导入');
          }
        };
        input.click();
        return;
      }
      const sourcePath = await Admin.invoke('pick_media_file', { kind });
      if (!sourcePath) return;
      const imported = await Admin.invoke('import_media', {
        sourcePath,
        kind,
        stem: stem || 'slide_asset',
      });
      onPath(imported.media_path);
      Admin.showToast('success', `已导入素材：${imported.media_path}（${Admin.formatBytes(imported.size_bytes)}）`);
    } catch (err) {
      Admin.handleError('导入素材失败', err);
    }
  }

  function escapeHtml(s) { return Admin.esc(s); }

  /* ---------------- 页面渲染入口 ---------------- */
  Admin.pages.programs = {
    render(root) {
      studio.root = root;
      const list = Admin.ensureDraftPrograms();
      list.forEach((p) => {
        if (!Array.isArray(p.slides)) p.slides = [];
        if (!p.theme) p.theme = 'cinnabar';
        if (!p.project_kind) p.project_kind = p.slides.length ? 'deck' : 'media';
      });
      if (!list.some((p) => p.id === studio.projectId)) {
        studio.projectId = list[0] ? list[0].id : null;
        studio.slideIdx = 0;
        studio.elId = null;
        studio.undoStack = [];
      }
      ensureMediaBase();
      root.innerHTML = `
        <div class="studio-page">
          ${Admin.pageHead('放映片与节目管理', '像 PPT 一样管理多个独立放映项目：左侧编排页面、中间拖拽排版与导入素材、右侧调样式，一键全屏放映。', `
            <button class="btn" id="ps-tpl-lib" type="button">内置模板库</button>
            <button class="btn" id="ps-ai-gen" type="button">AI 生成草稿</button>
            <button class="btn btn-primary" id="ps-save-top" type="button">保存生效</button>
          `)}
          <div class="studio-proj-bar" id="ps-proj-bar"></div>
          <div class="studio-shell" id="ps-studio-shell"></div>
        </div>
      `;
      root.querySelector('#ps-tpl-lib')?.addEventListener('click', openTemplateLibrary);
      root.querySelector('#ps-ai-gen')?.addEventListener('click', openAiDraftModal);
      root.querySelector('#ps-save-top')?.addEventListener('click', (e) => saveProgramsNow(e.currentTarget));
      renderProjectBar();
      renderStudioBody();
      ensureKeyHandler();
    },
  };

  function renderProjectBar() {
    const bar = document.getElementById('ps-proj-bar');
    if (!bar) return;
    const list = Admin.ensureDraftPrograms();
    const cur = currentProject();
    const curIdx = list.findIndex((p) => cur && p.id === cur.id);
    bar.innerHTML = `
      <div class="studio-proj-chips">
        ${list.map((p, i) => {
          const active = cur && p.id === cur.id;
          const badge = p.slides && p.slides.length ? `${p.slides.length}页` : (TYPE_LABELS[p.media_type] || '媒体');
          return `<button class="studio-proj-chip ${active ? 'active' : ''}" data-proj-id="${escapeHtml(p.id)}" type="button" title="${escapeHtml(p.title)}">
            <span class="sp-name">${escapeHtml(p.title || p.id)}</span>
            <span class="sp-badge">${escapeHtml(badge)}</span>
          </button>`;
        }).join('')}
        ${!list.length ? '<span class="hint">还没有放映项目，点击下方「＋ 新建放映片」开始创作</span>' : ''}
      </div>
      <div class="studio-proj-actions">
        <button class="btn btn-sm btn-primary" id="ps-new-deck" type="button">＋ 新建放映片</button>
        <button class="btn btn-sm" id="ps-new-media" type="button">＋ 传统视频/音频</button>
        <button class="btn btn-sm" id="ps-dup-proj" type="button" ${cur ? '' : 'disabled'}>复制项目</button>
        <button class="btn btn-sm" id="ps-move-proj-left" type="button" ${curIdx > 0 ? '' : 'disabled'} title="提前放映顺序">前移</button>
        <button class="btn btn-sm" id="ps-move-proj-right" type="button" ${curIdx >= 0 && curIdx < list.length - 1 ? '' : 'disabled'} title="推后放映顺序">后移</button>
        <button class="btn btn-sm btn-danger" id="ps-del-proj" type="button" ${cur ? '' : 'disabled'}>删除</button>
      </div>
    `;
    bar.querySelectorAll('[data-proj-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (studio.projectId === btn.dataset.projId) return;
        studio.projectId = btn.dataset.projId;
        studio.slideIdx = 0;
        studio.elId = null;
        studio.undoStack = [];
        renderProjectBar();
        renderStudioBody();
      });
    });
    bar.querySelector('#ps-new-deck')?.addEventListener('click', () => {
      const p = newDeckProject(list, `放映片 ${list.length + 1}`);
      list.push(p);
      studio.projectId = p.id;
      studio.slideIdx = 0;
      studio.elId = null;
      studio.undoStack = [];
      Admin.markDirty('programs');
      renderProjectBar();
      renderStudioBody();
      setTimeout(() => renameProjectModal(p), 50);
    });
    bar.querySelector('#ps-new-media')?.addEventListener('click', () => {
      const id = nextProgramId(list);
      const p = {
        id, order: list.length + 1, title: '新视频节目', author: '', category: '视频',
        duration: '', description: '', media_type: 'video', media_path: '', cover_path: '',
        enabled: true, project_kind: 'media', theme: 'cinnabar', loop_play: false, updated_at: '', slides: [],
      };
      list.push(p);
      studio.projectId = p.id;
      studio.slideIdx = 0;
      studio.elId = null;
      Admin.markDirty('programs');
      renderProjectBar();
      renderStudioBody();
    });
    bar.querySelector('#ps-dup-proj')?.addEventListener('click', () => {
      if (!cur) return;
      const copy = Admin.cloneData(cur);
      copy.id = nextProgramId(list);
      copy.title = `${copy.title || '未命名'}（副本）`;
      copy.slides = (copy.slides || []).map((s, i) => Object.assign({}, s, { id: DR().uid('sl'), elements: (s.elements || []).map((e, j) => Object.assign({}, e, { id: `el_${i}_${j}_${Math.random().toString(36).slice(2, 6)}` })) }));
      list.splice(curIdx + 1, 0, copy);
      normalizeOrder(list);
      studio.projectId = copy.id;
      Admin.markDirty('programs');
      renderProjectBar();
      renderStudioBody();
    });
    const moveProj = (delta) => {
      const ni = curIdx + delta;
      if (ni < 0 || ni >= list.length) return;
      const tmp = list[curIdx]; list[curIdx] = list[ni]; list[ni] = tmp;
      normalizeOrder(list);
      Admin.markDirty('programs');
      renderProjectBar();
      renderProjectBar();
    };
    bar.querySelector('#ps-move-proj-left')?.addEventListener('click', () => moveProj(-1));
    bar.querySelector('#ps-move-proj-right')?.addEventListener('click', () => moveProj(1));
    bar.querySelector('#ps-del-proj')?.addEventListener('click', () => {
      if (!cur) return;
      Admin.confirmModal({
        title: '删除放映项目',
        message: `确定删除项目《${cur.title || cur.id}》吗？（点击保存生效后写入磁盘）`,
        confirmLabel: '删除', danger: true,
        onConfirm: async () => {
          const idx = list.findIndex((p) => p.id === cur.id);
          list.splice(idx, 1);
          normalizeOrder(list);
          studio.projectId = list[Math.min(idx, list.length - 1)] ? list[Math.min(idx, list.length - 1)].id : null;
          studio.slideIdx = 0;
          studio.elId = null;
          Admin.markDirty('programs');
          renderProjectBar();
          renderStudioBody();
        },
      });
    });
  }

  function renderStudioBody() {
    const shell = document.getElementById('ps-studio-shell');
    if (!shell) return;
    const p = currentProject();
    if (!p) {
      shell.innerHTML = `<div class="studio-empty card"><h3>欢迎使用放映片工作室</h3><p class="hint">可新建多个独立的 PPT 放映项目；或从「内置模板库」一键导入戏曲剧目导赏、开场流程、年度相册等 10 套成品放映片。</p><div style="display:flex;gap:10px;justify-content:center;margin-top:16px;"><button class="btn btn-primary" id="ps-empty-new" type="button">＋ 新建放映片</button><button class="btn" id="ps-empty-tpl" type="button">浏览内置模板</button></div></div>`;
      shell.querySelector('#ps-empty-new')?.addEventListener('click', () => {
        const list = Admin.ensureDraftPrograms();
        const np = newDeckProject(list, '我的新年放映片');
        list.push(np);
        studio.projectId = np.id;
        Admin.markDirty('programs');
        renderProjectBar();
        renderStudioBody();
      });
      shell.querySelector('#ps-empty-tpl')?.addEventListener('click', openTemplateLibrary);
      return;
    }
    const isDeck = Array.isArray(p.slides) && p.slides.length > 0;
    if (!isDeck) {
      renderLegacyPanel(shell, p);
      return;
    }
    renderDeckStudio(shell, p);
  }

  /* ---------------- 传统媒体节目面板 ---------------- */
  function renderLegacyPanel(shell, p) {
    shell.innerHTML = `<div class="card legacy-prog-panel">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
        <h3 class="card-title" style="margin:0;">传统${TYPE_LABELS[p.media_type] || '媒体'}节目：《${escapeHtml(p.title)}》</h3>
        <button class="btn btn-primary" id="lp-to-deck" type="button">✨ 转换为 PPT 幻灯片放映片</button>
      </div>
      <p class="hint">媒体节目将使用大屏的经典播放器放映。若想加入多页文字、图片排版与报幕词，可一键转换为幻灯片放映片（原文件仍作为第 2 页素材）。</p>
      <div class="form-grid" style="margin-top:14px;">
        <label class="field span-2"><span>节目名称 *</span><input id="lp-title" class="input" maxlength="60" value="${escapeHtml(p.title)}" /></label>
        <label class="field"><span>表演者</span><input id="lp-author" class="input" maxlength="60" value="${escapeHtml(p.author || '')}" /></label>
        <label class="field"><span>分类</span><input id="lp-cat" class="input" maxlength="24" value="${escapeHtml(p.category || '')}" /></label>
        <label class="field"><span>媒体类型</span><select id="lp-type" class="select">
          <option value="video" ${p.media_type === 'video' ? 'selected' : ''}>视频节目</option>
          <option value="audio" ${p.media_type === 'audio' ? 'selected' : ''}>音频节目（黑胶）</option>
          <option value="none" ${p.media_type === 'none' ? 'selected' : ''}>纯报幕（无媒体）</option>
        </select></label>
        <label class="field"><span>时长</span><input id="lp-dur" class="input" maxlength="12" value="${escapeHtml(p.duration || '')}" placeholder="03:45" /></label>
        <label class="field span-2"><span>媒体文件路径（media/...）</span>
          <div class="form-row">
            <input id="lp-media" class="input mono" value="${escapeHtml(p.media_path || '')}" />
            <button class="btn" id="lp-import-media" type="button">导入媒体</button>
          </div>
        </label>
        <label class="field span-2"><span>封面图路径（media/...，可留空）</span>
          <div class="form-row">
            <input id="lp-cover" class="input mono" value="${escapeHtml(p.cover_path || '')}" />
            <button class="btn" id="lp-import-cover" type="button">导入封面</button>
          </div>
        </label>
        <label class="field span-2"><span>简介说明</span><textarea id="lp-desc" class="textarea" rows="3">${escapeHtml(p.description || '')}</textarea></label>
      </div>
    </div>`;
    const bind = (id, fn) => shell.querySelector('#' + id)?.addEventListener('input', (e) => { fn(e.target.value); touchProject(); renderProjectBar(); });
    bind('lp-title', (v) => { p.title = v; });
    bind('lp-author', (v) => { p.author = v; });
    bind('lp-cat', (v) => { p.category = v; });
    bind('lp-dur', (v) => { p.duration = v; });
    bind('lp-media', (v) => { p.media_path = v.trim(); });
    bind('lp-cover', (v) => { p.cover_path = v.trim(); });
    bind('lp-desc', (v) => { p.description = v; });
    shell.querySelector('#lp-type')?.addEventListener('change', (e) => { p.media_type = e.target.value; touchProject(); renderProjectBar(); renderStudioBody(); });
    shell.querySelector('#lp-import-media')?.addEventListener('click', () => {
      importAsset(p.media_type === 'audio' ? 'audio' : 'video', p.id, (rel) => { p.media_path = rel; touchProject(); renderStudioBody(); });
    });
    shell.querySelector('#lp-import-cover')?.addEventListener('click', () => {
      importAsset('image', `${p.id}_cover`, (rel) => { p.cover_path = rel; touchProject(); renderStudioBody(); });
    });
    shell.querySelector('#lp-to-deck')?.addEventListener('click', () => {
      const DR = window.DeckRenderer;
      const theme = p.theme || 'cinnabar';
      const c = DR.defaultSlide('cover', theme, theme);
      c.title = p.title;
      c.elements.forEach((e) => { if (e.text === '新岁序章') e.text = p.title; if (e.text && e.text.startsWith('演出单位')) e.text = p.author || p.description || ''; });
      const mid = DR.defaultSlide(p.media_type === 'audio' ? 'title-body' : 'full-media', theme, theme);
      if (p.media_type === 'video') {
        mid.elements = [
          DR.makeEl('video', { x: 6, y: 8, w: 88, h: 80, src: p.media_path || '', fit: 'contain', bg_color: '#000' }),
          DR.makeEl('text', { x: 6, y: 90, w: 88, h: 7, text: p.title, font_size: 24, color: '#ffe8a3', align: 'center', bold: true }),
        ];
      } else if (p.media_type === 'audio') {
        mid.elements = [
          DR.makeEl('text', { x: 8, y: 14, w: 84, h: 14, text: p.title, font_size: 48, color: '#ffe8a3', bold: true, align: 'center' }),
          DR.makeEl('audio', { x: 20, y: 45, w: 60, h: 20, src: p.media_path || '', text: p.title, font_size: 26, color: '#ffe8a3' }),
        ];
      } else {
        mid.layout = 'title-body';
        mid.elements = [DR.makeEl('text', { x: 8, y: 20, w: 84, h: 50, text: p.description || p.title, font_size: 40, color: '#fff3d6', align: 'center' })];
      }
      const end = DR.defaultSlide('closing', theme, theme);
      p.slides = [c, mid, end].map((s, i) => Object.assign({}, s, { id: DR.uid('sl'), elements: s.elements.map((el, j) => Object.assign({}, el, { id: `el_${i}_${j}` })) }));
      p.media_type = 'none';
      p.media_path = '';
      p.project_kind = 'deck';
      studio.slideIdx = 0;
      studio.elId = null;
      touchProject();
      renderProjectBar();
      renderStudioBody();
      Admin.showToast('success', '已转换为 3 页 PPT 放映片，可继续排版或添加页面');
    });
  }

  /* ---------------- 完整 PPT 工作室 ---------------- */
  function renderDeckStudio(shell, p) {
    const DR = window.DeckRenderer;
    const s = currentSlide(p);
    shell.innerHTML = `
      <aside class="studio-slides-pane">
        <div class="studio-pane-head">
          <span>幻灯片 (${p.slides.length})</span>
          <button class="btn btn-xs btn-primary" id="ss-add-slide" type="button">＋ 新建页</button>
        </div>
        <div class="studio-thumbs" id="ss-thumbs"></div>
        <div class="studio-slide-ops">
          <button class="btn btn-xs" id="ss-dup" type="button" title="复制当前页">复制页</button>
          <button class="btn btn-xs" id="ss-up" type="button" title="前移">上移</button>
          <button class="btn btn-xs" id="ss-down" type="button" title="后移">下移</button>
          <button class="btn btn-xs btn-danger" id="ss-del" type="button" title="删除当前页">删除</button>
        </div>
      </aside>
      <section class="studio-center">
        <div class="studio-toolbar">
          <div class="st-group">
            <button class="btn btn-xs" data-ins="text" type="button">＋ 文字</button>
            <button class="btn btn-xs" data-ins="badge" type="button">＋ 标签</button>
            <button class="btn btn-xs" data-ins="shape" type="button">＋ 色块</button>
            <button class="btn btn-xs" data-ins="image" type="button">🖼 图片</button>
            <button class="btn btn-xs" data-ins="video" type="button">🎬 视频</button>
            <button class="btn btn-xs" data-ins="audio" type="button">🎵 音频</button>
            <button class="btn btn-xs" id="st-opera" type="button">🎭 戏曲导赏</button>
          </div>
          <div class="st-group">
            <select id="st-layout" class="select input-xs" title="将当前页重排为指定版式">
              ${DR.LAYOUTS.map((l) => `<option value="${l}">版式：${DR.LAYOUT_LABELS[l]}</option>`).join('')}
            </select>
            <select id="st-theme" class="select input-xs" title="项目整体主题">
              ${DR.THEMES_LIST.map((t) => `<option value="${t}">主题：${DR.THEMES[t].label}</option>`).join('')}
            </select>
          </div>
          <div class="st-group">
            <button class="btn btn-xs" id="st-undo" type="button" title="撤销 (Ctrl+Z)">撤销</button>
            <button class="btn btn-xs" id="st-preview" type="button" title="全屏预览放映">▶ 全屏预览</button>
          </div>
        </div>
        <div class="studio-stage-area" id="st-stage-area">
          <div class="studio-canvas-frame" id="st-canvas-frame"></div>
          <div class="dk-handle" id="st-resize-handle" title="拖拽调整大小"></div>
        </div>
        <div class="studio-statusbar" id="st-statusbar"></div>
      </section>
      <aside class="studio-props-pane" id="ss-props"></aside>
    `;

    shell.querySelector('#ss-add-slide')?.addEventListener('click', () => openNewSlideModal());
    shell.querySelector('#ss-dup')?.addEventListener('click', duplicateCurrentSlide);
    shell.querySelector('#ss-up')?.addEventListener('click', () => moveSlide(-1));
    shell.querySelector('#ss-down')?.addEventListener('click', () => moveSlide(1));
    shell.querySelector('#ss-del')?.addEventListener('click', deleteCurrentSlide);
    shell.querySelector('#st-opera')?.addEventListener('click', openOperaInsertModal);

    shell.querySelectorAll('[data-ins]').forEach((btn) => {
      btn.addEventListener('click', () => insertElement(btn.dataset.ins));
    });
    const layoutSel = shell.querySelector('#st-layout');
    layoutSel.value = s.layout || 'title-body';
    layoutSel.addEventListener('change', () => applyLayout(layoutSel.value));

    const themeSel = shell.querySelector('#st-theme');
    themeSel.value = p.theme || 'cinnabar';
    themeSel.addEventListener('change', () => {
      snapshotUndo();
      p.theme = themeSel.value;
      // 同步更新未单独指定主题的页面背景
      p.slides.forEach((sl) => { if (themeSel.value) sl.theme = themeSel.value; });
      touchProject();
      refreshCanvasAndProps(false);
      renderThumbs();
    });

    shell.querySelector('#st-undo')?.addEventListener('click', undo);
    shell.querySelector('#st-preview')?.addEventListener('click', () => openPreviewModal(p));

    renderThumbs();
    renderCanvas();
    renderProps();
  }

  function renderThumbs() {
    const box = document.getElementById('ss-thumbs');
    const p = currentProject();
    const DR = window.DeckRenderer;
    if (!box || !p || !DR) return;
    box.innerHTML = '';
    p.slides.forEach((sl, idx) => {
      const card = document.createElement('div');
      card.className = `st-thumb-card ${idx === studio.slideIdx ? 'active' : ''}`;
      card.innerHTML = `<div class="st-thumb-head"><span>${idx + 1}</span><span class="st-thumb-title">${escapeHtml(sl.title || '')}</span></div><div class="st-thumb-canvas"></div>`;
      const canvasHolder = card.querySelector('.st-thumb-canvas');
      canvasHolder.appendChild(DR.renderSlide(sl, p, { editable: false }));
      card.addEventListener('click', () => {
        studio.slideIdx = idx;
        studio.elId = null;
        document.querySelectorAll('.st-thumb-card').forEach((el, i) => el.classList.toggle('active', i === idx));
        renderCanvas();
        renderProps();
      });
      box.appendChild(card);
    });
  }

  function renderCanvas() {
    const frame = document.getElementById('st-canvas-frame');
    const p = currentProject();
    const DR = window.DeckRenderer;
    if (!frame || !p || !DR) return;
    const s = currentSlide(p);
    frame.innerHTML = '';
    if (!s) return;
    const node = DR.renderSlide(s, p, {
      editable: true,
      selectedId: studio.elId,
      onElementPointerDown: (e, item, box) => onCanvasElementDown(e, item, box),
      onElementDblClick: (e, item, box) => onCanvasElementDblClick(e, item, box),
    });
    node.addEventListener('pointerdown', (e) => {
      if (e.target === node || e.target.classList.contains('deck-slide-bg') || e.target.classList.contains('deck-slide-vignette')) {
        studio.elId = null;
        frame.querySelectorAll('.dk-editable.is-selected').forEach((el) => el.classList.remove('is-selected'));
        syncHandle();
        renderProps();
      }
    });
    frame.appendChild(node);
    syncHandle();
    const sb = document.getElementById('st-statusbar');
    if (sb) {
      const el = selectedElement(p);
      sb.textContent = el
        ? `已选中：${kindLabel(el.kind)} · 位置 ${Math.round(el.x)}%, ${Math.round(el.y)}% · 尺寸 ${Math.round(el.w)}%×${Math.round(el.h)}%（方向键微调，Shift+方向键大步移动，Delete 删除，Ctrl+D 复制）`
        : `第 ${studio.slideIdx + 1} / ${p.slides.length} 页 · ${DR.LAYOUT_LABELS[s.layout] || s.layout} · 提示：单击选中元素并拖拽，双击文字直接编辑`;
    }
  }

  function kindLabel(k) {
    return { text: '文本框', badge: '标签徽章', shape: '装饰色块', image: '图片', video: '视频', audio: '音频', quote: '金句引言' }[k] || k;
  }

  function syncHandle() {
    const handle = document.getElementById('st-resize-handle');
    const frame = document.getElementById('st-canvas-frame');
    if (!handle || !frame) return;
    const box = studio.elId ? frame.querySelector(`.dk-editable[data-el-id="${CSS.escape(studio.elId)}"]`) : null;
    if (!box) { handle.style.display = 'none'; return; }
    handle.style.display = 'block';
    handle.style.left = `${box.offsetLeft + box.offsetWidth - 7}px`;
    handle.style.top = `${box.offsetTop + box.offsetHeight - 7}px`;
    handle.onpointerdown = (e) => startResize(e, selectedElement(), box);
  }

  function onCanvasElementDown(e, item, box) {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const p = currentProject();
    if (!p || box.contentEditable === 'true') return;
    const changed = studio.elId !== item.id;
    studio.elId = item.id;
    const frame = document.getElementById('st-canvas-frame');
    frame?.querySelectorAll('.dk-editable').forEach((el) => el.classList.toggle('is-selected', el.dataset.elId === item.id));
    syncHandle();
    renderProps();
    renderStatusOnly();
    startDrag(e, item, box, frame);
  }

  function renderStatusOnly() {
    const p = currentProject();
    const sb = document.getElementById('st-statusbar');
    const el = selectedElement(p);
    if (!sb || !el) return;
    sb.textContent = `已选中：${kindLabel(el.kind)} · 位置 ${Number(el.x).toFixed(1)}%, ${Number(el.y).toFixed(1)}% · 尺寸 ${Number(el.w).toFixed(1)}%×${Number(el.h).toFixed(1)}%`;
  }

  function startDrag(e, item, box, frame) {
    const startX = e.clientX, startY = e.clientY;
    const ox = Number(item.x) || 0, oy = Number(item.y) || 0;
    const before = JSON.stringify(currentSlides(currentProject()));
    let moved = false;
    const onMove = (ev) => {
      const rect = frame.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const dx = ((ev.clientX - startX) / rect.width) * 100;
      const dy = ((ev.clientY - startY) / rect.height) * 100;
      if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 2) return;
      moved = true;
      const step = ev.shiftKey ? 2 : 0.5;
      const nx = Math.round((ox + dx) / step) * step;
      const ny = Math.round((oy + dy) / step) * step;
      item.x = Math.max(-30, Math.min(140, nx));
      item.y = Math.max(-30, Math.min(140, ny));
      box.style.left = `${item.x}%`;
      box.style.top = `${item.y}%`;
      syncHandle();
      renderStatusOnly();
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (moved) {
        studio.undoStack.push(before);
        if (studio.undoStack.length > 40) studio.undoStack.shift();
        touchProject();
        renderProps();
        renderThumbs();
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  function startResize(e, item, box) {
    if (!item) return;
    e.preventDefault();
    e.stopPropagation();
    const frame = document.getElementById('st-canvas-frame');
    const startX = e.clientX, startY = e.clientY;
    const ow = Number(item.w) || 20, oh = Number(item.h) || 10;
    const before = JSON.stringify(currentSlides(currentProject()));
    let moved = false;
    const onMove = (ev) => {
      const rect = frame.getBoundingClientRect();
      if (!rect.width) return;
      moved = true;
      const dw = ((ev.clientX - startX) / rect.width) * 100;
      const dh = ((ev.clientY - startY) / rect.height) * 100;
      item.w = Math.max(3, Math.min(150, Math.round((ow + dw) * 2) / 2));
      item.h = Math.max(2, Math.min(150, Math.round((oh + dh) * 2) / 2));
      box.style.width = `${item.w}%`;
      box.style.height = `${item.h}%`;
      syncHandle();
      renderStatusOnly();
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (moved) {
        studio.undoStack.push(before);
        touchProject();
        renderProps();
        renderThumbs();
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  function onCanvasElementDblClick(e, item, box) {
    if (!['text', 'badge', 'quote'].includes(item.kind)) return;
    e.preventDefault();
    e.stopPropagation();
    if (box.contentEditable === 'true') return;
    const old = item.text;
    box.contentEditable = 'true';
    box.style.cursor = 'text';
    box.focus();
    const range = document.createRange();
    range.selectNodeContents(box);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    const finish = (commit) => {
      box.contentEditable = 'false';
      box.style.cursor = '';
      box.removeEventListener('blur', onBlur);
      box.removeEventListener('keydown', onKey);
      const val = box.innerText || '';
      item.text = commit ? val : old;
      if (commit && val !== old) {
        snapshotUndo();
        touchProject();
      } else {
        box.textContent = old;
      }
      renderCanvas();
      renderProps();
      renderThumbs();
    };
    const onBlur = () => finish(true);
    const onKey = (ev) => {
      if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); finish(false); }
      else if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); finish(true); }
      ev.stopPropagation();
    };
    setTimeout(() => {
      box.addEventListener('blur', onBlur);
      box.addEventListener('keydown', onKey);
    }, 0);
  }

  function refreshCanvasAndProps(rerenderProps = true) {
    touchProject();
    renderCanvas();
    renderThumbs();
    if (rerenderProps) renderProps();
  }

  /* ---------------- 右侧属性面板 ---------------- */
  function renderProps() {
    const pane = document.getElementById('ss-props');
    const p = currentProject();
    if (!pane || !p) return;
    const s = currentSlide(p);
    const el = selectedElement(p);
    if (el) {
      pane.innerHTML = renderElPropsHtml(el);
      bindElProps(pane, p, el);
    } else if (s) {
      pane.innerHTML = renderSlidePropsHtml(s, p);
      bindSlideProps(pane, p, s);
    }
  }

  function renderElPropsHtml(el) {
    return `<div class="sp-sec">
      <div class="sp-sec-head"><b>${kindLabel(el.kind)}属性</b><button class="btn btn-xs btn-danger" id="pr-del-el" type="button">删除</button></div>
      ${el.kind !== 'image' && el.kind !== 'video' && el.kind !== 'shape' ? `<label class="sp-field"><span>文字内容</span><textarea id="pr-text" class="textarea" rows="3">${escapeHtml(el.text || '')}</textarea></label>` : ''}
      ${['image', 'video', 'audio'].includes(el.kind) ? `
        <div class="sp-field"><span>素材文件（media/... 或 https）</span>
          <input id="pr-src" class="input input-sm mono" value="${escapeHtml(el.src || '')}" placeholder="先导入素材或粘贴地址" />
        </div>
        <div class="sp-btn-row">
          <button class="btn btn-xs btn-primary" id="pr-import-src" type="button">${el.kind === 'image' ? '导入图片' : el.kind === 'video' ? '导入视频' : '导入音频'}</button>
          <button class="btn btn-xs" id="pr-clear-src" type="button">清空</button>
        </div>
      ` : ''}
      ${el.kind === 'image' || el.kind === 'video' ? `<label class="sp-field"><span>裁剪方式</span><select id="pr-fit" class="select input-xs"><option value="cover" ${el.fit !== 'contain' ? 'selected' : ''}>铺满裁切 (cover)</option><option value="contain" ${el.fit === 'contain' ? 'selected' : ''}>完整显示 (contain)</option></select></label>` : ''}
      ${el.kind !== 'image' && el.kind !== 'video' && el.kind !== 'audio' ? `
        <div class="sp-grid-2">
          <label class="sp-field"><span>字号</span><input id="pr-fs" type="number" class="input input-xs" min="8" max="300" value="${Math.round(el.font_size)}" /></label>
          <label class="sp-field"><span>行距</span><input id="pr-lh" type="number" class="input input-xs" min="0.9" max="3" step="0.05" value="${Number(el.line_height || 1.25).toFixed(2)}" /></label>
        </div>
        <label class="sp-field"><span>文字颜色</span><div class="sp-color-row"><input id="pr-color" type="color" value="${/^#[0-9a-f]{6}$/i.test(el.color) ? el.color : '#fff3d6'}" /><button class="btn btn-xs" data-color-preset="#fff3d6" type="button">米白</button><button class="btn btn-xs" data-color-preset="#ffe08a" type="button">鎏金</button><button class="btn btn-xs" data-color-preset="#3c1912" type="button">墨褐</button></div></label>
        <div class="sp-field"><span>对齐与字重</span><div class="sp-btn-row">
          ${[['left', '左'], ['center', '中'], ['right', '右']].map(([v, l]) => `<button class="btn btn-xs ${el.align === v ? 'btn-primary' : ''}" data-pr-align="${v}" type="button">${l}</button>`).join('')}
          <button class="btn btn-xs ${el.bold ? 'btn-primary' : ''}" id="pr-bold" type="button">加粗 B</button>
        </div></div>
      ` : ''}
      ${el.kind !== 'image' && el.kind !== 'video' && el.kind !== 'audio' ? `
        <label class="sp-field"><span>背景 / 填充色</span><div class="sp-color-row"><input id="pr-bg" type="color" value="${/^#[0-9a-f]{6}$/i.test(el.bg_color) ? el.bg_color : '#5c1216'}" /><button class="btn btn-xs" id="pr-bg-clear" type="button">透明</button><button class="btn btn-xs" data-bg-preset="#8d1b18" type="button">朱红</button><button class="btn btn-xs" data-bg-preset="#b4231b" type="button">正红</button></div></label>
        <label class="sp-field"><span>圆角 (${Math.round(el.radius || 0)})</span><input id="pr-radius" type="range" min="0" max="999" value="${Math.round(el.radius || 0)}" /></label>
      ` : ''}
      <div class="sp-grid-2">
        <label class="sp-field"><span>X (%)</span><input data-pos="x" type="number" step="0.5" class="input input-xs" value="${Number(el.x)}" /></label>
        <label class="sp-field"><span>Y (%)</span><input data-pos="y" type="number" step="0.5" class="input input-xs" value="${Number(el.y)}" /></label>
        <label class="sp-field"><span>宽 W (%)</span><input data-pos="w" type="number" step="0.5" min="1" class="input input-xs" value="${Number(el.w)}" /></label>
        <label class="sp-field"><span>高 H (%)</span><input data-pos="h" type="number" step="0.5" min="1" class="input input-xs" value="${Number(el.h)}" /></label>
      </div>
      <label class="sp-field"><span>不透明度 ${Math.round((el.opacity ?? 1) * 100)}%</span><input id="pr-opacity" type="range" min="5" max="100" value="${Math.round((el.opacity ?? 1) * 100)}" /></label>
      <div class="sp-btn-row">
        <button class="btn btn-xs" data-z="top" type="button">置顶</button>
        <button class="btn btn-xs" data-z="up" type="button">上移层</button>
        <button class="btn btn-xs" data-z="down" type="button">下移层</button>
        <button class="btn btn-xs" data-z="bottom" type="button">置底</button>
      </div>
      <div class="sp-btn-row" style="margin-top:6px;">
        <button class="btn btn-xs" id="pr-center-x" type="button">水平居中</button>
        <button class="btn btn-xs" id="pr-dup-el" type="button">复制元素</button>
      </div>
    </div>`;
  }

  function bindElProps(pane, p, el) {
    const upd = (fn, full = true) => { fn(); touchProject(); renderCanvas(); renderThumbs(); if (full) renderProps(); };
    pane.querySelector('#pr-del-el')?.addEventListener('click', deleteSelectedElement);
    pane.querySelector('#pr-text')?.addEventListener('input', (e) => upd(() => { el.text = e.target.value; }, false));
    pane.querySelector('#pr-src')?.addEventListener('change', (e) => upd(() => { el.src = e.target.value.trim(); }, false));
    pane.querySelector('#pr-import-src')?.addEventListener('click', () => {
      importAsset(el.kind, `${p.id}_${el.id}`, (rel) => { el.src = rel; refreshCanvasAndProps(true); });
    });
    pane.querySelector('#pr-clear-src')?.addEventListener('click', () => upd(() => { el.src = ''; }));
    pane.querySelector('#pr-fit')?.addEventListener('change', (e) => upd(() => { el.fit = e.target.value; }, false));
    pane.querySelector('#pr-fs')?.addEventListener('change', (e) => upd(() => { el.font_size = Math.max(8, Math.min(300, Number(e.target.value) || 32)); }, false));
    pane.querySelector('#pr-lh')?.addEventListener('change', (e) => upd(() => { el.line_height = Math.max(0.9, Math.min(3, Number(e.target.value) || 1.25)); }, false));
    pane.querySelector('#pr-color')?.addEventListener('input', (e) => upd(() => { el.color = e.target.value; }, false));
    pane.querySelectorAll('[data-color-preset]').forEach((b) => b.addEventListener('click', () => upd(() => { el.color = b.dataset.colorPreset; })));
    pane.querySelector('#pr-bg')?.addEventListener('input', (e) => upd(() => { el.bg_color = e.target.value; }, false));
    pane.querySelector('#pr-bg-clear')?.addEventListener('click', () => upd(() => { el.bg_color = 'transparent'; }));
    pane.querySelectorAll('[data-bg-preset]').forEach((b) => b.addEventListener('click', () => upd(() => { el.bg_color = b.dataset.bgPreset; })));
    pane.querySelector('#pr-radius')?.addEventListener('input', (e) => upd(() => { el.radius = Number(e.target.value); }, false));
    pane.querySelector('#pr-opacity')?.addEventListener('input', (e) => upd(() => { el.opacity = Number(e.target.value) / 100; }, false));
    pane.querySelectorAll('[data-pr-align]').forEach((b) => b.addEventListener('click', () => upd(() => { el.align = b.dataset.prAlign; })));
    pane.querySelector('#pr-bold')?.addEventListener('click', () => upd(() => { el.bold = !el.bold; }));
    pane.querySelectorAll('[data-pos]').forEach((inp) => inp.addEventListener('change', () => upd(() => {
      const k = inp.dataset.pos;
      const v = Number(inp.value);
      if (!Number.isFinite(v)) return;
      el[k] = k === 'w' || k === 'h' ? Math.max(1, Math.min(150, v)) : Math.max(-30, Math.min(140, v));
    })));
    pane.querySelectorAll('[data-z]').forEach((b) => b.addEventListener('click', () => {
      const s = currentSlide(p);
      const arr = s.elements;
      const idx = arr.findIndex((x) => x.id === el.id);
      if (idx < 0) return;
      arr.splice(idx, 1);
      const z = b.dataset.z;
      if (z === 'top') arr.push(el);
      else if (z === 'bottom') arr.unshift(el);
      else if (z === 'up') arr.splice(Math.min(arr.length, idx + 1), 0, el);
      else arr.splice(Math.max(0, idx - 1), 0, el);
      touchProject(); renderCanvas();
    }));
    pane.querySelector('#pr-center-x')?.addEventListener('click', () => upd(() => { el.x = Math.round((100 - el.w) / 2 * 10) / 10; }));
    pane.querySelector('#pr-dup-el')?.addEventListener('click', duplicateSelectedElement);
  }

  function renderSlidePropsHtml(s, p) {
    const DR = window.DeckRenderer;
    const dur = Number(s.duration_sec) || 0;
    return `<div class="sp-sec">
      <div class="sp-sec-head"><b>当前页与放映设置</b><span class="badge badge-soft">第 ${studio.slideIdx + 1} 页</span></div>
      <p class="sp-tip">点击画布中的文字或素材即可编辑它的样式；不选中元素时在此调整整页属性。</p>
      <label class="sp-field"><span>页标题（目录与导览显示）</span><input id="ps-title" class="input input-sm" value="${escapeHtml(s.title || '')}" /></label>
      <label class="sp-field"><span>副标题</span><input id="ps-subtitle" class="input input-sm" value="${escapeHtml(s.subtitle || '')}" /></label>
      <label class="sp-field"><span>页面主题</span><select id="ps-theme" class="select input-xs">
        ${DR.THEMES_LIST.map((t) => `<option value="${t}" ${s.theme === t ? 'selected' : ''}>${DR.THEMES[t].label}</option>`).join('')}
      </select></label>
      <label class="sp-field"><span>转场方式</span><select id="ps-trans" class="select input-xs">
        ${DR.TRANSITIONS.map((t) => `<option value="${t}" ${s.transition === t ? 'selected' : ''}>${DR.TRANSITION_LABELS[t]}</option>`).join('')}
      </select></label>
      <label class="sp-field"><span>自动换页秒数（0 = 手动翻页）</span><input id="ps-dur" type="number" class="input input-xs" min="0" max="3600" value="${dur}" /></label>
      <div class="sp-field"><span>背景图</span><div class="sp-btn-row">
        <button class="btn btn-xs" id="ps-import-bg" type="button">${s.bg_image ? '更换背景图' : '导入背景图'}</button>
        ${s.bg_image ? '<button class="btn btn-xs" id="ps-clear-bg" type="button">清除背景图</button>' : ''}
      </div></div>
      <label class="sp-field"><span>主持人报幕词（按 N 键在大屏提示）</span><textarea id="ps-notes" class="textarea" rows="4" placeholder="写这段串词，主持人在全屏放映时按 N 查看">${escapeHtml(s.notes || '')}</textarea></label>
    </div>
    <div class="sp-sec">
      <div class="sp-sec-head"><b>放映项目信息</b></div>
      <label class="sp-field"><span>项目标题</span><input id="pp-title" class="input input-sm" value="${escapeHtml(p.title || '')}" /></label>
      <label class="sp-field"><span>分类（用于大屏筛选标签）</span><input id="pp-cat" class="input input-sm" value="${escapeHtml(p.category || '')}" placeholder="如：戏曲剧目 / 开场暖场 / 相册回顾" /></label>
      <label class="sp-field"><span>作者 / 演出方</span><input id="pp-author" class="input input-sm" value="${escapeHtml(p.author || '')}" /></label>
      <label class="sp-field"><span>项目简介</span><textarea id="pp-desc" class="textarea" rows="2">${escapeHtml(p.description || '')}</textarea></label>
      <label class="check-row" style="margin-top:6px;"><input id="pp-loop" type="checkbox" ${p.loop_play ? 'checked' : ''} /> 循环放映本项目</label>
      <label class="check-row" style="margin-top:4px;"><input id="pp-enabled" type="checkbox" ${p.enabled !== false ? 'checked' : ''} /> 在大屏节目库中显示</label>
    </div>`;
  }

  function bindSlideProps(pane, p, s) {
    pane.querySelector('#ps-title')?.addEventListener('input', (e) => { s.title = e.target.value; touchProject(); renderThumbs(); });
    pane.querySelector('#ps-subtitle')?.addEventListener('input', (e) => { s.subtitle = e.target.value; });
    pane.querySelector('#ps-theme')?.addEventListener('change', (e) => { s.theme = e.target.value; touchProject(); renderCanvas(); renderThumbs(); });
    pane.querySelector('#ps-trans')?.addEventListener('change', (e) => { s.transition = e.target.value; touchProject(); });
    pane.querySelector('#ps-dur')?.addEventListener('change', (e) => { s.duration_sec = Math.max(0, Math.min(3600, Number(e.target.value) || 0)); touchProject(); });
    pane.querySelector('#ps-import-bg')?.addEventListener('click', () => importAsset('image', `${p.id}_bg`, (rel) => { s.bg_image = rel; touchProject(); renderCanvas(); renderProps(); }));
    pane.querySelector('#ps-clear-bg')?.addEventListener('click', () => { s.bg_image = ''; touchProject(); renderCanvas(); renderProps(); });
    pane.querySelector('#ps-notes')?.addEventListener('input', (e) => { s.notes = e.target.value; touchProject(); });
    pane.querySelector('#pp-title')?.addEventListener('input', (e) => { p.title = e.target.value; touchProject(); renderProjectBar(); });
    pane.querySelector('#pp-cat')?.addEventListener('input', (e) => { p.category = e.target.value; touchProject(); });
    pane.querySelector('#pp-author')?.addEventListener('input', (e) => { p.author = e.target.value; touchProject(); renderProjectBar(); });
    pane.querySelector('#pp-desc')?.addEventListener('input', (e) => { p.description = e.target.value; touchProject(); });
    pane.querySelector('#pp-loop')?.addEventListener('change', (e) => { p.loop_play = !!e.target.checked; touchProject(); });
    pane.querySelector('#pp-enabled')?.addEventListener('change', (e) => { p.enabled = !!e.target.checked; touchProject(); });
  }

  /* ---------------- 页面与元素操作 ---------------- */
  function insertElement(kind) {
    const p = currentProject();
    const s = currentSlide(p);
    if (!s) return;
    snapshotUndo();
    const DR = window.DeckRenderer;
    let el;
    if (kind === 'text') el = DR.makeEl('text', { text: '新文字（双击修改）', x: 12, y: 34, w: 50, h: 12, font_size: 36, color: '#ffe8a3', bold: true });
    else if (kind === 'badge') el = DR.makeEl('badge', { text: '2027 高光时刻', x: 10, y: 20, w: 22, h: 7, font_size: 20, color: '#fff3d6', bg_color: '#b4231b' });
    else if (kind === 'shape') el = DR.makeEl('shape', { x: 12, y: 30, w: 36, h: 24, bg_color: '#8d1b18', opacity: 0.65, radius: 20 });
    else el = DR.makeEl(kind, { x: 14, y: 24, w: 42, h: 52, text: kind === 'audio' ? '配乐 / 音效' : '', src: '' });
    el.id = DR.uid('el');
    s.elements.push(el);
    studio.elId = el.id;
    touchProject();
    renderCanvas();
    renderProps();
    renderThumbs();
    if (kind === 'image' || kind === 'video' || kind === 'audio') {
      importAsset(kind, `${p.id}_asset`, (rel) => { el.src = rel; refreshCanvasAndProps(true); });
    }
  }

  function deleteSelectedElement() {
    const s = currentSlide(currentProject());
    if (!s || !studio.elId) return;
    snapshotUndo();
    s.elements = s.elements.filter((e) => e.id !== studio.elId);
    studio.elId = null;
    touchProject();
    renderCanvas(); renderProps(); renderThumbs();
  }

  function duplicateSelectedElement() {
    const s = currentSlide(currentProject());
    const el = selectedElement(currentProject());
    if (!s || !el) return;
    snapshotUndo();
    const copy = Admin.cloneData(el);
    copy.id = DR().uid('el');
    copy.x += 2; copy.y += 2;
    s.elements.push(copy);
    studio.elId = copy.id;
    touchProject();
    renderCanvas(); renderProps(); renderThumbs();
  }

  function applyLayout(layout) {
    const p = currentProject();
    const s = currentSlide(p);
    if (!s || s.layout === layout) return;
    snapshotUndo();
    const fresh = DR().defaultSlide(layout, s.theme || p.theme, p.theme);
    s.layout = layout;
    s.elements = fresh.elements.map((el) => Object.assign({}, el, { id: DR().uid('el') }));
    studio.elId = null;
    touchProject();
    renderCanvas(); renderProps(); renderThumbs();
  }

  function openNewSlideModal() {
    const DR = window.DeckRenderer;
    const body = `<p class="hint" style="margin-top:0;">选择版式快速生成一页新幻灯片（也可稍后在画布上自由增删素材）：</p>
      <div class="newslide-grid">${DR.LAYOUTS.map((l) => `<button class="btn ns-item" data-ns-layout="${l}" type="button"><b>${DR.LAYOUT_LABELS[l]}</b><span>${l}</span></button>`).join('')}</div>`;
    Admin.openModal({
      title: '新建幻灯片页', bodyHtml: body, wide: true,
      onMount(wrap, close) {
        wrap.querySelectorAll('[data-ns-layout]').forEach((btn) => btn.addEventListener('click', () => {
          const p = currentProject();
          if (!p) return;
          snapshotUndo();
          const sl = DR.defaultSlide(btn.dataset.nsLayout, p.theme, p.theme);
          sl.id = DR.uid('sl');
          sl.elements.forEach((el, i) => { el.id = `el_${i}_${Math.random().toString(36).slice(2, 6)}`; });
          p.slides.splice(studio.slideIdx + 1, 0, sl);
          studio.slideIdx += 1;
          studio.elId = null;
          touchProject();
          close();
          renderStudioBody();
        }));
      },
    });
  }

  function duplicateCurrentSlide() {
    const p = currentProject();
    if (!p) return;
    snapshotUndo();
    const copy = Admin.cloneData(p.slides[studio.slideIdx]);
    copy.id = DR().uid('sl');
    copy.elements.forEach((el) => { el.id = DR().uid('el'); });
    p.slides.splice(studio.slideIdx + 1, 0, copy);
    studio.slideIdx += 1;
    touchProject();
    renderStudioBody();
  }

  function moveSlide(delta) {
    const p = currentProject();
    if (!p) return;
    const to = studio.slideIdx + delta;
    if (to < 0 || to >= p.slides.length) return;
    snapshotUndo();
    const arr = p.slides;
    const tmp = arr[studio.slideIdx]; arr[studio.slideIdx] = arr[to]; arr[to] = tmp;
    studio.slideIdx = to;
    touchProject();
    renderThumbs(); renderProps();
  }

  function deleteCurrentSlide() {
    const p = currentProject();
    if (!p || !p.slides.length) return;
    if (p.slides.length === 1) {
      Admin.showToast('error', '放映片至少需要保留 1 页（如需删除整个项目请点击上方「删除」）');
      return;
    }
    snapshotUndo();
    p.slides.splice(studio.slideIdx, 1);
    studio.slideIdx = Math.min(studio.slideIdx, p.slides.length - 1);
    studio.elId = null;
    touchProject();
    renderStudioBody();
  }

  function renameProjectModal(p) {
    Admin.openModal({
      title: '新建放映片 · 项目命名',
      bodyHtml: `<label class="field"><span>放映片名称</span><input id="np-name" class="input" maxlength="60" value="${escapeHtml(p.title)}" /></label>
        <label class="field" style="margin-top:10px;"><span>项目分类（大屏可按此筛选）</span><select id="np-cat" class="select">
          ${['开场盛典', '戏曲剧目', '晚会节目', '相册回顾', '流程报幕', '新年祝福', '游园导览'].map((c) => `<option value="${c}">${c}</option>`).join('')}
        </select></label>`,
      footerHtml: `<button class="btn btn-primary" id="np-ok" type="button">开始创作</button>`,
      onMount(wrap, close) {
        const input = wrap.querySelector('#np-name');
        input?.focus(); input?.select();
        const ok = () => {
          p.title = String(wrap.querySelector('#np-name')?.value || p.title).trim() || p.title;
          p.category = wrap.querySelector('#np-cat')?.value || '放映片';
          p.slides.forEach((s) => {
            if (s.layout === 'cover') {
              s.title = p.title;
              s.elements.forEach((el) => { if (el.font_size >= 60) el.text = p.title; });
            }
          });
          touchProject();
          close();
          renderProjectBar();
          renderStudioBody();
        };
        wrap.querySelector('#np-ok')?.addEventListener('click', ok);
        input?.addEventListener('keydown', (e) => { if (e.key === 'Enter') ok(); });
      },
    });
  }

  /* ---------------- 戏曲导赏插入 ---------------- */
  function openOperaInsertModal() {
    const ops = (window.OperaData && window.OperaData.operas) || [];
    if (!ops.length) { Admin.showToast('error', '戏曲数据未加载'); return; }
    const body = `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px;flex-wrap:wrap;">
        <span class="hint">内置 20 出经典剧目（京剧 / 昆曲 / 越剧 / 黄梅戏 / 豫剧 / 川剧），含行当、名段、唱词与报幕词。可单选或一键全部插入当前项目末尾。</span>
        <button class="btn btn-primary btn-sm" id="op-add-all" type="button">一键插入全部 20 出</button>
      </div>
      <div class="opera-pick-grid">${ops.map((o, i) => `<div class="opera-pick-card">
        <div class="op-g">${escapeHtml(o.genre)}</div>
        <div class="op-n">${escapeHtml(o.name)}</div>
        <div class="op-l">“${escapeHtml(o.lyric)}”</div>
        <button class="btn btn-xs" data-op-idx="${i}" type="button">＋ 插入《${escapeHtml(o.name)}》导赏页</button>
      </div>`).join('')}</div>`;
    Admin.openModal({
      title: '插入戏曲剧目导赏页', bodyHtml: body, wide: true,
      onMount(wrap, close) {
        wrap.querySelector('.modal-card').style.width = 'min(96vw, 1180px)';
        const themes = ['cinnabar', 'ink', 'opera', 'jade'];
        const addOne = (o, idx) => DR().operaSlide(o, themes[idx % 4]);
        wrap.querySelectorAll('[data-op-idx]').forEach((btn) => btn.addEventListener('click', () => {
          const p = currentProject();
          if (!p) return;
          const idx = Number(btn.dataset.opIdx);
          const sl = addOne(ops[idx], idx);
          p.slides.push(sl);
          studio.slideIdx = p.slides.length - 1;
          studio.elId = null;
          touchProject();
          close();
          renderStudioBody();
          Admin.showToast('success', `已插入《${ops[idx].name}》导赏页`);
        }));
        wrap.querySelector('#op-add-all')?.addEventListener('click', () => {
          const p = currentProject();
          if (!p) return;
          ops.forEach((o, idx) => p.slides.push(addOne(o, idx)));
          studio.slideIdx = p.slides.length - ops.length;
          studio.elId = null;
          touchProject();
          close();
          renderStudioBody();
          Admin.showToast('success', `已追加全部 20 出戏曲导赏页，记得点击「保存生效」`);
        });
      },
    });
  }

  /* ---------------- 内置模板库 ---------------- */
  async function openTemplateLibrary() {
    let defs = null;
    try {
      const res = await fetch(new URL('defaults.json', document.baseURI), { cache: 'no-store' });
      if (res.ok) defs = await res.json();
    } catch (_e) {}
    const tpls = (defs && Array.isArray(defs.programs) ? defs.programs : []);
    if (!tpls.length) { Admin.showToast('error', '未找到内置模板数据 defaults.json'); return; }
    const body = `<p class="hint" style="margin-top:0;">这些是内置的纯排版放映项目（不依赖外部媒体文件，导入后可在画布上随意改字与插图）。点击「添加」会复制为新项目加入当前草稿，不会覆盖已有项目。</p>
      <div class="tpl-grid">${tpls.map((p, i) => `<div class="tpl-card">
        <div class="tpl-thumb" data-tpl-thumb="${i}"></div>
        <div class="tpl-body"><div class="tpl-title">${escapeHtml(p.title)}</div>
        <div class="tpl-meta">${p.slides ? p.slides.length : 0} 页 · ${escapeHtml(p.category || '放映片')}</div>
        <button class="btn btn-xs btn-primary" data-tpl-add="${i}" type="button">＋ 添加为我的项目</button></div>
      </div>`).join('')}</div>`;
    Admin.openModal({
      title: '内置放映片模板库（10 套成品）', bodyHtml: body, wide: true,
      onMount(wrap, close) {
        wrap.querySelector('.modal-card').style.width = 'min(96vw, 1220px)';
        const DR = window.DeckRenderer;
        wrap.querySelectorAll('[data-tpl-thumb]').forEach((box) => {
          const t = tpls[Number(box.dataset.tplThumb)];
          if (t && t.slides && t.slides[0] && DR) box.appendChild(DR.renderSlide(t.slides[0], t, {}));
        });
        wrap.querySelectorAll('[data-tpl-add]').forEach((btn) => btn.addEventListener('click', () => {
          const src = tpls[Number(btn.dataset.tplAdd)];
          const list = Admin.ensureDraftPrograms();
          const copy = Admin.cloneData(src);
          copy.id = nextProgramId(list);
          copy.order = list.length + 1;
          copy.title = `${src.title}`;
          normalizeOrder(list);
          list.push(copy);
          studio.projectId = copy.id;
          studio.slideIdx = 0;
          studio.elId = null;
          studio.undoStack = [];
          Admin.markDirty('programs');
          renderProjectBar();
          renderStudioBody();
          Admin.showToast('success', `已添加《${copy.title}》，点击「保存生效」即可在大屏放映`);
        }));
        wrap.querySelector('#tpl-add-all')?.addEventListener('click', () => {
          const list = Admin.ensureDraftPrograms();
          let count = 0;
          tpls.forEach((src) => {
            if (list.some((p) => p.title === src.title)) return;
            const copy = Admin.cloneData(src);
            copy.id = nextProgramId(list);
            copy.order = list.length + 1;
            list.push(copy);
            count++;
          });
          normalizeOrder(list);
          if (list.length && count) studio.projectId = list[list.length - 1].id;
          studio.slideIdx = 0; studio.elId = null; studio.undoStack = [];
          if (count) Admin.markDirty('programs');
          close();
          renderProjectBar();
          renderStudioBody();
          Admin.showToast(count ? 'success' : 'info', count ? `已批量添加 ${count} 套放映片，点击「保存生效」即可上大屏` : '内置模板已全部添加过了');
        });
      },
    });
  }

  /* ---------------- AI 生成放映草稿 ---------------- */
  function openAiDraftModal() {
    const s = Admin.ensureDraftSettings();
    const llm = s.llm || {};
    const enabled = !!llm.enabled && !!(llm.api_key || '').trim();
    const body = `
      <p class="hint" style="margin-top:0;">输入放映主题，AI 会自动设计多页版式、文案、配色和每页报幕词。未配置 API 时会自动生成「内置主题排版草稿」供你二次编辑。</p>
      <div class="form-grid">
        <label class="field span-2"><span>放映主题</span><input id="ai-topic" class="input" value="百戏芳华 · 中国戏曲之美" placeholder="如：我们的毕业与新年、京剧名段赏析、高三最后一课" /></label>
        <label class="field"><span>页数（3-16 页）</span><input id="ai-pages" class="input" type="number" min="3" max="16" value="8" /></label>
        <label class="field"><span>配色主题</span><select id="ai-theme" class="select">
          ${DR().THEMES_LIST.map((t) => `<option value="${t}">${DR().THEMES[t].label}</option>`).join('')}
        </select></label>
        <label class="check-row span-2"><input id="ai-online" type="checkbox" ${enabled ? 'checked' : ''} /> 调用已保存的在线 LLM（${enabled ? `当前模型：${escapeHtml(llm.model || '')}` : '尚未启用或缺少 API Key，本次将使用离线智能排版草稿'}）</label>
      </div>
      <p id="ai-status" class="hint" style="margin-top:10px;"></p>`;
    Admin.openModal({
      title: 'AI 生成放映片草稿', bodyHtml: body,
      footerHtml: `<button class="btn" data-cancel type="button">取消</button><button class="btn btn-primary" id="ai-run" type="button">生成新项目</button>`,
      onMount(wrap, close) {
        wrap.querySelector('[data-cancel]')?.addEventListener('click', close);
        wrap.querySelector('#ai-run')?.addEventListener('click', async (e) => {
          const btn = e.currentTarget;
          const topic = wrap.querySelector('#ai-topic').value;
          const pages = Number(wrap.querySelector('#ai-pages').value) || 8;
          const theme = wrap.querySelector('#ai-theme').value;
          const online = wrap.querySelector('#ai-online').checked;
          if (online && !enabled) {
            wrap.querySelector('#ai-status').textContent = '尚未在「全局设置 → AI 大模型」中启用并保存 API 配置，将先生成离线排版草稿。';
          }
          btn.disabled = true;
          wrap.querySelector('#ai-status').textContent = online && enabled ? '正在请求 AI 导演生成页面结构与串词（约 10–30 秒）…' : '正在生成主题排版草稿…';
          try {
            const res = await window.LLMHelper.generateDeckDraft(Admin.invoke, {
              topic, pages, theme, online, llm,
            });
            const list = Admin.ensureDraftPrograms();
            const base = newDeckProject(list, res.title || topic);
            base.theme = theme;
            base.category = /戏|剧|曲|梨园/.test(topic) ? '戏曲剧目' : 'AI 草稿';
            base.description = res.description || `主题：${topic}`;
            base.slides = res.slides.map((sl) => Object.assign({}, sl, { theme: sl.theme || theme }));
            list.push(base);
            normalizeOrder(list);
            studio.projectId = base.id;
            studio.slideIdx = 0;
            studio.elId = null;
            studio.undoStack = [];
            Admin.markDirty('programs');
            close();
            renderProjectBar();
            renderStudioBody();
            Admin.showToast(res.offline ? 'info' : 'success', res.offline ? '已生成离线排版草稿（可自由改字排版），满意后点「保存生效」' : 'AI 放映片草稿已生成，请在画布中审阅微调后保存');
          } catch (err) {
            btn.disabled = false;
            wrap.querySelector('#ai-status').textContent = `生成失败：${err && err.message ? err.message : err}`;
          }
        });
      },
    });
  }

  /* ---------------- 全屏预览放映（配置端内嵌） ---------------- */
  function openPreviewModal(p) {
    if (!p || !p.slides.length) return;
    const body = `<div class="pv-shell">
      <div class="pv-toolbar">
        <button class="btn btn-xs" id="pv-prev" type="button">◀ 上一页</button>
        <span id="pv-counter" class="mono">1 / ${p.slides.length}</span>
        <button class="btn btn-xs" id="pv-next" type="button">下一页 ▶</button>
        <button class="btn btn-xs" id="pv-auto" type="button">自动换页：关</button>
        <button class="btn btn-xs" id="pv-full" type="button">⛶ 浏览器真全屏</button>
      </div>
      <div class="pv-stage" id="pv-stage"></div>
      <div class="pv-notes" id="pv-notes"></div>
    </div>`;
    let cur = 0;
    let timer = null;
    let autoIdx = 0;
    const autoSteps = [0, 8, 15, 30];
    const modal = Admin.openModal({
      title: `全屏预览放映：《${p.title}》`, bodyHtml: body,
      onClose() {
        if (timer) clearTimeout(timer);
        window.removeEventListener('keydown', onKey);
        try { if (document.fullscreenElement) document.exitFullscreen(); } catch (_e) {}
      },
    });
    const wrap = modal.el;
    wrap.querySelector('.modal-card').style.width = 'min(97vw, 1380px)';
    wrap.querySelector('.modal-body').style.padding = '10px 16px 14px';

    function renderPv() {
      const stage = wrap.querySelector('#pv-stage');
      const holder = document.createElement('div');
      holder.className = 'pv-canvas-16x9';
      holder.appendChild(DR().renderSlide(p.slides[cur], p, { editable: false }));
      stage.innerHTML = '';
      stage.appendChild(holder);
      wrap.querySelector('#pv-counter').textContent = `${cur + 1} / ${p.slides.length}`;
      wrap.querySelector('#pv-notes').textContent = p.slides[cur].notes ? `报幕词：${p.slides[cur].notes}` : '';
      schedule();
    }
    function schedule() {
      if (timer) clearTimeout(timer);
      timer = null;
      const d = autoSteps[autoIdx];
      if (d > 0) timer = setTimeout(() => { cur = (cur + 1) % p.slides.length; renderPv(); }, d * 1000);
    }
    function step(d) { cur = (cur + d + p.slides.length) % p.slides.length; renderPv(); }
    function onKey(e) {
      if (!document.body.contains(wrap)) return;
      if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); step(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
    }
    window.addEventListener('keydown', onKey);
    wrap.querySelector('#pv-prev').addEventListener('click', () => step(-1));
    wrap.querySelector('#pv-next').addEventListener('click', () => step(1));
    wrap.querySelector('#pv-auto').addEventListener('click', (e) => {
      autoIdx = (autoIdx + 1) % autoSteps.length;
      e.currentTarget.textContent = `自动换页：${autoSteps[autoIdx] ? autoSteps[autoIdx] + 's' : '关'}`;
      schedule();
    });
    wrap.querySelector('#pv-full').addEventListener('click', async () => {
      const shell = wrap.querySelector('.pv-shell');
      try {
        if (!document.fullscreenElement) await shell.requestFullscreen?.();
        else await document.exitFullscreen?.();
      } catch (_e) {}
    });
    renderPv();
  }

  /* ---------------- 键盘快捷键 ---------------- */
  function ensureKeyHandler() {
    if (ensureKeyHandler._bound) return;
    ensureKeyHandler._bound = true;
    window.addEventListener('keydown', (e) => {
      if (Admin.state.activePage !== 'programs') return;
      if (document.getElementById('modal-root')?.children.length) return;
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target && e.target.isContentEditable)) return;
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && e.key.toLowerCase() === 's') { e.preventDefault(); saveProgramsNow(document.getElementById('ps-save-top')); return; }
      if (ctrl && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
      const p = currentProject();
      if (!p || !p.slides || !p.slides.length) return;
      if (ctrl && e.key.toLowerCase() === 'd') { e.preventDefault(); if (studio.elId) duplicateSelectedElement(); else duplicateCurrentSlide(); return; }
      const el = selectedElement(p);
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (el) { e.preventDefault(); deleteSelectedElement(); }
      } else if (el && e.key.startsWith('Arrow')) {
        e.preventDefault();
        const step = e.shiftKey ? 3 : 0.5;
        if (e.key === 'ArrowLeft') el.x = Math.max(-30, el.x - step);
        if (e.key === 'ArrowRight') el.x = Math.min(140, el.x + step);
        if (e.key === 'ArrowUp') el.y = Math.max(-30, el.y - step);
        if (e.key === 'ArrowDown') el.y = Math.min(140, el.y + step);
        touchProject(); renderCanvas(); renderStatusOnly();
      } else if (!el && e.key === 'ArrowDown') {
        e.preventDefault();
        studio.slideIdx = Math.min(p.slides.length - 1, studio.slideIdx + 1);
        renderStudioBody();
      } else if (!el && e.key === 'ArrowUp') {
        e.preventDefault();
        studio.slideIdx = Math.max(0, studio.slideIdx - 1);
        renderStudioBody();
      }
    });
  }
})();
