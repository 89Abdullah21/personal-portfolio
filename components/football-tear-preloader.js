/* ------------------------------------------------------------------
   football-tear-preloader.js
   FootballTearPreloader — modular vanilla-ES-module preloader.

   Phase 1  Broadcast-style penalty sequence: Camera A (behind the spot),
            Camera B (run-up & strike close-up), Camera C (through-the-net
            goal-line cam). Driven by preloader/cameras.json (or an inline
            manifest) so pre-rendered MP4/WebM or image-sequence clips can
            replace any procedural camera without touching this file.
   Phase 2  An explicit FC Barcelona matchday page (blaugrana stripes,
            crest slot assets/fcb-crest.svg|.png with a visible missing-asset
            placeholder + console warning) is gripped and torn open by the
            Ronaldo tearer figure along a jagged SVG seam.
   Phase 3  Both torn halves spring apart with shadows, the site unlocks
            and the loader unmounts cleanly.

   Guardrails kept from v1: Skip button, hard timeout (maxDuration), 6.5 s
   page-level safety net, prefers-reduced-motion static frame + quick fade,
   inert background, scroll lock with stable scrollbar gutter, real 0-100
   load progress tracker (hidden corner badge).
   ------------------------------------------------------------------ */

import { CameraDirector, BUILTIN_MANIFEST_RAW, normalizeManifest, fetchCameraManifest } from "./football-camera-director.js";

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

