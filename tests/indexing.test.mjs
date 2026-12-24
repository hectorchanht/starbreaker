// Indexing gate: canonical + robots + sitemap must stay crawlable.
// Pure fs checks, no deps: node tests/indexing.test.mjs
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? "ok   " : "FAIL ") + msg); if (!cond) fails++; };
const html = readFileSync(join(root, "index.html"), "utf8");
ok(html.includes('<link rel="canonical" href="https://starbreaker.dawnstudio.app/"'), "canonical is https://starbreaker.dawnstudio.app/");
const robots = readFileSync(join(root, "robots.txt"), "utf8");
ok(/^User-agent: \*$/m.test(robots) && /^Allow: \/$/m.test(robots), "robots allows crawling");
ok(robots.includes("Sitemap: https://starbreaker.dawnstudio.app/sitemap.xml"), "robots lists sitemap");
const sitemap = readFileSync(join(root, "sitemap.xml"), "utf8");
ok(sitemap.includes("<loc>https://starbreaker.dawnstudio.app/</loc>"), "sitemap lists canonical URL");
if (fails) { console.error(`indexing gate: ${fails} failure(s)`); process.exit(1); }
console.log("indexing gate: all checks passed");
