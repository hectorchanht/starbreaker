// Series label gate (Hector 2026-11-30 系列總名定案, commit e2916a7):
// STARBREAKER is one entry in the JadeFall series, so the series name comes first and the game name after,
// in the page title, og/twitter title, manifest name/description and both READMEs.
// Red = a new build or edit dropped or reordered the label. Fix the file, not this test;
// the label changes only on a new ruling from Hector.
// Pure fs checks, no deps: node tests/series-label.test.mjs
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(root, f), "utf8");
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); if (!cond) fails++; };

const SERIES = "JadeFall 系列";
const LABEL = `${SERIES} — 破軍 STARBREAKER`;
// Exactly one tag, with exactly the label: a second, older tag is a failure too.
const only = (found, name) => ok(found.length === 1 && found[0] === LABEL, `${name} is "${LABEL}" (found ${JSON.stringify(found)})`);

const html = read("index.html").replace(/<!--[\s\S]*?-->/g, "");
const head = html.slice(0, html.search(/<\/head>/i));
const metas = (key) => (head.match(/<meta\b[^>]*>/gi) || [])
  .filter((t) => new RegExp(`\\b(?:property|name)=["']${key}["']`, "i").test(t))
  .map((t) => (t.match(/\bcontent="([^"]*)"/i) || t.match(/\bcontent='([^']*)'/i) || [])[1] ?? "");
only([...head.matchAll(/<title\b[^>]*>([\s\S]*?)<\/title>/gi)].map((m) => m[1].trim()), "index.html <title>");
only(metas("og:title"), "index.html og:title");
only(metas("twitter:title"), "index.html twitter:title");
ok(!/\bdocument\.title\s*=(?!=)/.test(html), "no script in index.html replaces the title at runtime");

const manifest = JSON.parse(read("manifest.webmanifest"));
only([manifest.name], "manifest name");
ok(String(manifest.description).startsWith(SERIES), `manifest description starts with "${SERIES}"`);

for (const f of ["README.md", "README.en.md"]) {
  // The intro: the first paragraph that is not a heading or the language switch.
  const intro = read(f).split(/\n\s*\n/).map((p) => p.trim()).find((p) => p && !p.startsWith("#") && !p.includes("](README")) || "";
  ok(intro.startsWith("**JadeFall series") && intro.includes(LABEL), `${f} opens with the JadeFall series and the label "${LABEL}"`);
}

if (fails) { console.error(`series label gate: ${fails} failure(s)`); process.exit(1); }
console.log("series label gate: all checks passed");
