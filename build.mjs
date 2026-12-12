// Static site builder: content.json + template.html -> index.html (+ robots/sitemap)
// Usage: node build.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const content = JSON.parse(readFileSync(join(root, "content.json"), "utf8"));
const template = readFileSync(join(root, "template.html"), "utf8");

/* ---------- helpers ---------- */
const esc = (s = "") =>
  String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
const attr = esc;
const raw = (s = "") => String(s);
const pad2 = (n) => String(n).padStart(2, "0");

/* ---------- fragments ---------- */
const navLinks = content.nav
  .map((l) => `<li><a href="${attr(l.href)}">${esc(l.label)}</a></li>`)
  .join("");

const heroRoles =
  `<h2 class="hero-roles">` +
  content.hero.roles.map((r) => `<span class="role-line"><span>${esc(r)}</span></span>`).join("") +
  `</h2>`;

const arrowSrc = typeof content.hero.arrow === "string" ? content.hero.arrow : content.hero.arrow?.src;
const arrowW = content.hero.arrow?.width ?? 2148;
const arrowH = content.hero.arrow?.height ?? 732;
const heroIntro =
  `<div class="hero-intro">` +
  (content.hero.showArrow && arrowSrc
    ? `<img class="hero-arrow" src="${attr(arrowSrc)}" alt="" aria-hidden="true" width="${arrowW}" height="${arrowH}">`
    : "") +
  `<div class="intro-box"><span class="intro-bracket bracket-left" aria-hidden="true">{</span>` +
  `<p class="intro-text">${esc(content.hero.intro)}</p>` +
  `<span class="intro-bracket bracket-right" aria-hidden="true">}</span></div></div>`;

const p = content.hero.portrait;
const heroPortrait =
  `<div class="hero-portrait" aria-label="Portrait of ${attr(p.alt)}">` +
  `<img class="portrait-img" src="${attr(p.src)}" alt="${attr(p.alt)}" width="${p.width}" height="${p.height}" fetchpriority="high"></div>`;

const nameLettersJs = content.hero.nameLines
  .map(
    (line, i) =>
      `makeLetters(document.getElementById("${i === 0 ? "nameOne" : "nameTwo"}"),${JSON.stringify(line)})`,
  )
  .join(";") + ";";

const marqueeWordsJs = JSON.stringify(content.marquee.words);

const aboutSection =
  `<section class="section about" id="about"><div class="about-inner">` +
  `<div class="eyebrow reveal">${esc(content.about.eyebrow)}</div>` +
  `<h2 class="section-heading reveal">${esc(content.about.heading)}</h2>` +
  content.about.paragraphs.map((t) => `<p class="about-body reveal">${raw(t)}</p>`).join("") +
  `</div></section>`;

const xp = content.expertise;
const expertiseSection =
  `<section class="section xsec" id="expertise"><div class="xbg" aria-hidden="true">` +
  `<div class="xgrain"></div><div class="xdots"></div><div class="xglow"></div>` +
  `<div class="xghost xg-a"><div class="xtrack"></div></div><div class="xghost xg-b"><div class="xtrack"></div></div>` +
  `<i class="xstar s1"></i><i class="xstar s2"></i><i class="xstar s3"></i></div><div class="xwrap">` +
  `<div class="section-head-row"><div><div class="eyebrow reveal">${esc(xp.eyebrow)}</div>` +
  `<h2 class="section-heading reveal">${esc(xp.heading)}</h2></div>` +
  `<span class="section-count reveal">${esc(xp.countLabel)}</span></div>` +
  `<div class="xlist reveal" id="xList"></div>` +
  `<div class="xfoot reveal"><span class="xnum" id="xCount">0</span><p>technologies across ` +
  `<b>${xp.stacks.length}</b> stacks.${xp.footerNote ? "<br>" + esc(xp.footerNote) : ""}</p></div>` +
  `</div></section>`;

