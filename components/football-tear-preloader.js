/* ------------------------------------------------------------------
   football-tear-preloader.js
   FootballTearPreloader — modular vanilla-ES-module replacement for the
   old 0–100% numeric preloader. No framework required (the site is a
   static build), no external assets, no hydration mismatch.

   Phases
     1. Penalty & goal   PenaltyScene canvas: red/white kit run-up, strike,
                         curved ball, keeper dive, net ripple, sparks, GOAL.
     2. Paper tear       A blue/garnet matchday sheet splits along a jagged
                         SVG seam from the centre outwards.
     3. Website unlocks  Both halves spring apart with shadows, the page's
                         scroll/inert lock is released, loader unmounts.

   Progress stays real under the hood (0–100) via ProgressTracker:
   document ready + window load + critical images + fonts, paced over
   `minDuration`, always completed by `maxDuration` (hard timeout).

   Config slot:
     window.FOOTBALL_TEAR_PRELOADER_CONFIG = {
       media: { kind: "video", src: "/media/penalty.webm", poster: "/media/penalty.jpg" },
       // or { kind: "lottie", src: "/media/penalty.json" }  (requires window.lottie)
       // or omit for the built-in canvas scene
       maxDuration: 5000, goalAt: 2600, celebrationHold: 600
     };
   Or instantiate manually: new FootballTearPreloader(rootEl, options).mount()
   ------------------------------------------------------------------ */

import { PenaltyScene } from "./football-penalty-canvas.js";

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));

