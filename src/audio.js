/* ============================================================
 * audio.js — 完全离线的 Web Audio API 程序化音效合成引擎
 * 零外部音频文件，支持触控首次交互自动解锁音频上下文
 * ============================================================ */
(function () {
  "use strict";

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.compressor = null;
      this.noiseBuffer = null;
      this.muted = false;
      this.volume = 0.82;
    }

    ensureContext() {
      if (this.ctx) {
        if (this.ctx.state === "suspended") {
          this.ctx.resume().catch(() => {});
        }
        return this.ctx;
      }
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this.ctx = new AudioCtx();
        this.compressor = this.ctx.createDynamicsCompressor();
        this.compressor.threshold.value = -14;
        this.compressor.knee.value = 18;
        this.compressor.ratio.value = 6;
        this.compressor.attack.value = 0.004;
        this.compressor.release.value = 0.14;

        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : this.volume;

        this.compressor.connect(this.master);
        this.master.connect(this.ctx.destination);

        // 预生成 1.5 秒白噪声缓冲，避免现场频繁申请内存
        const len = Math.floor(this.ctx.sampleRate * 1.5);
        this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = this.noiseBuffer.getChannelData(0);
        for (let i = 0; i < len; i++) {
          data[i] = Math.random() * 2 - 1;
        }
      } catch (_err) {
        return null;
      }
      return this.ctx;
    }

    unlock() {
      this.ensureContext();
    }

    setMuted(muted) {
      this.muted = !!muted;
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(
          this.muted ? 0 : this.volume,
          this.ctx.currentTime,
          0.02
        );
      }
    }

    setVolume(val) {
      const clamped = Math.max(0, Math.min(1, Number(val)));
      this.volume = Number.isFinite(clamped) ? clamped : 0.82;
      if (!this.muted && this.master && this.ctx) {
        this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
      }
    }

    _tone(type, freqStart, freqEnd, duration, gainPeak, delay = 0) {
      const ctx = this.ensureContext();
      if (!ctx || this.muted) return;
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(20, freqStart), now);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(gainPeak, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(this.compressor);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    _noise(filterType, freqStart, freqEnd, q, duration, gainPeak, delay = 0) {
      const ctx = this.ensureContext();
      if (!ctx || !this.noiseBuffer || this.muted) return;
      const now = ctx.currentTime + delay;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.Q.value = q;
      filter.frequency.setValueAtTime(Math.max(40, freqStart), now);
      if (freqEnd !== freqStart) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
      }

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(gainPeak, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.compressor);
      src.start(now);
      src.stop(now + duration + 0.03);
    }

    playTap() {
      this._tone("triangle", 640, 260, 0.055, 0.16);
      this._noise("highpass", 1800, 1800, 1, 0.022, 0.06);
    }

    playTick(urgency = 0) {
      const u = Math.max(0, Math.min(1, urgency));
      const freq = 520 + u * 820;
      const vol = 0.12 + u * 0.16;
      this._tone("square", freq, freq * 0.72, 0.045, vol * 0.55);
      this._tone("triangle", freq * 1.4, freq, 0.035, vol * 0.6);
    }

    playHeartbeat(intensity = 0.5) {
      const k = Math.max(0.1, Math.min(1, intensity));
      // 第一跳 lub
      this._tone("sine", 95 + k * 25, 42, 0.15, 0.35 + k * 0.3, 0);
      this._tone("triangle", 160, 58, 0.09, 0.12 + k * 0.1, 0);
      // 第二跳 dub（间隔随紧张度缩短）
      const gap = 0.18 - k * 0.055;
      this._tone("sine", 112 + k * 30, 48, 0.12, 0.25 + k * 0.25, gap);
    }

    playExplosion() {
      // 超低频冲击波
      this._tone("sawtooth", 140, 26, 0.68, 0.42);
      this._tone("sine", 110, 22, 0.85, 0.58);
      // 分层噪声轰鸣
      this._noise("lowpass", 1200, 120, 0.9, 0.95, 0.55);
      this._noise("bandpass", 650, 180, 0.6, 0.6, 0.38, 0.04);
      // 金属碎片余震
      this._noise("highpass", 2400, 900, 1.2, 0.35, 0.16, 0.02);
    }

    playCorrect() {
      this._tone("triangle", 587.33, 587.33, 0.12, 0.22, 0);
      this._tone("triangle", 880, 880, 0.22, 0.26, 0.075);
      this._tone("sine", 1174.66, 1174.66, 0.24, 0.14, 0.095);
    }

    playWrong() {
      this._tone("sawtooth", 210, 155, 0.16, 0.22, 0);
      this._tone("sawtooth", 165, 112, 0.22, 0.24, 0.09);
    }

    playFreeze() {
      this._tone("sine", 1480, 980, 0.12, 0.2, 0);
      this._tone("triangle", 2093, 1318, 0.18, 0.18, 0.04);
      this._noise("bandpass", 4200, 1900, 4, 0.24, 0.18, 0);
    }

    playCharge(power = 0.5) {
      const p = Math.max(0, Math.min(1, power));
      this._tone("triangle", 220 + p * 360, 320 + p * 460, 0.075, 0.15 + p * 0.12);
    }

    playBuzzer(teamIdx = 0) {
      const presets = [
        [523.25, 783.99],
        [440.0, 659.25],
        [587.33, 880.0],
        [493.88, 739.99],
      ];
      const pair = presets[teamIdx % presets.length];
      this._tone("sawtooth", pair[0], pair[0] * 1.01, 0.18, 0.2, 0);
      this._tone("triangle", pair[1], pair[1] * 1.02, 0.34, 0.28, 0.05);
      this._tone("sine", pair[1] * 2, pair[1] * 2, 0.26, 0.12, 0.06);
    }

    playCountdown(isGo = false) {
      if (isGo) {
        this._tone("triangle", 587.33, 880, 0.22, 0.26, 0);
        this._tone("sine", 1174.66, 1174.66, 0.32, 0.2, 0.02);
      } else {
        this._tone("triangle", 440, 420, 0.14, 0.22, 0);
      }
    }

    playVictory() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, i) => {
        this._tone("triangle", f, f, 0.26, 0.24, i * 0.095);
        this._tone("sine", f * 0.5, f * 0.5, 0.35, 0.16, i * 0.095);
      });
      this._tone("triangle", 1318.5, 1318.5, 0.6, 0.2, 0.38);
      this._tone("sine", 1046.5, 1046.5, 0.72, 0.24, 0.38);
    }

    playCurtainWhoosh() {
      this._noise("bandpass", 320, 2100, 1.8, 0.34, 0.24, 0);
      this._noise("bandpass", 2000, 480, 1.5, 0.42, 0.2, 0.2);
      this._tone("sine", 340, 680, 0.28, 0.12, 0.05);
    }

    // CS 卷轴：每次卡片跨过红线清脆“哒”一声，越慢音高越沉
    playReelTick(speedRatio = 0.5) {
      const r = Math.max(0, Math.min(1, speedRatio));
      const baseFreq = 320 + r * 720;
      this._tone("triangle", baseFreq, baseFreq * 0.45, 0.032, 0.16 + r * 0.1);
      this._noise("bandpass", 1200 + r * 1800, 900, 2.8, 0.018, 0.09);
    }

    // 撕开盲袋金属箔音效
    playTearStep(progress = 0.5) {
      const p = Math.max(0, Math.min(1, progress));
      this._noise("bandpass", 2000 + p * 2200, 1400 + p * 1800, 2.2, 0.065, 0.16);
      this._tone("sine", 420 + p * 520, 480 + p * 540, 0.05, 0.045);
    }

    playBagRip() {
      this._noise("bandpass", 1200, 3800, 1.2, 0.26, 0.3);
      this._tone("triangle", 320, 980, 0.22, 0.18, 0.02);
    }

    playRarityReveal(rarity = "R") {
      if (rarity === "UR") {
        // 暗金虹光：厚重冲击 + 华丽大七和弦钟鸣
        this._tone("sine", 130.81, 65.4, 0.65, 0.4, 0);
        const chord = [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.51, 1567.98];
        chord.forEach((f, idx) => {
          this._tone("triangle", f, f, 0.72, 0.22, idx * 0.055);
          this._tone("sine", f * 2, f * 2, 0.45, 0.09, idx * 0.055 + 0.03);
        });
        this._noise("highpass", 3500, 1800, 1.2, 0.65, 0.12, 0.06);
      } else if (rarity === "SSR") {
        this._tone("sine", 146.83, 73.42, 0.5, 0.34, 0);
        const chord = [587.33, 739.99, 880, 1174.66, 1479.98];
        chord.forEach((f, idx) => {
          this._tone("triangle", f, f, 0.56, 0.22, idx * 0.065);
        });
      } else if (rarity === "SR") {
        const chord = [440, 554.37, 659.25, 880];
        chord.forEach((f, idx) => {
          this._tone("triangle", f, f, 0.4, 0.2, idx * 0.06);
        });
      } else {
        this._tone("triangle", 523.25, 523.25, 0.22, 0.2, 0);
        this._tone("triangle", 659.25, 659.25, 0.3, 0.22, 0.08);
      }
    }

    playMeteorLaunch() {
      this._noise("bandpass", 600, 2800, 1.8, 0.75, 0.22, 0);
      this._tone("sine", 240, 980, 0.85, 0.16, 0);
    }

    playMeteorShift(stage = 1) {
      const freqs = [659.25, 987.77, 1318.51];
      const f = freqs[Math.min(freqs.length - 1, Math.max(0, stage - 1))];
      this._tone("sine", f, f * 1.18, 0.22, 0.2, 0);
      this._tone("triangle", f * 1.5, f * 1.5, 0.16, 0.12, 0.03);
    }

    playMeteorImpact(rarity = "R") {
      // 撞击瞬间清脆升调大三和弦琶音
      this._tone("sine", 160, 48, 0.36, 0.38, 0);
      this._noise("bandpass", 2800, 600, 1.1, 0.28, 0.2, 0);
      const base = rarity === "UR" ? 587.33 : rarity === "SSR" ? 523.25 : 440;
      const ratios = rarity === "UR" ? [1, 1.25, 1.5, 2, 2.5, 3] : [1, 1.25, 1.5, 2];
      ratios.forEach((ratio, idx) => {
        this._tone("triangle", base * ratio, base * ratio, 0.55, 0.2, idx * 0.06);
        this._tone("sine", base * ratio * 2, base * ratio * 2, 0.32, 0.08, idx * 0.06 + 0.02);
      });
    }

    playDrumHit(intensity = 0.5) {
      const k = Math.max(0.1, Math.min(1, intensity));
      this._tone("sine", 112 + k * 26, 48, 0.16, 0.3 + k * 0.22, 0);
      this._tone("triangle", 176, 74, 0.09, 0.1 + k * 0.08, 0);
      this._noise("lowpass", 680, 180, 0.9, 0.12 + k * 0.12, 0.09);
    }

    playCardFlip() {
      this._noise("highpass", 2600, 1400, 1.4, 0.08, 0.09);
      this._tone("triangle", 520, 760, 0.1, 0.12, 0.02);
      this._tone("sine", 780, 980, 0.16, 0.09, 0.08);
    }

    playScratch(progress = 0.5) {
      const p = Math.max(0, Math.min(1, progress));
      this._noise("bandpass", 1500 + p * 1200, 2400 + p * 1600, 1.5, 0.055, 0.1);
      this._tone("triangle", 300 + p * 360, 380 + p * 420, 0.04, 0.035);
    }

    playWheelTick(speedRatio = 0.5) {
      this.playReelTick(speedRatio);
    }

    playTeamBuzz(teamIdx = 0) {
      this.playBuzzer(teamIdx);
    }

    playWheelStop() {
      this._tone("sine", 120, 44, 0.24, 0.32, 0);
      this._tone("triangle", 880, 880, 0.3, 0.2, 0.02);
      this._tone("sine", 1318.5, 1318.5, 0.42, 0.16, 0.06);
      this._noise("highpass", 3200, 1400, 1.3, 0.22, 0.12, 0.02);
    }

    playCoinBurst() {
      const freqs = [1318.5, 1567.98, 1975.53, 2637.02];
      freqs.forEach((f, idx) => {
        this._tone("triangle", f, f * 0.98, 0.16, 0.1, idx * 0.03);
        this._tone("sine", f * 1.5, f * 1.4, 0.12, 0.06, idx * 0.03 + 0.01);
      });
      this._noise("bandpass", 4200, 2600, 2.4, 0.16, 0.08, 0);
    }

    playAnnouncerChime() {
      [523.25, 659.25, 783.99].forEach((f, idx) => {
        this._tone("sine", f, f, 0.5, 0.14, idx * 0.11);
        this._tone("triangle", f * 2, f * 2, 0.32, 0.05, idx * 0.11 + 0.02);
      });
    }

    playProgramOpen() {
      this._noise("bandpass", 260, 1800, 1.7, 0.4, 0.2, 0);
      this._tone("sine", 330, 660, 0.34, 0.12, 0.04);
      this._tone("triangle", 523.25, 783.99, 0.42, 0.1, 0.12);
    }

    playShockwave() {
      this._tone("sawtooth", 190, 32, 0.58, 0.32, 0);
      this._tone("sine", 120, 26, 0.8, 0.46, 0);
      this._noise("lowpass", 1800, 140, 0.8, 0.75, 0.36, 0.02);
    }

    playMegaFanfare(rarity = "UR") {
      this.playRarityReveal(rarity);
      if (rarity === "UR" || rarity === "SSR") {
        const base = rarity === "UR" ? 261.63 : 329.63;
        [1, 1.25, 1.5, 2, 2.5, 3].forEach((ratio, idx) => {
          this._tone("triangle", base * ratio, base * ratio, 0.5, 0.16, 0.25 + idx * 0.07);
          this._tone("sine", base * ratio * 2, base * ratio * 2, 0.36, 0.07, 0.27 + idx * 0.07);
        });
      }
    }
  }

  window.AudioEngine = new SoundEngine();
})();
