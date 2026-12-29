// starbreaker — coverage burn 7 (2026-12-29): what happens when something around the game fails. No network needed.
//   1. every shared lib and font unreachable: a whole run still works through real taps, and the console names what is missing
//   2. one frame throws: the loop carries on with the next one
//   3. a shared lib that loads but throws in mount() (known bug for lock and chrome: the game never boots)
//   4. a 戰績 save with missing fields (known bug: prints "undefined", and the next run stores null)
//   5. two thumbs: the stick keeps walking while the other thumb strikes, turns or dashes
//   6. prefers-reduced-motion stops the card animations
//   7. 404.html without its shared script still explains itself and leads home
//   8. paths V8 coverage showed no suite ran: the closing line per language, ←, sliding the stick, mouse on 疾走, 出陣 tab before any run
//   9. phone held sideways (known bug: 再戰 is cut off the card, and 出陣 too on the smaller sizes)
//
//   node tests/coverage-paths-7.mjs [--file x.html] [--strict]
import { start, reporter } from "./harness.mjs";

const { check, knownBug, done } = reporter();
const { url, open, stop } = await start();
const shown = (page, id) => page.evaluate((i) => !document.getElementById(i).classList.contains("hidden"), id);

// ---------- 1. every shared lib down, real loop, real taps ----------
{
  const { page, errors, warnings, close } = await open();
  await page.tap("#startBtn");
  await page.waitForFunction(() => S.started && S.runTime > .2, null, { timeout: 5000 }).catch(() => {});
  const live = await page.evaluate(() => ({ started: S.started, wave: S.wave, ran: S.runTime > .2 }));
  check(live.started && live.wave === 1 && live.ran, `libs down: a tap on 出陣 starts wave 1 and the clock runs (${JSON.stringify(live)})`);
  const side = await page.evaluate(() => { S.atkCd = 0; return S.slashSide; });
  await page.tap("#atkBtn");
  check(await page.evaluate(() => S.slashSide) === -side, "libs down: a tap on 破 swings once");
  await page.evaluate(() => { S.hp = 0; gameOver(); });
  await page.waitForFunction(() => !document.getElementById("overScreen").classList.contains("hidden"), null, { timeout: 5000 }).catch(() => {});
  check(await shown(page, "overScreen"), "libs down: the record card opens after the fall");
  await page.tap("#retryBtn");
  const again = await page.evaluate(() => ({ over: S.over, wave: S.wave, hp: S.hp }));
  check(!again.over && again.wave === 1 && again.hp === 100 && !(await shown(page, "overScreen")), `libs down: 再戰 starts a fresh run (${JSON.stringify(again)})`);
  for (const [lib, re] of [["glyph", /glyph lib failed/], ["focus lock", /focus lock failed/], ["game chrome", /game chrome failed/]])
    check(warnings.some((w) => re.test(w)), `libs down: the console names the missing ${lib} lib`);
  check(errors.length === 0, `libs down: no page error ${JSON.stringify(errors)}`);
  await close();
}

// ---------- 2. one bad frame ----------
{
  const { page, close } = await open({ freeze: true });
  const r = await page.evaluate(() => {
    document.getElementById("startBtn").click();
    const frame = (ts) => { const q = window.__raf.splice(0); let threw = false; q.forEach((f) => { try { f(ts); } catch (e) { threw = true; } }); return threw; };
    frame(1000); frame(1016);
    const real = window.render; window.render = () => { throw new Error("one bad frame"); };
    const threw = frame(1032); window.render = real;
    const before = S.runTime; frame(1048); return { threw, stepped: S.runTime - before };
  });
  check(r.threw && Math.abs(r.stepped - .016) < 1e-6, `a frame that throws does not stop the loop (${JSON.stringify(r)})`);
  await close();
}

// ---------- 3. a shared lib that throws in mount() ----------
{
  const boots = async (lib, name) => {
    const { page, close } = await open({ libs: { [lib]: `window.${name} = { mount(){ throw new Error("broken release"); }, mountSprite(){ throw new Error("broken release"); }, use(){ return ""; } };` } });
    await page.evaluate(() => document.getElementById("startBtn").click());
    await page.waitForTimeout(400);
    const ok = await page.evaluate(() => !!(S && S.started && S.runTime > 0)).catch(() => false);
    await close(); return ok;
  };
  check(await boots("dawn-glyph", "DawnGlyph"), "a broken glyph lib: the game still starts and runs");
  check(await boots("dawn-game-settings", "DawnGameSettings"), "a broken settings lib: the game still starts and runs");
  knownBug(await boots("dawn-focus-lock", "DawnFocusLock"), "a broken focus-lock lib: the game still starts and runs");
  knownBug(await boots("dawn-game-chrome", "DawnGameChrome"), "a broken game-chrome lib: the game still starts and runs");
}

