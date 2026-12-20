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

1. **Preloader** — the name written in blue cursive on off-white paper, with a football, chess pieces,
   the Manchester United crest and Bab-e-Khyber (see "Ink preloader" below).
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
components/                 ← ink preloader (vanilla ES module + scoped CSS)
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

Only `index.html`, `assets/`, `components/`, `site-overrides.css`, `site-extras.js`,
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

## Ink preloader

| File | Role |
| --- | --- |
| `template.html` (`#preloader`) | All the artwork, as inline SVG |
| `components/ink-preloader.css` | Colours and the drawing animation. Change `--ink` and `--paper` at the top to recolour it (`--paper` is repeated in the `html.ink-loading` rule). |
| `components/ink-preloader.js` | Football flight, waiting for the page to load, skip, exit. Timings are the constants at the top. |
| `assets/manchester-united-crest.svg` | Club crest |

The drawing takes about 4 s: "Abdullah", then "Afridi", while the gate goes up course by course and
the chess pieces are placed. The football then rolls in and is chipped up to dot the last "i".
A retro computer under the arch types a few lines of code, and sixteen doodles (`data-doodle` in
`template.html`) draw themselves around the edges: down both sides on wide screens, above and below
the name on tall ones.
The sheet lifts once the page has loaded, or after 5.6 s regardless. "Skip intro" or Escape leaves
straight away, and reduced-motion visitors see the finished drawing for under a second. It fires
`portfolio:preloader-complete` on `window`, which reveals the hero.

- The name is traced pen strokes, not text, so changing `brand.name` in `content.json` does not
  change it. The letterforms follow the Sacramento font (SIL Open Font License).
- The crest is a trademark of Manchester United, used here to show support for the club. It does not
  imply any endorsement; get permission before using it commercially.

---

## Deploying

The output is plain static files.

- **Hostinger / cPanel** — upload the runtime files to `public_html`, keeping `assets/` and
  `components/`.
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
