// starbreaker — GAME ICON LAW pins (T33 / T35, conv-1771, 2026-12-25): a play surface shows glyph + number only.
// Fails if broken, at 320x640 touch (narrowest phone), in zh / en / ja / ko:
//   (a) start card and live combat paint no word, except the one title 破軍; the canvas paints none on a wounded beast
//       or a crit (the ドン！ impact lettering is the effect itself and is out of scope)
//   (b) combat: header <= 90px, the battlefield is on top in >= 70% of the screen, no HUD number is cut at 3 digits
//   (c) the words are not lost: every control keeps an accessible name, and the ? panel spells out each HUD glyph
//   (d) every glyph slot is really drawn from the shared lib; with the lib blocked the words come back (no blank button)
//   (e) the difficulty strip prints the numbers the game applies
// Usage: node tests/icon-law.mjs [--file other.html | --url https://starbreaker.dawnstudio.app/] [--shots dir]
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
  const file = path.resolve(opt("--file") || path.join(here, "..", "index.html")), root = path.dirname(file);
  server = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, "http://x").pathname), f = p === "/" ? file : path.join(root, p);
    if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": f.endsWith(".html") ? "text/html; charset=utf-8" : "application/octet-stream" });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  url = `http://127.0.0.1:${server.address().port}/`;
}
let fails = 0;
const check = (cond, msg) => { console.log(`${cond ? "PASS" : "FAIL"}  ${msg}`); if (!cond) fails++; };
const shots = opt("--shots"); if (shots) fs.mkdirSync(shots, { recursive: true });
const shot = (page, n) => (shots ? page.screenshot({ path: path.join(shots, n + ".png") }) : null);

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
const errors = [];
async function open(lang, { block = false } = {}) {
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
  if (block) await page.route("**/dawn-glyph.js", (r) => r.abort());
  await page.addInitScript((l) => {
    try { localStorage.clear(); localStorage.setItem("starbreaker-lang", l); } catch {}
    window.__painted = []; const C = CanvasRenderingContext2D.prototype, real = C.fillText;
    C.fillText = function (t, ...a) { window.__painted.push(String(t)); return real.call(this, t, ...a); };
  }, lang);
  await page.goto(url, { waitUntil: "load" });
  await page.waitForTimeout(700);
  return page;
}
// words painted in the DOM: text nodes with a letter left after numbers and units are taken out
const words = (page, rootSel) => page.evaluate((sel) => {
  const out = [];
  for (const root of document.querySelectorAll(sel)) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) {
      const el = n.parentElement, t = n.textContent.trim(); if (!t || /^(SCRIPT|STYLE)$/.test(el.tagName)) continue;
      const box = el.getBoundingClientRect(); if (box.width < 2 || box.height < 2) continue;
      let vis = true; for (let p = el; p && p.nodeType === 1; p = p.parentElement) { const s = getComputedStyle(p); if (s.display === "none" || s.visibility === "hidden" || +s.opacity < 0.05) vis = false; }
      if (vis && t.replace(/[×+-]?\d[\d.:/]*s?/g, "").replace(/[^\p{L}]/gu, "")) out.push(t);
    }
  }
  return out;
}, rootSel);

