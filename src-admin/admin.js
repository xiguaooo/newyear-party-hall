/* 元旦联欢会 · 老师配置端（软件 B）
   原生 JS，无框架、无外链、无构建步骤。
   数据真源来自 Rust 命令返回的 AppConfigPayload；各页本地维护显式草稿。 */

'use strict';

(function () {
  // ---------------------------------------------------------------------------
  // 常量
  // ---------------------------------------------------------------------------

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
    {
      key: 'draw_guess',
      label: '你画我猜',
      kind: 'plain',
      help: '每行一个词条',
      example: '晚自习偷吃辣条',
    },
    {
      key: 'bomb_pass',
      label: '击鼓传福',
      kind: 'plain',
      help: '每行一个题目',
      example: '说出一种冬天必吃的美食',
    },
    {
      key: 'charades',
      label: '你比我猜',
      kind: 'plain',
      help: '每行一个词条',
      example: '鸡飞狗跳',
    },
    {
      key: 'idiom_chain',
      label: '成语飞花令',
      kind: 'plain',
      help: '每行一个成语或词条',
      example: '一帆风顺',
    },
    {
      key: 'quiz',
      label: '趣味闯关',
      kind: 'quiz',
      columns: ['题目', '答案', '分类'],
      help: '每行「题目|答案|分类」3 列；分类可留空但需保留分隔符，也支持 Tab 分隔 3 列',
      example: '“床前明月光”出自哪首诗？|《静夜思》|诗词',
    },
    {
      key: 'emoji_guess',
      label: '猜梗大挑战',
      kind: 'emoji',
      columns: ['线索', '答案', '提示', '分类'],
      help: '每行「线索|答案|提示|分类」4 列；提示、分类可留空但需保留分隔符，也支持 Tab 分隔 4 列',
      example: '🐔✈️🐶🦘|鸡飞狗跳|四种会飞会跳的小动物|成语',
    },
    {
      key: 'would_you_rather',
      label: '默契二选一',
      kind: 'wyr',
      columns: ['A 选项', 'B 选项', '标签'],
      help: '每行「A 选项|B 选项|标签」3 列；标签可留空但需保留分隔符，也支持 Tab 分隔 3 列',
      example: '冬天早八多睡半小时|下课提前十分钟放学|校园日常',
    },
    {
      key: 'blessings_presets',
      label: '祈愿预设',
      kind: 'plain',
      help: '每行一条预设祝福语',
      example: '愿 2027 年所有的努力都不被辜负，平安喜乐，学业有成',
    },
  ];
  const WORD_META = {};
  WORD_TABS.forEach((t) => {
    WORD_META[t.key] = t;
  });

  const GAME_FIELDS = [
    { key: 'number_bomb_min', label: '数字雷最小值' },
    { key: 'number_bomb_max', label: '数字雷最大值' },
    { key: 'bomb_pass_min_sec', label: '击鼓传福最短（秒）' },
    { key: 'bomb_pass_max_sec', label: '击鼓传福最长（秒）' },
    { key: 'idiom_turn_sec', label: '成语飞花令回合（秒）' },
    { key: 'charades_round_sec', label: '你比我猜回合（秒）' },
    { key: 'draw_guess_round_sec', label: '画笔接力回合（秒）' },
  ];
  const GAME_LABELS = {};
  GAME_FIELDS.forEach((g) => {
    GAME_LABELS[g.key] = g.label;
  });

  const PAGE_TITLES = {
    overview: '总览与校验',
    prizes: '奖品池',
    lottery: '抽奖规则与模式',
    words: '词库与题库',
    roster: '班级名单',
    records: '中奖记录与祈愿审核',
    settings: '全局设置与备份恢复',
  };

  const SECTIONS = ['prizes', 'settings', 'words', 'roster'];
  const SECTION_LABELS = {
    prizes: '奖品池',
    settings: '设置（抽奖规则与全局设置）',
    words: '词库与题库',
    roster: '班级名单',
  };

  const HISTORY_PAGE_SIZE = 10;

  // ---------------------------------------------------------------------------
  // 全局状态
  // ---------------------------------------------------------------------------

  const state = {
    payload: null,
    configDir: '',
    signature: '',
    validation: null,
    unlocked: false,
    locked: false,
    activePage: 'overview',
    drafts: {
      prizes: [],
      settings: null,
      words: null,
      roster: [],
    },
    dirty: {
      prizes: false,
      settings: false,
      words: false,
      roster: false,
    },
    backups: [],
    backupsLoaded: false,
    backupsLoading: false,
    backupsError: '',
    externalSignature: '',
    externalPromptedSignature: '',
    externalDismissedSignature: '',
    pollTimer: null,
    signatureBusy: false,
    lastSignatureError: '',
    menuBound: false,
    ui: {
      wordsTab: 'draw_guess',
      wordsSearch: {},
      rosterGroup: '',
      rosterExcludeWon: false,
      pickedMember: null,
      pickedMemberId: '',
      recordsTab: 'history',
      historyRarity: '',
      historyMode: '',
      historyStatus: 'all',
      historyPage: 1,
      blessingStatus: 'all',
      blessingSearch: '',
      fieldErrors: {},
    },
  };

  const dom = {};
  const modalStack = [];
  let modalSeq = 0;

  // ---------------------------------------------------------------------------
  // 通用工具
  // ---------------------------------------------------------------------------

  function cloneData(value) {
    if (value === undefined) return undefined;
    return JSON.parse(JSON.stringify(value));
  }

  function esc(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function multilineHtml(text) {
    return esc(text).replace(/\r?\n/g, '<br>');
  }

  function errMsg(err) {
    if (!err) return '未知错误';
    if (typeof err === 'string') return err;
    if (typeof err.message === 'string' && err.message) return err.message;
    if (typeof err.error === 'string' && err.error) return err.error;
    try {
      return JSON.stringify(err);
    } catch (_) {
      return String(err);
    }
  }

  function parseNonNegInt(raw) {
    const text = String(raw === null || raw === undefined ? '' : raw).trim();
    if (!/^\d+$/.test(text)) return null;
    const n = Number(text);
    if (!Number.isSafeInteger(n) || n < 0 || n > 4294967295) return null;
    return n;
  }

  function parsePositiveInt(raw) {
    const n = parseNonNegInt(raw);
    if (n === null || n < 1) return null;
    return n;
  }

  function truncateText(text, max) {
    const s = String(text === null || text === undefined ? '' : text);
    if (s.length <= max) return s;
    return s.slice(0, max) + '…';
  }

  function safeHexColor(color) {
    const text = String(color || '').trim();
    return /^#[0-9a-fA-F]{6}$/.test(text) ? text : '#c82828';
  }

  function formatBytes(bytes) {
    const n = Number(bytes);
    if (!Number.isFinite(n) || n < 0) return '0 B';
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / 1024 / 1024).toFixed(2)} MB`;
  }

  function normalizeSignature(sig) {
    if (sig === null || sig === undefined) return '';
    return typeof sig === 'string' ? sig : String(sig);
  }

  function normalizeValidation(report) {
    if (!report || typeof report !== 'object') {
      return { ok: false, errors: ['校验接口返回为空'], warnings: [], details: [] };
    }
    return {
      ok: !!report.ok,
      errors: Array.isArray(report.errors) ? report.errors : [],
      warnings: Array.isArray(report.warnings) ? report.warnings : [],
      details: Array.isArray(report.details) ? report.details : [],
    };
  }

  function displayCell(value) {
    const text = value === null || value === undefined ? '' : String(value);
    if (!text.trim()) return '<span class="muted">—</span>';
    return esc(text);
  }

  // ---------------------------------------------------------------------------
  // IPC 桥接
  // ---------------------------------------------------------------------------

  const Bridge = {
    isTauri() {
      return !!(
        window.__TAURI__ &&
        window.__TAURI__.core &&
        typeof window.__TAURI__.core.invoke === 'function'
      );
    },
    async invoke(cmd, args) {
      const payloadArgs = args && typeof args === 'object' ? args : {};
      if (this.isTauri()) {
        // 桌面端只走 Tauri，任何错误原样抛出给界面，绝不回退 localStorage。
        return await window.__TAURI__.core.invoke(cmd, payloadArgs);
      }
      const local = window.PartyLocal;
      if (local && typeof local.invoke === 'function') {
        return await local.invoke(cmd, payloadArgs);
      }
      throw new Error('离线预览后端未加载：请通过桌面端运行，或确认 offline-backend.js 已加载');
    },
    async listenMenu(handler) {
      const tauri = window.__TAURI__;
      if (tauri && tauri.event && typeof tauri.event.listen === 'function') {
        return await tauri.event.listen('admin-menu', (event) => {
          handler(event && event.payload);
        });
      }
      return null;
    },
  };

  // ---------------------------------------------------------------------------
  // 轻提示与弹窗
  // ---------------------------------------------------------------------------

  function showToast(type, message, timeout) {
    if (!dom.toastRoot) return;
    const el = document.createElement('div');
    el.className = 'toast toast-' + (type || 'info');
    const text = document.createElement('div');
    text.className = 'toast-text';
    text.textContent = String(message === null || message === undefined ? '' : message);
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'toast-close';
    closeBtn.setAttribute('aria-label', '关闭提示');
    closeBtn.textContent = '×';
    const remove = () => {
      if (el.parentNode) el.parentNode.removeChild(el);
    };
    closeBtn.addEventListener('click', remove);
    el.appendChild(text);
    el.appendChild(closeBtn);
    dom.toastRoot.appendChild(el);
    while (dom.toastRoot.children.length > 6) {
      dom.toastRoot.removeChild(dom.toastRoot.firstChild);
    }
    if (timeout !== 0) {
      setTimeout(remove, timeout || 3800);
    }
  }

  function handleError(context, err) {
    const message = errMsg(err);
    if (!message) return;
    const fullText = context ? `${context}：${message}` : message;
    if (message.indexOf('\n') >= 0 || fullText.length > 110) {
      openModal({
        title: '操作未完成',
        width: 580,
        bodyHtml:
          `<div class="confirm-text"><p>${esc(context || '操作失败')}</p>` +
          `<div class="path-box pre-line">${esc(message)}</div></div>`,
        footerButtons: [{ label: '知道了', variant: 'primary' }],
      });
    } else {
      showToast('error', fullText, 8000);
    }
  }

  function closeModal(entry) {
    if (!entry || entry.closed) return;
    entry.closed = true;
    const idx = modalStack.indexOf(entry);
    if (idx >= 0) modalStack.splice(idx, 1);
    if (entry.overlay && entry.overlay.parentNode) {
      entry.overlay.parentNode.removeChild(entry.overlay);
    }
  }

  function openModal(options) {
    const opts = options || {};
    const overlay = document.createElement('div');
    overlay.className = 'modal-backdrop';
    const modal = document.createElement('div');
    modal.className = 'modal' + (opts.className ? ' ' + opts.className : '');
    if (opts.width) {
      const w = Number(opts.width);
      if (Number.isFinite(w) && w > 0) modal.style.maxWidth = `${w}px`;
    }
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modalSeq += 1;
    const titleId = `modal-title-${modalSeq}`;
    modal.setAttribute('aria-labelledby', titleId);

    const head = document.createElement('div');
    head.className = 'modal-head';
    const titleEl = document.createElement('h2');
    titleEl.className = 'modal-title';
    titleEl.id = titleId;
    titleEl.textContent = opts.title || '';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'modal-close';
    closeBtn.setAttribute('aria-label', '关闭弹窗');
    closeBtn.textContent = '×';
    head.appendChild(titleEl);
    head.appendChild(closeBtn);

    const body = document.createElement('div');
    body.className = 'modal-body';
    if (opts.bodyHtml) body.innerHTML = opts.bodyHtml;

    const footer = document.createElement('div');
    footer.className = 'modal-foot';

    const entry = {
      overlay,
      api: null,
      dismissible: opts.dismissible !== false,
      closed: false,
    };

    const api = {
      overlay,
      modal,
      body,
      footer,
      close: () => closeModal(entry),
    };
    entry.api = api;

    const buttons = Array.isArray(opts.footerButtons) ? opts.footerButtons : [];
    buttons.forEach((spec) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn' + (spec.variant ? ' btn-' + spec.variant : '');
      if (spec.id) b.id = spec.id;
      b.textContent = spec.label || '确定';
      if (spec.disabled) b.disabled = true;
      b.addEventListener('click', async () => {
        if (b.dataset.busy === '1') return;
        b.dataset.busy = '1';
        b.disabled = true;
        let shouldClose = spec.closeOnClick !== false;
        try {
          if (typeof spec.onClick === 'function') {
            const res = await spec.onClick(api);
            if (res === false) shouldClose = false;
          }
        } catch (err) {
          shouldClose = false;
          handleError(spec.errorTitle || '操作失败', err);
        } finally {
          if (!entry.closed) {
            b.dataset.busy = '';
            b.disabled = false;
          }
        }
        if (shouldClose && !entry.closed) api.close();
      });
      footer.appendChild(b);
    });
    if (!footer.childNodes.length) footer.classList.add('hidden');

    modal.appendChild(head);
    modal.appendChild(body);
    modal.appendChild(footer);
    overlay.appendChild(modal);

    overlay.addEventListener('mousedown', (e) => {
      if (e.target === overlay && entry.dismissible && !entry.closed) {
        api.close();
      }
    });
    closeBtn.addEventListener('click', () => {
      if (!entry.closed) api.close();
    });

    dom.modalRoot.appendChild(overlay);
    modalStack.push(entry);

    if (typeof opts.onMount === 'function') {
      try {
        opts.onMount(api);
      } catch (err) {
        handleError('弹窗初始化失败', err);
      }
    }

    const focusTarget = modal.querySelector(
      'input:not([type="hidden"]):not([disabled]), textarea:not([disabled]), select:not([disabled]), button:not([disabled])'
    );
    if (focusTarget) {
      try {
        focusTarget.focus();
      } catch (_) {
        // 忽略聚焦失败
      }
    }
    return api;
  }

  function confirmModal(opts) {
    const options = opts || {};
    const bodyParts = [];
    if (options.message) {
      bodyParts.push(`<p>${multilineHtml(options.message)}</p>`);
    }
    if (options.bodyHtml) bodyParts.push(options.bodyHtml);
    return openModal({
      title: options.title || '请确认',
      width: options.width || 500,
      bodyHtml: `<div class="confirm-text">${bodyParts.join('')}</div>`,
      footerButtons: [
        { label: options.cancelLabel || '取消', variant: 'ghost' },
        {
          label: options.confirmLabel || '确认',
          variant: options.danger === false ? 'primary' : 'danger',
          onClick: async (api) => {
            if (typeof options.onConfirm !== 'function') return true;
            return await options.onConfirm(api);
          },
        },
      ],
    });
  }

  function showValidationErrorsModal(title, errors) {
    const list = (errors || []).map((e) => `<li>${esc(e)}</li>`).join('');
    openModal({
      title: title || '保存前检查未通过',
      width: 580,
      bodyHtml:
        `<div class="confirm-text"><p>请先修正以下问题后再保存：</p>` +
        `<div class="form-error-box"><ul>${list}</ul></div></div>`,
      footerButtons: [{ label: '知道了', variant: 'primary' }],
    });
  }

  function showPathModal(title, path) {
    openModal({
      title: title || '导出完成',
      width: 640,
      bodyHtml:
        `<div class="confirm-text"><p>文件已写入以下路径：</p></div>` +
        `<div class="path-box" id="export-path-box"></div>`,
      footerButtons: [
        {
          label: '打开配置目录',
          variant: 'ghost',
          closeOnClick: false,
          onClick: async () => {
            try {
              await Bridge.invoke('open_config_dir', {});
            } catch (err) {
              handleError('打开配置目录失败', err);
            }
          },
        },
        { label: '关闭', variant: 'primary' },
      ],
      onMount: (api) => {
        const box = api.body.querySelector('#export-path-box');
        if (box) box.textContent = String(path || '');
      },
    });
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modalStack.length > 0) {
      const top = modalStack[modalStack.length - 1];
      if (top.dismissible) {
        e.preventDefault();
        top.api.close();
      }
    }
  });

  // ---------------------------------------------------------------------------
  // 草稿管理
  // ---------------------------------------------------------------------------

  function ensureWordsShape(words) {
    const obj = words && typeof words === 'object' ? words : {};
    WORD_TABS.forEach((t) => {
      if (!Array.isArray(obj[t.key])) obj[t.key] = [];
    });
    return obj;
  }

  function resetDraft(section) {
    if (!state.payload) return;
    if (section === 'prizes') {
      state.drafts.prizes = Array.isArray(state.payload.prizes) ? cloneData(state.payload.prizes) : [];
    } else if (section === 'settings') {
      state.drafts.settings = cloneData(state.payload.settings || {});
      state.ui.fieldErrors = {};
    } else if (section === 'words') {
      state.drafts.words = ensureWordsShape(cloneData(state.payload.words || {}));
    } else if (section === 'roster') {
      state.drafts.roster = Array.isArray(state.payload.roster) ? cloneData(state.payload.roster) : [];
    } else {
      return;
    }
    state.dirty[section] = false;
  }

  function resetAllDraftsFromPayload() {
    SECTIONS.forEach((s) => resetDraft(s));
  }

  function markDirty(section) {
    if (Object.prototype.hasOwnProperty.call(state.dirty, section)) {
      state.dirty[section] = true;
    }
  }

  function anyDirty() {
    return SECTIONS.some((s) => !!state.dirty[s]);
  }

  function dirtySections() {
    return SECTIONS.filter((s) => !!state.dirty[s]);
  }

  function pageDirty(page) {
    if (page === 'prizes') return !!state.dirty.prizes;
    if (page === 'lottery' || page === 'settings') return !!state.dirty.settings;
    if (page === 'words') return !!state.dirty.words;
    if (page === 'roster') return !!state.dirty.roster;
    return false;
  }

  function sectionsForPage(page) {
    if (page === 'prizes') return ['prizes'];
    if (page === 'lottery' || page === 'settings') return ['settings'];
    if (page === 'words') return ['words'];
    if (page === 'roster') return ['roster'];
    return [];
  }

  function ensureDraftSettings() {
    if (!state.drafts.settings) {
      resetDraft('settings');
    }
    const s = state.drafts.settings || {};
    if (!s.lottery || typeof s.lottery !== 'object') {
      s.lottery = {
        enable_pity: true,
        ssr_pity_threshold: 8,
        ur_pity_threshold: 20,
        allow_repeat_in_batch: true,
        enabled_modes: MODE_LABELS.map((m) => m[0]),
        default_batch_size: 1,
      };
    }
    if (!Array.isArray(s.lottery.enabled_modes)) s.lottery.enabled_modes = [];
    if (!s.games || typeof s.games !== 'object') {
      s.games = {
        number_bomb_min: 1,
        number_bomb_max: 100,
        bomb_pass_min_sec: 15,
        bomb_pass_max_sec: 45,
        idiom_turn_sec: 30,
        charades_round_sec: 60,
        draw_guess_round_sec: 90,
      };
    }
    if (typeof s.event_title !== 'string') s.event_title = '';
    if (typeof s.event_subtitle !== 'string') s.event_subtitle = '';
    if (typeof s.admin_pin !== 'string') s.admin_pin = '';
    if (typeof s.default_muted !== 'boolean') s.default_muted = false;
    if (!Number.isFinite(Number(s.default_volume))) s.default_volume = 0.82;
    return s;
  }

  function ensureDraftWords() {
    if (!state.drafts.words) {
      resetDraft('words');
    }
    return ensureWordsShape(state.drafts.words);
  }

  function ensureDraftRoster() {
    if (!Array.isArray(state.drafts.roster)) {
      state.drafts.roster = Array.isArray(state.payload && state.payload.roster)
        ? cloneData(state.payload.roster)
        : [];
    }
    return state.drafts.roster;
  }

  function setFieldError(key, message) {
    state.ui.fieldErrors[key] = message;
  }

  function clearFieldError(key) {
    delete state.ui.fieldErrors[key];
  }

  function collectFieldErrors() {
    return Object.keys(state.ui.fieldErrors || {}).map((k) => state.ui.fieldErrors[k]);
  }

  function applyPayload(payload, options) {
    if (!payload || typeof payload !== 'object') {
      throw new Error('后端返回的配置数据格式不正确');
    }
    const opts = options || {};
    const resetSections = Array.isArray(opts.resetSections) ? opts.resetSections : [];
    state.payload = payload;
    if (payload.config_dir) state.configDir = payload.config_dir;
    SECTIONS.forEach((section) => {
      if (opts.resetAll || resetSections.indexOf(section) >= 0) {
        resetDraft(section);
      } else if (!state.dirty[section]) {
        resetDraft(section);
      }
    });
  }

  // ---------------------------------------------------------------------------
  // 业务校验（本地预检查，最终以 Rust 校验为准）
  // ---------------------------------------------------------------------------

  function isPrizeDrawable(p) {
    return !!p && !!p.enabled && Number(p.stock) > 0 && Number(p.weight) > 0;
  }

  function validatePrizesLocal(prizes) {
    const errors = [];
    if (!Array.isArray(prizes)) return ['奖品数据格式不正确'];
    const seen = new Set();
    prizes.forEach((p, idx) => {
      const label = `第 ${idx + 1} 项奖品`;
      if (!p || typeof p !== 'object') {
        errors.push(`${label}数据格式不正确`);
        return;
      }
      const id = String(p.id === null || p.id === undefined ? '' : p.id).trim();
      if (!id) {
        errors.push(`${label}：奖品 id 不能为空`);
      } else if (seen.has(id)) {
        errors.push(`${label}：奖品 id 重复（${id}）`);
      } else {
        seen.add(id);
      }
      if (!String(p.name === null || p.name === undefined ? '' : p.name).trim()) {
        errors.push(`${label}：奖品名称不能为空`);
      }
      if (RARITIES.indexOf(p.rarity) < 0) {
        errors.push(`${label}：稀有度必须是 R / SR / SSR / UR`);
      }
      const numberFields = [
        ['stock', '当前库存'],
        ['initial_stock', '初始库存'],
        ['weight', '权重'],
        ['sort_order', '排序值'],
      ];
      numberFields.forEach(([field, name]) => {
        if (!Number.isInteger(p[field]) || p[field] < 0) {
          errors.push(`${label}：${name}必须是非负整数`);
        }
      });
    });
    return errors;
  }

  function validateSettingsLocal(s) {
    const errors = [];
    if (!s || typeof s !== 'object') return ['设置数据缺失'];
    if (!String(s.event_title === null || s.event_title === undefined ? '' : s.event_title).trim()) {
      errors.push('活动标题不能为空');
    }
    const vol = Number(s.default_volume);
    if (!Number.isFinite(vol) || vol < 0 || vol > 1) {
      errors.push('默认音量必须在 0 到 1 之间');
    }
    const l = s.lottery || {};
    const ssr = Number(l.ssr_pity_threshold);
    const ur = Number(l.ur_pity_threshold);
    const ssrValid = Number.isInteger(ssr) && ssr >= 1;
    const urValid = Number.isInteger(ur) && ur >= 1;
    if (!ssrValid) errors.push('SSR 保底阈值必须是大于等于 1 的整数');
    if (!urValid) errors.push('UR 保底阈值必须是大于等于 1 的整数');
    if (ssrValid && urValid && ur < ssr) {
      errors.push('UR 保底阈值必须大于等于 SSR 保底阈值');
    }
    if ([1, 5, 10].indexOf(Number(l.default_batch_size)) < 0) {
      errors.push('默认连抽档位只能是 1、5 或 10');
    }
    const modes = Array.isArray(l.enabled_modes) ? l.enabled_modes : [];
    const validModes = [];
    modes.forEach((m) => {
      if (MODE_MAP.has(m) && validModes.indexOf(m) < 0) validModes.push(m);
    });
    if (!validModes.length) {
      errors.push('至少需要启用 1 个抽奖玩法');
    }
    const g = s.games || {};
    const gameChecks = [];
    GAME_FIELDS.forEach((f) => {
      const v = g[f.key];
      if (!Number.isInteger(v) || v < 0) {
        errors.push(`${f.label}必须是非负整数`);
        gameChecks.push(false);
      } else {
        gameChecks.push(true);
      }
    });
    if (Number.isInteger(g.number_bomb_min) && Number.isInteger(g.number_bomb_max)) {
      if (g.number_bomb_min >= g.number_bomb_max) {
        errors.push('数字雷最小值必须小于最大值');
      }
    }
    if (Number.isInteger(g.bomb_pass_min_sec)) {
      if (g.bomb_pass_min_sec < 5) {
        errors.push('击鼓传福最短时间不能少于 5 秒');
      }
    }
    if (Number.isInteger(g.bomb_pass_min_sec) && Number.isInteger(g.bomb_pass_max_sec)) {
      if (g.bomb_pass_min_sec >= g.bomb_pass_max_sec) {
        errors.push('击鼓传福最长时间必须大于最短时间');
      }
    }
    if (Number.isInteger(g.idiom_turn_sec) && g.idiom_turn_sec <= 0) {
      errors.push('成语飞花令回合时长必须大于 0');
    }
    if (Number.isInteger(g.charades_round_sec) && g.charades_round_sec <= 0) {
      errors.push('你比我猜回合时长必须大于 0');
    }
    if (Number.isInteger(g.draw_guess_round_sec) && g.draw_guess_round_sec <= 0) {
      errors.push('画笔接力回合时长必须大于 0');
    }
    return errors;
  }

  function collectSettingsLocalErrors() {
    const draft = ensureDraftSettings();
    const errors = validateSettingsLocal(draft);
    collectFieldErrors().forEach((msg) => {
      if (errors.indexOf(msg) < 0) errors.push(msg);
    });
    return errors;
  }

  function lotteryLocalErrors() {
    return collectSettingsLocalErrors().filter((msg) => /保底|阈值|玩法|连抽/.test(msg));
  }

  function validateWordsLocal(words) {
    const errors = [];
    if (!words || typeof words !== 'object') return ['词库数据缺失'];
    WORD_TABS.forEach((meta) => {
      const list = words[meta.key];
      if (!Array.isArray(list)) {
        errors.push(`${meta.label}：数据格式不正确`);
        return;
      }
      if (meta.kind === 'plain') {
        list.forEach((item, idx) => {
          if (!String(item === null || item === undefined ? '' : item).trim()) {
            errors.push(`${meta.label} 第 ${idx + 1} 条为空`);
          }
        });
        return;
      }
      list.forEach((item, idx) => {
        const label = `${meta.label} 第 ${idx + 1} 条`;
        if (!item || typeof item !== 'object') {
          errors.push(`${label}数据格式不正确`);
          return;
        }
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
      if (!m || typeof m !== 'object') {
        errors.push(`${label}数据格式不正确`);
        return;
      }
      const id = String(m.id === null || m.id === undefined ? '' : m.id).trim();
      if (!id) {
        errors.push(`${label}：学号/ID 不能为空`);
      } else if (seen.has(id)) {
        errors.push(`${label}：学号/ID 重复（${id}）`);
      } else {
        seen.add(id);
      }
      if (!String(m.name === null || m.name === undefined ? '' : m.name).trim()) {
        errors.push(`${label}：姓名不能为空`);
      }
      if (!Number.isInteger(m.won_count) || m.won_count < 0) {
        errors.push(`${label}：已中奖次数必须是非负整数`);
      }
    });
    return errors;
  }

  function wordItemText(meta, item) {
    if (meta.kind === 'plain') return String(item === null || item === undefined ? '' : item);
    const o = item && typeof item === 'object' ? item : {};
    if (meta.kind === 'quiz') return [o.question, o.answer, o.category].join(' ');
    if (meta.kind === 'emoji') return [o.clue, o.answer, o.hint, o.category].join(' ');
    if (meta.kind === 'wyr') return [o.option_a, o.option_b, o.tag].join(' ');
    return '';
  }

  // ---------------------------------------------------------------------------
  // 顶部状态条 / 导航 / 横幅
  // ---------------------------------------------------------------------------

  function renderTopbar() {
    if (dom.configPath) {
      const text = state.configDir || (state.payload && state.payload.config_dir) || '—';
      dom.configPath.textContent = text;
      dom.configPath.title = text;
    }
    renderValidationBadge();
  }

  function validationCounts() {
    const v = state.validation;
    if (!v) return { known: false, errors: 0, warnings: 0, ok: false };
    const errors = Array.isArray(v.errors) ? v.errors.length : 0;
    const warnings = Array.isArray(v.warnings) ? v.warnings.length : 0;
    return {
      known: true,
      errors,
      warnings,
      ok: !!v.ok && errors === 0,
    };
  }

  function renderValidationBadge() {
    if (!dom.btnValidation || !dom.validationText) return;
    const c = validationCounts();
    let cls = 'validation-badge is-neutral';
    let text = '校验中…';
    if (c.known) {
      if (!c.ok || c.errors > 0) {
        cls = 'validation-badge is-error';
        const errCount = c.errors > 0 ? c.errors : 1;
        text = `校验失败 · ${errCount} 错误${c.warnings > 0 ? ` / ${c.warnings} 警告` : ''}`;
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

  function renderNav() {
    if (!dom.nav) return;
    dom.nav.querySelectorAll('.nav-item').forEach((btn) => {
      const page = btn.dataset.page;
      const active = page === state.activePage;
      btn.classList.toggle('is-active', active);
      if (active) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
      const badge = btn.querySelector('.nav-dirty');
      if (badge) badge.hidden = !pageDirty(page);
    });
  }

  function draftBannerText(page) {
    switch (page) {
      case 'prizes':
        return '奖品池草稿有未保存修改，点击“保存并同步”后写入磁盘。';
      case 'lottery':
      case 'settings':
        return '设置草稿有未保存修改（“抽奖规则与模式”和“全局设置”共用一份设置草稿），保存后生效。';
      case 'words':
        return '词库草稿有未保存修改，点击“保存词库”后写入磁盘。';
      case 'roster':
        return '名单草稿有未保存修改，点击“保存名单”后写入磁盘。';
      default:
        return '本页有未保存修改。';
    }
  }

  function discardLabelForPage(page) {
    if (page === 'prizes') return '放弃奖品草稿';
    if (page === 'lottery' || page === 'settings') return '放弃设置草稿';
    if (page === 'words') return '放弃词库草稿';
    if (page === 'roster') return '放弃名单草稿';
    return '放弃草稿';
  }

  function renderBanners() {
    if (!state.payload) return;
    const dirty = pageDirty(state.activePage);
    if (dom.draftBanner) {
      dom.draftBanner.classList.toggle('hidden', !dirty);
      if (dirty) {
        if (dom.draftBannerText) dom.draftBannerText.textContent = draftBannerText(state.activePage);
        if (dom.discardDraftBtn) dom.discardDraftBtn.textContent = discardLabelForPage(state.activePage);
      }
    }
    const extPending = !!state.externalSignature && state.externalSignature !== state.signature;
    const showExternal =
      extPending &&
      anyDirty() &&
      state.externalDismissedSignature !== state.externalSignature;
    if (dom.externalBanner) dom.externalBanner.classList.toggle('hidden', !showExternal);
  }

  function refreshChrome() {
    renderTopbar();
    renderNav();
    renderBanners();
  }

  // ---------------------------------------------------------------------------
  // 通用页面头部 / 校验问题渲染
  // ---------------------------------------------------------------------------

  function pageHeader(title, subtitle, actionsHtml) {
    return `<div class="page-head">
      <div class="page-head-main">
        <h1 class="page-title">${esc(title)}</h1>
        <p class="page-subtitle">${esc(subtitle)}</p>
      </div>
      ${actionsHtml ? `<div class="page-actions">${actionsHtml}</div>` : ''}
    </div>`;
  }

  function validationDetails(v) {
    if (!v) return [];
    if (Array.isArray(v.details) && v.details.length) return v.details;
    const out = [];
    (Array.isArray(v.errors) ? v.errors : []).forEach((m) =>
      out.push({ severity: 'error', page: 'overview', file: '', field: '', message: m })
    );
    (Array.isArray(v.warnings) ? v.warnings : []).forEach((m) =>
      out.push({ severity: 'warning', page: 'overview', file: '', field: '', message: m })
    );
    return out;
  }

  function issueTarget(issue) {
    const page = String((issue && issue.page) || 'overview');
    switch (page) {
      case 'settings':
        return { page: 'settings', sub: '', label: '全局设置' };
      case 'lottery':
        return { page: 'lottery', sub: '', label: '抽奖规则' };
      case 'prizes':
        return { page: 'prizes', sub: '', label: '奖品池' };
      case 'words':
        return { page: 'words', sub: '', label: '词库与题库' };
      case 'roster':
        return { page: 'roster', sub: '', label: '班级名单' };
      case 'history':
        return { page: 'records', sub: 'history', label: '中奖记录' };
      case 'blessings':
        return { page: 'records', sub: 'blessings', label: '祈愿审核' };
      default:
        return { page: 'overview', sub: '', label: '总览' };
    }
  }

  function issueRowHtml(issue) {
    const sev = issue && issue.severity === 'error' ? 'error' : 'warning';
    const target = issueTarget(issue);
    const locParts = [];
    if (issue && issue.file) locParts.push(issue.file);
    if (issue && issue.field) locParts.push(issue.field);
    return `<div class="issue-row issue-${sev}">
      <span class="issue-sev">${sev === 'error' ? '错误' : '警告'}</span>
      <div class="issue-main">
        <div class="issue-msg">${esc((issue && issue.message) || '')}</div>
        ${locParts.length ? `<div class="issue-loc">${esc(locParts.join(' · '))}</div>` : ''}
      </div>
      <button class="btn btn-xs" type="button" data-action="jump-issue" data-vpage="${esc(
        (issue && issue.page) || 'overview'
      )}" data-field="${esc((issue && issue.field) || '')}">前往${esc(target.label)}</button>
    </div>`;
  }

  function jumpFromIssueData(vpage, field) {
    const vp = String(vpage || 'overview');
    if (vp === 'words' && field) {
      const key = String(field).split(/[.[]/)[0];
      if (WORD_META[key]) state.ui.wordsTab = key;
    }
    const target = issueTarget({ page: vp });
    if (target.sub) state.ui.recordsTab = target.sub;
    navigateTo(target.page);
  }

  // ---------------------------------------------------------------------------
  // 页面切换 / 整体渲染
  // ---------------------------------------------------------------------------

  function navigateTo(page) {
    if (!PAGE_TITLES[page]) return;
    state.activePage = page;
    if (dom.contentArea) dom.contentArea.scrollTop = 0;
    if (page === 'settings') {
      // 先用当前缓存渲染；读取完成后自动重绘，避免停留在“正在读取备份列表…”。
      refreshBackups({ render: true });
    }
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
    if (!state.payload || !state.unlocked) return;
    switch (state.activePage) {
      case 'overview':
        renderOverview();
        break;
      case 'prizes':
        renderPrizes();
        break;
      case 'lottery':
        renderLottery();
        break;
      case 'words':
        renderWords();
        break;
      case 'roster':
        renderRoster();
        break;
      case 'records':
        renderRecords();
        break;
      case 'settings':
        renderSettings();
        break;
      default:
        state.activePage = 'overview';
        renderOverview();
        break;
    }
  }

  // ---------------------------------------------------------------------------
  // 总览与校验
  // ---------------------------------------------------------------------------

  function wordTotalCount(words) {
    const obj = words && typeof words === 'object' ? words : {};
    let total = 0;
    WORD_TABS.forEach((t) => {
      if (Array.isArray(obj[t.key])) total += obj[t.key].length;
    });
    return total;
  }

  function renderOverview() {
    const p = state.payload;
    const prizes = Array.isArray(p.prizes) ? p.prizes : [];
    const history = Array.isArray(p.history) ? p.history : [];
    const roster = Array.isArray(p.roster) ? p.roster : [];
    const blessings = Array.isArray(p.blessings) ? p.blessings : [];
    const settings = p.settings || {};
    const lottery = settings.lottery || {};
    const st = p.state || {};

    const stockTotal = prizes.reduce((sum, x) => sum + (Number(x.stock) || 0), 0);
    const initialTotal = prizes.reduce((sum, x) => sum + (Number(x.initial_stock) || 0), 0);
    const drawableCount = prizes.filter(isPrizeDrawable).length;
    const validWins = history.filter((h) => !h.undone).length;
    const undoneWins = history.length - validWins;
    const ssrThreshold = Number.isInteger(lottery.ssr_pity_threshold)
      ? lottery.ssr_pity_threshold
      : 0;
    const urThreshold = Number.isInteger(lottery.ur_pity_threshold) ? lottery.ur_pity_threshold : 0;
    const sinceSsr = Number.isInteger(st.pity_since_ssr) ? st.pity_since_ssr : 0;
    const sinceUr = Number.isInteger(st.pity_since_ur) ? st.pity_since_ur : 0;
    const ssrLeft = Math.max(0, ssrThreshold - sinceSsr);
    const urLeft = Math.max(0, urThreshold - sinceUr);
    const wordCount = wordTotalCount(p.words);
    const rosterCount = roster.length;
    const excludedCount = roster.filter((m) => m.excluded).length;
    const pendingBlessings = blessings.filter((b) => !b.approved).length;
    const approvedBlessings = blessings.length - pendingBlessings;

    const kpiCards = [
      `<div class="kpi-card">
        <div class="kpi-label">奖品种数</div>
        <div class="kpi-value">${esc(String(prizes.length))}</div>
        <div class="kpi-sub">${esc(String(drawableCount))} 种当前可抽</div>
      </div>`,
      `<div class="kpi-card">
        <div class="kpi-label">剩余总库存</div>
        <div class="kpi-value">${esc(String(stockTotal))}</div>
        <div class="kpi-sub">初始总库存 ${esc(String(initialTotal))}</div>
      </div>`,
      `<div class="kpi-card">
        <div class="kpi-label">有效中奖份数</div>
        <div class="kpi-value">${esc(String(validWins))}</div>
        <div class="kpi-sub">已撤销 ${esc(String(undoneWins))} 条</div>
      </div>`,
      `<div class="kpi-card">
        <div class="kpi-label">距 SSR / UR 保底剩余抽数</div>
        <div class="kpi-duo">
          <span class="kpi-duo-item"><span class="kpi-duo-label">SSR</span><span class="kpi-duo-value">${esc(
            String(ssrLeft)
          )}</span><span class="kpi-duo-unit">抽</span></span>
          <span class="kpi-duo-item"><span class="kpi-duo-label">UR</span><span class="kpi-duo-value">${esc(
            String(urLeft)
          )}</span><span class="kpi-duo-unit">抽</span></span>
        </div>
        <div class="kpi-sub">已累计 SSR ${esc(String(sinceSsr))} / UR ${esc(
        String(sinceUr)
      )}${lottery.enable_pity === false ? ' · 保底已关闭' : ''}</div>
      </div>`,
      `<div class="kpi-card">
        <div class="kpi-label">词库总条数</div>
        <div class="kpi-value">${esc(String(wordCount))}</div>
        <div class="kpi-sub">${esc(String(WORD_TABS.length))} 个子题库</div>
      </div>`,
      `<div class="kpi-card">
        <div class="kpi-label">名单人数</div>
        <div class="kpi-value">${esc(String(rosterCount))}</div>
        <div class="kpi-sub">已排除 ${esc(String(excludedCount))} 人</div>
      </div>`,
      `<div class="kpi-card">
        <div class="kpi-label">祈愿待审数</div>
        <div class="kpi-value">${esc(String(pendingBlessings))}</div>
        <div class="kpi-sub">共 ${esc(String(blessings.length))} 条 · 已展示 ${esc(
        String(approvedBlessings)
      )} 条</div>
      </div>`,
    ].join('');

    const guides = [];
    if (!prizes.length) {
      guides.push(
        `<div class="guide-row"><span>奖品池为空，先配置奖品、库存与权重，抽奖才能开始。</span><button class="btn btn-sm btn-primary" type="button" data-action="jump-issue" data-vpage="prizes" data-field="">前往奖品池</button></div>`
      );
    } else if (!drawableCount) {
      guides.push(
        `<div class="guide-row"><span>当前没有“启用 + 库存 &gt; 0 + 权重 &gt; 0”的奖品，抽奖会提示奖池已抽空。</span><button class="btn btn-sm btn-primary" type="button" data-action="jump-issue" data-vpage="prizes" data-field="">前往奖品池</button></div>`
      );
    }
    if (!rosterCount) {
      guides.push(
        `<div class="guide-row"><span>还没有班级名单，导入名单后可用于随机抽同学。</span><button class="btn btn-sm" type="button" data-action="jump-issue" data-vpage="roster" data-field="">前往班级名单</button></div>`
      );
    }
    if (!wordCount) {
      guides.push(
        `<div class="guide-row"><span>词库为空，请补充题目、词条与祈愿预设。</span><button class="btn btn-sm" type="button" data-action="jump-issue" data-vpage="words" data-field="">前往词库与题库</button></div>`
      );
    }

    const guidesCard = guides.length
      ? `<div class="card">
          <div class="card-head"><div><h2 class="card-title">下一步引导</h2><p class="card-sub">按提示补齐配置后，可在大屏端直接使用。</p></div></div>
          <div class="card-body"><div class="guide-list">${guides.join('')}</div></div>
        </div>`
      : '';

    const v = state.validation;
    const counts = validationCounts();
    let chipHtml = '<span class="chip chip-neutral">尚未校验</span>';
    if (counts.known) {
      if (!counts.ok || counts.errors > 0) {
        chipHtml = `<span class="chip chip-error">${esc(String(counts.errors || 1))} 错误${
          counts.warnings > 0 ? ` · ${esc(String(counts.warnings))} 警告` : ''
        }</span>`;
      } else if (counts.warnings > 0) {
        chipHtml = `<span class="chip chip-warn">通过 · ${esc(String(counts.warnings))} 警告</span>`;
      } else {
        chipHtml = '<span class="chip chip-ok">校验通过</span>';
      }
    }
    let reportHtml = '';
    if (!v) {
      reportHtml =
        '<div class="empty-state small">尚未获取校验结果，点击页面右上角“重新校验”。</div>';
    } else {
      const details = validationDetails(v);
      if (!details.length) {
        reportHtml = '<div class="empty-state small">配置校验通过，没有发现错误或警告。</div>';
      } else {
        reportHtml = `<div class="issue-list">${details.map(issueRowHtml).join('')}</div>`;
      }
    }

    dom.pageRoot.innerHTML = `
      ${pageHeader(
        '总览与校验',
        '查看配置规模、库存与保底进度，以及最近一次 Rust 校验结果。',
        `<button class="btn btn-sm" type="button" data-action="overview-validate">重新校验</button>`
      )}
      <div class="kpi-grid">${kpiCards}</div>
      ${guidesCard}
      <div class="card">
        <div class="card-head">
          <div><h2 class="card-title">校验报告</h2><p class="card-sub">以 Rust 校验结果为准；点击“前往”可直接跳到对应配置页。</p></div>
          <div class="page-actions">${chipHtml}</div>
        </div>
        <div class="card-body">${reportHtml}</div>
      </div>
    `;
  }

  function openValidationReportModal() {
    const v = state.validation;
    const details = v ? validationDetails(v) : [];
    const counts = validationCounts();
    let summary = '尚未获取校验结果。';
    if (v) {
      if (!counts.ok || counts.errors > 0) {
        summary = `发现 ${counts.errors || 1} 个错误、${counts.warnings} 个警告。`;
      } else if (counts.warnings > 0) {
        summary = `配置通过，但有 ${counts.warnings} 个警告。`;
      } else {
        summary = '配置通过，没有发现错误或警告。';
      }
    }
    const listHtml = v
      ? details.length
        ? `<div class="issue-list">${details.map(issueRowHtml).join('')}</div>`
        : '<div class="empty-state small">配置校验通过，没有发现错误或警告。</div>'
      : '<div class="empty-state small">尚未获取校验结果。</div>';
    openModal({
      title: '配置校验报告',
      width: 820,
      bodyHtml: `<div class="confirm-text"><p>${esc(summary)}</p></div>${listHtml}`,
      footerButtons: [
        {
          label: '重新校验',
          variant: 'ghost',
          closeOnClick: false,
          onClick: async (api) => {
            api.close();
            await handleValidateNow(true);
          },
        },
        { label: '关闭', variant: 'primary' },
      ],
      onMount: (api) => {
        api.body.querySelectorAll('[data-action="jump-issue"]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const vpage = btn.dataset.vpage || '';
            const field = btn.dataset.field || '';
            api.close();
            jumpFromIssueData(vpage, field);
          });
        });
      },
    });
  }

  async function handleValidateNow(openReport) {
    await refreshValidation();
    renderAll();
    if (openReport) {
      openValidationReportModal();
    } else {
      const c = validationCounts();
      let text = '校验完成：配置通过';
      if (!c.ok || c.errors > 0) {
        text = `校验完成：发现 ${c.errors || 1} 个错误、${c.warnings} 个警告`;
      } else if (c.warnings > 0) {
        text = `校验完成：通过，但有 ${c.warnings} 个警告`;
      }
      showToast('info', text);
    }
  }

  // ---------------------------------------------------------------------------
  // 奖品池
  // ---------------------------------------------------------------------------

  function normalizePrizeSort(prizes) {
    if (!Array.isArray(prizes)) return;
    prizes.forEach((p, idx) => {
      if (p && typeof p === 'object') p.sort_order = idx + 1;
    });
  }

  function renderPrizes() {
    const draft = Array.isArray(state.drafts.prizes) ? state.drafts.prizes : [];
    let sumWeights = 0;
    draft.forEach((p) => {
      if (isPrizeDrawable(p)) sumWeights += Number(p.weight) || 0;
    });

    let bodyHtml = '';
    if (!draft.length) {
      bodyHtml = `<div class="empty-state">
        <div class="empty-state-title">奖品池为空</div>
        还没有配置奖品。点击“新增奖品”录入名称、稀有度、库存与权重，保存后即可用于抽奖。
        <div><button class="btn btn-sm btn-primary" type="button" data-action="prizes-add">新增奖品</button></div>
      </div>`;
    } else {
      const rows = draft
        .map((p, idx) => {
          const drawable = isPrizeDrawable(p);
          const weight = Number(p.weight) || 0;
          const pct = sumWeights > 0 && drawable ? (weight / sumWeights) * 100 : 0;
          const rarity = RARITIES.indexOf(p.rarity) >= 0 ? p.rarity : 'R';
          const rarityLabel = String(p.rarity === undefined || p.rarity === null ? '' : p.rarity);
          const name = String(p.name === undefined || p.name === null ? '' : p.name);
          const id = String(p.id === undefined || p.id === null ? '' : p.id);
          const group = String(p.group === undefined || p.group === null ? '' : p.group);
          const description = String(
            p.description === undefined || p.description === null ? '' : p.description
          );
          return `<tr>
            <td class="num">${idx + 1}</td>
            <td class="center"><input type="checkbox" data-action="prize-toggle-enabled" data-index="${idx}" ${
            p.enabled ? 'checked' : ''
          } aria-label="启用奖品 ${esc(name)}"></td>
            <td>
              <div class="cell-title">${esc(name || '（未命名）')}</div>
              ${id ? `<div class="cell-sub">ID: ${esc(id)}</div>` : ''}
              ${description ? `<div class="cell-sub">${esc(description)}</div>` : ''}
            </td>
            <td>${group ? esc(group) : '<span class="muted">—</span>'}</td>
            <td><span class="badge rarity-${rarity}">${esc(rarityLabel || '—')}</span></td>
            <td class="num ${drawable ? '' : 'is-dim'}">${esc(String(p.stock ?? 0))}</td>
            <td class="num">${esc(String(p.initial_stock ?? 0))}</td>
            <td class="num ${weight > 0 ? '' : 'is-dim'}">${esc(String(weight))}</td>
            <td class="num ${drawable ? '' : 'is-dim'}" title="单项权重 ÷ 可抽奖品权重合计">${
            drawable ? pct.toFixed(2) + '%' : '0.00%'
          }</td>
            <td class="center"><input type="checkbox" data-action="prize-toggle-batch" data-index="${idx}" ${
            p.allow_in_batch ? 'checked' : ''
          } aria-label="允许连抽 ${esc(name)}"></td>
            <td class="center"><input type="checkbox" data-action="prize-toggle-pity" data-index="${idx}" ${
            p.pity_eligible ? 'checked' : ''
          } aria-label="保底资格 ${esc(name)}"></td>
            <td class="col-actions"><div class="row-actions">
              <button class="btn btn-xs" type="button" data-action="prize-move-up" data-index="${idx}" ${
            idx === 0 ? 'disabled' : ''
          } title="上移">上移</button>
              <button class="btn btn-xs" type="button" data-action="prize-move-down" data-index="${idx}" ${
            idx === draft.length - 1 ? 'disabled' : ''
          } title="下移">下移</button>
              <button class="btn btn-xs" type="button" data-action="prize-edit" data-index="${idx}">编辑</button>
              <button class="btn btn-xs btn-outline-danger" type="button" data-action="prize-delete" data-index="${idx}">删除</button>
            </div></td>
          </tr>`;
        })
        .join('');
      bodyHtml = `<div class="table-wrap">
        <table class="data-table prizes-table">
          <thead><tr>
            <th class="num">#</th><th class="center">启用</th><th>名称</th><th>分组</th><th>稀有度</th>
            <th class="num">当前库存</th><th class="num">初始库存</th><th class="num">权重</th>
            <th class="num">实时概率</th><th class="center">允许连抽</th><th class="center">保底资格</th><th>操作</th>
          </tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      <div class="table-note">可抽奖品（启用 + 库存 &gt; 0 + 权重 &gt; 0）权重合计：${esc(
        String(sumWeights)
      )}；实时概率 = 单项权重 ÷ 合计，其余奖品显示 0.00%。</div>`;
    }

    dom.pageRoot.innerHTML = `
      ${pageHeader(
        '奖品池',
        '管理奖品、库存、权重与排序；概率按“启用 + 库存 > 0 + 权重 > 0”实时重算。',
        `<button class="btn btn-sm" type="button" data-action="prizes-add">新增奖品</button>
         <button class="btn btn-sm" type="button" data-action="prizes-restock">按初始库存补满</button>
         <button class="btn btn-sm btn-primary" type="button" data-action="prizes-save">保存并同步${
           state.dirty.prizes ? ' • 未保存' : ''
         }</button>`
      )}
      ${bodyHtml}
    `;
  }

  function openPrizeModal(index) {
    const arr = state.drafts.prizes;
    if (!Array.isArray(arr)) return;
    const idx = Number(index);
    const isEdit = Number.isInteger(idx) && idx >= 0 && idx < arr.length;
    const base = isEdit
      ? cloneData(arr[idx])
      : {
          id: '',
          name: '',
          rarity: 'R',
          stock: 1,
          initial_stock: 1,
          weight: 10,
          enabled: true,
          group: '',
          description: '',
          allow_in_batch: true,
          pity_eligible: true,
          sort_order: arr.length + 1,
        };
    const rarityOptions = RARITIES.map(
      (r) => `<option value="${r}" ${base.rarity === r ? 'selected' : ''}>${r}</option>`
    ).join('');
    const bodyHtml = `<div class="modal-form">
      <div class="form-grid">
        <div class="field-row">
          <label class="field-label" for="prize-id">奖品 ID（唯一，不能为空）</label>
          <input id="prize-id" class="input" type="text" value="${esc(base.id)}" spellcheck="false" autocomplete="off">
        </div>
        <div class="field-row">
          <label class="field-label" for="prize-name">奖品名称</label>
          <input id="prize-name" class="input" type="text" value="${esc(base.name)}" autocomplete="off">
        </div>
        <div class="field-row">
          <label class="field-label" for="prize-rarity">稀有度</label>
          <select id="prize-rarity" class="select">${rarityOptions}</select>
        </div>
        <div class="field-row">
          <label class="field-label" for="prize-group">分组 / 奖项级别</label>
          <input id="prize-group" class="input" type="text" value="${esc(base.group || '')}" placeholder="如：一等奖 / 特等奖" autocomplete="off">
        </div>
        <div class="field-row">
          <label class="field-label" for="prize-stock">当前库存</label>
          <input id="prize-stock" class="input" type="number" min="0" step="1" value="${esc(String(base.stock ?? 0))}">
        </div>
        <div class="field-row">
          <label class="field-label" for="prize-initial-stock">初始库存</label>
          <input id="prize-initial-stock" class="input" type="number" min="0" step="1" value="${esc(String(base.initial_stock ?? 0))}">
        </div>
        <div class="field-row">
          <label class="field-label" for="prize-weight">权重（&gt; 0 才可抽中）</label>
          <input id="prize-weight" class="input" type="number" min="0" step="1" value="${esc(String(base.weight ?? 0))}">
        </div>
        <div class="field-row">
          <label class="field-label" for="prize-sort-order">排序值</label>
          <input id="prize-sort-order" class="input" type="number" min="0" step="1" value="${esc(String(base.sort_order ?? arr.length + 1))}">
        </div>
      </div>
      <div class="field-row">
        <label class="field-label" for="prize-description">描述（可选）</label>
        <textarea id="prize-description" class="textarea" rows="2">${esc(base.description || '')}</textarea>
      </div>
      <div class="toolbar" style="margin-bottom:4px">
        <label class="check-inline"><input type="checkbox" id="prize-enabled" ${base.enabled ? 'checked' : ''}> 启用</label>
        <label class="check-inline"><input type="checkbox" id="prize-allow-batch" ${base.allow_in_batch ? 'checked' : ''}> 允许连抽</label>
        <label class="check-inline"><input type="checkbox" id="prize-pity" ${base.pity_eligible ? 'checked' : ''}> 保底资格</label>
      </div>
      <p id="prize-form-error" class="form-error hidden"></p>
    </div>`;

    openModal({
      title: isEdit ? `编辑奖品 · ${String(base.name || base.id || '未命名')}` : '新增奖品',
      width: 660,
      bodyHtml,
      footerButtons: [
        { label: '取消', variant: 'ghost' },
        {
          label: isEdit ? '保存修改到草稿' : '添加到草稿',
          variant: 'primary',
          onClick: async (api) => {
            const q = (sel) => api.body.querySelector(sel);
            const id = q('#prize-id').value.trim();
            const name = q('#prize-name').value.trim();
            const rarity = q('#prize-rarity').value;
            const group = q('#prize-group').value.trim();
            const description = q('#prize-description').value.trim();
            const stock = parseNonNegInt(q('#prize-stock').value);
            const initialStock = parseNonNegInt(q('#prize-initial-stock').value);
            const weight = parseNonNegInt(q('#prize-weight').value);
            const sortOrder = parseNonNegInt(q('#prize-sort-order').value);
            const enabled = q('#prize-enabled').checked;
            const allowBatch = q('#prize-allow-batch').checked;
            const pity = q('#prize-pity').checked;
            const errors = [];
            const current = state.drafts.prizes;
            if (!id) errors.push('奖品 ID 不能为空');
            else if (
              current.some(
                (p, i) =>
                  (!isEdit || i !== idx) &&
                  String(p && p.id !== undefined && p.id !== null ? p.id : '').trim() === id
              )
            ) {
              errors.push(`奖品 ID 已存在：${id}`);
            }
            if (!name) errors.push('奖品名称不能为空');
            if (RARITIES.indexOf(rarity) < 0) errors.push('稀有度不合法');
            if (stock === null) errors.push('当前库存必须是非负整数');
            if (initialStock === null) errors.push('初始库存必须是非负整数');
            if (weight === null) errors.push('权重必须是非负整数');
            if (sortOrder === null) errors.push('排序值必须是非负整数');
            const errEl = q('#prize-form-error');
            if (errors.length) {
              errEl.textContent = errors.join('；');
              errEl.classList.remove('hidden');
              return false;
            }
            const next = {
              id,
              name,
              rarity,
              stock,
              initial_stock: initialStock,
              weight,
              enabled,
              group,
              description,
              allow_in_batch: allowBatch,
              pity_eligible: pity,
              sort_order: sortOrder,
            };
            if (isEdit) current[idx] = next;
            else current.push(next);
            markDirty('prizes');
            renderAll();
            showToast('info', isEdit ? '已更新奖品草稿，保存后生效' : '已添加奖品到草稿，保存后生效');
            return true;
          },
        },
      ],
    });
  }

  function movePrize(index, delta) {
    const arr = state.drafts.prizes;
    if (!Array.isArray(arr)) return;
    const i = Number(index);
    const j = i + delta;
    if (!Number.isInteger(i) || j < 0 || j >= arr.length) return;
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
    normalizePrizeSort(arr);
    markDirty('prizes');
    renderAll();
  }

  function confirmDeletePrize(index) {
    const arr = state.drafts.prizes;
    if (!Array.isArray(arr)) return;
    const idx = Number(index);
    const p = arr[idx];
    if (!p) return;
    confirmModal({
      title: '删除奖品草稿',
      message: `确定从奖品草稿中删除「${p.name || p.id || '未命名'}」吗？点击“保存并同步”后才会从磁盘删除。`,
      confirmLabel: '从草稿删除',
      danger: true,
      onConfirm: async () => {
        const cur = state.drafts.prizes;
        if (!Array.isArray(cur) || !cur[idx]) return false;
        cur.splice(idx, 1);
        normalizePrizeSort(cur);
        markDirty('prizes');
        renderAll();
        showToast('info', '已从奖品草稿移除，保存后生效');
        return true;
      },
    });
  }

  async function handleRestockPrizes() {
    const doRestock = async () => {
      try {
        const payload = await Bridge.invoke('restock_prizes', {});
        applyPayload(payload, { resetSections: ['prizes'] });
        await refreshSignature();
        await refreshValidation();
        renderAll();
        showToast('success', '已按初始库存补满所有奖品');
      } catch (err) {
        handleError('补满库存失败', err);
      }
    };
    if (state.dirty.prizes) {
      confirmModal({
        title: '按初始库存补满',
        message:
          '当前奖品池有未保存草稿。补满库存会读取磁盘配置，并用最新磁盘数据覆盖奖品草稿。是否继续？',
        confirmLabel: '放弃草稿并补满',
        danger: true,
        onConfirm: async () => {
          await doRestock();
          return true;
        },
      });
    } else {
      await doRestock();
    }
  }

  async function savePrizesFromDraft() {
    const draft = Array.isArray(state.drafts.prizes) ? state.drafts.prizes : [];
    const errors = validatePrizesLocal(draft);
    if (errors.length) {
      showValidationErrorsModal('奖品池保存前检查未通过', errors);
      return false;
    }
    try {
      const payload = await Bridge.invoke('save_prizes', { prizes: cloneData(draft) });
      applyPayload(payload, { resetSections: ['prizes'] });
      await refreshSignature();
      await refreshValidation();
      renderAll();
      showToast('success', '奖品池已保存并同步');
      return true;
    } catch (err) {
      handleError('保存奖品池失败', err);
      return false;
    }
  }

  // ---------------------------------------------------------------------------
  // 抽奖规则与模式
  // ---------------------------------------------------------------------------

  function thresholdHelpHtml(draft) {
    const l = draft.lottery;
    const ssr = Number(l.ssr_pity_threshold);
    const ur = Number(l.ur_pity_threshold);
    const ssrMax = Math.max(60, Number.isFinite(ssr) ? ssr : 8, Number.isFinite(ur) ? ur : 20);
    const urMax = Math.max(120, Number.isFinite(ur) ? ur : 20, ssrMax);
    return { ssrMatched: ssr, urMatched: ur, ssrMax, urMax };
  }

  function renderLottery() {
    const s = ensureDraftSettings();
    const l = s.lottery;
    const st = state.payload.state || {};
    const modes = Array.isArray(l.enabled_modes) ? l.enabled_modes : [];
    const { ssrMatched, urMatched, ssrMax, urMax } = thresholdHelpHtml(s);

    const modeCards = MODE_LABELS.map(([key, label]) => {
      const on = modes.indexOf(key) >= 0;
      return `<label class="mode-card ${on ? 'is-on' : ''}">
        <input type="checkbox" data-action="lottery-mode" data-mode="${key}" ${on ? 'checked' : ''}>
        <span class="mode-card-main">
          <span class="mode-card-title">${esc(label)}</span>
          <span class="mode-card-sub">${esc(key)}</span>
        </span>
      </label>`;
    }).join('');

    const batchRadio = [1, 5, 10]
      .map(
        (n) => `<label class="check-inline">
          <input type="radio" name="lottery-batch" data-action="lottery-batch" value="${n}" ${
          Number(l.default_batch_size) === n ? 'checked' : ''
        }> ${n} 连抽
        </label>`
      )
      .join('');

    const prizesDraft = Array.isArray(state.drafts.prizes) ? state.drafts.prizes : [];
    const totals = { R: 0, SR: 0, SSR: 0, UR: 0 };
    let totalWeight = 0;
    prizesDraft.forEach((p) => {
      if (!isPrizeDrawable(p)) return;
      const r = RARITIES.indexOf(p.rarity) >= 0 ? p.rarity : 'R';
      const w = Number(p.weight) || 0;
      totals[r] += w;
      totalWeight += w;
    });
    const probRows = RARITIES.map((r) => {
      const pct = totalWeight > 0 ? (totals[r] / totalWeight) * 100 : 0;
      return `<div class="prob-row">
        <span class="prob-label"><span class="badge rarity-${r}">${r}</span></span>
        <div class="prob-bar" aria-hidden="true"><div class="prob-bar-fill prob-fill-${r}" style="width:${pct.toFixed(
        2
      )}%"></div></div>
        <span class="prob-value">${pct.toFixed(2)}%</span>
        <span class="prob-weight">权重 ${esc(String(totals[r]))}</span>
      </div>`;
    }).join('');

    dom.pageRoot.innerHTML = `
      ${pageHeader(
        '抽奖规则与模式',
        '控制大屏端可用的抽奖玩法、默认连抽档位、同批重复与保底阈值。',
        `<button class="btn btn-sm btn-primary" type="button" data-action="settings-save">保存抽奖规则${
          state.dirty.settings ? ' • 未保存' : ''
        }</button>`
      )}
      <div class="card">
        <div class="card-head">
          <div><h2 class="card-title">抽奖玩法开关</h2><p class="card-sub">至少需要保留 1 个玩法；关闭最后一个会被界面阻止。</p></div>
          <div class="page-actions">${state.dirty.settings ? '<span class="chip chip-warn">草稿未保存</span>' : ''}</div>
        </div>
        <div class="card-body">
          <div class="mode-grid">${modeCards}</div>
        </div>
      </div>
      <div class="two-col">
        <div class="card">
          <div class="card-head"><div><h2 class="card-title">默认抽奖行为</h2></div></div>
          <div class="card-body">
            <div class="field-row">
              <span class="field-label">默认连抽档位</span>
              <div class="toolbar" style="margin-bottom:0">${batchRadio}</div>
            </div>
            <div class="field-row">
              <label class="check-inline"><input type="checkbox" data-action="lottery-repeat" ${
                l.allow_repeat_in_batch ? 'checked' : ''
              }> 允许同批重复中同一个奖品</label>
              <p class="form-hint">关闭后，同一批连抽中每个奖品最多出现一次（剩余候选不足时后端会给出提示）。</p>
            </div>
            <div class="field-row">
              <label class="check-inline"><input type="checkbox" data-action="lottery-pity" ${
                l.enable_pity ? 'checked' : ''
              }> 启用保底机制</label>
              <p class="form-hint">启用后，达到阈值会优先从可保底且有库存的 SSR/UR 奖池中抽取。</p>
            </div>
          </div>
        </div>
        <div class="card">
          <div class="card-head"><div><h2 class="card-title">保底阈值</h2><p class="card-sub">要求 UR 阈值 ≥ SSR 阈值 ≥ 1。</p></div></div>
          <div class="card-body">
            <div class="range-row">
              <label class="range-label" for="lottery-ssr-range">SSR 保底阈值</label>
              <input id="lottery-ssr-range" class="range-slider" type="range" min="1" max="${ssrMax}" step="1" value="${esc(
      String(Number.isFinite(ssrMatched) ? ssrMatched : 8)
    )}" data-action="lottery-threshold" data-threshold="ssr" data-kind="range">
              <input class="input range-number" type="number" min="1" step="1" value="${esc(
                String(l.ssr_pity_threshold ?? 8)
              )}" data-action="lottery-threshold" data-threshold="ssr" data-kind="number" aria-label="SSR 保底阈值数字">
              <span class="range-unit">抽</span>
            </div>
            <div class="range-row">
              <label class="range-label" for="lottery-ur-range">UR 保底阈值</label>
              <input id="lottery-ur-range" class="range-slider" type="range" min="1" max="${urMax}" step="1" value="${esc(
      String(Number.isFinite(urMatched) ? urMatched : 20)
    )}" data-action="lottery-threshold" data-threshold="ur" data-kind="range">
              <input class="input range-number" type="number" min="1" step="1" value="${esc(
                String(l.ur_pity_threshold ?? 20)
              )}" data-action="lottery-threshold" data-threshold="ur" data-kind="number" aria-label="UR 保底阈值数字">
              <span class="range-unit">抽</span>
            </div>
            <p id="lottery-threshold-error" class="form-error hidden"></p>
            <div class="pity-status">
              <span class="pity-status-item">当前已累计：<strong>SSR ${esc(
                String(st.pity_since_ssr ?? 0)
              )} 抽</strong> / <strong>UR ${esc(String(st.pity_since_ur ?? 0))} 抽</strong></span>
              <button class="btn btn-sm btn-outline-danger" type="button" data-action="lottery-reset-pity">重置保底计数</button>
            </div>
            <p class="form-hint">保底计数来自磁盘 state.json，重置会立即写入并同步大屏。</p>
          </div>
        </div>
      </div>
      <div class="card">
        <div class="card-head">
          <div><h2 class="card-title">按稀有度概率预览</h2><p class="card-sub">按当前奖品池中“启用 + 库存 &gt; 0 + 权重 &gt; 0”的奖品汇总${
            state.dirty.prizes ? '（含未保存的奖品草稿）' : ''
          }。</p></div>
        </div>
        <div class="card-body">
          ${
            totalWeight > 0
              ? `<div class="prob-list">${probRows}</div>`
              : '<div class="empty-state small">当前没有可抽取奖品（需要启用 + 库存 &gt; 0 + 权重 &gt; 0），概率预览为空。</div>'
          }
        </div>
      </div>
    `;
    updateLotteryInlineErrors();
  }

  function updateSettingsInlineErrors() {
    const box = dom.pageRoot.querySelector('#settings-local-errors');
    if (!box) return;
    const errors = collectSettingsLocalErrors();
    if (!errors.length) {
      box.classList.add('hidden');
      box.innerHTML = '';
      return;
    }
    box.classList.remove('hidden');
    box.innerHTML = `<ul>${errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>`;
  }

  function updateLotteryInlineErrors() {
    const el = dom.pageRoot.querySelector('#lottery-threshold-error');
    if (!el) return;
    const errors = lotteryLocalErrors();
    if (!errors.length) {
      el.classList.add('hidden');
      el.textContent = '';
      return;
    }
    el.classList.remove('hidden');
    el.textContent = errors.join('；');
  }

  function settingsDraftEdited() {
    markDirty('settings');
    renderNav();
    renderBanners();
    updateSettingsInlineErrors();
    updateLotteryInlineErrors();
  }

  function handleThresholdInput(el) {
    const s = ensureDraftSettings();
    const kind = el.dataset.threshold === 'ur' ? 'ur' : 'ssr';
    const field = kind === 'ur' ? 'ur_pity_threshold' : 'ssr_pity_threshold';
    const errorKey = `threshold.${kind}`;
    const row = el.closest('.range-row');
    const rangeEl = row ? row.querySelector('input[type="range"]') : null;
    const numberEl = row ? row.querySelector('input[type="number"]') : null;
    if (el.dataset.kind === 'range') {
      const n = parsePositiveInt(el.value);
      if (n === null) return;
      s.lottery[field] = n;
      if (numberEl) {
        numberEl.value = String(n);
        numberEl.classList.remove('is-invalid');
      }
      clearFieldError(errorKey);
      settingsDraftEdited();
      return;
    }
    // 数字输入
    const n = parsePositiveInt(el.value);
    if (n === null) {
      el.classList.add('is-invalid');
      setFieldError(errorKey, `${kind.toUpperCase()} 保底阈值必须是大于等于 1 的整数`);
      updateLotteryInlineErrors();
      return;
    }
    el.classList.remove('is-invalid');
    clearFieldError(errorKey);
    s.lottery[field] = n;
    if (rangeEl) rangeEl.value = String(n);
    settingsDraftEdited();
  }

  function sanitizeThresholdNumber(el) {
    const s = ensureDraftSettings();
    const kind = el.dataset.threshold === 'ur' ? 'ur' : 'ssr';
    const field = kind === 'ur' ? 'ur_pity_threshold' : 'ssr_pity_threshold';
    const errorKey = `threshold.${kind}`;
    const n = parsePositiveInt(el.value);
    if (n === null) {
      el.value = String(s.lottery[field] ?? 1);
      el.classList.remove('is-invalid');
      clearFieldError(errorKey);
    } else {
      el.classList.remove('is-invalid');
      clearFieldError(errorKey);
      if (s.lottery[field] !== n) {
        s.lottery[field] = n;
        const row = el.closest('.range-row');
        const rangeEl = row ? row.querySelector('input[type="range"]') : null;
        if (rangeEl) rangeEl.value = String(n);
        settingsDraftEdited();
        return;
      }
    }
    updateLotteryInlineErrors();
  }

  async function resetPityAction() {
    confirmModal({
      title: '重置保底计数',
      message: '确定将 SSR 与 UR 的累计抽数清零吗？此操作会立即写入磁盘并同步大屏。',
      confirmLabel: '重置保底计数',
      danger: true,
      onConfirm: async () => {
        try {
          const payload = await Bridge.invoke('reset_pity_state', {});
          applyPayload(payload, { resetSections: [] });
          await refreshSignature();
          await refreshValidation();
          renderAll();
          showToast('success', '保底计数已重置为 0');
          return true;
        } catch (err) {
          handleError('重置保底计数失败', err);
          return false;
        }
      },
    });
  }

  async function saveSettingsFromDraft() {
    const settings = ensureDraftSettings();
    const errors = collectSettingsLocalErrors();
    if (errors.length) {
      showValidationErrorsModal('设置保存前检查未通过', errors);
      return false;
    }
    const beforePin = String(
      (state.payload && state.payload.settings && state.payload.settings.admin_pin) || ''
    );
    try {
      const payload = await Bridge.invoke('save_settings', { settings: cloneData(settings) });
      const afterPin = String((payload.settings && payload.settings.admin_pin) || '');
      applyPayload(payload, { resetSections: ['settings'] });
      state.ui.fieldErrors = {};
      await refreshSignature();
      await refreshValidation();
      renderAll();
      let message = '设置已保存并同步';
      if (beforePin !== afterPin) {
        message += afterPin
          ? '（管理 PIN 已更新，下次启动配置端会先显示锁屏）'
          : '（管理 PIN 已清空，密码保护已关闭）';
      }
      showToast('success', message);
      return true;
    } catch (err) {
      handleError('保存设置失败', err);
      return false;
    }
  }

  // ---------------------------------------------------------------------------
  // 词库与题库
  // ---------------------------------------------------------------------------

  function currentWordMeta() {
    if (!WORD_META[state.ui.wordsTab]) state.ui.wordsTab = 'draw_guess';
    return WORD_META[state.ui.wordsTab];
  }

  function filterWordItems(meta, items, search) {
    const q = String(search || '').trim().toLowerCase();
    const out = [];
    (Array.isArray(items) ? items : []).forEach((item, idx) => {
      if (!q || wordItemText(meta, item).toLowerCase().indexOf(q) >= 0) {
        out.push({ item, idx });
      }
    });
    return out;
  }

  function renderWords() {
    const words = ensureDraftWords();
    const meta = currentWordMeta();
    const items = Array.isArray(words[meta.key]) ? words[meta.key] : [];
    const rawSearch = state.ui.wordsSearch[meta.key] || '';
    const q = rawSearch.trim();
    const filtered = filterWordItems(meta, items, q);

    const tabsHtml = WORD_TABS.map((t) => {
      const count = Array.isArray(words[t.key]) ? words[t.key].length : 0;
      return `<button type="button" class="subtab ${t.key === meta.key ? 'is-active' : ''}" data-action="words-tab" data-tab="${
        t.key
      }">${esc(t.label)}<span class="subtab-count">${count}</span></button>`;
    }).join('');

    dom.pageRoot.innerHTML = `
      ${pageHeader(
        '词库与题库',
        '管理 8 个子题库：支持搜索、单条编辑与批量粘贴导入；保存前会本地检查空白与必填字段。',
        `<button class="btn btn-sm" type="button" data-action="words-add">单条新增</button>
         <button class="btn btn-sm" type="button" data-action="words-import">批量粘贴导入</button>
         <button class="btn btn-sm btn-primary" type="button" data-action="words-save">保存词库${
           state.dirty.words ? ' • 未保存' : ''
         }</button>`
      )}
      <div class="subtabs">${tabsHtml}</div>
      <div class="toolbar">
        <div class="search-box">
          <input class="input" type="search" value="${esc(rawSearch)}" placeholder="搜索「${esc(
      meta.label
    )}」..." data-role="words-search" autocomplete="off">
        </div>
        <div id="words-count" class="toolbar-info">共 ${items.length} 条${
      q ? ` · 匹配 ${filtered.length} 条` : ''
    }</div>
        <div class="spacer"></div>
        <div class="toolbar-info">${esc(meta.help)}</div>
      </div>
      <div id="words-list">${wordsListHtml(meta, items, filtered, q)}</div>
    `;
  }

  function wordsListHtml(meta, items, filtered, q) {
    if (!items.length) {
      return `<div class="empty-state">
        <div class="empty-state-title">「${esc(meta.label)}」暂无内容</div>
        可以点击“单条新增”逐条录入，或使用“批量粘贴导入”。${esc(meta.help)}。
        <div><button class="btn btn-sm btn-primary" type="button" data-action="words-add">单条新增</button></div>
      </div>`;
    }
    if (!filtered.length) {
      return `<div class="empty-state small">没有匹配「${esc(q)}」的词条。</div>`;
    }
    const cols = meta.kind === 'plain' ? ['内容'] : meta.columns;
    const classes =
      meta.kind === 'plain'
        ? ['cell-wrap']
        : meta.kind === 'quiz'
        ? ['cell-wrap', 'cell-wrap', 'cell-wrap-narrow']
        : meta.kind === 'emoji'
        ? ['cell-wrap', 'cell-wrap', 'cell-wrap', 'cell-wrap-narrow']
        : ['cell-wrap', 'cell-wrap', 'cell-wrap-narrow'];

    const head = `<tr><th class="num">#</th>${cols
      .map((c) => `<th>${esc(c)}</th>`)
      .join('')}<th>操作</th></tr>`;
    const rows = filtered
      .map(({ item, idx }) => {
        let cells;
        if (meta.kind === 'plain') {
          cells = [displayCell(String(item === null || item === undefined ? '' : item))];
        } else {
          const o = item && typeof item === 'object' ? item : {};
          if (meta.kind === 'quiz') {
            cells = [displayCell(o.question), displayCell(o.answer), displayCell(o.category)];
          } else if (meta.kind === 'emoji') {
            cells = [
              displayCell(o.clue),
              displayCell(o.answer),
              displayCell(o.hint),
              displayCell(o.category),
            ];
          } else {
            cells = [displayCell(o.option_a), displayCell(o.option_b), displayCell(o.tag)];
          }
        }
        const tds = cells
          .map((cell, i) => `<td class="${classes[i] || 'cell-wrap'}">${cell}</td>`)
          .join('');
        return `<tr>
          <td class="num">${idx + 1}</td>
          ${tds}
          <td class="col-actions"><div class="row-actions">
            <button class="btn btn-xs" type="button" data-action="word-edit" data-index="${idx}">编辑</button>
            <button class="btn btn-xs btn-outline-danger" type="button" data-action="word-delete" data-index="${idx}">删除</button>
          </div></td>
        </tr>`;
      })
      .join('');
    return `<div class="table-wrap"><table class="data-table words-table"><thead>${head}</thead><tbody>${rows}</tbody></table></div>`;
  }

  function updateWordsListOnly() {
    const meta = currentWordMeta();
    const words = ensureDraftWords();
    const items = Array.isArray(words[meta.key]) ? words[meta.key] : [];
    const rawSearch = state.ui.wordsSearch[meta.key] || '';
    const q = rawSearch.trim();
    const filtered = filterWordItems(meta, items, q);
    const countEl = dom.pageRoot.querySelector('#words-count');
    if (countEl) {
      countEl.textContent = `共 ${items.length} 条${q ? ` · 匹配 ${filtered.length} 条` : ''}`;
    }
    const listEl = dom.pageRoot.querySelector('#words-list');
    if (listEl) listEl.innerHTML = wordsListHtml(meta, items, filtered, q);
  }

  function openWordModal(tabKey, index) {
    const meta = WORD_META[tabKey];
    if (!meta) return;
    const words = ensureDraftWords();
    const arr = words[meta.key];
    const idx = Number(index);
    const isEdit = Number.isInteger(idx) && idx >= 0 && idx < arr.length;
    const item = isEdit ? arr[idx] : null;
    let fieldsHtml = '';
    if (meta.kind === 'plain') {
      fieldsHtml = `<div class="field-row">
        <label class="field-label" for="word-plain">词条内容</label>
        <textarea id="word-plain" class="textarea" rows="3" placeholder="请输入词条">${esc(
          isEdit ? String(item === null || item === undefined ? '' : item) : ''
        )}</textarea>
      </div>`;
    } else if (meta.kind === 'quiz') {
      const o = item && typeof item === 'object' ? item : {};
      fieldsHtml = `
        <div class="field-row"><label class="field-label" for="word-question">题目</label><textarea id="word-question" class="textarea" rows="2">${esc(
          o.question || ''
        )}</textarea></div>
        <div class="field-row"><label class="field-label" for="word-answer">答案</label><textarea id="word-answer" class="textarea" rows="2">${esc(
          o.answer || ''
        )}</textarea></div>
        <div class="field-row"><label class="field-label" for="word-category">分类（可留空）</label><input id="word-category" class="input" type="text" value="${esc(
          o.category || ''
        )}" autocomplete="off"></div>`;
    } else if (meta.kind === 'emoji') {
      const o = item && typeof item === 'object' ? item : {};
      fieldsHtml = `
        <div class="field-row"><label class="field-label" for="word-clue">线索（Emoji 或文字）</label><input id="word-clue" class="input" type="text" value="${esc(
          o.clue || ''
        )}" autocomplete="off"></div>
        <div class="field-row"><label class="field-label" for="word-answer">答案</label><input id="word-answer" class="input" type="text" value="${esc(
          o.answer || ''
        )}" autocomplete="off"></div>
        <div class="field-row"><label class="field-label" for="word-hint">提示（可留空）</label><input id="word-hint" class="input" type="text" value="${esc(
          o.hint || ''
        )}" autocomplete="off"></div>
        <div class="field-row"><label class="field-label" for="word-category">分类（可留空）</label><input id="word-category" class="input" type="text" value="${esc(
          o.category || ''
        )}" autocomplete="off"></div>`;
    } else {
      const o = item && typeof item === 'object' ? item : {};
      fieldsHtml = `
        <div class="field-row"><label class="field-label" for="word-option-a">A 选项</label><input id="word-option-a" class="input" type="text" value="${esc(
          o.option_a || ''
        )}" autocomplete="off"></div>
        <div class="field-row"><label class="field-label" for="word-option-b">B 选项</label><input id="word-option-b" class="input" type="text" value="${esc(
          o.option_b || ''
        )}" autocomplete="off"></div>
        <div class="field-row"><label class="field-label" for="word-tag">标签（可留空）</label><input id="word-tag" class="input" type="text" value="${esc(
          o.tag || ''
        )}" autocomplete="off"></div>`;
    }

    openModal({
      title: isEdit ? `编辑词条 · ${meta.label}` : `新增词条 · ${meta.label}`,
      width: 600,
      bodyHtml: `<div class="modal-form">${fieldsHtml}<p id="word-form-error" class="form-error hidden"></p></div>`,
      footerButtons: [
        { label: '取消', variant: 'ghost' },
        {
          label: isEdit ? '保存修改到草稿' : '添加到草稿',
          variant: 'primary',
          onClick: async (api) => {
            const q = (sel) => api.body.querySelector(sel);
            const errEl = q('#word-form-error');
            const errors = [];
            let next;
            if (meta.kind === 'plain') {
              const value = q('#word-plain').value.trim();
              if (!value) errors.push('词条内容不能为空');
              next = value;
            } else if (meta.kind === 'quiz') {
              const question = q('#word-question').value.trim();
              const answer = q('#word-answer').value.trim();
              const category = q('#word-category').value.trim();
              if (!question) errors.push('题目不能为空');
              if (!answer) errors.push('答案不能为空');
              next = { question, answer, category };
            } else if (meta.kind === 'emoji') {
              const clue = q('#word-clue').value.trim();
              const answer = q('#word-answer').value.trim();
              const hint = q('#word-hint').value.trim();
              const category = q('#word-category').value.trim();
              if (!clue) errors.push('线索不能为空');
              if (!answer) errors.push('答案不能为空');
              next = { clue, answer, hint, category };
            } else {
              const optionA = q('#word-option-a').value.trim();
              const optionB = q('#word-option-b').value.trim();
              const tag = q('#word-tag').value.trim();
              if (!optionA) errors.push('A 选项不能为空');
              if (!optionB) errors.push('B 选项不能为空');
              next = { option_a: optionA, option_b: optionB, tag };
            }
            if (errors.length) {
              errEl.textContent = errors.join('；');
              errEl.classList.remove('hidden');
              return false;
            }
            const curArr = ensureDraftWords()[meta.key];
            if (isEdit) curArr[idx] = next;
            else curArr.push(next);
            markDirty('words');
            renderAll();
            showToast('info', isEdit ? '已更新词条草稿，点击“保存词库”后生效' : '已添加词条到草稿，点击“保存词库”后生效');
            return true;
          },
        },
      ],
    });
  }

  function confirmDeleteWord(index) {
    const meta = currentWordMeta();
    const arr = ensureDraftWords()[meta.key];
    const idx = Number(index);
    const item = arr[idx];
    if (item === undefined) return;
    const preview = truncateText(wordItemText(meta, item), 36);
    confirmModal({
      title: '删除词条草稿',
      message: `确定从「${meta.label}」草稿中删除第 ${idx + 1} 条「${preview}」吗？保存词库后才会从磁盘删除。`,
      confirmLabel: '从草稿删除',
      danger: true,
      onConfirm: async () => {
        const curArr = ensureDraftWords()[meta.key];
        if (idx < 0 || idx >= curArr.length) return false;
        curArr.splice(idx, 1);
        markDirty('words');
        renderAll();
        showToast('info', '已从词库草稿移除，保存后生效');
        return true;
      },
    });
  }

  function parseWordImport(meta, text) {
    const lines = String(text || '').split(/\r?\n/);
    const rows = [];
    const validItems = [];
    let emptyCount = 0;
    const seenPlain = new Set();
    const kind = meta.kind;
    const expectedCols = kind === 'quiz' ? 3 : kind === 'emoji' ? 4 : kind === 'wyr' ? 3 : 0;
    const colLabels = meta.columns ? meta.columns.join('|') : '';

    lines.forEach((raw, i) => {
      const lineNo = i + 1;
      const trimmed = raw.trim();
      if (!trimmed) {
        emptyCount += 1;
        return;
      }
      if (kind === 'plain') {
        if (seenPlain.has(trimmed)) {
          rows.push({
            lineNo,
            cells: [trimmed],
            status: 'skip',
            message: '重复行，已跳过',
            item: null,
          });
          return;
        }
        seenPlain.add(trimmed);
        rows.push({ lineNo, cells: [trimmed], status: 'ok', message: '有效', item: trimmed });
        validItems.push(trimmed);
        return;
      }
      const hasTab = raw.indexOf('\t') >= 0;
      const parts = (hasTab ? raw.split('\t') : raw.split('|')).map((s) => s.trim());
      const colsCount = expectedCols;
      const padded = [];
      for (let c = 0; c < colsCount; c += 1) padded.push(parts[c] !== undefined ? parts[c] : '');
      if (parts.length !== colsCount) {
        rows.push({
          lineNo,
          cells: padded,
          status: 'error',
          message: `列数不正确：需要 ${colsCount} 列（${colLabels}），实际 ${parts.length} 列`,
          item: null,
        });
        return;
      }
      if (kind === 'quiz') {
        if (!parts[0] || !parts[1]) {
          rows.push({
            lineNo,
            cells: padded,
            status: 'error',
            message: '题目和答案不能为空',
            item: null,
          });
          return;
        }
        const item = { question: parts[0], answer: parts[1], category: parts[2] || '' };
        rows.push({ lineNo, cells: [item.question, item.answer, item.category], status: 'ok', message: '有效', item });
        validItems.push(item);
      } else if (kind === 'emoji') {
        if (!parts[0] || !parts[1]) {
          rows.push({
            lineNo,
            cells: padded,
            status: 'error',
            message: '线索和答案不能为空',
            item: null,
          });
          return;
        }
        const item = {
          clue: parts[0],
          answer: parts[1],
          hint: parts[2] || '',
          category: parts[3] || '',
        };
        rows.push({
          lineNo,
          cells: [item.clue, item.answer, item.hint, item.category],
          status: 'ok',
          message: '有效',
          item,
        });
        validItems.push(item);
      } else if (kind === 'wyr') {
        if (!parts[0] || !parts[1]) {
          rows.push({
            lineNo,
            cells: padded,
            status: 'error',
            message: 'A 选项和 B 选项不能为空',
            item: null,
          });
          return;
        }
        const item = { option_a: parts[0], option_b: parts[1], tag: parts[2] || '' };
        rows.push({
          lineNo,
          cells: [item.option_a, item.option_b, item.tag],
          status: 'ok',
          message: '有效',
          item,
        });
        validItems.push(item);
      }
    });
    return { rows, validItems, emptyCount };
  }

  function wordPreviewHtml(meta, parsed) {
    if (!parsed.rows.length) {
      return '<div class="import-preview-empty">粘贴内容后会在这里实时预览。</div>';
    }
    const cols = meta.kind === 'plain' ? ['内容'] : meta.columns;
    const head = `<tr><th class="num">行号</th>${cols
      .map((c) => `<th>${esc(c)}</th>`)
      .join('')}<th>状态</th></tr>`;
    const body = parsed.rows
      .map((r) => {
        const cls =
          r.status === 'error'
            ? 'import-row-error'
            : r.status === 'skip'
            ? 'import-row-skip'
            : r.status === 'warn'
            ? 'import-row-warn'
            : '';
        const chipCls =
          r.status === 'error'
            ? 'chip-error'
            : r.status === 'ok'
            ? 'chip-ok'
            : 'chip-warn';
        const chipText =
          r.status === 'error'
            ? '错误'
            : r.status === 'skip'
            ? '跳过'
            : r.status === 'warn'
            ? '提醒'
            : '有效';
        const cells = cols
          .map((_, i) => `<td>${displayCell(r.cells[i] === undefined ? '' : r.cells[i])}</td>`)
          .join('');
        return `<tr class="${cls}">
          <td class="num">${r.lineNo}</td>
          ${cells}
          <td><span class="chip ${chipCls}">${chipText}</span><span class="import-msg">${esc(
          r.message
        )}</span></td>
        </tr>`;
      })
      .join('');
    return `<table class="data-table"><thead>${head}</thead><tbody>${body}</tbody></table>`;
  }

  function openWordImportModal(tabKey) {
    const meta = WORD_META[tabKey];
    if (!meta) return;
    const placeholder = meta.example ? `示例：\n${meta.example}` : '每行一条内容';
    const bodyHtml = `<div class="import-help">
      <p><strong>${esc(meta.label)}</strong> · ${esc(meta.help)}</p>
      <p class="muted">空行会自动忽略。${
        meta.kind === 'plain' ? '重复行会自动去重。' : '列数必须严格匹配，可选字段请留空但保留分隔符。'
      }</p>
    </div>
    <textarea id="word-import-text" class="textarea import-textarea" rows="10" spellcheck="false" placeholder="${esc(
      placeholder
    )}"></textarea>
    <div id="word-import-summary" class="import-summary"></div>
    <div id="word-import-preview" class="import-preview"><div class="import-preview-empty">粘贴内容后会在这里实时预览。</div></div>
    <p id="word-import-error" class="form-error hidden"></p>`;

    openModal({
      title: `批量粘贴导入 · ${meta.label}`,
      width: 900,
      bodyHtml,
      footerButtons: [
        { label: '取消', variant: 'ghost' },
        {
          label: '追加到草稿',
          variant: 'primary',
          id: 'word-import-append',
          onClick: async (api) => {
            const ctx = api.wordImportCtx;
            if (!ctx) return false;
            ctx.compute();
            const items = ctx.appendItems();
            if (!items.length) {
              ctx.showError('没有可追加的有效条目。');
              return false;
            }
            const words = ensureDraftWords();
            if (!Array.isArray(words[meta.key])) words[meta.key] = [];
            words[meta.key] = words[meta.key].concat(cloneData(items));
            markDirty('words');
            renderAll();
            showToast('success', `已向「${meta.label}」草稿追加 ${items.length} 条，记得保存词库`);
            return true;
          },
        },
        {
          label: '覆盖当前子标签',
          variant: 'outline-danger',
          id: 'word-import-overwrite',
          onClick: async (api) => {
            const ctx = api.wordImportCtx;
            if (!ctx) return false;
            ctx.compute();
            const parsed = ctx.parsed;
            if (!parsed || !parsed.validItems.length) {
              ctx.showError('没有可覆盖的有效条目。');
              return false;
            }
            const words = ensureDraftWords();
            words[meta.key] = cloneData(parsed.validItems);
            markDirty('words');
            renderAll();
            showToast('success', `已用 ${parsed.validItems.length} 条内容覆盖「${meta.label}」草稿，记得保存词库`);
            return true;
          },
        },
      ],
      onMount: (api) => {
        const textarea = api.body.querySelector('#word-import-text');
        const summaryEl = api.body.querySelector('#word-import-summary');
        const previewEl = api.body.querySelector('#word-import-preview');
        const errEl = api.body.querySelector('#word-import-error');
        const appendBtn = api.footer.querySelector('#word-import-append');
        const overwriteBtn = api.footer.querySelector('#word-import-overwrite');
        const ctx = {
          parsed: { rows: [], validItems: [], emptyCount: 0 },
          appendItems() {
            const existing = ensureDraftWords()[meta.key] || [];
            if (meta.kind === 'plain') {
              const set = new Set(existing.map((x) => String(x === null || x === undefined ? '' : x).trim()));
              return this.parsed.validItems.filter((x) => !set.has(x));
            }
            return this.parsed.validItems.slice();
          },
          showError(msg) {
            errEl.textContent = msg;
            errEl.classList.remove('hidden');
          },
          compute() {
            this.parsed = parseWordImport(meta, textarea.value);
            const parsed = this.parsed;
            const appendItems = this.appendItems();
            const errorCount = parsed.rows.filter((r) => r.status === 'error').length;
            const skipCount = parsed.rows.filter((r) => r.status === 'skip').length;
            let extra = '';
            if (meta.kind === 'plain') {
              const skippedExisting = parsed.validItems.length - appendItems.length;
              if (skippedExisting > 0) extra = `；追加时将跳过 ${skippedExisting} 条草稿中已存在的词条`;
            }
            summaryEl.innerHTML =
              `有效 <span class="imp-ok">${parsed.validItems.length}</span> 条 · ` +
              `错误 <span class="imp-error">${errorCount}</span> 行 · ` +
              `跳过重复 <span class="imp-skip">${skipCount}</span> 行 · ` +
              `已忽略空行 ${parsed.emptyCount} 行${esc(extra)}`;
            previewEl.innerHTML = wordPreviewHtml(meta, parsed);
            if (appendBtn) appendBtn.disabled = appendItems.length === 0;
            if (overwriteBtn) overwriteBtn.disabled = parsed.validItems.length === 0;
            errEl.classList.add('hidden');
            errEl.textContent = '';
          },
        };
        api.wordImportCtx = ctx;
        textarea.addEventListener('input', () => ctx.compute());
        ctx.compute();
        try {
          textarea.focus();
        } catch (_) {
          // 忽略聚焦失败
        }
      },
    });
  }

  async function saveWordsFromDraft() {
    const words = ensureDraftWords();
    const errors = validateWordsLocal(words);
    if (errors.length) {
      showValidationErrorsModal('词库保存前检查未通过', errors);
      return false;
    }
    try {
      const payload = await Bridge.invoke('save_words', { words: cloneData(words) });
      applyPayload(payload, { resetSections: ['words'] });
      await refreshSignature();
      await refreshValidation();
      renderAll();
      showToast('success', '词库已保存并同步');
      return true;
    } catch (err) {
      handleError('保存词库失败', err);
      return false;
    }
  }

  // ---------------------------------------------------------------------------
  // 班级名单
  // ---------------------------------------------------------------------------

  function rosterGroups(roster) {
    const set = new Set();
    (Array.isArray(roster) ? roster : []).forEach((m) => {
      const g = String(m && m.group !== undefined && m.group !== null ? m.group : '');
      if (g !== '') set.add(g);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'zh-CN'));
  }

  function normalizeRosterGroup() {
    const roster = ensureDraftRoster();
    const groups = rosterGroups(roster);
    if (state.ui.rosterGroup && groups.indexOf(state.ui.rosterGroup) < 0) {
      state.ui.rosterGroup = '';
    }
    return { groups, group: state.ui.rosterGroup || '' };
  }

  function rosterFilteredInfo() {
    const roster = ensureDraftRoster();
    const groups = rosterGroups(roster);
    let group = state.ui.rosterGroup || '';
    if (group && groups.indexOf(group) < 0) {
      group = '';
      state.ui.rosterGroup = '';
    }
    const entries = roster
      .map((m, idx) => ({ m, idx }))
      .filter(({ m }) => !group || String(m.group === undefined || m.group === null ? '' : m.group) === group);
    return { groups, group, entries, roster };
  }

  function rosterCountText(info) {
    const total = info.roster.length;
    const shown = info.entries.length;
    const won = info.roster.filter((m) => Number(m.won_count) > 0).length;
    const excluded = info.roster.filter((m) => m.excluded).length;
    const base = info.group
      ? `分组「${info.group}」：${shown} 人 / 共 ${total} 人`
      : `共 ${total} 人`;
    return `${base} · 已中奖 ${won} 人 · 已排除 ${excluded} 人`;
  }

  function rosterPickResultHtml() {
    const m = state.ui.pickedMember;
    if (!m) return '';
    return `<div class="pick-result">
      <div class="pick-result-main">
        <span class="pick-label">随机试抽结果</span>
        <span class="pick-name">${esc(m.name || '未命名')}</span>
        <span class="chip chip-neutral">学号 ${esc(m.seat_no || '—')}</span>
        <span class="chip chip-neutral">分组 ${esc(m.group || '—')}</span>
        <span class="muted">已中奖次数 ${esc(String(m.won_count ?? 0))}</span>
      </div>
      <button class="btn btn-sm" type="button" data-action="roster-clear-pick">清除结果</button>
    </div>`;
  }

  function rosterTableHtml(infoArg) {
    const info = infoArg || rosterFilteredInfo();
    if (!info.roster.length) {
      return `<div class="empty-state">
        <div class="empty-state-title">名单为空</div>
        点击“批量导入名单”粘贴姓名或“学号,姓名,分组”，也可以手动新增同学。导入后会生成不冲突的学号/ID。
      </div>`;
    }
    if (!info.entries.length) {
      return '<div class="empty-state small">当前分组下没有同学。</div>';
    }
    const rows = info.entries
      .map(({ m, idx }) => {
        const highlighted = !!state.ui.pickedMemberId && m.id === state.ui.pickedMemberId;
        const name = String(m.name === undefined || m.name === null ? '' : m.name);
        const seat = String(m.seat_no === undefined || m.seat_no === null ? '' : m.seat_no);
        const group = String(m.group === undefined || m.group === null ? '' : m.group);
        return `<tr class="${highlighted ? 'row-highlight' : ''}">
          <td class="num">${idx + 1}</td>
          <td>${seat ? esc(seat) : '<span class="muted">—</span>'}</td>
          <td><div class="cell-title">${esc(name || '（未命名）')}${
          highlighted ? ' <span class="chip chip-gold">刚刚抽中</span>' : ''
        }</div></td>
          <td>${group ? esc(group) : '<span class="muted">—</span>'}</td>
          <td class="num">${esc(String(m.won_count ?? 0))}</td>
          <td class="center"><input type="checkbox" data-action="roster-toggle-excluded" data-index="${idx}" ${
          m.excluded ? 'checked' : ''
        } aria-label="排除 ${esc(name)}"></td>
          <td class="col-actions"><div class="row-actions">
            <button class="btn btn-xs" type="button" data-action="roster-edit" data-index="${idx}">编辑</button>
            <button class="btn btn-xs btn-outline-danger" type="button" data-action="roster-delete" data-index="${idx}">删除</button>
          </div></td>
        </tr>`;
      })
      .join('');
    return `<div class="table-wrap">
      <table class="data-table roster-table">
        <thead><tr><th class="num">#</th><th>学号</th><th>姓名</th><th>分组</th><th class="num">已中奖次数</th><th class="center">排除抽中</th><th>操作</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
  }

  function renderRoster() {
    const roster = ensureDraftRoster();
    const norm = normalizeRosterGroup();
    const info = rosterFilteredInfo();

    dom.pageRoot.innerHTML = `
      ${pageHeader(
        '班级名单',
        '导入或维护班级名单；随机试抽会调用后端真实写入中奖次数。',
        `<button class="btn btn-sm" type="button" data-action="roster-add">新增同学</button>
         <button class="btn btn-sm" type="button" data-action="roster-import">批量导入名单</button>
         <button class="btn btn-sm btn-primary" type="button" data-action="roster-save">保存名单${
           state.dirty.roster ? ' • 未保存' : ''
         }</button>`
      )}
      <div class="toolbar toolbar-card">
        <label for="roster-group-select">分组筛选</label>
        <select id="roster-group-select" class="select" data-action="roster-group">
          <option value="">全部同学</option>
          ${norm.groups
            .map(
              (g) =>
                `<option value="${esc(g)}" ${norm.group === g ? 'selected' : ''}>${esc(g)}</option>`
            )
            .join('')}
        </select>
        <span id="roster-count" class="toolbar-info">${esc(rosterCountText(info))}</span>
        <div class="spacer"></div>
        <button class="btn btn-sm" type="button" data-action="roster-reset-wins">重置所有人中奖次数</button>
        <label class="check-inline"><input type="checkbox" data-action="roster-exclude-won" ${
          state.ui.rosterExcludeWon ? 'checked' : ''
        }> 仅抽未中奖</label>
        <button class="btn btn-sm btn-primary" type="button" data-action="roster-random-pick">随机试抽 1 位同学</button>
      </div>
      <div id="roster-pick-result">${rosterPickResultHtml()}</div>
      <div id="roster-table-wrap">${rosterTableHtml(info)}</div>
    `;
    void roster;
  }

  function updateRosterTableOnly() {
    const info = rosterFilteredInfo();
    const countEl = dom.pageRoot.querySelector('#roster-count');
    if (countEl) countEl.textContent = rosterCountText(info);
    const wrap = dom.pageRoot.querySelector('#roster-table-wrap');
    if (wrap) wrap.innerHTML = rosterTableHtml(info);
    const sel = dom.pageRoot.querySelector('#roster-group-select');
    if (sel && sel.value !== info.group) sel.value = info.group;
  }

  function nextRosterId(roster) {
    const ids = new Set((Array.isArray(roster) ? roster : []).map((m) => String((m && m.id) || '')));
    let n = 1;
    while (ids.has(`stu_${String(n).padStart(3, '0')}`)) n += 1;
    return `stu_${String(n).padStart(3, '0')}`;
  }

  function openRosterModal(index) {
    const arr = ensureDraftRoster();
    const idx = Number(index);
    const isEdit = Number.isInteger(idx) && idx >= 0 && idx < arr.length;
    const base = isEdit
      ? cloneData(arr[idx])
      : {
          id: nextRosterId(arr),
          name: '',
          group: '',
          seat_no: '',
          won_count: 0,
          excluded: false,
        };
    const bodyHtml = `<div class="modal-form">
      <div class="form-grid">
        <div class="field-row">
          <label class="field-label" for="roster-id">学号 / ID（唯一，不能为空）</label>
          <input id="roster-id" class="input" type="text" value="${esc(base.id || '')}" spellcheck="false" autocomplete="off">
        </div>
        <div class="field-row">
          <label class="field-label" for="roster-name">姓名</label>
          <input id="roster-name" class="input" type="text" value="${esc(base.name || '')}" autocomplete="off">
        </div>
        <div class="field-row">
          <label class="field-label" for="roster-seat">学号（显示用）</label>
          <input id="roster-seat" class="input" type="text" value="${esc(base.seat_no || '')}" autocomplete="off">
        </div>
        <div class="field-row">
          <label class="field-label" for="roster-group">分组</label>
          <input id="roster-group" class="input" type="text" value="${esc(base.group || '')}" placeholder="如：第一组" autocomplete="off">
        </div>
        <div class="field-row">
          <label class="field-label" for="roster-won-count">已中奖次数</label>
          <input id="roster-won-count" class="input" type="number" min="0" step="1" value="${esc(String(base.won_count ?? 0))}">
        </div>
      </div>
      <div class="field-row">
        <label class="check-inline"><input type="checkbox" id="roster-excluded" ${base.excluded ? 'checked' : ''}> 排除抽中（不参与随机试抽）</label>
      </div>
      <p id="roster-form-error" class="form-error hidden"></p>
    </div>`;

    openModal({
      title: isEdit ? `编辑同学 · ${String(base.name || base.id || '')}` : '新增同学',
      width: 620,
      bodyHtml,
      footerButtons: [
        { label: '取消', variant: 'ghost' },
        {
          label: isEdit ? '保存修改到草稿' : '添加到草稿',
          variant: 'primary',
          onClick: async (api) => {
            const q = (sel) => api.body.querySelector(sel);
            const id = q('#roster-id').value.trim();
            const name = q('#roster-name').value.trim();
            const seat = q('#roster-seat').value.trim();
            const group = q('#roster-group').value.trim();
            const wonCount = parseNonNegInt(q('#roster-won-count').value);
            const excluded = q('#roster-excluded').checked;
            const errors = [];
            const current = state.drafts.roster;
            if (!id) errors.push('学号 / ID 不能为空');
            else if (
              current.some(
                (m, i) =>
                  (!isEdit || i !== idx) &&
                  String((m && m.id) || '').trim() === id
              )
            ) {
              errors.push(`学号 / ID 已存在：${id}`);
            }
            if (!name) errors.push('姓名不能为空');
            if (wonCount === null) errors.push('已中奖次数必须是非负整数');
            const errEl = q('#roster-form-error');
            if (errors.length) {
              errEl.textContent = errors.join('；');
              errEl.classList.remove('hidden');
              return false;
            }
            const next = {
              id,
              name,
              group,
              seat_no: seat,
              won_count: wonCount,
              excluded,
            };
            if (isEdit) current[idx] = next;
            else current.push(next);
            markDirty('roster');
            renderAll();
            showToast('info', isEdit ? '已更新名单草稿，点击“保存名单”后生效' : '已添加同学到名单草稿，点击“保存名单”后生效');
            return true;
          },
        },
      ],
    });
  }

  function confirmDeleteRoster(index) {
    const arr = ensureDraftRoster();
    const idx = Number(index);
    const m = arr[idx];
    if (!m) return;
    confirmModal({
      title: '删除同学草稿',
      message: `确定从名单草稿中删除「${m.name || m.id || '未命名'}」吗？点击“保存名单”后才会从磁盘删除。`,
      confirmLabel: '从草稿删除',
      danger: true,
      onConfirm: async () => {
        const cur = state.drafts.roster;
        if (!Array.isArray(cur) || !cur[idx]) return false;
        const removedId = cur[idx].id;
        cur.splice(idx, 1);
        if (state.ui.pickedMemberId && state.ui.pickedMemberId === removedId) {
          state.ui.pickedMember = null;
          state.ui.pickedMemberId = '';
        }
        markDirty('roster');
        renderAll();
        showToast('info', '已从名单草稿移除，保存后生效');
        return true;
      },
    });
  }

  function handleResetRosterWins() {
    const roster = ensureDraftRoster();
    if (!roster.length) {
      showToast('info', '名单为空，无需重置');
      return;
    }
    confirmModal({
      title: '重置所有人中奖次数',
      message: '确定将草稿中所有同学的“已中奖次数”清零吗？该改动只影响草稿，需点击“保存名单”后才会写入磁盘。',
      confirmLabel: '清零草稿',
      danger: true,
      onConfirm: async () => {
        const cur = ensureDraftRoster();
        cur.forEach((m) => {
          m.won_count = 0;
        });
        markDirty('roster');
        renderAll();
        showToast('info', '已将草稿中所有同学的中奖次数清零，点击“保存名单”后生效');
        return true;
      },
    });
  }

  async function runRandomPick() {
    try {
      const group = state.ui.rosterGroup ? state.ui.rosterGroup : null;
      const result = await Bridge.invoke('pick_random_member', {
        group,
        excludeWon: !!state.ui.rosterExcludeWon,
      });
      if (!result || !result.member) {
        throw new Error('后端未返回抽中的同学');
      }
      if (state.payload) {
        state.payload.roster = Array.isArray(result.roster) ? result.roster : state.payload.roster;
      }
      if (!state.dirty.roster) {
        state.drafts.roster = Array.isArray(result.roster)
          ? cloneData(result.roster)
          : state.drafts.roster;
      }
      state.ui.pickedMember = result.member;
      state.ui.pickedMemberId = result.member.id || '';
      await refreshSignature();
      await refreshValidation();
      renderAll();
      const label = `${result.member.name || '未命名'}${
        result.member.group ? `（${result.member.group}）` : ''
      }`;
      showToast('success', `随机试抽结果：${label}`);
    } catch (err) {
      handleError('随机试抽失败', err);
    }
  }

  function handleRandomPick() {
    if (state.dirty.roster) {
      confirmModal({
        title: '请先保存名单再试抽',
        message:
          '名单有未保存修改。随机试抽会以磁盘上的名单为准，并直接给抽中的同学累加中奖次数。请先保存名单后再试抽。',
        confirmLabel: '保存名单并继续试抽',
        cancelLabel: '取消',
        danger: false,
        onConfirm: async () => {
          const ok = await saveRosterFromDraft({ quietToast: true });
          if (!ok) return false;
          await runRandomPick();
          return true;
        },
      });
    } else {
      runRandomPick();
    }
  }

  async function saveRosterFromDraft(options) {
    const opts = options || {};
    const draft = ensureDraftRoster();
    const errors = validateRosterLocal(draft);
    if (errors.length) {
      showValidationErrorsModal('名单保存前检查未通过', errors);
      return false;
    }
    try {
      const payload = await Bridge.invoke('save_roster', { roster: cloneData(draft) });
      applyPayload(payload, { resetSections: ['roster'] });
      await refreshSignature();
      await refreshValidation();
      renderAll();
      if (!opts.quietToast) showToast('success', '名单已保存并同步');
      return true;
    } catch (err) {
      handleError('保存名单失败', err);
      return false;
    }
  }

  function parseRosterImport(text, existingRoster) {
    const lines = String(text || '').split(/\r?\n/);
    const rows = [];
    const validItems = [];
    let emptyCount = 0;
    const idSet = new Set((Array.isArray(existingRoster) ? existingRoster : []).map((m) => String((m && m.id) || '')));
    const existingNames = new Set(
      (Array.isArray(existingRoster) ? existingRoster : []).map((m) =>
        String((m && m.name !== undefined && m.name !== null ? m.name : '')).trim()
      )
    );
    const seenNames = new Set();

    const allocId = () => {
      let n = 1;
      while (idSet.has(`stu_${String(n).padStart(3, '0')}`)) n += 1;
      const id = `stu_${String(n).padStart(3, '0')}`;
      idSet.add(id);
      return id;
    };

    lines.forEach((raw, i) => {
      const lineNo = i + 1;
      const line = raw.trim();
      if (!line) {
        emptyCount += 1;
        return;
      }
      let parts;
      if (line.indexOf('\t') >= 0) parts = line.split('\t');
      else if (line.indexOf(',') >= 0 || line.indexOf('，') >= 0) parts = line.split(/[,，]/);
      else parts = [line];
      parts = parts.map((s) => s.trim());
      if (parts.length > 3) {
        rows.push({
          lineNo,
          seat_no: parts[0] || '',
          name: parts[1] || '',
          group: parts[2] || '',
          id: '',
          status: 'error',
          message: '列数过多（最多 3 列：学号,姓名,分组）',
          item: null,
        });
        return;
      }
      let seat_no = '';
      let name = '';
      let group = '';
      if (parts.length === 1) {
        name = parts[0];
      } else if (parts.length === 2) {
        seat_no = parts[0];
        name = parts[1];
      } else {
        seat_no = parts[0];
        name = parts[1];
        group = parts[2];
      }
      if (!name) {
        rows.push({
          lineNo,
          seat_no,
          name,
          group,
          id: '',
          status: 'error',
          message: '姓名为空',
          item: null,
        });
        return;
      }
      const id = allocId();
      let status = 'ok';
      let message = '有效';
      if (existingNames.has(name)) {
        status = 'warn';
        message = '姓名与现有名单重复（仍可导入）';
      } else if (seenNames.has(name)) {
        status = 'warn';
        message = '粘贴内容内姓名重复（仍可导入）';
      }
      seenNames.add(name);
      const item = { id, name, group, seat_no, won_count: 0, excluded: false };
      rows.push({ lineNo, seat_no, name, group, id, status, message, item });
      validItems.push(item);
    });
    return { rows, validItems, emptyCount };
  }

  function rosterPreviewHtml(parsed) {
    if (!parsed.rows.length) {
      return '<div class="import-preview-empty">粘贴内容后会在这里实时预览。</div>';
    }
    const body = parsed.rows
      .map((r) => {
        const cls =
          r.status === 'error' ? 'import-row-error' : r.status === 'warn' ? 'import-row-warn' : '';
        const chipCls = r.status === 'error' ? 'chip-error' : r.status === 'warn' ? 'chip-warn' : 'chip-ok';
        const chipText = r.status === 'error' ? '错误' : r.status === 'warn' ? '提醒' : '有效';
        return `<tr class="${cls}">
          <td class="num">${r.lineNo}</td>
          <td>${displayCell(r.seat_no)}</td>
          <td>${displayCell(r.name)}</td>
          <td>${displayCell(r.group)}</td>
          <td>${r.id ? `<code>${esc(r.id)}</code>` : '<span class="muted">—</span>'}</td>
          <td><span class="chip ${chipCls}">${chipText}</span><span class="import-msg">${esc(
          r.message
        )}</span></td>
        </tr>`;
      })
      .join('');
    return `<table class="data-table">
      <thead><tr><th class="num">行号</th><th>学号</th><th>姓名</th><th>分组</th><th>生成 ID</th><th>状态</th></tr></thead>
      <tbody>${body}</tbody>
    </table>`;
  }

  function openRosterImportModal() {
    const bodyHtml = `<div class="import-help">
      <p><strong>批量导入班级名单</strong>：每行「姓名」或「学号,姓名,分组」。</p>
      <p class="muted">兼容英文逗号、中文逗号和 Tab 分隔；空行忽略；缺失的姓名会标红；重复姓名只提醒但仍可导入；系统会自动生成不冲突的 ID。</p>
    </div>
    <textarea id="roster-import-text" class="textarea import-textarea" rows="10" spellcheck="false" placeholder="示例：
张三
2027001,李四,第一组
2027002，王五，第二组"></textarea>
    <div id="roster-import-summary" class="import-summary"></div>
    <div id="roster-import-preview" class="import-preview"><div class="import-preview-empty">粘贴内容后会在这里实时预览。</div></div>
    <p id="roster-import-error" class="form-error hidden"></p>`;

    openModal({
      title: '批量导入班级名单',
      width: 860,
      bodyHtml,
      footerButtons: [
        { label: '取消', variant: 'ghost' },
        {
          label: '追加到草稿',
          variant: 'primary',
          id: 'roster-import-append',
          onClick: async (api) => {
            const ctx = api.rosterImportCtx;
            if (!ctx) return false;
            ctx.compute();
            const items = ctx.parsed.validItems;
            if (!items.length) {
              ctx.showError('没有可追加的有效同学。');
              return false;
            }
            const roster = ensureDraftRoster();
            const next = roster.concat(cloneData(items));
            state.drafts.roster = next;
            markDirty('roster');
            renderAll();
            showToast('success', `已向名单草稿追加 ${items.length} 位同学，记得保存名单`);
            return true;
          },
        },
        {
          label: '覆盖现有名单',
          variant: 'outline-danger',
          id: 'roster-import-overwrite',
          onClick: async (api) => {
            const ctx = api.rosterImportCtx;
            if (!ctx) return false;
            ctx.compute();
            const items = ctx.parsed.validItems;
            if (!items.length) {
              ctx.showError('没有可覆盖的有效同学。');
              return false;
            }
            state.drafts.roster = cloneData(items);
            markDirty('roster');
            if (state.ui.pickedMemberId && !state.drafts.roster.some((m) => m.id === state.ui.pickedMemberId)) {
              state.ui.pickedMember = null;
              state.ui.pickedMemberId = '';
            }
            renderAll();
            showToast('success', `已用 ${items.length} 位同学覆盖名单草稿，记得保存名单`);
            return true;
          },
        },
      ],
      onMount: (api) => {
        const textarea = api.body.querySelector('#roster-import-text');
        const summaryEl = api.body.querySelector('#roster-import-summary');
        const previewEl = api.body.querySelector('#roster-import-preview');
        const errEl = api.body.querySelector('#roster-import-error');
        const appendBtn = api.footer.querySelector('#roster-import-append');
        const overwriteBtn = api.footer.querySelector('#roster-import-overwrite');
        const ctx = {
          parsed: { rows: [], validItems: [], emptyCount: 0 },
          showError(msg) {
            errEl.textContent = msg;
            errEl.classList.remove('hidden');
          },
          compute() {
            this.parsed = parseRosterImport(textarea.value, ensureDraftRoster());
            const parsed = this.parsed;
            const errorCount = parsed.rows.filter((r) => r.status === 'error').length;
            const warnCount = parsed.rows.filter((r) => r.status === 'warn').length;
            summaryEl.innerHTML =
              `可导入 <span class="imp-ok">${parsed.validItems.length}</span> 人 · ` +
              `提醒 <span class="imp-skip">${warnCount}</span> 行 · ` +
              `错误 <span class="imp-error">${errorCount}</span> 行 · ` +
              `已忽略空行 ${parsed.emptyCount} 行`;
            previewEl.innerHTML = rosterPreviewHtml(parsed);
            if (appendBtn) appendBtn.disabled = parsed.validItems.length === 0;
            if (overwriteBtn) overwriteBtn.disabled = parsed.validItems.length === 0;
            errEl.classList.add('hidden');
            errEl.textContent = '';
          },
        };
        api.rosterImportCtx = ctx;
        textarea.addEventListener('input', () => ctx.compute());
        ctx.compute();
        try {
          textarea.focus();
        } catch (_) {
          // 忽略聚焦失败
        }
      },
    });
  }

  // ---------------------------------------------------------------------------
  // 中奖记录与祈愿审核
  // ---------------------------------------------------------------------------

  function renderRecords() {
    if (state.ui.recordsTab !== 'history' && state.ui.recordsTab !== 'blessings') {
      state.ui.recordsTab = 'history';
    }
    const history = Array.isArray(state.payload.history) ? state.payload.history : [];
    const blessings = Array.isArray(state.payload.blessings) ? state.payload.blessings : [];
    const pending = blessings.filter((b) => !b.approved).length;
    dom.pageRoot.innerHTML = `
      ${pageHeader(
        '中奖记录与祈愿审核',
        '查看抽奖结果、撤销误抽；审核大屏祈愿并支持 CSV 导出与清空。',
        ''
      )}
      <div class="subtabs">
        <button type="button" class="subtab ${
          state.ui.recordsTab === 'history' ? 'is-active' : ''
        }" data-action="records-tab" data-tab="history">中奖记录<span class="subtab-count">${history.length}</span></button>
        <button type="button" class="subtab ${
          state.ui.recordsTab === 'blessings' ? 'is-active' : ''
        }" data-action="records-tab" data-tab="blessings">祈愿审核<span class="subtab-count">${blessings.length}${
      pending ? ` · 待审 ${pending}` : ''
    }</span></button>
      </div>
      <div id="records-panel">${
        state.ui.recordsTab === 'history' ? historyPanelHtml() : blessingsPanelHtml()
      }</div>
    `;
  }

  function normalizeHistoryFilters() {
    const history = Array.isArray(state.payload.history) ? state.payload.history : [];
    if (state.ui.historyRarity && RARITIES.indexOf(state.ui.historyRarity) < 0) {
      state.ui.historyRarity = '';
    }
    const modes = [];
    history.forEach((h) => {
      const m = String(h && h.mode !== undefined && h.mode !== null ? h.mode : '');
      if (m && modes.indexOf(m) < 0) modes.push(m);
    });
    if (state.ui.historyMode && modes.indexOf(state.ui.historyMode) < 0) {
      state.ui.historyMode = '';
    }
    if (['all', 'valid', 'undone'].indexOf(state.ui.historyStatus) < 0) {
      state.ui.historyStatus = 'all';
    }
    return modes;
  }

  function historyPanelHtml() {
    const history = Array.isArray(state.payload.history) ? state.payload.history : [];
    const modes = normalizeHistoryFilters();
    const rarityOpts = ['', ...RARITIES]
      .map(
        (r) =>
          `<option value="${r}" ${state.ui.historyRarity === r ? 'selected' : ''}>${
            r === '' ? '全部稀有度' : r
          }</option>`
      )
      .join('');
    const modeOpts = ['', ...modes]
      .map(
        (m) =>
          `<option value="${esc(m)}" ${state.ui.historyMode === m ? 'selected' : ''}>${
            m === '' ? '全部玩法' : esc(m)
          }</option>`
      )
      .join('');
    const statusOpts = [
      ['all', '全部状态'],
      ['valid', '有效记录'],
      ['undone', '已撤销'],
    ]
      .map(
        ([v, label]) =>
          `<option value="${v}" ${state.ui.historyStatus === v ? 'selected' : ''}>${label}</option>`
      )
      .join('');
    return `<div class="toolbar">
        <label>稀有度 <select class="select" data-action="history-rarity">${rarityOpts}</select></label>
        <label>玩法 <select class="select" data-action="history-mode">${modeOpts}</select></label>
        <label>状态 <select class="select" data-action="history-status">${statusOpts}</select></label>
        <div class="spacer"></div>
        <button class="btn btn-sm" type="button" data-action="history-export">导出 CSV</button>
        <button class="btn btn-sm btn-outline-danger" type="button" data-action="history-clear">清空记录</button>
      </div>
      <div id="history-body">${historyBodyHtml()}</div>
      <input type="hidden" value="${history.length}" aria-hidden="true">`;
  }

  function historyBodyHtml() {
    const history = Array.isArray(state.payload.history) ? state.payload.history : [];
    const filtered = [];
    const rarity = state.ui.historyRarity || '';
    const mode = state.ui.historyMode || '';
    const status = state.ui.historyStatus || 'all';
    history.forEach((h, idx) => {
      if (!h) return;
      if (rarity && h.rarity !== rarity) return;
      if (mode && String(h.mode === undefined || h.mode === null ? '' : h.mode) !== mode) return;
      if (status === 'valid' && h.undone) return;
      if (status === 'undone' && !h.undone) return;
      filtered.push({ h, idx });
    });
    filtered.sort((a, b) => {
      const ta = String((a.h && a.h.timestamp) || '');
      const tb = String((b.h && b.h.timestamp) || '');
      const cmp = tb.localeCompare(ta);
      if (cmp !== 0) return cmp;
      return b.idx - a.idx;
    });

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / HISTORY_PAGE_SIZE));
    let page = Number(state.ui.historyPage) || 1;
    if (page < 1) page = 1;
    if (page > totalPages) page = totalPages;
    state.ui.historyPage = page;
    const pageItems = filtered.slice((page - 1) * HISTORY_PAGE_SIZE, page * HISTORY_PAGE_SIZE);

    let lastValidIndex = -1;
    history.forEach((h, i) => {
      if (h && !h.undone) lastValidIndex = i;
    });

    const validCount = history.filter((h) => h && !h.undone).length;
    const undoneCount = history.length - validCount;
    const summary = `<div class="toolbar">
      <span class="toolbar-info">有效 ${validCount} 条 · 已撤销 ${undoneCount} 条 · 当前筛选 ${total} 条</span>
    </div>`;

    if (!history.length) {
      return `${summary}<div class="empty-state"><div class="empty-state-title">还没有中奖记录</div>大屏端完成抽奖后会出现在这里；也可以在大屏端抽奖后回到本页刷新查看。</div>`;
    }
    if (!total) {
      return `${summary}<div class="empty-state small">当前筛选条件下没有中奖记录。</div>`;
    }

    const hasOldRecord = history.some((h) => h && !h.record_id && !h.undone);
    const rows = pageItems
      .map(({ h, idx }) => {
        const raritySafe = RARITIES.indexOf(h.rarity) >= 0 ? h.rarity : 'R';
        const recordId = String(h.record_id === undefined || h.record_id === null ? '' : h.record_id);
        const isLastValid = idx === lastValidIndex;
        let actionHtml;
        if (h.undone) {
          actionHtml = '<span class="muted">—</span>';
        } else if (recordId) {
          actionHtml = `<button class="btn btn-xs btn-outline-danger" type="button" data-action="history-undo" data-index="${idx}">撤销并补回库存</button>`;
        } else if (isLastValid) {
          actionHtml = `<button class="btn btn-xs btn-outline-danger" type="button" data-action="history-undo" data-index="${idx}" title="旧记录没有记录 ID，将调用 undo_last_draw 撤销最新一条有效记录">撤销最新一条</button>`;
        } else {
          actionHtml = `<button class="btn btn-xs" type="button" disabled title="旧记录没有记录 ID，只能撤销最新一条有效记录">旧记录不可单独撤销</button>`;
        }
        const winner = String(h.winner_name === undefined || h.winner_name === null ? '' : h.winner_name);
        return `<tr>
          <td>${esc(h.timestamp || '—')}</td>
          <td>
            <div class="cell-title">${esc(h.prize_name || '—')}</div>
            ${h.prize_id ? `<div class="cell-sub">${esc(h.prize_id)}</div>` : ''}
          </td>
          <td><span class="badge rarity-${raritySafe}">${esc(String(h.rarity || '—'))}</span></td>
          <td>${esc(h.mode || '未知模式')}</td>
          <td>${winner ? esc(winner) : '<span class="muted">—</span>'}</td>
          <td>
            ${h.undone ? '<span class="chip chip-neutral">已撤销</span>' : '<span class="chip chip-ok">有效</span>'}
            ${h.pity_triggered ? ' <span class="chip chip-gold">保底</span>' : ''}
          </td>
          <td class="col-actions">${actionHtml}</td>
        </tr>`;
      })
      .join('');

    const table = `<div class="table-wrap">
      <table class="data-table history-table">
        <thead><tr><th>时间</th><th>奖品</th><th>稀有度</th><th>玩法</th><th>中奖人</th><th>状态</th><th>操作</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
    ${hasOldRecord ? '<div class="table-note">部分旧记录没有记录 ID：仅最新一条有效旧记录可通过“撤销最新一条”调用 undo_last_draw 处理。</div>' : ''}
    <div class="pagination">
      <div class="pagination-info">第 ${page} / ${totalPages} 页 · 每页 ${HISTORY_PAGE_SIZE} 条 · 共 ${total} 条</div>
      <div class="pagination-actions">
        <button class="btn btn-sm" type="button" data-action="history-page-prev" ${
          page <= 1 ? 'disabled' : ''
        }>上一页</button>
        <button class="btn btn-sm" type="button" data-action="history-page-next" ${
          page >= totalPages ? 'disabled' : ''
        }>下一页</button>
      </div>
    </div>`;
    return summary + table;
  }

  function updateHistoryBodyOnly() {
    const el = dom.pageRoot.querySelector('#history-body');
    if (el) el.innerHTML = historyBodyHtml();
  }

  function applyUndoResultLocal(result) {
    if (!state.payload || !result) return;
    if (Array.isArray(result.prizes)) state.payload.prizes = result.prizes;
    if (Array.isArray(result.history)) state.payload.history = result.history;
    if (result.state) state.payload.state = result.state;
    state.drafts.prizes = Array.isArray(state.payload.prizes) ? cloneData(state.payload.prizes) : [];
    state.dirty.prizes = false;
  }

  async function finalizeUndoResult(result) {
    applyUndoResultLocal(result);
    await refreshSignature();
    await refreshValidation();
    renderAll();
    const record = (result && result.record) || {};
    const msg =
      (result && result.message) ||
      (result && result.stock_restored
        ? `已撤销中奖记录「${record.prize_name || ''}」，并补回 1 份库存`
        : `已撤销中奖记录「${record.prize_name || ''}」（对应奖品不存在，未补回库存）`);
    showToast('success', msg, 5000);
  }

  function handleUndoRecordByIndex(index) {
    const history = Array.isArray(state.payload.history) ? state.payload.history : [];
    const idx = Number(index);
    const record = history[idx];
    if (!record) {
      showToast('error', '未找到该中奖记录');
      return;
    }
    if (record.undone) {
      showToast('error', '该中奖记录已经撤销');
      return;
    }
    const recordId = String(record.record_id === undefined || record.record_id === null ? '' : record.record_id);
    const useLast = !recordId;
    if (useLast) {
      let lastValid = -1;
      history.forEach((h, i) => {
        if (h && !h.undone) lastValid = i;
      });
      if (lastValid !== idx) {
        showToast('error', '旧记录没有记录 ID，只能撤销最新一条有效记录');
        return;
      }
    }
    const winner = String(record.winner_name === undefined || record.winner_name === null ? '' : record.winner_name);
    const baseMsg = useLast
      ? `该旧记录没有记录 ID，将按“撤销最后一条有效记录”（undo_last_draw）处理。确定撤销「${record.prize_name}」${
          winner ? `（${winner}）` : ''
        }吗？`
      : `确定撤销「${record.prize_name}」${winner ? `（${winner}）` : ''}并补回 1 份库存吗？撤销后该记录保留但标记为已撤销。`;
    const extra = state.dirty.prizes
      ? '\n\n注意：当前奖品池有未保存草稿，撤销会更新奖品库存并放弃该草稿。'
      : '';
    confirmModal({
      title: useLast ? '撤销最新一条有效记录' : '撤销中奖记录',
      message: baseMsg + extra,
      confirmLabel: '确认撤销',
      danger: true,
      width: 540,
      onConfirm: async () => {
        try {
          const result = useLast
            ? await Bridge.invoke('undo_last_draw', {})
            : await Bridge.invoke('undo_draw_by_id', { recordId });
          await finalizeUndoResult(result);
          return true;
        } catch (err) {
          handleError('撤销中奖记录失败', err);
          return false;
        }
      },
    });
  }

  async function exportHistoryCsv() {
    try {
      const path = await Bridge.invoke('export_history_csv', {});
      showPathModal('中奖记录已导出', path);
    } catch (err) {
      handleError('导出中奖记录失败', err);
    }
  }

  function openClearHistoryModal() {
    const history = Array.isArray(state.payload.history) ? state.payload.history : [];
    if (!history.length) {
      showToast('info', '当前没有中奖记录');
      return;
    }
    const bodyHtml = `<div class="confirm-text">
      <p>将清空全部 <strong>${history.length}</strong> 条中奖记录。清空前会自动创建一个 <code>auto_reset</code> 备份快照。</p>
      <label class="check-inline"><input type="checkbox" id="clear-restore-stock"> 同步恢复库存（所有奖品库存重置为初始库存）</label>
      <p class="muted small">${
        state.dirty.prizes
          ? '注意：当前奖品池有未保存草稿。勾选“同步恢复库存”会以磁盘配置为准覆盖奖品草稿。'
          : '不勾选时仅清空中奖记录，奖品库存保持不变。'
      }</p>
    </div>`;
    openModal({
      title: '清空中奖记录',
      width: 560,
      bodyHtml,
      footerButtons: [
        { label: '取消', variant: 'ghost' },
        {
          label: '确认清空记录',
          variant: 'danger',
          onClick: async (api) => {
            const box = api.body.querySelector('#clear-restore-stock');
            const restoreStock = !!(box && box.checked);
            try {
              const payload = await Bridge.invoke('reset_history', { restoreStock });
              applyPayload(payload, { resetSections: restoreStock ? ['prizes'] : [] });
              state.ui.historyPage = 1;
              await refreshSignature();
              await refreshValidation();
              await refreshBackups();
              renderAll();
              showToast('success', '中奖记录已清空，已自动创建 auto_reset 备份');
              return true;
            } catch (err) {
              handleError('清空中奖记录失败', err);
              return false;
            }
          },
        },
      ],
    });
  }

  function blessingsPanelHtml() {
    if (['all', 'pending', 'approved'].indexOf(state.ui.blessingStatus) < 0) {
      state.ui.blessingStatus = 'all';
    }
    const statusOpts = [
      ['all', '全部状态'],
      ['pending', '待审核（未展示）'],
      ['approved', '已通过（大屏展示）'],
    ]
      .map(
        ([v, label]) =>
          `<option value="${v}" ${state.ui.blessingStatus === v ? 'selected' : ''}>${label}</option>`
      )
      .join('');
    return `<div class="toolbar">
        <div class="search-box">
          <input class="input" type="search" value="${esc(
            state.ui.blessingSearch
          )}" placeholder="搜索作者 / 关键词 / 内容..." data-role="blessings-search" autocomplete="off">
        </div>
        <label>状态 <select class="select" data-action="blessing-status">${statusOpts}</select></label>
        <div class="spacer"></div>
        <button class="btn btn-sm" type="button" data-action="blessing-export">导出 CSV</button>
        <button class="btn btn-sm btn-outline-danger" type="button" data-action="blessing-clear">清空祈愿</button>
      </div>
      <div id="blessings-body">${blessingsBodyHtml()}</div>`;
  }

  function blessingsBodyHtml() {
    const blessings = Array.isArray(state.payload.blessings) ? state.payload.blessings : [];
    const q = String(state.ui.blessingSearch || '').trim().toLowerCase();
    const status = state.ui.blessingStatus || 'all';
    const filtered = [];
    blessings.forEach((b, idx) => {
      if (!b) return;
      if (status === 'pending' && b.approved) return;
      if (status === 'approved' && !b.approved) return;
      if (q) {
        const haystack = [b.author, b.keyword, b.content, b.color]
          .map((x) => String(x === undefined || x === null ? '' : x))
          .join(' ')
          .toLowerCase();
        if (haystack.indexOf(q) < 0) return;
      }
      filtered.push({ b, idx });
    });
    filtered.sort((a, b) => {
      const ta = String((a.b && a.b.timestamp) || '');
      const tb = String((b.b && b.b.timestamp) || '');
      const cmp = tb.localeCompare(ta);
      if (cmp !== 0) return cmp;
      return b.idx - a.idx;
    });

    const pendingCount = blessings.filter((b) => b && !b.approved).length;
    const summary = `<div class="toolbar">
      <span class="toolbar-info">共 ${blessings.length} 条 · 待审核 ${pendingCount} 条 · 当前筛选 ${filtered.length} 条</span>
    </div>`;

    if (!blessings.length) {
      return `${summary}<div class="empty-state"><div class="empty-state-title">还没有祈愿</div>大屏端同学提交祈愿后会出现在这里；新提交的祈愿默认待审核。</div>`;
    }
    if (!filtered.length) {
      return `${summary}<div class="empty-state small">没有符合筛选条件的祈愿。</div>`;
    }

    const rows = filtered
      .map(({ b }) => {
        const color = safeHexColor(b.color);
        const id = String(b.id === undefined || b.id === null ? '' : b.id);
        return `<tr>
          <td>${esc(b.author || '匿名同学')}</td>
          <td>${b.keyword ? esc(b.keyword) : '<span class="muted">—</span>'}</td>
          <td class="cell-wrap">${esc(b.content || '')}</td>
          <td>
            <span class="color-cell"><span class="color-swatch" style="background:${color}"></span><span class="color-code">${esc(
          b.color || ''
        )}</span></span>
          </td>
          <td>${esc(b.timestamp || '—')}</td>
          <td>${
            b.approved
              ? '<span class="chip chip-ok">大屏展示中</span>'
              : '<span class="chip chip-warn">待审核</span>'
          }</td>
          <td class="col-actions"><div class="row-actions">
            <button class="btn btn-xs" type="button" data-action="blessing-toggle" data-id="${esc(
              id
            )}" data-approved="${b.approved ? 'false' : 'true'}">${b.approved ? '隐藏' : '通过展示'}</button>
            <button class="btn btn-xs btn-outline-danger" type="button" data-action="blessing-delete" data-id="${esc(
              id
            )}">删除</button>
          </div></td>
        </tr>`;
      })
      .join('');

    return `${summary}<div class="table-wrap">
      <table class="data-table blessings-table">
        <thead><tr><th>作者</th><th>关键词</th><th>祝福内容</th><th>颜色</th><th>提交时间</th><th>状态</th><th>操作</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
  }

  function updateBlessingsBodyOnly() {
    const el = dom.pageRoot.querySelector('#blessings-body');
    if (el) el.innerHTML = blessingsBodyHtml();
  }

  async function toggleBlessing(id, approved) {
    try {
      const list = await Bridge.invoke('toggle_blessing_approved', { id, approved });
      state.payload.blessings = Array.isArray(list) ? list : [];
      await refreshSignature();
      await refreshValidation();
      renderAll();
      showToast('success', approved ? '已通过该祈愿，大屏将展示这张祝福卡片' : '已隐藏该祈愿');
    } catch (err) {
      handleError('更新祈愿状态失败', err);
    }
  }

  function confirmDeleteBlessing(id) {
    const list = Array.isArray(state.payload.blessings) ? state.payload.blessings : [];
    const item = list.find((b) => b && b.id === id);
    const preview = item ? truncateText(item.content || '', 42) : '';
    confirmModal({
      title: '删除祈愿',
      message: `确定删除${preview ? `「${preview}」` : '这条祈愿'}吗？此操作会直接写入磁盘并同步大屏，无法撤销。`,
      confirmLabel: '确认删除',
      danger: true,
      onConfirm: async () => {
        try {
          const next = await Bridge.invoke('delete_blessing', { id });
          state.payload.blessings = Array.isArray(next) ? next : [];
          await refreshSignature();
          await refreshValidation();
          renderAll();
          showToast('success', '已删除该祈愿');
          return true;
        } catch (err) {
          handleError('删除祈愿失败', err);
          return false;
        }
      },
    });
  }

  function confirmClearBlessings() {
    const list = Array.isArray(state.payload.blessings) ? state.payload.blessings : [];
    if (!list.length) {
      showToast('info', '当前没有祈愿');
      return;
    }
    confirmModal({
      title: '清空祈愿',
      message: `确定清空全部 ${list.length} 条祈愿吗？此操作会直接写入磁盘且无法撤销。`,
      confirmLabel: '确认清空',
      danger: true,
      onConfirm: async () => {
        try {
          const next = await Bridge.invoke('clear_blessings', {});
          state.payload.blessings = Array.isArray(next) ? next : [];
          await refreshSignature();
          await refreshValidation();
          renderAll();
          showToast('success', '已清空全部祈愿');
          return true;
        } catch (err) {
          handleError('清空祈愿失败', err);
          return false;
        }
      },
    });
  }

  async function exportBlessingsCsv() {
    try {
      const path = await Bridge.invoke('export_blessings_csv', {});
      showPathModal('祈愿记录已导出', path);
    } catch (err) {
      handleError('导出祈愿记录失败', err);
    }
  }

  // ---------------------------------------------------------------------------
  // 全局设置与备份恢复
  // ---------------------------------------------------------------------------

  function gameInputHtml(game, key, label) {
    const value = game && Number.isInteger(game[key]) ? game[key] : 0;
    return `<div class="field-row">
      <label class="field-label" for="setting-game-${key}">${esc(label)}</label>
      <input id="setting-game-${key}" class="input" type="number" min="0" step="1" value="${esc(
      String(value)
    )}" data-setting-game="${key}">
    </div>`;
  }

  function backupsTableHtml() {
    if (state.backupsLoading) {
      return '<div class="empty-state small">正在读取备份列表…</div>';
    }
    if (state.backupsError) {
      return `<div class="empty-state small">读取备份列表失败：${esc(state.backupsError)}</div>`;
    }
    const list = Array.isArray(state.backups) ? state.backups : [];
    if (!list.length) {
      return '<div class="empty-state small">还没有备份快照。点击“立即创建快照”生成第一份备份。</div>';
    }
    const rows = list
      .map(
        (b) => `<tr>
          <td><span class="backup-table-name">${esc(b.name || '')}</span></td>
          <td>${esc(b.created_at || '—')}</td>
          <td>${esc(b.tag || '—')}</td>
          <td class="num">${esc(formatBytes(b.size_bytes))}</td>
          <td class="num">${esc(String(b.file_count ?? 0))}</td>
          <td class="col-actions"><button class="btn btn-xs" type="button" data-action="backup-restore" data-name="${esc(
            b.name || ''
          )}">恢复</button></td>
        </tr>`
      )
      .join('');
    return `<div class="table-wrap">
      <table class="data-table backups-table">
        <thead><tr><th>名称</th><th>时间</th><th>标签</th><th class="num">大小</th><th class="num">文件数</th><th>操作</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
  }

  function renderSettings() {
    const s = ensureDraftSettings();
    const games = s.games || {};
    const lastBackup = (state.payload.state && state.payload.state.last_backup_at) || '';
    const pinSet = String(s.admin_pin || '').length > 0;
    const gameInputs = GAME_FIELDS.map((g) => gameInputHtml(games, g.key, g.label)).join('');

    dom.pageRoot.innerHTML = `
      ${pageHeader(
        '全局设置与备份恢复',
        '编辑活动信息、默认音量、管理 PIN 与游戏时长参数；管理配置备份快照。',
        `<button class="btn btn-sm btn-primary" type="button" data-action="settings-save">保存设置${
          state.dirty.settings ? ' • 未保存' : ''
        }</button>`
      )}
      <div class="two-col">
        <div>
          <div class="card">
            <div class="card-head">
              <div><h2 class="card-title">活动信息与默认值</h2><p class="card-sub">修改后点击“保存设置”写入 settings.json。</p></div>
              ${state.dirty.settings ? '<span class="chip chip-warn">草稿未保存</span>' : ''}
            </div>
            <div class="card-body">
              <div class="field-row">
                <label class="field-label" for="setting-title">活动标题</label>
                <input id="setting-title" class="input" type="text" value="${esc(
                  s.event_title || ''
                )}" data-setting-field="event_title" autocomplete="off">
              </div>
              <div class="field-row">
                <label class="field-label" for="setting-subtitle">活动副标题</label>
                <input id="setting-subtitle" class="input" type="text" value="${esc(
                  s.event_subtitle || ''
                )}" data-setting-field="event_subtitle" autocomplete="off">
              </div>
              <div class="field-row">
                <label class="field-label" for="setting-volume">默认音量</label>
                <div class="volume-row">
                  <input id="setting-volume" class="range-slider" type="range" min="0" max="1" step="0.01" value="${esc(
                    String(Number(s.default_volume))
                  )}" data-setting-field="default_volume">
                  <output id="setting-volume-value" class="volume-value">${Math.round(
                    (Number(s.default_volume) || 0) * 100
                  )}%</output>
                </div>
                <p class="form-hint">大屏首次启动时使用；范围 0 到 1，保存为小数。</p>
              </div>
              <div class="field-row">
                <label class="check-inline"><input type="checkbox" id="setting-muted" data-setting-checkbox="default_muted" ${
                  s.default_muted ? 'checked' : ''
                }> 默认静音</label>
              </div>
              <div class="field-row">
                <label class="field-label" for="setting-pin">管理 PIN</label>
                <input id="setting-pin" class="input" type="password" value="${esc(
                  s.admin_pin || ''
                )}" data-setting-field="admin_pin" autocomplete="new-password" maxlength="64" placeholder="留空表示关闭密码保护">
                <p class="form-hint">当前：${
                  pinSet ? '已设置密码，下次启动配置端会先显示 PIN 锁屏' : '未设置密码，打开配置端直接进入管理界面'
                }。留空保存即可关闭密码；PIN 不会写入浏览器存储。</p>
              </div>
              <div id="settings-local-errors" class="form-error-box hidden"></div>
            </div>
          </div>
          <div class="card">
            <div class="card-head">
              <div><h2 class="card-title">游戏时长与参数</h2><p class="card-sub">games 参数会同步给大屏端小游戏使用。</p></div>
            </div>
            <div class="card-body">
              <div class="form-grid">${gameInputs}</div>
              <p class="form-hint">数字雷最小值必须小于最大值；击鼓传福最短时间不少于 5 秒且小于最长时间；各回合计时需大于 0 秒。</p>
            </div>
          </div>
        </div>
        <div>
          <div class="card">
            <div class="card-head">
              <div><h2 class="card-title">备份与恢复</h2><p class="card-sub">快照保存在配置目录下的 backups/ 中。</p></div>
              <div class="page-actions">
                <button class="btn btn-sm" type="button" data-action="backup-refresh">刷新备份列表</button>
              </div>
            </div>
            <div class="card-body">
              <div class="backup-meta">
                <span>最近备份：<strong>${esc(lastBackup || '尚未备份')}</strong></span>
                <span class="muted">共 ${state.backups.length} 个快照</span>
              </div>
              <div class="backup-create-row">
                <label class="field-label" for="backup-tag-input" style="margin:0">备份标签</label>
                <input id="backup-tag-input" class="input" type="text" value="manual" maxlength="32" placeholder="manual" autocomplete="off">
                <button class="btn btn-sm btn-primary" type="button" data-action="backup-create">立即创建快照</button>
              </div>
              <p class="form-hint">标签仅允许字母、数字、下划线和短横线，留空会用 manual。恢复备份前会自动创建 pre_restore 保护快照，并覆盖当前全部配置与草稿。</p>
              <div id="backup-list-wrap">${backupsTableHtml()}</div>
            </div>
          </div>
        </div>
      </div>
    `;
    updateSettingsInlineErrors();
  }

  function handleSettingFieldInput(el) {
    const s = ensureDraftSettings();
    const field = el.dataset.settingField;
    if (field === 'default_volume') {
      const n = Number(el.value);
      if (!Number.isFinite(n)) return;
      const clamped = Math.max(0, Math.min(1, n));
      s.default_volume = clamped;
      const out = dom.pageRoot.querySelector('#setting-volume-value');
      if (out) out.textContent = `${Math.round(clamped * 100)}%`;
      settingsDraftEdited();
      return;
    }
    if (field === 'event_title' || field === 'event_subtitle' || field === 'admin_pin') {
      s[field] = el.value;
      settingsDraftEdited();
    }
  }

  function handleGameInput(el) {
    const s = ensureDraftSettings();
    const field = el.dataset.settingGame;
    if (!field || !GAME_LABELS[field]) return;
    const n = parseNonNegInt(el.value);
    const key = `game.${field}`;
    if (n === null) {
      el.classList.add('is-invalid');
      setFieldError(key, `${GAME_LABELS[field]}必须是非负整数`);
      updateSettingsInlineErrors();
      return;
    }
    el.classList.remove('is-invalid');
    clearFieldError(key);
    s.games[field] = n;
    settingsDraftEdited();
  }

  function sanitizeGameNumber(el) {
    const s = ensureDraftSettings();
    const field = el.dataset.settingGame;
    if (!field || !GAME_LABELS[field]) return;
    const key = `game.${field}`;
    const n = parseNonNegInt(el.value);
    if (n === null) {
      const fallback = Number.isInteger(s.games[field]) ? s.games[field] : 0;
      el.value = String(fallback);
      el.classList.remove('is-invalid');
      clearFieldError(key);
      updateSettingsInlineErrors();
      return;
    }
    el.classList.remove('is-invalid');
    clearFieldError(key);
    if (s.games[field] !== n) {
      s.games[field] = n;
      settingsDraftEdited();
    } else {
      updateSettingsInlineErrors();
    }
  }

  async function handleCreateBackup(tag) {
    const safeTag = String(tag || '').trim() || 'manual';
    try {
      const info = await Bridge.invoke('create_backup', { tag: safeTag });
      if (state.payload && state.payload.state && info && info.created_at) {
        state.payload.state.last_backup_at = info.created_at;
      }
      await refreshSignature();
      await refreshBackups();
      renderAll();
      const name = info && info.name ? info.name : safeTag;
      showToast('success', `已创建备份快照：${name}`);
      return true;
    } catch (err) {
      handleError('创建备份失败', err);
      return false;
    }
  }

  function confirmRestoreBackup(name) {
    confirmModal({
      title: '恢复备份快照',
      message:
        `确定恢复到快照「${name}」吗？\n` +
        '恢复前会自动创建 pre_restore 保护快照；当前全部配置（设置、奖品、词库、名单、记录、祈愿）都会被快照覆盖，且此操作无法撤销。',
      confirmLabel: '确认恢复',
      danger: true,
      width: 580,
      onConfirm: async () => {
        try {
          const payload = await Bridge.invoke('restore_backup', { name });
          applyPayload(payload, { resetAll: true, resetSections: [] });
          state.externalSignature = '';
          state.externalPromptedSignature = '';
          state.externalDismissedSignature = '';
          state.ui.fieldErrors = {};
          state.ui.pickedMember = null;
          state.ui.pickedMemberId = '';
          state.ui.historyPage = 1;
          await refreshSignature();
          await refreshValidation();
          await refreshBackups();
          renderAll();
          showToast('success', `已恢复到快照：${name}（已自动生成 pre_restore 保护快照）`, 5000);
          return true;
        } catch (err) {
          handleError('恢复备份失败', err);
          return false;
        }
      },
    });
  }

  function handleRestoreBackupClick(name) {
    if (!name) return;
    if (anyDirty()) {
      const labels = dirtySections()
        .map((s) => SECTION_LABELS[s] || s)
        .join('、');
      confirmModal({
        title: '存在未保存草稿',
        message: `当前有未保存草稿（${labels}）。恢复备份会放弃全部草稿并覆盖当前配置。是否继续？`,
        confirmLabel: '放弃草稿并继续',
        danger: true,
        onConfirm: async () => {
          confirmRestoreBackup(name);
          return true;
        },
      });
      return;
    }
    confirmRestoreBackup(name);
  }

  async function refreshBackups(options) {
    const opts = options || {};
    state.backupsLoading = true;
    state.backupsError = '';
    if (state.unlocked && state.activePage === 'settings' && opts.render) renderAll();
    try {
      const list = await Bridge.invoke('list_backups', {});
      state.backups = Array.isArray(list) ? list : [];
      state.backupsLoaded = true;
      state.backupsError = '';
    } catch (err) {
      state.backupsLoaded = true;
      state.backupsError = errMsg(err);
      if (opts.quiet !== true) handleError('读取备份列表失败', err);
    } finally {
      state.backupsLoading = false;
    }
    if (opts.render && state.unlocked && state.activePage === 'settings') {
      renderAll();
    }
    return state.backups;
  }

  // ---------------------------------------------------------------------------
  // 签名 / 校验刷新 / 错误 / 外部变更
  // ---------------------------------------------------------------------------

  async function refreshSignature(options) {
    const opts = options || {};
    try {
      const raw = await Bridge.invoke('config_signature', {});
      state.signature = normalizeSignature(raw);
      state.lastSignatureError = '';
      return state.signature;
    } catch (err) {
      if (opts.quiet !== true) handleError('读取配置签名失败', err);
      else state.lastSignatureError = errMsg(err);
      return state.signature;
    }
  }

  async function refreshValidation(options) {
    const opts = options || {};
    try {
      const report = await Bridge.invoke('validate_config', {});
      state.validation = normalizeValidation(report);
    } catch (err) {
      const msg = errMsg(err);
      state.validation = {
        ok: false,
        errors: [msg],
        warnings: [],
        details: [
          {
            severity: 'error',
            page: 'overview',
            file: 'config',
            field: 'validate',
            message: msg,
          },
        ],
      };
      if (opts.quiet !== true) {
        // 校验失败会在徽章与总览报告里体现；这里再给一条轻提示避免用户漏看。
        showToast('error', '校验配置失败：' + msg, 7000);
      }
    }
    if (state.unlocked) renderTopbar();
    return state.validation;
  }

  async function reloadAllFromDisk(successMessage, options) {
    const opts = options || {};
    try {
      const payload = await Bridge.invoke('load_config', {});
      if (!payload || typeof payload !== 'object') {
        throw new Error('后端返回的配置数据格式不正确');
      }
      const sigRaw = await Bridge.invoke('config_signature', {});
      applyPayload(payload, { resetAll: true, resetSections: [] });
      state.signature = normalizeSignature(sigRaw);
      state.externalSignature = '';
      state.externalPromptedSignature = '';
      state.externalDismissedSignature = '';
      state.ui.fieldErrors = {};
      state.ui.pickedMember = null;
      state.ui.pickedMemberId = '';
      state.ui.historyPage = 1;
      await refreshValidation({ quiet: opts.quiet === true });
      if (opts.refreshBackups !== false) {
        await refreshBackups({ quiet: opts.quiet === true });
      }
      renderAll();
      if (successMessage) showToast('success', successMessage);
      return true;
    } catch (err) {
      if (opts.quiet === true) {
        const msg = errMsg(err);
        if (state.lastSignatureError !== msg) {
          state.lastSignatureError = msg;
          showToast('error', '外部配置已变化，但重新加载失败：' + msg, 8000);
        }
      } else {
        handleError('重新加载配置失败', err);
      }
      return false;
    }
  }

  async function discardAllAndReload() {
    return await reloadAllFromDisk('已放弃草稿并重新加载配置', { refreshBackups: true });
  }

  async function silentReloadFromDisk() {
    return await reloadAllFromDisk(null, { quiet: true, refreshBackups: false });
  }

  let externalModalOpen = false;

  function openExternalChangeModal() {
    if (externalModalOpen) return;
    externalModalOpen = true;
    openModal({
      title: '外部配置已变化',
      width: 540,
      bodyHtml:
        '<div class="confirm-text"><p>外部配置已变化，确认放弃草稿并重新加载。</p>' +
        '<p class="muted small">如果选择继续编辑，之后保存草稿会覆盖外部修改；页面顶部会保留提示横幅。</p></div>',
      footerButtons: [
        {
          label: '继续编辑',
          variant: 'ghost',
          onClick: () => {
            renderBanners();
          },
        },
        {
          label: '放弃草稿并重新加载',
          variant: 'danger',
          onClick: async () => {
            await discardAllAndReload();
            return true;
          },
        },
      ],
      onMount: () => {
        // 记录弹窗关闭在 closeModal 后由外部标志复位：通过观察 DOM 移除不可靠，故在按钮返回后统一检查。
      },
    });
    // openModal 没有 onClose 回调；通过定时检查 modalStack 长度复位标志。
    const timer = setInterval(() => {
      if (modalStack.length === 0) {
        externalModalOpen = false;
        clearInterval(timer);
      }
    }, 300);
  }

  async function checkExternalChanges() {
    if (!state.unlocked || !state.payload || state.locked) return;
    if (modalStack.length > 0) return;
    if (state.signatureBusy) return;
    state.signatureBusy = true;
    try {
      const raw = await Bridge.invoke('config_signature', {});
      const sig = normalizeSignature(raw);
      state.lastSignatureError = '';
      if (!state.signature) {
        state.signature = sig;
        return;
      }
      if (sig === state.signature) {
        if (state.externalSignature && state.externalSignature !== sig) {
          state.externalSignature = '';
          state.externalPromptedSignature = '';
          state.externalDismissedSignature = '';
          renderBanners();
        }
        return;
      }
      if (sig !== state.externalSignature) {
        state.externalSignature = sig;
        state.externalDismissedSignature = '';
      }
      if (anyDirty()) {
        renderBanners();
        if (state.externalPromptedSignature !== sig) {
          state.externalPromptedSignature = sig;
          openExternalChangeModal();
        }
      } else {
        await silentReloadFromDisk();
      }
    } catch (err) {
      const msg = errMsg(err);
      if (state.lastSignatureError !== msg) {
        state.lastSignatureError = msg;
        showToast('error', '检查外部配置变化失败：' + msg, 8000);
      }
    } finally {
      state.signatureBusy = false;
    }
  }

  function startPolling() {
    if (state.pollTimer) return;
    state.pollTimer = setInterval(() => {
      checkExternalChanges();
    }, 3000);
  }

  // ---------------------------------------------------------------------------
  // 顶部操作 / 弹窗
  // ---------------------------------------------------------------------------

  async function handleOpenConfigDir() {
    try {
      const path = await Bridge.invoke('open_config_dir', {});
      const shown = typeof path === 'string' && path ? path : state.configDir;
      showToast('success', `已打开配置目录：${shown}`);
    } catch (err) {
      handleError('打开配置目录失败', err);
    }
  }

  async function handleTopbarBackup() {
    await handleCreateBackup('manual');
  }

  function defaultSiblingDir() {
    const dir = String(state.configDir || '').replace(/[\\/]+$/, '');
    if (!dir) return 'config';
    const idx = Math.max(dir.lastIndexOf('/'), dir.lastIndexOf('\\'));
    if (idx < 0) return 'config';
    const sep = dir[idx];
    const parent = dir.slice(0, idx);
    if (!parent) return sep + 'config';
    return parent + sep + 'config';
  }

  function openSwitchDirModal() {
    const defaultDir = defaultSiblingDir();
    const bodyHtml = `<div class="confirm-text">
      <p>输入要切换到的配置目录绝对路径。切换后会在该目录初始化缺少的配置文件，并立即重新加载界面。</p>
    </div>
    <div class="field-row">
      <label class="field-label" for="switch-dir-input">配置目录绝对路径</label>
      <input id="switch-dir-input" class="input" type="text" value="${esc(
        state.configDir || ''
      )}" spellcheck="false" autocomplete="off">
    </div>
    <div class="hint-row">
      <span>默认同级目录：<code>${esc(defaultDir)}</code></span>
      <button class="btn btn-sm" type="button" id="use-default-sibling">使用默认同级目录</button>
    </div>
    <p id="switch-dir-error" class="form-error hidden"></p>`;

    openModal({
      title: '切换配置目录',
      width: 640,
      bodyHtml,
      onMount: (api) => {
        const input = api.body.querySelector('#switch-dir-input');
        const btn = api.body.querySelector('#use-default-sibling');
        if (btn && input) {
          btn.addEventListener('click', () => {
            input.value = defaultSiblingDir();
            input.focus();
          });
        }
      },
      footerButtons: [
        { label: '取消', variant: 'ghost' },
        {
          label: '切换目录',
          variant: 'primary',
          onClick: async (api) => {
            const input = api.body.querySelector('#switch-dir-input');
            const errEl = api.body.querySelector('#switch-dir-error');
            const path = input ? input.value.trim() : '';
            if (!path) {
              if (errEl) {
                errEl.textContent = '请输入配置目录绝对路径';
                errEl.classList.remove('hidden');
              }
              if (input) input.focus();
              return false;
            }
            try {
              const payload = await Bridge.invoke('set_config_dir', { path });
              applyPayload(payload, { resetAll: true, resetSections: [] });
              state.externalSignature = '';
              state.externalPromptedSignature = '';
              state.externalDismissedSignature = '';
              state.ui.fieldErrors = {};
              state.ui.pickedMember = null;
              state.ui.pickedMemberId = '';
              state.ui.historyPage = 1;
              await refreshSignature();
              await refreshValidation();
              await refreshBackups({ quiet: true });
              renderAll();
              showToast('success', `已切换配置目录：${(payload && payload.config_dir) || path}`);
              return true;
            } catch (err) {
              if (errEl) {
                errEl.textContent = errMsg(err);
                errEl.classList.remove('hidden');
              } else {
                handleError('切换配置目录失败', err);
              }
              return false;
            }
          },
        },
      ],
    });
  }

  function handleSwitchDirClick() {
    if (anyDirty()) {
      confirmModal({
        title: '切换配置目录',
        message: '当前有未保存草稿，切换目录会放弃全部草稿并加载新目录配置。是否继续？',
        confirmLabel: '继续切换',
        danger: true,
        onConfirm: async () => {
          openSwitchDirModal();
          return true;
        },
      });
    } else {
      openSwitchDirModal();
    }
  }

  function handleRefreshClick() {
    if (anyDirty()) {
      confirmModal({
        title: '刷新配置',
        message: '当前有未保存草稿。刷新会放弃全部草稿并从磁盘重新读取配置，确定继续吗？',
        confirmLabel: '放弃草稿并刷新',
        danger: true,
        onConfirm: async () => {
          const ok = await reloadAllFromDisk('已放弃草稿并重新加载配置', { refreshBackups: true });
          return ok;
        },
      });
    } else {
      reloadAllFromDisk('已刷新配置', { refreshBackups: true });
    }
  }

  function handleExternalBannerReload() {
    confirmModal({
      title: '放弃草稿并重新加载',
      message: '确定放弃全部未保存草稿并重新加载磁盘上的最新配置吗？',
      confirmLabel: '放弃草稿并重新加载',
      danger: true,
      onConfirm: async () => {
        const ok = await discardAllAndReload();
        return ok;
      },
    });
  }

  function handleExternalBannerDismiss() {
    state.externalDismissedSignature = state.externalSignature;
    renderBanners();
  }

  function handleDiscardCurrentDraft() {
    const sections = sectionsForPage(state.activePage);
    if (!sections.length) return;
    const labels = sections.map((s) => SECTION_LABELS[s] || s).join('、');
    confirmModal({
      title: '放弃草稿',
      message: `确定放弃「${labels}」未保存的修改吗？放弃后会恢复为最近一次从磁盘读取的内容。`,
      confirmLabel: '放弃修改',
      danger: true,
      onConfirm: async () => {
        sections.forEach((s) => resetDraft(s));
        if (
          state.externalSignature &&
          state.externalSignature !== state.signature &&
          !anyDirty()
        ) {
          const ok = await discardAllAndReload();
          return ok;
        }
        renderAll();
        showToast('info', '已放弃未保存草稿');
        return true;
      },
    });
  }

  // ---------------------------------------------------------------------------
  // 页面事件委托
  // ---------------------------------------------------------------------------

  function handlePageClick(event) {
    const target = event.target.closest('[data-action]');
    if (!target || !dom.pageRoot.contains(target)) return;
    if (target.disabled) return;
    const tag = target.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    const action = target.dataset.action;
    const idx = Number(target.dataset.index);
    switch (action) {
      case 'jump-issue':
        jumpFromIssueData(target.dataset.vpage || '', target.dataset.field || '');
        break;
      case 'overview-validate':
        handleValidateNow(false);
        break;
      case 'prizes-add':
        openPrizeModal(-1);
        break;
      case 'prizes-restock':
        handleRestockPrizes();
        break;
      case 'prizes-save':
        savePrizesFromDraft();
        break;
      case 'prize-move-up':
        if (Number.isInteger(idx)) movePrize(idx, -1);
        break;
      case 'prize-move-down':
        if (Number.isInteger(idx)) movePrize(idx, 1);
        break;
      case 'prize-edit':
        if (Number.isInteger(idx)) openPrizeModal(idx);
        break;
      case 'prize-delete':
        if (Number.isInteger(idx)) confirmDeletePrize(idx);
        break;
      case 'lottery-reset-pity':
        resetPityAction();
        break;
      case 'settings-save':
        saveSettingsFromDraft();
        break;
      case 'words-tab':
        if (WORD_META[target.dataset.tab]) {
          state.ui.wordsTab = target.dataset.tab;
          renderAll();
        }
        break;
      case 'words-add':
        openWordModal(state.ui.wordsTab, -1);
        break;
      case 'words-import':
        openWordImportModal(state.ui.wordsTab);
        break;
      case 'words-save':
        saveWordsFromDraft();
        break;
      case 'word-edit':
        if (Number.isInteger(idx)) openWordModal(state.ui.wordsTab, idx);
        break;
      case 'word-delete':
        if (Number.isInteger(idx)) confirmDeleteWord(idx);
        break;
      case 'roster-add':
        openRosterModal(-1);
        break;
      case 'roster-import':
        openRosterImportModal();
        break;
      case 'roster-save':
        saveRosterFromDraft();
        break;
      case 'roster-reset-wins':
        handleResetRosterWins();
        break;
      case 'roster-random-pick':
        handleRandomPick();
        break;
      case 'roster-clear-pick':
        state.ui.pickedMember = null;
        state.ui.pickedMemberId = '';
        renderAll();
        break;
      case 'roster-edit':
        if (Number.isInteger(idx)) openRosterModal(idx);
        break;
      case 'roster-delete':
        if (Number.isInteger(idx)) confirmDeleteRoster(idx);
        break;
      case 'records-tab':
        if (target.dataset.tab === 'history' || target.dataset.tab === 'blessings') {
          state.ui.recordsTab = target.dataset.tab;
          renderAll();
        }
        break;
      case 'history-page-prev': {
        state.ui.historyPage = Math.max(1, (Number(state.ui.historyPage) || 1) - 1);
        updateHistoryBodyOnly();
        break;
      }
      case 'history-page-next': {
        state.ui.historyPage = (Number(state.ui.historyPage) || 1) + 1;
        updateHistoryBodyOnly();
        break;
      }
      case 'history-undo':
        if (Number.isInteger(idx)) handleUndoRecordByIndex(idx);
        break;
      case 'history-export':
        exportHistoryCsv();
        break;
      case 'history-clear':
        openClearHistoryModal();
        break;
      case 'blessing-toggle':
        toggleBlessing(target.dataset.id || '', target.dataset.approved === 'true');
        break;
      case 'blessing-delete':
        confirmDeleteBlessing(target.dataset.id || '');
        break;
      case 'blessing-export':
        exportBlessingsCsv();
        break;
      case 'blessing-clear':
        confirmClearBlessings();
        break;
      case 'backup-create': {
        const input = dom.pageRoot.querySelector('#backup-tag-input');
        handleCreateBackup(input ? input.value : 'manual');
        break;
      }
      case 'backup-restore':
        handleRestoreBackupClick(target.dataset.name || '');
        break;
      case 'backup-refresh':
        refreshBackups({ render: true }).then(() => {
          if (!state.backupsError) showToast('info', '备份列表已刷新');
        });
        break;
      default:
        break;
    }
  }

  function handlePageChange(event) {
    const el = event.target;
    if (!el || !dom.pageRoot.contains(el)) return;

    if (el.matches('input[type="checkbox"][data-action]')) {
      const action = el.dataset.action;
      if (action === 'prize-toggle-enabled' || action === 'prize-toggle-batch' || action === 'prize-toggle-pity') {
        const idx = Number(el.dataset.index);
        const p = state.drafts.prizes[idx];
        if (!p) return;
        const field =
          action === 'prize-toggle-enabled'
            ? 'enabled'
            : action === 'prize-toggle-batch'
            ? 'allow_in_batch'
            : 'pity_eligible';
        p[field] = !!el.checked;
        markDirty('prizes');
        renderAll();
        return;
      }
      if (action === 'roster-toggle-excluded') {
        const idx = Number(el.dataset.index);
        const m = state.drafts.roster[idx];
        if (!m) return;
        m.excluded = !!el.checked;
        markDirty('roster');
        renderAll();
        return;
      }
      if (action === 'roster-exclude-won') {
        state.ui.rosterExcludeWon = !!el.checked;
        return;
      }
      if (action === 'lottery-mode') {
        const mode = el.dataset.mode;
        if (!MODE_MAP.has(mode)) return;
        const s = ensureDraftSettings();
        let modes = (Array.isArray(s.lottery.enabled_modes) ? s.lottery.enabled_modes : []).filter(
          (m) => MODE_MAP.has(m)
        );
        if (el.checked) {
          if (modes.indexOf(mode) < 0) modes.push(mode);
        } else {
          if (modes.length <= 1 && modes.indexOf(mode) >= 0) {
            el.checked = true;
            showToast('error', '至少需要保留 1 个抽奖玩法');
            return;
          }
          modes = modes.filter((m) => m !== mode);
        }
        // 统一按固定顺序保存
        s.lottery.enabled_modes = MODE_LABELS.map((m) => m[0]).filter((m) => modes.indexOf(m) >= 0);
        settingsDraftEdited();
        renderAll();
        return;
      }
      if (action === 'lottery-repeat') {
        const s = ensureDraftSettings();
        s.lottery.allow_repeat_in_batch = !!el.checked;
        settingsDraftEdited();
        return;
      }
      if (action === 'lottery-pity') {
        const s = ensureDraftSettings();
        s.lottery.enable_pity = !!el.checked;
        settingsDraftEdited();
        return;
      }
    }

    if (el.matches('input[data-setting-checkbox]')) {
      const s = ensureDraftSettings();
      if (el.dataset.settingCheckbox === 'default_muted') {
        s.default_muted = !!el.checked;
        settingsDraftEdited();
      }
      return;
    }

    if (el.matches('input[type="radio"][data-action="lottery-batch"]')) {
      const s = ensureDraftSettings();
      const n = Number(el.value);
      if (n === 1 || n === 5 || n === 10) {
        s.lottery.default_batch_size = n;
        settingsDraftEdited();
      }
      return;
    }

    if (el.matches('select[data-action]')) {
      const action = el.dataset.action;
      if (action === 'roster-group') {
        state.ui.rosterGroup = el.value || '';
        updateRosterTableOnly();
        return;
      }
      if (action === 'history-rarity') {
        state.ui.historyRarity = el.value || '';
        state.ui.historyPage = 1;
        updateHistoryBodyOnly();
        return;
      }
      if (action === 'history-mode') {
        state.ui.historyMode = el.value || '';
        state.ui.historyPage = 1;
        updateHistoryBodyOnly();
        return;
      }
      if (action === 'history-status') {
        state.ui.historyStatus = el.value || 'all';
        state.ui.historyPage = 1;
        updateHistoryBodyOnly();
        return;
      }
      if (action === 'blessing-status') {
        state.ui.blessingStatus = el.value || 'all';
        updateBlessingsBodyOnly();
        return;
      }
    }

    if (el.matches('input[type="number"][data-action="lottery-threshold"]')) {
      sanitizeThresholdNumber(el);
      return;
    }

    if (el.matches('[data-setting-game]')) {
      sanitizeGameNumber(el);
      return;
    }
  }

  function handlePageInput(event) {
    const el = event.target;
    if (!el || !dom.pageRoot.contains(el)) return;

    if (el.matches('[data-role="words-search"]')) {
      const meta = currentWordMeta();
      state.ui.wordsSearch[meta.key] = el.value;
      updateWordsListOnly();
      return;
    }
    if (el.matches('[data-role="blessings-search"]')) {
      state.ui.blessingSearch = el.value;
      updateBlessingsBodyOnly();
      return;
    }
    if (el.matches('[data-action="lottery-threshold"]')) {
      handleThresholdInput(el);
      return;
    }
    if (el.matches('[data-setting-field]')) {
      handleSettingFieldInput(el);
      return;
    }
    if (el.matches('[data-setting-game]')) {
      handleGameInput(el);
      return;
    }
  }

  function handleNavClick(event) {
    const btn = event.target.closest('.nav-item[data-page]');
    if (!btn || !dom.nav.contains(btn)) return;
    navigateTo(btn.dataset.page);
  }

  // ---------------------------------------------------------------------------
  // 初始化 / 锁屏 / 启动
  // ---------------------------------------------------------------------------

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
    if (dom.lockForm) {
      dom.lockForm.addEventListener('submit', handleLockSubmit);
    }
    if (dom.btnSwitchDir) dom.btnSwitchDir.addEventListener('click', handleSwitchDirClick);
    if (dom.btnOpenDir) dom.btnOpenDir.addEventListener('click', handleOpenConfigDir);
    if (dom.btnBackup) dom.btnBackup.addEventListener('click', handleTopbarBackup);
    if (dom.btnRefresh) dom.btnRefresh.addEventListener('click', handleRefreshClick);
    if (dom.btnValidation) dom.btnValidation.addEventListener('click', () => handleValidateNow(true));
    if (dom.nav) dom.nav.addEventListener('click', handleNavClick);
    if (dom.pageRoot) {
      dom.pageRoot.addEventListener('click', handlePageClick);
      dom.pageRoot.addEventListener('change', handlePageChange);
      dom.pageRoot.addEventListener('input', handlePageInput);
      dom.pageRoot.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && e.target && e.target.matches && e.target.matches('[data-role="words-search"], [data-role="blessings-search"]')) {
          e.preventDefault();
        }
      });
    }
    if (dom.discardDraftBtn) dom.discardDraftBtn.addEventListener('click', handleDiscardCurrentDraft);
    if (dom.externalReloadBtn) dom.externalReloadBtn.addEventListener('click', handleExternalBannerReload);
    if (dom.externalDismissBtn) dom.externalDismissBtn.addEventListener('click', handleExternalBannerDismiss);
    if (dom.bootRetry) dom.bootRetry.addEventListener('click', boot);
    window.addEventListener('focus', () => {
      checkExternalChanges();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') checkExternalChanges();
    });
  }

  function showLockScreen() {
    if (dom.bootScreen) dom.bootScreen.classList.add('hidden');
    if (dom.appShell) dom.appShell.classList.add('hidden');
    if (dom.lockScreen) dom.lockScreen.classList.remove('hidden');
    if (dom.lockDirPath) dom.lockDirPath.textContent = state.configDir || '—';
    if (dom.lockError) {
      dom.lockError.classList.add('hidden');
      dom.lockError.textContent = '';
    }
    if (dom.lockPin) {
      dom.lockPin.value = '';
      setTimeout(() => {
        try {
          dom.lockPin.focus();
        } catch (_) {
          // 忽略聚焦失败
        }
      }, 0);
    }
  }

  async function handleLockSubmit(event) {
    event.preventDefault();
    if (!state.payload) return;
    const pin = String((state.payload.settings && state.payload.settings.admin_pin) || '');
    const entered = dom.lockPin ? dom.lockPin.value : '';
    if (!pin) {
      if (dom.lockPin) dom.lockPin.value = '';
      if (dom.lockError) dom.lockError.classList.add('hidden');
      state.locked = false;
      await enterApp();
      return;
    }
    if (entered === pin) {
      if (dom.lockPin) dom.lockPin.value = '';
      if (dom.lockError) dom.lockError.classList.add('hidden');
      state.locked = false;
      await enterApp();
    } else {
      if (dom.lockError) {
        dom.lockError.textContent = 'PIN 不正确，请重新输入。';
        dom.lockError.classList.remove('hidden');
      }
      if (dom.lockPin) {
        dom.lockPin.select();
        dom.lockPin.focus();
      }
    }
  }

  let bootInProgress = false;

  async function boot() {
    if (bootInProgress) return;
    bootInProgress = true;
    state.unlocked = false;
    state.locked = false;
    if (dom.bootScreen) dom.bootScreen.classList.remove('hidden');
    if (dom.lockScreen) dom.lockScreen.classList.add('hidden');
    if (dom.appShell) dom.appShell.classList.add('hidden');
    if (dom.bootRetry) dom.bootRetry.classList.add('hidden');
    if (dom.bootMessage) {
      dom.bootMessage.classList.remove('is-error');
      dom.bootMessage.textContent = '正在读取配置…';
    }
    try {
      const results = await Promise.all([
        Bridge.invoke('load_config', {}),
        Bridge.invoke('get_config_dir', {}),
      ]);
      const payload = results[0];
      const dir = results[1];
      if (!payload || typeof payload !== 'object') {
        throw new Error('后端返回的配置数据格式不正确');
      }
      state.payload = payload;
      state.configDir = typeof dir === 'string' && dir ? dir : payload.config_dir || '';
      state.validation = null;
      state.signature = '';
      state.lastSignatureError = '';
      state.externalSignature = '';
      state.externalPromptedSignature = '';
      state.externalDismissedSignature = '';
      state.backups = [];
      state.backupsLoaded = false;
      state.backupsLoading = false;
      state.backupsError = '';
      state.ui.fieldErrors = {};
      state.ui.pickedMember = null;
      state.ui.pickedMemberId = '';
      state.ui.historyPage = 1;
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
      if (dom.bootRetry) dom.bootRetry.classList.remove('hidden');
    } finally {
      bootInProgress = false;
    }
  }

  async function enterApp() {
    if (!state.payload) return;
    state.locked = false;
    state.unlocked = true;
    if (dom.lockScreen) dom.lockScreen.classList.add('hidden');
    if (dom.bootScreen) dom.bootScreen.classList.add('hidden');
    if (dom.appShell) dom.appShell.classList.remove('hidden');
    if (!PAGE_TITLES[state.activePage]) state.activePage = 'overview';
    resetAllDraftsFromPayload();
    await refreshSignature({ quiet: true });
    await refreshValidation({ quiet: true });
    await refreshBackups({ quiet: true });
    renderAll();
    startPolling();
    bindMenuEvents();
  }

  async function bindMenuEvents() {
    if (state.menuBound) return;
    state.menuBound = true;
    try {
      await Bridge.listenMenu((id) => {
        if (!state.unlocked) return;
        switch (String(id || '')) {
          case 'open-config-dir':
            handleOpenConfigDir();
            break;
          case 'create-backup':
            handleTopbarBackup();
            break;
          case 'validate':
            handleValidateNow(true);
            break;
          case 'refresh':
            handleRefreshClick();
            break;
          default:
            break;
        }
      });
    } catch (err) {
      state.menuBound = false;
      handleError('监听菜单事件失败', err);
    }
  }

  function init() {
    cacheDom();
    bindStaticEvents();
    boot();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
