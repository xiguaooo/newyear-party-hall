/* 元旦联欢会 · 老师配置端核心（模块化页面注册 + 极简操作） */
'use strict';

(function () {
  const RARITIES = ['R', 'SR', 'SSR', 'UR'];
  const MODE_LABELS = [
    ['wheel', '幸运大转盘'],
    ['redpack', '红包福气墙'],
    ['scratch', '金箔刮刮乐'],
    ['blindbox', '九宫格盲盒'],
    ['reel', '卷轴开箱'],
    ['bag', '撕开祈愿袋'],
    ['meteor', '星轨流星'],
  ];
  const MODE_MAP = new Map(MODE_LABELS);
  const WORD_TABS = [
    { key: 'draw_guess', label: '你画我猜', kind: 'plain', help: '每行一个词条', example: '晚自习偷吃辣条' },
    { key: 'bomb_pass', label: '击鼓传福', kind: 'plain', help: '每行一个题目', example: '说出一种冬天必吃的美食' },
    { key: 'charades', label: '你比我猜', kind: 'plain', help: '每行一个词条', example: '鸡飞狗跳' },
    { key: 'quiz', label: '趣味闯关', kind: 'quiz', columns: ['题目', '答案', '分类'], help: '每行「题目|答案|分类」3 列，也支持 Tab 分隔', example: '“床前明月光”出自哪首诗？|《静夜思》|诗词' },
    { key: 'emoji_guess', label: '猜梗大挑战', kind: 'emoji', columns: ['线索', '答案', '提示', '分类'], help: '每行「线索|答案|提示|分类」4 列，也支持 Tab 分隔', example: '🐔✈️🐶🦘|鸡飞狗跳|四种会飞会跳的小动物|成语' },
    { key: 'would_you_rather', label: '默契二选一', kind: 'wyr', columns: ['A 选项', 'B 选项', '标签'], help: '每行「A 选项|B 选项|标签」3 列，也支持 Tab 分隔', example: '冬天早八多睡半小时|下课提前十分钟放学|校园日常' },
    { key: 'blessings_presets', label: '祈愿预设', kind: 'plain', help: '每行一条预设祝福语', example: '愿 2027 年所有的努力都不被辜负' },
    { key: 'idiom_chain', label: '成语飞花令', kind: 'plain', help: '每行一个四字成语（首字可与前词尾字谐音相接）', example: '一帆风顺' },
  ];
  const WORD_META = {};
  WORD_TABS.forEach((t) => { WORD_META[t.key] = t; });
  const GAME_FIELDS = [
    { key: 'number_bomb_min', label: '数字雷最小值' },
    { key: 'number_bomb_max', label: '数字雷最大值' },
    { key: 'bomb_pass_min_sec', label: '击鼓传福最短（秒）' },
    { key: 'bomb_pass_max_sec', label: '击鼓传福最长（秒）' },
    { key: 'charades_round_sec', label: '你比我猜回合（秒）' },
    { key: 'draw_guess_round_sec', label: '画笔接力回合（秒）' },
    { key: 'idiom_turn_sec', label: '飞花令单回合（秒）' },
  ];
  const PAGE_TITLES = {
    overview: '总览与校验',
    programs: '节目与放映片',
    prizes: '奖品池',
    lottery: '抽奖规则与模式',
    words: '题库与词库',
    roster: '班级名单',
    records: '中奖记录与祈愿审核',
    settings: '全局设置与备份恢复',
    'lyric-turn': '歌词转身曲库',
  };
  const SECTIONS = ['programs', 'prizes', 'settings', 'words', 'roster'];
  const PAGE_SECTIONS = {
    programs: ['programs'],
    prizes: ['prizes'],
    lottery: ['settings'],
    settings: ['settings'],
    'lyric-turn': ['settings'],
    words: ['words'],
    roster: ['roster'],
    records: [],
    overview: [],
  };
  const MEDIA_TYPES = ['video', 'audio', 'none'];

  const state = {
    payload: null,
    configDir: '',
    signature: '',
    validation: null,
    unlocked: false,
    locked: false,
    activePage: 'overview',
    drafts: { programs: [], prizes: [], settings: null, words: null, roster: [] },
    dirty: { programs: false, prizes: false, settings: false, words: false, roster: false },
    backups: [],
    backupsLoaded: false,
    backupsLoading: false,
    backupsError: '',
    externalSignature: '',
    externalDismissedSignature: '',
    pollTimer: null,
    signatureBusy: false,
    mediaBase: null,
    menuBound: false,
    ui: {
      wordsTab: 'draw_guess',
      wordsSearch: {},
      rosterGroup: '',
      rosterExcludeWon: false,
      pickedMember: null,
      recordsTab: 'history',
      historyRarity: '',
      historyMode: '',
      historyStatus: 'all',
      historyPage: 1,
      blessingStatus: 'all',
      blessingSearch: '',
      prizeErrors: {},
    },
  };

  const dom = {};

  const Bridge = {
    isTauri() {
      return !!(window.__TAURI__ && window.__TAURI__.core && typeof window.__TAURI__.core.invoke === 'function');
    },
    async invoke(cmd, args) {
      const payloadArgs = args && typeof args === 'object' ? args : {};
      if (this.isTauri()) return await window.__TAURI__.core.invoke(cmd, payloadArgs);
      const local = window.PartyLocal;
      if (local && typeof local.invoke === 'function') return await local.invoke(cmd, payloadArgs);
      throw new Error('离线预览后端未加载：请通过桌面端运行，或确认 offline-backend.js 已加载');
    },
    async listenMenu(handler) {
      const tauri = window.__TAURI__;
      if (tauri && tauri.event && typeof tauri.event.listen === 'function') {
        return await tauri.event.listen('admin-menu', (event) => handler(event && event.payload));
      }
      return null;
    },
  };

  function cloneData(value) {
    if (value === undefined) return undefined;
    return JSON.parse(JSON.stringify(value));
  }
  function esc(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function errMsg(err) {
    if (!err) return '未知错误';
    if (typeof err === 'string') return err;
    return err.message || String(err);
  }
  function parseNonNegInt(raw) {
    const s = String(raw === null || raw === undefined ? '' : raw).trim();
    if (!/^\d+$/.test(s)) return null;
    const n = Number(s);
    return Number.isSafeInteger(n) ? n : null;
  }
  function parsePositiveInt(raw) {
    const n = parseNonNegInt(raw);
    return n !== null && n >= 1 ? n : null;
  }
  function formatBytes(bytes) {
    const b = Number(bytes) || 0;
    if (b < 1024) return `${b} B`;
    if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
    return `${(b / 1024 / 1024).toFixed(2)} MB`;
  }
  function normalizeValidation(report) {
    const errors = Array.isArray(report && report.errors) ? report.errors : [];
    const warnings = Array.isArray(report && report.warnings) ? report.warnings : [];
    const details = Array.isArray(report && report.details) && report.details.length
      ? report.details
      : [
          ...errors.map((m) => ({ severity: 'error', page: 'overview', file: '', field: '', message: m })),
          ...warnings.map((m) => ({ severity: 'warning', page: 'overview', file: '', field: '', message: m })),
        ];
    return { ok: !!(report && report.ok) && errors.length === 0, errors, warnings, details };
  }
  function showToast(type, message, timeout) {
    if (!dom.toastRoot) return;
    const el = document.createElement('div');
    el.className = `toast ${type || 'info'}`;
    el.textContent = String(message || '');
    dom.toastRoot.appendChild(el);
    setTimeout(() => el.remove(), timeout || (type === 'error' ? 5200 : 3000));
  }
  function handleError(context, err) {
    showToast('error', `${context}：${errMsg(err)}`, 6000);
  }

  // ---------------------------------------------------------------------------
  // 通用弹窗
  // ---------------------------------------------------------------------------
  function openModal(opts) {
    const options = opts || {};
    const wrap = document.createElement('div');
    wrap.className = 'modal-backdrop';
    wrap.innerHTML = `<div class="modal-card ${options.wide ? 'wide' : ''}" role="dialog" aria-modal="true" tabindex="-1">
      <div class="modal-head">
        <h2 class="modal-title">${esc(options.title || '')}</h2>
        <button class="btn btn-sm" type="button" data-modal-close>关闭</button>
      </div>
      <div class="modal-body">${options.bodyHtml || ''}</div>
      ${options.footerHtml ? `<div class="modal-foot">${options.footerHtml}</div>` : ''}
    </div>`;
    dom.modalRoot.appendChild(wrap);
    let closed = false;
    function close() {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKey);
      wrap.remove();
      if (typeof options.onClose === 'function') {
        try { options.onClose(); } catch (_err) {}
      }
    }
    function onKey(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      }
    }
    wrap.querySelector('[data-modal-close]')?.addEventListener('click', close);
    wrap.addEventListener('pointerdown', (e) => {
      if (e.target === wrap && options.closeOnBackdrop !== false) close();
    });
    document.addEventListener('keydown', onKey);
    const card = wrap.querySelector('.modal-card');
    setTimeout(() => card?.focus?.(), 20);
    if (typeof options.onMount === 'function') options.onMount(wrap, close);
    return { el: wrap, close };
  }
  function confirmModal(opts) {
    const o = opts || {};
    const api = openModal({
      title: o.title || '请确认',
      bodyHtml: `<p style="margin:0;line-height:1.7;color:var(--ink-soft);white-space:pre-wrap;">${esc(o.message || '')}</p>`,
      footerHtml: `<button class="btn" type="button" data-cancel>${esc(o.cancelLabel || '取消')}</button>
        <button class="btn ${o.danger ? 'btn-danger' : 'btn-primary'}" type="button" data-confirm>${esc(o.confirmLabel || '确认')}</button>`,
      onMount(wrap, close) {
        wrap.querySelector('[data-cancel]')?.addEventListener('click', close);
        wrap.querySelector('[data-confirm]')?.addEventListener('click', async (e) => {
          const btn = e.currentTarget;
          btn.disabled = true;
          try {
            await o.onConfirm?.();
            close();
          } catch (err) {
            btn.disabled = false;
            handleError('操作失败', err);
          }
        });
      },
    });
    return api;
  }

  // ---------------------------------------------------------------------------
  // 草稿与校验辅助
  // ---------------------------------------------------------------------------
  function ensureWordsShape(words) {
    const w = words && typeof words === 'object' ? words : {};
    WORD_TABS.forEach((t) => {
      if (!Array.isArray(w[t.key])) w[t.key] = [];
    });
    return w;
  }
  function ensureDraftSettings() {
    if (!state.drafts.settings) resetDraft('settings');
    const s = state.drafts.settings;
    s.lottery = s.lottery || {};
    s.games = s.games || {};
    if (!Array.isArray(s.lottery.enabled_modes)) s.lottery.enabled_modes = MODE_LABELS.map((m) => m[0]);
    if (s.lottery.enable_pity === undefined) s.lottery.enable_pity = true;
    if (s.lottery.allow_repeat_in_batch === undefined) s.lottery.allow_repeat_in_batch = true;
    if (![1, 5, 10].includes(Number(s.lottery.default_batch_size))) s.lottery.default_batch_size = 1;
    if (!s.games.number_bomb_min) s.games.number_bomb_min = 1;
    if (!s.games.number_bomb_max) s.games.number_bomb_max = 100;
    if (!s.games.bomb_pass_min_sec) s.games.bomb_pass_min_sec = 15;
    if (!s.games.bomb_pass_max_sec) s.games.bomb_pass_max_sec = 45;
    if (!s.games.charades_round_sec) s.games.charades_round_sec = 60;
    if (!s.games.draw_guess_round_sec) s.games.draw_guess_round_sec = 90;
    if (!s.games.idiom_turn_sec) s.games.idiom_turn_sec = 30;
    if (!s.llm || typeof s.llm !== 'object') s.llm = {};
    const llmDef = { enabled: false, base_url: 'https://api.deepseek.com/v1', api_key: '', model: 'deepseek-chat', timeout_sec: 25, temperature: 0.75, asr_url: 'https://api.deepseek.com/v1/tools/asr', asr_model: '', asr_key: '' };
    Object.keys(llmDef).forEach((k) => { if (s.llm[k] === undefined) s.llm[k] = llmDef[k]; });
    if (!Array.isArray(s.lyric_turn_songs)) s.lyric_turn_songs = [];
    if (typeof s.event_title !== 'string') s.event_title = '';
    if (typeof s.event_subtitle !== 'string') s.event_subtitle = '';
    if (typeof s.admin_pin !== 'string') s.admin_pin = '';
    if (typeof s.default_muted !== 'boolean') s.default_muted = false;
    return s;
  }
  function ensureDraftWords() {
    if (!state.drafts.words) resetDraft('words');
    return ensureWordsShape(state.drafts.words);
  }
  function ensureDraftRoster() {
    if (!Array.isArray(state.drafts.roster)) state.drafts.roster = cloneData((state.payload && state.payload.roster) || []);
    return state.drafts.roster;
  }
  function ensureDraftPrograms() {
    if (!Array.isArray(state.drafts.programs)) state.drafts.programs = cloneData((state.payload && state.payload.programs) || []);
    return state.drafts.programs;
  }
  function ensureDraftPrizes() {
    if (!Array.isArray(state.drafts.prizes)) state.drafts.prizes = cloneData((state.payload && state.payload.prizes) || []);
    return state.drafts.prizes;
  }
  function resetDraft(section) {
    if (!state.payload) return;
    if (section === 'programs') state.drafts.programs = cloneData(state.payload.programs || []);
    else if (section === 'prizes') state.drafts.prizes = cloneData(state.payload.prizes || []);
    else if (section === 'settings') state.drafts.settings = cloneData(state.payload.settings || {});
    else if (section === 'words') state.drafts.words = ensureWordsShape(cloneData(state.payload.words || {}));
    else if (section === 'roster') state.drafts.roster = cloneData(state.payload.roster || []);
    if (Object.prototype.hasOwnProperty.call(state.dirty, section)) state.dirty[section] = false;
    if (section === 'settings') ensureDraftSettings();
  }
  function resetAllDraftsFromPayload() {
    SECTIONS.forEach((s) => resetDraft(s));
    state.ui.prizeErrors = {};
  }
  function markDirty(section) {
    if (!Object.prototype.hasOwnProperty.call(state.dirty, section)) return;
    state.dirty[section] = true;
    refreshChrome();
  }
  function anyDirty() { return SECTIONS.some((s) => state.dirty[s]); }
  function dirtySections() { return SECTIONS.filter((s) => state.dirty[s]); }
  function sectionsForPage(page) { return PAGE_SECTIONS[page] || []; }
  function pageDirty(page) { return sectionsForPage(page).some((s) => state.dirty[s]); }

  function rejectLocalErrors(errors, title) {
    if (!errors.length) return null;
    openModal({
      title: title || '请先修正以下问题',
      bodyHtml: `<div class="issue-list">${errors.map((e) => `<div class="issue-row issue-error"><span class="issue-sev">错误</span><div class="issue-main"><div class="issue-msg">${esc(e)}</div></div></div>`).join('')}</div>`,
      footerHtml: '<button class="btn btn-primary" type="button" data-modal-close>知道了</button>',
      onMount(wrap, close) {
        wrap.querySelector('.modal-foot [data-modal-close]')?.addEventListener('click', close);
      },
    });
    return errors;
  }

  function isSafeMediaPath(path) {
    const s = String(path || '').trim();
    if (!s || s.includes('\\') || s.includes('\0')) return false;
    if (s.startsWith('/') || /^[a-zA-Z]:/.test(s)) return false;
    const parts = s.split('/');
    if (parts[0] !== 'media') return false;
    for (const seg of parts) {
      if (!seg || seg === '.' || seg === '..') return false;
    }
    return parts.length >= 2;
  }

  function isValidAssetSrc(src) {
    const s = String(src || '').trim();
    if (!s || isSafeMediaPath(s)) return true;
    if (s.startsWith('https://') || /^http:\/\/(127\.0\.0\.1|localhost):/i.test(s)) return true;
    return s.startsWith('data:image/') && s.length <= 4000000;
  }
  function validateProgramsLocal(programs) {
    const errors = [];
    if (!Array.isArray(programs)) return ['节目单数据格式不正确'];
    const ids = new Set();
    const LAYOUTS = (window.DeckRenderer && window.DeckRenderer.LAYOUTS) || ['cover','title-body','split','three-cards','quote','media-left','full-media','grid','opera','timeline','closing','blank'];
    const TRANS = ['fade', 'slide', 'zoom', 'curtain', 'none'];
    const THEMES = (window.DeckRenderer && window.DeckRenderer.THEMES_LIST) || ['cinnabar','ink','gold','jade','indigo','paper','opera'];
    const KINDS = ['text', 'image', 'video', 'audio', 'shape', 'badge', 'quote'];
    programs.forEach((p, idx) => {
      const label = `第 ${idx + 1} 个放映项目`;
      if (!p || typeof p !== 'object') { errors.push(`${label}数据格式不正确`); return; }
      const id = String(p.id || '').trim();
      if (!id) errors.push(`${label}：节目 id 不能为空`);
      else if (ids.has(id)) errors.push(`${label}：节目 id 重复（${id}）`);
      else ids.add(id);
      if (!String(p.title || '').trim()) errors.push(`${label}：项目标题不能为空`);
      const mtype = String(p.media_type || 'none').trim();
      if (!MEDIA_TYPES.includes(mtype)) errors.push(`${label}：媒体类型只能是 video / audio / none`);
      const mediaPath = String(p.media_path || '').trim();
      if (mtype === 'video' || mtype === 'audio') {
        if (!mediaPath) errors.push(`${label}：请导入或填写顶层媒体文件路径（纯 PPT 项目请选择「幻灯片放映片」类型）`);
        else if (!isSafeMediaPath(mediaPath)) errors.push(`${label}：媒体路径必须是 media/... 相对路径`);
      } else if (mediaPath && !isSafeMediaPath(mediaPath)) {
        errors.push(`${label}：媒体路径必须是 media/... 相对路径`);
      }
      const cover = String(p.cover_path || '').trim();
      if (cover && !isSafeMediaPath(cover)) errors.push(`${label}：封面路径必须是 media/... 相对路径`);
      const slides = Array.isArray(p.slides) ? p.slides : [];
      if (slides.length > 200) errors.push(`${label}：页数不能超过 200`);
      slides.forEach((sl, sidx) => {
        const sp = `${p.title || label} 第 ${sidx + 1} 页`;
        if (sl.layout && !LAYOUTS.includes(sl.layout)) errors.push(`${sp}：版式不支持`);
        if (sl.transition && !TRANS.includes(sl.transition)) errors.push(`${sp}：转场方式不支持`);
        if (sl.theme && !THEMES.includes(sl.theme)) errors.push(`${sp}：主题不支持`);
        if (Number(sl.duration_sec || 0) > 3600) errors.push(`${sp}：自动换页时长不能超过 3600 秒`);
        if (!isValidAssetSrc(sl.bg_image)) errors.push(`${sp}：背景图路径不安全`);
        const els = Array.isArray(sl.elements) ? sl.elements : [];
        if (els.length > 100) errors.push(`${sp}：单页元素不能超过 100 个`);
        els.forEach((el, eidx) => {
          const ep = `${sp} 第 ${eidx + 1} 个元素`;
          if (!KINDS.includes(el.kind)) errors.push(`${ep}：元素类型不支持`);
          ['x', 'y', 'w', 'h'].forEach((k) => {
            const v = Number(el[k]);
            const ok = k === 'w' || k === 'h' ? (v > 0 && v <= 200) : (v >= -60 && v <= 160);
            if (!Number.isFinite(v) || !ok) errors.push(`${ep}：${k} 超出范围`);
          });
          const fs = Number(el.font_size);
          if (!Number.isFinite(fs) || fs < 8 || fs > 300) errors.push(`${ep}：字号须在 8 到 300 之间`);
          if (['image', 'video', 'audio'].includes(el.kind) && !String(el.src || '').trim()) {
            errors.push(`${ep}：${el.kind} 元素缺少素材，请选中后导入或删除该占位框`);
          } else if (!isValidAssetSrc(el.src)) {
            errors.push(`${ep}：素材路径不安全`);
          }
        });
      });
    });
    return errors;
  }

  function isPrizeDrawable(p) {
    return !!p && !!p.enabled && Number(p.stock) > 0 && Number(p.weight) > 0;
  }
  function validatePrizesLocal(prizes) {
    const errors = [];
    if (!Array.isArray(prizes)) return ['奖品数据格式不正确'];
    const seen = new Set();
    prizes.forEach((p, idx) => {
      const label = `第 ${idx + 1} 项奖品`;
      if (!p || typeof p !== 'object') { errors.push(`${label}数据格式不正确`); return; }
      const id = String(p.id || '').trim();
      if (!id) errors.push(`${label}：奖品 id 不能为空`);
      else if (seen.has(id)) errors.push(`${label}：奖品 id 重复（${id}）`);
      else seen.add(id);
      if (!String(p.name || '').trim()) errors.push(`${label}：奖品名称不能为空`);
      if (!RARITIES.includes(p.rarity)) errors.push(`${label}：稀有度必须是 R / SR / SSR / UR`);
      [['stock', '当前库存'], ['initial_stock', '初始库存'], ['weight', '权重'], ['sort_order', '排序值']].forEach(([field, name]) => {
        if (!Number.isInteger(Number(p[field])) || Number(p[field]) < 0) errors.push(`${label}：${name}必须是非负整数`);
      });
    });
    return errors;
  }

  function validateSettingsLocal(s) {
    const errors = [];
    if (!s || typeof s !== 'object') return ['设置数据缺失'];
    if (!String(s.event_title || '').trim()) errors.push('活动标题不能为空');
    const vol = Number(s.default_volume);
    if (!Number.isFinite(vol) || vol < 0 || vol > 1) errors.push('默认音量必须在 0 到 1 之间');
    const l = s.lottery || {};
    const ssr = Number(l.ssr_pity_threshold);
    const ur = Number(l.ur_pity_threshold);
    const ssrValid = Number.isInteger(ssr) && ssr >= 1;
    const urValid = Number.isInteger(ur) && ur >= 1;
    if (!ssrValid) errors.push('SSR 保底阈值必须是大于等于 1 的整数');
    if (!urValid) errors.push('UR 保底阈值必须是大于等于 1 的整数');
    if (ssrValid && urValid && ur < ssr) errors.push('UR 保底阈值必须大于等于 SSR 保底阈值');
    if (![1, 5, 10].includes(Number(l.default_batch_size))) errors.push('默认连抽档位只能是 1、5 或 10');
    const modes = Array.isArray(l.enabled_modes) ? l.enabled_modes : [];
    if (!modes.some((m) => MODE_MAP.has(m))) errors.push('至少需要启用 1 个抽奖玩法');
    const g = s.games || {};
    GAME_FIELDS.forEach((f) => {
      const v = g[f.key];
      if (!Number.isInteger(v) || v < 0) errors.push(`${f.label}必须是非负整数`);
    });
    if (Number.isInteger(g.number_bomb_min) && Number.isInteger(g.number_bomb_max) && g.number_bomb_min >= g.number_bomb_max) errors.push('数字雷最小值必须小于最大值');
    if (Number.isInteger(g.bomb_pass_min_sec) && g.bomb_pass_min_sec < 5) errors.push('击鼓传福最短时间不能少于 5 秒');
    if (Number.isInteger(g.bomb_pass_min_sec) && Number.isInteger(g.bomb_pass_max_sec) && g.bomb_pass_min_sec >= g.bomb_pass_max_sec) errors.push('击鼓传福最长时间必须大于最短时间');
    if (Number.isInteger(g.charades_round_sec) && g.charades_round_sec <= 0) errors.push('你比我猜回合时长必须大于 0');
    if (Number.isInteger(g.draw_guess_round_sec) && g.draw_guess_round_sec <= 0) errors.push('画笔接力回合时长必须大于 0');
    if (Number(g.idiom_turn_sec) <= 0) errors.push('飞花令单回合时长必须大于 0');
    const llm = s.llm || {};
    const lurl = String(llm.base_url || '').trim();
    const llocal = /^http:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/i.test(lurl);
    if (lurl && !lurl.startsWith('http://') && !lurl.startsWith('https://')) errors.push('LLM Base URL 必须以 http:// 或 https:// 开头');
    if (lurl && lurl.startsWith('http://') && !llocal && llm.enabled) errors.push('远端 LLM 接口请使用 https://（仅本机 127.0.0.1 / localhost 允许 http://）');
    if (llm.enabled) {
      if (!lurl) errors.push('启用 LLM 时 Base URL 不能为空');
      if (!llm.api_key || !String(llm.api_key).trim()) errors.push('启用远端 LLM 时 API Key 不能为空（本地免密模型可填任意占位字符）');
      if (!llm.model || !String(llm.model).trim()) errors.push('启用 LLM 时模型名称不能为空');
      const aurl = String(llm.asr_url || '').trim();
      const alocal = /^http:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/i.test(aurl);
      if (!aurl.startsWith('https://') && !alocal) errors.push('ASR 语音识别接口地址必须使用 https://（本机地址除外）');
      if ((!llm.asr_key || !String(llm.asr_key).trim()) && (!llm.api_key || !String(llm.api_key).trim())) errors.push('请填写 ASR 密钥（或填写上方 LLM API Key 供其复用）');
    }
    const tsec = Number(llm.timeout_sec);
    if (!Number.isFinite(tsec) || tsec < 5 || tsec > 120) errors.push('LLM 超时时间须在 5 到 120 秒之间');
    const temp = Number(llm.temperature);
    (Array.isArray(s.lyric_turn_songs) ? s.lyric_turn_songs : []).forEach((sg, idx) => {
      if (!String(sg.title || '').trim()) errors.push(`歌词转身第 ${idx + 1} 首歌曲名称不能为空`);
      const au = String(sg.audio_path || '').trim();
      if (au && !(Admin.isSafeMediaPath ? Admin.isSafeMediaPath(au) : isSafeMediaPath(au)) && !au.startsWith('https://') && !au.startsWith('blob:') && !au.startsWith('data:audio/')) {
        errors.push(`歌曲《${sg.title}》的音频路径必须是 media/... 相对路径或 https:// 链接`);
      }
      (Array.isArray(sg.triggers) ? sg.triggers : []).forEach((tr, ti) => {
        if (!String(tr.word || '').trim()) errors.push(`歌曲《${sg.title}》第 ${ti + 1} 个触发字眼不能为空`);
        const ts = Number(tr.time_sec);
        if (!Number.isFinite(ts) || ts < -1 || ts > 86400) errors.push(`歌曲《${sg.title}》触发时间点须为 -1（不定时）或 0~86400 秒`);
      });
    });
    if (!Number.isFinite(temp) || temp < 0 || temp > 2) errors.push('LLM 温度须在 0 到 2 之间');
    return errors;
  }

  function validateWordsLocal(words) {
    const errors = [];
    if (!words || typeof words !== 'object') return ['词库数据缺失'];
    WORD_TABS.forEach((meta) => {
      const list = words[meta.key];
      if (!Array.isArray(list)) { errors.push(`${meta.label}：数据格式不正确`); return; }
      if (meta.kind === 'plain') {
        list.forEach((item, idx) => {
          if (!String(item === null || item === undefined ? '' : item).trim()) errors.push(`${meta.label} 第 ${idx + 1} 条为空`);
        });
        return;
      }
      list.forEach((item, idx) => {
        const label = `${meta.label} 第 ${idx + 1} 条`;
        if (!item || typeof item !== 'object') { errors.push(`${label}数据格式不正确`); return; }
        if (meta.kind === 'quiz') {
          if (!String(item.question || '').trim()) errors.push(`${label}缺题目`);
          if (!String(item.answer || '').trim()) errors.push(`${label}缺答案`);
        } else if (meta.kind === 'emoji') {
          if (!String(item.clue || '').trim()) errors.push(`${label}缺线索`);
          if (!String(item.answer || '').trim()) errors.push(`${label}缺答案`);
        } else if (meta.kind === 'wyr') {
          if (!String(item.option_a || '').trim()) errors.push(`${label}缺 A 选项`);
          if (!String(item.option_b || '').trim()) errors.push(`${label}缺 B 选项`);
        }
      });
    });
    return errors;
  }

  function validateRosterLocal(roster) {
    const errors = [];
    if (!Array.isArray(roster)) return ['名单数据格式不正确'];
    const seen = new Set();
    roster.forEach((m, idx) => {
      const label = `第 ${idx + 1} 位同学`;
      if (!m || typeof m !== 'object') { errors.push(`${label}数据格式不正确`); return; }
      const id = String(m.id || '').trim();
      if (!id) errors.push(`${label}：学号/ID 不能为空`);
      else if (seen.has(id)) errors.push(`${label}：学号/ID 重复（${id}）`);
      else seen.add(id);
      if (!String(m.name || '').trim()) errors.push(`${label}：姓名不能为空`);
      if (!Number.isInteger(Number(m.won_count)) || Number(m.won_count) < 0) errors.push(`${label}：已中奖次数必须是非负整数`);
    });
    return errors;
  }

  // ---------------------------------------------------------------------------
  // 配置应用 / 校验 / 备份 / 媒体地址
  // ---------------------------------------------------------------------------
  function applyPayload(payload, { resetSections = [], resetAll = false } = {}) {
    if (!payload || typeof payload !== 'object') throw new Error('后端返回的配置数据格式不正确');
    state.payload = payload;
    if (payload.config_dir) state.configDir = payload.config_dir;
    SECTIONS.forEach((section) => {
      if (resetAll || resetSections.includes(section) || !state.dirty[section]) resetDraft(section);
    });
  }

  function validationCounts() {
    const v = state.validation;
    if (!v) return { known: false, errors: 0, warnings: 0, ok: false };
    return { known: true, errors: (v.errors || []).length, warnings: (v.warnings || []).length, ok: !!v.ok && (v.errors || []).length === 0 };
  }
  function renderValidationBadge() {
    if (!dom.btnValidation || !dom.validationText) return;
    const c = validationCounts();
    let cls = 'validation-badge is-neutral';
    let text = '校验中…';
    if (c.known) {
      if (!c.ok) {
        cls = 'validation-badge is-error';
        text = `校验失败 · ${c.errors || 1} 错误${c.warnings ? ` / ${c.warnings} 警告` : ''}`;
      } else if (c.warnings > 0) {
        cls = 'validation-badge is-warn';
        text = `校验通过 · ${c.warnings} 警告`;
      } else {
        cls = 'validation-badge is-ok';
        text = '校验通过';
      }
    }
    dom.btnValidation.className = cls;
    dom.validationText.textContent = text;
  }
  async function refreshValidation(quiet) {
    try {
      const report = await Bridge.invoke('validate_config', {});
      state.validation = normalizeValidation(report);
    } catch (err) {
      if (!quiet) handleError('读取校验报告失败', err);
      state.validation = normalizeValidation({ ok: false, errors: [errMsg(err)], warnings: [], details: [] });
    }
    renderValidationBadge();
  }
  async function refreshSignature(quiet) {
    try {
      state.signature = (await Bridge.invoke('config_signature', {})) || '';
    } catch (err) {
      if (!quiet) handleError('读取配置签名失败', err);
    }
  }
  async function refreshBackups(options) {
    const opts = options || {};
    state.backupsLoading = true;
    state.backupsError = '';
    try {
      state.backups = (await Bridge.invoke('list_backups', {})) || [];
      state.backupsLoaded = true;
    } catch (err) {
      state.backupsError = errMsg(err);
      if (!opts.quiet) handleError('读取备份列表失败', err);
    } finally {
      state.backupsLoading = false;
    }
    if (opts.render && state.unlocked && state.activePage === 'settings') renderCurrentPage();
  }

  async function reloadAllFromDisk(successMessage, options) {
    const opts = options || {};
    try {
      const results = await Promise.all([
        Bridge.invoke('load_config', {}),
        Bridge.invoke('get_config_dir', {}),
      ]);
      applyPayload(results[0], { resetAll: true });
      state.configDir = typeof results[1] === 'string' && results[1] ? results[1] : (results[0].config_dir || '');
      state.signature = '';
      state.externalSignature = '';
      state.externalDismissedSignature = '';
      state.validation = null;
      state.mediaBase = null;
      await refreshSignature(true);
      await refreshValidation(true);
      await refreshBackups({ quiet: true });
      renderAll();
      if (successMessage && !opts.quiet) showToast('success', successMessage);
    } catch (err) {
      if (!opts.quiet) handleError('重新读取配置失败', err);
    }
  }

  // 媒体 URL
  async function getMediaBaseUrl() {
    if (state.mediaBase) return state.mediaBase;
    try {
      const base = await Bridge.invoke('get_media_base_url', {});
      state.mediaBase = typeof base === 'string' && base ? base : '../';
    } catch (_err) {
      state.mediaBase = '../';
    }
    return state.mediaBase;
  }
  function resolveMediaUrl(relativePath) {
    const raw = String(relativePath || '').trim();
    if (!raw) return '';
    if (/^(https?:|data:|blob:)/i.test(raw)) return raw;
    const base = state.mediaBase || '../';
    const encoded = raw.split('/').filter(Boolean).map((seg) => encodeURIComponent(seg)).join('/');
    return base.endsWith('/') ? `${base}${encoded}` : `${base}/${encoded}`;
  }

  // ---------------------------------------------------------------------------
  // 顶栏 / 导航 / 横幅 / 页面渲染
  // ---------------------------------------------------------------------------
  function renderTopbar() {
    if (dom.configPath) {
      const text = state.configDir || (state.payload && state.payload.config_dir) || '—';
      dom.configPath.textContent = text;
      dom.configPath.title = text;
    }
    renderValidationBadge();
  }
  function renderNav() {
    if (!dom.nav) return;
    dom.nav.querySelectorAll('.nav-item').forEach((btn) => {
      const page = btn.dataset.page;
      const active = page === state.activePage;
      btn.classList.toggle('is-active', active);
      if (active) btn.setAttribute('aria-current', 'page'); else btn.removeAttribute('aria-current');
      const badge = btn.querySelector('.nav-dirty');
      if (badge) badge.hidden = !pageDirty(page);
    });
  }
  function draftBannerText(page) {
    switch (page) {
      case 'programs': return '节目单草稿有未保存修改，点击右上角“保存生效”后写入磁盘。';
      case 'prizes': return '奖品池草稿有未保存修改，点击右上角“保存生效”后写入磁盘。';
      case 'lottery':
      case 'settings': return '设置草稿有未保存修改（抽奖规则与全局设置共用一份草稿），保存后生效。';
      case 'words': return '题库词库草稿有未保存修改，点击右上角“保存生效”后写入磁盘。';
      case 'roster': return '班级名单草稿有未保存修改，点击右上角“保存生效”后写入磁盘。';
      default: return '本页有未保存修改。';
    }
  }
  function renderBanners() {
    if (!state.payload) return;
    const dirty = pageDirty(state.activePage);
    if (dom.draftBanner) {
      dom.draftBanner.classList.toggle('hidden', !dirty);
      if (dirty) {
        if (dom.draftBannerText) dom.draftBannerText.textContent = draftBannerText(state.activePage);
        if (dom.discardDraftBtn) dom.discardDraftBtn.textContent = '放弃本页草稿';
      }
    }
    const extPending = !!state.externalSignature && state.externalSignature !== state.signature;
    const showExternal = extPending && anyDirty() && state.externalDismissedSignature !== state.externalSignature;
    if (dom.externalBanner) dom.externalBanner.classList.toggle('hidden', !showExternal);
  }
  function refreshChrome() {
    renderTopbar();
    renderNav();
    renderBanners();
  }
  function pageHead(title, subtitle, actionsHtml) {
    return `<div class="page-head">
      <div class="page-head-main">
        <h1 class="page-title">${esc(title)}</h1>
        <p class="page-subtitle">${esc(subtitle || '')}</p>
      </div>
      ${actionsHtml ? `<div class="page-actions">${actionsHtml}</div>` : ''}
    </div>`;
  }
  function navigateTo(page) {
    if (!PAGE_TITLES[page]) return;
    state.activePage = page;
    if (dom.contentArea) dom.contentArea.scrollTop = 0;
    if (page === 'settings') refreshBackups({ render: true });
    renderAll();
  }
  function renderAll() {
    if (!state.payload) return;
    renderTopbar();
    renderNav();
    renderBanners();
    if (state.unlocked) renderCurrentPage();
  }
  function renderCurrentPage() {
    if (!state.payload || !state.unlocked || !dom.pageRoot) return;
    const page = window.Admin.pages[state.activePage];
    if (!page || typeof page.render !== 'function') {
      dom.pageRoot.innerHTML = pageHead('页面未找到', `未注册页面：${esc(state.activePage)}`);
      return;
    }
    try {
      page.render(dom.pageRoot, window.Admin);
    } catch (err) {
      console.error(err);
      dom.pageRoot.innerHTML = `<div class="card"><h3 class="card-title">页面渲染出错</h3><p class="hint">${esc(errMsg(err))}</p></div>`;
    }
  }

  // ---------------------------------------------------------------------------
  // 校验问题跳转 / 校验报告 / 导出 U 盘包
  // ---------------------------------------------------------------------------
  function issueTarget(issue) {
    const p = String((issue && issue.page) || 'overview');
    switch (p) {
      case 'settings': return { page: 'settings', label: '全局设置' };
      case 'lottery': return { page: 'lottery', label: '抽奖规则' };
      case 'prizes': return { page: 'prizes', label: '奖品池' };
      case 'words': return { page: 'words', label: '题库词库' };
      case 'roster': return { page: 'roster', label: '班级名单' };
      case 'history':
      case 'blessings': return { page: 'records', label: '中奖与祈愿' };
      case 'programs': return { page: 'programs', label: '节目单' };
      default: return { page: 'overview', label: '总览' };
    }
  }
  function openValidationReportModal() {
    const v = state.validation;
    const details = v ? v.details : [];
    const rows = details.length
      ? details.map((issue) => {
          const sev = issue.severity === 'error' ? 'error' : 'warning';
          const target = issueTarget(issue);
          const loc = [issue.file, issue.field].filter(Boolean).join(' · ');
          return `<div class="issue-row issue-${sev}">
            <span class="issue-sev">${sev === 'error' ? '错误' : '警告'}</span>
            <div class="issue-main"><div class="issue-msg">${esc(issue.message || '')}</div>${loc ? `<div class="issue-loc">${esc(loc)}</div>` : ''}</div>
            <button class="btn btn-xs" type="button" data-jump-page="${esc(target.page)}">前往${esc(target.label)}</button>
          </div>`;
        }).join('')
      : '<div class="empty-state"><h3>校验全部通过</h3><p>当前配置没有错误或警告，可以放心启动大屏。</p></div>';
    openModal({
      title: '配置校验报告',
      wide: true,
      bodyHtml: `<div class="issue-list">${rows}</div>`,
      footerHtml: '<button class="btn btn-sm" type="button" data-revalidate>重新校验</button><button class="btn btn-primary" type="button" data-modal-close>关闭</button>',
      onMount(wrap, close) {
        wrap.querySelector('.modal-foot [data-modal-close]')?.addEventListener('click', close);
        wrap.querySelector('[data-revalidate]')?.addEventListener('click', async () => {
          await handleValidateNow(false);
          close();
          openValidationReportModal();
        });
        wrap.querySelectorAll('[data-jump-page]').forEach((btn) => {
          btn.addEventListener('click', () => {
            close();
            navigateTo(btn.dataset.jumpPage);
          });
        });
      },
    });
  }
  async function handleValidateNow(openReport) {
    await refreshValidation(false);
    if (state.activePage === 'overview') renderCurrentPage();
    if (openReport) openValidationReportModal();
    else showToast('info', '已重新校验配置');
  }

  async function proceedExportBundle() {
    let folder = null;
    try {
      folder = await Bridge.invoke('pick_folder', {});
    } catch (err) {
      handleError('选择输出文件夹失败', err);
      return;
    }
    if (!folder) return;
    let report;
    try {
      report = await Bridge.invoke('export_deploy_bundle', { outputDir: folder });
    } catch (err) {
      handleError('导出 U 盘部署包失败', err);
      return;
    }
    const missing = Array.isArray(report.missing_media) ? report.missing_media : [];
    const warnings = Array.isArray(report.warnings) ? report.warnings : [];
    const copied = Array.isArray(report.copied_media) ? report.copied_media : [];
    const winExe = report.windows_exe_bundled !== undefined ? !!report.windows_exe_bundled : !!report.exe_bundled;
    const wv2 = !!report.webview2_installer_bundled;
    const body = `
      <div class="card" style="margin-bottom:10px;">
        <div class="card-title">${winExe ? 'Windows 大屏部署包已生成' : '部署包已生成（缺 Windows 主程序）'}</div>
        <div class="mono" style="font-size:12px;word-break:break-all;color:var(--ink-soft);">${esc(report.bundle_dir || '')}</div>
        <div class="stat-grid" style="grid-template-columns:repeat(3,1fr);margin:12px 0 0;">
          <div class="stat-card"><div class="stat-label">配置文件</div><div class="stat-value" style="font-size:20px;">${Number(report.config_files) || 0}</div></div>
          <div class="stat-card"><div class="stat-label">媒体文件（含音乐）</div><div class="stat-value" style="font-size:20px;">${copied.length}</div></div>
          <div class="stat-card"><div class="stat-label">Windows .exe</div><div class="stat-value" style="font-size:16px;color:${winExe ? 'var(--ok)' : 'var(--error)'};">${winExe ? '已打包（真 Windows 版）' : '未找到，暂不能在 Windows 启动'}</div></div>
        </div>
        <div class="hint" style="margin-top:10px;">WebView2 离线安装器：${wv2 ? '已一并打包，老电脑缺运行库可自动安装' : '未附带（Windows 10/11 新版一般已自带 WebView2）'} · 导出不会删除目标文件夹原有数据，覆盖配置前自动备份。</div>
      </div>
      ${!winExe ? `<div class="card" style="border-color:var(--crimson-line);background:var(--error-soft);color:var(--error);font-size:13px;line-height:1.7;">
        <b>注意：这次包里还没有 Windows 可执行程序（newyear-party-hall.exe），拿去 Windows 大屏仍无法启动。</b><br/>
        请先把 Windows 构建产物放到 target/windows-runtime/newyear-party-hall.exe（或在 Windows 上直接导出），再重新导出。
      </div>` : ''}
      ${missing.length ? `<div class="card" style="border-color:var(--crimson-line);background:var(--error-soft);">
        <div class="card-title" style="color:var(--error);">缺失媒体提醒（${missing.length}）</div>
        <ul style="margin:0;padding-left:18px;color:var(--error);font-size:13px;line-height:1.8;">${missing.map((m) => `<li>${esc(m.title || m.program_id)} · ${esc(m.kind)}：${esc(m.path)}</li>`).join('')}</ul>
      </div>` : ''}
      ${warnings.length ? `<div class="card" style="background:var(--warn-soft);border-color:#e8cd97;">
        <div class="card-title" style="color:var(--warn);">导出提示</div>
        <ul style="margin:0;padding-left:18px;color:var(--warn);font-size:13px;line-height:1.8;">${warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>
      </div>` : ''}
      ${copied.length ? `<div class="hint">已复制媒体：${copied.map((c) => esc(c)).join('、')}</div>` : ''}
    `;
    openModal({
      title: 'U 盘部署包导出结果',
      wide: true,
      bodyHtml: body,
      footerHtml: '<button class="btn btn-primary" type="button" data-close-result>完成</button>',
      onMount(wrap, close) {
        wrap.querySelector('[data-close-result]')?.addEventListener('click', close);
      },
    });
    showToast(winExe ? 'success' : 'warn', winExe ? '已导出含 Windows 主程序的 U 盘部署包' : '已导出配置媒体，但缺少 Windows .exe，请查看弹窗提示', 5200);
  }

  async function exportBundleFlow() {
    let preflight;
    try {
      preflight = await Bridge.invoke('check_program_media', {});
    } catch (err) {
      handleError('媒体完整性预检失败', err);
      return;
    }
    const missing = Array.isArray(preflight && preflight.missing) ? preflight.missing : [];
    if (!missing.length) {
      await proceedExportBundle();
      return;
    }
    openModal({
      title: '导出前发现缺失媒体',
      wide: true,
      bodyHtml: `<div class="card" style="border-color:var(--crimson-line);background:var(--error-soft);margin-bottom:10px;">
        <div class="card-title" style="color:var(--error);">有 ${missing.length} 个已启用节目的媒体文件缺失或为空</div>
        <ul style="margin:0;padding-left:18px;color:var(--error);font-size:13px;line-height:1.8;">
          ${missing.map((m) => `<li>节目《${esc(m.title || m.program_id)}》· ${esc(m.kind)}：<span class="mono">${esc(m.path || '未填写')}</span></li>`).join('')}
        </ul>
        <p class="hint" style="margin-top:8px;">建议先在「节目单」里重新导入媒体，避免拷到教室后无画面/无声音。</p>
      </div>`,
      footerHtml: '<button class="btn" type="button" data-modal-close>先去补媒体</button><button class="btn btn-primary" type="button" data-export-anyway>仍然选择文件夹并导出</button>',
      onMount(wrap, close) {
        wrap.querySelector('.modal-foot [data-modal-close]')?.addEventListener('click', close);
        wrap.querySelector('[data-export-anyway]')?.addEventListener('click', async () => {
          close();
          await proceedExportBundle();
        });
      },
    });
  }

  // ---------------------------------------------------------------------------
  // 顶栏操作 / 切换目录 / 锁定 / 启动
  // ---------------------------------------------------------------------------
  function openSwitchDirModal() {
    openModal({
      title: '切换配置目录',
      bodyHtml: `<div class="field"><span>配置目录绝对路径</span>
        <input id="switch-dir-input" class="input mono" type="text" value="${esc(state.configDir || '')}" placeholder="例如 D:\\NewYearParty\\config" /></div>
        <p class="hint" style="margin-top:8px;">大屏端与配置端共用该目录，切换后会立即重新读取全部配置。</p>`,
      footerHtml: '<button class="btn" type="button" data-modal-close>取消</button><button class="btn btn-primary" type="button" data-apply-dir>切换并读取</button>',
      onMount(wrap, close) {
        wrap.querySelector('.modal-foot [data-modal-close]')?.addEventListener('click', close);
        const input = wrap.querySelector('#switch-dir-input');
        setTimeout(() => input?.focus?.(), 30);
        wrap.querySelector('[data-apply-dir]')?.addEventListener('click', async (e) => {
          const path = String(input?.value || '').trim();
          if (!path) { showToast('error', '请填写配置目录路径'); return; }
          e.currentTarget.disabled = true;
          try {
            const payload = await Bridge.invoke('set_config_dir', { path });
            applyPayload(payload, { resetAll: true });
            state.configDir = payload.config_dir || path;
            state.mediaBase = null;
            state.signature = '';
            await getMediaBaseUrl();
            await refreshSignature(true);
            await refreshValidation(true);
            await refreshBackups({ quiet: true });
            close();
            renderAll();
            showToast('success', '配置目录已切换');
          } catch (err) {
            e.currentTarget.disabled = false;
            handleError('切换目录失败', err);
          }
        });
      },
    });
  }
  async function handleOpenConfigDir() {
    try {
      const path = await Bridge.invoke('open_config_dir', {});
      showToast('info', `已打开配置目录：${path}`);
    } catch (err) { handleError('打开配置目录失败', err); }
  }
  async function handleTopbarBackup() {
    try {
      const info = await Bridge.invoke('create_backup', { tag: 'manual' });
      showToast('success', `已创建备份：${info.name}`);
      await refreshBackups({ quiet: true });
      if (state.activePage === 'settings') renderCurrentPage();
    } catch (err) { handleError('创建备份失败', err); }
  }
  async function handleRefreshClick() {
    if (anyDirty()) {
      confirmModal({
        title: '刷新配置',
        message: '刷新会放弃当前所有未保存草稿，并重新读取磁盘配置。确定继续吗？',
        confirmLabel: '放弃草稿并刷新',
        danger: true,
        onConfirm: async () => { await reloadAllFromDisk('已刷新配置'); },
      });
      return;
    }
    await reloadAllFromDisk('已刷新配置');
  }
  function handleDiscardCurrentDraft() {
    const sections = sectionsForPage(state.activePage);
    if (!sections.length) return;
    confirmModal({
      title: '放弃本页草稿',
      message: '确定放弃本页未保存的修改并恢复为磁盘配置吗？',
      confirmLabel: '放弃草稿',
      danger: true,
      onConfirm: async () => {
        sections.forEach((s) => resetDraft(s));
        renderAll();
        showToast('info', '已放弃本页草稿');
      },
    });
  }
  async function checkExternalChanges() {
    if (!state.unlocked || state.signatureBusy || !state.payload) return;
    state.signatureBusy = true;
    try {
      const sig = await Bridge.invoke('config_signature', {});
      if (!sig || sig === state.signature) return;
      state.externalSignature = sig;
      if (!anyDirty()) {
        await reloadAllFromDisk(null, { quiet: true });
      } else {
        renderBanners();
      }
    } catch (_err) {
      // ignore polling errors
    } finally {
      state.signatureBusy = false;
    }
  }
  function startPolling() {
    if (state.pollTimer) clearInterval(state.pollTimer);
    state.pollTimer = setInterval(checkExternalChanges, 4000);
  }

  async function bindMenuEvents() {
    if (state.menuBound) return;
    state.menuBound = true;
    try {
      await Bridge.listenMenu((id) => {
        if (!state.unlocked) return;
        switch (String(id || '')) {
          case 'open-config-dir': handleOpenConfigDir(); break;
          case 'create-backup': handleTopbarBackup(); break;
          case 'validate': handleValidateNow(true); break;
          case 'refresh': handleRefreshClick(); break;
          default: break;
        }
      });
    } catch (_err) {
      state.menuBound = false;
    }
  }

  function cacheDom() {
    dom.bootScreen = document.getElementById('boot-screen');
    dom.bootMessage = document.getElementById('boot-message');
    dom.bootRetry = document.getElementById('boot-retry');
    dom.lockScreen = document.getElementById('lock-screen');
    dom.lockForm = document.getElementById('lock-form');
    dom.lockPin = document.getElementById('lock-pin');
    dom.lockError = document.getElementById('lock-error');
    dom.lockDirPath = document.getElementById('lock-dir-path');
    dom.appShell = document.getElementById('app-shell');
    dom.configPath = document.getElementById('config-path');
    dom.btnSwitchDir = document.getElementById('btn-switch-dir');
    dom.btnOpenDir = document.getElementById('btn-open-dir');
    dom.btnBackup = document.getElementById('btn-backup');
    dom.btnRefresh = document.getElementById('btn-refresh');
    dom.btnExportBundle = document.getElementById('btn-export-bundle');
    dom.btnValidation = document.getElementById('btn-validation');
    dom.validationText = document.getElementById('validation-text');
    dom.nav = document.getElementById('main-nav');
    dom.contentArea = document.getElementById('content-area');
    dom.externalBanner = document.getElementById('external-banner');
    dom.externalReloadBtn = document.getElementById('btn-external-reload');
    dom.externalDismissBtn = document.getElementById('btn-external-dismiss');
    dom.draftBanner = document.getElementById('draft-banner');
    dom.draftBannerText = document.getElementById('draft-banner-text');
    dom.discardDraftBtn = document.getElementById('btn-discard-draft');
    dom.pageRoot = document.getElementById('page-root');
    dom.modalRoot = document.getElementById('modal-root');
    dom.toastRoot = document.getElementById('toast-root');
  }
  function bindStaticEvents() {
    dom.lockForm?.addEventListener('submit', handleLockSubmit);
    dom.btnSwitchDir?.addEventListener('click', openSwitchDirModal);
    dom.btnOpenDir?.addEventListener('click', handleOpenConfigDir);
    dom.btnBackup?.addEventListener('click', handleTopbarBackup);
    dom.btnRefresh?.addEventListener('click', handleRefreshClick);
    dom.btnExportBundle?.addEventListener('click', exportBundleFlow);
    dom.btnValidation?.addEventListener('click', () => handleValidateNow(true));
    dom.nav?.addEventListener('click', (e) => {
      const btn = e.target.closest('.nav-item[data-page]');
      if (!btn) return;
      const target = btn.dataset.page;
      if (target === state.activePage) return;
      navigateTo(target);
    });
    dom.discardDraftBtn?.addEventListener('click', handleDiscardCurrentDraft);
    dom.externalReloadBtn?.addEventListener('click', async () => {
      await reloadAllFromDisk('已放弃草稿并重新加载');
    });
    dom.externalDismissBtn?.addEventListener('click', () => {
      state.externalDismissedSignature = state.externalSignature;
      renderBanners();
    });
    dom.bootRetry?.addEventListener('click', boot);
    window.addEventListener('focus', () => { checkExternalChanges(); });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') checkExternalChanges();
    });
  }

  function showLockScreen() {
    dom.bootScreen?.classList.add('hidden');
    dom.appShell?.classList.add('hidden');
    dom.lockScreen?.classList.remove('hidden');
    if (dom.lockDirPath) dom.lockDirPath.textContent = state.configDir || '—';
    if (dom.lockError) { dom.lockError.classList.add('hidden'); dom.lockError.textContent = ''; }
    if (dom.lockPin) {
      dom.lockPin.value = '';
      setTimeout(() => { try { dom.lockPin.focus(); } catch (_err) {} }, 0);
    }
  }
  async function handleLockSubmit(event) {
    event.preventDefault();
    if (!state.payload) return;
    const pin = String((state.payload.settings && state.payload.settings.admin_pin) || '');
    const entered = dom.lockPin ? dom.lockPin.value : '';
    if (!pin) {
      if (dom.lockPin) dom.lockPin.value = '';
      dom.lockError?.classList.add('hidden');
      state.locked = false;
      await enterApp();
      return;
    }
    if (entered === pin) {
      if (dom.lockPin) dom.lockPin.value = '';
      dom.lockError?.classList.add('hidden');
      state.locked = false;
      await enterApp();
    } else {
      if (dom.lockError) { dom.lockError.textContent = 'PIN 不正确，请重新输入。'; dom.lockError.classList.remove('hidden'); }
      dom.lockPin?.select?.();
      dom.lockPin?.focus?.();
    }
  }

  let bootInProgress = false;
  async function boot() {
    if (bootInProgress) return;
    bootInProgress = true;
    state.unlocked = false;
    state.locked = false;
    dom.bootScreen?.classList.remove('hidden');
    dom.lockScreen?.classList.add('hidden');
    dom.appShell?.classList.add('hidden');
    dom.bootRetry?.classList.add('hidden');
    if (dom.bootMessage) {
      dom.bootMessage.classList.remove('is-error');
      dom.bootMessage.textContent = '正在读取配置…';
    }
    try {
      const results = await Promise.all([
        Bridge.invoke('load_config', {}),
        Bridge.invoke('get_config_dir', {}),
        getMediaBaseUrl(),
      ]);
      const payload = results[0];
      const dir = results[1];
      if (!payload || typeof payload !== 'object') throw new Error('后端返回的配置数据格式不正确');
      state.payload = payload;
      state.configDir = typeof dir === 'string' && dir ? dir : payload.config_dir || '';
      state.validation = null;
      state.signature = '';
      state.externalSignature = '';
      state.externalDismissedSignature = '';
      state.backups = [];
      state.backupsLoaded = false;
      state.backupsLoading = false;
      state.backupsError = '';
      state.ui.pickedMember = null;
      state.ui.historyPage = 1;
      state.ui.prizeErrors = {};
      resetAllDraftsFromPayload();
      const pin = String((payload.settings && payload.settings.admin_pin) || '');
      if (pin) {
        state.locked = true;
        showLockScreen();
      } else {
        await enterApp();
      }
    } catch (err) {
      const message = errMsg(err);
      if (dom.bootMessage) {
        dom.bootMessage.textContent = `加载配置失败：${message}`;
        dom.bootMessage.classList.add('is-error');
      }
      dom.bootRetry?.classList.remove('hidden');
    } finally {
      bootInProgress = false;
    }
  }
  async function enterApp() {
    if (!state.payload) return;
    state.locked = false;
    state.unlocked = true;
    dom.lockScreen?.classList.add('hidden');
    dom.bootScreen?.classList.add('hidden');
    dom.appShell?.classList.remove('hidden');
    if (!PAGE_TITLES[state.activePage]) state.activePage = 'overview';
    resetAllDraftsFromPayload();
    await refreshSignature(true);
    await refreshValidation(true);
    await refreshBackups({ quiet: true });
    renderAll();
    startPolling();
    bindMenuEvents();
  }

  function init() {
    cacheDom();
    bindStaticEvents();
    boot();
  }

  const Admin = {
    RARITIES,
    MODE_LABELS,
    MODE_MAP,
    WORD_TABS,
    WORD_META,
    GAME_FIELDS,
    PAGE_TITLES,
    MEDIA_TYPES,
    state,
    dom,
    pages: {},
    bridge: Bridge,
    cloneData, esc, errMsg, parseNonNegInt, parsePositiveInt, formatBytes,
    showToast, handleError, openModal, confirmModal, rejectLocalErrors,
    ensureDraftSettings, ensureDraftWords, ensureDraftRoster, ensureDraftPrograms, ensureDraftPrizes,
    resetDraft, resetAllDraftsFromPayload, markDirty,
    anyDirty, dirtySections, sectionsForPage, pageDirty,
    validateProgramsLocal, validatePrizesLocal, validateSettingsLocal, validateWordsLocal, validateRosterLocal,
    isPrizeDrawable, isSafeMediaPath,
    applyPayload, refreshValidation, refreshSignature, refreshBackups, reloadAllFromDisk,
    getMediaBaseUrl, resolveMediaUrl,
    renderTopbar, renderNav, renderBanners, refreshChrome, pageHead,
    navigateTo, renderAll, renderCurrentPage, handleValidateNow, openValidationReportModal,
    exportBundleFlow, proceedExportBundle, checkExternalChanges,
    invoke: (cmd, args) => Bridge.invoke(cmd, args),
    pageTitle: (page) => PAGE_TITLES[page] || page,
  };
  window.Admin = Admin;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
