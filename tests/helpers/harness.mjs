// Shared browser-test harness: the real index.html served locally, no network, optionally with rAF frozen.
// Flags of every suite: [--file x.html] [--strict] (strict: a known bug fails the run too).
// BROWSER=webkit runs a suite in Safari's engine instead of Chromium (local only: CI installs Chromium).
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as engines from "playwright";

export const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

export function reporter() {
  let fails = 0, bugs = 0;
  const strict = process.argv.includes("--strict");
  return {
    check: (cond, msg) => { console.log(`${cond ? "PASS" : "FAIL"}  ${msg}`); if (!cond) fails++; },
    // the bug is filed, so the run stays green while it is there; once it is gone the run goes red until the check becomes a plain check()
    knownBug: (cond, msg) => { console.log(cond ? `FAIL  fixed? turn this knownBug into check: ${msg}` : `BUG   ${msg}`); if (cond) fails++; else bugs++; },
    done: () => { console.log(`\n${fails ? fails + " FAIL" : "ALL PASS"}${bugs ? ` · ${bugs} KNOWN-BUG` : ""}`); process.exit(fails || (strict && bugs) ? 1 : 0); },
  };
}

/** Value of a command-line option, or null. */
export const flag = (k) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : null; };

/** The page under test: --url (a live site), else --file or the repo's index.html served locally. Close `server` when there is one. */
export async function site() {
  if (flag("--url")) return { url: flag("--url"), server: null };
  const index = path.resolve(flag("--file") || path.join(root, "index.html"));
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, "http://x").pathname), f = p === "/" ? index : path.join(root, p);
    if ((f !== index && !f.startsWith(root + path.sep)) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": f.endsWith(".html") ? "text/html; charset=utf-8" : "application/octet-stream" });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return { url: `http://127.0.0.1:${server.address().port}/`, server };
}

const kept = new Map();
/** A shared lib or font, downloaded once per suite, with 4 tries: a network blip must not read as a broken game. */
export function download(address, headers = {}) {
  const once = async () => {
    for (let left = 3, wait = 500; ; left--, wait *= 3) {
      try {
        const r = await fetch(address, { headers, signal: AbortSignal.timeout(10e3) });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return { status: 200, headers: { "content-type": r.headers.get("content-type") || "", "access-control-allow-origin": "*" }, body: Buffer.from(await r.arrayBuffer()) };
      } catch (e) {
        if (!left) throw new Error(`network: ${address} did not answer in 4 tries (${e.message})`);
        await new Promise((r) => setTimeout(r, wait));
      }
    }
  };
  if (!kept.has(address)) kept.set(address, once());
  return kept.get(address);
}
const OUTSIDE = /^https:\/\/(dawnstudio\.app\/lib|fonts\.googleapis\.com|fonts\.gstatic\.com)\//;
const answer = async (route) => {
  const q = route.request();
  try { await route.fulfill(await download(q.url(), { "user-agent": q.headers()["user-agent"] })); }
  catch (e) { console.log(`WARN  ${e.message}`); await route.abort().catch(() => {}); }
};
/** Gives a browser context the real shared libs and fonts through download(), and keeps test visits to the live site out of its analytics. */
export const steady = async (ctx) => { await ctx.route(OUTSIDE, answer); await ctx.route(/^https:\/\/[^/]*\.posthog\.com\//, (r) => r.abort()); };

/** The page under test plus one browser. open() gives a page in its own context (own localStorage). */
export async function start() {
  const { url, server } = await site();
  const browser = await engines[process.env.BROWSER || "chromium"].launch();

  /** libs: { "dawn-focus-lock": "js source" } answers that shared lib; real: the real libs and fonts; every other outside request is refused.
   *  as: serves the local page under that address, for code that runs on the live host only. sent: every refused request with a body. */
  async function open({ at: where = "", libs = {}, real = false, as, init, freeze = false, context = {} } = {}) {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, hasTouch: true, ...context });
    const sent = [];
    await ctx.route((u) => !u.toString().startsWith(url), async (r) => {
      const q = r.request();
      if (as && q.url().startsWith(as)) { const f = await fetch(url + q.url().slice(as.length)); return r.fulfill({ status: f.status, contentType: f.headers.get("content-type") || "", body: Buffer.from(await f.arrayBuffer()) }); }
      if (q.method() === "POST") sent.push({ url: q.url(), body: q.postData() });
      const lib = Object.keys(libs).find((k) => r.request().url().endsWith(`/${k}.js`));
      if (lib) return r.fulfill({ contentType: "text/javascript", body: libs[lib] });
      return real && OUTSIDE.test(r.request().url()) ? answer(r) : r.abort();
    });
    if (freeze) await ctx.addInitScript(() => { window.__raf = []; window.requestAnimationFrame = (cb) => window.__raf.push(cb); window.cancelAnimationFrame = () => {}; });
    if (init) await ctx.addInitScript(init);
    const page = await ctx.newPage(), errors = [], warnings = [];
    page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
    page.on("console", (m) => { if (m.type() === "warning") warnings.push(m.text()); });
    await page.goto((as || url) + where, { waitUntil: "load" });
    return { page, errors, warnings, sent, close: () => ctx.close() };
  }
  return { url, browser, open, stop: async () => { await browser.close(); server?.close(); } };
}
