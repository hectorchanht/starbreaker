// starbreaker — 遊戲畫面第一法 pins (fleet screen-first audit, 2026-12-07).
// Fails if broken, at 360x740 (narrowest phone), first screen after load:
//   (a) no redeem box / code input, no language control, no tester message on the first screen
//   (b) exactly one ⚙ (shared Dawn Game Settings), >=44px, not overlapping any other visible control
//   (c) ⚙ opens the sheet; language + redeem (+ sound where the game has it) are inside and still work:
//       switching to English changes the game's language key and the sheet's labels; DAWN222 sets the tester
//       unlock flag and Clear removes it (the DAWN222 path is unchanged)
//   (d) the page served the shared lib byte-identical to the pinned MD5; no page errors
// Usage:
//   node tests/screen-first.mjs                         # the repo's index.html, served locally
//   node tests/screen-first.mjs --file other.html       # any other build (e.g. the pre-fix one, to prove it fails)
//   node tests/screen-first.mjs --url https://starbreaker.dawnstudio.app/ # the live site
//   --shot out.png saves the 360x740 first screen. DGS_LIB=/path/dawn-game-settings.js serves that file in
//   place of the shared copy (before it is live).
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const gearCover = () => {
  const W = innerWidth, H = innerHeight;
  const vis = (el) => { for (let n = el; n && n.nodeType === 1; n = n.parentElement) { const s = getComputedStyle(n); if (s.display === "none" || s.visibility === "hidden" || +s.opacity === 0) return false; } const q = el.getBoundingClientRect(); return q.width > 2 && q.height > 2 && q.bottom > 0 && q.top < H && q.right > 0 && q.left < W; };
  const g = document.querySelector(".dgs-gear"); if (!g || !vis(g)) return null; const r = g.getBoundingClientRect();
  const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  if (top !== g && !g.contains(top)) return ["(⚙ itself is covered by " + (top ? top.tagName + "#" + top.id : "nothing") + ")"];
  const hit = (q) => q.left < r.right - 1 && q.right > r.left + 1 && q.top < r.bottom - 1 && q.bottom > r.top + 1;
  const out = [];
  for (const e of document.querySelectorAll("body *")) {
    if (g.contains(e) || e.contains(g) || e.closest(".dgs-veil")) continue;
    const ctrl = e.matches("button,select,input,[role=button],a[href]");
    const ownText = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!(ctrl || ownText) || !vis(e)) continue;
    let boxes = [e.getBoundingClientRect()];
    if (!ctrl) { boxes = []; for (const n of e.childNodes) if (n.nodeType === 3 && n.textContent.trim()) { const rg = document.createRange(); rg.selectNodeContents(n); boxes.push(...rg.getClientRects()); } }
    if (boxes.some(hit)) out.push((e.id ? "#" + e.id + " " : "") + (e.innerText || e.getAttribute("aria-label") || "").trim().slice(0, 20));
  }
  return out;
};
const GAME = {"langKey":"starbreaker-lang","langSel":".langbar","soundSel":"#muteBtn","maxControls":6,"playSel":"#startBtn"};
const LIB_URL = "https://dawnstudio.app/lib/dawn-game-settings/v1/dawn-game-settings.js";
const LIB_MD5 = "9fb2de3978da844b36e9a36433ef20d9";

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
const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
let libServed = null;
await ctx.route(LIB_URL, async (route) => {
  if (process.env.DGS_LIB) { const body = fs.readFileSync(process.env.DGS_LIB); libServed = body; return route.fulfill({ status: 200, contentType: "text/javascript", body }); }
  const r = await route.fetch(); libServed = await r.body(); return route.fulfill({ response: r, body: libServed });
});
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
await page.goto(url, { waitUntil: "load" });
await page.waitForTimeout(5000); // DAWN TESTER UNLOCK + settings retries settle (<=4.2s)

