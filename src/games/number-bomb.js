/* ============================================================
 * games/number-bomb.js — 数字炸弹（开场破冰暖场）
 * 1~100 动态压缩区间 + 引信进度条 + 自适应滴答音效 + 爆炸震动
 * ============================================================ */
(function () {
  "use strict";

  const module = {
    container: null,
    app: null,
    secret: 50,
    min: 1,
    max: 100,
    input: "",
    history: [],
    exploded: false,
    tickTimer: null,
    keyHandler: null,

    mount(container, app) {
      this.container = container;
      this.app = app;
      this.render();
      this.resetGame();
      this.keyHandler = (e) => this._onKeyDown(e);
      window.addEventListener("keydown", this.keyHandler);
    },

    unmount() {
      this._stopTicks();
      if (this.keyHandler) {
        window.removeEventListener("keydown", this.keyHandler);
        this.keyHandler = null;
      }
      if (this.app) this.app.setDangerEdge(0, false);
      this.container = null;
    },

    render() {
      this.container.innerHTML = `
        <div class="module-topbar">
          <div class="module-title">💣 数字炸弹 · 开场破冰</div>
          <div class="topbar-group">
            <button id="nb-btn-reset" class="pill-btn" type="button">重新埋雷</button>
            <button id="nb-btn-lottery" class="pill-btn active-tab" type="button">去抽奖</button>
          </div>
        </div>
        <div class="nb-wrap">
          <div class="nb-stage">
            <div class="nb-label">当前安全数字范围（不含边界）</div>
            <div class="nb-range tabular" id="nb-range">1<span class="sep">~</span>100</div>
            <div class="nb-fuse-track" aria-label="炸弹引信长度">
              <div class="nb-fuse-fill" id="nb-fuse-fill"></div>
            </div>
            <div class="nb-input-display tabular" id="nb-input">?</div>
            <div class="nb-history" id="nb-history"></div>
          </div>
          <div class="nb-pad-wrap" id="nb-pad">
            ${["1", "2", "3", "4", "5", "6", "7", "8", "9"]
              .map((n) => `<button class="nb-key tabular" data-key="${n}" type="button">${n}</button>`)
              .join("")}
            <button class="nb-key del" data-key="del" type="button">退格</button>
            <button class="nb-key tabular" data-key="0" type="button">0</button>
            <button class="nb-key ok" data-key="ok" type="button">确认引爆?</button>
          </div>
        </div>
        <div id="nb-modal" class="overlay-modal hidden" role="dialog" aria-modal="true">
          <div class="modal-card">
            <div style="font-size:4.2rem;line-height:1;">💥</div>
            <h2 class="modal-title" style="color:#ff6b78;">BOOM! 踩中炸弹！</h2>
            <p id="nb-boom-text" style="font-size:1.55rem;font-weight:800;color:#fff;"></p>
            <p style="font-size:1.1rem;color:var(--text-muted);">请这位同学接受真心话大冒险惩罚，或为全班送祝福！</p>
            <div class="modal-actions">
              <button id="nb-again" class="btn-outline" type="button">再来一局</button>
              <button id="nb-goto-lottery" class="btn-gold" type="button">去抽奖 ➔</button>
            </div>
          </div>
        </div>
      `;

      const pad = this.container.querySelector("#nb-pad");
      pad.querySelectorAll(".nb-key").forEach((btn) => {
        this.app.bindPress(btn, () => this.handleKey(btn.dataset.key));
      });
      this.app.bindTap(this.container.querySelector("#nb-btn-reset"), () => {
        window.AudioEngine.playTap();
        this.resetGame();
      });
      this.app.bindTap(this.container.querySelector("#nb-btn-lottery"), () => {
        window.AudioEngine.playTap();
        this.app.navigate("lottery");
      });
      this.app.bindTap(this.container.querySelector("#nb-again"), () => {
        window.AudioEngine.playTap();
        this.resetGame();
      });
      this.app.bindTap(this.container.querySelector("#nb-goto-lottery"), () => {
        window.AudioEngine.playTap();
        this.app.navigate("lottery");
      });
    },

    resetGame() {
      this._stopTicks();
      this.min = 1;
      this.max = 100;
      this.secret = 2 + Math.floor(Math.random() * 98); // 避开绝对边界，更有博弈空间
      this.input = "";
      this.history = [];
      this.exploded = false;
      this.container.querySelector("#nb-modal").classList.add("hidden");
      this.app.setDangerEdge(0, false);
      this._updateView();
      this._scheduleTick();
    },

    _onKeyDown(e) {
      if (this.exploded) return;
      if (e.key >= "0" && e.key <= "9") this.handleKey(e.key);
      else if (e.key === "Backspace") this.handleKey("del");
      else if (e.key === "Enter") this.handleKey("ok");
    },

    handleKey(k) {
      if (this.exploded) return;
      if (k === "del") {
        this.input = this.input.slice(0, -1);
        window.AudioEngine.playTap();
      } else if (k === "ok") {
        this.submitGuess();
        return;
      } else if (this.input.length < 3) {
        if (this.input === "0") this.input = k;
        else this.input += k;
        window.AudioEngine.playTap();
      }
      this._updateView();
    },

    submitGuess() {
      if (!this.input) {
        this.app.toast("请先输入一个数字", true);
        return;
      }
      const val = parseInt(this.input, 10);
      this.input = "";
      if (!Number.isFinite(val) || val < this.min || val > this.max) {
        window.AudioEngine.playWrong();
        this.app.toast(`请输入 ${this.min} ~ ${this.max} 之间的数字`, true);
        this._updateView();
        return;
      }

      if (val === this.secret) {
        this.exploded = true;
        this._stopTicks();
        this.history.push({ val, boom: true });
        this._updateView();
        window.AudioEngine.playExplosion();
        this.app.triggerShake("heavy");
        this.app.setDangerEdge(1, "fast");
        if (window.FX) {
          window.FX.burst(window.innerWidth * 0.42, window.innerHeight * 0.5, ["#ff4757", "#ff9f43", "#ffd700", "#ffffff"], 62);
        }
        const msg = this.container.querySelector("#nb-boom-text");
        msg.textContent = `炸弹数字正是：${this.secret}（共猜了 ${this.history.length} 次）`;
        setTimeout(() => {
          if (this.container && this.exploded) {
            this.container.querySelector("#nb-modal").classList.remove("hidden");
          }
        }, 420);
        return;
      }

      if (val < this.secret) {
        this.min = Math.max(this.min, val + 1);
      } else {
        this.max = Math.min(this.max, val - 1);
      }
      this.history.push({ val, boom: false });
      window.AudioEngine.playCorrect();
      this._updateView();
      this._scheduleTick();
    },

    _getUrgency() {
      const span = Math.max(0, this.max - this.min);
      return Math.max(0, Math.min(1, 1 - span / 99));
    },

    _scheduleTick() {
      this._stopTicks();
      if (this.exploded) return;
      const urgency = this._getUrgency();
      const delay = Math.round(1150 - urgency * 910);
      this.tickTimer = setTimeout(() => {
        if (!this.exploded && this.container) {
          window.AudioEngine.playTick(this._getUrgency());
          this._scheduleTick();
        }
      }, delay);
    },

    _stopTicks() {
      if (this.tickTimer !== null) {
        clearTimeout(this.tickTimer);
        this.tickTimer = null;
      }
    },

    _updateView() {
      const rangeEl = this.container.querySelector("#nb-range");
      const fuseEl = this.container.querySelector("#nb-fuse-fill");
      const inputEl = this.container.querySelector("#nb-input");
      const histEl = this.container.querySelector("#nb-history");

      rangeEl.innerHTML = `${this.min}<span class="sep">~</span>${this.max}`;
      const ratio = Math.max(0.03, (this.max - this.min) / 99);
      fuseEl.style.transform = `scaleX(${ratio.toFixed(3)})`;
      inputEl.textContent = this.input || "?";

      const recent = this.history.slice(-10);
      histEl.innerHTML = recent
        .map((h) => `<span class="nb-chip tabular ${h.boom ? "boom" : ""}">${h.val}</span>`)
        .join("");

      const urgency = this._getUrgency();
      if (!this.exploded) {
        if (urgency > 0.78) this.app.setDangerEdge(0.85, "fast");
        else if (urgency > 0.55) this.app.setDangerEdge(0.55, true);
        else if (urgency > 0.35) this.app.setDangerEdge(0.28, false);
        else this.app.setDangerEdge(0, false);
      }
    },
  };

  window.Games = window.Games || {};
  window.Games["number-bomb"] = module;
})();
