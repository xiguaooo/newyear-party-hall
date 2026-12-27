/* ============================================================
 * games/quiz-show.js — 元旦趣味闯关（四队记分板）
 * ============================================================ */
(function () {
  "use strict";

  const module = {
    container: null,
    app: null,
    all: [],
    deck: [],
    current: null,
    filter: "all",
    showAnswer: false,
    teams: null,

    mount(container, app) {
      this.container = container;
      this.app = app;
      this.all = (app.getWords().quiz || []).slice();
      this.filter = "all";
      this.showAnswer = false;
      if (!this.teams) {
        this.teams = [
          { name: "第一队", score: 0 },
          { name: "第二队", score: 0 },
          { name: "第三队", score: 0 },
          { name: "第四队", score: 0 },
        ];
      }
      this._refillDeck();
      this.nextQuestion(false);
      this.render();
    },

    unmount() {
      this.container = null;
    },

    _categories() {
      const set = [];
      this.all.forEach((q) => {
        const c = (q.category || "综合").trim() || "综合";
        if (!set.includes(c)) set.push(c);
      });
      return set;
    },

    _pool() {
      if (this.filter === "all") return this.all;
      return this.all.filter((q) => ((q.category || "综合").trim() || "综合") === this.filter);
    },

    _refillDeck() {
      this.deck = this.app.shuffle(this._pool());
    },

    nextQuestion(renderNow = true) {
      if (!this.deck.length) this._refillDeck();
      this.current = this.deck.pop() || null;
      this.showAnswer = false;
      if (renderNow && this.container) this.render();
    },

    render() {
      const cats = this._categories();
      const catOptions = [
        `<option value="all" ${this.filter === "all" ? "selected" : ""}>全部分类</option>`,
        ...cats.map((c) => `<option value="${this.app.escapeHtml(c)}" ${this.filter === c ? "selected" : ""}>${this.app.escapeHtml(c)}</option>`),
      ].join("");
      const q = this.current;
      const qText = q ? q.question : "当前分类暂无题目，请老师在配置端补充题库";
      const aText = q ? q.answer : "—";
      const cat = q ? q.category || "综合" : "温馨提示";
      const remaining = this.deck.length + (q ? 1 : 0);

      this.container.innerHTML = `
        <div class="module-topbar">
          <div class="module-title">元旦趣味闯关 · 四队挑战</div>
          <div class="topbar-group">
            <button id="qs-btn-reset-deck" class="pill-btn" type="button">重洗题目</button>
            <button id="qs-btn-lottery" class="pill-btn active-tab" type="button">去抽奖</button>
          </div>
        </div>
        <div class="qs-wrap">
          <div class="paper-card qs-main">
            <div class="qs-toolbar">
              <label class="qs-filter">分类
                <select id="qs-category">${catOptions}</select>
              </label>
              <span class="qs-progress tabular">剩余 ${remaining} 题</span>
            </div>
            <div class="qs-flip ${this.showAnswer ? "is-flipped" : ""}" id="qs-flip">
              <div class="qs-flip-inner">
                <div class="qs-face qs-front">
                  <span class="rarity-badge rar-ssr">${this.app.escapeHtml(cat)}</span>
                  <div class="qs-question">${this.app.escapeHtml(qText)}</div>
                  <div class="hint-text">想好了吗？先听同学们的回答，再翻牌揭晓。</div>
                </div>
                <div class="qs-face qs-back">
                  <span class="seal-badge">参考答案</span>
                  <div class="qs-answer">${this.app.escapeHtml(aText)}</div>
                  <div class="hint-text">主持人可结合答案补充小知识。</div>
                </div>
              </div>
            </div>
            <div class="qs-actions">
              <button id="qs-btn-reveal" class="btn-gold" type="button">${this.showAnswer ? "翻回题目" : "显示答案"}</button>
              <button id="qs-btn-next" class="btn-outline" type="button">下一题 →</button>
            </div>
          </div>
          <div class="paper-card qs-board">
            <div class="qs-board-head">
              <h3>四队记分板</h3>
              <button id="qs-btn-reset-score" class="pill-btn" type="button">全部清零</button>
            </div>
            <div class="qs-teams">
              ${this.teams
                .map(
                  (t, idx) => `
                  <div class="qs-team" data-team-card="${idx}">
                    <input class="qs-team-name" data-team-name="${idx}" maxlength="8" value="${this.app.escapeHtml(t.name)}" aria-label="第 ${idx + 1} 队队名" />
                    <div class="qs-team-score tabular" data-team-score="${idx}">${t.score}</div>
                    <div class="qs-team-actions">
                      <button class="team-btn plus" data-team="${idx}" data-delta="1" type="button">+1 答对</button>
                      <button class="team-btn plus2" data-team="${idx}" data-delta="2" type="button">+2 精彩</button>
                      <button class="team-btn minus" data-team="${idx}" data-delta="-1" type="button">-1</button>
                      <button class="team-btn clear" data-team="${idx}" data-delta="clear" type="button">清零</button>
                    </div>
                  </div>`
                )
                .join("")}
            </div>
            <div class="hint-text">点击“答对”会播放提示音并撒下彩带；队名可以直接在输入框里修改。</div>
          </div>
        </div>
      `;

      this.app.bindTap(this.container.querySelector("#qs-btn-lottery"), () => this.app.navigate("lottery"));
      this.app.bindTap(this.container.querySelector("#qs-btn-reset-deck"), () => {
        window.AudioEngine.playTap();
        this._refillDeck();
        this.nextQuestion(true);
      });
      this.app.bindTap(this.container.querySelector("#qs-btn-reveal"), () => {
        if (!this.current) return;
        this.showAnswer = !this.showAnswer;
        window.AudioEngine.playCardFlip();
        const flip = this.container.querySelector("#qs-flip");
        if (flip) flip.classList.toggle("is-flipped", this.showAnswer);
        const btn = this.container.querySelector("#qs-btn-reveal");
        if (btn) btn.textContent = this.showAnswer ? "翻回题目" : "显示答案";
      });
      this.app.bindTap(this.container.querySelector("#qs-btn-next"), () => {
        window.AudioEngine.playTap();
        this.nextQuestion(true);
      });
      this.app.bindTap(this.container.querySelector("#qs-btn-reset-score"), () => {
        this.teams.forEach((t) => {
          t.score = 0;
        });
        window.AudioEngine.playTap();
        this._updateScores();
      });
      const select = this.container.querySelector("#qs-category");
      select.addEventListener("change", () => {
        this.filter = select.value;
        this._refillDeck();
        this.nextQuestion(true);
        window.AudioEngine.playTap();
      });
      this.container.querySelectorAll("[data-team-name]").forEach((input) => {
        input.addEventListener("input", () => {
          const idx = Number(input.dataset.teamName);
          this.teams[idx].name = input.value || `第${idx + 1}队`;
        });
      });
      this.container.querySelectorAll("[data-team]").forEach((btn) => {
        this.app.bindTap(btn, (e) => {
          const idx = Number(btn.dataset.team);
          const delta = btn.dataset.delta;
          if (delta === "clear") {
            this.teams[idx].score = 0;
            window.AudioEngine.playTap();
          } else {
            const d = Number(delta);
            this.teams[idx].score += d;
            if (d > 0) {
              window.AudioEngine.playCorrect();
              if (window.FX) {
                window.FX.confetti(
                  ["#fae09b", "#d9a63c", "#c82828", "#fff8eb"],
                  d > 1 ? 56 : 36
                );
              }
              this.app.triggerShake("light");
            } else {
              window.AudioEngine.playWrong();
            }
          }
          this._updateScores();
        });
      });
    },

    _updateScores() {
      if (!this.container) return;
      this.teams.forEach((t, idx) => {
        const el = this.container.querySelector(`[data-team-score="${idx}"]`);
        if (el) el.textContent = String(t.score);
      });
    },
  };

  window.Games = window.Games || {};
  window.Games["quiz-show"] = module;
})();
