# Abdullah Afridi — portfolio

Live: https://personal-portfolio-sigma-seven-55.vercel.app/

All text, projects and links come from `content.json`; run `npm run build` after editing it.

The design, CSS and animation code are reconstructed from **https://mohasin.tech/** by Mohasin Nawaz.
The notes below describe that original site and how the rebuild works.

---

## What the original site is

| Property | Finding |
| --- | --- |
| Type | Hand-written **single-page static site** — one `index.html`, no framework, no build step |
| Host | **Hostinger** (`Server: hcdn`, `platform: hostinger`, `panel: hpanel`) |
| HTML size | 90 KB (≈48 KB of inline CSS, ≈29 KB of inline JS) |
| Rendering | 100 % client-side; no server endpoints, no API calls |
| Fonts | Google Fonts — **Anton** (display) + **Onest** (body), loaded from `fonts.googleapis.com` |
| External JS | **Lenis 1.3.19** (smooth scroll) via jsDelivr + an import map |
| Graphics | Inline **WebGL2** fragment shader ("SOFFIT" gradient) and a **2D canvas** dot field |
| Analytics | None |
| Extras requested | `/robots.txt`, `/sitemap.xml`, `/favicon.ico`, `/.well-known/security.txt` → all **404** |
| Oddity | The file contains the **previous version of the site commented out** above the live markup (kept in `reference/original.html`) |

No back end, cookies, forms, or third-party trackers exist. Nothing is "hidden" behind an
API — the entire site is this one document plus 14 PNG files.

---

## Page anatomy

1. **Preloader** — broadcast football page-tear intro (see "Football tear preloader" below):
   three camera cuts (behind the spot → run-up/strike close-up → through-the-net goal cam) → goal,
   then an explicit FC Barcelona matchday page is torn open by Ronaldo along a jagged seam. The old
   0→100 % tick still drives the load state under the hood, shown only as a compact badge.
2. **Floating pill nav** — blurred glass, anchor links, hamburger below 1024 px.
3. **Hero** — animated WebGL gradient, portrait PNG, four job titles with a per-letter mask
   reveal, an `{ intro }` box, and the giant name split into two masked lines.
4. **Marquee** — two rotated, crossing bands (solid red + outlined) with spinning star glyphs.
5. **About** — centered statement; `<mark class="hl">` highlights draw their underline on scroll.
6. **Expertise** — red textured stage with giant outlined ghost text; a 9-row accordion of
   stacks whose chips pop in one by one. Totals are de-duplicated live from the same data.
7. **Projects** — masonry (3/2/1 columns), category filters with live counts, pointer-tilt +
   glare on each card, red curtain reveal, custom "View" cursor, and a full project modal
   with prev/next and keyboard support.
8. **Experience** — red stage, interactive dot-field canvas, and a **winding SVG path** whose
   stroke length is recomputed from the DOM node positions as you scroll.
9. **Education** — three ascending "steps" with the current one highlighted and pulsing.
10. **Contact / footer** — neon perspective grid, cursor-following glow orb, click ripples,
    oversized email link, socials, copyright.

---

## File map

```
index.html                  ← generated output (deploy this + assets/ + components/ + 2 small files)
content.json                ← ALL text / media / order — edit this
template.html               ← page skeleton with {{SLOTS}} (design + code, no content)
build.mjs                   ← content.json + template.html → index.html, robots.txt, sitemap.xml
site-overrides.css          ← one intentional bug fix (see "Deviations")
site-extras.js              ← one optional robustness fix (see "Deviations")
components/                 ← football tear preloader (vanilla ES modules + scoped CSS)
preloader/cameras.json      ← preloader manifest: cameras A/B/C, cuts, HUD, timings, FCB tear page
preloader/media/            ← (optional) drop pre-rendered camera clips / image sequences here
robots.txt / sitemap.xml    ← generated from content.meta.canonical
assets/                     ← 14 images (reference assets renamed to slugs) + optional assets/fcb-crest.svg|png
reference/original.html     ← untouched capture of the live document (evidence)
scripts/extract-template.mjs← one-time: capture → template.html
scripts/verify.mjs          ← fidelity/integrity assertions
scripts/serve.mjs           ← tiny local preview server (Range requests + video MIME types)
DATA-GUIDE.md               ← field-by-field guide for supplying new content
```

