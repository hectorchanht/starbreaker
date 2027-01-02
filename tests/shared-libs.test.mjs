// Every shared Dawn lib a page loads is pinned by its MD5, so a changed release is noticed and tried before the pin moves.
// focus-lock, game-chrome and screen-first pin the lib they drive; the others are pinned here, and a lib nobody pins fails.
// When a pin goes red: run `npm test` against the new lib, then put the new hash in the suite that holds the pin.
// Downloads with retries, no browser: node tests/shared-libs.test.mjs
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { download, reporter, root } from "./helpers/harness.mjs";

const { check, done } = reporter();
const lib = (name) => `https://dawnstudio.app/lib/${name}/v1/${name}.js`;
const PINS = {
  [lib("dawn-glyph")]: "a52a0940053e029ce682628ddb4aa9e9",
  [lib("dawn-teach") + "?v=1.1.0"]: "b0d781de8f6a9fb697d8c4be42e11055",
  [lib("dawn-pack")]: "e319352c48954694129248e9110be37a",
  [lib("dawn-lang")]: "39035c05d89c21b6354204eeeeaf512d",
  [lib("dawn-theme")]: "26a7115669efbf8f7b07ff51c5bad2f6",
  [lib("dawn-404")]: "def79cff47218e94e0b97ad3fc1e5938",
};

const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
const elsewhere = ["focus-lock.mjs", "game-chrome.mjs", "screen-first.mjs"].map((f) => read(`tests/${f}`))
  .filter((s) => /check\(md5 === LIB_MD5/.test(s)).map((s) => s.match(/LIB_URL = "([^"]+)"/)?.[1]);
const used = [...new Set(["index.html", "404.html"].flatMap((f) => read(f).match(/https:\/\/dawnstudio\.app\/lib\/[^"'\s]+\.m?js(?:\?[^"'\s]*)?/g) || []))];
const loose = used.filter((u) => !PINS[u] && !elsewhere.includes(u)), stale = Object.keys(PINS).filter((u) => !used.includes(u));
check(used.length >= 7 && loose.length === 0, `each of the ${used.length} shared libs the pages load has a pin (without: ${JSON.stringify(loose)})`);
check(stale.length === 0, `no pin for a lib the pages no longer load (${JSON.stringify(stale)})`);

for (const [url, want] of Object.entries(PINS)) {
  const got = await download(url).then((r) => crypto.createHash("md5").update(r.body).digest("hex"), (e) => e.message);
  check(got === want, `${url.split("/").pop().split("?")[0]} is the pinned release (${got})`);
}
done();
