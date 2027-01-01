// starbreaker — what the canvas shows a player (2027-01-01). Each row was broken on purpose first and no suite noticed.
// The rules are about seeing what happens: a warned bite, a hit that hurts, a beast that falls, damage taken.
//   1. beasts: red ring before a bite, pain face when hit, lunge, fall, 天狗's jump, near ones in front of far ones
//   2. numbers and player: HP bar as long as the HP left, damage taken in red and rising, red edges when bitten, the blade swings
//   3. what follows a blow: the red flash goes away, the shake is small and settles, the combo lasts 2 s, dead beasts take no hits,
//      疾走 leaves a trail, beasts are in sight up to 26 m; sound wakes up after the phone put it to sleep
//
//   node tests/drawing.mjs [--file x.html] [--strict]
import { check, near, fresh, finish } from "./helpers/frozen-game.mjs";

// __draw() renders once and returns every paint call: op, arguments, colours, alpha and the transform it was made under
const recorder = () => {
  window.__draw = () => {
    const log = [], P = CanvasRenderingContext2D.prototype, ops = ["fillRect", "fillText", "fill", "stroke", "ellipse"];
    for (const op of ops) ctx[op] = function (...a) { const m = this.getTransform(); log.push({ op, a, fill: this.fillStyle, line: this.strokeStyle, alpha: this.globalAlpha, sx: Math.hypot(m.a, m.b) / DPR, rot: Math.atan2(m.b, m.a), y: m.b * (a[0] || 0) + m.d * (a[1] || 0) + m.f }); return P[op].apply(this, a); };
    try { S.shakeX = 0; S.shakeY = 0; render(); } finally { for (const op of ops) delete ctx[op]; }
    return log;
  };
  // one beast 2.5 m ahead in the given state; body = the first rectangle in its own colour
  window.__shot = (type, state) => { S.enemies = []; S.parts = []; S.pops = []; S.gons = []; S.t = 0; const e = Object.assign(__beast(type, 2.5, 0), { wob: 0 }, state); const log = __draw(); return { log, body: log.find((l) => l.op === "fillRect" && l.fill === e.type.col) }; };
};

