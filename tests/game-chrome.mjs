// starbreaker — Dawn game chrome pins (design lint T21, conv-482, Dawn-Design §7 game chrome, 2026-12-15).
// Fails if broken, at 360x740 touch (narrowest phone):
//   (a) a header along the top carries the game's own HUD (wave / HP / combo + the focus-lock toggle), from the shared lib
//   (b) a footer tab bar along the bottom: 2 tabs 出陣 / 戰績 on ONE row, each >=44px tall, single-word labels
//   (c) the stage sits between them: canvas top >= header bottom, canvas bottom <= tabs top; the start CTA is fully
//       visible above the tabs (not clipped by its card, not under the chrome)
//   (d) GAME FOCUS LOCK: mid-round the 戰績 tab is aria-disabled and a tap opens NO card over the play surface
//   (e) after a run, 戰績 shows the best numbers of the finished run (printed = stored), 出陣 returns to the record card
//   (f) the page served the shared lib byte-identical to the pinned MD5; no page errors
// Usage:
//   node tests/game-chrome.mjs                       # the repo's index.html, served locally
//   node tests/game-chrome.mjs --file other.html     # another build (e.g. the pre-fix one, to prove it fails)
//   node tests/game-chrome.mjs --url https://starbreaker.dawnstudio.app/   # the live site
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const LIB_URL = "https://dawnstudio.app/lib/dawn-game-chrome/v1/dawn-game-chrome.js";
const LIB_MD5 = "84be1da04aaf2454707588a35794af7d";

const here = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
let url = opt("--url"), server = null;
if (!url) {
  const file = path.resolve(opt("--file") || path.join(here, "..", "index.html"));
  const root = path.dirname(file);
  server = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    const f = p === "/" ? file : path.join(root, p);
    if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": f.endsWith(".html") ? "text/html; charset=utf-8" : "application/octet-stream" });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  url = `http://127.0.0.1:${server.address().port}/`;
}

let fails = 0;
const check = (cond, msg) => { console.log(`${cond ? "PASS" : "FAIL"}  ${msg}`); if (!cond) fails++; };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
let libBody = null;
ctx.on("response", async (r) => { if (r.url() === LIB_URL) { try { libBody = await r.body(); } catch {} } });
const page = await ctx.newPage();
await page.addInitScript(() => { try { localStorage.removeItem("starbreaker-best"); localStorage.removeItem("starbreaker-lang"); } catch {} });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
await page.goto(url, { waitUntil: "load" });
await page.waitForTimeout(600);

const geo = await page.evaluate(() => {
  const box = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, w: r.width, h: r.height }; };
  const head = document.querySelector('[data-game-chrome="header"]'), nav = document.querySelector('[data-game-chrome="footer"]');
  const tabs = nav ? [...nav.querySelectorAll("button")] : [];
  const cta = document.getElementById("startBtn"), card = cta && cta.closest(".card");
  const ctaR = box(cta), cx = ctaR ? ctaR.left + ctaR.w / 2 : 0, cy = ctaR ? ctaR.top + ctaR.h / 2 : 0;
  const atCta = ctaR ? document.elementFromPoint(cx, cy) : null;
  return {
    lib: !!window.DawnGameChromeMounted, H: innerHeight, W: innerWidth,
    head: box(head), hudInHead: !!(head && head.querySelector("#hud #waveNum") && head.querySelector("#hpbar") && head.querySelector("#comboNum")),
    lockInHead: !!(head && head.querySelector(".dawn-lock-toggle")),
    nav: box(nav), tabs: tabs.map((b) => ({ t: b.textContent.trim(), ...box(b), cur: b.getAttribute("aria-current") })),
    canvas: box(document.getElementById("game")), cta: ctaR, card: box(card), ctaHit: !!(atCta && (atCta === cta || cta.contains(atCta))),
  };
});
check(geo.lib, "(a) shared Dawn game chrome mounted");
check(geo.head && geo.head.top <= 1 && geo.head.w >= geo.W * 0.95, `(a) header along the top edge, full width (${JSON.stringify(geo.head)})`);
check(geo.hudInHead, "(a) header carries the game HUD (wave, HP bar, combo)");
check(geo.lockInHead, "(a) GAME FOCUS LOCK toggle stays in the header's top HUD row");
check(geo.head && geo.head.h <= geo.H * 0.2, `(a) header stays slim at 360x740 (${geo.head && Math.round(geo.head.h)}px <= 20% of view)`);
check(geo.nav && Math.abs(geo.nav.bottom - geo.H) <= 1 && geo.nav.w >= geo.W * 0.95, `(b) footer tabs along the bottom edge, full width (${JSON.stringify(geo.nav)})`);
check(geo.tabs.length === 2 && geo.tabs[0].t === "出陣" && geo.tabs[1].t === "戰績", `(b) 2 tabs 出陣 / 戰績 (${JSON.stringify(geo.tabs.map((t) => t.t))})`);
check(geo.tabs.length >= 2 && geo.tabs.every((t) => Math.abs(t.top - geo.tabs[0].top) < 2 && t.h >= 44), "(b) tabs on one row, each >= 44px tall");
check(geo.tabs[0] && geo.tabs[0].cur === "page", "(b) 出陣 is the current tab on load");
check(geo.canvas && geo.head && geo.nav && geo.canvas.top >= geo.head.bottom - 1 && geo.canvas.bottom <= geo.nav.top + 1, `(c) stage framed between header and tabs (canvas ${geo.canvas && Math.round(geo.canvas.top)}–${geo.canvas && Math.round(geo.canvas.bottom)})`);
check(geo.cta && geo.card && geo.nav && geo.cta.bottom <= geo.card.bottom && geo.cta.bottom <= geo.nav.top && geo.ctaHit, `(c) start CTA fully visible and tappable (cta ${JSON.stringify(geo.cta)}, card bottom ${geo.card && geo.card.bottom})`);