for (const lang of ["zh", "en", "ja", "ko"]) {
  const page = await open(lang);
  const camp = await words(page, "#startScreen, #dgcHeader, #dgcTabs");
  check(camp.length === 1 && camp[0] === "破軍", `(a) [${lang}] start card paints one title and no other word (${JSON.stringify(camp)})`);
  await shot(page, `camp-${lang}`);

  const names = await page.evaluate(() => ["startBtn", "atkBtn", "dashBtn", "dgcTab-play", "dgcTab-records"].map((id) => document.getElementById(id).textContent.trim()).concat(
    document.querySelector("#startScreen summary").textContent.replace("?", "").trim(), document.querySelector("#startScreen .diffbtn").getAttribute("aria-label")));
  check(names.every((n) => /\p{L}/u.test(n || "")), `(c) [${lang}] every control keeps its words as accessible name (${JSON.stringify(names)})`);

  await page.tap("#startScreen summary"); await page.waitForTimeout(200);
  const leg = await page.evaluate(() => {
    const T = L(), body = document.querySelector(".howtoBody"), rows = [...document.querySelectorAll("#legend li")];
    const cta = document.getElementById("startBtn").getBoundingClientRect(), card = document.querySelector("#startScreen .card").getBoundingClientRect();
    return { drawn: rows.length >= 13 && rows.every((r) => r.querySelector("svg use")), text: rows.map((r) => r.textContent).join("|"), want: [T.left, T.combo, T.hp, T.kills, T.weapon, T.dash],
      scroll: body.scrollWidth <= body.clientWidth + 1 && getComputedStyle(body).overflowY === "auto", h: body.clientHeight, cta: cta.bottom <= card.bottom + 1 };
  });
  check(leg.drawn && leg.want.every((x) => leg.text.includes(x)), `(c) [${lang}] the ? panel names every HUD glyph (${leg.text})`);
  check(leg.scroll && leg.h >= 120 && leg.cta, `(c) [${lang}] the ? panel scrolls inside the card, the start button stays on screen (${JSON.stringify({ h: leg.h, cta: leg.cta })})`);
  await shot(page, `help-${lang}`);
  await page.tap("#startScreen summary");

  await page.tap("#startBtn"); await page.waitForTimeout(700);
  const live = await words(page, "body");
  check(live.length === 0, `(a) [${lang}] live combat paints no word (${JSON.stringify(live)})`);
  await shot(page, `combat-${lang}`);
  const painted = await page.evaluate(() => {
    S.toSpawn = 0; S.enemies = []; spawn(); const e = S.enemies[0]; e.type = ROSTER[4]; e.hpMax = 900; e.hp = 800; e.x = S.px + Math.cos(S.ang) * 2.5; e.y = S.py + Math.sin(S.ang) * 2.5; e.stun = 9;
    S.combo = 20; S.comboT = 2; S.atkCd = 0; attack(); const pop = S.pops[0]; S.gons = []; window.__painted.length = 0; render();
    return { texts: [...window.__painted], pop: pop.txt, crit: pop.crit };
  });
  check(painted.crit && painted.pop === "76" && painted.texts.includes("724") && !painted.texts.some((t) => /\p{L}/u.test(t)), `(a) [${lang}] canvas: crit and wounded beast are numbers only (${JSON.stringify(painted)})`);
  await page.close();
}

