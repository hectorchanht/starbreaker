// starbreaker — coverage burn 9 (2027-01-01): reports that leave the page, and the picture's size.
//   1. a visit's reports: return visit, the timer, hiding and leaving the page, a rejected promise, the limit of five crashes
//   2. opting out stops them, also after a reload, and forgets the visitor's ID
//   3. a crash while the page boots (known bug: never reported, because the analytics script comes after the game's)
//   4. the picture fills the stage again when only the stage changes size (no window resize), with the real shared libs
//
//   node tests/coverage-paths-9.mjs [--file x.html] [--strict]
import { start, reporter } from "./helpers/harness.mjs";

const { check, knownBug, done } = reporter();
const { open, stop } = await start();
const clean = (errors) => check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);

// The page as the live host serves it. Every request is refused by the harness, so nothing reaches the real project.
// No sendBeacon: its body cannot be read here. events(name) = the reports sent so far.
async function visit(opts = {}) {
  const v = await open({ as: "https://starbreaker.dawnstudio.app/", ...opts, init: `Object.defineProperty(navigator, "sendBeacon", { value: undefined }); ${opts.init || ""}` });
  const events = (name) => v.sent.flatMap((s) => JSON.parse(s.body).batch).filter((e) => !name || e.event === name);
  /** Waits for a report the page sends by itself. */
  const arrives = async (name, ms = 3000) => { for (const end = Date.now() + ms; !events(name).length && Date.now() < end;) await new Promise((r) => setTimeout(r, 50)); return events(name); };
  return { ...v, events, arrives };
}

// ---------- 1. a visit ----------
{
  const back = `localStorage.setItem("dawn-anon-id", "visitor-1"); localStorage.setItem("dawn-last-visit", String(Date.now() - 3.5 * 86400000));`;
  const { page, errors, events, arrives, close } = await visit({ init: back });
  const first = await arrives("return_visit", 8000);   // the 5 s timer sends it: nothing here calls flush()
  check(events("session_start").length === 1 && first.length === 1, `reports go out by themselves within 8 s (${events().map((e) => e.event)})`);
  check(first[0]?.properties.days_since_last === 3 && events().every((e) => e.distinct_id === "visitor-1" && e.properties.is_returning), `a returning visitor keeps the same random ID and is counted as returning (${first[0]?.properties.days_since_last} days)`);
  await page.evaluate(() => {
    DA.track("probe");
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true }); document.dispatchEvent(new Event("visibilitychange"));
  });
  check((await arrives("probe", 1000)).length === 1, "switching to another app sends what is waiting at once");
  await page.evaluate(() => { dispatchEvent(new PageTransitionEvent("pagehide")); });
  const end = await arrives("session_end", 1000);
  check(end.length === 1 && end[0].properties.duration_s === "<60", `leaving the page reports the end of the visit with a coarse length (${end[0]?.properties.duration_s})`);
  clean(errors); await close();
}
{
  const { page, events, arrives, close } = await visit();
  await page.evaluate(() => { Promise.reject(new Error('no "secret word" for 1234567')); });
  const rej = await arrives("error");
  check(rej.length === 1 && rej[0].properties.error_kind === "rejection" && !/secret|1234567/.test(rej[0].properties.message), `a rejected promise nobody handles is reported, scrubbed ("${rej[0]?.properties.message}")`);
  await page.evaluate(() => { for (const n of "abcdefgh") setTimeout(() => { throw new Error("crash " + n); }); });
  await page.waitForTimeout(400);
  check(events("error").length === 5, `a page that keeps crashing sends five reports, not more (${events("error").length})`);
  await close();
}

// ---------- 2. opting out ----------
{
  const { page, errors, sent, events, arrives, close } = await visit();
  await page.evaluate(() => DA.setOptOut(true));
  await arrives("analytics_optout", 1000);
  const before = sent.length;
  const after = await page.evaluate(() => { DA.track("probe"); DA.flush(); return { off: localStorage.getItem("dawn-analytics-off"), id: localStorage.getItem("dawn-anon-id") }; });
  await page.reload({ waitUntil: "load" });
  await page.evaluate(() => { DA.track("probe"); DA.flush(); });
  await page.waitForTimeout(300);
  check(before > 0 && sent.length === before && !events("probe").length, `opting out sends nothing more, also after a reload (${sent.length - before} sent)`);
  check(after.off === "1" && after.id === null && await page.evaluate(() => localStorage.getItem("dawn-anon-id")) === null, `…and the visitor's ID is deleted and not made again (${JSON.stringify(after)})`);
  await page.evaluate(() => DA.setOptOut(false));
  await page.reload({ waitUntil: "load" });
  await page.evaluate(() => DA.flush());
  await page.waitForTimeout(300);
  check(events("session_start").length === 2, `opting back in counts again from the next visit (${events("session_start").length} visits)`);
  clean(errors); await close();
}

// ---------- 3. a crash at boot ----------
{
  const { page, errors, events, close } = await visit({ libs: { "dawn-focus-lock": `window.DawnFocusLock = { mount(){ throw new Error("broken release"); } };` } });
  await page.evaluate(() => DA.flush());
  await page.waitForTimeout(300);
  check(errors.length === 1 && events("session_start").length === 1, `a boot crash happens and the visit itself is reported (${JSON.stringify(errors)})`);
  knownBug(events("error").length === 1, `a crash while the page boots is reported (${events("error").length} reports)`);
  await close();
}

// ---------- 4. the stage changes size ----------
{
  const { page, errors, close } = await open({ real: true });
  const size = () => page.evaluate(() => { const c = document.getElementById("game"); return { shown: c.clientHeight, drawn: Math.round(c.height / DPR), H }; });
  const before = await size();
  await page.evaluate(() => { const s = document.getElementById("stage"); s.style.flex = "none"; s.style.height = s.clientHeight - 120 + "px"; });
  await page.waitForFunction((h) => H < h, before.H, { timeout: 2000 }).catch(() => {});
  const after = await size();
  check(after.shown < before.shown && after.drawn === after.shown && after.H === after.shown, `a smaller stage redraws at its own size (${JSON.stringify([before, after])})`);
  clean(errors); await close();
}

await stop();
done();
