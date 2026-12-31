/* ============================================================
 * games/reaction-duel.js — 极限反应对抗 · 色彩舒尔特双关接力
 * 唯一玩法：色彩反选 4 题 → 解锁 4×4 舒尔特 1→16（左右独立多点触控）
 * BO3 / BO5 只调整目标胜局，切换时不换玩法、不清比分、不动当前盘面。
 * ============================================================ */
(function () {
  "use strict";

  const STROOP_COLORS = [
    { name: "红", hex: "#ff4d5e", btn: "#ff6b6b" },
    { name: "蓝", hex: "#4db2ff", btn: "#57b6ff" },
    { name: "绿", hex: "#38e58a", btn: "#43df86" },
    { name: "黄", hex: "#ffd84d", btn: "#ffd84d" },
  ];
  const STROOP_TARGET = 4;

  const module = {
    container: null,
    app: null,
    bestOf: 3,
    scores: [0, 0],
    roundActive: false,
    lastMatchOver: false,
    timers: [],
    rafId: null,
    state: { sides: [], roundStartAt: 0 },

    mount(container, app) {
      this.container = container;
      this.app = app;
      this.bestOf = 3;
      this.scores = [0, 0];
      this.roundActive = false;
      this.lastMatchOver = false;
      this.renderShell();
      this.startMatch();
    },

    unmount() {
      this.roundActive = false;
      this._clearTimers();
      this.container = null;
      this.state = { sides: [], roundStartAt: 0 };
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

    _sound(name, ...args) {
      const fn = window.AudioEngine && window.AudioEngine[name];
      if (typeof fn === "function") fn.apply(window.AudioEngine, args);
    },

    renderShell() {
      this.container.innerHTML = `
        <div class="duel-root">
          <div class="module-topbar duel-topbar">
            <div class="module-title">⚡ 极限反应对抗 · 色彩舒尔特</div>
            <div class="topbar-group">
              <span class="pill-btn tabular duel-score-board" id="duel-score-board">蓝焰 0 : 0 赤金</span>
              <button class="pill-btn duel-bo-btn active-tab" data-bo="3" type="button">三局两胜（BO3）</button>
              <button class="pill-btn duel-bo-btn" data-bo="5" type="button">五局三胜（BO5）</button>
              <button id="duel-btn-restart" class="pill-btn" type="button">重开整场</button>
            </div>
          </div>
          <div class="duel-bo-explain">
            <span><b>BO3</b> = Best of 3，先赢 2 小局拿整场；<b>BO5</b> = Best of 5，先赢 3 小局拿整场。</span>
            <span class="duel-bo-tip">切换 BO 只改目标胜局，当前比分、题目和进度原样保留。</span>
          </div>
          <div id="duel-arena-root" class="duel-arena-root"></div>
          <div id="duel-cd" class="duel-countdown hidden">3</div>
          <div id="duel-modal" class="overlay-modal hidden" role="dialog" aria-modal="true">
            <div class="modal-card duel-win-card">
              <div class="duel-win-trophy">🏆</div>
              <h2 class="modal-title" id="duel-win-title"></h2>
              <p id="duel-win-sub" class="duel-win-sub"></p>
              <div class="modal-actions">
                <button id="duel-next-act" class="btn-gold" type="button">下一局</button>
                <button id="duel-lottery-act" class="btn-outline" type="button">赢家去抽奖 ➔</button>
              </div>
            </div>
          </div>
        </div>
      `;

      this.container.querySelectorAll("[data-bo]").forEach((btn) => {
        this.app.bindTap(btn, () => this.setBestOf(Number(btn.dataset.bo)));
      });
      this.app.bindTap(this.container.querySelector("#duel-btn-restart"), () => {
        this._sound("playTap");
        this.startMatch();
      });
      this.app.bindTap(this.container.querySelector("#duel-next-act"), () => {
        this._sound("playTap");
        if (this.lastMatchOver) this.startMatch();
        else this.startRound();
      });
      this.app.bindTap(this.container.querySelector("#duel-lottery-act"), () => {
        this._sound("playTap");
        this.app.navigate("lottery");
      });
    },

    setBestOf(n) {
      const next = Number(n) === 5 ? 5 : 3;
      const changed = this.bestOf !== next;
      this.bestOf = next;
      if (this.container) {
        this.container.querySelectorAll("[data-bo]").forEach((b) => {
          b.classList.toggle("active-tab", Number(b.dataset.bo) === next);
        });
        this.updateScoreHeader();
      }
      if (changed) {
        this._sound("playTap");
        const target = next / 2 + 0.5;
        const reached = this.scores.some((s) => s >= target);
        this.app.toast(
          reached
            ? `已改为先胜 ${target} 局；当前有队伍比分已达目标，本小局结束即结算。当前题目和进度不变`
            : `已改为${next === 3 ? "三局两胜（BO3）" : "五局三胜（BO5）"}：比分、题目与当前进度均保留`,
          false
        );
      }
    },

    updateScoreHeader() {
      if (!this.container) return;
      const target = this.bestOf === 5 ? 3 : 2;
      const el = this.container.querySelector("#duel-score-board");
      if (el) el.textContent = `蓝焰 ${this.scores[0]} : ${this.scores[1]} 赤金 · 先胜 ${target} 局`;
    },

    startMatch() {
      this._clearTimers();
      this.scores = [0, 0];
      this.lastMatchOver = false;
      if (this.container) this.container.querySelector("#duel-modal").classList.add("hidden");
      this.startRound();
    },

    startRound() {
      this._clearTimers();
      this.roundActive = false;
      if (!this.container) return;
      this.container.querySelector("#duel-modal").classList.add("hidden");
      const cd = this.container.querySelector("#duel-cd");
      cd.classList.add("hidden");
      this.updateScoreHeader();
      this.mountFused(this.container.querySelector("#duel-arena-root"));
      this.runCountdown();
    },

    runCountdown() {
      const cd = this.container.querySelector("#duel-cd");
      const steps = ["3", "2", "1", "开拍！"];
      cd.classList.remove("hidden");
      steps.forEach((txt, idx) => {
        this._later(() => {
          cd.textContent = txt;
          this._sound("playCountdown", idx === steps.length - 1);
          if (idx === steps.length - 1) {
            this.roundActive = true;
            this.state.roundStartAt = performance.now();
            this._startTicker();
            this._later(() => cd.classList.add("hidden"), 450);
          }
        }, idx * 620);
      });
    },

    _startTicker() {
      if (this.rafId !== null) cancelAnimationFrame(this.rafId);
      const tick = (now) => {
        if (!this.container || !this.roundActive) return;
        const elapsed = Math.max(0, (now - this.state.roundStartAt) / 1000);
        const timerEl = this.container.querySelector("#duel-elapsed");
        if (timerEl) timerEl.textContent = `${elapsed.toFixed(1)}s`;

        for (let side = 0; side < 2; side += 1) {
          const st = this.state.sides[side];
          const fEl = this.container.querySelector(`#duel-freeze-${side}`);
          if (!st || st.stage !== 1 || now >= st.frozenUntil) {
            fEl?.classList.add("hidden");
            continue;
          }
          if (fEl) fEl.classList.remove("hidden");
          const ft = this.container.querySelector(`#duel-ft-${side}`);
          if (ft) ft.textContent = `${(Math.max(0, st.frozenUntil - now) / 1000).toFixed(1)}s`;
        }
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    },

    winRound(winnerIdx, reasonText) {
      if (!this.roundActive) return;
      this.roundActive = false;
      this._clearTimers();
      const cd = this.container.querySelector("#duel-cd");
      if (cd) cd.classList.add("hidden");

      this.scores[winnerIdx] += 1;
      this.updateScoreHeader();
      const targetWins = this.bestOf === 5 ? 3 : 2;
      const matchOver = this.scores[winnerIdx] >= targetWins;
      this.lastMatchOver = matchOver;
      const winnerName = winnerIdx === 0 ? "蓝焰队（左半场）" : "赤金队（右半场）";
      const accent = winnerIdx === 0 ? "#4db2ff" : "#ffcf5a";

      this._sound("playVictory");
      this.app.triggerShake?.(matchOver ? "heavy" : "light");
      if (window.FX) {
        window.FX.confetti?.(["#fae09b", "#d9a63c", accent, "#ffffff"], matchOver ? 140 : 70);
        if (matchOver) {
          window.FX.celebrate?.("SSR");
          window.FX.firework?.(window.innerWidth * 0.3, window.innerHeight * 0.3, [accent, "#ffd166", "#fff7e6"], 120);
          window.FX.firework?.(window.innerWidth * 0.7, window.innerHeight * 0.28, ["#ff5e62", accent, "#ffffff"], 120);
        } else {
          window.FX.burst?.(winnerIdx === 0 ? window.innerWidth * 0.25 : window.innerWidth * 0.75, window.innerHeight * 0.5, [accent, "#ffffff"], 50);
        }
      }

      const modal = this.container.querySelector("#duel-modal");
      const title = this.container.querySelector("#duel-win-title");
      const sub = this.container.querySelector("#duel-win-sub");
      const nextBtn = this.container.querySelector("#duel-next-act");

      title.style.color = accent;
      if (matchOver) {
        title.textContent = `${winnerName} 拿下总冠军！`;
        sub.textContent = `总比分 ${this.scores[0]} : ${this.scores[1]}（先胜 ${targetWins} 局）· ${reasonText} · 请赢家上台荣耀开奖！`;
        nextBtn.textContent = "再战一场（比分清零）";
      } else {
        title.textContent = `${winnerName} 赢下本小局！`;
        sub.textContent = `当前比分 ${this.scores[0]} : ${this.scores[1]} · 先胜 ${targetWins} 局拿整场 · ${reasonText}`;
        nextBtn.textContent = "进入下一小局（仍是双关接力）";
      }

      this._later(() => modal.classList.remove("hidden"), 280);
    },

    _nextStroopQuestion(side) {
      const st = this.state.sides[side];
      const wordObj = STROOP_COLORS[Math.floor(Math.random() * STROOP_COLORS.length)];
      const pool = STROOP_COLORS.filter((c) => c.name !== wordObj.name);
      const inkObj = pool[Math.floor(Math.random() * pool.length)];
      st.ansColor = inkObj.name;
      const ch = this.container.querySelector(`#duel-char-${side}`);
      if (ch) {
        ch.textContent = wordObj.name;
        ch.style.color = inkObj.hex;
      }
    },

    _cellTheme(isLight) {
      return isLight
        ? { bg: "#fff8eb", fg: "#2b1410", border: "#d6a94b", cls: "duel-cell-light" }
        : { bg: "#171b28", fg: "#fff8eb", border: "#5b647a", cls: "duel-cell-dark" };
    },

    _gridHtml(side, nums) {
      return nums.map((n, pos) => {
        const row = Math.floor(pos / 4);
        const col = pos % 4;
        const theme = this._cellTheme((row + col) % 2 === 0);
        return `<button class="schulte-cell tabular duel-cell ${theme.cls}" data-side="${side}" data-num="${n}" data-bg="${theme.bg}" data-fg="${theme.fg}" style="background-color:${theme.bg};color:${theme.fg};border-color:${theme.border};opacity:1;" type="button" aria-label="${side === 0 ? "蓝焰" : "赤金"}方格数字 ${n}">${n}</button>`;
      }).join("");
    },

    mountFused(root) {
      const nums = [
        this.app.shuffle(Array.from({ length: 16 }, (_, i) => i + 1)),
        this.app.shuffle(Array.from({ length: 16 }, (_, i) => i + 1)),
      ];
      this.state = {
        roundStartAt: performance.now(),
        sides: [0, 1].map((i) => ({
          stage: 1,
          stroopDone: 0,
          frozenUntil: 0,
          ansColor: "",
          nextNum: 1,
          grid: nums[i],
        })),
      };

      const teamNames = ["蓝焰队", "赤金队"];
      const colors = ["#7cc3ff", "#ffd166"];
      root.innerHTML = `
        <div class="duel-progress-board">
          <div class="duel-rule-line">
            <span>① 看<b>字体颜色</b>点按钮（别读字义），答对 4 题解锁 →</span>
            <span>② 按 <b>1 → 16</b> 顺序点方格，先点完 16 赢本局！</span>
            <span class="duel-elapsed-box">用时 <b class="tabular" id="duel-elapsed">0.0s</b></span>
          </div>
          <div class="duel-top-progress-pair">
            ${[0, 1].map((side) => `
              <div class="duel-top-progress ${side === 0 ? "duel-p1" : "duel-p2"}" id="duel-top-progress-${side}">
                <b>${teamNames[side]}</b>
                <span class="duel-top-step" id="duel-top-s1-${side}">阶段1 色彩反选 <strong id="duel-top-stroop-${side}">0/4</strong></span>
                <span class="duel-arrow">➜</span>
                <span class="duel-top-step" id="duel-top-s2-${side}">阶段2 舒尔特 <strong id="duel-top-schulte-${side}">0/16</strong></span>
              </div>
            `).join("")}
          </div>
        </div>

        <div class="duel-wrap duel-fused-wrap">
          ${[0, 1].map((side) => `
            ${side === 1 ? '<div class="duel-divider"></div>' : ""}
            <div class="duel-side ${side === 0 ? "p1" : "p2"} duel-fused-side" id="duel-side-${side}">
              <div class="duel-side-head">
                <span class="duel-team-name" style="color:${colors[side]};">${side === 0 ? "🔷" : "🔥"} ${teamNames[side]}</span>
                <span class="duel-score-pill tabular" id="duel-side-status-${side}">阶段1：0 / 4</span>
              </div>
              <div class="duel-side-steps">
                <div class="duel-step-pill duel-step-active" id="duel-side-s1-${side}">色彩反选 <b id="duel-side-stroop-${side}">0/4</b></div>
                <span>→</span>
                <div class="duel-step-pill" id="duel-side-s2-${side}">舒尔特 <b id="duel-side-schulte-${side}">0/16</b></div>
              </div>

              <div class="duel-stage-body">
                <section class="duel-stroop-panel" id="duel-stroop-panel-${side}">
                  <div class="duel-panel-tip">看<b>字的墨水颜色</b>，不看字是什么！答错冻结 0.8 秒（进度不倒退）</div>
                  <div class="stroop-word-box duel-stroop-box">
                    <div class="stroop-char" id="duel-char-${side}">红</div>
                  </div>
                  <div class="stroop-btns duel-stroop-btns">
                    ${STROOP_COLORS.map((c) => `<button class="stroop-btn duel-stroop-btn" data-side="${side}" data-color="${c.name}" style="background:${c.btn};color:#161016;" type="button">${c.name}</button>`).join("")}
                  </div>
                  <div class="duel-freeze hidden" id="duel-freeze-${side}">
                    <div style="font-size:2.6rem;">❄️</div>
                    <div>答错冻结 · 进度保留</div>
                    <div class="tabular" id="duel-ft-${side}">0.8s</div>
                  </div>
                </section>

                <section class="duel-schulte-panel hidden" id="duel-schulte-panel-${side}">
                  <div class="duel-sch-head">
                    <span class="duel-sch-next" id="duel-sch-next-${side}">下一个点：<b>1</b></span>
                    <span class="duel-sch-hint" id="duel-sch-hint-${side}">按 1→16 顺序，不许跳号</span>
                  </div>
                  <div class="schulte-grid duel-schulte-grid" id="duel-grid-${side}">
                    ${this._gridHtml(side, nums[side])}
                  </div>
                </section>
              </div>
            </div>
          `).join("")}
        </div>
      `;

      this._nextStroopQuestion(0);
      this._nextStroopQuestion(1);

      root.querySelectorAll(".duel-stroop-btn").forEach((btn) => {
        const side = Number(btn.dataset.side);
        const picked = btn.dataset.color;
        this.app.bindPress(btn, () => this._pressStroop(side, picked, btn));
      });

      root.querySelectorAll(".duel-cell").forEach((cell) => {
        const side = Number(cell.dataset.side);
        const val = Number(cell.dataset.num);
        this.app.bindPress(cell, () => this._pressSchulte(side, val, cell));
      });
    },

    _pressStroop(side, picked, btn) {
      if (!this.roundActive) return;
      const st = this.state.sides[side];
      if (!st || st.stage !== 1 || performance.now() < st.frozenUntil) return;

      if (picked === st.ansColor) {
        st.stroopDone += 1;
        this._sound("playCorrect");
        btn.classList.add("duel-good-flash");
        this._later(() => btn.classList.remove("duel-good-flash"), 160);
        if (st.stroopDone >= STROOP_TARGET) {
          st.stage = 2;
          st.frozenUntil = 0;
          this._unlockSchulte(side);
          return;
        }
        this._updateSideProgress(side);
        this._nextStroopQuestion(side);
      } else {
        st.frozenUntil = performance.now() + 800;
        this._sound("playFreeze");
        this.app.triggerShake?.("light");
        const fEl = this.container.querySelector(`#duel-freeze-${side}`);
        fEl?.classList.remove("hidden");
      }
    },

    _unlockSchulte(side) {
      const sPanel = this.container.querySelector(`#duel-stroop-panel-${side}`);
      const gPanel = this.container.querySelector(`#duel-schulte-panel-${side}`);
      sPanel?.classList.add("hidden");
      gPanel?.classList.remove("hidden");
      this.container.querySelector(`#duel-freeze-${side}`)?.classList.add("hidden");
      this._updateSideProgress(side);
      this._sound("playCharge", 0.8);
      const name = side === 0 ? "蓝焰队" : "赤金队";
      this.app.toast(`${name} 完成色彩反选，解锁舒尔特 1→16！`, false);
    },

    _updateSideProgress(side) {
      const st = this.state.sides[side];
      if (!st || !this.container) return;
      const schDone = st.nextNum - 1;
      const setText = (id, val) => {
        const el = this.container.querySelector(`#${id}`);
        if (el) el.textContent = val;
      };
      setText(`duel-top-stroop-${side}`, `${st.stroopDone}/4`);
      setText(`duel-top-schulte-${side}`, `${schDone}/16`);
      setText(`duel-side-stroop-${side}`, `${st.stroopDone}/4`);
      setText(`duel-side-schulte-${side}`, `${schDone}/16`);
      setText(`duel-side-status-${side}`, st.stage === 1 ? `阶段1 色彩反选：${st.stroopDone}/4` : `阶段2 舒尔特：${schDone}/16`);

      const nextBox = this.container.querySelector(`#duel-sch-next-${side}`);
      if (nextBox) nextBox.innerHTML = st.nextNum <= 16 ? `下一个点：<b>${st.nextNum}</b>` : "已全部完成！";

      const pairs = [
        [`duel-top-s1-${side}`, st.stage === 1],
        [`duel-side-s1-${side}`, st.stage === 1],
        [`duel-top-s2-${side}`, st.stage === 2],
        [`duel-side-s2-${side}`, st.stage === 2],
      ];
      pairs.forEach(([id, active]) => {
        const el = this.container.querySelector(`#${id}`);
        if (!el) return;
        el.classList.toggle("duel-step-active", active);
        el.classList.toggle("duel-step-done", !active && st.stage === 2);
      });
    },

    _pressSchulte(side, val, cell) {
      if (!this.roundActive) return;
      const st = this.state.sides[side];
      if (!st || st.stage !== 2) return;
      if (val < st.nextNum) return; // 已完成的格子重复触碰忽略

      if (val === st.nextNum) {
        cell.classList.remove("err");
        cell.classList.add("done");
        cell.style.backgroundColor = "#2f8f5b";
        cell.style.color = "#ffffff";
        cell.style.borderColor = "#b8ffd0";
        cell.style.opacity = "1";
        this._sound("playTap");
        st.nextNum += 1;
        this._updateSideProgress(side);
        if (st.nextNum > 16) {
          const elapsed = ((performance.now() - this.state.roundStartAt) / 1000).toFixed(2);
          const team = side === 0 ? "蓝焰队" : "赤金队";
          this.winRound(side, `${team} 完成色彩反选 + 舒尔特全程仅用 ${elapsed} 秒！`);
        }
      } else {
        this._sound("playWrong");
        cell.classList.add("err");
        cell.style.backgroundColor = "#d62828";
        cell.style.color = "#ffffff";
        cell.style.borderColor = "#fff1c9";
        cell.style.opacity = "1";
        const hint = this.container.querySelector(`#duel-sch-hint-${side}`);
        if (hint) hint.textContent = `要点 ${st.nextNum}，别跳号！`;
        this._later(() => {
          cell.classList.remove("err");
          cell.style.backgroundColor = cell.dataset.bg;
          cell.style.color = cell.dataset.fg;
          cell.style.borderColor = cell.classList.contains("duel-cell-light") ? "#d6a94b" : "#5b647a";
          if (hint) hint.textContent = "按 1→16 顺序，不许跳号";
        }, 260);
      }
    },
  };

  window.Games = window.Games || {};
  window.Games["reaction-duel"] = module;
})();
