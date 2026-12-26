/* ============================================================
 * app.js — 核心应用壳层、Tauri v2 IPC 桥接、多点触控工具与路由
 * 当运行于普通浏览器预览时自动启用 localStorage 演示兜底数据
 * ============================================================ */
(function () {
  "use strict";

  const FALLBACK_STORAGE_KEY = "ny_party_hall_fallback_v1";

  const FALLBACK_WORDS = {
    draw_guess: [
      "晚自习偷吃辣条", "班主任窗口暗中观察", "学霸考前说没复习", "体育老师又生病了",
      "早八踩点冲进教室", "课间十分钟狂补作业", "大扫除集体摸鱼", "食堂阿姨抖勺绝技",
      "奥特曼打小怪兽", "长颈鹿吃火锅", "企鹅蹦迪", "自由女神喝奶茶",
      "恐龙骑自行车", "宇航员放风筝", "火锅里的毛肚", "手机只剩百分之一电",
      "猫猫拳", "熬夜赶PPT", "元旦晚会拆盲盒", "雨伞被风吹翻",
    ],
    bomb_pass: [
      "说出一个两个字的水果", "说一句班主任最爱说的口头禅", "说出一种蓝色或白色的东西",
      "说出一种冬天必吃的美食", "说出一门让你最头疼的科目名", "说出一个带数字的四字成语",
      "说出一首周杰伦的歌名", "说出一种带辣味的零食", "说出一种你在食堂最爱点的菜",
      "说出一个新年最想收到的礼物", "说出一种容易踩雷的奶茶加料", "说出一个你天天打开的APP",
    ],
    charades: [
      "鸡飞狗跳", "掩耳盗铃", "对牛弹琴", "守株待兔", "一石二鸟", "芭蕾舞",
      "相扑", "潜水", "蹦极", "拔河", "吃超酸柠檬", "踩到乐高",
      "偷吃被抓包", "假装看书其实睡觉", "机器人跳舞", "霸王龙鼓掌", "袋鼠拳击",
    ],
    quiz: [
      { question: "化学元素符号“Au”代表哪种金属？", answer: "金（黄金）", category: "常识" },
      { question: "太阳系中体积最大的行星是哪颗？", answer: "木星", category: "天文" },
      { question: "一斤棉花和一斤铁在真空里哪个更重？", answer: "一样重", category: "脑筋急转弯" },
      { question: "标准钢琴一共有多少个琴键？", answer: "88 个（52 白 + 36 黑）", category: "音乐" },
      { question: "“素胚勾勒出青花笔锋浓转淡”出自哪首歌？", answer: "《青花瓷》", category: "听歌猜曲" },
      { question: "人体最大的器官是什么？", answer: "皮肤", category: "生物" },
      { question: "什么东西越洗越脏？", answer: "水", category: "脑筋急转弯" },
      { question: "什么门永远关不上？", answer: "球门", category: "脑筋急转弯" },
    ],
  };

  const FALLBACK_PRIZES = [
    { id: "ur_grand", name: "机械键盘 / 拍立得礼盒", rarity: "UR", stock: 1, weight: 3 },
    { id: "ur_pass", name: "免作业金牌特权卡 ×1", rarity: "UR", stock: 2, weight: 5 },
    { id: "ssr_buds", name: "头戴式降噪耳机 / 蓝牙音箱", rarity: "SSR", stock: 3, weight: 10 },
    { id: "ssr_lamp", name: "星空氛围投影小夜灯", rarity: "SSR", stock: 4, weight: 12 },
    { id: "sr_mug", name: "不锈钢高颜值保温杯", rarity: "SR", stock: 6, weight: 18 },
    { id: "sr_snack", name: "豪华进口零食大礼包", rarity: "SR", stock: 8, weight: 22 },
    { id: "sr_blindbox", name: "限定潮玩桌面盲盒", rarity: "SR", stock: 6, weight: 18 },
    { id: "r_note", name: "复古烫金手账本套装", rarity: "R", stock: 15, weight: 35 },
    { id: "r_candy", name: "大白兔 + 果汁软糖福袋", rarity: "R", stock: 25, weight: 45 },
    { id: "r_stickers", name: "新年限定贴纸 + 中性笔礼袋", rarity: "R", stock: 30, weight: 50 },
  ];

  function deepClone(v) {
    return JSON.parse(JSON.stringify(v));
  }

  function loadFallbackState() {
    try {
      const raw = localStorage.getItem(FALLBACK_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.words && Array.isArray(parsed.prizes)) {
          return parsed;
        }
      }
    } catch (_e) {}
    return {
      words: deepClone(FALLBACK_WORDS),
      prizes: deepClone(FALLBACK_PRIZES),
      history: [],
      config_dir: "浏览器预览模式（打包为 Tauri 桌面端后自动读取 exe 同级 config/）",
    };
  }

  function saveFallbackState(st) {
    try {
      localStorage.setItem(FALLBACK_STORAGE_KEY, JSON.stringify(st));
    } catch (_e) {}
  }

  const getTauriInvoke = () => {
    if (window.__TAURI__ && window.__TAURI__.core && typeof window.__TAURI__.core.invoke === "function") {
      return window.__TAURI__.core.invoke;
    }
    return null;
  };

  window.Games = window.Games || {};

  const App = {
    config: null,
    currentRoute: "lobby",
    activeModule: null,
    toastTimer: null,
    shakeTimer: null,
    resetConfirmArmed: false,
    resetConfirmTimer: null,

    async init() {
      const fxCanvas = document.getElementById("fx-canvas");
      if (window.FX && fxCanvas) window.FX.init(fxCanvas);

      this._setupKioskGuards();
      this._bindShellControls();
      this._bindLobbyCards();

      // 首次触控任意位置解锁 Web Audio
      document.addEventListener(
        "pointerdown",
        () => {
          if (window.AudioEngine) window.AudioEngine.unlock();
        },
        { passive: true }
      );

      await this.loadConfig(false);
    },

    _setupKioskGuards() {
      document.addEventListener("contextmenu", (e) => e.preventDefault());
      document.addEventListener("dragstart", (e) => e.preventDefault());
      document.addEventListener("selectstart", (e) => {
        if (e.target && e.target.tagName !== "INPUT") {
          e.preventDefault();
        }
      });
      document.addEventListener(
        "wheel",
        (e) => {
          if (e.ctrlKey || e.metaKey) e.preventDefault();
        },
        { passive: false }
      );

      window.addEventListener("keydown", (e) => {
        const key = e.key;
        const lower = key.toLowerCase();
        const ctrl = e.ctrlKey || e.metaKey;

        // 屏蔽浏览器默认危险快捷键
        const blocked =
          key === "F5" ||
          key === "F3" ||
          key === "F7" ||
          key === "F12" ||
          (ctrl && ["r", "w", "p", "s", "u", "f", "+", "-", "=", "0"].includes(lower)) ||
          (e.altKey && (key === "ArrowLeft" || key === "ArrowRight"));

        if (blocked) {
          e.preventDefault();
          e.stopPropagation();
        }

        if (key === "Escape") {
          e.preventDefault();
          const hostDrawer = document.getElementById("host-drawer");
          if (hostDrawer && !hostDrawer.classList.contains("hidden")) {
            hostDrawer.classList.add("hidden");
            return;
          }
          if (this.currentRoute !== "lobby") {
            this.navigate("lobby");
          }
        } else if (key === "F9" || (ctrl && e.shiftKey && lower === "h")) {
          e.preventDefault();
          this.loadConfig(true);
        } else if (key === "F11" || (ctrl && e.shiftKey && lower === "f")) {
          e.preventDefault();
          this.toggleFullscreen();
        }
      });
    },

    _bindShellControls() {
      const btnBack = document.getElementById("btn-back-lobby");
      const btnLottery = document.getElementById("btn-open-lottery");
      const btnHost = document.getElementById("btn-host-drawer");
      const btnCloseHost = document.getElementById("btn-close-host");
      const hostDrawer = document.getElementById("host-drawer");

      this.bindTap(btnBack, () => {
        if (window.AudioEngine) window.AudioEngine.playTap();
        this.navigate("lobby");
      });

      this.bindTap(btnLottery, () => {
        if (window.AudioEngine) window.AudioEngine.playTap();
        this.navigate("lottery");
      });

      this.bindTap(btnHost, () => {
        if (window.AudioEngine) window.AudioEngine.playTap();
        this.updateHostDrawerInfo();
        hostDrawer.classList.remove("hidden");
      });

      this.bindTap(btnCloseHost, () => {
        hostDrawer.classList.add("hidden");
      });

      this.bindTap(document.getElementById("btn-host-reload"), () => {
        this.loadConfig(true);
      });

      this.bindTap(document.getElementById("btn-host-fullscreen"), () => {
        this.toggleFullscreen();
      });

      this.bindTap(document.getElementById("btn-host-goto-lottery"), () => {
        hostDrawer.classList.add("hidden");
        this.navigate("lottery");
      });

      const muteBtn = document.getElementById("btn-host-mute");
      this.bindTap(muteBtn, () => {
        const nextMuted = !window.AudioEngine.muted;
        window.AudioEngine.setMuted(nextMuted);
        muteBtn.textContent = nextMuted ? "音效：关" : "音效：开";
        if (!nextMuted) window.AudioEngine.playTap();
      });

      const volSlider = document.getElementById("host-vol-slider");
      const volVal = document.getElementById("host-vol-val");
      volSlider.addEventListener("input", () => {
        const v = Number(volSlider.value);
        volVal.textContent = `${v}%`;
        window.AudioEngine.setVolume(v / 100);
      });

      const resetBtn = document.getElementById("btn-host-reset-history");
      this.bindTap(resetBtn, async () => {
        if (!this.resetConfirmArmed) {
          this.resetConfirmArmed = true;
          resetBtn.textContent = "再次点击确认清空全部记录";
          clearTimeout(this.resetConfirmTimer);
          this.resetConfirmTimer = setTimeout(() => {
            this.resetConfirmArmed = false;
            resetBtn.textContent = "清空测试中奖记录";
          }, 3600);
          return;
        }
        this.resetConfirmArmed = false;
        clearTimeout(this.resetConfirmTimer);
        resetBtn.textContent = "清空测试中奖记录";
        await this.resetHistory();
      });
    },

    _bindLobbyCards() {
      const cards = document.querySelectorAll("#view-lobby .game-card[data-route]");
      cards.forEach((card) => {
        this.bindTap(card, () => {
          if (window.AudioEngine) window.AudioEngine.playTap();
          this.navigate(card.dataset.route);
        });
      });
    },

    // 游戏级零延迟按压触发（适合猛拍/数字键盘/抢答器，按 pointerId 独立追踪）
    bindPress(el, handler) {
      if (!el) return;
      const activeIds = new Set();
      const onDown = (e) => {
        e.preventDefault();
        if (window.AudioEngine) window.AudioEngine.unlock();
        activeIds.add(e.pointerId);
        el.classList.add("is-pressed");
        if (el.setPointerCapture) {
          try { el.setPointerCapture(e.pointerId); } catch (_err) {}
        }
        handler(e);
      };
      const onUp = (e) => {
        activeIds.delete(e.pointerId);
        if (activeIds.size === 0) {
          el.classList.remove("is-pressed");
        }
      };
      el.addEventListener("pointerdown", onDown);
      el.addEventListener("pointerup", onUp);
      el.addEventListener("pointercancel", onUp);
    },

    // 导航级点击（松手确认，防止误滑动）
    bindTap(el, handler) {
      if (!el) return;
      let downId = null;
      let startX = 0;
      let startY = 0;
      el.addEventListener("pointerdown", (e) => {
        if (downId !== null) return;
        e.preventDefault();
        if (window.AudioEngine) window.AudioEngine.unlock();
        downId = e.pointerId;
        startX = e.clientX;
        startY = e.clientY;
        el.classList.add("is-pressed");
      });
      el.addEventListener("pointerup", (e) => {
        if (e.pointerId !== downId) return;
        downId = null;
        el.classList.remove("is-pressed");
        const moved = Math.hypot(e.clientX - startX, e.clientY - startY);
        if (moved < 36) handler(e);
      });
      el.addEventListener("pointercancel", (e) => {
        if (e.pointerId !== downId) return;
        downId = null;
        el.classList.remove("is-pressed");
      });
    },

    async loadConfig(showToast = false) {
      const invoke = getTauriInvoke();
      try {
        if (invoke) {
          this.config = await invoke("load_config");
        } else {
          this.config = loadFallbackState();
        }
        this.updateStatusBar();
        this.updateHostDrawerInfo();
        if (showToast) {
          const totalStock = this.getTotalStock();
          this.toast(`配置已热重载 · 剩余奖品 ${totalStock} 份`, false);
          if (window.AudioEngine) window.AudioEngine.playCorrect();
        }
      } catch (err) {
        this.toast(`配置读取失败：${err}`, true);
        if (!this.config) {
          this.config = loadFallbackState();
        }
      }
      return this.config;
    },

    async drawPrize(modeName) {
      const invoke = getTauriInvoke();
      if (invoke) {
        const res = await invoke("draw_prize", { mode: modeName });
        this.config.prizes = res.prizes;
        this.config.history = res.history;
        this.updateStatusBar();
        this.updateHostDrawerInfo();
        return res;
      }

      // 浏览器预览兜底加权随机抽选
      const state = this.config || loadFallbackState();
      const eligible = state.prizes
        .map((p, idx) => ({ p, idx }))
        .filter(({ p }) => p.stock > 0 && p.weight > 0);
      if (eligible.length === 0) {
        throw new Error("奖池库存已全部抽空！可在场控台或 prizes.json 补充库存。");
      }
      const total = eligible.reduce((acc, x) => acc + x.p.weight, 0);
      let roll = Math.random() * total;
      let chosenIdx = eligible[0].idx;
      for (const item of eligible) {
        if (roll < item.p.weight) {
          chosenIdx = item.idx;
          break;
        }
        roll -= item.p.weight;
      }
      state.prizes[chosenIdx].stock = Math.max(0, state.prizes[chosenIdx].stock - 1);
      const prize = deepClone(state.prizes[chosenIdx]);
      const now = new Date();
      const pad = (n) => String(n).padStart(2, "0");
      const entry = {
        timestamp: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`,
        prize_id: prize.id,
        prize_name: prize.name,
        rarity: prize.rarity,
        mode: modeName,
      };
      state.history.push(entry);
      saveFallbackState(state);
      this.config = state;
      this.updateStatusBar();
      this.updateHostDrawerInfo();
      return {
        prize,
        entry,
        prizes: deepClone(state.prizes),
        history: deepClone(state.history),
      };
    },

    async resetHistory() {
      const invoke = getTauriInvoke();
      try {
        if (invoke) {
          this.config = await invoke("reset_history");
        } else {
          const state = this.config || loadFallbackState();
          state.history = [];
          saveFallbackState(state);
          this.config = state;
        }
        this.updateStatusBar();
        this.updateHostDrawerInfo();
        this.toast("已清空历史中奖记录（库存保持不变）", false);
      } catch (err) {
        this.toast(`清空失败：${err}`, true);
      }
    },

    async toggleFullscreen() {
      const invoke = getTauriInvoke();
      if (invoke) {
        try {
          const isFs = await invoke("toggle_fullscreen");
          this.toast(isFs ? "已进入无边框全屏" : "已退出全屏（便于编辑 config/）", false);
          return;
        } catch (err) {
          this.toast(`切换全屏失败：${err}`, true);
          return;
        }
      }
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    },

    getWords() {
      return (this.config && this.config.words) || FALLBACK_WORDS;
    },

    getPrizes() {
      return (this.config && this.config.prizes) || [];
    },

    getHistory() {
      return (this.config && this.config.history) || [];
    },

    getTotalStock() {
      return this.getPrizes().reduce((sum, p) => sum + (Number(p.stock) || 0), 0);
    },

    updateStatusBar() {
      const stockEl = document.getElementById("status-stock");
      if (stockEl) {
        stockEl.textContent = `当前奖池剩余 ${this.getTotalStock()} 份 · 已开出 ${this.getHistory().length} 份`;
      }
    },

    updateHostDrawerInfo() {
      const pathEl = document.getElementById("host-config-path");
      const statsEl = document.getElementById("host-summary-stats");
      if (pathEl && this.config) {
        pathEl.textContent = `配置目录：${this.config.config_dir || "未知"}`;
      }
      if (statsEl && this.config) {
        const w = this.config.words;
        statsEl.textContent = `词库：你画我猜 ${w.draw_guess.length} 条 · 拆弹传话 ${w.bomb_pass.length} 条 · 你比我猜 ${w.charades.length} 条 · 抢答题 ${w.quiz.length} 条 | 奖品 ${this.config.prizes.length} 种（余 ${this.getTotalStock()} 份）`;
      }
    },

    navigate(routeId) {
      if (this.activeModule && typeof this.activeModule.unmount === "function") {
        this.activeModule.unmount();
      }
      this.activeModule = null;
      this.setDangerEdge(0, false);
      if (window.FX) window.FX.clear();

      const lobby = document.getElementById("view-lobby");
      const modView = document.getElementById("view-module");
      const backBtn = document.getElementById("btn-back-lobby");
      const hostBtn = document.getElementById("btn-host-drawer");
      const fabBtn = document.getElementById("btn-open-lottery");
      const statusBar = document.getElementById("lobby-status");

      modView.innerHTML = "";
      this.currentRoute = routeId;

      if (routeId === "lobby") {
        lobby.classList.remove("hidden");
        modView.classList.add("hidden");
        backBtn.classList.add("hidden");
        hostBtn.classList.remove("hidden");
        fabBtn.classList.remove("hidden");
        statusBar.classList.remove("hidden");
        this.updateStatusBar();
        return;
      }

      lobby.classList.add("hidden");
      modView.classList.remove("hidden");
      backBtn.classList.remove("hidden");
      hostBtn.classList.add("hidden");
      statusBar.classList.add("hidden");
      // 抽奖界面自身不再重复展示右下角「荣耀开奖」按钮
      if (routeId === "lottery") {
        fabBtn.classList.add("hidden");
        this.activeModule = window.LotteryModule;
      } else {
        fabBtn.classList.add("hidden");
        this.activeModule = window.Games[routeId] || null;
      }

      if (this.activeModule && typeof this.activeModule.mount === "function") {
        this.activeModule.mount(modView, this);
      } else {
        this.toast("模块未找到，已返回大厅", true);
        this.navigate("lobby");
      }
    },

    triggerShake(level = "light") {
      const stage = document.getElementById("app-stage");
      if (!stage) return;
      stage.classList.remove("shake-light", "shake-heavy");
      void stage.offsetWidth;
      const cls = level === "heavy" ? "shake-heavy" : "shake-light";
      stage.classList.add(cls);
      clearTimeout(this.shakeTimer);
      this.shakeTimer = setTimeout(() => stage.classList.remove(cls), level === "heavy" ? 540 : 200);
    },

    setDangerEdge(opacity, pulseMode = false) {
      const el = document.getElementById("edge-danger");
      if (!el) return;
      el.classList.remove("pulse", "pulse-fast");
      if (opacity <= 0.01) {
        el.style.opacity = "0";
        return;
      }
      el.style.opacity = String(Math.min(1, opacity));
      if (pulseMode === "fast") el.classList.add("pulse-fast");
      else if (pulseMode) el.classList.add("pulse");
    },

    toast(message, isError = false) {
      const el = document.getElementById("toast");
      if (!el) return;
      el.textContent = message;
      el.classList.toggle("error", !!isError);
      el.classList.add("show");
      clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => el.classList.remove("show"), isError ? 4200 : 2400);
    },

    shuffle(arr) {
      const copy = arr.slice();
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    },

    escapeHtml(str) {
      return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    },
  };

  window.App = App;
  document.addEventListener("DOMContentLoaded", () => App.init());
})();
