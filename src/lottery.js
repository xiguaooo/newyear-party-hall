/* ============================================================
 * lottery.js — 3 合 1 游戏化高仪式感抽奖系统
 * 模式 A：CS 风格横向开箱卷轴（精确 cubic-bezier(0.08,0.82,0.17,1) + 擦肩而过戏剧效果）
 * 模式 B：触控“撕开盲袋”祈愿（30% 进度透出真实稀有度色光，90% 炸开翻转出卡）
 * 模式 C：星轨流星单抽（飞行中途变色 + 撞击升调大三和弦琶音 + 烫金展示卡）
 * ============================================================ */
(function () {
  "use strict";

  const RARITY_META = {
    R: {
      label: "参与奖 / 三等奖",
      color: "#4aa3ff",
      glow: "rgba(74, 163, 255, 0.85)",
      particles: ["#4aa3ff", "#9bd0ff", "#ffffff"],
      bgGrad: "linear-gradient(135deg, rgba(74,163,255,0.32), rgba(14,22,42,0.95))",
    },
    SR: {
      label: "二等奖 · 史诗",
      color: "#b46bff",
      glow: "rgba(180, 107, 255, 0.88)",
      particles: ["#b46bff", "#e0c3ff", "#ffffff"],
      bgGrad: "linear-gradient(135deg, rgba(180,107,255,0.34), rgba(22,12,38,0.95))",
    },
    SSR: {
      label: "一等奖 · 传说",
      color: "#ffcc33",
      glow: "rgba(255, 204, 51, 0.92)",
      particles: ["#ffcc33", "#fff1a8", "#ff9f43", "#ffffff"],
      bgGrad: "linear-gradient(135deg, rgba(255,204,51,0.34), rgba(36,24,6,0.95))",
    },
    UR: {
      label: "特等奖 · 暗金虹光",
      color: "#ffd700",
      glow: "rgba(255, 118, 92, 0.95)",
      particles: ["#ff5e62", "#ffd700", "#ff9966", "#fff7cc", "#ffffff"],
      bgGrad: "linear-gradient(135deg, rgba(255,94,98,0.42), rgba(255,215,0,0.32), rgba(255,153,102,0.38))",
    },
  };

  function getMeta(rarity) {
    return RARITY_META[rarity] || RARITY_META.R;
  }

  // 精确求值 CSS cubic-bezier(x1, y1, x2, y2) 在 t ∈ [0,1] 上的缓动值 y
  function createCubicBezier(x1, y1, x2, y2) {
    const sampleX = (u) => 3 * (1 - u) * (1 - u) * u * x1 + 3 * (1 - u) * u * u * x2 + u * u * u;
    const sampleY = (u) => 3 * (1 - u) * (1 - u) * u * y1 + 3 * (1 - u) * u * u * y2 + u * u * u;
    const derivX = (u) => 3 * (1 - u) * (1 - u) * x1 + 6 * (1 - u) * u * (x2 - x1) + 3 * u * u * (1 - x2);
    return (t) => {
      if (t <= 0) return 0;
      if (t >= 1) return 1;
      let u = t;
      for (let i = 0; i < 6; i++) {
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
    tab: "reel", // "reel" | "bag" | "meteor"
    busy: false,
    rafId: null,
    timers: [],

    mount(container, app) {
      this.container = container;
      this.app = app;
      this.tab = "reel";
      this.busy = false;
      this.renderShell();
      this.mountActiveTab();
    },

    unmount() {
      this._stopAnim();
      this.busy = false;
      if (window.FX) {
        window.FX.setStarfield(false);
        window.FX.clear();
      }
      this.container = null;
    },

    _stopAnim() {
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      this.timers.forEach((id) => clearTimeout(id));
      this.timers = [];
    },

    _later(fn, ms) {
      const id = setTimeout(() => {
        this.timers = this.timers.filter((t) => t !== id);
        if (this.container) fn();
      }, ms);
      this.timers.push(id);
      return id;
    },

    renderShell() {
      this.container.innerHTML = `
        <div class="module-topbar">
          <div class="module-title">✨ 荣耀开奖 · 三合一祈愿台</div>
          <div class="topbar-group">
            <button class="pill-btn ${this.tab === "reel" ? "active-tab" : ""}" data-lot-tab="reel" type="button">CS 卷轴开箱</button>
            <button class="pill-btn ${this.tab === "bag" ? "active-tab" : ""}" data-lot-tab="bag" type="button">撕开盲袋</button>
            <button class="pill-btn ${this.tab === "meteor" ? "active-tab" : ""}" data-lot-tab="meteor" type="button">星轨流星</button>
            <button class="pill-btn" id="lot-btn-pool" type="button">奖池 (<span id="lot-stock-num">${this.app.getTotalStock()}</span>)</button>
            <button class="pill-btn" id="lot-btn-hist" type="button">榜单</button>
          </div>
        </div>
        <div class="lot-body" id="lot-body"></div>

        <!-- 统一大奖揭晓展示卡 -->
        <div id="lot-reveal-modal" class="overlay-modal hidden" role="dialog" aria-modal="true">
          <div class="reveal-card" id="lot-reveal-card">
            <span class="rarity-badge" id="lot-rev-badge">UR</span>
            <div class="reveal-tier-big" id="lot-rev-tier">UR · 特等奖</div>
            <div class="reveal-prize-name" id="lot-rev-name"></div>
            <div style="font-size:1.05rem;color:var(--text-muted);" id="lot-rev-meta"></div>
            <div class="modal-actions" style="margin-top:10px;">
              <button id="lot-rev-again" class="btn-gold" type="button" style="padding:14px 34px;font-size:1.2rem;">再抽一次</button>
              <button id="lot-rev-lobby" class="btn-outline" type="button">返回大厅</button>
            </div>
          </div>
        </div>

        <!-- 奖池 / 中奖历史弹窗 -->
        <div id="lot-info-modal" class="overlay-modal hidden" role="dialog" aria-modal="true">
          <div class="modal-card wide">
            <div style="display:flex;align-items:center;justify-content:space-between;">
              <h2 class="modal-title" id="lot-info-title" style="font-size:1.85rem;">奖池库存</h2>
              <button id="lot-info-close" class="pill-btn" type="button">关闭</button>
            </div>
            <div class="modal-scroll" id="lot-info-content"></div>
          </div>
        </div>
      `;

      this.container.querySelectorAll("[data-lot-tab]").forEach((btn) => {
        this.app.bindTap(btn, () => {
          if (this.busy) {
            this.app.toast("开奖进行中，请等待本轮揭晓完毕", false);
            return;
          }
          this.tab = btn.dataset.lotTab;
          this.container.querySelectorAll("[data-lot-tab]").forEach((b) => b.classList.toggle("active-tab", b === btn));
          window.AudioEngine.playTap();
          this.mountActiveTab();
        });
      });

      this.app.bindTap(this.container.querySelector("#lot-btn-pool"), () => this.openPoolModal());
      this.app.bindTap(this.container.querySelector("#lot-btn-hist"), () => this.openHistoryModal());
      this.app.bindTap(this.container.querySelector("#lot-info-close"), () => {
        this.container.querySelector("#lot-info-modal").classList.add("hidden");
      });
      this.app.bindTap(this.container.querySelector("#lot-rev-lobby"), () => {
        this.container.querySelector("#lot-reveal-modal").classList.add("hidden");
        this.app.navigate("lobby");
      });
      this.app.bindTap(this.container.querySelector("#lot-rev-again"), () => {
        window.AudioEngine.playTap();
        this.container.querySelector("#lot-reveal-modal").classList.add("hidden");
        this.mountActiveTab();
      });
    },

    updateStockPill() {
      const el = this.container?.querySelector("#lot-stock-num");
      if (el) el.textContent = String(this.app.getTotalStock());
    },

    mountActiveTab() {
      this._stopAnim();
      if (window.FX) window.FX.setStarfield(this.tab === "meteor");
      const body = this.container.querySelector("#lot-body");
      this.updateStockPill();
      if (this.tab === "reel") this.mountReel(body);
      else if (this.tab === "bag") this.mountBag(body);
      else this.mountMeteor(body);
    },

    showReveal(res, modeLabel) {
      this.busy = false;
      this.updateStockPill();
      const prize = res.prize;
      const meta = getMeta(prize.rarity);
      const modal = this.container.querySelector("#lot-reveal-modal");
      const card = this.container.querySelector("#lot-reveal-card");
      const badge = this.container.querySelector("#lot-rev-badge");
      const tier = this.container.querySelector("#lot-rev-tier");
      const name = this.container.querySelector("#lot-rev-name");
      const metaEl = this.container.querySelector("#lot-rev-meta");

      card.classList.toggle("reveal-ur-frame", prize.rarity === "UR");
      card.style.borderColor = meta.color;
      card.style.background = meta.bgGrad;
      badge.className = `rarity-badge badge-${prize.rarity}`;
      badge.textContent = `${prize.rarity} · ${meta.label}`;
      tier.style.color = meta.color;
      tier.textContent = prize.rarity === "UR" ? "★ UR 暗金虹光 ★" : `${prize.rarity} 恭喜中奖！`;
      name.textContent = prize.name;
      metaEl.textContent = `抽取方式：${modeLabel} · 该奖品剩余库存：${prize.stock} 份 · 记录已自动落盘保存`;

      // 重触发翻转动画
      card.style.animation = "none";
      void card.offsetWidth;
      card.style.animation = "";
      modal.classList.remove("hidden");
    },

    openPoolModal() {
      window.AudioEngine.playTap();
      this.container.querySelector("#lot-info-title").textContent = "当前奖池实时库存";
      const prizes = this.app.getPrizes();
      const rows = prizes
        .map(
          (p) => `
          <tr>
            <td><span class="rarity-badge badge-${this.app.escapeHtml(p.rarity)}">${this.app.escapeHtml(p.rarity)}</span></td>
            <td style="font-weight:800;color:#fff;">${this.app.escapeHtml(p.name)}</td>
            <td class="tabular" style="color:${p.stock > 0 ? "var(--success)" : "var(--danger)"};font-weight:800;">${p.stock > 0 ? `余 ${p.stock} 份` : "已抽空"}</td>
            <td class="tabular" style="color:var(--text-muted);">权重 ${p.weight}</td>
          </tr>
        `
        )
        .join("");
      this.container.querySelector("#lot-info-content").innerHTML = `
        <table class="data-table">
          <thead><tr><th>稀有度</th><th>奖品名称</th><th>剩余库存</th><th>抽取权重</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      `;
      this.container.querySelector("#lot-info-modal").classList.remove("hidden");
    },

    openHistoryModal() {
      window.AudioEngine.playTap();
      this.container.querySelector("#lot-info-title").textContent = "本场晚会中奖榜单";
      const hist = this.app.getHistory().slice().reverse();
      if (hist.length === 0) {
        this.container.querySelector("#lot-info-content").innerHTML =
          `<div style="padding:40px;text-align:center;color:var(--text-muted);font-size:1.15rem;">还没有产生中奖记录，快去抽第一发！</div>`;
      } else {
        const rows = hist
          .map(
            (h) => `
            <tr>
              <td class="tabular" style="color:var(--text-muted);">${this.app.escapeHtml(h.timestamp)}</td>
              <td><span class="rarity-badge badge-${this.app.escapeHtml(h.rarity)}">${this.app.escapeHtml(h.rarity)}</span></td>
              <td style="font-weight:800;color:#fff;">${this.app.escapeHtml(h.prize_name)}</td>
              <td style="color:var(--gold-hi);">${this.app.escapeHtml(h.mode)}</td>
            </tr>
          `
          )
          .join("");
        this.container.querySelector("#lot-info-content").innerHTML = `
          <table class="data-table">
            <thead><tr><th>时间</th><th>稀有度</th><th>奖品名称</th><th>抽中模式</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        `;
      }
      this.container.querySelector("#lot-info-modal").classList.remove("hidden");
    },

    /* ==========================================================
     * 模式 A：CS 风格横向开箱卷轴
     * ========================================================== */
    mountReel(body) {
      const CARD_W = 210;
      const GAP = 14;
      const STEP = CARD_W + GAP;
      const TOTAL = 56;
      const WIN_IDX = 46;

      body.innerHTML = `
        <div class="cs-stage">
          <div style="text-align:center;">
            <div style="font-size:1.55rem;font-weight:900;color:var(--gold-hi);letter-spacing:0.1em;">CS 风格荣耀开箱卷轴</div>
            <div style="margin-top:6px;font-size:1rem;color:var(--text-muted);">指针滑过红线响起清脆“哒哒”声 · 最后 2.5 秒极限减速悬念停驻！</div>
          </div>
          <div class="cs-viewport" id="cs-viewport">
            <div class="cs-fade-l"></div>
            <div class="cs-fade-r"></div>
            <div class="cs-needle"></div>
            <div class="cs-track" id="cs-track"></div>
          </div>
          <button id="cs-spin-btn" class="btn-gold" type="button" style="padding:18px 54px;font-size:1.45rem;border-radius:999px;">
            🚀 开启卷轴 · 抽大奖
          </button>
        </div>
      `;

      const track = body.querySelector("#cs-track");
      const viewport = body.querySelector("#cs-viewport");
      const spinBtn = body.querySelector("#cs-spin-btn");

      const makeCardHtml = (p, idx) => `
        <div class="cs-card rarity-${this.app.escapeHtml(p.rarity)}" data-idx="${idx}">
          <span class="rarity-badge badge-${this.app.escapeHtml(p.rarity)}">${this.app.escapeHtml(p.rarity)}</span>
          <div class="cs-card-tier rarity-${this.app.escapeHtml(p.rarity)}">${this.app.escapeHtml(p.rarity === "UR" ? "★ UR ★" : p.rarity)}</div>
          <div class="cs-card-name">${this.app.escapeHtml(p.name)}</div>
        </div>
      `;

      const samplePrize = () => {
        const list = this.app.getPrizes();
        if (!list.length) return { name: "神秘奖品", rarity: "R" };
        // 让卷轴里适度出现高稀有度诱惑卡，视觉更刺激
        const totalW = list.reduce((s, x) => s + Math.max(8, x.weight), 0);
        let r = Math.random() * totalW;
        for (const p of list) {
          const w = Math.max(8, p.weight);
          if (r < w) return p;
          r -= w;
        }
        return list[0];
      };

      const renderDummyStrip = () => {
        const cards = [];
        for (let i = 0; i < 16; i++) cards.push(makeCardHtml(samplePrize(), i));
        track.innerHTML = cards.join("");
        track.style.transform = "translate3d(0, 0, 0)";
      };
      renderDummyStrip();

      this.app.bindTap(spinBtn, async () => {
        if (this.busy) return;
        this.busy = true;
        spinBtn.disabled = true;
        spinBtn.style.opacity = "0.55";
        spinBtn.textContent = "卷轴高速飞掠中…";

        let res;
        try {
          res = await this.app.drawPrize("CS卷轴");
        } catch (err) {
          this.busy = false;
          spinBtn.disabled = false;
          spinBtn.style.opacity = "1";
          spinBtn.textContent = "🚀 开启卷轴 · 抽大奖";
          this.app.toast(String(err.message || err), true);
          return;
        }

        const highPool = this.app.getPrizes().filter((p) => p.rarity === "UR" || p.rarity === "SSR");
        const teaseCard = highPool.length
          ? highPool[Math.floor(Math.random() * highPool.length)]
          : { name: "特等奖·擦肩而过", rarity: "UR" };

        const strip = [];
        for (let i = 0; i < TOTAL; i++) {
          if (i === WIN_IDX) {
            strip.push(res.prize);
          } else if (i === WIN_IDX + 1 || i === WIN_IDX - 1) {
            // 故意在获奖卡紧邻位置放一张金卡/红卡，制造险险停住或擦肩而过的戏剧效果
            if (Math.random() < 0.72) strip.push(teaseCard);
            else strip.push(samplePrize());
          } else {
            strip.push(samplePrize());
          }
        }
        track.innerHTML = strip.map((p, i) => makeCardHtml(p, i)).join("");

        const vpHalf = viewport.clientWidth / 2;
        const winCenter = WIN_IDX * STEP + CARD_W / 2;
        // 故意停在中奖卡片偏左/偏右 32%~43% 边缘位置，强化悬念感！
        const edgeSign = Math.random() < 0.5 ? -1 : 1;
        const dramaOffset = edgeSign * CARD_W * (0.32 + Math.random() * 0.11);
        const targetX = winCenter + dramaOffset - vpHalf;

        const duration = 6200;
        const startTime = performance.now();
        let lastIdx = -1;
        let lastProgress = 0;

        const tick = (now) => {
          if (!this.container || this.tab !== "reel") return;
          const rawT = Math.min(1, (now - startTime) / duration);
          const eased = csEase(rawT);
          const curX = targetX * eased;
          track.style.transform = `translate3d(${-curX.toFixed(2)}px, 0, 0)`;

          const centerCoord = curX + vpHalf;
          const curIdx = Math.floor(centerCoord / STEP);
          if (curIdx !== lastIdx && curIdx >= 0 && curIdx < TOTAL) {
            lastIdx = curIdx;
            const speedApprox = Math.max(0, Math.min(1, (eased - lastProgress) * 90));
            window.AudioEngine.playReelTick(speedApprox);
          }
          lastProgress = eased;

          if (rawT < 1) {
            this.rafId = requestAnimationFrame(tick);
            return;
          }

          this.rafId = null;
          const winEl = track.querySelector(`.cs-card[data-idx="${WIN_IDX}"]`);
          if (winEl) winEl.classList.add("winner-glow");
          const meta = getMeta(res.prize.rarity);
          window.AudioEngine.playRarityReveal(res.prize.rarity);
          this.app.triggerShake(res.prize.rarity === "UR" || res.prize.rarity === "SSR" ? "heavy" : "light");
          if (window.FX) {
            window.FX.confetti(meta.particles, res.prize.rarity === "UR" ? 72 : 46);
          }
          this._later(() => {
            spinBtn.disabled = false;
            spinBtn.style.opacity = "1";
            spinBtn.textContent = "🚀 开启卷轴 · 抽大奖";
            this.showReveal(res, "CS 卷轴开箱");
          }, 820);
        };
        this.rafId = requestAnimationFrame(tick);
      });
    },

    /* ==========================================================
     * 模式 B：触控“撕开盲袋”祈愿（30% 漏色光，90% 炸裂出卡）
     * ========================================================== */
    mountBag(body) {
      let activePtr = null;
      let startX = 0;
      let maxProg = 0;
      let drawPromise = null;
      let drawnRes = null;
      let ripped = false;
      let lastSoundStep = 0;
      let leakBurstDone = false;

      body.innerHTML = `
        <div class="bag-stage">
          <div class="bag-hint" id="bag-hint">👆 按住金色拉手，一路向右滑到底撕开盲袋！</div>
          <div class="bag-shell" id="bag-shell">
            <div class="bag-light-leak" id="bag-leak"></div>

            <!-- 袋口封条（撕开后飞离） -->
            <div class="bag-top-cap" id="bag-cap">
              <svg viewBox="0 0 320 92" width="320" height="92" aria-hidden="true">
                <defs>
                  <linearGradient id="foilTop" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stop-color="#4e5668" />
                    <stop offset="45%" stop-color="#222633" />
                    <stop offset="75%" stop-color="#6e5a28" />
                    <stop offset="100%" stop-color="#1b1f29" />
                  </linearGradient>
                </defs>
                <path d="M12 0 H308 L318 88 H2 Z" fill="url(#foilTop)" stroke="#d9b24c" stroke-width="3" />
                <text x="160" y="42" text-anchor="middle" fill="#f5d78e" font-size="22" font-weight="900" letter-spacing="6">元旦限定祈愿袋</text>
                <text x="160" y="66" text-anchor="middle" fill="#c9d1e4" font-size="12" letter-spacing="4">TEAR ALONG THE GOLDEN LINE</text>
              </svg>
            </div>

            <!-- 可拖动的发光撕拉虚线区 -->
            <div class="bag-tear-zone" id="bag-tear-zone">
              <div class="bag-tear-line">
                <div class="bag-tear-progress" id="bag-tear-prog"></div>
              </div>
              <div class="bag-tear-handle" id="bag-handle">➔</div>
            </div>

            <!-- 袋身 -->
            <div class="bag-body">
              <svg viewBox="0 0 320 340" width="320" height="340" aria-hidden="true">
                <defs>
                  <linearGradient id="foilBody" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stop-color="#2d3240" />
                    <stop offset="32%" stop-color="#161923" />
                    <stop offset="68%" stop-color="#2d2616" />
                    <stop offset="100%" stop-color="#0f1117" />
                  </linearGradient>
                </defs>
                <path d="M2 0 H318 L308 332 Q160 344 12 332 Z" fill="url(#foilBody)" stroke="#d9b24c" stroke-width="3" />
                <rect x="24" y="28" width="272" height="278" rx="18" fill="none" stroke="rgba(245,215,142,0.34)" stroke-width="1.8" />
                <circle cx="160" cy="156" r="68" fill="rgba(245,215,142,0.08)" stroke="#f5d78e" stroke-width="2.5" />
                <path d="M160 98 L174 142 L218 156 L174 170 L160 214 L146 170 L102 156 L146 142 Z" fill="#f5d78e" />
                <text x="160" y="262" text-anchor="middle" fill="#f5d78e" font-size="26" font-weight="900" letter-spacing="8">福气满满</text>
                <text x="160" y="290" text-anchor="middle" fill="#a6adbf" font-size="13" letter-spacing="3">撕开 30% 提前窥见光芒</text>
              </svg>
            </div>
          </div>
          <div style="font-size:1.1rem;color:var(--text-muted);" id="bag-prog-text">撕开进度：0%</div>
        </div>
      `;

      const zone = body.querySelector("#bag-tear-zone");
      const handle = body.querySelector("#bag-handle");
      const progBar = body.querySelector("#bag-tear-prog");
      const leak = body.querySelector("#bag-leak");
      const cap = body.querySelector("#bag-cap");
      const shell = body.querySelector("#bag-shell");
      const progText = body.querySelector("#bag-prog-text");
      const hint = body.querySelector("#bag-hint");

      const ensureDrawCommitted = () => {
        if (drawPromise) return drawPromise;
        this.busy = true;
        drawPromise = this.app
          .drawPrize("撕开盲袋")
          .then((res) => {
            drawnRes = res;
            if (!ripped && maxProg >= 0.3) {
              applyProgress(maxProg);
            }
            return res;
          })
          .catch((err) => {
            this.busy = false;
            drawPromise = null;
            this.app.toast(String(err.message || err), true);
            return null;
          });
        return drawPromise;
      };

      const applyProgress = (p) => {
        const pct = Math.round(p * 100);
        const zoneW = zone.clientWidth || 360;
        const clampedX = Math.max(0, Math.min(zoneW - 38, p * (zoneW - 38)));
        handle.style.transform = `translate3d(${clampedX.toFixed(1)}px, 0, 0)`;
        progBar.style.transform = `scaleX(${p.toFixed(3)})`;
        cap.style.transform = `rotate(${(-p * 7.5).toFixed(2)}deg) translate3d(0, ${(-p * 12).toFixed(1)}px, 0)`;
        progText.textContent = `撕开进度：${pct}%`;

        if (pct - lastSoundStep >= 6) {
          lastSoundStep = pct;
          window.AudioEngine.playTearStep(p);
        }

        // 撕到 15% 就悄悄在后台锁死真实开奖结果（防止偷看重撕）
        if (p >= 0.15) {
          ensureDrawCommitted();
        }

        // 超过 30%：从裂缝里提前透出真实奖品对应的稀有度色光！
        if (p >= 0.3 && drawnRes) {
          const meta = getMeta(drawnRes.prize.rarity);
          leak.style.background =
            drawnRes.prize.rarity === "UR"
              ? "linear-gradient(90deg, #ff5e62, #ffd700, #ff9966)"
              : `radial-gradient(ellipse at center, #ffffff 0%, ${meta.color} 55%, transparent 100%)`;
          const intensity = Math.min(1, (p - 0.28) / 0.55);
          leak.style.opacity = String(0.35 + intensity * 0.65);
          leak.style.transform = `scaleX(${(0.2 + p * 0.85).toFixed(3)}) scaleY(${(0.6 + intensity * 1.4).toFixed(3)})`;
          hint.textContent =
            drawnRes.prize.rarity === "UR"
              ? "🔥 卧槽！裂缝里爆出暗金虹光了！快撕开！"
              : drawnRes.prize.rarity === "SSR"
                ? "✨ 天哪！闪出耀眼金光了！继续撕！"
                : drawnRes.prize.rarity === "SR"
                  ? "💜 透出紫色史诗光芒！快撕开！"
                  : "💙 蓝光显现，继续撕到底揭晓！";
          if (!leakBurstDone && window.FX) {
            leakBurstDone = true;
            const r = shell.getBoundingClientRect();
            window.FX.burst(r.left + r.width * 0.5, r.top + 92, meta.particles, 24);
          }
        }
      };

      const finishRip = async () => {
        if (ripped) return;
        ripped = true;
        activePtr = null;
        const res = await ensureDrawCommitted();
        if (!res) {
          ripped = false;
          this.mountBag(body);
          return;
        }
        const meta = getMeta(res.prize.rarity);
        shell.classList.add("ripped");
        zone.style.opacity = "0";
        progText.textContent = "撕开成功！";
        window.AudioEngine.playBagRip();
        window.AudioEngine.playRarityReveal(res.prize.rarity);
        this.app.triggerShake(res.prize.rarity === "UR" || res.prize.rarity === "SSR" ? "heavy" : "light");
        if (window.FX) {
          const r = shell.getBoundingClientRect();
          window.FX.burst(r.left + r.width * 0.5, r.top + 110, meta.particles, 56);
          if (res.prize.rarity === "UR" || res.prize.rarity === "SSR") {
            window.FX.confetti(meta.particles, 44);
          }
        }
        this._later(() => this.showReveal(res, "撕开盲袋"), 520);
      };

      zone.addEventListener("pointerdown", (e) => {
        if (ripped || activePtr !== null) return;
        e.preventDefault();
        window.AudioEngine.unlock();
        activePtr = e.pointerId;
        startX = e.clientX;
        if (zone.setPointerCapture) {
          try { zone.setPointerCapture(e.pointerId); } catch (_err) {}
        }
      });

      zone.addEventListener("pointermove", (e) => {
        if (ripped || e.pointerId !== activePtr) return;
        e.preventDefault();
        const zoneW = Math.max(220, zone.clientWidth - 40);
        const p = Math.max(maxProg, Math.min(1, (e.clientX - startX) / (zoneW * 0.85)));
        if (p > maxProg) {
          maxProg = p;
          applyProgress(p);
          if (p >= 0.9) finishRip();
        }
      });

      const endDrag = (e) => {
        if (e.pointerId === activePtr) activePtr = null;
      };
      zone.addEventListener("pointerup", endDrag);
      zone.addEventListener("pointercancel", endDrag);
    },

    /* ==========================================================
     * 模式 C：星轨流星单抽（飞行中途变色 + 升调大三和弦琶音）
     * ========================================================== */
    mountMeteor(body) {
      body.innerHTML = `
        <div class="meteor-stage" id="meteor-stage">
          <svg class="astrolabe" viewBox="0 0 320 320" fill="none" aria-hidden="true">
            <circle cx="160" cy="160" r="142" stroke="#d9b24c" stroke-width="2" stroke-opacity="0.55" stroke-dasharray="10 8" />
            <circle cx="160" cy="160" r="112" stroke="#4aa3ff" stroke-width="1.5" stroke-opacity="0.55" />
            <circle cx="160" cy="160" r="78" stroke="#f5d78e" stroke-width="2" stroke-opacity="0.7" />
            <polygon points="160,26 196,124 294,160 196,196 160,294 124,196 26,160 124,124" stroke="#f5d78e" stroke-width="2" fill="rgba(245,215,142,0.06)" />
            <circle cx="160" cy="160" r="16" fill="#fff2c2" />
          </svg>
          <div class="meteor-cta" id="meteor-cta">✨ 点击或滑动屏幕 · 召唤星轨流星</div>
          <div style="margin-top:8px;color:var(--text-muted);font-size:1rem;">蓝光起飞 · 紫光跃迁 · 耀眼金 / 暗金虹光撞击揭晓！</div>
        </div>
        <div class="meteor-comet" id="meteor-comet"></div>
        <div class="meteor-flash" id="meteor-flash"></div>
      `;

      const stage = body.querySelector("#meteor-stage");
      const comet = body.querySelector("#meteor-comet");
      const flash = body.querySelector("#meteor-flash");
      const cta = body.querySelector("#meteor-cta");

      const launch = async () => {
        if (this.busy) return;
        this.busy = true;
        cta.textContent = "🌠 流星划破夜空祈愿中…";

        let res;
        try {
          res = await this.app.drawPrize("星轨流星");
        } catch (err) {
          this.busy = false;
          cta.textContent = "✨ 点击或滑动屏幕 · 召唤星轨流星";
          this.app.toast(String(err.message || err), true);
          return;
        }

        const rarity = res.prize.rarity;
        const meta = getMeta(rarity);
        const startX = window.innerWidth * 1.05;
        const startY = -window.innerHeight * 0.08;
        const endX = window.innerWidth * 0.5;
        const endY = window.innerHeight * 0.48;
        const duration = 2350;
        const t0 = performance.now();
        let shift1 = false;
        let shift2 = false;
        let shift3 = false;

        window.AudioEngine.playMeteorLaunch();
        comet.style.opacity = "1";

        const tick = (now) => {
          if (!this.container || this.tab !== "meteor") return;
          const p = Math.min(1, (now - t0) / duration);
          const eased = 1 - Math.pow(1 - p, 2.2);
          const cx = startX + (endX - startX) * eased;
          const cy = startY + (endY - startY) * eased + Math.sin(p * Math.PI) * -45;

          // 按真实稀有度控制飞行途中变色戏剧节奏：蓝 -> 紫 -> 金 -> 虹光
          let beamColor = "#4aa3ff";
          if (rarity === "SR" && p >= 0.42) {
            beamColor = "#b46bff";
            if (!shift1) { shift1 = true; window.AudioEngine.playMeteorShift(1); }
          } else if (rarity === "SSR") {
            if (p >= 0.62) {
              beamColor = "#ffcc33";
              if (!shift2) { shift2 = true; window.AudioEngine.playMeteorShift(2); }
            } else if (p >= 0.34) {
              beamColor = "#b46bff";
              if (!shift1) { shift1 = true; window.AudioEngine.playMeteorShift(1); }
            }
          } else if (rarity === "UR") {
            if (p >= 0.72) {
              beamColor = "#ff6b6b";
              if (!shift3) { shift3 = true; window.AudioEngine.playMeteorShift(3); }
            } else if (p >= 0.48) {
              beamColor = "#ffd700";
              if (!shift2) { shift2 = true; window.AudioEngine.playMeteorShift(2); }
            } else if (p >= 0.25) {
              beamColor = "#b46bff";
              if (!shift1) { shift1 = true; window.AudioEngine.playMeteorShift(1); }
            }
          }

          comet.style.transform = `translate3d(${cx.toFixed(1)}px, ${cy.toFixed(1)}px, 0) scale(${(1 + p * 0.85).toFixed(2)})`;
          comet.style.background = `radial-gradient(circle, #ffffff 18%, ${beamColor} 62%, transparent 100%)`;

          if (window.FX && Math.random() < 0.75) {
            window.FX.spawnMeteorDot(cx, cy, beamColor, 5 + p * 4);
          }

          if (p < 1) {
            this.rafId = requestAnimationFrame(tick);
            return;
          }

          this.rafId = null;
          comet.style.opacity = "0";
          flash.style.transition = "none";
          flash.style.opacity = "0.9";
          requestAnimationFrame(() => {
            flash.style.transition = "opacity 0.52s ease-out";
            flash.style.opacity = "0";
          });

          window.AudioEngine.playMeteorImpact(rarity);
          this.app.triggerShake("heavy");
          if (window.FX) {
            window.FX.burst(endX, endY, meta.particles, 44);
            window.FX.confetti(meta.particles, rarity === "UR" ? 64 : 42);
          }

          this._later(() => {
            cta.textContent = "✨ 点击或滑动屏幕 · 召唤星轨流星";
            this.showReveal(res, "星轨流星");
          }, 560);
        };
        this.rafId = requestAnimationFrame(tick);
      };

      this.app.bindTap(stage, launch);
    },
  };

  window.LotteryModule = LotteryModule;
})();
