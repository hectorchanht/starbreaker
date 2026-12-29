// starbreaker — coverage burn 5 (2026-12-28): whole-wave flow and on-canvas warnings the other suites leave untested.
// Same harness as coverage-paths-4.mjs: the real index.html in Chromium, rAF frozen, external scripts
// blocked, the game's own globals stepped by hand.
//   1. spawn pacing: first beast .4 s into the wave, then one per printed gap, exactly the printed count
//   2. soak: waves 1–6 played through update() + attack(): kills, 殘獸, ledger and HP all reconcile
//   3. hitting a beast mid-telegraph delays its bite by the stagger; killing it cancels the bite
//   4. what the canvas paints: ！ + red eyes only while winding up, damage pop = HP lost, mini-bar = HP left
//   5. 殺気 sentinels: a beast off screen is flagged on its own side, red under 5 m; none on screen or dead
//   6. attack signatures: each beast paints its own particle shapes, and all particles expire
//   7. boot: a saved language is applied at load, an unknown one falls back to 繁中
//
//   node tests/coverage-paths-5.mjs [--file x.html] [--strict]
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

// records what one render() paints: texts, and the sentinels (the only 3-point paths drawn right after a translate to x=20 / W-20, H/2)
const paintHelper = () => {
  window.__paint = () => {
    const out = { texts: [], fills: [], marks: [] }, own = ["fillText", "translate", "fill", "fillRect"], P = CanvasRenderingContext2D.prototype;
    let at = null;
    ctx.fillText = function (t) { out.texts.push(String(t)); return P.fillText.apply(this, arguments); };
    ctx.fillRect = function () { out.fills.push(String(this.fillStyle)); return P.fillRect.apply(this, arguments); };
    ctx.translate = function (x, y) { at = (x === 20 || x === W - 20) && y === H * .5 ? (x === 20 ? "left" : "right") : null; return P.translate.apply(this, arguments); };
    ctx.fill = function () { if (at) { out.marks.push(at + (this.fillStyle === "#ff5a4e" ? "-near" : "")); at = null; } return P.fill.apply(this, arguments); };
    try { S.shakeX = 0; S.shakeY = 0; render(); } finally { for (const k of own) delete ctx[k]; }
    return out;
  };
};

