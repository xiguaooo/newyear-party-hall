/* ============================================================
 * fx.js — 轻量级 2D Canvas 粒子特效层（严格上限 <= 80 粒子）
 * 无活动粒子且关闭星空时自动停帧，保护老款教室一体机 CPU/GPU
 * ============================================================ */
(function () {
  "use strict";

  const MAX_PARTICLES = 80;
  const MAX_STARS = 30;

  class FXEngine {
    constructor() {
      this.canvas = null;
      this.ctx = null;
      this.width = 1280;
      this.height = 720;
      this.dpr = 1;
      this.particles = [];
      this.stars = [];
      this.starfieldEnabled = false;
      this.rafId = null;
      this.lastTime = 0;
      this._boundTick = this._tick.bind(this);
    }

    init(canvasEl) {
      this.canvas = canvasEl;
      this.ctx = canvasEl.getContext("2d", { alpha: true });
      this.resize();
      this._initStars();
      window.addEventListener("resize", () => this.resize());
    }

    resize() {
      if (!this.canvas || !this.ctx) return;
      this.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      this.width = window.innerWidth || 1280;
      this.height = window.innerHeight || 720;
      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);
      this.canvas.style.width = `${this.width}px`;
      this.canvas.style.height = `${this.height}px`;
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this._initStars();
    }

    _initStars() {
      this.stars = [];
      for (let i = 0; i < MAX_STARS; i++) {
        this.stars.push({
          x: Math.random() * this.width,
          y: Math.random() * this.height * 0.85,
          r: 1 + Math.random() * 1.9,
          phase: Math.random() * Math.PI * 2,
          speed: 1.4 + Math.random() * 2.2,
          color: i % 5 === 0 ? "#fae09b" : "#fff1d6",
        });
      }
    }

    _pushParticle(p) {
      if (this.particles.length >= MAX_PARTICLES) {
        this.particles.shift();
      }
      this.particles.push(p);
    }

    _ensureLoop() {
      if (this.rafId !== null) return;
      this.lastTime = performance.now();
      this.rafId = requestAnimationFrame(this._boundTick);
    }

    setStarfield(enabled) {
      this.starfieldEnabled = !!enabled;
      if (this.starfieldEnabled) {
        this._ensureLoop();
      } else if (this.particles.length === 0) {
        this._clearCanvas();
      }
    }

    burst(x, y, colors = ["#fae09b", "#d9a63c", "#c82828"], count = 36) {
      const n = Math.min(count, MAX_PARTICLES);
      for (let i = 0; i < n; i++) {
        const angle = (Math.PI * 2 * i) / n + (Math.random() - 0.5) * 0.35;
        const speed = 130 + Math.random() * 340;
        const life = 0.55 + Math.random() * 0.55;
        this._pushParticle({
          kind: "spark",
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 60,
          gravity: 420,
          drag: 0.96,
          size: 3 + Math.random() * 4.5,
          color: colors[i % colors.length],
          age: 0,
          life,
          rot: 0,
          vrot: 0,
        });
      }
      this._ensureLoop();
    }

    confetti(colors = ["#fae09b", "#d9a63c", "#c82828", "#fff8eb", "#2f8f5b"], count = 48) {
      const n = Math.min(count, MAX_PARTICLES);
      for (let i = 0; i < n; i++) {
        const life = 1.9 + Math.random() * 1.4;
        this._pushParticle({
          kind: "ribbon",
          x: Math.random() * this.width,
          y: -16 - Math.random() * 90,
          vx: (Math.random() - 0.5) * 140,
          vy: 120 + Math.random() * 190,
          gravity: 165,
          drag: 0.992,
          size: 7 + Math.random() * 7,
          color: colors[i % colors.length],
          age: 0,
          life,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 8,
        });
      }
      this._ensureLoop();
    }

    spawnMeteorDot(x, y, color = "#fae09b", size = 4) {
      this._pushParticle({
        kind: "dot",
        x: x + (Math.random() - 0.5) * 8,
        y: y + (Math.random() - 0.5) * 8,
        vx: (Math.random() - 0.5) * 45 + 32,
        vy: (Math.random() - 0.5) * 45 - 24,
        gravity: 24,
        drag: 0.94,
        size: size * (0.65 + Math.random() * 0.7),
        color,
        age: 0,
        life: 0.36 + Math.random() * 0.25,
        rot: 0,
        vrot: 0,
      });
      this._ensureLoop();
    }

    clear() {
      this.particles = [];
      this.starfieldEnabled = false;
      this._clearCanvas();
    }

    _clearCanvas() {
      if (this.ctx) {
        this.ctx.clearRect(0, 0, this.width, this.height);
      }
    }

    _tick(now) {
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;
      if (!this.ctx) {
        this.rafId = null;
        return;
      }

      this.ctx.clearRect(0, 0, this.width, this.height);

      // 星空（仅在流星单抽界面开启）
      if (this.starfieldEnabled) {
        const sec = now * 0.001;
        for (let i = 0; i < this.stars.length; i++) {
          const s = this.stars[i];
          const alpha = 0.25 + 0.65 * (0.5 + 0.5 * Math.sin(sec * s.speed + s.phase));
          this.ctx.globalAlpha = alpha;
          this.ctx.fillStyle = s.color;
          this.ctx.beginPath();
          this.ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
          this.ctx.fill();
        }
      }

      // 粒子更新与绘制
      const alive = [];
      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        p.age += dt;
        if (p.age >= p.life) continue;

        p.vx *= Math.pow(p.drag, dt * 60);
        p.vy = p.vy * Math.pow(p.drag, dt * 60) + p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vrot * dt;

        const progress = p.age / p.life;
        const alpha = progress < 0.7 ? 1 : (1 - progress) / 0.3;
        this.ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
        this.ctx.fillStyle = p.color;

        if (p.kind === "ribbon") {
          this.ctx.save();
          this.ctx.translate(p.x, p.y);
          this.ctx.rotate(p.rot);
          const scaleX = 0.35 + 0.65 * Math.abs(Math.cos(p.rot * 1.4));
          this.ctx.fillRect(
            (-p.size * scaleX) / 2,
            -p.size * 0.26,
            p.size * scaleX,
            p.size * 0.52
          );
          this.ctx.restore();
        } else {
          this.ctx.beginPath();
          this.ctx.arc(p.x, p.y, p.size * (1 - progress * 0.45), 0, Math.PI * 2);
          this.ctx.fill();
        }
        alive.push(p);
      }

      this.particles = alive;
      this.ctx.globalAlpha = 1;

      if (this.particles.length > 0 || this.starfieldEnabled) {
        this.rafId = requestAnimationFrame(this._boundTick);
      } else {
        this.rafId = null;
      }
    }
  }

  window.FX = new FXEngine();
})();
