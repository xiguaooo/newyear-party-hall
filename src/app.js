/* ============================================================
 * app.js — 大屏壳层、Tauri/离线后端桥接、三大舞台路由与场控
 * ============================================================ */
(function () {
  "use strict";

  const EMPTY_WORDS = {
    draw_guess: [],
    bomb_pass: [],
    charades: [],
    quiz: [],
    emoji_guess: [],
    would_you_rather: [],
    blessings_presets: [],
    idiom_chain: [],
  };

  const GAME_ROUTES = [
    "number-bomb",
    "draw-guess",
    "bomb-pass",
    "quiz-show",
    "emoji-guess",
    "idiom-chain",
    "reaction-duel",
    "lantern-riddle",
    "bayouzi",
    "lyric-turn",
  ];

  const SKIP_INTRO_ROUTES = new Set(["bayouzi", "lyric-turn"]);

  const GAME_CATEGORIES = {
    "number-bomb": "暖场",
    "draw-guess": "默契",
    "bomb-pass": "暖场",
    "quiz-show": "知识",
    "emoji-guess": "默契",
    "idiom-chain": "知识",
    "reaction-duel": "反应",
    "lantern-riddle": "知识",
    "bayouzi": "现场",
    "lyric-turn": "现场",
  };

  const getTauriInvoke = () => {
    if (
      window.__TAURI__ &&
      window.__TAURI__.core &&
      typeof window.__TAURI__.core.invoke === "function"
    ) {
      return window.__TAURI__.core.invoke.bind(window.__TAURI__.core);
    }
    return null;
  };

  window.Games = window.Games || {};

  const App = {
    config: null,
    signature: "",
    currentRoute: "programs",
    activeModule: null,
    toastTimer: null,
    shakeTimer: null,
    resetConfirmArmed: false,
    resetConfirmTimer: null,
    audioInitialized: false,
    mediaBase: null,
    muted: false,
    _refreshPromise: null,
    _navToken: 0,
    _pollTimer: null,

    async init() {
      const fxCanvas = document.getElementById("fx-canvas");
      if (window.FX && fxCanvas) window.FX.init(fxCanvas);

      this._setupKioskGuards();
      this._bindShellControls();
      this._bindLobbyCards();

      document.addEventListener(
        "pointerdown",
        () => {
          if (window.AudioEngine) window.AudioEngine.unlock();
        },
        { passive: true }
      );

      document.getElementById("btn-fatal-retry")?.addEventListener("click", async () => {
        this.hideFatal();
        try {
          await this.loadConfig(false);
        } catch (err) {
          this.showFatal(err);
        }
      });

      try {
        await this.getMediaBaseUrl();
      } catch (_err) {}

      try {
        await this.loadConfig(false);
      } catch (err) {
        this.showFatal(err);
      }

      this._navigateNow("programs");

      this._pollTimer = setInterval(() => {
        if (!document.hidden && this.config) this.refreshIfChanged({ silent: true });
      }, 3000);
      window.addEventListener("focus", () => {
        if (this.config) this.refreshIfChanged({ silent: true });
      });
      document.addEventListener("visibilitychange", () => {
        if (!document.hidden && this.config) this.refreshIfChanged({ silent: true });
      });
    },

    invoke(cmd, args = {}) {
      const tauri = getTauriInvoke();
      if (tauri) {
        return Promise.resolve().then(() => tauri(cmd, args));
      }
      if (window.PartyLocal && typeof window.PartyLocal.invoke === "function") {
        return Promise.resolve().then(() => window.PartyLocal.invoke(cmd, args));
      }
      return Promise.reject(new Error("离线后端未加载，无法读取配置"));
    },

    async getMediaBaseUrl() {
      if (this.mediaBase) return this.mediaBase;
      try {
        const base = await this.invoke("get_media_base_url");
        this.mediaBase = typeof base === "string" && base ? base : "../";
      } catch (_err) {
        this.mediaBase = "../";
      }
      return this.mediaBase;
    },

    resolveMediaUrl(relativePath) {
      const raw = String(relativePath || "").trim();
      if (!raw) return "";
      if (/^(https?:|data:|blob:)/i.test(raw)) return raw;
      const base = this.mediaBase || "../";
      const encoded = raw
        .split("/")
        .filter((seg) => seg.length)
        .map((seg) => encodeURIComponent(seg))
        .join("/");
      return base.endsWith("/") ? `${base}${encoded}` : `${base}/${encoded}`;
    },

    _setupKioskGuards() {
      document.addEventListener("contextmenu", (e) => e.preventDefault());
      document.addEventListener("dragstart", (e) => e.preventDefault());
      document.addEventListener("selectstart", (e) => {
        const tag = e.target && e.target.tagName;
        if (tag !== "INPUT" && tag !== "TEXTAREA") e.preventDefault();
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
          if (this.activeModule && typeof this.activeModule.onEscape === "function") {
            if (this.activeModule.onEscape()) return;
          }
          if (GAME_ROUTES.includes(this.currentRoute) || this.currentRoute === "lottery") {
            this.navigate("games");
          }
        } else if (key === "F9" || (ctrl && e.shiftKey && lower === "h")) {
          e.preventDefault();
          this.reloadConfig(true);
        } else if (key === "F11" || (ctrl && e.shiftKey && lower === "f")) {
          e.preventDefault();
          this.toggleFullscreen();
        }
      });
    },

    _bindShellControls() {
      const hostDrawer = document.getElementById("host-drawer");
      document.querySelectorAll("#stage-nav .stage-tab").forEach((btn) => {
        this.bindTap(btn, () => {
          if (window.AudioEngine) window.AudioEngine.playTap();
          this.navigate(btn.dataset.stage);
        });
      });

      this.bindTap(document.getElementById("btn-top-mute"), () => this.toggleMute());
      this.bindTap(document.getElementById("btn-top-fullscreen"), () => {
        if (window.AudioEngine) window.AudioEngine.playTap();
        this.toggleFullscreen();
      });

      this.bindTap(document.getElementById("btn-host-drawer"), () => {
        if (window.AudioEngine) window.AudioEngine.playTap();
        this.updateHostDrawerInfo();
        hostDrawer.classList.remove("hidden");
      });
      this.bindTap(document.getElementById("btn-close-host"), () => {
        hostDrawer.classList.add("hidden");
      });
      this.bindTap(document.getElementById("btn-host-reload"), () => this.reloadConfig(true));
      this.bindTap(document.getElementById("btn-host-fullscreen"), () => this.toggleFullscreen());
      this.bindTap(document.getElementById("btn-host-open-dir"), () => this.openConfigDir());
      this.bindTap(document.getElementById("btn-host-open-logs"), () => this.openLogDir());
      this.bindTap(document.getElementById("btn-host-ambient-fx"), () => {
        if (!window.FX) return;
        window.FX.setAmbientFireworks(!window.FX.ambientFireworks);
        this._syncAmbientBtn();
        this.toast(window.FX.ambientFireworks ? "已开启氛围烟花（按需渲染）" : "已关闭氛围烟花，恢复零后台渲染", false);
      });
      this._syncAmbientBtn();
      this.bindTap(document.getElementById("btn-host-goto-games"), () => {
        hostDrawer.classList.add("hidden");
        this.navigate("games");
      });
      this.bindTap(document.getElementById("btn-host-goto-lottery"), () => {
        hostDrawer.classList.add("hidden");
        this.navigate("lottery");
      });

      const muteBtn = document.getElementById("btn-host-mute");
      this.bindTap(muteBtn, () => this.toggleMute());

      const volSlider = document.getElementById("host-vol-slider");
      const volVal = document.getElementById("host-vol-val");
      volSlider?.addEventListener("input", () => {
        const v = Number(volSlider.value);
        if (volVal) volVal.textContent = `${v}%`;
        if (window.AudioEngine) window.AudioEngine.setVolume(v / 100);
      });

      const resetBtn = document.getElementById("btn-host-reset-history");
      this.bindTap(resetBtn, async () => {
        if (!this.resetConfirmArmed) {
          this.resetConfirmArmed = true;
          resetBtn.textContent = "再次点击确认清空（自动备份）";
          clearTimeout(this.resetConfirmTimer);
          this.resetConfirmTimer = setTimeout(() => {
            this.resetConfirmArmed = false;
            resetBtn.textContent = "清空测试中奖记录（自动备份）";
          }, 4200);
          return;
        }
        this.resetConfirmArmed = false;
        clearTimeout(this.resetConfirmTimer);
        resetBtn.textContent = "清空测试中奖记录（自动备份）";
        const restoreStock = !!document.getElementById("host-restore-stock")?.checked;
        await this.resetHistory(restoreStock);
      });
    },

    _bindLobbyCards() {
      this.lobbyFilter = "全部";
      document.querySelectorAll("#view-lobby .game-card[data-route]").forEach((card) => {
        this.bindTap(card, () => {
          if (window.AudioEngine) window.AudioEngine.playTap();
          this.navigate(card.dataset.route);
        });
      });
      const bar = document.getElementById("lobby-filters");
      if (bar) {
        bar.querySelectorAll(".lobby-filter-chip").forEach((chip) => {
          this.bindTap(chip, () => {
            this.lobbyFilter = chip.dataset.filter || "全部";
            bar.querySelectorAll(".lobby-filter-chip").forEach((c) => c.classList.toggle("active", c === chip));
            this.applyLobbyFilter();
            if (window.AudioEngine) window.AudioEngine.playTap();
          });
        });
      }
    },

    applyLobbyFilter() {
      const f = this.lobbyFilter || "全部";
      document.querySelectorAll("#view-lobby .game-card[data-route]").forEach((card) => {
        const cat = card.dataset.cat || GAME_CATEGORIES[card.dataset.route] || "其他";
        card.classList.toggle("hidden", f !== "全部" && cat !== f);
      });
    },

    _syncAmbientBtn() {
      const btn = document.getElementById("btn-host-ambient-fx");
      if (btn && window.FX) btn.textContent = window.FX.ambientFireworks ? "氛围烟花：开（点击关闭省帧）" : "氛围烟花：关（极致稳帧）";
    },

    bindPress(el, handler) {
      if (!el) return;
      const activeIds = new Set();
      el.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        if (window.AudioEngine) window.AudioEngine.unlock();
        activeIds.add(e.pointerId);
        el.classList.add("is-pressed");
        if (el.setPointerCapture) {
          try {
            el.setPointerCapture(e.pointerId);
          } catch (_err) {}
        }
        handler(e);
      });
      const onUp = (e) => {
        activeIds.delete(e.pointerId);
        if (activeIds.size === 0) el.classList.remove("is-pressed");
      };
      el.addEventListener("pointerup", onUp);
      el.addEventListener("pointercancel", onUp);
    },

    bindTap(el, handler) {
      if (!el) return;
      let downId = null;
      let startX = 0;
      let startY = 0;
      el.addEventListener("pointerdown", (e) => {
        if (downId !== null) return;
        if (e.button !== undefined && e.button !== 0) return;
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
      const payload = await this.invoke("load_config");
      let sig = "";
      try {
        sig = await this.invoke("config_signature");
      } catch (_err) {
        sig = payload.revision || "";
      }
      this.signature = sig;
      this.applyPayload(payload, { notifyModule: false });
      if (!this.audioInitialized) this._applyAudioDefaults();
      if (showToast) {
        this.toast(`配置已热重载 · 剩余奖品 ${this.getTotalStock()} 份`, false);
        if (window.AudioEngine) window.AudioEngine.playCorrect();
      }
      return payload;
    },

    async reloadConfig(showToast = true) {
      try {
        await this.loadConfig(showToast);
        if (this.activeModule && typeof this.activeModule.onConfigUpdate === "function") {
          this.activeModule.onConfigUpdate(this.config);
        }
      } catch (err) {
        this.toast(`配置读取失败：${err}`, true);
      }
    },

    async refreshIfChanged({ force = false, silent = true } = {}) {
      if (this._refreshPromise) return this._refreshPromise;
      this._refreshPromise = (async () => {
        try {
          const sig = await this.invoke("config_signature");
          if (!force && sig === this.signature) return false;
          const payload = await this.invoke("load_config");
          this.signature = sig;
          this.applyPayload(payload, { notifyModule: true });
          if (!silent) this.toast("配置已更新", false);
          return true;
        } catch (err) {
          if (!silent) this.toast(`配置同步失败：${err}`, true);
          return false;
        } finally {
          this._refreshPromise = null;
        }
      })();
      return this._refreshPromise;
    },

    applyPayload(payload, { notifyModule = true } = {}) {
      this.config = payload;
      this.updateLobbyMeta();
      this.updateStatusBar();
      this.updateHostDrawerInfo();
      if (
        notifyModule &&
        this.activeModule &&
        typeof this.activeModule.onConfigUpdate === "function"
      ) {
        try {
          this.activeModule.onConfigUpdate(this.config);
        } catch (err) {
          console.error("onConfigUpdate failed", err);
        }
      }
    },

    _applyAudioDefaults() {
      if (!window.AudioEngine || !this.config) return;
      const s = this.config.settings || {};
      const vol = Number.isFinite(Number(s.default_volume))
        ? Math.max(0, Math.min(1, Number(s.default_volume)))
        : 0.82;
      window.AudioEngine.setVolume(vol);
      this.setMuted(!!s.default_muted, { silent: true });
      this.audioInitialized = true;
      const slider = document.getElementById("host-vol-slider");
      const val = document.getElementById("host-vol-val");
      if (slider) slider.value = String(Math.round(vol * 100));
      if (val) val.textContent = `${Math.round(vol * 100)}%`;
    },

    setMuted(muted, { silent = false } = {}) {
      this.muted = !!muted;
      if (window.AudioEngine) {
        window.AudioEngine.setMuted(this.muted);
        if (!this.muted && !silent) window.AudioEngine.playTap();
      }
      if (window.ProgramsModule && typeof window.ProgramsModule.setMuted === "function") {
        window.ProgramsModule.setMuted(this.muted);
      }
      const muteBtn = document.getElementById("btn-host-mute");
      if (muteBtn) muteBtn.textContent = this.muted ? "音效：关" : "音效：开";
      const topMute = document.getElementById("btn-top-mute");
      if (topMute) {
        topMute.classList.toggle("is-muted", this.muted);
        const wave = topMute.querySelector(".wave");
        if (wave) wave.style.opacity = this.muted ? "0.18" : "1";
      }
    },

    toggleMute() {
      this.setMuted(!this.muted);
    },

    updateLobbyMeta() {
      const s = (this.config && this.config.settings) || {};
      const title = document.getElementById("lobby-title");
      const subtitle = document.getElementById("lobby-subtitle");
      if (title) title.textContent = s.event_title || "2027 元旦联欢会";
      if (subtitle) subtitle.textContent = s.event_subtitle || "";
      document.title = `${s.event_title || "2027 元旦联欢会"} · 国潮晚会大屏`;
    },

    getSettings() {
      return (this.config && this.config.settings) || {};
    },

    getGameSettings() {
      const g = this.getSettings().games || {};
      return {
        number_bomb_min: Number.isFinite(Number(g.number_bomb_min)) ? Number(g.number_bomb_min) : 1,
        number_bomb_max: Number.isFinite(Number(g.number_bomb_max)) ? Number(g.number_bomb_max) : 100,
        bomb_pass_min_sec: Number.isFinite(Number(g.bomb_pass_min_sec)) ? Number(g.bomb_pass_min_sec) : 15,
        bomb_pass_max_sec: Number.isFinite(Number(g.bomb_pass_max_sec)) ? Number(g.bomb_pass_max_sec) : 45,
        charades_round_sec: Number.isFinite(Number(g.charades_round_sec)) ? Number(g.charades_round_sec) : 60,
        draw_guess_round_sec: Number.isFinite(Number(g.draw_guess_round_sec)) ? Number(g.draw_guess_round_sec) : 90,
        idiom_turn_sec: Number.isFinite(Number(g.idiom_turn_sec)) ? Number(g.idiom_turn_sec) : 30,
      };
    },

    getLotterySettings() {
      const l = this.getSettings().lottery || {};
      const valid = ["wheel", "redpack", "scratch", "blindbox", "reel", "bag", "meteor"];
      const modes = Array.isArray(l.enabled_modes)
        ? l.enabled_modes.filter((m, i, arr) => valid.includes(m) && arr.indexOf(m) === i)
        : [];
      return {
        enable_pity: l.enable_pity !== false,
        ssr_pity_threshold: Math.max(1, Number(l.ssr_pity_threshold) || 8),
        ur_pity_threshold: Math.max(1, Number(l.ur_pity_threshold) || 20),
        allow_repeat_in_batch: l.allow_repeat_in_batch !== false,
        enabled_modes: modes,
        default_batch_size: [1, 5, 10].includes(Number(l.default_batch_size)) ? Number(l.default_batch_size) : 1,
      };
    },

    getWords() {
      return (this.config && this.config.words) || EMPTY_WORDS;
    },

    getPrizes() {
      return (this.config && this.config.prizes) || [];
    },

    getHistory() {
      return (this.config && this.config.history) || [];
    },

    getBlessings() {
      return (this.config && this.config.blessings) || [];
    },

    getRoster() {
      return (this.config && this.config.roster) || [];
    },

    getPrograms() {
      const list = (this.config && this.config.programs) || [];
      return Array.isArray(list) ? list : [];
    },

    getActiveHistory() {
      return this.getHistory().filter((h) => !h.undone);
    },

    getTotalStock() {
      return this.getPrizes().reduce((sum, p) => sum + (Number(p.stock) || 0), 0);
    },

    getPendingBlessings() {
      return this.getBlessings().filter((b) => !b.approved).length;
    },

    async drawPrizeBatch(mode, count, winnerName) {
      const res = await this.invoke("draw_prize_batch", {
        mode,
        count,
        winnerName: winnerName ? String(winnerName).trim() : null,
      });
      if (this.config) {
        this.config.prizes = res.prizes;
        this.config.history = res.history;
        this.config.state = res.state;
      }
      try {
        this.signature = await this.invoke("config_signature");
      } catch (_err) {}
      this.updateStatusBar();
      this.updateHostDrawerInfo();
      return res;
    },

    async addBlessing({ author, content, keyword, color }) {
      const list = await this.invoke("add_blessing", {
        author: author || "",
        content: content || "",
        keyword: keyword || "",
        color: color || null,
      });
      if (this.config) this.config.blessings = list;
      try {
        this.signature = await this.invoke("config_signature");
      } catch (_err) {}
      this.updateStatusBar();
      this.updateHostDrawerInfo();
      return list;
    },

    async pickRandomMember(group, excludeWon = false) {
      const res = await this.invoke("pick_random_member", {
        group: group || null,
        excludeWon: !!excludeWon,
      });
      if (this.config) this.config.roster = res.roster;
      try {
        this.signature = await this.invoke("config_signature");
      } catch (_err) {}
      this.updateHostDrawerInfo();
      return res;
    },

    async resetHistory(restoreStock) {
      try {
        const payload = await this.invoke("reset_history", { restoreStock: !!restoreStock });
        this.applyPayload(payload, { notifyModule: true });
        try {
          this.signature = await this.invoke("config_signature");
        } catch (_err) {}
        this.toast(
          restoreStock
            ? "已自动备份并清空记录，库存已恢复、保底计数与累计抽数已清零"
            : "已自动备份并清空记录，库存与保底保持不变",
          false
        );
      } catch (err) {
        this.toast(`清空失败：${err}`, true);
      }
    },

    async openConfigDir() {
      try {
        const path = await this.invoke("open_config_dir");
        this.toast(`已打开配置目录：${path}`, false);
      } catch (err) {
        this.toast(String(err), true);
      }
    },

    async openLogDir() {
      try {
        const path = await this.invoke("open_log_dir");
        this.toast(`已打开日志目录：${path}`, false);
      } catch (err) {
        this.toast(String(err), true);
      }
    },

    async toggleFullscreen() {
      const tauri = getTauriInvoke();
      if (tauri) {
        try {
          const isFs = await tauri("toggle_fullscreen");
          this.toast(isFs ? "已进入无边框全屏" : "已退出全屏", false);
        } catch (err) {
          this.toast(`切换全屏失败：${err}`, true);
        }
        return;
      }
      try {
        if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.();
        else await document.exitFullscreen?.();
      } catch (_err) {}
    },

    updateStatusBar() {
      const stockEl = document.getElementById("status-stock");
      if (!stockEl) return;
      const pending = this.getPendingBlessings();
      const programCount = this.getPrograms().filter((p) => p.enabled !== false).length;
      stockEl.textContent = `节目 ${programCount} 个 · 奖池剩余 ${this.getTotalStock()} 份 · 有效中奖 ${this.getActiveHistory().length} 份${
        pending ? ` · 待审祈愿 ${pending} 条` : ""
      }`;
    },

    updateHostDrawerInfo() {
      const pathEl = document.getElementById("host-config-path");
      const statsEl = document.getElementById("host-summary-stats");
      if (pathEl && this.config) {
        pathEl.textContent = `配置目录：${this.config.config_dir || "未知"}`;
      }
      if (statsEl && this.config) {
        const w = this.getWords();
        const s = this.config.state || {};
        const l = this.getLotterySettings();
        statsEl.textContent =
          `节目 ${this.getPrograms().length} 个 · 词库：画猜 ${(w.draw_guess || []).length} · 传福 ${(w.bomb_pass || []).length} · 比划 ${(w.charades || []).length} · 问答 ${(w.quiz || []).length} · Emoji ${(w.emoji_guess || []).length} · 成语 ${(w.idiom_chain || []).length}\n` +
          `奖品 ${this.getPrizes().length} 种（余 ${this.getTotalStock()} 份） · 保底计数 SSR ${s.pity_since_ssr || 0}/${l.ssr_pity_threshold} · UR ${s.pity_since_ur || 0}/${l.ur_pity_threshold} · 最近备份 ${s.last_backup_at || "暂无"}`;
      }
    },

    _updateStageNav(routeId) {
      let active = "programs";
      if (routeId === "lottery") active = "lottery";
      else if (routeId === "games" || GAME_ROUTES.includes(routeId)) active = "games";
      document.querySelectorAll("#stage-nav .stage-tab").forEach((btn) => {
        btn.classList.toggle("active-tab", btn.dataset.stage === active);
      });
    },

    async navigate(routeId) {
      const normalized = routeId === "lobby" ? "games" : routeId;
      const prev = this.currentRoute;
      this._navigateNow(normalized);
      // 后台静默同步配置，绝不阻塞界面切换；若切页前已在同页则只补一次轻量检查
      if (this.config) {
        const now = performance.now();
        if (!this._lastNavRefresh || now - this._lastNavRefresh > 1200 || prev === normalized) {
          this._lastNavRefresh = now;
          this.refreshIfChanged({ silent: true }).catch(() => {});
        }
      }
    },

    _navigateNow(routeId) {
      const prevRoute = this.currentRoute;
      const prevModule = this.activeModule;
      const keepAliveNext = routeId === "programs" || routeId === "games";

      if (prevModule) {
        if (prevModule === window.ProgramsModule) {
          if (typeof prevModule.onDeactivate === "function") {
            try { prevModule.onDeactivate(); } catch (err) { console.error(err); }
          } else if (typeof prevModule.unmount === "function") {
            try { prevModule.unmount(); } catch (err) { console.error(err); }
          }
        } else if (typeof prevModule.unmount === "function") {
          try { prevModule.unmount(); } catch (err) { console.error("unmount failed", err); }
        }
      }
      this.activeModule = null;
      this.setDangerEdge(0, false);
      if (window.FX) window.FX.clear();
      document.getElementById("host-drawer")?.classList.add("hidden");

      const viewPrograms = document.getElementById("view-programs");
      const viewLobby = document.getElementById("view-lobby");
      const viewModule = document.getElementById("view-module");
      this.currentRoute = routeId;
      this._updateStageNav(routeId);

      // 非节目页/大厅页的模块仍挂载在 view-module，按需清理其 DOM
      if (routeId !== "programs" && routeId !== "games" && prevRoute !== routeId) {
        viewModule.innerHTML = "";
      } else if (routeId === "games" || routeId === "programs") {
        viewModule.innerHTML = "";
      }

      viewPrograms.classList.toggle("hidden", routeId !== "programs");
      viewLobby.classList.toggle("hidden", routeId !== "games");
      viewModule.classList.add("hidden");

      if (routeId === "programs") {
        const mod = window.ProgramsModule;
        this.activeModule = mod;
        if (mod && typeof mod.mount === "function") {
          mod.mount(viewPrograms, this);
        } else {
          viewPrograms.innerHTML = `<div class="paper-card programs-empty"><h3>节目展演模块未加载</h3></div>`;
        }
        this.updateStatusBar();
        return;
      }

      if (routeId === "games") {
        this.updateStatusBar();
        return;
      }

      viewModule.classList.remove("hidden");
      const targetModule = routeId === "lottery" ? window.LotteryModule : window.Games[routeId] || null;
      if (targetModule && typeof targetModule.mount !== "function") {
        this.toast("模块未找到，已返回互动游戏大厅", true);
        this._navigateNow("games");
        return;
      }
      if (GAME_ROUTES.includes(routeId) && targetModule && !SKIP_INTRO_ROUTES.has(routeId)) {
        this._mountGameIntro(routeId, viewModule, targetModule);
        return;
      }
      this._clearGameIntro();
      this.activeModule = targetModule;
      if (targetModule) {
        targetModule.mount(viewModule, this);
      } else {
        this.toast("模块未找到，已返回互动游戏大厅", true);
        this._navigateNow("games");
      }
    },

    _clearGameIntro() {
      if (this._introCleanup) {
        try { this._introCleanup(); } catch (_err) {}
        this._introCleanup = null;
      }
      this._introActive = false;
      this._introStartFn = null;
    },

    _mountGameIntro(routeId, viewModule, realModule) {
      this._clearGameIntro();
      const meta = (window.GAME_INTROS && window.GAME_INTROS[routeId]) || {
        title: routeId, category: "互动游戏", tag: "开场介绍", poster: "",
        slogan: "", summary: "准备好后即可开始游戏。", rules: ["遵守现场主持人规则，友谊第一比赛第二。"],
        players: "全班同学", duration: "5–10 分钟", props: "大屏投屏", accent: "#f2c96b",
      };
      const esc = (s) => this.escapeHtml(String(s == null ? "" : s));
      viewModule.innerHTML = `
        <div class="game-intro-screen" style="--intro-accent:${esc(meta.accent)}">
          <div class="game-intro-topbar">
            <button class="pill-btn" id="gi-back-top" type="button">← 返回游戏大厅</button>
            <span class="game-intro-crumb">互动游戏大厅 · ${esc(meta.category)} · 游戏开场展示</span>
            <span class="game-intro-badge">先介绍 · 后开局</span>
          </div>
          <div class="game-intro-grid">
            <div class="game-intro-left">
              <div class="game-intro-poster-frame">
                ${meta.poster ? `<img src="${esc(meta.poster)}" alt="${esc(meta.title)}海报" draggable="false" />` : `<div class="game-intro-poster-fallback">${esc(meta.title)}</div>`}
              </div>
              <div class="game-intro-slogan">${esc(meta.slogan)}</div>
            </div>
            <div class="game-intro-right">
              <div class="game-intro-eyebrow">
                <span class="gi-tag">${esc(meta.tag)}</span>
                <span class="gi-cat">${esc(meta.category)}</span>
              </div>
              <h1 class="game-intro-title">${esc(meta.title)}</h1>
              <p class="game-intro-summary">${esc(meta.summary)}</p>
              <div class="game-intro-rules-head"><span>玩法介绍</span><i></i></div>
              <ol class="game-intro-rules">
                ${(meta.rules || []).map((r, i) => `<li><span class="gi-num">${i + 1}</span><p>${esc(r)}</p></li>`).join("")}
              </ol>
              <div class="game-intro-meta">
                <div class="gi-meta-item"><small>参与人数</small><b>${esc(meta.players)}</b></div>
                <div class="gi-meta-item"><small>建议时长</small><b>${esc(meta.duration)}</b></div>
                <div class="gi-meta-item gi-meta-wide"><small>道具与准备</small><b>${esc(meta.props)}</b></div>
              </div>
              <div class="game-intro-actions">
                <button class="btn-gold game-intro-start" id="gi-start" type="button">开始游戏 ▶</button>
                <button class="btn-outline game-intro-back2" id="gi-back-bottom" type="button">返回大厅</button>
                <span class="game-intro-key-hint">按 Enter 开始 · Esc 返回大厅</span>
              </div>
            </div>
          </div>
        </div>
      `;
      let done = false;
      const cleanup = () => {
        window.removeEventListener("keydown", onKey, true);
      };
      const startGame = () => {
        if (done) return;
        done = true;
        cleanup();
        this._introActive = false;
        this._introCleanup = null;
        this._introStartFn = null;
        if (window.AudioEngine) window.AudioEngine.playCorrect();
        viewModule.innerHTML = "";
        this.activeModule = realModule;
        try {
          realModule.mount(viewModule, this);
        } catch (err) {
          console.error("游戏启动失败", err);
          this.toast(`游戏启动失败：${err && err.message ? err.message : err}`, true);
        }
      };
      const onKey = (e) => {
        if (e.key !== "Enter" || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
        const tag = e.target && e.target.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA") return;
        e.preventDefault();
        e.stopPropagation();
        startGame();
      };
      window.addEventListener("keydown", onKey, true);
      this._introCleanup = cleanup;
      this._introActive = true;
      this._introStartFn = startGame;
      this.activeModule = {
        isGameIntro: true,
        unmount: () => { done = true; cleanup(); this._introActive = false; this._introCleanup = null; this._introStartFn = null; },
        onEscape: () => false,
      };
      this.appIntroView = viewModule;
      this.bindTap(viewModule.querySelector("#gi-start"), startGame);
      const back = () => { if (window.AudioEngine) window.AudioEngine.playTap(); this.navigate("games"); };
      this.bindTap(viewModule.querySelector("#gi-back-top"), back);
      this.bindTap(viewModule.querySelector("#gi-back-bottom"), back);
    },

    triggerShake(level = "light") {
      const stage = document.getElementById("app-stage");
      if (!stage) return;
      // Web Animations API：纯合成器 transform，不读取 offsetWidth，不触发同步重排
      if (typeof stage.animate === "function") {
        if (this._shakeAnim) { try { this._shakeAnim.cancel(); } catch (_e) {} }
        const heavy = level === "heavy";
        const amp = heavy ? 12 : 5;
        const frames = [
          { transform: "translate3d(0,0,0)" },
          { transform: `translate3d(${-amp}px, ${amp * 0.5}px, 0)` },
          { transform: `translate3d(${amp}px, ${-amp * 0.4}px, 0)` },
          { transform: `translate3d(${-amp * 0.6}px, 0, 0)` },
          { transform: `translate3d(${amp * 0.5}px, ${amp * 0.3}px, 0)` },
          { transform: "translate3d(0,0,0)" },
        ];
        this._shakeAnim = stage.animate(frames, { duration: heavy ? 360 : 180, easing: "ease-out" });
        return;
      }
      const cls = level === "heavy" ? "shake-heavy" : "shake-light";
      stage.classList.remove("shake-light", "shake-heavy");
      stage.classList.add(cls);
      clearTimeout(this.shakeTimer);
      this.shakeTimer = setTimeout(() => stage.classList.remove(cls), level === "heavy" ? 620 : 240);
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

    showFatal(err) {
      const box = document.getElementById("fatal-error");
      const msg = document.getElementById("fatal-message");
      if (msg) msg.textContent = String(err && err.message ? err.message : err);
      if (box) box.classList.remove("hidden");
    },

    hideFatal() {
      document.getElementById("fatal-error")?.classList.add("hidden");
    },

    toast(message, isError = false) {
      const el = document.getElementById("toast");
      if (!el) return;
      el.textContent = message;
      el.classList.toggle("error", !!isError);
      el.classList.add("show");
      clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => el.classList.remove("show"), isError ? 4600 : 2800);
    },

    shuffle(arr) {
      const copy = (arr || []).slice();
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    },

    escapeHtml(str) {
      return String(str == null ? "" : str)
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