{ // (b) space, (d) drawn
  const page = await open("zh");
  await page.tap("#startBtn"); await page.waitForTimeout(500);
  const g = await page.evaluate(() => {
    S.enemies = []; S.toSpawn = 146; S.wave = 35; S.kills = 1284; S.combo = 128; S.runTime = 3599; S.hp = 100; S.comboT = 9; document.getElementById("waveNum").textContent = 35; syncHud();
    const st = document.createElement("style"); st.textContent = "*{pointer-events:auto!important}"; document.head.append(st);
    const skip = new Set(["vig", "hurt"]); let on = 0, n = 0;
    const paints = (e) => { const s = getComputedStyle(e); return s.backgroundImage !== "none" || !/^(transparent|rgba\(.*, 0\))$/.test(s.backgroundColor) || !!e.closest("svg"); };
    for (let i = 0; i < 16; i++) for (let j = 0; j < 32; j++) { n++; for (const e of document.elementsFromPoint((i + .5) * innerWidth / 16, (j + .5) * innerHeight / 32)) { if (skip.has(e.id)) continue; if (e.id === "game") { on++; break; } if (paints(e)) break; } }
    st.remove();
    const head = document.getElementById("dgcHeader").getBoundingClientRect(), gear = document.querySelector(".dgs-gear").getBoundingClientRect(), lock = document.querySelector(".dawn-lock-toggle").getBoundingClientRect();
    const cut = ["waveNum", "leftNum", "comboNum", "hpNum", "killNum", "timePill"].filter((id) => { const r = document.getElementById(id).getBoundingClientRect(), row = document.getElementById(id).closest(".hudrow").getBoundingClientRect(); return r.width < 4 || r.left < row.left - 1 || r.right > row.right + 1 || (r.top < gear.bottom && r.left < gear.right); });
    const slots = [...document.querySelectorAll("#dgcHeader .g, #touch .g, #dgcTabs .g")];
    return { head: head.height, field: on / n, cut, lock: lock.width >= 44 && [...document.querySelectorAll('#hud .hudrow')].every((e) => e.scrollWidth <= e.clientWidth + 1), slots: slots.length, blank: slots.filter((e) => { const u = e.querySelector("use"), r = e.getBoundingClientRect(); return !u || !document.querySelector(u.getAttribute("href")) || r.width < 12; }).map((e) => e.dataset.g), low: (S.hp = 20, syncHud(), document.querySelector("#hpGlyph use").getAttribute("href")) };
  });
  check(g.head <= 90, `(b) combat header ${g.head}px <= 90px`);
  check(g.field >= 0.7, `(b) battlefield on top in ${Math.round(g.field * 100)}% of the screen (min 70%)`);
  check(g.cut.length === 0 && g.lock, `(b) deep-run numbers fit the bar, lock stays reachable (cut: ${JSON.stringify(g.cut)})`);
  check(g.slots === 9 && g.blank.length === 0, `(d) all ${g.slots} combat glyph slots are drawn (blank: ${JSON.stringify(g.blank)})`);
  check(g.low === "#glyph-hp-low", `(d) HP <= 30 switches the heart to the low-HP glyph (${g.low})`);
  await page.waitForTimeout(80); await shot(page, "combat-deep"); await page.close();
}
{ // (b) the stage must not jump while the late chrome (⚙, sound button) mounts
  const page = await ctx.newPage();
  await page.addInitScript(() => { window.__tops = new Set(); const t = () => { const h = document.getElementById("dgcHeader"); if (h && h.querySelector("#hud") && document.documentElement.classList.contains("glyphs") && document.querySelector(".dawn-lock-toggle")) window.__tops.add(Math.round(h.getBoundingClientRect().height)); requestAnimationFrame(t); }; requestAnimationFrame(t); });
  await page.route("**/dawn-game-settings.js", async (r) => { const res = await r.fetch(); await new Promise((f) => setTimeout(f, 700)); await r.fulfill({ response: res }); });
  await page.goto(url, { waitUntil: "load" }); await page.waitForTimeout(900);
  const tops = await page.evaluate(() => [...window.__tops]);
  check(tops.length > 0 && Math.max(...tops) - Math.min(...tops) <= 2, `(b) header height stays put while ⚙ mounts (${JSON.stringify(tops)})`);
  await page.close();
}
{ // (d) lib down
  const page = await open("zh", { block: true });
  const t = await page.evaluate(() => ["startLbl", "dashLbl", "leftLbl"].map((id) => { document.getElementById("startScreen").classList.toggle("hidden", id !== "startLbl"); const r = document.getElementById(id).getBoundingClientRect(); return r.width > 10 && r.height > 8; }));
  check(t.every(Boolean), `(d) glyph lib blocked: the words are painted instead (${t})`);
  await page.close();
}
{ // (e) strip = applied numbers
  const page = await open("zh");
  const r = await page.evaluate(() => DIFF_ORDER.map((id) => { setDiff(id); const o = Object.fromEntries([...document.querySelectorAll("#startScreen [data-n]")].map((e) => [e.dataset.n, e.textContent]));
    const pips = [...document.querySelectorAll("#startScreen .pip")].filter((e) => getComputedStyle(e).opacity === "1").length; return { pips, ok: Object.keys(DIFFS[id]).every((k) => o[k] === (k === "tell" ? D().tell + "s" : "×" + D()[k])) }; }));
  check(r.every((x, i) => x.ok && x.pips === i + 1), `(e) difficulty shows 1 / 2 / 3 lit paws and the applied numbers (${JSON.stringify(r)})`);
  await shot(page, "camp-hell"); await page.close();
}
check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
await browser.close(); if (server) server.close();
console.log(fails ? `\n${fails} check(s) FAILED` : "\nall icon-law checks passed");
process.exit(fails ? 1 : 0);
