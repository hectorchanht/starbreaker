// starbreaker — coverage burn 8 (2027-01-01): the page together with the real shared libs (downloaded with retries).
//   1. theme: the ⚙ switch changes, saves and reloads it; another tab follows; the HUD and the card follow the design; lib down = still plays
//   2. language between Dawn apps: ?lang= and the saved Dawn choice beat the game's own; a toggle beats both and survives a reload
//      (known bug: a language the game lacks is overwritten with the one the game opens in)
//   3. redeem box: where it lands when the language bar is gone, and that it still works there
//   4. phone held sideways (known bug: 再戰 is cut off the card, and 出陣 too on the smaller sizes)
//   5. analytics and crash reports: live host only, anonymous, once per crash, silent under Do-Not-Track, harmless when blocked
//
//   node tests/coverage-paths-8.mjs [--file x.html] [--strict]
import { start, reporter } from "./helpers/harness.mjs";

const { check, knownBug, done } = reporter();
const { open, stop } = await start();
const clean = (errors) => check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);

// ---------- 1. theme ----------
{
  const { page, errors, close } = await open({ real: true });
  const read = (p = page) => p.evaluate(() => ({ theme: document.documentElement.dataset.theme, scheme: document.documentElement.style.colorScheme, saved: localStorage.getItem("dawn-theme"),
    on: document.getElementById("themeBtn").getAttribute("aria-checked"), card: getComputedStyle(document.querySelector("#startScreen .card")).backgroundColor, hud: getComputedStyle(document.querySelector("#hud .pill")).backgroundColor }));
  const dark = await read();
  check(dark.theme === "dark" && dark.on === "false", `first visit opens dark with the switch off (${dark.theme}, ${dark.on})`);
  await page.click(".dgs-gear"); await page.click("#themeBtn");
  const light = await read();
  check(light.theme === "light" && light.scheme === "light" && light.on === "true" && light.saved === "light", `the switch behind ⚙ turns the light theme on and saves it (${JSON.stringify(light)})`);
  check(light.card !== dark.card && light.hud === dark.hud, `the card turns light, the HUD stays dark (${light.card}, ${light.hud})`);
  await page.reload({ waitUntil: "load" });
  const again = await read();
  check(again.theme === "light" && again.on === "true" && again.card === light.card, `a reload keeps the light theme and the switch on (${again.theme}, ${again.on})`);
  const tab = await page.context().newPage(); await tab.goto(page.url(), { waitUntil: "load" });
  await tab.click(".dgs-gear"); await tab.click("#themeBtn");
  await page.waitForFunction(() => document.documentElement.dataset.theme === "dark", null, { timeout: 3000 }).catch(() => {});
  const other = await read();
  check(other.theme === "dark" && other.on === "false", `a second tab switching back changes this one too (${other.theme}, ${other.on})`);
  clean(errors); await close();
}
{
  const { page, errors, close } = await open({ init: () => localStorage.setItem("dawn-theme", "light") });
  const theme = await page.evaluate(() => document.documentElement.dataset.theme);
  await page.tap("#startBtn");
  await page.waitForFunction(() => S.runTime > .1, null, { timeout: 5000 }).catch(() => {});
  check(theme === "light" && await page.evaluate(() => S.runTime > .1), `theme lib down: a saved light theme still opens light and the game runs (${theme})`);
  clean(errors); await close();
}

// ---------- 2. language between Dawn apps ----------
{
  const visit = async (query, saved, then) => {
    const { page, errors, close } = await open({ real: true, at: query, init: `if (!sessionStorage.seeded) { sessionStorage.seeded = 1; for (const [k, v] of Object.entries(${JSON.stringify(saved)})) localStorage.setItem(k, v); }` });
    if (then) await then(page);
    const r = await page.evaluate(() => ({ lang: LANG, html: document.documentElement.lang, start: document.getElementById("startLbl").textContent === I18N[LANG].start, own: localStorage.getItem("starbreaker-lang"), dawn: localStorage.getItem("dawn-lang"),
      query: location.search, link: (() => { const a = document.createElement("a"); a.href = "https://dawnstudio.app/"; return DawnLang.href(a.href); })() }));
    clean(errors); await close(); return r;
  };
  const arrive = await visit("?lang=ja", { "starbreaker-lang": "en" });
  check(arrive.lang === "ja" && arrive.html === "ja" && arrive.start && arrive.dawn === "ja", `arriving with ?lang=ja opens in 日本語 over a saved English (${JSON.stringify(arrive)})`);
  const saved = await visit("", { "dawn-lang": "ko", "starbreaker-lang": "en" });
  check(saved.lang === "ko" && saved.start, `a language picked in another Dawn app is used here (${saved.lang})`);
  const hans = await visit("?lang=zh-Hans", {});
  check(hans.lang === "zh" && hans.html === "zh-Hant", `简体 visitors get 繁中, the closest the game has (${hans.lang}, ${hans.html})`);
  const fresh = await visit("?lang=fr", {});
  check(fresh.lang === "zh" && fresh.dawn === null && fresh.link.endsWith("?lang=fr"), `a language the game lacks opens the default, and links still carry it (${fresh.lang}, ${fresh.link})`);
  const other = await visit("?lang=fr", { "starbreaker-lang": "en", "dawn-lang": "fr" });
  check(other.lang === "en", `…or the game's own saved language (${other.lang})`);
  knownBug(other.dawn === "fr" && other.link.endsWith("?lang=fr"), `…without overwriting the visitor's choice for the other Dawn apps (saved ${other.dawn}, ${other.link})`);
  const own = await visit("", { "starbreaker-lang": "ja" });
  check(own.lang === "ja", `without a Dawn choice the game's own saved language stays (${own.lang})`);
  const toggled = await visit("?lang=ja", {}, async (page) => { await page.click(".dgs-gear"); await page.click('.dgs-sheet .langbtn[data-lang="en"]'); await page.reload({ waitUntil: "load" }); });
  check(toggled.lang === "en" && toggled.dawn === "en" && toggled.query === "?lang=en", `a toggle beats the ?lang= in the address and survives a reload (${JSON.stringify(toggled)})`);
  check(toggled.link === "https://dawnstudio.app/?lang=en", `links to other Dawn apps carry the toggled language (${toggled.link})`);
}

