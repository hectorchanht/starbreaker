// Publish gate, offline (coverage burn 5, 2026-12-28). Cloudflare Pages uploads this whole repo;
// functions/_middleware.js + _routes.json decide what the public can read. The dawn-publish workflow checks
// the lists with a downloaded tool; this suite runs the middleware itself, with no network and no deps.
//   1. every published path (and the spellings Pages redirects to one) reaches the site
//   2. every other tracked file answers 404 with the site's own page: tests, README, workflows, configs
//   3. encoded / dotted / look-alike paths do not slip through; HEAD has no body; 404s are never cached
//   4. the allowlist has no wildcard and names real files; everything index.html and the manifest load is on it
//
//   node tests/publish.test.mjs
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(root, f), "utf8");
let fails = 0;
const check = (cond, msg) => { console.log(`${cond ? "PASS" : "FAIL"}  ${msg}`); if (!cond) fails++; };

// Node wants an import attribute for JSON and Cloudflare's bundler does not: inline the two JSON files, run the rest as is.
let inlined = 0;
const code = read("functions/_middleware.js").replace(/^import (\w+) from '\.\.\/([\w.-]+\.json)';$/gm, (_, name, file) => { inlined++; return `const ${name} = ${read(file)};`; });
if (inlined !== 2) { console.error(`FAIL  expected 2 JSON imports in functions/_middleware.js, found ${inlined}`); process.exit(1); }
const { onRequest } = await import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));

const HOST = "https://starbreaker.dawnstudio.app";
async function ask(p, method = "GET") {
  const asked = [];
  const env = { ASSETS: { fetch: async (u) => { asked.push(new URL(u).pathname); return new Response("SITE 404 PAGE"); } } };
  const res = await onRequest({ request: new Request(HOST + p, { method }), env, next: async () => new Response("SITE FILE") });
  return { status: res.status, body: await res.text(), headers: res.headers, asked };
}

const routes = JSON.parse(read("_routes.json"));
const tracked = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" }).split("\0").filter(Boolean);
const fileOf = (p) => (p === "/" ? "index.html" : p === "/404" ? "404.html" : p.slice(1));
const published = new Set(routes.exclude.map(fileOf));

// ---------- 1. the site answers ----------
{
  const bad = [];
  for (const p of [...routes.exclude, "/index.html", "/index", "/404.html", "/?utm_source=x"]) { const r = await ask(p); if (r.status !== 200 || r.body !== "SITE FILE") bad.push(p); }
  check(bad.length === 0, `every published path and its Pages spellings reach the site (blocked: ${JSON.stringify(bad)})`);
}

// ---------- 2. repo-only files do not ----------
{
  const hidden = tracked.filter((f) => !published.has(f)), leaked = [];
  for (const f of hidden) { const r = await ask("/" + f); if (r.status !== 404 || r.body !== "SITE 404 PAGE" || r.asked.join() !== "/404") leaked.push(f); }
  check(hidden.includes("README.md") && hidden.includes("tests/package.json") && hidden.includes("functions/_middleware.js") && hidden.includes("_routes.json"), `the repo-only list is real (${hidden.length} files)`);
  check(leaked.length === 0, `every repo-only file answers the site's own 404 (leaked: ${JSON.stringify(leaked)})`);
}

// ---------- 3. odd spellings, HEAD, headers ----------
{
  const odd = ["/README", "/tests", "/tests/", "/%74ests/package.json", "/tests%2Fpackage.json", "/x/../README.md", "/./README.md", "//README.md", "/README.md/", "/README.md?x=/", "/.git/config", "/.git/HEAD", "/.env", "/.github/workflows/tests.yml", "/index.html/../README.md", "/logo.png/../tests/gameplay.mjs", "/logo.png.bak", "/xlogo.png", "/LOGO.png", "/no-such-page"];
  const through = [];
  for (const p of odd) if ((await ask(p)).status !== 404) through.push(p);
  check(through.length === 0, `encoded, dotted and look-alike paths stay 404 (through: ${JSON.stringify(through)})`);
  const g = await ask("/README.md"), h = await ask("/README.md", "HEAD");
  check(h.status === 404 && h.body === "", "HEAD on a hidden path: 404, no body");
  check(g.headers.get("cache-control") === "no-store" && /^text\/html/.test(g.headers.get("content-type")) && g.headers.get("x-content-type-options") === "nosniff", "a 404 is HTML, nosniff and never cached (a file published later shows at once)");
}

// ---------- 4. the lists fit the site ----------
{
  check(routes.include.join() === "/*", `the middleware runs on every path that is not published (${routes.include})`);
  check(!routes.exclude.some((p) => p.includes("*")), "the allowlist holds exact paths, no wildcard");
  const missing = [...published].filter((f) => !existsSync(join(root, f)) || !tracked.includes(f));
  check(missing.length === 0, `every published path is a tracked file (missing: ${JSON.stringify(missing)})`);
  const html = read("index.html"), manifest = JSON.parse(read("manifest.webmanifest"));
  const uses = [...html.matchAll(/(?:src|href|content)="([^"]+)"/g)].map((m) => m[1])
    .concat(manifest.icons.map((i) => i.src), manifest.start_url)
    .filter((u) => /^\/(?!\/)/.test(u) || u.startsWith(HOST + "/")).map((u) => new URL(u, HOST).pathname);
  const blocked = [];
  for (const p of new Set(uses)) if ((await ask(p)).status !== 200 || !existsSync(join(root, fileOf(p)))) blocked.push(p);
  check(new Set(uses).size >= 6 && blocked.length === 0, `everything index.html and the manifest point to is published (${new Set(uses).size} paths, blocked: ${JSON.stringify(blocked)})`);
}

console.log(`\n${fails ? fails + " FAIL" : "ALL PASS"}`);
process.exit(fails ? 1 : 0);
