/* games/gong-rhythm.js — 锣鼓节奏王（Web Audio 合成戏曲打击乐，无需外部音频） */
(function () {
  "use strict";

  const PATTERNS = [
    { name: "四击头 · 亮相", bpm: 96, offsets: [0, 0.75, 1.5, 2.25], sounds: ["drum", "drum", "drum", "gong"], desc: "演员出场亮相最经典的鼓点：哒—哒—哒—哐！" },
    { name: "小锣上场", bpm: 100, offsets: [0, 1, 2, 3], sounds: ["drum", "drum", "gong", "gong"], desc: "均匀四分音符，适合第一轮热身找手感。" },
    { name: "走马锣鼓", bpm: 120, offsets: [0, 0.5, 1, 1.5, 2, 3], sounds: ["drum", "cymbal", "drum", "cymbal", "drum", "gong"], desc: "前松后紧的马蹄步节奏，检验你的跟拍能力。" },
    { name: "急急风 · 冲刺", bpm: 138, offsets: [0, 0.44, 0.87, 1.3, 1.74, 2.17, 2.6, 3.04], sounds: ["drum", "drum", "cymbal", "drum", "drum", "cymbal", "drum", "gong"], desc: "武戏开打前的急促锣鼓，考验手速与稳定！" },
  ];

  const module = {
    container: null, app: null,
    tab: "listen", levelIdx: 0,
    state: "idle", // idle | listening | playing | result
    taps: [], timers: [], lastPlayTimes: [],
    best: 0, rounds: 0, lastResult: null,
    freeNotes: [], recording: false, recStart: 0, loopTimer: null, loopPlaying: false,

    mount(container, app) {
      this.container = container; this.app = app;
      try { this.best = Number(localStorage.getItem("party_gong_best")) || 0; } catch (_e) {}
      this._stopAll();
      this.state = "idle"; this.taps = []; this.lastResult = null;
      this.render();
    },

    unmount() {
      this._stopAll();
      this.container = null;
    },

    onEscape() {
      if (this.loopPlaying || this.recording) { this.stopLoop(); return true; }
      return false;
    },

    _ctx() {
      if (window.AudioEngine && typeof window.AudioEngine.ensureContext === "function") {
        const ctx = window.AudioEngine.ensureContext();
        if (ctx) return ctx;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this._ownCtx = this._ownCtx || new AC();
      return this._ownCtx;
    },

    _out(ctx) {
      if (window.AudioEngine && window.AudioEngine.master) return window.AudioEngine.master;
      return ctx.destination;
    },

    _later(fn, ms) {
      const id = setTimeout(() => {
        this.timers = this.timers.filter((x) => x !== id);
        fn();
      }, ms);
      this.timers.push(id);
      return id;
    },

    _stopAll() {
      this.timers.forEach((id) => clearTimeout(id));
      this.timers = [];
      this.stopLoop();
    },

    playSound(kind, vol = 1) {
      const ctx = this._ctx();
      if (!ctx) return;
      const now = ctx.currentTime;
      const out = this._out(ctx);
      try {
        if (kind === "drum") {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(165, now);
          osc.frequency.exponentialRampToValueAtTime(62, now + 0.18);
          gain.gain.setValueAtTime(0.55 * vol, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
          osc.connect(gain); gain.connect(out);
          osc.start(now); osc.stop(now + 0.28);
        } else if (kind === "cymbal") {
          const dur = 0.16;
          const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
          const data = buf.getChannelData(0);
          for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 2);
          const src = ctx.createBufferSource(); src.buffer = buf;
          const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 3600;
          const gain = ctx.createGain(); gain.gain.setValueAtTime(0.42 * vol, now);
          src.connect(hp); hp.connect(gain); gain.connect(out);
          src.start(now);
        } else {
          // gong 大锣：多泛音金属共鸣
          const ratios = [1, 1.43, 2.09, 2.67];
          const gains = [0.32, 0.2, 0.13, 0.08];
          ratios.forEach((r, i) => {
            const osc = ctx.createOscillator();
            const g = ctx.createGain();
            osc.type = "triangle";
            osc.frequency.setValueAtTime(148 * r, now);
            osc.frequency.exponentialRampToValueAtTime(132 * r, now + 1.2);
            g.gain.setValueAtTime(gains[i] * vol, now);
            g.gain.exponentialRampToValueAtTime(0.001, now + 1.6 - i * 0.2);
            osc.connect(g); g.connect(out);
            osc.start(now); osc.stop(now + 1.7);
          });
        }
      } catch (_e) {}
    },

    render() {
      if (!this.container) return;
      const esc = (s) => this.app.escapeHtml(s);
      const p = PATTERNS[this.levelIdx];
      this.container.innerHTML = `
        <div class="module-topbar">
          <div class="module-title">锣鼓节奏王 · 曲牌武场</div>
          <div class="topbar-group">
            <button class="pill-btn ${this.tab === "listen" ? "active-tab" : ""}" data-gr-tab="listen" type="button">听鼓点跟拍</button>
            <button class="pill-btn ${this.tab === "free" ? "active-tab" : ""}" data-gr-tab="free" type="button">自由合奏 · 循环回放</button>
          </div>
        </div>
        ${this.tab === "listen" ? `
        <div class="paper-card" style="flex:1;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:18px 24px;gap:12px;overflow-y:auto;">
          <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center;">
            ${PATTERNS.map((pt, i) => `<button class="pill-btn ${i === this.levelIdx ? "active-tab" : ""}" data-gr-lv="${i}" type="button">${esc(pt.name)}</button>`).join("")}
          </div>
          <div style="text-align:center;">
            <div class="sub-prompt">${esc(p.desc)}</div>
            <div style="font-size:0.9rem;color:#8d5c40;margin-top:4px;">BPM ${p.bpm} · 共 ${p.offsets.length} 声 · 史上最佳得分：<b style="color:#a8201b;">${this.best}</b> 分</div>
          </div>
          <div style="display:flex;gap:12px;align-items:center;justify-content:center;flex-wrap:wrap;min-height:56px;" id="gr-strip">
            ${this._stripHtml(p)}
          </div>
          <div class="gong-pad" id="gr-pad" role="button" tabindex="0" aria-label="敲击铜锣">
            <span>锣</span>
            <small style="font-size:0.85rem;font-weight:700;margin-top:4px;">点这里敲锣</small>
          </div>
          <div style="display:flex;gap:12px;flex-wrap:wrap;justify-content:center;align-items:center;">
            <button class="btn-gold" id="gr-start" type="button">${this.state === "idle" || this.state === "result" ? "▶ 听锣鼓示范" : "重新听示范"}</button>
            ${this.state === "playing" ? '<button class="btn-outline" id="gr-finish-now" type="button" style="color:#7e1717;background:#f5e3bf;border-color:#cfa051;">提前交卷</button>' : ""}
            <span class="hint-text">状态：${{ idle: "点「听锣鼓示范」先听一遍", listening: "仔细听锣鼓示范…", playing: `轮到你啦！点铜锣敲出节奏（还需 ${p.offsets.length - this.taps.length} 声）`, result: this.lastResult ? this.lastResult.title : "" }[this.state]}</span>
          </div>
          ${this.lastResult ? `<div class="ai-output-box" style="min-height:0;padding:12px 22px;font-size:1.1rem;text-align:center;">${esc(this.lastResult.detail)}</div>` : ""}
        </div>` : `
        <div class="paper-card" style="flex:1;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px;padding:24px;">
          <div class="sub-prompt" style="text-align:center;">点击乐器合奏锣鼓点！可录下 4 小节节奏并无限循环回放，全班一起合奏。</div>
          <div style="display:flex;gap:24px;flex-wrap:wrap;justify-content:center;align-items:center;">
            <button class="gong-pad" data-free-inst="drum" type="button" style="width:200px;height:200px;font-size:2.2rem;background:radial-gradient(circle,#c94332,#8e1c16);color:#fff2cc;border-color:#3c1d10;"><span>堂鼓</span><small style="font-size:0.8rem;">咚</small></button>
            <button class="gong-pad" data-free-inst="gong" type="button" style="width:250px;height:250px;"><span>大锣</span><small style="font-size:0.8rem;">哐</small></button>
            <button class="gong-pad" data-free-inst="cymbal" type="button" style="width:200px;height:200px;font-size:2.2rem;"><span>镲</span><small style="font-size:0.8rem;">锵</small></button>
          </div>
          <div style="display:flex;gap:12px;flex-wrap:wrap;justify-content:center;">
            <button class="btn-gold" id="fr-rec" type="button">${this.recording ? "■ 停止录音并回放" : "● 录音 4 小节（约 5 秒）"}</button>
            <button class="pill-btn ${this.loopPlaying ? "active-tab" : ""}" id="fr-loop" type="button">${this.loopPlaying ? "停止循环回放" : "循环回放已录鼓点"}</button>
            <button class="pill-btn" id="fr-clear" type="button">清空录音</button>
          </div>
          <div class="hint-text" id="fr-status">${this.freeNotes.length ? `已录制 ${this.freeNotes.length} 个打击点` : "尚未录音"}</div>
        </div>`}
      `;
      this._bindEvents();
    },

    _stripHtml(p) {
      if (this.state === "idle") return '<span class="hint-text">节奏可视化圆点将在示范时出现</span>';
      const targetCount = p.offsets.length;
      let html = "";
      for (let i = 0; i < targetCount; i++) {
        let active = false, done = false;
        if (this.state === "listening" && this._activeListenIdx === i) active = true;
        if ((this.state === "playing" || this.state === "result") && i < this.taps.length) done = true;
        html += `<span style="display:inline-flex;align-items:center;justify-content:center;width:${active ? 54 : 42}px;height:${active ? 54 : 42}px;border-radius:50%;font-weight:900;color:#fff;background:${done ? "#2f9f68" : active ? "#c92c20" : "#d9c7a3"};transition:transform 0.1s ease;">${i + 1}</span>`;
      }
      return html;
    },

    _bindEvents() {
      this.container.querySelectorAll("[data-gr-tab]").forEach((b) => this.app.bindTap(b, () => {
        this._stopAll(); this.state = "idle"; this.taps = []; this.lastResult = null;
        this.tab = b.dataset.grTab; this.render();
      }));
      this.container.querySelectorAll("[data-gr-lv]").forEach((b) => this.app.bindTap(b, () => {
        this._stopAll(); this.levelIdx = Number(b.dataset.grLv); this.state = "idle"; this.taps = []; this.lastResult = null;
        window.AudioEngine.playTap(); this.render();
      }));
      this.app.bindTap(this.container.querySelector("#gr-start"), () => this.startListen());
      this.app.bindTap(this.container.querySelector("#gr-finish-now"), () => this.evaluate());
      const pad = this.container.querySelector("#gr-pad");
      if (pad) {
        pad.addEventListener("pointerdown", (e) => {
          e.preventDefault();
          if (this.state === "playing") this.hitGong();
          else { this.playSound("gong", 0.8); this._flashPad(); }
        });
      }

      // Free tab
      this.container.querySelectorAll("[data-free-inst]").forEach((btn) => {
        btn.addEventListener("pointerdown", (e) => {
          e.preventDefault();
          const kind = btn.dataset.freeInst;
          this.playSound(kind, 0.9);
          btn.classList.add("hit");
          setTimeout(() => btn.classList.remove("hit"), 120);
          if (this.recording) this.freeNotes.push({ kind, dt: (performance.now() - this.recStart) / 1000 });
        });
      });
      this.app.bindTap(this.container.querySelector("#fr-rec"), () => {
        if (this.recording) { this.stopLoop(); this.render(); return; }
        this.stopLoop();
        this.freeNotes = [];
        this.recording = true;
        this.recStart = performance.now();
        window.AudioEngine.playTap();
        this.render();
        this._later(() => {
          if (!this.recording) return;
          this.recording = false;
          this.loopPlaying = true;
          this._startLoopPlayback();
          this.render();
          this.app.toast("录音完成，正在循环回放你的锣鼓点！", false);
        }, 4800);
      });
      this.app.bindTap(this.container.querySelector("#fr-loop"), () => {
        if (this.loopPlaying) { this.stopLoop(); this.render(); }
        else { if (!this.freeNotes.length) { this.app.toast("请先点「录音」录一段鼓点", true); return; } this.loopPlaying = true; this._startLoopPlayback(); this.render(); }
      });
      this.app.bindTap(this.container.querySelector("#fr-clear"), () => { this.stopLoop(); this.freeNotes = []; this.render(); });
    },

    _flashPad() {
      const pad = this.container?.querySelector("#gr-pad");
      if (!pad) return;
      pad.classList.add("hit");
      setTimeout(() => pad.classList.remove("hit"), 110);
    },

    startListen() {
      this._stopAll();
      const p = PATTERNS[this.levelIdx];
      const beatMs = (60 / p.bpm) * 1000;
      this.state = "listening";
      this.taps = [];
      this.lastResult = null;
      this._activeListenIdx = -1;
      window.AudioEngine.unlock?.();
      this.render();
      p.offsets.forEach((off, idx) => {
        this._later(() => {
          if (!this.container || this.state !== "listening") return;
          this.playSound(p.sounds[idx], 1);
          this._activeListenIdx = idx;
          const strip = this.container.querySelector("#gr-strip");
          if (strip) strip.innerHTML = this._stripHtml(p);
        }, 700 + off * beatMs);
      });
      const totalMs = 700 + p.offsets[p.offsets.length - 1] * beatMs + 850;
      this._later(() => {
        if (!this.container) return;
        this.state = "playing";
        this._activeListenIdx = -1;
        this.taps = [];
        this.render();
      }, totalMs);
    },

    hitGong() {
      this.playSound("gong", 1);
      this._flashPad();
      const p = PATTERNS[this.levelIdx];
      this.taps.push(performance.now());
      const strip = this.container.querySelector("#gr-strip");
      if (strip) strip.innerHTML = this._stripHtml(p);
      this.renderStatusHint(p);
      if (this.taps.length >= p.offsets.length) {
        this._later(() => { if (this.state === "playing") this.evaluate(); }, 260);
      }
    },

    renderStatusHint(p) {
      const info = this.container.querySelector(".hint-text");
      if (info) info.textContent = `已敲 ${this.taps.length} / ${p.offsets.length} 声（敲完自动评分）`;
    },

    evaluate() {
      const p = PATTERNS[this.levelIdx];
      const taps = this.taps.slice(0, p.offsets.length);
      if (taps.length < 2) {
        this.app.toast("至少敲 2 下才能评节奏哦", true);
        this.state = "idle"; this.render();
        return;
      }
      const targetTimes = p.offsets.map((o) => o * 1000); // ms relative
      // Compare intervals up to available taps count (or normalize against full length if premature submit)
      const count = taps.length - 1;
      let sumRatio = 0;
      const details = [];
      for (let i = 1; i <= count; i++) {
        const tIv = targetTimes[i] - targetTimes[i - 1];
        const pIv = taps[i] - taps[i - 1];
        const err = Math.abs(pIv - tIv);
        const ratio = Math.min(1.5, err / Math.max(160, tIv * 0.42));
        sumRatio += ratio;
        details.push(Math.round(pIv - tIv) > 0 ? `第${i + 1}拍稍慢` : `第${i + 1}拍稍快`);
      }
      const avgRatio = sumRatio / Math.max(1, count);
      const score = Math.max(0, Math.round(100 - avgRatio * 85));
      this.state = "result";
      this.rounds += 1;
      if (score > this.best) {
        this.best = score;
        try { localStorage.setItem("party_gong_best", String(this.best)); } catch (_e) {}
      }
      const title = score >= 90 ? "满堂彩！锣鼓名师就是你！" : score >= 75 ? "有板有眼，功底扎实！" : score >= 55 ? "有惊无险，节奏基本稳住！" : "锣鼓点跑调啦，再听一遍示范！";
      this.lastResult = {
        title: `${title} · 得分 ${score} 分`,
        detail: `你的节奏与示范平均偏差约 ${Math.round(avgRatio * 180)} ms（${details.slice(0, 4).join("，") || "节奏完美"}）。点下方按钮再来一轮，速度会逐步升级！`,
      };
      if (score >= 75) {
        window.AudioEngine.playVictory?.() || window.AudioEngine.playCorrect();
        if (window.FX) window.FX.confetti(["#fae09b", "#e5b85c", "#c92c20"], 90);
        // 敲一嗓子「哐哐哐」庆祝
        this.playSound("gong", 1);
        this._later(() => this.playSound("gong", 0.85), 220);
        this._later(() => this.playSound("gong", 0.7), 420);
      } else {
        window.AudioEngine.playFreeze();
      }
      this.render();
    },

    _startLoopPlayback() {
      this._clearLoopTimer();
      const durationMs = 4800;
      const notes = this.freeNotes.slice();
      const runCycle = () => {
        if (!this.loopPlaying) return;
        const start = performance.now();
        notes.forEach((n) => {
          this._later(() => {
            if (this.loopPlaying) this.playSound(n.kind, 0.75);
          }, n.dt * 1000);
        });
        const tick = () => {
          if (!this.loopPlaying) return;
          runCycle();
        };
        this._later(tick, durationMs);
        void start;
      };
      runCycle();
    },

    _clearLoopTimer() {
      // 所有循环定时器都走 _later 注册在 timers 中，停止时只清理超出本次新注册的项
      const arr = this.timers.slice();
      arr.forEach((id) => clearTimeout(id));
      this.timers = [];
    },

    stopLoop() {
      this.recording = false;
      this.loopPlaying = false;
      this.timers.forEach((id) => clearTimeout(id));
      this.timers = [];
    },
  };

  window.Games = window.Games || {};
  window.Games["gong-rhythm"] = module;
})();