function mulberry32(seed) {
  let a = seed | 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DEFAULTS = {
  minDuration: 1600, // pacing of the 0–100 tracker (ms)
  maxDuration: 5000, // hard timeout cap: forced tear finishes by ~5.7s worst case (ms)
  reducedMaxDuration: 900, // faster escape when prefers-reduced-motion is on
  goalAt: 2600, // moment the ball hits the net in the built-in scene (ms)
  celebrationHold: 600, // goal celebration before the sheet tear begins (ms)
  seamSteps: 18, // number of jagged seam points
  seamJitter: 2.6, // seam horizontal jitter in %
  seamDuration: 380, // seam draws centre -> top/bottom (ms)
  peelDuration: 1100, // torn halves spring apart (ms)
  skipSeamDuration: 120, // also used by the hard-timeout fast tear
  skipPeelDuration: 520,
  media: null, // { kind: "video"|"lottie", src, poster?, duration? }
  reducedMotion: "auto", // "auto" | true | false
  skipLabel: "Skip",
  onComplete: null,
};

function resolveOptions(user = {}) {
  const opts = { ...DEFAULTS, ...user };
  opts.media = user.media && typeof user.media === "object" ? { ...user.media } : null;
  return opts;
}

/* ---------- 0–100 progress tracker (kept from the old loader, now hidden) ---------- */
class ProgressTracker {
  constructor({ minDuration = 1600, maxDuration = 5200, onUpdate = () => {}, onReady = () => {} } = {}) {
    this.minDuration = minDuration;
    this.maxDuration = maxDuration;
    this.onUpdate = onUpdate;
    this.onReady = onReady;
    this.value = 0;
    this.target = 0;
    this.ready = false;
    this.stopped = false;
    this.forced = false;
    this.started = false;
    this._raf = 0;
    this._t0 = 0;
    this._last = 0;
    this._maxTimer = 0;
    this._domReady = false;
    this._windowLoaded = false;
    this._fontsDone = false;
    this._imgTotal = 0;
    this._imgDone = 0;
    this._imgs = [];
    this._onLoad = () => {
      this._windowLoaded = true;
    };
    this._onImgDone = () => {
      this._imgDone++;
    };
    this._tick = this._tick.bind(this);
  }

  start() {
    if (this.started) return;
    this.started = true;
    this._t0 = this._last = performance.now();
    this._domReady = document.readyState !== "loading";

    if (document.readyState === "complete") this._windowLoaded = true;
    else window.addEventListener("load", this._onLoad, { once: true });

    if (document.fonts && document.fonts.ready) {
      Promise.resolve(document.fonts.ready)
        .then(() => {
          this._fontsDone = true;
        })
        .catch(() => {
          this._fontsDone = true;
        });
    } else {
      this._fontsDone = true;
    }

    // Critical above-the-fold images only; lazy project images must not block.
    const imgs = Array.from(document.querySelectorAll('img:not([loading="lazy"])'));
    this._imgs = imgs;
    this._imgTotal = imgs.length;
    for (const img of imgs) {
      if (img.complete) this._imgDone++;
      else {
        img.addEventListener("load", this._onImgDone, { once: true });
        img.addEventListener("error", this._onImgDone, { once: true });
      }
    }

    this._maxTimer = setTimeout(() => this.forceReady(), this.maxDuration);
    this._raf = requestAnimationFrame(this._tick);
  }

  _allReady() {
    return this._domReady && this._windowLoaded && this._fontsDone && this._imgDone >= this._imgTotal;
  }

  _check(now) {
    if (this.ready || this.stopped) return;
    const elapsed = now - this._t0;
    if (this.forced || elapsed >= this.maxDuration || (elapsed >= this.minDuration && this._allReady())) {
      this.forceReady();
    }
  }

  forceReady() {
    if (this.ready || this.stopped) return;
    this.forced = true;
    this.ready = true;
    this.target = 1;
    try {
      this.onReady();
    } catch (err) {
      console.error(err);
    }
  }

  complete() {
    if (this.stopped) return;
    this.ready = true;
    this.value = 1;
    this.target = 1;
    this.onUpdate(1);
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = 0;
    clearTimeout(this._maxTimer);
  }

  _tick(now) {
    if (this.stopped) return;
    this._raf = 0;
    this._check(now);

    const elapsed = now - this._t0;
    const timeTarget = clamp(elapsed / this.minDuration) * 0.92;
    this.target = this.ready ? 1 : Math.max(this.target, timeTarget);

    const dt = clamp((now - this._last) / 1000, 0, 0.05);
    this._last = now;
    const ease = 1 - Math.pow(0.001, dt * 1.6);
    this.value += (this.target - this.value) * Math.min(1, ease);
    if (this.ready && this.target - this.value < 0.002) this.value = 1;

    this.onUpdate(this.value);
    if (this.value >= 1 && this.ready) return;
    this._raf = requestAnimationFrame(this._tick);
  }

  stop() {
    this.stopped = true;
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = 0;
    clearTimeout(this._maxTimer);
    window.removeEventListener("load", this._onLoad);
    for (const img of this._imgs) {
      img.removeEventListener("load", this._onImgDone);
      img.removeEventListener("error", this._onImgDone);
    }
    this._imgs = [];
  }
}

/* ---------- tear sheet markup (abstract blue/garnet rival emblem) ---------- */
const CREST_SVG = `<svg class="ftp-crest-svg" viewBox="0 0 360 430" aria-hidden="true" focusable="false">
  <path class="c-outer" d="M180 10 L340 62 V228 C340 320 276 384 180 418 C84 384 20 320 20 228 V62 Z"/>
  <path class="c-blue" d="M180 34 L318 78 V226 C318 304 264 358 180 390 C96 358 42 304 42 226 V78 Z"/>
  <path class="c-garnet" d="M180 54 L298 92 V224 C298 292 250 340 180 368 C110 340 62 292 62 224 V92 Z"/>
  <path class="c-paper" d="M70 206 L290 150 V196 L70 254 Z"/>
  <path class="c-blue" d="M70 216 L290 160 V176 L70 232 Z"/>
  <path class="c-paper" d="M180 76 l11 24 26 3 -19 18 5 26 -23 -13 -23 13 5 -26 -19 -18 26 -3 z"/>
  <circle class="c-ring" cx="180" cy="258" r="58"/>
  <path class="c-chev" d="M152 262 l20 22 38 -48"/>
</svg>`;

const SHEET_HTML = `<div class="ftp-sheet">
  <p class="ftp-sheet-kicker">Matchday &middot; Paper Derby</p>
  <div class="ftp-crest">${CREST_SVG}<span class="ftp-crest-name">Rival</span><span class="ftp-crest-sub">Blue &amp; Garnet</span></div>
  <p class="ftp-sheet-foot">Tear to kick off</p>
</div>`;

function buildSeam(steps, jitter) {
  const rnd = mulberry32(0x5eed7ea1);
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const y = (i / steps) * 100;
    const env = Math.sin((i / steps) * Math.PI);
    const x = 50 + (rnd() * 2 - 1) * jitter * (0.35 + env * 0.65);
    pts.push({ x: clamp(x, 43, 57), y });
  }
  pts[0].x = 50;
  pts[steps].x = 50;
  const fmt = (p) => `${p.x.toFixed(2)}% ${p.y.toFixed(2)}%`;
  return {
    leftClip: `polygon(0% 0%, ${pts.map(fmt).join(", ")}, 0% 100%)`,
    rightClip: `polygon(100% 0%, ${pts.map(fmt).join(", ")}, 100% 100%)`,
    pts,
  };
}