// ---------- 1. beasts ----------
{
  const { page, errors } = await fresh(recorder);
  const r = await page.evaluate(() => {
    __start(); const out = {};
    const rings = (s) => s.log.filter((l) => l.op === "stroke" && l.line === "#ff5a4e").length, pain = (s) => s.log.filter((l) => l.op === "stroke" && l.line === "#20140a").length;
    const calm = ROSTER.map((_, i) => __shot(i, {})), wind = ROSTER.map((_, i) => __shot(i, { state: "wind", windT: .3 }));
    out.ring = [calm.map(rings), wind.map(rings)];
    out.pain = [calm.map(pain), ROSTER.map((_, i) => pain(__shot(i, { stun: .1 }))), pain(__shot(0, { stun: .1, dead: true, dieT: .1 }))];
    out.lunge = [0, .08].map((lungeT) => __shot(0, { lungeT }).body.sx);
    out.fall = [0, .25, .45].map((dieT) => __shot(0, { dead: true, dieT, fallDir: 1 }).body).map((b) => ({ rot: b.rot, alpha: b.alpha }));
    out.other = __shot(0, { dead: true, dieT: .45, fallDir: -1 }).body.rot;
    out.hop = [0, .15].map((hopT) => __shot(3, { hopT }).body.y);
    // two beasts straight ahead, in both spawn orders: the far one is painted first
    out.order = [[9, 2], [2, 9]].map((dist) => { S.enemies = []; dist.forEach((d, i) => __beast(d === 9 ? 2 : 1, d, 0)); const log = __draw(), at = (i) => log.findIndex((l) => l.op === "fillRect" && l.fill === ROSTER[i].col); return at(2) >= 0 && at(2) < at(1); });
    S.enemies = []; const close = __beast(0, .01, 0), pr = project(close.x, close.y); out.cap = pr.scale / project(S.px + Math.cos(S.ang) * .4, S.py + Math.sin(S.ang) * .4).scale;
    return out;
  });
  check(r.ring[0].every((n) => n === 0) && r.ring[1].every((n) => n === 1), `each beast shows the red ring while it winds up to bite, and only then (${JSON.stringify(r.ring)})`);
  check(r.pain[0].every((n) => n === 0) && r.pain[1].every((n) => n === 1) && r.pain[2] === 0, `each beast pulls a pain face when hit, not while calm or dead (${JSON.stringify(r.pain)})`);
  check(near(r.lunge[0], 1, 1e-3) && near(r.lunge[1], 1.2, 1e-3), `a biting beast lunges 20% larger (${r.lunge.map((n) => n.toFixed(2))})`);
  check(r.fall[0].rot === 0 && r.fall[1].rot > .1 && r.fall[2].rot > r.fall[1].rot && r.fall[2].alpha < r.fall[1].alpha && r.fall[1].alpha < 1, `a killed beast tips over and fades (${JSON.stringify(r.fall)})`);
  check(near(r.other, -r.fall[2].rot, 1e-3), `…to the side the blade came from (${r.other.toFixed(2)})`);
  check(r.hop[1] < r.hop[0] - 5, `天狗 leaves the ground when it claws (${r.hop.map(Math.round)})`);
  check(r.order.every(Boolean), `a near beast is painted over a far one in either spawn order (${r.order})`);
  check(near(r.cap, 1, 1e-3), `a beast on top of the player is no bigger than at .4 m (×${r.cap.toFixed(2)})`);
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- 2. numbers and the player ----------
{
  const { page, errors } = await fresh(recorder);
  const r = await page.evaluate(() => {
    __start(); const out = {};
    out.bar = [1, .5, .1].map((left) => { const hpMax = 100, log = __shot(0, { hp: 100 * left, hpMax }).log.filter((l) => l.op === "fillRect" && l.a[3] === 5); return log.length === 2 ? log[1].a[2] / log[0].a[2] : null; });
    const pop = (self, t) => { S.enemies = []; S.pops = [{ x: S.px + Math.cos(S.ang) * 2, y: S.py + Math.sin(S.ang) * 2, t, txt: "-6", crit: false, self }]; const l = __draw().find((x) => x.op === "fillText" && x.a[0] === "-6"); return { fill: l.fill, y: l.a[2] }; };
    out.pop = { own: pop(true, 0), ownLater: pop(true, .5), beast: pop(false, 0) };
    const edges = (hurtT) => { S.hurtT = hurtT; const n = __draw().filter((l) => l.op === "fillRect" && /^rgba\(255, 45, 32/.test(l.fill)).map((l) => l.a[1]); S.hurtT = 0; return n; };
    out.edges = [edges(0), edges(.5)]; out.H = H;
    const blade = (slashT, side) => { S.slashT = slashT; S.slashSide = side; const l = __draw().find((x) => x.op === "fillRect" && x.fill === "#5c4326"); S.slashT = 0; return l.rot; };
    out.blade = { idle: blade(0, 1), right: [.17, .01].map((t) => blade(t, 1)), left: [.17, .01].map((t) => blade(t, -1)) };
    return out;
  });
  check(r.bar[0] === null && near(r.bar[1], .5) && near(r.bar[2], .1), `the HP bar over a hurt beast is as long as the HP it has left, none at full HP (${r.bar})`);
  check(r.pop.own.fill === "#ff8a80" && r.pop.beast.fill !== r.pop.own.fill, `damage taken is red, damage dealt is not (${r.pop.own.fill}, ${r.pop.beast.fill})`);
  check(r.pop.ownLater.y < r.pop.own.y - 10, `a damage number rises (${Math.round(r.pop.own.y)} → ${Math.round(r.pop.ownLater.y)})`);
  check(r.edges[0].length === 0 && JSON.stringify(r.edges[1]) === JSON.stringify([0, r.H - 6]), `a bite flashes red along the top and bottom edge (${JSON.stringify(r.edges)})`);
  const swing = ([a, b]) => b - a;
  check(Math.abs(r.blade.idle) < .1 && swing(r.blade.right) > 1.5 && swing(r.blade.left) < -1.5, `破 swings the blade across, and back on the next strike (${swing(r.blade.right).toFixed(2)}, ${swing(r.blade.left).toFixed(2)} rad)`);
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

// ---------- 3. after the blow ----------
{
  const { page, errors } = await fresh(recorder);
  const r = await page.evaluate(async () => {
    __start(); const out = {}, hurt = document.getElementById("hurt");
    const e = __beast(0, 1, 0); Object.assign(e, { state: "wind", windT: .001 }); update(.005);
    out.flash = [hurt.style.opacity]; await new Promise((ok) => setTimeout(ok, 300)); out.flash.push(hurt.style.opacity);
    S.enemies = []; S.trauma = 1; let most = 0; for (let i = 0; i < 20; i++) { S.trauma = 1; update(.001); most = Math.max(most, Math.abs(S.shakeX), Math.abs(S.shakeY)); }
    for (let i = 0; i < 14; i++) update(.05); out.shake = { most, after: S.trauma, x: S.shakeX };
    const hit = (state) => { S.enemies = []; S.atkCd = 0; S.hitstop = 0; S.combo = 0; const b = __beast(2, 2, 0); Object.assign(b, state); const hp = b.hp; attack(); S.hitstop = 0; return { combo: S.combo, lost: hp - b.hp }; };
    out.live = hit({}); S.enemies = []; for (let i = 0; i < 38; i++) update(.05); out.held = S.combo; for (let i = 0; i < 4; i++) update(.05); out.gone = S.combo;
    out.dead = hit({ dead: true, dieT: .1 });
    const trail = (dash) => { S.enemies = []; S.parts = []; S.px = S.py = 0; dashHeld = dash; keys.KeyW = true; for (let i = 0; i < 5; i++) update(.05); __clearKeys(); return S.parts.length; };
    out.trail = [trail(false), trail(true)];
    out.sight = [25, 27].map((d) => { S.parts = []; S.enemies = []; __beast(2, d, 0); return __draw().some((l) => l.op === "fillRect" && l.fill === ROSTER[2].col); });
    S.healTotal = 37; S.hp = 0; gameOver(); out.heal = document.getElementById("rHeal").textContent;
    return out;
  });
  check(r.flash[0] === "1" && r.flash[1] === "0", `the red flash of a bite goes away again (${r.flash})`);
  check(r.shake.most > 1 && r.shake.most <= 7 && r.shake.after === 0 && r.shake.x === 0, `the screen shakes by 7 px at most and is still within .7 s (${JSON.stringify(r.shake)})`);
  check(r.live.combo === 1 && r.held === 1 && r.gone === 0, `a combo lasts 2 s without a hit (${r.held} at 1.9 s, ${r.gone} at 2.1 s)`);
  check(r.live.lost === 34 && r.dead.lost === 0 && r.dead.combo === 0, `a falling beast takes no hits and feeds no combo (${JSON.stringify(r.dead)})`);
  check(r.trail[0] === 0 && r.trail[1] >= 4, `疾走 leaves a trail, walking does not (${r.trail})`);
  check(r.sight[0] && !r.sight[1], `beasts are in sight up to 26 m (${r.sight})`);
  check(r.heal === "+37", `the record card prints the HP healed in the run (${r.heal})`);
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}
{
  const { page, errors } = await fresh(() => {
    const real = window.AudioContext; window.__notes = []; window.__woken = 0;
    window.AudioContext = class extends real {
      get state() { return window.__asleep ? "suspended" : "running"; }
      resume() { window.__woken++; window.__asleep = false; return Promise.resolve(); }
      createOscillator() { const o = super.createOscillator(), set = o.frequency.setValueAtTime.bind(o.frequency); o.frequency.setValueAtTime = (f, t) => { window.__notes.push(f); return set(f, t); }; return o; }
    };
  });
  const r = await page.evaluate(async () => {
    __start(); await new Promise((ok) => setTimeout(ok, 400)); const notes = window.__notes.slice();
    window.__asleep = true; const before = window.__woken; attack(); return { notes, woken: window.__woken - before };
  });
  check(JSON.stringify(r.notes) === "[392,523,784]", `a wave opens with its three rising notes (${r.notes})`);
  check(r.woken === 1, `the next sound wakes audio the phone put to sleep (${r.woken})`);
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.close();
}

await finish();
