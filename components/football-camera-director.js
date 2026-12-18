/* ------------------------------------------------------------------
   football-camera-director.js
   Manifest-driven multi-camera timeline for the preloader phase 1.

   - Reads one manifest (preloader/cameras.json or an inline object):
       hud, timings { goalAt, celebrationHold }, cameras { A, B, C },
       cuts [{ camera, start, end }], tear { ... }
   - Each camera can supply pre-rendered media:
       { kind: "video", sources: [{ src, type }], poster? }
       { kind: "image-sequence", frames: [urls], fps }  (or dir/prefix/ext/frameCount/start/pad)
     or media: null for the built-in procedural camera view ("behind",
     "strike", "goalnet" — see football-camera-views.js).
   - Cuts are driven by one rAF clock. Video clips play in a DOM layer over
     the canvas; image sequences draw straight onto the canvas. Missing or
     broken media silently falls back to the procedural view of that camera
     (with one console warning), so the timeline never freezes.
   - Normalisation is pure (no DOM), so the manifest can be validated in Node.
   ------------------------------------------------------------------ */

import { clamp } from "./football-penalty-figures.js";
import { VIEW_IDS, fallbackView, buildViewBackdrop, drawView } from "./football-camera-views.js";

/* Mirrors preloader/cameras.json — used before the JSON arrives and when it is missing. */
export const BUILTIN_MANIFEST_RAW = {
  version: 1,
  title: "RONALDO · PENALTY",
  hud: {
    competition: "PENALTY · MATCHDAY LIVE",
    player: "CRISTIANO RONALDO",
    number: 7,
    home: "MUN",
    away: "FCB",
    minute: "90+3'",
    scoreBefore: [0, 0],
    scoreAfter: [1, 0],
  },
  timings: { goalAt: 2600, celebrationHold: 600 },
  cameras: {
    A: { label: "CAM 1 · BEHIND THE SPOT", view: "behind", media: null },
    B: { label: "CAM 2 · RUN-UP & STRIKE", view: "strike", media: null },
    C: { label: "CAM 3 · GOAL LINE", view: "goalnet", media: null },
  },
  cuts: [
    { camera: "A", start: 0, end: 950 },
    { camera: "B", start: 950, end: 1800 },
    { camera: "C", start: 1800, end: 2600 },
  ],
  tear: {
    kicker: "FC BARCELONA · MATCHDAY PAGE",
    brand: "FC BARCELONA",
    sub: "BLAUGRANA · PAGE 01",
    nav: ["SQUAD", "FIXTURES", "TICKETS", "STORE"],
    footer: "Torn open by Ronaldo",
    crest: {
      candidates: ["assets/fcb-crest.svg", "assets/fcb-crest.png", "assets/fcb-crest.webp"],
      alt: "FC Barcelona crest",
      missingTitle: "FC BARCELONA CREST MISSING",
      missingHint: "Add assets/fcb-crest.svg (or .png) to show the real crest here.",
    },
    pullCue: "RONALDO TEARS THE PAGE",
  },
};

const DEFAULT_CUTS = [
  { camera: "A", start: 0, end: 950 },
  { camera: "B", start: 950, end: 1800 },
  { camera: "C", start: 1800, end: 2600 },
];

function mimeFor(src) {
  const clean = String(src).split("?")[0].split("#")[0].toLowerCase();
  if (clean.endsWith(".webm")) return "video/webm";
  if (clean.endsWith(".mp4") || clean.endsWith(".m4v")) return "video/mp4";
  if (clean.endsWith(".ogv") || clean.endsWith(".ogg")) return "video/ogg";
  if (clean.endsWith(".mov")) return "video/quicktime";
  return "";
}

