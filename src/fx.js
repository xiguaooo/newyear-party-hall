/* ============================================================
 * fx.js — 全屏 Canvas 烟花 / 金粉 / 冲击波特效层（游戏级演出版）
 * 上限 420 粒子，常驻金粉光点 + 远处烟花 + 可编排庆祝烟花秀
 * ============================================================ */
(function () {
  "use strict";

  const MAX_PARTICLES = 320;
  const MAX_STARS = 90;
  const MAX_MOTES = 46;
  const TAU = Math.PI * 2;

  const GOLD_PALETTE = ["#fae09b", "#ffd166", "#f6b73c", "#fff3c9", "#ffb347"];
  const FESTIVE_PALETTE = ["#fae09b", "#ffd166", "#ff6b4a", "#ff2e43", "#fff1c9", "#ffb347"];

  class FXEngine {
    constructor() {
      this.canvas = null;
      this.ctx = null;
      this.width = 1280;
      this.height = 720;
      this.dpr = 1;
      this.particles = [];
      this.rings = [];
      this.pending = [];
      this.stars = [];
      this.motes = [];
      this.starfieldEnabled = false;
      this.ambientFireworks = false;
      try { localStorage.removeItem("party_fx_ambient"); } catch (_e) {}
      this.nextAmbientAt = 0;
      this.rafId = null;
      this.lastTime = 0;
      this._boundTick = this._tick.bind(this);
    }

    init(canvasEl) {
      this.canvas = canvasEl;
      this.ctx = canvasEl.getContext("2d", { alpha: true });
      this.resize();
      window.addEventListener("resize", () => this.resize());
      if (this._isActive()) this._ensureLoop();
    }

    resize() {
      if (!this.canvas || !this.ctx) return;
      this.dpr = Math.min(window.devicePixelRatio || 1, 1.25);
      this.width = window.innerWidth || 1280;
      this.height = window.innerHeight || 720;
      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);
      this.canvas.style.width = `${this.width}px`;
      this.canvas.style.height = `${this.height}px`;
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this._initStars();
      this._initMotes();
    }

    _initStars() {
      this.stars = [];
      for (let i = 0; i < MAX_STARS; i += 1) {
        this.stars.push({
          x: Math.random() * this.width,
          y: Math.random() * this.height * 0.86,
          r: 0.8 + Math.random() * 2.1,
          phase: Math.random() * TAU,
          speed: 1.2 + Math.random() * 2.6,
          tint: i % 7 === 0 ? "#ffe8a3" : i % 5 === 0 ? "#ffd0c2" : "#fff7e6",
        });
      }
    }

    _initMotes() {
      this.motes = [];
      for (let i = 0; i < MAX_MOTES; i += 1) {
        this.motes.push({
          x: Math.random() * this.width,
          y: Math.random() * this.height,
          r: 1 + Math.random() * 2.6,
          speed: 8 + Math.random() * 22,
          drift: (Math.random() - 0.5) * 16,
          phase: Math.random() * TAU,
          sway: 0.6 + Math.random() * 1.8,
          paletteIdx: i % GOLD_PALETTE.length,
        });
      }
    }

    _isActive() {
      return !!(
        this.particles.length ||
        this.rings.length ||
        this.pending.length ||
        this.starfieldEnabled ||
        this.ambientFireworks
      );
    }

    _ensureLoop() {
      if (this.rafId !== null || !this.ctx || !this._isActive()) return;
      this.lastTime = performance.now();
      this.rafId = requestAnimationFrame(this._boundTick);
    }

    setStarfield(enabled) {
      this.starfieldEnabled = !!enabled;
      if (this._isActive()) this._ensureLoop();
      else this._stopAndClear();
    }

    setAmbientFireworks(enabled) {
      this.ambientFireworks = !!enabled;
      try { localStorage.setItem("party_fx_ambient", this.ambientFireworks ? "1" : "0"); } catch (_e) {}
      this.nextAmbientAt = performance.now() + 600;
      if (this._isActive()) this._ensureLoop();
      else this._stopAndClear();
    }

    _stopAndClear() {
      if (this.rafId !== null) cancelAnimationFrame(this.rafId);
      this.rafId = null;
      if (this.ctx) {
        this.ctx.globalAlpha = 1;
        this.ctx.globalCompositeOperation = "source-over";
        this.ctx.clearRect(0, 0, this.width, this.height);
      }
    }

    _pushParticle(p) {
      if (this.particles.length >= MAX_PARTICLES) {
        this.particles.shift();
      }
      this.particles.push(p);
    }

    _pick(colors, idx) {
      return colors && colors.length ? colors[idx % colors.length] : GOLD_PALETTE[idx % GOLD_PALETTE.length];
    }

    burst(x, y, colors = FESTIVE_PALETTE, count = 80) {
      const n = Math.min(Math.max(8, count), 190);
      for (let i = 0; i < n; i += 1) {
        const angle = (TAU * i) / n + (Math.random() - 0.5) * 0.5;
        const speed = 110 + Math.random() * 480;
        const life = 0.6 + Math.random() * 0.9;
        this._pushParticle({
          kind: "spark",
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 40,
          gravity: 320,
          drag: 0.955,
          size: 2.4 + Math.random() * 4.2,
          color: this._pick(colors, i),
          age: 0,
          life,
          trail: 0.035 + Math.random() * 0.03,
        });
      }
      // Glitter twinkle layer
      const glitter = Math.min(60, Math.round(n * 0.45));
      for (let i = 0; i < glitter; i += 1) {
        const angle = Math.random() * TAU;
        const speed = 40 + Math.random() * 260;
        this._pushParticle({
          kind: "glitter",
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          gravity: 90,
          drag: 0.96,
          size: 1.4 + Math.random() * 2.6,
          color: this._pick(colors, i + 2),
          age: 0,
          life: 0.9 + Math.random() * 1.1,
          phase: Math.random() * TAU,
        });
      }
      this._ensureLoop();
    }

    firework(x, y, colors = FESTIVE_PALETTE, count = 130) {
      this.shockwave(x, y, this._pick(colors, 0), 170);
      this.burst(x, y, colors, count);
      for (let i = 0; i < 3; i += 1) {
        this._pushParticle({
          kind: "cross",
          x: x + (Math.random() - 0.5) * 28,
          y: y + (Math.random() - 0.5) * 28,
          vx: (Math.random() - 0.5) * 40,
          vy: (Math.random() - 0.5) * 40,
          gravity: 0,
          drag: 0.9,
          size: 16 + Math.random() * 24,
          color: this._pick(colors, i),
          age: 0,
          life: 0.55 + Math.random() * 0.35,
        });
      }
      this._ensureLoop();
    }

    shockwave(x, y, color = "#fae09b", maxRadius = 190) {
      this.rings.push({
        x,
        y,
        radius: 14,
        maxRadius,
        lineWidth: 6,
        color,
        age: 0,
        life: 0.62,
      });
      this.rings.push({
        x,
        y,
        radius: 4,
        maxRadius: maxRadius * 0.66,
        lineWidth: 2.5,
        color: "#fff7e6",
        age: 0,
        life: 0.48,
      });
      this._ensureLoop();
    }

    confetti(colors = FESTIVE_PALETTE, count = 140) {
      const n = Math.min(Math.max(12, count), 260);
      for (let i = 0; i < n; i += 1) {
        const life = 2.2 + Math.random() * 1.8;
        this._pushParticle({
          kind: "ribbon",
          x: Math.random() * this.width,
          y: -18 - Math.random() * 140,
          vx: (Math.random() - 0.5) * 190,
          vy: 130 + Math.random() * 230,
          gravity: 150,
          drag: 0.992,
          size: 7 + Math.random() * 8,
          color: this._pick(colors, i),
          age: 0,
          life,
          rot: Math.random() * TAU,
          vrot: (Math.random() - 0.5) * 9,
        });
      }
      this._ensureLoop();
    }

    goldFlake(x, y, color = "#ffe08a", count = 3) {
      for (let i = 0; i < count; i += 1) {
        this._pushParticle({
          kind: "flake",
          x: x + (Math.random() - 0.5) * 18,
          y: y + (Math.random() - 0.5) * 18,
          vx: (Math.random() - 0.5) * 180,
          vy: -40 - Math.random() * 160,
          gravity: 420,
          drag: 0.97,
          size: 2.4 + Math.random() * 4,
          color,
          age: 0,
          life: 0.55 + Math.random() * 0.5,
          rot: Math.random() * TAU,
          vrot: (Math.random() - 0.5) * 12,
        });
      }
      this._ensureLoop();
    }

    spawnMeteorDot(x, y, color = "#fae09b", size = 4) {
      this._pushParticle({
        kind: "dot",
        x: x + (Math.random() - 0.5) * 14,
        y: y + (Math.random() - 0.5) * 14,
        vx: (Math.random() - 0.5) * 70 + 26,
        vy: (Math.random() - 0.5) * 70 - 20,
        gravity: 18,
        drag: 0.93,
        size: size * (0.6 + Math.random() * 0.9),
        color,
        age: 0,
        life: 0.4 + Math.random() * 0.35,
      });
      this._ensureLoop();
    }

    queueFirework(delaySec, xRatio = null, yRatio = null, colors = FESTIVE_PALETTE, count = 110) {
      this.pending.push({
        at: performance.now() + Math.max(0, delaySec) * 1000,
        xRatio,
        yRatio,
        colors,
        count,
      });
      this._ensureLoop();
    }

    /** Rarity-driven celebration: rings, fireworks, confetti + optional shake. */
    celebrate(rarity = "R", { x = this.width / 2, y = this.height * 0.42, shake = true } = {}) {
      const r = String(rarity || "R").toUpperCase();
      if (r === "UR") {
        this.shockwave(x, y, "#fff7e6", Math.max(this.width, this.height));
        this.firework(x, y, ["#fff7e6", "#fae09b", "#ffd166", "#ff4d3a", "#ff9d5c", "#ffe9ff"], 210);
        this.queueFirework(0.18, 0.22, 0.34, ["#ff4d3a", "#fae09b", "#ffd166", "#fff7e6"], 130);
        this.queueFirework(0.42, 0.78, 0.3, ["#ff9d5c", "#ffd166", "#ff4d3a", "#fff7e6"], 130);
        this.queueFirework(0.68, 0.5, 0.22, ["#fae09b", "#fff7e6", "#ffb347", "#ff4d3a"], 150);
        this.queueFirework(0.98, 0.3, 0.6, ["#ffd166", "#ff4d3a", "#fff7e6", "#fae09b"], 110);
        this.confetti(["#fae09b", "#ff4d3a", "#ffd166", "#fff7e6", "#ff9d5c"], 240);
        if (shake && window.App) window.App.triggerShake("heavy");
      } else if (r === "SSR") {
        this.shockwave(x, y, "#ffd166", 260);
        this.firework(x, y, ["#fae09b", "#ffd166", "#ffb347", "#fff7e6"], 160);
        this.queueFirework(0.28, 0.25, 0.32, ["#ffd166", "#fae09b", "#fff7e6"], 100);
        this.queueFirework(0.58, 0.76, 0.34, ["#ffd166", "#ffb347", "#fff7e6"], 100);
        this.confetti(["#fae09b", "#ffd166", "#fff7e6", "#ffb347"], 170);
        if (shake && window.App) window.App.triggerShake("light");
      } else if (r === "SR") {
        this.shockwave(x, y, "#c79bff", 210);
        this.firework(x, y, ["#b57cff", "#e2ccff", "#fae09b", "#fff7e6"], 120);
        this.confetti(["#b57cff", "#e2ccff", "#fae09b", "#fff7e6"], 110);
        if (shake && window.App) window.App.triggerShake("light");
      } else {
        this.shockwave(x, y, "#8ed0ff", 170);
        this.firework(x, y, ["#63b8ff", "#b9e4ff", "#fae09b", "#fff7e6"], 86);
        this.confetti(["#63b8ff", "#b9e4ff", "#fae09b", "#fff7e6"], 70);
      }
    }

    clear() {
      this.particles = [];
      this.rings = [];
      this.pending = [];
      if (this._isActive()) this._ensureLoop();
      else this._stopAndClear();
    }

    _drawAmbient(now, dt) {
      const ctx = this.ctx;
      const t = now * 0.001;
      // Ambient rising golden motes
      for (let i = 0; i < this.motes.length; i += 1) {
        const m = this.motes[i];
        m.y -= m.speed * dt;
        m.x += (m.drift + Math.sin(t * m.sway + m.phase) * 12) * dt;
        if (m.y < -20) {
          m.y = this.height + 20;
          m.x = Math.random() * this.width;
        }
        if (m.x < -20) m.x = this.width + 20;
        if (m.x > this.width + 20) m.x = -20;
        const alpha = 0.2 + 0.34 * (0.5 + 0.5 * Math.sin(t * m.sway + m.phase));
        const color = GOLD_PALETTE[m.paletteIdx];
        ctx.globalAlpha = alpha * 0.6;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r * 2.6, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, TAU);
        ctx.fill();
      }

      // Occasional distant fireworks in the hall
      if (this.ambientFireworks && now >= this.nextAmbientAt) {
        this.nextAmbientAt = now + 1900 + Math.random() * 3000;
        const fx = this.width * (0.12 + Math.random() * 0.76);
        const fy = this.height * (0.12 + Math.random() * 0.38);
        const palettes = [
          ["#ff6b4a", "#ffd166", "#fff1c9"],
          ["#ffd166", "#fae09b", "#ff9d5c"],
          ["#ff2e43", "#ffb347", "#fff7e6"],
          ["#fae09b", "#ffd166", "#ff8fa3"],
        ];
        const palette = palettes[Math.floor(Math.random() * palettes.length)];
        this.burst(fx, fy, palette, 42 + Math.floor(Math.random() * 18));
        this.rings.push({
          x: fx,
          y: fy,
          radius: 6,
          maxRadius: 110 + Math.random() * 60,
          lineWidth: 2,
          color: palette[0],
          age: 0,
          life: 0.55,
        });
      }
    }

    _drawStarfield(now) {
      const ctx = this.ctx;
      const sec = now * 0.001;
      for (let i = 0; i < this.stars.length; i += 1) {
        const s = this.stars[i];
        const twinkle = 0.32 + 0.68 * (0.5 + 0.5 * Math.sin(sec * s.speed + s.phase));
        ctx.globalAlpha = this.starfieldEnabled ? twinkle : twinkle * 0.45;
        ctx.fillStyle = s.tint;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r * (this.starfieldEnabled ? 1.25 : 0.9), 0, TAU);
        ctx.fill();
        if (this.starfieldEnabled && s.r > 1.8) {
          ctx.globalAlpha = twinkle * 0.5;
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.r * 3.4, 0, TAU);
          ctx.fill();
        }
      }
    }

    _tick(now) {
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;
      if (!this.ctx) {
        this.rafId = null;
        return;
      }
      const ctx = this.ctx;
      ctx.clearRect(0, 0, this.width, this.height);

      // Pending scheduled fireworks
      if (this.pending.length) {
        const due = this.pending.filter((p) => p.at <= now);
        if (due.length) {
          this.pending = this.pending.filter((p) => p.at > now);
          due.forEach((p) => {
            const px = (p.xRatio == null ? 0.5 : p.xRatio) * this.width;
            const py = (p.yRatio == null ? 0.35 : p.yRatio) * this.height;
            this.firework(px, py, p.colors, p.count);
          });
        }
      }

      ctx.globalCompositeOperation = "lighter";
      if (this.starfieldEnabled) this._drawStarfield(now);
      if (this.ambientFireworks) this._drawAmbient(now, dt);

      // Shockwave rings
      const aliveRings = [];
      for (let i = 0; i < this.rings.length; i += 1) {
        const r = this.rings[i];
        r.age += dt;
        if (r.age >= r.life) continue;
        const p = r.age / r.life;
        const ease = 1 - Math.pow(1 - p, 3);
        const radius = r.radius + (r.maxRadius - r.radius) * ease;
        ctx.globalAlpha = (1 - p) * 0.85;
        ctx.strokeStyle = r.color;
        ctx.lineWidth = Math.max(0.8, r.lineWidth * (1 - p * 0.55));
        ctx.beginPath();
        ctx.arc(r.x, r.y, radius, 0, TAU);
        ctx.stroke();
        aliveRings.push(r);
      }
      this.rings = aliveRings;

      // Particles
      const alive = [];
      for (let i = 0; i < this.particles.length; i += 1) {
        const p = this.particles[i];
        p.age += dt;
        if (p.age >= p.life) continue;
        p.vx *= Math.pow(p.drag, dt * 60);
        p.vy = p.vy * Math.pow(p.drag, dt * 60) + p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        const progress = p.age / p.life;
        const alpha = progress < 0.72 ? 1 : Math.max(0, (1 - progress) / 0.28);
        const color = p.color || "#fae09b";

        if (p.kind === "ribbon") {
          p.rot += p.vrot * dt;
          ctx.globalCompositeOperation = "source-over";
          ctx.globalAlpha = alpha * 0.94;
          ctx.fillStyle = color;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          const scaleX = 0.32 + 0.68 * Math.abs(Math.cos(p.rot * 1.5));
          ctx.fillRect(-(p.size * scaleX) / 2, -p.size * 0.28, p.size * scaleX, p.size * 0.56);
          ctx.restore();
          ctx.globalCompositeOperation = "lighter";
        } else if (p.kind === "spark") {
          ctx.globalAlpha = alpha;
          ctx.strokeStyle = color;
          ctx.fillStyle = color;
          ctx.lineCap = "round";
          ctx.lineWidth = Math.max(1, p.size * (1 - progress * 0.4));
          ctx.beginPath();
          ctx.moveTo(p.x - p.vx * (p.trail || 0.035), p.y - p.vy * (p.trail || 0.035));
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(0.8, p.size * 0.62 * (1 - progress * 0.45)), 0, TAU);
          ctx.fill();
        } else if (p.kind === "glitter") {
          const tw = 0.45 + 0.55 * Math.abs(Math.sin(now * 0.012 + p.phase));
          ctx.globalAlpha = alpha * tw;
          ctx.fillStyle = color;
          ctx.beginPath();
          const r = p.size * (1 + tw * 0.6);
          ctx.moveTo(p.x, p.y - r);
          ctx.lineTo(p.x + r * 0.45, p.y);
          ctx.lineTo(p.x, p.y + r);
          ctx.lineTo(p.x - r * 0.45, p.y);
          ctx.closePath();
          ctx.fill();
        } else if (p.kind === "cross") {
          const scale = (1 - progress) * p.size * 2.2;
          ctx.globalAlpha = alpha;
          ctx.strokeStyle = color;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(p.x - scale, p.y);
          ctx.lineTo(p.x + scale, p.y);
          ctx.moveTo(p.x, p.y - scale);
          ctx.lineTo(p.x, p.y + scale);
          ctx.stroke();
        } else if (p.kind === "flake") {
          p.rot += p.vrot * dt;
          ctx.globalAlpha = alpha;
          ctx.fillStyle = color;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
          ctx.restore();
        } else {
          ctx.globalAlpha = alpha;
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(0.6, p.size * (1 - progress * 0.5)), 0, TAU);
          ctx.fill();
        }
        alive.push(p);
      }
      this.particles = alive;
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";

      if (this._isActive()) {
        this.rafId = requestAnimationFrame(this._boundTick);
      } else {
        this.rafId = null;
        ctx.clearRect(0, 0, this.width, this.height);
      }
    }
  }

  window.FX = new FXEngine();
})();
