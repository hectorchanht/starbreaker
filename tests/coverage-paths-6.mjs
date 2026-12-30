// starbreaker — coverage burn 6 (2026-12-28): aiming seam and across-session paths the other suites leave untested.
// Same harness as coverage-paths-4.mjs: the real index.html in Chromium, rAF frozen, external scripts
// blocked, the game's own globals stepped by hand.
//   1. aiming seam: hits still land across ±π and after many full turns either way
//   2. 戰績 tab picked inside the 650 ms before the record card: the card must not open over it
//   3. a real page reload keeps language, difficulty and best record
//   4. redeem box: Enter key, survives a reload, follows the language
//   5. known bugs (reported, not fixed): keys typed in the redeem box also drive a live round
//
//   node tests/coverage-paths-6.mjs [--file x.html] [--strict]
import { check, knownBug, fresh, finish } from "./helpers/frozen-game.mjs";

// ---------- 1. aiming seam ----------
{
  const { page, errors } = await fresh();
  const r = await page.evaluate(() => {
    __start();
    const hit = (ang, off) => { S.enemies = []; S.combo = 0; S.atkCd = 0; S.px = S.py = 0; S.ang = ang; const e = __beast(2, 2, off); const h = e.hp; attack(); return h - e.hp; };
    const angs = [Math.PI, -Math.PI, Math.PI - .01, 21 * Math.PI, -21 * Math.PI, 400.5, -400.5];
    return { inside: angs.flatMap((a) => [hit(a, 1), hit(a, -1)]), outside: angs.flatMap((a) => [hit(a, 1.3), hit(a, -1.3), hit(a, Math.PI)]) };
  });
  check(r.inside.every((d) => d === 34), `beasts 57° either side are hit at every facing, across ±π and after 10+ full turns (${r.inside})`);
  check(r.outside.every((d) => d === 0), `beasts 74° off or behind are missed at the same facings (${r.outside})`);
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- 2. 戰績 picked before the record card opens ----------
{
  // stand-in for the shared chrome lib: only the calls the game makes; the real one is in game-chrome.mjs
  const { page, errors } = await fresh(() => {
    window.DawnGameChrome = { mount: (el, o) => { let cur = o.active; window.__tab = (k) => { if (o.onTab(k) !== false) cur = k; return cur; };
      return { active: () => cur, setActive: (k) => { cur = k; }, relabel() {}, measure() {} }; } };
  });
  const open = () => page.evaluate(() => ["startScreen", "overScreen", "recScreen"].filter((id) => !document.getElementById(id).classList.contains("hidden")).join());
  const live = await page.evaluate(() => { __start(); return __tab("records"); });
  check(live === "play" && await open() === "", `mid-round the tab is refused and no card opens (${live})`);
  await page.evaluate(() => { S.kills = 5; S.hp = 0; gameOver(); __tab("records"); });
  await page.waitForTimeout(900);
  check(await open() === "recScreen", `戰績 picked right after 力盡 stays open; the record card does not cover it (${await open()})`);
  await page.evaluate(() => __tab("play"));
  check(await open() === "overScreen", `back on 出陣 the finished run's card is there (${await open()})`);
  const kills = await page.evaluate(() => document.getElementById("rKills").textContent);
  check(kills === "5", `…with its final kills (${kills})`);
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- 3. reload ----------
{
  const { page, errors } = await fresh();
  await page.evaluate(() => { localStorage.clear(); document.querySelector('.langbtn[data-lang="ja"]').click(); document.querySelector(".diffbtn").click(); __start(); S.kills = 9; S.wave = 3; S.bestCombo = 6; S.runTime = 71; S.hp = 0; gameOver(); });
  await page.reload({ waitUntil: "load" });
  const r = await page.evaluate(() => { fillRecords(); const t = (id) => document.getElementById(id).textContent; return { lang: LANG, html: document.documentElement.lang, on: document.querySelector(".langbtn.on").dataset.lang, start: t("startLbl") === I18N.ja.start, diff: DIFF_ID, name: document.querySelector(".diffName").textContent === I18N.ja.diffNames.hard, count: waveCount(1), rec: [t("bKills"), t("bWave"), t("bTime")].join(), card: !document.getElementById("startScreen").classList.contains("hidden") }; });
  check(r.lang === "ja" && r.html === "ja" && r.on === "ja" && r.start, `the language picked by tap is back after a reload (${r.lang}, ${r.html}, ${r.on})`);
  check(r.diff === "hard" && r.name && r.count === 13, `so is the difficulty, printed and applied (${r.diff}, wave 1 = ${r.count})`);
  check(r.rec === "9,3,01:11", `so is the best record (${r.rec})`);
  check(r.card, "a reload lands on the start card, not in a round");
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.evaluate(() => localStorage.clear()); await page.close();
}

// ---------- 4. redeem box ----------
{
  const { page, errors } = await fresh();
  await page.waitForSelector("#dawnRedeemInput", { state: "attached" });
  const enter = (code) => page.evaluate((c) => { const i = document.getElementById("dawnRedeemInput"); i.value = c; i.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })); return dawnTesterUnlocked(); }, code);
  check(await enter("DAWN") === false && await enter("dawn222") === true, "Enter submits the code: wrong one refused, right one unlocks");
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("#dawnRedeemClear", { state: "attached" });
  check(await page.evaluate(() => dawnTesterUnlocked() && !document.getElementById("dawnRedeemInput")), "the unlock survives a reload and the box offers Clear instead of the input");
  await page.evaluate(() => applyLang("en"));
  await page.waitForTimeout(1000);   // the box polls the language every 800 ms
  const label = await page.evaluate(() => document.getElementById("dawnRedeemClear").textContent);
  check(label === "Clear tester unlock", `the box follows a language switch (${label})`);
  await page.evaluate(() => document.getElementById("dawnRedeemClear").click());
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- 5. KNOWN-BUG: typing in the redeem box mid-round ----------
{
  const { page, errors } = await fresh();
  await page.waitForSelector("#dawnRedeemInput", { state: "attached" });
  // typing in the box with a round live: the game's window-level key handler sees every key
  const typed = await page.evaluate(() => {
    __start(); const i = document.getElementById("dawnRedeemInput");
    const key = (type, code) => { const e = new KeyboardEvent(type, { code, bubbles: true, cancelable: true }); i.dispatchEvent(e); return e.defaultPrevented; };
    S.px = S.py = 0; key("keydown", "KeyD"); update(.05); const walked = Math.hypot(S.px, S.py); key("keyup", "KeyD");
    S.atkCd = 0; const blocked = key("keydown", "Space"); return { walked, blocked, swung: S.atkCd > 0 };
  });
  knownBug(typed.walked === 0, `typing D of the code mid-round does not walk the player (walked ${typed.walked.toFixed(2)} m)`);
  knownBug(!typed.blocked && !typed.swung, `Space typed in the box stays in the box (swallowed=${typed.blocked}, sword swung=${typed.swung})`);
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

await finish();
