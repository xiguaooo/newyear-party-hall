/* ============================================================
 * games/blessing-wall.js — 新年祈愿签 + 班级灯笼祝福墙
 * ============================================================ */
(function () {
  "use strict";

  const KEYWORDS = ["如愿", "上岸", "成长", "平安", "勇敢", "热爱", "好运", "闪闪发光", "从容", "团圆"];
  const COLORS = [
    { value: "#c82828", name: "朱红" },
    { value: "#d98d08", name: "琥珀" },
    { value: "#a3261f", name: "枫红" },
    { value: "#b47d1e", name: "暖金" },
    { value: "#2f8f5b", name: "青松" },
    { value: "#2b7de9", name: "霁蓝" },
    { value: "#8b46d9", name: "丁香" },
    { value: "#8f1f1f", name: "绛红" },
  ];

  const module = {
    container: null,
    app: null,
    tab: "lot",
    deck: [],
    currentPreset: "",
    currentKeyword: "",
    revealed: false,
    composing: false,
    revealTimer: null,

    mount(container, app) {
      this.container = container;
      this.app = app;
      this.tab = "lot";
      this.deck = app.shuffle(app.getWords().blessings_presets || []);
      this.currentPreset = "";
      this.currentKeyword = "";
      this.revealed = false;
      this.composing = false;
      this.render();
    },

    unmount() {
      clearTimeout(this.revealTimer);
      this.revealTimer = null;
      this.composing = false;
      this.container = null;
    },

    onConfigUpdate() {
      if (!this.container || this.composing) return;
      this.deck = this.app.shuffle(this.app.getWords().blessings_presets || []);
      this.render();
    },

    onEscape() {
      if (this.composing && this.container) {
        this.closeCompose();
        return true;
      }
      return false;
    },

    render() {
      const approved = this.app.getBlessings().filter((b) => b.approved);
      const pending = this.app.getPendingBlessings();
      this.container.innerHTML = `
        <div class="module-topbar">
          <div class="module-title">新年祈愿签 · 温暖收尾</div>
          <div class="topbar-group">
            <button id="bw-tab-lot" class="pill-btn ${this.tab === "lot" ? "active-tab" : ""}" type="button">抽祈愿签</button>
            <button id="bw-tab-wall" class="pill-btn ${this.tab === "wall" ? "active-tab" : ""}" type="button">班级祝福墙${approved.length ? ` (${approved.length})` : ""}</button>
            <button id="bw-btn-lottery" class="pill-btn active-tab" type="button">去抽奖</button>
          </div>
        </div>
        <div class="bw-wrap">
          <div class="bw-pending-bar ${pending ? "" : "hidden"}" id="bw-pending-bar">有 ${pending} 条现场祝福等待老师审核，通过后会自动出现在灯笼墙上。</div>
          ${this.tab === "lot" ? this._renderLot() : this._renderWall(approved, pending)}
        </div>
        ${this._renderCompose()}
      `;

      this.app.bindTap(this.container.querySelector("#bw-btn-lottery"), () => this.app.navigate("lottery"));
      this.app.bindTap(this.container.querySelector("#bw-tab-lot"), () => {
        this.tab = "lot";
        window.AudioEngine.playTap();
        this.render();
      });
      this.app.bindTap(this.container.querySelector("#bw-tab-wall"), () => {
        this.tab = "wall";
        window.AudioEngine.playTap();
        this.render();
      });
      if (this.tab === "lot") this._bindLot();
      else this._bindWall();
      this._bindCompose();
    },

    _renderLot() {
      return `
        <div class="bw-lot-layout">
          <div class="bw-lot-card ${this.revealed ? "is-revealed" : ""}" id="bw-lot-card">
            <div class="bw-lot-inner">
              <div class="bw-lot-face bw-lot-front">
                <div class="bw-cup" aria-hidden="true">
                  <span></span><span></span><span></span>
                </div>
                <div class="bw-lot-title">2027 好运签</div>
                <div class="bw-lot-sub">${this.revealed ? this.app.escapeHtml(this.currentKeyword) : "摇一摇，抽取属于今天的关键词与祝福"}</div>
              </div>
              <div class="bw-lot-face bw-lot-back">
                <div class="bw-lot-seal">${this.app.escapeHtml(this.currentKeyword || "如愿")}</div>
                <div class="bw-lot-keyword">2027 年度关键词</div>
                <div class="bw-lot-preset">${this.app.escapeHtml(this.currentPreset)}</div>
                <div class="bw-lot-footer">愿这份好运，陪你走过新的一年</div>
              </div>
            </div>
          </div>
          <div class="paper-card bw-lot-side">
            <h3>摇一支新年祈愿签</h3>
            <p>每一支签都藏着一句温暖的 2027 祝福。主持人可以请一位同学点击摇签，再把签上的话读给全班听。</p>
            <p>还可以到右侧「班级祝福墙」看看大家写下的心愿，或者现场写一条新的祝福，等老师审核后挂上灯笼墙。</p>
            <div class="bw-lot-actions">
              <button id="bw-btn-draw" class="btn-gold" type="button">${this.revealed ? "再摇一支" : "摇一支祈愿签"}</button>
              <button id="bw-btn-goto-wall" class="btn-outline" type="button">去祝福墙</button>
            </div>
            <div class="hint-text">签语来自词库中的“新年祈愿签预设”，老师可以在配置端随时更换。</div>
          </div>
        </div>
      `;
    },

    _renderWall(approved, pending) {
      const cards = approved.length
        ? approved
            .map((b) => {
              const color = /^#[0-9a-fA-F]{6}$/.test(String(b.color || "")) ? b.color : "#c82828";
              return `<article class="bw-card" style="--card-color:${color};">
                <div class="bw-card-key">${this.app.escapeHtml(b.keyword || "如愿")}</div>
                <p class="bw-card-content">${this.app.escapeHtml(b.content)}</p>
                <div class="bw-card-meta"><span>${this.app.escapeHtml(b.author || "匿名同学")}</span><span class="tabular">${this.app.escapeHtml((b.timestamp || "").slice(0, 16))}</span></div>
              </article>`;
            })
            .join("")
        : `<div class="paper-card bw-empty">
            <div class="seal-badge">等待点亮</div>
            <h3>灯笼墙还在等第一句祝福</h3>
            <p>点击“写一条祝福”写下心愿，老师审核通过后，它就会亮在这面墙上。</p>
            <button id="bw-btn-write-empty" class="btn-gold" type="button">写一条祝福</button>
          </div>`;

      return `
        <div class="paper-card bw-wall-head">
          <div>
            <h2>班级灯笼祝福墙</h2>
            <p class="hint-text">这里只展示已经审核通过的祝福${pending ? ` · 还有 ${pending} 条等待审核` : ""}</p>
          </div>
          <button id="bw-btn-write" class="btn-gold" type="button">写一条祝福</button>
        </div>
        <div class="bw-wall">${cards}</div>
      `;
    },

    _renderCompose() {
      return `
        <div id="bw-compose" class="overlay-modal hidden" role="dialog" aria-modal="true">
          <div class="modal-card bw-compose-card">
            <div class="modal-head">
              <h2 class="modal-title">写一条新年祝福</h2>
              <button id="bw-compose-close" class="pill-btn" type="button">取消</button>
            </div>
            <div class="form-grid">
              <label>你的名字 / 小组
                <input id="bw-input-author" class="text-input" type="text" maxlength="16" placeholder="例如：三班全员" />
              </label>
              <label>年度关键词
                <input id="bw-input-keyword" class="text-input" type="text" maxlength="6" placeholder="例如：上岸" />
              </label>
              <label class="span-2">祝福内容
                <textarea id="bw-input-content" class="text-input" rows="4" maxlength="120" placeholder="写下你想送给班级、老师或自己的 2027 祝福（最多 120 字）"></textarea>
              </label>
              <div class="span-2">
                <div class="field-label">选择卡片颜色</div>
                <div class="bw-color-row">
                  ${COLORS.map(
                    (c, idx) => `<label class="bw-color-option" style="--swatch:${c.value};">
                      <input type="radio" name="bw-color" value="${c.value}" ${idx === 0 ? "checked" : ""} />
                      <span class="bw-color-swatch"></span>
                      <span>${c.name}</span>
                    </label>`
                  ).join("")}
                </div>
              </div>
            </div>
            <div class="modal-actions">
              <button id="bw-compose-cancel" class="btn-outline" type="button">再想想</button>
              <button id="bw-compose-submit" class="btn-gold" type="button">提交给老师审核</button>
            </div>
            <div class="hint-text">提交后会先进入待审核状态，老师在配置端点击“大屏展示”后自动上墙。</div>
          </div>
        </div>
      `;
    },

    _bindLot() {
      this.app.bindTap(this.container.querySelector("#bw-btn-draw"), () => this.drawLot());
      this.app.bindTap(this.container.querySelector("#bw-btn-goto-wall"), () => {
        this.tab = "wall";
        window.AudioEngine.playTap();
        this.render();
      });
    },

    _bindWall() {
      const open = () => this.openCompose();
      this.app.bindTap(this.container.querySelector("#bw-btn-write"), open);
      this.app.bindTap(this.container.querySelector("#bw-btn-write-empty"), open);
    },

    _bindCompose() {
      this.app.bindTap(this.container.querySelector("#bw-compose-close"), () => this.closeCompose());
      this.app.bindTap(this.container.querySelector("#bw-compose-cancel"), () => this.closeCompose());
      this.app.bindTap(this.container.querySelector("#bw-compose-submit"), () => this.submitCompose());
    },

    drawLot() {
      const presets = this.app.getWords().blessings_presets || [];
      if (!presets.length) {
        this.app.toast("祈愿签词库为空，请老师在配置端添加预设", true);
        return;
      }
      if (!this.deck.length) this.deck = this.app.shuffle(presets);
      clearTimeout(this.revealTimer);
      this.revealed = false;
      this.render();
      const card = this.container?.querySelector("#bw-lot-card");
      if (card) {
        card.classList.add("is-shaking");
        window.AudioEngine.playTap();
      }
      this.revealTimer = setTimeout(() => {
        if (!this.container) return;
        this.currentPreset = this.deck.pop() || presets[Math.floor(Math.random() * presets.length)];
        this.currentKeyword = KEYWORDS[Math.floor(Math.random() * KEYWORDS.length)];
        this.revealed = true;
        window.AudioEngine.playCardFlip();
        if (window.FX) window.FX.confetti(["#fae09b", "#d9a63c", "#c82828", "#fff8eb"], 42);
        this.render();
      }, 480);
    },

    openCompose() {
      if (!this.container) return;
      this.composing = true;
      const box = this.container.querySelector("#bw-compose");
      if (!box) return;
      box.classList.remove("hidden");
      const author = this.container.querySelector("#bw-input-author");
      const keyword = this.container.querySelector("#bw-input-keyword");
      const content = this.container.querySelector("#bw-input-content");
      if (author) author.value = "";
      if (keyword) keyword.value = "";
      if (content) content.value = "";
      setTimeout(() => author?.focus({ preventScroll: true }), 30);
      window.AudioEngine.playTap();
    },

    closeCompose() {
      this.composing = false;
      this.container?.querySelector("#bw-compose")?.classList.add("hidden");
    },

    async submitCompose() {
      if (!this.container) return;
      const author = this.container.querySelector("#bw-input-author")?.value.trim() || "";
      const keyword = this.container.querySelector("#bw-input-keyword")?.value.trim() || "";
      const content = this.container.querySelector("#bw-input-content")?.value.trim() || "";
      const color = this.container.querySelector('input[name="bw-color"]:checked')?.value || "#c82828";
      if (!content) {
        this.app.toast("先写下祝福内容再提交", true);
        return;
      }
      const btn = this.container.querySelector("#bw-compose-submit");
      if (btn) btn.disabled = true;
      try {
        await this.app.addBlessing({ author, content, keyword, color });
        this.composing = false;
        this.tab = "wall";
        window.AudioEngine.playCorrect();
        this.app.toast("祝福已提交，等待老师审核后点亮灯笼墙", false);
        this.render();
      } catch (err) {
        this.app.toast(`提交失败：${err}`, true);
        if (btn) btn.disabled = false;
      }
    },
  };

  window.Games = window.Games || {};
  window.Games["blessing-wall"] = module;
})();
