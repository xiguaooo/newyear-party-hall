/* ============================================================
 * games/bomb-pass.js — 拆弹传话（全场传递紧张互动）
 * 严格约束：真实爆炸时间随机隐藏在 15~45 秒之间，
 * 界面绝对不显示精确倒计时数字！仅用心跳音效与引信脉冲制造压迫感
 * ============================================================ */
(function () {
  "use strict";

  const module = {
    container: null,
    app: null,
    deck: [],
    topic: "",
    armed: false,
    startTime: 0,
    durationMs: 30000,
    beatTimer: null,
    boomTimer: null,

    mount(container, app) {
      this.container = container;
      this.app = app;
      this.deck = this.app.shuffle(this.app.getWords().bomb_pass || ["说出一个两个字的水果"]);
      this.topic = this.deck.pop() || "说出一个两个字的水果";
      this.render();
    },

    unmount() {
      this._stopAll();
      if (this.app) this.app.setDangerEdge(0, false);
      this.container = null;
    },

    _stopAll() {
      this.armed = false;
      if (this.beatTimer !== null) {
        clearTimeout(this.beatTimer);
        this.beatTimer = null;
      }
      if (this.boomTimer !== null) {
        clearTimeout(this.boomTimer);
        this.boomTimer = null;
      }
      if (this.app) this.app.setDangerEdge(0, false);
    },

    render() {
      this.container.innerHTML = `
        <div class="module-topbar">
          <div class="module-title">🔥 拆弹传话 · 暗定时引信</div>
          <div class="topbar-group">
            <button id="bp-btn-reset" class="pill-btn" type="button">紧急拆弹/重置</button>
            <button id="bp-btn-lottery" class="pill-btn active-tab" type="button">去抽奖</button>
          </div>
        </div>
        <div class="bp-wrap">
          <div class="bp-bomb-stage">
            <svg class="bp-bomb-svg" id="bp-svg" viewBox="0 0 200 200" fill="none" aria-hidden="true">
              <defs>
                <radialGradient id="bpGrad" cx="38%" cy="36%" r="65%">
                  <stop offset="0%" stop-color="#4e5466" />
                  <stop offset="48%" stop-color="#1f232e" />
                  <stop offset="100%" stop-color="#090a0e" />
                </radialGradient>
              </defs>
              <path d="M108 62 C112 42, 130 34, 144 44" stroke="#f5d78e" stroke-width="6" stroke-linecap="round" />
              <g class="bp-spark hidden" id="bp-spark">
                <polygon points="144,24 149,38 164,44 149,49 144,64 139,49 124,44 139,38" fill="#ffd700" />
                <circle cx="144" cy="44" r="7" fill="#ffffff" />
              </g>
              <rect x="83" y="54" width="34" height="18" rx="4" fill="#c59b27" />
              <circle cx="100" cy="122" r="58" fill="url(#bpGrad)" stroke="#d9b24c" stroke-width="3" />
              <path d="M68 100 A38 38 0 0 1 94 82" stroke="rgba(255,255,255,0.28)" stroke-width="5" stroke-linecap="round" />
              <circle cx="100" cy="122" r="14" id="bp-core-led" fill="#2ed573" />
            </svg>
          </div>

          <div class="bp-topic-card">
            <div class="bp-topic-label">本轮接力话题</div>
            <div class="bp-topic-text" id="bp-topic">${this.app.escapeHtml(this.topic)}</div>
          </div>

          <div class="bp-hint" id="bp-hint">规则：边传水瓶边回答，答完立刻传给下一位！引信时间随机隐藏在 15~45 秒内。</div>

          <div style="display:flex;gap:18px;flex-wrap:wrap;justify-content:center;">
            <button id="bp-next-topic" class="btn-outline" type="button" style="padding:15px 28px;font-size:1.15rem;">换一个话题</button>
            <button id="bp-start-btn" class="btn-gold" type="button" style="padding:16px 38px;font-size:1.3rem;">点燃引信 · 开始传球</button>
          </div>
        </div>

        <div id="bp-modal" class="overlay-modal hidden" role="dialog" aria-modal="true">
          <div class="modal-card">
            <div style="font-size:4.4rem;line-height:1;">💣💥</div>
            <h2 class="modal-title" style="color:#ff5e62;">引信炸了！</h2>
            <p style="font-size:1.4rem;font-weight:800;color:#fff;">此刻道具留在谁手里，谁就是本轮“幸运儿”！</p>
            <p style="font-size:1.05rem;color:var(--text-muted);" id="bp-round-topic-echo"></p>
            <div class="modal-actions">
              <button id="bp-again" class="btn-outline" type="button">下一轮（换题）</button>
              <button id="bp-goto-lottery" class="btn-gold" type="button">去抽奖 ➔</button>
            </div>
          </div>
        </div>
      `;

      this.app.bindTap(this.container.querySelector("#bp-next-topic"), () => {
        window.AudioEngine.playTap();
        this.pickNextTopic();
      });
      this.app.bindTap(this.container.querySelector("#bp-start-btn"), () => {
        this.ignite();
      });
      this.app.bindTap(this.container.querySelector("#bp-btn-reset"), () => {
        window.AudioEngine.playTap();
        this.resetIdle();
      });
      this.app.bindTap(this.container.querySelector("#bp-btn-lottery"), () => {
        window.AudioEngine.playTap();
        this.app.navigate("lottery");
      });
      this.app.bindTap(this.container.querySelector("#bp-again"), () => {
        window.AudioEngine.playTap();
        this.pickNextTopic();
        this.resetIdle();
      });
      this.app.bindTap(this.container.querySelector("#bp-goto-lottery"), () => {
        window.AudioEngine.playTap();
        this.app.navigate("lottery");
      });
    },

    pickNextTopic() {
      if (this.deck.length === 0) {
        this.deck = this.app.shuffle(this.app.getWords().bomb_pass || ["说出一个两个字的水果"]);
      }
      this.topic = this.deck.pop() || "说出一个两个字的水果";
      const el = this.container?.querySelector("#bp-topic");
      if (el) el.textContent = this.topic;
    },

    resetIdle() {
      this._stopAll();
      const svg = this.container.querySelector("#bp-svg");
      const spark = this.container.querySelector("#bp-spark");
      const led = this.container.querySelector("#bp-core-led");
      const hint = this.container.querySelector("#bp-hint");
      const startBtn = this.container.querySelector("#bp-start-btn");
      svg.classList.remove("armed");
      spark.classList.add("hidden");
      led.setAttribute("fill", "#2ed573");
      hint.textContent = "规则：边传水瓶边回答，答完立刻传给下一位！引信时间随机隐藏在 15~45 秒内。";
      startBtn.disabled = false;
      startBtn.style.opacity = "1";
      startBtn.textContent = "点燃引信 · 开始传球";
      this.container.querySelector("#bp-modal").classList.add("hidden");
    },

    ignite() {
      if (this.armed) return;
      this.resetIdle();
      this.armed = true;
      this.startTime = performance.now();
      // 真实爆炸时长随机隐藏在 15,000 ~ 45,000 ms，绝不向外显示精确数字
      this.durationMs = 15000 + Math.floor(Math.random() * 30001);

      const svg = this.container.querySelector("#bp-svg");
      const spark = this.container.querySelector("#bp-spark");
      const hint = this.container.querySelector("#bp-hint");
      const startBtn = this.container.querySelector("#bp-start-btn");

      svg.classList.add("armed");
      spark.classList.remove("hidden");
      hint.textContent = "引信燃烧中… 听心跳声越来越快了，快传！";
      startBtn.disabled = true;
      startBtn.style.opacity = "0.5";
      startBtn.textContent = "🔥 传递进行中…";

      this._scheduleBeat();
      this.boomTimer = setTimeout(() => this.detonate(), this.durationMs);
    },

    _scheduleBeat() {
      if (!this.armed || !this.container) return;
      const elapsed = performance.now() - this.startTime;
      const p = Math.max(0, Math.min(1, elapsed / this.durationMs));
      const curve = Math.pow(p, 1.4);

      window.AudioEngine.playHeartbeat(0.28 + curve * 0.72);

      const svg = this.container.querySelector("#bp-svg");
      const led = this.container.querySelector("#bp-core-led");
      const intervalMs = Math.round(950 - curve * 740);
      if (svg) svg.style.animationDuration = `${Math.max(0.2, intervalMs / 1000).toFixed(2)}s`;
      if (led) led.setAttribute("fill", p > 0.72 ? "#ff4757" : p > 0.42 ? "#ffa502" : "#2ed573");

      if (p > 0.78) this.app.setDangerEdge(0.9, "fast");
      else if (p > 0.5) this.app.setDangerEdge(0.55, true);
      else if (p > 0.25) this.app.setDangerEdge(0.22, false);

      this.beatTimer = setTimeout(() => this._scheduleBeat(), intervalMs);
    },

    detonate() {
      if (!this.container) return;
      this._stopAll();
      window.AudioEngine.playExplosion();
      this.app.triggerShake("heavy");
      this.app.setDangerEdge(1, "fast");
      if (window.FX) {
        window.FX.burst(window.innerWidth * 0.5, window.innerHeight * 0.36, ["#ff4757", "#ff9f43", "#ffd700", "#ffffff"], 70);
      }

      const echo = this.container.querySelector("#bp-round-topic-echo");
      echo.textContent = `刚才话题：${this.topic}`;
      const startBtn = this.container.querySelector("#bp-start-btn");
      startBtn.disabled = false;
      startBtn.style.opacity = "1";
      startBtn.textContent = "点燃引信 · 开始传球";
      this.container.querySelector("#bp-svg").classList.remove("armed");
      this.container.querySelector("#bp-spark").classList.add("hidden");

      setTimeout(() => {
        if (this.container) this.container.querySelector("#bp-modal").classList.remove("hidden");
      }, 380);
    },
  };

  window.Games = window.Games || {};
  window.Games["bomb-pass"] = module;
})();