### Commands

```bash
npm run preview     # http://localhost:4173
npm run build       # regenerate index.html from content.json
npm run verify      # assert CSS/JS fidelity, asset links, counts, metadata
```

Only `index.html`, `assets/`, `components/`, `preloader/`, `site-overrides.css`, `site-extras.js`,
`robots.txt`, and `sitemap.xml` are needed in production.

---

## How the rebuild stays faithful

`scripts/verify.mjs` proves the reconstruction rather than eyeballing it:

```
PASS  CSS block identical               — 48543 vs 48543 chars
PASS  Script count                      — 3 vs 3
PASS  SOFFIT WebGL engine identical     — 8864 chars
PASS  Core script identical (data lines excluded)
PASS  Interaction script identical (data lines excluded)
PASS  All asset references resolve      — 16 unique files
PASS  Section/anchor ids present
PASS  Project cards                    — 12/12
PASS  Timeline items                    — 4/4
PASS  Education stairs                  — 3/3
PASS  Title / Canonical
15/15 checks passed
```

The `<style>` block, the shader source, and both behaviour scripts are compared against
`reference/original.html` after removing only the data arrays that `content.json` supplies.

Visual checks were run in a real browser at 1000 × 700 CSS px against the live site:
hero, about, expertise accordion, masonry + filters, project modal, timeline, education,
contact, and the mobile menu all match.

---

## Deviations from the capture (both removable)

1. **`site-overrides.css`** — On the live site the open mobile menu (`z-index: 65`) paints
   over the header (`z-index: 60`), so the hamburger→X is unclickable and the menu cannot be
   closed except by choosing a link. The override lowers the overlay to `z-index: 55`.
2. **`site-extras.js`** — The original only reveals sections via `IntersectionObserver`. If a
   visitor jumps (keyboard `End`, browser scroll restoration, programmatic scroll), skipped
   sections can stay invisible forever. The extra script marks anything already above the
   viewport as seen. It does nothing during normal scrolling.

`site-overrides.css` also resizes the phone hero so the intro box no longer covers the face.

Delete their `<link>` / `<script>` tags to get a pixel-exact 1:1 copy.

---

## Football tear preloader

The original 2 s numeric counter was replaced by a self-contained vanilla ES-module component
(no framework, no build step, no hotlinked assets):

| File | Role |
| --- | --- |
| `components/football-tear-preloader.js` | Orchestrator: real load-progress tracker (DOM, window load, critical images, fonts), manifest fetch + hot-swap, broadcast HUD (camera chip, scoreboard, lower-third, cut flash), FC Barcelona page render, crest-slot resolver + visible missing-crest warning, skip, reduced motion, hard timeout, scroll/inert lock, `portfolio:preloader-complete` event. Exposes `window.FootballTearPreloader` and `window.mountFootballTearPreloader(config)`. |
| `components/football-camera-director.js` | Manifest-driven multi-camera director: normalises `preloader/cameras.json`, owns the rAF clock, cut switching, video/image-sequence media layers with per-camera fallback, `snapshot()`, `destroy()`, `BUILTIN_MANIFEST`. Node-import-safe. |
| `components/football-camera-views.js` | Procedural Canvas fallbacks for the three cameras: `behind` (wide from behind the spot), `strike` (close-up run-up & strike), `goalnet` (through-the-net goal-line cam with rippling mesh). Cached backdrops. |
| `components/football-penalty-figures.js` | Shared procedural drawing helpers: red/white No. 7 player, keeper, goal & net, ball, sparks, GOAL text. |
| `components/football-tear-preloader.css` | `.ftp`-scoped styles: stage, optional clip layer, cut flash, broadcast HUD, compact 0–100 badge, Skip button, blaugrana FC Barcelona page, crest placeholder/warning, jagged seam, tearer, cue and spring peel. |
| `preloader/cameras.json` | The single media/sequence manifest: HUD text, `timings`, `cameras { A, B, C }`, `cuts`, `tear` (FC Barcelona page + crest candidates). Copied to `public/preloader/` on Vercel. |

