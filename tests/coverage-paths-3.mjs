// starbreaker — coverage burn 3 (2026-12-14): beast-side code paths the other suites leave untested.
// Same harness as coverage-paths.mjs: the real index.html in Chromium, rAF frozen, external scripts
// blocked, the game's own globals stepped by hand.
//   1. pickType: roster weights 3/3/2/2(/1) drive the spawn mix; 玉藻前 only from wave 5
//   2. spawn(): ring 13–18 m round the player, HP = round(roster HP × wave multiplier), starts chasing
//   3. chase speed per beast type = roster spd × difficulty spd (all five types)
//   4. attack signatures: lunge distance per sig, 天狗 hop, 鬼 extra screen shake
//   5. bite cooldown 1.1 s: a beast in reach cannot bite twice inside cooldown + telegraph
//   6. stagger: a stunned beast neither moves nor bites
//   7. separation: two overlapping beasts are pushed apart to (size+size)×.42
//   8. wave clear: next wave waits 1.2 s the first time, 2.2 s after that
//   9. record screen: over-line branch by wave (≥6 / 3–5 / <3), 地獄 tip prints 0.3 s,
//      count-up lands on the final numbers, language switch re-renders the record line
//
//   node tests/coverage-paths-3.mjs [--file x.html] [--strict]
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

