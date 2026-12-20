# DATA-GUIDE.md — supplying your own content

Everything the page shows comes from **`content.json`**. You never edit HTML, CSS, or JS.
After changing the JSON run:

```bash
npm run build     # regenerates index.html, robots.txt, sitemap.xml
npm run verify    # sanity check
npm run preview   # look at it
```

Rules that apply everywhere:

- Plain text is HTML-escaped automatically — you can use apostrophes, `&`, quotes safely.
- Only these fields accept inline HTML: `about.paragraphs[]`, `education.items[].detail`,
  `contact.copyright`. Use `<mark class="hl">…</mark>` for an underline highlight and
  `<mark class="hl solid">…</mark>` for a solid red highlight (about paragraphs only).
- All counts (`12 shown`, per-filter numbers, the technology total, `9 stacks`) are computed
  from your arrays. Do not hard-code them.
- Keep the section order: hero → about → expertise → projects → experience → education → contact.

---

## 1. `meta` — SEO

| Field | Type | Notes |
| --- | --- | --- |
| `lang` | string | e.g. `"en"` |
| `title` | string | browser tab + search title |
| `description` | string | ~150–160 characters |
| `themeColor` | string | mobile status-bar colour, e.g. `"#08080a"` |
| `canonical` | string | absolute URL with trailing slash; also drives `robots.txt` + `sitemap.xml` |

## 2. `brand`

| Field | Notes |
| --- | --- |
| `name` | Full name — nav pill, footer signature (the preloader name is drawn artwork, see README) |
| `firstName`, `lastName` | Feed the two giant masked hero lines (`hero.nameLines` overrides these) |

## 3. `nav`

Array of `{ "label": "About", "href": "#about" }`. Hrefs must point at the existing section
IDs (`#about`, `#expertise`, `#projects`, `#experience`, `#contact`).

## 4. `hero`

| Field | Notes |
| --- | --- |
| `roles` | 3–4 short job titles; each becomes a red highlighted line, staggered on load |
| `intro` | 1–3 sentences inside the `{ … }` box |
| `showArrow` | `true`/`false` — sketch arrow next to the intro (desktop ≥1024 px only) |
| `arrow` | `"assets/arrow.png"` (optional `{src,width,height}` object) |
| `portrait` | `{ src, alt, width, height }` — transparent cut-out PNG, ~1086 × 1448, bottom-anchored |
| `nameLines` | Exactly two strings; they render as huge uppercase lines at the bottom of the hero |

## 5. `marquee`

`words`: 5–9 short verbs. They scroll in both directions and are duplicated to loop seamlessly.

## 6. `about`

| Field | Notes |
| --- | --- |
| `eyebrow` | small red-dot label |
| `heading` | big statement, sentence case (CSS uppercases it) |
| `paragraphs` | array of strings; 2 reads best; inline `<mark class="hl">` allowed |

## 7. `expertise`

| Field | Notes |
| --- | --- |
| `eyebrow`, `heading`, `countLabel` | section labels |
| `footerNote` | small line under the total, e.g. `"Tap a row to open it."` |
| `stacks` | array of `{ "name": "…", "tools": ["…", "…"] }` |

Each stack becomes one accordion row; `tools` become chips. `" · "` joining, the chip count,
the ghost marquee text, and the de-duplicated technology total are all automatic. 6–10 stacks
works best; the first row is open by default.

## 8. `projects`

| Field | Notes |
| --- | --- |
| `eyebrow`, `heading`, `countLabel` | section labels |
| `ghost` | giant outlined background word (`"Work"`) |
| `filters` | `[{ "value": "web", "label": "Web" }]` — first one should be `all` |
| `items` | project cards (see below) |

Each project:

```json
{
  "title": "Project name",
  "desc": "One or two sentences describing what it does.",
  "tag": "Short category shown on the image",
  "stack": ["Next.js", "TypeScript", "MongoDB"],
  "img": "assets/my-project.png",
  "ratio": "4/5",
  "cats": ["web", "business"]
}
```

- `ratio` — CSS `aspect-ratio`, e.g. `"1/1"`, `"4/5"`, `"3/4"`, `"16/11"`, `"5/6"`. Match it
  to the artwork to avoid cropping. Mixing ratios is what gives the masonry its rhythm.
- `cats` — any of the `filters[].value` strings except `all`. Drives filtering; counts update
  automatically.
- `img` — put files in `assets/` and use lowercase kebab-case names (`assets/my-project.png`).
  Landscape/portrait 1600 px on the long edge, PNG or JPG, under ~1.5 MB each.
- `link` — optional live URL; adds a "Visit live site" link to the card.
- Order matters: the first card gets `01`, and modal Prev/Next follows this array (filtered).

## 9. `experience`

| Field | Notes |
| --- | --- |
| `eyebrow`, `heading`, `countLabel` | section labels |
| `items` | array of `{ "title", "role", "desc" }` |

`role` is the red pill (job title · org · years). 3–6 items works best; the winding SVG path
is generated from however many you supply.

## 10. `education`

| Field | Notes |
| --- | --- |
| `eyebrow`, `heading` | section labels |
| `items` | array of `{ "step", "big", "school", "detail", "status", "now" }` |

- `step` — `"Step 01"`, `"Step 02"`…
- `big` — short giant word (`"Matric"`, `"BSSE"`)
- `school` — institution
- `detail` — degree/programme; `<br>` allowed
- `status` — pill text (`"Currently Pursuing"`)
- `now` — `true` for the highlighted current step (adds glow + pulsing dot)

Order them oldest → newest; the staircase grows left to right.

## 11. `contact`

| Field | Notes |
| --- | --- |
| `eyebrow`, `heading`, `copy` | section intro |
| `email` | address; becomes `mailto:` |
| `footerTagline` | small line under the signature |
| `copyright` | `<br>` allowed; include the year you want |
| `location` | city, country |
| `socials` | array of `{ "label": "GitHub", "href": "https://…" }` |

---

## Media checklist

| Asset | Spec |
| --- | --- |
| Hero portrait | transparent PNG cut-out, ~1086 × 1448, subject bottom-anchored |
| Hero arrow | small transparent PNG, optional (`showArrow: false` to drop) |
| Project covers | 1600 px long edge, PNG/JPG, consistent art direction |
| Favicon | optional — add `favicon.ico` + `<link rel="icon">` if you want one (the original has none) |

## What to send me

To fill this in I need, in plain text:

1. Name + the two hero name lines, 3–4 role titles, and the short intro paragraph.
2. About: heading + 2 paragraphs (tell me which phrases to highlight).
3. Expertise: stack names and their tool lists.
4. Projects: title, 1–2 sentence description, category tag, tech stack, filter categories,
   aspect ratio preference, and the image file for each.
5. Experience: title, role/org/years, one paragraph each.
6. Education: the three (or more) steps with school, programme, status.
7. Contact: email, location, social URLs, footer tagline, copyright year.
8. Domain (for `canonical`, `robots.txt`, `sitemap.xml`).

Send them in any order — I map them into `content.json`, run `npm run build`, and the site is ready.
