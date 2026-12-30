// Shared harness of the coverage-paths-*.mjs suites: the real index.html served locally and opened in Chromium, rAF
// frozen, external scripts blocked. fresh() opens a page with the step helpers (__beast, __start, __clearKeys).
// Flags of every suite: [--file x.html] [--strict] (strict: a known bug fails the run too).
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const here = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const strict = argv.includes("--strict");
const file = path.resolve(opt("--file") || path.join(here, "..", "..", "index.html"));
const root = path.dirname(file);
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  const f = p === "/" ? file : path.join(root, p);
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": f.endsWith(".html") ? "text/html; charset=utf-8" : "application/octet-stream" });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
export const url = `http://127.0.0.1:${server.address().port}/`;

let fails = 0, bugs = 0;
export const check = (cond, msg) => { console.log(`${cond ? "PASS" : "FAIL"}  ${msg}`); if (!cond) fails++; };
export const knownBug = (cond, msg) => { console.log(`${cond ? "PASS" : "BUG "}  ${msg}`); if (!cond) bugs++; };
export const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

export const browser = await chromium.launch();
export const ctx = await browser.newContext({ viewport: { width: 900, height: 700 }, hasTouch: true });
await ctx.route((u) => !u.toString().startsWith(url), (r) => r.abort());
await ctx.addInitScript(() => {
  window.__raf = [];
  window.requestAnimationFrame = (cb) => { window.__raf.push(cb); return window.__raf.length; };
  window.cancelAnimationFrame = () => {};
});

export async function fresh(init) {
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

/** Last line of a suite: closes everything, prints the count and exits. */
export async function finish() {
  await browser.close();
  server.close();
  console.log(`\n${fails ? fails + " FAIL" : "ALL PASS"}${bugs ? ` · ${bugs} KNOWN-BUG` : ""}`);
  process.exit(fails || (strict && bugs) ? 1 : 0);
}