/* ---------- main component ---------- */
export class FootballTearPreloader {
  constructor(root, options = {}) {
    this.root = root;
    this.opts = resolveOptions(options);
    this.reduced =
      this.opts.reducedMotion === true ||
      (this.opts.reducedMotion !== false &&
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches);

    this.complete = false;
    this.tearing = false;
    this.goalFired = false;
    this.phaseOneDone = false;
    this.phaseOneDoneAt = 0;
    this.t0 = 0;

    this.scene = null;
    this.tracker = null;
    this.tear = null;
    this._lottie = null;
    this._video = null;

    this._timers = new Set();
    this._tearTimer = 0;
    this._goalSafetyTimer = 0;
    this._hardTimer = 0;

    this._onSkip = this.skip.bind(this);
    this._inerted = [];
    this._prevStyle = null;
    this._mounted = false;
    this._lastPct = -1;
  }

  /* ---------- public API ---------- */
  mount() {
    if (this._mounted || !this.root) return this;
    this._mounted = true;
    this.t0 = performance.now();

    this.stage = this.root.querySelector("[data-ftp-stage]");
    this.canvas = this.root.querySelector("[data-ftp-canvas]");
    this.mediaEl = this.root.querySelector("[data-ftp-media]");
    this.countEl = this.root.querySelector("[data-ftp-count]");
    this.barEl = this.root.querySelector("[data-ftp-bar]");
    this.skipBtn = this.root.querySelector("[data-ftp-skip]");
    this.tear = this.root.querySelector("[data-ftp-tear]");

    if (this.skipBtn) {
      this.skipBtn.textContent = this.opts.skipLabel || "Skip";
      this.skipBtn.addEventListener("click", this._onSkip);
    }

    this.root.classList.remove("is-tearing", "is-leaving", "is-reduced-away");
    this.root.style.setProperty("--ftp-seam", `${this.opts.seamDuration}ms`);
    this.root.style.setProperty("--ftp-peel", `${this.opts.peelDuration}ms`);

    this._buildTear();
    this._lockPage();

    const maxDur = this.reduced ? this.opts.reducedMaxDuration : this.opts.maxDuration;

    this.tracker = new ProgressTracker({
      minDuration: this.reduced ? Math.min(500, maxDur) : this.opts.minDuration,
      maxDuration: maxDur,
      onUpdate: (v) => this._renderProgress(v),
      onReady: () => this._maybeStartTear(),
    });
    this.tracker.start();
    this._startPhaseOne();
    this._hardTimer = this._setTimer(() => this._forceTear(), maxDur);
    return this;
  }

  skip() {
    if (this.complete) return;
    if (this.tearing) {
      this._finish({ skipped: true });
      return;
    }
    if (this.tracker) this.tracker.complete();
    this.startTear({ skipped: true });
  }

  startTear({ instant = false, skipped = false, forced = false, reduced = false } = {}) {
    if (this.tearing || this.complete) return;
    this.tearing = true;

    if (this.tracker) this.tracker.complete();
    if (this.scene) this.scene.stop();
    if (this._video) {
      try {
        this._video.pause();
      } catch {}
    }
    if (this._lottie) {
      try {
        this._lottie.pause();
      } catch {}
    }
    this._clearTimer(this._tearTimer);
    this._tearTimer = 0;
    this._clearTimer(this._goalSafetyTimer);
    this._goalSafetyTimer = 0;
    this._clearTimer(this._hardTimer);
    this._hardTimer = 0;

    this.root.classList.add("is-tearing");
    const info = { skipped, forced, reduced: reduced || this.reduced };

    // prefers-reduced-motion / instant path: no canvas, no peel, quick fade only
    if (instant || this.reduced) {
      this.root.classList.add("is-reduced-away");
      this._setTimer(() => this._finish(info), 220);
      return;
    }

    // Skip and hard-timeout get the fast tear so nobody is ever trapped (worst case < 6s).
    const fast = skipped || forced;
    const seamDur = fast ? this.opts.skipSeamDuration : this.opts.seamDuration;
    const peelDur = fast ? this.opts.skipPeelDuration : this.opts.peelDuration;
    this.root.style.setProperty("--ftp-seam", `${seamDur}ms`);
    this.root.style.setProperty("--ftp-peel", `${peelDur}ms`);

    if (this.tear) {
      void this.tear.offsetWidth; // commit closed state before animating the seam
      this.tear.classList.add("is-tearing");
    }
    this._setTimer(() => {
      if (this.tear) this.tear.classList.add("is-peeling");
    }, seamDur);
    this._setTimer(() => this.root.classList.add("is-leaving"), seamDur + peelDur * 0.72);
    this._setTimer(() => this._finish(info), seamDur + peelDur + 70);
  }

