/* ============================================================
 * programs.js — 节目展演主舞台（视频 / 音频黑胶频谱 / 纯报幕）
 * ============================================================ */
(function () {
  "use strict";

  const TAU = Math.PI * 2;

  const TYPE_LABELS = { video: "视频节目", audio: "音频节目", none: "纯报幕" };
  const TYPE_SHORT = { video: "视频", audio: "音频", none: "报幕" };

  function formatTime(seconds) {
    const s = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  }

  const ProgramsModule = {
    container: null,
    app: null,
    programs: [],
    activeIndex: -1,
    player: null,
    rafId: null,
    muted: false,
    timers: [],
    immersive: false,
    _immersiveKeyHandler: null,
    _immersiveFsListener: null,

    mount(container, app) {
      this.container = container;
      this.app = app;
      this.muted = !!app.muted;
      this.activeIndex = -1;
      this.programs = this._visiblePrograms();
      container.innerHTML = `
        <div id="prog-list-root" class="programs-screen"></div>
        <div id="prog-player-root" class="prog-player-root hidden"></div>
        <button id="prog-immersive-exit" class="prog-immersive-exit" data-immersive-toggle type="button" style="display:none">退出沉浸全屏 (Esc)</button>
      `;
      this._setImmersive(false, true);
      this._renderList();
      this._applyHeaderMeta();
      this._bindImmersiveEvents();
      container.addEventListener('click', (e) => {
        const t = e.target && e.target.closest && e.target.closest('[data-immersive-toggle]');
        if (t && container.contains(t)) {
          e.stopPropagation();
          e.preventDefault();
          this._setImmersive(!this.immersive);
        }
      });
    },

    unmount() {
      this._setImmersive(false, true);
      this._unbindImmersiveEvents();
      this._closePlayer(false);
      this.timers.forEach((t) => clearTimeout(t));
      this.timers = [];
      this.container = null;
    },

    onConfigUpdate() {
      if (!this.container) return;
      const next = this._visiblePrograms();
      this.programs = next;
      this._applyHeaderMeta();
      if (this.player) {
        const id = this.player.program && this.player.program.id;
        if (!id || !this.programs.some((p) => p.id === id)) {
          this._closePlayer(true);
        }
        return;
      }
      this._renderList();
    },

    onEscape() {
      if (this.immersive) {
        this._setImmersive(false);
        return true;
      }
      if (this.player) {
        this._closePlayer(true);
        return true;
      }
      return false;
    },

    setMuted(muted) {
      this.muted = !!muted;
      if (!this.player) return;
      if (this.player.media) this.player.media.muted = this.muted;
      this._applyGain();
    },

    _visiblePrograms() {
      const list = this.app.getPrograms().filter((p) => p && p.enabled !== false);
      return list.slice().sort((a, b) => {
        const oa = Number(a.order) || 0;
        const ob = Number(b.order) || 0;
        if (oa !== ob) return oa - ob;
        return String(a.id || "").localeCompare(String(b.id || ""));
      });
    },

    _applyHeaderMeta() {
      if (!this.container) return;
      const s = this.app.getSettings();
      const titleEl = this.container.querySelector("#prog-hero-title");
      const subEl = this.container.querySelector("#prog-hero-sub");
      if (titleEl) titleEl.textContent = s.event_title || "2027 元旦联欢会";
      if (subEl) subEl.textContent = s.event_subtitle || "流光溢彩的舞台，属于每一个发光的你";
    },

    _typeOf(program) {
      const t = String(program.media_type || "none").trim();
      return t === "video" || t === "audio" ? t : "none";
    },

    _coverHtml(program, idx, extraClass = "") {
      const esc = (s) => this.app.escapeHtml(s);
      const coverPath = String(program.cover_path || "").trim();
      const fallbackChar = esc((String(program.title || "节").trim()[0] || "节"));
      const img = coverPath
        ? `<img class="prog-cover-img" src="${esc(this.app.resolveMediaUrl(coverPath))}" alt="${esc(program.title)}" draggable="false" />`
        : "";
      return `<div class="prog-cover ${extraClass} ${coverPath ? "" : "is-fallback"}" style="--cover-hue:${(idx * 47) % 360};">
        <div class="prog-cover-art" aria-hidden="true">
          <span class="prog-cover-char">${fallbackChar}</span>
          <span class="prog-cover-ring"></span>
          <span class="prog-cover-ring ring-2"></span>
        </div>
        ${img}
      </div>`;
    },

    _renderList() {
      if (!this.container) return;
      const root = this.container.querySelector("#prog-list-root");
      if (!root) return;
      const esc = (s) => this.app.escapeHtml(s);
      const programs = this.programs;
      const cards = programs
        .map((p, idx) => {
          const type = this._typeOf(p);
          const indexLabel = String(idx + 1).padStart(2, "0");
          return `<button class="program-card glass-card" data-prog-index="${idx}" type="button">
            <div class="program-cover-wrap">
              ${this._coverHtml(p, idx)}
              <span class="program-index tabular">${indexLabel}</span>
              <span class="program-type-badge type-${type}">${esc(TYPE_SHORT[type])}</span>
              ${p.duration ? `<span class="program-duration tabular">${esc(p.duration)}</span>` : ""}
              <span class="program-card-shine" aria-hidden="true"></span>
            </div>
            <div class="program-card-body">
              <div class="program-card-top">
                <span class="program-category">${esc(p.category || TYPE_LABELS[type])}</span>
              </div>
              <h3 class="program-card-title">${esc(p.title || "未命名节目")}</h3>
              <div class="program-card-author">${esc(p.author || "表演者待定")}</div>
              <p class="program-card-desc">${esc(p.description || "")}</p>
              <span class="program-card-enter">进入舞台 →</span>
            </div>
          </button>`;
        })
        .join("");

      root.innerHTML = `
        <header class="programs-hero">
          <div class="programs-anchor">
            <span class="programs-eyebrow">2027 · 文艺汇演舞台</span>
            <h1 class="programs-title gold-glow" id="prog-hero-title">2027 元旦联欢会</h1>
            <p class="programs-subtitle" id="prog-hero-sub">流光溢彩的舞台，属于每一个发光的你</p>
          </div>
          <div class="programs-hero-btns">
            <button class="btn-outline" data-immersive-toggle type="button">
              <span data-immersive-label>${this.immersive ? "退出沉浸全屏" : "⛶ 沉浸全屏"}</span>
            </button>
            <button id="prog-start-first" class="btn-gold programs-start-btn" type="button" ${programs.length ? "" : "disabled"}>
              <span class="start-btn-glow" aria-hidden="true"></span>
              开始开场节目 ▶
            </button>
          </div>
        </header>
        ${
          programs.length
            ? `<div class="programs-grid" role="list">${cards}</div>`
            : `<div class="glass-card programs-empty">
                <div class="seal-badge">节目单待添加</div>
                <h3>舞台已经就绪，等待老师安排节目</h3>
                <p>请打开老师配置端 →「节目单」，新增节目并导入视频 / 音频 / 封面，保存后本页会自动刷新。</p>
              </div>`
        }
      `;
      this._applyHeaderMeta();
      root.querySelectorAll(".prog-cover-img").forEach((img) => {
        img.addEventListener("error", () => {
          img.remove();
          img.parentElement?.classList.add("is-fallback");
        });
      });
      root.querySelectorAll("[data-prog-index]").forEach((card) => {
        this.app.bindTap(card, () => this._openProgram(Number(card.dataset.progIndex)));
      });
      this.app.bindTap(root.querySelector("#prog-start-first"), () => {
        if (programs.length) this._openProgram(0);
      });
      this._syncImmersiveButtons();
    },

    _bindImmersiveEvents() {
      this._unbindImmersiveEvents();
      this._immersiveKeyHandler = (e) => {
        if (e.key === 'Escape' && this.immersive) {
          e.preventDefault();
          this._setImmersive(false);
        }
      };
      this._immersiveFsListener = () => {
        if (!document.fullscreenElement && this.immersive) {
          this._setImmersive(false, true);
        }
      };
      document.addEventListener('keydown', this._immersiveKeyHandler);
      document.addEventListener('fullscreenchange', this._immersiveFsListener);
    },

    _unbindImmersiveEvents() {
      if (this._immersiveKeyHandler) document.removeEventListener('keydown', this._immersiveKeyHandler);
      if (this._immersiveFsListener) document.removeEventListener('fullscreenchange', this._immersiveFsListener);
      this._immersiveKeyHandler = null;
      this._immersiveFsListener = null;
    },

    _setImmersive(on, skipFs) {
      this.immersive = !!on;
      document.body.classList.toggle('programs-immersive-mode', this.immersive);
      this._syncImmersiveButtons();
      if (skipFs) return;
      try {
        if (this.immersive && !document.fullscreenElement) {
          document.documentElement.requestFullscreen?.().catch(() => {});
        } else if (!this.immersive && document.fullscreenElement) {
          document.exitFullscreen?.().catch(() => {});
        }
      } catch (_e) {}
    },

    _syncImmersiveButtons() {
      if (!this.container) return;
      this.container.querySelectorAll('[data-immersive-label]').forEach((el) => {
        el.textContent = this.immersive ? '退出沉浸全屏' : '⛶ 沉浸全屏';
      });
      const exitBtn = document.getElementById('prog-immersive-exit');
      if (exitBtn) exitBtn.style.display = this.immersive ? 'block' : '';
    },

    _openProgram(index) {
      if (!this.container) return;
      const list = this._visiblePrograms();
      this.programs = list;
      if (index < 0 || index >= list.length) return;
      const program = list[index];
      this._closePlayer(false);
      this.activeIndex = index;
      const listRoot = this.container.querySelector("#prog-list-root");
      const playerRoot = this.container.querySelector("#prog-player-root");
      if (!playerRoot) return;
      listRoot?.classList.add("hidden");
      playerRoot.classList.remove("hidden");

      if (window.AudioEngine) {
        if (this._typeOf(program) === "video" || this._typeOf(program) === "audio") {
          window.AudioEngine.playProgramOpen();
        } else {
          window.AudioEngine.playAnnouncerChime();
        }
      }
      if (window.FX) {
        window.FX.firework(window.innerWidth * 0.5, window.innerHeight * 0.28, ["#fae09b", "#ffd166", "#ff6b4a", "#fff7e6"], 96);
      }

      const type = this._typeOf(program);
      if (type === "video") this._mountVideoPlayer(playerRoot, program, index);
      else if (type === "audio") this._mountAudioPlayer(playerRoot, program, index);
      else this._mountAnnouncer(playerRoot, program, index);
    },

    _neighbors() {
      const total = this.programs.length;
      const idx = this.activeIndex;
      return {
        prev: idx > 0 ? idx - 1 : -1,
        next: idx >= 0 && idx < total - 1 ? idx + 1 : -1,
      };
    },

    _endPanelHtml() {
      const { prev, next } = this._neighbors();
      return `<div class="prog-end-panel hidden" id="prog-end-panel">
        <div class="prog-end-card glass-card">
          <div class="seal-badge">演出圆满结束</div>
          <h2 class="prog-end-title">掌声送给舞台上的每一位</h2>
          <div class="prog-end-actions">
            <button class="btn-outline" id="prog-prev-btn" type="button" ${prev >= 0 ? "" : "disabled"}>← 上一节目</button>
            <button class="btn-gold" id="prog-next-btn" type="button" ${next >= 0 ? "" : "disabled"}>下一节目 →</button>
            <button class="btn-outline" id="prog-games-btn" type="button">进入游戏互动 🎮</button>
          </div>
        </div>
      </div>`;
    },

    _controlsHtml() {
      return `<div class="prog-controls glass-bar" id="prog-controls">
        <button class="prog-ctrl-btn prog-play-btn" id="prog-play" type="button" aria-label="播放/暂停">▶</button>
        <button class="prog-ctrl-btn" id="prog-back10" type="button" title="快退 10 秒">« 10s</button>
        <button class="prog-ctrl-btn" id="prog-fwd10" type="button" title="快进 10 秒">10s »</button>
        <div class="prog-seek-wrap">
          <div class="prog-seek-glow" aria-hidden="true"></div>
          <input id="prog-seek" class="prog-seek" type="range" min="0" max="1000" value="0" step="1" aria-label="播放进度" />
        </div>
        <span class="prog-time tabular" id="prog-time">00:00 / 00:00</span>
        <div class="prog-vol-wrap">
          <button class="prog-ctrl-btn" id="prog-vol-icon" type="button" aria-label="音量">🔊</button>
          <input id="prog-vol" class="prog-vol" type="range" min="0" max="100" value="85" aria-label="音量" />
        </div>
        <select id="prog-speed" class="prog-speed" aria-label="播放倍速">
          <option value="0.75">0.75×</option>
          <option value="1" selected>1.0×</option>
          <option value="1.25">1.25×</option>
          <option value="1.5">1.5×</option>
          <option value="2">2.0×</option>
        </select>
        <button class="prog-ctrl-btn" id="prog-fullscreen" type="button" title="全屏">⛶</button>
      </div>`;
    },

    _playerFrameHtml(program, idx, bodyHtml, extraClass = "") {
      const esc = (s) => this.app.escapeHtml(s);
      const type = this._typeOf(program);
      return `<div class="prog-player ${extraClass}" id="prog-player-shell">
        <div class="prog-player-spotlights" aria-hidden="true"><i></i><i></i><i></i></div>
        <header class="prog-player-head">
          <button class="pill-btn prog-close-btn" id="prog-close" type="button">← 返回节目单</button>
          <button class="btn-outline prog-immersive-head-btn" data-immersive-toggle type="button"><span data-immersive-label>${this.immersive ? "退出沉浸全屏" : "⛶ 沉浸全屏"}</span></button>
          <div class="prog-player-meta">
            <span class="program-type-badge type-${type}">${esc(TYPE_LABELS[type])}</span>
            <span class="prog-player-index tabular">PROGRAM ${String(idx + 1).padStart(2, "0")}</span>
          </div>
        </header>
        ${bodyHtml}
        ${this._endPanelHtml()}
      </div>`;
    },

    _mountVideoPlayer(playerRoot, program, idx) {
      const esc = (s) => this.app.escapeHtml(s);
      const src = this.app.resolveMediaUrl(program.media_path);
      const cover = program.cover_path ? this.app.resolveMediaUrl(program.cover_path) : "";
      playerRoot.innerHTML = this._playerFrameHtml(
        program,
        idx,
        `<div class="prog-video-stage">
          <video id="prog-video" class="prog-video" playsinline preload="metadata" crossorigin="anonymous" ${cover ? `poster="${esc(cover)}"` : ""}></video>
          <div class="prog-video-titlebar">
            <div class="prog-video-title">${esc(program.title || "未命名节目")}</div>
            <div class="prog-video-author">${esc(program.author || "")}${program.category ? ` · ${esc(program.category)}` : ""}${program.duration ? ` · ${esc(program.duration)}` : ""}</div>
          </div>
          <button class="prog-center-play" id="prog-center-play" type="button" aria-label="播放">▶</button>
          <div class="prog-media-error hidden" id="prog-media-error">
            <div class="seal-badge">播放提示</div>
            <h3>视频加载失败，请检查媒体文件是否存在</h3>
            <p>${esc(program.media_path || "未配置媒体路径")}</p>
            <button class="btn-gold" id="prog-error-close" type="button">返回节目单</button>
          </div>
        </div>
        ${program.description ? `<div class="prog-player-desc">${esc(program.description)}</div>` : ""}
        ${this._controlsHtml()}`,
        "prog-player-video"
      );
      const video = playerRoot.querySelector("#prog-video");
      if (video) {
        video.src = src;
        video.volume = 0.85;
        video.muted = this.muted;
      }
      this._bindPlayerChrome(playerRoot, program, video, { cover });
      if (video) {
        video.addEventListener("loadedmetadata", () => {
          this._updateTimeDisplay();
        });
        video.addEventListener("error", () => {
          playerRoot.querySelector("#prog-media-error")?.classList.remove("hidden");
        });
        this._attemptPlay(video);
      }
    },

    _mountAudioPlayer(playerRoot, program, idx) {
      const esc = (s) => this.app.escapeHtml(s);
      const audioSrc = this.app.resolveMediaUrl(program.media_path);
      const coverPath = String(program.cover_path || "").trim();
      const coverHtml = coverPath
        ? `<img class="prog-vinyl-cover-img" src="${esc(this.app.resolveMediaUrl(coverPath))}" alt="" draggable="false" />`
        : `<span class="prog-vinyl-char">${esc((String(program.title || "音").trim()[0] || "音"))}</span>`;
      playerRoot.innerHTML = this._playerFrameHtml(
        program,
        idx,
        `<div class="prog-audio-stage">
          <div class="prog-vinyl-zone">
            <div class="prog-vinyl-glow" aria-hidden="true"></div>
            <div class="prog-vinyl" id="prog-vinyl">
              <div class="prog-vinyl-grooves" aria-hidden="true"></div>
              <div class="prog-vinyl-label">
                ${coverHtml}
              </div>
              <div class="prog-vinyl-hole" aria-hidden="true"></div>
            </div>
            <div class="prog-tonearm" aria-hidden="true"><span></span></div>
          </div>
          <div class="prog-audio-info">
            <div class="prog-audio-eyebrow">♪ 2027 舞台原声 · PROGRAM ${String(idx + 1).padStart(2, "0")}</div>
            <h1 class="prog-audio-title gold-glow">${esc(program.title || "未命名节目")}</h1>
            <div class="prog-audio-author">${esc(program.author || "表演者待定")}${program.category ? ` · ${esc(program.category)}` : ""}</div>
            ${program.description ? `<p class="prog-audio-desc">${esc(program.description)}</p>` : ""}
            <canvas id="prog-spectrum" class="prog-spectrum" aria-label="音频频谱"></canvas>
          </div>
          <div class="prog-media-error hidden" id="prog-media-error">
            <div class="seal-badge">播放提示</div>
            <h3>音频加载失败，请检查媒体文件是否存在</h3>
            <p>${esc(program.media_path || "未配置媒体路径")}</p>
            <button class="btn-gold" id="prog-error-close" type="button">返回节目单</button>
          </div>
        </div>
        ${this._controlsHtml()}
        <audio id="prog-audio" preload="metadata" crossorigin="anonymous"></audio>`,
        "prog-player-audio"
      );
      const audio = playerRoot.querySelector("#prog-audio");
      if (audio) {
        audio.src = audioSrc;
        audio.volume = 1;
        audio.muted = this.muted;
      }
      this.player = {
        program,
        mode: "audio",
        media: audio,
        shell: playerRoot.querySelector("#prog-player-shell"),
        volume: 0.85,
        audioNodes: null,
        draggingSeek: false,
      };
      this._bindPlayerChrome(playerRoot, program, audio, {});
      this._startAudioVisuals(audio, playerRoot.querySelector("#prog-spectrum"));
      if (audio) {
        audio.addEventListener("error", () => {
          playerRoot.querySelector("#prog-media-error")?.classList.remove("hidden");
        });
        this._attemptPlay(audio);
      }
    },

    _mountAnnouncer(playerRoot, program, idx) {
      const esc = (s) => this.app.escapeHtml(s);
      playerRoot.innerHTML = this._playerFrameHtml(
        program,
        idx,
        `<div class="prog-announce-stage">
          <div class="prog-announce-card glass-card">
            <div class="prog-announce-rays" aria-hidden="true"></div>
            <div class="prog-announce-index tabular">NO.${String(idx + 1).padStart(2, "0")}</div>
            <div class="seal-badge">${esc(program.category || "现场报幕")}</div>
            <h1 class="prog-announce-title gold-glow">${esc(program.title || "未命名节目")}</h1>
            <div class="prog-announce-author">${esc(program.author || "全体同学")}</div>
            ${program.duration ? `<div class="prog-announce-duration tabular">${esc(program.duration)}</div>` : ""}
            <p class="prog-announce-desc">${esc(program.description || "掌声有请！")}</p>
            <div class="prog-announce-actions">
              <button class="btn-outline" id="announce-prev" type="button" ${this._neighbors().prev >= 0 ? "" : "disabled"}>← 上一节目</button>
              <button class="btn-gold" id="announce-next" type="button" ${this._neighbors().next >= 0 ? "" : "disabled"}>下一节目 →</button>
              <button class="btn-outline" id="announce-games" type="button">进入游戏互动 🎮</button>
            </div>
          </div>
          ${this._neighbors().prev >= 0 || this._neighbors().next >= 0 ? "" : ""}
        </div>`,
        "prog-player-announce"
      );
      this.player = {
        program,
        mode: "announce",
        media: null,
        shell: playerRoot.querySelector("#prog-player-shell"),
        volume: 0.85,
      };
      this._bindPlayerChrome(playerRoot, program, null, {});
      this.app.bindTap(playerRoot.querySelector("#announce-prev"), () => {
        const prev = this._neighbors().prev;
        if (prev >= 0) this._openProgram(prev);
      });
      this.app.bindTap(playerRoot.querySelector("#announce-next"), () => {
        const next = this._neighbors().next;
        if (next >= 0) this._openProgram(next);
      });
      this.app.bindTap(playerRoot.querySelector("#announce-games"), () => {
        this.app.navigate("games");
      });
    },

    _bindPlayerChrome(playerRoot, program, media, opts = {}) {
      const shell = playerRoot.querySelector("#prog-player-shell");
      if (!this.player) {
        this.player = { program, mode: media ? "video" : "announce", media, shell, volume: 0.85 };
      } else {
        this.player.program = program;
        this.player.shell = shell;
        this.player.media = media;
        if (!this.player.volume) this.player.volume = 0.85;
      }
      this.app.bindTap(playerRoot.querySelector("#prog-close"), () => this._closePlayer(true));
      this.app.bindTap(playerRoot.querySelector("#prog-error-close"), () => this._closePlayer(true));

      const bindEndNav = () => {
        this.app.bindTap(playerRoot.querySelector("#prog-prev-btn"), () => {
          const prev = this._neighbors().prev;
          if (prev >= 0) this._openProgram(prev);
        });
        this.app.bindTap(playerRoot.querySelector("#prog-next-btn"), () => {
          const next = this._neighbors().next;
          if (next >= 0) this._openProgram(next);
        });
        this.app.bindTap(playerRoot.querySelector("#prog-games-btn"), () => {
          this.app.navigate("games");
        });
      };
      bindEndNav();

      if (!media) return;

      const playBtn = playerRoot.querySelector("#prog-play");
      const centerPlay = playerRoot.querySelector("#prog-center-play");
      const seek = playerRoot.querySelector("#prog-seek");
      const timeEl = playerRoot.querySelector("#prog-time");
      const volSlider = playerRoot.querySelector("#prog-vol");
      const speedSelect = playerRoot.querySelector("#prog-speed");
      const fsBtn = playerRoot.querySelector("#prog-fullscreen");
      const vinyl = playerRoot.querySelector("#prog-vinyl");
      const endPanel = playerRoot.querySelector("#prog-end-panel");

      media.playbackRate = 1;
      if (volSlider) volSlider.value = String(Math.round(this.player.volume * 100));
      if (this.player.mode === "video") media.volume = this.player.volume;
      media.muted = this.muted;

      const syncPlayState = () => {
        const playing = !media.paused && !media.ended;
        if (shell) shell.classList.toggle("is-playing", playing);
        if (vinyl) vinyl.classList.toggle("is-spinning", playing);
        if (playBtn) playBtn.textContent = playing ? "⏸" : "▶";
        if (centerPlay) centerPlay.classList.toggle("is-hidden", playing);
        if (playing) endPanel?.classList.add("hidden");
      };
      this.player.syncPlayState = syncPlayState;

      const togglePlay = () => {
        if (media.paused || media.ended) {
          if (media.ended) media.currentTime = 0;
          this._attemptPlay(media);
        } else {
          media.pause();
        }
      };
      this.app.bindTap(playBtn, togglePlay);
      this.app.bindTap(centerPlay, togglePlay);
      const videoStage = playerRoot.querySelector(".prog-video-stage");
      if (videoStage) {
        videoStage.addEventListener("pointerdown", (e) => {
          if (e.target.closest("button")) return;
          togglePlay();
        });
      }

      this.app.bindTap(playerRoot.querySelector("#prog-back10"), () => {
        media.currentTime = Math.max(0, media.currentTime - 10);
      });
      this.app.bindTap(playerRoot.querySelector("#prog-fwd10"), () => {
        const dur = Number.isFinite(media.duration) ? media.duration : media.currentTime + 10;
        media.currentTime = Math.min(dur, media.currentTime + 10);
      });

      if (seek) {
        const paintSeek = () => {
          const pct = Number(seek.value) / 10;
          seek.style.setProperty("--seek-pct", `${pct}%`);
        };
        const onDown = () => {
          if (this.player) this.player.draggingSeek = true;
        };
        const onUp = () => {
          if (this.player) this.player.draggingSeek = false;
        };
        seek.addEventListener("pointerdown", onDown);
        seek.addEventListener("pointerup", onUp);
        seek.addEventListener("pointercancel", onUp);
        seek.addEventListener("input", () => {
          if (Number.isFinite(media.duration) && media.duration > 0) {
            media.currentTime = (Number(seek.value) / 1000) * media.duration;
          }
          paintSeek();
          if (timeEl) {
            const cur = Number.isFinite(media.duration)
              ? (Number(seek.value) / 1000) * media.duration
              : media.currentTime;
            timeEl.textContent = `${formatTime(cur)} / ${formatTime(media.duration)}`;
          }
        });
        this.player.paintSeek = () => {
          if (!Number.isFinite(media.duration) || media.duration <= 0) return;
          const pct = Math.max(0, Math.min(1, media.currentTime / media.duration));
          seek.value = String(Math.round(pct * 1000));
          paintSeek();
        };
      }

      if (volSlider) {
        volSlider.addEventListener("input", () => {
          const v = Math.max(0, Math.min(100, Number(volSlider.value))) / 100;
          if (this.player) this.player.volume = v;
          if (this.player && this.player.mode === "video" && media) media.volume = v;
          this._applyGain();
        });
      }
      if (speedSelect) {
        speedSelect.addEventListener("change", () => {
          const rate = Number(speedSelect.value);
          if (Number.isFinite(rate) && rate > 0) media.playbackRate = rate;
        });
      }
      this.app.bindTap(fsBtn, () => {
        const target = shell || playerRoot;
        if (!document.fullscreenElement) {
          target.requestFullscreen?.().catch(() => {});
        } else {
          document.exitFullscreen?.().catch(() => {});
        }
      });

      media.addEventListener("play", syncPlayState);
      media.addEventListener("pause", syncPlayState);
      media.addEventListener("timeupdate", () => {
        if (timeEl) timeEl.textContent = `${formatTime(media.currentTime)} / ${formatTime(media.duration)}`;
        if (this.player && this.player.paintSeek && !this.player.draggingSeek) this.player.paintSeek();
      });
      media.addEventListener("loadedmetadata", () => {
        if (timeEl) timeEl.textContent = `${formatTime(0)} / ${formatTime(media.duration)}`;
        if (this.player && this.player.paintSeek) this.player.paintSeek();
      });
      media.addEventListener("ended", () => {
        syncPlayState();
        endPanel?.classList.remove("hidden");
        if (window.FX) {
          window.FX.firework(window.innerWidth * 0.5, window.innerHeight * 0.34, ["#fae09b", "#ffd166", "#ff6b4a", "#fff7e6"], 120);
          window.FX.confetti(["#fae09b", "#ffd166", "#ff6b4a", "#fff7e6"], 100);
        }
      });
      media.addEventListener("error", () => {
        playerRoot.querySelector("#prog-media-error")?.classList.remove("hidden");
      });
    },

    _attemptPlay(media) {
      if (!media) return;
      const p = media.play();
      if (p && typeof p.catch === "function") {
        p.catch(() => {
          // Autoplay blocked: user can press play button.
          if (this.player && this.player.syncPlayState) this.player.syncPlayState();
        });
      }
      if (this.player && this.player.audioNodes && this.player.audioNodes.ctx) {
        this.player.audioNodes.ctx.resume?.().catch(() => {});
      }
    },

    _startAudioVisuals(audioEl, canvas) {
      const player = this.player;
      if (!audioEl || !canvas || !player) return;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      let nodes = null;
      if (AudioCtx) {
        try {
          const ctx = new AudioCtx();
          const source = ctx.createMediaElementSource(audioEl);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 128;
          analyser.smoothingTimeConstant = 0.82;
          const gain = ctx.createGain();
          gain.gain.value = this.muted ? 0 : player.volume;
          source.connect(analyser);
          analyser.connect(gain);
          gain.connect(ctx.destination);
          nodes = { ctx, source, analyser, gain };
          player.audioNodes = nodes;
          ctx.resume?.().catch(() => {});
        } catch (_err) {
          nodes = null;
        }
      }
      const data = new Uint8Array(64);
      const ctx2d = canvas.getContext("2d");
      const draw = () => {
        if (!this.player || this.player !== player) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = canvas.clientWidth || 720;
        const h = canvas.clientHeight || 120;
        if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
          canvas.width = Math.round(w * dpr);
          canvas.height = Math.round(h * dpr);
        }
        ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx2d.clearRect(0, 0, w, h);
        let values = data;
        if (nodes && nodes.analyser) {
          nodes.analyser.getByteFrequencyData(values);
        } else {
          values = new Uint8Array(values.length);
        }
        const bars = 56;
        const gap = 3;
        const barW = (w - gap * (bars - 1)) / bars;
        const grad = ctx2d.createLinearGradient(0, h, 0, 0);
        grad.addColorStop(0, "rgba(255, 77, 58, 0.35)");
        grad.addColorStop(0.45, "#ff7a45");
        grad.addColorStop(1, "#ffe8a3");
        ctx2d.fillStyle = grad;
        for (let i = 0; i < bars; i += 1) {
          const srcIdx = Math.min(values.length - 1, Math.floor((i / bars) * values.length * 0.72));
          const v = values[srcIdx] / 255;
          const minH = 6;
          const amp = minH + Math.pow(v, 1.35) * (h - 18);
          const x = i * (barW + gap);
          const y = h - amp;
          ctx2d.beginPath();
          const r = Math.min(barW / 2, 5);
          ctx2d.moveTo(x + r, y);
          ctx2d.arcTo(x + barW, y, x + barW, y + amp, r);
          ctx2d.lineTo(x + barW, h);
          ctx2d.lineTo(x, h);
          ctx2d.lineTo(x, y + r);
          ctx2d.arcTo(x, y, x + barW, y, r);
          ctx2d.closePath();
          ctx2d.fill();
          // mirrored reflection
          ctx2d.globalAlpha = 0.16;
          ctx2d.save();
          ctx2d.translate(0, h);
          ctx2d.scale(1, -0.32);
          ctx2d.fillRect(x, h - amp, barW, amp);
          ctx2d.restore();
          ctx2d.globalAlpha = 1;
        }
        // center baseline
        ctx2d.fillStyle = "rgba(255, 232, 163, 0.45)";
        ctx2d.fillRect(0, h - 2, w, 2);
        this.rafId = requestAnimationFrame(draw);
      };
      this.rafId = requestAnimationFrame(draw);
    },

    _applyGain() {
      const p = this.player;
      if (!p) return;
      if (p.mode === "audio") {
        if (p.media) p.media.muted = this.muted;
        if (p.audioNodes && p.audioNodes.gain) {
          const target = this.muted ? 0 : p.volume;
          try {
            p.audioNodes.gain.gain.setTargetAtTime(target, p.audioNodes.ctx.currentTime, 0.02);
          } catch (_err) {
            p.audioNodes.gain.gain.value = target;
          }
        }
      } else if (p.media) {
        p.media.volume = p.volume;
        p.media.muted = this.muted;
      }
    },

    _updateTimeDisplay() {
      const root = this.container?.querySelector("#prog-player-root");
      if (!root || !this.player) return;
      const media = this.player.media;
      const timeEl = root.querySelector("#prog-time");
      if (timeEl && media) timeEl.textContent = `${formatTime(0)} / ${formatTime(media.duration)}`;
    },

    _closePlayer(rerenderList) {
      const playerRoot = this.container?.querySelector("#prog-player-root");
      const listRoot = this.container?.querySelector("#prog-list-root");
      const player = this.player;
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      if (player) {
        if (player.media) {
          try {
            player.media.pause();
            player.media.removeAttribute("src");
            player.media.load?.();
          } catch (_err) {}
        }
        if (player.audioNodes) {
          try {
            player.audioNodes.source?.disconnect();
            player.audioNodes.analyser?.disconnect();
            player.audioNodes.gain?.disconnect();
            player.audioNodes.ctx?.close?.();
          } catch (_err) {}
          player.audioNodes = null;
        }
      }
      if (document.fullscreenElement) {
        try {
          document.exitFullscreen?.();
        } catch (_err) {}
      }
      this.player = null;
      this.activeIndex = -1;
      playerRoot?.classList.add("hidden");
      if (playerRoot) playerRoot.innerHTML = "";
      listRoot?.classList.remove("hidden");
      if (rerenderList) {
        this.programs = this._visiblePrograms();
        this._renderList();
      }
    },
  };

  window.ProgramsModule = ProgramsModule;
})();
