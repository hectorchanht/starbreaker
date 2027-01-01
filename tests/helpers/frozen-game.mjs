// Shared harness of the coverage-paths-*.mjs suites: the real index.html served locally and opened in Chromium, rAF
// frozen, external scripts blocked. fresh() opens a page with the step helpers (__beast, __start, __clearKeys).
// Flags: see harness.mjs.
import { start, reporter } from "./harness.mjs";

export const { url, browser, stop } = await start();
export const { check, knownBug, done } = reporter();
export const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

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
  await stop();
  done();
}
