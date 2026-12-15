// starbreaker — coverage burn 2 (2026-12-09): the code paths gameplay.mjs / focus-lock.mjs / screen-first.mjs
// leave untested. Same harness as gameplay.mjs: the real index.html in Chromium, rAF frozen, external scripts
// blocked, the game's own globals stepped by hand.
//   1. movement: walk speed, dash ×1.7, diagonal not faster, arena wall ±17, arrow-key turn rate
//   2. virtual stick: drag past the rim clamps to full tilt, release stops the player
//   3. hit-stop freezes the world; a hit pushes the beast back and staggers it
//   4. HUD: 殘獸 count skips dead beasts, low-HP bar at <=30, HP text rounds up, combo glow at 10
//   5. 修羅 (hard) difficulty: every multiplier in its table is what the game applies
//   6. difficulty is locked during a live round, free again after the run ends
//   7. sound toggle label survives a language switch
//   8. render(): every beast type × state, every particle shape, near / behind / far — no throw
//   9. DAWN TESTER UNLOCK: code is trimmed + case-folded, wrong code refused, pack buttons relabelled and restored
//
//   node tests/coverage-paths.mjs [--file x.html] [--strict]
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

// ---------- 1. movement ----------
{
  const { page, errors } = await fresh();
  const r = await page.evaluate(() => {
    __start(); const out = {};
    const walk = (codes, secs) => { __clearKeys(); S.px = 0; S.py = 0; S.ang = -Math.PI / 2; codes.forEach((c) => (keys[c] = true));
      for (let i = 0; i < secs * 20; i++) update(0.05); __clearKeys(); return { x: S.px, y: S.py, d: Math.hypot(S.px, S.py) }; };
    out.w = walk(["KeyW"], 1);
    out.s = walk(["KeyS"], 1);
    out.dash = walk(["KeyW", "ShiftLeft"], 1);
    out.diag = walk(["KeyW", "KeyD"], 1);
    out.wall = walk(["KeyW"], 6);              // 25.8 m of walking into the north wall
    __clearKeys(); S.ang = 0; keys.ArrowRight = true; for (let i = 0; i < 20; i++) update(0.05); __clearKeys();
    out.turn = S.ang;
    __clearKeys(); S.px = 0; S.py = 0; S.ang = -Math.PI / 2; dashHeld = true; keys.KeyW = true;
    for (let i = 0; i < 20; i++) update(0.05); __clearKeys(); out.dashBtn = Math.hypot(S.px, S.py);
    return out;
  });
  check(near(r.w.y, -4.3) && near(r.w.x, 0), `W walks 4.3 m/s along the facing (${r.w.x.toFixed(3)}, ${r.w.y.toFixed(3)})`);
  check(near(r.s.y, 4.3), `S walks backwards at the same speed (${r.s.y.toFixed(3)})`);
  check(near(r.dash.d, 7.3), `Shift dash = 7.3 m/s (${r.dash.d.toFixed(3)})`);
  check(near(r.dashBtn, 7.3), `疾走 button dash = 7.3 m/s (${r.dashBtn.toFixed(3)})`);
  check(near(r.diag.d, 4.3), `diagonal W+D is not faster than straight (${r.diag.d.toFixed(3)} m)`);
  check(r.diag.x > 0 && r.diag.y < 0, `W+D goes forward-right (${r.diag.x.toFixed(2)}, ${r.diag.y.toFixed(2)})`);
  check(r.wall.y === -17, `arena wall stops the player at ±17 (y=${r.wall.y})`);
  check(near(r.turn, 2.4), `→ turns 2.4 rad/s (${r.turn.toFixed(3)})`);
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- 2. virtual stick ----------
{
  const { page, errors } = await fresh();
  const r = await page.evaluate(() => {
    __start(); __clearKeys(); S.px = 0; S.py = 0; S.ang = -Math.PI / 2;
    const el = document.getElementById("stick"); el.style.display = "block";
    const rc = el.getBoundingClientRect(), cx = rc.left + rc.width / 2, cy = rc.top + rc.height / 2;
    const T = (x, y) => new Touch({ identifier: 7, target: el, clientX: x, clientY: y });
    el.dispatchEvent(new TouchEvent("touchstart", { changedTouches: [T(cx, cy - 500)], touches: [T(cx, cy - 500)], bubbles: true, cancelable: true }));
    const tilt = { x: stick.x, y: stick.y, active: stick.active, knob: document.getElementById("stickKnob").style.transform };
    for (let i = 0; i < 20; i++) update(0.05);
    const moved = { x: S.px, y: S.py };
    window.dispatchEvent(new TouchEvent("touchend", { changedTouches: [T(cx, cy - 500)], bubbles: true }));
    const after = { x: stick.x, y: stick.y, active: stick.active, knob: document.getElementById("stickKnob").style.transform };
    const p0 = S.py; for (let i = 0; i < 10; i++) update(0.05);
    return { w: rc.width, tilt, moved, after, drift: Math.abs(S.py - p0) };
  });
  check(r.w > 0, `stick has a size (${r.w}px)`);
  check(r.tilt.active && near(r.tilt.x, 0) && near(r.tilt.y, -1), `drag far past the rim clamps to full tilt (${JSON.stringify(r.tilt)})`);
  check(near(r.moved.y, -4.3, 1e-3), `full-tilt stick walks at 4.3 m/s, same as W (${r.moved.y.toFixed(3)})`);
  check(!r.after.active && r.after.x === 0 && r.after.y === 0 && /-50%,\s*-50%/.test(r.after.knob), `release recentres the knob and zeroes the stick (${JSON.stringify(r.after)})`);
  check(r.drift === 0, `no drift after release (${r.drift})`);
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- 3. hit-stop, knockback, stagger ----------
{
  const { page, errors } = await fresh();
  const r = await page.evaluate(() => {
    __start(); __clearKeys(); const out = {};
    const oni = __beast(2, 2.5, 0); const d0 = Math.hypot(oni.x - S.px, oni.y - S.py);
    S.atkCd = 0; attack();
    out.hitstop = S.hitstop; out.stun = oni.stun;
    const frozen = { x: oni.x, y: oni.y, cd: S.atkCd, t: S.runTime };
    update(0.02);  // inside the .05s hit-stop
    out.frozen = oni.x === frozen.x && oni.y === frozen.y && S.atkCd === frozen.cd;
    out.clockRuns = S.runTime > frozen.t;
    S.hitstop = 0; for (let i = 0; i < 4; i++) update(0.02);  // .08s: knockback, still staggered (.15s)
    out.pushed = Math.hypot(oni.x - S.px, oni.y - S.py) - d0;
    out.stillStunned = oni.stun > 0;
    // a crit staggers longer
    S.enemies = []; S.combo = 10; S.comboT = 2; S.atkCd = 0; S.hitstop = 0;
    const big = __beast(4, 2.5, 0); attack(); out.critStop = S.hitstop; out.critStun = big.stun; out.bigAlive = !big.dead;  // 玉藻前 survives a 72 crit
    return out;
  });
  check(near(r.hitstop, 0.05) && near(r.critStop, 0.09), `hit-stop .05s, crit .09s (${r.hitstop}, ${r.critStop})`);
  check(r.frozen, "world (beasts, attack cooldown) is frozen during hit-stop");
  check(r.clockRuns, "run clock still counts during hit-stop");
  check(r.pushed > 0.2, `a landed hit knocks the beast away (+${r.pushed.toFixed(2)} m)`);
  check(near(r.stun, 0.15) && near(r.critStun, 0.26) && r.bigAlive && r.stillStunned, `stagger .15s, crit .26s (${r.stun}, ${r.critStun})`);
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- 4. HUD truth ----------
{
  const { page, errors } = await fresh();
  const r = await page.evaluate(() => {
    __start(); const out = {}; const $ = (id) => document.getElementById(id);
    S.toSpawn = 3; const a = __beast(0, 8, 0), b = __beast(1, 8, 1); __beast(2, 8, 2); b.dead = true; syncHud();
    out.left = $("leftNum").textContent;
    S.hp = 31; syncHud(); out.low31 = $("hpbar").className;
    S.hp = 30; syncHud(); out.low30 = $("hpbar").className; out.w30 = $("hpbar").style.width;
    S.hp = 41.2; syncHud(); out.frac = $("hptext").textContent;
    S.combo = 9; syncHud(); out.hot9 = $("combo").classList.contains("hot");
    S.combo = 10; syncHud(); out.hot10 = $("combo").classList.contains("hot");
    S.runTime = 3725; syncHud(); out.time = $("timePill").textContent;
    return out;
  });
  check(r.left === "5", `殘獸 = still to spawn + living beasts, dead ones excluded (3 + 2 = ${r.left})`);
  check(r.low31 === "" && r.low30 === "low" && r.w30 === "30%", `HP bar turns red at 30, not 31 (${JSON.stringify([r.low31, r.low30, r.w30])})`);
  check(r.frac === "命 42 / 100", `HP text rounds up a fractional HP (${r.frac})`);
  check(!r.hot9 && r.hot10, "combo glows from 10");
  check(r.time === "62:05", `run time past an hour stays mm:ss (${r.time})`);
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- 5. 修羅 hard difficulty: table = applied ----------
{
  const { page, errors } = await fresh(() => { try { localStorage.setItem("starbreaker-diff", "hard"); } catch (e) {} });
  const r = await page.evaluate(() => {
    const out = { id: DIFF_ID, desc: document.querySelector(".diffdesc") && document.querySelector(".diffdesc").textContent };
    __start(); __clearKeys();
    out.count1 = waveCount(1); out.hpMul = S.waveHpMul; out.banner = document.getElementById("bannerSub").textContent;
    const oni = __beast(2, 0.9, 0); out.oniHp = oni.hpMax;
    update(0.01); out.tell = oni.windT;  // set this frame, not yet ticked
    const hp0 = S.hp; for (let i = 0; i < 10; i++) update(0.05); out.bite = hp0 - S.hp;
    S.enemies = []; const cat = __beast(0, 10, 0); const d0 = Math.hypot(cat.x - S.px, cat.y - S.py);
    update(0.1); out.step = +(d0 - Math.hypot(cat.x - S.px, cat.y - S.py)).toFixed(4); out.catSpd = cat.type.spd;
    S.enemies = []; S.hp = 50; out.heal = waveHeal();
    return out;
  });
  check(r.id === "hard", `saved 修羅 is picked up at load (${r.id})`);
  check(r.count1 === 13, `修羅 beasts ×1.25: wave 1 = round(12.5) = ${r.count1}`);
  check(r.hpMul === 1.4 && r.oniHp === 134, `修羅 HP ×1.4 (mul ${r.hpMul}, 鬼 ${r.oniHp} = round(96×1.4))`);
  check(r.banner === "WAVE 1 — 獸 13 頭 · HP ×1.40", `HUD wave table prints the 修羅 numbers ("${r.banner}")`);
  check(near(r.tell, 0.4), `修羅 fang flash .4s (${r.tell})`);
  check(r.bite === 18, `修羅 bite ×1.5 (鬼 ${r.bite} = 12×1.5)`);
  check(near(r.step, +(r.catSpd * 1.15 * 0.1).toFixed(4), 1e-3), `修羅 beast speed ×1.15 (${r.step} m per .1s)`);
  check(r.heal === 4, `修羅 wave-clear heal ×.5 (wave 1: ${r.heal} = round(8×.5))`);
  check(/×1\.4 .*×1\.5 .*×1\.15 .*0\.4s .*×1\.25 .*×0\.5$/.test(r.desc || ""), `picker prints the applied 修羅 numbers ("${r.desc}")`);
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- 6. difficulty locked mid-round ----------
{
  const { page, errors } = await fresh(() => { try { localStorage.removeItem("starbreaker-diff"); } catch (e) {} });
  const r = await page.evaluate(() => {
    __start(); const out = { start: DIFF_ID };
    setDiff("hell"); out.mid = DIFF_ID; out.midSaved = localStorage.getItem("starbreaker-diff"); out.midCount = waveCount(1);
    S.hp = 0; gameOver(); setDiff("hell"); out.after = DIFF_ID;
    setDiff("nope"); out.bad = DIFF_ID;
    return out;
  });
  check(r.start === "normal" && r.mid === "normal" && r.midSaved === null && r.midCount === 10, `a live round keeps its difficulty (${JSON.stringify(r)})`);
  check(r.after === "hell", "difficulty can change once the run is over");
  check(r.bad === "hell", "an unknown difficulty id is ignored");
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- 7. sound toggle ----------
{
  const { page, errors } = await fresh();
  const r = await page.evaluate(() => {
    const b = document.getElementById("muteBtn"); const out = { on: b.textContent };
    b.click(); out.off = b.textContent; out.muted = muted;
    applyLang("en"); out.offEn = b.textContent;
    b.click(); out.onEn = b.textContent;
    return out;
  });
  check(r.muted && r.on !== r.off, `音 toggle flips (${r.on} → ${r.off})`);
  check(/off/i.test(r.offEn) && /on/i.test(r.onEn), `muted state survives a language switch (${r.offEn} → ${r.onEn})`);
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- 8. render smoke ----------
{
  const { page, errors } = await fresh();
  const r = await page.evaluate(() => {
    __start(); const thrown = [];
    const shapes = ["spark", "ring", "drop", "flame", "feather", "shard", "star"];
    const states = [{ state: "chase" }, { state: "wind", windT: .2 }, { stun: .1 }, { flash: .1 }, { hopT: .2 }, { dead: true, dieT: .25 }, { lungeT: .1 }];
    for (let t = 0; t < ROSTER.length; t++) for (const st of states) for (const [d, off] of [[0.3, 0], [2, 0.3], [6, -0.4], [3, Math.PI], [40, 0]]) {
      S.enemies = []; S.parts = []; S.pops = []; S.gons = [];
      const e = __beast(t, d, off); Object.assign(e, st);
      for (const sh of shapes) spawnP({ x: e.x, y: e.y, vx: 0, vy: 0, life: 1, col: "#fff", shape: sh, rot: 0, vr: 0 });
      burst(e.x, e.y, "#f00", 3); addPop(e, 34, true); addGon(e, "ドン！"); addGon(null, "バキッ！");
      S.slashT = .1; S.hurtT = .2; S.trauma = .8; S.combo = 12;
      try { render(); } catch (err) { thrown.push(`${ROSTER[t].name}/${JSON.stringify(st)}/${d}: ${err}`); }
    }
    // idle / record-screen branch of the loop
    S.over = true; let loopErr = null; try { for (let i = 1; i < 5; i++) loop(i * 16); } catch (err) { loopErr = String(err); }
    return { thrown, loopErr, combos: ROSTER.length * states.length * 5 };
  });
  check(r.thrown.length === 0, `render() draws ${r.combos} beast × state × distance cases with every particle shape (${JSON.stringify(r.thrown.slice(0, 3))})`);
  check(r.loopErr === null, `loop keeps the field alive behind the record screen (${r.loopErr})`);
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- 9. DAWN TESTER UNLOCK ----------
{
  const { page, errors } = await fresh(() => { try { localStorage.removeItem("dawn-tester-unlock"); localStorage.removeItem("starbreaker-lang"); } catch (e) {} });
  await page.waitForTimeout(700);
  const r = await page.evaluate(async () => {
    const out = {}; const tick = () => new Promise((res) => setTimeout(res, 50));
    const buy = document.createElement("button"); buy.setAttribute("data-pack-buy", "1"); buy.textContent = "HK$8"; document.body.appendChild(buy);
    await tick();
    out.mounted = !!document.getElementById("dawnRedeem");
    out.api = typeof window.dawnTesterUnlocked === "function" && window.dawnTesterUnlocked() === false;
    let fired = null; document.addEventListener("dawn-tester-change", (e) => (fired = e.detail.unlocked));
    const redeem = (v) => { document.getElementById("dawnRedeemInput").value = v; document.getElementById("dawnRedeemBtn").click(); };
    redeem("dawn111"); out.bad = { flag: localStorage.getItem("dawn-tester-unlock"), msg: (document.getElementById("dawnRedeemMsg") || {}).className };
    redeem("  dawn222 "); await tick();
    out.good = { flag: localStorage.getItem("dawn-tester-unlock"), fired, api: window.dawnTesterUnlocked(), buy: buy.textContent, mark: buy.getAttribute("data-dawn-tester") };
    const late = document.createElement("button"); late.setAttribute("data-pack-buy", "2"); late.textContent = "HK$38"; document.body.appendChild(late);
    await tick(); out.late = late.textContent;
    document.getElementById("dawnRedeemClear").click(); await tick();
    out.cleared = { flag: localStorage.getItem("dawn-tester-unlock"), fired, buy: buy.textContent, late: late.textContent, mark: buy.getAttribute("data-dawn-tester") };
    return out;
  });
  check(r.mounted && r.api, "redeem box mounts (even with the settings lib blocked) and dawnTesterUnlocked() starts false");
  check(r.bad.flag === null && /bad/.test(r.bad.msg || ""), `a wrong code is refused (${JSON.stringify(r.bad)})`);
  check(r.good.flag === "1" && r.good.fired === true && r.good.api, `code is trimmed + case-folded: "  dawn222 " unlocks and fires dawn-tester-change (${JSON.stringify(r.good)})`);
  check(r.good.buy === "測試購買" && r.good.mark === "1", `pack buy buttons switch to 測試購買 (${r.good.buy})`);
  check(r.late === "測試購買", `a pack button added later is relabelled too (${r.late})`);
  check(r.cleared.flag === null && r.cleared.fired === false && r.cleared.buy === "HK$8" && r.cleared.late === "HK$38" && r.cleared.mark === null, `Clear restores the original prices (${JSON.stringify(r.cleared)})`);
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

await browser.close();
server.close();
console.log(`\n${fails ? fails + " FAIL" : "ALL PASS"}${bugs ? ` · ${bugs} KNOWN-BUG` : ""}`);
process.exit(fails || (strict && bugs) ? 1 : 0);
