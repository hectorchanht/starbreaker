// Favicon gate (GOAT): the real game mark must be linked, never the empty
// data:, placeholder. Pure fs checks, no deps: node tests/favicon.test.mjs
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); if (!cond) fails++; };
const html = readFileSync(join(root, "index.html"), "utf8");
ok(!/rel=["'](?:shortcut )?icon["'][^>]*href=["']data:/i.test(html), "index.html has no data: icon link");
for (const href of ["/favicon.ico", "/favicon-32.png", "/favicon-16.png", "/apple-touch-icon.png", "/manifest.webmanifest"])
  ok(html.includes(`href="${href}"`), `index.html links ${href}`);
function pngSize(p) {
  const b = readFileSync(p);
  if (b.length < 24 || b.toString("hex", 0, 8) !== "89504e470d0a1a0a") return null;
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}
for (const [f, w] of [["favicon-16.png",16],["favicon-32.png",32],["favicon-48.png",48],
                      ["apple-touch-icon.png",180],["icon-192.png",192],["icon-512.png",512],["icon-512-maskable.png",512]]) {
  const p = join(root, f);
  const s = existsSync(p) ? pngSize(p) : null;
  ok(!!s && s[0] === w && s[1] === w, `${f} exists and is ${w}x${w} PNG` + (s ? ` (got ${s[0]}x${s[1]})` : " (missing/invalid)"));
}
const icoPath = join(root, "favicon.ico");
let icoSizes = [];
if (existsSync(icoPath)) {
  const b = readFileSync(icoPath);
  if (b.length > 6 && b.readUInt16LE(0) === 0 && b.readUInt16LE(2) === 1) {
    const n = b.readUInt16LE(4);
    for (let i = 0; i < n; i++) icoSizes.push(b[6 + i * 16] || 256);
  }
}
ok([16,32,48].every(s => icoSizes.includes(s)), `favicon.ico is a valid ICO with 16/32/48 entries (got ${icoSizes.join(",") || "none"})`);
const manifest = JSON.parse(readFileSync(join(root, "manifest.webmanifest"), "utf8"));
ok(Array.isArray(manifest.icons) && manifest.icons.length >= 3, "manifest declares >=3 icons");
for (const icon of manifest.icons || []) {
  const p = join(root, icon.src.replace(/^\//, ""));
  const s = existsSync(p) ? pngSize(p) : null;
  ok(!!s && icon.sizes === `${s[0]}x${s[1]}`, `manifest icon ${icon.src} exists, sizes=${icon.sizes} matches file`);
}
if (fails) { console.error(`favicon gate: ${fails} failure(s)`); process.exit(1); }
console.log("favicon gate: all checks passed");