// ---------- 1. spawn pacing ----------
{
  const { page, errors } = await fresh();
  const r = await page.evaluate(() => {
    const run = (wave) => {
      document.getElementById("startBtn").click(); S.wave = wave - 1; nextWave();
      const gap = S.spawnGap, want = waveCount(wave), at = []; let t = 0, seen = 0;
      for (let i = 0; i < 6000 && t < want * gap + 3; i++) {
        update(0.01); t += 0.01; S.hp = 100;
        if (S.enemies.length) { seen += S.enemies.length; for (const e of S.enemies) at.push(t); S.enemies = []; S.intermission = 1e9; }
      }
      const steps = at.slice(1).map((x, i) => x - at[i]);
      return { want, seen, gap, first: at[0], min: Math.min(...steps), max: Math.max(...steps) };
    };
    return [run(1), run(4), run(12)];
  });
  check(r.every((w) => near(w.first, 0.4, 0.021)), `the first beast comes .4 s into the wave (${r.map((w) => w.first.toFixed(2))})`);
  check(r.every((w) => w.min > w.gap - 0.011 && w.max < w.gap + 0.021), `then one per spawn gap (waves 1 / 4 / 12: ${r.map((w) => `${w.min.toFixed(2)}–${w.max.toFixed(2)} for ${w.gap.toFixed(2)}`).join(", ")})`);
  check(r.every((w) => w.seen === w.want), `the wave stops at the printed count (${r.map((w) => `${w.seen}/${w.want}`)})`);
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- 2. soak ----------
{
  const { page, errors } = await fresh();
  const r = await page.evaluate(() => {
    document.getElementById("startBtn").click();
    const bad = [], per = []; let bites = 0, lastHp = S.hp, maxFx = 0, steps = 0, healed = 0, wave = S.wave;
    const note = (m) => { if (bad.length < 5) bad.push(`w${S.wave} t${S.runTime.toFixed(2)} ${m}`); };
    while (S.wave < 7 && !S.over && steps++ < 60000) {
      const live = S.enemies.filter((e) => !e.dead).sort((a, b) => Math.hypot(a.x - S.px, a.y - S.py) - Math.hypot(b.x - S.px, b.y - S.py))[0];
      if (live) { S.ang = Math.atan2(live.y - S.py, live.x - S.px); if (Math.hypot(live.x - S.px, live.y - S.py) < RANGE) attack(); }
      const log = S.log.length; update(1 / 60);
      if (S.log.length > log) { const h = S.log[S.log.length - 1]; healed += h.heal; per.push(h.kills); lastHp += h.heal; }
      if (S.hp < lastHp) bites += lastHp - S.hp; else if (S.hp > lastHp) note(`HP rose ${lastHp} → ${S.hp} without a heal`);
      lastHp = S.hp;
      if (S.wave < wave || S.wave > wave + 1) note(`wave jumped ${wave} → ${S.wave}`); wave = S.wave;
      const left = S.toSpawn + S.enemies.filter((e) => !e.dead).length;
      if (S.hitstop <= 0 && S.waveKills + left !== waveCount(S.wave)) note(`kills ${S.waveKills} + left ${left} ≠ ${waveCount(S.wave)}`);
      if (![S.hp, S.px, S.py, S.ang].every(Number.isFinite) || S.enemies.some((e) => !Number.isFinite(e.x + e.y + e.hp))) note("a number went NaN");
      maxFx = Math.max(maxFx, S.parts.length + S.pops.length + S.gons.length);
      if (S.hp < 40) { S.hp += 60; lastHp = S.hp; }  // keep the pilot alive: this is a bookkeeping test
    }
    return { bad, per, want: [1, 2, 3, 4, 5, 6].map(waveCount), wave: S.wave, over: S.over, kills: S.kills, healed, healTotal: S.healTotal, bites, maxFx, steps };
  });
  check(r.wave === 7 && !r.over, `the pilot clears waves 1–6 (wave ${r.wave}, ${r.steps} frames)`);
  check(JSON.stringify(r.per) === JSON.stringify(r.want), `every wave's ledger = its printed beast count (${r.per})`);
  check(r.kills === r.want.reduce((a, b) => a + b, 0), `total kills = the sum of the waves (${r.kills})`);
  check(r.healTotal === r.healed, `heal on the record card = heals paid (${r.healTotal})`);
  check(r.bad.length === 0, `each frame: kills + 殘獸 = wave count, HP only rises by a heal, no NaN ${JSON.stringify(r.bad)}`);
  check(r.maxFx < 600, `effects do not pile up (peak ${r.maxFx})`);
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- 3. hitting a beast mid-telegraph ----------
{
  const { page, errors } = await fresh();
  const r = await page.evaluate(() => {
    __start();
    const bite = (hit, hp) => {
      S.enemies = []; S.hp = 100; S.combo = 0; S.atkCd = 0; S.hitstop = 0;
      const e = __beast(2, 0.8, 0); if (hp) e.hp = hp;
      update(0.001); let t = 0, struck = false;
      while (t < 2 && S.hp === 100) {
        if (hit && !struck && t >= 0.2) { attack(); struck = true; e.kbx = e.kby = 0; S.hitstop = 0; }
        update(0.005); t += 0.005;
      }
      return { t, hp: S.hp, dead: e.dead };
    };
    return { plain: bite(false), hit: bite(true), kill: bite(true, 20) };
  });
  check(near(r.plain.t, 0.5, 0.011), `left alone, the bite lands at .5 s (${r.plain.t.toFixed(3)})`);
  check(near(r.hit.t - r.plain.t, 0.15, 0.011) && r.hit.hp === 88, `a hit mid-flash delays the bite by the .15 s stagger, it does not cancel it (+${(r.hit.t - r.plain.t).toFixed(3)})`);
  check(r.kill.dead && r.kill.hp === 100, `a beast killed mid-flash never bites (hp ${r.kill.hp})`);
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- 4. warnings and numbers on the canvas ----------
{
  const { page, errors } = await fresh(paintHelper);
  const r = await page.evaluate(() => {
    __start(); const out = {}, RED = "#ff2d20";
    const see = () => { const p = __paint(); return { bang: p.texts.filter((t) => t === "！").length, eyes: p.fills.filter((f) => f === RED).length, texts: p.texts }; };
    out.kinds = ROSTER.map((tp, i) => {
      S.enemies = []; const e = __beast(i, 1.2, 0), calm = see(); e.state = "wind"; e.windT = .3; const wind = see();
      return { name: tp.name, ok: calm.bang === 0 && calm.eyes === 0 && wind.bang === 1 && wind.eyes === 2 };
    });
    S.enemies = []; const e = __beast(2, 2, 0); out.full = see().texts;
    attack(); out.hurt = see().texts; out.left = String(e.hp);
    S.pops = []; S.gons = []; e.x = S.px + Math.cos(S.ang) * 12; e.y = S.py + Math.sin(S.ang) * 12; out.far = see().texts;
    return out;
  });
  check(r.kinds.every((k) => k.ok), `all five beasts show ！ and red eyes while winding up, never before (${r.kinds.filter((k) => !k.ok).map((k) => k.name)})`);
  check(r.full.length === 0, `an unhurt beast carries no number (${JSON.stringify(r.full)})`);
  check(r.hurt.includes("34") && r.hurt.includes(r.left) && r.left === "62", `a hit paints the damage 34 and the HP left 62 (${JSON.stringify(r.hurt)})`);
  check(!r.far.includes(r.left), `the HP number is hidden past 11 m (${JSON.stringify(r.far)})`);
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- 5. off-screen sentinels ----------
{
  const { page, errors } = await fresh(paintHelper);
  const r = await page.evaluate(() => {
    __start(); const out = {};
    for (const [name, facing] of [["north", -Math.PI / 2], ["west", Math.PI]]) {   // west: the angle wraps at ±π
      S.ang = facing;
      const at = (dist, off, dead) => { S.enemies = []; const e = __beast(0, dist, off); if (dead) { e.dead = true; e.dieT = .1; } return __paint().marks.join(); };
      out[name] = { ahead: at(8, 0), right: at(8, 1.5), left: at(8, -1.5), backRight: at(8, 2.8), backLeft: at(8, -2.8), nearRight: at(4, 1.5), nearLeft: at(4, -1.5), dead: at(4, 1.5, true) };
    }
    // the side the arrow names is the side the player has to turn to
    S.ang = Math.PI; S.enemies = []; const e = __beast(0, 8, 1.5); const before = Math.abs(angDiff(Math.atan2(e.y - S.py, e.x - S.px), S.ang));
    keys.ArrowRight = true; update(.1); __clearKeys(); out.turn = Math.abs(angDiff(Math.atan2(e.y - S.py, e.x - S.px), S.ang)) < before;
    return out;
  });
  const want = { ahead: "", right: "right", left: "left", backRight: "right", backLeft: "left", nearRight: "right-near", nearLeft: "left-near", dead: "" };
  for (const k of ["north", "west"]) check(JSON.stringify(r[k]) === JSON.stringify(want), `facing ${k}: off-screen beasts are flagged on their own side, red under 5 m, none ahead or dead (${JSON.stringify(r[k])})`);
  check(r.turn, "turning → brings a right-flagged beast closer to the centre");
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- 6. attack signatures ----------
{
  const { page, errors } = await fresh();
  const r = await page.evaluate(() => {
    __start(); const out = {};
    ROSTER.forEach((tp, i) => {
      S.enemies = []; S.parts = []; S.hp = 100; const e = __beast(i, 1.1, 0); e.state = "wind"; e.windT = .001; update(.005);
      const shapes = [...new Set(S.parts.map((p) => p.shape))].sort().join("+"), ono = S.gons[S.gons.length - 1].txt === tp.ono;
      S.enemies = []; let under = false; for (let k = 0; k < 60; k++) { stepParts(.02); if (S.parts.some((p) => p.h < 0)) under = true; }
      out[tp.sig] = { shapes, ono, left: S.parts.length, under };
    });
    return out;
  });
  const want = { pounce: "shard", splash: "drop+ring", slam: "ring+spark", claw: "feather+shard", breath: "flame" };
  check(Object.keys(want).every((k) => r[k].shapes === want[k] && r[k].ono), `each signature paints its own shapes and sound word (${Object.keys(r).map((k) => `${k}: ${r[k].shapes}`).join(", ")})`);
  check(Object.values(r).every((x) => x.left === 0 && !x.under), "every particle expires within 1.2 s and none sinks below the ground");
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- 7. boot language ----------
{
  const got = {};
  for (const lang of ["en", "ja", "ko", "xx"]) {
    const { page, errors } = await fresh(`localStorage.setItem("starbreaker-lang", "${lang}")`);
    got[lang] = await page.evaluate(() => { const r = { lang: LANG, html: document.documentElement.lang === I18N[LANG].htmlLang, start: document.getElementById("startLbl").textContent === I18N[LANG].start, title: waveTitle(3), beast: beastName(ROSTER[0]) }; return r; });
    if (errors.length) check(false, `no page errors at boot in ${lang} ${JSON.stringify(errors)}`);
    await page.close();
  }
  const want = { en: ["en", "WAVE 3", "BAKENEKO"], ja: ["ja", "第三波", "化け猫"], ko: ["ko", "웨이브 3", "바케네코"], xx: ["zh", "第三波", "化貓"] };
  check(Object.keys(want).every((k) => got[k].html && got[k].start && [got[k].lang, got[k].title, got[k].beast].join() === want[k].join()), `a saved language is applied at load, an unknown one becomes 繁中 (${JSON.stringify(got)})`);
}

await browser.close();
server.close();
console.log(`\n${fails ? fails + " FAIL" : "ALL PASS"}${bugs ? ` · ${bugs} KNOWN-BUG` : ""}`);
process.exit(fails || (strict && bugs) ? 1 : 0);
