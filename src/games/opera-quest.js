/* games/opera-quest.js — 梨园闯关（剧种、行当、唱词接句与名剧导赏） */
(function () {
  "use strict";

  const module = {
    container: null, app: null,
    mode: "all", deck: [], current: null, showAnswer: false, picked: -1,
    teams: [{ name: "梅派队", score: 0 }, { name: "程派队", score: 0 }, { name: "荀派队", score: 0 }, { name: "尚派队", score: 0 }],
    solved: 0, showGuide: false,

    mount(container, app) {
      this.container = container; this.app = app;
      this.showAnswer = false; this.picked = -1;
      if (!this.teams) this.teams = [{ name: "梅派队", score: 0 }, { name: "程派队", score: 0 }, { name: "荀派队", score: 0 }, { name: "尚派队", score: 0 }];
      this._refill();
      this._next(false);
      this.render();
    },

    unmount() { this.container = null; },

    _bank() {
      const OD = window.OperaData || { quiz: [], lyricsFinish: [], operas: [] };
      const quiz = (OD.quiz || []).map((q) => ({ q: q.q, options: q.options.slice(), answer: q.answer, cat: q.cat, explain: `正确答案：${q.options[q.answer]}` }));
      (OD.lyricsFinish || []).forEach((l) => {
        const others = OD.lyricsFinish.filter((x) => x.next !== l.next).map((x) => x.next);
        const opts = [l.next, ...appShuffleOthers(others, 3)].slice(0, 4);
        // shuffle options
        const withIdx = opts.map((t, i) => ({ t, correct: i === 0 }));
        for (let i = withIdx.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [withIdx[i], withIdx[j]] = [withIdx[j], withIdx[i]]; }
        quiz.push({
          q: `唱词接句：「${l.prev}」下一句是？`,
          options: withIdx.map((x) => x.t),
          answer: withIdx.findIndex((x) => x.correct),
          cat: "唱词接句",
          explain: `出自${l.source}：「${l.prev}${l.next}」`,
        });
      });
      return quiz;
    },

    _refill() {
      const all = this._bank();
      const filtered = this.mode === "all" ? all : all.filter((q) => q.cat === this.mode);
      this.deck = this.app.shuffle(filtered.length ? filtered : all);
    },

    _next(renderNow = true) {
      if (!this.deck.length) this._refill();
      this.current = this.deck.pop() || null;
      this.showAnswer = false; this.picked = -1;
      if (renderNow) this.render();
    },

    render() {
      if (!this.container) return;
      const esc = (s) => this.app.escapeHtml(s);
      const q = this.current;
      const OD = window.OperaData || { operas: [], rolesInfo: [] };
      this.container.innerHTML = `
        <div class="module-topbar">
          <div class="module-title">梨园闯关 · 粉墨春秋</div>
          <div class="topbar-group">
            <select id="oq-mode" class="pill-btn" aria-label="题目分类">
              ${[["all", "全部题型"], ["唱词识剧", "唱词识剧"], ["唱词接句", "唱词接句"], ["脸谱知识", "脸谱知识"], ["剧种识别", "剧种识别"], ["行当知识", "行当知识"], ["剧目故事", "剧目故事"]].map(([v, l]) => `<option value="${v}" ${this.mode === v ? "selected" : ""}>${l}</option>`).join("")}
            </select>
            <button id="oq-guide" class="pill-btn ${this.showGuide ? "active-tab" : ""}" type="button">名剧与行当图鉴</button>
            <button id="oq-skip" class="pill-btn" type="button">换一题</button>
          </div>
        </div>
        <div class="qs-layout" style="flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1fr) 270px;gap:18px;">
          <div class="paper-card qs-main" style="display:flex;flex-direction:column;justify-content:space-between;padding:22px 28px;">
            ${q ? `
              <div>
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;"><span class="opera-tag">${esc(q.cat)}</span><span class="hint-text">已闯关 ${this.solved} 题</span></div>
                <div class="qs-question" style="margin-bottom:24px;">${esc(q.q)}</div>
                <div class="opt-grid">
                  ${q.options.map((opt, i) => {
                    let cls = "";
                    if (this.showAnswer && i === q.answer) cls = "correct";
                    else if (this.picked === i && i !== q.answer) cls = "wrong";
                    return `<button class="opt-btn ${cls}" data-oq-opt="${i}" type="button" ${this.showAnswer ? "disabled" : ""}>${["A", "B", "C", "D"][i]}. ${esc(opt)}</button>`;
                  }).join("")}
                </div>
              </div>
              <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:18px;flex-wrap:wrap;">
                <span class="hint-text">${this.showAnswer ? esc(q.explain || "") : "可先让全场抢答，或点击选项直接判定"}</span>
                <button id="oq-reveal" class="btn-gold" type="button">${this.showAnswer ? "下一题 →" : "揭晓答案"}</button>
              </div>
            ` : '<p class="hint-text">题库为空</p>'}
          </div>
          <div style="display:flex;flex-direction:column;gap:12px;min-height:0;overflow-y:auto;">
            ${this.teams.map((t, i) => `<div class="paper-card" style="padding:12px 14px;display:flex;flex-direction:column;gap:8px;">
              <div style="display:flex;justify-content:space-between;align-items:center;font-weight:900;color:var(--ink-main);">
                <span>${esc(t.name)}</span><span style="font-size:1.6rem;color:#a8201b;" data-oq-score="${i}">${t.score}</span>
              </div>
              <div style="display:flex;gap:6px;">
                <button class="btn-gold" data-oq-add="${i}" type="button" style="flex:1;min-height:40px;padding:6px;">答对 +10</button>
                <button class="pill-btn" data-oq-minus="${i}" type="button">-10</button>
              </div>
            </div>`).join("")}
          </div>
        </div>
        ${this.showGuide ? `<div class="overlay-modal" id="oq-guide-modal" style="z-index:50;">
          <div class="modal-card wide" style="width:min(95vw,1160px);max-height:88vh;overflow-y:auto;text-align:left;">
            <div class="modal-head"><h3 class="modal-title">生旦净丑 · 20 出名剧导赏速查</h3><button class="pill-btn" id="oq-guide-close" type="button">关闭</button></div>
            <div class="opt-grid" style="grid-template-columns:repeat(4,1fr);margin-bottom:16px;">
              ${(OD.rolesInfo || []).map((r) => `<div style="background:#fff7e6;border:1px solid #e3c78f;border-radius:12px;padding:10px;">
                <div style="font-size:1.8rem;font-weight:900;color:${r.color};">${r.name} <small style="font-size:0.8rem;">${esc(r.sub)}</small></div>
                <div style="font-size:0.82rem;color:#5e3a2e;line-height:1.45;margin:4px 0;">${esc(r.desc)}</div>
                <div style="font-size:0.8rem;font-weight:800;color:#a8201b;">${esc(r.example)}</div>
              </div>`).join("")}
            </div>
            <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;">
              ${(OD.operas || []).map((o) => `<div style="background:#fffaf0;border:1px solid #ecd3a6;border-radius:10px;padding:10px;">
                <div style="font-weight:900;color:#8d1b18;font-size:1.02rem;">《${esc(o.name)}》 <small style="font-size:0.75rem;color:#9c6b3c;">${esc(o.genre)}</small></div>
                <div style="font-size:0.78rem;color:#7b4a3b;margin:2px 0;">名段：${esc(o.aria)} · ${esc(o.role)}</div>
                <div style="font-size:0.84rem;color:#3d1a14;font-weight:700;margin:4px 0;">“${esc(o.lyric)}”</div>
                <div style="font-size:0.78rem;color:#6b4638;line-height:1.4;">${esc(o.highlight)}</div>
              </div>`).join("")}
            </div>
          </div>
        </div>` : ""}
      `;
      this.app.bindTap(this.container.querySelector("#oq-mode") || null, () => {});
      this.container.querySelector("#oq-mode")?.addEventListener("change", (e) => {
        this.mode = e.target.value; this._refill(); this._next();
      });
      this.app.bindTap(this.container.querySelector("#oq-skip"), () => { window.AudioEngine.playCardFlip?.() || window.AudioEngine.playTap(); this._next(); });
      this.app.bindTap(this.container.querySelector("#oq-guide"), () => { this.showGuide = !this.showGuide; this.render(); });
      this.app.bindTap(this.container.querySelector("#oq-guide-close"), () => { this.showGuide = false; this.render(); });
      this.container.querySelector("#oq-guide-modal")?.addEventListener("click", (e) => { if (e.target.id === "oq-guide-modal") { this.showGuide = false; this.render(); } });
      this.app.bindTap(this.container.querySelector("#oq-reveal"), () => {
        if (this.showAnswer) { this._next(); return; }
        this.showAnswer = true;
        window.AudioEngine.playCardFlip?.() || window.AudioEngine.playTap();
        this.render();
      });
      this.container.querySelectorAll("[data-oq-opt]").forEach((btn) => {
        this.app.bindTap(btn, () => {
          const idx = Number(btn.dataset.oqOpt);
          this.picked = idx; this.showAnswer = true;
          if (idx === q.answer) {
            window.AudioEngine.playCorrect();
            this.app.triggerShake("light");
            if (window.FX) window.FX.burst(window.innerWidth * 0.45, window.innerHeight * 0.42, ["#fae09b", "#ff5a4f", "#ffd166"], 40);
            this.app.toast("回答正确！点击右侧队伍「答对 +10」记分", false);
          } else {
            window.AudioEngine.playWrong();
          }
          this.render();
        });
      });
      this.container.querySelectorAll("[data-oq-add]").forEach((btn) => this.app.bindTap(btn, () => {
        const i = Number(btn.dataset.oqAdd); this.teams[i].score += 10; this.solved += 1;
        window.AudioEngine.playCorrect(); this.render();
      }));
      this.container.querySelectorAll("[data-oq-minus]").forEach((btn) => this.app.bindTap(btn, () => {
        const i = Number(btn.dataset.oqMinus); this.teams[i].score = Math.max(0, this.teams[i].score - 10); this.render();
      }));
    },
  };

  function appShuffleOthers(arr, n) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a.slice(0, n);
  }

  window.Games = window.Games || {};
  window.Games["opera-quest"] = module;
})();
