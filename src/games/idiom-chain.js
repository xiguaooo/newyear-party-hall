/* ============================================================
 * games/idiom-chain.js — 成语飞花令
 * ============================================================ */
(function () {
  "use strict";

  const BEST_KEY = "ny_party_idiom_best_v2";
  const RING_SEGMENTS = 12;

  const module = {
    container: null,
    app: null,
    deck: [],
    currentWord: "",
    words: [],
    streak: 0,
    best: 0,
    turnSec: 30,
    timeLeft: 30,
    running: false,
    paused: false,
    timer: null,
    _lastWhole: 0,
    _finished: false,

    mount(container, app) {
      this.container = container;
      this.app = app;
      this.turnSec = Math.max(5, Number(app.getGameSettings().idiom_turn_sec) || 30);
      try {
        this.best = Number(localStorage.getItem(BEST_KEY)) || 0;
      } catch (_err) {
        this.best = 0;
      }
      this.render();
      this.resetGame();
    },

    unmount() {
      this._stopTimer();
      if (this.app) this.app.setDangerEdge(0, false);
      this.container = null;
    },

    render() {
      const ring = Array.from({ length: RING_SEGMENTS }, (_, i) => {
        const angle = (360 / RING_SEGMENTS) * i;
        return `<span class="ic-ring-seg" data-seg="${i}" style="transform: rotate(${angle}deg) translateY(-46px);"></span>`;
      }).join("");
      this.container.innerHTML = `
        <div class="module-topbar">
          <div class="module-title">成语飞花令 · 妙语连珠</div>
          <div class="topbar-group">
            <button id="ic-btn-reset" class="pill-btn" type="button">重新起令</button>
            <button id="ic-btn-lottery" class="pill-btn active-tab" type="button">去抽奖</button>
          </div>
        </div>
        <div class="ic-wrap">
          <div class="paper-card ic-main">
            <div class="ic-topline">
              <div>
                <div class="ic-label">当前飞花令尾字</div>
                <div class="ic-current" id="ic-current"></div>
              </div>
              <div class="ic-ring-wrap">
                <div class="ic-ring" id="ic-ring">${ring}<span class="ic-ring-num tabular" id="ic-timer">${this.turnSec}</span></div>
                <div class="ic-ring-label">节奏圆环</div>
              </div>
            </div>
            <div class="ic-hint" id="ic-hint"></div>
            <div class="ic-input-row">
              <input id="ic-input" class="text-input ic-input" type="text" maxlength="24" autocomplete="off" placeholder="输入接龙成语，或口头接龙后由主持人录入" />
              <button id="ic-btn-confirm" class="btn-gold" type="button">确认上屏</button>
              <button id="ic-btn-oral" class="btn-outline" type="button">口头接龙已确认</button>
            </div>
            <div class="ic-controls">
              <button id="ic-btn-pause" class="pill-btn" type="button">暂停计时</button>
              <button id="ic-btn-add" class="pill-btn" type="button">续 10 秒</button>
              <span class="ic-score tabular">当前连击 <b id="ic-streak">0</b> · 本班最长 <b id="ic-best">0</b></span>
            </div>
            <div class="ic-message" id="ic-message">输入后按回车，或点击“确认上屏”。谐音接龙可点“口头接龙已确认”。</div>
          </div>
          <div class="paper-card ic-history-card">
            <div class="ic-history-head">
              <h3>红灯笼词墙</h3>
              <span class="hint-text">本轮已接 <b class="tabular" id="ic-count">0</b> 条</span>
            </div>
            <div class="ic-lantern-wall" id="ic-wall"></div>
          </div>
        </div>
      `;

      this.app.bindTap(this.container.querySelector("#ic-btn-reset"), () => {
        window.AudioEngine.playTap();
        this.resetGame();
      });
      this.app.bindTap(this.container.querySelector("#ic-btn-lottery"), () => this.app.navigate("lottery"));
      this.app.bindTap(this.container.querySelector("#ic-btn-confirm"), () => this.accept(false));
      this.app.bindTap(this.container.querySelector("#ic-btn-oral"), () => this.accept(true));
      this.app.bindTap(this.container.querySelector("#ic-btn-pause"), () => this.togglePause());
      this.app.bindTap(this.container.querySelector("#ic-btn-add"), () => {
        this.timeLeft = Math.min(this.turnSec + 30, this.timeLeft + 10);
        this._finished = false;
        this.running = true;
        this.paused = false;
        const pauseBtn = this.container.querySelector("#ic-btn-pause");
        if (pauseBtn) pauseBtn.textContent = "暂停计时";
        this._setMessage("已续 10 秒，继续接龙吧。");
        window.AudioEngine.playTap();
        this._updateTimerUI();
        this._updateRing();
        if (this.timer === null) this._startTimer();
      });
      this.container.querySelector("#ic-input").addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          this.accept(false);
        }
      });
    },

    resetGame() {
      this._stopTimer();
      this.deck = this.app.shuffle(this.app.getWords().idiom_chain || []);
      this.currentWord = this.deck.pop() || "";
      this.words = this.currentWord ? [this.currentWord] : [];
      this.streak = 0;
      this.timeLeft = this.turnSec;
      this.running = true;
      this.paused = false;
      this._finished = false;
      this._lastWhole = Math.ceil(this.timeLeft);
      const input = this.container?.querySelector("#ic-input");
      if (input) input.value = "";
      this._setMessage(
        this.currentWord
          ? "飞花令开始！请用当前尾字接一个成语。"
          : "成语词库为空，请老师在配置端添加成语词条。"
      );
      this._renderAll();
      if (this.currentWord) this._startTimer();
    },

    _startTimer() {
      this._stopTimer();
      const ticks = 10;
      this.timer = setInterval(() => {
        if (!this.container || !this.running || this.paused) return;
        this.timeLeft = Math.max(0, this.timeLeft - 1 / ticks);
        const whole = Math.ceil(this.timeLeft);
        const urgency = 1 - this.timeLeft / this.turnSec;
        if (whole !== this._lastWhole) {
          this._lastWhole = whole;
          if (whole <= 10 && whole > 0) {
            window.AudioEngine.playTick(urgency);
            this.app.setDangerEdge(0.25 + (10 - whole) * 0.055, whole <= 5 ? "fast" : true);
          }
        }
        if (this.timeLeft <= 0) {
          this.timeLeft = 0;
          this.running = false;
          this._finished = true;
          this._stopTimer();
          window.AudioEngine.playFreeze();
          this.app.setDangerEdge(0, false);
          this._setMessage("节奏圆环走完啦！可以点“续 10 秒”继续，或重新起令。");
        }
        this._updateTimerUI();
        this._updateRing();
      }, 100);
    },

    _stopTimer() {
      if (this.timer !== null) {
        clearInterval(this.timer);
        this.timer = null;
      }
    },

    togglePause() {
      if (!this.running) {
        if (this._finished) {
          this.app.toast("时间已到，请先点“续 10 秒”或“重新起令”", true);
          return;
        }
        return;
      }
      this.paused = !this.paused;
      const btn = this.container.querySelector("#ic-btn-pause");
      if (btn) btn.textContent = this.paused ? "继续计时" : "暂停计时";
      if (this.paused) this.app.setDangerEdge(0, false);
      window.AudioEngine.playTap();
    },

    accept(oral) {
      if (!this.container) return;
      const input = this.container.querySelector("#ic-input");
      const raw = input ? input.value.trim() : "";
      if (!this.currentWord) {
        this.app.toast("成语词库为空，请先在配置端添加词条", true);
        return;
      }
      if (!raw) {
        this._setMessage("请先输入成语，再由主持人点击确认。");
        window.AudioEngine.playWrong();
        return;
      }
      if (this.words.includes(raw)) {
        this._setMessage(`“${raw}”已经出现过啦，换一个试试。`);
        window.AudioEngine.playWrong();
        return;
      }
      const tail = this.currentWord.slice(-1);
      if (!oral && raw[0] !== tail) {
        this._setMessage(`这一轮要以“${tail}”字开头。如果是谐音接龙，请点“口头接龙已确认”。`);
        window.AudioEngine.playWrong();
        return;
      }
      this.words.push(raw);
      this.currentWord = raw;
      this.streak += 1;
      if (this.streak > this.best) {
        this.best = this.streak;
        try {
          localStorage.setItem(BEST_KEY, String(this.best));
        } catch (_err) {}
      }
      if (input) input.value = "";
      window.AudioEngine.playCorrect();
      if (window.FX) window.FX.burst(window.innerWidth * 0.32, window.innerHeight * 0.42, ["#fae09b", "#d9a63c", "#c82828"], 24);
      this._setMessage(`接上啦！“${raw}”尾字是“${raw.slice(-1)}”，继续加油。`);
      this.timeLeft = this.turnSec;
      this._lastWhole = this.turnSec;
      this.running = true;
      this.paused = false;
      this._finished = false;
      const pauseBtn = this.container.querySelector("#ic-btn-pause");
      if (pauseBtn) pauseBtn.textContent = "暂停计时";
      this.app.setDangerEdge(0, false);
      this._renderAll();
      this._startTimer();
      input?.focus({ preventScroll: true });
    },

    _setMessage(text) {
      const el = this.container?.querySelector("#ic-message");
      if (el) el.textContent = text;
    },

    _renderAll() {
      if (!this.container) return;
      const current = this.container.querySelector("#ic-current");
      if (current) {
        if (!this.currentWord) {
          current.textContent = "词库为空";
        } else {
          const head = this.currentWord.slice(0, -1);
          const tail = this.currentWord.slice(-1);
          current.innerHTML = `${this.app.escapeHtml(head)}<span class="ic-tail">${this.app.escapeHtml(tail)}</span>`;
        }
      }
      const hint = this.container.querySelector("#ic-hint");
      if (hint) {
        hint.textContent = this.currentWord
          ? `下一句请以“${this.currentWord.slice(-1)}”字开头（谐音可口头确认）`
          : "等待老师在配置端补充成语词库";
      }
      const streak = this.container.querySelector("#ic-streak");
      const best = this.container.querySelector("#ic-best");
      const count = this.container.querySelector("#ic-count");
      if (streak) streak.textContent = String(this.streak);
      if (best) best.textContent = String(this.best);
      if (count) count.textContent = String(Math.max(0, this.words.length - 1));
      this._renderWall();
      this._updateTimerUI();
      this._updateRing();
    },

    _renderWall() {
      const wall = this.container.querySelector("#ic-wall");
      if (!wall) return;
      if (!this.words.length) {
        wall.innerHTML = '<div class="hint-text">还没有词条，先从起手词开始吧。</div>';
        return;
      }
      wall.innerHTML = this.words
        .map(
          (w, i) => `<div class="ic-lantern ${i === this.words.length - 1 ? "is-current" : ""}">
            <span class="ic-lantern-cap"></span>
            <b>${this.app.escapeHtml(w)}</b>
            <small>${i === 0 ? "起手词" : `第 ${i} 接`}</small>
          </div>`
        )
        .join("");
      wall.scrollLeft = wall.scrollWidth;
    },

    _updateTimerUI() {
      const timer = this.container?.querySelector("#ic-timer");
      if (timer) timer.textContent = String(Math.ceil(this.timeLeft));
    },

    _updateRing() {
      const ring = this.container?.querySelector("#ic-ring");
      if (!ring) return;
      const ratio = this.turnSec > 0 ? this.timeLeft / this.turnSec : 0;
      const onCount = Math.ceil(ratio * RING_SEGMENTS);
      ring.querySelectorAll(".ic-ring-seg").forEach((seg, idx) => {
        seg.classList.toggle("is-off", idx >= onCount);
      });
      ring.classList.toggle("is-urgent", this.timeLeft <= 10 && this.timeLeft > 0);
    },
  };

  window.Games = window.Games || {};
  window.Games["idiom-chain"] = module;
})();