if (!geo.lib || geo.tabs.length < 2) {
  check(false, "(d)(e) skipped: no footer tabs to drive");
  await browser.close(); if (server) server.close();
  console.log(`\n${fails} check(s) FAILED`); process.exit(1);
}

// (d) mid-round: 戰績 inert, no card over the field
await page.click("#startBtn");
await page.waitForTimeout(400);
const mid = await page.evaluate(() => {
  const r = document.getElementById("dgcTab-records");
  return { dis: r && r.getAttribute("aria-disabled") };
});
check(mid.dis === "true", `(d) mid-round the 戰績 tab is aria-disabled (${mid.dis})`);
await page.click("#dgcTab-records", { force: true });
await page.waitForTimeout(250);
const mid2 = await page.evaluate(() => {
  const st = document.getElementById("stage").getBoundingClientRect();
  const at = document.elementFromPoint(st.left + st.width / 2, st.top + st.height * 0.42);
  return { cards: [...document.querySelectorAll(".screen")].filter((s) => !s.classList.contains("hidden")).map((s) => s.id), at: at ? at.id || at.tagName : null,
    cur: document.querySelector('#dgcTabs [aria-current="page"]')?.getAttribute("data-tab"), live: !!(window.S && S.started && !S.over) };
});
check(mid2.cards.length === 0 && mid2.at === "game" && mid2.cur === "play" && mid2.live, `(d) a mid-round 戰績 tap opens no card; field stays the canvas (${JSON.stringify(mid2)})`);

// (e) a finished run lands in 戰績 with its own numbers
await page.evaluate(() => { S.kills = 23; S.wave = 3; S.bestCombo = 17; S.runTime = 75.4; gameOver(); });
await page.waitForTimeout(900);
const afterOver = await page.evaluate(() => ({ over: !document.getElementById("overScreen").classList.contains("hidden"), dis: document.getElementById("dgcTab-records").getAttribute("aria-disabled") }));
check(afterOver.over && afterOver.dis === "false", `(e) round end shows the record card and frees the 戰績 tab (${JSON.stringify(afterOver)})`);
await page.click("#dgcTab-records");
await page.waitForTimeout(300);
const rec = await page.evaluate(() => ({
  shown: !document.getElementById("recScreen").classList.contains("hidden"), over: !document.getElementById("overScreen").classList.contains("hidden"),
  k: document.getElementById("bKills").textContent, w: document.getElementById("bWave").textContent, c: document.getElementById("bCombo").textContent.replace(/\s+/g, " ").trim(),
  t: document.getElementById("bTime").textContent, line: document.getElementById("recLine").textContent,
  store: JSON.parse(localStorage.getItem("starbreaker-best") || "null"), cur: document.querySelector('#dgcTabs [aria-current="page"]')?.getAttribute("data-tab"),
}));
check(rec.shown && !rec.over && rec.cur === "records", `(e) 戰績 tab opens the records card (${JSON.stringify({ shown: rec.shown, over: rec.over, cur: rec.cur })})`);
check(rec.k === "23" && rec.w === "3" && rec.c === "17 連" && rec.t === "01:15", `(e) printed best = the finished run (${rec.k} / ${rec.w} / ${rec.c} / ${rec.t})`);
check(rec.store && rec.store.kills === 23 && rec.store.wave === 3 && rec.store.combo === 17 && rec.store.time === 75 && rec.store.runs === 1, `(e) stored best = printed (${JSON.stringify(rec.store)})`);
check(/1/.test(rec.line), `(e) run count printed (${rec.line})`);
await page.click("#dgcTab-play");
await page.waitForTimeout(250);
const back = await page.evaluate(() => ({ over: !document.getElementById("overScreen").classList.contains("hidden"), rec: !document.getElementById("recScreen").classList.contains("hidden") }));
check(back.over && !back.rec, `(e) 出陣 tab returns to the record card (${JSON.stringify(back)})`);

const md5 = libBody ? crypto.createHash("md5").update(libBody).digest("hex") : null;
check(md5 === LIB_MD5, `(f) shared lib served byte-identical to the pinned MD5 (${md5})`);
check(errors.length === 0, `(f) no page errors ${JSON.stringify(errors)}`);

await browser.close();
if (server) server.close();
console.log(fails ? `\n${fails} check(s) FAILED` : "\nall game-chrome checks passed");
process.exit(fails ? 1 : 0);
