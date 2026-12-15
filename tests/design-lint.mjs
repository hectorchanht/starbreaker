// starbreaker — design lint pins T3 (conv-411) + T7 (conv-427), 2026-12-15.
// Fails if broken:
//   T3 every manifest icon (any + maskable) sits on a >=97% dark border ring, artwork 50–82% of the
//      tile (maskable 35–80%) and centred within 8% — measured from the served PNG pixels
//   T7 at 360x740 the start card shows title + difficulty + CTA; intro prose and the controls how-to
//      are NOT painted until the 玩法說明 disclosure opens; the disclosure is >=44px, opens on tap,
//      and relabels with the language switch (How to play / 遊び方 / 플레이 방법)
//   no page errors
// Usage:
//   node tests/design-lint.mjs                        # the repo's index.html, served locally
//   node tests/design-lint.mjs --file other.html      # another build (e.g. pre-fix, to prove it fails)
//   node tests/design-lint.mjs --url https://starbreaker.dawnstudio.app/
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const here = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
let url = opt("--url"), server = null;
if (!url) {
  const file = path.resolve(opt("--file") || path.join(here, "..", "index.html"));
  const root = path.dirname(file);
  const types = { ".html": "text/html; charset=utf-8", ".png": "image/png", ".webmanifest": "application/manifest+json" };
  server = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    const f = p === "/" ? file : path.join(root, p);
    if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": types[path.extname(f)] || "application/octet-stream" });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  url = `http://127.0.0.1:${server.address().port}/`;
}

let fails = 0;
const check = (cond, msg) => { console.log(`${cond ? "PASS" : "FAIL"}  ${msg}`); if (!cond) fails++; };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
const page = await ctx.newPage();
await page.addInitScript(() => { try { localStorage.removeItem("starbreaker-lang"); } catch {} });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
await page.goto(url, { waitUntil: "load" });
await page.waitForTimeout(500);

// ---------- T3: icons judged from served pixels (same thresholds as design-lint judgeIcon) ----------
const icons = await page.evaluate(async () => {
  const link = document.querySelector('link[rel="manifest"]');
  const man = await (await fetch(link ? link.href : "/manifest.webmanifest")).json();
  const out = [];
  for (const ic of man.icons || []) {
    const img = new Image(); img.src = new URL(ic.src, location.href).href;
    try { await img.decode(); } catch { out.push({ src: ic.src, err: "decode failed" }); continue; }
    const w = img.naturalWidth, h = img.naturalHeight, c = document.createElement("canvas"); c.width = w; c.height = h;
    const g = c.getContext("2d"); g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, w, h).data;
    const dark = (i) => d[i + 3] >= 250 && (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) <= 40;
    const band = Math.max(2, Math.round(Math.min(w, h) * 0.04));
    let ringN = 0, ringDark = 0, x0 = w, x1 = -1, y0 = h, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (x < band || y < band || x >= w - band || y >= h - band) { ringN++; if (dark(i)) ringDark++; }
      if (!dark(i)) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    const cover = x1 < 0 ? 0 : Math.max((x1 - x0 + 1) / w, (y1 - y0 + 1) / h);
    const offset = x1 < 0 ? 1 : Math.max(Math.abs((x0 + x1) / 2 - (w - 1) / 2) / w, Math.abs((y0 + y1) / 2 - (h - 1) / 2) / h);
    out.push({ src: ic.src, purpose: ic.purpose || "any", w, ring: ringDark / ringN, cover, offset });
  }
  return { bg: man.background_color, icons: out };
});
check(/^#0{3}(0{3})?$/i.test(icons.bg || ""), `T3 manifest background_color is black (${icons.bg})`);
check(icons.icons.some((i) => /maskable/.test(i.purpose)), "T3 a maskable icon is declared");
for (const ic of icons.icons) {
  if (ic.err) { check(false, `T3 ${ic.src}: ${ic.err}`); continue; }
  const [lo, hi] = /maskable/.test(ic.purpose) ? [0.35, 0.8] : [0.5, 0.82];
  const tag = `T3 ${ic.src} (${ic.purpose}, ${ic.w}px)`;
  check(ic.ring >= 0.97, `${tag} dark surround ${(ic.ring * 100).toFixed(0)}% >= 97%`);
  check(ic.cover >= lo && ic.cover <= hi, `${tag} artwork ${(ic.cover * 100).toFixed(0)}% within ${lo * 100}–${hi * 100}%`);
  check(ic.offset <= 0.08, `${tag} centred (offset ${(ic.offset * 100).toFixed(1)}% <= 8%)`);
}

// ---------- T7: start card surface ----------
const painted = (sel) => page.evaluate((s) => {
  const el = document.querySelector(s); if (!el) return null;
  const closed = el.closest("details:not([open])") && !el.closest("summary");
  const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
  return !closed && cs.display !== "none" && cs.visibility !== "hidden" && r.width >= 2 && r.height >= 2;
}, sel);
check(await painted("#startScreen h1") === true, "T7 title painted on the start card");
check(await painted("#startScreen .diffbtn") === true, "T7 difficulty control painted");
check(await painted("#startBtn") === true, "T7 start CTA painted");
check(await painted("#introP") === false, "T7 intro prose NOT on the surface (inside closed disclosure)");
check(await painted("#controlsP") === false, "T7 controls how-to NOT on the surface (inside closed disclosure)");
const sum = await page.evaluate(() => {
  const s = document.querySelector("#startScreen details > summary"); if (!s) return null;
  const r = s.getBoundingClientRect(); return { h: r.height, text: s.textContent.trim(), holds: !!s.parentElement.querySelector("#introP") && !!s.parentElement.querySelector("#controlsP") };
});
check(!!sum && sum.holds, "T7 a <details> on the start card holds both #introP and #controlsP");
if (sum) {
  check(sum.h >= 44, `T7 disclosure summary hit area >= 44px (${sum.h})`);
  check(sum.text === "玩法說明", `T7 summary reads 玩法說明 (${sum.text})`);
  await page.tap("#startScreen details > summary");
  await page.waitForTimeout(250);
  check(await painted("#introP") === true && await painted("#controlsP") === true, "T7 tapping the disclosure shows intro + controls");
  const labels = {};
  for (const lang of ["en", "ja", "ko", "zh"]) {
    await page.evaluate((l) => applyLang(l, true), lang);
    labels[lang] = await page.evaluate(() => document.querySelector("#startScreen details > summary").textContent.trim());
    // one-screen law: with the disclosure open the CTA still sits fully inside its card and the viewport
    const cta = await page.evaluate(() => {
      const b = document.getElementById("startBtn"), c = b.closest(".card"), r = b.getBoundingClientRect(), cr = c.getBoundingClientRect();
      return { in: r.top >= cr.top - 1 && r.bottom <= cr.bottom + 1 && r.bottom <= innerHeight, bottom: Math.round(r.bottom), card: Math.round(cr.bottom) };
    });
    check(cta.in, `T7 [${lang}] disclosure open: CTA fully visible inside the card (${JSON.stringify(cta)})`);
  }
  check(labels.en === "How to play" && labels.ja === "遊び方" && labels.ko === "플레이 방법" && labels.zh === "玩法說明", `T7 summary relabels per language ${JSON.stringify(labels)}`);
}
check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);

await browser.close();
if (server) server.close();
console.log(fails ? `\n${fails} check(s) FAILED` : "\nall design-lint checks passed");
process.exit(fails ? 1 : 0);
