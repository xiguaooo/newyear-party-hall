/* games/lantern-riddle.js — 灯谜夺彩（内置扩充题库 + AI 现场出灯谜 + 顺手多队记分） */
(function () {
  "use strict";

  const LS_KEY = "nph.lanternRiddle.teams.v1";
  const TEAM_COLORS = ["#c92c20", "#d69b2b", "#247a68", "#7046b8"];
  const SOURCES = [
    { id: "all", label: "综合灯谜库（原库 + 扩充 + AI）" },
    { id: "classic", label: "传统字谜 / 成语类" },
    { id: "animal", label: "动物植物谜" },
    { id: "life", label: "生活用品与自然谜" },
    { id: "newyear", label: "新年民俗与趣味" },
  ];
  const AI_THEMES = ["新年喜庆", "校园学习", "动物萌趣", "字谜烧脑", "八上知识跨界灯谜"];

  function lsGet() {
    try {
      const raw = window.localStorage.getItem(LS_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_e) { return null; }
  }
  function lsSet(obj) {
    try { window.localStorage.setItem(LS_KEY, JSON.stringify(obj)); } catch (_e) {}
  }

  const module = {
    container: null,
    app: null,
    lanterns: [],
    activeIdx: -1,
    hintLevel: 0,
    revealed: false,
    teams: [
      { name: "红队", score: 0, color: "#c92c20" },
      { name: "金队", score: 0, color: "#d69b2b" },
      { name: "青队", score: 0, color: "#247a68" },
      { name: "紫队", score: 0, color: "#7046b8" },
    ],
    history: [],
    stepMode: "10", // "10" | "20" | "custom"
    customStep: 20,
    sourceFilter: "all",
    lanternCount: 16,
    aiTheme: "新年喜庆",
    aiCount: 16,
    aiRiddles: [],
    aiBusy: false,
    aiStatus: null, // { type: "info"|"ok"|"error"|"busy", text }
    seenAnswers: null, // Set，本局已出过的谜底
    _aiToken: 0,

    mount(container, app) {
      this.container = container;
      this.app = app;
      this.activeIdx = -1;
      this.hintLevel = 0;
      this.revealed = false;
      this.aiBusy = false;
      this._aiToken += 1;
      this.seenAnswers = new Set();
      this.history = [];
      this._loadBoard();
      this._deal();
      this.render();
    },

    unmount() {
      this._aiToken += 1;
      this.container = null;
      this.app = null;
    },

    _loadBoard() {
      const s = lsGet();
      if (!s) return;
      if (Array.isArray(s.names)) {
        this.teams.forEach((t, i) => {
          if (s.names[i]) t.name = String(s.names[i]).slice(0, 8);
        });
      }
      if (Array.isArray(s.scores)) {
        this.teams.forEach((t, i) => {
          if (Number.isFinite(Number(s.scores[i]))) t.score = Number(s.scores[i]);
        });
      }
      if (s.stepMode === "10" || s.stepMode === "20" || s.stepMode === "custom") this.stepMode = s.stepMode;
      if (Number(s.customStep) > 0 && Number(s.customStep) <= 999) this.customStep = Number(s.customStep);
    },

    _saveBoard() {
      lsSet({
        names: this.teams.map((t) => t.name),
        scores: this.teams.map((t) => t.score),
        stepMode: this.stepMode,
        customStep: this.customStep,
      });
    },

    _step() {
      if (this.stepMode === "custom") {
        const v = Math.round(Number(this.customStep) || 10);
        return Math.max(1, Math.min(999, v));
      }
      return Number(this.stepMode) || 10;
    },

    _guessKind(item) {
      const r = String(item.r || "");
      if (r.includes("打一字")) return "字谜";
      if (/打一成语|打成语/.test(r)) return "成语";
      if (/打一动物|打一昆虫|打一禽|打一小动物/.test(r)) return "动物";
      if (/打一植物|打一水果|打一蔬菜/.test(r)) return "植物";
      if (/打一自然/.test(r)) return "自然";
      if (/民俗|节日|春节|元宵|元旦|新年/.test(r)) return "民俗";
      return "用品";
    },

    _buildPool() {
      const orig = (window.OperaData && window.OperaData.riddles) || [];
      const extra = (window.LanternExtraBank && window.LanternExtraBank.riddles) || [];
      const all = [];
      const seenA = new Set();
      const seenR = new Set();
      const push = (it, originTag) => {
        if (!it || !it.r || !it.a) return;
        const r = String(it.r).trim();
        let a = String(it.a).trim();
        const h = String(it.h || "结合谜面字面展开联想").trim();
        // 清理个别带多重备选的答案，避免大屏揭晓含糊
        if (!a || a.includes(" / ") || a.includes("（或")) return;
        a = a.replace(/[。.]$/, "");
        if (seenA.has(a) || seenR.has(r)) return;
        seenA.add(a);
        seenR.add(r);
        const kind = it.kind || this._guessKind({ r, a });
        all.push({ r, a, h, kind, originTag });
      };

      orig.forEach((it) => push(it, "classic"));
      extra.forEach((it) => push(it, "extra"));
      (this.aiRiddles || []).forEach((it) => push(it, "ai"));

      const f = this.sourceFilter;
      return all.filter((it) => {
        if (f === "all") return true;
        if (f === "classic") return it.kind === "字谜" || it.kind === "成语" || /打一成语/.test(it.r);
        if (f === "animal") return it.kind === "动物" || it.kind === "植物";
        if (f === "life") return it.kind === "用品" || it.kind === "自然" || it.kind === "科普";
        if (f === "newyear") return it.kind === "民俗" || it.kind === "谐音" || /春节|元宵|新年|新春|福|岁/.test(it.r);
        return true;
      });
    },

    _deal(preferNew) {
      const pool = this._buildPool();
      const count = this.lanternCount;
      if (!pool.length) {
        this.lanterns = [];
        this.activeIdx = -1;
        return;
      }
      if (!this.seenAnswers) this.seenAnswers = new Set();
      const chosen = [];
      const usedA = new Set();

      // 优先插入刚生成的 AI 灯谜，让老师立刻在花灯墙上看到新题
      if (Array.isArray(preferNew) && preferNew.length) {
        for (const item of preferNew) {
          if (chosen.length >= count) break;
          if (!usedA.has(item.a) && !item.a.includes(" / ") && !item.a.includes("（或")) {
            chosen.push(item);
            usedA.add(item.a);
          }
        }
      }

      let fresh = pool.filter((x) => !this.seenAnswers.has(x.a) && !usedA.has(x.a));
      // 未出过的灯谜不够一整批时：开启新一轮循环，只避开当前灯墙上未解出的谜底
      if (fresh.length < count - chosen.length) {
        this.seenAnswers = new Set(this.lanterns.filter((l) => !l.solved).map((l) => l.a));
        fresh = pool.filter((x) => !this.seenAnswers.has(x.a) && !usedA.has(x.a));
      }
      if (fresh.length < count - chosen.length) {
        // 极端情况下（题库本身很少）允许重复兜底，仍保证本批内部谜底不重复
        const restPool = pool.filter((x) => !usedA.has(x.a));
        fresh = fresh.concat(this.app.shuffle(restPool));
      }

      for (const item of this.app.shuffle(fresh)) {
        if (chosen.length >= count) break;
        if (usedA.has(item.a)) continue;
        chosen.push(item);
        usedA.add(item.a);
      }

      chosen.forEach((it) => this.seenAnswers.add(it.a));
      this.lanterns = this.app.shuffle(chosen).map((it) => ({ ...it, solved: false }));
      this.activeIdx = -1;
      this.hintLevel = 0;
      this.revealed = false;
    },

    render() {
      if (!this.container) return;
      const esc = (s) => this.app.escapeHtml(s);
      const cur = this.activeIdx >= 0 ? this.lanterns[this.activeIdx] : null;
      const solvedCount = this.lanterns.filter((l) => l.solved).length;
      const step = this._step();
      const srcOpts = SOURCES.map((s) => `<option value="${s.id}" ${this.sourceFilter === s.id ? "selected" : ""}>${esc(s.label)}</option>`).join("");
      const cntOpts = [12, 16, 24].map((n) => `<option value="${n}" ${this.lanternCount === n ? "selected" : ""}>${n} 盏</option>`).join("");
      const themeOpts = AI_THEMES.map((t) => `<option value="${esc(t)}" ${this.aiTheme === t ? "selected" : ""}>${esc(t)}</option>`).join("");
      const aiCntOpts = [8, 16, 24].map((n) => `<option value="${n}" ${this.aiCount === n ? "selected" : ""}>${n} 题</option>`).join("");
      const stepOpts = [
        `<option value="10" ${this.stepMode === "10" ? "selected" : ""}>10 分</option>`,
        `<option value="20" ${this.stepMode === "20" ? "selected" : ""}>20 分</option>`,
        `<option value="custom" ${this.stepMode === "custom" ? "selected" : ""}>自定义</option>`,
      ].join("");

      this.container.innerHTML = `
        <div class="module-topbar">
          <div class="module-title">灯谜夺彩 · 花灯闹岁</div>
          <div class="topbar-group">
            <span class="pill-btn" style="pointer-events:none;">已点亮 ${solvedCount} / ${this.lanterns.length} 盏</span>
            <button id="lr-redeal" class="pill-btn" type="button">换一批花灯（内置）</button>
          </div>
        </div>

        <div class="lr-root">
          <div class="paper-card lr-toolbar">
            <div class="lr-tool-group">
              <label class="lr-label">题库来源 <select id="lr-source">${srcOpts}</select></label>
              <label class="lr-label">花灯数量 <select id="lr-count">${cntOpts}</select></label>
            </div>
            <div class="lr-tool-group">
              <label class="lr-label">AI 主题 <select id="lr-ai-theme">${themeOpts}</select></label>
              <label class="lr-label">数量 <select id="lr-ai-count">${aiCntOpts}</select></label>
              <button id="lr-ai-btn" class="qs-btn qs-btn-gold" type="button" ${this.aiBusy ? "disabled" : ""}>${this.aiBusy ? "⏳ AI 构思灯谜中…" : "✨ AI 现场出灯谜"}</button>
            </div>
          </div>

          ${this.aiStatus ? `
            <div class="lr-ai-status ${this.aiStatus.type === "error" ? "is-error" : this.aiStatus.type === "busy" ? "is-busy" : ""}" role="status" style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
              <span>${esc(this.aiStatus.text)}</span>
              ${this.aiStatus.type === "error" ? `<button id="lr-ai-fallback" class="qs-btn" type="button">AI 不可用？一键换一批内置新灯</button>` : ""}
            </div>
          ` : ""}

          <div class="paper-card lr-score-strip">
            <div class="lr-teams-wrap">
              ${this.teams.map((t, i) => `
                <div class="lr-team-chip">
                  <input class="lr-team-input" data-lr-tname="${i}" maxlength="8" value="${esc(t.name)}" aria-label="第 ${i + 1} 队队名" style="color:${t.color};" />
                  <span class="lr-team-num tabular" data-lr-tscore="${i}">${t.score}</span>
                  <button class="lr-chip-btn" data-lr-tminus="${i}" type="button" title="减 ${step} 分" aria-label="${esc(t.name)}减 ${step} 分">−</button>
                  <button class="lr-chip-btn" data-lr-tplus="${i}" type="button" title="加 ${step} 分" aria-label="${esc(t.name)}加 ${step} 分">＋</button>
                </div>
              `).join("")}
            </div>
            <div class="lr-tool-group">
              <label class="lr-label">夺彩分值 <select id="lr-step-mode" aria-label="夺彩分值步长">${stepOpts}</select></label>
              ${this.stepMode === "custom" ? `<input id="lr-custom-step" class="lr-mini-input" type="number" min="1" max="999" value="${this.customStep}" aria-label="自定义夺彩分值" />` : ""}
              <button id="lr-undo" class="qs-btn" type="button" ${this.history.length ? "" : "disabled"}>↩ 撤销上一步记分</button>
              <span class="hint-text" style="font-size:0.8rem;">点击花灯开谜面 · 揭晓后点队伍夺彩 +${step} 分</span>
            </div>
          </div>

          <div class="lr-grid-wrap">
            <div class="lantern-grid lr-grid lr-count-${this.lanternCount}">
              ${this.lanterns.map((l, i) => `
                <button class="riddle-lantern ${l.solved ? "solved" : ""}" data-lr="${i}" type="button">
                  <div style="font-size:0.78rem;letter-spacing:0.16em;opacity:0.85;">第 ${i + 1} 盏 · ${l.solved ? "已猜中" : "待点亮"}${l.originTag === "ai" ? " · AI" : ""}</div>
                  <div style="font-size:${this.lanternCount === 24 ? "clamp(0.95rem,1.1vw,1.12rem)" : "clamp(1rem,1.25vw,1.22rem)"};margin-top:6px;line-height:1.4;">${l.solved ? "🏮 " + esc(l.a) : "灯谜待解"}</div>
                  <div style="font-size:0.78rem;opacity:0.82;margin-top:6px;">${l.solved ? "福气已收" : "点击开灯 →"}</div>
                </button>
              `).join("")}
            </div>
          </div>
        </div>

        ${cur ? `
          <div class="overlay-modal" id="lr-modal" style="z-index:50;">
            <div class="modal-card wide" style="width:min(94vw,900px);max-height:88vh;overflow-y:auto;">
              <div class="modal-head">
                <span class="seal-badge">第 ${this.activeIdx + 1} 号花灯谜题${cur.originTag === "ai" ? "（AI 出题）" : ""}</span>
                <button class="pill-btn" id="lr-close" type="button">合上灯笼 (Esc)</button>
              </div>
              <div style="padding:20px 18px;">
                <div class="big-stage-prompt" style="text-align:center;margin-bottom:20px;white-space:pre-line;word-break:break-word;">${esc(cur.r)}</div>
                ${this.hintLevel >= 1 ? `<div style="font-size:1.2rem;color:#7e3b1f;margin-bottom:10px;font-weight:700;">💡 提示：${esc(cur.h || "结合字面拆字或谐音联想")}</div>` : ""}
                ${this.revealed ? `<div class="ai-output-box" style="text-align:center;font-size:clamp(1.5rem,2.6vw,2.2rem);min-height:0;padding:16px;margin-bottom:16px;color:#9c1f1b;word-break:break-word;">谜底：${esc(cur.a)}</div>` : ""}
                <div class="modal-actions" style="flex-wrap:wrap;justify-content:center;gap:10px;">
                  <button class="btn-outline" id="lr-hint" type="button" style="color:#7e1717;border-color:#cfa051;background:#f5e3bf;" ${this.hintLevel >= 1 || !cur.h ? "disabled" : ""}>看一句提示</button>
                  <button class="btn-outline" id="lr-reveal" type="button" style="color:#7e1717;border-color:#cfa051;background:#f5e3bf;" ${this.revealed ? "disabled" : ""}>揭晓谜底</button>
                </div>
                ${this.revealed ? `
                  <div style="margin-top:16px;">
                    <p style="text-align:center;color:var(--ink-muted);font-weight:800;margin-bottom:10px;">谁猜中了？点击队伍为本盏灯夺彩（+${step} 分）：</p>
                    <div class="lr-win-grid">
                      ${this.teams.map((t, ti) => `<button class="btn-gold" data-lr-win="${ti}" type="button">🏮 ${esc(t.name)} +${step}</button>`).join("")}
                    </div>
                  </div>
                ` : ""}
              </div>
            </div>
          </div>
        ` : ""}
      `;

      this._bindEvents();
    },

    _bindEvents() {
      const root = this.container;

      root.querySelectorAll("[data-lr]").forEach((b) => this.app.bindTap(b, () => {
        const idx = Number(b.dataset.lr);
        if (!this.lanterns[idx]) return;
        this.activeIdx = idx;
        this.hintLevel = 0;
        this.revealed = false;
        if (window.AudioEngine && window.AudioEngine.playCardFlip) window.AudioEngine.playCardFlip();
        else window.AudioEngine?.playTap?.();
        this.render();
      }));

      this.app.bindTap(root.querySelector("#lr-redeal"), () => {
        window.AudioEngine?.playTap?.();
        this._deal();
        this.render();
        this.app.toast("已换一批内置/混合新花灯（自动避开本局已出过的谜底）", false);
      });

      const srcSel = root.querySelector("#lr-source");
      srcSel?.addEventListener("change", () => {
        this.sourceFilter = srcSel.value;
        window.AudioEngine?.playTap?.();
        this._deal();
        this.render();
      });

      const cntSel = root.querySelector("#lr-count");
      cntSel?.addEventListener("change", () => {
        this.lanternCount = Number(cntSel.value) || 16;
        window.AudioEngine?.playTap?.();
        this._deal();
        this.render();
      });

      const themeSel = root.querySelector("#lr-ai-theme");
      themeSel?.addEventListener("change", () => { this.aiTheme = themeSel.value; });

      const aiCntSel = root.querySelector("#lr-ai-count");
      aiCntSel?.addEventListener("change", () => { this.aiCount = Number(aiCntSel.value) || 16; });

      this.app.bindTap(root.querySelector("#lr-ai-btn"), () => this.generateAiRiddles());
      this.app.bindTap(root.querySelector("#lr-ai-fallback"), () => {
        window.AudioEngine?.playTap?.();
        this._deal();
        this.render();
        this.app.toast("已换上一批内置新花灯", false);
      });

      root.querySelectorAll("[data-lr-tname]").forEach((inp) => {
        inp.addEventListener("input", () => {
          const i = Number(inp.dataset.lrTname);
          if (!this.teams[i]) return;
          this.teams[i].name = inp.value.slice(0, 8) || `第${i + 1}队`;
          this._saveBoard();
          root.querySelectorAll("[data-lr-win]").forEach((btn) => {
            const ti = Number(btn.dataset.lrWin);
            if (this.teams[ti]) btn.textContent = `🏮 ${this.teams[ti].name} +${this._step()}`;
          });
        });
      });
      root.querySelectorAll("[data-lr-tminus]").forEach((btn) => {
        this.app.bindTap(btn, () => this._changeTeamScore(Number(btn.dataset.lrTminus), -this._step(), false));
      });
      root.querySelectorAll("[data-lr-tplus]").forEach((btn) => {
        this.app.bindTap(btn, () => this._changeTeamScore(Number(btn.dataset.lrTplus), this._step(), false));
      });

      root.querySelector("#lr-step-mode")?.addEventListener("change", (e) => {
        this.stepMode = e.target.value;
        this._saveBoard();
        this.render();
      });
      root.querySelector("#lr-custom-step")?.addEventListener("change", (e) => {
        this.customStep = Math.max(1, Math.min(999, Math.round(Number(e.target.value) || 10)));
        this._saveBoard();
        this.render();
      });

      this.app.bindTap(root.querySelector("#lr-undo"), () => {
        if (!this.history.length) {
          this.app.toast("暂无可撤销的记分", false);
          return;
        }
        const prev = this.history.pop();
        this.teams.forEach((t, i) => { t.score = prev[i]; });
        this._saveBoard();
        window.AudioEngine?.playTap?.();
        this.render();
        this.app.toast("已撤销上一步记分", false);
      });

      // 灯谜弹窗
      this.app.bindTap(root.querySelector("#lr-close"), () => { this.activeIdx = -1; this.render(); });
      root.querySelector("#lr-modal")?.addEventListener("click", (e) => {
        if (e.target && e.target.id === "lr-modal") { this.activeIdx = -1; this.render(); }
      });
      this.app.bindTap(root.querySelector("#lr-hint"), () => { this.hintLevel = 1; window.AudioEngine?.playTap?.(); this.render(); });
      this.app.bindTap(root.querySelector("#lr-reveal"), () => { this.revealed = true; window.AudioEngine?.playAnnouncerChime?.(); this.render(); });
      root.querySelectorAll("[data-lr-win]").forEach((b) => this.app.bindTap(b, () => {
        const ti = Number(b.dataset.lrWin);
        if (this.teams[ti]) this._changeTeamScore(ti, this._step(), true);
      }));
    },

    _changeTeamScore(ti, delta, fromLantern) {
      const team = this.teams[ti];
      if (!team) return;
      this.history.push(this.teams.map((t) => t.score));
      if (this.history.length > 30) this.history.shift();
      team.score += delta;
      this._saveBoard();

      if (fromLantern) {
        const cur = this.lanterns[this.activeIdx];
        if (cur) cur.solved = true;
        this.activeIdx = -1;
        this.hintLevel = 0;
        this.revealed = false;
      }
      if (delta >= 0) {
        window.AudioEngine?.playCorrect?.();
        try { window.FX?.celebrate?.("R", { x: window.innerWidth * 0.5, y: window.innerHeight * 0.45, shake: false }); } catch (_e) {}
      } else {
        window.AudioEngine?.playWrong?.();
      }
      this.render();
    },

    onEscape() {
      if (this.activeIdx >= 0) {
        this.activeIdx = -1;
        if (this.container) this.render();
        return true;
      }
      return false;
    },

    // ==================== AI 现场出灯谜 ====================
    async generateAiRiddles() {
      if (this.aiBusy) return;

      if (!(window.LLMHelper && window.LLMHelper.isEnabled(this.app))) {
        this.aiStatus = {
          type: "error",
          text: "AI 灯谜未启用：DeepSeek 大模型开关未开启或 LLMHelper 未加载。没有自动用离线灯谜冒充 AI 结果，您可点右侧按钮一键换内置新灯。",
        };
        this.app.toast("AI 未启用，可在主持人设置中开启 DeepSeek，或点「一键换内置新灯」", true);
        this.render();
        return;
      }

      this.aiBusy = true;
      const token = ++this._aiToken;
      this.aiStatus = { type: "busy", text: `AI 正在以「${this.aiTheme}」主题创作 ${this.aiCount} 条灯谜，请稍候…` };
      this.render();

      const themePrompts = {
        新年喜庆: "围绕春节、元旦、花灯、鞭炮、春联、福字、饺子汤圆、生肖马/团圆、喜庆祝福等意象出灯谜，热闹喜庆、年味十足。",
        校园学习: "围绕教室、课本、文具、老师同学日常、读书求知、运动校园生活出灯谜，轻松幽默、积极向上，绝不低俗或贬低他人。",
        动物萌趣: "出可爱的动物类谜语（哺乳动物、鸟类、昆虫、水生动物均可），抓外形与习性特点，谜面朗朗上口、形象生动。",
        字谜烧脑: "出汉字字谜（拆字、会意、离合、半字法等），难度中等偏巧思，谜底必须是常见规范汉字（初中生都认识），提示里简要说明拆字思路。",
        八上知识跨界灯谜: "出八年级上册跨学科知识灯谜：可把古诗词意象（如《使至塞上》大漠孤烟、长江黄河）、全等三角形/对称、物理声光现象（如音色、平面镜成像、凸透镜）、历史事件人物（如林则徐虎门销烟相关、甲午等正面形象）、生物动物类群特征融入灯谜；注意谜底仍须是通俗好猜的词语/名称/汉字，不可出只有标准学术长句才能答的偏题，并在 h 提示里点一下知识关联。",
      };

      const existingAnswers = new Set(this._buildPool().map((x) => x.a));

      try {
        const res = await window.LLMHelper.chat((cmd, args) => this.app.invoke(cmd, args), {
          system: "你是元宵灯谜大师与初中班会游戏出题官。灯谜谜面生动押韵或巧拆字形，谜底唯一明确（2-8字常见词语或1个汉字，绝不写多个备选答案，不带斜杠或“或”字），提示一句精炼巧妙。你只输出严格合法的 JSON，不输出解释或 Markdown 代码块。",
          prompt: `请现场创作 ${this.aiCount} 条适合初中班级元旦晚会大屏竞猜的优质灯谜。
【主题】${this.aiTheme}
${themePrompts[this.aiTheme] || themePrompts.新年喜庆}

【硬性要求】
1. 每条必须包含：r（谜面，结尾注明打一字/打一成语/打一动物/打一物等提示类别）、a（谜底，唯一、简短明确）、h（一句引导性提示）；
2. 谜底绝不重复，且不要与下列已有谜底重复：${Array.from(existingAnswers).slice(0, 60).join("、")}；
3. 谜面不能有侮辱性或低俗内容，成语谜谜底必须是规范四字成语；
4. 只返回 JSON 对象，格式严格为：{"riddles":[{"r":"...","a":"...","h":"..."}]}。`,
          json: true,
        });

        if (res && res.offline) throw new Error("模型返回了离线兜底内容（offline:true），拒绝冒充 AI 灯谜");
        if (token !== this._aiToken) return;

        const parsed = window.LLMHelper.parseJsonLoose(res.content);
        const list = Array.isArray(parsed) ? parsed : (parsed && (parsed.riddles || parsed.data || parsed.list));
        if (!Array.isArray(list)) throw new Error("AI 返回 JSON 中未找到 riddles 数组");

        const valid = [];
        const batchA = new Set();
        for (const it of list) {
          if (!it) continue;
          const r = String(it.r || "").trim();
          const a = String(it.a || "").trim().replace(/[。.]$/, "");
          const h = String(it.h || "").trim() || "结合谜面意思展开联想";
          if (!r || r.length < 4 || r.length > 140) continue;
          if (!a || a.length > 24 || a.includes("/") || a.includes("或")) continue;
          if (existingAnswers.has(a) || batchA.has(a)) continue;
          batchA.add(a);
          valid.push({ r, a, h, kind: r.includes("打一字") ? "字谜" : (/打一成语/.test(r) ? "成语" : "AI灯谜"), originTag: "ai" });
        }
        if (!valid.length) throw new Error("AI 灯谜全部与已有题库重复或格式不合规，请换主题或数量重试");

        this.aiRiddles = this.aiRiddles.concat(valid).slice(-120);
        // 若当前来源是经典字谜筛选且 AI 灯谜主要是非字谜，自动切回综合库让新灯能上墙
        if (this.sourceFilter !== "all") {
          const fits = valid.filter((x) => {
            const poolBefore = this.sourceFilter;
            return poolBefore === "classic" ? (x.kind === "字谜" || x.kind === "成语") : true;
          });
          if (!fits.length) this.sourceFilter = "all";
        }
        this._deal(valid);
        this.aiStatus = {
          type: "ok",
          text: `✨ AI 成功创作 ${valid.length} 条新灯谜（非离线题库），已优先挂上花灯墙并去重；本局共收集 AI 灯谜 ${this.aiRiddles.length} 条。`,
        };
        window.AudioEngine?.playAnnouncerChime?.();
        this.app.toast(`AI 灯谜已上墙：${valid.length} 盏新灯`, false);
      } catch (err) {
        if (token !== this._aiToken) return;
        this.aiStatus = {
          type: "error",
          text: `AI 出灯谜失败（未用离线灯谜冒充）：${err && err.message ? err.message : String(err)}。可检查网络/API Key 后重试，或直接点右侧一键换内置新灯。`,
        };
        this.app.toast("AI 出灯谜失败（详见页面提示）", true);
      } finally {
        if (token === this._aiToken) {
          this.aiBusy = false;
          if (this.container) this.render();
        } else if (this.container) {
          // 若 token 已变但仍在挂载中（如再次触发），确保按钮状态恢复
          const btn = this.container.querySelector("#lr-ai-btn");
          if (btn) { btn.disabled = this.aiBusy; btn.textContent = this.aiBusy ? "⏳ AI 构思灯谜中…" : "✨ AI 现场出灯谜"; }
        }
      }
    },
  };

  window.Games = window.Games || {};
  window.Games["lantern-riddle"] = module;
})();
