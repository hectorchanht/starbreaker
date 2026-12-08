// starbreaker — GAME FOCUS LOCK + difficulty doctrine pins (dawn-games listing audit, 2026-12-07).
// Fails if broken, at 390x844 touch (phone):
//   (i)   the lock toggle is on the game surface (top HUD row), >=44px hit, icon >=22px, and its icon / aria-pressed
//         swap on every tap (locked = closed padlock, unlocked = open padlock)
//   (ii)  while locked the surface does not scroll or shift: swipe, wheel and scrollTo leave page + stage still;
//         a wave clear and the next wave's table open NO card or banner over the play surface (centre of the
//         stage stays the canvas; the wave table lives in the HUD)
//   (iii) a round start locks (also after a manual unlock in the previous round); round end releases
//   (iv)  the top difficulty 地獄 HELL changes the named numbers: beast HP, bite, speed, fang-flash timer,
//         beasts per wave, wave heal — and the picker prints exactly those numbers
//   (lib) the page loads the shared Dawn focus lock byte-identical to the pinned MD5; no page errors
// Usage:
//   node tests/focus-lock.mjs                          # the repo's index.html, served locally
//   node tests/focus-lock.mjs --file other.html        # another build (e.g. the pre-fix one, to prove it fails)
//   node tests/focus-lock.mjs --url https://starbreaker.dawnstudio.app/   # the live site
//   --shot out.png saves a 390x844 screenshot mid-round (locked)
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const LIB_URL = "https://dawnstudio.app/lib/dawn-focus-lock/v1/dawn-focus-lock.js";
const LIB_MD5 = "fd113e641c27d4d26cdbea4f57fedc34";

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
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
let libBody = null;
ctx.on("response", async (r) => { if (r.url() === LIB_URL) { try { libBody = await r.body(); } catch {} } });

async function fresh({ freeze = true } = {}) {
  const page = await ctx.newPage();
  if (freeze) await page.addInitScript(() => { window.requestAnimationFrame = () => 0; window.cancelAnimationFrame = () => {}; });
  await page.addInitScript(() => { try { localStorage.removeItem("starbreaker-diff"); } catch {} });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
  await page.goto(url, { waitUntil: "load" });
  return { page, errors };
}
const lockState = (page) => page.evaluate(() => {
  const b = document.querySelector(".dawn-lock-toggle"); if (!b) return null;
  const svg = b.querySelector("svg"); const r = b.getBoundingClientRect(), ir = svg ? svg.getBoundingClientRect() : { width: 0, height: 0 };
  return { state: b.getAttribute("data-state"), icon: svg && svg.getAttribute("data-state"), pressed: b.getAttribute("aria-pressed"),
    w: r.width, h: r.height, iw: ir.width, ih: ir.height, top: r.top, right: r.right, inHud: !!b.closest("#hud"),
    htmlLocked: document.documentElement.classList.contains("dawn-focus-locked"), label: b.getAttribute("aria-label") };
});
const startRound = (page) => page.evaluate(() => { document.getElementById("startBtn").click(); });