function esc(v) {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function setText(el, value) {
  if (el && value != null) el.textContent = String(value);
}

const DEFAULTS = {
  manifestUrl: "preloader/cameras.json", // single source of truth for cameras / cuts / tear page
  manifest: null, // inline manifest object (skips the fetch)
  manifestTimeout: 2500, // ms to wait for cameras.json before staying on the built-in copy
  minDuration: 1600, // pacing of the 0–100 tracker (ms)
  maxDuration: 5200, // hard cap: fast tear from here, worst case < 6 s (ms)
  reducedMaxDuration: 900, // faster escape when prefers-reduced-motion is on
  goalAt: null, // ms override (default: manifest.timings.goalAt)
  celebrationHold: null, // ms override (default: manifest.timings.celebrationHold)
  seamSteps: 18,
  seamJitter: 2.6,
  seamDuration: 420, // seam draws centre -> top/bottom while Ronaldo strains (ms)
  peelDuration: 1150, // torn halves spring apart (ms)
  skipSeamDuration: 120, // also used by the hard-timeout fast tear
  skipPeelDuration: 520,
  reducedMotion: "auto", // "auto" | true | false
  skipLabel: "Skip",
  onComplete: null,
};

function resolveOptions(user = {}) {
  const opts = { ...DEFAULTS, ...user };
  opts.manifest = user.manifest && typeof user.manifest === "object" ? user.manifest : null;
  if (!Number.isFinite(opts.goalAt)) opts.goalAt = null;
  if (!Number.isFinite(opts.celebrationHold)) opts.celebrationHold = null;
  return opts;
}

/* ---------- 0–100 progress tracker (kept from the original loader) ---------- */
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
    this.timedOut = false;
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

    this._maxTimer = setTimeout(() => this._onMaxTime(), this.maxDuration);
    this._raf = requestAnimationFrame(this._tick);
  }

  _onMaxTime() {
    if (this.ready || this.stopped) return;
    this.timedOut = true;
    this.forceReady();
  }

  /* The effective hard cap can grow if a swapped-in manifest has a later goal. */
  setMaxDuration(ms) {
    if (this.stopped || this.ready) return;
    const next = Math.max(1, Math.round(ms));
    if (next === this.maxDuration) return;
    this.maxDuration = next;
    clearTimeout(this._maxTimer);
    const left = Math.max(0, this.maxDuration - (performance.now() - this._t0));
    this._maxTimer = setTimeout(() => this._onMaxTime(), left);
  }

  _allReady() {
    return this._domReady && this._windowLoaded && this._fontsDone && this._imgDone >= this._imgTotal;
  }

  _check(now) {
    if (this.ready || this.stopped) return;
    const elapsed = now - this._t0;
    if (elapsed >= this.maxDuration) {
      this.timedOut = true;
      this.forceReady();
    } else if (elapsed >= this.minDuration && this._allReady()) {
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

/* ---------- mount markup (fallback when the page has no static #preloader) ---------- */
const MOUNT_HTML = `
<div class="ftp" id="preloader" aria-label="Loading portfolio">
  <div class="ftp-stage" data-ftp-stage>
    <canvas class="ftp-canvas" data-ftp-canvas aria-hidden="true"></canvas>
    <div class="ftp-media" data-ftp-media aria-hidden="true"></div>
    <div class="ftp-grain" aria-hidden="true"></div>
    <div class="ftp-flash" data-ftp-flash aria-hidden="true"></div>
    <div class="ftp-hud" aria-hidden="true">
      <div class="ftp-brand"><i class="ftp-brand-dot"></i><span>Matchday live</span></div>
      <div class="ftp-camchip" data-ftp-camchip><i class="ftp-camchip-rec"></i><span data-ftp-cam-label>CAM 1</span></div>
      <div class="ftp-score" data-ftp-score>
        <span class="ftp-score-comp" data-ftp-competition></span>
        <span class="ftp-score-row"><b data-ftp-home>MUN</b><i data-ftp-score-home>0</i><em>-</em><i data-ftp-score-away>0</i><b data-ftp-away>FCB</b></span>
        <span class="ftp-score-min" data-ftp-minute>90+3'</span>
      </div>
      <div class="ftp-lower" data-ftp-lower>
        <span class="ftp-lower-num" data-ftp-number>7</span>
        <span class="ftp-lower-txt"><b data-ftp-player>CRISTIANO RONALDO</b><i data-ftp-competition></i></span>
      </div>
      <div class="ftp-badge"><span class="ftp-badge-num" data-ftp-count>0</span><span class="ftp-badge-pct">%</span><i class="ftp-badge-bar"><b data-ftp-bar></b></i></div>
    </div>
    <button class="ftp-skip" type="button" data-ftp-skip aria-label="Skip intro animation">Skip</button>
  </div>
  <span class="ftp-sr" role="status" aria-live="polite">Loading portfolio</span>
  <div class="ftp-tear" data-ftp-tear aria-hidden="true"></div>
</div>`;

/* ---------- FC Barcelona page / step 2 markup ---------- */
const TEARER_SVG = `
<svg class="ftp-tearer-svg" viewBox="0 0 220 360" role="presentation" aria-hidden="true" focusable="false">
  <ellipse cx="110" cy="350" rx="64" ry="9" fill="rgba(0,0,0,.5)"/>
  <g class="ftp-tearer-body">
    <line x1="92" y1="248" x2="86" y2="296" stroke="#7a4b36" stroke-width="25" stroke-linecap="round"/>
    <line x1="128" y1="248" x2="134" y2="296" stroke="#6d4230" stroke-width="25" stroke-linecap="round"/>
    <line x1="86" y1="294" x2="82" y2="334" stroke="#f3efe6" stroke-width="19" stroke-linecap="round"/>
    <line x1="134" y1="294" x2="138" y2="334" stroke="#e3ded2" stroke-width="19" stroke-linecap="round"/>
    <line x1="85" y1="301" x2="84" y2="311" stroke="#DA291C" stroke-width="20" stroke-linecap="butt"/>
    <line x1="135" y1="301" x2="136" y2="311" stroke="#b31c13" stroke-width="20" stroke-linecap="butt"/>
    <path d="M74 336 q10 -8 24 0 l4 10 q-16 6 -34 0z" fill="#0d0d12"/>
    <path d="M126 336 q10 -8 24 0 l4 10 q-16 6 -34 0z" fill="#0d0d12"/>
    <path d="M84 198 h52 l4 54 q-14 8 -28 2 q-14 6 -30 -2z" fill="#f4f1ea"/>
    <path d="M86 204 l-1 46" stroke="#DA291C" stroke-width="4" stroke-linecap="round"/>
    <path d="M134 204 l1 46" stroke="#DA291C" stroke-width="4" stroke-linecap="round"/>
    <g class="ftp-arm ftp-arm-l">
      <line x1="80" y1="126" x2="52" y2="162" stroke="#DA291C" stroke-width="24" stroke-linecap="round"/>
      <line x1="52" y1="162" x2="44" y2="198" stroke="#7a4b36" stroke-width="17" stroke-linecap="round"/>
      <circle cx="43" cy="203" r="11" fill="#7a4b36"/>
      <path d="M34 197 q9 -6 18 2" stroke="#f4f1ea" stroke-width="3" fill="none" stroke-linecap="round"/>
    </g>
    <g class="ftp-arm ftp-arm-r">
      <line x1="140" y1="126" x2="168" y2="162" stroke="#b31c13" stroke-width="24" stroke-linecap="round"/>
      <line x1="168" y1="162" x2="176" y2="198" stroke="#6d4230" stroke-width="17" stroke-linecap="round"/>
      <circle cx="177" cy="203" r="11" fill="#6d4230"/>
      <path d="M168 199 q9 -6 18 2" stroke="#f4f1ea" stroke-width="3" fill="none" stroke-linecap="round"/>
    </g>
    <path d="M78 118 q32 -18 64 0 l10 44 q-12 16 -40 16 q-28 0 -42 -16z" fill="#DA291C"/>
    <path d="M78 118 q32 -18 64 0 l4 18 q-26 -12 -72 0z" fill="#f04231" opacity=".6"/>
    <path d="M96 114 q14 12 28 0" fill="none" stroke="#f4f1ea" stroke-width="5" stroke-linecap="round"/>
    <text x="110" y="174" text-anchor="middle" font-family="Anton, Impact, 'Arial Black', sans-serif" font-size="46" font-weight="900" fill="#fff">7</text>
    <rect x="99" y="94" width="22" height="22" rx="8" fill="#7a4b36"/>
    <ellipse cx="110" cy="72" rx="27" ry="31" fill="#7a4b36"/>
    <path d="M83 66 q4 -32 27 -32 q24 0 27 32 q-10 -14 -27 -13 q-17 -1 -27 13z" fill="#17110e"/>
    <path d="M93 88 q17 12 34 0 q-3 14 -17 14 q-14 0 -17 -14z" fill="#5c3a29" opacity=".6"/>
    <path d="M100 76 q4 -3 8 0" stroke="#17110e" stroke-width="2.5" fill="none" stroke-linecap="round"/>
    <path d="M112 76 q4 -3 8 0" stroke="#17110e" stroke-width="2.5" fill="none" stroke-linecap="round"/>
  </g>
</svg>`;

function sheetMarkup(tear) {
  const nav = tear.nav.map((n) => `<span>${esc(n)}</span>`).join("");
  return `
  <div class="ftp-sheet">
    <header class="ftp-page-head">
      <div class="ftp-page-id">
        <span class="ftp-page-kicker">${esc(tear.kicker)}</span>
        <span class="ftp-page-name">${esc(tear.brand)}</span>
      </div>
      <nav class="ftp-page-nav">${nav}</nav>
    </header>
    <div class="ftp-page-center">
      <div class="ftp-crest-slot" data-ftp-crest data-state="pending">
        <div class="ftp-crest-pending" aria-hidden="true"><b>FCB</b><i>crest slot</i></div>
      </div>
      <div class="ftp-page-titles">
        <span class="ftp-page-sub">${esc(tear.sub)}</span>
        <strong class="ftp-page-title">${esc(tear.brand)}</strong>
        <span class="ftp-page-tag">MÉS QUE UN CLUB · 1899</span>
      </div>
    </div>
    <footer class="ftp-page-foot">
      <span>${esc(tear.footer)}</span>
      <span class="ftp-page-dots" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span>
      <span>${esc(tear.sub)}</span>
    </footer>
  </div>`;
}

function shredMarkup() {
  const rnd = mulberry32(0x7ea2);
  let out = "";
  for (let i = 0; i < 16; i++) {
    const top = 6 + rnd() * 86;
    const side = rnd() < 0.5 ? -1 : 1;
    const dx = side * (14 + rnd() * 34);
    const dy = (rnd() * 2 - 1) * 26;
    const rot = Math.round((rnd() * 2 - 1) * 560);
    const delay = Math.round(rnd() * 160);
    const w = Math.round(8 + rnd() * 15);
    const h = Math.round(9 + rnd() * 22);
    const col = i % 3 === 0 ? "#004D98" : i % 3 === 1 ? "#A50044" : "#f3ead8";
    out += `<i class="ftp-shred" style="--sy:${top.toFixed(1)}%;--dx:${dx.toFixed(1)}vw;--dy:${dy.toFixed(1)}vh;--rot:${rot}deg;--d:${delay}ms;--w:${w}px;--h:${h}px;--c:${col}"></i>`;
  }
  return `<div class="ftp-shreds" aria-hidden="true">${out}</div>`;
}

function tearMarkup(tear) {
  const sheet = sheetMarkup(tear);
  return `
  <div class="ftp-half" data-side="left">${sheet}</div>
  <div class="ftp-half" data-side="right">${sheet}</div>
  <svg class="ftp-seam" data-ftp-seam viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
    <path data-ftp-seam-path pathLength="100" d=""></path>
  </svg>
  <div class="ftp-tear-fx" aria-hidden="true">
    <div class="ftp-cue" data-ftp-cue><i></i><span>${esc(tear.pullCue)}</span></div>
    <div class="ftp-tearer" data-ftp-tearer>${TEARER_SVG}</div>
    ${shredMarkup()}
  </div>`;
}

/* jagged seam around the vertical centre line, shared by clip-path + SVG */
function makeSeamPolygon(steps, jitter) {
  const n = Math.max(6, steps | 0);
  const j = Math.max(0.5, Number(jitter) || 2.6);
  const rnd = mulberry32(0x5ea3);
  const pts = [[50 + (rnd() * 2 - 1) * j * 0.7, 0]];
  for (let i = 1; i < n; i++) {
    const y = (i / n) * 100;
    const x = clamp(50 + (rnd() * 2 - 1) * j + Math.sin(i * 1.7) * j * 0.45, 42, 58);
    pts.push([+x.toFixed(2), +y.toFixed(2)]);
  }
  pts.push([50 + (rnd() * 2 - 1) * j * 0.7, 100]);
  const pathD = "M" + pts.map((p) => `${p[0]} ${p[1]}`).join(" L ");
  const left = ["0% 0%", ...pts.map(([x, y]) => `${x}% ${y}%`), "0% 100%"].join(", ");
  const right = ["100% 0%", ...pts.map(([x, y]) => `${x}% ${y}%`), "100% 100%"].join(", ");
  return { pathD, left, right };
}

/* ---------- orchestrator ---------- */
class FootballTearPreloader {
  constructor(options = {}) {
    this.opts = resolveOptions(options);
    this.root = options.root || null;
    this.createdRoot = false;
    this.mounted = false;
    this.destroyed = false;
    this.phase = "idle"; // idle | running | goal | tearing | peeling | done
    this.reduced = false;
    this.manifest = normalizeManifest(this.opts.manifest || BUILTIN_MANIFEST_RAW);
    this.manifestSource = this.opts.manifest ? "inline" : "builtin";
    this.director = null;
    this.tracker = null;
    this.crestMissing = false;
    this.crestUrl = null;
    this.detail = null;
    this._crestToken = 0;
    this._crestUrlCache = null;
    this._crestWarned = "";
    this._timers = new Set();
    this._pageReady = false;
    this._goalHoldDone = false;
    this._fast = false;
    this._lastPct = -1;
    this._mediaStates = {};
    this._tearTiming = null;
    this._startedAt = 0;
    this.done = new Promise((resolve) => {
      this._resolveDone = resolve;
    });
    this._onKey = (e) => {
      if (e.key === "Escape" && this.phase !== "done") {
        e.preventDefault();
        this.skip();
      }
    };
    this._onSkipClick = (e) => {
      e.preventDefault();
      this.skip();
    };
  }

  /* ---------- DOM wiring ---------- */
  _ensureDom() {
    if (!this.root) this.root = document.getElementById("preloader") || document.querySelector(".ftp");
    if (!this.root) {
      const holder = document.createElement("div");
      holder.innerHTML = MOUNT_HTML.trim();
      this.root = holder.firstElementChild;
      (document.body || document.documentElement).prepend(this.root);
      this.createdRoot = true;
    }
    const q = (sel) => this.root.querySelector(sel);
    this.stage = q("[data-ftp-stage]");
    this.canvas = q("[data-ftp-canvas]");
    this.mediaLayer = q("[data-ftp-media]");
    this.tearRoot = q("[data-ftp-tear]");
    this.skipBtn = q("[data-ftp-skip]");
    this.countEl = q("[data-ftp-count]");
    this.barEl = q("[data-ftp-bar]");
    this.liveStatus = this.root.querySelector(".ftp-sr") || document.querySelector(".ftp-sr");

    // tolerate older/partial markup by creating what is missing
    if (!this.tearRoot) {
      this.tearRoot = document.createElement("div");
      this.tearRoot.className = "ftp-tear";
      this.tearRoot.setAttribute("data-ftp-tear", "");
      this.root.appendChild(this.tearRoot);
    }
    if (!this.canvas && this.stage) {
      this.canvas = document.createElement("canvas");
      this.canvas.className = "ftp-canvas";
      this.canvas.setAttribute("data-ftp-canvas", "");
      this.stage.prepend(this.canvas);
    }
    if (!this.mediaLayer && this.stage) {
      this.mediaLayer = document.createElement("div");
      this.mediaLayer.className = "ftp-media";
      this.mediaLayer.setAttribute("data-ftp-media", "");
      this.stage.appendChild(this.mediaLayer);
    }
  }

  _matchReduced() {
    if (this.opts.reducedMotion === true) return true;
    if (this.opts.reducedMotion === false) return false;
    return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  _lockPage() {
    const docEl = document.documentElement;
    const body = document.body;
    if (!docEl || !body) return;
    const before = docEl.clientWidth;
    this._prev = {
      bodyOverflow: body.style.overflow,
      bodyPad: body.style.paddingRight,
      htmlGutter: docEl.style.scrollbarGutter,
    };
    docEl.classList.add("ftp-loading");
    const after = docEl.clientWidth;
    const gap = after - before;
    if (gap > 2) body.style.paddingRight = `${gap}px`;
    // background content is inert while the loader owns the screen
    for (const el of document.querySelectorAll("main, header.site-header, #mobileMenu")) {
      if (!el.inert) {
        el.inert = true;
        el.dataset.ftpInert = "1";
      }
    }
  }

  _unlockPage() {
    const docEl = document.documentElement;
    const body = document.body;
    if (docEl) {
      docEl.classList.remove("ftp-loading");
      if (this._prev) docEl.style.scrollbarGutter = this._prev.htmlGutter || "";
    }
    if (body && this._prev) {
      body.style.overflow = this._prev.bodyOverflow || "";
      body.style.paddingRight = this._prev.bodyPad || "";
    }
    for (const el of document.querySelectorAll("[data-ftp-inert]")) {
      el.inert = false;
      delete el.dataset.ftpInert;
    }
    this._prev = null;
  }

  /* ---------- timers ---------- */
  _after(ms, fn) {
    const id = setTimeout(() => {
      this._timers.delete(id);
      if (!this.destroyed) fn();
    }, Math.max(0, ms));
    this._timers.add(id);
    return id;
  }

  _clearTimers() {
    for (const id of this._timers) clearTimeout(id);
    this._timers.clear();
  }

  /* ---------- mount / lifecycle ---------- */
  mount() {
    if (this.mounted) return this;
    this._ensureDom();
    this.mounted = true;
    this.phase = "running";
    this.reduced = this._matchReduced();
    this._startedAt = performance.now();
    this.root.dataset.ftpPhase = "running";
    this.root.classList.remove("is-leaving", "is-reduced-away", "is-tearing", "is-peeling");
    this.root.classList.toggle("is-reduced", this.reduced);

    this._lockPage();
    // Reduced motion never shows the FC Barcelona sheet, so skip its crest lookup too.
    if (!this.reduced) this._renderTear();
    this._applyHud();

    if (this.skipBtn) {
      setText(this.skipBtn, this.opts.skipLabel);
      this.skipBtn.addEventListener("click", this._onSkipClick);
    }
    document.addEventListener("keydown", this._onKey);

    if (!this.reduced) {
      this.director = new CameraDirector(this.canvas, {
        mediaLayer: this.mediaLayer,
        reduced: false,
        manifest: this.manifest,
        goalAt: this.opts.goalAt != null ? this.opts.goalAt / 1000 : null,
        onGoal: () => this._onGoal(),
        onCut: (info) => this._onCut(info),
        onMediaState: (info) => this._onMediaState(info),
      });
    } else {
      this.director = new CameraDirector(this.canvas, {
        mediaLayer: this.mediaLayer,
        reduced: true,
        manifest: this.manifest,
        onGoal: () => {},
        onCut: () => {},
        onMediaState: () => {},
      });
    }

    this.tracker = new ProgressTracker({
      minDuration: this.reduced ? Math.min(600, this.opts.minDuration) : this.opts.minDuration,
      maxDuration: this.reduced ? this.opts.reducedMaxDuration : this._effectiveMaxDuration(),
      onUpdate: (v) => this._onProgress(v),
      onReady: () => this._onReady(),
    });

    if (this.liveStatus) this.liveStatus.textContent = "Loading portfolio. Matchday penalty sequence.";
    this.tracker.start();
    this.director.start();
    this._loadManifest();
    return this;
  }

  _effectiveMaxDuration() {
    const hold = this.opts.celebrationHold != null ? this.opts.celebrationHold : this.manifest.celebrationHold;
    const goalAt = this.opts.goalAt != null ? this.opts.goalAt : this.manifest.goalAt;
    // never cut the timeline before goal + celebration + tear can complete
    return Math.max(this.opts.maxDuration, goalAt + hold + 1000);
  }

  _loadManifest() {
    if (this.opts.manifest || !this.opts.manifestUrl) return;
    fetchCameraManifest(this.opts.manifestUrl, this.opts.manifestTimeout).then((m) => {
      if (!m || this.destroyed) return;
      if (this.phase === "tearing" || this.phase === "peeling" || this.phase === "done") return;
      this._applyManifest(m);
    });
  }

  /* Hot-swap the manifest (manifest fetch, or external callers). */
  applyManifest(raw) {
    if (this.destroyed) return false;
    const next = normalizeManifest(raw);
    if (JSON.stringify(next) === JSON.stringify(this.manifest)) return false;
    this.manifest = next;
    this.manifestSource = "external";
    if (this.phase === "running" || this.phase === "goal") {
      this._crestUrlCache = null;
      this._crestWarned = "";
      if (!this.reduced) this._renderTear();
      this._applyHud();
      if (this.tracker && !this.tracker.ready) this.tracker.setMaxDuration(this._effectiveMaxDuration());
    }
    if (this.director) this.director.setManifest(next);
    return true;
  }

  _applyManifest(m) {
    const next = normalizeManifest(m);
    if (JSON.stringify(next) === JSON.stringify(this.manifest)) return false;
    this.manifest = next;
    this.manifestSource = "manifest";
    if (this.phase === "running" || this.phase === "goal") {
      this._crestUrlCache = null;
      this._crestWarned = "";
      if (!this.reduced) this._renderTear();
      this._applyHud();
      if (this.tracker && !this.tracker.ready) this.tracker.setMaxDuration(this._effectiveMaxDuration());
    }
    if (this.director) this.director.setManifest(next);
    return true;
  }

  /* ---------- HUD ---------- */
  _applyHud() {
    if (!this.root) return;
    const hud = this.manifest.hud;
    const setAll = (sel, value) => {
      this.root.querySelectorAll(sel).forEach((el) => {
        el.textContent = String(value);
      });
    };
    setAll("[data-ftp-competition]", hud.competition);
    setAll("[data-ftp-player]", hud.player);
    setAll("[data-ftp-number]", hud.number);
    setAll("[data-ftp-home]", hud.home);
    setAll("[data-ftp-away]", hud.away);
    setAll("[data-ftp-minute]", hud.minute);
    setAll("[data-ftp-score-home]", hud.scoreBefore[0]);
    setAll("[data-ftp-score-away]", hud.scoreBefore[1]);
    const score = this.root.querySelector("[data-ftp-score]");
    if (score) score.classList.remove("is-goal");
    const lower = this.root.querySelector("[data-ftp-lower]");
    if (lower && this.phase !== "goal" && this.phase !== "tearing" && this.phase !== "peeling") {
      lower.classList.remove("is-in");
      void lower.offsetWidth;
      lower.classList.add("is-in");
    }
    const first = this.manifest.cuts[0];
    if (first) {
      const cam = this.manifest.cameras[first.camera];
      const label = this.root.querySelector("[data-ftp-cam-label]");
      if (label) label.textContent = cam.label;
      this.root.dataset.ftpCam = cam.id;
    }
  }

  _markGoal() {
    if (!this.root) return;
    const hud = this.manifest.hud;
    this.root.querySelectorAll("[data-ftp-score-home]").forEach((el) => {
      el.textContent = String(hud.scoreAfter[0]);
    });
    this.root.querySelectorAll("[data-ftp-score-away]").forEach((el) => {
      el.textContent = String(hud.scoreAfter[1]);
    });
    const score = this.root.querySelector("[data-ftp-score]");
    if (score) score.classList.add("is-goal");
    this.root.dataset.ftpGoal = "1";
  }

  _onCut({ camera, index, cut }) {
    if (!camera) return;
    const label = this.root.querySelector("[data-ftp-cam-label]");
    const chip = this.root.querySelector("[data-ftp-camchip]");
    const flash = this.root.querySelector("[data-ftp-flash]");
    if (label) {
      if (label.textContent !== camera.label) label.textContent = camera.label;
      label.classList.remove("is-swap");
      void label.offsetWidth;
      label.classList.add("is-swap");
    }
    if (chip) {
      chip.dataset.ftpCam = camera.id;
      chip.classList.remove("is-cut");
      void chip.offsetWidth;
      chip.classList.add("is-cut");
    }
    this.root.dataset.ftpCam = camera.id;
    this.root.dataset.ftpView = camera.view;
    if (flash && index > 0 && cut && cut.start > 0) {
      flash.classList.remove("is-cut");
      void flash.offsetWidth;
      flash.classList.add("is-cut");
    }
    if (this.liveStatus && this.phase !== "tearing" && this.phase !== "peeling") {
      this.liveStatus.textContent = `Loading portfolio. ${camera.label.replace(/·/g, ",")}.`;
    }
  }

  _onMediaState(info) {
    if (!info || !info.cameraId) return;
    this._mediaStates[info.cameraId] = info.state;
    if (this.root) this.root.dataset.ftpMedia = `${info.cameraId}:${info.state}`;
  }

  _onGoal() {
    if (this.phase !== "running") return;
    this.phase = "goal";
    this.root.dataset.ftpPhase = "goal";
    this._markGoal();
    const hud = this.manifest.hud;
    if (this.liveStatus) this.liveStatus.textContent = `Goal! ${hud.player}. Preparing the portfolio.`;
    const hold = this.opts.celebrationHold != null ? this.opts.celebrationHold : this.manifest.celebrationHold;
    if (hold <= 0) {
      this._goalHoldDone = true;
      this._maybeBeginTear();
    } else {
      this._after(hold, () => {
        this._goalHoldDone = true;
        this._maybeBeginTear();
      });
    }
  }

  _onProgress(v) {
    const pct = Math.round(clamp(v) * 100);
    if (this.countEl && pct !== this._lastPct) {
      this._lastPct = pct;
      this.countEl.textContent = String(pct);
    }
    if (this.barEl) this.barEl.style.transform = `scaleX(${clamp(v).toFixed(4)})`;
    this.root.classList.toggle("is-ready", this._pageReady);
  }

  _onReady() {
    this._pageReady = true;
    this.root.classList.add("is-ready");
    if (this.tracker && this.tracker.timedOut) this._fast = true;
    if (this.reduced) {
      this._finishReduced();
      return;
    }
    this._maybeBeginTear();
  }

  _maybeBeginTear() {
    if (!this._pageReady || !this._goalHoldDone) return;
    if (this.phase === "tearing" || this.phase === "peeling" || this.phase === "done") return;
    if (this.tracker && this.tracker.timedOut) this._fast = true;
    this._beginTear({ fast: this._fast, skipped: false });
  }

  /* ---------- FC Barcelona sheet + crest slot ---------- */
  _renderTear() {
    if (!this.tearRoot) return;
    const tear = this.manifest.tear;
    this.tearRoot.classList.remove("is-tearing", "is-peeling");
    this.tearRoot.innerHTML = tearMarkup(tear);
    const seam = makeSeamPolygon(this.opts.seamSteps, this.opts.seamJitter);
    const path = this.tearRoot.querySelector("[data-ftp-seam-path]");
    if (path) path.setAttribute("d", seam.pathD);
    this.tearRoot.querySelectorAll(".ftp-half").forEach((half) => {
      half.style.setProperty("--ftp-clip", `polygon(${half.dataset.side === "left" ? seam.left : seam.right})`);
    });
    this._resolveCrest();
  }

  _resolveCrest() {
    if (!this.tearRoot) return;
    const token = ++this._crestToken;
    const crest = this.manifest.tear.crest;
    const slots = Array.from(this.tearRoot.querySelectorAll("[data-ftp-crest]"));
    this.crestMissing = false;
    this.root.dataset.ftpCrest = "pending";

    if (this._crestUrlCache) {
      this._showCrest(this._crestUrlCache, crest, slots);
      return;
    }

    const candidates = crest.candidates.slice();
    let i = 0;
    const next = () => {
      if (token !== this._crestToken || this.destroyed || this.phase === "done") return;
      if (i >= candidates.length) {
        this._showCrestMissing(crest, slots, candidates);
        return;
      }
      const url = candidates[i++];
      const img = new Image();
      img.decoding = "async";
      img.onload = () => {
        img.onload = img.onerror = null;
        if (token !== this._crestToken || this.destroyed || this.phase === "done") return;
        if (!(img.naturalWidth > 0)) {
          next();
          return;
        }
        this._crestUrlCache = url;
        this._showCrest(url, crest, slots);
      };
      img.onerror = () => {
        img.onload = img.onerror = null;
        next();
      };
      img.src = url;
    };
    next();
  }

  _showCrest(url, crest, slots) {
    this.crestMissing = false;
    this.crestUrl = url;
    this.root.dataset.ftpCrest = "ok";
    this.tearRoot.dataset.ftpCrestSrc = url;
    for (const slot of slots) {
      slot.dataset.state = "ok";
      slot.classList.remove("is-missing");
      slot.innerHTML = "";
      const img = document.createElement("img");
      img.className = "ftp-crest-img";
      img.src = url;
      img.alt = crest.alt;
      img.draggable = false;
      img.decoding = "async";
      slot.appendChild(img);
    }
  }

  _showCrestMissing(crest, slots, candidates) {
    this.crestMissing = true;
    this.crestUrl = null;
    this.root.dataset.ftpCrest = "missing";
    const html = `
      <div class="ftp-crest-missing" role="note">
        <span class="ftp-crest-warn" aria-hidden="true">!</span>
        <b>${esc(crest.missingTitle)}</b>
        <span>${esc(crest.missingHint)}</span>
        <code>${esc(candidates.join("  ·  "))}</code>
      </div>`;
    for (const slot of slots) {
      slot.dataset.state = "missing";
      slot.classList.add("is-missing");
      slot.innerHTML = html;
    }
    const key = candidates.join("|");
    if (this._crestWarned !== key) {
      this._crestWarned = key;
      console.warn(
        `[FootballTearPreloader] FC Barcelona crest asset not found (tried: ${candidates.join(", ")}). ` +
          `Showing the visible placeholder warning instead of substituting another badge. ` +
          `Add a licensed crest file at assets/fcb-crest.svg (or .png) — see README "Football tear preloader".`,
      );
    }
  }

  /* ---------- tear sequence ---------- */
  _beginTear({ fast = false, skipped = false } = {}) {
    if (this.phase === "tearing" || this.phase === "peeling" || this.phase === "done") return;
    this.phase = "tearing";
    this._fast = !!fast;
    this.root.dataset.ftpPhase = "tearing";
    this._markGoal();
    if (this.tracker) this.tracker.stop();
    if (this.director) this.director.stop();
    const seamMs = fast ? this.opts.skipSeamDuration : this.opts.seamDuration;
    const peelMs = fast ? this.opts.skipPeelDuration : this.opts.peelDuration;
    this._tearTiming = { seamMs, peelMs, fast: !!fast, skipped: !!skipped };
    const tear = this.tearRoot;
    if (tear) {
      tear.style.setProperty("--ftp-seam", `${seamMs}ms`);
      tear.style.setProperty("--ftp-peel", `${peelMs}ms`);
    }
    this.root.classList.add("is-tearing");
    if (this.liveStatus) this.liveStatus.textContent = "Full time. Ronaldo tears the FC Barcelona page open.";
    if (tear) {
      void tear.offsetWidth; // commit pre-transition state so the seam draws
      tear.classList.add("is-tearing");
    }
    this._after(seamMs, () => this._beginPeel());
  }

  _beginPeel() {
    if (this.phase === "done" || this.phase === "peeling") return;
    if (this.phase !== "tearing") return;
    this.phase = "peeling";
    this.root.dataset.ftpPhase = "peeling";
    this.root.classList.add("is-peeling");
    if (this.tearRoot) this.tearRoot.classList.add("is-peeling");
    if (this.liveStatus) this.liveStatus.textContent = "Portfolio opening.";
    const peelMs = this._tearTiming ? this._tearTiming.peelMs : this.opts.peelDuration;
    this._after(peelMs + 70, () => {
      const meta = this._tearTiming || { fast: false, skipped: false };
      this._finish({ fast: !!meta.fast, skipped: !!meta.skipped });
    });
  }

  /* Skip button, Escape key, or programmatic abort. Always lands on the site. */
  skip() {
    if (this.destroyed || this.phase === "done") return;
    if (!this.mounted) {
      this.mount();
      return;
    }
    if (this.phase === "peeling") {
      this._clearTimers();
      this._finish({ fast: true, skipped: true });
      return;
    }
    if (this.phase === "tearing") {
      this._clearTimers();
      this._markGoal();
      if (this.tracker) this.tracker.stop();
      const prev = this._tearTiming || {};
      this._tearTiming = {
        seamMs: 0,
        peelMs: this.opts.skipPeelDuration,
        fast: true,
        skipped: true,
      };
      if (this.tearRoot) this.tearRoot.style.setProperty("--ftp-peel", `${this.opts.skipPeelDuration}ms`);
      if (prev.skipSeamDuration) this._tearTiming.skipSeamDuration = prev.skipSeamDuration;
      this.phase = "tearing";
      this.tearRoot && this.tearRoot.classList.add("is-tearing");
      this._beginPeel();
      return;
    }
    // idle / running / goal: jump straight to the fast tear
    this._clearTimers();
    if (this.tracker) this.tracker.stop();
    if (this.director) this.director.stop();
    this._beginTear({ fast: true, skipped: true });
  }

  _finish({ fast = false, skipped = false } = {}) {
    if (this.phase === "done" || this.destroyed) return;
    this.phase = "done";
    this.root.dataset.ftpPhase = "done";
    this._clearTimers();
    if (this.tracker) this.tracker.stop();
    if (this.director) this.director.stop();
    this.root.classList.add("is-leaving");
    if (this.liveStatus) this.liveStatus.textContent = "Portfolio ready.";
    this._after(240, () => this._cleanup({ fast, skipped, reduced: false }));
  }

  _finishReduced() {
    if (this.phase === "done" || this.destroyed) return;
    this.phase = "done";
    this.root.dataset.ftpPhase = "reduced";
    this._clearTimers();
    if (this.tracker) this.tracker.stop();
    this.root.classList.add("is-reduced-away");
    if (this.liveStatus) this.liveStatus.textContent = "Portfolio ready.";
    this._after(190, () => this._cleanup({ fast: false, skipped: false, reduced: true }));
  }

  _cleanup({ fast = false, skipped = false, reduced = false } = {}) {
    if (this.destroyed) return;
    this.destroyed = true;
    this.mounted = false;
    const cuts = this.director ? this.director.cutLog : [];
    const mediaStates = this.director ? this.director.mediaStates : { ...this._mediaStates };
    const reason = skipped ? "skip" : reduced ? "reduced-motion" : fast ? "timeout" : "complete";
    const detail = {
      reason,
      skipped: !!skipped,
      fast: !!fast,
      reduced: !!reduced,
      duration: Math.round(performance.now() - this._startedAt),
      crestMissing: this.crestMissing,
      crestUrl: this.crestUrl || null,
      manifestSource: this.manifestSource,
      goalAt: this.manifest.goalAt,
      cameras: Object.keys(this.manifest.cameras),
      cuts,
      mediaStates,
    };
    this.detail = detail;

    this._unlockPage();
    document.removeEventListener("keydown", this._onKey);
    if (this.skipBtn) this.skipBtn.removeEventListener("click", this._onSkipClick);
    if (this.director) {
      try {
        this.director.destroy();
      } catch (err) {
        console.error(err);
      }
      this.director = null;
    }
    if (this.root && this.root.parentNode) this.root.remove();
    window.dispatchEvent(new CustomEvent("portfolio:preloader-complete", { detail }));
    try {
      if (typeof this.opts.onComplete === "function") this.opts.onComplete(detail);
    } catch (err) {
      console.error(err);
    }
    if (this._resolveDone) this._resolveDone(detail);
  }

  /* Imperative teardown (e.g. SPA navigation); never leaves the page locked. */
  destroy() {
    if (this.phase === "done" && this.destroyed) return;
    this._clearTimers();
    if (this.tracker) this.tracker.stop();
    this._unlockPage();
    document.removeEventListener("keydown", this._onKey);
    if (this.skipBtn) this.skipBtn.removeEventListener("click", this._onSkipClick);
    if (this.director) {
      try {
        this.director.destroy();
      } catch {}
      this.director = null;
    }
    if (this.mounted && this.root && this.root.parentNode) this.root.remove();
    this.destroyed = true;
    this.mounted = false;
    this.phase = "done";
  }
}

/* ---------- auto-mount + public globals ---------- */
function mountFootballTearPreloader(config = {}) {
  if (typeof window === "undefined" || typeof document === "undefined") return null;
  const existing = window.__footballTearPreloader;
  if (existing && existing.mounted && !existing.destroyed) return existing;
  if (existing && existing.root && existing.root.isConnected && existing.phase !== "done") return existing;
  const cfg = { ...(window.FOOTBALL_TEAR_PRELOADER_CONFIG || {}), ...config };
  const inst = new FootballTearPreloader(cfg);
  window.__footballTearPreloader = inst;
  inst.mount();
  return inst;
}

function autoMount() {
  if (typeof window === "undefined" || typeof document === "undefined") return null;
  if (window.__footballTearAutoMountDone) return window.__footballTearPreloader || null;
  const cfg = window.FOOTBALL_TEAR_PRELOADER_CONFIG || {};
  if (cfg.disabled || cfg.autoMount === false) return null;
  window.__footballTearAutoMountDone = true;
  const hasMount = document.getElementById("preloader") || document.querySelector(".ftp");
  // If the page has no static mount, only create one when explicitly configured.
  if (!hasMount && !cfg.force && !cfg.manifest && !cfg.manifestUrl && !cfg.root) return null;
  return mountFootballTearPreloader();
}

if (typeof window !== "undefined") {
  window.FootballTearPreloader = FootballTearPreloader;
  window.mountFootballTearPreloader = mountFootballTearPreloader;
}
if (typeof window !== "undefined" && typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", autoMount, { once: true });
  else autoMount();
}

export {
  FootballTearPreloader,
  ProgressTracker,
  mountFootballTearPreloader,
  autoMount,
  DEFAULTS,
  MOUNT_HTML,
  tearMarkup,
  makeSeamPolygon,
};
export default FootballTearPreloader;
