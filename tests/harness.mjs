// Shared browser-test harness: the real index.html in Chromium, no network, optionally with rAF frozen.
// Taken from coverage-paths-6.mjs so a new suite no longer copies it (todo share-test-harness).
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

export const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

export function reporter() {
  let fails = 0, bugs = 0;
  const strict = process.argv.includes("--strict");
  return {
    check: (cond, msg) => { console.log(`${cond ? "PASS" : "FAIL"}  ${msg}`); if (!cond) fails++; },
    knownBug: (cond, msg) => { console.log(`${cond ? "PASS" : "BUG "}  ${msg}`); if (!cond) bugs++; },
    done: () => { console.log(`\n${fails ? fails + " FAIL" : "ALL PASS"}${bugs ? ` · ${bugs} KNOWN-BUG` : ""}`); process.exit(fails || (strict && bugs) ? 1 : 0); },
  };
}

/** Static server on the repo root plus one browser. open() gives a page in its own context (own localStorage). */
export async function start() {
  const at = process.argv.indexOf("--file");
  const index = path.resolve(at >= 0 ? process.argv[at + 1] : path.join(root, "index.html"));
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, "http://x").pathname), f = p === "/" ? index : path.join(root, p);
    if ((f !== index && !f.startsWith(root + path.sep)) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": f.endsWith(".html") ? "text/html; charset=utf-8" : "application/octet-stream" });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();

  /** libs: { "dawn-focus-lock": "js source" } answers that shared lib; every other outside request is refused. */
  async function open({ at: where = "", libs = {}, init, freeze = false, context = {} } = {}) {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, hasTouch: true, ...context });
    await ctx.route((u) => !u.toString().startsWith(url), (r) => {
      const lib = Object.keys(libs).find((k) => r.request().url().endsWith(`/${k}.js`));
      return lib ? r.fulfill({ contentType: "text/javascript", body: libs[lib] }) : r.abort();
    });
    if (freeze) await ctx.addInitScript(() => { window.__raf = []; window.requestAnimationFrame = (cb) => window.__raf.push(cb); window.cancelAnimationFrame = () => {}; });
    if (init) await ctx.addInitScript(init);
    const page = await ctx.newPage(), errors = [], warnings = [];
    page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
    page.on("console", (m) => { if (m.type() === "warning") warnings.push(m.text()); });
    await page.goto(url + where, { waitUntil: "load" });
    return { page, errors, warnings, close: () => ctx.close() };
  }
  return { url, open, stop: async () => { await browser.close(); server.close(); } };
}
