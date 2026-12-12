// One-time extractor: turns the captured original page into a content-slot template.
// Usage: node scripts/extract-template.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const raw = readFileSync(join(root, "reference", "original.html"), "utf8");

// The live page begins at the LAST <!DOCTYPE html> (earlier copy is a commented-out draft).
const start = raw.lastIndexOf("<!DOCTYPE html>");
let html = raw.slice(start);

const mustReplace = (from, to, label) => {
  if (!html.includes(from)) throw new Error(`Pattern not found: ${label}`);
  html = html.replace(from, to);
};

const replaceAll = (from, to, label) => {
  if (!html.includes(from)) throw new Error(`Pattern not found: ${label}`);
  html = html.split(from).join(to);
};

/* ---------- head ---------- */
mustReplace(
  '<meta name="description" content="Mohasin Nawaz — Software Engineer, Full-Stack Developer and technology enthusiast based in Peshawar, Pakistan.">',
  '<meta name="description" content="{{DESCRIPTION}}">\n{{CANONICAL_TAG}}',
  "meta description",
);
mustReplace(
  '<meta name="theme-color" content="#08080a">',
  '<meta name="theme-color" content="{{THEME_COLOR}}">',
  "theme color",
);
mustReplace(
  "<title>Mohasin Nawaz — Software Engineer & Developer</title>",
  "<title>{{TITLE}}</title>",
  "title",
);
mustReplace('<html lang="en">', '<html lang="{{LANG}}">', "html lang");

/* ---------- body sections ---------- */
mustReplace(
  '<ul class="desktop-links"><li><a href="#about">About</a></li><li><a href="#expertise">Expertise</a></li><li><a href="#projects">Projects</a></li><li><a href="#experience">Experience</a></li><li><a href="#contact">Contact</a></li></ul>',
  '<ul class="desktop-links">{{NAV_LINKS}}</ul>',
  "desktop nav",
);
mustReplace(
  '<div class="mobile-menu" id="mobileMenu"><ul><li><a href="#about">About</a></li><li><a href="#expertise">Expertise</a></li><li><a href="#projects">Projects</a></li><li><a href="#experience">Experience</a></li><li><a href="#contact">Contact</a></li></ul></div>',
  '<div class="mobile-menu" id="mobileMenu"><ul>{{NAV_LINKS}}</ul></div>',
  "mobile nav",
);

const heroRolesStart = html.indexOf('<div class="hero-top"><h2 class="hero-roles">');
const heroIntroEnd = html.indexOf("</div></div>\n <div class=\"hero-portrait\"");
if (heroRolesStart < 0 || heroIntroEnd < 0) throw new Error("hero block markers not found");
html =
  html.slice(0, heroRolesStart) +
  '<div class="hero-top">{{HERO_ROLES}}{{HERO_INTRO}}</div>' +
  html.slice(heroIntroEnd + "</div></div>".length);

mustReplace(
  '<div class="hero-portrait" aria-label="Portrait of Mohasin Nawaz"><img class="portrait-img" src="assets/mna.png" alt="Mohasin Nawaz" width="1086" height="1448" fetchpriority="high"></div>',
  "{{HERO_PORTRAIT}}",
  "hero portrait",
);

const aboutStart = html.indexOf('<section class="section about" id="about">');
const aboutEnd = html.indexOf("</section>", aboutStart) + "</section>".length;
html = html.slice(0, aboutStart) + "{{ABOUT_SECTION}}" + html.slice(aboutEnd);

const xpStart = html.indexOf('<section class="section xsec" id="expertise">');
const xpEnd = html.indexOf("</section>", xpStart) + "</section>".length;
html = html.slice(0, xpStart) + "{{EXPERTISE_SECTION}}" + html.slice(xpEnd);

const prStart = html.indexOf('<section class="section psec" id="projects">');
const prEnd = html.indexOf("</section>", prStart) + "</section>".length;
html = html.slice(0, prStart) + "{{PROJECTS_SECTION}}" + html.slice(prEnd);

const exStart = html.indexOf('<section class="section xsec alt" id="experience">');
const exEnd = html.indexOf("</section>", exStart) + "</section>".length;
html = html.slice(0, exStart) + "{{EXPERIENCE_SECTION}}" + html.slice(exEnd);

const edStart = html.indexOf('<section class="section" id="education">');
const edEnd = html.indexOf("</section>", edStart) + "</section>".length;
html = html.slice(0, edStart) + "{{EDUCATION_SECTION}}" + html.slice(edEnd);

const ctStart = html.indexOf('<footer class="contact" id="contact">');
const ctEnd = html.indexOf("</footer>", ctStart) + "</footer>".length;
html = html.slice(0, ctStart) + "{{CONTACT_SECTION}}" + html.slice(ctEnd);

/* ---------- remaining brand text ---------- */
html = html.split(">Mohasin Nawaz<").join(">{{BRAND_NAME}}<");

/* ---------- inline script data ---------- */
mustReplace(
  'makeLetters(document.getElementById("nameOne"),"Mohasin");makeLetters(document.getElementById("nameTwo"),"Nawaz");',
  "{{NAME_LETTERS_JS}}",
  "name letters",
);
const marqueeMatch = html.match(/const words=\[[^\]]*\];/);
if (!marqueeMatch) throw new Error("marquee words not found");
html = html.replace(marqueeMatch[0], "const words={{MARQUEE_WORDS_JS}};");

const xpMatch = html.match(/const XP=\[[\s\S]*?\]\];/);
if (!xpMatch) throw new Error("XP array not found");
html = html.replace(xpMatch[0], "const XP={{XP_JS}};");

writeFileSync(join(root, "template.html"), html, "utf8");
console.log(`template.html written (${html.length} bytes, ${(html.match(/\{\{[A-Z_]+\}\}/g) || []).length} slots)`);
