/* ============================================================
 * games/bomb-pass.js — 击鼓传福（隐藏随机时长，不显示倒计时）
 * ============================================================ */
(function () {
  "use strict";

  const module = {
    container: null,
    app: null,
    deck: [],
    topic: "",
    running: false,
    startTime: 0,
    durationMs: 30000,
    beatTimer: null,
    boomTimer: null,
    round: 0,
    settings: { min: 15, max: 45 },

    mount(container, app) {
      this.container = container;
      this.app = app;
      const g = app.getGameSettings();
      this.settings = { min: g.bomb_pass_min_sec, max: g.bomb_pass_max_sec };
      this.deck = app.shuffle(app.getWords().bomb_pass || []);
      this.round = 0;
      this.render();
      this._pickTopic();
      this._updateUI();
    },

    unmount() {
      this._stopAll();
      this.container = null;
    },

    render() {
      this.container.innerHTML = `
        <div class="module-topbar">
          <div class="module-title">击鼓传福 · 全班传递</div>
          <div class="topbar-group">
            <button id="bp-btn-next" class="pill-btn" type="button">换一个话题</button>
            <button id="bp-btn-lottery" class="pill-btn active-tab" type="button">去抽奖</button>
          </div>
        </div>
        <div class="bp-wrap">
          <div class="paper-card bp-stage">
            <div class="bp-topic-label">传福话题</div>
            <div class="bp-topic" id="bp-topic"></div>
            <div class="bp-drum-shell">
              <div class="bp-pulse-ring ring-a"></div>
              <div class="bp-pulse-ring ring-b"></div>
              <svg class="bp-drum" id="bp-drum" viewBox="0 0 240 220" aria-hidden="true">
                <defs>
                  <radialGradient id="bpDrumFace" cx="42%" cy="36%" r="70%">
                    <stop offset="0%" stop-color="#fff3d6" />
                    <stop offset="70%" stop-color="#f5d58a" />
                    <stop offset="100%" stop-color="#d9a63c" />
                  </radialGradient>
                  <linearGradient id="bpDrumBody" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stop-color="#d92d20" />
                    <stop offset="100%" stop-color="#7e1717" />
                  </linearGradient>
                </defs>
                <ellipse cx="120" cy="178" rx="88" ry="24" fill="#5c0d0d" opacity="0.55" />
                <path d="M34 86 Q120 138 206 86 L198 162 Q120 208 42 162 Z" fill="url(#bpDrumBody)" stroke="#b47d1e" stroke-width="5" />
                <ellipse cx="120" cy="84" rx="86" ry="50" fill="url(#bpDrumFace)" stroke="#b47d1e" stroke-width="6" />
                <ellipse cx="120" cy="84" rx="68" ry="37" fill="none" stroke="#c82828" stroke-width="3" opacity="0.55" />
                <text x="120" y="100" text-anchor="middle" font-size="48" font-weight="900" fill="#a3261f">福</text>
                <g fill="#d9a63c">
                  <circle cx="52" cy="116" r="5" /><circle cx="188" cy="116" r="5" />
                  <circle cx="70" cy="150" r="5" /><circle cx="170" cy="150" r="5" />
                  <circle cx="120" cy="184" r="6" />
                </g>
              </svg>
            </div>
            <div class="bp-status" id="bp-status">鼓声还没开始，准备好把福袋传给身边的同学。</div>
            <button id="bp-btn-start" class="btn-gold bp-start-btn" type="button">开始击鼓</button>
          </div>
          <div class="paper-card bp-rules">
            <h3>怎么玩</h3>
            <p>1. 全班围成一圈，把福袋按顺序传给下一位同学。</p>
            <p>2. 鼓声会随机持续一段时间，屏幕上不会显示剩余秒数。</p>
            <p>3. 鼓声停下时，福袋在谁手里，谁就是今天的传福幸运星。</p>
            <p>4. 幸运星可以送大家一句新年祝福，或者到抽奖区试试手气。</p>
            <div class="bp-round tabular" id="bp-round">第 1 轮</div>
          </div>
        </div>
        <div id="bp-modal" class="overlay-modal hidden" role="dialog" aria-modal="true">
          <div class="modal-card">
            <div class="seal-badge">福到</div>
            <h2 class="modal-title">鼓停福到！</h2>
            <p class="modal-text">请手持福袋的同学站起来，你就是今天的传福幸运星！把这份好运和祝福送给全班吧。</p>
            <div class="modal-actions">
              <button id="bp-btn-again" class="btn-outline" type="button">换题再传一轮</button>
              <button id="bp-btn-modal-lottery" class="btn-gold" type="button">去抽奖 →</button>
            </div>
          </div>
        </div>
      `;

      this.app.bindTap(this.container.querySelector("#bp-btn-next"), () => {
        window.AudioEngine.playTap();
        this._stopAll();
        this._pickTopic();
        this._updateUI();
      });
      this.app.bindTap(this.container.querySelector("#bp-btn-lottery"), () => this.app.navigate("lottery"));
      this.app.bindTap(this.container.querySelector("#bp-btn-modal-lottery"), () => this.app.navigate("lottery"));
      this.app.bindTap(this.container.querySelector("#bp-btn-start"), () => this.start());
      this.app.bindTap(this.container.querySelector("#bp-btn-again"), () => {
        this.container.querySelector("#bp-modal").classList.add("hidden");
        this._stopAll();
        this._pickTopic();
        this._updateUI();
      });
    },

    _pickTopic() {
      if (!this.deck.length) {
        this.deck = this.app.shuffle(this.app.getWords().bomb_pass || []);
      }
      this.topic = this.deck.pop() || "";
    },

    start() {
      if (this.running) return;
      if (!this.topic) {
        this.app.toast("词库为空，请老师在配置端添加击鼓传福话题", true);
        return;
      }
      const min = Math.max(5, Number(this.settings.min) || 15);
      const max = Math.max(min + 1, Number(this.settings.max) || 45);
      this.durationMs = Math.round((min + Math.random() * (max - min)) * 1000);
      this.running = true;
      this.startTime = performance.now();
      this.round += 1;
      const modal = this.container.querySelector("#bp-modal");
      if (modal) modal.classList.add("hidden");
      const drum = this.container.querySelector("#bp-drum");
      if (drum) drum.classList.add("is-beating");
      this.container.querySelector(".bp-drum-shell")?.classList.add("is-beating");
      const startBtn = this.container.querySelector("#bp-btn-start");
      if (startBtn) {
        startBtn.disabled = true;
        startBtn.textContent = "鼓声进行中…";
      }
      const status = this.container.querySelector("#bp-status");
      if (status) status.textContent = "鼓声响起，福袋快传起来！";
      window.AudioEngine.playDrumHit(0.35);
      this._beat();
      this.boomTimer = setTimeout(() => this._finish(), this.durationMs);
    },

    _beat() {
      if (!this.running || !this.container) return;
      const p = Math.min(1, (performance.now() - this.startTime) / this.durationMs);
      window.AudioEngine.playDrumHit(p);
      window.AudioEngine.playHeartbeat(0.3 + p * 0.7);
      const drum = this.container.querySelector("#bp-drum");
      if (drum) drum.style.animationDuration = `${(0.72 - p * 0.42).toFixed(2)}s`;
      this.app.setDangerEdge(p * 0.6, p > 0.72 ? "fast" : p > 0.45);
      const delay = Math.round(880 - p * 610);
      this.beatTimer = setTimeout(() => this._beat(), delay);
    },

    _finish() {
      this._stopAll();
      if (!this.container) return;
      window.AudioEngine.playVictory();
      if (window.FX) window.FX.confetti(["#fae09b", "#d9a63c", "#c82828", "#fff8eb"], 70);
      this.app.triggerShake("light");
      const modal = this.container.querySelector("#bp-modal");
      if (modal) modal.classList.remove("hidden");
      this._updateUI();
      const status = this.container.querySelector("#bp-status");
      if (status) status.textContent = "鼓声停啦！请手持福袋的同学向大家挥挥手。";
    },

    _stopAll() {
      this.running = false;
      if (this.beatTimer !== null) {
        clearTimeout(this.beatTimer);
        this.beatTimer = null;
      }
      if (this.boomTimer !== null) {
        clearTimeout(this.boomTimer);
        this.boomTimer = null;
      }
      if (this.app) this.app.setDangerEdge(0, false);
      const drum = this.container?.querySelector("#bp-drum");
      if (drum) {
        drum.classList.remove("is-beating");
        drum.style.animationDuration = "";
      }
      this.container?.querySelector(".bp-drum-shell")?.classList.remove("is-beating");
    },

    _updateUI() {
      if (!this.container) return;
      const topic = this.container.querySelector("#bp-topic");
      const status = this.container.querySelector("#bp-status");
      const startBtn = this.container.querySelector("#bp-btn-start");
      const round = this.container.querySelector("#bp-round");
      if (topic) topic.textContent = this.topic || "词库为空，请老师在配置端添加传福话题";
      if (round) round.textContent = `第 ${this.round + 1} 轮`;
      if (startBtn) {
        startBtn.disabled = false;
        startBtn.textContent = "开始击鼓";
      }
      if (status && !this.running) {
        status.textContent = "鼓声还没开始，准备好把福袋传给身边的同学。";
      }
    },
  };

  window.Games = window.Games || {};
  window.Games["bomb-pass"] = module;
})();
