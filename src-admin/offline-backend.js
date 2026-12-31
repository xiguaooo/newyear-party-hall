/* ============================================================
 * offline-backend.js — 浏览器预览专用 localStorage 后端
 * 与 Rust party-core 保持同一命令协议；Tauri 桌面端不会使用本文件。
 * ============================================================ */
(function () {
  "use strict";

  const STORAGE_KEY = "newyear_party_hall_config_v2";
  const VALID_MODES = ["wheel", "redpack", "scratch", "blindbox", "reel", "bag", "meteor"];
  const VALID_MEDIA_TYPES = ["video", "audio", "none"];
  const FILES = ["settings", "state", "prizes", "words", "history", "blessings", "roster", "programs"];
  let cache = null;
  let revSeq = 0;

  const clone = (v) => JSON.parse(JSON.stringify(v));
  const pad = (n, len = 2) => String(n).padStart(len, "0");

  function nowParts() {
    const d = new Date();
    return {
      date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
      time: `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`,
      compact: `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`,
      stamp: `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`,
    };
  }

  function timestamp() {
    const p = nowParts();
    return `${p.date} ${p.time}`;
  }

  function newRevision() {
    revSeq += 1;
    return `${Date.now()}-${revSeq}`;
  }

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
    } catch (err) {
      throw new Error(`浏览器本地存储写入失败：${err.message || err}`);
    }
  }

  function touch() {
    cache.revision = newRevision();
    persist();
  }

  async function loadDefaults() {
    const url = new URL("defaults.json", document.baseURI).toString();
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error(`读取默认数据失败 (${res.status})`);
    return res.json();
  }

  async function getState() {
    let raw = null;
    try {
      raw = localStorage.getItem(STORAGE_KEY);
    } catch (err) {
      throw new Error(`浏览器本地存储不可用：${err.message || err}`);
    }
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.settings && Array.isArray(parsed.prizes)) {
          parsed.backups = parsed.backups || {};
          parsed.revision = parsed.revision || newRevision();
          if (!Array.isArray(parsed.programs)) parsed.programs = [];
          cache = parsed;
          try {
            const defs = await loadDefaults();
            if (!cache.settings.llm) cache.settings.llm = clone(defs.settings.llm);
            else {
              Object.keys(defs.settings.llm || {}).forEach((k) => {
                if (cache.settings.llm[k] === undefined) cache.settings.llm[k] = defs.settings.llm[k];
              });
            }
            if (cache.settings.games && cache.settings.games.idiom_turn_sec === undefined) {
              cache.settings.games.idiom_turn_sec = defs.settings.games.idiom_turn_sec || 30;
            }
            if (!Array.isArray(cache.words.idiom_chain)) cache.words.idiom_chain = clone(defs.words.idiom_chain || []);
            if (!Array.isArray(cache.settings.lyric_turn_songs)) cache.settings.lyric_turn_songs = clone(defs.settings.lyric_turn_songs || []);
          } catch (_err) {}
          return cache;
        }
      } catch (_err) {
        localStorage.removeItem(STORAGE_KEY);
      }
    }
    if (cache) return cache;
    const defaults = await loadDefaults();
    cache = {
      ...clone(defaults),
      dir: "浏览器预览模式（打包为桌面端后读取 config/）",
      backups: {},
      revision: newRevision(),
    };
    persist();
    return cache;
  }

  function payload(st) {
    const report = validateAll(st);
    return clone({
      settings: st.settings,
      state: st.state,
      prizes: st.prizes,
      words: st.words,
      history: st.history,
      blessings: st.blessings,
      roster: st.roster,
      programs: st.programs || [],
      config_dir: st.dir,
      revision: st.revision,
      warnings: [...report.errors, ...report.warnings],
    });
  }

  function isSafeMediaPath(path) {
    const s = String(path || "").trim();
    if (!s || s.includes("\\") || s.includes("\0")) return false;
    if (s.startsWith("/") || /^[a-zA-Z]:/.test(s)) return false;
    const parts = s.split("/");
    if (parts[0] !== "media") return false;
    for (let i = 0; i < parts.length; i += 1) {
      const seg = parts[i];
      if (!seg) return false;
      if (seg === ".." || seg === ".") return false;
    }
    return parts.length >= 2;
  }

  function validateAll(st) {
    const errors = [];
    const warnings = [];
    const details = [];
    const add = (severity, page, file, field, message) => {
      (severity === "error" ? errors : warnings).push(message);
      details.push({ severity, page, file, field, message });
    };
    const s = st.settings || {};
    const l = s.lottery || {};
    const g = s.games || {};

    if (Number(s.schema_version) !== 2) add("warning", "settings", "settings.json", "schema_version", "配置版本不是 2，已按兼容模式读取");
    if (!String(s.event_title || "").trim()) add("error", "settings", "settings.json", "event_title", "活动标题不能为空");
    const vol = Number(s.default_volume);
    if (!Number.isFinite(vol) || vol < 0 || vol > 1) add("error", "settings", "settings.json", "default_volume", "默认音量必须在 0 到 1 之间");
    if (String(s.admin_pin || "").length > 32) add("warning", "settings", "settings.json", "admin_pin", "管理 PIN 超过 32 位，建议保持简短");

    const ssr = Number(l.ssr_pity_threshold);
    const ur = Number(l.ur_pity_threshold);
    if (!Number.isInteger(ssr) || ssr < 1) add("error", "lottery", "settings.json", "lottery.ssr_pity_threshold", "SSR 保底阈值必须大于等于 1");
    if (!Number.isInteger(ur) || ur < ssr) add("error", "lottery", "settings.json", "lottery.ur_pity_threshold", "UR 保底阈值必须大于等于 SSR 保底阈值");
    if (![1, 5, 10].includes(Number(l.default_batch_size))) add("error", "lottery", "settings.json", "lottery.default_batch_size", "默认连抽档位只能是 1、5 或 10");
    const modes = Array.isArray(l.enabled_modes) ? l.enabled_modes : [];
    const seen = new Set();
    let validModes = 0;
    modes.forEach((m, idx) => {
      if (!VALID_MODES.includes(m)) add("error", "lottery", "settings.json", `lottery.enabled_modes[${idx}]`, `未知抽奖玩法：${m}`);
      else if (seen.has(m)) add("warning", "lottery", "settings.json", `lottery.enabled_modes[${idx}]`, `抽奖玩法重复启用：${m}`);
      else {
        seen.add(m);
        validModes += 1;
      }
    });
    if (validModes === 0) add("error", "lottery", "settings.json", "lottery.enabled_modes", "至少需要启用 1 个抽奖玩法");
    if (l.enable_pity === false) add("warning", "lottery", "settings.json", "lottery.enable_pity", "保底机制当前已关闭");

    if (Number(g.number_bomb_min) >= Number(g.number_bomb_max)) add("error", "settings", "settings.json", "games.number_bomb_min", "数字雷最小值必须小于最大值");
    if (Number(g.bomb_pass_min_sec) < 5) add("error", "settings", "settings.json", "games.bomb_pass_min_sec", "击鼓传福最短时间不能少于 5 秒");
    if (Number(g.bomb_pass_min_sec) >= Number(g.bomb_pass_max_sec)) add("error", "settings", "settings.json", "games.bomb_pass_max_sec", "击鼓传福最长时间必须大于最短时间");
    if (Number(g.charades_round_sec) <= 0) add("error", "settings", "settings.json", "games.charades_round_sec", "你比我猜回合时长必须大于 0");
    if (Number(g.draw_guess_round_sec) <= 0) add("error", "settings", "settings.json", "games.draw_guess_round_sec", "画笔接力时长必须大于 0");
    if (g.idiom_turn_sec !== undefined && Number(g.idiom_turn_sec) <= 0) add("error", "settings", "settings.json", "games.idiom_turn_sec", "飞花令回合计时必须大于 0");
    const llm = s.llm || {};
    if (llm.enabled) {
      const url = String(llm.base_url || "");
      const localHttp = /^http:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/i.test(url);
      if (!url.startsWith("http://") && !url.startsWith("https://")) add("error", "settings", "settings.json", "llm.base_url", "LLM Base URL 必须以 http:// 或 https:// 开头");
      if (!String(llm.api_key || "").trim() && !localHttp) add("error", "settings", "settings.json", "llm.api_key", "启用 LLM 时 API Key 不能为空（本地免密模型除外）");
      if (!String(llm.model || "").trim()) add("error", "settings", "settings.json", "llm.model", "启用 LLM 时模型名称不能为空");
      const aurl = String(llm.asr_url || "");
      if (!aurl.startsWith("http://") && !aurl.startsWith("https://")) add("error", "settings", "settings.json", "llm.asr_url", "ASR 语音识别接口地址必须以 http:// 或 https:// 开头");

      if (!String(llm.asr_key || "").trim() && !String(llm.api_key || "").trim()) add("error", "settings", "settings.json", "llm.asr_key", "请填写 ASR 密钥（或填写上方 API Key 供其复用）");
    }
    const timeoutSec = Number(llm.timeout_sec ?? 25);
    if (llm.timeout_sec !== undefined && (timeoutSec < 5 || timeoutSec > 120)) add("error", "settings", "settings.json", "llm.timeout_sec", "LLM 超时时间须在 5 到 120 秒之间");
    const temp = Number(llm.temperature ?? 0.75);
    if (llm.temperature !== undefined && (temp < 0 || temp > 2)) add("error", "settings", "settings.json", "llm.temperature", "LLM 温度须在 0 到 2 之间");

    const prizes = Array.isArray(st.prizes) ? st.prizes : [];
    if (!prizes.length) add("warning", "prizes", "prizes.json", "prizes", "奖品池为空，抽奖暂时无法进行");
    const ids = new Map();
    const orders = new Map();
    let drawable = 0;
    prizes.forEach((p, idx) => {
      const prefix = `prizes[${idx}]`;
      const id = String(p.id || "").trim();
      if (!id) add("error", "prizes", "prizes.json", `${prefix}.id`, "奖品 id 不能为空");
      else if (ids.has(id)) add("error", "prizes", "prizes.json", `${prefix}.id`, `奖品 id 重复：${id}（首次出现在第 ${ids.get(id) + 1} 项）`);
      else ids.set(id, idx);
      if (!String(p.name || "").trim()) add("error", "prizes", "prizes.json", `${prefix}.name`, "奖品名称不能为空");
      if (p.enabled !== false && Number(p.stock) > 0 && Number(p.weight) > 0) drawable += 1;
      if (Number(p.sort_order) > 0) {
        if (orders.has(Number(p.sort_order))) add("warning", "prizes", "prizes.json", `${prefix}.sort_order`, `排序值 ${p.sort_order} 与第 ${orders.get(Number(p.sort_order)) + 1} 项重复`);
        else orders.set(Number(p.sort_order), idx);
      }
    });
    if (prizes.length && drawable === 0) add("warning", "prizes", "prizes.json", "prizes", "当前没有“启用 + 有库存 + 权重大于 0”的奖品，抽奖会提示奖池已抽空");

    const w = st.words || {};
    const plain = [
      ["draw_guess", 12],
      ["bomb_pass", 10],
      ["charades", 12],
      ["blessings_presets", 20],
      ["idiom_chain", 24],
    ];
    plain.forEach(([field, min]) => {
      const arr = Array.isArray(w[field]) ? w[field] : [];
      arr.forEach((item, idx) => {
        if (!String(item || "").trim()) add("error", "words", "words.json", `${field}[${idx}]`, `${field} 第 ${idx + 1} 条为空`);
      });
      if (arr.length < min) add("warning", "words", "words.json", field, `${field} 当前 ${arr.length} 条，建议至少准备 ${min} 条`);
    });
    const quiz = Array.isArray(w.quiz) ? w.quiz : [];
    if (quiz.length < 10) add("warning", "words", "words.json", "quiz", `quiz 当前 ${quiz.length} 条，建议至少准备 10 条`);
    quiz.forEach((item, idx) => {
      if (!String(item.question || "").trim() || !String(item.answer || "").trim()) add("error", "words", "words.json", `quiz[${idx}]`, `quiz 第 ${idx + 1} 条缺题目或答案`);
    });
    const emoji = Array.isArray(w.emoji_guess) ? w.emoji_guess : [];
    if (emoji.length < 12) add("warning", "words", "words.json", "emoji_guess", `emoji_guess 当前 ${emoji.length} 条，建议至少准备 12 条`);
    emoji.forEach((item, idx) => {
      if (!String(item.clue || "").trim() || !String(item.answer || "").trim()) add("error", "words", "words.json", `emoji_guess[${idx}]`, `emoji_guess 第 ${idx + 1} 条缺线索或答案`);
    });
    const wyr = Array.isArray(w.would_you_rather) ? w.would_you_rather : [];
    if (wyr.length < 10) add("warning", "words", "words.json", "would_you_rather", `would_you_rather 当前 ${wyr.length} 条，建议至少准备 10 条`);
    wyr.forEach((item, idx) => {
      if (!String(item.option_a || "").trim() || !String(item.option_b || "").trim()) add("error", "words", "words.json", `would_you_rather[${idx}]`, `would_you_rather 第 ${idx + 1} 条缺 A 或 B 选项`);
    });

    const roster = Array.isArray(st.roster) ? st.roster : [];
    const rosterIds = new Set();
    const names = new Map();
    roster.forEach((m, idx) => {
      const id = String(m.id || "").trim();
      if (!id) add("error", "roster", "roster.json", `roster[${idx}].id`, `名单第 ${idx + 1} 项 id 为空`);
      else if (rosterIds.has(id)) add("error", "roster", "roster.json", `roster[${idx}].id`, `名单 id 重复：${id}`);
      else rosterIds.add(id);
      const name = String(m.name || "").trim();
      if (!name) add("error", "roster", "roster.json", `roster[${idx}].name`, `名单第 ${idx + 1} 项姓名为空`);
      else if (names.has(name)) add("warning", "roster", "roster.json", `roster[${idx}].name`, `姓名“${name}”与第 ${names.get(name) + 1} 项重复，请确认是否为同名同学`);
      else names.set(name, idx);
    });

    const history = Array.isArray(st.history) ? st.history : [];
    const recIds = new Set();
    history.forEach((h, idx) => {
      if (h.record_id && recIds.has(h.record_id)) add("warning", "history", "history.json", `history[${idx}].record_id`, "中奖记录 ID 重复");
      if (h.record_id) recIds.add(h.record_id);
    });

    const blessings = Array.isArray(st.blessings) ? st.blessings : [];
    blessings.forEach((b, idx) => {
      if (!String(b.author || "").trim()) add("warning", "blessings", "blessings.json", `blessings[${idx}].author`, `祈愿第 ${idx + 1} 条缺作者`);
      if (!String(b.content || "").trim()) add("error", "blessings", "blessings.json", `blessings[${idx}].content`, `祈愿第 ${idx + 1} 条内容为空`);
      if (!/^#[0-9a-fA-F]{6}$/.test(String(b.color || ""))) add("warning", "blessings", "blessings.json", `blessings[${idx}].color`, `祈愿第 ${idx + 1} 条颜色不是 #RRGGBB，将回退红色`);
    });

    const programs = Array.isArray(st.programs) ? st.programs : [];
    const programIds = new Map();
    const programOrders = new Map();
    programs.forEach((p, idx) => {
      const prefix = `programs[${idx}]`;
      const id = String(p.id || "").trim();
      if (!id) add("error", "programs", "programs.json", `${prefix}.id`, "节目 id 不能为空");
      else if (programIds.has(id)) add("error", "programs", "programs.json", `${prefix}.id`, `节目 id 重复：${id}（首次出现在第 ${programIds.get(id) + 1} 项）`);
      else programIds.set(id, idx);
      if (!String(p.title || "").trim()) add("error", "programs", "programs.json", `${prefix}.title`, `第 ${idx + 1} 个节目缺少标题`);
      const mtype = String(p.media_type || "none").trim();
      if (!VALID_MEDIA_TYPES.includes(mtype)) add("error", "programs", "programs.json", `${prefix}.media_type`, `第 ${idx + 1} 个节目的 media_type 只能是 video / audio / none`);
      const needsMedia = mtype === "video" || mtype === "audio";
      const mediaPath = String(p.media_path || "").trim();
      if (needsMedia) {
        if (!mediaPath) add("error", "programs", "programs.json", `${prefix}.media_path`, `第 ${idx + 1} 个节目缺少媒体文件路径`);
        else if (!isSafeMediaPath(mediaPath)) add("error", "programs", "programs.json", `${prefix}.media_path`, `第 ${idx + 1} 个节目的媒体路径必须是相对部署根目录的 media/... 路径，禁止绝对路径或 ..`);
      } else if (mediaPath && !isSafeMediaPath(mediaPath)) {
        add("error", "programs", "programs.json", `${prefix}.media_path`, `第 ${idx + 1} 个节目的媒体路径必须是 media/... 相对路径`);
      }
      const coverPath = String(p.cover_path || "").trim();
      if (coverPath && !isSafeMediaPath(coverPath)) add("error", "programs", "programs.json", `${prefix}.cover_path`, `第 ${idx + 1} 个节目的封面路径必须是 media/... 相对路径`);
      const slides = Array.isArray(p.slides) ? p.slides : [];
      if (slides.length > 200) add("error", "programs", "programs.json", `${prefix}.slides`, "单个放映项目的页数不能超过 200");
      const validAsset = (src) => {
        const v = String(src || "").trim();
        return !v || isSafeMediaPath(v) || v.startsWith("https://") || /^http:\/\/(127\.0\.0\.1|localhost):/i.test(v) || (v.startsWith("data:image/") && v.length <= 4000000);
      };
      const LAYOUTS = ["cover","title-body","split","three-cards","quote","media-left","full-media","grid","opera","timeline","closing","blank"];
      const TRANS = ["fade","slide","zoom","curtain","none"];
      const KINDS = ["text","image","video","audio","shape","badge","quote"];
      slides.forEach((sl, sidx) => {
        const sp = `${prefix}.slides[${sidx}]`;
        if (sl.layout && !LAYOUTS.includes(sl.layout)) add("error", "programs", "programs.json", `${sp}.layout`, `不支持的版式：${sl.layout}`);
        if (sl.transition && !TRANS.includes(sl.transition)) add("error", "programs", "programs.json", `${sp}.transition`, `不支持的转场：${sl.transition}`);
        if (Number(sl.duration_sec || 0) > 3600) add("error", "programs", "programs.json", `${sp}.duration_sec`, "单页自动换页不能超过 3600 秒");
        if (!validAsset(sl.bg_image)) add("error", "programs", "programs.json", `${sp}.bg_image`, "背景图须为 media/ 路径、https 地址或图片 Data URL");
        const els = Array.isArray(sl.elements) ? sl.elements : [];
        if (els.length > 100) add("error", "programs", "programs.json", `${sp}.elements`, "单页元素不能超过 100 个");
        els.forEach((el, eidx) => {
          const ep = `${sp}.elements[${eidx}]`;
          if (el.kind && !KINDS.includes(el.kind)) add("error", "programs", "programs.json", `${ep}.kind`, `不支持的元素类型：${el.kind}`);
          ["x","y","w","h"].forEach((k) => {
            const v = Number(el[k] ?? (k === "w" ? 80 : k === "h" ? 15 : 10));
            const ok = k === "w" || k === "h" ? (v > 0 && v <= 200) : (v >= -60 && v <= 160);
            if (!ok) add("error", "programs", "programs.json", `${ep}.${k}`, `元素 ${k} 超出范围`);
          });
          const fs = Number(el.font_size ?? 32);
          if (!(fs >= 8 && fs <= 300)) add("error", "programs", "programs.json", `${ep}.font_size`, "字号须在 8 到 300 之间");
          if (["image","video","audio"].includes(el.kind)) {
            if (!String(el.src || "").trim()) add("error", "programs", "programs.json", `${ep}.src`, `${el.kind} 元素缺少素材路径`);
          }
          if (!validAsset(el.src)) add("error", "programs", "programs.json", `${ep}.src`, "素材路径必须位于 media/ 内，或为允许的 URL / 图片 Data URL");
        });
      });
      const order = Number(p.order);
      if (order > 0) {
        if (programOrders.has(order)) add("warning", "programs", "programs.json", `${prefix}.order`, `节目排序值 ${order} 与第 ${programOrders.get(order) + 1} 项重复`);
        else programOrders.set(order, idx);
      }
    });

    const ltSongs = Array.isArray(s.lyric_turn_songs) ? s.lyric_turn_songs : [];
    ltSongs.forEach((sg, idx) => {
      const lp = `lyric_turn_songs[${idx}]`;
      if (!String(sg.title || '').trim()) add('error', 'settings', 'settings.json', `${lp}.title`, '歌词转身歌曲名称不能为空');
      const au = String(sg.audio_path || '').trim();
      if (au && !isSafeMediaPath(au) && !au.startsWith('https://') && !au.startsWith('blob:') && !au.startsWith('data:audio/')) {
        add('error', 'settings', 'settings.json', `${lp}.audio_path`, '歌曲音频路径须为 media/... 相对路径或 https:// 链接');
      }
      const trs = Array.isArray(sg.triggers) ? sg.triggers : [];
      if (!trs.length) add('warning', 'settings', 'settings.json', `${lp}.triggers`, `歌曲「${sg.title}」尚未添加触发字眼`);
      trs.forEach((tr, tidx) => {
        if (!String(tr.word || '').trim()) add('error', 'settings', 'settings.json', `${lp}.triggers[${tidx}].word`, '触发字眼不能为空');
        const ts = Number(tr.time_sec);
        if (!Number.isFinite(ts) || ts < -1 || ts > 86400) add('error', 'settings', 'settings.json', `${lp}.triggers[${tidx}].time_sec`, '触发时间点须为 -1（不定时）或 0~86400 秒');
      });
    });
    return { ok: errors.length === 0, errors, warnings, details };
  }

  function errorsFor(report, pages) {
    return [...new Set(report.details.filter((d) => d.severity === "error" && pages.includes(d.page)).map((d) => d.message))];
  }

  function rejectErrors(errors) {
    if (errors.length) throw new Error(`配置校验失败：\n- ${errors.join("\n- ")}`);
  }

  function safeSettings(st) {
    const s = clone(st.settings || {});
    s.lottery = s.lottery || {};
    s.games = s.games || {};
    const l = s.lottery;
    const g = s.games;
    if (!Number.isFinite(Number(s.default_volume))) s.default_volume = 0.82;
    s.default_volume = Math.max(0, Math.min(1, Number(s.default_volume)));
    l.ssr_pity_threshold = Math.max(1, Number(l.ssr_pity_threshold) || 8);
    l.ur_pity_threshold = Math.max(l.ssr_pity_threshold, Number(l.ur_pity_threshold) || 20);
    const seen = new Set();
    l.enabled_modes = (Array.isArray(l.enabled_modes) ? l.enabled_modes : []).filter((m) => VALID_MODES.includes(m) && !seen.has(m) && seen.add(m));
    if (!l.enabled_modes.length) l.enabled_modes = VALID_MODES.slice();
    if (![1, 5, 10].includes(Number(l.default_batch_size))) l.default_batch_size = 1;
    if (Number(g.number_bomb_min) >= Number(g.number_bomb_max)) {
      g.number_bomb_min = 1;
      g.number_bomb_max = 100;
    }
    if (Number(g.bomb_pass_min_sec) < 5 || Number(g.bomb_pass_min_sec) >= Number(g.bomb_pass_max_sec)) {
      g.bomb_pass_min_sec = 15;
      g.bomb_pass_max_sec = 45;
    }
    if (Number(g.charades_round_sec) <= 0) g.charades_round_sec = 60;
    if (Number(g.draw_guess_round_sec) <= 0) g.draw_guess_round_sec = 90;
    if (!Number(g.idiom_turn_sec)) g.idiom_turn_sec = 30;
    if (!Array.isArray(s.lyric_turn_songs)) s.lyric_turn_songs = [];
    if (!s.llm) s.llm = { enabled: false, base_url: "https://api.deepseek.com/v1", api_key: "", model: "deepseek-chat", timeout_sec: 25, temperature: 0.75, asr_url: "https://api.deepseek.com/v1/tools/asr", asr_model: "", asr_key: "" };
    return s;
  }

  function nextPrefixedId(existing, prefix) {
    let max = 0;
    existing.forEach((id) => {
      if (String(id).startsWith(prefix)) {
        const n = Number(String(id).slice(prefix.length));
        if (Number.isInteger(n)) max = Math.max(max, n);
      }
    });
    return `${prefix}${pad(max + 1, 3)}`;
  }

  function nextSequences(history, compact) {
    const recPrefix = `rec_${compact}_`;
    const batchPrefix = `batch_${compact}_`;
    let rec = 0;
    let batch = 0;
    history.forEach((h) => {
      if (String(h.record_id || "").startsWith(recPrefix)) {
        const n = Number(String(h.record_id).slice(recPrefix.length));
        if (Number.isInteger(n)) rec = Math.max(rec, n);
      }
      if (String(h.batch_id || "").startsWith(batchPrefix)) {
        const n = Number(String(h.batch_id).slice(batchPrefix.length));
        if (Number.isInteger(n)) batch = Math.max(batch, n);
      }
    });
    return { rec: rec + 1, batch: batch + 1 };
  }

  function weightedPick(candidates, prizes) {
    const total = candidates.reduce((sum, idx) => sum + Number(prizes[idx].weight || 0), 0);
    if (total <= 0) return null;
    let roll = Math.random() * total;
    for (const idx of candidates) {
      const w = Number(prizes[idx].weight || 0);
      if (roll < w) return idx;
      roll -= w;
    }
    return candidates[candidates.length - 1];
  }

  function baseCandidates(prizes, batch, allowRepeat, selected) {
    const all = [];
    prizes.forEach((p, idx) => {
      if (p.enabled !== false && Number(p.stock) > 0 && Number(p.weight) > 0 && (!batch || p.allow_in_batch !== false)) all.push(idx);
    });
    if (batch && !allowRepeat) {
      return [all.filter((idx) => !selected.has(prizes[idx].id)), all];
    }
    return [all.slice(), all];
  }

  function applyRarity(state, rarity) {
    if (rarity === "UR") {
      state.pity_since_ssr = 0;
      state.pity_since_ur = 0;
    } else if (rarity === "SSR") {
      state.pity_since_ssr = 0;
      state.pity_since_ur = Number(state.pity_since_ur || 0) + 1;
    } else {
      state.pity_since_ssr = Number(state.pity_since_ssr || 0) + 1;
      state.pity_since_ur = Number(state.pity_since_ur || 0) + 1;
    }
  }

  function drawBatch(st, mode, count, winnerName) {
    count = Number(count);
    if (!Number.isInteger(count) || count < 1 || count > 20) throw new Error("连抽数量必须在 1 到 20 之间");
    const settings = safeSettings(st);
    const prizes = clone(st.prizes || []);
    const history = clone(st.history || []);
    const state = clone(st.state || {});
    const batch = count > 1;
    const modeLabel = String(mode || "").trim() || "未知模式";
    const winner = String(winnerName || "").trim();
    const p = nowParts();
    const ts = `${p.date} ${p.time}`;
    const seq = nextSequences(history, p.compact);
    const batchId = `batch_${p.compact}_${pad(seq.batch, 2)}`;
    let recSeq = seq.rec;
    const selected = new Set();
    let repeatNotice = false;
    const notices = [];
    const results = [];

    for (let i = 0; i < count; i += 1) {
      let [candidates, all] = baseCandidates(prizes, batch, settings.lottery.allow_repeat_in_batch !== false, selected);
      if (!candidates.length) {
        if (batch && settings.lottery.allow_repeat_in_batch === false && all.length) {
          candidates = all;
          if (!repeatNotice) {
            notices.push("同批不重复候选已用尽，剩余抽取已自动允许重复");
            repeatNotice = true;
          }
        } else break;
      }
      let forced = false;
      if (settings.lottery.enable_pity !== false) {
        if (Number(state.pity_since_ur || 0) + 1 >= settings.lottery.ur_pity_threshold) {
          const pool = candidates.filter((idx) => prizes[idx].rarity === "UR" && prizes[idx].pity_eligible !== false);
          if (pool.length) {
            candidates = pool;
            forced = true;
          }
        }
        if (!forced && Number(state.pity_since_ssr || 0) + 1 >= settings.lottery.ssr_pity_threshold) {
          const pool = candidates.filter((idx) => ["SSR", "UR"].includes(prizes[idx].rarity) && prizes[idx].pity_eligible !== false);
          if (pool.length) {
            candidates = pool;
            forced = true;
          }
        }
      }
      const chosen = weightedPick(candidates, prizes);
      if (chosen === null) break;
      const rarity = prizes[chosen].rarity;
      prizes[chosen].stock = Math.max(0, Number(prizes[chosen].stock) - 1);
      const prize = clone(prizes[chosen]);
      applyRarity(state, rarity);
      state.total_draws = Number(state.total_draws || 0) + 1;
      selected.add(prize.id);
      const entry = {
        record_id: `rec_${p.compact}_${pad(recSeq, 3)}`,
        batch_id: batchId,
        timestamp: ts,
        prize_id: prize.id,
        prize_name: prize.name,
        rarity,
        mode: modeLabel,
        winner_name: winner,
        pity_triggered: forced,
        undone: false,
      };
      recSeq += 1;
      history.push(entry);
      results.push({ prize, entry });
    }

    if (!results.length) throw new Error("奖池库存已全部抽空！请在配置端补充库存后再试。");
    const drawn = results.length;
    const partial = drawn < count;
    if (partial) notices.push(`奖池已抽空，本次实抽 ${drawn}/${count} 份`);
    st.prizes = prizes;
    st.history = history;
    st.state = state;
    touch();
    return clone({
      batch_id: batchId,
      results,
      requested: count,
      drawn,
      partial,
      message: notices.length ? notices.join("；") : null,
      notices,
      prizes,
      history,
      state,
    });
  }

  function undo(st, recordId) {
    const history = st.history || [];
    let idx = -1;
    if (recordId !== undefined && recordId !== null) {
      const id = String(recordId).trim();
      if (!id) throw new Error("中奖记录 ID 不能为空");
      for (let i = history.length - 1; i >= 0; i -= 1) {
        if (history[i].record_id === id && !history[i].undone) {
          idx = i;
          break;
        }
      }
    } else {
      for (let i = history.length - 1; i >= 0; i -= 1) {
        if (!history[i].undone) {
          idx = i;
          break;
        }
      }
    }
    if (idx < 0) throw new Error("未找到可撤销的中奖记录（可能已被撤销）");
    history[idx].undone = true;
    const record = clone(history[idx]);
    const prize = (st.prizes || []).find((p) => p.id === record.prize_id);
    let stockRestored = false;
    if (prize) {
      prize.stock = Number(prize.stock || 0) + 1;
      stockRestored = true;
    }
    touch();
    return clone({
      record,
      prizes: st.prizes,
      history: st.history,
      state: st.state,
      stock_restored: stockRestored,
      message: stockRestored ? null : "奖品已从奖池删除，仅撤销了中奖记录，未补回库存",
    });
  }

  function snapshotFiles(st) {
    const files = {};
    FILES.forEach((key) => {
      files[key] = clone(st[key]);
    });
    return files;
  }

  function safeTag(tag) {
    const cleaned = String(tag || "")
      .trim()
      .replace(/[^\w\u4e00-\u9fa5-]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 32);
    return cleaned || "manual";
  }

  function createBackupInternal(st, tag) {
    const p = nowParts();
    const safe = safeTag(tag);
    let name = `${p.stamp}_${safe}`;
    let seq = 2;
    while (st.backups[name]) {
      name = `${p.stamp}_${safe}_${seq}`;
      seq += 1;
    }
    const createdAt = `${p.date} ${p.time}`;
    st.backups[name] = { tag: safe, created_at: createdAt, files: snapshotFiles(st) };
    st.state.last_backup_at = createdAt;
    touch();
    const files = st.backups[name].files;
    return {
      name,
      tag: safe,
      created_at: createdAt,
      size_bytes: new Blob([JSON.stringify(files)]).size,
      file_count: FILES.length,
    };
  }

  function csvCell(value) {
    let s = String(value == null ? "" : value);
    if (/^[=+\-@]/.test(s.trimStart())) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  function downloadCsv(stem, rows) {
    const text = rows.map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
    const p = nowParts();
    const filename = `${stem}_${p.stamp}.csv`;
    const blob = new Blob(["\uFEFF" + text], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    return `浏览器下载：${filename}`;
  }

  async function invoke(cmd, args = {}) {
    const st = await getState();
    switch (cmd) {
      case "load_config":
        return payload(st);
      case "validate_config":
        return validateAll(st);
      case "get_config_dir":
        return st.dir;
      case "config_signature":
        return st.revision;
      case "set_config_dir": {
        const path = String(args.path || "").trim();
        if (!path) throw new Error("配置目录路径不能为空");
        st.dir = path;
        touch();
        return payload(st);
      }
      case "save_settings": {
        const next = clone(args.settings);
        next.schema_version = 2;
        const report = validateAll({ ...st, settings: next });
        rejectErrors(errorsFor(report, ["settings", "lottery"]));
        st.settings = next;
        touch();
        return payload(st);
      }
      case "save_prizes": {
        const next = clone(args.prizes || []);
        next.forEach((p, idx) => {
          if (!p.sort_order) p.sort_order = idx + 1;
        });
        const report = validateAll({ ...st, prizes: next });
        rejectErrors(errorsFor(report, ["prizes"]));
        st.prizes = next;
        touch();
        return payload(st);
      }
      case "save_words": {
        const next = clone(args.words);
        const report = validateAll({ ...st, words: next });
        rejectErrors(errorsFor(report, ["words"]));
        st.words = next;
        touch();
        return payload(st);
      }
      case "save_roster": {
        const next = clone(args.roster || []);
        const report = validateAll({ ...st, roster: next });
        rejectErrors(errorsFor(report, ["roster"]));
        st.roster = next;
        touch();
        return payload(st);
      }
      case "save_programs": {
        const next = clone(args.programs || []);
        next.forEach((p, idx) => {
          if (!p.order) p.order = idx + 1;
          if (!p.media_type) p.media_type = "none";
          if (p.enabled === undefined) p.enabled = true;
          if (!p.project_kind) p.project_kind = Array.isArray(p.slides) && p.slides.length ? "deck" : "media";
          if (!p.theme) p.theme = "cinnabar";
          if (!Array.isArray(p.slides)) p.slides = [];
          p.slides.forEach((sl, sidx) => {
            if (!sl.id) sl.id = `sl_${idx + 1}_${sidx + 1}`;
            if (!sl.layout) sl.layout = "title-body";
            if (!sl.theme) sl.theme = p.theme;
            if (!sl.transition) sl.transition = "fade";
            sl.elements = Array.isArray(sl.elements) ? sl.elements : [];
            sl.elements.forEach((el, eidx) => {
              if (!el.id) el.id = `el_${sidx}_${eidx}`;
              if (!Number(el.font_size)) el.font_size = 32;
              if (!Number(el.opacity) || Number(el.opacity) <= 0) el.opacity = 1;
              if (!Number(el.line_height) || Number(el.line_height) < 0.9) el.line_height = 1.25;
            });
          });
        });
        const report = validateAll({ ...st, programs: next });
        rejectErrors(errorsFor(report, ["programs"]));
        st.programs = next;
        touch();
        return payload(st);
      }
      case "import_media":
        throw new Error("浏览器预览模式不支持导入本地媒体，请在桌面端或手动编辑 media/ 下的相对路径");
      case "check_program_media": {
        const missing = [];
        for (const p of st.programs || []) {
          if (p.enabled === false) continue;
          const title = p.title || p.id || "未命名节目";
          if (p.media_type === "video" || p.media_type === "audio") {
            const rel = String(p.media_path || "").trim();
            let ok = false;
            if (rel) {
              try {
                const res = await fetch(new URL(`../${rel}`, document.baseURI).toString(), { method: "HEAD" });
                ok = res.ok;
              } catch (_err) {
                ok = false;
              }
            }
            if (!ok) missing.push({ program_id: p.id || "", title, kind: p.media_type, path: rel });
          }
          const cover = String(p.cover_path || "").trim();
          if (cover) {
            let ok = false;
            try {
              const res = await fetch(new URL(`../${cover}`, document.baseURI).toString(), { method: "HEAD" });
              ok = res.ok;
            } catch (_err) {
              ok = false;
            }
            if (!ok) missing.push({ program_id: p.id || "", title, kind: "cover", path: cover });
          }
        }
        return { missing, warnings: missing.length ? [`有 ${missing.length} 个已启用节目的媒体文件缺失或为空`] : [] };
      }
      case "export_deploy_bundle":
        throw new Error("浏览器预览模式不支持导出 U 盘部署包，请在桌面端使用");
      case "pick_folder":
      case "pick_media_file":
        throw new Error("浏览器预览模式不支持系统文件选择，请在桌面端使用");
      case "get_media_base_url":
        return "../";
      case "open_log_dir":
        throw new Error("浏览器预览模式不支持打开系统目录，请在桌面端使用");
      case "restock_prizes":
        (st.prizes || []).forEach((p) => {
          p.stock = Number(p.initial_stock ?? p.stock) || 0;
        });
        touch();
        return payload(st);
      case "reset_pity_state":
        st.state.pity_since_ssr = 0;
        st.state.pity_since_ur = 0;
        touch();
        return payload(st);
      case "draw_prize": {
        const batch = drawBatch(st, args.mode, 1, args.winnerName);
        const first = batch.results[0];
        return clone({
          prize: first.prize,
          entry: first.entry,
          prizes: batch.prizes,
          history: batch.history,
          state: batch.state,
        });
      }
      case "draw_prize_batch":
        return drawBatch(st, args.mode, args.count, args.winnerName);
      case "undo_draw_by_id":
        return undo(st, args.recordId);
      case "undo_last_draw":
        return undo(st, null);
      case "add_blessing": {
        const content = String(args.content || "").trim();
        if (!content) throw new Error("祝福内容不能为空");
        const p = nowParts();
        const list = st.blessings || [];
        const id = nextPrefixedId(list.map((b) => b.id), `bl_${p.compact}_`);
        const color = /^#[0-9a-fA-F]{6}$/.test(String(args.color || "").trim())
          ? String(args.color).trim().toLowerCase()
          : "#c82828";
        list.push({
          id,
          author: String(args.author || "").trim() || "匿名同学",
          content,
          keyword: String(args.keyword || "").trim() || "如愿",
          color,
          timestamp: `${p.date} ${p.time}`,
          approved: !!args.approved,
        });
        st.blessings = list;
        touch();
        return clone(list);
      }
      case "toggle_blessing_approved": {
        const item = (st.blessings || []).find((b) => b.id === args.id);
        if (!item) throw new Error(`未找到祈愿：${args.id}`);
        item.approved = !!args.approved;
        touch();
        return clone(st.blessings);
      }
      case "delete_blessing": {
        const before = (st.blessings || []).length;
        st.blessings = (st.blessings || []).filter((b) => b.id !== args.id);
        if (st.blessings.length === before) throw new Error(`未找到祈愿：${args.id}`);
        touch();
        return clone(st.blessings);
      }
      case "clear_blessings":
        st.blessings = [];
        touch();
        return [];
      case "pick_random_member": {
        const group = String(args.group || "").trim();
        const excludeWon = !!args.excludeWon;
        const candidates = (st.roster || []).filter(
          (m) => !m.excluded && (!group || m.group === group) && (!excludeWon || Number(m.won_count || 0) === 0)
        );
        if (!candidates.length) throw new Error(excludeWon ? "当前筛选条件下没有尚未中奖且未排除的同学" : "当前筛选条件下没有可抽取的同学，请先在配置端导入名单");
        const member = candidates[Math.floor(Math.random() * candidates.length)];
        member.won_count = Number(member.won_count || 0) + 1;
        touch();
        return clone({ member, roster: st.roster });
      }
      case "list_backups":
        return Object.entries(st.backups || {})
          .map(([name, b]) => ({
            name,
            tag: b.tag,
            created_at: b.created_at,
            size_bytes: new Blob([JSON.stringify(b.files)]).size,
            file_count: FILES.length,
          }))
          .sort((a, b) => b.name.localeCompare(a.name));
      case "create_backup":
        return createBackupInternal(st, args.tag || "manual");
      case "restore_backup": {
        const name = String(args.name || "");
        if (!name || name.includes("/") || name.includes("\\") || name.includes("..")) throw new Error("备份名称不合法");
        const backup = (st.backups || {})[name];
        if (!backup) throw new Error(`未找到备份快照：${name}`);
        const report = validateAll(backup.files);
        if (!report.ok) throw new Error(`备份内容校验未通过：${report.errors.join("；")}`);
        createBackupInternal(st, "pre_restore");
        const liveBackupAt = st.state.last_backup_at;
        const files = clone(backup.files);
        files.state.last_backup_at = liveBackupAt;
        if (!Array.isArray(files.programs)) files.programs = [];
        FILES.forEach((key) => {
          st[key] = files[key];
        });
        touch();
        return payload(st);
      }
      case "reset_history": {
        createBackupInternal(st, "auto_reset");
        st.history = [];
        if (args.restoreStock) {
          (st.prizes || []).forEach((p) => {
            p.stock = Number(p.initial_stock ?? p.stock) || 0;
          });
          st.state.pity_since_ssr = 0;
          st.state.pity_since_ur = 0;
          st.state.total_draws = 0;
        }
        touch();
        return payload(st);
      }
      case "export_history_csv": {
        const rows = [["记录ID", "批次ID", "时间", "奖品ID", "奖品名称", "稀有度", "玩法", "中奖人", "触发保底", "是否撤销"]];
        (st.history || []).forEach((h) => {
          rows.push([h.record_id, h.batch_id, h.timestamp, h.prize_id, h.prize_name, h.rarity, h.mode, h.winner_name, h.pity_triggered ? "是" : "否", h.undone ? "是" : "否"]);
        });
        return downloadCsv("history", rows);
      }
      case "export_blessings_csv": {
        const rows = [["ID", "作者", "祝福内容", "关键词", "卡片颜色", "提交时间", "是否展示"]];
        (st.blessings || []).forEach((b) => {
          rows.push([b.id, b.author, b.content, b.keyword, b.color, b.timestamp, b.approved ? "是" : "否"]);
        });
        return downloadCsv("blessings", rows);
      }
      case "open_config_dir":
        throw new Error("浏览器预览模式不支持打开系统目录，请在桌面端使用");
      case "set_window_fullscreen": {
        const want = !!args.fullscreen;
        if (want && !document.fullscreenElement) { await document.documentElement.requestFullscreen?.(); return true; }
        if (!want && document.fullscreenElement) { await document.exitFullscreen?.(); return false; }
        return want;
      }
      case "llm_chat": {
        const cfg = (st.settings && st.settings.llm) || {};
        if (!cfg.enabled) throw new Error("尚未启用 LLM，请在老师配置端「系统设置 → AI 大模型」中开启");
        let url = String(cfg.base_url || "").replace(/\/+$/, "");
        if (!url.endsWith("/chat/completions")) url += "/chat/completions";
        const localHttp = /^http:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/i.test(url);
        if (!url.startsWith("https://") && !localHttp) throw new Error("远端 LLM 接口必须使用 https://");
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), Math.max(5, Number(cfg.timeout_sec) || 25) * 1000);
        try {
          const headers = { "Content-Type": "application/json" };
          if (cfg.api_key) headers.Authorization = `Bearer ${cfg.api_key}`;
          const body = { model: cfg.model || "gpt-4o-mini", temperature: Number(cfg.temperature ?? 0.75), stream: false, messages: [{ role: "system", content: String(args.systemPrompt || args.system_prompt || "你是班级元旦晚会的金牌导演与幽默主持人。") }, { role: "user", content: String(args.prompt || "") }] };
          if (args.jsonMode || args.json_mode) body.response_format = { type: "json_object" };
          const res = await fetch(url, { method: "POST", headers, body: JSON.stringify(body), signal: ctrl.signal });
          const data = await res.json();
          if (!res.ok) throw new Error((data && data.error && data.error.message) || `HTTP ${res.status}`);
          const text = data.choices && data.choices[0] && data.choices[0].message ? data.choices[0].message.content : "";
          if (!text) throw new Error("模型返回了空内容");
          return { content: text, model: data.model || cfg.model || "" };
        } finally {
          clearTimeout(timer);
        }
      }
      case "asr_transcribe": {
        const cfg = (st.settings && st.settings.llm) || {};
        if (!cfg.enabled) throw new Error("尚未启用 AI 能力，请在配置端「系统设置 → AI 大模型与语音」中开启并保存");
        const aurl = String(cfg.asr_url || "").trim().replace(/\/+$/, "");
        const akey = String(cfg.asr_key || "").trim() || String(cfg.api_key || "").trim();
        const localHttp = /^http:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/i.test(aurl);
        if (!aurl.startsWith("https://") && !localHttp) throw new Error("ASR 接口请使用 https://（本机 127.0.0.1 / localhost 除外）");
        if (!akey) throw new Error("未配置 ASR 密钥（asr_key 或 api_key）");
        const b64 = String(args.audioBase64 || args.audio_base64 || "").replace(/^data:[^;]+;base64,/, "");
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
        if (bytes.length < 64) throw new Error("录音时间太短，请至少说话 1 秒再松开");
        const mime = String(args.mimeType || args.mime_type || "audio/wav");
        const ext = mime.includes("mp4") || mime.includes("m4a") ? "m4a" : mime.includes("ogg") ? "ogg" : mime.includes("wav") ? "wav" : "webm";
        const fd = new FormData();
        fd.append("file", new Blob([bytes], { type: mime }), `speech.${ext}`);
        const dsAsr = aurl.includes("api.deepseek.com") || aurl.endsWith("/tools/asr");
        if (!dsAsr) {
          if (cfg.asr_model) fd.append("model", cfg.asr_model);
          fd.append("language", "zh");
        }
        const res = await fetch(aurl, { method: "POST", headers: { Authorization: `Bearer ${akey}` }, body: fd });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error((data && data.error && data.error.message) || (data && data.message) || `HTTP ${res.status}`);
        if (!data.text || !String(data.text).trim()) throw new Error("没有识别到清晰的人声，请靠近麦克风重试");
        return { text: String(data.text).trim() };
      }
      case "toggle_fullscreen": {
        if (!document.fullscreenElement) {
          await document.documentElement.requestFullscreen?.();
          return true;
        }
        await document.exitFullscreen?.();
        return false;
      }
      default:
        throw new Error(`浏览器预览后端不支持命令：${cmd}`);
    }
  }

  window.PartyLocal = { invoke };
})();
