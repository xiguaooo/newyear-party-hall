/* ============================================================
 * games/draw-guess.js — 你画我猜 & 3 段盲画接力
 * 核心特性：
 *   1. 支持常规画板与 3 段盲画接力（可切换 左中右 / 上中下 3 栏）
 *   2. 每笔完整记录 { x, y, color, width, t, phase } 轨迹数据
 *   3. 盲画接力切换下一棒时遮挡前栏，仅露出边缘 10% 衔接线条
 *   4. 揭晓时拉开挡板并支持 2x / 4x / 8x 倍速绘画回放
 * ============================================================ */
(function () {
  "use strict";

  const PALETTE = [
    "#3d1a14", "#c82828", "#d98d08", "#b47d1e",
    "#2f8f5b", "#2b7de9", "#8b46d9", "#784b3e",
  ];
  const WIDTHS = [4, 8, 14, 24];

  const module = {
    container: null,
    app: null,
    canvas: null,
    ctx: null,
    mode: "classic", // "classic" | "relay"
    orientation: "h", // "h" (左中右) | "v" (上中下)
    phase: 0, // 0, 1, 2
    revealed: false,
    color: PALETTE[0],
    lineWidth: 8,
    isEraser: false,
    strokes: [], // [{ phase, color, width, points: [{x,y,color,width,t,phase}] }]
    activePointers: new Map(),
    wordDeck: [],
    currentWord: "",
    wordVisible: false,
    timerSeconds: 90,
    timerLeft: 90,
    timerId: null,
    replayRaf: null,
    replaying: false,
    resizeHandler: null,

    mount(container, app) {
      this.container = container;
      this.app = app;
      this.timerSeconds = Math.max(10, Number(this.app.getGameSettings().draw_guess_round_sec) || 90);
      this.timerLeft = this.timerSeconds;
      this.wordDeck = this.app.shuffle(this.app.getWords().draw_guess || []);
      this.currentWord = this.wordDeck.pop() || "";
      this.wordVisible = false;
      this.mode = "classic";
      this.orientation = "h";
      this.resetBoard(false);
      this.render();
      this._initCanvas();
      this._updateRelayUI();
      this.resizeHandler = () => this._resizeCanvas();
      window.addEventListener("resize", this.resizeHandler);
    },

    unmount() {
      this._stopTimer();
      this._stopReplay();
      if (this.resizeHandler) {
        window.removeEventListener("resize", this.resizeHandler);
        this.resizeHandler = null;
      }
      this.container = null;
    },

    render() {
      this.container.innerHTML = `
        <div class="module-topbar">
          <div class="module-title">画笔接力赛 · 3 段盲画</div>
          <div class="topbar-group">
            <button class="pill-btn ${this.mode === "classic" ? "active-tab" : ""}" id="dg-mode-classic" type="button">常规画板</button>
            <button class="pill-btn ${this.mode === "relay" ? "active-tab" : ""}" id="dg-mode-relay" type="button">3段盲画接力</button>
            <button class="pill-btn" id="dg-orient-btn" type="button">分栏：左中右</button>
            <button class="pill-btn active-tab" id="dg-goto-lottery" type="button">去抽奖</button>
          </div>
        </div>
        <div class="draw-wrap">
          <div class="draw-prompt-bar">
            <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
              <span style="color:var(--text-muted);font-weight:700;">题目：</span>
              <span class="draw-prompt-word" id="dg-word">${this.wordVisible ? this.app.escapeHtml(this.currentWord) : "••••••（已隐藏）"}</span>
              <button class="pill-btn" id="dg-toggle-word" type="button">显示题目</button>
              <button class="pill-btn" id="dg-next-word" type="button">换一题</button>
            </div>
            <div style="display:flex;align-items:center;gap:10px;">
              <span class="pill-btn" id="dg-phase-badge" style="color:var(--gold-hi);">第 1 棒 / 共 3 棒</span>
              <span class="tabular" id="dg-timer" style="font-size:1.55rem;font-weight:900;color:var(--gold-hi);min-width:56px;text-align:center;">${this.timerSeconds}s</span>
              <button class="pill-btn" id="dg-timer-btn" type="button">开始计时</button>
            </div>
          </div>

          <div class="draw-canvas-shell" id="dg-shell">
            <canvas id="dg-canvas"></canvas>
            <div id="dg-overlays"></div>
            <div id="dg-replay-badge" class="replay-badge hidden">回放中…</div>
          </div>

          <div class="draw-toolbar">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              ${PALETTE.map(
                (c, idx) => `<button class="color-swatch ${idx === 0 ? "selected" : ""}" data-color="${c}" style="background:${c};" type="button" aria-label="颜色 ${c}"></button>`
              ).join("")}
              <button class="pill-btn" id="dg-eraser" type="button">橡皮擦</button>
              <div style="width:1px;height:28px;background:rgba(255,255,255,0.18);margin:0 4px;"></div>
              ${WIDTHS.map(
                (w) => `<button class="width-btn ${w === this.lineWidth ? "selected" : ""}" data-w="${w}" type="button" aria-label="笔刷粗细 ${w}">
                  <span style="display:block;width:${Math.min(26, w + 4)}px;height:${Math.min(26, w + 4)}px;border-radius:50%;background:#fff;"></span>
                </button>`
              ).join("")}
            </div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;" id="dg-actions">
              <button class="pill-btn" id="dg-undo" type="button">撤销</button>
              <button class="pill-btn" id="dg-clear" type="button">清空</button>
              <button class="btn-gold" id="dg-next-phase" type="button" style="padding:10px 20px;font-size:1rem;">交下一棒 ➔</button>
              <button class="btn-outline hidden" id="dg-replay-2x" type="button" style="padding:9px 14px;font-size:0.95rem;">2× 回放</button>
              <button class="btn-outline hidden" id="dg-replay-4x" type="button" style="padding:9px 14px;font-size:0.95rem;">4× 回放</button>
              <button class="btn-outline hidden" id="dg-replay-8x" type="button" style="padding:9px 14px;font-size:0.95rem;">8× 回放</button>
              <button class="btn-gold hidden" id="dg-new-round" type="button" style="padding:10px 18px;font-size:0.98rem;">再玩一局</button>
            </div>
          </div>
        </div>
      `;

      // 模式切换
      this.app.bindTap(this.container.querySelector("#dg-mode-classic"), () => this.switchMode("classic"));
      this.app.bindTap(this.container.querySelector("#dg-mode-relay"), () => this.switchMode("relay"));
      this.app.bindTap(this.container.querySelector("#dg-orient-btn"), () => {
        if (this.mode !== "relay") return;
        this.orientation = this.orientation === "h" ? "v" : "h";
        this.container.querySelector("#dg-orient-btn").textContent =
          this.orientation === "h" ? "分栏：左中右" : "分栏：上中下";
        this.resetBoard(true);
      });
      this.app.bindTap(this.container.querySelector("#dg-goto-lottery"), () => this.app.navigate("lottery"));

      // 题目与计时
      this.app.bindTap(this.container.querySelector("#dg-toggle-word"), () => {
        this.wordVisible = !this.wordVisible;
        this._refreshWord();
      });
      this.app.bindTap(this.container.querySelector("#dg-next-word"), () => {
        window.AudioEngine.playTap();
        this.pickNextWord();
        this.wordVisible = true;
        this._refreshWord();
      });
      this.app.bindTap(this.container.querySelector("#dg-timer-btn"), () => {
        if (this.timerId) {
          this._stopTimer();
          this.container.querySelector("#dg-timer-btn").textContent = "继续计时";
        } else {
          if (this.timerLeft <= 0) this.timerLeft = this.timerSeconds;
          this._startTimer();
        }
      });

      // 工具栏
      this.container.querySelectorAll(".color-swatch").forEach((sw) => {
        this.app.bindTap(sw, () => {
          this.isEraser = false;
          this.color = sw.dataset.color;
          this.container.querySelector("#dg-eraser").classList.remove("active-tab");
          this.container.querySelectorAll(".color-swatch").forEach((x) => x.classList.toggle("selected", x === sw));
          window.AudioEngine.playTap();
        });
      });

      this.app.bindTap(this.container.querySelector("#dg-eraser"), () => {
        this.isEraser = !this.isEraser;
        this.container.querySelector("#dg-eraser").classList.toggle("active-tab", this.isEraser);
        window.AudioEngine.playTap();
      });

      this.container.querySelectorAll(".width-btn").forEach((wb) => {
        this.app.bindTap(wb, () => {
          this.lineWidth = Number(wb.dataset.w);
          this.container.querySelectorAll(".width-btn").forEach((x) => x.classList.toggle("selected", x === wb));
          window.AudioEngine.playTap();
        });
      });

      this.app.bindTap(this.container.querySelector("#dg-undo"), () => this.undo());
      this.app.bindTap(this.container.querySelector("#dg-clear"), () => this.clearActivePhase());
      this.app.bindTap(this.container.querySelector("#dg-next-phase"), () => this.advanceRelay());
      this.app.bindTap(this.container.querySelector("#dg-replay-2x"), () => this.startReplay(2));
      this.app.bindTap(this.container.querySelector("#dg-replay-4x"), () => this.startReplay(4));
      this.app.bindTap(this.container.querySelector("#dg-replay-8x"), () => this.startReplay(8));
      this.app.bindTap(this.container.querySelector("#dg-new-round"), () => {
        this.pickNextWord();
        this.wordVisible = false;
        this._refreshWord();
        this.resetBoard(true);
      });
    },

    switchMode(newMode) {
      this.mode = newMode;
      this.container.querySelector("#dg-mode-classic").classList.toggle("active-tab", newMode === "classic");
      this.container.querySelector("#dg-mode-relay").classList.toggle("active-tab", newMode === "relay");
      this.container.querySelector("#dg-orient-btn").classList.toggle("hidden", newMode !== "relay");
      window.AudioEngine.playTap();
      this.resetBoard(true);
    },

    pickNextWord() {
      if (this.wordDeck.length === 0) {
        this.wordDeck = this.app.shuffle(this.app.getWords().draw_guess || []);
      }
      this.currentWord = this.wordDeck.pop() || "";
      if (!this.currentWord) {
        this.currentWord = "词库为空，请老师在配置端添加画猜词条";
        this.app.toast("画猜词库为空，请先在配置端添加词条", true);
      }
    },

    _refreshWord() {
      const el = this.container.querySelector("#dg-word");
      const btn = this.container.querySelector("#dg-toggle-word");
      if (!el || !btn) return;
      el.textContent = this.wordVisible ? this.currentWord : "••••••（已隐藏）";
      btn.textContent = this.wordVisible ? "隐藏题目" : "显示题目";
    },

    resetBoard(redraw = true) {
      this._stopReplay();
      this._stopTimer();
      this.phase = 0;
      this.revealed = false;
      this.strokes = [];
      this.activePointers.clear();
      this.timerLeft = this.timerSeconds;
      if (redraw && this.canvas) {
        this._redrawAll();
        this._updateRelayUI();
        const tEl = this.container.querySelector("#dg-timer");
        if (tEl) tEl.textContent = `${this.timerLeft}s`;
        const tBtn = this.container.querySelector("#dg-timer-btn");
        if (tBtn) tBtn.textContent = "开始计时";
      }
    },

    _initCanvas() {
      this.canvas = this.container.querySelector("#dg-canvas");
      this.ctx = this.canvas.getContext("2d");
      this._resizeCanvas();

      this.canvas.addEventListener("pointerdown", (e) => this._onPointerDown(e));
      this.canvas.addEventListener("pointermove", (e) => this._onPointerMove(e));
      this.canvas.addEventListener("pointerup", (e) => this._onPointerUp(e));
      this.canvas.addEventListener("pointercancel", (e) => this._onPointerUp(e));
    },

    _resizeCanvas() {
      if (!this.canvas || !this.ctx) return;
      const shell = this.container.querySelector("#dg-shell");
      if (!shell) return;
      const rect = shell.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      this.canvas.width = Math.max(300, Math.round(rect.width * dpr));
      this.canvas.height = Math.max(200, Math.round(rect.height * dpr));
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this._redrawAll();
    },

    _logicalSize() {
      const shell = this.container.querySelector("#dg-shell");
      if (!shell) return { w: 1000, h: 500 };
      return { w: shell.clientWidth || 1000, h: shell.clientHeight || 500 };
    },

    _pointFromEvent(e) {
      const rect = this.canvas.getBoundingClientRect();
      const rawX = e.clientX - rect.left;
      const rawY = e.clientY - rect.top;
      const w = rect.width;
      const h = rect.height;

      if (this.mode !== "relay" || this.revealed) {
        return {
          x: Math.max(0, Math.min(w, rawX)),
          y: Math.max(0, Math.min(h, rawY)),
        };
      }

      // 盲画接力时把落笔严格限制在当前棒对应栏位内
      if (this.orientation === "h") {
        const minX = (this.phase / 3) * w;
        const maxX = ((this.phase + 1) / 3) * w;
        return {
          x: Math.max(minX, Math.min(maxX, rawX)),
          y: Math.max(0, Math.min(h, rawY)),
        };
      }
      const minY = (this.phase / 3) * h;
      const maxY = ((this.phase + 1) / 3) * h;
      return {
        x: Math.max(0, Math.min(w, rawX)),
        y: Math.max(minY, Math.min(maxY, rawY)),
      };
    },

    _isInActiveZone(e) {
      if (this.mode !== "relay" || this.revealed) return true;
      const rect = this.canvas.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / rect.width;
      const ny = (e.clientY - rect.top) / rect.height;
      const pos = this.orientation === "h" ? nx : ny;
      const start = this.phase / 3;
      const end = (this.phase + 1) / 3;
      return pos >= start - 0.01 && pos <= end + 0.01;
    },

    _onPointerDown(e) {
      if (this.replaying) return;
      if (this.mode === "relay" && !this.revealed && !this._isInActiveZone(e)) return;
      e.preventDefault();
      if (this.canvas.setPointerCapture) {
        try { this.canvas.setPointerCapture(e.pointerId); } catch (_err) {}
      }
      const pt = this._pointFromEvent(e);
      const strokeColor = this.isEraser ? "#fff8eb" : this.color;
      const strokeWidth = this.isEraser ? Math.max(22, this.lineWidth * 2.2) : this.lineWidth;
      const rec = {
        x: pt.x,
        y: pt.y,
        color: strokeColor,
        width: strokeWidth,
        t: Math.round(performance.now()),
        phase: this.mode === "relay" ? this.phase : 0,
      };
      const stroke = {
        phase: rec.phase,
        color: rec.color,
        width: rec.width,
        points: [rec],
      };
      this.strokes.push(stroke);
      this.activePointers.set(e.pointerId, stroke);
      this._drawDot(rec);
    },

    _onPointerMove(e) {
      const stroke = this.activePointers.get(e.pointerId);
      if (!stroke || this.replaying) return;
      e.preventDefault();
      const pt = this._pointFromEvent(e);
      const prev = stroke.points[stroke.points.length - 1];
      if (Math.hypot(pt.x - prev.x, pt.y - prev.y) < 1.8) return;
      const rec = {
        x: pt.x,
        y: pt.y,
        color: stroke.color,
        width: stroke.width,
        t: Math.round(performance.now()),
        phase: stroke.phase,
      };
      stroke.points.push(rec);
      this._drawSegment(prev, rec);
    },

    _onPointerUp(e) {
      this.activePointers.delete(e.pointerId);
    },

    _drawDot(pt) {
      this.ctx.fillStyle = pt.color;
      this.ctx.beginPath();
      this.ctx.arc(pt.x, pt.y, pt.width / 2, 0, Math.PI * 2);
      this.ctx.fill();
    },

    _drawSegment(p0, p1) {
      this.ctx.strokeStyle = p1.color;
      this.ctx.lineWidth = p1.width;
      this.ctx.lineCap = "round";
      this.ctx.lineJoin = "round";
      this.ctx.beginPath();
      this.ctx.moveTo(p0.x, p0.y);
      this.ctx.lineTo(p1.x, p1.y);
      this.ctx.stroke();
    },

    _drawGuides() {
      if (this.mode !== "relay" || this.revealed) return;
      const { w, h } = this._logicalSize();
      this.ctx.save();
      this.ctx.strokeStyle = "rgba(197, 155, 39, 0.55)";
      this.ctx.lineWidth = 2;
      this.ctx.setLineDash([8, 8]);
      for (let i = 1; i <= 2; i++) {
        this.ctx.beginPath();
        if (this.orientation === "h") {
          const x = (i / 3) * w;
          this.ctx.moveTo(x, 0);
          this.ctx.lineTo(x, h);
        } else {
          const y = (i / 3) * h;
          this.ctx.moveTo(0, y);
          this.ctx.lineTo(w, y);
        }
        this.ctx.stroke();
      }
      this.ctx.restore();
    },

    _redrawAll() {
      if (!this.ctx) return;
      const { w, h } = this._logicalSize();
      this.ctx.fillStyle = "#fff8eb";
      this.ctx.fillRect(0, 0, w, h);
      this._drawGuides();
      for (const stroke of this.strokes) {
        if (stroke.points.length === 1) {
          this._drawDot(stroke.points[0]);
        } else {
          for (let i = 1; i < stroke.points.length; i++) {
            this._drawSegment(stroke.points[i - 1], stroke.points[i]);
          }
        }
      }
    },

    undo() {
      if (this.replaying || this.strokes.length === 0) return;
      if (this.mode === "relay" && !this.revealed) {
        const lastIdx = this.strokes.findLastIndex
          ? this.strokes.findLastIndex((s) => s.phase === this.phase)
          : (() => {
              for (let i = this.strokes.length - 1; i >= 0; i--) {
                if (this.strokes[i].phase === this.phase) return i;
              }
              return -1;
            })();
        if (lastIdx >= 0) this.strokes.splice(lastIdx, 1);
      } else {
        this.strokes.pop();
      }
      window.AudioEngine.playTap();
      this._redrawAll();
    },

    clearActivePhase() {
      if (this.replaying) return;
      if (this.mode === "relay" && !this.revealed) {
        this.strokes = this.strokes.filter((s) => s.phase !== this.phase);
      } else {
        this.strokes = [];
      }
      window.AudioEngine.playTap();
      this._redrawAll();
    },

    advanceRelay() {
      if (this.mode !== "relay" || this.replaying) return;
      if (this.phase < 2) {
        this.phase += 1;
        window.AudioEngine.playCurtainWhoosh();
        this._updateRelayUI();
        this.app.toast(`已进入第 ${this.phase + 1} 棒！前一位仅保留 10% 衔接边缘`, false);
      } else if (!this.revealed) {
        this.revealed = true;
        this._stopTimer();
        window.AudioEngine.playCurtainWhoosh();
        window.AudioEngine.playVictory();
        this.wordVisible = true;
        this._refreshWord();
        this._redrawAll();
        this._updateRelayUI(true);
        if (window.FX) {
          window.FX.confetti(["#fae09b", "#d9a63c", "#c82828", "#fff8eb"], 56);
        }
      }
    },

    _updateRelayUI(animateReveal = false) {
      const ov = this.container.querySelector("#dg-overlays");
      const badge = this.container.querySelector("#dg-phase-badge");
      const nextBtn = this.container.querySelector("#dg-next-phase");
      const replayBtns = [
        this.container.querySelector("#dg-replay-2x"),
        this.container.querySelector("#dg-replay-4x"),
        this.container.querySelector("#dg-replay-8x"),
      ];
      const newRoundBtn = this.container.querySelector("#dg-new-round");

      if (this.mode === "classic") {
        ov.innerHTML = "";
        badge.textContent = "常规自由画板";
        nextBtn.classList.add("hidden");
        replayBtns.forEach((b) => b.classList.toggle("hidden", this.strokes.length === 0));
        newRoundBtn.classList.add("hidden");
        return;
      }

      if (this.revealed) {
        badge.textContent = "🎉 揭晓抽象大作！";
        nextBtn.classList.add("hidden");
        replayBtns.forEach((b) => b.classList.remove("hidden"));
        newRoundBtn.classList.remove("hidden");
        if (animateReveal) {
          ov.querySelectorAll(".relay-lock-zone").forEach((z) => z.remove());
          ov.querySelectorAll(".relay-curtain").forEach((c) => {
            c.classList.add(this.orientation === "h" ? "revealed-h" : "revealed-v");
          });
          setTimeout(() => {
            if (this.revealed && ov) ov.innerHTML = "";
          }, 600);
        } else {
          ov.innerHTML = "";
        }
        return;
      }

      badge.textContent = `第 ${this.phase + 1} 棒 / 共 3 棒`;
      nextBtn.classList.remove("hidden");
      nextBtn.textContent = this.phase < 2 ? `交第 ${this.phase + 2} 棒 ➔` : "✨ 揭晓大作！";
      replayBtns.forEach((b) => b.classList.add("hidden"));
      newRoundBtn.classList.add("hidden");

      // 渲染遮挡幕布（当前栏位之前全部遮挡，但紧邻当前棒的那一栏只遮挡 90%，保留 10% 衔接线条！）
      const html = [];
      const isH = this.orientation === "h";
      const segPct = 100 / 3;

      for (let i = 0; i < this.phase; i++) {
        const isAdjacent = i === this.phase - 1;
        const coverPct = isAdjacent ? segPct * 0.9 : segPct;
        const posPct = i * segPct;
        const style = isH
          ? `left:${posPct.toFixed(2)}%;top:0;bottom:0;width:${coverPct.toFixed(2)}%;`
          : `top:${posPct.toFixed(2)}%;left:0;right:0;height:${coverPct.toFixed(2)}%;`;
        html.push(
          `<div class="relay-curtain" style="${style}">
            <span>🔒 第 ${i + 1} 棒已封存</span>
            ${isAdjacent ? '<span style="font-size:0.88rem;color:var(--ink-muted);">边缘保留 10% 接力线</span>' : ""}
          </div>`
        );
      }

      // 未来尚未轮到的栏位半透明锁定
      for (let i = this.phase + 1; i < 3; i++) {
        const posPct = i * segPct;
        const style = isH
          ? `left:${posPct.toFixed(2)}%;top:0;bottom:0;width:${segPct.toFixed(2)}%;`
          : `top:${posPct.toFixed(2)}%;left:0;right:0;height:${segPct.toFixed(2)}%;`;
        html.push(`<div class="relay-lock-zone" style="${style}">等待第 ${i + 1} 棒</div>`);
      }

      ov.innerHTML = html.join("");
    },

    startReplay(speed = 4) {
      if (this.strokes.length === 0) {
        this.app.toast("还没有可回放的笔迹哦", true);
        return;
      }
      this._stopReplay();
      this.replaying = true;
      const { w, h } = this._logicalSize();
      this.ctx.fillStyle = "#fff8eb";
      this.ctx.fillRect(0, 0, w, h);

      const badge = this.container.querySelector("#dg-replay-badge");
      badge.classList.remove("hidden");
      badge.textContent = `${speed}× 回放中…`;

      // 把笔画展平为带压缩停顿时间轴的绘制事件队列
      const events = [];
      let virtualT = 0;
      let lastRawT = null;
      for (const stroke of this.strokes) {
        for (let i = 0; i < stroke.points.length; i++) {
          const p = stroke.points[i];
          if (lastRawT !== null) {
            const gap = Math.max(4, Math.min(120, p.t - lastRawT));
            virtualT += i === 0 ? Math.min(90, gap) : gap;
          }
          lastRawT = p.t;
          events.push({
            at: virtualT,
            isStart: i === 0,
            prev: i > 0 ? stroke.points[i - 1] : null,
            pt: p,
          });
        }
      }

      const startTime = performance.now();
      let cursor = 0;
      const step = (now) => {
        if (!this.container || !this.replaying) return;
        const elapsed = (now - startTime) * speed;
        while (cursor < events.length && events[cursor].at <= elapsed) {
          const ev = events[cursor];
          if (ev.isStart) this._drawDot(ev.pt);
          else this._drawSegment(ev.prev, ev.pt);
          if (this.mode === "relay") {
            badge.textContent = `${speed}× 回放中 · 第 ${ev.pt.phase + 1} 棒`;
          }
          cursor += 1;
        }
        if (cursor >= events.length) {
          this.replaying = false;
          badge.textContent = `✅ 回放完成（共 ${this.strokes.length} 笔）`;
          window.AudioEngine.playCorrect();
          setTimeout(() => {
            if (!this.replaying && badge) badge.classList.add("hidden");
          }, 1800);
          return;
        }
        this.replayRaf = requestAnimationFrame(step);
      };
      this.replayRaf = requestAnimationFrame(step);
    },

    _stopReplay() {
      this.replaying = false;
      if (this.replayRaf !== null) {
        cancelAnimationFrame(this.replayRaf);
        this.replayRaf = null;
      }
      const badge = this.container?.querySelector("#dg-replay-badge");
      if (badge) badge.classList.add("hidden");
    },

    _startTimer() {
      this._stopTimer();
      this.container.querySelector("#dg-timer-btn").textContent = "暂停";
      this.timerId = setInterval(() => {
        if (!this.container) return;
        this.timerLeft = Math.max(0, this.timerLeft - 1);
        const tEl = this.container.querySelector("#dg-timer");
        tEl.textContent = `${this.timerLeft}s`;
        if (this.timerLeft <= 10 && this.timerLeft > 0) {
          tEl.style.color = "var(--danger)";
          window.AudioEngine.playTick(1 - this.timerLeft / 10);
        } else {
          tEl.style.color = "var(--gold-hi)";
        }
        if (this.timerLeft === 0) {
          this._stopTimer();
          window.AudioEngine.playExplosion();
          this.app.toast("时间到！停笔准备猜题 / 揭晓！", false);
          this.container.querySelector("#dg-timer-btn").textContent = "重新计时";
        }
      }, 1000);
    },

    _stopTimer() {
      if (this.timerId !== null) {
        clearInterval(this.timerId);
        this.timerId = null;
      }
    },
  };

  window.Games = window.Games || {};
  window.Games["draw-guess"] = module;
})();
