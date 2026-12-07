// starbreaker — gameplay pins (coverage burn, 2026-12-07).
// The game's own promise is "printed = computed": every number shown (damage, bite, HP, heal, wave table)
// is the exact value applied. These checks drive the real index.html in Chromium with the rAF loop frozen,
// call the game's own globals (newGame, attack, update, startCeremony, finishCeremony …) step by step, and
// fail if a shown number and an applied number drift apart, or if core rules break.
//
//   node tests/gameplay.mjs                 # repo index.html, served locally
//   node tests/gameplay.mjs --file x.html   # another build
//   node tests/gameplay.mjs --strict        # also exit 1 on KNOWN-BUG checks (bugs found, not yet fixed)
//
// KNOWN-BUG checks assert the correct behaviour; they print BUG instead of FAIL and do not fail the run
// unless --strict, so the suite stays green until product code is fixed.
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

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 900, height: 700 } });
// offline + deterministic: no external scripts, rAF frozen (the test steps update() itself)
await ctx.route((u) => !u.toString().startsWith(url), (r) => r.abort());
await ctx.addInitScript(() => {
  window.__raf = [];
  window.requestAnimationFrame = (cb) => { window.__raf.push(cb); return window.__raf.length; };
  window.cancelAnimationFrame = () => {};
});

async function fresh() {
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
  await page.goto(url, { waitUntil: "load" });
  // helpers inside the page: a beast of a known type at a known spot
  await page.evaluate(() => {
    window.__beast = (typeIdx, dist, angOff) => {
      spawn(); const e = S.enemies[S.enemies.length - 1];
      const tp = ROSTER[typeIdx]; const hp = Math.round(tp.hp * S.waveHpMul);
      const a = S.ang + (angOff || 0);
      Object.assign(e, { type: tp, hp, hpMax: hp, x: S.px + Math.cos(a) * dist, y: S.py + Math.sin(a) * dist, kbx: 0, kby: 0 });
      return e;
    };
    window.__start = () => { document.getElementById("startBtn").click(); S.toSpawn = 0; S.enemies = []; };
  });
  return { page, errors };
}