  /* ---------- setup helpers ---------- */
  _renderProgress(v) {
    const p = Math.round(clamp(v) * 100);
    if (this.countEl && this._lastPct !== p) {
      this.countEl.textContent = String(p);
      this._lastPct = p;
    }
    if (this.barEl) this.barEl.style.transform = `scaleX(${clamp(v).toFixed(4)})`;
  }

  _buildTear() {
    if (!this.tear) return;
    const seam = buildSeam(this.opts.seamSteps, this.opts.seamJitter);
    this.tear.innerHTML = "";

    const left = document.createElement("div");
    left.className = "ftp-half";
    left.dataset.side = "left";
    left.style.setProperty("--ftp-clip", seam.leftClip);
    left.innerHTML = SHEET_HTML;

    const right = document.createElement("div");
    right.className = "ftp-half";
    right.dataset.side = "right";
    right.style.setProperty("--ftp-clip", seam.rightClip);
    right.innerHTML = SHEET_HTML;

    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("class", "ftp-seam");
    svg.setAttribute("viewBox", "0 0 100 100");
    svg.setAttribute("preserveAspectRatio", "none");
    svg.setAttribute("aria-hidden", "true");

    const mid = Math.round(this.opts.seamSteps / 2);
    const line = (list) =>
      list.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(" ");
    const up = line(seam.pts.slice(0, mid + 1).reverse());
    const down = line(seam.pts.slice(mid));

    const pUp = document.createElementNS(ns, "path");
    pUp.setAttribute("d", up);
    pUp.setAttribute("pathLength", "100");
    const pDown = document.createElementNS(ns, "path");
    pDown.setAttribute("d", down);
    pDown.setAttribute("pathLength", "100");
    svg.append(pUp, pDown);

    this.tear.append(left, right, svg);
  }

  _lockPage() {
    const html = document.documentElement;
    const body = document.body;
    const supportsGutter =
      typeof CSS !== "undefined" && typeof CSS.supports === "function" && CSS.supports("scrollbar-gutter", "stable");
    const sbw = Math.max(0, window.innerWidth - html.clientWidth);
    this._prevStyle = {
      htmlOv: html.style.overflow,
      htmlGutter: html.style.scrollbarGutter,
      bodyOv: body.style.overflow,
      bodyPad: body.style.paddingRight,
    };
    html.classList.add("ftp-loading");
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    if (supportsGutter) {
      // Reserve the scrollbar's width where it was, so nothing shifts horizontally (no CLS).
      html.style.scrollbarGutter = "stable";
    } else if (sbw > 0) {
      // Older browsers: pad the body instead. The overlay hides this one-time reflow.
      body.style.paddingRight = `${sbw}px`;
    }

    document.querySelectorAll("main, header.site-header, #mobileMenu").forEach((el) => {
      this._inerted.push({ el, inert: !!el.inert });
      el.inert = true;
    });
  }

  _unlockPage() {
    const prev = this._prevStyle;
    if (!prev) return;
    const html = document.documentElement;
    const body = document.body;
    html.classList.remove("ftp-loading");
    html.style.overflow = prev.htmlOv;
    html.style.scrollbarGutter = prev.htmlGutter;
    body.style.overflow = prev.bodyOv;
    body.style.paddingRight = prev.bodyPad;
    for (const item of this._inerted) item.el.inert = item.inert;
    this._inerted = [];
    this._prevStyle = null;
  }

