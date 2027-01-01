// How much of index.html's own script the whole suite really runs (V8 coverage, merged over every page of every suite).
//   cd tests && node tools/js-coverage.mjs          # runs npm test (about 2 min), prints the total and each piece that never ran
// The same file is preloaded into each suite (--import) with JS_COV_DIR set, and records coverage as pages close.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const self = fileURLToPath(import.meta.url), tests = path.join(path.dirname(self), ".."), dir = process.env.JS_COV_DIR;
if (dir) await record(); else report();

async function record() {
  const { chromium } = await import("playwright");
  const launch = chromium.launch.bind(chromium), open = new Set(); let n = 0;
  const save = async (page) => {
    if (!open.delete(page)) return;
    const own = (await page.coverage.stopJSCoverage()).filter((e) => /^(http:\/\/127\.0\.0\.1:\d+|https:\/\/starbreaker\.dawnstudio\.app)\/(index\.html)?(\?.*)?$/.test(e.url));
    fs.writeFileSync(path.join(dir, `${process.pid}-${n++}.json`), JSON.stringify(own.map(({ source, functions }) => ({ source, functions }))));
  };
  const watch = async (page) => {
    await page.coverage.startJSCoverage({ resetOnNavigation: false }); open.add(page);
    const close = page.close.bind(page); page.close = async (...a) => { await save(page); return close(...a); }; return page;
  };
  chromium.launch = async (...args) => {
    const b = await launch(...args), newContext = b.newContext.bind(b), newPage = b.newPage.bind(b), close = b.close.bind(b);
    b.newContext = async (...a) => {
      const c = await newContext(...a), np = c.newPage.bind(c), cc = c.close.bind(c);
      c.newPage = async () => watch(await np());
      c.close = async (...x) => { for (const p of [...open]) if (p.context() === c) await save(p); return cc(...x); }; return c;
    };
    b.newPage = async (...a) => watch(await newPage(...a));
    b.close = async (...a) => { for (const p of [...open]) await save(p); return close(...a); }; return b;
  };
}

function report() {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "js-cov-"));
  const run = spawnSync("npm", ["test"], { cwd: tests, encoding: "utf8", maxBuffer: 1e8, env: { ...process.env, JS_COV_DIR: out, NODE_OPTIONS: `--import ${self}` } });
  if (run.status !== 0) { console.log(run.stdout.slice(-3000), run.stderr.slice(-3000)); fs.rmSync(out, { recursive: true }); console.log("npm test is red, no coverage figure"); process.exit(1); }
  const html = fs.readFileSync(path.join(tests, "..", "index.html"), "utf8"), scripts = new Map();
  for (const f of fs.readdirSync(out)) for (const e of JSON.parse(fs.readFileSync(path.join(out, f)))) {
    if (!e.source || !html.includes(e.source)) continue;
    const m = scripts.get(e.source) || { ran: new Uint8Array(e.source.length), fns: new Map() }; scripts.set(e.source, m);
    const here = new Uint8Array(e.source.length);
    for (const fn of e.functions) {
      for (const r of fn.ranges) here.fill(r.count > 0 ? 1 : 0, r.startOffset, r.endOffset);
      const k = fn.ranges[0].startOffset; m.fns.set(k, (m.fns.get(k) || 0) + fn.ranges[0].count);
    }
    here.forEach((v, i) => { if (v) m.ran[i] = 1; });
  }
  fs.rmSync(out, { recursive: true });
  let chars = 0, ran = 0, fns = 0, called = 0;
  for (const [src, m] of scripts) {
    const at = html.indexOf(src), line = (i) => html.slice(0, at + i).split("\n").length;
    for (let i = 0; i < src.length; i++) if (/\S/.test(src[i])) { chars++; ran += m.ran[i]; }
    fns += m.fns.size; called += [...m.fns.values()].filter(Boolean).length;
    for (let i = 0; i < src.length; i++) if (!m.ran[i]) { let j = i; while (j < src.length && !m.ran[j]) j++; const piece = src.slice(i, j).trim(); if (piece.length > 12) console.log(`never ran  index.html:${line(i)}  ${piece.slice(0, 100).replace(/\n/g, " ")}`); i = j; }
  }
  console.log(`\nindex.html script: ${(100 * ran / chars).toFixed(1)}% of characters ran, ${called}/${fns} functions called`);
}