**Timeline (defaults in `preloader/cameras.json`):** Camera A `0–950 ms` → Camera B `950–1800 ms`
→ Camera C `1800–2600 ms` with the goal at `2600 ms` (`timings.goalAt`). The HUD camera chip swaps
and a cut flash fires on each cut; the score bug flips from `0–0` to `1–0` at the goal. After a
`600 ms` celebration hold — and once the real page/asset tracker is ready — phase 2 shows the FC
Barcelona matchday page while a jagged seam draws down the middle and the Ronaldo tearer grips it
("RONALDO TEARS THE PAGE"). Phase 3 peels both halves apart with shadows and confetti shreds,
unlocks scroll/inert, removes the loader from the DOM and fires `portfolio:preloader-complete`
(the inline script then reveals the hero and starts Lenis). Completion `detail` includes
`reason`, `duration`, `crestMissing`, `crestUrl`, `manifestSource`, `goalAt`, `cuts` and
`mediaStates`.

### Dropping in realistic clips (no code changes)

Edit `preloader/cameras.json` and put files under `preloader/media/` (tracked, copied to `public/`
by `vercel.json`). Each camera takes either `media: null` (procedural view) or:

```jsonc
// pre-rendered video (first playable <source> wins; muted + playsinline)
{ "kind": "video", "sources": [
    { "src": "preloader/media/cam-a.webm", "type": "video/webm" },
    { "src": "preloader/media/cam-a.mp4",  "type": "video/mp4" }
  ], "poster": "preloader/media/cam-a.jpg" }

// or an image sequence drawn on the canvas at `fps`
{ "kind": "image-sequence", "fps": 24, "frames": [
    "preloader/media/cam-a/f-0001.webp", "preloader/media/cam-a/f-0002.webp"
  ] }
// shorthand for frame folders: { "kind": "image-sequence", "dir": "preloader/media/cam-a",
//   "prefix": "frame-", "ext": ".webp", "start": 1, "pad": 4, "frameCount": 60, "fps": 30 }
```

- Keep each clip roughly the length of its cut (`A` ≈ 0.95 s, `B` ≈ 0.85 s, `C` ≈ 0.8 s, 16:9 or
  9:16 with a centred subject; the layer uses `object-fit: cover`). Adjust `cuts` / `timings.goalAt`
  (and optionally `celebrationHold`) together if you want a longer sequence — the page-level safety
  net at 7 s means `goalAt + celebrationHold` should stay under about 4.2 s.
- Camera blocks also have `label` (shown in the camera chip) and `view` (`behind` | `strike` |
  `goalnet`, the procedural fallback for that cut).
- If a video/sequence fails to load (404, unsupported codec, decode error), that camera logs one
  `console.warn` and falls back to its procedural view — the timeline never freezes. Audio tracks
  in clips are ignored (`muted`), so keep clips silent/sound-off.
- The manifest is fetched at boot with a 2.5 s budget; the loader starts immediately on the
  built-in copy of the same manifest and hot-swaps if the JSON differs. You can also pass
  `manifest: {...}` inline via `window.FOOTBALL_TEAR_PRELOADER_CONFIG` (skips the fetch).
- `assets/fcb-crest.svg` or `.png` lives in the site's existing `assets/` folder; if you deploy
  under a sub-path, change `tear.crest.candidates` in `cameras.json` accordingly.
- `npm run preview` serves `.mp4/.webm` with MIME types and Range requests for local seeking;
  regenerate `index.html` after editing `template.html` / `content.json` (`npm run build`).

### FC Barcelona crest slot

`tear.crest.candidates` defaults to `assets/fcb-crest.svg`, `assets/fcb-crest.png`,
`assets/fcb-crest.webp`. Drop a properly licensed crest at `assets/fcb-crest.svg` (or `.png`) and
it is shown on both torn halves automatically. Until a file exists (or if every candidate fails),
the slot shows a **visible dashed warning card** — "FC BARCELONA CREST MISSING" with the hint and
tried paths — logs one `console.warn`, sets `data-ftp-crest="missing"` on the loader root, and
reports `crestMissing: true` in the completion event detail. It never silently substitutes a
different badge.

### Guardrails

- **Reduced motion** — `prefers-reduced-motion: reduce` skips the sequence, draws one static
  goal-cam frame, fades out in ~0.2 s after the tracker is ready (≤ 0.9 s) and never tears/peels.
- **Skip / Escape** — jumps to the fast tear (120 ms seam + 520 ms peel); pressing it mid-tear
  jumps straight to the peel/finish. While mounted, the background is `inert`, so keyboard focus
  stays on Skip.
