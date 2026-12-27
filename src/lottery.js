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
      color: "#2b7de9",
      sectorA: "#2b7de9",
      sectorB: "#1f65c4",
      particles: ["#2b7de9", "#9bd0ff", "#fff8eb"],
    },
    SR: {
      label: "二等奖 · 惊喜",
      short: "SR",
      color: "#8b46d9",
      sectorA: "#8b46d9",
      sectorB: "#7434bd",
      particles: ["#8b46d9", "#d9c2ff", "#fff8eb"],
    },
    SSR: {
      label: "一等奖 · 闪耀",
      short: "SSR",
      color: "#d98d08",
      sectorA: "#e2a126",
      sectorB: "#b57306",
      particles: ["#fae09b", "#d9a63c", "#d98d08", "#fff8eb"],
    },
    UR: {
      label: "特等奖 · 鸿运",
      short: "UR",
      color: "#d92d20",
      sectorA: "#e2472f",
      sectorB: "#a82017",
      particles: ["#fae09b", "#d92d20", "#ffb38a", "#fff8eb", "#d9a63c"],
    },
  };
  const RARITY_ORDER = ["R", "SR", "SSR", "UR"];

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
    rafId: null,
    modalKind: null,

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
      const outcome = res.results[0];
      const prize = outcome.prize;
      const entry = outcome.entry;
      const m = meta(prize.rarity);
      const left = (res.prizes.find((p) => p.id === prize.id) || prize).stock;
      window.AudioEngine.playRarityReveal(prize.rarity);
      if (window.FX) window.FX.confetti(m.particles, prize.rarity === "UR" ? 72 : 52);
      const html = `
        <div class="lot-reveal-single rarity-${prize.rarity.toLowerCase()}">
          <div class="lot-reveal-top">
            <span class="rarity-badge rar-${prize.rarity.toLowerCase()}">${m.short} · ${this.app.escapeHtml(m.label)}</span>
            ${entry.pity_triggered ? '<span class="pity-badge">保底祝福生效</span>' : ""}
          </div>
          <div class="lot-reveal-card">
            <div class="lot-reveal-shine"></div>
            <div class="lot-reveal-group">${this.app.escapeHtml(prize.group || "幸运好礼")}</div>
            <div class="lot-reveal-prize">${this.app.escapeHtml(prize.name)}</div>
            <div class="lot-reveal-desc">${this.app.escapeHtml(prize.description || "")}</div>
          </div>
          <div class="lot-reveal-meta">
            <span>${this.app.escapeHtml(res.results[0].entry.mode)}</span>
            <span>中奖人：${this.app.escapeHtml(entry.winner_name || "现场幸运儿")}</span>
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
      const highest = res.results.reduce((best, r) => {
        return rarityRank(r.prize.rarity) > rarityRank(best) ? r.prize.rarity : best;
      }, "R");
      const hm = meta(highest);
      window.AudioEngine.playRarityReveal(highest);
      if (window.FX) window.FX.confetti(hm.particles, highest === "UR" ? 72 : 64);
      const cards = res.results
        .map((outcome, idx) => {
          const p = outcome.prize;
          const m = meta(p.rarity);
          const left = (res.prizes.find((x) => x.id === p.id) || p).stock;
          return `<div class="loot-card rarity-${p.rarity.toLowerCase()}" data-loot-idx="${idx}">
            <div class="loot-rarity rarity-badge rar-${p.rarity.toLowerCase()}">${m.short}</div>
            <div class="loot-name">${this.app.escapeHtml(p.name)}</div>
            <div class="loot-group">${this.app.escapeHtml(p.group || "")}</div>
            <div class="loot-meta tabular">剩余 ${left} 份${outcome.entry.pity_triggered ? " · 保底" : ""}</div>
          </div>`;
        })
        .join("");
      const notices = [];
      if (res.message) notices.push(res.message);
      if (res.requested > res.drawn) notices.push(`本批请求 ${res.requested} 份，实际抽出 ${res.drawn} 份`);
      const html = `
        <div class="lot-reveal-batch">
          <div class="lot-batch-head">
            <div>
              <span class="rarity-badge rar-${highest.toLowerCase()}">本批最高 ${hm.short}</span>
              <h2 class="modal-title">连抽战利品 · 共 ${res.drawn} 份</h2>
            </div>
            <span class="hint-text">${this.app.escapeHtml(MODE_LABELS[res.results[0].entry.mode] || res.results[0].entry.mode)}</span>
          </div>
          ${notices.length ? `<div class="lot-notice">${notices.map((n) => this.app.escapeHtml(n)).join(" · ")}</div>` : ""}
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
        card.style.opacity = "0";
        const id = setTimeout(() => {
          if (!this.container) return;
          card.style.opacity = "1";
          card.classList.add("is-in");
        }, 80 * idx);
        this.revealTimers.push(id);
      });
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

    _wheelDraw(metrics, rotation) {
      const canvas = this.container?.querySelector("#lot-wheel-canvas");
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      const size = 520;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const pixelSize = Math.round(size * dpr);
      if (canvas.width !== pixelSize || canvas.height !== pixelSize) {
        canvas.width = pixelSize;
        canvas.height = pixelSize;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);
      const cx = size / 2;
      const cy = size / 2;
      const radius = size / 2 - 12;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rotation);
      if (!metrics.length) {
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, TAU);
        ctx.fillStyle = "#e5be70";
        ctx.fill();
        ctx.fillStyle = "#784b3e";
        ctx.font = "700 28px 'Microsoft YaHei UI', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("奖池待补充", 0, 10);
      } else {
        metrics.forEach((s, idx) => {
          const m = meta(s.rarity);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.arc(0, 0, radius, s.start - Math.PI / 2, s.start + s.sweep - Math.PI / 2);
          ctx.closePath();
          ctx.fillStyle = idx % 2 === 0 ? m.sectorA : m.sectorB;
          ctx.fill();
          ctx.strokeStyle = "#fae09b";
          ctx.lineWidth = 2;
          ctx.stroke();

          ctx.save();
          ctx.rotate(s.center - Math.PI / 2);
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillStyle = "#fff8eb";
          ctx.font = `800 ${s.sweep < 0.28 ? 13 : 16}px 'Microsoft YaHei UI', 'PingFang SC', sans-serif`;
          ctx.fillText(this._short(s.label, s.isGroup ? 7 : 8), radius * 0.66, 0);
          ctx.restore();
        });
      }
      ctx.restore();

      ctx.beginPath();
      ctx.arc(cx, cy, 62, 0, TAU);
      ctx.fillStyle = "#fff8eb";
      ctx.fill();
      ctx.lineWidth = 8;
      ctx.strokeStyle = "#d9a63c";
      ctx.stroke();
      ctx.fillStyle = "#a3261f";
      ctx.font = "900 46px 'Microsoft YaHei UI', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("福", cx, cy + 3);
    },

    _mountWheel(body) {
      const metrics = this._wheelMetrics(this._computeWheelSectors(this.app.getPrizes()));
      this.wheelMetrics = metrics;
      body.innerHTML = `
        <div class="lot-wheel-layout">
          <div class="paper-card lot-wheel-card">
            <div class="lot-wheel-stage">
              <div class="lot-wheel-pointer" aria-hidden="true"></div>
              <canvas id="lot-wheel-canvas" class="lot-wheel-canvas" aria-label="幸运大转盘"></canvas>
            </div>
            <div class="hint-text">扇区按当前可用奖品权重绘制；超过 12 项时按稀有度合并展示。</div>
          </div>
          <div class="paper-card lot-side-card">
            <h3>幸运大转盘</h3>
            <p>点击“转动好运”，指针会沿着当前奖池的扇区慢慢停下。结果由后端在点击时按权重和保底规则确定，转盘只负责把好运展示出来。</p>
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
      const duration = res.requested > 1 ? 1700 : 3400;
      const target = TAU * spins - targetMetric.center;
      const start = performance.now();
      let lastSector = -1;
      this._stopAnim();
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
          if (window.FX) {
            const rect = this.container.querySelector(".lot-wheel-stage")?.getBoundingClientRect();
            if (rect) window.FX.burst(rect.left + rect.width / 2, rect.top + rect.height / 2, meta(first.rarity).particles, 34);
          }
          this._later(() => this._afterResult(res), 320);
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
      body.innerHTML = `
        <div class="lot-mode-head">
          <div>
            <h3>红包福气墙</h3>
            <div class="hint-text">点一个红包拆开好运；已拆开的红包会保留奖品角标。${this.batchSize > 1 ? `当前为${this.batchSize === 5 ? "五连" : "十连"}，会一次拆开 ${this.batchSize} 个红包。` : ""}</div>
          </div>
          <button id="lot-redpack-refill" class="pill-btn" type="button">换一批新红包</button>
        </div>
        <div class="lot-redpack-grid" id="lot-redpack-grid">${envs}</div>
      `;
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
        window.AudioEngine.playCardFlip();
        const btn = this.container.querySelector(`[data-lot-env="${idx}"]`);
        if (btn && window.FX) {
          const rect = btn.getBoundingClientRect();
          window.FX.burst(rect.left + rect.width / 2, rect.top + rect.height / 2, meta(res.results[i].prize.rarity).particles, 26);
        }
        await this._wait(res.drawn > 1 ? 170 : 260);
        if (!this.container) return;
      }
      await this._wait(260);
      if (this.container) this._afterResult(res);
    },

    /* -------------------- 3. 金箔刮刮乐 -------------------- */
    _mountScratch(body) {
      this.scratchCommitted = false;
      this.scratchActive = new Map();
      this.scratchLastCheck = 0;
      body.innerHTML = `
        <div class="lot-mode-head">
          <div>
            <h3>金箔刮刮乐</h3>
            <div class="hint-text">用手指或鼠标刮开香槟金涂层，刮开面积达到 45% 会自动揭晓${this.batchSize > 1 ? `本批 ${this.batchSize} 份好运` : "大奖"}。</div>
          </div>
          <button id="lot-scratch-reset" class="pill-btn" type="button">重新铺金箔</button>
        </div>
        <div class="lot-scratch-wrap">
          <div class="lot-scratch-shell" id="lot-scratch-shell">
            <div class="lot-scratch-under">
              <span class="rarity-badge rar-ssr">2027 好运</span>
              <b>涂层刮开后，好运就会亮相</b>
              <small>刮开 45% 自动揭晓</small>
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
      grad.addColorStop(0, "#f7df9e");
      grad.addColorStop(0.32, "#d9a63c");
      grad.addColorStop(0.55, "#fff1c7");
      grad.addColorStop(0.78, "#c18b25");
      grad.addColorStop(1, "#f2d58c");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, logicalW, logicalH);
      for (let i = 0; i < 28; i += 1) {
        ctx.fillStyle = i % 2 ? "rgba(255,248,235,0.28)" : "rgba(126,23,23,0.12)";
        ctx.beginPath();
        const x = (i * 197) % logicalW;
        const y = (i * 73) % logicalH;
        ctx.arc(x, y, 2 + (i % 4), 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = "rgba(126,23,23,0.74)";
      ctx.font = "900 52px 'Microsoft YaHei UI', 'PingFang SC', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("2027 刮开好运", logicalW / 2, logicalH / 2 - 6);
      ctx.font = "800 22px 'Microsoft YaHei UI', 'PingFang SC', sans-serif";
      ctx.fillStyle = "rgba(126,23,23,0.5)";
      ctx.fillText("刮开 45% 自动揭晓 · 看看今天的手气", logicalW / 2, logicalH / 2 + 48);
      ctx.strokeStyle = "#fae09b";
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, logicalW - 8, logicalH - 8);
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
      if (now - this.scratchLastCheck > 120) {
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
        if (hint) hint.textContent = `已刮开约 ${Math.round(ratio * 100)}%，达到 45% 自动揭晓${this.batchSize > 1 ? `本批 ${this.batchSize} 份好运` : "大奖"}。`;
      }
      window.AudioEngine.playScratch(clamp(ratio / 0.45, 0, 1));
      if (ratio >= 0.45) this._scratchCommit();
    },

    async _scratchCommit() {
      if (this.scratchCommitted || this.busy) return;
      this.scratchCommitted = true;
      this.scratchActive.clear();
      window.AudioEngine.playScratch(1);
      this.scratchCanvas?.classList.add("is-cleared");
      const out = await this._drawBatch();
      if (!out || !this.container) return;
      await this._wait(260);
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
      if (window.FX) window.FX.burst(rect.left + rect.width / 2, rect.top + rect.height / 2, meta(first.prize.rarity).particles, 34);
      await this._wait(340);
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
            <h3>卷轴开箱</h3>
            <div class="hint-text">长卷轴会高速掠过一张张卡片，再沿着减速曲线慢慢停在属于你的那份好运上。</div>
          </div>
          <button id="lot-reel-btn" class="btn-gold" type="button">展开卷轴</button>
        </div>
        <div class="lot-reel-window paper-card" id="lot-reel-window">
          <div class="lot-reel-pointer" aria-hidden="true"></div>
          <div class="lot-reel-track" id="lot-reel-track">${preview}</div>
        </div>
        <div class="lot-reel-hint hint-text">${this.batchSize > 1 ? `当前为${this.batchSize === 5 ? "五连" : "十连"}抽：卷轴快速停驻后打开本批战利品网格。` : "单抽：停在中央指针下方的卡片就是本次奖品。"}</div>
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
      const track = this.container.querySelector("#lot-reel-track");
      const win = this.container.querySelector("#lot-reel-window");
      if (!track || !win) return;
      track.innerHTML = strip.map((p) => this._reelCardHtml(p)).join("");
      track.style.transform = "translate3d(0,0,0)";
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      if (!this.container) return;
      const firstCard = track.querySelector(".lot-reel-card");
      const cardW = firstCard ? firstCard.getBoundingClientRect().width : 190;
      const gap = 14;
      const step = cardW + gap;
      const winW = win.clientWidth;
      const targetOffset = targetIndex * step + cardW / 2 - winW / 2;
      const duration = res.requested > 1 ? 1800 : 3300;
      const start = performance.now();
      let lastIdx = -1;
      this._stopAnim();
      const tick = (now) => {
        if (!this.container) return;
        const t = clamp((now - start) / duration, 0, 1);
        const eased = csEase(t);
        const offset = targetOffset * eased;
        track.style.transform = `translate3d(${-offset}px,0,0)`;
        const idx = Math.round(offset / step);
        if (idx !== lastIdx && t < 0.985) {
          lastIdx = idx;
          window.AudioEngine.playReelTick(1 - t);
        }
        if (t < 1) {
          this.rafId = requestAnimationFrame(tick);
        } else {
          this.rafId = null;
          track.style.transform = `translate3d(${-targetOffset}px,0,0)`;
          const targetCard = track.children[targetIndex];
          if (targetCard) targetCard.classList.add("is-hit");
          this._later(() => this._afterResult(res), 520);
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
      body.innerHTML = `
        <div class="lot-mode-head">
          <div>
            <h3>撕开祈愿袋</h3>
            <div class="hint-text" id="bag-hint">按住金色拉手，一路向右滑到底，把祈愿袋温柔地打开。</div>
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
            <div class="bag-tear-zone" id="bag-zone">
              <div class="bag-tear-line"><div class="bag-tear-progress" id="bag-prog"></div></div>
              <div class="bag-tear-handle" id="bag-handle">➜</div>
            </div>
          </div>
          <div class="bag-side paper-card">
            <h3>撕开祈愿袋</h3>
            <p>前 15% 时后台已经锁定了真实结果；到 30% 会从裂缝里透出对应稀有度的光；到 90% 礼花绽放，揭晓${this.batchSize > 1 ? "本批好运" : "属于你的奖品"}。</p>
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
      const leak = this.container?.querySelector("#bag-leak");
      const result = this.bagResult;
      if (!leak || !result) return;
      const rarity = result.results[0].prize.rarity;
      leak.style.setProperty("--leak-color", meta(rarity).color);
      leak.style.opacity = rarity === "UR" || rarity === "SSR" ? "0.95" : "0.78";
    },

    async _bagFinishWhenReady() {
      if (this.bagDone || !this.bagPromise) return;
      const res = await this.bagPromise;
      if (!res || !this.container || this.bagDone) return;
      this.bagDone = true;
      this.bagResult = res;
      const rarity = res.results[0].prize.rarity;
      window.AudioEngine.playBagRip();
      window.AudioEngine.playRarityReveal(rarity);
      if (window.FX) {
        const rect = this.container.querySelector("#bag-shell")?.getBoundingClientRect();
        if (rect) window.FX.burst(rect.left + rect.width / 2, rect.top + 90, meta(rarity).particles, 58);
        window.FX.confetti(meta(rarity).particles, 42);
      }
      this.app.triggerShake("light");
      this.container.querySelector("#bag-shell")?.classList.add("is-open");
      await this._wait(560);
      if (this.container) this._afterResult(res);
    },

    /* -------------------- 7. 星轨流星 -------------------- */
    _mountMeteor(body) {
      if (window.FX) window.FX.setStarfield(true);
      body.innerHTML = `
        <div class="lot-meteor-stage paper-card" id="lot-meteor-stage">
          <div class="lot-meteor-intro">
            <div class="seal-badge">星轨好运</div>
            <h3>向 2027 的星空许个愿</h3>
            <p>点击下方按钮或轻触星空，召唤一颗带着好运的流星。它会沿着暖金、朱红与虹光变化轨迹飞来，撞击时响起庆祝和弦。</p>
            <button id="lot-meteor-btn" class="btn-gold" type="button">召唤星轨流星</button>
            ${this.batchSize > 1 ? `<div class="hint-text">当前为${this.batchSize === 5 ? "五连" : "十连"}抽：流星撞击后打开本批战利品网格。</div>` : ""}
          </div>
          <div class="lot-meteor-comet" id="lot-meteor-comet"></div>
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
      const stage = this.container.querySelector("#lot-meteor-stage");
      const comet = this.container.querySelector("#lot-meteor-comet");
      const flash = this.container.querySelector("#lot-meteor-flash");
      if (!stage || !comet) {
        this._afterResult(res);
        return;
      }
      const rect = stage.getBoundingClientRect();
      const startX = rect.width * 1.02;
      const startY = -rect.height * 0.15;
      const endX = rect.width * 0.5;
      const endY = rect.height * 0.46;
      comet.className = "lot-meteor-comet is-flying stage-1";
      comet.style.transform = `translate3d(${startX}px, ${startY}px, 0) rotate(-24deg)`;
      if (flash) flash.classList.remove("is-flash");
      window.AudioEngine.playMeteorLaunch();
      const duration = res.requested > 1 ? 1300 : 1900;
      const start = performance.now();
      let stageNow = 1;
      let lastDot = 0;
      this._stopAnim();
      const tick = (now) => {
        if (!this.container || !this.meteorComet) return;
        const t = clamp((now - start) / duration, 0, 1);
        const eased = 1 - Math.pow(1 - t, 2.2);
        const x = startX + (endX - startX) * eased;
        const y = startY + (endY - startY) * eased;
        comet.style.transform = `translate3d(${x}px, ${y}px, 0) rotate(-24deg)`;
        const nextStage = t < 0.28 ? 1 : t < 0.55 ? 2 : t < 0.82 ? 3 : 4;
        if (nextStage !== stageNow) {
          stageNow = nextStage;
          comet.className = `lot-meteor-comet is-flying stage-${stageNow}`;
          window.AudioEngine.playMeteorShift(Math.min(3, stageNow));
        }
        if (window.FX && now - lastDot > 45) {
          lastDot = now;
          const color = stageNow === 1 ? "#fae09b" : stageNow === 2 ? "#ffb38a" : stageNow === 3 ? "#d9a63c" : "#d92d20";
          window.FX.spawnMeteorDot(rect.left + x, rect.top + y, color, 5 + t * 4);
        }
        if (t < 1) {
          this.rafId = requestAnimationFrame(tick);
        } else {
          this.rafId = null;
          const rarity = res.results[0].prize.rarity;
          const m = meta(rarity);
          comet.className = "lot-meteor-comet stage-4 is-impact";
          if (flash) flash.classList.add("is-flash");
          window.AudioEngine.playMeteorImpact(rarity);
          if (window.FX) {
            window.FX.burst(rect.left + endX, rect.top + endY, m.particles, 46);
            window.FX.confetti(m.particles, rarity === "UR" ? 64 : 42);
          }
          this._later(() => this._afterResult(res), 360);
        }
      };
      this.rafId = requestAnimationFrame(tick);
    },
  };

  window.LotteryModule = LotteryModule;
})();
