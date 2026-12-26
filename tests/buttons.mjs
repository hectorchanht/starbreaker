// starbreaker — VISIBLE AFFORDANCE pins (T36, conv-676, 2026-12-26): buttons look clickable and come from one source.
// Fails if broken, at 320x640 touch:
//   (a) every game button wears .btn, and only .btn rules in index.html paint it (fill, border, shadow)
//   (c) after a defeat the retry button is on the card and takes the tap at 320x568 and 320x640, four languages (so are start and records)
//   (b) on every screen that has them, each button shows a visible fill or border against what is behind it
// The sound pill (#muteBtn) and buttons built by the shared libs or the redeem box have their own rule sets.
// Usage: node tests/buttons.mjs [--file other.html | --url https://starbreaker.dawnstudio.app/] [--shots dir]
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
  const file = path.resolve(opt("--file") || path.join(here, "..", "index.html")), root = path.join(here, "..");
  server = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, "http://x").pathname), f = p === "/" ? file : path.join(root, p);
    if ((f !== file && !f.startsWith(root + path.sep)) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": f.endsWith(".html") ? "text/html; charset=utf-8" : "application/octet-stream" });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  url = `http://127.0.0.1:${server.address().port}/`;
}
let fails = 0;
const check = (cond, msg) => { console.log(`${cond ? "PASS" : "FAIL"}  ${msg}`); if (!cond) fails++; };
const shots = opt("--shots"); if (shots) fs.mkdirSync(shots, { recursive: true });

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }); // one context: the shared libs load once
const page = await ctx.newPage();
const errors = []; page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
await page.goto(url, { waitUntil: "load" });
await page.waitForTimeout(900);

// the game's own buttons, wherever the settings lib has moved them
const OWN = "#startBtn, #retryBtn, #recPlayBtn, #atkBtn, #dashBtn, .diffbtn, .langbtn, #stage button:not(#muteBtn):not(.dawn-redeem button):not([class*=dawn]):not([class*=dgs]):not([class*=dgc])";
const src = await page.evaluate((own) => {
  const bad = new Set(), bare = [], all = [...document.querySelectorAll(own)];
  for (const b of all) if (!b.classList.contains("btn")) bare.push(b.id || b.className || b.outerHTML.slice(0, 60));
  const PAINT = /(^|;)\s*(background(-color|-image)?|border(-(top|right|bottom|left|color))?|box-shadow)\s*:(?!\s*(none|0(px)?|transparent|inherit|initial|unset)\s*(;|$))/;
  const walk = (rules) => { for (const r of rules) {
    if (r.selectorText) { if (!PAINT.test(r.style.cssText)) continue;
      for (const sel of r.selectorText.split(/,(?![^(]*\))/)) {
        const s = sel.trim(), last = s.split(/\s*[>+~]\s*|\s+(?![^([]*[)\]])/).pop();
        if (/::/.test(last) || /\.btn(?![\w])/.test(last) || /\.btn-/.test(last)) continue;
        const rest = s.replace(/:(hover|active|focus-visible|focus|disabled)/g, "");
        if (rest !== "*" && all.some((b) => { try { return b.matches(rest); } catch { return false; } })) bad.add(s);
      } }
    else if (r.cssRules) walk(r.cssRules);
  } };
  for (const sh of document.styleSheets) if (!sh.href && sh.ownerNode.closest("head")) try { walk(sh.cssRules); } catch {}
  return { n: all.length, bare, bad: [...bad] };
}, OWN);
check(src.n >= 15, `(a) the page has its game buttons (${src.n})`);
check(src.bare.length === 0, `(a) every game button wears .btn (${JSON.stringify(src.bare)})`);
check(src.bad.length === 0, `(a) no rule outside .btn paints a game button (${JSON.stringify(src.bad)})`);