/* ---------- manifest normalisation (pure) ---------- */
export function normalizeMedia(raw) {
  if (!raw || typeof raw !== "object") return null;
  const kind = String(raw.kind || "").toLowerCase();
  if (kind === "none" || kind === "procedural" || kind === "canvas") return null;

  if (kind === "video") {
    let sources = [];
    if (Array.isArray(raw.sources)) {
      sources = raw.sources
        .filter((s) => s && s.src)
        .map((s) => ({ src: String(s.src), type: String(s.type || mimeFor(s.src) || "") }));
    } else if (raw.src) {
      sources = [{ src: String(raw.src), type: String(raw.type || mimeFor(raw.src) || "") }];
    }
    if (!sources.length) return null;
    return { kind: "video", sources, poster: raw.poster ? String(raw.poster) : null };
  }

  if (kind === "image-sequence" || kind === "images" || kind === "sequence") {
    let frames = [];
    if (Array.isArray(raw.frames)) {
      frames = raw.frames.filter((f) => typeof f === "string" && f.length);
    } else if (raw.frameCount > 0) {
      const count = Math.min(2000, Math.floor(+raw.frameCount));
      const start = Number.isFinite(+raw.start) ? Math.floor(+raw.start) : 1;
      const pad = Number.isFinite(+raw.pad) ? Math.max(0, Math.floor(+raw.pad)) : 0;
      if (raw.pattern) {
        for (let i = 0; i < count; i++) {
          const num = pad > 0 ? String(start + i).padStart(pad, "0") : String(start + i);
          frames.push(String(raw.pattern).replace(/\{i(?::(\d+))?\}/g, (_, p) => (p ? String(start + i).padStart(+p, "0") : num)));
        }
      } else if (raw.dir) {
        const dir = String(raw.dir).replace(/\/+$/, "");
        const prefix = String(raw.prefix ?? "frame-");
        const extRaw = String(raw.ext || ".webp");
        const ext = extRaw.startsWith(".") ? extRaw : `.${extRaw}`;
        for (let i = 0; i < count; i++) {
          const num = pad > 0 ? String(start + i).padStart(pad, "0") : String(start + i);
          frames.push(`${dir}/${prefix}${num}${ext}`);
        }
      }
    }
    if (!frames.length) return null;
    return { kind: "image-sequence", frames, fps: Math.max(1, Number(raw.fps) || 24) };
  }
  return null;
}