const first = await page.evaluate((G) => {
  const W = innerWidth, H = innerHeight;
  const vis = (el) => { for (let n = el; n && n.nodeType === 1; n = n.parentElement) { const s = getComputedStyle(n); if (s.display === "none" || s.visibility === "hidden" || +s.opacity === 0) return false; } const q = el.getBoundingClientRect(); return q.width > 2 && q.height > 2 && q.bottom > 0 && q.top < H && q.right > 0 && q.left < W; };
  const lab = (e) => (e.innerText || e.value || e.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ").slice(0, 30);
  const ctrls = [...document.querySelectorAll("button,select,input,[role=button],a[href]")].filter(vis);
  const langRe = /^(🌐.*|繁|简|EN|日|한|繁中|繁體中文|English|日本語|한국어)$/i;
  const lang = ctrls.filter((e) => e.hasAttribute("data-lang") || e.tagName === "SELECT" && /lang/i.test(e.id + e.className) || langRe.test(lab(e))).map(lab);
  const redeem = [...document.querySelectorAll("#dawnRedeem,#dawnRedeemInput,.dawn-redeem")].filter(vis).length;
  const text = document.body.innerText;
  const testerMsg = /測試解鎖|Tester unlock|DAWN222/.test([...document.querySelectorAll("body *")].filter((e) => !e.children.length && vis(e)).map((e) => e.textContent).join("\n"));
  const gears = [...document.querySelectorAll(".dgs-gear")].filter(vis);
  const g = gears[0] && gears[0].getBoundingClientRect();
  return { lang, redeem, testerMsg, gears: gears.length, gw: g ? g.width : 0, gh: g ? g.height : 0, persistent: ctrls.map(lab), libMounted: !!window.DawnGameSettingsMounted };
}, GAME);
first.overlaps = await page.evaluate(gearCover) || [];
if (opt("--shot")) await page.screenshot({ path: opt("--shot") });
console.log(`      first screen controls (${first.persistent.length}): ${JSON.stringify(first.persistent)}`);
check(first.redeem === 0, `(a) no redeem box on the first screen (found ${first.redeem})`);
check(first.lang.length === 0, `(a) no language control on the first screen (found ${JSON.stringify(first.lang)})`);
check(!first.testerMsg, "(a) no tester-unlock message on the first screen");
check(first.libMounted && first.gears === 1, `(b) exactly one ⚙ from the shared lib (found ${first.gears})`);
check(first.gw >= 44 && first.gh >= 44, `(b) ⚙ hit area >= 44px (${first.gw}x${first.gh})`);
check(first.overlaps.length === 0, `(b) ⚙ covers no control or HUD text on the first screen (${JSON.stringify(first.overlaps)})`);
check(first.persistent.length <= GAME.maxControls, `(b) first-screen controls ${first.persistent.length} <= ${GAME.maxControls}`);

// (c) sheet holds the moved controls and they still work
if (first.gears === 1) {
  await page.click(".dgs-gear");
  await page.waitForTimeout(250);
  const inSheet = await page.evaluate((G) => {
    const s = document.getElementById("dgsSheet"); const vis = (e) => !!e && e.getBoundingClientRect().height > 2 && getComputedStyle(e).visibility !== "hidden";
    return { open: vis(s), lang: !!s.querySelector(G.langSel) && vis(s.querySelector(G.langSel)), redeem: vis(s.querySelector("#dawnRedeem")), sound: G.soundSel ? vis(s.querySelector(G.soundSel)) : true, title: document.getElementById("dgsTitle").textContent };
  }, GAME);
  check(inSheet.open, "(c) ⚙ opens the settings sheet");
  check(inSheet.lang, "(c) language control is inside the sheet and visible");
  if (!GAME.noRedeem) check(inSheet.redeem, "(c) redeem box is inside the sheet and visible");
  check(inSheet.sound, "(c) sound toggle is inside the sheet and visible");
  // switch language to English from inside the sheet
  const sel = await page.$(`#dgsSheet ${GAME.langSel}`);
  if (sel && (await sel.evaluate((e) => e.tagName)) === "SELECT") await sel.selectOption({ value: GAME.enValue || "en" });
  else await page.click(`#dgsSheet ${GAME.enSel || '[data-lang="en"]'}`);
  await page.waitForTimeout(1100);
  const after = await page.evaluate((G) => ({ key: localStorage.getItem(G.langKey), html: document.documentElement.lang, title: document.getElementById("dgsTitle").textContent }), GAME);
  check(/^en/i.test(after.key || after.html || ""), `(c) English picked in the sheet reaches the game (key=${after.key} html=${after.html})`);
  check(after.title === "⚙ Settings", `(c) sheet labels follow the language (${after.title})`);
  // DAWN222 path (games that carry the shared DAWN TESTER UNLOCK)
  if (!GAME.noRedeem) {
  await page.evaluate(() => { const v = document.getElementById("dgsVeil"); if (!v.classList.contains("on")) document.getElementById("dgsGear").click(); });
  await page.fill("#dgsSheet #dawnRedeemInput", "DAWN222");
  await page.click("#dgsSheet #dawnRedeemBtn");
  await page.waitForTimeout(200);
  const unlocked = await page.evaluate(() => localStorage.getItem("dawn-tester-unlock"));
  check(unlocked === "1", "(c) DAWN222 redeemed inside the sheet sets the tester unlock");
  await page.click("#dgsSheet #dawnRedeemClear");
  await page.waitForTimeout(200);
  check((await page.evaluate(() => localStorage.getItem("dawn-tester-unlock"))) === null, "(c) Clear inside the sheet removes it");
  } else await page.evaluate(() => { const v = document.getElementById("dgsVeil"); if (!v.classList.contains("on")) document.getElementById("dgsGear").click(); });
  await page.click("#dgsClose");
  await page.waitForTimeout(150);
  check(!(await page.evaluate(() => document.getElementById("dgsVeil").classList.contains("on"))), "(c) ✕ closes the sheet");
}
if (GAME.playSel) {
  // the ⚙ must not cover HUD text or controls in play either
  const p2 = await ctx.newPage();
  await p2.goto(url, { waitUntil: "load" }); await p2.waitForTimeout(4500);
  for (const sel of [].concat(GAME.playSel)) { try { await p2.click(sel, { timeout: 4000 }); } catch (e) { console.log("      (play step not clickable: " + sel + ")"); } await p2.waitForTimeout(900); }
  await p2.waitForTimeout(1500);
  const cov = await p2.evaluate(gearCover);
  if (opt("--shot")) await p2.screenshot({ path: opt("--shot").replace(/\.png$/, "-play.png") });
  check(cov !== null, "(b) ⚙ still reachable in play");
  check(cov && cov.length === 0, `(b) ⚙ covers no control or HUD text in play (${JSON.stringify(cov)})`);
}
const md5 = libServed ? crypto.createHash("md5").update(libServed).digest("hex") : null;
check(md5 === LIB_MD5, `(d) shared lib served byte-identical to the pinned MD5 (${md5})`);
check(errors.length === 0, `(d) no page errors ${JSON.stringify(errors)}`);
await browser.close();
if (server) server.close();
console.log(fails ? `\n${fails} FAIL` : "\nALL PASS");
process.exit(fails ? 1 : 0);
