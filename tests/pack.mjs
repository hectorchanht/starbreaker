// starbreaker — the starter pack gives looks only, and a run carries nothing into the next one (the reason this game has no progress save).
//   node tests/pack.mjs [--file x.html | --url https://starbreaker.dawnstudio.app/]
// Fails if broken:
//   (a) a finished run stores a key outside the list below, the record holds more than best numbers, or a rich record changes how a run starts;
//   (b) the card shows before the first finished run, does not fit 320px, prints other items, or gives something without the tester unlock;
//   (c) a bought pack is not worn, comes back for sale after a reload, or changes a number of the run;
//   (d) blocked storage: the pack is given although it cannot be kept.
import { start, reporter } from "./helpers/harness.mjs";

const { check, done } = reporter();
const { open, stop } = await start();
const KEYS = ["starbreaker-lang", "starbreaker-diff", "starbreaker-best", "starbreaker-pack", "dawn-theme", "dawn-tester-unlock", "dawn-focus-lock", "dawn-anon-id", "dawn-last-visit", "dawn-teach:starbreaker"]; // anon-id, last-visit: analytics, live host only
const phone = { real: true, context: { viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" } };
const button = "#dgsSheet #dawnPack button";
const first = (page) => page.evaluate(() => { document.getElementById("startBtn").click(); const { enemies, parts, ang, t, ...run } = S; return JSON.stringify({ ...run, runTime: 0, toSpawn: 0, spawnT: 0 }); });
const fall = (page) => page.evaluate(() => { S.kills = 30; S.wave = 4; S.bestCombo = 12; S.hp = 0; gameOver(); });

const a = await open({ ...phone, freeze: true });
const plain = await first(a.page);
check(!(await a.page.$(button)), "(b) no pack before the first finished run");
await fall(a.page);
const left = await a.page.evaluate(() => ({ keys: Object.keys(localStorage), best: Object.keys(JSON.parse(localStorage.getItem(BEST_KEY))).sort().join() }));
check(left.keys.every((k) => KEYS.includes(k)), `(a) a finished run stores no currency and no collection (${left.keys})`);
check(left.best === "combo,kills,runs,time,wave", `(a) the record is best numbers only (${left.best})`);
await a.page.waitForSelector(button, { state: "attached" });
await a.page.evaluate(() => document.getElementById("dgsGear").click());
const card = await a.page.evaluate((b) => { const s = document.getElementById("dgsSheet"); return { h: document.querySelector(b).getBoundingClientRect().height, wide: s.scrollWidth <= s.clientWidth, list: [...document.querySelectorAll("#dawnPack li")].map((l) => l.innerText.replace(/\s+/g, "")).join() }; }, button);
check(card.h >= 44 && card.wide, `(b) the card fits 320px with a 44px button (${JSON.stringify(card)})`);
check(await a.page.evaluate(() => [...document.querySelectorAll("#dawnPack li")].every((l) => l.querySelector("svg"))), "(b) each look has its sign");
check(card.list === "碎星金刃×1,金焰刀光×1,踏星殘影×1", `(b) the card prints the three looks (${card.list})`);
await a.page.tap(button);
check(await a.page.evaluate(() => LOOK === PLAIN && !packOwned()) && /付款未開通/.test(await a.page.innerText("#dawnPack [role=status]")), "(b) no unlock: nothing given, and the card says so");
await a.page.evaluate(() => localStorage.setItem("dawn-tester-unlock", "1")); await a.page.tap(button);
check(await a.page.evaluate(() => LOOK === STAR && packOwned()) && !(await a.page.$(button)), "(c) unlocked: the looks are on and the card is gone");
await a.page.reload({ waitUntil: "load" }); await a.page.waitForTimeout(1000);
check(await a.page.evaluate(() => LOOK === STAR) && !(await a.page.$(button)), "(c) after a reload: still worn, not for sale");
const worn = await first(a.page);
check(worn === plain, `(a)(c) a run with the pack and a rich record starts exactly like the very first one${worn === plain ? "" : ` (${plain} / ${worn})`}`);
const blade = await a.page.evaluate(() => { S.slashT = .18; render(); const c = document.querySelector("canvas"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - 246) < 4 && Math.abs(d[i + 1] - 210) < 4 && Math.abs(d[i + 2] - 119) < 4) n++; return n; });
check(blade > 20, `(c) the gold blade is drawn (${blade} px)`);
check(a.errors.length === 0, `no page errors ${JSON.stringify(a.errors)}`); await a.close();

const b = await open({ ...phone, init: () => { Storage.prototype.setItem = () => { throw new Error("blocked"); }; } });
await b.page.evaluate(() => { window.dawnTesterUnlocked = () => true; window.loadBest = () => ({ runs: 1 }); });
await b.page.waitForSelector(button, { state: "attached" });
check(await b.page.evaluate((q) => { document.querySelector(q).click(); return LOOK === PLAIN && /存檔失敗/.test(document.querySelector("#dawnPack").innerText + document.querySelector("#dawnPack").textContent); }, button), "(d) a pack that cannot be kept is not given, and the card says so");
await b.close(); await stop(); done();