// ---------- 1. wave table: printed banner = spawn numbers ----------
{
  const { page, errors } = await fresh();
  const r = await page.evaluate(() => {
    const rows = [1, 2, 5, 10, 11].map((w) => ({ w, n: waveCount(w), gap: waveGap(w), hp: waveHp(w) }));
    __start();
    const w1 = { wave: S.wave, banner: document.getElementById("bannerSub").textContent, toSpawnAtStart: waveCount(1) };
    return { rows, w1, title11: waveTitle(11), title3: waveTitle(3) };
  });
  check(r.rows[0].n === 10 && r.rows[1].n === 14 && r.rows[3].n === 46, `wave count 6+4w (w1=${r.rows[0].n} w2=${r.rows[1].n} w10=${r.rows[3].n})`);
  check(Math.abs(r.rows[0].gap - 0.98) < 1e-9 && r.rows[4].gap === 0.34, `spawn gap 1.05-.07w, floor .34 (w1=${r.rows[0].gap} w11=${r.rows[4].gap})`);
  check(r.rows[0].hp === 1 && Math.abs(r.rows[2].hp - 1.72) < 1e-9, `beast HP ×1+.18(w-1) (w1=${r.rows[0].hp} w5=${r.rows[2].hp})`);
  check(r.w1.wave === 1 && /WAVE 1 — 獸 10 頭 · HP ×1\.00/.test(r.w1.banner), `wave-1 banner prints the spawn table ("${r.w1.banner}")`);
  check(r.title3 === "第三波" && r.title11 === "第11波", `wave titles (${r.title3}, ${r.title11})`);
  const spawned = await page.evaluate(() => {
    S.enemies = []; S.toSpawn = waveCount(1); S.spawnT = 0; let n = 0;
    for (let i = 0; i < 400 && S.toSpawn > 0; i++) { update(0.05); S.enemies.forEach((e) => { e.x = 99; e.y = 99; }); }
    return { n: S.enemies.length, left: S.toSpawn, hpMul: S.enemies.every((e) => e.hpMax === Math.round(e.type.hp * S.waveHpMul)) };
  });
  check(spawned.n === 10 && spawned.left === 0, `wave 1 spawns exactly the printed 10 beasts (spawned ${spawned.n})`);
  check(spawned.hpMul, "every spawned beast HP = roster HP × wave multiplier");
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- 2. roster gate: 玉藻前 never before wave 5 ----------
{
  const { page } = await fresh();
  const r = await page.evaluate(() => {
    const seen = (w) => { const s = new Set(); const R = Math.random; for (let i = 0; i <= 200; i++) { Math.random = () => i / 200; s.add(pickType(w).name); } Math.random = R; return [...s]; };
    return { w4: seen(4), w5: seen(5), i18n: ROSTER.every((t) => t.names && t.names.en && t.names.ja && t.names.ko) };
  });
  check(!r.w4.includes("玉藻前") && r.w4.length === 4, `wave 4 pool excludes 玉藻前 (${r.w4.join(",")})`);
  check(r.w5.includes("玉藻前") && r.w5.length === 5, `wave 5 pool includes 玉藻前 (${r.w5.join(",")})`);
  check(r.i18n, "every roster beast has en/ja/ko names");
  await page.close();
}

// ---------- 3. combat: printed damage = applied damage ----------
{
  const { page, errors } = await fresh();
  const r = await page.evaluate(() => {
    __start();
    const out = {};
    // plain hit, combo 0
    let e = __beast(2, 2, 0); const hp0 = e.hp;
    S.atkCd = 0; attack();
    out.plain = { dealt: hp0 - e.hp, pop: S.pops[S.pops.length - 1].txt, combo: S.combo, pill: null };
    syncHud(); out.plain.pill = document.getElementById("dmgPill").textContent;
    // combo 10 → crit ×2 of (34 + 2)
    S.enemies = []; S.pops = []; S.combo = 10; S.comboT = 2; syncHud();
    out.pill10 = document.getElementById("dmgPill").textContent;
    e = __beast(2, 2, 0); const hp1 = e.hp; S.atkCd = 0; attack();
    out.crit = { dealt: hp1 - e.hp, pop: S.pops[S.pops.length - 1].txt, combo: S.combo };
    // outside the arc (behind) and outside range: untouched, no combo
    S.enemies = []; S.combo = 0; S.atkCd = 0;
    const behind = __beast(0, 2, Math.PI), far = __beast(0, 3.4 + 1.05 * 0.4 + 0.3, 0);
    attack();
    out.miss = { behind: behind.hp === behind.hpMax, far: far.hp === far.hpMax, combo: S.combo };
    // edge of arc: 64° in, 66° out (ARC = 130°)
    S.enemies = []; S.atkCd = 0;
    const inArc = __beast(0, 2, 64 * Math.PI / 180), outArc = __beast(0, 2, 66 * Math.PI / 180);
    attack();
    out.arc = { inHit: inArc.hp < inArc.hpMax, outHit: outArc.hp < outArc.hpMax };
    // cooldown: a second press inside .42s does nothing
    S.enemies = []; const cd = __beast(4, 2, 0); attack(); const afterCd = cd.hp;
    out.cooldown = afterCd === cd.hpMax;
    // kill: counts once, dies, removed after the .5s fall
    S.enemies = []; S.atkCd = 0; S.kills = 0; S.waveKills = 0;
    const cat = __beast(0, 2, 0); attack();
    out.kill = { dead: cat.dead, kills: S.kills, waveKills: S.waveKills };
    S.hitstop = 0; update(0.3); const still = S.enemies.length; update(0.25);
    out.kill.stillFalling = still; out.kill.removed = S.enemies.length;
    // combo times out after 2s without a hit
    S.combo = 5; S.comboT = 2; S.hitstop = 0; for (let i = 0; i < 41; i++) update(0.05);
    out.comboReset = S.combo;
    return out;
  });
  check(r.plain.dealt === 34 && r.plain.pop === "34" && r.plain.pill === "34", `plain hit: dealt ${r.plain.dealt} = pop "${r.plain.pop}" = pill ${r.plain.pill} (34)`);
  check(r.plain.combo === 1, `a landed sweep adds 1 combo (${r.plain.combo})`);
  check(r.pill10 === "36", `combo 10 pill prints 34 + 2 (${r.pill10})`);
  check(r.crit.dealt === 72 && r.crit.pop === "暴 72", `combo-10 crit: dealt ${r.crit.dealt} = pop "${r.crit.pop}" (2 × 36)`);
  check(r.miss.behind && r.miss.far && r.miss.combo === 0, `beasts behind / out of range untouched, no combo (${JSON.stringify(r.miss)})`);
  check(r.arc.inHit && !r.arc.outHit, `130° arc edge: 64° hit, 66° missed (${JSON.stringify(r.arc)})`);
  check(r.cooldown, "attack cooldown: second press inside .42s deals nothing");
  check(r.kill.dead && r.kill.kills === 1 && r.kill.waveKills === 1, `kill counted once (${JSON.stringify(r.kill)})`);
  check(r.kill.stillFalling === 1 && r.kill.removed === 0, "dead beast stays .5s for the fall, then is removed");
  check(r.comboReset === 0, `combo resets after 2s without a hit (${r.comboReset})`);
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- 4. bite: 0.5s telegraph, printed bite = HP lost, step away = no bite ----------
{
  const { page, errors } = await fresh();
  const r = await page.evaluate(() => {
    __start(); const out = {};
    const oni = __beast(2, 0.9, 0); const bite = oni.type.bite;
    update(0.01); out.state1 = oni.state; const hp0 = S.hp;
    for (let i = 0; i < 9; i++) update(0.05);  // .45s of the .5s flash
    out.before = hp0 - S.hp;
    for (let i = 0; i < 3; i++) update(0.05);
    out.after = hp0 - S.hp; out.bite = bite;
    out.pop = S.pops.filter((p) => p.self).map((p) => p.txt).pop();
    out.hpText = document.getElementById("hptext").textContent;
    // dodge: step out past 1.35 during the flash
    S.enemies = []; S.hp = 100;
    const cat = __beast(0, 0.9, 0); update(0.01); out.dodgeState = cat.state;
    S.px -= Math.cos(S.ang) * 1.0; S.py -= Math.sin(S.ang) * 1.0;  // walk back 1m → dist ~1.9
    for (let i = 0; i < 12; i++) { update(0.05); cat.x = S.px + Math.cos(S.ang) * 1.9; cat.y = S.py + Math.sin(S.ang) * 1.9; }
    out.dodgeHp = S.hp;
    return out;
  });
  check(r.state1 === "wind", `beast in reach flashes fangs first (state=${r.state1})`);
  check(r.before === 0, `no damage during the 0.5s telegraph (lost ${r.before})`);
  check(r.after === r.bite, `bite lands for exactly the roster bite (${r.after} = ${r.bite})`);
  check(r.pop === String(-r.bite), `bite pop prints the HP lost (${r.pop})`);
  check(r.hpText === `命 ${100 - r.bite} / 100`, `HP text matches (${r.hpText})`);
  check(r.dodgeState === "wind" && r.dodgeHp === 100, `stepping away during the flash dodges the bite (hp=${r.dodgeHp})`);
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- 5. wave clear ceremony: printed heal = HP gained ----------
{
  const { page, errors } = await fresh();
  const r = await page.evaluate(() => {
    __start(); const out = {};
    S.hp = 50; S.waveKills = 7; S.intermission = 0.01;
    update(0.05);
    out.inCer = S.inCeremony; out.heal = CER && CER.heal; out.shown = !document.getElementById("rewardScreen").classList.contains("hidden");
    out.title = document.getElementById("rwTitle").textContent;
    // run the count-up to the end via the frozen rAF queue
    const t0 = CER.t0; let guard = 0;
    while (guard++ < 200 && CER) { const i = __raf.lastIndexOf(cerTick); if (i < 0) break; __raf.splice(i, 1); cerTick(t0 + 400 + guard * 30); }
    out.printed = [...document.querySelectorAll("#rwItems .v")].map((v) => v.textContent);
    out.hpAfter = S.hp; out.wave = S.wave; out.hidden = document.getElementById("rewardScreen").classList.contains("hidden");
    // heal is capped at missing HP
    S.hp = 99; S.toSpawn = 0; S.enemies = []; S.intermission = 0.01; update(0.05);
    out.capHeal = CER.heal; document.getElementById("rwSkip").click(); out.capHp = S.hp; out.skipWave = S.wave;
    return out;
  });
  check(r.inCer && r.shown, "empty field after spawning opens the wave-clear ceremony");
  check(r.title === "第一波 討伐完了", `ceremony title (${r.title})`);
  check(r.heal === 8, `wave-1 heal = 6 + 2×wave (${r.heal})`);
  check(JSON.stringify(r.printed) === JSON.stringify(["7", "0", "+8"]), `ceremony prints kills / max combo / heal (${JSON.stringify(r.printed)})`);
  check(r.hpAfter === 58 && r.wave === 2 && r.hidden, `printed +8 is the HP gained (50 → ${r.hpAfter}), wave 2 starts`);
  check(r.capHeal === 1 && r.capHp === 100 && r.skipWave === 3, `heal capped at missing HP, skip pays it too (${JSON.stringify([r.capHeal, r.capHp, r.skipWave])})`);
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- 6. game over: record screen = run state ----------
{
  const { page, errors } = await fresh();
  await page.evaluate(() => { __start(); S.wave = 4; S.kills = 31; S.bestCombo = 12; S.runTime = 75.4; S.hp = 3; __beast(2, 0.9, 0); update(0.01); for (let i = 0; i < 12; i++) update(0.05); });
  await page.waitForTimeout(800);
  const r = await page.evaluate(() => ({ over: S.over, hp: S.hp, shown: !document.getElementById("overScreen").classList.contains("hidden"),
    wave: document.getElementById("rWave").textContent, time: document.getElementById("rTime").textContent, line: document.getElementById("overLine").textContent,
    hpbar: document.getElementById("hpbar").style.width }));
  check(r.over && r.hp === 0, `HP hits 0 → run over, HP clamped at 0 (${r.hp})`);
  check(r.shown, "record screen shown");
  check(r.wave === "4" && r.time === "01:15", `record: wave ${r.wave}, time ${r.time}`);
  check(/討伐 31/.test(r.line) && /12/.test(r.line), `wave 3–5 line names kills and combo ("${r.line}")`);
  const again = await page.evaluate(() => { document.getElementById("retryBtn").click(); return { wave: S.wave, hp: S.hp, kills: S.kills, over: S.over, hidden: document.getElementById("overScreen").classList.contains("hidden") }; });
  check(again.wave === 1 && again.hp === 100 && again.kills === 0 && !again.over && again.hidden, `retry resets to wave 1, full HP (${JSON.stringify(again)})`);
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- 7. i18n: every language carries every string ----------
{
  const { page, errors } = await fresh();
  const r = await page.evaluate(() => {
    const keys = Object.keys(I18N.zh).sort().join(",");
    const missing = Object.keys(I18N).filter((l) => Object.keys(I18N[l]).sort().join(",") !== keys);
    applyLang("en"); __start(); syncHud();
    const en = { lang: document.documentElement.lang, saved: localStorage.getItem("starbreaker-lang"), hp: document.getElementById("hptext").textContent, title: waveTitle(2) };
    applyLang("xx"); const bad = { lang: LANG, html: document.documentElement.lang };
    return { langs: Object.keys(I18N), missing, en, bad };
  });
  check(r.langs.join() === "zh,en,ja,ko" && r.missing.length === 0, `zh/en/ja/ko share every key (missing in: ${JSON.stringify(r.missing)})`);
  check(r.en.lang === "en" && r.en.saved === "en" && r.en.hp === "HP 100 / 100" && r.en.title === "WAVE 2", `English applies to HUD and persists (${JSON.stringify(r.en)})`);
  check(r.bad.lang === "zh" && r.bad.html === "zh-Hant", "unknown language falls back to zh");
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- 8. KNOWN-BUG: two bites in the killing frame run gameOver twice ----------
{
  const { page } = await fresh();
  const n = await page.evaluate(() => {
    __start(); S.hp = 5;
    const a = __beast(2, 0.9, 0), b = __beast(2, 0.9, Math.PI);
    update(0.01); a.windT = b.windT = 0.001;  // both bites due in the same frame
    let calls = 0; const orig = window.gameOver; window.gameOver = function () { calls++; return orig.apply(this, arguments); };
    update(0.01);
    return calls;
  });
  knownBug(n === 1, `gameOver runs once when two beasts bite in the killing frame (ran ${n}×: double death sound, two record count-ups)`);
  await page.close();
}

// ---------- 9. KNOWN-BUG: held keys stay held after the window loses focus ----------
{
  const { page } = await fresh();
  const r = await page.evaluate(() => {
    __start(); const y0 = S.py;
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyW" }));
    window.dispatchEvent(new Event("blur"));  // alt-tab / notification steals focus; keyup never arrives
    for (let i = 0; i < 10; i++) update(0.05);
    return { held: keys.KeyW, moved: Math.abs(S.py - y0) > 0.01 };
  });
  knownBug(!r.held && !r.moved, `focus loss releases held keys (KeyW still held=${r.held}, player kept walking=${r.moved})`);
  await page.close();
}

await browser.close();
server.close();
console.log(`\n${fails ? fails + " FAIL" : "ALL PASS"}${bugs ? ` · ${bugs} KNOWN-BUG` : ""}`);
process.exit(fails || (strict && bugs) ? 1 : 0);
