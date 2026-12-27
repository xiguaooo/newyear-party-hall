/* ============================================================
 * games/emoji-guess.js — 猜梗大挑战
 * ============================================================ */
(function () {
  "use strict";

  const module = {
    container: null,
    app: null,
    all: [],
    deck: [],
    current: null,
    hintLevel: 0,
    revealed: false,

    mount(container, app) {
      this.container = container;
      this.app = app;
      this.all = (app.getWords().emoji_guess || []).slice();
      this.deck = app.shuffle(this.all);
      this.current = null;
      this._next(false);
      this.render();
    },

    unmount() {
      this.container = null;
    },

    _next(renderNow = true) {
      if (!this.deck.length) this.deck = this.app.shuffle(this.all);
      this.current = this.deck.pop() || null;
      this.hintLevel = 0;
      this.revealed = false;
      if (renderNow && this.container) this.render();
    },

    render() {
      const q = this.current;
      const answer = q ? String(q.answer || "") : "";
      const remaining = this.deck.length + (q ? 1 : 0);
      let hintHtml = "";
      if (q && this.hintLevel >= 1) {
        hintHtml += `<div class="eg-hint-line">答案共 ${answer.length} 个字，第一个字是“${this.app.escapeHtml(answer.slice(0, 1) || "？")}”。</div>`;
      }
      if (q && this.hintLevel >= 2) {
        hintHtml += `<div class="eg-hint-line">${this.app.escapeHtml(q.hint || "暂无更多文字提示，相信全场的脑洞吧！")}</div>`;
      }
      if (!hintHtml) {
        hintHtml = '<div class="eg-hint-placeholder">需要一点提示吗？提示会一级一级出现。</div>';
      }

      this.container.innerHTML = `
        <div class="module-topbar">
          <div class="module-title">猜梗大挑战 · 脑洞大开</div>
          <div class="topbar-group">
            <button id="eg-btn-reset" class="pill-btn" type="button">重洗题库</button>
            <button id="eg-btn-lottery" class="pill-btn active-tab" type="button">去抽奖</button>
          </div>
        </div>
        <div class="eg-wrap">
          <div class="paper-card eg-stage">
            <div class="eg-meta">
              <span class="rarity-badge rar-sr">${this.app.escapeHtml(q ? q.category || "脑洞猜猜" : "温馨提示")}</span>
              <span class="eg-progress tabular">${q ? `剩余 ${remaining} 题` : "题库为空"}</span>
            </div>
            <div class="eg-clue" id="eg-clue">${q ? this.app.escapeHtml(q.clue) : "请老师在配置端添加 Emoji 猜猜题"}</div>
            <div class="eg-hints" id="eg-hints">${hintHtml}</div>
            <div class="eg-answer-wrap ${this.revealed ? "is-revealed" : ""}" id="eg-answer-wrap">
              <div class="eg-answer-label">${this.revealed ? "答案揭晓" : "答案还藏着"}</div>
              <div class="eg-answer" id="eg-answer">${this.revealed ? this.app.escapeHtml(answer) : "？ ？ ？"}</div>
            </div>
            <div class="eg-actions">
              <button id="eg-btn-hint" class="btn-outline" type="button" ${!q || this.hintLevel >= 2 ? "disabled" : ""}>${this.hintLevel >= 2 ? "提示已全部显示" : `看提示 (${this.hintLevel + 1}/2)`}</button>
              <button id="eg-btn-reveal" class="btn-gold" type="button" ${!q ? "disabled" : ""}>${this.revealed ? "收起答案" : "揭晓答案"}</button>
              <button id="eg-btn-next" class="pill-btn" type="button">跳过 / 下一题 →</button>
            </div>
          </div>
          <div class="paper-card eg-tips">
            <h3>主持人小提示</h3>
            <p>先让全场观察 Emoji 的字面意思、谐音和数量，再决定要不要看提示。</p>
            <p>答案揭晓时，可以请猜对的同学说说自己的思路，脑洞往往比答案更有趣。</p>
            <p>“跳过 / 下一题”不会影响题库，只会把这道题放回下一轮重洗。</p>
          </div>
        </div>
      `;

      this.app.bindTap(this.container.querySelector("#eg-btn-lottery"), () => this.app.navigate("lottery"));
      this.app.bindTap(this.container.querySelector("#eg-btn-reset"), () => {
        window.AudioEngine.playTap();
        this.deck = this.app.shuffle(this.all);
        this._next(true);
      });
      this.app.bindTap(this.container.querySelector("#eg-btn-hint"), () => {
        if (!this.current || this.hintLevel >= 2) return;
        this.hintLevel += 1;
        window.AudioEngine.playTap();
        this.render();
      });
      this.app.bindTap(this.container.querySelector("#eg-btn-reveal"), () => {
        if (!this.current) return;
        this.revealed = !this.revealed;
        if (this.revealed) {
          window.AudioEngine.playCorrect();
          if (window.FX) window.FX.confetti(["#fae09b", "#d9a63c", "#8b46d9", "#fff8eb"], 42);
        } else {
          window.AudioEngine.playTap();
        }
        this.render();
      });
      this.app.bindTap(this.container.querySelector("#eg-btn-next"), () => {
        window.AudioEngine.playTap();
        this._next(true);
      });
    },
  };

  window.Games = window.Games || {};
  window.Games["emoji-guess"] = module;
})();
