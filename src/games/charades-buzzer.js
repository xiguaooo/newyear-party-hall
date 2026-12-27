/* ============================================================
 * games/charades-buzzer.js — 你比我猜 / 2&4人触控抢答器
 * 1. 你比我猜：左侧红色跳过、右侧绿色答对 +1、最后 10s 音效加速
 * 2. 触控抢答：毫秒锁死其余按键并全屏高亮获胜队伍颜色
 * ============================================================ */
(function () {
  "use strict";

  const TEAMS = [
    { name: "朱红队", bg: "linear-gradient(155deg,#c82828,#7e1717)", solid: "#c82828", border: "#fae09b" },
    { name: "琥珀队", bg: "linear-gradient(155deg,#d98d08,#8a4b04)", solid: "#d98d08", border: "#fff0b8" },
    { name: "霁蓝队", bg: "linear-gradient(155deg,#2b7de9,#1b4e9b)", solid: "#2b7de9", border: "#cfe7ff" },
    { name: "青松队", bg: "linear-gradient(155deg,#2f8f5b,#1e5c3a)", solid: "#2f8f5b", border: "#c6f0d4" },
  ];

  const module = {
    container: null,
    app: null,
    subMode: "charades", // "charades" | "buzzer"
    // 你比我猜状态
    chDuration: 60,
    chLeft: 60,
    chRunning: false,
    chTimer: null,
    chDeck: [],
    chWord: "",
    chScore: 0,
    chPassed: [],
    chSkipped: [],
    // 抢答器状态
    teamCount: 4,
    teamScores: [0, 0, 0, 0],
    locked: false,
    winnerTeam: -1,
    quizDeck: [],
    currentQuiz: null,
    showAnswer: false,

    mount(container, app) {
      this.container = container;
      this.app = app;
      this.subMode = "charades";
      this.chDuration = Math.max(10, Number(this.app.getGameSettings().charades_round_sec) || 60);
      this.chLeft = this.chDuration;
      this.chDeck = this.app.shuffle(this.app.getWords().charades || []);
      this.quizDeck = this.app.shuffle(this.app.getWords().quiz || []);
      this.currentQuiz = this.quizDeck.pop() || {
        question: "题库为空，请老师在配置端添加闯关题目",
        answer: "—",
        category: "温馨提示",
      };
      this.render();
    },

    unmount() {
      this._stopCharadesTimer();
      if (this.app) this.app.setDangerEdge(0, false);
      this.container = null;
    },

    _stopCharadesTimer() {
      this.chRunning = false;
      if (this.chTimer !== null) {
        clearInterval(this.chTimer);
        this.chTimer = null;
      }
      if (this.app) this.app.setDangerEdge(0, false);
    },

    render() {
      this._stopCharadesTimer();
      this.container.innerHTML = `
        <div class="module-topbar">
          <div class="module-title">🎤 你比我猜 &amp; 触控抢答</div>
          <div class="topbar-group">
            <button class="pill-btn ${this.subMode === "charades" ? "active-tab" : ""}" id="cb-tab-ch" type="button">你比我猜</button>
            <button class="pill-btn ${this.subMode === "buzzer" ? "active-tab" : ""}" id="cb-tab-bz" type="button">触控抢答器</button>
            <button class="pill-btn active-tab" id="cb-goto-lottery" type="button">去抽奖</button>
          </div>
        </div>
        <div id="cb-body" style="flex:1;min-height:0;display:flex;flex-direction:column;"></div>
      `;

      this.app.bindTap(this.container.querySelector("#cb-tab-ch"), () => {
        window.AudioEngine.playTap();
        this.subMode = "charades";
        this.render();
      });
      this.app.bindTap(this.container.querySelector("#cb-tab-bz"), () => {
        window.AudioEngine.playTap();
        this.subMode = "buzzer";
        this.render();
      });
      this.app.bindTap(this.container.querySelector("#cb-goto-lottery"), () => {
        window.AudioEngine.playTap();
        this.app.navigate("lottery");
      });

      const body = this.container.querySelector("#cb-body");
      if (this.subMode === "charades") this.mountCharades(body);
      else this.mountBuzzer(body);
    },

    /* ---------------- 你比我猜 ---------------- */
    mountCharades(body) {
      this.chLeft = this.chDuration;
      this.chScore = 0;
      this.chPassed = [];
      this.chSkipped = [];
      this.chWord = "点击“开始挑战”出题";

      body.innerHTML = `
        <div class="charades-wrap">
          <button class="charades-wing skip" id="ch-btn-skip" type="button">
            <svg width="46" height="46" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" />
            </svg>
            <span>跳过</span>
          </button>

          <div class="charades-center">
            <div class="charades-meta" style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;justify-content:center;">
              <span class="charades-timer tabular" id="ch-timer">${this.chLeft}s</span>
              <span class="pill-btn tabular" id="ch-score" style="font-size:1.18rem;color:var(--success);">答对：0</span>
              ${[this.chDuration, this.chDuration + 30, this.chDuration + 60]
                .map(
                  (d) => `<button class="pill-btn ${this.chDuration === d ? "active-tab" : ""}" data-dur="${d}" type="button">${d}s</button>`
                )
                .join("")}
            </div>
            <div class="charades-word" id="ch-word">${this.app.escapeHtml(this.chWord)}</div>
            <div style="display:flex;gap:14px;">
              <button class="btn-gold" id="ch-start" type="button" style="padding:14px 36px;font-size:1.25rem;">开始挑战</button>
              <button class="btn-outline" id="ch-reset" type="button">重置</button>
            </div>
          </div>

          <button class="charades-wing pass" id="ch-btn-pass" type="button">
            <svg width="46" height="46" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M5 13l4 4L19 7" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
            <span>答对 +1</span>
          </button>
        </div>

        <div id="ch-modal" class="overlay-modal hidden" role="dialog" aria-modal="true">
          <div class="modal-card wide" style="text-align:center;">
            <h2 class="modal-title">⏱ 时间到！结算战绩</h2>
            <p class="tabular" id="ch-res-score" style="font-size:2.4rem;font-weight:900;color:var(--success);"></p>
            <div class="modal-scroll" style="display:grid;grid-template-columns:1fr 1fr;gap:16px;text-align:left;">
              <div class="host-info">
                <div style="color:var(--success);font-weight:800;margin-bottom:8px;">答对词条</div>
                <div id="ch-list-pass" style="line-height:1.7;"></div>
              </div>
              <div class="host-info">
                <div style="color:var(--danger);font-weight:800;margin-bottom:8px;">跳过词条</div>
                <div id="ch-list-skip" style="line-height:1.7;"></div>
              </div>
            </div>
            <div class="modal-actions">
              <button id="ch-again" class="btn-outline" type="button">再来一轮</button>
              <button id="ch-lottery" class="btn-gold" type="button">去抽奖 ➔</button>
            </div>
          </div>
        </div>
      `;

      const nextWord = () => {
        if (this.chDeck.length === 0) {
          this.chDeck = this.app.shuffle(this.app.getWords().charades || []);
        }
        this.chWord = this.chDeck.pop() || "词库为空，请老师在配置端添加比划词条";
        body.querySelector("#ch-word").textContent = this.chWord;
      };

      const startRound = () => {
        this._stopCharadesTimer();
        this.chLeft = this.chDuration;
        this.chScore = 0;
        this.chPassed = [];
        this.chSkipped = [];
        this.chRunning = true;
        body.querySelector("#ch-modal").classList.add("hidden");
        body.querySelector("#ch-score").textContent = "答对：0";
        const tEl = body.querySelector("#ch-timer");
        tEl.textContent = `${this.chLeft}s`;
        tEl.classList.remove("urgent");
        nextWord();
        window.AudioEngine.playCountdown(true);

        this.chTimer = setInterval(() => {
          if (!this.container || !this.chRunning) return;
          this.chLeft -= 1;
          tEl.textContent = `${Math.max(0, this.chLeft)}s`;
          if (this.chLeft <= 10 && this.chLeft > 0) {
            tEl.classList.add("urgent");
            window.AudioEngine.playTick(1 - this.chLeft / 10);
            this.app.setDangerEdge(0.5 + (10 - this.chLeft) * 0.045, this.chLeft <= 5 ? "fast" : true);
          }
          if (this.chLeft <= 0) {
            this._stopCharadesTimer();
            window.AudioEngine.playVictory();
            if (window.FX) window.FX.confetti(["#fae09b", "#d9a63c", "#c82828", "#fff8eb"], 48);
            body.querySelector("#ch-res-score").textContent = `本轮共答对 ${this.chScore} 题！`;
            body.querySelector("#ch-list-pass").textContent = this.chPassed.length ? this.chPassed.join("、") : "暂无";
            body.querySelector("#ch-list-skip").textContent = this.chSkipped.length ? this.chSkipped.join("、") : "无";
            body.querySelector("#ch-modal").classList.remove("hidden");
          }
        }, 1000);
      };

      body.querySelectorAll("[data-dur]").forEach((btn) => {
        this.app.bindTap(btn, () => {
          this.chDuration = Number(btn.dataset.dur);
          this.chLeft = this.chDuration;
          body.querySelectorAll("[data-dur]").forEach((x) => x.classList.toggle("active-tab", x === btn));
          if (!this.chRunning) body.querySelector("#ch-timer").textContent = `${this.chLeft}s`;
          window.AudioEngine.playTap();
        });
      });

      this.app.bindTap(body.querySelector("#ch-start"), startRound);
      this.app.bindTap(body.querySelector("#ch-reset"), () => {
        this._stopCharadesTimer();
        this.chLeft = this.chDuration;
        this.chScore = 0;
        body.querySelector("#ch-score").textContent = "答对：0";
        body.querySelector("#ch-timer").textContent = `${this.chLeft}s`;
        body.querySelector("#ch-timer").classList.remove("urgent");
        body.querySelector("#ch-word").textContent = "点击“开始挑战”出题";
      });
      this.app.bindTap(body.querySelector("#ch-again"), startRound);
      this.app.bindTap(body.querySelector("#ch-lottery"), () => this.app.navigate("lottery"));

      this.app.bindPress(body.querySelector("#ch-btn-pass"), () => {
        if (!this.chRunning) return;
        this.chScore += 1;
        this.chPassed.push(this.chWord);
        body.querySelector("#ch-score").textContent = `答对：${this.chScore}`;
        window.AudioEngine.playCorrect();
        nextWord();
      });

      this.app.bindPress(body.querySelector("#ch-btn-skip"), () => {
        if (!this.chRunning) return;
        this.chSkipped.push(this.chWord);
        window.AudioEngine.playWrong();
        nextWord();
      });
    },

    /* ---------------- 2/4 人触控抢答器 ---------------- */
    mountBuzzer(body) {
      this.locked = false;
      this.winnerTeam = -1;
      this.showAnswer = false;

      body.innerHTML = `
        <div class="buzzer-wrap">
          <div class="buzzer-quiz-bar">
            <div style="flex:1;min-width:0;">
              <div style="font-size:0.86rem;color:var(--gold-hi);margin-bottom:4px;" id="bz-cat">${this.app.escapeHtml(this.currentQuiz.category || "听歌/常识抢答")}</div>
              <div class="buzzer-q-text" id="bz-q">${this.app.escapeHtml(this.currentQuiz.question)}</div>
              <div class="buzzer-a-text hidden" id="bz-a">答案：${this.app.escapeHtml(this.currentQuiz.answer)}</div>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;">
              <button class="pill-btn ${this.teamCount === 2 ? "active-tab" : ""}" id="bz-cnt-2" type="button">2人</button>
              <button class="pill-btn ${this.teamCount === 4 ? "active-tab" : ""}" id="bz-cnt-4" type="button">4人</button>
              <button class="pill-btn" id="bz-toggle-ans" type="button">看答案</button>
              <button class="pill-btn" id="bz-next-q" type="button">换题</button>
              <button class="pill-btn" id="bz-reset-scores" type="button">清零分</button>
            </div>
          </div>

          <div class="buzzer-grid ${this.teamCount === 2 ? "two" : "four"}" id="bz-grid">
            ${TEAMS.slice(0, this.teamCount)
              .map(
                (t, idx) => `
                <button class="buzzer-pad" data-team="${idx}" style="background:${t.bg};border-color:${t.border};" type="button">
                  <span class="buzzer-pad-name">${t.name}</span>
                  <span style="font-size:1.25rem;font-weight:700;opacity:0.9;">拍我抢答！</span>
                  <span class="buzzer-pad-score tabular" id="bz-sc-${idx}">得分：${this.teamScores[idx]}</span>
                </button>
              `
              )
              .join("")}
          </div>
        </div>

        <div id="bz-win" class="buzzer-win-banner hidden">
          <div style="font-size:1.5rem;font-weight:800;letter-spacing:0.2em;color:rgba(255,255,255,0.9);">率先拍中抢答！</div>
          <div id="bz-win-name" style="font-size:clamp(3.6rem,8vw,6.2rem);font-weight:900;color:#fff;"></div>
          <div id="bz-win-ans" style="font-size:1.55rem;font-weight:800;color:#fff6c7;"></div>
          <div class="modal-actions">
            <button id="bz-win-score" class="btn-gold" type="button" style="padding:16px 32px;font-size:1.2rem;">答对 +1 &amp; 下一题</button>
            <button id="bz-win-reset" class="btn-outline" type="button" style="background:rgba(0,0,0,0.35);color:#fff;border-color:#fff;">重置抢答（答错重抢）</button>
            <button id="bz-win-lottery" class="btn-outline" type="button" style="background:rgba(0,0,0,0.35);color:#fff;border-color:#fff;">去抽奖</button>
          </div>
        </div>
      `;

      const loadNextQuestion = () => {
        if (this.quizDeck.length === 0) {
          this.quizDeck = this.app.shuffle(this.app.getWords().quiz || []);
        }
        this.currentQuiz = this.quizDeck.pop() || {
          question: "题库为空，请老师在配置端添加闯关题目",
          answer: "—",
          category: "温馨提示",
        };
        this.showAnswer = false;
        body.querySelector("#bz-cat").textContent = this.currentQuiz.category || "听歌/常识抢答";
        body.querySelector("#bz-q").textContent = this.currentQuiz.question;
        const aEl = body.querySelector("#bz-a");
        aEl.textContent = `答案：${this.currentQuiz.answer}`;
        aEl.classList.add("hidden");
        body.querySelector("#bz-toggle-ans").textContent = "看答案";
      };

      const unlockPads = () => {
        this.locked = false;
        this.winnerTeam = -1;
        body.querySelector("#bz-win").classList.add("hidden");
        body.querySelectorAll(".buzzer-pad").forEach((p) => p.classList.remove("locked-out"));
      };

      this.app.bindTap(body.querySelector("#bz-cnt-2"), () => {
        this.teamCount = 2;
        this.mountBuzzer(body);
      });
      this.app.bindTap(body.querySelector("#bz-cnt-4"), () => {
        this.teamCount = 4;
        this.mountBuzzer(body);
      });
      this.app.bindTap(body.querySelector("#bz-toggle-ans"), () => {
        this.showAnswer = !this.showAnswer;
        body.querySelector("#bz-a").classList.toggle("hidden", !this.showAnswer);
        body.querySelector("#bz-toggle-ans").textContent = this.showAnswer ? "隐答案" : "看答案";
      });
      this.app.bindTap(body.querySelector("#bz-next-q"), () => {
        window.AudioEngine.playTap();
        loadNextQuestion();
        unlockPads();
      });
      this.app.bindTap(body.querySelector("#bz-reset-scores"), () => {
        this.teamScores = [0, 0, 0, 0];
        TEAMS.slice(0, this.teamCount).forEach((_, i) => {
          body.querySelector(`#bz-sc-${i}`).textContent = "得分：0";
        });
        window.AudioEngine.playTap();
      });

      body.querySelectorAll(".buzzer-pad").forEach((pad) => {
        const idx = Number(pad.dataset.team);
        this.app.bindPress(pad, (e) => {
          // 同步加锁，绝对保证先碰到的第一根手指独享抢答权
          if (this.locked) return;
          this.locked = true;
          this.winnerTeam = idx;
          window.AudioEngine.playBuzzer(idx);
          this.app.triggerShake("light");
          body.querySelectorAll(".buzzer-pad").forEach((other, j) => {
            if (j !== idx) other.classList.add("locked-out");
          });
          if (window.FX) {
            window.FX.burst(e.clientX || window.innerWidth / 2, e.clientY || window.innerHeight / 2, [TEAMS[idx].border, "#ffffff", "#ffd700"], 42);
          }

          const banner = body.querySelector("#bz-win");
          banner.style.background = TEAMS[idx].bg;
          body.querySelector("#bz-win-name").textContent = TEAMS[idx].name;
          body.querySelector("#bz-win-ans").textContent = this.showAnswer ? `参考答案：${this.currentQuiz.answer}` : "请答题！（点击下方计分或重抢）";
          banner.classList.remove("hidden");
        });
      });

      this.app.bindTap(body.querySelector("#bz-win-score"), () => {
        if (this.winnerTeam >= 0) {
          this.teamScores[this.winnerTeam] += 1;
          const scEl = body.querySelector(`#bz-sc-${this.winnerTeam}`);
          if (scEl) scEl.textContent = `得分：${this.teamScores[this.winnerTeam]}`;
          window.AudioEngine.playCorrect();
        }
        loadNextQuestion();
        unlockPads();
      });

      this.app.bindTap(body.querySelector("#bz-win-reset"), () => {
        window.AudioEngine.playTap();
        unlockPads();
      });

      this.app.bindTap(body.querySelector("#bz-win-lottery"), () => {
        window.AudioEngine.playTap();
        this.app.navigate("lottery");
      });
    },
  };

  window.Games = window.Games || {};
  window.Games["charades-buzzer"] = module;
})();