const xpJs = JSON.stringify(xp.stacks.map((s) => [s.name, s.tools.join(" · ")]));

const pr = content.projects;
const projectCards = pr.items
  .map((it, i) => {
    const stack = it.stack.map((s) => `<span>${esc(s)}</span>`).join("");
    return (
      `<article class="m-card reveal" data-cat="${attr(it.cats.join(" "))}" tabindex="0" role="button" aria-label="Open ${attr(it.title)}">` +
      `<div class="project-visual" style="--r:${attr(it.ratio)}"><img class="project-img" src="${attr(it.img)}" alt="${attr(it.title)}" loading="lazy">` +
      `<i class="m-curtain"></i><span class="m-tag">${esc(it.tag)}</span><span class="m-idx">${pad2(i + 1)}</span></div>` +
      `<div class="m-meta"><h3>${esc(it.title)}</h3><p>${esc(it.desc)}</p>` +
      `<div class="m-stack">${stack}</div>` +
      (it.link ? `<a class="m-link" href="${attr(it.link)}" target="_blank" rel="noreferrer noopener">Visit live site &#8599;</a>` : "") +
      `</div></article>`
    );
  })
  .join("\n");

const filterButtons = pr.filters
  .map(
    (f, i) =>
      `<button class="pf${i === 0 ? " active" : ""}" data-f="${attr(f.value)}">${esc(f.label)}</button>`,
  )
  .join("");

const projectsSection =
  `<section class="section psec" id="projects"><div class="pghost" aria-hidden="true">${esc(pr.ghost)}</div>` +
  `<div class="section-head-row"><div><div class="eyebrow reveal">${esc(pr.eyebrow)}</div>` +
  `<h2 class="section-heading reveal">${esc(pr.heading)}</h2></div>` +
  `<span class="section-count reveal">${esc(pr.countLabel)}</span></div>` +
  `<div class="pfilters reveal" id="pf" role="group" aria-label="Filter projects">${filterButtons}` +
  `<span class="pf-count"><b id="pfN">${pr.items.length}</b> shown &middot; click any card to open it</span></div>` +
  `<div class="mason" id="mason">${projectCards}</div></section>`;

const ex = content.experience;
const timelineItems = ex.items
  .map(
    (it, i) =>
      `<article class="tl-item reveal"><i class="tl-node"></i><div class="tl-card fx" data-tilt="1">` +
      `<span class="tl-no">${pad2(i + 1)}</span><h3>${esc(it.title)}</h3>` +
      `<div class="tl-role">${esc(it.role)}</div><p>${esc(it.desc)}</p></div></article>`,
  )
  .join("");

const experienceSection =
  `<section class="section xsec alt" id="experience"><div class="xbg" aria-hidden="true">` +
  `<div class="xgrain"></div><canvas class="dotfield"></canvas><div class="xglow"></div>` +
  `<i class="xstar s1"></i><i class="xstar s2"></i></div><div class="xwrap">` +
  `<div class="section-head-row"><div><div class="eyebrow reveal">${esc(ex.eyebrow)}</div>` +
  `<h2 class="section-heading reveal">${esc(ex.heading)}</h2></div>` +
  `<span class="section-count reveal">${esc(ex.countLabel)}</span></div>` +
  `<div class="tl" id="tl"><svg class="tl-svg" aria-hidden="true"><path class="tl-base"/><path class="tl-prog"/><circle class="tl-dot" r="9"/></svg>` +
  `${timelineItems}</div></div></section>`;

const edu = content.education;
const educationSection =
  `<section class="section" id="education"><div class="section-head-row"><div>` +
  `<div class="eyebrow reveal">${esc(edu.eyebrow)}</div>` +
  `<h2 class="section-heading reveal">${esc(edu.heading)}</h2></div></div><div class="stairs">` +
  edu.items
    .map(
      (it) =>
        `<article class="stair fx reveal${it.now ? " now" : ""}">` +
        `<span class="stair-step">${esc(it.step)}</span><div class="stair-main">` +
        `<span class="stair-big">${esc(it.big)}</span><h3>${esc(it.school)}</h3><p>${raw(it.detail)}</p></div>` +
        `<span class="stair-status">${it.now ? "<i></i>" : ""}${esc(it.status)}</span></article>`,
    )
    .join("") +
  `</div></section>`;

