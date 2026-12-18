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

// 9. Football tear preloader (revision): multi-camera sequence + FC Barcelona page tear.
const read = (f) => (existsSync(join(root, f)) ? readFileSync(join(root, f), "utf8") : "");
const loaderFiles = [
  "components/football-tear-preloader.js",
  "components/football-tear-preloader.css",
  "components/football-penalty-figures.js",
  "components/football-camera-views.js",
  "components/football-camera-director.js",
  "preloader/cameras.json",
];
const missingLoaderFiles = loaderFiles.filter((f) => !existsSync(join(root, f)));
check("Preloader component files exist", missingLoaderFiles.length === 0, missingLoaderFiles.join(", ") || `${loaderFiles.length} files`);
check("Old single-camera canvas removed", !existsSync(join(root, "components/football-penalty-canvas.js")));

const loaderJs = read(loaderFiles[0]);
const loaderCss = read(loaderFiles[1]);
const directorJs = read(loaderFiles[4]);
const viewsJs = read(loaderFiles[3]);
const manifestJson = read(loaderFiles[5]);
let manifest = null;
try {
  manifest = JSON.parse(manifestJson);
} catch {
  manifest = null;
}
check("Preloader CSS + module linked in built page", built.includes("components/football-tear-preloader.css") && built.includes('type="module" src="components/football-tear-preloader.js"'));
check(
  "New preloader mounted, old numeric markup removed",
  [
    ['class="ftp" id="preloader"', built.includes('class="ftp" id="preloader"')],
    ["canvas", built.includes("data-ftp-canvas")],
    ["media layer", built.includes("data-ftp-media")],
    ["camera label", built.includes("data-ftp-cam-label")],
    ["score bug", built.includes("data-ftp-score-home") && built.includes("data-ftp-score-away")],
    ["lower third", built.includes("data-ftp-player")],
    ["cut flash", built.includes("data-ftp-flash")],
    ["skip", built.includes("data-ftp-skip")],
    ["no old numeric markup", !built.includes('class="preloader" id="preloader"')],
    ["no old caption", !built.includes("ftp-caption")],
  ].every(([, ok]) => ok),
);

// manifest contract (source JSON + built-in copy in the director must stay in sync)
let manifestMatchesBuiltin = false;
try {
  const dir = await import("../components/football-camera-director.js");
  if (manifest) manifestMatchesBuiltin = JSON.stringify(dir.normalizeManifest(manifest)) === JSON.stringify(dir.BUILTIN_MANIFEST);
} catch {
  manifestMatchesBuiltin = false;
}
const cams = manifest && manifest.cameras ? Object.keys(manifest.cameras).sort().join("") : "";
const cutCams = manifest && Array.isArray(manifest.cuts) ? manifest.cuts.map((c) => c.camera).join(">") : "";
check(
  "Camera manifest: A/B/C + cuts + builtin sync",
  !!manifest &&
    cams === "ABC" &&
    cutCams === "A>B>C" &&
    manifest.cameras.A.view === "behind" &&
    manifest.cameras.B.view === "strike" &&
    manifest.cameras.C.view === "goalnet" &&
    manifestMatchesBuiltin,
  `cameras ${cams}, cuts ${cutCams}, builtin sync ${manifestMatchesBuiltin}`,
);
check(
  "Camera director supports video + image sequence + procedural fallback",
  [
    ["video", /kind === "video"/],
    ["image-sequence", /kind === "image-sequence"/],
    ["sequence draw", /_drawSequence/],
    ["cut switching", /_activateCut/],
    ["manifest hot-swap", /setManifest\(/],
    ["snapshot", /snapshot\(\)/],
  ].every(([, re]) => re.test(directorJs)) &&
    viewsJs.includes('"behind"') &&
    viewsJs.includes('"strike"') &&
    viewsJs.includes('"goalnet"') &&
    viewsJs.includes("export function drawView"),
);
check(
  "FC Barcelona page tear + crest slot + visible missing warning",
  !!manifest &&
    manifest.tear &&
    manifest.tear.brand === "FC BARCELONA" &&
    manifest.tear.crest.candidates.includes("assets/fcb-crest.svg") &&
    manifest.tear.crest.candidates.includes("assets/fcb-crest.png") &&
    /ftp-crest-missing/.test(loaderJs) &&
    /ftp-crest-missing/.test(loaderCss) &&
    /console\.warn\(/.test(loaderJs) &&
    /dataset\.ftpCrest\s*=\s*"missing"/.test(loaderJs) &&
    /crestMissing/.test(loaderJs) &&
    !/Rival|rival emblem/i.test(loaderJs),
);
check(
  "Ronaldo tearer + jagged seam + peel present",
  /ftp-tearer/.test(loaderJs) &&
    /ftp-tearer/.test(loaderCss) &&
    /makeSeamPolygon/.test(loaderJs) &&
    /polygon\(/.test(loaderJs) &&
    /is-peeling/.test(loaderJs) &&
    /ftp-seam/.test(loaderCss) &&
    !!manifest &&
    /ronaldo/i.test(manifest.tear.pullCue),
);
check(
  "Preloader guardrails present",
  [
    ["reduced motion", /prefers-reduced-motion/],
    ["skip button", /data-ftp-skip/],
    ["skip handler", /_onSkipClick/],
    ["hard timeout", /maxDuration:\s*5200/],
    ["progress badge", /data-ftp-count/],
    ["manifest fetch", /cameras\.json/],
    ["completion event", /portfolio:preloader-complete/],
    ["page-level safety net", /},7000\)\}\)\(\)/],
  ].every(([, re]) => re.test(loaderJs) || re.test(built)),
);
check(
  "Preloader CSS scoped + broadcast HUD + FCB sheet + reduced motion",
  loaderCss.includes(".ftp-half") &&
    loaderCss.includes(".ftp-clip") &&
    loaderCss.includes(".ftp-score") &&
    loaderCss.includes(".ftp-camchip") &&
    loaderCss.includes(".ftp-sheet") &&
    loaderCss.includes(".ftp-crest-missing") &&
    loaderCss.includes("prefers-reduced-motion") &&
    !/(^|\n)\s*(body|html|main)\s*\{/.test(loaderCss),
);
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
