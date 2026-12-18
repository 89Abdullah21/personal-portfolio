// Fidelity + integrity checks for the rebuilt site.
// Usage: node scripts/verify.mjs
import { readFileSync, existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const original = readFileSync(join(root, "reference", "original.html"), "utf8");
const live = original.slice(original.lastIndexOf("<!DOCTYPE html>"));
const built = readFileSync(join(root, "index.html"), "utf8");

const styleOf = (s) => (s.match(/<style>([\s\S]*?)<\/style>/) || [])[1] || "";
const scriptsOf = (s) => [...s.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);

const results = [];
const check = (name, ok, detail = "") => results.push({ name, ok, detail });

// 1. CSS must be byte-identical to the captured original.
const a = styleOf(live);
const b = styleOf(built);
check("CSS block identical", a === b, `${a.length} vs ${b.length} chars`);

// 2. SOFFIT WebGL shader/engine must be identical.
const sa = scriptsOf(live);
const sb = scriptsOf(built);
check("Script count", sa.length === sb.length, `${sa.length} vs ${sb.length}`);
check("SOFFIT WebGL engine identical", sa[2] === sb[2], `len ${sa[2]?.length} vs ${sb[2]?.length}`);

// 3. Everything except the injected data lines and the intentionally replaced
//    preloader block should match in script 0 and 1.
const normalise = (s) =>
  s
    .replace(/const words=\[[^\]]*\];/, "const words=[];")
    .replace(/const XP=\[[\s\S]*?\]\];/, "const XP=[];")
    .replace(/makeLetters\(document\.getElementById\("\w+"\),"[^"]*"\);?/g, "")
    .replace(
      /const hero=document\.querySelector\("\.hero"\)[\s\S]*?(?=const burger=document\.getElementById\("burger"\))/,
      "/*PRELOADER*/\n",
    );
const s0a = normalise(sa[0] || "");
const s0b = normalise(sb[0] || "");
check("Core script identical (data lines excluded)", s0a === s0b, `${s0a.length} vs ${s0b.length}`);
const s1a = normalise(sa[1] || "").replace(/\s+/g, "");
const s1b = normalise(sb[1] || "").replace(/\s+/g, "");
check("Interaction script identical (data lines excluded)", s1a === s1b, `${s1a.length} vs ${s1b.length} non-space chars`);

// 4. All local assets referenced actually exist.
const refs = [...built.matchAll(/(?:src|href)="((?:assets\/)?[^"#:]+\.(?:png|jpg|jpeg|svg|webp|css|js))"/g)].map(
  (m) => m[1],
);
const missing = [...new Set(refs)].filter(
  (r) => !existsSync(join(root, decodeURIComponent(r))) && !r.startsWith("http"),
);
check("All asset references resolve", missing.length === 0, missing.join(", ") || `${new Set(refs).size} unique files`);

// 5. Required structural anchors.
const ids = ["top", "gl", "about", "expertise", "projects", "experience", "education", "contact", "mason", "xList", "tl", "pf"];
const missingIds = ids.filter((id) => !built.includes(`id="${id}"`));
check("Section/anchor ids present", missingIds.length === 0, missingIds.join(", ") || ids.join(", "));

// 6. No unfilled template slots and no local absolute paths.
check("No template slots left", !/\{\{[A-Z_]+\}\}/.test(built));
check("No absolute local paths", !/(?:src|href)="[A-Za-z]:[\\/]/.test(built));

// 7. Content counts match content.json.
const content = JSON.parse(readFileSync(join(root, "content.json"), "utf8"));
const cards = (built.match(/class="m-card reveal"/g) || []).length;
check("Project cards", cards === content.projects.items.length, `${cards}/${content.projects.items.length}`);
const tl = (built.match(/class="tl-item reveal"/g) || []).length;
check("Timeline items", tl === content.experience.items.length, `${tl}/${content.experience.items.length}`);
const stairs = (built.match(/class="stair fx reveal/g) || []).length;
check("Education stairs", stairs === content.education.items.length, `${stairs}/${content.education.items.length}`);

// 8. Head metadata.
const unesc = (s) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const titleTag = (built.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || "";
check("Title", unesc(titleTag) === content.meta.title, unesc(titleTag));
check("Canonical", built.includes(`<link rel="canonical" href="${content.meta.canonical}">`));

// 9. Football tear preloader: files, mount, old numeric loader removed, guardrails.
const loaderFiles = [
  "components/football-tear-preloader.js",
  "components/football-tear-preloader.css",
  "components/football-penalty-canvas.js",
  "components/football-penalty-figures.js",
];
const missingLoaderFiles = loaderFiles.filter((f) => !existsSync(join(root, f)));
check("Preloader component files exist", missingLoaderFiles.length === 0, missingLoaderFiles.join(", ") || `${loaderFiles.length} files`);

const loaderJs = existsSync(join(root, loaderFiles[0])) ? readFileSync(join(root, loaderFiles[0]), "utf8") : "";
const loaderCss = existsSync(join(root, loaderFiles[1])) ? readFileSync(join(root, loaderFiles[1]), "utf8") : "";
check("Preloader CSS + module linked in built page", built.includes('components/football-tear-preloader.css') && built.includes('type="module" src="components/football-tear-preloader.js"'));
check("New preloader mounted, old numeric markup removed", built.includes('class="ftp" id="preloader"') && built.includes("data-ftp-canvas") && built.includes("data-ftp-skip") && !built.includes('class="preloader" id="preloader"'));
check(
  "Preloader guardrails present",
  [
    ["reduced motion", /prefers-reduced-motion/],
    ["skip button", /data-ftp-skip/],
    ["hard timeout", /maxDuration:\s*5000/],
    ["progress badge", /data-ftp-count/],
    ["custom video slot", /_startVideo/],
    ["custom Lottie slot", /_startLottie/],
    ["completion event", /portfolio:preloader-complete/],
  ].every(([, re]) => re.test(loaderJs) || re.test(built)),
);
check("Preloader CSS scoped + tear sheet styles", loaderCss.includes(".ftp-half") && loaderCss.includes("prefers-reduced-motion") && loaderCss.includes(".ftp-sheet"));
check("Old numeric tick removed", !built.includes('count.textContent=Math.round(p*100)'));

// 10. size sanity
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
check("index.html size", built.length < 200_000, kb(built.length));

let pass = 0;
for (const r of results) {
  if (r.ok) pass++;
  console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}${r.detail ? "  — " + r.detail : ""}`);
}
console.log(`\n${pass}/${results.length} checks passed`);
if (pass !== results.length) process.exitCode = 1;