const ct = content.contact;
const socials = ct.socials
  .map(
    (s) =>
      `<li><a href="${attr(s.href)}" target="_blank" rel="noreferrer noopener">${esc(s.label)}</a></li>`,
  )
  .join("");
const contactSection =
  `<footer class="contact" id="contact"><div class="cbg" aria-hidden="true"><div class="corb"></div>` +
  `<div class="cfloor"><div class="cgrid"></div></div><div class="cgrain"></div><div class="cscan"></div></div>` +
  `<div class="eyebrow reveal">${esc(ct.eyebrow)}</div>` +
  `<h2 class="contact-heading reveal">${esc(ct.heading)}</h2>` +
  `<p class="contact-copy reveal">${esc(ct.copy)}</p>` +
  `<a class="email-link" href="mailto:${attr(ct.email)}">${esc(ct.email)} <span>&#8599;</span></a>` +
  `<div class="footer-bar"><div class="footer-main">` +
  `<p class="footer-signature">${esc(content.brand.name)}</p>` +
  `<p class="footer-tag">${esc(ct.footerTagline)}</p></div>` +
  `<nav class="footer-social" aria-label="Social links"><ul class="socials">${socials}</ul></nav>` +
  `<div class="footer-right"><p class="copyright">${raw(ct.copyright)}</p>` +
  `<p class="copyright" style="margin-top:.75rem">${esc(ct.location)}</p></div></div></footer>`;

/* ---------- render ---------- */
const slots = {
  LANG: content.meta.lang,
  TITLE: esc(content.meta.title),
  DESCRIPTION: attr(content.meta.description),
  THEME_COLOR: content.meta.themeColor,
  CANONICAL_TAG: content.meta.canonical
    ? `<link rel="canonical" href="${attr(content.meta.canonical)}">`
    : "",
  BRAND_NAME: esc(content.brand.name),
  NAV_LINKS: navLinks,
  HERO_ROLES: heroRoles,
  HERO_INTRO: heroIntro,
  HERO_PORTRAIT: heroPortrait,
  NAME_LETTERS_JS: nameLettersJs,
  MARQUEE_WORDS_JS: marqueeWordsJs,
  ABOUT_SECTION: aboutSection,
  EXPERTISE_SECTION: expertiseSection,
  XP_JS: xpJs,
  PROJECTS_SECTION: projectsSection,
  EXPERIENCE_SECTION: experienceSection,
  EDUCATION_SECTION: educationSection,
  CONTACT_SECTION: contactSection,
};

let out = template;
for (const [key, value] of Object.entries(slots)) {
  out = out.split(`{{${key}}}`).join(value);
}

const leftover = out.match(/\{\{[A-Z_]+\}\}/g);
if (leftover) throw new Error(`Unfilled template slots: ${[...new Set(leftover)].join(", ")}`);

writeFileSync(join(root, "index.html"), out, "utf8");

/* ---------- SEO extras ---------- */
const base = (content.meta.canonical || "https://example.com/").replace(/\/?$/, "/");
writeFileSync(
  join(root, "robots.txt"),
  `User-agent: *\nAllow: /\n\nSitemap: ${base}sitemap.xml\n`,
  "utf8",
);
writeFileSync(
  join(root, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${base}</loc><changefreq>monthly</changefreq><priority>1.0</priority></url>\n</urlset>\n`,
  "utf8",
);

console.log(
  `Built index.html — ${(out.length / 1024).toFixed(1)} KB · ` +
    `${content.projects.items.length} projects · ${content.expertise.stacks.length} stacks · ` +
    `${content.experience.items.length} timeline items`,
);
