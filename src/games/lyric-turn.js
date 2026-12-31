/* ============================================================
 * lyric-turn.js — 听词转身（极简舞台版）
 * 选歌 → 点「▶ 点击开始」放音乐 + 舞台动画 → 到点自动弹「转身！」或手动点词触发。
 * 无四队计分、无模式切换、无时间窗口参数面板、无临时词大表单。
 * ============================================================ */
(function () {
  "use strict";

  const DEFAULT_AUDIO = "media/audio/爱我你就抱抱我.mp3";
  const BACKUP_AUDIO = [
    "media/audio/爱我你就抱抱我.mp3",
    "media/music/爱我你就抱抱我 - 林妙可_爱给网_aigei_com.mp3",
    "media/music/bayouzi_bgm.mp3",
  ];
  const HOLD_MS = 3000;

  const fmtSec = (v) => {
    const s = Math.max(0, Math.floor(Number(v) || 0));
    return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  };

  function dancerSvg(i) {
    const hues = ["#ffdf8e", "#ffb85c", "#ffe9b8", "#ffd166", "#ff9f68"];
    const color = hues[i % hues.length];
    return `<svg viewBox="0 0 120 170" aria-hidden="true">
      <circle cx="60" cy="24" r="15" fill="${color}"/>
      <g stroke="${color}" stroke-width="15" stroke-linecap="round" fill="none">
        <path d="M60 46 L58 102"/>
        <path class="lt-arm-svg" d="M56 54 L24 ${30 + (i % 3) * 12}"/>
        <path class="lt-arm-svg r" d="M64 54 L96 ${24 + ((i + 1) % 3) * 12}"/>
        <path d="M58 100 L42 150"/><path d="M58 100 L78 148"/>
      </g>
    </svg>`;
  }

  const game = {
    app: null,
    container: null,
    songs: [],
    songIndex: 0,
    customSong: null,
    audio: null,
    audioObjectUrl: null,
    playing: false,
    started: false,
    playBlocked: false,
    autoPause: true,
    autoPauseSec: 3,
    firedMap: {},
    lastTime: 0,
    lastAutoFireAt: 0,
    turnActive: false,
    triggerCount: 0,
    activeWord: "",
    candidates: [],
    candidateIndex: 0,
    _timer: null,
    _resumeTimer: null,
    _hideTimer: null,
    _chimeTimer: null,
    _keyHandler: null,
    _unmounted: false,

    mount(container, app) {
      this.app = app;
      this.container = container;
      this._unmounted = false;
      this.playing = false;
      this.started = false;
      this.playBlocked = false;
      this.autoPause = true;
      this.firedMap = {};
      this.lastTime = 0;
      this.lastAutoFireAt = 0;
      this.turnActive = false;
      this.triggerCount = 0;
      this.activeWord = "";
      this.customSong = null;
      this._loadSongs();

      const a = new Audio();
      a.preload = "auto";
      a.loop = true;
      a.volume = 0.85;
      this._evPlay = () => { this.playing = true; this.playBlocked = false; this._syncPlaybackUi(); };
      this._evPause = () => { this.playing = false; this._syncPlaybackUi(); };
      this._evEnded = () => { this.playing = false; this._syncPlaybackUi(); };
      this._evError = () => this._onAudioError();
      this._evMeta = () => { if (!this._unmounted) { this._renderMarkers(); this._syncPlaybackUi(); } };
      a.addEventListener("play", this._evPlay);
      a.addEventListener("pause", this._evPause);
      a.addEventListener("ended", this._evEnded);
      a.addEventListener("error", this._evError);
      a.addEventListener("loadedmetadata", this._evMeta);
      this.audio = a;

      this._prepareCandidates(true);
      this.render();
      this._bindKey();
      this._timer = setInterval(() => this._tick(), 100);
    },

    unmount() {
      this._unmounted = true;
      this._clearTimers();
      if (this._keyHandler) {
        window.removeEventListener("keydown", this._keyHandler, true);
        this._keyHandler = null;
      }
      if (this.audio) {
        try {
          this.audio.pause();
          this.audio.removeEventListener("play", this._evPlay);
          this.audio.removeEventListener("pause", this._evPause);
          this.audio.removeEventListener("ended", this._evEnded);
          this.audio.removeEventListener("error", this._evError);
          this.audio.removeEventListener("loadedmetadata", this._evMeta);
          this.audio.removeAttribute("src");
          this.audio.load();
        } catch (_e) {}
        this.audio = null;
      }
      if (this.audioObjectUrl) {
        try { URL.revokeObjectURL(this.audioObjectUrl); } catch (_e) {}
        this.audioObjectUrl = null;
      }
      this.container = null;
      this.app = null;
    },

    onEscape() {
      if (this.turnActive) {
        this._dismissTurn(true);
        return true;
      }
      return false;
    },

    _clearTimers() {
      if (this._timer) { clearInterval(this._timer); this._timer = null; }
      clearTimeout(this._resumeTimer); this._resumeTimer = null;
      clearTimeout(this._hideTimer); this._hideTimer = null;
      clearTimeout(this._chimeTimer); this._chimeTimer = null;
      if (this._cdInterval) { clearInterval(this._cdInterval); this._cdInterval = null; }
    },

    _loadSongs() {
      const settings = (this.app && this.app.getSettings && this.app.getSettings()) || {};
      const raw = Array.isArray(settings.lyric_turn_songs) ? settings.lyric_turn_songs : [];
      this.songs = raw
        .filter((s) => s && s.enabled !== false)
        .map((s) => ({
          id: String(s.id || ""),
          title: String(s.title || "未命名歌曲"),
          artist: String(s.artist || ""),
          audio_path: String(s.audio_path || ""),
          triggers: (Array.isArray(s.triggers) ? s.triggers : [])
            .map((t) => ({ word: String(t && t.word || "").trim(), time_sec: Number(t && t.time_sec) }))
            .filter((t) => t.word && Number.isFinite(t.time_sec)),
        }));
      if (!this.songs.length) {
        this.songs = [{
          id: "default_candidate",
          title: "爱我你就抱抱我",
          artist: "默认候选音乐",
          audio_path: DEFAULT_AUDIO,
          isDefaultCandidate: true,
          triggers: [
            { word: "爱我", time_sec: -1 },
            { word: "抱抱", time_sec: -1 },
            { word: "亲亲", time_sec: -1 },
          ],
        }];
      }
      this.songIndex = this.songs.findIndex((s) => !!s.audio_path);
      if (this.songIndex < 0) this.songIndex = 0;
    },

    currentSong() {
      if (this.customSong) return this.customSong;
      if (!this.songs.length) return null;
      if (this.songIndex < 0 || this.songIndex >= this.songs.length) this.songIndex = 0;
      return this.songs[this.songIndex];
    },

    _resolve(rel) {
      if (!rel) return "";
      if (/^(blob:|data:|https?:)/i.test(rel)) return rel;
      return this.app.resolveMediaUrl ? this.app.resolveMediaUrl(rel) : rel;
    },

    _prepareCandidates(resetIndex) {
      const song = this.currentSong();
      const list = [];
      if (song) {
        if (song.custom && song.objectUrl) list.push(song.objectUrl);
        else if (song.audio_path) list.push(this._resolve(song.audio_path));
      }
      BACKUP_AUDIO.forEach((rel) => {
        const u = this._resolve(rel);
        if (u && !list.includes(u)) list.push(u);
      });
      this.candidates = list;
      if (resetIndex) this.candidateIndex = 0;
      if (this.audio && this.candidates.length) {
        this.audio.src = this.candidates[this.candidateIndex] || this.candidates[0];
        try { this.audio.load(); } catch (_e) {}
      }
      this.lastTime = 0;
      this.firedMap = {};
    },

    _onAudioError() {
      if (this._unmounted || !this.audio) return;
      if (this.candidateIndex + 1 < this.candidates.length) {
        const wasActive = this.started && (this._wantPlay !== false);
        this.candidateIndex += 1;
        this.musicFallbackUsed = true;
        try {
          this.audio.src = this.candidates[this.candidateIndex];
          this.audio.load();
        } catch (_e) {}
        this._setStatus(`原音频未读到，已自动切换备用伴奏（也可选本地歌曲）`, false);
        if (wasActive) this._playAudio();
        this._syncPlaybackUi();
      } else if (this.started) {
        this._setStatus("音频加载失败：请点左侧「临时选本地歌曲」选择电脑里的 MP3。", true);
      }
    },

    _playAudio() {
      if (!this.audio) return;
      if (!this.audio.src && this.candidates.length) {
        this.audio.src = this.candidates[0];
      }
      this._wantPlay = true;
      this.playBlocked = false;
      let p;
      try { p = this.audio.play(); } catch (err) { p = Promise.reject(err); }
      if (p && p.then) {
        p.then(() => {
          if (this._unmounted) return;
          this.playing = true;
          this.playBlocked = false;
          this._syncPlaybackUi();
        }).catch((err) => {
          if (this._unmounted) return;
          this.playing = false;
          this._wantPlay = false;
          if (err && err.name === "NotSupportedError" && this.candidateIndex + 1 < this.candidates.length) {
            this._onAudioError();
            return;
          }
          this.playBlocked = true;
          this._setStatus("音乐被系统拦了一下或文件读不出：再点一次「▶」或换本地 MP3。", true);
          this._syncPlaybackUi();
        });
      }
      this.playing = true;
      this._syncPlaybackUi();
    },

    _pauseAudio() {
      this._wantPlay = false;
      if (this.audio) {
        try { this.audio.pause(); } catch (_e) {}
      }
      this.playing = false;
      this._syncPlaybackUi();
    },

    startOrToggle() {
      if (!this.audio) return;
      if (!this.started) {
        this.started = true;
        if (this.audio.currentTime > 0.5) {
          try { this.audio.currentTime = 0; } catch (_e) {}
        }
        // 用户点击事件链中同步 play
        this._playAudio();
      } else if (!this.audio.paused) {
        clearTimeout(this._resumeTimer);
        this._resumeTimer = null;
        this._pauseAudio();
      } else {
        this._playAudio();
      }
      this._syncStageState();
    },

    selectSongValue(val) {
      this._dismissTurn(false, true);
      if (val === "__custom" && this.customSong) {
        // 保持临时歌曲
      } else if (val.startsWith("idx:")) {
        this.customSong = null;
        this.songIndex = Number(val.slice(4)) || 0;
      }
      this.firedMap = {};
      this._prepareCandidates(true);
      this.musicFallbackUsed = false;
      const song = this.currentSong();
      if (this.started && song) this._playAudio();
      this._renderSongInfo();
      this._renderWordButtons();
      this._renderMarkers();
      this._syncStageState();
      if (song && !song.audio_path && !(song.custom && song.objectUrl)) {
        this._setStatus("这首示例曲还没绑定音频文件，自动为你播放备用伴奏（也可选本地歌曲）", false);
      } else {
        this._setStatus("", false);
      }
    },

    loadLocalFile(file) {
      if (!file) return;
      if (this.audioObjectUrl) {
        try { URL.revokeObjectURL(this.audioObjectUrl); } catch (_e) {}
      }
      const url = URL.createObjectURL(file);
      this.audioObjectUrl = url;
      const cur = this.currentSong();
      this.customSong = {
        id: "local_tmp",
        title: file.name.replace(/\.[^.]+$/, ""),
        artist: "本地临时歌曲",
        audio_path: "",
        objectUrl: url,
        custom: true,
        triggers: cur ? cur.triggers.map((t) => ({ word: t.word, time_sec: -1 })) : [],
      };
      this.started = true;
      this._dismissTurn(false, true);
      this._prepareCandidates(true);
      this._renderSelect();
      this._renderSongInfo();
      this._renderWordButtons();
      this._renderMarkers();
      this._playAudio(); // change 用户手势链内直接播放
      this._syncStageState();
    },

    distinctWords() {
      const song = this.currentSong();
      const out = [];
      const seen = new Set();
      if (song) {
        song.triggers.forEach((t) => {
          if (!seen.has(t.word)) { seen.add(t.word); out.push(t); }
        });
      }
      return out.slice(0, 10);
    },

    triggerTurn(word, isAuto) {
      word = String(word || "自由口令").trim() || "自由口令";
      if (this.turnActive || this._unmounted || !this.container) return;
      this.turnActive = true;
      this.activeWord = word;
      this.triggerCount += 1;

      if (window.AudioEngine && window.AudioEngine.playAnnouncerChime) window.AudioEngine.playAnnouncerChime();
      this._chimeTimer = setTimeout(() => {
        if (!this._unmounted && window.AudioEngine && window.AudioEngine.playFreeze) window.AudioEngine.playFreeze();
      }, 240);
      if (window.FX && window.FX.burst) {
        window.FX.burst(window.innerWidth / 2, window.innerHeight * 0.46, ["#ffd166", "#ff5a4f", "#fff3c4", "#7be495"], 36);
      }

      const wasPlaying = !!(this.audio && !this.audio.paused);
      this._resumeAfterOverlay = wasPlaying && this.autoPause;
      clearTimeout(this._resumeTimer); this._resumeTimer = null;
      clearTimeout(this._hideTimer); this._hideTimer = null;

      if (this._resumeAfterOverlay) {
        try { this.audio.pause(); } catch (_e) {}
        this.playing = false;
        this._wantPlay = false;
      }

      const overlay = this.container.querySelector("#lt-overlay");
      if (overlay) {
        overlay.classList.remove("hidden");
        const wEl = overlay.querySelector("#lt-overlay-word");
        if (wEl) wEl.textContent = `字眼「${word}」`;
        const tagEl = overlay.querySelector("#lt-overlay-tag");
        if (tagEl) tagEl.textContent = isAuto ? "🎵 歌词卡点命中 · 全员准备！" : "🎯 主持人发令 · 随机抽查！";
        const cd0 = overlay.querySelector("#lt-overlay-cd");
        if (cd0) cd0.textContent = this.autoPause ? "快转身！" : "快转身！2.7 秒后自动收回";
      }
      const card = this.container.querySelector(".lt-stage-box");
      if (card) {
        card.classList.remove("lt-shake-hit");
        void card.offsetWidth;
        card.classList.add("lt-shake-hit");
      }
      const counter = this.container.querySelector("#lt-fired-num");
      if (counter) counter.textContent = String(this.triggerCount);
      this._renderWordButtons();
      this._syncPlaybackUi();

      const ms = this.autoPause ? HOLD_MS : 2700;
      const endAt = Date.now() + ms;
      if (this._resumeAfterOverlay) {
        const cd = overlay && overlay.querySelector("#lt-overlay-cd");
        const tickCd = () => {
          if (!this.turnActive || !cd) return;
          const left = Math.max(0, (endAt - Date.now()) / 1000);
          cd.textContent = left > 0.08 ? `${left.toFixed(1)} 秒后继续放歌` : "继续放歌 →";
        };
        tickCd();
        this._cdInterval = setInterval(tickCd, 100);
      }
      this._resumeTimer = setTimeout(() => {
        this._dismissTurn(true);
      }, ms);
    },

    _dismissTurn(resumeMusic, silent) {
      this.turnActive = false;
      clearTimeout(this._resumeTimer); this._resumeTimer = null;
      clearTimeout(this._hideTimer); this._hideTimer = null;
      if (this._cdInterval) { clearInterval(this._cdInterval); this._cdInterval = null; }
      if (this.container) {
        const overlay = this.container.querySelector("#lt-overlay");
        if (overlay) overlay.classList.add("hidden");
      }
      const shouldResume = resumeMusic && !!this._resumeAfterOverlay;
      this._resumeAfterOverlay = false;
      if (!silent) this._renderWordButtons();
      if (shouldResume && this.audio && this.started) {
        this._playAudio();
      } else {
        this._syncPlaybackUi();
      }
      if (!silent) this._setStatus("继续听歌，竖起耳朵等下一个词！", false);
    },

    _tick() {
      if (this._unmounted || !this.audio || !this.container) return;
      const a = this.audio;
      const cur = Number.isFinite(a.currentTime) ? a.currentTime : 0;
      const dur = Number.isFinite(a.duration) ? a.duration : 0;
      this._syncProgress(cur, dur);
      if (a.paused || this.turnActive) { this.lastTime = cur; return; }

      // 播放回绕或拖动回开头时允许再次触发
      if (cur < this.lastTime - 1.5) this.firedMap = {};
      const song = this.currentSong();
      if (song && cur - this.lastAutoFireAt > 1.5) {
        for (let i = 0; i < song.triggers.length; i += 1) {
          const tr = song.triggers[i];
          const ts = Number(tr.time_sec);
          if (!(ts >= 0)) continue;
          const key = `${i}`;
          if (!this.firedMap[key] && cur >= ts && cur <= ts + 0.8) {
            this.firedMap[key] = true;
            this.lastAutoFireAt = cur;
            this.triggerTurn(tr.word, true);
            break;
          }
        }
      }
      this.lastTime = cur;
    },

    _syncProgress(cur, dur) {
      const curEl = this.container && this.container.querySelector("#lt-cur-time");
      if (curEl) curEl.textContent = `${fmtSec(cur)} / ${dur ? fmtSec(dur) : "--:--"}`;
      const fill = this.container && this.container.querySelector("#lt-prog-fill");
      if (fill) fill.style.width = `${dur ? Math.min(100, (cur / dur) * 100).toFixed(2) : 0}%`;
    },

    _setStatus(msg, isError) {
      const el = this.container && this.container.querySelector("#lt-status-text");
      if (el) {
        el.textContent = msg || "唱到配置好的字眼会自动弹出「转身！」，也可随时点下方词卡手动触发";
        el.classList.toggle("is-err", !!isError);
      }
    },

    render() {
      const notes = Array.from({ length: 12 }, (_, i) => `<span style="left:${(6 + i * 8).toFixed(0)}%;animation-delay:${(-i * 1.4).toFixed(1)}s">${["♪", "♫", "♬"][i % 3]}</span>`).join("");
      const dancers = Array.from({ length: 5 }, (_, i) => `<div class="lt-dancer lt-dancer-${i}" style="animation-delay:${(-i * 0.19).toFixed(2)}s">${dancerSvg(i)}</div>`).join("");
      const confetti = Array.from({ length: 16 }, (_, i) => `<i style="left:${(2 + i * 6.2).toFixed(1)}%;animation-delay:${(-i * 0.73).toFixed(2)}s"></i>`).join("");

      this.container.innerHTML = `
        <div class="lt-show" id="lt-root">
          <div class="lt-head">
            <button class="lt-btn lt-ghost-btn" id="lt-back" type="button">← 返回大厅</button>
            <div class="lt-head-title">🎧 听词转身 <small>放歌 · 听词 · 全体转身！</small></div>
            <div class="lt-fired-pill">已触发 <b id="lt-fired-num" class="tabular">0</b> 次</div>
          </div>

          <div class="lt-body">
            <aside class="lt-side">
              <div class="lt-side-block">
                <label class="lt-label" for="lt-song-select">选择歌曲</label>
                <select class="lt-select" id="lt-song-select"></select>
                <label class="lt-btn lt-file-label" for="lt-local-file">📂 临时选本地歌曲
                  <input type="file" id="lt-local-file" accept="audio/*" hidden />
                </label>
                <p class="lt-song-tip" id="lt-song-tip"></p>
              </div>
              <div class="lt-side-block">
                <button class="lt-toggle-card is-on" id="lt-autopause-toggle" type="button">
                  <span class="lt-toggle-dot"></span>
                  <span class="lt-toggle-txt">到点自动停 3 秒<br/><small>再接着放（点击开关）</small></span>
                </button>
              </div>
              <div class="lt-side-rules">
                <b>超简单玩法</b>
                <p>① 点开始就放歌<br/>② 大屏跳出「转身！」大家立刻转身<br/>③ 主持人也能随时点词卡抽查</p>
              </div>
            </aside>

            <section class="lt-stage-box" id="lt-stage-box">
              <div class="lt-beams" aria-hidden="true"><i></i><i></i><i></i></div>
              <div class="lt-notes" aria-hidden="true">${notes}</div>
              <div class="lt-confetti" aria-hidden="true">${confetti}</div>
              <div class="lt-pulse-ring r1" aria-hidden="true"></div>
              <div class="lt-pulse-ring r2" aria-hidden="true"></div>

              <div class="lt-stage-top">
                <div class="lt-song-now" id="lt-song-now">未选择歌曲</div>
                <div class="lt-status-line" id="lt-status-text"></div>
              </div>

              <div class="lt-center-hero">
                <div class="lt-hero-title">听词转身</div>
                <button class="lt-big-start" id="lt-play-btn" type="button">▶ 点击开始</button>
                <div class="lt-mini-transport">
                  <button class="lt-btn lt-ghost-btn" id="lt-restart" type="button">↺ 重播</button>
                  <span class="lt-time tabular" id="lt-cur-time">00:00 / --:--</span>
                </div>
              </div>

              <div class="lt-dance-floor" aria-hidden="true">${dancers}</div>
              <div class="lt-progress-track" id="lt-progress-bar" title="点击跳转进度">
                <div class="lt-progress-fill" id="lt-prog-fill"></div>
                <div class="lt-markers" id="lt-markers"></div>
              </div>
            </section>
          </div>

          <div class="lt-word-dock">
            <div class="lt-word-dock-label">🔔 手动触发：</div>
            <div class="lt-word-list" id="lt-word-list"></div>
            <button class="lt-btn lt-now-turn-btn" id="lt-now-turn" type="button">🌀 现在转身！</button>
          </div>

          <div class="lt-overlay hidden" id="lt-overlay" role="alertdialog" aria-live="assertive">
            <div class="lt-overlay-rays" aria-hidden="true"></div>
            <div class="lt-overlay-dancers" aria-hidden="true">${[0, 1, 2, 3, 4].map((n) => `<div class="lt-spin-fig">${dancerSvg(n)}</div>`).join("")}</div>
            <div class="lt-flip-card">
              <div class="lt-overlay-tag" id="lt-overlay-tag">🎵 歌词卡点命中</div>
              <div class="lt-turn-big">转 身 ！</div>
              <div class="lt-turn-word" id="lt-overlay-word">字眼</div>
              <div class="lt-turn-cd" id="lt-overlay-cd">快转身！</div>
              <div class="lt-turn-tap">（点任意处立即收回并继续）</div>
            </div>
          </div>
        </div>
      `;

      this._bindUi();
      this._renderSelect();
      this._renderSongInfo();
      this._renderWordButtons();
      this._renderMarkers();
      this._syncStageState();
    },

    _bindUi() {
      const root = this.container;
      const on = (sel, ev, fn) => { const el = root.querySelector(sel); if (el) el.addEventListener(ev, fn); };
      on("#lt-back", "click", () => { this._pauseAudio(); if (this.app) this.app.navigate("games"); });
      on("#lt-play-btn", "click", () => this.startOrToggle());
      on("#lt-restart", "click", () => {
        if (!this.audio) return;
        this._dismissTurn(false, true);
        this.started = true;
        try { this.audio.currentTime = 0; } catch (_e) {}
        this.firedMap = {};
        this.lastTime = 0;
        this._playAudio();
        this._syncStageState();
      });
      on("#lt-autopause-toggle", "click", () => {
        this.autoPause = !this.autoPause;
        this._syncAutoPauseBtn();
      });
      on("#lt-now-turn", "click", () => {
        const pool = this.distinctWords();
        const w = pool.length ? pool[Math.floor(Math.random() * pool.length)].word : "自由口令";
        this.triggerTurn(w, false);
      });
      on("#lt-song-select", "change", (e) => this.selectSongValue(e.target.value));
      on("#lt-local-file", "change", (e) => {
        const f = e.target.files && e.target.files[0];
        if (f) this.loadLocalFile(f);
        e.target.value = "";
      });
      on("#lt-overlay", "click", () => this._dismissTurn(true));
      on("#lt-progress-bar", "click", (e) => {
        if (!this.audio || !this.audio.duration) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
        const target = ratio * this.audio.duration;
        try { this.audio.currentTime = target; } catch (_err) {}
        this.lastTime = target;
        const song = this.currentSong();
        if (song) {
          Object.keys(this.firedMap).forEach((k) => {
            const tr = song.triggers[Number(k)];
            if (tr && Number(tr.time_sec) >= target) delete this.firedMap[k];
          });
        }
      });
    },

    _renderSelect() {
      const sel = this.container && this.container.querySelector("#lt-song-select");
      if (!sel) return;
      const opts = this.songs.map((s, i) => `<option value="idx:${i}">${this.app.escapeHtml(s.title)}${s.artist ? " · " + this.app.escapeHtml(s.artist) : ""}</option>`);
      if (this.customSong) opts.unshift(`<option value="__custom">${this.app.escapeHtml(this.customSong.title)}（临时）</option>`);
      sel.innerHTML = opts.join("");
      sel.value = this.customSong ? "__custom" : `idx:${this.songIndex}`;
    },

    _renderSongInfo() {
      if (!this.container) return;
      const song = this.currentSong();
      const nowEl = this.container.querySelector("#lt-song-now");
      if (nowEl) nowEl.textContent = song ? `《${song.title}》${song.artist ? " · " + song.artist : ""}` : "未选择歌曲";
      const tip = this.container.querySelector("#lt-song-tip");
      if (tip) {
        const autoCount = song ? song.triggers.filter((t) => Number(t.time_sec) >= 0).length : 0;
        const manualCount = song ? this.distinctWords().length : 0;
        tip.textContent = song
          ? (autoCount ? `${autoCount} 个时间点自动触发` : "主持人点下方词卡触发") + ` · ${manualCount} 个词卡`
          : "";
      }
      if (song && !song.audio_path && !(song.custom && song.objectUrl)) {
        this._setStatus("该曲暂未绑定音频文件，将自动播放默认伴奏；也可点左侧选本地歌曲", false);
      }
    },

    _renderWordButtons() {
      const box = this.container && this.container.querySelector("#lt-word-list");
      if (!box) return;
      const words = this.distinctWords();
      if (!words.length) {
        box.innerHTML = '<span class="lt-word-empty">这首歌还没配字眼，直接点右边「现在转身！」也能玩</span>';
      } else {
        box.innerHTML = words.map((t, i) => `<button type="button" class="lt-word-btn${this.activeWord === t.word && this.turnActive ? " is-hot" : ""}" data-lt-w="${i}" title="${Number(t.time_sec) >= 0 ? `到 ${t.time_sec}s 自动触发，也可手动点` : "点击立即触发转身"}">
          <span>${this.app.escapeHtml(t.word)}</span><small>${i < 9 ? `${i + 1} · ` : ""}${Number(t.time_sec) >= 0 ? `${t.time_sec}s` : "手动"}</small>
        </button>`).join("");
      }
      box.querySelectorAll("[data-lt-w]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const t = words[Number(btn.dataset.ltW)];
          if (t) this.triggerTurn(t.word, false);
        });
      });
      this._syncAutoPauseBtn();
    },

    _renderMarkers() {
      const wrap = this.container && this.container.querySelector("#lt-markers");
      if (!wrap) return;
      const song = this.currentSong();
      const dur = this.audio && Number.isFinite(this.audio.duration) && this.audio.duration > 0 ? this.audio.duration : 0;
      if (!song || !dur) { wrap.innerHTML = ""; return; }
      wrap.innerHTML = song.triggers
        .filter((t) => Number(t.time_sec) >= 0 && Number(t.time_sec) <= dur)
        .map((t) => `<span style="left:${((Number(t.time_sec) / dur) * 100).toFixed(2)}%" title="${this.app.escapeHtml(t.word)}"></span>`).join("");
    },

    _syncAutoPauseBtn() {
      const btn = this.container && this.container.querySelector("#lt-autopause-toggle");
      if (!btn) return;
      btn.classList.toggle("is-on", this.autoPause);
      const txt = btn.querySelector(".lt-toggle-txt");
      if (txt) txt.innerHTML = this.autoPause
        ? "到点自动停 3 秒<br/><small>再接着放 · 当前已开启</small>"
        : "触发时不停音乐<br/><small>大字弹出 2.7 秒收回</small>";
    },

    _syncPlaybackUi() {
      if (!this.container) return;
      const btn = this.container.querySelector("#lt-play-btn");
      if (btn) {
        if (!this.started) btn.textContent = "▶ 点击开始";
        else if (this.playBlocked) btn.textContent = "🔊 点这里打开音乐";
        else btn.textContent = this.audio && !this.audio.paused ? "⏸ 暂停一下" : "▶ 继续放歌";
      }
      this._syncStageState();
    },

    _syncStageState() {
      const root = this.container && this.container.querySelector("#lt-root");
      if (!root || !this.audio) return;
      root.classList.toggle("is-live", this.started && !this.audio.paused);
      root.classList.toggle("is-started", this.started);
    },

    _bindKey() {
      this._keyHandler = (e) => {
        if (!this.container || this._unmounted) return;
        if (e.key === "Escape") return; // 交给 app.onEscape 处理
        const tag = e.target && e.target.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          if (this.turnActive) { this._dismissTurn(true); return; }
          const pool = this.distinctWords();
          const w = pool.length ? pool[Math.floor(Math.random() * pool.length)].word : "自由口令";
          this.triggerTurn(w, false);
        } else if (/^[1-9]$/.test(e.key)) {
          const t = this.distinctWords()[Number(e.key) - 1];
          if (t) {
            e.preventDefault();
            e.stopPropagation();
            this.triggerTurn(t.word, false);
          }
        }
      };
      window.addEventListener("keydown", this._keyHandler, true);
    },
  };

  window.Games = window.Games || {};
  window.Games["lyric-turn"] = game;
})();