// ---------- (i) toggle present, geometry, icon swaps on tap ----------
{
  const { page, errors } = await fresh();
  await startRound(page);
  const a = await lockState(page);
  check(!!a, "lock toggle present on the game surface");
  if (a) {
    check(a.inHud && a.top < 80, `toggle sits in the top HUD row (top=${a.top})`);
    check(a.w >= 44 && a.h >= 44, `hit area >= 44px (${a.w}x${a.h})`);
    check(a.iw >= 22 && a.ih >= 22, `icon >= 22px (${a.iw}x${a.ih})`);
    await page.tap(".dawn-lock-toggle");
    const b = await lockState(page);
    check(a.state === "locked" && b.state === "unlocked", `one tap toggles (${a.state} → ${b.state})`);
    check(b.icon === "unlocked" && b.pressed === "false" && a.icon === "locked" && a.pressed === "true", `icon + aria-pressed show the current state (${a.icon}/${a.pressed} → ${b.icon}/${b.pressed})`);
    check(/點擊鎖定/.test(b.label) && /點擊解鎖/.test(a.label), `label says the current state ("${a.label}" → "${b.label}")`);
    await page.tap(".dawn-lock-toggle");
    const c = await lockState(page);
    check(c.state === "locked" && c.icon === "locked" && c.htmlLocked, "second tap locks again");
  }
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- (ii) locked: the surface does not scroll / shift; nothing pops over it mid-round ----------
{
  const { page, errors } = await fresh();
  await startRound(page);
  const geo = () => page.evaluate(() => { const r = document.getElementById("stage").getBoundingClientRect(), c = document.getElementById("game").getBoundingClientRect();
    return { sx: scrollX, sy: scrollY, st: r.top, sl: r.left, ct: c.top, ch: c.height, de: document.scrollingElement.scrollTop }; });
  const g0 = await geo();
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  await touch("touchStart", 200, 300); for (let i = 1; i <= 8; i++) await touch("touchMove", 200, 300 + i * 40); await touch("touchEnd");
  await touch("touchStart", 200, 600); for (let i = 1; i <= 8; i++) await touch("touchMove", 200, 600 - i * 50); await touch("touchEnd");
  await page.mouse.move(195, 400); await page.mouse.wheel(0, 600);
  await page.evaluate(() => { window.scrollTo(0, 400); document.scrollingElement.scrollTop = 400; });
  await page.waitForTimeout(150);
  const g1 = await geo();
  check(JSON.stringify(g0) === JSON.stringify(g1), `swipe / wheel / scrollTo leave page + stage still (${JSON.stringify(g0)} vs ${JSON.stringify(g1)})`);
  const r = await page.evaluate(() => {
    const st = document.getElementById("stage").getBoundingClientRect(), cx = st.left + st.width / 2, cy = st.top + st.height * 0.42;
    const hitAt = () => { const e = document.elementFromPoint(cx, cy); return e ? (e.id || e.className || e.tagName) : null; };
    const out = { before: hitAt() };
    // wave clear → the next wave: no card, no banner over the play surface
    S.toSpawn = 0; S.enemies = []; S.intermission = 0.01; update(0.05);
    out.wave = S.wave; out.after = hitAt();
    out.screens = [...document.querySelectorAll(".screen")].filter((e) => !e.classList.contains("hidden")).map((e) => e.id);
    const b = document.getElementById("banner");
    out.bannerInHud = !!(b && b.closest("#hud")); out.bannerText = b ? b.textContent : null;
    out.locked = document.querySelector(".dawn-lock-toggle") && document.querySelector(".dawn-lock-toggle").getAttribute("data-state");
    return out;
  });
  check(r.wave === 2 && r.screens.length === 0, `wave clear opens no card mid-round (wave ${r.wave}, open: ${JSON.stringify(r.screens)})`);
  check(r.before === "game" && r.after === "game", `centre of the play surface stays the canvas across the wave change (${r.before} → ${r.after})`);
  check(r.bannerInHud && /WAVE 2/.test(r.bannerText || ""), `next wave's table is printed in the HUD, not over the field ("${r.bannerText}")`);
  check(r.locked === "locked", "still locked after the wave change");
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- (iii) round start locks (even after a manual unlock); round end releases ----------
{
  const { page, errors } = await fresh();
  const pre = await lockState(page);
  await startRound(page);
  const s1 = await lockState(page);
  check(pre && pre.state === "unlocked" && s1 && s1.state === "locked" && s1.htmlLocked, `round start sets locked (${pre && pre.state} → ${s1 && s1.state})`);
  await page.tap(".dawn-lock-toggle").catch(() => {});
  const manual = await lockState(page);
  check(manual && manual.state === "unlocked", "manual unlock mid-round is respected");
  await page.evaluate(() => { S.hp = 1; gameOver(); });
  const end = await lockState(page);
  check(end && end.state === "unlocked" && !end.htmlLocked, "round end (力盡) releases the lock");
  await page.evaluate(() => document.getElementById("retryBtn").click());
  const s2 = await lockState(page);
  check(s2 && s2.state === "locked" && s2.icon === "locked", "the next round start (再戰) locks again and the icon shows locked");
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- (iv) top difficulty 地獄 changes the named numbers ----------
{
  const { page, errors } = await fresh();
  const measure = () => page.evaluate(() => {
    const out = { id: DIFF_ID, desc: document.querySelector("#startScreen .diffdesc") && document.querySelector("#startScreen .diffdesc").textContent };
    document.getElementById("startBtn").click();
    out.count1 = S.toSpawn; out.hpMul = S.waveHpMul; out.banner = document.getElementById("bannerSub").textContent;
    S.toSpawn = 0; S.enemies = []; spawn(); const e = S.enemies[0];
    e.type = ROSTER[2]; e.hp = e.hpMax = Math.round(ROSTER[2].hp * S.waveHpMul); out.oniHp = e.hpMax;
    // speed: one 0.1s step of chase from 5m
    e.x = S.px + 5; e.y = S.py; e.stun = 0; e.kbx = e.kby = 0; const x0 = e.x; update(0.1); out.step = +(x0 - e.x).toFixed(4);
    // telegraph + bite
    e.x = S.px + 0.9; e.y = S.py; e.biteCd = 0; e.state = "chase"; update(0.01); out.tell = +e.windT.toFixed(3);
    const hp0 = S.hp; e.windT = 0.001; update(0.01); out.bite = hp0 - S.hp;
    // wave-clear heal
    S.enemies = []; S.toSpawn = 0; S.hp = 40; S.intermission = 0.01; update(0.05); out.heal = S.hp - 40;
    out.saved = localStorage.getItem("starbreaker-diff");
    return out;
  });
  const n = await measure();
  await page.close();
  const p2 = await fresh();
  await p2.page.evaluate(() => { document.querySelector("#startScreen .diffbtn").click(); document.querySelector("#startScreen .diffbtn").click(); });
  const pick = await p2.page.evaluate(() => { const b = document.querySelector("#startScreen .diffbtn"); const r = b.getBoundingClientRect();
    return { id: DIFF_ID, name: b.textContent, attr: b.getAttribute("data-diff"), h: b.offsetHeight, visible: r.bottom <= innerHeight && r.top >= 0 }; });
  const page2 = p2.page;
  const h = await (async () => { const out = await page2.evaluate(() => {
    const out = { id: DIFF_ID, desc: document.querySelector("#startScreen .diffdesc").textContent };
    document.getElementById("startBtn").click();
    out.count1 = S.toSpawn; out.hpMul = S.waveHpMul; out.banner = document.getElementById("bannerSub").textContent;
    S.toSpawn = 0; S.enemies = []; spawn(); const e = S.enemies[0];
    e.type = ROSTER[2]; e.hp = e.hpMax = Math.round(ROSTER[2].hp * S.waveHpMul); out.oniHp = e.hpMax;
    e.x = S.px + 5; e.y = S.py; e.stun = 0; e.kbx = e.kby = 0; const x0 = e.x; update(0.1); out.step = +(x0 - e.x).toFixed(4);
    e.x = S.px + 0.9; e.y = S.py; e.biteCd = 0; e.state = "chase"; update(0.01); out.tell = +e.windT.toFixed(3);
    const hp0 = S.hp; e.windT = 0.001; update(0.01); out.bite = hp0 - S.hp;
    S.enemies = []; S.toSpawn = 0; S.hp = 40; S.intermission = 0.01; update(0.05); out.heal = S.hp - 40;
    out.saved = localStorage.getItem("starbreaker-diff");
    return out; }); return out; })();
  console.log("      normal:", JSON.stringify(n)); console.log("      hell:  ", JSON.stringify(h));
  check(n.id === "normal" && n.count1 === 10 && n.hpMul === 1 && n.oniHp === 96 && n.tell === 0.5 && n.bite === 12 && n.heal === 8, "尋常 keeps the base numbers (10 beasts, HP ×1, 鬼 96 HP, 0.5s flash, bite 12, heal +8)");
  check(pick.id === "hell" && pick.attr === "hell" && /地獄/.test(pick.name) && pick.h >= 44 && pick.visible, `picker on the start screen reaches 地獄 in two taps, >=44px, on screen at 390x844 (${JSON.stringify(pick)})`);
  check(h.count1 === 15, `地獄 beasts per wave ×1.5 (wave 1: ${h.count1} vs ${n.count1})`);
  check(h.hpMul === 2 && h.oniHp === 192, `地獄 beast HP ×2 (鬼 ${h.oniHp} vs ${n.oniHp})`);
  check(h.bite === 24, `地獄 bite ×2 (${h.bite} vs ${n.bite})`);
  check(Math.abs(h.step - n.step * 1.3) < 1e-3, `地獄 beast speed ×1.3 (${h.step} vs ${n.step} m per 0.1s)`);
  check(h.tell === 0.3, `地獄 fang-flash timer 0.3s (${h.tell} vs ${n.tell})`);
  check(h.heal === 0, `地獄 wave-clear heal ×0 (${h.heal} vs ${n.heal})`);
  check(/HP ×2/.test(h.desc) && /×2/.test(h.desc) && /0\.3s/.test(h.desc) && /×1\.5/.test(h.desc) && /×0/.test(h.desc), `picker prints the applied numbers ("${h.desc}")`);
  check(/HP ×2\.00/.test(h.banner) && /15/.test(h.banner), `HUD wave table prints the 地獄 numbers ("${h.banner}")`);
  check(h.saved === "hell", "the chosen difficulty persists");
  check(errors.length === 0 && p2.errors.length === 0, `no page errors ${JSON.stringify([...errors, ...p2.errors])}`);
  await page2.close();
}

// ---------- (lib) shared lock served byte-identical; screenshot ----------
{
  const { page, errors } = await fresh({ freeze: false });
  await startRound(page);
  await page.waitForTimeout(2500);
  const md5 = libBody ? crypto.createHash("md5").update(libBody).digest("hex") : null;
  check(md5 === LIB_MD5, `shared lib ${LIB_URL} served byte-identical to the pinned MD5 (${md5})`);
  const st = await lockState(page);
  check(st && st.state === "locked", "live loop running: still locked mid-round");
  const shot = opt("--shot"); if (shot) { await page.screenshot({ path: shot }); console.log(`      screenshot → ${shot}`); }
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

await browser.close(); if (server) server.close();
console.log(`\n${fails ? fails + " FAIL" : "focus-lock ok — ALL PASS"}`);
process.exit(fails ? 1 : 0);
