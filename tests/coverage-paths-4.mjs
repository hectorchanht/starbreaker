// starbreaker — coverage burn 4 (2026-12-21): input, persistence and loop paths the other suites leave untested.
// Same harness as coverage-paths-3.mjs: the real index.html in Chromium, rAF frozen, external scripts
// blocked, the game's own globals stepped by hand.
//   1. aiming: mouse drag .005 rad/px, touch drag .007 rad/px, left third + second finger ignored
//   2. attack inputs: Space, canvas click, 破 button (touch + mouse); none fires after the run is over
//   3. one sweep through a horde: every beast takes the same damage, combo +1 per sweep; damage tiers
//   4. 戰績 store: per-field best, corrupt / foreign saves ignored, blocked storage never stops play
//   5. main loop: frame step capped at .05 s, first frame 0, fireflies behind the start card, fx expire
//   6. audio: muted never opens an AudioContext; a browser without WebAudio still plays
//   7. canvas backing store: device pixel ratio capped at 2, follows a resize
//   8. known bugs (reported, not fixed): touchcancel, dash released off the button, Space on a
//      focused button, record card popping over a round restarted within 650 ms
//
//   node tests/coverage-paths-4.mjs [--file x.html] [--strict]
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const here = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const strict = argv.includes("--strict");
const file = path.resolve(opt("--file") || path.join(here, "..", "index.html"));
const root = path.dirname(file);
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  const f = p === "/" ? file : path.join(root, p);
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": f.endsWith(".html") ? "text/html; charset=utf-8" : "application/octet-stream" });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const url = `http://127.0.0.1:${server.address().port}/`;

let fails = 0, bugs = 0;
const check = (cond, msg) => { console.log(`${cond ? "PASS" : "FAIL"}  ${msg}`); if (!cond) fails++; };
const knownBug = (cond, msg) => { console.log(`${cond ? "PASS" : "BUG "}  ${msg}`); if (!cond) bugs++; };
const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 900, height: 700 }, hasTouch: true });
await ctx.route((u) => !u.toString().startsWith(url), (r) => r.abort());
await ctx.addInitScript(() => {
  window.__raf = [];
  window.requestAnimationFrame = (cb) => { window.__raf.push(cb); return window.__raf.length; };
  window.cancelAnimationFrame = () => {};
});

async function fresh(init) {
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
  if (init) await page.addInitScript(init);
  await page.goto(url, { waitUntil: "load" });
  await page.evaluate(() => {
    window.__beast = (typeIdx, dist, angOff) => {
      spawn(); const e = S.enemies[S.enemies.length - 1];
      const tp = ROSTER[typeIdx]; const hp = Math.round(tp.hp * S.waveHpMul);
      const a = S.ang + (angOff || 0);
      Object.assign(e, { type: tp, hp, hpMax: hp, x: S.px + Math.cos(a) * dist, y: S.py + Math.sin(a) * dist, kbx: 0, kby: 0 });
      return e;
    };
    window.__start = () => { document.getElementById("startBtn").click(); S.toSpawn = 0; S.enemies = []; S.intermission = 1e9; };
    window.__clearKeys = () => { for (const k in keys) keys[k] = false; dashHeld = false; stick.active = false; stick.x = 0; stick.y = 0; };
  });
  return { page, errors };
}

// synthetic touches: each finger gets its own identifier, as iOS Safari does
const touchHelper = () => {
  window.__touch = (type, el, id, x, y) => {
    const t = new Touch({ identifier: id, target: el, clientX: x, clientY: y });
    const live = type === "touchend" || type === "touchcancel" ? [] : [t];
    el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, changedTouches: [t], touches: live, targetTouches: live }));
  };
};

