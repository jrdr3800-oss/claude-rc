// Builds Oshi 6.0.2 from Oshi 6.0.1: node build-6.0.2.mjs "<in>" "<out>"
// 6.0.2 = honest-fill check. Measures, for every paper call, whether a real order could have filled at that moment.
// No trading rule changes, no orders placed.
import fs from "fs";
const [, , IN, OUT] = process.argv;
let s = fs.readFileSync(IN, "utf8");
const R = (a, b, tag) => { const n = s.split(a).length - 1; if (n !== 1) throw new Error("anchor " + tag + " matched " + n + "x"); s = s.replace(a, () => b); };

R('const BUILD = "6.0.1";', 'const BUILD = "6.0.2";', "build");

// when real money is off: one live order-book read at the moment of the call (the same read real money makes before ordering)
R(`    if (false) o.rw = "real money follows the arena on "`,
  `    if (!testMode && !(RCUR && RCUR.armed)) { try { o.hf = await honestFill(o); } catch (e) {} }   // 6.0.2: could real money have filled this call?
    if (false) o.rw = "real money follows the arena on "`, "hf-paper");
// when real money is on: the real order's own result is the answer
R(`: "not a pick for your real-money setting"; // 5.2.8`,
  `: "not a pick for your real-money setting"; // 5.2.8
      if (rr && rr.bought) o.hf = { f: 1, live: Math.round(rr.bought.px * 100), src: "real" }; else if (rr && rr.missed) o.hf = { f: 0, live: rr.ran || null, cap: rr.top || null, src: "real" };   // 6.0.2`, "hf-real");

R(`let RUN_ID = "";`, `// 6.0.2 HONEST FILL: paper buys at the price it saw; real money only gets that price if it is still there when the order lands.
// On her record, the calls whose price ran away before real money could buy won almost all the time, and the calls real money
// did fill were the weak ones. This measures it on every call so real money is judged on calls it can actually get.
// Same price limit real money uses in Copy-paper mode (her price + 3¢, never past a 4¢ edge or 74¢).
function honestCap(o) {
  const HI = Math.round(RHARD.hi * 100); let mx = Number.isFinite(+o.maxp) ? +o.maxp : o.ask;
  for (let c = HI; c > mx; c--) { const a = c / 100, e = o.p - a - 0.07 * a * (1 - a); if (e >= REAL_MIN_EDGE) { mx = c; break; } }
  return Math.max(o.ask, Math.min(o.ask + MIRROR_SLIP, mx, HI));
}
async function honestFill(o) {
  const cap = honestCap(o); SR++;
  const b0 = await kBookJ(o.ticker); if (!b0) return { f: null, cap, src: "book" };
  const live = ask(bookOverlay({ ticker: o.ticker }, b0), o.side === "UP" ? "yes" : "no");
  return { f: live == null ? null : live <= cap ? 1 : 0, live, cap, src: "book" };
}
function honestCalc(d) {
  const T = (d.trades || []).filter((t) => t && t.pnl != null && !t.test && t.hf && (t.hf.f === 0 || t.hf.f === 1));
  const per = (t) => t.pnl / Math.max(0.01, (t.n || 0) * (t.ask || 0) / 100);
  const g = (a) => ({ n: a.length, won: a.filter((t) => t.won).length, perDollar: a.length ? Math.round(a.reduce((x, t) => x + per(t), 0) / a.length * 1000) / 1000 : null, paperUsd: rr2(a.reduce((x, t) => x + t.pnl, 0)) });
  return { checked: g(T), couldFill: g(T.filter((t) => t.hf.f === 1)), ranAway: g(T.filter((t) => t.hf.f === 0)),
    note: "couldFill = paper calls whose price was still there for a real order. Their paper result is the honest estimate of what real money can make (it still assumes paper's cash-out price)." };
}
let RUN_ID = "";`, "fns");

R(`      if (url.pathname === "/api/streaks") {`,
  `      if (url.pathname === "/api/honest") { if (!env || !env.OSHI) return json({ error: "no KV" }, 503); const d = await cLoad(env); return json(honestCalc(d)); }   // 6.0.2
      if (url.pathname === "/api/streaks") {`, "route");

fs.writeFileSync(OUT, s);
console.log("ok", OUT, s.length);