  /* ---------- phase 1: canvas or custom media ---------- */
  _startPhaseOne() {
    if (this.reduced) {
      this.phaseOneDone = true;
      this.phaseOneDoneAt = performance.now();
      this._startCanvas(true);
      this._setTimer(() => this._maybeStartTear(), 0);
      return;
    }
    if (this._startCustomMedia()) return;
    this._startCanvas(false);
  }

  _startCanvas(staticOnly) {
    try {
      if (!this.canvas) throw new Error("Canvas element missing");
      this.canvas.style.display = "";
      this.scene = new PenaltyScene(this.canvas, {
        goalAt: this.opts.goalAt / 1000,
        reduced: !!staticOnly,
        onGoal: () => this._onGoal(),
      });
      this.scene.start();
      if (!staticOnly) {
        this._goalSafetyTimer = this._setTimer(() => this._onGoal(), this.opts.goalAt + 1100);
      }
    } catch (err) {
      console.warn("Football preloader: canvas scene unavailable, using timed fallback.", err);
      if (this.canvas) this.canvas.style.display = "none";
      if (this.reduced) {
        this.phaseOneDone = true;
        this.phaseOneDoneAt = performance.now();
      } else {
        this._goalSafetyTimer = this._setTimer(() => this._onGoal(), 700);
      }
    }
  }

  _startCustomMedia() {
    const m = this.opts.media;
    if (!m || !m.kind || m.kind === "canvas" || !m.src) return false;
    if (m.kind === "video") return this._startVideo(m);
    if (m.kind === "lottie") return this._startLottie(m);
    return false;
  }

  _startVideo(m) {
    if (!this.mediaEl || !this.canvas) return false;
    try {
      const v = document.createElement("video");
      v.className = "ftp-video";
      v.muted = true;
      v.defaultMuted = true;
      v.playsInline = true;
      v.autoplay = true;
      v.preload = "auto";
      if (m.poster) v.poster = m.poster;
      v.src = m.src;

      let failed = false;
      const fallback = () => {
        if (failed) return;
        failed = true;
        try {
          v.pause();
        } catch {}
        v.remove();
        this._video = null;
        this.canvas.style.display = "";
        this._startCanvas(false);
      };

      v.addEventListener("error", fallback, { once: true });
      v.addEventListener(
        "loadedmetadata",
        () => {
          if (Number.isFinite(v.duration) && v.duration > 0) {
            this._setTimer(() => this._onGoal(), Math.max(600, v.duration * 1000 - 120));
          }
        },
        { once: true },
      );
      v.addEventListener("ended", () => this._onGoal(), { once: true });

      this.mediaEl.appendChild(v);
      this.canvas.style.display = "none";
      this._video = v;
      const play = v.play();
      if (play && typeof play.catch === "function") play.catch(() => {});
      // if the clip never becomes playable, fall back to the built-in scene
      this._setTimer(() => {
        if (v.readyState < 2) fallback();
      }, 2600);
      return true;
    } catch (err) {
      console.warn("Football preloader: video clip unavailable, using canvas scene.", err);
      return false;
    }
  }

  _startLottie(m) {
    if (!this.mediaEl || !this.canvas) return false;
    const lottie = typeof window !== "undefined" ? window.lottie : null;
    if (!lottie || typeof lottie.loadAnimation !== "function") {
      console.warn("Football preloader: window.lottie is not loaded; using canvas scene.");
      return false;
    }
    let box = null;
    try {
      box = document.createElement("div");
      box.className = "ftp-lottie";
      this.mediaEl.appendChild(box);
      this.canvas.style.display = "none";

      const anim = lottie.loadAnimation({
        container: box,
        renderer: m.renderer || "svg",
        loop: false,
        autoplay: true,
        path: m.src,
        rendererSettings: { preserveAspectRatio: "xMidYMid slice" },
      });

      let failed = false;
      const fallback = () => {
        if (failed) return;
        failed = true;
        try {
          anim.destroy();
        } catch {}
        if (box) box.remove();
        this._lottie = null;
        this.canvas.style.display = "";
        this._startCanvas(false);
      };
      anim.addEventListener("data_failed", fallback);
      anim.addEventListener("complete", () => this._onGoal());
      this._lottie = anim;
      this._setTimer(() => {
        if (!this.goalFired) this._onGoal();
      }, m.duration || this.opts.goalAt);
      return true;
    } catch (err) {
      console.warn("Football preloader: Lottie clip unavailable, using canvas scene.", err);
      if (box) box.remove();
      this._lottie = null;
      this.canvas.style.display = "";
      return false;
    }
  }