export function normalizeManifest(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const rawHud = src.hud && typeof src.hud === "object" ? src.hud : {};
  const rawTear = src.tear && typeof src.tear === "object" ? src.tear : {};
  const rawTimings = src.timings && typeof src.timings === "object" ? src.timings : {};

  // cameras
  const rawCams = src.cameras && typeof src.cameras === "object" ? src.cameras : {};
  const cameras = {};
  let camIdx = 0;
  for (const rawId of Object.keys(rawCams)) {
    const c = rawCams[rawId] && typeof rawCams[rawId] === "object" ? rawCams[rawId] : {};
    const id = String(rawId).toUpperCase();
    cameras[id] = {
      id,
      label: String(c.label || `CAM ${camIdx + 1}`).toUpperCase(),
      view: VIEW_IDS.includes(c.view) ? c.view : fallbackView(id, camIdx),
      media: normalizeMedia(c.media),
    };
    camIdx++;
  }
  for (const id of ["A", "B", "C"]) {
    if (!cameras[id]) {
      cameras[id] = {
        id,
        label: `CAM ${Object.keys(cameras).length + 1} · ${fallbackView(id).toUpperCase()}`,
        view: fallbackView(id),
        media: null,
      };
    }
  }

  // timings
  let goalAt = Number(rawTimings.goalAt ?? src.goalAt);
  if (!Number.isFinite(goalAt) || goalAt <= 0) {
    const ends = (Array.isArray(src.cuts) ? src.cuts : []).map((c) => Number(c && c.end)).filter((n) => Number.isFinite(n) && n > 0);
    goalAt = ends.length ? Math.max(...ends) : 2600;
  }
  goalAt = clamp(Math.round(goalAt), 300, 60000);
  const holdRaw = Number(rawTimings.celebrationHold ?? src.celebrationHold);
  const celebrationHold = Number.isFinite(holdRaw) ? clamp(Math.round(holdRaw), 0, 10000) : 600;

  // cuts
  const rawCuts = (Array.isArray(src.cuts) ? src.cuts : []).filter((c) => c && c.camera != null);
  const parsed = (rawCuts.length ? rawCuts : DEFAULT_CUTS)
    .map((c, i) => ({
      camera: String(c.camera).toUpperCase(),
      start: Number.isFinite(+c.start) ? Math.max(0, +c.start) : null,
      end: Number.isFinite(+c.end) ? Math.max(0, +c.end) : null,
      i,
    }))
    .sort((a, b) => (a.start ?? 0) - (b.start ?? 0) || a.i - b.i);

  for (const c of parsed) {
    if (!cameras[c.camera]) {
      cameras[c.camera] = {
        id: c.camera,
        label: `CAM ${Object.keys(cameras).length + 1} · ${fallbackView(c.camera, Object.keys(cameras).length).toUpperCase()}`,
        view: fallbackView(c.camera, Object.keys(cameras).length),
        media: null,
      };
    }
  }

  const cuts = [];
  let cursor = 0;
  for (let k = 0; k < parsed.length; k++) {
    const c = parsed[k];
    if (goalAt - cursor < 20) break;
    let start = c.start == null ? cursor : clamp(c.start, cursor, goalAt);
    if (goalAt - start < 20) break;
    let end = c.end == null ? (parsed[k + 1] && parsed[k + 1].start != null ? parsed[k + 1].start : goalAt) : c.end;
    end = Math.min(goalAt, Math.max(start + 20, end));
    if (k === parsed.length - 1) end = goalAt;
    cuts.push({ camera: c.camera, start: Math.round(start), end: Math.round(end) });
    cursor = Math.round(end);
  }
  if (!cuts.length) cuts.push({ camera: Object.keys(cameras)[0], start: 0, end: goalAt });
  if (cuts[cuts.length - 1].end < goalAt) cuts[cuts.length - 1].end = goalAt;

  // HUD
  const num = (v, fallback) => (Number.isFinite(Number(v)) ? Number(v) : fallback);
  const score = (v, fallback) =>
    Array.isArray(v) && v.length >= 2 ? [num(v[0], fallback[0]), num(v[1], fallback[1])] : fallback.slice();
  const hud = {
    competition: String(rawHud.competition || "PENALTY · MATCHDAY LIVE"),
    player: String(rawHud.player || "CRISTIANO RONALDO"),
    number: rawHud.number ?? 7,
    home: String(rawHud.home || "MUN"),
    away: String(rawHud.away || "FCB"),
    minute: String(rawHud.minute || "90+3'"),
    scoreBefore: score(rawHud.scoreBefore, [0, 0]),
    scoreAfter: score(rawHud.scoreAfter, [1, 0]),
  };

  // Tear sheet config (explicit FC Barcelona page; crest is a user-supplied asset slot)
  const rawCrest = rawTear.crest;
  let candidates = [];
  let crestAlt = "FC Barcelona crest";
  let missingTitle = "FC BARCELONA CREST MISSING";
  let missingHint = "Add assets/fcb-crest.svg (or .png) to show the real crest here.";
  if (typeof rawCrest === "string") candidates = [rawCrest];
  else if (Array.isArray(rawCrest)) candidates = rawCrest;
  else if (rawCrest && typeof rawCrest === "object") {
    if (Array.isArray(rawCrest.candidates)) candidates = rawCrest.candidates;
    else if (Array.isArray(rawCrest.src)) candidates = rawCrest.src;
    else if (rawCrest.src) candidates = [rawCrest.src];
    if (rawCrest.alt) crestAlt = String(rawCrest.alt);
    if (rawCrest.missingTitle) missingTitle = String(rawCrest.missingTitle);
    if (rawCrest.missingHint) missingHint = String(rawCrest.missingHint);
  }
  candidates = candidates.filter((x) => typeof x === "string" && x.length);
  if (!candidates.length) candidates = ["assets/fcb-crest.svg", "assets/fcb-crest.png", "assets/fcb-crest.webp"];

  const tear = {
    kicker: String(rawTear.kicker || "FC BARCELONA · MATCHDAY PAGE"),
    brand: String(rawTear.brand || "FC BARCELONA"),
    sub: String(rawTear.sub || "BLAUGRANA · PAGE 01"),
    nav: Array.isArray(rawTear.nav) && rawTear.nav.length ? rawTear.nav.map(String) : ["SQUAD", "FIXTURES", "TICKETS", "STORE"],
    footer: String(rawTear.footer || "Torn open by Ronaldo"),
    pullCue: String(rawTear.pullCue || "RONALDO TEARS THE PAGE"),
    crest: { candidates, alt: crestAlt, missingTitle, missingHint },
  };

  return { version: 1, title: String(src.title || "RONALDO · PENALTY"), hud, goalAt, celebrationHold, cameras, cuts, tear };
}