const seen = async (name, sel, min) => {
  if (shots) await page.screenshot({ path: path.join(shots, name + ".png") });
  const r = await page.evaluate((sel) => {
    const cx = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
    const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
    const over = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3]));
    const lum = (c) => { const f = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
    const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const vis = (e) => { const b = e.getBoundingClientRect(); return e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && b.width > 1 && b.height > 1; };
    const out = [];
    for (const e of [...document.querySelectorAll(sel)].filter(vis)) {
      const st = []; for (let p = e.parentElement; p; p = p.parentElement) st.push(rgba(getComputedStyle(p).backgroundColor));
      let b = [11, 16, 14]; for (const c of st.reverse()) b = over(c, b);
      const s = getComputedStyle(e);
      const fill = s.backgroundImage !== "none" || ratio(over(rgba(s.backgroundColor), b), b) >= 1.2;
      const edge = parseFloat(s.borderTopWidth) >= 1 && s.borderTopStyle !== "none" && ratio(over(rgba(s.borderTopColor), b), b) >= 1.2;
      out.push({ id: e.id || e.dataset.lang || e.dataset.diff, ok: fill || edge });
    }
    return out;
  }, sel);
  check(r.length >= min && r.every((x) => x.ok), `(b) ${name}: ${r.length} button(s), each with a visible fill or border (${JSON.stringify(r.filter((x) => !x.ok))})`);
};
await seen("start", "#startBtn, #startScreen .diffbtn", 2);
await page.locator("#dgsGear").click();
await page.waitForTimeout(500);
await seen("settings", ".langbtn", 4);
await page.reload({ waitUntil: "load" }); await page.waitForTimeout(900);
await page.locator("#startBtn").click(); await page.waitForTimeout(500);
await seen("combat", "#atkBtn, #dashBtn", 2);
await page.evaluate(() => { for (const s of document.querySelectorAll(".screen")) s.classList.toggle("hidden", s.id !== "overScreen"); });
await page.waitForTimeout(600);
await seen("over", "#retryBtn, #overScreen .diffbtn", 2);
await page.evaluate(() => { for (const s of document.querySelectorAll(".screen")) s.classList.toggle("hidden", s.id !== "recScreen"); });
await page.waitForTimeout(600);
await seen("records", "#recPlayBtn", 1);
// (c) the main button of each card is really on the card and takes the tap, on short phones, in every language
for (const lang of ["zh", "en", "ja", "ko"]) for (const height of [568, 640]) {
  const p = await ctx.newPage(); await p.setViewportSize({ width: 320, height });
  p.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
  await p.addInitScript((l) => localStorage.setItem("starbreaker-lang", l), lang);
  await p.goto(url, { waitUntil: "load" }); await p.waitForTimeout(600);
  const hit = (id) => p.evaluate((id) => {
    const b = document.getElementById(id), r = b.getBoundingClientRect(), k = b.closest(".card").getBoundingClientRect();
    return r.height >= 44 && r.top >= k.top && r.bottom <= k.bottom && [r.top + 3, r.bottom - 3].every((y) => { const e = document.elementFromPoint(r.x + r.width / 2, y); return !!e && b.contains(e); });
  }, id);
  const start = await hit("startBtn");
  await p.locator("#startBtn").click(); await p.waitForTimeout(150);
  // a real defeat with long numbers, so the closing line is at its longest
  await p.evaluate(() => { S.wave = 12; S.kills = 9999; S.bestCombo = 9999; S.healTotal = 999; S.hp = 0; gameOver(); });
  await p.waitForFunction(() => !document.getElementById("overScreen").classList.contains("hidden")); await p.waitForTimeout(1000);
  const over = await hit("retryBtn");
  const wide = await p.evaluate(() => { const k = document.querySelector("#overScreen .card"), r = k.getBoundingClientRect(); return [...k.querySelectorAll(".rec, .rec *")].filter((e) => e.getBoundingClientRect().right > r.right - 10).length; });
  if (shots) await p.screenshot({ path: path.join(shots, `defeat-${lang}-${height}.png`) });
  await p.evaluate(() => { for (const s of document.querySelectorAll(".screen")) s.classList.toggle("hidden", s.id !== "recScreen"); }); await p.waitForTimeout(600);
  const rec = await hit("recPlayBtn");
  check(start && over && rec && wide === 0, `(c) [${lang}] 320x${height}: start, retry and records buttons on the card and tappable (${JSON.stringify({ start, over, rec, cellsCutOff: wide })})`);
  await p.close();
}
check(errors.length === 0, `no page error (${JSON.stringify(errors)})`);

await browser.close(); if (server) server.close();
console.log(fails ? `\n${fails} FAILED` : "\nALL PASS");
process.exit(fails ? 1 : 0);