// ---------- 1. aiming ----------
{
  const { page, errors } = await fresh(touchHelper);
  const r = await page.evaluate(() => {
    __start(); const out = {}, W = innerWidth;
    const mouse = (type, el, x) => el.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, clientY: 300 }));
    const turned = (fn) => { const a = S.ang; fn(); return S.ang - a; };
    out.hover = turned(() => mouse("mousemove", window, 700));
    out.drag = turned(() => { mouse("mousedown", cv, 400); mouse("mousemove", window, 440); mouse("mousemove", window, 500); });
    out.back = turned(() => mouse("mousemove", window, 400));
    mouse("mouseup", window, 400);
    out.released = turned(() => mouse("mousemove", window, 800));
    const y = 300;
    out.touch = turned(() => { __touch("touchstart", cv, 1, W * .6, y); __touch("touchmove", cv, 1, W * .6 + 50, y); });
    out.second = turned(() => { __touch("touchstart", cv, 2, W * .8, y); __touch("touchmove", cv, 2, W * .8 + 90, y); __touch("touchend", cv, 2, W * .8 + 90, y); });
    out.first = turned(() => __touch("touchmove", cv, 1, W * .6 + 60, y));
    __touch("touchend", cv, 1, 0, y);
    out.left = turned(() => { __touch("touchstart", cv, 3, W * .2, y); __touch("touchmove", cv, 3, W * .2 + 80, y); __touch("touchend", cv, 3, W * .2 + 80, y); });
    out.again = turned(() => { __touch("touchstart", cv, 4, W * .6, y); __touch("touchmove", cv, 4, W * .6 - 100, y); __touch("touchend", cv, 4, 0, y); });
    return out;
  });
  check(near(r.drag, 0.5) && near(r.back, -0.5), `mouse drag turns .005 rad/px, both ways (${r.drag.toFixed(3)}, ${r.back.toFixed(3)})`);
  check(r.hover === 0 && r.released === 0, `the mouse turns only while the button is held (${r.hover}, ${r.released})`);
  check(near(r.touch, 0.35) && near(r.again, -0.7), `touch drag turns .007 rad/px, and again after release (${r.touch.toFixed(3)}, ${r.again.toFixed(3)})`);
  check(r.second === 0 && near(r.first, 0.07), `a second finger neither turns nor steals the first one's drag (${r.second}, ${r.first.toFixed(3)})`);
  check(r.left === 0, `a drag that starts on the left third (stick side) does not turn (${r.left})`);
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- 2. attack inputs ----------
{
  const { page, errors } = await fresh(touchHelper);
  const r = await page.evaluate(() => {
    __start(); const out = {}, btn = document.getElementById("atkBtn");
    const fire = {
      space: () => window.dispatchEvent(new KeyboardEvent("keydown", { code: "Space", cancelable: true })),
      click: () => cv.dispatchEvent(new MouseEvent("click", { bubbles: true })),
      btnTouch: () => __touch("touchstart", btn, 9, 5, 5),
      btnMouse: () => btn.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true })),
    };
    const hit = (fn) => { S.enemies = []; S.combo = 0; S.atkCd = 0; const e = __beast(4, 2, 0), h = e.hp; fn(); return h - e.hp; };
    out.live = Object.fromEntries(Object.entries(fire).map(([k, fn]) => [k, hit(fn)]));
    S.over = true;
    out.over = Object.fromEntries(Object.entries(fire).map(([k, fn]) => [k, hit(fn)]));
    return out;
  });
  check(Object.values(r.live).every((v) => v === 34), `Space, canvas click and the 破 button (touch, mouse) each land one 34 hit (${JSON.stringify(r.live)})`);
  check(Object.values(r.over).every((v) => v === 0), `no input attacks once the run is over (${JSON.stringify(r.over)})`);
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- 3. horde sweep + damage tiers ----------
{
  const { page, errors } = await fresh();
  const r = await page.evaluate(() => {
    __start(); const out = {};
    const sweep = (combo, best = combo) => {
      S.enemies = []; S.pops = []; S.combo = combo; S.bestCombo = best; S.atkCd = 0;
      const es = [-0.8, -0.3, 0.3, 0.8].map((a) => __beast(4, 2, a)), h = es.map((e) => e.hp);
      attack(); return { dealt: es.map((e, i) => h[i] - e.hp), pops: S.pops.map((p) => p.txt), combo: S.combo, best: S.bestCombo };
    };
    out.first = sweep(0); out.tier9 = sweep(9); out.tier19 = sweep(19); out.crit20 = sweep(20); out.keep = sweep(3, 40);
    // four dying beasts in one sweep = four kills
    S.enemies = []; S.kills = 0; S.waveKills = 0; S.combo = 0; S.atkCd = 0;
    [-0.8, -0.3, 0.3, 0.8].forEach((a) => { __beast(0, 2, a).hp = 1; }); attack();
    out.kills = [S.kills, S.waveKills, S.combo];
    return out;
  });
  const all = (x, v) => x.dealt.length === 4 && x.dealt.every((d) => d === v);
  check(all(r.first, 34) && r.first.pops.join() === "34,34,34,34", `one sweep hits all 4 beasts for the printed 34 (${r.first.dealt} / ${r.first.pops})`);
  check(r.first.combo === 1 && r.first.best === 1, `…and counts as one combo step, not four (${r.first.combo})`);
  check(all(r.tier9, 34) && all(r.tier19, 36), `combo bonus steps at 10s only (combo 9: ${r.tier9.dealt[0]}, 19: ${r.tier19.dealt[0]})`);
  check(all(r.crit20, 76) && r.crit20.pops.every((t) => t === "暴 76"), `combo-20 crit = 2 × (34+4) on every beast (${r.crit20.dealt} / ${r.crit20.pops[0]})`);
  check(r.keep.combo === 4 && r.keep.best === 40, `a shorter combo keeps the run's max combo (${r.keep.best})`);
  check(r.kills.join() === "4,4,1", `four beasts felled in one sweep = 4 kills, 4 wave kills, combo 1 (${r.kills})`);
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- 4. 戰績 store ----------
{
  const { page, errors } = await fresh(() => localStorage.clear());
  const r = await page.evaluate(() => {
    const out = {}, txt = (id) => document.getElementById(id).textContent;
    const card = () => ({ k: txt("bKills"), w: txt("bWave"), c: txt("bCombo"), t: txt("bTime"), line: txt("recLine") });
    applyLang("en", true); out.empty = card();
    saveBest({ kills: 50, wave: 3, bestCombo: 9, runTime: 61.9 }); fillRecords(); out.one = card();
    saveBest({ kills: 12, wave: 5, bestCombo: 4, runTime: 30 }); fillRecords(); out.two = card();
    out.stored = JSON.parse(localStorage.getItem(BEST_KEY));
    out.bad = ["{oops", "null", "[]", "7", '{"kills":5}'].map((v) => { localStorage.setItem(BEST_KEY, v); fillRecords(); return txt("bKills") + "|" + (loadBest() === null); });
    localStorage.setItem(BEST_KEY, "{oops"); saveBest({ kills: 8, wave: 2, bestCombo: 3, runTime: 20 });
    out.healed = JSON.parse(localStorage.getItem(BEST_KEY));
    return out;
  });
  check(r.empty.k === "—" && r.empty.t === "—" && /No record yet/.test(r.empty.line), `no runs: dashes + the empty line (${JSON.stringify(r.empty)})`);
  check(r.one.k === "50" && r.one.t === "01:01" && r.one.line === "1 run fought", `first run printed as is (${JSON.stringify(r.one)})`);
  check(JSON.stringify(r.stored) === JSON.stringify({ kills: 50, wave: 5, combo: 9, time: 61, runs: 2 }) && r.two.w === "5" && r.two.line === "2 runs fought",
    `each field keeps its own best; a worse run lowers nothing (${JSON.stringify(r.stored)})`);
  check(r.bad.every((v) => v === "—|true"), `corrupt or foreign saves read as "no record" (${r.bad.join(", ")})`);
  check(r.healed.kills === 8 && r.healed.runs === 1, `the next finished run replaces a corrupt save (${JSON.stringify(r.healed)})`);
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();

  const b = await fresh(() => { Object.defineProperty(window, "localStorage", { get() { throw new DOMException("denied", "SecurityError"); } }); });
  const s = await b.page.evaluate(() => {
    const lang = LANG, diff = DIFF_ID; setDiff("hard"); applyLang("en"); __start(); S.kills = 3; S.hp = 0; gameOver();
    return { lang, diff, after: DIFF_ID, now: LANG, over: S.over, kills: document.getElementById("rKills").textContent };
  });
  check(s.lang === "zh" && s.diff === "normal" && s.after === "hard" && s.now === "en" && s.over && s.kills === "3", `blocked storage: defaults load, settings and a full run still work (${JSON.stringify(s)})`);
  check(b.errors.length === 0, `no page errors ${JSON.stringify(b.errors)}`);
  await b.page.close();
}

// ---------- 5. main loop ----------
{
  const { page, errors } = await fresh();
  const r = await page.evaluate(() => {
    const out = {}, real = Math.random;
    lastT = 0; S.t = 0; S.parts = []; Math.random = () => 0;             // 0 < dt*7 → one firefly per frame
    loop(1000); out.idleFirst = [S.t, S.parts.length]; loop(1040); out.idle = [S.t, S.parts.length, S.parts[0] && S.parts[0].shape, S.runTime];
    Math.random = real;
    __start(); lastT = 0;
    loop(5000); out.first = S.runTime; loop(5016); out.frame = S.runTime; loop(65016); out.gap = S.runTime - out.frame;
    __start(); S.parts = []; S.pops = []; S.gons = [];
    const e = { x: 1, y: 1 }; addPop(e, 5, false); addGon(e, "ドン！"); spawnP({ x: 0, y: 0, h: .1, vx: 1, vy: 0, vh: -1, life: .3 });
    update(.05); update(.05); update(.05); out.ground = [S.parts[0].h, S.parts[0].vh, S.parts[0].x];
    const n = () => [S.parts.length, S.gons.length, S.pops.length].join();
    for (let i = 0; i < 4; i++) update(.05); out.at35 = n();
    for (let i = 0; i < 8; i++) update(.05); out.at75 = n();
    for (let i = 0; i < 3; i++) update(.05); out.at90 = n();
    return out;
  });
  check(r.idleFirst[0] === 0 && r.first === 0, "the first frame advances nothing");
  check(near(r.idle[0], 0.04) && r.idle[1] === 1 && r.idle[2] === "flame" && r.idle[3] === 0, `start card: time and fireflies move, the run clock does not (${JSON.stringify(r.idle)})`);
  check(near(r.frame, 0.016), `a 16 ms frame steps 16 ms (${r.frame})`);
  check(near(r.gap, 0.05), `a 60 s tab-away steps only .05 s (${r.gap.toFixed(3)})`);
  check(r.ground[0] === 0 && r.ground[1] === 0 && near(r.ground[2], 0.15), `a falling particle stops at the ground (${JSON.stringify(r.ground)})`);
  check(r.at35 === "0,1,1" && r.at75 === "0,0,1" && r.at90 === "0,0,0", `effects expire: particle by life, sound word .7 s, damage number .85 s (${r.at35} → ${r.at75} → ${r.at90})`);
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- 6. audio ----------
{
  const { page, errors } = await fresh(() => {
    window.__ac = 0; window.__osc = 0; const Real = window.AudioContext;
    window.AudioContext = class extends Real { constructor() { super(); window.__ac++; } createOscillator() { window.__osc++; return super.createOscillator(); } };
  });
  const r = await page.evaluate(() => {
    const out = {}; muted = true; blip(300, .1); noiseBurst(.05, .1, 500); sHit(true); sDie(); sBite(); out.muted = [__ac, __osc];
    muted = false; blip(300, .1); blip(300, .1); noiseBurst(.05, .1, 500); out.on = [__ac, __osc]; return out;
  });
  check(r.muted.join() === "0,0", `muted sounds open no AudioContext and no oscillator (${r.muted})`);
  check(r.on.join() === "1,2", `sounds share one AudioContext (${r.on})`);
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
  const b = await fresh(() => { window.AudioContext = undefined; window.webkitAudioContext = undefined; });
  const s = await b.page.evaluate(() => { __start(); __beast(0, 2, 0).hp = 1; attack(); S.hp = 0; gameOver(); return [S.kills, S.over]; });
  check(s[0] === 1 && s[1] && b.errors.length === 0, `no WebAudio: start, kill and game over still run (${s} ${JSON.stringify(b.errors)})`);
  await b.page.close();
}

// ---------- 7. canvas backing store ----------
{
  const { page, errors } = await fresh();
  const at = (dpr) => page.evaluate((d) => {
    Object.defineProperty(window, "devicePixelRatio", { value: d, configurable: true }); window.dispatchEvent(new Event("resize"));
    return { ratio: cv.width / cv.clientWidth, w: W === cv.clientWidth, h: H === cv.clientHeight, W };
  }, dpr);
  const a = await at(1), b = await at(3);
  await page.setViewportSize({ width: 500, height: 700 });
  const c = await at(2);
  check(near(a.ratio, 1) && near(b.ratio, 2), `backing store = CSS size × DPR, capped at 2 (${a.ratio}, 3 → ${b.ratio})`);
  check(c.w && c.h && c.W < a.W && near(c.ratio, 2), `a window resize updates the drawing size (${a.W} → ${c.W})`);
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- 8. known bugs: reported, product code untouched ----------
{
  const { page } = await fresh(touchHelper);
  const r = await page.evaluate(() => {
    __start(); __clearKeys(); const out = {}, W = innerWidth;
    const b = stickEl.getBoundingClientRect(), cx = b.left + b.width / 2, cy = b.top + b.height / 2;
    __touch("touchstart", stickEl, 11, cx, cy - 200); __touch("touchcancel", stickEl, 11, cx, cy - 200);
    const y0 = S.py; update(.05); update(.05); out.walked = Math.abs(S.py - y0);
    __clearKeys(); stickId = null;
    __touch("touchstart", cv, 12, W * .6, 300); __touch("touchcancel", cv, 12, W * .6, 300);
    const a0 = S.ang; __touch("touchstart", cv, 13, W * .6, 300); __touch("touchmove", cv, 13, W * .6 + 100, 300); __touch("touchend", cv, 13, 0, 300); out.turn = S.ang - a0;
    turnId = null;
    __touch("touchstart", dashBtn, 14, 5, 5); __touch("touchcancel", dashBtn, 14, 5, 5); out.dashTouch = dashHeld; dashHeld = false;
    dashBtn.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })); cv.dispatchEvent(new MouseEvent("mouseup", { bubbles: true })); out.dashMouse = dashHeld;
    return out;
  });
  knownBug(r.walked === 0, `touchcancel (call, notification, system gesture) releases the stick (player kept walking ${r.walked.toFixed(2)} m)`);
  knownBug(near(r.turn, 0.7), `turning works again after a touchcancel (next 100 px drag turned ${r.turn.toFixed(2)} rad, want 0.70)`);
  knownBug(!r.dashTouch, `touchcancel releases 疾走 (still held=${r.dashTouch})`);
  knownBug(!r.dashMouse, `mouse released off the 疾走 button ends the dash (still held=${r.dashMouse})`);
  await page.close();
}
for (const key of ["Enter", "Space"]) {
  const { page } = await fresh();
  await page.focus("#startBtn"); await page.keyboard.press(key);
  const started = await page.evaluate(() => S.started);
  const msg = `${key} on the focused 出陣 button starts the run (started=${started})`;
  if (key === "Enter") check(started, msg); else knownBug(started, msg);
  await page.close();
}
{
  // stand-in for the shared footer-tab lib: same mount contract the page uses
  const { page } = await fresh(() => {
    window.DawnGameChrome = { mount(el, o) { let at = o.active; window.__tab = (k) => { if (o.onTab(k) !== false) at = k; }; return { active: () => at, setActive: (k) => { at = k; }, relabel() {} }; } };
  });
  await page.evaluate(() => { __start(); S.hp = 0; gameOver(); __tab("records"); document.getElementById("recPlayBtn").click(); });
  await page.waitForTimeout(900);
  const r = await page.evaluate(() => ({ live: roundLive(), card: !document.getElementById("overScreen").classList.contains("hidden") }));
  check(r.live, "力盡 → 戰績 tab → 出陣 starts a live round");
  knownBug(!r.card, `the old run's record card stays closed when that takes under 650 ms (card over the live round=${r.card})`);
  await page.close();
}

await browser.close();
server.close();
console.log(`\n${fails ? fails + " FAIL" : "ALL PASS"}${bugs ? ` · ${bugs} KNOWN-BUG` : ""}`);
process.exit(fails || (strict && bugs) ? 1 : 0);