// ---------- 1. pickType weights ----------
{
  const { page, errors } = await fresh();
  const r = await page.evaluate(() => {
    const real = Math.random, out = {};
    // deterministic: x = r × total, walk the pool subtracting weights; x<=0 picks
    const at = (wave, rv) => { Math.random = () => rv; const n = pickType(wave).name; Math.random = real; return n; };
    out.w1 = [0, 0.29, 0.31, 0.59, 0.61, 0.79, 0.81, 0.999].map((v) => at(1, v));        // total 10
    out.w5 = [0.27, 0.28, 0.54, 0.55, 0.72, 0.73, 0.90, 0.91, 0.999].map((v) => at(5, v)); // total 11
    // empirical mix over 20 000 rolls
    const tally = (wave) => { const t = {}; for (let i = 0; i < 20000; i++) { const n = pickType(wave).name; t[n] = (t[n] || 0) + 1; } return t; };
    out.mix4 = tally(4); out.mix9 = tally(9);
    return out;
  });
  check(JSON.stringify(r.w1) === JSON.stringify(["化貓", "化貓", "河童", "河童", "鬼", "鬼", "天狗", "天狗"]),
    `wave 1 weights 3/3/2/2 map the roll onto 化貓/河童/鬼/天狗 at 0.3/0.6/0.8 (${r.w1.join(",")})`);
  check(JSON.stringify(r.w5) === JSON.stringify(["化貓", "河童", "河童", "鬼", "鬼", "天狗", "天狗", "玉藻前", "玉藻前"]),
    `wave 5 adds 玉藻前 at weight 1 (last 1/11 of the roll) (${r.w5.join(",")})`);
  const share = (t, n) => (t[n] || 0) / 20000;
  check(!r.mix4["玉藻前"] && Math.abs(share(r.mix4, "化貓") - 0.3) < 0.02 && Math.abs(share(r.mix4, "天狗") - 0.2) < 0.02,
    `wave 4 mix ≈ 30/30/20/20 %, no 玉藻前 (${JSON.stringify(r.mix4)})`);
  check(Math.abs(share(r.mix9, "玉藻前") - 1 / 11) < 0.015, `wave 9 玉藻前 ≈ 1/11 of spawns (${JSON.stringify(r.mix9)})`);
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- 2. spawn ring ----------
{
  const { page, errors } = await fresh();
  const r = await page.evaluate(() => {
    __start(); S.px = 5; S.py = -3; S.wave = 4; S.waveHpMul = waveHp(4);
    let minD = 1e9, maxD = 0, hpOk = true, chase = true;
    for (let i = 0; i < 400; i++) {
      spawn(); const e = S.enemies.pop(); const d = Math.hypot(e.x - S.px, e.y - S.py);
      minD = Math.min(minD, d); maxD = Math.max(maxD, d);
      if (e.hp !== Math.round(e.type.hp * S.waveHpMul) || e.hpMax !== e.hp) hpOk = false;
      if (e.state !== "chase" || e.dead) chase = false;
    }
    return { minD, maxD, hpOk, chase, mul: S.waveHpMul };
  });
  check(r.minD >= 13 - 1e-9 && r.maxD <= 18 + 1e-9 && r.maxD - r.minD > 4, `beasts spawn 13–18 m from the player, wherever the player stands (${r.minD.toFixed(2)}–${r.maxD.toFixed(2)} m)`);
  check(r.hpOk, `spawned HP = hpMax = round(roster HP × wave-4 mul ${r.mul})`);
  check(r.chase, "spawned beasts start alive and chasing");
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- 3. chase speed per type ----------
{
  const { page, errors } = await fresh();
  const r = await page.evaluate(() => {
    __start(); __clearKeys(); S.px = 0; S.py = 0; S.ang = -Math.PI / 2;
    return ROSTER.map((tp, i) => {
      S.enemies = []; const e = __beast(i, 10, 0); const d0 = Math.hypot(e.x, e.y);
      for (let k = 0; k < 10; k++) update(0.05);
      return { name: tp.name, spd: tp.spd, got: (d0 - Math.hypot(e.x, e.y)) / 0.5 };
    });
  });
  const bad = r.filter((x) => !near(x.got, x.spd, 1e-6));
  check(bad.length === 0, `every beast type closes at its roster speed (${r.map((x) => `${x.name} ${x.got.toFixed(2)}`).join(", ")})`);
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- 4. attack signatures ----------
{
  const { page, errors } = await fresh();
  const r = await page.evaluate(() => {
    __start(); __clearKeys();
    return ROSTER.map((tp, i) => {
      S.px = 0; S.py = 0; S.ang = -Math.PI / 2; S.hp = 100; S.enemies = []; S.trauma = 0;
      const e = __beast(i, 1.2, 0); e.state = "wind"; e.windT = 0.001;
      const d0 = Math.hypot(e.x - S.px, e.y - S.py);
      update(0.01);
      return { sig: tp.sig, lunge: d0 - Math.hypot(e.x - S.px, e.y - S.py), hopT: e.hopT || 0, trauma: S.trauma, lost: 100 - S.hp, bite: tp.bite, cd: e.biteCd };
    });
  });
  const want = { pounce: 0.55, splash: 0.3, slam: 0.22, claw: 0.5, breath: 0.08 };
  // the frame's trauma decay (.016) runs before the bite adds +.45 (+.3 for slam)
  check(r.every((x) => near(x.lunge, want[x.sig], 1e-6)), `lunge distance per signature (${r.map((x) => `${x.sig} ${x.lunge.toFixed(2)}`).join(", ")})`);
  check(r.find((x) => x.sig === "claw").hopT > 0.29 && r.filter((x) => x.sig !== "claw").every((x) => !x.hopT), `only 天狗 claw hops (hopT ${r.find((x) => x.sig === "claw").hopT.toFixed(2)})`);
  const slam = r.find((x) => x.sig === "slam"), cat = r.find((x) => x.sig === "pounce");
  check(near(slam.trauma - cat.trauma, 0.3, 1e-9), `鬼 slam adds +.3 screen shake over the plain bite (${slam.trauma.toFixed(2)} vs ${cat.trauma.toFixed(2)})`);
  check(r.every((x) => x.lost === x.bite && near(x.cd, 1.1)), `each bite costs the roster bite and arms a 1.1 s cooldown (${r.map((x) => x.lost).join(",")})`);
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- 5. bite cooldown ----------
{
  const { page, errors } = await fresh();
  const r = await page.evaluate(() => {
    __start(); __clearKeys(); S.px = 0; S.py = 0; S.ang = -Math.PI / 2; S.hp = 100;
    const e = __beast(0, 0.5, 0); const bites = [];
    let last = S.hp;
    for (let k = 0; k < 300; k++) {           // 3 s at 10 ms; hold the beast in reach (no lunge drift)
      e.x = S.px + 0.5; e.y = S.py; update(0.01);
      if (S.hp < last) { bites.push(+(k * 0.01 + 0.01).toFixed(2)); last = S.hp; }
    }
    return { bites };
  });
  const gaps = r.bites.slice(1).map((t, i) => +(t - r.bites[i]).toFixed(2));
  // first bite after the 0.5 s telegraph; then 1.1 s cooldown + 0.5 s telegraph = 1.6 s apart
  check(r.bites.length === 2 && near(r.bites[0], 0.51, 0.015) && gaps.every((g) => near(g, 1.6, 0.025)),
    `a beast held in reach bites at 0.5 s, then every 1.6 s (1.1 cooldown + 0.5 flash) (bites at ${JSON.stringify(r.bites)})`);
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- 6. stagger freezes the beast ----------
{
  const { page, errors } = await fresh();
  const r = await page.evaluate(() => {
    __start(); __clearKeys(); S.px = 0; S.py = 0; S.ang = -Math.PI / 2; S.hp = 100;
    const far = __beast(2, 6, 0); far.stun = 0.3; const x0 = far.x, y0 = far.y;
    const close = __beast(0, 0.6, Math.PI); close.state = "wind"; close.windT = 0.01; close.stun = 0.3;
    for (let k = 0; k < 25; k++) update(0.01);    // 0.25 s, still stunned
    const during = { moved: Math.hypot(far.x - x0, far.y - y0), hp: S.hp };
    for (let k = 0; k < 10; k++) update(0.01);    // stun over
    return { during, after: Math.hypot(far.x - x0, far.y - y0) };
  });
  check(r.during.moved < 1e-9 && r.during.hp === 100, `a stunned beast neither moves nor bites (moved ${r.during.moved}, hp ${r.during.hp})`);
  check(r.after > 0.05, `it chases again once the stagger ends (+${r.after.toFixed(2)} m)`);
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- 7. separation ----------
{
  const { page, errors } = await fresh();
  const r = await page.evaluate(() => {
    __start(); __clearKeys(); S.px = 0; S.py = 0; S.ang = -Math.PI / 2;
    const a = __beast(2, 8, 0), b = __beast(2, 8, 0);   // two 鬼 nearly on top of each other
    b.x = a.x + 0.1; a.stun = b.stun = 1;               // stunned: only separation moves them
    update(0.01);
    const one = Math.hypot(a.x - b.x, a.y - b.y);
    const c = __beast(4, 8, 1); c.dead = true; c.x = a.x; c.y = a.y; c.stun = 1;  // a falling body is not pushed
    const cx = c.x; update(0.01);
    return { one, min: (1.55 + 1.55) * 0.42, deadMoved: Math.abs(c.x - cx) };
  });
  check(near(r.one, r.min, 1e-9), `two overlapping 鬼 are pushed apart to (1.55+1.55)×.42 = ${r.min.toFixed(3)} m in one frame (${r.one.toFixed(3)})`);
  check(r.deadMoved < 1e-9, `a dead beast is not part of the push (${r.deadMoved})`);
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- 8. wave-clear intermission ----------
{
  const { page, errors } = await fresh();
  const r = await page.evaluate(() => {
    document.getElementById("startBtn").click(); S.toSpawn = 0; S.enemies = [];
    const waitFor = (w) => { let t = 0; while (S.wave < w && t < 10) { update(0.01); t += 0.01; } return +t.toFixed(2); };
    const t1 = waitFor(2); S.toSpawn = 0; S.enemies = [];
    const t2 = waitFor(3); S.toSpawn = 0; S.enemies = [];
    const t3 = waitFor(4);
    return { t1, t2, t3, wave: S.wave };
  });
  check(near(r.t1, 1.2, 0.015), `first wave clear: wave 2 starts 1.2 s after the field empties (${r.t1})`);
  check(near(r.t2, 2.2, 0.015) && near(r.t3, 2.2, 0.015), `later wave clears wait 2.2 s (${r.t2}, ${r.t3})`);
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- 9. record screen ----------
async function overAt(wave, diff, kills, best) {
  // the context's localStorage is shared across pages: reset language + difficulty before the game reads them
  const { page, errors } = await fresh(`localStorage.removeItem("starbreaker-lang"); localStorage.removeItem("starbreaker-diff");${diff ? ` localStorage.setItem("starbreaker-diff", ${JSON.stringify(diff)});` : ""}`);
  await page.evaluate(([w, k, c]) => { __start(); S.wave = w; S.kills = k; S.bestCombo = c; S.hp = 1; gameOver(); }, [wave, kills, best]);
  await page.waitForTimeout(800);   // record card opens after 650 ms
  const r = await page.evaluate(() => {
    const cu = window.__raf.filter((cb) => cb.name === "countUp");
    return { line: document.getElementById("overLine").textContent, open: !document.getElementById("overScreen").classList.contains("hidden"), kills: document.getElementById("rKills").textContent, countUps: cu.length };
  });
  return { page, errors, r };
}
{
  const a = await overAt(6, null, 77, 21);
  check(/第 6 波/.test(a.r.line) && /77/.test(a.r.line), `wave ≥6 prints the 其名入冊 line with wave + kills ("${a.r.line}")`);
  // count-up: drive the queued countUp frame with a timestamp past its 800 ms window
  const cu = await a.page.evaluate(async () => {
    const t0 = performance.now(); await new Promise((r) => setTimeout(r, 0));
    let n = 0, cb; while ((cb = window.__raf.find((x) => x.name === "countUp")) && n < 5) { window.__raf = window.__raf.filter((x) => x !== cb); cb(t0 + 10000); n++; }
    return { kills: document.getElementById("rKills").textContent, combo: document.getElementById("rCombo").textContent.trim() };
  });
  check(cu.kills === "77" && /^21\b/.test(cu.combo), `record count-up lands on the final kills / best combo (${JSON.stringify(cu)})`);
  const en = await a.page.evaluate(() => { applyLang("en"); return document.getElementById("overLine").textContent; });
  check(/wave 6/.test(en) && /77 kills/.test(en), `language switch on the record screen re-renders the line ("${en}")`);
  check(a.errors.length === 0, `no page errors ${JSON.stringify(a.errors)}`);
  await a.page.close();

  const b = await overAt(3, null, 31, 12);
  check(/討伐 31 頭/.test(b.r.line) && /12/.test(b.r.line), `wave 3 boundary prints the 星墜於野 line ("${b.r.line}")`);
  await b.page.close();

  const c = await overAt(2, "hell", 5, 3);
  check(/0\.3 秒/.test(c.r.line) && !/0\.5/.test(c.r.line), `地獄 first-sortie tip prints the 0.3 s flash, not 0.5 ("${c.r.line}")`);
  const cEn = await c.page.evaluate(() => { applyLang("en"); return document.getElementById("overLine").textContent; });
  check(/0\.3s/.test(cEn) && !/0\.5/.test(cEn), `…and keeps 0.3 s after a language switch ("${cEn}")`);
  check(c.errors.length === 0, `no page errors ${JSON.stringify(c.errors)}`);
  await c.page.close();
}

await browser.close();
server.close();
console.log(`\n${fails ? fails + " FAIL" : "ALL PASS"}${bugs ? ` · ${bugs} KNOWN-BUG` : ""}`);
process.exit(fails || (strict && bugs) ? 1 : 0);
