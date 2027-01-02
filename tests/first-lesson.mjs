// starbreaker — the first lesson (shared DawnTeach; spec: dawn-ai canon/Fleet-Mode-Specs.md §1). Runs the real page in real time.
// Fails if broken:
//   (a) a new player gets no lesson, a step ends without its own event, or the strip leaves the 320px screen or covers a control;
//   (b) more beasts stand at once than the strip prints while the lesson runs, or the limit stays after it;
//   (c) skipping it, or doing it, does not end it, or a reload shows it again; a player with a record gets it.
//   node tests/first-lesson.mjs [--file other.html | --url https://starbreaker.dawnstudio.app/] [--shot out.png]
import { start, reporter, steady, flag } from "./helpers/harness.mjs";

const { url, browser, stop } = await start(), { check, done } = reporter();
const ctx = await browser.newContext({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true });
await steady(ctx);
const errors = [];
async function open(seed = {}) {
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(url, { waitUntil: "load" });
  await page.evaluate((s) => { localStorage.clear(); for (const k in s) localStorage.setItem(k, s[k]); }, seed);
  return boot(page);
}
async function boot(page) { await page.reload({ waitUntil: "load" }); await page.waitForFunction(() => window.DawnTeach && document.querySelector(".dgs-gear")); await page.tap("#startBtn"); return page; }
const strip = (page) => page.evaluate(() => {
  const e = document.querySelector("#teach .dtc"); if (!e || e.hidden || !e.offsetWidth) return null;
  const r = e.getBoundingClientRect(), hit = (q) => q.width && q.left < r.right && q.right > r.left && q.top < r.bottom && q.bottom > r.top;
  return { step: TEACH.step, cap: e.querySelector(".dtc-cap").textContent, said: e.querySelector("[role=status]").textContent, inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0,
    covers: [...document.querySelectorAll("button,#stick")].filter((b) => !e.contains(b) && b.checkVisibility({ visibilityProperty: true }) && hit(b.getBoundingClientRect())).map((b) => b.id), lit: document.querySelector(".dtc-target")?.id };
});

let page = await open();
let s = await strip(page);
check(s && s.step === "move" && s.lit === "stick" && s.said, `(a) a new player's first wave starts with the move step ${JSON.stringify(s)}`);
check(s && s.inside && !s.covers.length, `(a) the strip is inside the 320px screen and covers no control ${JSON.stringify(s?.covers)}`);
if (flag("--shot")) await page.screenshot({ path: flag("--shot") });
const max = Number((s?.cap.match(/\d+/) || [0])[0]);
const live = () => page.evaluate(() => S.enemies.filter((e) => !e.dead).length);
// nobody fights back: the field fills up to the printed limit and stays there
await page.evaluate(() => { for (let i = 0; i < 400; i++) { S.hp = 100; update(.03); } });
check(max > 0 && (await live()) === max, `(b) after 12 s without a fight ${await live()} beasts stand, the strip prints ≤ ${max}`);
check((await strip(page))?.step === "move", "(a) standing still does not end the move step");
await page.evaluate(() => { S.enemies = []; attack(); });
check((await strip(page))?.step === "move", "(a) a sweep at nothing ends no step");
await page.evaluate(() => { keys.KeyW = true; for (let i = 0; i < 20; i++) update(.03); keys.KeyW = false; });
check((await strip(page))?.step === "break", "(a) walking ends the move step");
await page.evaluate(() => { spawn(); const e = S.enemies.at(-1); e.hp = 1e6; e.x = S.px + Math.cos(S.ang); e.y = S.py + Math.sin(S.ang); S.atkCd = 0; attack(); });
check((await strip(page))?.step === "away", "(a) a landed sweep ends the break step");
await page.evaluate(() => { S.hitstop = 0; const e = S.enemies.at(-1); e.stun = 0; e.state = "wind"; e.windT = .4; e.x = S.px + 3; e.y = S.py; e.kbx = e.kby = 0; update(.01); });
check((await strip(page)) === null && !(await page.evaluate(() => document.querySelector(".dtc-target"))), "(a) stepping away from the flashing fangs ends the lesson");
await page.evaluate(() => { S.hitstop = 0; for (let i = 0; i < 300; i++) { S.hp = 100; update(.03); } });
check((await live()) > max, `(b) the limit is gone after the lesson (${await live()} beasts)`);
await boot(page);
check((await strip(page)) === null, "(c) a reload does not teach again");
await page.close();

page = await open();
await page.tap("[data-dtc-skip]");
check((await strip(page)) === null, "(c) one tap on the skip button ends it");
await boot(page);
check((await strip(page)) === null, "(c) a skipped lesson stays skipped after a reload");
await page.close();

page = await open({ "starbreaker-best": JSON.stringify({ kills: 3, wave: 1, combo: 2, time: 20, runs: 1 }) });
check((await strip(page)) === null, "(c) a player with a record is not taught");
check(!errors.length, `no page errors ${errors}`);
await stop();
done();
