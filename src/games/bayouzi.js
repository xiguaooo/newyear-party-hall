/* ============================================================
 * games/bayouzi.js — 扒柚子 · 欢乐音乐动画舞台（纯展示版）
 * 点「点击开始」→ 立刻放音乐 + 柚子群舞 / 柚瓣飞舞 / 弹幕应援。
 * 无任何猜拳、换人、比分、段数目标或规则流程。
 * ============================================================ */
(function () {
  "use strict";

  const DEFAULT_TRACKS = [
    { rel: "media/music/bayouzi_bgm.mp3", label: "扒柚子专属 BGM" },
    { rel: "media/audio/爱我你就抱抱我.mp3", label: "爱我你就抱抱我" },
    { rel: "media/music/爱我你就抱抱我 - 林妙可_爱给网_aigei_com.mp3", label: "爱我你就抱抱我（备用）" },
  ];

  const SLOGANS = [
    "手速拉满，柚子见底！",
    "快乐不分瓣，全班一起甜！",
    "一剥开，好运自然来！",
    "酸甜到位，快乐翻倍！",
    "别慌别忙，先把皮扒光！",
    "柚香一响，新年登场！",
  ];

  const DANMAKU = ["开扒啦！", "加油！", "剥它！", "柚子自由！", "手速拉满！", "酸甜上头！", "再来一瓣！", "全班开炫！"];

  const fmtTime = (sec) => {
    const s = Math.max(0, Math.floor(sec || 0));
    return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  };

  function pomeloSvg(variant, prefix = "lv") {
    const gid = `${prefix}-skin-${variant}`;
    const accessory = variant % 4;
    let hat = "";
    if (accessory === 0) hat = '<path d="M44 82 Q100 62 156 82 L154 94 Q100 76 46 94 Z" fill="#c82828"/><circle cx="152" cy="80" r="9" fill="#ffd166"/>';
    else if (accessory === 1) hat = '<g stroke="#3d1a14" stroke-width="5" fill="rgba(255,255,255,.45)"><circle cx="78" cy="118" r="16"/><circle cx="122" cy="118" r="16"/><path d="M94 118 L106 118"/></g>';
    else if (accessory === 2) hat = '<g fill="#d63226"><path d="M140 52 L164 36 L166 64 Z"/><path d="M140 52 L118 34 L114 62 Z"/><circle cx="139" cy="52" r="8" fill="#ffd166"/></g>';
    else hat = '<text x="100" y="72" text-anchor="middle" font-size="34" font-weight="900" fill="#c82828">福</text>';

    return `<svg viewBox="0 0 200 230" aria-hidden="true">
      <defs>
        <radialGradient id="${gid}" cx="38%" cy="32%" r="68%">
          <stop offset="0%" stop-color="#fff08a"/>
          <stop offset="55%" stop-color="#f5c334"/>
          <stop offset="100%" stop-color="#d89015"/>
        </radialGradient>
      </defs>
      <ellipse cx="100" cy="216" rx="56" ry="10" fill="rgba(20,0,0,.32)"/>
      <g class="byz-arm byz-arm-l"><path d="M38 142 Q14 128 16 106" stroke="#e89f24" stroke-width="13" stroke-linecap="round" fill="none"/><circle cx="16" cy="103" r="9" fill="#ffd85a"/></g>
      <g class="byz-arm byz-arm-r"><path d="M162 142 Q186 124 184 102" stroke="#e89f24" stroke-width="13" stroke-linecap="round" fill="none"/><circle cx="184" cy="99" r="9" fill="#ffd85a"/></g>
      <ellipse cx="82" cy="205" rx="15" ry="9" fill="#8b4a16"/><ellipse cx="118" cy="205" rx="15" ry="9" fill="#8b4a16"/>
      <ellipse cx="100" cy="136" rx="74" ry="72" fill="url(#${gid})" stroke="#fff1a6" stroke-width="3"/>
      <g fill="rgba(190,120,15,.24)"><circle cx="66" cy="168" r="2.4"/><circle cx="88" cy="184" r="2"/><circle cx="132" cy="166" r="2.5"/><circle cx="54" cy="126" r="2"/><circle cx="144" cy="138" r="2"/></g>
      <path d="M96 67 C96 52 100 46 104 42" stroke="#6b7f1d" stroke-width="8" stroke-linecap="round" fill="none"/>
      <path d="M102 54 C126 26 158 34 152 50 C145 65 120 65 102 54 Z" fill="#5ea832" stroke="#d7f29a" stroke-width="2"/>
      <path d="M105 53 Q126 46 144 48" stroke="#3f7c1d" stroke-width="2.5" fill="none"/>
      ${hat}
      <g class="byz-face">
        <ellipse cx="77" cy="124" rx="6.5" ry="9" fill="#3a1c10"/><ellipse cx="123" cy="124" rx="6.5" ry="9" fill="#3a1c10"/>
        <circle cx="79" cy="120" r="2.5" fill="#fff"/><circle cx="125" cy="120" r="2.5" fill="#fff"/>
        <ellipse cx="64" cy="140" rx="10" ry="6" fill="rgba(232,72,64,.42)"/><ellipse cx="136" cy="140" rx="10" ry="6" fill="rgba(232,72,64,.42)"/>
        <path d="M86 143 Q100 158 114 143" stroke="#5b2412" stroke-width="5" stroke-linecap="round" fill="none"/>
      </g>
    </svg>`;
  }

  const module = {
    container: null,
    app: null,
    audio: null,
    started: false,
    playing: false,
    playBlocked: false,
    candidateIndex: 0,
    customBlobUrl: null,
    musicTitle: DEFAULT_TRACKS[0].label,
    musicNote: "正在预载默认音乐，点开始就放",
    volume: 0.8,
    lastVolume: 0.8,
    elapsed: 0,
    _raf: null,
    _lastTick: 0,
    _lastBarPaint: 0,
    _bannerTimer: null,
    _bannerIdx: 0,
    _probeToken: 0,
    _unmounted: false,

    mount(container, app) {
      this.container = container;
      this.app = app;
      this._unmounted = false;
      this.started = false;
      this.playing = false;
      this.playBlocked = false;
      this.candidateIndex = 0;
      this.customBlobUrl = null;
      this.musicTitle = DEFAULT_TRACKS[0].label;
      this.musicNote = "默认音乐预载中 · 点开始就放";
      this.elapsed = 0;
      this._bannerIdx = 0;
      const settings = (app.getSettings && app.getSettings()) || {};
      const vol = Number(settings.default_volume);
      this.volume = Number.isFinite(vol) && vol > 0 ? Math.min(1, Math.max(0.1, vol)) : 0.8;
      this.lastVolume = this.volume;

      this._ensureAudio();
      this.renderShell();
      this._bindControls();
      this._syncView();
      this._backgroundCheck();
    },

    unmount() {
      this._unmounted = true;
      this._stopLoop();
      this._probeToken += 1;
      if (this._bannerTimer) { clearInterval(this._bannerTimer); this._bannerTimer = null; }
      if (this.audio) {
        try {
          this.audio.pause();
          this.audio.removeAttribute("src");
          this.audio.load();
        } catch (_e) {}
        this.audio = null;
      }
      if (this.customBlobUrl) {
        try { URL.revokeObjectURL(this.customBlobUrl); } catch (_e) {}
        this.customBlobUrl = null;
      }
      this.container = null;
      this.app = null;
    },

    _ensureAudio() {
      if (this.audio) return this.audio;
      const a = new Audio();
      a.loop = true;
      a.preload = "auto";
      a.volume = this.volume;
      this._onPlay = () => { this.playing = true; this.playBlocked = false; this._syncView(); };
      this._onPause = () => { this.playing = false; this._syncView(); };
      this._onError = () => this._handleAudioError();
      a.addEventListener("play", this._onPlay);
      a.addEventListener("pause", this._onPause);
      a.addEventListener("error", this._onError);
      this.audio = a;
      this._setCandidateSrc(0, false);
      return a;
    },

    _setCandidateSrc(idx, autoplay) {
      const item = DEFAULT_TRACKS[idx];
      if (!item || !this.audio) return;
      this.candidateIndex = idx;
      this.musicTitle = item.label;
      this.musicNote = `已载入：${item.label}`;
      try {
        this.audio.src = this.app.resolveMediaUrl(item.rel);
        this.audio.load();
      } catch (_e) {}
      if (autoplay) this._playNow();
      this._syncView();
    },

    _backgroundCheck() {
      const token = ++this._probeToken;
      Promise.resolve(this.app.getMediaBaseUrl ? this.app.getMediaBaseUrl() : "").then(() => {
        if (this._unmounted || this._probeToken !== token || !this.audio) return;
        // 仅在还没开始展示、未选本地音乐前，用最新 mediaBase 刷新预载地址
        if (!this.started && !this.customBlobUrl && this.candidateIndex === 0) {
          try {
            this.audio.src = this.app.resolveMediaUrl(DEFAULT_TRACKS[0].rel);
            this.audio.load();
          } catch (_e) {}
        }
      }).catch(() => {});
    },

    _handleAudioError() {
      if (this._unmounted || this.customBlobUrl || this.candidateIndex < 0) return;
      const next = this.candidateIndex + 1;
      if (next < DEFAULT_TRACKS.length) {
        this.musicNote = `默认曲目未读到，自动切换：${DEFAULT_TRACKS[next].label}`;
        this._setCandidateSrc(next, this.started);
      } else {
        this.playBlocked = true;
        this.musicNote = "默认音乐文件暂未找到，请点「更换音乐」选本地 MP3，或点下方按钮重试";
        this._syncView();
      }
    },

    _playNow() {
      if (!this.audio) this._ensureAudio();
      const a = this.audio;
      if (!a.src) {
        if (this.customBlobUrl) a.src = this.customBlobUrl;
        else this._setCandidateSrc(0, false);
      }
      this.playBlocked = false;
      let p = null;
      try { p = a.play(); } catch (err) { p = Promise.reject(err); }
      if (p && typeof p.then === "function") {
        p.then(() => {
          if (this._unmounted) return;
          this.playing = true;
          this.playBlocked = false;
          this._syncView();
        }).catch((err) => {
          if (this._unmounted) return;
          this.playing = false;
          const name = err && err.name;
          if (name === "NotSupportedError" && !this.customBlobUrl && this.candidateIndex >= 0) {
            this._handleAudioError();
            return;
          }
          this.playBlocked = true;
          this.musicNote = name === "NotAllowedError"
            ? "浏览器拦了一下自动播放，再点一下下面的大按钮就能响"
            : `音乐暂未播起来（可点下方重试或「更换音乐」）：${(err && err.message) || "请换一首 MP3"}`;
          this._syncView();
        });
      }
      this._syncView();
    },

    // 用户点击事件链里同步调用，不做任何 await
    startShow() {
      this.started = true;
      this.elapsed = 0;
      this.musicNote = this.customBlobUrl ? `正在循环：${this.musicTitle}` : `正在循环：${this.musicTitle}`;
      if (this.audio) {
        try { this.audio.currentTime = 0; } catch (_e) {}
      }
      this._playNow(); // 直接同步触发 audio.play()
      this._startLoop();
      this._syncView();
    },

    toggleMusic() {
      if (!this.audio) return;
      if (!this.audio.paused) {
        try { this.audio.pause(); } catch (_e) {}
      } else {
        this._playNow();
      }
      this._syncView();
    },

    stopShow() {
      this.started = false;
      this.elapsed = 0;
      if (this.audio) {
        try { this.audio.pause(); this.audio.currentTime = 0; } catch (_e) {}
      }
      this._stopLoop();
      this._syncView();
    },

    _startLoop() {
      this._stopLoop();
      this._lastTick = performance.now();
      const tick = (now) => {
        if (this._unmounted || !this.started) return;
        const dt = Math.min(0.25, Math.max(0, (now - this._lastTick) / 1000));
        this._lastTick = now;
        if (this.audio && !this.audio.paused && !this.audio.ended) this.elapsed += dt;
        if (now - this._lastBarPaint > 110) {
          this._lastBarPaint = now;
          this._paintBars(now / 1000);
        }
        const tEl = this.container && this.container.querySelector("#byz-time-num");
        if (tEl) tEl.textContent = fmtTime(this.elapsed);
        this._raf = requestAnimationFrame(tick);
      };
      this._raf = requestAnimationFrame(tick);
      this._bannerTimer = setInterval(() => {
        if (this._unmounted || !this.container) return;
        this._bannerIdx = (this._bannerIdx + 1) % SLOGANS.length;
        const b = this.container.querySelector("#byz-slogan-text");
        if (b) {
          b.textContent = SLOGANS[this._bannerIdx];
          b.classList.remove("byz-pop-anim");
          void b.offsetWidth;
          b.classList.add("byz-pop-anim");
        }
      }, 4200);
    },

    _stopLoop() {
      if (this._raf) { cancelAnimationFrame(this._raf); this._raf = null; }
      if (this._bannerTimer) { clearInterval(this._bannerTimer); this._bannerTimer = null; }
    },

    _paintBars(t) {
      if (!this.container) return;
      const bars = this.container.querySelectorAll("#byz-bars i");
      const active = this.audio && !this.audio.paused;
      bars.forEach((bar, i) => {
        const wave = active
          ? 0.32 + 0.36 * Math.abs(Math.sin(t * 5.2 + i * 0.55)) + 0.28 * Math.abs(Math.sin(t * 8.7 - i * 0.33))
          : 0.12 + 0.08 * Math.abs(Math.sin(t * 1.6 + i * 0.4));
        bar.style.transform = `scaleY(${Math.min(1, wave).toFixed(3)})`;
      });
    },

    _pickLocalFile(file) {
      if (!file || !this.audio) return;
      if (this.customBlobUrl) {
        try { URL.revokeObjectURL(this.customBlobUrl); } catch (_e) {}
      }
      this.customBlobUrl = URL.createObjectURL(file);
      this.candidateIndex = -1;
      this.musicTitle = file.name.replace(/\.[^.]+$/, "");
      this.musicNote = `正在循环本地音乐：${file.name}`;
      this.started = true;
      try {
        this.audio.src = this.customBlobUrl;
        this.audio.load();
      } catch (_e) {}
      // 在文件选择 change 事件链里同步 play，并直接拉起舞台动画
      this._playNow();
      this._startLoop();
      this._syncView();
    },

    renderShell() {
      const petals = Array.from({ length: 12 }, (_, i) => `<span class="byz-petal byz-p-${i % 6}" style="left:${(5 + i * 8.1).toFixed(1)}%;animation-delay:${(-i * 1.37).toFixed(2)}s;animation-duration:${(6 + (i % 5) * 1.3).toFixed(1)}s"></span>`).join("");
      const confetti = Array.from({ length: 14 }, (_, i) => `<span class="byz-confetti byz-c-${i % 4}" style="left:${(3 + i * 7.2).toFixed(1)}%;animation-delay:${(-i * 0.91).toFixed(2)}s;animation-duration:${(4.5 + (i % 4) * 0.8).toFixed(1)}s"></span>`).join("");
      const danmaku = DANMAKU.map((w, i) => `<span class="byz-danmaku byz-dm-${i}" style="top:${(12 + (i * 10.5) % 68).toFixed(1)}%;animation-delay:${(-i * 3.4).toFixed(1)}s">${w}</span>`).join("");
      const bars = Array.from({ length: 20 }, (_, i) => `<i style="height:${32 + ((i * 17) % 52)}%;animation-delay:${(-i * 0.13).toFixed(2)}s"></i>`).join("");
      const fu = ["福", "开", "扒", "甜"].map((w, i) => `<span class="byz-fu byz-fu-${i}">${w}</span>`).join("");

      this.container.innerHTML = `
        <div class="byz-show" id="byz-root">
          <div class="byz-ambient" aria-hidden="true">
            <div class="byz-beam byz-beam-a"></div><div class="byz-beam byz-beam-b"></div>
            <div class="byz-beam byz-beam-c"></div><div class="byz-disc-bg"></div>
            ${petals}${confetti}${fu}
          </div>
          <div class="byz-topline">
            <button class="byz-mini-btn" id="byz-back" type="button">← 返回大厅</button>
            <div class="byz-music-chip">
              <span class="byz-eq-dot" aria-hidden="true"></span>
              <span id="byz-track-name">${this.app.escapeHtml(this.musicTitle)}</span>
            </div>
            <div class="byz-audio-tools">
              <label class="byz-mini-btn byz-file-btn">📂 更换音乐<input type="file" id="byz-file-input" accept="audio/*" hidden /></label>
              <button class="byz-mini-btn" id="byz-mute" type="button">${this.audio && this.audio.muted ? "🔇 已静音" : "🔊 音量"}</button>
              <input class="byz-vol" id="byz-vol" type="range" min="0" max="100" value="${Math.round(this.volume * 100)}" aria-label="音乐音量" />
            </div>
          </div>

          <section class="byz-view byz-idle-view" id="byz-idle">
            <div class="byz-lanterns" aria-hidden="true"><i>🍊</i><span>✦</span><i>🏮</i><span>✦</span><i>🍊</i></div>
            <div class="byz-big-title">🍊 扒柚子 · 欢乐开扒！</div>
            <div class="byz-big-sub">金黄一开，好运自来！今晚不比流程，只管音乐炸场、柚子开扒！</div>
            <button class="byz-start-btn" id="byz-start-btn" type="button">▶ 点击开始</button>
            <div class="byz-start-note">一点就开音乐、看动画，不用管规则</div>
            <div class="byz-preview-pomelos" aria-hidden="true">
              ${[0, 1, 2].map((n) => `<div class="byz-mini-pomelo byz-bob-${n}">${pomeloSvg(n, "pv")}</div>`).join("")}
            </div>
            <div class="byz-idle-music-line" id="byz-idle-music-line">${this.app.escapeHtml(this.musicNote)}</div>
          </section>

          <section class="byz-view byz-live-view" id="byz-live" style="display:none">
            <div class="byz-danmaku-layer" aria-hidden="true">${danmaku}</div>
            <div class="byz-banner" id="byz-banner"><span id="byz-slogan-text">${SLOGANS[0]}</span></div>
            <div class="byz-orbit-ring" aria-hidden="true"></div>
            <div class="byz-pomelo-row" id="byz-pomelo-row">
              ${[0, 1, 2, 3].map((n) => `<div class="byz-pomelo byz-pomelo-${n}" style="animation-delay:${(-n * 0.23).toFixed(2)}s">${pomeloSvg(n, "lv")}</div>`).join("")}
            </div>
            <div class="byz-bars" id="byz-bars" aria-hidden="true">${bars}</div>
            <div class="byz-live-bottom">
              <div class="byz-live-btns">
                <button class="byz-action-btn byz-pause-btn" id="byz-pause" type="button">⏸ 暂停音乐</button>
                <button class="byz-action-btn" id="byz-stop" type="button">⏹ 停止回待机</button>
              </div>
              <div class="byz-time-pill">已播放 <b id="byz-time-num" class="tabular">00:00</b></div>
            </div>
          </section>

          <button class="byz-unlock-btn" id="byz-unlock" type="button" style="display:none">🔊 点这里打开音乐</button>
        </div>
      `;
    },

    _bindControls() {
      const root = this.container;
      const on = (sel, ev, fn) => { const el = root.querySelector(sel); if (el) el.addEventListener(ev, fn); };
      // 直接 click 监听保证在浏览器用户激活链内同步 play()
      on("#byz-start-btn", "click", () => this.startShow());
      on("#byz-unlock", "click", () => this._playNow());
      on("#byz-pause", "click", () => this.toggleMusic());
      on("#byz-stop", "click", () => this.stopShow());
      on("#byz-back", "click", () => { if (this.app) this.app.navigate("games"); });
      on("#byz-mute", "click", () => {
        if (!this.audio) return;
        this.audio.muted = !this.audio.muted;
        this._syncView();
      });
      on("#byz-vol", "input", (e) => {
        const v = Math.max(0, Math.min(1, Number(e.target.value) / 100));
        this.volume = v;
        if (this.audio) {
          this.audio.volume = v;
          if (v > 0) this.audio.muted = false;
        }
        this._syncView();
      });
      on("#byz-file-input", "change", (e) => {
        const f = e.target.files && e.target.files[0];
        if (f) this._pickLocalFile(f);
        e.target.value = "";
      });
    },

    _syncView() {
      if (!this.container) return;
      const root = this.container.querySelector("#byz-root");
      if (!root) return;
      root.classList.toggle("is-started", this.started);
      root.classList.toggle("is-playing", !!(this.playing || (this.audio && !this.audio.paused)));
      const idle = this.container.querySelector("#byz-idle");
      const live = this.container.querySelector("#byz-live");
      if (idle) idle.style.display = this.started ? "none" : "flex";
      if (live) live.style.display = this.started ? "flex" : "none";

      const nameEl = this.container.querySelector("#byz-track-name");
      if (nameEl) nameEl.textContent = this.musicTitle;
      const noteEl = this.container.querySelector("#byz-idle-music-line");
      if (noteEl) noteEl.textContent = this.musicNote;
      const pauseBtn = this.container.querySelector("#byz-pause");
      if (pauseBtn) pauseBtn.textContent = (this.audio && !this.audio.paused) ? "⏸ 暂停音乐" : "▶ 继续音乐（动画继续）";
      const muteBtn = this.container.querySelector("#byz-mute");
      if (muteBtn) muteBtn.textContent = this.audio && this.audio.muted ? "🔇 已静音" : "🔊 音量";
      const vol = this.container.querySelector("#byz-vol");
      if (vol && document.activeElement !== vol) vol.value = String(Math.round((this.audio ? this.audio.volume : this.volume) * 100));
      const unlock = this.container.querySelector("#byz-unlock");
      if (unlock) unlock.style.display = this.playBlocked ? "block" : "none";
    },
  };

  window.Games = window.Games || {};
  window.Games["bayouzi"] = module;
})();
