// Wiring gate: a suite nobody runs guards nothing, and a share card with wrong sizes breaks silently.
// Pure fs checks, no deps, no network: node tests/wiring.test.mjs
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)), root = join(here, "..");
const read = (p) => readFileSync(join(root, p), "utf8");
let fails = 0;
const check = (cond, msg) => { console.log(`${cond ? "PASS" : "FAIL"}  ${msg}`); if (!cond) fails++; };

// every suite runs in `npm test`, and CI runs `npm test` on every push
const steps = JSON.parse(read("tests/package.json")).scripts.test.split("&&").map((s) => s.trim());
const suites = readdirSync(here).filter((f) => f.endsWith(".mjs"));
const unrun = suites.filter((f) => !steps.includes(`node ${f}`));
check(suites.length >= 23 && unrun.length === 0, `npm test runs every suite in tests/ (${suites.length}, not run: ${JSON.stringify(unrun)})`);

// known bugs do not fail the run, so the list is pinned: a new one needs a todo in .planning/todos/ and a line here
const KNOWN = { "gameplay.mjs": 1, "coverage-paths-4.mjs": 6, "coverage-paths-6.mjs": 2, "coverage-paths-7.mjs": 2, "coverage-paths-8.mjs": 3, "coverage-paths-9.mjs": 1 };
const found = Object.fromEntries(suites.map((f) => [f, readFileSync(join(here, f), "utf8").match(/\bknownBug\)?\(/g)?.length]).filter(([, n]) => n));
const drift = [...new Set([...Object.keys(KNOWN), ...Object.keys(found)])].filter((f) => KNOWN[f] !== found[f]).map((f) => `${f}: ${found[f] || 0}, pinned ${KNOWN[f] || 0}`);
check(drift.length === 0, `known-bug checks are the pinned ones (${JSON.stringify(drift)})`);

const ci = read(".github/workflows/tests.yml");
check(/^ {2}push:\s*$/m.test(ci) && /^ {2}pull_request:\s*$/m.test(ci) && /^\s*- run: npm test\s*$/m.test(ci) && !/continue-on-error/.test(ci), "CI runs npm test on every push and pull request, and a red run stays red");

// share card and install icons: the declared sizes are the real ones
const png = (p) => { const b = readFileSync(join(root, p)); return b.toString("latin1", 1, 4) === "PNG" ? `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}` : "not a png"; };
const html = read("index.html"), site = "https://starbreaker.dawnstudio.app/";
const meta = (k) => html.match(new RegExp(`<meta (?:property|name)="${k}" content="([^"]*)"`))?.[1];
check(meta("og:image") === `${site}og.png` && meta("twitter:image") === meta("og:image"), `og and twitter share the same absolute image (${meta("og:image")})`);
check(png("og.png") === `${meta("og:image:width")}x${meta("og:image:height")}`, `og.png is the declared size (${png("og.png")})`);
check(meta("og:url") === site, `og:url is the canonical address (${meta("og:url")})`);
check(["description", "og:description", "twitter:description"].every((k) => meta(k)?.length > 20), "description, og and twitter descriptions are filled");
const icons = JSON.parse(read("manifest.webmanifest")).icons;
const wrong = icons.filter((i) => png(i.src.slice(1)) !== i.sizes).map((i) => i.src);
check(icons.length >= 3 && wrong.length === 0, `each manifest icon has its declared size (wrong: ${JSON.stringify(wrong)})`);

console.log(fails ? `\n${fails} FAIL` : "\nALL PASS");
process.exit(fails ? 1 : 0);
