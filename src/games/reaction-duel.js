/* ============================================================
 * games/reaction-duel.js — 极限反应对抗（同屏双人多点触控 BO3 / BO5）
 * 内置 3 个小关卡：色彩反选 / 能量拔河 / 舒尔特方格
 * 所有按压均以 pointerId 独立追踪，确保两人同时猛拍互不吞触控
 * ============================================================ */
(function () {
  "use strict";

  const STROOP_COLORS = [
    { name: "红", hex: "#ff4757" },
    { name: "蓝", hex: "#4aa3ff" },
    { name: "绿", hex: "#2ed573" },
    { name: "黄", hex: "#ffcc33" },
  ];

  const MODE_LABELS = {
    random: "随机轮换",
    stroop: "色彩反选",
    tug: "能量拔河",
    schulte: "舒尔特方格",
  };

  const module = {
    container: null,
    app: null,
    bestOf: 3,
    selectedMode: "random",
    activeMini: "stroop",
    scores: [0, 0],
    roundActive: false,
    timers: [],
    rafId: null,
    state: {},

    mount(container, app) {
      this.container = container;
      this.app = app;
      this.bestOf = 3;
      this.selectedMode = "random";
      this.scores = [0, 0];
      this.renderShell();
      this.startRound();
    },

    unmount() {
      this._clearTimers();
      this.roundActive = false;
      this.container = null;
    },

    _clearTimers() {
      this.timers.forEach((id) => clearTimeout(id));
      this.timers = [];
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    },

    _later(fn, ms) {
      const id = setTimeout(() => {
        this.timers = this.timers.filter((t) => t !== id);
        if (this.container) fn();
      }, ms);
      this.timers.push(id);
      return id;
    },

    renderShell() {
      this.container.innerHTML = `
        <div class="module-topbar">
          <div class="module-title">⚡ 极限反应对抗 · <span id="duel-round-name">准备中</span></div>
          <div class="topbar-group">
            <span class="pill-btn tabular" id="duel-score-board" style="color:var(--gold-hi);font-size:1.05rem;">蓝焰 0 : 0 赤金</span>
            <button class="pill-btn ${this.bestOf === 3 ? "active-tab" : ""}" data-bo="3" type="button">BO3</button>
            <button class="pill-btn ${this.bestOf === 5 ? "active-tab" : ""}" data-bo="5" type="button">BO5</button>
            <select id="duel-mode-sel" class="pill-btn" style="background:#1c202c;color:var(--gold-hi);" aria-label="选择关卡">
              <option value="random">关卡：随机</option>
              <option value="stroop">关卡：色彩反选</option>
              <option value="tug">关卡：能量拔河</option>
              <option value="schulte">关卡：舒尔特方格</option>
            </select>
            <button id="duel-btn-restart" class="pill-btn" type="button">重开整场</button>
          </div>
        </div>
        <div id="duel-arena-root" style="flex:1;min-height:0;display:flex;flex-direction:column;"></div>
        <div id="duel-cd" class="duel-countdown hidden">3</div>
        <div id="duel-modal" class="overlay-modal hidden" role="dialog" aria-modal="true">
          <div class="modal-card">
            <div style="font-size:4rem;line-height:1;">🏆</div>
            <h2 class="modal-title" id="duel-win-title"></h2>
            <p id="duel-win-sub" style="font-size:1.25rem;color:var(--text-muted);"></p>
            <div class="modal-actions">
              <button id="duel-next-act" class="btn-gold" type="button">下一局</button>
              <button id="duel-lottery-act" class="btn-outline" type="button">赢家去抽奖 ➔</button>
            </div>
          </div>
        </div>
      `;

      const modeSel = this.container.querySelector("#duel-mode-sel");
      modeSel.value = this.selectedMode;
      modeSel.addEventListener("change", () => {
        this.selectedMode = modeSel.value;
        this.startMatch();
      });

      this.container.querySelectorAll("[data-bo]").forEach((btn) => {
        this.app.bindTap(btn, () => {
          this.bestOf = Number(btn.dataset.bo);
          this.container.querySelectorAll("[data-bo]").forEach((b) => b.classList.toggle("active-tab", b === btn));
          window.AudioEngine.playTap();
          this.startMatch();
        });
      });

      this.app.bindTap(this.container.querySelector("#duel-btn-restart"), () => {
        window.AudioEngine.playTap();
        this.startMatch();
      });

      this.app.bindTap(this.container.querySelector("#duel-lottery-act"), () => {
        window.AudioEngine.playTap();
        this.app.navigate("lottery");
      });
    },

    updateScoreHeader() {
      const target = this.bestOf === 5 ? 3 : 2;
      const el = this.container.querySelector("#duel-score-board");
      if (el) el.textContent = `蓝焰 ${this.scores[0]} : ${this.scores[1]} 赤金（先胜 ${target} 局）`;
      const nameEl = this.container.querySelector("#duel-round-name");
      if (nameEl) nameEl.textContent = MODE_LABELS[this.activeMini] || this.activeMini;
    },

    startMatch() {
      this.scores = [0, 0];
      this.container.querySelector("#duel-modal").classList.add("hidden");
      this.startRound();
    },

    pickMiniGame() {
      if (this.selectedMode !== "random") return this.selectedMode;
      const list = ["stroop", "tug", "schulte"];
      return list[Math.floor(Math.random() * list.length)];
    },

    startRound() {
      this._clearTimers();
      this.roundActive = false;
      this.container.querySelector("#duel-modal").classList.add("hidden");
      this.activeMini = this.pickMiniGame();
      this.updateScoreHeader();

      const root = this.container.querySelector("#duel-arena-root");
      if (this.activeMini === "stroop") this.mountStroop(root);
      else if (this.activeMini === "tug") this.mountTug(root);
      else this.mountSchulte(root);

      this.runCountdown();
    },

    runCountdown() {
      const cd = this.container.querySelector("#duel-cd");
      const steps = ["3", "2", "1", "开拍!"];
      cd.classList.remove("hidden");
      steps.forEach((txt, idx) => {
        this._later(() => {
          cd.textContent = txt;
          window.AudioEngine.playCountdown(idx === steps.length - 1);
          if (idx === steps.length - 1) {
            this.roundActive = true;
            this.state.roundStartAt = performance.now();
            this._later(() => cd.classList.add("hidden"), 420);
          }
        }, idx * 620);
      });
    },

    winRound(winnerIdx, reasonText) {
      if (!this.roundActive) return;
      this.roundActive = false;
      this._clearTimers();
      this.scores[winnerIdx] += 1;
      this.updateScoreHeader();

      const targetWins = this.bestOf === 5 ? 3 : 2;
      const matchOver = this.scores[winnerIdx] >= targetWins;
      const winnerName = winnerIdx === 0 ? "蓝焰队 (左)" : "赤金队 (右)";
      const accent = winnerIdx === 0 ? "#4aa3ff" : "#ffcc33";

      window.AudioEngine.playVictory();
      this.app.triggerShake(matchOver ? "heavy" : "light");
      if (window.FX) {
        if (matchOver) window.FX.confetti([accent, "#ffffff", "#f5d78e", "#ff5e62"], 68);
        else window.FX.burst(winnerIdx === 0 ? window.innerWidth * 0.25 : window.innerWidth * 0.75, window.innerHeight * 0.5, [accent, "#ffffff"], 40);
      }

      const modal = this.container.querySelector("#duel-modal");
      const title = this.container.querySelector("#duel-win-title");
      const sub = this.container.querySelector("#duel-win-sub");
      const nextBtn = this.container.querySelector("#duel-next-act");

      title.style.color = accent;
      if (matchOver) {
        title.textContent = `${winnerName} 拿下总冠军！`;
        sub.textContent = `总比分 ${this.scores[0]} : ${this.scores[1]} · ${reasonText} · 快请赢家上台荣耀开奖！`;
        nextBtn.textContent = "再战一场";
      } else {
        title.textContent = `${winnerName} 赢下本局！`;
        sub.textContent = `当前比分 ${this.scores[0]} : ${this.scores[1]} · ${reasonText}`;
        nextBtn.textContent = "进入下一局";
      }

      const freshNext = nextBtn.cloneNode(true);
      nextBtn.parentNode.replaceChild(freshNext, nextBtn);
      this.app.bindTap(freshNext, () => {
        window.AudioEngine.playTap();
        if (matchOver) this.startMatch();
        else this.startRound();
      });

      this._later(() => modal.classList.remove("hidden"), 260);
    },

    /* ---------------- 小关卡 1：色彩反选 ---------------- */
    mountStroop(root) {
      const TARGET = 8;
      this.state = {
        pts: [0, 0],
        frozenUntil: [0, 0],
        ansColor: [null, null],
      };

      root.innerHTML = `
        <div class="duel-wrap">
          ${[0, 1]
            .map(
              (side) => `
              ${side === 1 ? '<div class="duel-divider"></div>' : ""}
              <div class="duel-side ${side === 0 ? "p1" : "p2"}" id="stroop-side-${side}">
                <div class="duel-side-head">
                  <span style="color:${side === 0 ? "#82c4ff" : "#ffd580"};">${side === 0 ? "蓝焰队" : "赤金队"} · 点字体本身颜色</span>
                  <span class="duel-score-pill tabular" id="stroop-pts-${side}">0 / ${TARGET}</span>
                </div>
                <div class="stroop-word-box">
                  <div class="stroop-char" id="stroop-char-${side}">色</div>
                </div>
                <div class="stroop-btns">
                  ${STROOP_COLORS.map(
                    (c) => `<button class="stroop-btn" data-side="${side}" data-color="${c.name}" style="background:${c.hex};" type="button">${c.name}</button>`
                  ).join("")}
                </div>
                <div class="duel-freeze hidden" id="stroop-freeze-${side}">
                  <div style="font-size:3rem;">❄️</div>
                  <div>答错冰冻锁定！</div>
                  <div class="tabular" id="stroop-ft-${side}">1.5s</div>
                </div>
              </div>
            `
            )
            .join("")}
        </div>
      `;

      const nextQuestion = (side) => {
        const wordObj = STROOP_COLORS[Math.floor(Math.random() * STROOP_COLORS.length)];
        const pool = STROOP_COLORS.filter((c) => c.name !== wordObj.name);
        const inkObj = pool[Math.floor(Math.random() * pool.length)];
        this.state.ansColor[side] = inkObj.name;
        const ch = root.querySelector(`#stroop-char-${side}`);
        ch.textContent = wordObj.name;
        ch.style.color = inkObj.hex;
      };

      const renderPts = (side) => {
        root.querySelector(`#stroop-pts-${side}`).textContent = `${this.state.pts[side]} / ${TARGET}`;
      };

      nextQuestion(0);
      nextQuestion(1);

      root.querySelectorAll(".stroop-btn").forEach((btn) => {
        const side = Number(btn.dataset.side);
        const picked = btn.dataset.color;
        this.app.bindPress(btn, () => {
          if (!this.roundActive) return;
          if (performance.now() < this.state.frozenUntil[side]) return;

          if (picked === this.state.ansColor[side]) {
            this.state.pts[side] += 1;
            window.AudioEngine.playCorrect();
            renderPts(side);
            if (this.state.pts[side] >= TARGET) {
              this.winRound(side, `色彩反选率先拿到 ${TARGET} 分`);
              return;
            }
            nextQuestion(side);
          } else {
            this.state.pts[side] = Math.max(0, this.state.pts[side] - 1);
            renderPts(side);
            this.state.frozenUntil[side] = performance.now() + 1500;
            window.AudioEngine.playFreeze();
            this.app.triggerShake("light");
            const fEl = root.querySelector(`#stroop-freeze-${side}`);
            const fTxt = root.querySelector(`#stroop-ft-${side}`);
            fEl.classList.remove("hidden");
            const tickFreeze = () => {
              if (!this.container || !this.roundActive) {
                fEl.classList.add("hidden");
                return;
              }
              const left = this.state.frozenUntil[side] - performance.now();
              if (left <= 0) {
                fEl.classList.add("hidden");
                nextQuestion(side);
                return;
              }
              fTxt.textContent = `${(left / 1000).toFixed(1)}s`;
              this._later(tickFreeze, 100);
            };
            tickFreeze();
          }
        });
      });
    },

    /* ---------------- 小关卡 2：能量拔河 ---------------- */
    mountTug(root) {
      this.state = {
        pos: 0, // -100（P1 获胜）~ +100（P2 获胜）
        power: 0,
      };
      const STEP = 7.2;

      root.innerHTML = `
        <div class="tug-arena">
          <div style="text-align:center;font-size:1.2rem;color:var(--text-muted);font-weight:700;">
            疯狂猛拍己方能量区，把正中央光球推到对方底线直接绝杀！
          </div>
          <div class="tug-track-wrap" id="tug-track">
            <div class="tug-fill-p1" id="tug-fill-p1" style="transform:scaleX(0.5);"></div>
            <div class="tug-fill-p2" id="tug-fill-p2" style="transform:scaleX(0.5);"></div>
            <div class="tug-center-mark"></div>
            <div class="tug-orb" id="tug-orb"></div>
          </div>
          <div class="tug-pads">
            <button class="tug-pad p1" id="tug-pad-0" type="button">
              <span>⚡ 蓝焰队猛拍！</span>
              <span style="font-size:1.15rem;opacity:0.85;">支持多指同时连击</span>
            </button>
            <button class="tug-pad p2" id="tug-pad-1" type="button">
              <span>🔥 赤金队猛拍！</span>
              <span style="font-size:1.15rem;opacity:0.85;">支持多指同时连击</span>
            </button>
          </div>
        </div>
      `;

      const track = root.querySelector("#tug-track");
      const orb = root.querySelector("#tug-orb");
      const f1 = root.querySelector("#tug-fill-p1");
      const f2 = root.querySelector("#tug-fill-p2");

      const updateOrb = () => {
        const halfW = Math.max(180, track.clientWidth / 2 - 46);
        const tx = (this.state.pos / 100) * halfW;
        const scale = 1 + Math.min(0.68, this.state.power * 0.045);
        orb.style.transform = `translate3d(${tx.toFixed(1)}px, 0, 0) scale(${scale.toFixed(3)})`;
        const p1Ratio = Math.max(0.05, Math.min(0.95, 0.5 + this.state.pos / 200));
        f1.style.transform = `scaleX(${p1Ratio.toFixed(3)})`;
        f2.style.transform = `scaleX(${(1 - p1Ratio).toFixed(3)})`;
      };

      const pushSide = (side) => {
        if (!this.roundActive) return;
        this.state.power = Math.min(18, this.state.power + 1);
        this.state.pos += side === 0 ? STEP : -STEP;
        // 注意：P1 在左侧猛拍是把光球推向右侧底线（pos -> +100）
        const k = Math.abs(this.state.pos) / 100;
        window.AudioEngine.playCharge(k);
        if (k > 0.6) this.app.triggerShake("light");
        updateOrb();
        if (this.state.pos >= 100) {
          this.winRound(0, "能量拔河直接绝杀推爆右线！");
        } else if (this.state.pos <= -100) {
          this.winRound(1, "能量拔河直接绝杀推爆左线！");
        }
      };

      // 缓慢衰减光球体积
      const decay = () => {
        if (!this.container || this.activeMini !== "tug") return;
        if (this.state.power > 0) {
          this.state.power = Math.max(0, this.state.power - 0.14);
          updateOrb();
        }
        this.rafId = requestAnimationFrame(decay);
      };
      this.rafId = requestAnimationFrame(decay);

      this.app.bindPress(root.querySelector("#tug-pad-0"), () => pushSide(0));
      this.app.bindPress(root.querySelector("#tug-pad-1"), () => pushSide(1));
      updateOrb();
    },

    /* ---------------- 小关卡 3：舒尔特方格 ---------------- */
    mountSchulte(root) {
      this.state = {
        nextNum: [1, 1],
      };

      const nums0 = this.app.shuffle(Array.from({ length: 16 }, (_, i) => i + 1));
      const nums1 = this.app.shuffle(Array.from({ length: 16 }, (_, i) => i + 1));
      const grids = [nums0, nums1];

      root.innerHTML = `
        <div class="duel-wrap">
          ${[0, 1]
            .map(
              (side) => `
              ${side === 1 ? '<div class="duel-divider"></div>' : ""}
              <div class="duel-side ${side === 0 ? "p1" : "p2"}">
                <div class="duel-side-head">
                  <span style="color:${side === 0 ? "#82c4ff" : "#ffd580"};">${side === 0 ? "蓝焰队" : "赤金队"} · 顺序摸 1→16</span>
                  <span class="duel-score-pill tabular" id="sch-next-${side}">下一个：1</span>
                </div>
                <div class="schulte-grid" id="sch-grid-${side}">
                  ${grids[side]
                    .map(
                      (n) => `<button class="schulte-cell tabular" data-side="${side}" data-num="${n}" type="button">${n}</button>`
                    )
                    .join("")}
                </div>
              </div>
            `
            )
            .join("")}
        </div>
      `;

      root.querySelectorAll(".schulte-cell").forEach((cell) => {
        const side = Number(cell.dataset.side);
        const val = Number(cell.dataset.num);
        this.app.bindPress(cell, () => {
          if (!this.roundActive) return;
          if (val === this.state.nextNum[side]) {
            cell.classList.add("done");
            window.AudioEngine.playTap();
            this.state.nextNum[side] += 1;
            const label = root.querySelector(`#sch-next-${side}`);
            if (this.state.nextNum[side] > 16) {
              const elapsed = ((performance.now() - (this.state.roundStartAt || performance.now())) / 1000).toFixed(2);
              label.textContent = `完成 ${elapsed}s!`;
              this.winRound(side, `舒尔特方格用时 ${elapsed} 秒先完成！`);
            } else {
              label.textContent = `下一个：${this.state.nextNum[side]}`;
            }
          } else if (val > this.state.nextNum[side]) {
            window.AudioEngine.playWrong();
            cell.classList.add("err");
            this._later(() => cell.classList.remove("err"), 220);
          }
        });
      });
    },
  };

  window.Games = window.Games || {};
  window.Games["reaction-duel"] = module;
})();
