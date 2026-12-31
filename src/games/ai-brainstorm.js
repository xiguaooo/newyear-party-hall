/* games/ai-brainstorm.js — AI 脑洞剧场（LLM 出题、点评打分与晚会写手；离线自动兜底） */
(function () {
  "use strict";

  const FUN_WORDS = ["翻车", "离谱", "离谱他妈", "笑死", "破防", "绝绝子", "臣妾", "摆烂", "内卷", "躺平", "抽象", "优雅", "精神状态", "显眼包", "嘴替", "打工人", "早八", "班主任", "广场舞", "续费", "VIP", "静音", "撤回", "发疯", "魔法", "穿越"];

  const module = {
    container: null, app: null,
    tab: "arena",
    deckIdx: 0,
    prompt: "", promptSource: "离线题库",
    teamA: { name: "甲方脑洞队", answer: "" },
    teamB: { name: "乙方整活队", answer: "" },
    result: null, judging: false,
    totalA: 0, totalB: 0,
    writeKind: "sanziju",
    writeTopic: "新学期新气象，全班一起笑哈哈",
    writeResult: "", writing: false, writeOffline: false,

    mount(container, app) {
      this.container = container; this.app = app;
      if (!this.prompt) this._pickOfflinePrompt();
      this.judging = false; this.writing = false;
      this.render();
    },

    unmount() { this.container = null; },

    _decks() {
      return (window.OperaData && window.OperaData.aiDecks) || [];
    },

    _pickOfflinePrompt() {
      const decks = this._decks();
      const d = decks[this.deckIdx % Math.max(1, decks.length)];
      const list = (d && d.prompts) || ["如果元旦晚会突然停电，你想出怎样全场爆笑的三分钟救场方案？"];
      this.prompt = list[Math.floor(Math.random() * list.length)];
      this.promptSource = "离线精选题包";
    },

    async generateFreshPrompt(btn) {
      if (!(window.LLMHelper && window.LLMHelper.isEnabled(this.app))) {
        this._pickOfflinePrompt();
        this.result = null;
        this.render();
        window.AudioEngine.playTap();
        return;
      }
      if (btn) { btn.disabled = true; btn.textContent = "出题中…"; }
      try {
        const decks = this._decks();
        const d = decks[this.deckIdx % Math.max(1, decks.length)];
        const res = await window.LLMHelper.chat((c, a) => this.app.invoke(c, a), {
          system: "你是校园元旦晚会的脑洞出题官。题目幽默、新颖、学生能秒懂、绝无冒犯或低俗内容，适合两队即兴PK。",
          prompt: `参考方向「${d ? d.name : "校园脑洞"}」，出一道全新的脑洞PK题（30-65字，直接给题目文本，不要序号和解释），避免俗套。`,
          fallback: "",
        });
        if (res.content) {
          this.prompt = res.content.replace(/^["「]|["」]$/g, "").trim().slice(0, 120);
          this.promptSource = "在线 AI 现场出题";
          this.result = null;
        }
      } catch (err) {
        this.app.toast(`AI 出题失败，已用离线题：${err && err.message ? err.message : err}`, true);
        this._pickOfflinePrompt();
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = "AI 现场换一题"; }
        this.render();
      }
    },

    offlineJudge(a, b) {
      const scoreOne = (txt) => {
        const s = String(txt || "").trim();
        if (!s) return { score: 0, comment: "这一队还没交卷，先罚表演一个节目活跃气氛！" };
        let sc = 58;
        const hits = FUN_WORDS.filter((w) => s.includes(w)).length;
        sc += Math.min(20, hits * 5);
        sc += s.length >= 14 && s.length <= 95 ? 12 : s.length < 8 ? -14 : 2;
        sc += (s.match(/[!！?？]/g) || []).length * 2;
        sc += Math.floor(Math.random() * 11) - 5;
        sc = Math.max(40, Math.min(99, sc));
        const comments = sc >= 88
          ? ["脑洞清奇、包袱响亮，全场笑声最大的一组！", "把传统戏曲梗和现代生活焊在了一起，妙！"]
          : sc >= 75
          ? ["稳中带皮，画面感很强，给评委留下了深刻印象。", "有梗有逻辑，再加点反差就更绝了！"]
          : ["气势到了，但包袱还能再抖响一点！", "思路朴素无华，建议向隔壁组偷师两个梗。"];
        return { score: sc, comment: comments[Math.floor(Math.random() * comments.length)] };
      };
      const ra = scoreOne(a), rb = scoreOne(b);
      const winner = ra.score >= rb.score ? "A" : "B";
      return { ...ra, ...rb, teamA: ra, teamB: rb, winner, highlight: winner === "A" ? `恭喜「${this.teamA.name}」本轮险胜，鬼点子略胜一筹！` : `恭喜「${this.teamB.name}」本轮夺魁，整活能力震撼全场！`, offline: true };
    },

    async judgeAnswers() {
      if (this.judging) return;
      this.teamA.answer = this.container.querySelector("#ai-ans-a")?.value || this.teamA.answer || "";
      this.teamB.answer = this.container.querySelector("#ai-ans-b")?.value || this.teamB.answer || "";
      this.teamA.name = this.container.querySelector("#ai-name-a")?.value || this.teamA.name;
      this.teamB.name = this.container.querySelector("#ai-name-b")?.value || this.teamB.name;
      if (!this.teamA.answer.trim() && !this.teamB.answer.trim()) {
        this.app.toast("请至少输入一队的回答（或点击「填入示例回答」体验）", true);
        return;
      }
      this.judging = true;
      this.render();
      const fb = this.offlineJudge(this.teamA.answer, this.teamB.answer);
      try {
        const res = await window.LLMHelper.chat((c, a) => this.app.invoke(c, a), {
          system: "你是幽默毒舌但温暖有分寸的校园喜剧大赛评委。用 JSON 输出评分与点评。",
          prompt: `脑洞题：「${this.prompt}」\nA队（${this.teamA.name}）的回答：「${this.teamA.answer || "（未作答）"}」\nB队（${this.teamB.name}）的回答：「${this.teamB.answer || "（未作答）"}」\n请从创意、幽默感、贴合题意三项打分（0-100整数）并写一句 25 字以内的生动点评。严格只返回 JSON：{"teamA":{"score":88,"comment":"..."},"teamB":{"score":90,"comment":"..."},"winner":"B","highlight":"一句话宣布谁赢的幽默理由（30字内）"}`,
          json: true,
          fallback: JSON.stringify(fb),
        });
        if (res.offline || !res.content) {
          this.result = fb;
        } else {
          const parsed = window.LLMHelper.parseJsonLoose(res.content);
          if (parsed && parsed.teamA && parsed.teamB) {
            this.result = {
              teamA: { score: Math.max(0, Math.min(100, Math.round(Number(parsed.teamA.score) || 70))), comment: String(parsed.teamA.comment || "") },
              teamB: { score: Math.max(0, Math.min(100, Math.round(Number(parsed.teamB.score) || 70))), comment: String(parsed.teamB.comment || "") },
              winner: String(parsed.winner).toUpperCase() === "B" ? "B" : "A",
              highlight: String(parsed.highlight || "两队各有千秋！"),
              offline: false,
            };
          } else {
            this.result = fb;
          }
        }
      } catch (err) {
        this.result = fb;
        this.app.toast(`AI 评委暂时掉线，已启用离线气氛评委`, true);
      }
      if (this.result) {
        this.totalA += this.result.teamA.score;
        this.totalB += this.result.teamB.score;
        const winR = this.result.winner === "B" ? this.result.teamB : this.result.teamA;
        if (winR.score >= 75 && window.FX) window.FX.celebrate(winR.score >= 92 ? "SSR" : "SR", { shake: false });
        window.AudioEngine.playVictory?.() || window.AudioEngine.playCorrect();
      }
      this.judging = false;
      this.render();
    },

    async runWriter() {
      if (this.writing) return;
      this.writeTopic = this.container.querySelector("#wr-topic")?.value || this.writeTopic;
      const kindMap = {
        sanziju: "写一段四句「三句半」（前三句 7 字左右押韵，第四句 3-5 字神转折收尾，要求好笑、干净）",
        poem: "写一首藏头或祝福语感的新年七言小诗（四句，押韵，积极向上，适合全班朗诵）",
        mc: "写一段晚会主持人幽默报幕词（100 字以内，不油不腻，串起戏曲与青春主题）",
      };
      this.writing = true;
      this.render();
      const promptsMap = {
        sanziju: `主题：${this.writeTopic}。前三句七字押韵，最后半句点睛。`,
        poem: `请以「${this.writeTopic}」为主题写一首新年七言小诗。`,
        mc: `请为「${this.writeTopic}」这段晚会环节写一段主持报幕词。`,
      };
      const fb = {
        sanziju: `锣鼓一响开了腔，\n${this.writeTopic.slice(0, 8)}喜洋洋，\n今年成绩节节高，\n冲呀！`,
        poem: `金风送暖入屠苏，\n少年逐梦踏征途。\n今朝灯下同欢笑，\n明朝折桂展宏图。`,
        mc: `接下来这个节目，主创团队排练时流的汗，据说能装满半桶金龙鱼！话不多说，让我们把舞台交给最闪亮的他们——掌声有请！`,
      };
      try {
        const res = await window.LLMHelper.chat((c, a) => this.app.invoke(c, a), {
          system: "你是班级元旦晚会的金牌文案导演，文字朗朗上口、幽默温暖、绝无低俗梗。",
          prompt: `${kindMap[this.writeKind]}。${promptsMap[this.writeKind]}请直接输出成品文字，不要前言后语。`,
          fallback: fb[this.writeKind],
        });
        this.writeResult = res.content.trim();
        this.writeOffline = res.offline;
      } catch (err) {
        this.writeResult = fb[this.writeKind];
        this.writeOffline = true;
      }
      this.writing = false;
      this.render();
    },

    render() {
      if (!this.container) return;
      const esc = (s) => this.app.escapeHtml(s);
      const decks = this._decks();
      const llmOn = window.LLMHelper && window.LLMHelper.isEnabled(this.app);
      this.container.innerHTML = `
        <div class="module-topbar">
          <div class="module-title">AI 脑洞剧场 · ${llmOn ? "在线大模型已就绪" : "离线题包模式（可在配置端开启 LLM）"}</div>
          <div class="topbar-group">
            <button class="pill-btn ${this.tab === "arena" ? "active-tab" : ""}" data-ai-tab="arena" type="button">脑洞 PK 与评委</button>
            <button class="pill-btn ${this.tab === "writer" ? "active-tab" : ""}" data-ai-tab="writer" type="button">晚会写手（三句半/藏头诗/串词）</button>
          </div>
        </div>
        ${this.tab === "arena" ? `
        <div class="paper-card" style="flex:1;min-height:0;overflow-y:auto;padding:20px 24px;display:flex;flex-direction:column;gap:14px;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
            <div style="display:flex;align-items:center;gap:8px;">
              <select id="ai-deck-sel" class="select text-input" style="width:auto;min-height:38px;">
                ${decks.map((d, i) => `<option value="${i}" ${i === this.deckIdx ? "selected" : ""}>${esc(d.name)}</option>`).join("")}
              </select>
              <button class="btn-gold" id="ai-next-p" type="button" style="min-height:40px;padding:8px 18px;">${llmOn ? "AI 现场换一题" : "换一道题"}</button>
            </div>
            <div style="font-size:0.85rem;font-weight:800;color:#8d4c2e;">累计得分：${esc(this.teamA.name)} ${this.totalA} 分 vs ${esc(this.teamB.name)} ${this.totalB} 分</div>
          </div>
          <div style="background:linear-gradient(135deg,#5c1216,#2c0a10);color:#ffe9b0;border-radius:18px;padding:20px 26px;border:2px solid #d9a63c;position:relative;">
            <div style="font-size:0.8rem;letter-spacing:0.18em;color:#e5b85c;font-weight:900;margin-bottom:8px;">🎲 脑洞挑战题（来源：${esc(this.promptSource)}）</div>
            <div style="font-size:clamp(1.25rem,2vw,1.85rem);font-weight:900;line-height:1.45;">${esc(this.prompt)}</div>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;">
            <div style="background:#fff7e8;border:1.5px solid #e4c68d;border-radius:14px;padding:14px;display:flex;flex-direction:column;gap:8px;">
              <input id="ai-name-a" class="input" style="font-weight:900;color:#a8201b;border:none;background:transparent;font-size:1.1rem;" value="${esc(this.teamA.name)}" maxlength="16" />
              <textarea id="ai-ans-a" class="textarea" rows="3" placeholder="把 A 队代表的脑洞回答写在这里…" style="width:100%;box-sizing:border-box;padding:10px;border-radius:10px;border:1px solid #e0c690;font-size:1rem;">${esc(this.teamA.answer)}</textarea>
              <div style="display:flex;gap:6px;">
                <button class="pill-btn" id="ai-sample-a" type="button">填入示例回答</button>
              </div>
            </div>
            <div style="background:#fff7e8;border:1.5px solid #e4c68d;border-radius:14px;padding:14px;display:flex;flex-direction:column;gap:8px;">
              <input id="ai-name-b" class="input" style="font-weight:900;color:#6b2fb5;border:none;background:transparent;font-size:1.1rem;" value="${esc(this.teamB.name)}" maxlength="16" />
              <textarea id="ai-ans-b" class="textarea" rows="3" placeholder="把 B 队代表的脑洞回答写在这里…" style="width:100%;box-sizing:border-box;padding:10px;border-radius:10px;border:1px solid #e0c690;font-size:1rem;">${esc(this.teamB.answer)}</textarea>
              <div style="display:flex;gap:6px;">
                <button class="pill-btn" id="ai-sample-b" type="button">填入示例回答</button>
              </div>
            </div>
          </div>
          <div style="display:flex;justify-content:center;">
            <button class="btn-gold" id="ai-judge" type="button" style="min-height:54px;padding:12px 38px;font-size:1.2rem;" ${this.judging ? "disabled" : ""}>${this.judging ? "评委激烈讨论中…" : llmOn ? "🤖 请 AI 金牌评委打分" : "🎭 评委打分（离线气氛评委）"}</button>
          </div>
          ${this.result ? `<div style="display:flex;flex-direction:column;gap:10px;">
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;">
              <div style="padding:16px;border-radius:16px;background:${this.result.winner === "A" ? "#fff0c9" : "#fbf3e0"};border:2px solid ${this.result.winner === "A" ? "#d99b26" : "#e3cfa4"};text-align:center;">
                <div style="font-size:3rem;font-weight:900;color:#a8201b;">${this.result.teamA.score}<small style="font-size:1rem;"> 分</small></div>
                <div style="font-weight:800;color:#4a1c14;margin-top:6px;">${esc(this.result.teamA.comment)}</div>
              </div>
              <div style="padding:16px;border-radius:16px;background:${this.result.winner === "B" ? "#fff0c9" : "#fbf3e0"};border:2px solid ${this.result.winner === "B" ? "#d99b26" : "#e3cfa4"};text-align:center;">
                <div style="font-size:3rem;font-weight:900;color:#6b2fb5;">${this.result.teamB.score}<small style="font-size:1rem;"> 分</small></div>
                <div style="font-weight:800;color:#4a1c14;margin-top:6px;">${esc(this.result.teamB.comment)}</div>
              </div>
            </div>
            <div style="text-align:center;font-size:1.2rem;font-weight:900;color:#8d1b18;padding:8px;">🏆 ${esc(this.result.highlight)} ${this.result.offline ? '<small style="font-size:0.78rem;font-weight:700;color:#8b6c48;">（离线气氛评委打分，仅供娱乐）</small>' : '<small style="font-size:0.78rem;font-weight:700;color:#2f7d4f;">（AI 大模型点评）</small>'}</div>
          </div>` : ""}
        </div>` : `
        <div class="paper-card" style="flex:1;min-height:0;overflow-y:auto;padding:22px 28px;display:flex;flex-direction:column;gap:16px;">
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${[["sanziju", "即兴三句半"], ["poem", "七言贺岁诗"], ["mc", "幽默报幕词"]].map(([k, l]) => `<button class="pill-btn ${this.writeKind === k ? "active-tab" : ""}" data-wr-kind="${k}" type="button">${l}</button>`).join("")}
          </div>
          <label style="display:flex;flex-direction:column;gap:8px;font-weight:800;color:#5a2418;">
            创作主题 / 指定人物 / 藏头文字：
            <input id="wr-topic" class="text-input" value="${esc(this.writeTopic)}" maxlength="40" placeholder="例如：祝大家新年快乐 / 藏头：青春万岁" />
          </label>
          <div style="display:flex;gap:10px;">
            <button class="btn-gold" id="wr-run" type="button" ${this.writing ? "disabled" : ""}>${this.writing ? "妙笔生花中…" : llmOn ? "✨ AI 现场创作" : "✨ 生成创意文案（离线模板）"}</button>
          </div>
          ${this.writeResult ? `<div class="ai-output-box" style="font-size:clamp(1.4rem,2.4vw,2.1rem);text-align:center;padding:30px;line-height:1.8;">${esc(this.writeResult)}<div style="font-size:0.82rem;color:#9b7b54;font-weight:700;margin-top:12px;">${this.writeOffline ? "当前为离线预置文案（配置 LLM 后可无限即兴创作）" : "由 LLM 现场创作 · 主持人可自由发挥演绎"}</div></div>` : '<p class="hint-text">点上方按钮，生成可直接在台上朗读的作品。</p>'}
        </div>`}
      `;
      this.container.querySelectorAll("[data-ai-tab]").forEach((b) => this.app.bindTap(b, () => { this.tab = b.dataset.aiTab; window.AudioEngine.playTap(); this.render(); }));
      this.container.querySelector("#ai-deck-sel")?.addEventListener("change", (e) => { this.deckIdx = Number(e.target.value); this._pickOfflinePrompt(); this.result = null; this.render(); });
      this.app.bindTap(this.container.querySelector("#ai-next-p"), (e) => this.generateFreshPrompt(this.container.querySelector("#ai-next-p")));
      this.app.bindTap(this.container.querySelector("#ai-sample-a"), () => {
        const samplesA = ["让包青天来查迟到，结果先把自己熬夜批改作业的黑眼圈查出来了！", "方案：给全班一人发一个蓝牙耳机，老师的声音直接变成 BGM，一写作业自动放好运来。", "孙悟空来了也得先交手机，他的金箍棒被登记成‘超长金属文具’。"];
        this.teamA.answer = samplesA[Math.floor(Math.random() * samplesA.length)]; this.render();
      });
      this.app.bindTap(this.container.querySelector("#ai-sample-b"), () => {
        const samplesB = ["给教室装人脸识别签到，结果 AI 认出全班灵魂还没睡醒，只签到成功 3 个人。", "建议给课本开通会员免广告功能，跳过前言直接划重点，但会员还得早起学习续费！", "请猪八戒当运动会啦啦队长，他一喊‘猴哥快来’全场跑得比谁都快。"];
        this.teamB.answer = samplesB[Math.floor(Math.random() * samplesB.length)]; this.render();
      });
      this.app.bindTap(this.container.querySelector("#ai-judge"), () => this.judgeAnswers());
      this.container.querySelectorAll("[data-wr-kind]").forEach((b) => this.app.bindTap(b, () => { this.writeKind = b.dataset.wrKind; this.render(); }));
      this.app.bindTap(this.container.querySelector("#wr-run"), () => this.runWriter());
    },
  };

  window.Games = window.Games || {};
  window.Games["ai-brainstorm"] = module;
})();