export const BUILTIN_MANIFEST = normalizeManifest(BUILTIN_MANIFEST_RAW);

export async function fetchCameraManifest(url, timeoutMs = 900) {
  if (typeof fetch !== "function") return null;
  const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = setTimeout(() => {
    try {
      if (ctrl) ctrl.abort();
    } catch {}
  }, timeoutMs);
  try {
    const res = await fetch(url, { cache: "no-cache", signal: ctrl ? ctrl.signal : undefined });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    return normalizeManifest(json);
  } catch (err) {
    console.warn(
      `[FootballTearPreloader] cameras manifest "${url}" unavailable (${err && err.message ? err.message : err}); using the built-in procedural camera timeline.`,
    );
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/* ---------- director ---------- */
export class CameraDirector {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: false, desynchronized: true });
    if (!this.ctx) throw new Error("Canvas 2D context unavailable");

    this.mediaLayer = options.mediaLayer || null;
    this.reduced = !!options.reduced;
    this.goalAtOverride = Number.isFinite(options.goalAt) ? options.goalAt : null; // seconds
    this.onGoal = options.onGoal || (() => {});
    this.onCut = options.onCut || (() => {});
    this.onMediaState = options.onMediaState || (() => {});

    this._manifest = BUILTIN_MANIFEST;
    this.running = false;
    this.raf = 0;
    this.t = 0;
    this.last = 0;
    this._clockBase = 0;
    this._pausedAt = 0;
    this.goalFired = false;
    this.cutIndex = -1;
    this._cutLog = [];
    this._mediaStates = {};
    this._activeCameraId = null;
    this.videos = new Map();
    this.sequences = new Map();
    this._warned = new Set();
    this._backdrops = new Map();
    this.w = 0;
    this.h = 0;
    this.dpr = 1;

    this._ro = null;
    this._frame = this._frame.bind(this);
    this._resize = this._resize.bind(this);
    this._onVis = this._onVis.bind(this);

    this.setManifest(options.manifest || BUILTIN_MANIFEST_RAW, { initial: true });
  }

  get manifest() {
    return this._manifest;
  }
  get goalAt() {
    return this.goalAtOverride != null ? this.goalAtOverride : this._manifest.goalAt / 1000;
  }
  get cutLog() {
    return this._cutLog.slice();
  }
  get mediaStates() {
    return { ...this._mediaStates };
  }
  get activeCameraId() {
    return this._activeCameraId;
  }

  /* Swap the manifest live (e.g. after cameras.json finishes loading). */
  setManifest(raw, { initial = false } = {}) {
    const next = normalizeManifest(raw);
    if (!initial && JSON.stringify(next) === JSON.stringify(this._manifest)) return false;
    const prevIndex = this.cutIndex;
    const prevCamera = this._activeCameraId;
    this._teardownMedia();
    this._manifest = next;
    this._buildMedia();
    this.cutIndex = -1;
    this._activeCameraId = null;
    if (!initial && !this.reduced) {
      const cuts = next.cuts;
      const ms = this.t * 1000;
      let idx = 0;
      for (let i = 0; i < cuts.length; i++) if (ms >= cuts[i].start) idx = i;
      const cam = next.cameras[cuts[idx].camera];
      if (idx === prevIndex && cam.id === prevCamera) {
        // Same cut already on screen (hot-swap in the first ~cut): refresh it in place
        // instead of logging a duplicate cut at 0 ms.
        this.cutIndex = idx;
        this._activeCameraId = cam.id;
        const last = this._cutLog[this._cutLog.length - 1];
        if (last) {
          last.label = cam.label;
          last.view = cam.view;
          last.media = cam.media ? cam.media.kind : "procedural";
        }
        try {
          this.onCut({ index: idx, cut: cuts[idx], camera: cam, total: cuts.length });
        } catch (err) {
          console.error(err);
        }
        this._activateMedia(cam);
      }
      if (this.running && this.w > 0 && this.h > 0) {
        this._syncCut();
        this.draw();
      }
    }
    return true;
  }

  /* ---------- media layers (video + image sequences) ---------- */
  _buildMedia() {
    if (this.reduced || typeof document === "undefined") return;
    for (const cam of Object.values(this._manifest.cameras)) {
      const media = cam.media;
      if (!media) continue;

      if (media.kind === "video" && this.mediaLayer) {
        const v = document.createElement("video");
        v.className = "ftp-clip";
        v.muted = true;
        v.defaultMuted = true;
        v.playsInline = true;
        v.setAttribute("playsinline", "");
        v.setAttribute("muted", "");
        v.preload = "auto";
        v.dataset.ftpClip = cam.id;
        if (media.poster) v.poster = media.poster;

        const entry = { el: v, cam, failed: false, dead: false };
        let srcErrors = 0;
        for (const s of media.sources) {
          const source = document.createElement("source");
          source.src = s.src;
          if (s.type) source.type = s.type;
          source.addEventListener("error", () => {
            if (entry.dead) return;
            srcErrors++;
            if (srcErrors >= media.sources.length) this._mediaFailed(cam.id, cam, "all video sources failed");
          });
          v.appendChild(source);
        }
        v.addEventListener("playing", () => {
          if (entry.dead || this._activeCameraId !== cam.id || entry.failed) return;
          if (!v.classList.contains("is-live")) {
            v.classList.add("is-live");
            this._emitMedia(cam.id, "live");
          }
        });
        v.addEventListener("error", () => {
          if (entry.dead) return;
          this._mediaFailed(cam.id, cam, "video error");
        });
        this.mediaLayer.appendChild(v);
        this.videos.set(cam.id, entry);
      } else if (media.kind === "image-sequence") {
        const seq = { frames: media.frames, fps: media.fps, images: [], loaded: 0, failed: 0, cam, reported: null, dead: false };
        for (const url of media.frames) {
          const img = new Image();
          img.decoding = "async";
          img.addEventListener("load", () => {
            if (seq.dead) return;
            seq.loaded++;
          });
          img.addEventListener("error", () => {
            if (seq.dead) return;
            seq.failed++;
            if (seq.failed >= seq.frames.length) this._mediaFailed(cam.id, cam, "all sequence frames failed");
          });
          img.src = url;
          seq.images.push(img);
        }
        this.sequences.set(cam.id, seq);
      }
    }
  }

  _teardownMedia() {
    for (const entry of this.videos.values()) {
      entry.dead = true;
      try {
        entry.el.pause();
        entry.el.removeAttribute("src");
        entry.el.querySelectorAll("source").forEach((s) => s.remove());
        entry.el.remove();
      } catch {}
    }
    this.videos.clear();
    for (const seq of this.sequences.values()) {
      seq.dead = true;
      for (const img of seq.images) {
        try {
          img.onload = null;
          img.onerror = null;
          img.src = "";
        } catch {}
      }
    }
    this.sequences.clear();
  }

  _mediaFailed(cameraId, cam, reason) {
    const entry = this.videos.get(cameraId);
    if (entry) {
      if (entry.dead || entry.failed) return;
      entry.failed = true;
      entry.el.classList.remove("is-live");
      try {
        entry.el.pause();
      } catch {}
    } else {
      const seq = this.sequences.get(cameraId);
      if (seq && seq.dead) return;
      if (seq && seq.failed < seq.frames.length) return;
      if (seq) seq.failedFlag = true;
    }
    if (!this._warned.has(cameraId)) {
      this._warned.add(cameraId);
      const tried = cam && cam.media
        ? cam.media.kind === "video"
          ? cam.media.sources.map((s) => s.src).join(", ")
          : `${cam.media.frames.length} sequence frames`
        : "media";
      console.warn(
        `[FootballTearPreloader] Camera ${cameraId} clip failed (${reason || "load error"}): ${tried}. Falling back to the procedural "${cam ? cam.view : "behind"}" view.`,
      );
    }
    if (this._activeCameraId === cameraId) this._emitMedia(cameraId, "failed");
  }

  _emitMedia(cameraId, state) {
    this._mediaStates[cameraId] = state;
    try {
      this.onMediaState({ cameraId, state });
    } catch (err) {
      console.error(err);
    }
  }

  /* ---------- cuts + media playback ---------- */
  _activateCut(index, { playMedia = true } = {}) {
    if (index === this.cutIndex) return;
    const cuts = this._manifest.cuts;
    if (index < 0 || index >= cuts.length) return;
    const prevIdx = this.cutIndex;
    if (prevIdx >= 0 && prevIdx !== index) this._pauseVideo(cuts[prevIdx].camera);

    this.cutIndex = index;
    const cut = cuts[index];
    const cam = this._manifest.cameras[cut.camera];
    this._activeCameraId = cam.id;
    this._cutLog.push({
      camera: cam.id,
      at: Math.round(this.t * 1000),
      label: cam.label,
      view: cam.view,
      media: cam.media ? cam.media.kind : "procedural",
    });
    try {
      this.onCut({ index, cut, camera: cam, total: cuts.length });
    } catch (err) {
      console.error(err);
    }
    if (playMedia) this._activateMedia(cam);
  }

  _activateMedia(cam) {
    if (cam.media && cam.media.kind === "video") {
      const entry = this.videos.get(cam.id);
      if (entry && !entry.failed) {
        const v = entry.el;
        try {
          if (v.readyState >= 2) v.currentTime = 0;
        } catch {}
        const p = v.play();
        if (p && typeof p.catch === "function") p.catch(() => {});
        if (v.readyState >= 3 && !v.paused) {
          if (!v.classList.contains("is-live")) {
            v.classList.add("is-live");
            this._emitMedia(cam.id, "live");
          }
        } else {
          this._emitMedia(cam.id, "fallback");
        }
      } else {
        this._emitMedia(cam.id, "fallback");
      }
    } else if (cam.media && cam.media.kind === "image-sequence") {
      const seq = this.sequences.get(cam.id);
      if (!seq) this._emitMedia(cam.id, "fallback");
      else if (seq.failedFlag) this._emitMedia(cam.id, "failed");
      else if (seq.loaded > 0) {
        seq.reported = "live";
        this._emitMedia(cam.id, "live");
      } else this._emitMedia(cam.id, "fallback");
    } else {
      this._emitMedia(cam.id, "procedural");
    }
  }

  _syncCut() {
    const cuts = this._manifest.cuts;
    if (this.reduced) {
      const idx = cuts.length - 1;
      if (this.cutIndex !== idx) {
        this.cutIndex = idx;
        const cam = this._manifest.cameras[cuts[idx].camera];
        this._activeCameraId = cam.id;
      }
      return;
    }
    const ms = this.t * 1000;
    let idx = 0;
    for (let i = 0; i < cuts.length; i++) if (ms >= cuts[i].start) idx = i;
    this._activateCut(idx, { playMedia: true });
  }

  _pauseVideo(cameraId) {
    const entry = this.videos.get(cameraId);
    if (!entry) return;
    entry.el.classList.remove("is-live");
    try {
      entry.el.pause();
    } catch {}
  }

  _pauseActiveVideo() {
    if (!this._activeCameraId) return;
    const entry = this.videos.get(this._activeCameraId);
    if (entry) {
      try {
        entry.el.pause();
      } catch {}
    }
  }

  _resumeActiveVideo() {
    if (!this._activeCameraId) return;
    const entry = this.videos.get(this._activeCameraId);
    if (entry && !entry.failed) {
      const p = entry.el.play();
      if (p && typeof p.catch === "function") p.catch(() => {});
    }
  }

  /* ---------- lifecycle ---------- */
  start() {
    if (this.running) return;
    this.running = true;
    this._measure();
    if (typeof ResizeObserver !== "undefined") {
      this._ro = new ResizeObserver(() => this._resize());
      this._ro.observe(this.canvas);
    }
    window.addEventListener("resize", this._resize);
    document.addEventListener("visibilitychange", this._onVis);

    this._syncCut();
    this.draw();
    if (this.reduced) return;

    this.last = performance.now();
    this._clockBase = this.last;
    this._pausedAt = 0;
    this.raf = requestAnimationFrame(this._frame);
  }

  stop() {
    if (!this.running) return;
    this.running = false;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (this._ro) {
      this._ro.disconnect();
      this._ro = null;
    }
    window.removeEventListener("resize", this._resize);
    document.removeEventListener("visibilitychange", this._onVis);
    this._pauseActiveVideo();
  }

  destroy() {
    this.running = false;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (this._ro) {
      this._ro.disconnect();
      this._ro = null;
    }
    if (typeof window !== "undefined") window.removeEventListener("resize", this._resize);
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", this._onVis);
    this._pauseActiveVideo();
    this._teardownMedia();
    this._backdrops.clear();
    this.onGoal = () => {};
    this.onCut = () => {};
    this.onMediaState = () => {};
  }

  _onVis() {
    if (document.hidden) {
      if (this.raf) cancelAnimationFrame(this.raf);
      this.raf = 0;
      if (!this._pausedAt) this._pausedAt = performance.now();
      this._pauseActiveVideo();
    } else if (this.running && !this.reduced && !this.raf) {
      // Resume where the timeline paused instead of counting hidden-tab time.
      if (this._pausedAt) {
        this._clockBase += performance.now() - this._pausedAt;
        this._pausedAt = 0;
      }
      this._resumeActiveVideo();
      this.last = performance.now();
      this.raf = requestAnimationFrame(this._frame);
    }
  }

  _frame(now) {
    if (!this.running) return;
    this.raf = 0;
    // Wall-clock timeline: cut/goal timing stays on schedule even if early frames
    // are slow (heavy page boot), and never drifts past the loader's safety caps.
    this.t = Math.max(this.t, (now - this._clockBase) / 1000);
    this.last = now;

    this._syncCut();
    if (!this.goalFired && this.t >= this.goalAt) {
      this.goalFired = true;
      try {
        this.onGoal({ at: this.t });
      } catch (err) {
        console.error(err);
      }
    }
    if (!this.running) return;
    this.draw();
    this.raf = requestAnimationFrame(this._frame);
  }

  /* ---------- sizing + drawing ---------- */
  _measure() {
    const w = Math.max(1, this.canvas.clientWidth || window.innerWidth);
    const h = Math.max(1, this.canvas.clientHeight || window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const changed = w !== this.w || h !== this.h || dpr !== this.dpr;
    if (changed) {
      this.w = w;
      this.h = h;
      this.dpr = dpr;
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
      this._backdrops.clear();
    }
    return changed;
  }

  _resize() {
    if (!this.running) return;
    if (this._measure()) this.draw();
  }

  _backdropFor(view) {
    let bd = this._backdrops.get(view);
    if (!bd) {
      bd = buildViewBackdrop(view, this.w, this.h, this.dpr);
      this._backdrops.set(view, bd);
    }
    return bd;
  }

  _drawProcedural(view, state) {
    const id = VIEW_IDS.includes(view) ? view : "behind";
    drawView(this.ctx, id, this.w, this.h, this._backdropFor(id), state);
  }

  _drawSequence(ctx, cam, local) {
    const seq = this.sequences.get(cam.id);
    if (!seq || !seq.frames.length) return false;
    const target = Math.max(0, Math.min(seq.frames.length - 1, Math.floor(local * seq.fps)));
    let img = null;
    for (let i = target; i >= 0; i--) {
      const im = seq.images[i];
      if (im && im.complete && im.naturalWidth > 0) {
        img = im;
        break;
      }
    }
    if (!img) return false;
    const iw = img.naturalWidth;
    const ih = img.naturalHeight;
    const scale = Math.max(this.w / iw, this.h / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    ctx.drawImage(img, (this.w - dw) / 2, (this.h - dh) / 2, dw, dh);
    if (seq.reported !== "live") {
      seq.reported = "live";
      this._emitMedia(cam.id, "live");
    }
    return true;
  }

  draw() {
    const ctx = this.ctx;
    const w = this.w;
    const h = this.h;
    if (!ctx || !w || !h) return;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";

    const m = this._manifest;
    const cuts = m.cuts;

    if (this.reduced) {
      const last = cuts[cuts.length - 1];
      const cam = m.cameras[last.camera];
      const cutDur = Math.max(0.001, (last.end - last.start) / 1000);
      const goalT = this.goalAt;
      this._drawnMedia = "procedural";
      this._drawProcedural("goalnet", {
        t: goalT + 0.36,
        cut: last,
        camera: cam,
        local: cutDur,
        cutDur,
        p: 1,
        goalDt: 0.36,
        goalAt: goalT,
        reduced: true,
      });
      return;
    }

    const idx = Math.max(0, Math.min(this.cutIndex, cuts.length - 1));
    const cut = cuts[idx];
    const cam = m.cameras[cut.camera];
    const cutDur = Math.max(0.001, (cut.end - cut.start) / 1000);
    const local = Math.max(0, this.t - cut.start / 1000);
    const p = clamp(local / cutDur);
    const state = {
      t: this.t,
      cut,
      camera: cam,
      local,
      cutDur,
      p,
      goalDt: this.t - this.goalAt,
      goalAt: this.goalAt,
      reduced: false,
    };

    if (cam.media && cam.media.kind === "image-sequence" && this._drawSequence(ctx, cam, local)) {
      this._drawnMedia = "image-sequence";
      return;
    }
    this._drawnMedia = "procedural";
    this._drawProcedural(cam.view, state);
  }

  snapshot() {
    const cuts = this._manifest.cuts;
    const idx = Math.max(0, Math.min(this.cutIndex < 0 ? 0 : this.cutIndex, cuts.length - 1));
    const cut = cuts[idx];
    const cam = this._manifest.cameras[cut.camera];
    return {
      t: +this.t.toFixed(3),
      goalAt: this.goalAt,
      goalFired: this.goalFired,
      cutIndex: this.cutIndex,
      camera: cam.id,
      view: cam.view,
      label: cam.label,
      media: cam.media ? cam.media.kind : "procedural",
      mediaStates: this.mediaStates,
      drawn: this._drawnMedia || "none",
      cuts: this._cutLog.slice(),
    };
  }
}