// ---------- 4. a save with missing fields ----------
{
  const { page, close } = await open({ freeze: true, init: () => localStorage.setItem("starbreaker-best", '{"runs":2}') });
  const r = await page.evaluate(() => {
    const read = () => ["bKills", "bWave", "bCombo", "bTime"].map((i) => document.getElementById(i).textContent).join(" | ");
    fillRecords(); const printed = read();
    saveBest({ kills: 8, wave: 2, bestCombo: 3, runTime: 20 }); return { printed, stored: JSON.parse(localStorage.getItem(BEST_KEY)) };
  });
  knownBug(!/undefined|NaN|null/.test(r.printed), `a save with missing fields prints no "undefined" or "NaN" (${r.printed})`);
  knownBug(r.stored.kills === 8 && r.stored.wave === 2, `the next finished run repairs such a save (${JSON.stringify(r.stored)})`);
  await close();
}

// ---------- 5. two thumbs ----------
{
  const { page, errors, close } = await open({ freeze: true });
  const r = await page.evaluate(() => {
    document.getElementById("startBtn").click(); S.toSpawn = 0; S.enemies = []; S.intermission = 1e9;
    const at = (el, id, x, y) => new Touch({ identifier: id, target: el, clientX: x, clientY: y });
    const fire = (el, type, t) => el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, changedTouches: [t] }));
    const st = document.getElementById("stick"), b = st.getBoundingClientRect(), cx = b.left + b.width / 2, cy = b.top + b.height / 2;
    const atk = document.getElementById("atkBtn"), dash = document.getElementById("dashBtn"), field = document.getElementById("game");
    const walk = () => { const x = S.px, y = S.py; S.hitstop = 0; update(.1); return Math.hypot(S.px - x, S.py - y); };
    fire(st, "touchstart", at(st, 1, cx, cy - 200));
    const out = { alone: walk() };
    S.atkCd = 0; fire(atk, "touchstart", at(atk, 2, 300, 500)); out.swung = S.atkCd > 0; fire(atk, "touchend", at(atk, 2, 300, 500)); out.afterStrike = walk();
    const a0 = S.ang; fire(field, "touchstart", at(field, 3, 250, 300)); fire(field, "touchmove", at(field, 3, 300, 300)); fire(field, "touchend", at(field, 3, 300, 300));
    out.turned = S.ang - a0; out.afterTurn = walk();
    fire(dash, "touchstart", at(dash, 4, 300, 450)); out.dashing = walk(); fire(dash, "touchend", at(dash, 4, 300, 450)); out.afterDash = walk();
    fire(st, "touchend", at(st, 1, cx, cy)); out.released = walk(); return out;
  });
  const near = (a, b) => Math.abs(a - b) < 1e-6;
  check(near(r.alone, .43) && r.swung && near(r.afterStrike, .43), `the stick keeps walking while the other thumb strikes (${r.afterStrike.toFixed(3)} m per .1 s)`);
  check(near(r.turned, .35) && near(r.afterTurn, .43), `…and while it turns the view (${r.turned.toFixed(2)} rad)`);
  check(near(r.dashing, .73) && near(r.afterDash, .43), `…and 疾走 speeds it up only while held (${r.dashing.toFixed(3)}, then ${r.afterDash.toFixed(3)})`);
  check(r.released === 0, "letting go of the stick stops the player");
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await close();
}

// ---------- 6. reduced motion ----------
{
  const names = async (reducedMotion) => {
    const { page, close } = await open({ context: { reducedMotion } });
    const r = await page.evaluate(() => {
      const anim = (sel, pseudo) => getComputedStyle(document.querySelector(sel), pseudo).animationName;
      const out = [anim("#startScreen .card"), anim("#startScreen .card h1"), anim("#startBtn", "::after")];
      showScreen("overScreen"); return out.concat(anim("#overScreen .rec"));
    });
    await close(); return r;
  };
  const moving = await names("no-preference"), still = await names("reduce");
  check(moving.some((n) => n !== "none") && still.every((n) => n === "none"), `prefers-reduced-motion stops the card animations (${moving} → ${still})`);
}

