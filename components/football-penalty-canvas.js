/* ------------------------------------------------------------------
   football-penalty-canvas.js
   Phase 1 controller: sizes the canvas, paints a cached stadium backdrop,
   runs the requestAnimationFrame timeline and calls onGoal() at the exact
   moment the ball hits the net.

   Scene timeline (seconds from start):
     0.00–1.35  red/white kit player runs up
     1.28–1.73  plant, wind-up, strike
     1.72–goalAt ball curves past the keeper into the far corner
     goalAt+    net ripple, sparks, camera flashes, GOAL lettering, celebration
   ------------------------------------------------------------------ */

import {
  TAU,
  clamp,
  lerp,
  mulberry32,
  drawGoalAndNet,
  drawKeeper,
  drawPlayer,
  drawBall,
  drawParticles,
  drawGoalText,
} from "./football-penalty-figures.js";

export class PenaltyScene {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: false, desynchronized: true });
    if (!this.ctx) throw new Error("Canvas 2D context unavailable");

    this.goalAt = opts.goalAt ?? 2.6; // seconds
    this.reduced = !!opts.reduced;
    this.onGoal = opts.onGoal || (() => {});

    this.t = 0;
    this.last = 0;
    this.raf = 0;
    this.running = false;
    this.goalFired = false;
    this.w = 0;
    this.h = 0;
    this.dpr = 1;
    this.geom = null;

    this.backdrop = document.createElement("canvas");
    this.bctx = this.backdrop.getContext("2d");
    this._ro = null;

    this._resize = this._resize.bind(this);
    this._frame = this._frame.bind(this);
    this._onVis = this._onVis.bind(this);
  }

  /* ---------- lifecycle ---------- */
  start() {
    if (this.running) return;
    this.running = true;
    this._resize();

    if (typeof ResizeObserver !== "undefined") {
      this._ro = new ResizeObserver(() => this._resize());
      this._ro.observe(this.canvas);
    }
    window.addEventListener("resize", this._resize);
    document.addEventListener("visibilitychange", this._onVis);

    if (this.reduced) {
      // one crisp static frame, no rAF loop
      this.t = this.goalAt + 0.35;
      this.draw(this.t);
      return;
    }

    this.last = performance.now();
    this.raf = requestAnimationFrame(this._frame);
  }

  stop() {
    this.running = false;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (this._ro) {
      this._ro.disconnect();
      this._ro = null;
    }
    window.removeEventListener("resize", this._resize);
    document.removeEventListener("visibilitychange", this._onVis);
  }

  _onVis() {
    if (document.hidden) {
      if (this.raf) cancelAnimationFrame(this.raf);
      this.raf = 0;
    } else if (this.running && !this.reduced && !this.raf) {
      this.last = performance.now();
      this.raf = requestAnimationFrame(this._frame);
    }
  }

  _frame(now) {
    if (!this.running) return;
    this.raf = 0;
    const dt = clamp((now - this.last) / 1000, 0, 0.05);
    this.last = now;
    this.t += dt;

    if (!this.goalFired && this.t >= this.goalAt) {
      this.goalFired = true;
      try {
        this.onGoal();
      } catch (err) {
        console.error(err);
      }
    }
    if (!this.running) return;

    this.draw(this.t);
    this.raf = requestAnimationFrame(this._frame);
  }

  /* ---------- sizing + geometry ---------- */
  _resize() {
    const w = Math.max(1, this.canvas.clientWidth || window.innerWidth);
    const h = Math.max(1, this.canvas.clientHeight || window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    if (w === this.w && h === this.h && dpr === this.dpr && this.geom) return;

    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.geom = this._computeGeom(w, h);
    if (this.bctx) this._buildBackdrop();
    this.draw(this.t);
  }

  _computeGeom(w, h) {
    const groundY = h * 0.775;
    const goalW = Math.min(w * 0.42, h * 0.66);
    const goalX = w - goalW - Math.max(w * 0.055, 18);
    const goalH = goalW * 0.44;
    const goalY = groundY - goalH;
    const playerH = clamp(h * 0.31, 170, 380);
    const ballStartX = w * 0.34;
    const playerX = ballStartX - playerH * 0.4;
    const ballR = Math.max(5, playerH * 0.036);
    const impactX = goalX + goalW * 0.76;
    const impactY = goalY + goalH * 0.27;
    return {
      w,
      h,
      groundY,
      goalW,
      goalX,
      goalH,
      goalY,
      playerH,
      ballStartX,
      playerX,
      ballR,
      impactX,
      impactY,
    };
  }

  /* ---------- cached stadium backdrop ---------- */
  _buildBackdrop() {
    const { w, h, groundY, goalX, goalW, ballStartX } = this.geom;
    const dpr = this.dpr;
    const c = this.backdrop;
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    const b = this.bctx;
    if (!b) return;
    b.setTransform(dpr, 0, 0, dpr, 0, 0);
    b.clearRect(0, 0, w, h);

    // night sky / stand base
    const sky = b.createLinearGradient(0, 0, 0, groundY);
    sky.addColorStop(0, "#04050a");
    sky.addColorStop(0.55, "#090c17");
    sky.addColorStop(1, "#0c1018");
    b.fillStyle = sky;
    b.fillRect(0, 0, w, groundY);

    // red stadium haze
    const haze = b.createRadialGradient(w * 0.5, groundY * 0.25, 0, w * 0.5, groundY * 0.25, Math.max(w, h) * 0.62);
    haze.addColorStop(0, "rgba(218,41,28,.15)");
    haze.addColorStop(0.5, "rgba(120,22,16,.07)");
    haze.addColorStop(1, "rgba(0,0,0,0)");
    b.fillStyle = haze;
    b.fillRect(0, 0, w, groundY);

    // crowd speckle (deterministic so it never flickers between frames)
    const rnd = mulberry32(0xc0ffee);
    const count = Math.round(clamp((w * h) / 4800, 180, 560));
    for (let i = 0; i < count; i++) {
      const x = rnd() * w;
      const y = lerp(h * 0.05, groundY * 0.8, Math.pow(rnd(), 0.8));
      const r = lerp(0.7, 2.2, rnd());
      const pick = rnd();
      const col = pick < 0.1 ? "218,41,28" : pick < 0.22 ? "62,104,196" : "240,238,230";
      b.fillStyle = `rgba(${col},${lerp(0.05, 0.3, rnd())})`;
      b.beginPath();
      b.arc(x, y, r, 0, TAU);
      b.fill();
    }

    // floodlight glows
    b.save();
    b.globalCompositeOperation = "lighter";
    const lights = [
      { x: w * 0.13, y: -h * 0.02, r: h * 0.62, a: 0.16 },
      { x: w * 0.87, y: -h * 0.02, r: h * 0.62, a: 0.16 },
      { x: w * 0.5, y: -h * 0.12, r: h * 0.55, a: 0.1 },
    ];
    for (const l of lights) {
      const grad = b.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.r);
      grad.addColorStop(0, `rgba(255,236,205,${l.a})`);
      grad.addColorStop(0.4, `rgba(255,220,180,${l.a * 0.35})`);
      grad.addColorStop(1, "rgba(255,220,180,0)");
      b.fillStyle = grad;
      b.beginPath();
      b.arc(l.x, l.y, l.r, 0, TAU);
      b.fill();
    }
    b.restore();

    // pitch
    const pitch = b.createLinearGradient(0, groundY, 0, h);
    pitch.addColorStop(0, "#10241a");
    pitch.addColorStop(0.5, "#0a1811");
    pitch.addColorStop(1, "#050b08");
    b.fillStyle = pitch;
    b.fillRect(0, groundY, w, h - groundY);

    // mowing stripes
    const bands = 9;
    for (let i = 0; i < bands; i++) {
      const t0 = Math.pow(i / bands, 1.55);
      const t1 = Math.pow((i + 1) / bands, 1.55);
      const y0 = groundY + (h - groundY) * t0;
      const y1 = groundY + (h - groundY) * t1;
      b.fillStyle = i % 2 ? "rgba(255,255,255,.018)" : "rgba(0,0,0,.08)";
      b.fillRect(0, y0, w, y1 - y0);
    }

    // pitch markings
    b.strokeStyle = "rgba(240,240,230,.2)";
    b.lineWidth = Math.max(1, w * 0.0012);
    b.beginPath();
    b.moveTo(0, groundY);
    b.lineTo(w, groundY);
    // penalty area trapezoid
    const pbL = Math.max(0, goalX - w * 0.26);
    const pbR = Math.min(w, goalX + goalW + w * 0.06);
    const bottomY = h * 1.02;
    b.moveTo(pbL, groundY);
    b.lineTo(pbL - w * 0.13, bottomY);
    b.moveTo(pbR, groundY);
    b.lineTo(pbR + w * 0.09, bottomY);
    b.moveTo(pbL - w * 0.11, h * 0.95);
    b.lineTo(pbR + w * 0.075, h * 0.95);
    b.stroke();

    // penalty spot
    b.fillStyle = "rgba(240,240,230,.28)";
    b.beginPath();
    b.ellipse(ballStartX, groundY + (h - groundY) * 0.07, Math.max(2, w * 0.004), Math.max(1, w * 0.0016), 0, 0, TAU);
    b.fill();

    // vignette
    const vg = b.createRadialGradient(w * 0.5, h * 0.48, Math.min(w, h) * 0.22, w * 0.5, h * 0.48, Math.max(w, h) * 0.78);
    vg.addColorStop(0, "rgba(0,0,0,0)");
    vg.addColorStop(0.68, "rgba(0,0,0,.24)");
    vg.addColorStop(1, "rgba(0,0,0,.76)");
    b.fillStyle = vg;
    b.fillRect(0, 0, w, h);
  }

  /* ---------- frame ---------- */
  draw(t) {
    const ctx = this.ctx;
    const g = this.geom;
    if (!ctx || !g) return;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.drawImage(this.backdrop, 0, 0, g.w, g.h);

    const goalDt = t - this.goalAt;

    // short goal-impact camera shake
    let sx = 0;
    let sy = 0;
    if (goalDt > 0 && goalDt < 0.55) {
      const k = Math.exp(-goalDt * 8);
      sx = Math.sin(goalDt * 95) * Math.max(2, g.w * 0.0035) * k;
      sy = Math.cos(goalDt * 78) * Math.max(1.5, g.h * 0.003) * k;
    }

    ctx.save();
    ctx.translate(sx, sy);
    drawGoalAndNet(ctx, g, goalDt);
    drawKeeper(ctx, g, t);
    drawPlayer(ctx, g, t, this.goalAt);
    drawBall(ctx, g, t, this.goalAt);
    drawParticles(ctx, g, goalDt);
    ctx.restore();

    drawGoalText(ctx, g, goalDt);
  }
}