  /* ---------- goal -> celebration -> tear -> complete ---------- */
  _onGoal() {
    if (this.goalFired || this.complete) return;
    this.goalFired = true;
    this.phaseOneDone = true;
    this.phaseOneDoneAt = performance.now();
    this._clearTimer(this._goalSafetyTimer);
    this._goalSafetyTimer = 0;
    this._maybeStartTear();
  }

  _maybeStartTear() {
    if (this.complete || this.tearing) return;
    const now = performance.now();
    const elapsed = now - this.t0;

    if (this.reduced) {
      if ((this.tracker && this.tracker.ready) || elapsed >= this.opts.reducedMaxDuration) {
        this.startTear({ reduced: true, instant: true });
      }
      return;
    }

    if (elapsed >= this.opts.maxDuration) {
      this._forceTear();
      return;
    }
    if (!this.phaseOneDone || !this.tracker || !this.tracker.ready) return;

    const remain = this.opts.celebrationHold - (now - this.phaseOneDoneAt);
    if (remain <= 0) {
      this.startTear();
      return;
    }
    if (!this._tearTimer) {
      this._tearTimer = this._setTimer(() => {
        this._tearTimer = 0;
        this._maybeStartTear();
      }, remain);
    }
  }

  _forceTear() {
    if (this.complete || this.tearing) return;
    if (this.tracker && !this.tracker.ready) this.tracker.forceReady();
    this.startTear({ forced: true });
  }

  _finish(info = {}) {
    if (this.complete) return;
    this.complete = true;
    this._clearAllTimers();

    if (this.scene) {
      this.scene.stop();
      this.scene = null;
    }
    if (this.tracker) this.tracker.stop();
    if (this.skipBtn) this.skipBtn.removeEventListener("click", this._onSkip);
    if (this._lottie) {
      try {
        this._lottie.destroy();
      } catch {}
      this._lottie = null;
    }
    if (this._video) {
      try {
        this._video.pause();
        this._video.removeAttribute("src");
        this._video.load();
      } catch {}
      this._video = null;
    }

    this._unlockPage();
    if (this.root.contains(document.activeElement)) {
      try {
        document.activeElement.blur();
      } catch {}
    }
    this.root.setAttribute("aria-hidden", "true");
    if (this.root.parentNode) this.root.parentNode.removeChild(this.root);

    const detail = {
      skipped: !!info.skipped,
      forced: !!info.forced,
      reduced: !!info.reduced,
      duration: Math.round(performance.now() - this.t0),
    };
    try {
      if (typeof this.opts.onComplete === "function") this.opts.onComplete(detail);
    } catch (err) {
      console.error(err);
    }
    try {
      window.dispatchEvent(new CustomEvent("portfolio:preloader-complete", { detail }));
    } catch {
      window.dispatchEvent(new Event("portfolio:preloader-complete"));
    }
  }

  /* ---------- timer helpers ---------- */
  _setTimer(fn, ms) {
    const id = setTimeout(() => {
      this._timers.delete(id);
      fn();
    }, ms);
    this._timers.add(id);
    return id;
  }

  _clearTimer(id) {
    if (!id) return;
    clearTimeout(id);
    this._timers.delete(id);
  }

  _clearAllTimers() {
    for (const id of this._timers) clearTimeout(id);
    this._timers.clear();
    this._tearTimer = 0;
    this._goalSafetyTimer = 0;
    this._hardTimer = 0;
  }
}

/* ---------- auto-mount ---------- */
export function mountFootballTearPreloader(root, options = {}) {
  return new FootballTearPreloader(root, options).mount();
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  window.FootballTearPreloader = FootballTearPreloader;
  window.mountFootballTearPreloader = mountFootballTearPreloader;

  const auto = () => {
    const el = document.getElementById("preloader");
    if (!el || el.dataset.ftpMounted === "1") return;
    el.dataset.ftpMounted = "1";
    const cfg =
      window.FOOTBALL_TEAR_PRELOADER_CONFIG && typeof window.FOOTBALL_TEAR_PRELOADER_CONFIG === "object"
        ? window.FOOTBALL_TEAR_PRELOADER_CONFIG
        : {};
    window.ftpPreloader = mountFootballTearPreloader(el, cfg);
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", auto, { once: true });
  else auto();
}