// ---------- 7. the not-found page on its own ----------
{
  const { page, errors, close } = await open({ at: "404.html" });
  const r = await page.evaluate(() => ({ h1: document.querySelector("h1").innerText, robots: document.querySelector('meta[name="robots"]')?.content,
    links: [...document.querySelectorAll("a")].filter((a) => a.getClientRects().length).map((a) => a.href) }));
  check(/not here/.test(r.h1) && /找不到/.test(r.h1), `404 without its script says so in English and 繁中 ("${r.h1}")`);
  check(r.robots === "noindex", "404 is noindex");
  check(r.links.includes(url) && r.links.includes("https://dawnstudio.app/"), `404 links back to the game and to the shelf (${r.links})`);
  await page.click(`a[href="/"]`); await page.waitForLoadState();
  check(await page.evaluate(() => !!document.getElementById("startBtn")), "the 404 home link opens the game");
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await close();
}

// ---------- 8. paths no suite ran ----------
{
  const { page, errors, close } = await open({ freeze: true, libs: { "dawn-game-chrome": `window.DawnGameChrome = { mount(el, o){ window.__tab = o.onTab; let a = o.active; return { setActive(k){ a = k; }, active: () => a, relabel(){}, measure(){} }; } };` } });
  const tabs = await page.evaluate(() => { const vis = () => [...document.querySelectorAll(".screen:not(.hidden)")].map((e) => e.id).join(); __tab("records"); const rec = vis(); __tab("play"); return [rec, vis()]; });
  check(tabs[0] === "recScreen" && tabs[1] === "startScreen", `before any run 戰績 → 出陣 goes back to the start card (${tabs})`);
  const r = await page.evaluate(() => {
    document.getElementById("startBtn").click(); S.toSpawn = 0; S.enemies = []; S.intermission = 1e9;
    const out = {}, dash = document.getElementById("dashBtn"), a0 = S.ang;
    keys.ArrowLeft = true; update(.1); keys.ArrowLeft = false; out.left = S.ang - a0;
    dash.dispatchEvent(new MouseEvent("mousedown")); out.down = dashHeld; dash.dispatchEvent(new MouseEvent("mouseup")); out.up = dashHeld;
    const st = document.getElementById("stick"), b = st.getBoundingClientRect(), cx = b.left + b.width / 2, cy = b.top + b.height / 2;
    const fire = (type, x, y) => st.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, changedTouches: [new Touch({ identifier: 1, target: st, clientX: x, clientY: y })] }));
    fire("touchstart", cx, cy - 200); const up = [stick.x, stick.y]; fire("touchmove", cx + 200, cy); out.slide = [up, [stick.x, stick.y]]; fire("touchend", cx, cy);
    S.over = true; S.kills = 123; S.bestCombo = 45; out.lines = {};
    for (const lang of ["zh", "en", "ja", "ko"]) out.lines[lang] = [2, 4, 7].map((w) => { S.wave = w; applyLang(lang, true); return document.getElementById("overLine").textContent; });
    return out;
  });
  check(Math.abs(r.left + .24) < 1e-9, `← turns 2.4 rad/s the other way (${(r.left * 10).toFixed(3)})`);
  check(r.down && !r.up, "疾走 held with the mouse ends on release over the button");
  check(JSON.stringify(r.slide.map((p) => p.map(Math.round))) === "[[0,-1],[1,0]]", `sliding the thumb round the stick changes direction (${JSON.stringify(r.slide)})`);
  const lines = Object.values(r.lines), bad = Object.entries(r.lines).filter(([, l]) => /undefined|NaN/.test(l.join()) || !l[0].includes("0.5") || !l[1].includes("123") || !l[1].includes("45") || !l[2].includes("123") || !l[2].includes("7"));
  check(bad.length === 0 && new Set(lines.flat()).size === 12, `the closing line has 3 tiers in each of 4 languages, with the run's own numbers (wrong: ${JSON.stringify(bad)})`);
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await close();
}

// ---------- 9. phone held sideways ----------
{
  // stand-in for the chrome lib with the header and footer heights the real one measured in landscape on 2026-12-29 (96 + 53 px)
  const chrome = `window.DawnGameChrome = { mount(el){ el.style.setProperty("--dgc-top", "96px"); el.style.setProperty("--dgc-bottom", "53px"); return { setActive(){}, active: () => "play", relabel(){}, measure(){} }; } };`;
  // …and for the settings lib, which moves the language bars and the redeem box off the cards into its sheet
  const settings = `window.DawnGameSettings = { mount(){ document.querySelectorAll(".langbar, .dawn-redeem").forEach((e) => e.remove()); } };`;
  for (const [width, height] of [[568, 320], [640, 360], [844, 390], [932, 430]]) {
    const { page, close } = await open({ libs: { "dawn-game-chrome": chrome, "dawn-game-settings": settings }, context: { viewport: { width, height }, reducedMotion: "reduce" } });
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
}

await stop();
done();