// ---------- 3. redeem box without the language bar ----------
{
  // each row: markup that replaces every [data-lang] bar, and the element the box must follow (null = pinned to the corner)
  const rows = [["<select id=langSel></select>", "langSel"], ["<div class=ctrls id=c><button class=langBtn>L</button></div>", "c"], ["<header id=h>H</header>", "h"], ["", null]];
  for (const [html, want] of rows) {
    const { page, errors, close } = await open({ init: `document.addEventListener("DOMContentLoaded", () => { document.querySelectorAll(".langbar").forEach((e) => e.remove()); document.body.insertAdjacentHTML("beforeend", ${JSON.stringify(html)}); });` });
    const at = await page.evaluate(() => { const b = document.getElementById("dawnRedeem"); return b && { after: b.previousElementSibling?.id || null, pos: b.style.position, boxes: document.querySelectorAll(".dawn-redeem").length }; });
    const placed = at && at.boxes === 1 && (want ? at.after === want && !at.pos : at.pos === "fixed");
    await page.evaluate(() => { document.getElementById("dawnRedeemInput").value = "dawn222"; document.getElementById("dawnRedeemBtn").click(); });
    check(placed && await page.evaluate(() => dawnTesterUnlocked()), `no language bar, ${want ? "#" + want + " present: the box follows it" : "nothing else: the box is pinned to the corner"} and unlocks (${JSON.stringify(at)})`);
    clean(errors); await close();
  }
}

// ---------- 4. phone held sideways ----------
for (const [width, height] of [[568, 320], [640, 360], [844, 390], [932, 430]]) {
  const { page, close } = await open({ real: true, context: { viewport: { width, height }, reducedMotion: "reduce" } });
  await page.waitForTimeout(1000);   // ⚙ adopts the language bar, sound, theme and redeem box
  const hit = (id) => page.evaluate((i) => { const e = document.getElementById(i), r = e.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!t && (t === e || e.contains(t)); }, id);
  const startOk = await hit("startBtn");
  await page.evaluate(() => { document.getElementById("startBtn").click(); S.toSpawn = 0; });
  const play = [await hit("atkBtn"), await hit("dashBtn"), await hit("stick")];
  await page.evaluate(() => { S.hp = 0; gameOver(); });
  await page.waitForFunction(() => !document.getElementById("overScreen").classList.contains("hidden"), null, { timeout: 5000 });
  const retryOk = await hit("retryBtn");
  check(play.every(Boolean), `sideways ${width}x${height}: 破, 疾走 and the stick take the tap (${play})`);
  (width >= 844 ? check : knownBug)(startOk, `sideways ${width}x${height}: 出陣 takes the tap`);
  knownBug(retryOk, `sideways ${width}x${height}: 再戰 takes the tap`);
  await close();
}

// ---------- 5. analytics ----------
{
  // every request is refused by the harness, so nothing reaches the real project. No sendBeacon: its body cannot be read here
  const visit = async (as, dnt) => {
    const { page, errors, sent, close } = await open({ as, init: `Object.defineProperty(navigator, "sendBeacon", { value: undefined }); ${dnt ? 'Object.defineProperty(navigator, "doNotTrack", { value: "1" });' : ""}` });
    await page.tap("#startBtn");
    await page.evaluate(() => { for (let i = 0; i < 2; i++) setTimeout(() => { throw new Error('crash of "someone@example.com" 1234567'); }); });
    await page.waitForTimeout(200);
    await page.evaluate(() => DA.flush());
    await page.waitForFunction(() => S.runTime > .1, null, { timeout: 5000 }).catch(() => {});
    const runs = await page.evaluate(() => S.runTime > .1);
    await close(); return { runs, crashes: errors.length, sent, events: sent.flatMap((s) => JSON.parse(s.body).batch) };
  };
  const live = await visit("https://starbreaker.dawnstudio.app/");
  const crash = live.events.filter((e) => e.event === "error");
  check(live.events.some((e) => e.event === "session_start") && live.events.every((e) => e.properties.game === "starbreaker"), `the live host reports the visit as starbreaker (${live.events.map((e) => e.event)})`);
  check(live.crashes === 2 && crash.length === 1 && crash[0].properties.line > 0 && !/someone|1234567/.test(JSON.stringify(crash)), `a crash on a player's phone is reported, once, without what was typed ("${crash[0]?.properties.message}")`);
  check(live.events.every((e) => e.properties.$ip === "0.0.0.0" && e.properties.$process_person_profile === false), "every event is anonymous: no IP, no person profile");
  check(live.runs, "with analytics blocked the game still runs");
  const dnt = await visit("https://starbreaker.dawnstudio.app/", true), local = await visit();
  check(dnt.sent.length === 0 && dnt.runs, `Do-Not-Track sends nothing (${dnt.sent.length})`);
  check(local.sent.length === 0 && local.runs, `a local or preview copy sends nothing (${local.sent.length})`);
}

await stop();
done();
