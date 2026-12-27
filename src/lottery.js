/* ============================================================
 * lottery.js — 七合一喜庆抽奖（单抽 / 五连 / 十连）
 * ============================================================ */
(function () {
  "use strict";

  const TAU = Math.PI * 2;
  const MODE_ORDER = ["wheel", "redpack", "scratch", "blindbox", "reel", "bag", "meteor"];
  const MODE_LABELS = {
    wheel: "幸运大转盘",
    redpack: "红包福气墙",
    scratch: "金箔刮刮乐",
    blindbox: "九宫格盲盒",
    reel: "卷轴开箱",
    bag: "撕开祈愿袋",
    meteor: "星轨流星",
  };
  const RARITY = {
    R: {
      label: "参与奖 · 小确幸",
      short: "R",
      color: "#48a7ff",
      sectorA: "#2f7de0",
      sectorB: "#1c5dbb",
      particles: ["#63b8ff", "#b9e4ff", "#fff7e6", "#fae09b"],
      burstColor: "#8ed0ff",
      burstLabel: "好运连连！",
    },
    SR: {
      label: "二等奖 · 惊喜",
      short: "SR",
      color: "#b57cff",
      sectorA: "#8b46d9",
      sectorB: "#6c34b8",
      particles: ["#c08aff", "#e2ccff", "#fff7e6", "#fae09b"],
      burstColor: "#c79bff",
      burstLabel: "紫气东来！",
    },
    SSR: {
      label: "一等奖 · 闪耀",
      short: "SSR",
      color: "#ffb020",
      sectorA: "#ffb838",
      sectorB: "#cc7d0c",
      particles: ["#fff2c9", "#ffd166", "#ffb020", "#fff7e6"],
      burstColor: "#ffe08a",
      burstLabel: "金光乍现！",
    },
    UR: {
      label: "特等奖 · 鸿运",
      short: "UR",
      color: "#ff4d3d",
      sectorA: "#f04a32",
      sectorB: "#b32418",
      particles: ["#fff7e6", "#ffd166", "#ff4d3d", "#ff9d5c", "#fae09b"],
      burstColor: "#fff2c9",
      burstLabel: "传说降临！",
    },
  };
  const RARITY_ORDER = ["R", "SR", "SSR", "UR"];
  const BAG_SLOGANS = {
    R: ["好运连连！", "喜气洋洋！"],
    SR: ["紫气东来！", "惊喜乍现！"],
    SSR: ["金光乍现！", "鸿运当头！"],
    UR: ["传说降临！", "天降鸿运！"],
  };

  function meta(rarity) {
    return RARITY[rarity] || RARITY.R;
  }

  function rarityRank(rarity) {
    return Math.max(0, RARITY_ORDER.indexOf(rarity));
  }

  function clamp(n, min, max) {
    return Math.max(min, Math.min(max, n));
  }

  function createCubicBezier(x1, y1, x2, y2) {
    const sampleX = (u) => 3 * (1 - u) * (1 - u) * u * x1 + 3 * (1 - u) * u * u * x2 + u * u * u;
    const sampleY = (u) => 3 * (1 - u) * (1 - u) * u * y1 + 3 * (1 - u) * u * u * y2 + u * u * u;
    const derivX = (u) => 3 * (1 - u) * (1 - u) * x1 + 6 * (1 - u) * u * (x2 - x1) + 3 * u * u * (1 - x2);
    return (t) => {
      if (t <= 0) return 0;
      if (t >= 1) return 1;
      let u = t;
      for (let i = 0; i < 6; i += 1) {
        const err = sampleX(u) - t;
        const d = derivX(u);
        if (Math.abs(err) < 1e-5 || Math.abs(d) < 1e-6) break;
        u -= err / d;
      }
      u = Math.max(0, Math.min(1, u));
      return sampleY(u);
    };
  }

  const csEase = createCubicBezier(0.08, 0.82, 0.17, 1);

  const LotteryModule = {
    container: null,
    app: null,
    mode: "wheel",
    batchSize: 1,
    winnerName: "",
    busy: false,
    drawing: false,
    pendingRefresh: false,
    timers: [],
    revealTimers: [],
    fireworkRainTimer: null,
    rafId: null,
    modalKind: null,
    // redpack / blindbox / scratch / bag helpers
    redpackRain: true,
    scratchLastFlake: 0,
    bagLastLeak: 0,
    bagSloganShown: false,

    // wheel
    wheelMetrics: [],
    // redpack / blindbox
    redpackOpened: null,
    blindboxOpened: null,
    // scratch
    scratchCtx: null,
    scratchCanvas: null,
    scratchActive: null,
    scratchCommitted: false,
    scratchLastCheck: 0,
    // bag
    bagProgress: 0,
    bagDragging: false,
    bagStartX: 0,
    bagBaseProgress: 0,
    bagPromise: null,
    bagResult: null,
    bagDone: false,
    // meteor
    meteorComet: null,

    mount(container, app) {
      this.container = container;
      this.app = app;
      const ls = app.getLotterySettings();
      const modes = ls.enabled_modes || [];
      this.mode = modes[0] || "";
      this.batchSize = ls.default_batch_size;
      this.winnerName = "";
      this.busy = false;
      this.drawing = false;
      this.pendingRefresh = false;
      this.modalKind = null;
      this.redpackOpened = null;
      this.blindboxOpened = null;
      this.renderShell();
    },

    unmount() {
      this._stopAnim();
      this._clearRevealTimers();
      this._stopFireworkRain();
      if (window.FX) {
        window.FX.setStarfield(false);
        window.FX.clear();
      }
      if (this.app) this.app.setDangerEdge(0, false);
      this.container = null;
      this.busy = false;
      this.drawing = false;
      this.modalKind = null;
    },

    onConfigUpdate() {
      if (this.busy) {
        this.pendingRefresh = true;
        return;
      }
      this.refreshModes();
    },

    onEscape() {
      if (!this.container) return false;
      const modal = this.container.querySelector("#lot-modal");
      if (modal && !modal.classList.contains("hidden")) {
        if (this.modalKind === "reveal") this._finishRound(false);
        else this._closeInfoModal();
        return true;
      }
      if (this.busy) return true;
      return false;
    },

    _later(fn, ms) {
      const id = setTimeout(() => {
        this.timers = this.timers.filter((t) => t !== id);
        if (this.container) fn();
      }, ms);
      this.timers.push(id);
      return id;
    },

    _wait(ms) {
      return new Promise((resolve) => {
        const id = setTimeout(() => {
          this.timers = this.timers.filter((t) => t !== id);
          resolve();
        }, ms);
        this.timers.push(id);
      });
    },

    _stopAnim() {
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      this.timers.forEach((id) => clearTimeout(id));
      this.timers = [];
      if (this.app) this.app.setDangerEdge(0, false);
    },

    _clearRevealTimers() {
      this.revealTimers.forEach((id) => clearTimeout(id));
      this.revealTimers = [];
    },

    _stopFireworkRain() {
      if (this.fireworkRainTimer !== null) {
        clearInterval(this.fireworkRainTimer);
        this.fireworkRainTimer = null;
      }
    },

    _startFireworkRain(rarity) {
      this._stopFireworkRain();
      if (!window.FX) return;
      if (!["SR", "SSR", "UR"].includes(rarity)) return;
      const m = meta(rarity);
      const interval = rarity === "UR" ? 780 : rarity === "SSR" ? 1150 : 1900;
      this.fireworkRainTimer = setInterval(() => {
        if (!this.container || this.modalKind !== "reveal" || !window.FX) return;
        window.FX.queueFirework(
          0,
          0.1 + Math.random() * 0.8,
          0.12 + Math.random() * 0.34,
          m.particles,
          rarity === "UR" ? 105 : 78
        );
      }, interval);
    },

    refreshModes() {
      if (!this.container) return;
      const ls = this.app.getLotterySettings();
      const modes = ls.enabled_modes || [];
      if (!modes.includes(this.mode)) this.mode = modes[0] || "";
      if (![1, 5, 10].includes(this.batchSize)) this.batchSize = ls.default_batch_size;
      this.renderShell();
    },

    renderShell() {
      const esc = (s) => this.app.escapeHtml(s);
      const ls = this.app.getLotterySettings();
      const modes = ls.enabled_modes || [];
      if (!modes.includes(this.mode)) this.mode = modes[0] || "";
      const stock = this.app.getTotalStock();
      const modeTabs = modes
        .map(
          (key) => `<button class="lot-mode-tab ${key === this.mode ? "active-tab" : ""}" data-lot-mode="${key}" type="button">${esc(MODE_LABELS[key] || key)}</button>`
        )
        .join("");
      const batchLabels = { 1: "单抽", 5: "五连", 10: "十连" };
      const batchBtns = [1, 5, 10]
        .map(
          (n) => `<button class="lot-batch-btn ${this.batchSize === n ? "active-tab" : ""}" data-lot-batch="${n}" type="button">${batchLabels[n]}</button>`
        )
        .join("");

      this.container.innerHTML = `
        <div class="module-topbar">
          <div class="module-title">七合一喜庆抽奖 · 好运连连</div>
          <div class="topbar-group">
            <button id="lot-btn-pool" class="pill-btn" type="button">实时奖池 <span class="tabular" id="lot-stock-num">${stock}</span></button>
            <button id="lot-btn-board" class="pill-btn" type="button">本场中奖榜</button>
          </div>
        </div>
        <div class="lot-header paper-card">
          <div class="lot-modes" id="lot-modes">${modeTabs}</div>
          <div class="lot-tools">
            <div class="lot-batch" id="lot-batch">${batchBtns}</div>
            <div class="lot-winner">
              <input id="lot-winner-input" class="text-input" type="text" maxlength="16" placeholder="中奖同学 / 小组（可选）" value="${esc(this.winnerName)}" />
              <button id="lot-pick-member" class="pill-btn" type="button">名单随机</button>
            </div>
          </div>
        </div>
        <div id="lot-body" class="lot-body"></div>
        <div id="lot-modal" class="overlay-modal hidden" role="dialog" aria-modal="true">
          <div class="modal-card wide lot-modal-card" id="lot-modal-card"></div>
        </div>
      `;

      this.app.bindTap(this.container.querySelector("#lot-btn-pool"), () => this._openPool());
      this.app.bindTap(this.container.querySelector("#lot-btn-board"), () => this._openBoard());
      this.container.querySelectorAll("[data-lot-mode]").forEach((btn) => {
        this.app.bindTap(btn, () => this.switchMode(btn.dataset.lotMode));
      });
      this.container.querySelectorAll("[data-lot-batch]").forEach((btn) => {
        this.app.bindTap(btn, () => this.setBatch(Number(btn.dataset.lotBatch)));
      });
      const winner = this.container.querySelector("#lot-winner-input");
      winner.addEventListener("input", () => {
        this.winnerName = winner.value;
      });
      this.app.bindTap(this.container.querySelector("#lot-pick-member"), async () => {
        try {
          const res = await this.app.pickRandomMember(null, false);
          this.winnerName = res.member.name + (res.member.group ? `（${res.member.group}）` : "");
          if (winner) winner.value = this.winnerName;
          window.AudioEngine.playTap();
          this.app.toast(`已抽取：${this.winnerName}`, false);
        } catch (err) {
          this.app.toast(String(err), true);
        }
      });
      this.mountMode();
    },

    switchMode(key) {
      if (this.busy) {
        this.app.toast("好运正在揭晓中，请稍候再切换玩法", false);
        return;
      }
      if (!this.app.getLotterySettings().enabled_modes.includes(key)) return;
      if (this.mode !== key) {
        this.redpackOpened = null;
        this.blindboxOpened = null;
      }
      this.mode = key;
      window.AudioEngine.playTap();
      this.renderShell();
    },

    setBatch(n) {
      if (this.busy) {
        this.app.toast("好运正在揭晓中，请稍候", false);
        return;
      }
      if (![1, 5, 10].includes(n)) return;
      this.batchSize = n;
      window.AudioEngine.playTap();
      this.container?.querySelectorAll("[data-lot-batch]").forEach((btn) => {
        btn.classList.toggle("active-tab", Number(btn.dataset.lotBatch) === n);
      });
      this.renderMode();
    },

    mountMode() {
      if (!this.container) return;
      this._stopAnim();
      const body = this.container.querySelector("#lot-body");
      if (!body) return;
      if (window.FX) {
        window.FX.setStarfield(this.mode === "meteor" && !this.busy);
        if (this.mode !== "meteor") window.FX.clear();
      }
      const modes = this.app.getLotterySettings().enabled_modes || [];
      if (!modes.length || !this.mode) {
        body.innerHTML = `<div class="paper-card lot-empty"><div class="seal-badge">温馨提示</div><h3>还没有启用抽奖玩法</h3><p>请老师在配置端“抽奖规则与模式”里至少开启一个玩法，保存后大屏会自动更新。</p></div>`;
        return;
      }
      body.innerHTML = "";
      if (this.mode === "wheel") this._mountWheel(body);
      else if (this.mode === "redpack") this._mountRedpack(body);
      else if (this.mode === "scratch") this._mountScratch(body);
      else if (this.mode === "blindbox") this._mountBlindbox(body);
      else if (this.mode === "reel") this._mountReel(body);
      else if (this.mode === "bag") this._mountBag(body);
      else if (this.mode === "meteor") this._mountMeteor(body);
    },

    renderMode() {
      if (!this.container) return;
      this.modalKind = null;
      this.mountMode();
      const stockEl = this.container.querySelector("#lot-stock-num");
      if (stockEl) stockEl.textContent = String(this.app.getTotalStock());
    },

    async _drawBatch({ before } = {}) {
      if (!this.container || this.busy) return null;
      this.busy = true;
      this.drawing = true;
      await this.app.refreshIfChanged({ silent: true });
      let pre = null;
      if (before) {
        try {
          pre = before();
        } catch (err) {
          console.error(err);
        }
      }
      try {
        const label = MODE_LABELS[this.mode] || this.mode;
        const res = await this.app.drawPrizeBatch(label, this.batchSize, this.winnerName);
        this.drawing = false;
        return { res, pre };
      } catch (err) {
        this.drawing = false;
        this.busy = false;
        this.app.toast(`抽奖失败：${err}`, true);
        if (this.container) this.renderMode();
        return null;
      }
    },

    /* -------------------- 统一揭晓 -------------------- */
    _afterResult(res) {
      if (!this.container || !res) return;
      const single = res.requested === 1 && res.drawn === 1;
      if (single) this._showSingleReveal(res);
      else this._showBatchReveal(res);
    },

    _showSingleReveal(res) {
      const esc = (s) => this.app.escapeHtml(s);
      const outcome = res.results[0];
      const prize = outcome.prize;
      const entry = outcome.entry;
      const m = meta(prize.rarity);
      const rar = prize.rarity.toLowerCase();
      const left = (res.prizes.find((p) => p.id === prize.id) || prize).stock;
      if (window.AudioEngine) window.AudioEngine.playMegaFanfare(prize.rarity);
      if (window.FX) {
        if (typeof window.FX.celebrate === "function") {
          window.FX.celebrate(prize.rarity, {
            x: window.innerWidth / 2,
            y: window.innerHeight * 0.42,
            shake: prize.rarity === "UR" || prize.rarity === "SSR",
          });
        } else {
          window.FX.confetti(m.particles, prize.rarity === "UR" ? 160 : 110);
        }
      }
      this._startFireworkRain(prize.rarity);
      const html = `
        <div class="lot-reveal-single rarity-${rar}">
          <div class="lot-reveal-top">
            <span class="rarity-badge rar-${rar}">${m.short} · ${esc(m.label)}</span>
            ${entry.pity_triggered ? '<span class="pity-badge">保底祝福生效</span>' : ""}
          </div>
          <div class="lot-flip-card rarity-${rar}">
            <div class="lot-reveal-card">
              <div class="lot-holo-sweep"></div>
              <div class="lot-reveal-shine"></div>
              <div class="lot-reveal-group">${esc(prize.group || "幸运好礼")}</div>
              <div class="lot-reveal-prize">${esc(prize.name)}</div>
              <div class="lot-reveal-desc">${esc(prize.description || "")}</div>
            </div>
          </div>
          <div class="lot-reveal-meta">
            <span>${esc(outcome.entry.mode)}</span>
            <span>中奖人：${esc(entry.winner_name || "现场幸运儿")}</span>
            <span class="tabular">奖品剩余 ${left} 份</span>
          </div>
          <div class="modal-actions">
            <button id="lot-again" class="btn-gold" type="button">再抽一次</button>
            <button id="lot-home" class="btn-outline" type="button">返回大厅</button>
          </div>
        </div>
      `;
      this._openModal(html, "reveal");
      this._bindRevealActions();
    },

    _showBatchReveal(res) {
      const esc = (s) => this.app.escapeHtml(s);
      const highest = res.results.reduce((best, r) => {
        return rarityRank(r.prize.rarity) > rarityRank(best) ? r.prize.rarity : best;
      }, "R");
      const hm = meta(highest);
      if (window.AudioEngine) window.AudioEngine.playMegaFanfare(highest);
      if (window.FX) {
        if (typeof window.FX.celebrate === "function") {
          window.FX.celebrate(highest, {
            x: window.innerWidth / 2,
            y: window.innerHeight * 0.42,
            shake: highest === "UR" || highest === "SSR",
          });
        } else {
          window.FX.confetti(hm.particles, highest === "UR" ? 160 : 120);
        }
        window.FX.confetti(hm.particles, highest === "UR" ? 200 : 140);
      }
      this._startFireworkRain(highest);
      const cards = res.results
        .map((outcome, idx) => {
          const p = outcome.prize;
          const m = meta(p.rarity);
          const rar = String(p.rarity).toLowerCase();
          const left = (res.prizes.find((x) => x.id === p.id) || p).stock;
          return `<div class="loot-card rarity-${rar}" data-loot-idx="${idx}">
            <div class="loot-rarity rarity-badge rar-${rar}">${m.short}</div>
            <div class="loot-name">${esc(p.name)}</div>
            <div class="loot-group">${esc(p.group || "")}</div>
            <div class="loot-meta tabular">剩余 ${left} 份${outcome.entry.pity_triggered ? " · 保底" : ""}</div>
          </div>`;
        })
        .join("");
      const notices = [];
      if (res.message) notices.push(res.message);
      if (res.requested > res.drawn) notices.push(`本批请求 ${res.requested} 份，实际抽出 ${res.drawn} 份`);
      const html = `
        <div class="lot-reveal-batch">
          <div class="lot-burst-overlay" id="lot-burst-overlay" style="--burst-color:${hm.burstColor}"></div>
          <div class="lot-burst-label" id="lot-burst-label" style="--burst-color:${hm.burstColor}">${esc(hm.burstLabel)}</div>
          <div class="lot-batch-head">
            <div>
              <span class="rarity-badge rar-${String(highest).toLowerCase()}">本批最高 ${hm.short}</span>
              <h2 class="modal-title">连抽战利品 · 共 ${res.drawn} 份</h2>
            </div>
            <span class="hint-text">${esc(MODE_LABELS[res.results[0].entry.mode] || res.results[0].entry.mode)}</span>
          </div>
          ${notices.length ? `<div class="lot-notice">${notices.map((n) => esc(n)).join(" · ")}</div>` : ""}
          <div class="loot-grid loot-count-${res.drawn}">${cards}</div>
          <div class="modal-actions">
            <button id="lot-again" class="btn-gold" type="button">再抽一次</button>
            <button id="lot-home" class="btn-outline" type="button">返回大厅</button>
          </div>
        </div>
      `;
      this._openModal(html, "reveal");
      this._bindRevealActions();
      this.container.querySelectorAll(".loot-card").forEach((card, idx) => {
        const id = setTimeout(() => {
          if (!this.container) return;
          card.classList.add("is-in");
          const outcome = res.results[idx];
          if (!outcome) return;
          const rar = outcome.prize.rarity;
          if (window.AudioEngine) window.AudioEngine.playCardFlip();
          if (window.FX) {
            const rect = card.getBoundingClientRect();
            const cx = rect.left + rect.width / 2;
            const cy = rect.top + rect.height / 2;
            if (rar === "UR") {
              window.FX.firework(cx, cy, meta(rar).particles, 165);
              window.FX.shockwave(cx, cy, "#fff2c9", 340);
            } else if (rar === "SSR") {
              window.FX.firework(cx, cy, meta(rar).particles, 120);
            } else if (rar === "SR") {
              window.FX.burst(cx, cy, meta(rar).particles, 48);
            } else {
              window.FX.burst(cx, cy, meta(rar).particles, 28);
            }
          }
          if (rar === "UR" || rar === "SSR") {
            if (window.AudioEngine) window.AudioEngine.playRarityReveal(rar);
            this.app.triggerShake(rar === "UR" ? "heavy" : "light");
          }
        }, 680 + idx * 150);
        this.revealTimers.push(id);
      });
      const cleanupId = setTimeout(() => {
        this.container?.querySelector("#lot-burst-overlay")?.remove();
        this.container?.querySelector("#lot-burst-label")?.remove();
      }, 2000);
      this.revealTimers.push(cleanupId);
    },

    _bindRevealActions() {
      this.app.bindTap(this.container.querySelector("#lot-again"), () => this._finishRound(true));
      this.app.bindTap(this.container.querySelector("#lot-home"), () => {
        this.busy = false;
        this._hideModal();
        this.app.navigate("lobby");
      });
    },

    _openModal(html, kind) {
      this.modalKind = kind;
      const modal = this.container.querySelector("#lot-modal");
      const card = this.container.querySelector("#lot-modal-card");
      if (!modal || !card) return;
      card.innerHTML = html;
      modal.classList.remove("hidden");
    },

    _hideModal() {
      this.container?.querySelector("#lot-modal")?.classList.add("hidden");
    },

    _closeInfoModal() {
      this._hideModal();
      this.modalKind = null;
    },

    _finishRound(again = false) {
      this._clearRevealTimers();
      this._stopFireworkRain();
      this._hideModal();
      const mode = this.mode;
      this.modalKind = null;
      this.busy = false;
      this.drawing = false;
      if (!this.container) return;
      if (this.pendingRefresh) {
        this.pendingRefresh = false;
        this.refreshModes();
        return;
      }
      if (window.FX) window.FX.setStarfield(false);
      this.renderMode();
      if (again) {
        if (mode === "wheel" && this.mode === "wheel") this._later(() => this._wheelSpin(), 70);
        else if (mode === "reel" && this.mode === "reel") this._later(() => this._reelSpin(), 70);
        else if (mode === "meteor" && this.mode === "meteor") this._later(() => this._meteorLaunch(), 70);
        else this.app.toast("新一轮已准备好，请继续操作", false);
      }
    },

    _openPool() {
      if (this.busy) {
        this.app.toast("好运正在揭晓中，请稍候", false);
        return;
      }
      const prizes = this.app.getPrizes().slice().sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
      const drawable = prizes.filter((p) => p.enabled !== false && Number(p.stock) > 0 && Number(p.weight) > 0);
      const totalW = drawable.reduce((sum, p) => sum + Number(p.weight || 0), 0);
      const rows = prizes
        .map((p) => {
          const isDrawable = p.enabled !== false && Number(p.stock) > 0 && Number(p.weight) > 0;
          const pct = isDrawable && totalW > 0 ? ((Number(p.weight) / totalW) * 100).toFixed(2) : "—";
          const m = meta(p.rarity);
          return `<tr class="${p.enabled === false ? "is-disabled" : ""}">
            <td><span class="rarity-badge rar-${String(p.rarity).toLowerCase()}">${m.short}</span></td>
            <td>${this.app.escapeHtml(p.name)}</td>
            <td>${this.app.escapeHtml(p.group || "—")}</td>
            <td class="tabular">${p.stock}</td>
            <td class="tabular">${p.weight}</td>
            <td class="tabular">${pct}${pct === "—" ? "" : "%"}</td>
            <td>${p.enabled === false ? "已停用" : p.stock > 0 ? "可抽" : "已抽空"}</td>
          </tr>`;
        })
        .join("");
      const html = `
        <div class="modal-head">
          <h2 class="modal-title">实时奖池 · 剩余 ${this.app.getTotalStock()} 份</h2>
          <button id="lot-modal-close" class="pill-btn" type="button">关闭</button>
        </div>
        <div class="lot-table-scroll">
          <table class="data-table lot-table">
            <thead><tr><th>稀有度</th><th>奖品</th><th>分组</th><th>库存</th><th>权重</th><th>当前概率</th><th>状态</th></tr></thead>
            <tbody>${rows || '<tr><td colspan="7">奖品池为空</td></tr>'}</tbody>
          </table>
        </div>
        <div class="hint-text">概率按“启用 + 有库存 + 权重大于 0”的奖品权重动态计算；实际抽奖还会受保底规则影响。</div>
      `;
      this._openModal(html, "info");
      this.app.bindTap(this.container.querySelector("#lot-modal-close"), () => this._closeInfoModal());
    },

    _openBoard() {
      if (this.busy) {
        this.app.toast("好运正在揭晓中，请稍候", false);
        return;
      }
      const active = this.app.getActiveHistory().slice().reverse();
      const rows = active
        .slice(0, 80)
        .map((h) => {
          const m = meta(h.rarity);
          return `<tr>
            <td class="tabular">${this.app.escapeHtml(h.timestamp || "")}</td>
            <td><span class="rarity-badge rar-${String(h.rarity).toLowerCase()}">${m.short}</span></td>
            <td>${this.app.escapeHtml(h.prize_name || "")}</td>
            <td>${this.app.escapeHtml(h.mode || "")}</td>
            <td>${this.app.escapeHtml(h.winner_name || "现场幸运儿")}${h.pity_triggered ? ' <span class="pity-badge">保底</span>' : ""}</td>
          </tr>`;
        })
        .join("");
      const html = `
        <div class="modal-head">
          <h2 class="modal-title">本场中奖榜 · 有效 ${active.length} 份</h2>
          <button id="lot-modal-close" class="pill-btn" type="button">关闭</button>
        </div>
        <div class="lot-table-scroll">
          <table class="data-table lot-table">
            <thead><tr><th>时间</th><th>稀有度</th><th>奖品</th><th>玩法</th><th>中奖人</th></tr></thead>
            <tbody>${rows || '<tr><td colspan="5">还没有中奖记录，快去抽第一份好运吧。</td></tr>'}</tbody>
          </table>
        </div>
        <div class="hint-text">这里只展示未撤销的记录；最多显示最近 80 条，完整记录请到配置端查看或导出。</div>
      `;
      this._openModal(html, "info");
      this.app.bindTap(this.container.querySelector("#lot-modal-close"), () => this._closeInfoModal());
    },

    /* -------------------- 1. 幸运大转盘 -------------------- */
    _computeWheelSectors(prizes) {
      const eligible = prizes
        .filter((p) => p.enabled !== false && Number(p.stock) > 0 && Number(p.weight) > 0)
        .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
      if (eligible.length <= 12) {
        return eligible.map((p) => ({
          key: p.id,
          label: p.name,
          rarity: p.rarity,
          weight: Number(p.weight) || 0,
          isGroup: false,
        }));
      }
      const groups = [];
      RARITY_ORDER.forEach((r) => {
        const items = eligible.filter((p) => p.rarity === r);
        if (!items.length) return;
        groups.push({
          key: r,
          label: `${r} 稀有度`,
          rarity: r,
          weight: items.reduce((sum, p) => sum + Number(p.weight || 0), 0),
          isGroup: true,
        });
      });
      return groups;
    },

    _wheelMetrics(sectors) {
      const total = sectors.reduce((sum, s) => sum + Number(s.weight || 0), 0);
      if (total <= 0) return [];
      let acc = 0;
      return sectors.map((s) => {
        const start = (acc / total) * TAU;
        acc += Number(s.weight || 0);
        const sweep = (Number(s.weight || 0) / total) * TAU;
        return { ...s, start, sweep, center: start + sweep / 2 };
      });
    },

    _short(text, max) {
      const s = String(text || "");
      return s.length > max ? `${s.slice(0, max - 1)}…` : s;
    },

    _wheelRingHtml(count = 24) {
      let out = "";
      for (let i = 0; i < count; i += 1) {
        const angle = (i / count) * TAU;
        const x = 50 + 47.6 * Math.cos(angle);
        const y = 50 + 47.6 * Math.sin(angle);
        out += `<span style="left:${x.toFixed(2)}%;top:${y.toFixed(2)}%;--i:${i}"></span>`;
      }
      return out;
    },

    _wheelDraw(metrics, rotation) {
      const canvas = this.container?.querySelector("#lot-wheel-canvas");
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      const size = 560;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pixelSize = Math.round(size * dpr);
      if (canvas.width !== pixelSize || canvas.height !== pixelSize) {
        canvas.width = pixelSize;
        canvas.height = pixelSize;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);
      const cx = size / 2;
      const cy = size / 2;
      const radius = size / 2 - 34;

      // Static outer golden rim
      ctx.save();
      const rim = ctx.createLinearGradient(0, 0, size, size);
      rim.addColorStop(0, "#fff6d8");
      rim.addColorStop(0.28, "#ffd166");
      rim.addColorStop(0.55, "#b47a1c");
      rim.addColorStop(0.78, "#ffe8a3");
      rim.addColorStop(1, "#9c6514");
      ctx.beginPath();
      ctx.arc(cx, cy, radius + 15, 0, TAU);
      ctx.strokeStyle = rim;
      ctx.lineWidth = 26;
      ctx.shadowColor = "rgba(255, 190, 80, 0.8)";
      ctx.shadowBlur = 26;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.arc(cx, cy, radius + 2, 0, TAU);
      ctx.strokeStyle = "rgba(58, 5, 8, 0.85)";
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rotation);
      if (!metrics.length) {
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, TAU);
        ctx.fillStyle = "#b4521a";
        ctx.fill();
        ctx.fillStyle = "#fff1c9";
        ctx.font = "800 30px 'Microsoft YaHei UI', 'PingFang SC', sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("奖池待补充", 0, 10);
      } else {
        metrics.forEach((s, idx) => {
          const m = meta(s.rarity);
          const a0 = s.start - Math.PI / 2;
          const a1 = s.start + s.sweep - Math.PI / 2;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.arc(0, 0, radius, a0, a1);
          ctx.closePath();
          const base = idx % 2 === 0 ? m.sectorA : m.sectorB;
          const grad = ctx.createRadialGradient(0, 0, 30, 0, 0, radius);
          grad.addColorStop(0, "rgba(255, 248, 220, 0.28)");
          grad.addColorStop(0.5, base);
          grad.addColorStop(1, base);
          ctx.fillStyle = grad;
          ctx.fill();
          ctx.strokeStyle = "rgba(255, 232, 163, 0.9)";
          ctx.lineWidth = 2.5;
          ctx.stroke();
          if (s.rarity === "UR" || s.rarity === "SSR") {
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.arc(0, 0, radius, a0, a1);
            ctx.closePath();
            ctx.clip();
            ctx.globalAlpha = 0.18 + 0.08 * Math.sin(rotation * 2 + idx);
            ctx.fillStyle = "#fff8e6";
            ctx.fill();
            ctx.restore();
          }

          ctx.save();
          ctx.rotate(s.center - Math.PI / 2);
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
          ctx.shadowBlur = 6;
          ctx.fillStyle = "#fff8eb";
          ctx.font = `900 ${s.sweep < 0.28 ? 15 : 19}px 'Microsoft YaHei UI', 'PingFang SC', sans-serif`;
          ctx.fillText(this._short(s.label, s.isGroup ? 8 : 9), radius * 0.63, 0);
          ctx.shadowBlur = 0;
          ctx.font = "800 12px 'Microsoft YaHei UI', 'PingFang SC', sans-serif";
          ctx.fillStyle = "rgba(255, 241, 201, 0.82)";
          ctx.fillText(m.short, radius * 0.83, 0);
          ctx.restore();
        });
        // Gold separators + outer pearls
        for (let i = 0; i < metrics.length; i += 1) {
          const a = metrics[i].start - Math.PI / 2;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * radius, Math.sin(a) * radius);
          ctx.strokeStyle = "rgba(255, 240, 200, 0.75)";
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }
      ctx.restore();

      // Center hub
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, 72, 0, TAU);
      const hubGrad = ctx.createRadialGradient(cx - 16, cy - 20, 8, cx, cy, 76);
      hubGrad.addColorStop(0, "#fffbe8");
      hubGrad.addColorStop(0.55, "#ffd166");
      hubGrad.addColorStop(1, "#c98a20");
      ctx.fillStyle = hubGrad;
      ctx.shadowColor = "rgba(255, 200, 90, 0.85)";
      ctx.shadowBlur = 24;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = 7;
      ctx.strokeStyle = "#fff6da";
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, 61, 0, TAU);
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#a8551a";
      ctx.stroke();
      ctx.fillStyle = "#a3261f";
      ctx.font = "900 52px 'Microsoft YaHei UI', 'PingFang SC', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("福", cx, cy + 4);
      ctx.restore();
    },

    _mountWheel(body) {
      const metrics = this._wheelMetrics(this._computeWheelSectors(this.app.getPrizes()));
      this.wheelMetrics = metrics;
      body.innerHTML = `
        <div class="lot-wheel-layout">
          <div class="paper-card lot-wheel-card">
            <div class="lot-wheel-stage" id="lot-wheel-stage">
              <div class="lot-wheel-pointer" aria-hidden="true"></div>
              <canvas id="lot-wheel-canvas" class="lot-wheel-canvas" aria-label="幸运大转盘"></canvas>
              <div class="lot-wheel-ring" aria-hidden="true">${this._wheelRingHtml(24)}</div>
            </div>
            <div class="hint-text">扇区按当前可用奖品权重绘制；超过 12 项时按稀有度合并展示。</div>
          </div>
          <div class="paper-card lot-side-card">
            <h3>幸运大转盘</h3>
            <p>点击“转动好运”，灯泡跑马灯与金色转盘会沿着当前奖池的扇区慢慢停下。结果由后端在点击时按权重和保底规则确定，转盘只负责把好运展示出来。</p>
            <div class="lot-current-batch tabular">当前档位：${this.batchSize === 1 ? "单抽" : this.batchSize === 5 ? "五连抽" : "十连抽"}</div>
            <button id="lot-wheel-btn" class="btn-gold lot-big-btn" type="button">转动好运</button>
            ${this.batchSize > 1 ? '<div class="hint-text">连抽时转盘会快速落定，随后打开本批战利品网格。</div>' : ""}
          </div>
        </div>
      `;
      this._wheelDraw(metrics, 0);
      this.app.bindTap(this.container.querySelector("#lot-wheel-btn"), () => this._wheelSpin());
    },

    async _wheelSpin() {
      if (this.busy) {
        this.app.toast("转盘正在转动，请稍候", false);
        return;
      }
      window.AudioEngine.playTap();
      const out = await this._drawBatch({
        before: () => {
          const metrics = this._wheelMetrics(this._computeWheelSectors(this.app.getPrizes()));
          this.wheelMetrics = metrics;
          this._wheelDraw(metrics, 0);
          return metrics;
        },
      });
      if (!out || !this.container) return;
      const res = out.res;
      const metrics = out.pre || [];
      const first = res.results[0].prize;
      let idx = metrics.findIndex((s) => (s.isGroup ? s.rarity === first.rarity : s.key === first.id));
      if (idx < 0) idx = metrics.findIndex((s) => s.rarity === first.rarity);
      if (idx < 0) idx = 0;
      const targetMetric = metrics[idx];
      if (!targetMetric) {
        this.busy = false;
        this._afterResult(res);
        return;
      }
      const spins = res.requested > 1 ? 3 : 6;
      const duration = res.requested > 1 ? 1700 : 3600;
      const target = TAU * spins - targetMetric.center;
      const start = performance.now();
      let lastSector = -1;
      this._stopAnim();
      const stageEl = this.container.querySelector("#lot-wheel-stage");
      stageEl?.classList.add("is-spinning");
      const tick = (now) => {
        if (!this.container) return;
        const t = clamp((now - start) / duration, 0, 1);
        const eased = 1 - Math.pow(1 - t, 4);
        const rot = target * eased;
        this._wheelDraw(metrics, rot);
        const pos = ((-rot % TAU) + TAU) % TAU;
        let sector = 0;
        for (let i = 0; i < metrics.length; i += 1) {
          if (pos >= metrics[i].start && pos < metrics[i].start + metrics[i].sweep) {
            sector = i;
            break;
          }
        }
        if (sector !== lastSector && t < 0.985) {
          lastSector = sector;
          window.AudioEngine.playWheelTick(1 - t);
        }
        if (t < 1) {
          this.rafId = requestAnimationFrame(tick);
        } else {
          this.rafId = null;
          this._wheelDraw(metrics, target);
          stageEl?.classList.remove("is-spinning");
          window.AudioEngine.playWheelStop();
          const rect = stageEl?.getBoundingClientRect();
          const cx = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
          const cy = rect ? rect.top + rect.height / 2 : window.innerHeight / 2;
          if (window.FX) {
            if (typeof window.FX.celebrate === "function") {
              window.FX.celebrate(first.rarity, {
                x: cx,
                y: cy,
                shake: res.results.length === 1 && (first.rarity === "UR" || first.rarity === "SSR"),
              });
            } else {
              window.FX.burst(cx, cy, meta(first.rarity).particles, 72);
            }
          }
          this._later(() => this._afterResult(res), 380);
        }
      };
      this.rafId = requestAnimationFrame(tick);
    },

    /* -------------------- 2. 红包福气墙 -------------------- */
    _mountRedpack(body) {
      if (!Array.isArray(this.redpackOpened) || this.redpackOpened.length !== 12) {
        this.redpackOpened = Array.from({ length: 12 }, () => null);
      }
      const envs = this.redpackOpened
        .map((result, idx) => this._redpackEnvHtml(idx, result))
        .join("");
      const rainSpans = Array.from({ length: 18 }, (_, i) => {
        const left = (i * 37 + 5) % 96;
        const dur = 5.2 + (i % 5) * 0.85;
        const delay = (i % 7) * 0.75;
        const scale = 0.7 + (i % 4) * 0.14;
        return `<span class="rain-packet" style="left:${left}%;animation-duration:${dur}s;animation-delay:-${delay}s;transform:scale(${scale.toFixed(2)})"></span>`;
      }).join("");
      body.innerHTML = `
        <div class="lot-mode-head">
          <div>
            <h3>红包福气墙 · 满屏红包雨</h3>
            <div class="hint-text">点一个红金福气红包拆开好运；已拆开的红包会保留奖品角标。${this.batchSize > 1 ? `当前为${this.batchSize === 5 ? "五连" : "十连"}，会一次拆开 ${this.batchSize} 个红包。` : ""}</div>
          </div>
          <div class="topbar-group">
            <button id="lot-redpack-rain-toggle" class="pill-btn" type="button">红包雨：${this.redpackRain ? "开" : "关"}</button>
            <button id="lot-redpack-refill" class="pill-btn" type="button">换一批新红包</button>
          </div>
        </div>
        <div class="lot-redpack-scene">
          <div class="lot-redpack-rain ${this.redpackRain ? "" : "is-off"}" id="lot-redpack-rain" aria-hidden="true">${rainSpans}</div>
          <div class="lot-redpack-grid" id="lot-redpack-grid">${envs}</div>
        </div>
      `;
      this.app.bindTap(this.container.querySelector("#lot-redpack-rain-toggle"), () => {
        this.redpackRain = !this.redpackRain;
        const rain = this.container.querySelector("#lot-redpack-rain");
        if (rain) rain.classList.toggle("is-off", !this.redpackRain);
        const btn = this.container.querySelector("#lot-redpack-rain-toggle");
        if (btn) btn.textContent = `红包雨：${this.redpackRain ? "开" : "关"}`;
        window.AudioEngine.playTap();
      });
      this.app.bindTap(this.container.querySelector("#lot-redpack-refill"), () => {
        if (this.busy) return;
        this.redpackOpened = Array.from({ length: 12 }, () => null);
        window.AudioEngine.playTap();
        this.renderMode();
      });
      this.container.querySelectorAll("[data-lot-env]").forEach((btn) => {
        this.app.bindTap(btn, () => this._redpackClick(Number(btn.dataset.lotEnv)));
      });
    },

    _redpackEnvHtml(idx, result) {
      const opened = !!result;
      const p = result?.prize;
      const m = p ? meta(p.rarity) : null;
      return `<button class="lot-envelope ${opened ? "is-open" : ""}" data-lot-env="${idx}" type="button">
        <span class="env-flap"></span>
        <span class="env-seal">${opened ? m.short : "福"}</span>
        <span class="env-prize">${opened ? this.app.escapeHtml(p.name) : `红包 ${idx + 1}`}</span>
      </button>`;
    },

    _refreshRedpackDom() {
      if (!this.container || !this.redpackOpened) return;
      this.redpackOpened.forEach((result, idx) => {
        const btn = this.container.querySelector(`[data-lot-env="${idx}"]`);
        if (!btn) return;
        const opened = !!result;
        btn.classList.toggle("is-open", opened);
        const seal = btn.querySelector(".env-seal");
        const label = btn.querySelector(".env-prize");
        if (opened) {
          const m = meta(result.prize.rarity);
          if (seal) seal.textContent = m.short;
          if (label) label.textContent = result.prize.name;
        } else {
          if (seal) seal.textContent = "福";
          if (label) label.textContent = `红包 ${idx + 1}`;
        }
      });
    },

    async _redpackClick(clicked) {
      if (this.busy) {
        this.app.toast("红包正在拆开，请稍候", false);
        return;
      }
      if (!Array.isArray(this.redpackOpened)) {
        this.redpackOpened = Array.from({ length: 12 }, () => null);
      }
      if (this.redpackOpened[clicked]) {
        this.app.toast("这个红包已经拆开啦，点“换一批新红包”可以继续", false);
        return;
      }
      let available = [];
      for (let offset = 0; offset < 12; offset += 1) {
        const idx = (clicked + offset) % 12;
        if (!this.redpackOpened[idx]) available.push(idx);
      }
      if (available.length < this.batchSize) {
        this.redpackOpened = Array.from({ length: 12 }, () => null);
        available = [];
        for (let offset = 0; offset < 12; offset += 1) available.push((clicked + offset) % 12);
        this._refreshRedpackDom();
        this.app.toast("剩余红包不够本批连拆，已自动换一批", false);
      }
      const targets = available.slice(0, this.batchSize);
      const out = await this._drawBatch();
      if (!out || !this.container) return;
      const res = out.res;
      for (let i = 0; i < res.drawn; i += 1) {
        const idx = targets[i];
        if (idx === undefined) break;
        this.redpackOpened[idx] = res.results[i];
        this._refreshRedpackDom();
        window.AudioEngine.playCoinBurst();
        const btn = this.container.querySelector(`[data-lot-env="${idx}"]`);
        const rarity = res.results[i].prize.rarity;
        if (btn && window.FX) {
          const rect = btn.getBoundingClientRect();
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + rect.height / 2;
          if (typeof window.FX.celebrate === "function" && (rarity === "SSR" || rarity === "UR")) {
            window.FX.celebrate(rarity, { x: cx, y: cy, shake: true });
          } else {
            window.FX.burst(cx, cy, meta(rarity).particles, 54);
          }
          window.FX.goldFlake(cx, cy, "#ffe08a", 8);
          window.FX.shockwave(cx, cy, meta(rarity).color, 190);
        }
        await this._wait(res.drawn > 1 ? 180 : 280);
        if (!this.container) return;
      }
      await this._wait(280);
      if (this.container) this._afterResult(res);
    },

    /* -------------------- 3. 金箔刮刮乐 -------------------- */
    _mountScratch(body) {
      this.scratchCommitted = false;
      this.scratchActive = new Map();
      this.scratchLastCheck = 0;
      this.scratchLastFlake = 0;
      body.innerHTML = `
        <div class="lot-mode-head">
          <div>
            <h3>金箔刮刮乐 · 香槟金拉丝</h3>
            <div class="hint-text">用手指或鼠标刮开香槟金涂层，刮开面积达到 40% 会自动揭晓${this.batchSize > 1 ? `本批 ${this.batchSize} 份好运` : "大奖"}。</div>
          </div>
          <button id="lot-scratch-reset" class="pill-btn" type="button">重新铺金箔</button>
        </div>
        <div class="lot-scratch-wrap">
          <div class="lot-scratch-shell" id="lot-scratch-shell">
            <div class="lot-scratch-under">
              <span class="rarity-badge rar-ssr">2027 好运</span>
              <b>涂层刮开后，好运就会亮相</b>
              <small>金箔拉丝涂层 · 刮开 40% 自动揭晓</small>
            </div>
            <canvas id="lot-scratch-canvas" class="lot-scratch-canvas" aria-label="刮刮乐涂层"></canvas>
          </div>
        </div>
      `;
      this.app.bindTap(this.container.querySelector("#lot-scratch-reset"), () => {
        if (this.busy) return;
        window.AudioEngine.playTap();
        this.renderMode();
      });
      const canvas = this.container.querySelector("#lot-scratch-canvas");
      if (!canvas) return;
      this.scratchCanvas = canvas;
      this.scratchCtx = canvas.getContext("2d", { willReadFrequently: true });
      this._scratchInit();
      canvas.addEventListener("pointerdown", (e) => this._scratchDown(e));
      canvas.addEventListener("pointermove", (e) => this._scratchMove(e));
      canvas.addEventListener("pointerup", (e) => this._scratchUp(e));
      canvas.addEventListener("pointercancel", (e) => this._scratchUp(e));
    },

    _scratchInit() {
      const canvas = this.scratchCanvas;
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.3);
      const logicalW = 860;
      const logicalH = 330;
      canvas.width = Math.round(logicalW * dpr);
      canvas.height = Math.round(logicalH * dpr);
      const ctx = this.scratchCtx;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.clearRect(0, 0, logicalW, logicalH);
      const grad = ctx.createLinearGradient(0, 0, logicalW, logicalH);
      grad.addColorStop(0, "#fff0bc");
      grad.addColorStop(0.16, "#e9c979");
      grad.addColorStop(0.32, "#ffe8ad");
      grad.addColorStop(0.5, "#cfa14a");
      grad.addColorStop(0.68, "#fff3cf");
      grad.addColorStop(0.84, "#ddb361");
      grad.addColorStop(1, "#f6dfa6");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, logicalW, logicalH);
      // Brushed champagne foil streaks
      for (let i = 0; i < 90; i += 1) {
        const y = (i * 17) % logicalH;
        ctx.strokeStyle = i % 2 ? "rgba(255, 250, 225, 0.24)" : "rgba(126, 78, 18, 0.12)";
        ctx.lineWidth = 1 + (i % 3);
        ctx.beginPath();
        ctx.moveTo(-40, y + (i % 5) * 2);
        ctx.lineTo(logicalW + 40, y - 26 + (i % 7) * 3);
        ctx.stroke();
      }
      for (let i = 0; i < 46; i += 1) {
        ctx.fillStyle = i % 2 ? "rgba(255, 252, 238, 0.55)" : "rgba(154, 102, 28, 0.18)";
        ctx.beginPath();
        const x = (i * 197) % logicalW;
        const y = (i * 73) % logicalH;
        ctx.arc(x, y, 1.5 + (i % 4), 0, TAU);
        ctx.fill();
      }
      ctx.strokeStyle = "rgba(255, 246, 214, 0.92)";
      ctx.lineWidth = 8;
      ctx.strokeRect(5, 5, logicalW - 10, logicalH - 10);
      ctx.strokeStyle = "rgba(126, 23, 23, 0.4)";
      ctx.lineWidth = 2;
      ctx.strokeRect(16, 16, logicalW - 32, logicalH - 32);

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.shadowColor = "rgba(255, 250, 230, 0.8)";
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 2;
      ctx.fillStyle = "rgba(126, 23, 23, 0.82)";
      ctx.font = "900 58px 'Microsoft YaHei UI', 'PingFang SC', sans-serif";
      ctx.fillText("2027 刮开好运", logicalW / 2, logicalH / 2 - 12);
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      ctx.font = "800 22px 'Microsoft YaHei UI', 'PingFang SC', sans-serif";
      ctx.fillStyle = "rgba(126, 23, 23, 0.56)";
      ctx.fillText("金箔拉丝涂层 · 刮开 40% 自动揭晓", logicalW / 2, logicalH / 2 + 48);
      // small sparkle diamonds
      [[120, 64], [logicalW - 120, 66], [170, logicalH - 64], [logicalW - 170, logicalH - 62]].forEach(([x, y]) => {
        ctx.fillStyle = "rgba(255, 252, 236, 0.75)";
        ctx.beginPath();
        ctx.moveTo(x, y - 9);
        ctx.lineTo(x + 6, y);
        ctx.lineTo(x, y + 9);
        ctx.lineTo(x - 6, y);
        ctx.closePath();
        ctx.fill();
      });
    },

    _scratchPoint(e) {
      const rect = this.scratchCanvas.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) / rect.width) * 860,
        y: ((e.clientY - rect.top) / rect.height) * 330,
      };
    },

    _scratchDown(e) {
      if (this.scratchCommitted || this.busy) return;
      e.preventDefault();
      if (this.scratchCanvas.setPointerCapture) {
        try {
          this.scratchCanvas.setPointerCapture(e.pointerId);
        } catch (_err) {}
      }
      const pt = this._scratchPoint(e);
      this.scratchActive.set(e.pointerId, pt);
      this._scratchDot(pt);
    },

    _scratchMove(e) {
      const prev = this.scratchActive.get(e.pointerId);
      if (!prev || this.scratchCommitted || this.busy) return;
      e.preventDefault();
      const pt = this._scratchPoint(e);
      const ctx = this.scratchCtx;
      ctx.save();
      ctx.globalCompositeOperation = "destination-out";
      ctx.lineWidth = 58;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
      ctx.restore();
      this.scratchActive.set(e.pointerId, pt);
      const now = performance.now();
      if (window.FX && now - this.scratchLastFlake > 32) {
        this.scratchLastFlake = now;
        window.FX.goldFlake(e.clientX, e.clientY, "#ffe08a", 2);
        if (Math.random() < 0.4) window.FX.goldFlake(e.clientX, e.clientY, "#fff6d8", 1);
      }
      if (now - this.scratchLastCheck > 110) {
        this.scratchLastCheck = now;
        this._scratchCheck();
      }
    },

    _scratchUp(e) {
      this.scratchActive.delete(e.pointerId);
      if (!this.scratchCommitted) this._scratchCheck();
    },

    _scratchDot(pt) {
      const ctx = this.scratchCtx;
      ctx.save();
      ctx.globalCompositeOperation = "destination-out";
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 29, 0, TAU);
      ctx.fill();
      ctx.restore();
    },

    _scratchCheck() {
      if (!this.scratchCanvas || !this.scratchCtx || this.scratchCommitted) return;
      const canvas = this.scratchCanvas;
      const data = this.scratchCtx.getImageData(0, 0, canvas.width, canvas.height).data;
      let clear = 0;
      let total = 0;
      const step = 16;
      for (let y = 0; y < canvas.height; y += step) {
        for (let x = 0; x < canvas.width; x += step) {
          const alpha = data[(y * canvas.width + x) * 4 + 3];
          total += 1;
          if (alpha < 64) clear += 1;
        }
      }
      const ratio = total ? clear / total : 0;
      if (this.container) {
        const hint = this.container.querySelector(".lot-mode-head .hint-text");
        if (hint) hint.textContent = `已刮开约 ${Math.round(ratio * 100)}%，达到 40% 自动揭晓${this.batchSize > 1 ? `本批 ${this.batchSize} 份好运` : "大奖"}。`;
      }
      window.AudioEngine.playScratch(clamp(ratio / 0.4, 0, 1));
      if (ratio >= 0.4) this._scratchCommit();
    },

    async _scratchCommit() {
      if (this.scratchCommitted || this.busy) return;
      this.scratchCommitted = true;
      this.scratchActive.clear();
      window.AudioEngine.playScratch(1);
      this.scratchCanvas?.classList.add("is-cleared");
      this.container?.querySelector("#lot-scratch-shell")?.classList.add("is-revealing");
      const out = await this._drawBatch();
      if (!out || !this.container) return;
      const rarity = out.res.results[0].prize.rarity;
      const rect = this.container.querySelector("#lot-scratch-shell")?.getBoundingClientRect();
      if (window.FX && rect) {
        if (typeof window.FX.celebrate === "function") {
          window.FX.celebrate(rarity, {
            x: rect.left + rect.width / 2,
            y: rect.top + rect.height / 2,
            shake: rarity === "UR" || rarity === "SSR",
          });
        } else {
          window.FX.burst(rect.left + rect.width / 2, rect.top + rect.height / 2, meta(rarity).particles, 90);
        }
        window.FX.goldFlake(rect.left + rect.width / 2, rect.top + rect.height / 2, "#ffe08a", 14);
      }
      await this._wait(320);
      if (this.container) this._afterResult(out.res);
    },

    /* -------------------- 4. 九宫格盲盒 -------------------- */
    _mountBlindbox(body) {
      if (!Array.isArray(this.blindboxOpened) || this.blindboxOpened.length !== 9) {
        this.blindboxOpened = Array.from({ length: 9 }, () => null);
      }
      const boxes = this.blindboxOpened
        .map((result, idx) => {
          const opened = !!result;
          const m = result ? meta(result.prize.rarity) : null;
          return `<button class="lot-box ${opened ? "is-open" : ""}" data-lot-box="${idx}" type="button">
            <span class="lot-box-beam" aria-hidden="true"></span>
            <span class="box-lid"></span>
            <span class="box-body">
              <span class="box-seal">${opened ? m.short : "福"}</span>
              <span class="box-name">${opened ? this.app.escapeHtml(result.prize.name) : `盲盒 ${idx + 1}`}</span>
            </span>
          </button>`;
        })
        .join("");
      body.innerHTML = `
        <div class="lot-mode-head">
          <div>
            <h3>九宫格盲盒</h3>
            <div class="hint-text">点一个礼盒掀开盒盖，看看里面藏着什么好运。${this.batchSize > 1 ? `当前档位会一次抽出 ${this.batchSize} 份奖励并打开战利品网格。` : ""}</div>
          </div>
          <button id="lot-box-reset" class="pill-btn" type="button">重置礼盒</button>
        </div>
        <div class="lot-box-grid" id="lot-box-grid">${boxes}</div>
      `;
      this.app.bindTap(this.container.querySelector("#lot-box-reset"), () => {
        if (this.busy) return;
        this.blindboxOpened = Array.from({ length: 9 }, () => null);
        window.AudioEngine.playTap();
        this.renderMode();
      });
      this.container.querySelectorAll("[data-lot-box]").forEach((btn) => {
        this.app.bindTap(btn, () => this._blindboxClick(Number(btn.dataset.lotBox), btn));
      });
    },

    async _blindboxClick(idx, btn) {
      if (this.busy) {
        this.app.toast("盲盒正在打开，请稍候", false);
        return;
      }
      if (this.blindboxOpened[idx]) {
        this.app.toast("这个盲盒已经打开啦，点“重置礼盒”可以再来一轮", false);
        return;
      }
      const rect = btn.getBoundingClientRect();
      const out = await this._drawBatch();
      if (!out || !this.container) return;
      const res = out.res;
      const first = res.results[0];
      this.blindboxOpened[idx] = first;
      btn.classList.add("is-open");
      const seal = btn.querySelector(".box-seal");
      const name = btn.querySelector(".box-name");
      if (seal) seal.textContent = meta(first.prize.rarity).short;
      if (name) name.textContent = first.prize.name;
      window.AudioEngine.playCardFlip();
      window.AudioEngine.playCoinBurst();
      if (window.FX) {
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        if (typeof window.FX.celebrate === "function") {
          window.FX.celebrate(first.prize.rarity, { x: cx, y: cy, shake: false });
        } else {
          window.FX.burst(cx, cy, meta(first.prize.rarity).particles, 70);
        }
        window.FX.goldFlake(cx, cy, "#ffe08a", 10);
      }
      if (first.prize.rarity === "UR" || first.prize.rarity === "SSR") {
        this.app.triggerShake(first.prize.rarity === "UR" ? "heavy" : "light");
      }
      await this._wait(420);
      if (this.container) this._afterResult(res);
    },

    /* -------------------- 5. 卷轴开箱 -------------------- */
    _reelPool() {
      const prizes = this.app.getPrizes();
      const drawable = prizes.filter((p) => p.enabled !== false && Number(p.stock) > 0 && Number(p.weight) > 0);
      return drawable.length ? drawable : prizes.filter((p) => p.enabled !== false);
    },

    _reelCardHtml(prize) {
      const m = meta(prize.rarity);
      return `<div class="lot-reel-card rarity-${String(prize.rarity).toLowerCase()}">
        <span class="rarity-badge rar-${String(prize.rarity).toLowerCase()}">${m.short}</span>
        <b>${this.app.escapeHtml(prize.name)}</b>
        <small>${this.app.escapeHtml(prize.group || "")}</small>
      </div>`;
    },

    _mountReel(body) {
      const pool = this._reelPool();
      const seed = pool.length ? pool : [{ id: "_empty", name: "好运加载中", rarity: "R", group: "" }];
      let preview = "";
      for (let i = 0; i < 14; i += 1) preview += this._reelCardHtml(seed[i % seed.length]);
      body.innerHTML = `
        <div class="lot-mode-head">
          <div>
            <h3>卷轴开箱 · 极限减速悬念</h3>
            <div class="hint-text">宽幅发光卷轴会带着运动模糊高速飞掠，最后 2.8 秒极限减速发出清脆“哒、哒、哒”，还可能有金/红大奖在获奖卡旁擦肩停驻。</div>
          </div>
          <button id="lot-reel-btn" class="btn-gold" type="button">展开卷轴</button>
        </div>
        <div class="lot-reel-window paper-card" id="lot-reel-window">
          <div class="lot-reel-pointer" aria-hidden="true"></div>
          <div class="lot-reel-track" id="lot-reel-track">${preview}</div>
        </div>
        <div class="lot-reel-hint hint-text">${this.batchSize > 1 ? `当前为${this.batchSize === 5 ? "五连" : "十连"}抽：卷轴快速停驻后打开本批战利品网格。` : "单抽：停在双层激光准星正下方的卡片就是本次奖品。"}</div>
      `;
      this.app.bindTap(this.container.querySelector("#lot-reel-btn"), () => this._reelSpin());
    },

    async _reelSpin() {
      if (this.busy) {
        this.app.toast("卷轴正在展开，请稍候", false);
        return;
      }
      window.AudioEngine.playTap();
      const out = await this._drawBatch({ before: () => this._reelPool() });
      if (!out || !this.container) return;
      const res = out.res;
      const first = res.results[0].prize;
      let pool = (out.pre || []).slice();
      if (!pool.length) pool = this.app.getPrizes().filter((p) => p.enabled !== false);
      if (!pool.length) pool = [first];
      const strip = [];
      const targetIndex = 30;
      for (let i = 0; i < 38; i += 1) strip.push(pool[Math.floor(Math.random() * pool.length)]);
      strip[targetIndex] = first;
      // Tease a golden/red grand prize right next to the winning card for suspense.
      const highPool = this.app
        .getPrizes()
        .filter((p) => p.enabled !== false && ["SSR", "UR"].includes(p.rarity));
      if (highPool.length && Math.random() < 0.85) {
        const tease = highPool[Math.floor(Math.random() * highPool.length)];
        const offset = Math.random() < 0.5 ? -1 : 1;
        const teaseIdx = targetIndex + offset;
        if (teaseIdx > 2 && teaseIdx < strip.length - 2 && tease.id !== first.id) {
          strip[teaseIdx] = tease;
        }
      }
      const track = this.container.querySelector("#lot-reel-track");
      const win = this.container.querySelector("#lot-reel-window");
      if (!track || !win) return;
      track.classList.remove("is-fast");
      track.innerHTML = strip.map((p) => this._reelCardHtml(p)).join("");
      track.style.transform = "translate3d(0,0,0)";
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      if (!this.container) return;
      const firstCard = track.querySelector(".lot-reel-card");
      const cardW = firstCard ? firstCard.getBoundingClientRect().width : 210;
      const gap = 14;
      const step = cardW + gap;
      const winW = win.clientWidth;
      const targetOffset = targetIndex * step + cardW / 2 - winW / 2;
      const duration = res.requested > 1 ? 1900 : 3400;
      const start = performance.now();
      let lastIdx = -1;
      this._stopAnim();
      const tick = (now) => {
        if (!this.container) return;
        const t = clamp((now - start) / duration, 0, 1);
        const eased = csEase(t);
        const offset = targetOffset * eased;
        track.style.transform = `translate3d(${-offset}px,0,0)`;
        track.classList.toggle("is-fast", t < 0.7);
        const idx = Math.round(offset / step);
        if (idx !== lastIdx && t < 0.985) {
          lastIdx = idx;
          window.AudioEngine.playReelTick(1 - t);
        }
        if (t < 1) {
          this.rafId = requestAnimationFrame(tick);
        } else {
          this.rafId = null;
          track.classList.remove("is-fast");
          track.style.transform = `translate3d(${-targetOffset}px,0,0)`;
          const targetCard = track.children[targetIndex];
          if (targetCard) targetCard.classList.add("is-hit");
          window.AudioEngine.playWheelStop();
          const rect = targetCard?.getBoundingClientRect();
          if (window.FX && rect) {
            const cx = rect.left + rect.width / 2;
            const cy = rect.top + rect.height / 2;
            if (typeof window.FX.celebrate === "function") {
              window.FX.celebrate(first.rarity, {
                x: cx,
                y: cy,
                shake: res.results.length === 1 && (first.rarity === "UR" || first.rarity === "SSR"),
              });
            } else {
              window.FX.burst(cx, cy, meta(first.rarity).particles, 80);
            }
            window.FX.shockwave(cx, cy, meta(first.rarity).color, 240);
          }
          this._later(() => this._afterResult(res), 680);
        }
      };
      this.rafId = requestAnimationFrame(tick);
    },

    /* -------------------- 6. 撕开祈愿袋 -------------------- */
    _mountBag(body) {
      this.bagProgress = 0;
      this.bagDragging = false;
      this.bagStartX = 0;
      this.bagBaseProgress = 0;
      this.bagPromise = null;
      this.bagResult = null;
      this.bagDone = false;
      this.bagLastStep = 0;
      this.bagLastLeak = 0;
      this.bagSloganShown = false;
      body.innerHTML = `
        <div class="lot-mode-head">
          <div>
            <h3>撕开祈愿袋 · 金属镭射盲袋</h3>
            <div class="hint-text" id="bag-hint">按住金色拉手，一路向右滑到底，把祈愿袋撕开。</div>
          </div>
          <button id="lot-bag-reset" class="pill-btn" type="button">换一个福袋</button>
        </div>
        <div class="bag-stage">
          <div class="bag-shell" id="bag-shell">
            <div class="bag-light-leak" id="bag-leak"></div>
            <div class="bag-top-cap" id="bag-cap"></div>
            <div class="bag-body">
              <div class="bag-pattern"></div>
              <div class="bag-seal">福</div>
              <div class="bag-label">2027 祈愿袋</div>
            </div>
            <div class="bag-crack" id="bag-crack"></div>
            <div class="bag-slogan" id="bag-slogan">鸿运当头！</div>
            <div class="bag-tear-zone" id="bag-zone">
              <div class="bag-tear-line"><div class="bag-tear-progress" id="bag-prog"></div></div>
              <div class="bag-tear-handle" id="bag-handle">➜</div>
            </div>
          </div>
          <div class="bag-side paper-card">
            <h3>撕开祈愿袋</h3>
            <p>金属镭射袋面会随手指倾斜反光。撕到 15% 后台锁定真实结果；30% 起裂缝迸射对应稀有度炫彩光芒与火花粒子；42% 亮出热血口号；到 90% 整包上下炸裂飞散，炫光卡牌从光柱中冲出，揭晓${this.batchSize > 1 ? "本批好运" : "属于你的奖品"}。</p>
            <div class="bag-prog-text tabular" id="bag-prog-text">撕开进度 0%</div>
            <div class="hint-text">松手后进度会保留，可以再次按住拉手继续向右撕。</div>
          </div>
        </div>
      `;
      this.app.bindTap(this.container.querySelector("#lot-bag-reset"), () => {
        if (this.busy) return;
        window.AudioEngine.playTap();
        this.renderMode();
      });
      const shell = this.container.querySelector("#bag-shell");
      if (shell) {
        shell.addEventListener("pointermove", (e) => {
          if (this.bagDone) return;
          const rect = shell.getBoundingClientRect();
          if (!rect.width || !rect.height) return;
          const nx = (e.clientX - rect.left) / rect.width - 0.5;
          const ny = (e.clientY - rect.top) / rect.height - 0.5;
          const rx = clamp(-ny * 16, -11, 11);
          const ry = clamp(nx * 20, -13, 13);
          shell.style.transform = `rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
        });
        shell.addEventListener("pointerleave", () => {
          if (!this.bagDone) shell.style.transform = "";
        });
      }
      const zone = this.container.querySelector("#bag-zone");
      if (!zone) return;
      zone.addEventListener("pointerdown", (e) => {
        if (this.bagDone || this.busy && !this.bagPromise) return;
        e.preventDefault();
        if (zone.setPointerCapture) {
          try {
            zone.setPointerCapture(e.pointerId);
          } catch (_err) {}
        }
        this.bagDragging = true;
        this.bagStartX = e.clientX;
        this.bagBaseProgress = this.bagProgress;
      });
      zone.addEventListener("pointermove", (e) => {
        if (!this.bagDragging || this.bagDone) return;
        e.preventDefault();
        const rect = zone.getBoundingClientRect();
        const max = Math.max(80, rect.width - 72);
        const p = clamp(this.bagBaseProgress + (e.clientX - this.bagStartX) / max, 0, 1);
        this._bagSetProgress(p);
        if (p >= 0.15 && !this.bagPromise && !this.bagDone) {
          this.bagPromise = this._bagLockResult();
        }
        if (p >= 0.3 && this.bagResult) this._bagLeak();
        if (p >= 0.9) this._bagFinishWhenReady();
      });
      const end = () => {
        this.bagDragging = false;
      };
      zone.addEventListener("pointerup", end);
      zone.addEventListener("pointercancel", end);
    },

    _bagSetProgress(p) {
      this.bagProgress = clamp(p, 0, 1);
      if (!this.container) return;
      const pct = Math.round(this.bagProgress * 100);
      const fill = this.container.querySelector("#bag-prog");
      const handle = this.container.querySelector("#bag-handle");
      const text = this.container.querySelector("#bag-prog-text");
      const hint = this.container.querySelector("#bag-hint");
      if (fill) fill.style.transform = `scaleX(${this.bagProgress.toFixed(3)})`;
      if (handle) {
        const zone = this.container.querySelector("#bag-zone");
        const max = zone ? Math.max(80, zone.clientWidth - handle.offsetWidth - 16) : 220;
        handle.style.transform = `translateX(${Math.round(this.bagProgress * max)}px)`;
      }
      if (text) text.textContent = `撕开进度 ${pct}%`;
      if (hint) {
        hint.textContent =
          pct < 15
            ? "按住金色拉手，一路向右滑到底，把祈愿袋温柔地打开。"
            : pct < 30
            ? "祈愿袋已经松开一个小口，继续向右撕开看看。"
            : pct < 90
            ? "已经有光透出来啦，再往右一点，好运就要全部亮相。"
            : "就快完全打开啦，再加一点点力气！";
      }
      if (this.bagResult && this.bagProgress >= 0.3) this._bagLeak();
      else if (this.container.querySelector("#bag-leak")) {
        const leak = this.container.querySelector("#bag-leak");
        if (leak && !this.bagResult) leak.style.opacity = "0";
      }
      if (pct > 0 && pct % 10 === 0 && pct !== this.bagLastStep) {
        this.bagLastStep = pct;
        window.AudioEngine.playTearStep(this.bagProgress);
      }
    },

    async _bagLockResult() {
      const out = await this._drawBatch();
      if (!out) return null;
      this.bagResult = out.res;
      if (this.bagProgress >= 0.3) this._bagLeak();
      return out.res;
    },

    _bagLeak() {
      const shell = this.container?.querySelector("#bag-shell");
      const leak = this.container?.querySelector("#bag-leak");
      const crack = this.container?.querySelector("#bag-crack");
      const result = this.bagResult;
      if (!shell || !leak || !result) return;
      const rarity = result.results[0].prize.rarity;
      const m = meta(rarity);
      shell.style.setProperty("--leak-color", m.color);
      shell.style.setProperty("--slogan-color", m.color);
      leak.style.setProperty("--leak-color", m.color);
      leak.style.opacity = rarity === "UR" || rarity === "SSR" ? "0.98" : "0.82";
      shell.classList.add("is-cracked");
      if (crack) crack.style.setProperty("--leak-color", m.color);

      if (!this.bagSloganShown && this.bagProgress >= 0.42) {
        this.bagSloganShown = true;
        const slogans = BAG_SLOGANS[rarity] || ["鸿运当头！"];
        const sloganEl = this.container.querySelector("#bag-slogan");
        if (sloganEl) sloganEl.textContent = slogans[Math.floor(Math.random() * slogans.length)];
        shell.classList.add("is-slogan");
        if (window.AudioEngine) window.AudioEngine.playCoinBurst();
      }

      const now = performance.now();
      if (window.FX && this.bagProgress >= 0.3 && now - this.bagLastLeak > 85) {
        this.bagLastLeak = now;
        const rect = shell.getBoundingClientRect();
        const cy = rect.top + rect.height * 0.48;
        for (let i = 0; i < 4; i += 1) {
          const px = rect.left + rect.width * (0.14 + Math.random() * 0.72);
          if (rarity === "UR" || rarity === "SSR") {
            window.FX.spawnMeteorDot(px, cy, m.particles[i % m.particles.length], 4.5);
            if (typeof window.FX.goldFlake === "function") window.FX.goldFlake(px, cy, m.color, 1);
          } else if (typeof window.FX.goldFlake === "function") {
            window.FX.goldFlake(px, cy, m.color, 2);
          }
        }
      }
    },

    async _bagFinishWhenReady() {
      if (this.bagDone || !this.bagPromise) return;
      const res = await this.bagPromise;
      if (!res || !this.container || this.bagDone) return;
      this.bagDone = true;
      this.bagResult = res;
      const rarity = res.results[0].prize.rarity;
      const shell = this.container.querySelector("#bag-shell");
      if (shell) shell.style.transform = "";
      window.AudioEngine.playBagRip();
      window.AudioEngine.playMegaFanfare(rarity);
      const rect = shell?.getBoundingClientRect();
      if (window.FX) {
        if (rect && typeof window.FX.celebrate === "function") {
          window.FX.celebrate(rarity, {
            x: rect.left + rect.width / 2,
            y: rect.top + rect.height * 0.36,
            shake: rarity === "UR" || rarity === "SSR",
          });
        } else {
          if (rect) window.FX.burst(rect.left + rect.width / 2, rect.top + 90, meta(rarity).particles, 110);
          window.FX.confetti(meta(rarity).particles, 120);
        }
        if (rect) window.FX.shockwave(rect.left + rect.width / 2, rect.top + rect.height * 0.45, meta(rarity).color, 360);
      }
      if (rarity === "UR" || rarity === "SSR") this.app.triggerShake(rarity === "UR" ? "heavy" : "light");
      shell?.classList.add("is-open");
      await this._wait(660);
      if (this.container) this._afterResult(res);
    },

    /* -------------------- 7. 星轨流星 -------------------- */
    _mountMeteor(body) {
      if (window.FX) window.FX.setStarfield(true);
      body.innerHTML = `
        <div class="lot-meteor-stage paper-card" id="lot-meteor-stage">
          <div class="lot-meteor-intro">
            <div class="seal-badge">星轨好运 · 流光祈愿</div>
            <h3>向 2027 的星空许个愿</h3>
            <p>点击下方按钮或轻触星空，召唤一颗带着好运的流星。普通 R 霁蓝光 → SR 飞行中途骤变璀璨紫光 → SSR 紫转耀眼金光并震屏 → UR 暗金虹光爆屏 + 白色闪光 + 全屏冲击波 + 升调大三和弦琶音！</p>
            <button id="lot-meteor-btn" class="btn-gold" type="button">祈愿 · 召唤星轨流星</button>
            ${this.batchSize > 1 ? `<div class="hint-text">当前为${this.batchSize === 5 ? "五连" : "十连"}抽：流星撞击后打开本批战利品网格。</div>` : ""}
          </div>
          <div class="lot-meteor-comet r-stage-r" id="lot-meteor-comet"></div>
          <div class="lot-meteor-flash" id="lot-meteor-flash"></div>
        </div>
      `;
      this.meteorComet = this.container.querySelector("#lot-meteor-comet");
      this.app.bindTap(this.container.querySelector("#lot-meteor-btn"), () => this._meteorLaunch());
      const stage = this.container.querySelector("#lot-meteor-stage");
      stage.addEventListener("pointerdown", (e) => {
        if (e.target.closest("button")) return;
        this._meteorLaunch();
      });
    },

    async _meteorLaunch() {
      if (this.busy) {
        this.app.toast("流星正在飞来，请稍候", false);
        return;
      }
      window.AudioEngine.playTap();
      const out = await this._drawBatch();
      if (!out || !this.container) return;
      const res = out.res;
      const rarity = res.results[0].prize.rarity;
      const stage = this.container.querySelector("#lot-meteor-stage");
      const comet = this.container.querySelector("#lot-meteor-comet");
      const flash = this.container.querySelector("#lot-meteor-flash");
      if (!stage || !comet) {
        this._afterResult(res);
        return;
      }
      const rect = stage.getBoundingClientRect();
      const startX = rect.width * 1.04;
      const startY = -rect.height * 0.16;
      const endX = rect.width * 0.5;
      const endY = rect.height * 0.46;
      comet.className = "lot-meteor-comet is-flying r-stage-r";
      comet.style.transform = `translate3d(${startX}px, ${startY}px, 0) rotate(-24deg)`;
      if (flash) flash.className = "lot-meteor-flash";
      window.AudioEngine.playMeteorLaunch();

      const duration = res.requested > 1 ? 1300 : rarity === "UR" ? 2300 : 2000;
      const start = performance.now();
      let lastStage = "r-stage-r";
      let lastDot = 0;
      const trailPalette = {
        "r-stage-r": ["#5fb4ff", "#b9e4ff", "#ffffff"],
        "r-stage-sr": ["#b57cff", "#e2ccff", "#ffffff"],
        "r-stage-ssr": ["#ffd166", "#fff3c9", "#ffb020"],
        "r-stage-ur": ["#ff4d3d", "#ffd166", "#5fffc2", "#7cc4ff", "#ffffff"],
      };
      const stageFor = (t) => {
        if (rarity === "R") return "r-stage-r";
        if (rarity === "SR") return t < 0.42 ? "r-stage-r" : "r-stage-sr";
        if (rarity === "SSR") {
          if (t < 0.26) return "r-stage-r";
          if (t < 0.56) return "r-stage-sr";
          return "r-stage-ssr";
        }
        if (t < 0.2) return "r-stage-r";
        if (t < 0.43) return "r-stage-sr";
        if (t < 0.7) return "r-stage-ssr";
        return "r-stage-ur";
      };
      const stageLevel = (cls) =>
        cls === "r-stage-sr" ? 1 : cls === "r-stage-ssr" ? 2 : cls === "r-stage-ur" ? 3 : 0;

      this._stopAnim();
      const tick = (now) => {
        if (!this.container || !this.meteorComet) return;
        const t = clamp((now - start) / duration, 0, 1);
        const eased = 1 - Math.pow(1 - t, 2.2);
        const x = startX + (endX - startX) * eased;
        const y = startY + (endY - startY) * eased;
        comet.style.transform = `translate3d(${x}px, ${y}px, 0) rotate(-24deg)`;
        const cls = stageFor(t);
        if (cls !== lastStage) {
          lastStage = cls;
          comet.className = `lot-meteor-comet is-flying ${cls}`;
          const level = stageLevel(cls);
          window.AudioEngine.playMeteorShift(Math.max(1, level));
          if (level >= 2) {
            this.app.triggerShake("light");
            if (window.FX) window.FX.shockwave(rect.left + x, rect.top + y, meta(rarity).color, level === 3 ? 260 : 180);
          }
        }
        if (window.FX && now - lastDot > (rarity === "UR" ? 24 : 38)) {
          lastDot = now;
          const palette = trailPalette[cls] || trailPalette["r-stage-r"];
          const color = palette[Math.floor(Math.random() * palette.length)];
          window.FX.spawnMeteorDot(rect.left + x, rect.top + y, color, (rarity === "UR" ? 7 : 5) + t * 4);
        }
        if (t < 1) {
          this.rafId = requestAnimationFrame(tick);
        } else {
          this.rafId = null;
          const m = meta(rarity);
          comet.className = "lot-meteor-comet is-impact";
          if (flash) {
            flash.className = `lot-meteor-flash is-flash${rarity === "UR" ? " is-ur" : ""}`;
          }
          const ix = rect.left + endX;
          const iy = rect.top + endY;
          window.AudioEngine.playMeteorImpact(rarity);
          if (rarity === "UR") window.AudioEngine.playShockwave();
          if (window.FX) {
            if (typeof window.FX.celebrate === "function") {
              window.FX.celebrate(rarity, { x: ix, y: iy, shake: rarity === "UR" || rarity === "SSR" });
            } else {
              window.FX.burst(ix, iy, m.particles, rarity === "UR" ? 160 : 90);
              window.FX.confetti(m.particles, rarity === "UR" ? 160 : 90);
            }
            if (rarity === "UR") {
              window.FX.shockwave(ix, iy, "#fff7e6", Math.max(window.innerWidth, window.innerHeight));
              window.FX.shockwave(ix, iy, "#ffd166", Math.max(window.innerWidth, window.innerHeight) * 0.8);
            }
          }
          this._later(() => this._afterResult(res), 420);
        }
      };
      this.rafId = requestAnimationFrame(tick);
    },
  };

  window.LotteryModule = LotteryModule;
})();
