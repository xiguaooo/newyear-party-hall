/* ============================================================
 * games/quiz-show.js — 元旦趣味闯关（双版本题库 + 灵活多队积分版）
 * 版本一：内置题库（晚会趣味题库 + 八上全科内置题库 Grade8Bank）
 * 版本二：AI 生成题库（八年级上册全科 DeepSeek 现场命题、去重、缓存与导出）
 * ============================================================ */
(function () {
  "use strict";

  const SUBJECTS = ["语文", "数学", "英语", "物理", "道德与法治", "历史", "地理", "生物"];
  const LS_TEAMS = "nph.quizShow.teams.v1";
  const LS_AI = "nph.quizShow.aiQuestions.v1";

  const SUBJECT_RANGES = {
    语文: "八上经典古诗词（《野望》《黄鹤楼》《使至塞上》《渡荆门送别》《钱塘湖春行》《饮酒》《春望》《雁门太守行》《赤壁》《渔家傲》名句及作者理解）、文言文（《三峡》《答谢中书书》《记承天寺夜游》《孟子》三章、《愚公移山》《周亚夫军细柳》重点实词翻译与名句默写）、八上字词文学常识与名著（《红星照耀中国》《昆虫记》）",
    数学: "三角形三边关系与内角外角、全等三角形判定（SSS/SAS/ASA/AAS/HL）、轴对称与等腰三角形、整式乘法与因式分解（平方差/完全平方公式）、分式运算与分式方程（严格不考二次根式、一元二次方程和二次函数等超纲内容，计算题给简洁整数或分数答案）",
    英语: "以人教版 Go for it 八年级上册常见进度为主（Unit 1–10 核心词汇与短语辨析、一般过去时与不规则动词过去式、不定代词、频度副词、形容词副词比较级和最高级、动词不定式 to do、情态动词 can/could 表邀请与请求、现在进行时表将来、一般将来时 will/be going to、if 条件状语从句主将从现等；题干中英结合清晰，答案给准确的英文单词、短语或短句）",
    物理: "八上通用范围：机械运动（参照物、速度与单位换算 1 m/s=3.6 km/h 及简单计算）、声现象（音调/响度/音色、声速、噪声控制）、物态变化（熔化凝固汽化液化升华凝华及吸放热、沸腾熔化条件）、光现象（直线传播、反射定律角度计算、平面镜成像特点、折射现象）、透镜及其应用（凸透镜成像规律与照相机/投影仪/放大镜、近视远视矫正镜片）、质量与密度（公式 ρ=m/V、单位换算 1 g/cm³=1000 kg/m³ 与简单计算）",
    道德与法治: "八上道德与法治核心观点：个人与社会、亲社会行为、社会秩序与规则、自由与规则的关系、尊重他人、文明有礼、诚信及践行、法不可违（民事/行政/刑事违法）、犯罪特征与刑罚、依法维权、责任与角色、关爱他人、服务社会、国家利益至上、总体国家安全观、劳动与实干精神",
    历史: "八年级上册中国近代史，史实（时间、条约、人物、意义）必须绝对准确：鸦片战争与《南京条约》、第二次鸦片战争、洋务运动、甲午中日战争与《马关条约》、戊戌变法、八国联军侵华与《辛丑条约》、辛亥革命与中华民国建立、新文化运动、五四运动、中共一大建党、国民革命与北伐、南昌起义秋收起义井冈山道路、红军长征与遵义会议、九一八事变、西安事变、七七事变与全民族抗战、南京大屠杀、台儿庄战役与百团大战、抗战胜利、重庆谈判、三大战役",
    地理: "八上中国地理：疆域四至点与陆上邻国/隔海相望国家、34 个省级行政区简称与行政中心、人口地理界线黑河—腾冲、民族分布特点、地形三级阶梯与主要山脉地形区、气温降水与季风气候/秦岭—淮河一线、长江黄河源流概况水文特征与治理、自然资源与土地水资源分布、交通运输方式选择与铁路干线、农业南北差异与四大工业基地",
    生物: "八上生物：动物主要类群特征与代表（腔肠/扁形/线形/环节/软体/节肢动物门及鱼/两栖/爬行/鸟/哺乳动物）、运动系统（骨关节骨骼肌配合）与行为（先天性行为/学习行为）、细菌真菌结构生殖与食品保存原理、病毒特点、生物分类单位（界门纲目科属种）与生物多样性保护",
  };

  function lsGet(key) {
    try {
      const raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (_e) {
      return null;
    }
  }

  function lsSet(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (err) {
      console.warn("quiz-show localStorage save failed:", err);
      return false;
    }
  }

  function normKey(text) {
    return String(text || "").replace(/\s+/g, "").replace(/[？?。.!！;；]+$/g, "");
  }

  const module = {
    container: null,
    app: null,
    version: "builtin", // "builtin" | "ai"
    filter: "src:g8", // src:party | src:g8 | subj:数学 | party:分类
    aiFilterSubject: "all", // all 或学科名
    deck: [],
    current: null,
    showAnswer: false,
    teams: null,
    step: 1,
    customStep: 5,
    history: [],
    aiQuestions: [],
    aiGen: { subject: "全科综合", difficulty: "适中提升", count: 20, type: "问答简答", extra: "" },
    aiBusy: false,
    aiStatus: null, // { type: "info"|"ok"|"error"|"busy", text, canFallback }
    setScoreIdx: null,
    _benchTeams: [],
    _aiToken: 0,
    _resetTimer: null,
    _resetArmed: false,

    mount(container, app) {
      this.container = container;
      this.app = app;
      this._aiToken += 1;
      this._clearResetTimer();
      this.showAnswer = false;
      this.setScoreIdx = null;
      this.history = [];
      this.aiStatus = null;
      this.aiBusy = false;

      this._loadTeams();
      this._loadAiQuestions();

      this._refillDeck();
      if (!this.current) this.nextQuestion(false);
      this.render();
    },

    unmount() {
      this._aiToken += 1;
      this._clearResetTimer();
      clearTimeout(this._aiClearTimer);
      this.container = null;
      this.app = null;
    },

    _clearResetTimer() {
      if (this._resetTimer) {
        clearTimeout(this._resetTimer);
        this._resetTimer = null;
      }
      this._resetArmed = false;
    },

    _defaultTeams() {
      return [
        { name: "第一队", score: 0 },
        { name: "第二队", score: 0 },
        { name: "第三队", score: 0 },
        { name: "第四队", score: 0 },
      ];
    },

    _loadTeams() {
      const saved = lsGet(LS_TEAMS);
      if (saved && Array.isArray(saved.teams) && saved.teams.length >= 2 && saved.teams.length <= 8) {
        this.teams = saved.teams.map((t, i) => ({
          name: String(t.name || `第${i + 1}队`).slice(0, 8),
          score: Number.isFinite(Number(t.score)) ? Number(t.score) : 0,
        }));
        const st = Number(saved.step);
        if (st > 0 && st <= 999) this.step = st;
        const cs = Number(saved.customStep);
        if (cs > 0 && cs <= 999) this.customStep = cs;
      } else if (!Array.isArray(this.teams) || !this.teams.length) {
        this.teams = this._defaultTeams();
      }
    },

    _saveTeams() {
      lsSet(LS_TEAMS, { teams: this.teams, step: this.step, customStep: this.customStep });
    },

    _loadAiQuestions() {
      const saved = lsGet(LS_AI);
      if (!Array.isArray(saved)) return;
      const existing = new Set(this.aiQuestions.map((q) => normKey(q.question)));
      saved.forEach((q) => {
        const question = String(q && q.question || "").trim();
        const answer = String(q && q.answer || "").trim();
        if (!question || !answer || existing.has(normKey(question))) return;
        existing.add(normKey(question));
        const subject = SUBJECTS.includes(q.subject) ? q.subject : "全科综合";
        this.aiQuestions.push({
          question,
          answer,
          subject,
          topic: String(q.topic || "").slice(0, 30),
          category: subject === "全科综合" ? "AI·八上全科" : "AI·八上" + subject,
          origin: "ai",
        });
      });
      if (this.aiQuestions.length > 500) this.aiQuestions = this.aiQuestions.slice(-500);
    },

    _saveAiQuestions(silent = true) {
      const payload = this.aiQuestions.map((q) => ({
        question: q.question, answer: q.answer, subject: q.subject, topic: q.topic,
      }));
      const ok = lsSet(LS_AI, payload);
      if (!silent || !ok) {
        if (this.app) {
          if (ok) this.app.toast(`已把 ${payload.length} 道 AI 题目保存到本机，下次进入游戏可直接使用`, false);
          else this.app.toast("本机存储空间不足（或浏览器禁用 localStorage），保存失败，建议用「导出 JSON」备份", true);
        }
      }
      return ok;
    },

    _partyQuestions() {
      const list = (this.app.getWords().quiz || []);
      return list
        .filter((q) => q && String(q.question || "").trim() && String(q.answer || "").trim())
        .map((q) => ({
          question: String(q.question).trim(),
          answer: String(q.answer).trim(),
          category: String(q.category || "综合").trim() || "综合",
          subject: "晚会趣味",
          origin: "party",
        }));
    },

    _grade8Questions() {
      const list = (window.Grade8Bank && window.Grade8Bank.questions) || [];
      return list
        .filter((q) => q && q.question && q.answer)
        .map((q) => ({
          question: String(q.question),
          answer: String(q.answer),
          subject: SUBJECTS.includes(q.subject) ? q.subject : "语文",
          topic: String(q.topic || ""),
          category: "八上·" + (SUBJECTS.includes(q.subject) ? q.subject : "综合"),
          origin: "g8",
        }));
    },

    _partyCategories() {
      const set = [];
      this._partyQuestions().forEach((q) => {
        if (!set.includes(q.category)) set.push(q.category);
      });
      return set;
    },

    _categoryOptionsHtml() {
      const esc = (s) => this.app.escapeHtml(s);
      const g8All = this._grade8Questions();
      const party = this._partyQuestions();
      const subjCounts = {};
      g8All.forEach((q) => { subjCounts[q.subject] = (subjCounts[q.subject] || 0) + 1; });

      const opt = (val, label) => `<option value="${esc(val)}" ${this.filter === val ? "selected" : ""}>${esc(label)}</option>`;
      return [
        `<optgroup label="版本一 · 题库来源">`,
        opt("src:party", `晚会趣味题库 · 全部（${party.length} 题）`),
        opt("src:g8", `八上全科内置题库 · 全科综合（${g8All.length} 题）`),
        `</optgroup>`,
        `<optgroup label="八上全科内置题库 · 按学科筛选">`,
        ...SUBJECTS.map((s) => opt(`subj:${s}`, `八上·${s}（${subjCounts[s] || 0} 题）`)),
        `</optgroup>`,
        `<optgroup label="晚会趣味题库 · 原分类筛选">`,
        ...this._partyCategories().map((c) => opt(`party:${c}`, `晚会 · ${c}`)),
        `</optgroup>`,
      ].join("");
    },

    _pool() {
      if (this.version === "ai") {
        if (this.aiFilterSubject === "all") return this.aiQuestions.slice();
        return this.aiQuestions.filter((q) => q.subject === this.aiFilterSubject);
      }
      if (this.filter === "src:party") return this._partyQuestions();
      if (this.filter === "src:g8") return this._grade8Questions();
      if (this.filter.startsWith("subj:")) {
        const sub = this.filter.slice(5);
        return this._grade8Questions().filter((q) => q.subject === sub);
      }
      if (this.filter.startsWith("party:")) {
        const cat = this.filter.slice(6);
        return this._partyQuestions().filter((q) => q.category === cat);
      }
      return this._partyQuestions();
    },

    _refillDeck() {
      const pool = this._pool();
      this.deck = this.app.shuffle(pool);
      // 抽完再洗时避免刚展示过的题紧接着又被抽到
      if (this.deck.length > 1 && this.current) {
        const topIdx = this.deck.length - 1;
        if (this.deck[topIdx].question === this.current.question) {
          const [last] = this.deck.splice(topIdx, 1);
          this.deck.unshift(last);
        }
      }
    },

    _resetDeckAndPick(renderNow = true) {
      this._refillDeck();
      this.nextQuestion(renderNow);
    },

    nextQuestion(renderNow = true) {
      if (!this.deck.length) this._refillDeck();
      this.current = this.deck.pop() || null;
      this.showAnswer = false;
      if (renderNow && this.container) this.render();
    },

    _modeLabel() {
      if (this.version === "ai") {
        const s = this.aiFilterSubject === "all" ? "全科综合" : this.aiFilterSubject;
        return `版本二 · AI 生成题库 · ${s}（已累积 ${this.aiQuestions.length} 题）`;
      }
      const map = {
        "src:party": "版本一 · 晚会趣味题库（全部）",
        "src:g8": "版本一 · 八上全科内置题库 · 全科综合",
      };
      if (map[this.filter]) return map[this.filter];
      if (this.filter.startsWith("subj:")) return `版本一 · 八上全科内置题库 · ${this.filter.slice(5)}`;
      if (this.filter.startsWith("party:")) return `版本一 · 晚会趣味题库 · ${this.filter.slice(6)}`;
      return "版本一 · 内置题库";
    },

    _modeBadge(q) {
      if (!q) return "题库提示";
      if (this.version === "ai") return q.category || "AI·八上";
      return q.category || "综合";
    },

    render() {
      if (!this.container) return;
      const esc = (s) => this.app.escapeHtml(s);
      const q = this.current;
      const qText = q ? q.question : (this.version === "ai" ? "AI 题库当前筛选下还没有题目：请点击上方「✨ AI 生成这批题」，或切换上方学科筛选。" : "当前分类暂无题目，请切换其他分类。");
      const aText = q ? q.answer : "—";
      const badge = this._modeBadge(q);
      const remaining = this.deck.length + (q ? 1 : 0);

      const aiSubjOpts = [`<option value="all" ${this.aiFilterSubject === "all" ? "selected" : ""}>全部学科（综合抽题）</option>`]
        .concat(SUBJECTS.map((s) => `<option value="${s}" ${this.aiFilterSubject === s ? "selected" : ""}>只看 AI·${s}</option>`)).join("");

      this.container.innerHTML = `
        <div class="module-topbar">
          <div class="module-title">元旦趣味闯关 · 八上全科双版本挑战</div>
          <div class="topbar-group">
            <button id="qs-btn-reset-deck" class="pill-btn" type="button">重洗当前题池</button>
            <button id="qs-btn-lottery" class="pill-btn active-tab" type="button">去抽奖</button>
          </div>
        </div>

        <div class="qs-root">
          <div class="qs-ver-bar" role="tablist" aria-label="题库版本切换">
            <div class="qs-ver-tabs">
              <button class="qs-ver-btn ${this.version === "builtin" ? "is-active" : ""}" data-qs-ver="builtin" type="button" role="tab" aria-selected="${this.version === "builtin"}">版本一 · 内置题库</button>
              <button class="qs-ver-btn ${this.version === "ai" ? "is-active" : ""}" data-qs-ver="ai" type="button" role="tab" aria-selected="${this.version === "ai"}">版本二 · AI 生成题库</button>
            </div>
            <span class="qs-ver-summary">当前抽题来源：${esc(this._modeLabel())} · 已答对可点右侧按当前步长加分</span>
          </div>

          ${this.version === "ai" ? this._renderAiPanel(esc) : ""}

          <div class="qs-wrap qs-layout">
            <div class="paper-card qs-main qs-card-compact">
              <div class="qs-toolbar qs-toolbar-fit">
                ${this.version === "builtin" ? `
                  <label class="qs-filter">分类/来源
                    <select id="qs-category">${this._categoryOptionsHtml()}</select>
                  </label>
                ` : `
                  <label class="qs-filter">AI 题库学科
                    <select id="qs-ai-subj-filter">${aiSubjOpts}</select>
                  </label>
                `}
                <span class="qs-progress tabular">剩余 ${remaining} 题 · 共 ${this._pool().length} 题</span>
              </div>
              <div class="qs-mode-line">
                <span class="qs-mode-pill">${esc(badge)}${q && q.topic && this.version !== "ai" ? " · " + esc(q.topic) : ""}</span>
                <span>${this.version === "ai" ? "AI 现场命题 · 请主持人核对答案后揭晓" : (q && q.origin === "g8" ? "八年级上册同步知识点" : "班级晚会趣味题库")}</span>
              </div>
              <div class="qs-flip qs-flip-fit ${this.showAnswer ? "is-flipped" : ""}" id="qs-flip">
                <div class="qs-flip-inner">
                  <div class="qs-face qs-front">
                    <span class="rarity-badge rar-ssr">${esc(badge)}</span>
                    <div class="qs-question">${esc(qText)}</div>
                    <div class="hint-text">想好了吗？先听同学们的回答，再翻牌揭晓。</div>
                  </div>
                  <div class="qs-face qs-back">
                    <span class="seal-badge">参考答案</span>
                    <div class="qs-answer">${esc(aText)}</div>
                    <div class="hint-text">主持人可结合答案补充一句知识点讲解。</div>
                  </div>
                </div>
              </div>
              <div class="qs-actions qs-actions-fit">
                <button id="qs-btn-reveal" class="btn-gold" type="button">${this.showAnswer ? "翻回题目" : "显示答案"}</button>
                <button id="qs-btn-next" class="btn-outline" type="button">${this.version === "ai" ? "AI 题库随机下一题 →" : "下一题 →"}</button>
              </div>
            </div>

            ${this._renderBoard(esc)}
          </div>
          ${this.setScoreIdx !== null ? this._renderSetModal(esc) : ""}
        </div>
      `;

      this._bindEvents();
    },

    _renderAiPanel(esc) {
      const g = this.aiGen;
      const st = this.aiStatus;
      const subjOpts = ["全科综合"].concat(SUBJECTS).map((s) => `<option value="${esc(s)}" ${g.subject === s ? "selected" : ""}>${esc(s)}</option>`).join("");
      const diffOpts = ["基础巩固", "适中提升", "易错挑战"].map((s) => `<option value="${s}" ${g.difficulty === s ? "selected" : ""}>${s}</option>`).join("");
      const cntOpts = [10, 20, 30].map((n) => `<option value="${n}" ${g.count === n ? "selected" : ""}>${n} 题${n === 30 ? "（分2批）" : ""}</option>`).join("");
      const typeOpts = ["问答简答", "选择题", "填空问答"].map((s) => `<option value="${s}" ${g.type === s ? "selected" : ""}>${s}</option>`).join("");

      return `
        <div class="qs-ai-panel" aria-label="AI 题库生成面板">
          <div class="qs-ai-row">
            <label class="qs-ai-label">学科 <select id="qs-ai-gen-subj">${subjOpts}</select></label>
            <label class="qs-ai-label">难度 <select id="qs-ai-gen-diff">${diffOpts}</select></label>
            <label class="qs-ai-label">数量 <select id="qs-ai-gen-count">${cntOpts}</select></label>
            <label class="qs-ai-label">题型 <select id="qs-ai-gen-type">${typeOpts}</select></label>
            <label class="qs-ai-label" style="flex:1;min-width:200px;">补充要求
              <input class="qs-ai-extra-input" id="qs-ai-gen-extra" type="text" maxlength="120" value="${esc(g.extra)}" placeholder="如：重点考全等三角形、unit1-3单词、三峡名句默写" aria-label="AI 出题补充要求" />
            </label>
            <button id="qs-ai-gen-btn" class="qs-btn qs-btn-gold" type="button" ${this.aiBusy ? "disabled" : ""}>${this.aiBusy ? "⏳ AI 正在命题…" : "✨ AI 生成这批题"}</button>
          </div>
          <div class="qs-ai-row">
            <button id="qs-ai-random-btn" class="qs-btn" type="button" ${!this.aiQuestions.length ? "disabled" : ""}>🎲 AI 题库内随机下一题（共 ${this.aiQuestions.length} 题）</button>
            <button id="qs-ai-save-btn" class="qs-btn" type="button" ${!this.aiQuestions.length ? "disabled" : ""}>💾 把已生成的题保存在本机</button>
            <button id="qs-ai-export-btn" class="qs-btn" type="button" ${!this.aiQuestions.length ? "disabled" : ""}>📤 导出 AI 题库 JSON</button>
            <button id="qs-ai-copy-btn" class="qs-btn" type="button" ${!this.aiQuestions.length ? "disabled" : ""}>📋 复制题目文本</button>
            <button id="qs-ai-clear-btn" class="qs-btn" type="button" ${!this.aiQuestions.length ? "disabled" : ""}>清空本次 AI 题库</button>
          </div>
          ${st ? `
            <div class="qs-ai-status is-${esc(st.type || "info")}" role="status">
              <span>${esc(st.text)}</span>
              ${st.canFallback ? `<button id="qs-ai-use-builtin" class="qs-btn" type="button">先用内置八上全科题顶替</button>` : ""}
            </div>
          ` : ""}
        </div>
      `;
    },

    _renderBoard(esc) {
      const names = this.teams.map((t) => t.name);
      return `
        <div class="paper-card qs-board qs-board-fit">
          <div class="qs-board-head qs-board-head-fit">
            <h3>记分板（${this.teams.length} 队）</h3>
            <div style="display:flex;gap:5px;flex-wrap:wrap;">
              <button id="qs-btn-undo" class="pill-btn" type="button" ${this.history.length ? "" : "disabled"}>↩ 撤销上一步加分</button>
              <button id="qs-btn-reset-score" class="pill-btn" type="button">${this._resetArmed ? "再次点击确认清零" : "全部清零"}</button>
            </div>
          </div>

          <div class="qs-ctrl-bar">
            <span>队数：</span>
            ${[2, 3, 4, 6].map((n) => `<button class="qs-btn qs-step-btn ${this.teams.length === n ? "qs-btn-active" : ""}" data-team-count="${n}" type="button">${n} 队</button>`).join("")}
            <button class="qs-btn qs-step-btn" id="qs-team-plus" type="button" ${this.teams.length >= 8 ? "disabled" : ""}>加一队</button>
            <button class="qs-btn qs-step-btn" id="qs-team-minus" type="button" ${this.teams.length <= 2 ? "disabled" : ""}>减一队</button>
            <button class="qs-btn qs-step-btn" id="qs-team-default4" type="button">恢复默认四队</button>
          </div>

          <div class="qs-ctrl-bar">
            <label for="qs-step-select" style="font-weight:800;">加分步长</label>
            <select id="qs-step-select" aria-label="快捷加分步长" style="min-height:28px;height:28px;font-size:0.82rem;padding:2px 6px;border-radius:7px;">
              ${[1, 2, 5, 10].map((v) => `<option value="${v}" ${this.step === v ? "selected" : ""}>步长 ${v}</option>`).join("")}
              <option value="custom" ${![1, 2, 5, 10].includes(this.step) ? "selected" : ""}>自定义</option>
            </select>
            <label class="qs-ctrl-bar" style="gap:3px;">自定义分值 <input id="qs-custom-step" class="qs-step-input" type="number" min="1" max="999" value="${this.customStep}" aria-label="自定义加减分值" /></label>
            <span style="font-size:0.76rem;">全队统一：</span>
            <button id="qs-custom-add" class="qs-btn qs-step-btn qs-btn-gold" type="button">加 ${this.customStep} 分</button>
            <button id="qs-custom-sub" class="qs-btn qs-step-btn" type="button">减 ${this.customStep} 分</button>
          </div>

          <div id="qs-rank-line" class="qs-rank-line">${esc(this._rankText())}</div>

          <div class="qs-teams qs-teams-grid">
            ${this.teams.map((t, idx) => this._renderTeamCard(t, idx, names, esc)).join("")}
          </div>
          <div class="hint-text" style="font-size:0.76rem;">队名可直接修改并自动保存在本机；点「设分」可直接设定该队总分。</div>
        </div>
      `;
    },

    _renderTeamCard(t, idx, _names, esc) {
      return `
        <div class="qs-team qs-team-compact" data-team-card="${idx}">
          <span class="qs-crown" aria-hidden="true">👑</span>
          <input class="qs-team-name qs-name-input" data-team-name="${idx}" maxlength="8" value="${esc(t.name)}" aria-label="第 ${idx + 1} 队队名" />
          <div class="qs-team-score qs-score-num tabular" data-team-score="${idx}">${t.score}</div>
          <div class="qs-team-actions qs-card-btns">
            <button class="team-btn plus" data-team-step="plus" data-team="${idx}" type="button">+${this.step}</button>
            <button class="team-btn minus" data-team-step="minus" data-team="${idx}" type="button">-${this.step}</button>
            <button class="team-btn plus2" data-team-add10="${idx}" type="button">+10</button>
            <button class="team-btn" data-team-set="${idx}" type="button">设分</button>
          </div>
        </div>
      `;
    },

    _renderSetModal(esc) {
      const idx = this.setScoreIdx;
      const team = this.teams[idx];
      if (!team) return "";
      return `
        <div class="qs-modal-mask" id="qs-set-mask">
          <div class="qs-set-modal" role="dialog" aria-modal="true" aria-label="给本队设分">
            <h4>给「${esc(team.name)}」直接设分</h4>
            <label for="qs-set-score-input" style="display:block;font-weight:800;margin-bottom:6px;">新的分数</label>
            <input id="qs-set-score-input" type="number" min="-9999" max="99999" step="1" value="${team.score}" />
            <div class="qs-set-actions">
              <button id="qs-set-ok" class="btn-gold" type="button">确定</button>
              <button id="qs-set-cancel" class="btn-outline" type="button">取消 (Esc)</button>
            </div>
          </div>
        </div>
      `;
    },

    _rankText() {
      const sorted = this.teams
        .map((t, i) => ({ name: t.name || `第${i + 1}队`, score: t.score, idx: i }))
        .sort((a, b) => b.score - a.score);
      const top = sorted.slice(0, 4).map((t, i) => `#${i + 1} ${t.name} ${t.score}分`).join("　");
      return "排行榜：" + (top || "暂无");
    },

    _bindEvents() {
      const root = this.container;
      const esc = (s) => this.app.escapeHtml(s);

      this.app.bindTap(root.querySelector("#qs-btn-lottery"), () => this.app.navigate("lottery"));
      root.querySelectorAll("[data-qs-ver]").forEach((btn) => {
        this.app.bindTap(btn, () => this._setVersion(btn.dataset.qsVer));
      });
      this.app.bindTap(root.querySelector("#qs-btn-reset-deck"), () => {
        window.AudioEngine?.playTap?.();
        if (this.version === "ai" && !this._pool().length) {
          this.app.toast("AI 题库还没有题，请先生成或切换学科筛选", true);
          return;
        }
        this._resetDeckAndPick(true);
      });
      this.app.bindTap(root.querySelector("#qs-btn-reveal"), () => {
        if (!this.current) return;
        this.showAnswer = !this.showAnswer;
        window.AudioEngine?.playCardFlip?.();
        const flip = root.querySelector("#qs-flip");
        if (flip) flip.classList.toggle("is-flipped", this.showAnswer);
        const btn = root.querySelector("#qs-btn-reveal");
        if (btn) btn.textContent = this.showAnswer ? "翻回题目" : "显示答案";
      });
      this.app.bindTap(root.querySelector("#qs-btn-next"), () => {
        window.AudioEngine?.playTap?.();
        if (!this._pool().length) {
          this.app.toast(this.version === "ai" ? "AI 题库暂无可抽题目，请先生成一批" : "当前分类暂无题目", true);
          return;
        }
        this.nextQuestion(true);
      });

      const catSel = root.querySelector("#qs-category");
      if (catSel) {
        catSel.addEventListener("change", () => {
          this.filter = catSel.value;
          window.AudioEngine?.playTap?.();
          this._resetDeckAndPick(true);
        });
      }
      const aiSubjFilter = root.querySelector("#qs-ai-subj-filter");
      if (aiSubjFilter) {
        aiSubjFilter.addEventListener("change", () => {
          this.aiFilterSubject = aiSubjFilter.value;
          window.AudioEngine?.playTap?.();
          this._resetDeckAndPick(true);
        });
      }

      // AI 生成表单字段保持输入不触发整页重绘
      const bindVal = (sel, key, isNum) => {
        const el = root.querySelector(sel);
        if (!el) return;
        el.addEventListener("input", () => {
          this.aiGen[key] = isNum ? Number(el.value) : el.value;
        });
        el.addEventListener("change", () => {
          this.aiGen[key] = isNum ? Number(el.value) : el.value;
        });
      };
      bindVal("#qs-ai-gen-subj", "subject", false);
      bindVal("#qs-ai-gen-diff", "difficulty", false);
      bindVal("#qs-ai-gen-count", "count", true);
      bindVal("#qs-ai-gen-type", "type", false);
      bindVal("#qs-ai-gen-extra", "extra", false);

      this.app.bindTap(root.querySelector("#qs-ai-gen-btn"), () => this.generateAiQuestions());
      this.app.bindTap(root.querySelector("#qs-ai-random-btn"), () => {
        if (!this.aiQuestions.length) return;
        window.AudioEngine?.playTap?.();
        // 随机下一题不受当前学科筛选限制时，自动切到能抽出的模式：优先当前筛选，若空则用全科
        if (!this._pool().length) this.aiFilterSubject = "all";
        this._refillDeck();
        this.nextQuestion(true);
      });
      this.app.bindTap(root.querySelector("#qs-ai-save-btn"), () => this._saveAiQuestions(false));
      this.app.bindTap(root.querySelector("#qs-ai-export-btn"), () => this.exportAiJson());
      this.app.bindTap(root.querySelector("#qs-ai-copy-btn"), () => this.copyAiText());
      this.app.bindTap(root.querySelector("#qs-ai-clear-btn"), () => {
        if (!this.aiQuestions.length) return;
        if (!this._aiClearArmed) {
          this._aiClearArmed = true;
          const b = root.querySelector("#qs-ai-clear-btn");
          if (b) b.textContent = "再次点击确认清空 AI 题库";
          clearTimeout(this._aiClearTimer);
          this._aiClearTimer = setTimeout(() => {
            this._aiClearArmed = false;
            const b2 = this.container && this.container.querySelector("#qs-ai-clear-btn");
            if (b2) b2.textContent = "清空本次 AI 题库";
          }, 4000);
          return;
        }
        this._aiClearArmed = false;
        clearTimeout(this._aiClearTimer);
        this.aiQuestions = [];
        lsSet(LS_AI, []);
        this.aiStatus = { type: "info", text: "已清空本次会话及本机缓存的 AI 题库（内置题库不受影响）。" };
        if (this.version === "ai") this._resetDeckAndPick(false);
        this.render();
        this.app.toast("已清空 AI 题库", false);
      });
      this.app.bindTap(root.querySelector("#qs-ai-use-builtin"), () => this.useBuiltinFallback());

      // 记分板按钮
      this.app.bindTap(root.querySelector("#qs-btn-undo"), () => this.undoScore());
      this.app.bindTap(root.querySelector("#qs-btn-reset-score"), () => this._onResetAllClick());

      root.querySelectorAll("[data-team-count]").forEach((b) => {
        this.app.bindTap(b, () => this._setTeamCount(Number(b.dataset.teamCount)));
      });
      this.app.bindTap(root.querySelector("#qs-team-plus"), () => this._setTeamCount(Math.min(8, this.teams.length + 1)));
      this.app.bindTap(root.querySelector("#qs-team-minus"), () => this._setTeamCount(Math.max(2, this.teams.length - 1)));
      this.app.bindTap(root.querySelector("#qs-team-default4"), () => {
        this._pushHistory();
        this._benchTeams = this.teams.slice(4).concat(this._benchTeams).slice(0, 8);
        this.teams = this._defaultTeams();
        this._saveTeams();
        this.render();
        this.app.toast("已恢复默认四队（分数清零），可点撤销恢复之前的分数", false);
      });

      const stepSelect = root.querySelector("#qs-step-select");
      if (stepSelect) {
        stepSelect.addEventListener("change", () => {
          if (stepSelect.value === "custom") this.step = Math.max(1, Math.round(Number(this.customStep) || 5));
          else this.step = Number(stepSelect.value) || 1;
          this.customStep = this.step;
          const ci = root.querySelector("#qs-custom-step");
          if (ci) ci.value = String(this.customStep);
          this._saveTeams();
          this._updateStepUi();
        });
      }
      const customInput = root.querySelector("#qs-custom-step");
      if (customInput) {
        customInput.addEventListener("input", () => {
          const v = Math.max(1, Math.min(999, Math.round(Number(customInput.value) || 1)));
          this.customStep = v;
          this._saveTeams();
          this._updateCustomBtns();
        });
        customInput.addEventListener("change", () => {
          const v = Math.max(1, Math.min(999, Math.round(Number(customInput.value) || 1)));
          customInput.value = String(v);
          this.customStep = v;
          this._saveTeams();
          this._updateCustomBtns();
        });
      }
      const applyBulk = (sign) => {
        // 自定义分值的「加 N 分 / 减 N 分」对全队统一加减（适合课堂集体奖励/统一调整），单队加减用队卡按钮
        const v = Math.max(1, Math.min(999, Math.round(Number(customInput && customInput.value) || this.customStep || 1)));
        this.customStep = v;
        if (customInput) customInput.value = String(v);
        this._pushHistory();
        this.teams.forEach((t) => { t.score = Math.max(-99999, Math.min(999999, t.score + sign * v)); });
        this._saveTeams();
        if (sign > 0) {
          window.AudioEngine?.playCorrect?.();
          try { window.FX?.confetti?.(["#fae09b", "#d9a63c", "#c82828", "#fff8eb"], 50); } catch (_e) {}
        } else {
          window.AudioEngine?.playWrong?.();
        }
        this._updateCustomBtns();
        this._updateScores();
        this.app.toast(`已给全部 ${this.teams.length} 支队伍统一${sign > 0 ? "加" : "减"} ${v} 分（可点撤销恢复）`, false);
      };
      this.app.bindTap(root.querySelector("#qs-custom-add"), () => applyBulk(1));
      this.app.bindTap(root.querySelector("#qs-custom-sub"), () => applyBulk(-1));

      root.querySelectorAll("[data-team-step]").forEach((btn) => {
        this.app.bindTap(btn, () => {
          const idx = Number(btn.dataset.team);
          const dir = btn.dataset.teamStep === "plus" ? 1 : -1;
          this._changeScore(idx, dir * this.step);
        });
      });
      root.querySelectorAll("[data-team-add10]").forEach((btn) => {
        this.app.bindTap(btn, () => this._changeScore(Number(btn.dataset.teamAdd10), 10));
      });
      root.querySelectorAll("[data-team-set]").forEach((btn) => {
        this.app.bindTap(btn, () => {
          this.setScoreIdx = Number(btn.dataset.teamSet);
          this.render();
          setTimeout(() => root.querySelector("#qs-set-score-input")?.focus(), 30);
        });
      });
      root.querySelectorAll("[data-team-name]").forEach((input) => {
        input.addEventListener("input", () => {
          const idx = Number(input.dataset.teamName);
          if (this.teams[idx]) {
            this.teams[idx].name = input.value.slice(0, 8) || `第${idx + 1}队`;
            this._saveTeams();
            const rankEl = root.querySelector("#qs-rank-line");
            if (rankEl) rankEl.textContent = this._rankText();
          }
        });
      });

      // 设分弹窗
      if (this.setScoreIdx !== null) {
        const closeModal = () => { this.setScoreIdx = null; this.render(); };
        const okBtn = root.querySelector("#qs-set-ok");
        const applySet = () => {
          const input = root.querySelector("#qs-set-score-input");
          const val = Math.max(-9999, Math.min(99999, Math.round(Number(input && input.value) || 0)));
          const idx = this.setScoreIdx;
          if (this.teams[idx]) {
            this._pushHistory();
            this.teams[idx].score = val;
            this._saveTeams();
          }
          this.setScoreIdx = null;
          window.AudioEngine?.playTap?.();
          this.render();
        };
        this.app.bindTap(root.querySelector("#qs-set-cancel"), closeModal);
        this.app.bindTap(okBtn, applySet);
        root.querySelector("#qs-set-mask")?.addEventListener("click", (e) => {
          if (e.target && e.target.id === "qs-set-mask") closeModal();
        });
        root.querySelector("#qs-set-score-input")?.addEventListener("keydown", (e) => {
          if (e.key === "Enter") { e.preventDefault(); applySet(); }
        });
      }
      void esc;
    },

    _updateCustomBtns() {
      if (!this.container) return;
      const a = this.container.querySelector("#qs-custom-add");
      const s = this.container.querySelector("#qs-custom-sub");
      if (a) a.textContent = `加 ${this.customStep} 分`;
      if (s) s.textContent = `减 ${this.customStep} 分`;
    },

    _updateStepUi() {
      if (!this.container) return;
      this.container.querySelectorAll('[data-team-step="plus"]').forEach((b) => { b.textContent = `+${this.step}`; });
      this.container.querySelectorAll('[data-team-step="minus"]').forEach((b) => { b.textContent = `-${this.step}`; });
      const sel = this.container.querySelector("#qs-step-select");
      if (sel) sel.value = [1, 2, 5, 10].includes(this.step) ? String(this.step) : "custom";
      this._updateCustomBtns();
    },

    _setVersion(v) {
      if (v !== "builtin" && v !== "ai") return;
      if (this.version === v) return;
      // 递增序号使切版本后旧请求的界面覆盖被拦截（已生成题目仍安全收入题库）
      this._aiToken += 1;
      this.version = v;
      window.AudioEngine?.playTap?.();
      this._resetDeckAndPick(false);
      this.render();
    },

    _setTeamCount(n) {
      n = Math.max(2, Math.min(8, Math.round(n)));
      if (n === this.teams.length) return;
      if (n < this.teams.length) {
        // 减队不丢分数和队名，暂存到候补席，加回来时恢复
        const removed = this.teams.splice(n);
        this._benchTeams = removed.concat(this._benchTeams).slice(0, 8);
      } else {
        while (this.teams.length < n) {
          const nextIdx = this.teams.length;
          const restored = this._benchTeams.shift();
          if (restored) this.teams.push({ name: restored.name, score: restored.score });
          else {
            const names = ["第一队", "第二队", "第三队", "第四队", "第五队", "第六队", "第七队", "第八队"];
            this.teams.push({ name: names[nextIdx] || `第${nextIdx + 1}队`, score: 0 });
          }
        }
      }
      window.AudioEngine?.playTap?.();
      this._saveTeams();
      this.render();
    },

    _pushHistory() {
      this.history.push(this.teams.map((t) => t.score));
      if (this.history.length > 50) this.history.shift();
      const undoBtn = this.container && this.container.querySelector("#qs-btn-undo");
      if (undoBtn) undoBtn.disabled = false;
    },

    _changeScore(idx, delta) {
      const t = this.teams[idx];
      if (!t || !Number.isFinite(delta) || delta === 0) return;
      this._pushHistory();
      t.score = Math.max(-99999, Math.min(999999, t.score + delta));
      this._saveTeams();
      if (delta > 0) {
        window.AudioEngine?.playCorrect?.();
        try {
          window.FX?.confetti?.(["#fae09b", "#d9a63c", "#c82828", "#fff8eb"], delta >= 5 ? 56 : 36);
        } catch (_e) {}
        try { this.app.triggerShake?.("light"); } catch (_e) {}
      } else {
        window.AudioEngine?.playWrong?.();
      }
      this._updateScores();
    },

    _onResetAllClick() {
      const btn = this.container && this.container.querySelector("#qs-btn-reset-score");
      if (!this._resetArmed) {
        this._resetArmed = true;
        if (btn) btn.textContent = "再次点击确认清零";
        clearTimeout(this._resetTimer);
        this._resetTimer = setTimeout(() => {
          this._resetArmed = false;
          const b = this.container && this.container.querySelector("#qs-btn-reset-score");
          if (b) b.textContent = "全部清零";
        }, 4000);
        return;
      }
      this._clearResetTimer();
      this._pushHistory();
      this.teams.forEach((t) => { t.score = 0; });
      this._saveTeams();
      if (btn) btn.textContent = "全部清零";
      window.AudioEngine?.playTap?.();
      this._updateScores();
      this.app.toast("全部队伍分数已清零（队名已保留），如需反悔可点「撤销上一步加分」", false);
    },

    undoScore() {
      if (!this.history.length) {
        this.app.toast("暂时没有可撤销的分数变动", false);
        return;
      }
      const prevScores = this.history.pop();
      this.teams.forEach((t, i) => {
        if (i < prevScores.length) t.score = prevScores[i];
      });
      this._saveTeams();
      window.AudioEngine?.playTap?.();
      this.render();
      this.app.toast("已撤销上一步分数/记分变动", false);
    },

    _updateScores() {
      if (!this.container) return;
      const maxScore = Math.max(...this.teams.map((t) => t.score));
      const showCrown = maxScore > 0;
      this.teams.forEach((t, idx) => {
        const el = this.container.querySelector(`[data-team-score="${idx}"]`);
        if (el) el.textContent = String(t.score);
        const card = this.container.querySelector(`[data-team-card="${idx}"]`);
        if (card) card.classList.toggle("is-leader", showCrown && t.score === maxScore);
      });
      const rankEl = this.container.querySelector("#qs-rank-line");
      if (rankEl) rankEl.textContent = this._rankText();
      const undoBtn = this.container.querySelector("#qs-btn-undo");
      if (undoBtn) undoBtn.disabled = !this.history.length;
    },

    onEscape() {
      if (this.setScoreIdx !== null) {
        this.setScoreIdx = null;
        if (this.container) this.render();
        return true;
      }
      return false;
    },

    // ==================== AI 题库生成 ====================
    _mapSubject(rawSubj, fallbackSubj) {
      const s = String(rawSubj || "").replace(/\s+/g, "");
      if (!s) return fallbackSubj;
      if (SUBJECTS.includes(s)) return s;
      if (/道法|政治|思想品德|道德/.test(s)) return "道德与法治";
      for (const sub of SUBJECTS) {
        if (s.includes(sub)) return sub;
      }
      return fallbackSubj;
    },

    _cleanAiQuestions(rawList, fallbackSubj, collectedKeys) {
      const out = [];
      if (!Array.isArray(rawList)) return out;
      const baseFallback = SUBJECTS.includes(fallbackSubj) ? fallbackSubj : "全科综合";
      for (const item of rawList) {
        if (!item || typeof item !== "object") continue;
        const question = String(item.question || "").trim();
        const answer = String(item.answer || "").trim();
        if (!question || !answer) continue;
        if (question.length < 4 || question.length > 320) continue;
        if (answer.length < 1 || answer.length > 200) continue;
        if (/^(略|言之有理|开放题|自由作答)[。.!！]?$/.test(answer)) continue;
        const key = normKey(question);
        if (collectedKeys.has(key)) continue;
        const sub = this._mapSubject(item.subject, baseFallback);
        collectedKeys.add(key);
        out.push({
          question,
          answer,
          subject: sub,
          topic: String(item.topic || item.subject || sub).slice(0, 30),
          category: sub === "全科综合" ? "AI·八上全科" : "AI·八上" + sub,
          origin: "ai",
        });
      }
      return out;
    },

    _buildAiPrompt(batchCount, existingSample) {
      const g = this.aiGen;
      const subjReq = g.subject === "全科综合"
        ? `学科为「全科综合」：请把语文、数学、英语、物理、道德与法治、历史、地理、生物 8 个学科均衡搭配（尽量每科都有，比例大致均匀），每题的 subject 字段如实填写这八个中文名称之一。`
        : `学科限定为「${g.subject}」，所有题目的 subject 字段都填「${g.subject}」。本科目考查范围：${SUBJECT_RANGES[g.subject] || "八年级上册核心知识"}。`;

      let typeReq = "";
      if (g.type === "选择题") {
        typeReq = "题型为四选一单项选择题：question 字段写出题干并用 \\n 换行列出 A. xxx\\nB. xxx\\nC. xxx\\nD. xxx 四个选项，干扰项要有迷惑性但绝不产生歧义；answer 字段格式为「B. 正确选项内容」（字母加内容）。";
      } else if (g.type === "填空问答") {
        typeReq = "题型为填空式问答题：question 中用「________」留出唯一确定的空位（题干说明用一句话即可直接作答，或只留 1-2 个明确空并在 answer 中对应给出）；answer 给出精炼准确的答案（多个空用「；」分隔）。";
      } else {
        typeReq = "题型为课堂口头问答简答题：question 表述清晰直接；answer 精炼为准确的关键词、数值或一两句话（30-80 字以内），绝不使用“略”“言之有理”等无法揭晓的答案；若题目天然有多种答案，必须在题干注明答案范围或限定条件使其答案唯一。";
      }

      return `请为初中二年级（八年级上册）班级元旦晚会生成 ${batchCount} 道知识竞赛抢答题。

【范围要求】以人教版及国内主流教材八年级上册真实教学进度为主，不超纲（特别注意：物理是八上的机械运动、声、光、物态变化、透镜、质量与密度，不考电学/杠杆/压强；数学不考二次根式/一元二次方程/二次函数；英语以人教八上常见语法与词汇进度为主，避免超纲词汇，如个别教材进度差异可在 topic 标注具体范围）。
${subjReq}

【难度】${g.difficulty}
- 基础巩固：直接考查核心概念、课本名句、基础词汇与公式直接应用，学生复习过就能答。
- 适中提升：考查概念辨析、简单综合应用、两步计算或常见语境理解。
- 易错挑战：针对学生最容易混淆的考点（如全等 SSA 误判、分式增根、比较级不规则变化、音调与响度混淆、折射与反射混淆、历史条约内容张冠李戴等）命题，但答案依然唯一准确。

【题型】${typeReq}
${g.extra.trim() ? `【老师额外补充要求（优先满足）】${g.extra.trim()}` : ""}

【硬性规则】
1. 所有知识点、史实时间、条约名称、数学计算结果、物理数值与单位、英语语法拼写、古诗文原文用字必须准确无误；
2. 本批 ${batchCount} 道题彼此之间绝不重复，题干不雷同；
3. 严格避开以下已经在题库中的题目（不要换皮重出）：\n${existingSample.join("\n")}
4. 只返回一个合法 JSON 对象，不要 Markdown 代码块，不要解释文字，格式严格如下：
{"questions":[{"question":"题目文本","answer":"参考答案","subject":"数学","topic":"全等三角形"}]}`;
    },

    async generateAiQuestions() {
      if (this.aiBusy) return;
      const btn = this.container && this.container.querySelector("#qs-ai-gen-btn");

      if (!(window.LLMHelper && window.LLMHelper.isEnabled(this.app))) {
        const msg = "DeepSeek 大模型未启用或 LLMHelper 未加载：请先在主持人设置中开启并保存 DeepSeek 配置，再点击生成。可先点右侧按钮用内置八上全科题顶替。";
        this.aiStatus = { type: "error", text: msg, canFallback: true };
        this.app.toast("AI 未启用：已明确标注，未冒充 AI 出题", true);
        if (this.container) this.render();
        return;
      }

      const count = Math.max(5, Math.min(30, Number(this.aiGen.count) || 20));
      this.aiGen.count = count;
      const batches = [];
      let left = count;
      while (left > 0) {
        const b = Math.min(20, left);
        batches.push(b);
        left -= b;
      }

      this.aiBusy = true;
      const reqToken = ++this._aiToken;
      this.aiStatus = { type: "busy", text: batches.length > 1 ? `AI 正在分批命题（共 ${batches.length} 批，第 1/${batches.length} 批…），请稍候` : `AI 正在按「${this.aiGen.subject}·${this.aiGen.difficulty}」命题，请稍候…` };
      if (btn) { btn.disabled = true; btn.textContent = "⏳ AI 正在命题…"; }
      if (this.container) this.render();

      const existingKeys = new Set(this.aiQuestions.map((q) => normKey(q.question)));
      const collected = [];
      const batchErrors = [];
      let offlineDetected = false;

      try {
        for (let i = 0; i < batches.length; i += 1) {
          if (reqToken !== this._aiToken) break; // 请求已被新操作取代，停止继续发起后续批次
          const n = batches[i];
          const sample = this.aiQuestions
            .concat(collected)
            .slice(-30)
            .map((q) => "- " + q.question.replace(/\s+/g, " ").slice(0, 60));
          try {
            const res = await window.LLMHelper.chat((cmd, args) => this.app.invoke(cmd, args), {
              system: "你是初中八年级上册各科命题专家与校园知识竞赛出题官，精通人教版等主流教材教学进度。你只输出严格合法的 JSON 对象，绝不输出解释或 Markdown 代码块。题目科学准确、答案唯一精炼，适合初中课堂大屏口头抢答。",
              prompt: this._buildAiPrompt(n, sample),
              json: true,
            });
            if (res && res.offline) {
              offlineDetected = true;
              throw new Error("模型返回了离线兜底标记（offline:true），已拒绝冒充 AI 题目");
            }
            if (reqToken !== this._aiToken) return; // 已有更新的请求或已切版本/退出，旧响应不覆盖
            const parsed = window.LLMHelper.parseJsonLoose(res.content);
            const list = Array.isArray(parsed) ? parsed : (parsed && (parsed.questions || parsed.data || parsed.list));
            const valid = this._cleanAiQuestions(list, this.aiGen.subject, existingKeys);
            if (!valid.length) throw new Error("AI 返回内容为空或全部重复/格式不合规");
            collected.push(...valid);
            if (this.container && reqToken === this._aiToken) {
              this.aiStatus = {
                type: "busy",
                text: batches.length > 1 ? `第 ${i + 1}/${batches.length} 批完成（已得 ${collected.length} 题），继续生成下一批…` : `已生成 ${collected.length} 题`,
              };
              this.render();
            }
          } catch (err) {
            batchErrors.push(`第 ${i + 1} 批：${err && err.message ? err.message : String(err)}`);
          }
        }
      } finally {
        this.aiBusy = false;
      }

      if (!this.container) return;

      // 若生成期间老师切换了版本：已生成的题依然收入 AI 题库，但不覆盖老师当前查看的版本与题目
      if (reqToken !== this._aiToken) {
        if (collected.length) {
          this.aiQuestions = this.aiQuestions.concat(collected);
          if (this.aiQuestions.length > 500) this.aiQuestions = this.aiQuestions.slice(-500);
          this._saveAiQuestions(true);
          this.app.toast(`后台 AI 出题已完成：${collected.length} 道题已收入「版本二 · AI 题库」，当前界面保持不变`, false);
        }
        this.render();
        return;
      }

      if (collected.length > 0) {
        this.aiQuestions = this.aiQuestions.concat(collected);
        if (this.aiQuestions.length > 500) this.aiQuestions = this.aiQuestions.slice(-500);
        this._saveAiQuestions(true);
        this.version = "ai";
        this.aiFilterSubject = SUBJECTS.includes(this.aiGen.subject) ? this.aiGen.subject : "all";
        this._resetDeckAndPick(false);

        if (batchErrors.length) {
          this.aiStatus = {
            type: "error",
            text: `部分成功：共成功加入 ${collected.length} 道真实 AI 题（已自动缓存本机）；其余批次失败：${batchErrors.join("；")}。可重新点击生成补齐。`,
            canFallback: true,
          };
          this.app.toast(`AI 部分生成成功：${collected.length} 题已入题库`, false);
        } else {
          this.aiStatus = {
            type: "ok",
            text: `成功生成 ${collected.length} 道八上 AI 题（非离线兜底），已去重并加入当前会话与题库缓存（AI 题库现共 ${this.aiQuestions.length} 题）。已自动切到对应学科筛选，点「显示答案」揭晓。`,
            canFallback: false,
          };
          this.app.toast(`✨ AI 成功生成 ${collected.length} 道八上题目`, false);
        }
      } else {
        const reason = batchErrors.map((s) => s.replace(/^第 \d+ 批：/, "")).join("；") || "未知错误";
        this.aiStatus = {
          type: "error",
          text: `AI 出题失败，未生成任何题目（没有拿离线题冒充 AI）：${offlineDetected ? "模型返回离线兜底内容。" : ""}${reason}。您可以检查网络与 API Key 后重试，或点右侧一键用内置八上全科题顶替。`,
          canFallback: true,
        };
        this.app.toast("AI 出题失败（详见面板提示），未冒充成功", true);
      }
      this.render();
    },

    useBuiltinFallback() {
      const sub = this.aiGen.subject;
      this.version = "builtin";
      this.filter = SUBJECTS.includes(sub) ? `subj:${sub}` : "src:g8";
      this._resetDeckAndPick(false);
      window.AudioEngine?.playTap?.();
      this.render();
      this.app.toast(`已切换到版本一 · 内置八上${SUBJECTS.includes(sub) ? sub : "全科"}题库（非 AI 生成）`, false);
    },

    exportAiJson() {
      if (!this.aiQuestions.length) return;
      const data = {
        title: "八年级上册 AI 生成题库（元旦趣味闯关）",
        exportedAt: new Date().toISOString(),
        count: this.aiQuestions.length,
        questions: this.aiQuestions.map((q) => ({
          question: q.question, answer: q.answer, subject: q.subject, topic: q.topic, category: q.category,
        })),
      };
      try {
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `八上AI题库_${this.aiQuestions.length}题.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        this.app.toast("已导出 AI 题库 JSON 文件", false);
      } catch (err) {
        this.app.toast(`导出失败：${err && err.message ? err.message : err}`, true);
      }
    },

    async copyAiText() {
      if (!this.aiQuestions.length) return;
      const text = this.aiQuestions.map((q, i) => `${i + 1}.【${q.category}${q.topic ? "·" + q.topic : ""}】${q.question}\n   答案：${q.answer}`).join("\n\n");
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(text);
        } else {
          const ta = document.createElement("textarea");
          ta.value = text;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          ta.remove();
        }
        this.app.toast(`已复制 ${this.aiQuestions.length} 道题目和答案到剪贴板`, false);
      } catch (err) {
        this.app.toast(`复制失败（可改用导出 JSON）：${err && err.message ? err.message : err}`, true);
      }
    },
  };

  window.Games = window.Games || {};
  window.Games["quiz-show"] = module;
})();
