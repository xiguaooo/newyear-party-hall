/* ============================================================
 * games/would-you-rather.js — 默契二选一
 * ============================================================ */
(function () {
  "use strict";

  const module = {
    container: null,
    app: null,
    all: [],
    deck: [],
    current: null,
    votesA: 0,
    votesB: 0,

    mount(container, app) {
      this.container = container;
      this.app = app;
      this.all = (app.getWords().would_you_rather || []).slice();
      this.deck = app.shuffle(this.all);
      this._next(false);
      this.render();
    },

    unmount() {
      this.container = null;
    },

    _next(renderNow = true) {
      if (!this.deck.length) this.deck = this.app.shuffle(this.all);
      this.current = this.deck.pop() || null;
      this.votesA = 0;
      this.votesB = 0;
      if (renderNow && this.container) this.render();
    },

    _random() {
      if (!this.all.length) return;
      this.current = this.all[Math.floor(Math.random() * this.all.length)];
      this.deck = this.app.shuffle(this.all.filter((x) => x !== this.current));
      this.votesA = 0;
      this.votesB = 0;
      this.render();
    },

    render() {
      const q = this.current;
      const a = q ? q.option_a : "题库为空";
      const b = q ? q.option_b : "请老师在配置端添加二选一题目";
      const tag = q ? q.tag || "默契考验" : "温馨提示";
      const total = this.votesA + this.votesB;
      const pA = total ? Math.round((this.votesA / total) * 100) : 0;
      const pB = total ? 100 - pA : 0;

      this.container.innerHTML = `
        <div class="module-topbar">
          <div class="module-title">默契二选一 · 心动投票</div>
          <div class="topbar-group">
            <button id="wyr-btn-zero" class="pill-btn" type="button">票数归零</button>
            <button id="wyr-btn-next" class="pill-btn" type="button">换一题</button>
            <button id="wyr-btn-random" class="pill-btn" type="button">随机抽题</button>
            <button id="wyr-btn-lottery" class="pill-btn active-tab" type="button">去抽奖</button>
          </div>
        </div>
        <div class="wyr-wrap">
          <div class="wyr-prompt">
            <span class="rarity-badge rar-ssr">${this.app.escapeHtml(tag)}</span>
            <h2>如果只能选一个，你会站在哪一边？</h2>
          </div>
          <div class="wyr-cards">
            <div class="wyr-side wyr-side-a">
              <button class="wyr-pick" data-side="a" type="button">
                <span class="wyr-side-label">A 派 · 朱红</span>
                <span class="wyr-option">${this.app.escapeHtml(a)}</span>
                <span class="wyr-tap-hint">点击大卡片，为 A 加 1 票</span>
              </button>
              <div class="wyr-count-row">
                <button class="wyr-step" data-side="a" data-step="-1" type="button" aria-label="A 减一票">−</button>
                <span class="wyr-count tabular" id="wyr-count-a">${this.votesA}</span>
                <button class="wyr-step" data-side="a" data-step="1" type="button" aria-label="A 加一票">＋</button>
              </div>
              <div class="wyr-percent tabular" id="wyr-pct-a">${pA}%</div>
            </div>
            <div class="wyr-vs" aria-hidden="true">VS</div>
            <div class="wyr-side wyr-side-b">
              <button class="wyr-pick" data-side="b" type="button">
                <span class="wyr-side-label">B 派 · 琥珀金</span>
                <span class="wyr-option">${this.app.escapeHtml(b)}</span>
                <span class="wyr-tap-hint">点击大卡片，为 B 加 1 票</span>
              </button>
              <div class="wyr-count-row">
                <button class="wyr-step" data-side="b" data-step="-1" type="button" aria-label="B 减一票">−</button>
                <span class="wyr-count tabular" id="wyr-count-b">${this.votesB}</span>
                <button class="wyr-step" data-side="b" data-step="1" type="button" aria-label="B 加一票">＋</button>
              </div>
              <div class="wyr-percent tabular" id="wyr-pct-b">${pB}%</div>
            </div>
          </div>
          <div class="paper-card wyr-result">
            <div class="wyr-bar" aria-label="实时投票比例">
              <div class="wyr-bar-a" id="wyr-bar-a" style="transform: scaleX(${(pA / 100).toFixed(3)});"></div>
              <div class="wyr-bar-b" id="wyr-bar-b" style="transform: scaleX(${(pB / 100).toFixed(3)});"></div>
            </div>
            <div class="wyr-result-text">
              <span id="wyr-total" class="tabular">当前共 ${total} 票</span>
              <span class="hint-text">现场举手，主持人点大卡片或 +/- 记录票数，比例条会实时变化。</span>
            </div>
          </div>
        </div>
      `;

      this.app.bindTap(this.container.querySelector("#wyr-btn-lottery"), () => this.app.navigate("lottery"));
      this.app.bindTap(this.container.querySelector("#wyr-btn-next"), () => {
        window.AudioEngine.playTap();
        this._next(true);
      });
      this.app.bindTap(this.container.querySelector("#wyr-btn-random"), () => {
        window.AudioEngine.playTap();
        this._random();
      });
      this.app.bindTap(this.container.querySelector("#wyr-btn-zero"), () => {
        this.votesA = 0;
        this.votesB = 0;
        window.AudioEngine.playTap();
        this.render();
      });
      this.container.querySelectorAll(".wyr-pick").forEach((btn) => {
        this.app.bindTap(btn, () => this._vote(btn.dataset.side, 1));
      });
      this.container.querySelectorAll(".wyr-step").forEach((btn) => {
        this.app.bindTap(btn, () => this._vote(btn.dataset.side, Number(btn.dataset.step)));
      });
    },

    _vote(side, delta) {
      if (!this.current) return;
      if (side === "a") this.votesA = Math.max(0, this.votesA + delta);
      else this.votesB = Math.max(0, this.votesB + delta);
      if (delta > 0) window.AudioEngine.playTap();
      else window.AudioEngine.playTick(0.2);
      this.render();
    },
  };

  window.Games = window.Games || {};
  window.Games["would-you-rather"] = module;
})();