- **Hard timeout** — `maxDuration` 5200 ms forces the fast tear (worst case ≈ 5.9 s; if a custom
  manifest pushes `goalAt` later, the effective cap grows to `goalAt + celebrationHold + 1000`).
  A 7 s safety net in `template.html` is instance-aware: if the module is alive it nudges a stalled
  intro with `skip()` and hard-drops the loader 2.8 s later; if the module never loaded it removes
  the mount, clears `inert`/scroll locks and reveals the hero itself.
- **No layout shift** — the scroll lock uses `scrollbar-gutter: stable` (body padding fallback),
  so content width and nav position are identical before, during and after loading.
- **No SSR/hydration issues** — static mount markup in `template.html` plus a deferred module;
  all visual DOM (halves, seam, HUD text, tearer) is built client-side.

Config overrides (set before the module loads): `window.FOOTBALL_TEAR_PRELOADER_CONFIG`
accepts `manifest`, `manifestUrl`, `manifestTimeout`, `maxDuration`, `minDuration`, `goalAt`,
`celebrationHold`, `seamDuration`, `peelDuration`, `skipSeamDuration`, `skipPeelDuration`,
`reducedMotion: true|false|"auto"`, `skipLabel`, `disabled`, `onComplete(detail)`. The preloader
also fires the DOM event `portfolio:preloader-complete` (with `event.detail`) on `window`.

### Art, likeness & trademark caveats

- The built-in camera views and the Ronaldo tearer are **stylised procedural art** — a generic
  red/white No. 7 figure, inspired by the sequence, not a photorealistic likeness of Cristiano
  Ronaldo and with no Manchester United / FC Barcelona crest artwork, sponsor or logo baked in.
  The FC Barcelona page uses only the club name and blaugrana colours; the crest itself is a
  user-supplied slot.
- The revision explicitly names **Cristiano Ronaldo** and **FC Barcelona** and displays an FC
  Barcelona page you intend to tear. On a public/commercial site, a real person's likeness
  (name, image, voice, footage) and club crests/wordmarks are protected rights in most
  jurisdictions (e.g. right of publicity, trademark and copyright, plus competition rules on
  implied endorsement). Using real match footage, photos, the official crest or a recognisable
  Ronaldo likeness requires permission/licence from the rights holders (player/image agency and
  the club) or another lawful basis in your jurisdiction. Do not hotlink broadcast or club assets.
- Assets you add under `preloader/media/` and `assets/fcb-crest.*` are served from your own
  domain; you are responsible for owning or licensing them and for any takedown/attribution terms.
  If you are unsure, keep the procedural figures, use a clearly fictional crest placeholder, or
  swap the copy in `cameras.json` (`hud`, `tear`) for neutral text.
- The old `.preloader` / `.counter` CSS stays in the untouched inline `<style>` block (so the
  fidelity check against `reference/original.html` remains byte-identical) but is unused.

---

## Deploying

The output is plain static files.

- **Hostinger / cPanel** — upload the runtime files to `public_html`, keeping `assets/`,
  `components/` and `preloader/` (the manifest and optional clips are loaded from `preloader/`).
- **Vercel** — import the repo and deploy; `vercel.json` runs the build and publishes only the
  runtime files (copied to `public/`). No dashboard settings needed.
- **Cloudflare Pages / Netlify** — publish directory `.`, build command empty
  (or `npm run build`), output `index.html`.
- **Local** — `npm run preview`.

After changing the domain, update `content.meta.canonical`, rebuild, and the generated
`robots.txt` + `sitemap.xml` follow automatically.

---

## Using it for your own data

`content.json` is the single source of truth: brand, nav, roles, intro, marquee words, about
paragraphs, 9 expertise stacks, projects (title, description, tag, stack, image, aspect
ratio, filter categories), timeline, education, contact, socials, and SEO metadata.

Fill in the fields described in **DATA-GUIDE.md**, run `npm run build`, and the whole page —
including filter counts, the technology total, and modal navigation — adapts automatically.

---

## Note on ownership

The layout, copy, and images are the work of the original author. This reconstruction is a
technical reference; only publish the design or media with the owner's permission. Replace
every image and every string in `content.json` with your own before going live.
