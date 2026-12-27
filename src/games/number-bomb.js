/* ============================================================
 * games/number-bomb.js — 幸运数字雷
 * ============================================================ */
(function () {
  "use strict";

  const module = {
    container: null,
    app: null,
    secret: 50,
    min: 1,
    max: 100,
    origMin: 1,
    origMax: 100,
    input: "",
    history: [],
    exploded: false,
    tickTimer: null,
    keyHandler: null,

    mount(container, app) {
      this.container = container;
      this.app = app;
      const g = app.getGameSettings();
      this.origMin = g.number_bomb_min;
      this.origMax = g.number_bomb_max;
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
          <div class="module-title">幸运数字雷 · 开场破冰</div>
          <div class="topbar-group">
            <button id="nb-btn-reset" class="pill-btn" type="button">重新埋雷</button>
            <button id="nb-btn-lottery" class="pill-btn active-tab" type="button">去抽奖</button>
          </div>
        </div>
        <div class="nb-wrap">
          <div class="paper-card nb-stage">
            <div class="nb-label">当前安全数字范围（不含边界）</div>
            <div class="nb-range tabular" id="nb-range">1 ~ 100</div>
            <div class="nb-fuse-track" aria-label="引信长度">
              <div class="nb-fuse-fill" id="nb-fuse-fill"></div>
            </div>
            <div class="nb-input-display tabular" id="nb-input">?</div>
            <div class="hint-text" id="nb-hint">输入你猜的数字，看看幸运星会落在哪一格。</div>
            <div class="nb-history" id="nb-history"></div>
          </div>
          <div class="nb-keypad" id="nb-keypad">
            ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button class="nb-key" data-key="${n}" type="button">${n}</button>`).join("")}
            <button class="nb-key nb-key-soft" data-action="clear" type="button">清空</button>
            <button class="nb-key" data-key="0" type="button">0</button>
            <button class="nb-key nb-key-go" data-action="confirm" type="button">确认</button>
          </div>
        </div>
        <div id="nb-modal" class="overlay-modal hidden" role="dialog" aria-modal="true">
          <div class="modal-card">
            <div class="seal-badge">幸运星</div>
            <h2 class="modal-title">幸运星诞生！</h2>
            <p class="modal-text" id="nb-modal-text"></p>
            <div class="modal-actions">
              <button id="nb-btn-continue" class="btn-outline" type="button">继续游戏</button>
              <button id="nb-modal-lottery" class="btn-gold" type="button">去抽奖 →</button>
            </div>
          </div>
        </div>
      `;

      this.app.bindTap(this.container.querySelector("#nb-btn-reset"), () => {
        window.AudioEngine.playTap();
        this.resetGame();
      });
      this.app.bindTap(this.container.querySelector("#nb-btn-lottery"), () => this.app.navigate("lottery"));
      this.app.bindTap(this.container.querySelector("#nb-btn-continue"), () => {
        this.container.querySelector("#nb-modal").classList.add("hidden");
        this.resetGame();
      });
      this.app.bindTap(this.container.querySelector("#nb-modal-lottery"), () => this.app.navigate("lottery"));
      this.container.querySelectorAll(".nb-key").forEach((btn) => {
        this.app.bindTap(btn, () => {
          window.AudioEngine.playTap();
          if (btn.dataset.action === "clear") this.input = "";
          else if (btn.dataset.action === "confirm") this.submitGuess();
          else this._appendDigit(btn.dataset.key);
          this._updateUI();
        });
      });
    },

    resetGame() {
      this._stopTicks();
      this.min = this.origMin;
      this.max = this.origMax;
      this.secret = this.min + Math.floor(Math.random() * (this.max - this.min + 1));
      this.input = "";
      this.history = [];
      this.exploded = false;
      const modal = this.container?.querySelector("#nb-modal");
      if (modal) modal.classList.add("hidden");
      this._updateUI();
      this._scheduleTick();
    },

    _appendDigit(d) {
      if (this.exploded) return;
      if (this.input.length >= String(this.origMax).length) return;
      if (this.input === "0") this.input = "";
      this.input += d;
    },

    _onKeyDown(e) {
      if (!this.container || this.exploded) return;
      if (e.target && ["INPUT", "TEXTAREA"].includes(e.target.tagName)) return;
      if (/^[0-9]$/.test(e.key)) {
        this._appendDigit(e.key);
        this._updateUI();
      } else if (e.key === "Backspace") {
        this.input = this.input.slice(0, -1);
        this._updateUI();
      } else if (e.key === "Enter") {
        this.submitGuess();
      }
    },

    submitGuess() {
      if (this.exploded) return;
      if (this.input === "") {
        this.app.toast("先按数字键输入一个数字", true);
        return;
      }
      const guess = Number(this.input);
      if (!Number.isInteger(guess) || guess <= this.min || guess >= this.max) {
        this.app.toast(`请输入 ${this.min} 到 ${this.max} 之间的整数`, true);
        window.AudioEngine.playWrong();
        return;
      }
      this.history.push(guess);
      if (guess === this.secret) {
        this.exploded = true;
        this._stopTicks();
        this.app.setDangerEdge(0, false);
        window.AudioEngine.playVictory();
        if (window.FX) window.FX.confetti(["#fae09b", "#d9a63c", "#c82828", "#fff8eb"], 64);
        this.app.triggerShake("light");
        const text = this.container.querySelector("#nb-modal-text");
        if (text) {
          text.textContent = `数字 ${guess} 就是今天的幸运数字！请幸运星送出一句新年祝福，或者表演一个小才艺，把好运传给全班。`;
        }
        this.container.querySelector("#nb-modal").classList.remove("hidden");
        this._updateUI();
        return;
      }
      if (guess < this.secret) this.min = guess;
      else this.max = guess;
      this.input = "";
      window.AudioEngine.playTick(this._progress());
      this.app.triggerShake("light");
      this._updateUI();
      this._scheduleTick();
    },

    _progress() {
      const span = Math.max(1, this.origMax - this.origMin);
      const remain = Math.max(0, this.max - this.min);
      return Math.max(0, Math.min(1, 1 - remain / span));
    },

    _updateUI() {
      if (!this.container) return;
      const range = this.container.querySelector("#nb-range");
      const input = this.container.querySelector("#nb-input");
      const fuse = this.container.querySelector("#nb-fuse-fill");
      const history = this.container.querySelector("#nb-history");
      const hint = this.container.querySelector("#nb-hint");
      if (range) range.textContent = `${this.min} ~ ${this.max}`;
      if (input) input.textContent = this.input === "" ? "?" : this.input;
      const p = this._progress();
      if (fuse) fuse.style.transform = `scaleX(${Math.max(0.04, 1 - p)})`;
      if (history) {
        history.innerHTML = this.history.length
          ? this.history.map((n, i) => `<span class="history-chip ${n === this.secret ? "hit" : ""}">${i + 1}. ${n}</span>`).join("")
          : "";
      }
      if (hint) {
        hint.textContent = this.exploded
          ? "幸运数字已经出现，把祝福送给大家吧。"
          : this.history.length
          ? "范围又缩小啦，下一猜会落在哪一边？"
          : "输入你猜的数字，看看幸运星会落在哪一格。";
      }
    },

    _stopTicks() {
      if (this.tickTimer !== null) {
        clearTimeout(this.tickTimer);
        this.tickTimer = null;
      }
    },

    _scheduleTick() {
      this._stopTicks();
      if (!this.container || this.exploded) return;
      const p = this._progress();
      const delay = Math.round(980 - p * 720);
      this.tickTimer = setTimeout(() => {
        if (!this.container || this.exploded) return;
        window.AudioEngine.playTick(p);
        this.app.setDangerEdge(p * 0.55, p > 0.72 ? "fast" : p > 0.45);
        this._scheduleTick();
      }, delay);
    },
  };

  window.Games = window.Games || {};
  window.Games["number-bomb"] = module;
})();
