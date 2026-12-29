// Oshi Arena 2 (1.0) · survival mode for Kalshi's 15-minute crypto rounds (BTC, ETH, SOL, XRP up/down): 500 strategies at a time
// fight it out on paper; losers are replaced by new variations of the winners. Each strategy trades $5 a bet at the real Kalshi ask, sells at the real bid, fees included.
// Nothing here can place an order. It only measures which strategy stays strong.
// Setup: its own Cloudflare Worker + a D1 database bound as DB + a Cron Trigger "* * * * *".
const BUILD = "3.0";
const KAPI = "https://api.elections.kalshi.com/trade-api/v2";
const UA = { "User-Agent": "oshi-arena-2/1.1", Accept: "application/json" };
let SR = 0, FAIL = null;
let KT = 0;   // Kalshi allows about 200 points a second: a market list costs 100, a trade list 50, the four books together 40. This stays under 150, never in a burst
const kCost = (u) => (u.includes("/orderbook") ? 40 : u.includes("/markets/trades") ? 50 : 100);
async function cGet(u, again) {
  if (SR >= 150) return null;   // paid plan: room for the whale watch
  SR++;   // counted before any waiting, so requests sent together can't slip past the limit
  if (u.includes("kalshi")) { const n = Date.now(), w = Math.max(0, Math.min(4000, KT - n)); KT = n + w + kCost(u) * 6.7; if (w) await sleep(w); }
  const who = u.includes("kalshi") ? "Kalshi" : "Coinbase";
  try { const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(5000) }); if (r.ok) return await r.json(); try { await r.body?.cancel(); } catch (e) {}
    if (r.status === 429 && (again || 0) < (u.includes("orderbook") || u.includes("trades") ? 2 : 3)) { await sleep(400 + 400 * (again || 0) + Math.random() * 300); return cGet(u, (again || 0) + 1); } FAIL = { who, code: r.status }; return null; }
  catch (e) { FAIL = { who, code: 0, msg: String((e && e.message) || e).slice(0, 80) }; return null; }
}
const rr2 = (x) => Math.round(x * 100) / 100;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store" } });

// ---------- 3.0: Kalshi's live order book ----------
const lv = (a) => (a || []).map((x) => [Math.round(parseFloat(x[0]) * 1000) / 10, parseFloat(x[1])]).filter((x) => x[0] > 0 && x[0] < 100 && x[1] > 0).sort((a, b) => b[0] - a[0]);
// all the live books in one request: what buyers bid for UP (y) and for DOWN (n), best first. Buying UP takes the DOWN side's bids: a 47¢ bid for DOWN is UP at 53¢
async function booksOf(tks) {
  const o = {}; if (!tks.length) return o;
  const j = await cGet(KAPI + "/markets/orderbooks?" + tks.map((t) => "tickers=" + encodeURIComponent(t)).join("&"));
  for (const x of (j && j.orderbooks) || []) { const b = x.orderbook_fp || {}, y = lv(b.yes_dollars), n = lv(b.no_dollars); if (y.length && n.length && y[0][0] + n[0][0] < 100.05) o[x.ticker] = { y, n }; }
  return o;
}
// walk the book for n contracts: the average price really paid, or null when there aren't enough at or under the limit
function buyAt(b, side, n, top) { let left = n, sum = 0; for (const [p, q] of side === "YES" ? b.n : b.y) { const a = 100 - p; if (a > top + 1e-9) break; const k = Math.min(left, q); sum += k * a; left -= k; if (left <= 1e-9) return Math.round(sum / n * 10) / 10; } return null; }
function sellAt(b, side, n) { let left = n, sum = 0; for (const [p, q] of side === "YES" ? b.y : b.n) { const k = Math.min(left, q); sum += k * p; left -= k; if (left <= 1e-9) return Math.round(sum / n * 10) / 10; } return null; }
const up1 = (x) => (x == null ? null : Math.ceil(x - 1e-9)), dn1 = (x) => (x == null ? null : Math.floor(x + 1e-9));
// what a bet of $stake costs per contract right now, for the whole bet, in whole cents (rounded against us)
function askFor(b, side, stake) { const best = 100 - (side === "YES" ? b.n : b.y)[0][0]; return up1(buyAt(b, side, Math.max(1, Math.floor(stake * 100 / best)), 99)); }

// ---------- markets ----------
const COINS = { BTC: "BTC-USD", ETH: "ETH-USD", SOL: "SOL-USD", XRP: "XRP-USD" };
const SERIES = [   // Kalshi's 15-minute up/down rounds, one market per coin per round
  { s: "KXBTC15M", coin: "BTC", kind: "15m" }, { s: "KXETH15M", coin: "ETH", kind: "15m" },
  { s: "KXSOL15M", coin: "SOL", kind: "15m" }, { s: "KXXRP15M", coin: "XRP", kind: "15m" },
];
const PER_SERIES = 22;   // strikes watched per market, the ones nearest the money

// ---------- the brain (Hora's odds model: live price, time left, the last 2 hours of 1-min moves) ----------
const cdf = (z) => { const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z / 2); return 0.5 * (1 + (z < 0 ? -y : y)); };
const FLOOR = 4e-5;
// chance the price finishes inside the market's YES zone: "greater" above lo, "less" below hi, "between" lo..hi
function model(px, sgS, mk, left) {
  if (!(px > 0) || !(sgS > 0)) return null;
  const sd = Math.max(sgS, FLOOR) * Math.sqrt(Math.max(left, 1)), above = (k) => cdf(Math.log(px / k) / sd);
  let p = null;
  if ((mk.type === "greater" || mk.type === "greater_or_equal") && mk.lo > 0) p = above(mk.lo);   // 15-min rounds: "at or above the start price"
  else if (mk.type === "less" && mk.hi > 0) p = 1 - above(mk.hi);
  else if (mk.type === "between" && mk.lo > 0 && mk.hi > mk.lo) p = above(mk.lo) - above(mk.hi);
  return p == null ? null : Math.max(0.02, Math.min(0.98, p));
}
async function volSec(coin) {
  const c = await cGet("https://api.exchange.coinbase.com/products/" + COINS[coin] + "/candles?granularity=60");
  if (!Array.isArray(c) || c.length < 60) return null;
  const cl = c.map((x) => +x[4]).filter((x) => x > 0).reverse(), r = [];
  for (let i = Math.max(1, cl.length - 120); i < cl.length; i++) r.push(Math.log(cl[i] / cl[i - 1]));
  // spike-proof: one freak candle (a 1%+ wick) used to double the "normal move" for two hours and make long shots look cheap.
  // typical move = the larger of a robust 2-hour measure (median-based) and 85% of the plain last-30-min measure
  const med = (a) => { const z = a.slice().sort((x, y) => x - y), h = z.length >> 1; return z.length % 2 ? z[h] : (z[h - 1] + z[h]) / 2; };
  const m0 = med(r), mad = 1.4826 * med(r.map((x) => Math.abs(x - m0)));
  const t = r.slice(-30), tm = t.reduce((a, b) => a + b, 0) / t.length, sd30 = Math.sqrt(t.reduce((a, b) => a + (b - tm) ** 2, 0) / t.length);
  return { v: Math.max(mad, 0.85 * sd30) / Math.sqrt(60), h: cl.length > 61 ? Math.log(cl[cl.length - 1] / cl[cl.length - 61]) : null };   // h = last-hour drift
}
async function spotOf(coin) { const j = await cGet("https://api.exchange.coinbase.com/products/" + COINS[coin] + "/ticker"); const p = j ? +j.price : 0; return p > 0 ? p : null; }

// ---------- the 150 starting fighters for the 15-minute markets (paper only) ----------
// Each round is one "up or down" market per coin: YES = the coin finishes at or above the round's start price.
// Times are seconds left in the round (900 = the whole 15 min). Every fighter changes one or two things from its family
// base, so the winner tells us exactly what works. Rules are written out automatically from the settings (describe()).
// Filters: edge (Hora's chance minus the price, ¢), dip (price fell this many ¢ in the last ~2 min), rec (and is already
// this many ¢ back up), lag (coin moved this many "normal minute moves"), mom, guard (never against a strong 15-min move),
// calm, ride (only with a strong move), fade (only against one), hour (never against the last hour), coins, side, spread, learn.
// Exits: tp (sell once +tp¢ after fees), trail, conv (sell at Hora's value), stop, cut (last N sec: sell if Hora gives it
// 30% or less), hold (sell at the bid after N sec). No tp = holds to the end of the round.
const DZ = { f: "dip", minLeft: 180, maxLeft: 780, askMin: 30, askMax: 55, dip: 6, edge: 8, tp: 6 };          // dip (Hora sure)
const SC = { f: "sc", minLeft: 120, maxLeft: 840, askMin: 30, askMax: 70, edge: 6, tp: 3, guard: 1 };          // scalp
const LG = { f: "mo", minLeft: 120, maxLeft: 840, askMin: 45, askMax: 85, edge: 6, lag: 2, tp: 5 };           // lag catch
const LK = { f: "safe", minLeft: 20, maxLeft: 120, askMin: 85, askMax: 96, edge: 2 };                          // last-2-min lock
const FV = { f: "safe", minLeft: 120, maxLeft: 360, askMin: 85, askMax: 93, edge: 3 };                         // late favorite 85+
const BE = { f: "val", minLeft: 120, maxLeft: 840, askMin: 25, askMax: 75, edge: 12 };                         // Oshi's Best edge
// Oshi Arena 2: a NEW line-up built only from what won in Oshi Arena (Best edge, sell at value, stop 10, calm, late round,
// 15–85¢, scalp to value, Hora-sure dips, favorites 85+), mixed two and three at a time. Momentum lost there, so only 4 are kept.
const START = {};
{
  const X = (k, base, name, x) => { START[k] = [base, name, x]; };
  const EX = [["h", "", {}], ["v", " · sell at value", { conv: 2 }], ["s", " · stop 10", { stop: 10 }], ["6", " · sell +6", { tp: 6 }], ["t", " · sell +10", { tp: 10 }]];
  const FI = [["", "", {}], ["C", " · calm", { calm: 1 }], ["L", " · late round", { maxLeft: 420 }], ["W", " · 15–85¢", { askMin: 15, askMax: 85 }]];
  for (const e of [8, 10, 12, 15]) for (const [xk, xn, xx] of EX) for (const [fk, fn, fx] of FI)
    X("v" + e + xk + fk, BE, "🔥 Best edge " + e + "+" + xn + fn, Object.assign({ edge: e }, xx, fx));                    // 80
  const SX = [["3", " +3", {}], ["4", " +4", { tp: 4, edge: 8 }], ["5", " +5 strong", { tp: 5, edge: 10 }], ["v", " · to value", { tp: 0, conv: 1 }], ["w", " · value or 3 min", { tp: 0, conv: 1, hold: 180 }]];
  const SW = [["", "", {}], ["L", " · late round", { minLeft: 60, maxLeft: 360 }], ["M", " · mid round", { minLeft: 300, maxLeft: 600 }]];
  const SF = [["", "", {}], ["C", " · calm", { calm: 0.8 }]];
  for (const [xk, xn, xx] of SX) for (const [wk, wn, wx] of SW) for (const [fk, fn, fx] of SF)
    X("s" + xk + wk + fk, SC, "⚡ Scalp" + xn + wn + fn, Object.assign({}, xx, wx, fx));                                     // 30
  const DX = [["4", " · +4", { tp: 4 }], ["6", " · +6", {}], ["8", " · +8", { tp: 8 }], ["v", " · sell at value", { tp: 0, conv: 2 }]];
  const DF = [["", "", {}], ["G", " · guarded", { guard: 1 }], ["R", " · bounce confirmed", { rec: 2 }], ["Q", " · cheap 15–30", { askMin: 15, askMax: 30 }], ["L", " · late round", { maxLeft: 480 }]];
  for (const [xk, xn, xx] of DX) for (const [fk, fn, fx] of DF)
    X("d" + xk + fk, DZ, "🎯 Dip · Hora sure" + xn + fn, Object.assign({}, xx, fx));                                         // 20
  X("f", FV, "⭐ Favorite 85+", {}); X("fG", FV, "⭐ Favorite 85+ · guarded", { guard: 1 }); X("fC", FV, "⭐ Favorite 85+ · cut loss", { cut: 90 });
  X("fGC", FV, "⭐ Favorite 85+ · guard + cut", { guard: 1, cut: 90 }); X("fCm", FV, "⭐ Favorite 85+ · calm", { calm: 1 });
  X("f88", FV, "⭐ Favorite 88+", { askMin: 88, askMax: 94, maxLeft: 300 }); X("fT2", FV, "⭐ Favorite 85+ · sell +2", { tp: 2 });
  X("fE6", FV, "⭐ Favorite 85+ · Hora sure", { edge: 6 }); X("fM", FV, "⭐ Favorite 85+ · mid round", { minLeft: 300, maxLeft: 540, guard: 1 });
  X("k", LK, "🔒 Lock", {}); X("kG", LK, "🔒 Lock · guarded", { guard: 1 }); X("k90", LK, "🔒 Lock · 90+", { askMin: 90 });
  X("kC", LK, "🔒 Lock · cut loss", { cut: 60 }); X("kE4", LK, "🔒 Lock · Hora sure", { edge: 4 }); X("kT", LK, "🔒 Lock · last 90 sec", { minLeft: 30, maxLeft: 90 });
  X("k92", LK, "🔒 Lock · 92+", { askMin: 92, askMax: 97 });                                                                // 16
  X("oM", LG, "🔥 Oshi-style momentum", { lag: 0, mom: 1, edge: 8, askMin: 40, askMax: 75, tp: 8, minLeft: 300, maxLeft: 720 });
  X("oMG", LG, "🔥 Oshi-style · guarded", { lag: 0, mom: 1, edge: 8, askMin: 40, askMax: 75, tp: 8, minLeft: 300, maxLeft: 720, guard: 1 });
  X("lG", LG, "⚡ Lag · guarded", { guard: 1 }); X("lCv", LG, "⚡ Lag · to value", { tp: 0, conv: 2 });                     // 4
  // 🐋 WHALES (30): tail a big buyer. Kalshi's public trades are anonymous, so a "whale" is one trade of $X+ on a side in the last
  // 90 sec, with more money buying that side than the other. edge -99 = no Hora check (only the whale decides).
  const WH = { f: "wh", minLeft: 120, maxLeft: 840, askMin: 20, askMax: 80, edge: -99, whale: 250 };
  for (const $ of [100, 250, 500, 1000]) for (const [xk, xn, xx] of [["h", "", {}], ["5", " · sell +5", { tp: 5 }]]) for (const [wk, wn, wx] of [["", "", {}], ["L", " · late round", { minLeft: 60, maxLeft: 360 }]])
    X("w" + $ + xk + wk, WH, "🐋 Whale $" + $ + "+" + xn + wn, Object.assign({ whale: $ }, xx, wx));                         // 16
  for (const $ of [100, 250, 500, 1000]) X("wH" + $, WH, "🐋 Whale $" + $ + "+ · Hora agrees", { whale: $, edge: 0 });     // 4
  X("wE250", WH, "🐋 Whale $250+ · Hora 6¢+ above", { whale: 250, edge: 6 }); X("wE500", WH, "🐋 Whale $500+ · Hora 6¢+ above", { whale: 500, edge: 6 });
  X("wE250v", WH, "🐋 Whale $250+ · Hora 6¢+ · sell at value", { whale: 250, edge: 6, conv: 2 }); X("wE500v", WH, "🐋 Whale $500+ · Hora 6¢+ · sell at value", { whale: 500, edge: 6, conv: 2 });
  X("wF250", WH, "🐋 Whale $250+ · favorites 70–92¢", { whale: 250, askMin: 70, askMax: 92 }); X("wF1k", WH, "🐋 Whale $1000+ · favorites 70–92¢", { whale: 1000, askMin: 70, askMax: 92 });
  X("wC250", WH, "🐋 Whale $250+ · cheap 10–40¢", { whale: 250, askMin: 10, askMax: 40 }); X("wC1k", WH, "🐋 Whale $1000+ · cheap 10–40¢", { whale: 1000, askMin: 10, askMax: 40 });
  X("wS250", WH, "🐋 Whale $250+ · stop 10", { whale: 250, stop: 10 }); X("wS1k", WH, "🐋 Whale $1000+ · stop 10", { whale: 1000, stop: 10 });   // 10
}
const MODES = {};
const FAM = { dip: "🎯 Dips", sc: "⚡ Scalps", mo: "🚀 Momentum", safe: "⭐ Safe", val: "🔥 Best edge", wh: "🐋 Whales" };
const CFG = { stake: 5, maxOpen: 4, perCoin: 1, maxSpread: 6, look: 120, dmin: 20, maxEdge: 20, trend: 1, sameDir: 3, keep: 6, pts: 16, noExit: 20, looks: 4, slip: 2, tries: 3 };
const fee = (n, p) => Math.ceil(n * 0.07 * p * (1 - p) * 100 - 1e-9) / 100;   // Kalshi rounds each order's fee up to the cent
const pnlOf = (n, buy, sell) => n * (sell - buy) - fee(n, buy) - (sell > 0 && sell < 1 ? fee(n, sell) : 0);
function tgtOf(o, tp) { for (let b = o.ask + tp; b <= 99; b++) if (pnlOf(o.n, o.px, b / 100) >= o.n * tp / 100 - 1e-9) return b; return 100; }
// a sell: take profit, late cut-loss (needs Hora's chance for this strike), or the timer
function exitOf(C, o, yb, nb, left, now, pu) {
  if (o.sold != null || left < CFG.noExit) return null;
  const bid = o.side === "YES" ? yb : nb; if (bid == null || bid < 1) return null;
  const out = (k) => k;   // 3.0: decided here, filled a second later at the price that is really there
  const my = pu == null ? null : (o.side === "YES" ? pu : 1 - pu) * 100;
  if (C.tp && bid >= (o.tg || (o.tg = tgtOf(o, C.tp)))) { if (!C.trail || bid >= 97) return out("tp"); o.arm = 1; }
  if (C.trail && o.arm) { if (bid > (o.pk || 0)) o.pk = bid; else if (bid <= o.pk - C.trail) return out("tp"); }
  if (C.conv && my != null && bid >= my - C.conv && pnlOf(o.n, o.px, bid / 100) > 0) return out("tp");
  if (C.stop && bid <= o.ask - C.stop) return out("stop");
  if (C.cut && left <= C.cut && my != null && my <= 30 && bid >= 3) return out("cut");
  if (C.hold && now - o.t >= C.hold) return out("time");
  return null;
}
// ---------- records: every strategy keeps a SEPARATE record on each coin ----------
const CO = Object.keys(COINS);
const blankA = () => ({ n: 0, w: 0, tot: 0, sq: 0, stk: 0, pk: 0, dd: 0 });
const r4 = (x) => Math.round(x * 1e4) / 1e4;
// a record (or only the part since p) as: trades, profit, profit per trade, and how much of that could be luck (one standard error)
const partOf = (a, p) => { const n = a.n - (p ? p.n : 0), t = a.tot - (p ? p.tot : 0), q = (a.sq || 0) - (p ? p.sq || 0 : 0), m = n > 0 ? t / n : 0; return { n, t, m, se: n > 1 ? Math.sqrt(Math.max(0, q / n - m * m) / n) : 0 }; };
const blankP = () => ({ a: blankA(), eq: [] });
function record(M, o, now) {
  const P = M.c[o.coin] || (M.c[o.coin] = blankP()), a = P.a, p = o.pnl || 0;
  a.n++; if (p > 0) a.w++; a.tot = rr2(a.tot + p); a.sq = r4((a.sq || 0) + p * p); a.stk = rr2(a.stk + o.n * o.px);
  if (a.tot > a.pk) a.pk = a.tot; if (a.pk - a.tot > a.dd) a.dd = rr2(a.pk - a.tot);
  if (o.how) a[o.how] = (a[o.how] || 0) + 1;
  { const bd = o.ask < 40 ? "lo" : o.ask > 74 ? "hi" : null; if (bd) { const z = a[bd] || (a[bd] = { n: 0, w: 0, tot: 0 }); z.n++; if (p > 0) z.w++; z.tot = rr2(z.tot + p); } }   // 1.5: its own record on cheap (<40c) and pricey (>74c) bets, so real money only copies those where they pay
  M.done.push({ coin: o.coin, tk: o.tk, side: o.side, ask: o.ask, t: o.t, e: o.st || null, pnl: p, how: o.how || (o.won ? "won" : "lost") });   // e = when it was sold (chart marker)
  if (M.done.length > CFG.keep) M.done = M.done.slice(-CFG.keep);
  P.eq.push(Math.round(a.tot * 10) / 10); if (P.eq.length > CFG.pts) P.eq = P.eq.filter((x, i) => i % 2 === 1 || i === P.eq.length - 1);
}
// "learn": this strategy's own last 10+ trades on this coin lost money
function learnSkip(M, coin) {
  const D = M.done.filter((o) => o.coin === coin).slice(-20);
  return D.length >= 10 && D.reduce((a, o) => a + o.pnl, 0) < 0;
}
// one strategy's totals across all coins
function sumOf(M) { const t = blankA(); for (const c of CO) { const a = M.c[c] && M.c[c].a; if (!a) continue; t.n += a.n; t.w += a.w; t.tot = rr2(t.tot + a.tot); t.stk = rr2(t.stk + a.stk); t.dd = Math.max(t.dd, a.dd); for (const k of ["tp", "cut", "stop", "time"]) t[k] = (t[k] || 0) + (a[k] || 0); } return t; }

// ---------- state: one row in D1 ----------
const CS0 = { on: 1, bench: 20, stake: 5 };   // each coin's own settings (changed on its tab)
function blank() { return { since: Date.now() / 1000, m: {}, snap: {}, u: {}, px: {}, vol: {}, runs: 0, g: {}, out: {}, dead: {}, pf: {}, grave: [], sigs: [], cs: {}, rd: {} }; }
function fix(S) {
  for (const k of ["m", "snap", "u", "px", "vol", "g", "out", "dead", "pf", "cs", "rd"]) if (!S[k] || typeof S[k] !== "object" || Array.isArray(S[k])) S[k] = {};
  for (const k of ["grave", "sigs"]) if (!Array.isArray(S[k])) S[k] = [];
  for (const c of CO) S.cs[c] = Object.assign({}, CS0, S.cs[c] || {});
  for (const id of Object.keys(roster(S))) { const M = S.m[id] = S.m[id] && typeof S.m[id] === "object" ? S.m[id] : {};
    if (!Array.isArray(M.open)) M.open = []; if (!Array.isArray(M.done)) M.done = [];
    if (!M.seen || typeof M.seen !== "object") M.seen = {}; if (!M.c || typeof M.c !== "object") M.c = {};
    for (const c of CO) if (!M.c[c] || !M.c[c].a) M.c[c] = blankP();
    if (!M.from) M.from = Date.now() / 1000; }
  return S;
}
// 3.0: every score so far came from prices that ran behind, so they all start again at $0. The 500 strategies stay: the best 320 of them, and the original 180 get a second chance.
function restart(z) {
  const S = fix(Object.assign(blank(), z)), now = Date.now() / 1000, tot = (id) => sumOf(S.m[id]).tot;
  const kids = Object.keys(S.g).filter((id) => S.m[id] && !S.dead[id]).sort((a, b) => tot(b) - tot(a)).slice(0, EVO.slots - Object.keys(MODES).length), g = {}, m = {};
  for (const id of kids) g[id] = S.g[id];
  for (const id of Object.keys(MODES).concat(kids)) m[id] = { open: [], done: [], seen: {}, c: Object.fromEntries(CO.map((c) => [c, blankP()])), from: now };
  return Object.assign(S, { real: 1, since: now, m, g, out: {}, dead: {}, pf: {}, grave: [], snap: {}, runs: 0, born: kids.length, nOut: 0 });
}
let READY = false;
async function load(env) {
  if (!READY) { await env.DB.prepare("CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT)").run(); READY = true; }
  const r = await env.DB.prepare("SELECT v FROM kv WHERE k = 'arena15'").first();
  let z = null; try { z = r ? JSON.parse(r.v) : null; } catch {}
  if (z && !z.real) { await env.DB.prepare("INSERT OR IGNORE INTO kv (k, v) VALUES ('arena15old', ?)").bind(r.v).run(); z = restart(z); }   // the old scores, kept for good
  const S = fix(Object.assign(blank(), { real: 1 }, z || {}));
  const q = await env.DB.prepare("SELECT v FROM kv WHERE k = 'arena15cs'").first(); let cs = {}; try { cs = q ? JSON.parse(q.v) : {}; } catch {}
  for (const c of CO) S.cs[c] = Object.assign({}, CS0, cs[c] || {});   // coin settings: always the latest from their own row
  return S;
}
async function save(env, S) { S.wrote = Date.now() / 1000; delete S.pinSet; let v = JSON.stringify(S);
  if (v.length > 1800000) { for (const M of Object.values(S.m)) { M.done = M.done.slice(-3); for (const c of CO) if (M.c[c]) M.c[c].eq = M.c[c].eq.slice(-8); } S.grave = S.grave.slice(-40); v = JSON.stringify(S); }   // stay well under D1's 2 MB row limit
  await env.DB.prepare("INSERT OR REPLACE INTO kv (k, v) VALUES ('arena15', ?)").bind(v).run(); }

// ---------- SURVIVAL MODE, coin by coin: 500 strategy slots, each with its own record on BTC, ETH, SOL and XRP ----------
// A strategy is BENCHED on a coin once it has lost money there over that coin's "bench after" trades (20 by default, a coin
// setting), or lost $10+ over its first 10 there. It keeps trading the coins where it wins. Benched on every coin = RETIRED,
// and so is one too picky to trade (under 5 trades in 3 days without making money, or in 6 days). Each freed slot goes to a
// child of one of the best strategy-coin pairs with ONE setting changed. The top 3 on each coin go on trial: PROVEN on that
// coin only if they keep making money there over their next 150 trades on it (200+ in all), clearly more than luck explains
// (average profit 2.5 standard errors above zero) and in both halves of the trial. Not clear by 300 = trial failed.
const EVO = { slots: 500, fastN: 10, fast: -10, pickyDays: 3, pickyN: 5, proofN: 150, all: 200, z: 2.5, leaders: 3, births: 40, grave: 100 };
const sig = (C) => { const s = JSON.stringify(Object.keys(C).filter((k) => !["name", "desc", "f", "root", "gen", "from", "chg"].includes(k)).sort().map((k) => [k, C[k]]));
  let h = 5381, g = 7; for (let i = 0; i < s.length; i++) { h = (h * 33 + s.charCodeAt(i)) >>> 0; g = (g * 31 + s.charCodeAt(i)) >>> 0; } return h.toString(36) + g.toString(36); };   // short fingerprint of the rules
// the active line-up: built-ins still alive + children born in this arena
function roster(S) {
  const R = {};
  for (const id of Object.keys(MODES)) if (!S.out[id]) R[id] = MODES[id];
  for (const id of Object.keys(S.g)) R[id] = S.g[id];
  return R;
}
// plain-words rules for a child (its settings no longer match the parent's description)
const tm = (s) => (s < 120 ? s + " sec" : (s % 60 ? (s / 60).toFixed(1) : s / 60) + " min");
function describe(C) {
  const p = ["Buys at " + C.askMin + "–" + C.askMax + "¢", "with " + tm(C.minLeft) + " to " + tm(C.maxLeft) + " left in the round", C.edge <= -50 ? "no Hora check" : C.edge <= 0 ? "Hora at or above the price" : "Hora " + C.edge + "¢+ above the price"];
  if (C.whale) p.push("right after one buyer puts $" + C.whale + "+ on that side (and more money is buying it than the other)");
  if (C.dip) p.push("after a " + C.dip + "¢+ drop"); if (C.rec) p.push("once it's " + C.rec + "¢ back up");
  if (C.lag) p.push("coin just jumped " + C.lag + "+ normal moves"); if (C.mom) p.push("coin moving its way");
  if (C.ride) p.push("with a strong 15-min move"); if (C.fade) p.push("against an overshooting move");
  if (C.guard) p.push("never against a strong move"); if (C.calm) p.push("only while the coin is calm"); if (C.hour) p.push("with the last hour");
  if (C.coins) p.push(C.coins.join("+") + " only"); if (C.side) p.push((C.side === "YES" ? "UP" : "DOWN") + " only"); if (C.spread) p.push("spread " + C.spread + "¢ or less");
  const x = [];
  if (C.tp) x.push(C.trail ? "at +" + C.tp + "¢ trails, sells " + C.trail + "¢ off the best" : "sells at +" + C.tp + "¢ after fees");
  if (C.conv) x.push("sells once the price reaches Hora's value"); if (C.stop) x.push("stop " + C.stop + "¢"); if (C.hold) x.push(tm(C.hold) + " timer");
  if (C.cut) x.push("late cut loss"); if (!x.length) x.push("holds to the end of the round");
  return p.join(" · ") + ". " + x.join(" · ");
}
// one change to one setting; returns [new settings, label] or null if the change doesn't apply
const MUT = [
  (C) => [{ askMin: C.askMin + 5 }, "buys from " + (C.askMin + 5) + "¢"], (C) => [{ askMin: C.askMin - 5 }, "buys from " + (C.askMin - 5) + "¢"],
  (C) => [{ askMax: C.askMax + 5 }, "buys up to " + (C.askMax + 5) + "¢"], (C) => [{ askMax: C.askMax - 5 }, "buys up to " + (C.askMax - 5) + "¢"],
  (C) => C.edge > -50 && [{ edge: C.edge + 2 }, "needs Hora " + (C.edge + 2) + "¢+ above"], (C) => C.edge >= 2 && [{ edge: C.edge - 2 }, "needs Hora " + (C.edge - 2) + "¢+ above"],
  (C) => C.whale && [{ whale: C.whale * 2 }, "whale $" + C.whale * 2 + "+"], (C) => C.whale >= 100 && [{ whale: C.whale / 2 }, "whale $" + C.whale / 2 + "+"],
  (C) => C.whale && [{ edge: C.edge <= -50 ? 0 : -99 }, C.edge <= -50 ? "Hora must agree" : "no Hora check"],
  (C) => [{ minLeft: C.minLeft + 60 }, "stops buying with " + tm(C.minLeft + 60) + " left"],
  (C) => C.minLeft >= 80 && [{ minLeft: C.minLeft - 60 }, "buys until " + tm(C.minLeft - 60) + " left"],
  (C) => [{ maxLeft: C.maxLeft - 60 }, "starts with " + tm(C.maxLeft - 60) + " left"],
  (C) => [{ maxLeft: C.maxLeft + 60 }, "starts with " + tm(C.maxLeft + 60) + " left"],
  (C) => { const t = [3, 4, 5, 6, 8, 10].filter((x) => x !== C.tp)[Math.floor(Math.random() * 5)]; return [{ tp: t }, "sells at +" + t + "¢"]; },
  (C) => C.tp && !C.trail && [{ tp: 0 }, "holds to the end instead of selling"],
  (C) => C.tp && [{ trail: C.trail ? 0 : 3 }, C.trail ? "no trailing" : "trailing sell"],
  (C) => [{ conv: C.conv ? 0 : 1 }, C.conv ? "no sell-at-value" : "sells at Hora's value"],
  (C) => { const h = [90, 180, 300, 0].filter((x) => x !== (C.hold || 0))[Math.floor(Math.random() * 3)]; return [{ hold: h }, h ? tm(h) + " timer" : "no timer"]; },
  (C) => [{ cut: C.cut ? 0 : 90 }, C.cut ? "no cut loss" : "late cut loss"],
  (C) => { const s = [6, 10, 12, 0].filter((x) => x !== (C.stop || 0))[Math.floor(Math.random() * 3)]; return [{ stop: s }, s ? "stop " + s + "¢" : "no stop"]; },
  (C) => [{ guard: C.guard ? 0 : 1 }, C.guard ? "no trend guard" : "trend guard"],
  (C) => { const c = [0.8, 1.2, 0].filter((x) => x !== (C.calm || 0))[Math.floor(Math.random() * 2)]; return [{ calm: c }, c ? "calm coins only" : "any coin mood"]; },
  (C) => [{ hour: C.hour ? 0 : 1 }, C.hour ? "ignores the hour" : "with the last hour"],
  (C) => C.dip && [{ dip: C.dip + 2 }, "needs a " + (C.dip + 2) + "¢ drop"], (C) => C.dip > 4 && [{ dip: C.dip - 2 }, "needs a " + (C.dip - 2) + "¢ drop"],
  (C) => C.dip && [{ rec: C.rec ? 0 : 2 }, C.rec ? "no bounce check" : "waits for the bounce"],
  (C) => C.lag && [{ lag: C.lag === 2 ? 3 : 2 }, "lag " + (C.lag === 2 ? 3 : 2) + "+ moves"],
  (C) => [{ spread: C.spread ? 0 : 1 }, C.spread ? "any spread" : "1¢ spread only"],
  (C) => { const s = ["YES", "NO", 0].filter((x) => x !== (C.side || 0))[Math.floor(Math.random() * 2)]; return [{ side: s }, s ? (s === "YES" ? "UP" : "DOWN") + " only" : "both sides"]; },
  (C) => { const c = [["BTC"], ["ETH"], ["BTC", "ETH"], ["SOL", "XRP"], 0][Math.floor(Math.random() * 5)]; return [{ coins: c }, c ? c.join("+") + " only" : "all coins"]; },
];
function mutate(P) {
  for (let t = 0; t < 12; t++) {
    const r = MUT[Math.floor(Math.random() * MUT.length)](P); if (!r) continue;
    const C = Object.assign({}, P, r[0]);
    for (const k of Object.keys(C)) if (C[k] === 0 && k !== "edge") delete C[k];
    if (C.trail && !C.tp) delete C.trail;
    if (!(C.askMin >= 5 && C.askMax <= 97 && C.askMax - C.askMin >= 5 && C.minLeft >= 20 && C.maxLeft <= 870 && C.maxLeft - C.minLeft >= 60)) continue;
    return [C, r[1]];
  }
  return null;
}
function evolve(S, now) {
  const R = roster(S), pa = (id, c) => S.m[id].c[c].a, coinsOf = (C) => C.coins || CO;
  // 1) finish off retired strategies once their last open bets are settled: they go to the graveyard and free their slot
  for (const id of Object.keys(S.dead)) { const M = S.m[id]; if (M && M.open.length) continue;
    const C = R[id] || {}, a = M ? sumOf(M) : blankA();
    S.grave.push({ id, name: C.name || id, f: C.f, n: a.n, w: a.w, tot: a.tot, why: S.dead[id], died: Math.round(now),
      by: M ? CO.map((c) => [c, M.c[c].a.n, rr2(M.c[c].a.tot)]) : [] });
    S.nOut = (S.nOut || 0) + 1; if (S.grave.length > EVO.grave) S.grave = S.grave.slice(-EVO.grave);
    for (const c of CO) delete S.pf[id + "|" + c];
    delete S.m[id]; delete S.dead[id]; if (MODES[id]) S.out[id] = 1; else delete S.g[id]; }
  const alive = Object.keys(R).filter((id) => !S.dead[id] && S.m[id]);
  // 2) BENCH a strategy on a coin where it loses (it keeps trading the coins where it wins). A PROVEN pair still up is never benched.
  for (const id of alive) for (const c of coinsOf(R[id])) { const P = S.m[id].c[c], a = P.a; if (P.bench) continue;
    const pf = S.pf[id + "|" + c]; if (pf && pf.res === "P" && a.tot > 0) continue;
    if (a.n >= S.cs[c].bench && a.tot < 0) P.bench = "lost money"; else if (a.n >= EVO.fastN && a.tot <= EVO.fast) P.bench = "lost fast"; }
  // 3) RETIRE: benched on every coin it trades, or too picky to trade
  for (const id of alive) { const M = S.m[id], C = R[id], t = sumOf(M), age = (now - M.from) / 86400;
    const why = coinsOf(C).every((c) => M.c[c].bench) ? "lost on every coin" : t.n < EVO.pickyN && (age >= 2 * EVO.pickyDays || (age >= EVO.pickyDays && t.tot <= 0)) ? "too picky" : "";
    if (why) S.dead[id] = why; }
  const live = alive.filter((id) => !S.dead[id]);
  // 4) TRIAL, per coin: the top 3 on each coin (20+ trades there, up) go on trial; 150+ more trades on that coin, clearly up = PROVEN
  const pairs = [];
  for (const id of live) for (const c of coinsOf(R[id])) { const a = pa(id, c); if (!S.m[id].c[c].bench && a.n >= 15 && a.tot > 0) pairs.push([id, c, a.tot]); }
  pairs.sort((x, y) => y[2] - x[2]);
  for (const c of CO) for (const [id] of pairs.filter((p) => p[1] === c && pa(p[0], c).n >= 20 && (S.pf[p[0] + "|" + c] || {}).res !== "F").slice(0, EVO.leaders)) { const k = id + "|" + c;
    if (!S.pf[k]) { const a = pa(id, c); S.pf[k] = { n: a.n, w: a.w, tot: a.tot, sq: a.sq || 0, at: Math.round(now) }; } }
  for (const k of Object.keys(S.pf)) { const p = S.pf[k], [id, c] = k.split("|"), M = S.m[id]; if (!M) { delete S.pf[k]; continue; }
    const a = M.c[c].a, x = partOf(a, p); if (p.res) continue; if (p.h == null && x.n >= EVO.proofN / 2) p.h = rr2(x.t);
    if (x.n >= EVO.proofN) p.res = a.n >= EVO.all && x.m > EVO.z * x.se && p.h > 0 && x.t > p.h ? "P" : x.t <= 0 || x.n >= 2 * EVO.proofN ? "F" : undefined; }
  // 5) fill empty slots with children of the best strategy-coin pairs (one setting changed, never a copy of anything tried before)
  let free = EVO.slots - live.length, made = 0;
  if (free <= 0) return;
  const tried = new Set(Object.values(MODES).concat(Object.values(S.g)).map(sig).concat(S.sigs));
  const pool0 = [...new Set(pairs.slice(0, 40).map((p) => p[0]))];
  while (free > 0 && made < EVO.births) {
    const pool = pool0.length ? pool0 : live; if (!pool.length) break;
    const pid = pool[Math.floor(Math.pow(Math.random(), 1.5) * pool.length)], P = R[pid];
    let kid = null; for (let t = 0; t < 8 && !kid; t++) { const m = mutate(P); if (m && !tried.has(sig(m[0]))) kid = m; }
    made++; if (!kid) continue;
    const id = "g" + (S.seq = (S.seq || 0) + 1), C = kid[0], best = pairs.find((p) => p[0] === pid), ps = sumOf(S.m[pid]);
    C.root = P.root || P.name; C.gen = (P.gen || 1) + 1; C.from = pid; C.chg = kid[1];
    C.name = "🧬 " + C.root.replace(/^\S+\s/, "") + " ✦ " + kid[1];
    C.desc = "Child of " + P.name + " (" + (best ? "$" + best[2].toFixed(2) + " on " + best[1] : (ps.tot < 0 ? "-$" : "$") + Math.abs(ps.tot).toFixed(2) + " overall") + "), changed: " + kid[1] + ". Rules: " + describe(C);
    S.g[id] = C; tried.add(sig(C)); S.sigs.push(sig(C)); if (S.sigs.length > 500) S.sigs = S.sigs.slice(-500);
    S.m[id] = { open: [], done: [], seen: {}, c: Object.fromEntries(CO.map((c) => [c, blankP()])), from: now }; free--; S.born = (S.born || 0) + 1;
  }
}

// the starting line-up, rules written out in plain words
for (const [id, [base, name, x]] of Object.entries(START)) { const C = Object.assign({}, base, x, { name }); for (const k of Object.keys(C)) if (C[k] === 0 && k !== "edge") delete C[k]; C.desc = describe(C); MODES[id] = C; }
const cnt = (x) => (x == null || x === "" ? null : Math.round(parseFloat(x) * 100));
// find this hour's market for one series and keep the strikes nearest the money
async function discover(S, sr, now) {
  const j = await cGet(KAPI + "/markets?series_ticker=" + sr.s + "&status=open&limit=1000&max_close_ts=" + Math.floor(now + 1000));
  if (!j) { const u = S.u[sr.s]; if (u && u.mk && u.mk.length && now < u.close) { u.t = now - 345; return; }   // 3.0: the round is still on, so keep it and ask again on the next look
    S.u[sr.s] = { t: now - 300, none: 1, fail: 1, mk: [] }; return; }   // no answer: try this market again on the next look
  const all = ((j && j.markets) || []).filter((m) => m.close_time && ["greater", "greater_or_equal", "less", "between"].includes(m.strike_type));
  if (!all.length) { S.u[sr.s] = { t: now, none: 1, mk: [] }; return; }
  const c0 = Math.min(...all.map((m) => Date.parse(m.close_time))), ms = all.filter((m) => Date.parse(m.close_time) === c0);
  const live = ms.map((m) => ({ m, ya: cnt(m.yes_ask_dollars), yb: cnt(m.yes_bid_dollars) }))
    .sort((a, b) => Math.abs(a.ya - 50) - Math.abs(b.ya - 50)).slice(0, PER_SERIES);
  S.u[sr.s] = { t: now, ev: ms[0].event_ticker, close: c0 / 1000, mk: live.map(({ m }) => ({ tk: m.ticker, type: m.strike_type, lo: m.floor_strike != null ? +m.floor_strike : null, hi: m.cap_strike != null ? +m.cap_strike : null, sub: m.yes_sub_title || "" })) };
}

// 3.0: Kalshi settles on its own coin price, which runs a little off Coinbase's (XRP most). What it was before each of the last 8 rounds: Kalshi's
// target against Coinbase's average in that same minute. The middle one is added. Tested on 760 rounds a coin: clearly a better chance on XRP, a touch on BTC and SOL, no change on ETH
function gapSeen(S, c, w) {
  const G = (S.gap = S.gap || {})[c] = (S.gap || {})[c] || [], open = w.close - 900;
  if (w.lo > 0 && !G.some((x) => x[0] === open)) { const p = (S.px[c] || []).filter((x) => x[0] >= open - 60 && x[0] <= open); if (p.length >= 3) { const g = w.lo - p.reduce((a, x) => a + x[1], 0) / p.length; if (Math.abs(g) < w.lo * 0.002) { G.push([open, g]); if (G.length > 8) G.shift(); } } }
  const a = G.filter((x) => open - x[0] <= 21600).map((x) => x[1]).sort((x, y) => x - y), h = a.length >> 1;
  return a.length < 3 ? 0 : a.length % 2 ? a[h] : (a[h - 1] + a[h]) / 2;
}
// 3.0: the four rounds in one request, by name (they are named after their closing time in New York). It used to be one big request per coin, and Kalshi
// refused some of them right when a round started. Gives back the coins it couldn't find that way: those are looked up the old way
const NYT = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "2-digit", month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const tkAt = (s, cl) => { const p = {}; for (const x of NYT.formatToParts(new Date(cl * 1000))) p[x.type] = x.value; return s + "-" + p.year + p.month.toUpperCase() + p.day + p.hour + p.minute + "-" + p.minute; };
async function rounds(S, due, now) {
  const cl = Math.floor(now / 900) * 900 + 900, on = (sr) => { const u = S.u[sr.s]; return u && u.mk && u.mk.length && now < u.close ? u : null; }, T = due.map((sr) => tkAt(sr.s, cl)), left = [];
  const j = await cGet(KAPI + "/markets?limit=100&tickers=" + T.join(","));
  due.forEach((sr, i) => { const u = on(sr), m = ((j && j.markets) || []).find((x) => x.ticker === T[i]);
    if (!j) { if (u) u.t = now - 345; else S.u[sr.s] = { t: now - 300, none: 1, fail: 1, mk: [] }; return; }   // refused: a running round stays, and it asks again on the next look
    if (m && m.status === "active" && +m.floor_strike > 0 && Date.parse(m.close_time) === cl * 1000 && ["greater", "greater_or_equal"].includes(m.strike_type)) S.u[sr.s] = { t: now, ev: m.event_ticker, close: cl, mk: [{ tk: m.ticker, type: m.strike_type, lo: +m.floor_strike, hi: null, sub: m.yes_sub_title || "" }] };
    else if (m && m.status === "initialized") { if (!u) S.u[sr.s] = { t: now, none: 1, mk: [] }; }   // named, but not open yet
    else left.push(sr); });
  return left;
}
// one look at every market
async function look(S) {
  let now = Date.now() / 1000, ch = false;
  // 1) settle finished hours (a few per look; one request serves every fighter)
  const evs = [...new Set(Object.values(S.m).flatMap((M) => M.open.filter((o) => now >= o.close + 90).map((o) => o.ev)))].slice(0, 3);
  for (const ev of evs) {
    const j = await cGet(KAPI + "/markets?event_ticker=" + encodeURIComponent(ev) + "&limit=1000"), res = {};
    for (const m of (j && j.markets) || []) if (m.result === "yes" || m.result === "no") res[m.ticker] = m.result;
    for (const M of Object.values(S.m)) for (const o of M.open.slice()) {
      if (o.ev !== ev) continue;
      const r = res[o.tk];
      if (!r) { if (now > o.close + 7200) { M.open = M.open.filter((x) => x !== o); ch = true; } continue; }   // never graded: dropped, not counted
      o.won = (r === "yes") === (o.side === "YES"); o.pnl = rr2(pnlOf(o.n, o.px, o.won ? 1 : 0));
      M.open = M.open.filter((x) => x !== o); record(M, o, now); ch = true;
    }
  }
  // 2) how much each coin moves (2-hour volatility + last-hour drift, refreshed every 10 min)
  const dirOf = (type, side) => (type === "between" ? 0 : (type === "greater" || type === "greater_or_equal") === (side === "YES") ? 1 : -1);   // +1 = the bet wins if the coin goes up
  const stale = Object.keys(COINS).filter((c) => !S.vol[c] || now - S.vol[c].t > 600).slice(0, 2);
  await Promise.all(stale.map(async (c) => { const v = await volSec(c); if (v) S.vol[c] = { t: now, v: v.v, h: v.h }; }));
  // 3) re-read one market's strike list per look (new hour, or 6+ min old)
  const due = SERIES.filter((sr) => { const u = S.u[sr.s]; return !u || (u.close && now >= u.close) || now - u.t > (u.none || (u.mk || []).some((m) => m.lo == null && m.hi == null) ? 14 : 360); })   // 15-min rounds: look again for the next round after 15 sec
    .sort((a, b) => ((S.u[a.s] || {}).t || 0) - ((S.u[b.s] || {}).t || 0));
  const urgent = due.filter((sr) => !S.u[sr.s] || !(S.u[sr.s].mk || []).length || now >= S.u[sr.s].close).length;
  if (due.length) for (const sr of (await rounds(S, due, now)).slice(0, urgent ? 4 : 1)) await discover(S, sr, now);
  // 4) the live rounds
  const watch = [];
  for (const sr of SERIES) { const u = S.u[sr.s]; if (u && u.mk && now < u.close) for (const mk of u.mk) watch.push(Object.assign({ sr, ev: u.ev, close: u.close }, mk)); }
  // 4b) 🐋 whale watch: Kalshi's public trades on each live round (anonymous), last 90 sec, only while a whale strategy is alive
  const WHL = {};
  if (Object.values(roster(S)).some((C) => C.whale)) await Promise.all(watch.filter((w) => w.close - now > 60).map(async (w) => {
    const j = await cGet(KAPI + "/markets/trades?limit=200&ticker=" + encodeURIComponent(w.tk) + "&min_ts=" + Math.floor(now - 90)), z = { YES: { big: 0, sum: 0 }, NO: { big: 0, sum: 0 } };
    for (const t of (j && j.trades) || []) { const sd = t.taker_side === "yes" ? "YES" : t.taker_side === "no" ? "NO" : null; if (!sd) continue;
      const usd = (+t.count_fp || +t.count || 0) * (+(sd === "YES" ? t.yes_price_dollars : t.no_price_dollars) || 0);
      if (!(usd > 0)) continue; z[sd].sum += usd; if (usd > z[sd].big) z[sd].big = usd; }
    WHL[w.tk] = z; }));
  S.whl = Object.fromEntries(Object.entries(WHL).map(([k, z]) => [k, { Y: Math.round(z.YES.big), N: Math.round(z.NO.big) }]));
  // 4c) 3.0: the live order books and the coins' prices, asked for at the same moment, so no strategy ever compares an old price with a new one
  const spot = {}, near = watch.filter((w) => w.close - Date.now() / 1000 > 3);
  const [q] = await Promise.all([booksOf(near.map((w) => w.tk)), ...Object.keys(COINS).map(async (c) => { spot[c] = await spotOf(c); })]);
  now = Date.now() / 1000;
  for (const c of Object.keys(COINS)) if (spot[c]) { const h = (S.px[c] || []).filter((x) => now - x[0] <= 1260); h.push([Math.round(now), spot[c]]); S.px[c] = h.slice(-90); }   // ~20 min: the trend and each coin's chart
  const tz = {}, hz = {};
  for (const c of Object.keys(COINS)) { const old = (S.px[c] || []).filter((x) => now - x[0] >= 840), p = old.length ? old[old.length - 1] : null, v = S.vol[c] && S.vol[c].v;
    tz[c] = p && v && spot[c] && now - p[0] <= 1000 ? Math.log(spot[c] / p[1]) / (v * Math.sqrt(now - p[0])) : 0;
    hz[c] = v && S.vol[c].h != null ? S.vol[c].h / (v * 60) : 0; }
  const EX = [], BUY = [];
  // 5) every fighter on every strike
  const R = roster(S), ids = Object.keys(R).filter((id) => S.m[id]), keep = {}, held = {};   // held: strike -> the fighters holding it (so 100 fighters don't each search every strike)
  for (const id of ids) for (const o of S.m[id].open) (held[o.tk] = held[o.tk] || []).push(id);
  const buyers = ids.filter((id) => !S.dead[id]);   // retired ones only finish their open bets
  const nOf = (M, key, val) => { let k = 0; for (const x of M.open) if (x[key] === val) k++; return k; };
  for (const w of watch) {
    const m = q[w.tk]; if (!m) continue;
    const coin = w.sr.coin, kind = w.sr.kind, left = w.close - now, stake = S.cs[coin].stake, ya = up1(100 - m.n[0][0]), yb = dn1(m.y[0][0]), na = up1(100 - m.y[0][0]), nb = dn1(m.n[0][0]), tk = w.tk;
    const pu = spot[coin] && S.vol[coin] ? model(spot[coin] + gapSeen(S, coin, w), S.vol[coin].v, w, left) : null;
    S.rd[coin] = { tk, lo: w.lo, open: w.close - 900, close: w.close, ya, yb, na, nb, pu: pu == null ? null : Math.round(pu * 100), spot: spot[coin], t: Math.round(now) };   // the coin tab's live round
    for (const id of held[tk] || []) { const M = S.m[id], o = M.open.find((x) => x.tk === tk);
      const b = o ? dn1(sellAt(m, o.side, o.n)) : null, how = b == null ? null : exitOf(R[id], o, b, b, left, now, pu); if (how) EX.push({ M, o, how, tk }); }   // the bid for all of its contracts, not just the first
    if (ya == null || yb == null || !(ya >= 3 && ya <= 97 && yb > 0) || pu == null) continue;
    const mid = (ya + yb) / 2, hist = (S.snap[tk] || []).filter((x) => now - x[0] <= 420);
    hist.push([Math.round(now), mid]); keep[tk] = hist.slice(-16);
    const old = hist.filter((x) => now - x[0] >= CFG.dmin && now - x[0] <= CFG.look);
    const hi = old.length ? Math.max(...old.map((x) => x[1])) : null, lo = old.length ? Math.min(...old.map((x) => x[1])) : null;
    // how hard the coin moved in the last ~minute, in "normal minute moves"
    const ph = (S.px[coin] || []).filter((x) => now - x[0] >= 45 && now - x[0] <= 120), p0 = ph.length ? ph[0][1] : null;
    const mz = p0 ? Math.log(spot[coin] / p0) / (S.vol[coin].v * Math.sqrt(Math.max(now - ph[0][0], 1))) : 0;
    const helps = (side) => dirOf(w.type, side) * Math.sign(mz);
    const sides = [{ side: "YES", ask: askFor(m, "YES", stake), fair: pu * 100, drop: hi == null ? 0 : hi - mid, rec: lo == null ? 0 : mid - lo }, { side: "NO", ask: askFor(m, "NO", stake), fair: (1 - pu) * 100, drop: lo == null ? 0 : mid - lo, rec: hi == null ? 0 : hi - mid }]
      .filter((x) => x.ask != null && x.fair - x.ask <= CFG.maxEdge);   // 2.1: each fighter's own edge rule decides (whales may skip Hora)
    if (!sides.length) continue;
    const zc = tz[coin] || 0, zh = hz[coin] || 0, way = (x) => dirOf(w.type, x.side) * Math.sign(zc), wayH = (x) => dirOf(w.type, x.side) * Math.sign(zh);
    if (ya - yb > CFG.maxSpread || !S.cs[coin].on) continue;   // a coin switched off on its tab takes no new bets
    for (const id of buyers) {
      const C = R[id], M = S.m[id];
      if (left < C.minLeft || left > C.maxLeft || M.seen[tk]) continue;
      if ((C.coins && !C.coins.includes(coin)) || M.c[coin].bench) continue;   // benched on this coin: it lost money here
      if (M.open.length >= (C.maxOpen || CFG.maxOpen) || nOf(M, "coin", coin) >= CFG.perCoin) continue;
      if ((C.spread && ya - yb > C.spread) || (C.learn && learnSkip(M, coin))) continue;
      const s = sides.find((x) => x.ask >= C.askMin && x.ask <= C.askMax && x.fair - x.ask >= C.edge
        && (!C.side || x.side === C.side)
        && (!C.dip || x.drop >= C.dip) && (!C.rec || x.rec >= C.rec)
        && (!C.lag || (Math.abs(mz) >= C.lag && helps(x.side) > 0))
        && (!C.mom || (helps(x.side) >= 0 && way(x) >= 0 && helps(x.side) + way(x) > 0))
        && (!C.guard || !(Math.abs(zc) >= CFG.trend && way(x) < 0))
        && (!C.calm || Math.abs(zc) < C.calm)
        && (!C.ride || (Math.abs(zc) >= C.ride && way(x) > 0))
        && (!C.fade || (Math.abs(zc) >= C.fade && way(x) < 0))
        && (!C.hour || !(Math.abs(zh) >= 0.5 && wayH(x) < 0))
        && (!C.whale || (WHL[tk] && WHL[tk][x.side].big >= C.whale && WHL[tk][x.side].sum > WHL[tk][x.side === "YES" ? "NO" : "YES"].sum)));
      if (!s) continue;
      const d = dirOf(w.type, s.side);
      if (d && nOf(M, "dir", d) >= CFG.sameDir) continue;   // coins move together: cap same-direction bets
      M.seen[tk] = w.close;   // decided. What it really pays is read a second later, below
      BUY.push({ M, tk, ask: s.ask, o: { tk, ev: w.ev, coin, kind, sub: w.sub, side: s.side, n: Math.max(1, Math.floor(stake * 100 / s.ask)), fair: Math.round(s.fair), close: w.close, dir: d } });
    }
  }
  // 6) 3.0: a second later, like a real order: read the books again and fill at what is really there
  const tks = [...new Set(EX.concat(BUY).map((x) => x.tk))];
  if (tks.length) {
    await sleep(1000); const B2 = await booksOf(tks), at = Date.now() / 1000;
    for (const x of EX) { const o = x.o, p = B2[x.tk] ? sellAt(B2[x.tk], o.side, o.n) : null; if (p == null || !x.M.open.includes(o)) continue;   // nobody buying: it still holds
      o.sold = p; o.pnl = rr2(pnlOf(o.n, o.px, p / 100)); o.st = Math.round(at); o.how = x.how; x.M.open = x.M.open.filter((y) => y !== o); record(x.M, o, at); ch = true; }
    for (const x of BUY) { const o = x.o, M = x.M; if (!B2[x.tk] || (o.dir && nOf(M, "dir", o.dir) >= CFG.sameDir)) { delete M.seen[x.tk]; continue; }   // couldn't read the book: no trade, it may look again
      const p = buyAt(B2[x.tk], o.side, o.n, x.ask + CFG.slip);
      if (p == null) { M.miss = (M.miss || 0) + 1; S.miss = (S.miss || 0) + 1; const T = M.tr && M.tr[0] === x.tk ? M.tr : (M.tr = [x.tk, 0]); if (++T[1] < CFG.tries) delete M.seen[x.tk]; ch = true; continue; }   // the price ran away: a missed trade, not a lucky one
      o.ask = up1(p); o.px = p / 100; o.t = Math.round(at); M.open.push(o); S.fills = (S.fills || 0) + 1; ch = true; }
  }
  for (const M of Object.values(S.m)) for (const k of Object.keys(M.seen)) if (M.seen[k] < now - 600) delete M.seen[k];
  S.snap = keep;
  S.last = { t: now, spot, n: Object.keys(q).length, tz: Object.fromEntries(Object.keys(tz).map((c) => [c, Math.round(tz[c] * 100) / 100])),
    ready: SERIES.filter((sr) => S.u[sr.s] && S.u[sr.s].mk && S.u[sr.s].mk.length).length, fail: FAIL };
  return ch;
}
// cron: four looks a minute (0, 15, 30, 45 s): 15-minute rounds move fast
async function run(env, src, tell) {
  if (!env || !env.DB) return { error: "no D1 database bound as DB" };
  SR = 0; FAIL = null;
  const S = await load(env), t0 = Date.now(), nl = src === "page" ? 1 : CFG.looks;
  if (src !== "page") S.cron = t0 / 1000;
  for (let k = 0; k < nl; k++) {
    if (k) { const w = t0 + k * 15000 - Date.now(); if (w < -9000) continue; await sleep(Math.max(0, w)); }
    let ch = false; try { ch = await look(S); } catch (e) { S.last = Object.assign({}, S.last || {}, { err: String(e.message || e).slice(0, 120) }); }
    if (SR > 125) break;
    if (ch && k < nl - 1) { S.beat = Date.now() / 1000; try { await save(env, S); if (tell) tell(); } catch (e) {} }   // 3.0: a buy or a sale is saved (and told) right away, not at the end of the minute
  }
  try { evolve(S, Date.now() / 1000); } catch (e) { S.last = Object.assign({}, S.last || {}, { err: "evolve: " + String(e.message || e).slice(0, 100) }); }
  S.beat = Date.now() / 1000; S.runs = (S.runs || 0) + 1;
  await save(env, S);
  return { ok: true, sub: SR };
}
// the scoreboard, per coin: PROVEN (passed its trial there and still making money since), BENCHED, STRONG (50+ trades, up by more than one standard error), WEAK (losing), NEW (<10)
const holds = (a, pf) => { if (!pf || pf.res !== "P" || !(a.tot > 0)) return false; const x = partOf(a, pf); return x.t > 0 && x.m > x.se; };
function badge(P, pf) {
  const a = P.a; if (holds(a, pf)) return "proven"; if (P.bench) return "bench"; if (a.n < 10) return "new";
  if (a.tot < 0) return "weak"; const x = partOf(a); if (a.n >= 50 && x.m > x.se) return "strong"; return "ok";
}
const thin = (a, k) => (a.length > k ? a.filter((x, i) => i % Math.ceil(a.length / k) === 0 || i === a.length - 1) : a);
// chart markers for one coin: every strategy's buys (UP/DOWN) and early sells over the last 2 hours, grouped in 15-second steps
function marks(S, k, now) {
  const T0 = now - 7200, g = {}, at = (t) => Math.floor(t / 15) * 15;
  const add = (key, p) => { const x = g[key] || (g[key] = [0, 0]); x[0]++; x[1] += p || 0; };
  for (const id in S.m) { const M = S.m[id];
    for (const o of M.open) if (o.coin === k && o.t >= T0) add(at(o.t) + "|" + (o.side === "YES" ? "U" : "D"));
    for (const o of M.done) if (o.coin === k) { if (o.t >= T0) add(at(o.t) + "|" + (o.side === "YES" ? "U" : "D")); if (o.e && o.e >= T0) add(at(o.e) + "|S", o.pnl); } }
  return Object.keys(g).map((key) => { const [t, w] = key.split("|"); return [+t, w, g[key][0], rr2(g[key][1])]; }).sort((a, b) => a[0] - b[0]);
}
function view(S) {
  const now = Date.now() / 1000, R = roster(S);
  const rows = Object.keys(R).filter((id) => S.m[id] && !S.dead[id]).map((id) => { const C = R[id], M = S.m[id], t = sumOf(M);
    const c = {}; for (const k of CO) { const P = M.c[k], a = P.a, pf = S.pf[id + "|" + k], trades = C.coins && !C.coins.includes(k) ? 0 : 1;
      c[k] = { n: a.n, w: a.w, tot: a.tot, dd: a.dd, roi: a.stk ? Math.round(a.tot / a.stk * 1000) / 10 : 0, bench: P.bench || null, off: trades ? 0 : 1, badge: trades ? badge(P, pf) : "off",
        trial: pf ? (pf.res || Math.min(a.n - pf.n, EVO.proofN)) : null, eq: thin(P.eq, 30) }; }
    return { id, f: C.f, name: C.name, desc: C.desc, gen: C.gen || 1, n: t.n, w: t.w, tot: t.tot, tp: t.tp || 0, cut: (t.cut || 0) + (t.stop || 0), time: t.time || 0, c,
      open: M.open.map((o) => ({ coin: o.coin, side: o.side, ask: o.ask, n: o.n, t: o.t, close: o.close, fair: o.fair, sub: o.sub })), last: M.done.slice(-8).reverse() }; });
  const coins = {}; for (const k of CO) coins[k] = { cs: S.cs[k], rd: S.rd[k] && S.rd[k].close > now - 60 ? S.rd[k] : null, tz: S.last && S.last.tz ? S.last.tz[k] : 0, mk: marks(S, k, now) };
  return { build: BUILD, real: 1, since: S.since, fills: S.fills || 0, miss: S.miss || 0, beat: S.beat || null, cron: S.cron || null, runs: S.runs || 0, last: S.last || null, fam: FAM, rows, coins, now, pin: !!S.pinSet,
    evo: { proofN: EVO.proofN, born: S.born || 0, out: S.nOut || 0, tried: Object.keys(MODES).length + (S.born || 0), dying: Object.keys(S.dead).length, grave: S.grave.slice(-40).reverse() } };
}
// a coin's settings live in their own row, so a cron run that is mid-way can never overwrite a change made on the page
async function setCoin(req, env) {
  const url = new URL(req.url), o = req.headers.get("origin");
  if (o && o !== url.origin) return json({ error: "wrong origin" }, 403);
  let b = {}; try { b = await req.json(); } catch {}
  if (env.PIN && String(b.pin || "") !== String(env.PIN)) return json({ error: "wrong PIN" }, 403);
  const c = String(b.coin || ""); if (!COINS[c]) return json({ error: "unknown coin" }, 400);
  await load(env);
  const r = await env.DB.prepare("SELECT v FROM kv WHERE k = 'arena15cs'").first(); let cs = {}; try { cs = r ? JSON.parse(r.v) : {}; } catch {}
  const cur = Object.assign({}, CS0, cs[c] || {});
  if (b.on != null) cur.on = b.on ? 1 : 0;
  if (b.stake != null) cur.stake = Math.max(1, Math.min(20, Math.round(+b.stake) || CS0.stake));
  if (b.bench != null) cur.bench = [10, 20, 30, 50].includes(+b.bench) ? +b.bench : CS0.bench;
  cs[c] = cur; await env.DB.prepare("INSERT OR REPLACE INTO kv (k, v) VALUES ('arena15cs', ?)").bind(JSON.stringify(cs)).run();
  return json({ ok: true, coin: c, cs: cur });
}

// For Oshi's real money: the 🔥 Best-edge version that passed its 🏁 trial on each coin (still up, not benched), with its live bets.
// One version per coin (the one making the most there). Oshi reads this through a Service binding and copies those bets with real money.
function follow(S) {
  // 3.0: every strategy that is 🏁 PROVEN on a coin at live order-book prices, whatever family it's from. "Strong" isn't enough any more: out of
  // 2,000 strategy-and-coin pairs, a lot look strong by luck alone. A strategy drops out the moment it stops making money.
  // Listed lowest profit first, so an older Oshi (which keeps the last one per coin) still picks the best.
  const now = Date.now() / 1000, R = roster(S), list = [];
  for (const id of Object.keys(R)) { const C = R[id], M = S.m[id]; if (!C || !M || S.dead[id]) continue;
    for (const c of Object.keys(M.c)) { const P = M.c[c], a = P.a, pf = S.pf[id + "|" + c];
      if (P.bench || !(a.tot > 0) || (C.coins && !C.coins.includes(c))) continue;
      if (!holds(a, pf)) continue;
      list.push({ id, coin: c, name: C.name, desc: C.desc, n: a.n, w: a.w, tot: a.tot, how: "proven", pk: a.pk || a.tot, trialN: pf ? a.n - pf.n : 0, trialTot: pf ? rr2(a.tot - pf.tot) : 0, lo: a.lo || { n: 0, w: 0, tot: 0 }, hi: a.hi || { n: 0, w: 0, tot: 0 } }); } }
  list.sort((x, y) => x.tot - y.tot);
  const out = { now, beat: S.beat || 0, build: BUILD, real: 1, all: 1, proven: list, open: [], sold: [] };
  for (const v of out.proven) { const M = S.m[v.id];
    for (const o of M.open) if (o.coin === v.coin) out.open.push({ id: v.id, coin: o.coin, tk: o.tk, side: o.side === "YES" ? "UP" : "DOWN", ask: o.ask, fair: o.fair, t: o.t, close: o.close });
    for (const o of M.done) if (o.coin === v.coin && o.e && o.e > now - 1800 && ["tp", "cut", "stop", "time"].includes(o.how)) out.sold.push({ id: v.id, coin: o.coin, tk: o.tk || null, side: o.side === "YES" ? "UP" : "DOWN", t: o.t, e: o.e, how: o.how }); }
  return out;
}
// live Kalshi prices for the coin tab's chart. Kalshi doesn't let a web page ask it directly, so the page asks here (every 2 s while you watch).
// /api/q?coin=BTC → the round that is open now: its start price (target), close time and the UP/DOWN asks and bids
// /api/odds?coin=BTC&t=TICKER → that round's UP price minute by minute so far
async function kGet(u) { try { const r = await fetch(u, { headers: UA }); return r.ok ? await r.json() : null; } catch (e) { return null; } }
async function live(url) {
  const coin = String(url.searchParams.get("coin") || ""), sr = SERIES.find((x) => x.coin === coin);
  if (!sr) return json({ error: "unknown coin" }, 400);
  const now = Date.now() / 1000;
  if (url.pathname === "/api/odds") {
    const t = String(url.searchParams.get("t") || "");
    if (!t.startsWith(sr.s + "-") || t.length > 40 || !/^[A-Z0-9-]+$/.test(t)) return json({ error: "bad ticker" }, 400);
    const j = await kGet(KAPI + "/series/" + sr.s + "/markets/" + t + "/candlesticks?start_ts=" + Math.floor(now - 1000) + "&end_ts=" + Math.ceil(now) + "&period_interval=1");
    const C = (j && j.candlesticks) || [];
    return json(C.map((c) => [c.end_period_ts, cnt(c.yes_ask && c.yes_ask.close_dollars), cnt(c.yes_bid && c.yes_bid.close_dollars)]).filter((x) => x[1] != null && x[2] != null));
  }
  const j = await kGet(KAPI + "/markets?series_ticker=" + sr.s + "&status=open&limit=10");
  const ms = ((j && j.markets) || []).map((m) => ({ m, close: Date.parse(m.close_time) / 1000 })).filter((x) => x.close > now).sort((a, b) => a.close - b.close);
  if (!ms.length) return json({ coin, none: 1, now });
  const m = ms[0].m;
  return json({ coin, tk: m.ticker, lo: m.floor_strike == null ? null : +m.floor_strike, close: ms[0].close, ya: cnt(m.yes_ask_dollars), yb: cnt(m.yes_bid_dollars), na: cnt(m.no_ask_dollars), nb: cnt(m.no_bid_dollars), now });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === "/api/state") {
      if (!env || !env.DB) return json({ error: "setup: add a D1 database binding named DB (Worker > Settings > Bindings)" }, 503);
      let S = await load(env);
      if (Date.now() / 1000 - (S.beat || 0) > 25 && Date.now() / 1000 - (S.cron || 0) > 90) { try { await run(env, "page"); } catch (e) {} S = await load(env); }
      S.pinSet = !!env.PIN; return json(view(S));
    }
    if (url.pathname === "/api/set" && req.method === "POST") {
      if (!env || !env.DB) return json({ error: "no database" }, 503);
      return setCoin(req, env);
    }
    if (url.pathname === "/api/q" || url.pathname === "/api/odds") return live(url);
    if (url.pathname === "/api/follow") { if (!env || !env.DB) return json({ error: "no database" }, 503); return json(follow(await load(env))); }
    if (url.pathname === "/manifest.json") return json({ name: "Oshi Arena 2", short_name: "Arena 2", start_url: "/", display: "standalone", background_color: "#05070a", theme_color: "#05070a" });
    if (url.pathname === "/") return new Response(HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
    return new Response("Not found", { status: 404 });
  },
  async scheduled(event, env, ctx, tell) { ctx.waitUntil(run(env, "", tell).catch((e) => console.log("arena15 cron error", String(e)))); },
};

const HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Oshi Arena 2</title><meta name="theme-color" content="#05070a"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"><link rel="manifest" href="/manifest.json">
<style>
:root{--bg:#05070a;--ln:#18212d;--ln2:#26334a;--tx:#e9f0f7;--mu:#6c7a8e;--mu2:#9aa7b8;--au:#ffb627;--tl:#19f0d0;--up:#2bff88;--dn:#ff3b5c;--mono:ui-monospace,"SF Mono",SFMono-Regular,Menlo,Consolas,monospace;--hd:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
*{box-sizing:border-box}html{background:var(--bg)}
body{margin:0;color:var(--tx);font:14px/1.45 var(--hd);min-height:100vh;padding:max(10px,env(safe-area-inset-top)) 12px 40px;
 background:radial-gradient(ellipse 80% 40% at 50% 0,rgba(25,240,208,.07),transparent 70%),linear-gradient(rgba(255,255,255,.022) 1px,transparent 1px) 0 0/100% 32px,linear-gradient(90deg,rgba(255,255,255,.022) 1px,transparent 1px) 0 0/32px 100%,var(--bg)}
.wrap{max-width:440px;margin:0 auto}
.up{color:var(--up)}.dn{color:var(--dn)}.mu{color:var(--mu)}.au{color:var(--au)}
.bar{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 0 10px;border-bottom:1px solid var(--ln)}
.logo{font:900 28px/1 var(--hd);letter-spacing:.18em;background:linear-gradient(95deg,#ffe29a,#ffb627 45%,#19f0d0);-webkit-background-clip:text;background-clip:text;color:transparent}
.tag{font:800 10.5px/1 var(--mono);letter-spacing:.25em;color:var(--bg);background:var(--tl);padding:5px 4px 5px 7px}
.ver{font:600 10px var(--mono);color:var(--mu);letter-spacing:.12em;display:block;margin-top:5px;white-space:nowrap}
.led{white-space:nowrap;display:inline-flex;align-items:center;gap:7px;font:800 11px var(--mono);letter-spacing:.18em;color:var(--mu);border:1px solid var(--ln2);padding:5px 9px}
.led i{width:8px;height:8px;background:var(--mu)}.led.on{color:var(--up);border-color:rgba(43,255,136,.35)}.led.on i{background:var(--up);box-shadow:0 0 10px var(--up);animation:bl 1.4s steps(2) infinite}
.led.half{color:var(--au);border-color:rgba(255,182,39,.4)}.led.half i{background:var(--au)}.led.off{color:var(--dn);border-color:rgba(255,59,92,.4)}.led.off i{background:var(--dn)}
@keyframes bl{50%{opacity:.25}}
.st{text-align:right}.clk{font:800 18px var(--mono);margin-top:6px;font-variant-numeric:tabular-nums;white-space:nowrap}
.warn{margin-top:10px;border:1px solid rgba(255,59,92,.5);padding:10px 12px;font-size:13px;color:#ffc2cd;display:none}
.tabs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin-top:12px}
.tabs button,.chips button,.seg button{all:unset;cursor:pointer;text-align:center;border:1px solid var(--ln2);padding:9px 2px;font:800 11px var(--mono);letter-spacing:.04em;color:var(--mu2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tabs button.on{color:var(--bg);background:var(--au);border-color:var(--au)}
.chips{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin-top:10px}
.chips button{padding:7px 2px;font-size:10.5px}.chips button.on{color:var(--tl);border-color:var(--tl)}
.kpis{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:12px}
.kp{border:1px solid var(--ln);background:linear-gradient(180deg,#0b1018,#07090d);padding:10px 12px;min-width:0}
.kp small{display:block;font:700 10px var(--mono);letter-spacing:.16em;color:var(--mu);text-transform:uppercase}
.kp b{display:block;font:800 17px var(--mono);margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kp span{display:block;font-size:12px;color:var(--mu2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hint{font-size:12.5px;color:var(--mu2);margin:10px 2px 0}
.card{margin-top:12px;border:1px solid var(--ln);background:linear-gradient(180deg,#0b1018,#07090d);padding:12px}
.rd{display:flex;justify-content:space-between;gap:10px;align-items:flex-start;flex-wrap:wrap}
.big{font:900 26px var(--mono);font-variant-numeric:tabular-nums}
.rdi{font:600 12px var(--mono);color:var(--mu2);margin-top:3px}
.cd{font:900 22px var(--mono);text-align:right}.cd small{display:block;font:700 10px var(--mono);letter-spacing:.16em;color:var(--mu)}
.odds{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin-top:10px}
.odds div{border:1px solid var(--ln);padding:7px;text-align:center;min-width:0}.odds small{display:block;font:700 9.5px var(--mono);letter-spacing:.14em;color:var(--mu)}.odds b{font:800 16px var(--mono)}
.chart{margin-top:10px;width:100%;height:170px;display:block}
.set{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:12px}
.set label{display:block;font:700 9.5px var(--mono);letter-spacing:.14em;color:var(--mu);margin-bottom:4px}
.seg{display:flex;gap:3px}.seg button{flex:1;padding:7px 0;font-size:11px}.seg button.on{color:var(--bg);background:var(--tl);border-color:var(--tl)}
.seg button.off.on{background:var(--dn);border-color:var(--dn)}
.list{margin-top:10px;display:grid;gap:8px}
.row{border:1px solid var(--ln);background:linear-gradient(180deg,#0b1018,#07090d);cursor:pointer}
.row.strong{border-color:rgba(43,255,136,.45)}.row.proven{border-color:var(--au);box-shadow:0 0 18px rgba(255,182,39,.15)}.row.weak,.row.bench{opacity:.7}
.top{display:grid;grid-template-columns:28px minmax(0,1fr) auto;gap:10px;align-items:center;padding:10px 12px}
.rk{font:900 15px var(--mono);color:var(--mu);text-align:center}.rk.g{color:var(--au)}
.nm{min-width:0}.nm b{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;font-size:14.5px;line-height:1.3;overflow:hidden;word-break:break-word}
.nm>span{display:block;font:600 11.5px var(--mono);color:var(--mu2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px}
.pnl{text-align:right}.pnl b{display:block;font:800 17px var(--mono)}.pnl svg{display:block;width:84px;height:22px;margin-top:2px}
.bd{display:inline-block;font:800 9px/1 var(--mono);font-style:normal;letter-spacing:.12em;padding:2px 4px;margin-right:2px;vertical-align:1px;border:1px solid}
.bd.proven{color:var(--bg);background:var(--au);border-color:var(--au)}.bd.strong{color:var(--up);border-color:var(--up)}.bd.weak{color:var(--dn);border-color:var(--dn)}.bd.bench{color:var(--dn);border-color:var(--dn);text-decoration:line-through}
.bd.ok{color:var(--mu2);border-color:var(--ln2)}.bd.new,.bd.off{color:var(--mu);border-color:var(--ln2)}
.cc{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px;margin-top:5px}
.cc i{font:700 10px var(--mono);font-style:normal;border:1px solid var(--ln);padding:2px 1px;text-align:center;white-space:nowrap;overflow:hidden;letter-spacing:-.02em}
.cc i.bench{text-decoration:line-through;opacity:.6}.cc i.proven{border-color:var(--au)}
.more{display:none;border-top:1px solid var(--ln);padding:10px 12px;font-size:13px}.row.open .more{display:block}
.desc{color:var(--mu2);margin-bottom:8px}
.tbl{width:100%;border-collapse:collapse;font:600 12px var(--mono);margin-bottom:8px}.tbl td,.tbl th{padding:4px 3px;border-bottom:1px dashed var(--ln);text-align:right}.tbl th{color:var(--mu);font-size:9.5px;letter-spacing:.12em}.tbl td:first-child,.tbl th:first-child{text-align:left}
.tr{display:flex;justify-content:space-between;gap:8px;font:600 12px var(--mono);padding:4px 0;border-bottom:1px dashed var(--ln)}
.tr span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.tr b{white-space:nowrap}
.sec{font:800 10.5px var(--mono);letter-spacing:.18em;color:var(--mu);margin:8px 0 2px}
.all{all:unset;cursor:pointer;text-align:center;border:1px dashed var(--ln2);padding:11px;font:800 11.5px var(--mono);letter-spacing:.12em;color:var(--au)}
.live{margin-top:12px;border:1px solid var(--ln);background:linear-gradient(180deg,#0b1018,#05070a);padding:12px}
.lvh{display:flex;justify-content:space-between;gap:10px;align-items:flex-start}
.lvp{font:900 30px/1.05 var(--mono);font-variant-numeric:tabular-nums;white-space:nowrap}.lvp small{font:800 13px var(--mono);color:var(--mu2);margin-right:6px;vertical-align:4px}
.lvs{font:700 12px var(--mono);margin-top:4px}
.lvc{text-align:right}.lvc small{display:block;font:700 9.5px var(--mono);letter-spacing:.16em;color:var(--mu)}.lvc b{font:900 26px var(--mono);color:var(--au);font-variant-numeric:tabular-nums}
.prog{display:grid;grid-template-columns:repeat(3,1fr);gap:3px;margin-top:9px}.prog i{display:block;height:6px;background:#151d29;overflow:hidden}.prog i b{display:block;height:100%;width:0;background:linear-gradient(90deg,#ffb627,#ffd36b)}
.lead{margin-top:8px;font:600 11.5px/1.45 var(--mono);color:var(--mu2);border:1px dashed var(--ln2);padding:7px 9px}
.tb{display:flex;gap:3px;margin-top:10px;align-items:center}
.tb button{all:unset;cursor:pointer;border:1px solid var(--ln2);padding:5px 6px;font:800 10.5px var(--mono);color:var(--mu2)}.tb button.on{color:var(--bg);background:var(--tl);border-color:var(--tl)}
.tb .sp{flex:1}.tb #bt.on,.tb #zn.on{background:var(--au);border-color:var(--au);color:var(--bg)}.zt{position:absolute;left:6px;bottom:32px;z-index:5;display:flex;gap:5px}.zt button{all:unset;cursor:pointer;width:34px;height:34px;display:flex;align-items:center;justify-content:center;border:1px solid var(--ln2);background:rgba(5,7,10,.85);color:var(--tx);font:800 18px var(--mono)}
.gl{all:unset;cursor:pointer;position:absolute;right:84px;bottom:32px;z-index:5;display:none;border:1px solid rgba(43,255,136,.5);background:#05070a;color:var(--up);padding:5px 8px;font:800 10.5px var(--mono)}
.tv{position:relative;margin-top:8px;height:380px;border:1px solid var(--ln);background:#05070a;touch-action:none;-webkit-user-select:none;user-select:none}
.tv canvas.ov{position:absolute;left:0;top:0;pointer-events:none;z-index:3}
.tvmsg{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font:600 12px var(--mono);color:var(--mu);z-index:4;pointer-events:none}
.tv2{position:relative;margin-top:6px;height:130px;border:1px solid var(--ln);background:#05070a;touch-action:pan-y}
.lg{display:flex;flex-wrap:wrap;gap:4px 12px;margin-top:6px;font:600 11px var(--mono);color:var(--mu2)}.lg i{font-style:normal}
.sec2{display:flex;justify-content:space-between;font:800 10.5px var(--mono);letter-spacing:.14em;color:var(--mu);margin-top:12px}
.foot{margin-top:16px;font-size:12px;color:var(--mu);text-align:center}
</style></head><body><div class="wrap">
<div class="bar"><div><span class="logo">OSHI</span> <span class="tag">ARENA 2</span><span class="ver" id="ver">15-MIN · 500 × 4 COINS · PAPER</span></div>
<div class="st"><span class="led" id="led"><i></i>CONNECTING</span><div class="clk" id="clk">--:--</div></div></div>
<div class="warn" id="warn"></div>
<div class="tabs" id="tabs"><button data-t="all">🏆 ALL</button><button data-t="BTC">BTC</button><button data-t="ETH">ETH</button><button data-t="SOL">SOL</button><button data-t="XRP">XRP</button><button data-t="new">🧬 NEW</button><button data-t="out">🪦 OUT</button></div>
<div class="live" id="live" hidden>
<div class="lvh"><div style="min-width:0"><div class="lvp"><small id="lvK">BTC</small><span id="lvP">—</span></div><div class="lvs" id="lvS">Loading the round…</div></div>
<div class="lvc"><small>LEFT IN ROUND</small><b id="lvC">—</b></div></div>
<div class="prog" id="prog"><i><b></b></i><i><b></b></i><i><b></b></i></div>
<div class="odds"><div><small>UP (YES)</small><b class="up" id="qU">—</b></div><div><small>DOWN (NO)</small><b class="dn" id="qD">—</b></div><div><small>HORA SAYS UP</small><b id="qH">—</b></div></div>
<div class="lead" id="lead">—</div>
<div class="tb" id="tb"><button data-g="5">5s</button><button data-g="15">15s</button><button data-g="60">1m</button><button data-g="300">5m</button><button data-g="900">15m</button><button data-g="3600">1h</button><span class="sp"></span><button id="bt">BETS</button><button id="zn">ZONES</button></div>
<div class="tv" id="tv"><div class="zt"><button id="zin" aria-label="Zoom in">+</button><button id="zout" aria-label="Zoom out">−</button><button id="zrs" aria-label="Reset chart">⟲</button></div><button id="golive" class="gl">LIVE ▸</button><div class="tvmsg" id="tvmsg">Loading chart…</div></div>
<div class="lg"><i class="au">━ TARGET (start price)</i><i class="dn">┅ RESISTANCE</i><i class="up">┅ SUPPORT</i><i>⋯ likely range at close</i><i class="mu">pinch to zoom · drag to scroll · drag the prices on the right to stretch · hold for crosshair · ⟲ resets</i><i>▲ UP buys · ▼ DOWN buys · ● sells (last 30 min)</i><i class="mu" id="tfh"></i></div>
<div class="sec2"><span>KALSHI ODDS · THIS ROUND</span><span id="odH"></span></div>
<div class="tv2" id="tv2"></div>
</div>
<div id="main"></div>
<div class="foot">Paper only. Nothing here can place an order. Real Kalshi prices in and out, fees included. Tap a strategy for its trades.</div>
</div>
<script>
const $=(id)=>document.getElementById(id);
const CO=["BTC","ETH","SOL","XRP"];
let J=null,TAB="all",FAMF="all",OPEN={},ALL=false,OFF=0;
try{TAB=localStorage.getItem("oaTab")||"all";FAMF=localStorage.getItem("oaFam")||"all"}catch(e){}
const money=(x)=>(x<0?"-$":"$")+Math.abs(x).toFixed(2);
const sm=(x)=>(x<0?"-$":"$")+(Math.abs(x)>=10?Math.abs(x).toFixed(0):Math.abs(x).toFixed(1));
const cls=(x)=>x>0?"up":x<0?"dn":"mu";
const esc=(s)=>String(s==null?"":s).replace(/[&<>"]/g,(c)=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const BD={proven:"🏁 PROVEN",strong:"STRONG",weak:"WEAK",bench:"BENCHED",ok:"OK",new:"NEW",off:"—"};
const HOW={tp:"sold +",cut:"cut",time:"timer",stop:"stop",won:"won",lost:"lost"};
const FAMS=[["all","ALL"],["dip","🎯 DIPS"],["sc","⚡ SCALP"],["mo","🚀 MOMO"],["safe","⭐ SAFE"],["val","🔥 BEST"],["wh","🐋 WHALES"]];
const pxf=(c,p)=>p==null?"—":"$"+(p>=1000?p.toLocaleString(undefined,{maximumFractionDigits:2}):p>=10?p.toFixed(2):p.toFixed(4));
const hm=(t)=>new Date(t*1000).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"});
const side=(s)=>s==="YES"?"UP":"DOWN";
function spark(eq){if(!eq||eq.length<2)return '<svg viewBox="0 0 84 22"><line x1="0" y1="11" x2="84" y2="11" stroke="#26334a"/></svg>';
 const v=[0].concat(eq),mn=Math.min(0,...v),mx=Math.max(0,...v),r=mx-mn||1,pts=v.map((y,i)=>(i/(v.length-1)*84).toFixed(1)+","+(20-(y-mn)/r*18).toFixed(1)).join(" ");
 const z=(20-(0-mn)/r*18).toFixed(1),c=v[v.length-1]>=0?"#2bff88":"#ff3b5c";
 return '<svg viewBox="0 0 84 22"><line x1="0" y1="'+z+'" x2="84" y2="'+z+'" stroke="#26334a" stroke-dasharray="2 2"/><polyline fill="none" stroke="'+c+'" stroke-width="1.6" points="'+pts+'"/></svg>'}
function coinCard(k){const cs=J.coins[k].cs;
 let h='<div class="card"><div class="sec" style="margin-top:0">'+k+' SETTINGS</div><div class="set" style="margin-top:6px"><div><label>TRADING</label><div class="seg" data-k="'+k+'" data-f="on"><button data-v="1" class="'+(cs.on?"on":"")+'">ON</button><button data-v="0" class="off '+(cs.on?"":"on")+'">OFF</button></div></div>';
 h+='<div><label>PAPER BET</label><div class="seg" data-k="'+k+'" data-f="stake">'+[2,5,10,20].map((v)=>'<button data-v="'+v+'" class="'+(cs.stake===v?"on":"")+'">$'+v+'</button>').join("")+'</div></div>';
 h+='<div><label>BENCH LOSERS AFTER</label><div class="seg" data-k="'+k+'" data-f="bench">'+[10,20,30,50].map((v)=>'<button data-v="'+v+'" class="'+(cs.bench===v?"on":"")+'">'+v+'</button>').join("")+'</div></div></div>';
 return h+'</div>'}
function famChips(){return '<div class="chips" id="chips">'+FAMS.map((f)=>'<button data-f="'+f[0]+'" class="'+(FAMF===f[0]?"on":"")+'">'+f[1]+'</button>').join("")+'</div>'}
const famOk=(r)=>FAMF==="all"||r.f===FAMF;
// one strategy, seen from one coin (k) or across all coins (k = null)
function card(r,i,k){const x=k?r.c[k]:r,b=k?x.badge:best(r),wr=x.n?Math.round(x.w/x.n*100):0,key=r.id+(k||"");
 let h='<div class="row '+b+(OPEN[key]?" open":"")+'" data-id="'+key+'"><div class="top"><div class="rk'+(i<3&&x.n>=10?" g":"")+'">'+(i+1)+'</div>';
 h+='<div class="nm"><b>'+esc(r.name)+'</b><span><i class="bd '+b+'">'+BD[b]+'</i> '+(x.n?x.w+"–"+(x.n-x.w)+" · "+wr+"%":"no trades yet")+(k&&x.trial!=null&&x.trial!=="P"?(x.trial==="F"?" · trial failed":" · 🏁 trial "+x.trial+"/150"):"")+(k&&x.bench?" · "+x.bench:"")+'</span>';
 if(!k)h+='<span class="cc">'+CO.map((c)=>{const y=r.c[c];return '<i class="'+y.badge+' '+(y.off?"mu":cls(y.tot))+'">'+c+" "+(y.off?"—":sm(y.tot))+'</i>'}).join("")+'</span>';
 h+='</div><div class="pnl"><b class="'+cls(x.tot)+'">'+money(x.tot)+'</b>'+(k?spark(x.eq):"")+'</div></div><div class="more"><div class="desc">'+esc(r.desc)+'</div>';
 h+='<table class="tbl"><tr><th>COIN</th><th>TRADES</th><th>WON</th><th>PROFIT</th><th>RETURN</th><th>STATUS</th></tr>'+CO.map((c)=>{const y=r.c[c];return '<tr><td>'+c+'</td><td>'+y.n+'</td><td>'+(y.n?Math.round(y.w/y.n*100)+"%":"—")+'</td><td class="'+cls(y.tot)+'">'+money(y.tot)+'</td><td>'+y.roi+'%</td><td>'+BD[y.badge]+(y.trial!=null&&y.trial!=="P"&&y.trial!=="F"?" "+y.trial+"/150":"")+'</td></tr>'}).join("")+'</table>';
 const op=r.open.filter((o)=>!k||o.coin===k),ls=r.last.filter((o)=>!k||o.coin===k);
 if(op.length){h+='<div class="sec">OPEN NOW</div>';for(const o of op)h+='<div class="tr"><span>'+o.coin+" "+side(o.side)+" @"+o.ask+"¢ · Hora "+o.fair+'¢</span><b>ends '+hm(o.close)+'</b></div>'}
 if(ls.length){h+='<div class="sec">LAST TRADES</div>';for(const o of ls)h+='<div class="tr"><span>'+hm(o.t)+" "+o.coin+" "+side(o.side)+" @"+o.ask+"¢ · "+(HOW[o.how]||o.how)+'</span><b class="'+cls(o.pnl)+'">'+money(o.pnl)+'</b></div>'}
 if(!op.length&&!ls.length)h+='<div class="mu">Waiting for its first setup.</div>';
 return h+'</div></div>'}
function best(r){const b=CO.map((c)=>r.c[c].badge);for(const x of ["proven","strong"])if(b.includes(x))return x;if(r.n<10)return "new";if(b.every((x)=>x==="bench"||x==="off"))return "bench";return r.tot<0?"weak":"ok"}
function grave(g){const wr=g.n?Math.round(g.w/g.n*100):0;
 return '<div class="row weak"><div class="top"><div class="rk">🪦</div><div class="nm"><b>'+esc(g.name)+'</b><span>'+esc(g.why)+" · "+(g.n?g.w+"–"+(g.n-g.w)+" · "+wr+"%":"no trades")+'</span><span class="cc">'+(g.by||[]).map((y)=>'<i class="'+cls(y[2])+'">'+y[0]+" "+sm(y[2])+'</i>').join("")+'</span></div><div class="pnl"><b class="'+cls(g.tot)+'">'+money(g.tot)+'</b></div></div></div>'}
function list(L,k){const cut=!ALL&&L.length>25;return '<div class="list" id="list">'+(cut?L.slice(0,25):L).map((r,i)=>card(r,i,k)).join("")+(cut?'<button class="all" id="showall">Show all '+L.length+'</button>':"")+'</div>'}
function draw(){if(!J)return;const R=J.rows,E=J.evo||{grave:[]};let h="";
 for(const b of document.querySelectorAll("#tabs button"))b.classList.toggle("on",b.dataset.t===TAB);
 $("live").hidden=!CO.includes(TAB);if(CO.includes(TAB)){lead(TAB);chGo()}
 if(TAB==="all"){
  const pairs=[];for(const r of R)for(const c of CO){const y=r.c[c];if(!y.off&&y.n>=10)pairs.push([r,c,y])}pairs.sort((a,b)=>b[2].tot-a[2].tot);
  const tp=pairs[0],pv=pairs.filter((p)=>p[2].badge==="proven"),tri=pairs.filter((p)=>p[2].trial!=null&&p[2].trial!=="P"&&p[2].trial!=="F");
  const n=R.reduce((a,r)=>a+r.n,0),op=R.reduce((a,r)=>a+r.open.length,0);
  h+='<div class="kpis"><div class="kp"><small>Best strategy + coin</small><b class="'+(tp?cls(tp[2].tot):"")+'">'+(tp?esc(tp[0].name):"—")+'</b><span>'+(tp?tp[1]+" · "+money(tp[2].tot)+" · "+tp[2].w+"/"+tp[2].n+" won":"needs 10+ trades on a coin")+'</span></div>';
  h+='<div class="kp"><small>Proven</small><b class="'+(pv.length?"au":"")+'">'+pv.length+'</b><span>'+(pv.length?esc(pv[0][0].name)+" on "+pv[0][1]:tri.length?tri.length+" on trial now":"needs 150 fresh winning trades")+'</span></div>';
  h+='<div class="kp"><small>Trades graded</small><b>'+n+'</b><span>'+op+" open · since "+new Date(J.since*1000).toLocaleDateString([],{month:"short",day:"numeric"})+'</span></div>';
  h+='<div class="kp"><small>Strategies tried</small><b>'+(E.tried||R.length)+'</b><span>'+R.length+" live · "+(E.out||0)+" out · "+(E.born||0)+' new</span></div></div>';
  h+=famChips()+'<div class="hint">Every strategy has its own record on each coin. It gets BENCHED on a coin where it loses and keeps trading where it wins. The top 3 on each coin go on trial: 🏁 PROVEN only if they keep winning over their next 30 trades there.</div>';
  const L=R.filter(famOk).sort((a,b)=>(b.n>=10)-(a.n>=10)||b.tot-a.tot);h+=list(L,null);
 }else if(CO.includes(TAB)){const k=TAB;
  const rows=R.filter((r)=>!r.c[k].off&&famOk(r)),tot=R.reduce((a,r)=>a+r.c[k].tot,0),n=R.reduce((a,r)=>a+r.c[k].n,0),pv=R.filter((r)=>r.c[k].badge==="proven").length,bn=R.filter((r)=>r.c[k].bench).length;
  h+=coinCard(k);
  h+='<div class="kpis"><div class="kp"><small>'+k+' trades</small><b>'+n+'</b><span>'+R.reduce((a,r)=>a+r.open.filter((o)=>o.coin===k).length,0)+' open now</span></div><div class="kp"><small>All strategies on '+k+'</small><b class="'+cls(tot)+'">'+money(tot)+'</b><span>paper, fees in</span></div>';
  h+='<div class="kp"><small>Proven on '+k+'</small><b class="'+(pv?"au":"")+'">'+pv+'</b><span>'+R.filter((r)=>r.c[k].trial!=null&&r.c[k].trial!=="P"&&r.c[k].trial!=="F").length+' on trial</span></div><div class="kp"><small>Benched on '+k+'</small><b>'+bn+'</b><span>lost money here</span></div></div>';
  h+=famChips();
  const L=rows.sort((a,b)=>(b.c[k].bench?0:1)-(a.c[k].bench?0:1)||(b.c[k].n>=10)-(a.c[k].n>=10)||b.c[k].tot-a.c[k].tot);h+=list(L,k);
 }else if(TAB==="new"){const L=R.filter((r)=>r.gen>1).sort((a,b)=>b.tot-a.tot);
  h+='<div class="hint">🧬 Children of the best strategy-coin pairs, each with one setting changed. They start fresh on every coin.</div>'+(L.length?list(L,null):'<div class="hint">No children yet. The first ones are born when a strategy is retired.</div>');
 }else{h+='<div class="hint">🪦 Retired: benched on every coin it traded, or too picky to trade.</div><div class="list">'+(E.grave.length?E.grave.map(grave).join(""):'<div class="hint">Nothing retired yet.</div>')+'</div>'}
 $("main").innerHTML=h;tick()}
function tick(){const now=Date.now()/1000+OFF;$("clk").textContent=new Date().toLocaleTimeString([],{hour:"2-digit",minute:"2-digit",second:"2-digit"});
 clock(now)}
async function load(){try{const r=await fetch("/api/state",{cache:"no-store"}),j=await r.json();
 if(j.error){$("warn").style.display="block";$("warn").textContent=j.error;return}
 J=j;OFF=j.now-Date.now()/1000;$("ver").textContent="15-MIN · "+j.rows.length+" × 4 COINS · v"+j.build;
 const age=j.now-(j.beat||0),led=$("led");led.className="led "+(age<90?"on":age<300?"half":"off");led.lastChild.textContent=age<90?"LIVE":age<300?"SLOW":"STOPPED";
 const f=j.last&&j.last.fail,w=$("warn");
 if(age>300){w.style.display="block";w.textContent="No look in "+Math.round(age/60)+" min. Check the Cron Trigger (* * * * *) on this worker."}
 else if(j.last&&j.last.err){w.style.display="block";w.textContent="Last look hit an error: "+j.last.err}
 else if(f&&j.last.ready<4){w.style.display="block";w.textContent=f.who+" is not answering ("+(f.code||f.msg)+"). Trades pause until it is back."}
 else w.style.display="none";
 if(!document.querySelector(".row.open"))draw();else tick()}catch(e){$("led").className="led off";$("led").lastChild.textContent="OFFLINE"}}
async function setCoin(k,f,v){const b={coin:k};b[f]=+v;if(J&&J.pin){const p=prompt("PIN to change "+k+" settings");if(!p)return;b.pin=p}
 try{const r=await fetch("/api/set",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(b)}),j=await r.json();
  if(j.ok){J.coins[k].cs=j.cs;draw()}else alert(j.error||"Could not save")}catch(e){alert("Could not save")}}
$("tabs").onclick=(e)=>{const b=e.target.closest("button");if(!b)return;TAB=b.dataset.t;ALL=false;try{localStorage.setItem("oaTab",TAB)}catch(x){}draw();scrollTo(0,0)};
$("main").onclick=(e)=>{const t=e.target;
 if(t.id==="showall"){ALL=true;draw();return}
 const ch=t.closest("#chips button");if(ch){FAMF=ch.dataset.f;try{localStorage.setItem("oaFam",FAMF)}catch(x){}draw();return}
 const sg=t.closest(".seg button");if(sg){const p=sg.parentNode;setCoin(p.dataset.k,p.dataset.f,sg.dataset.v);return}
 const r=t.closest(".row");if(!r||!r.dataset.id)return;OPEN[r.dataset.id]=!OPEN[r.dataset.id];r.classList.toggle("open")};
// ===== live chart: candles built from Coinbase's live trade feed (no waiting on the bot), Kalshi prices every 2 s =====
const TFS=[5,15,60,300,900,3600];let TF=60,ZON=1,BET=1;
try{TF=+localStorage.getItem("oaTf")||60;ZON=localStorage.getItem("oaZn")==="0"?0:1;BET=localStorage.getItem("oaBt")==="0"?0:1}catch(e){}
if(!TFS.includes(TF))TF=60;
const B={},LP={},Q={},OD={},HL={};for(const c of CO){B[c]={};for(const g of TFS)B[c][g]=[]}
const CH={zm:{},snap:1,c:null,cur:null,tf:null,lt:0,full:1,dirty:0,ovd:1,ind:0,last:0,touch:0,mk:"",pl:{},I:null,o:null,os:null};
const CB="https://api.exchange.coinbase.com/products/",PF={BTC:2,ETH:2,SOL:3,XRP:4},FLOOR={BTC:1.5e-5,ETH:2.5e-5,SOL:4e-5,XRP:4e-5};
const fx=(c,p)=>p==null?"—":"$"+p.toLocaleString("en-US",{minimumFractionDigits:PF[c],maximumFractionDigits:PF[c]});
const cdf=(z)=>{const t=1/(1+.3275911*Math.abs(z)/Math.SQRT2),y=1-(((((1.061405429*t-1.453152027)*t)+1.421413741)*t-.284496736)*t+.254829592)*t*Math.exp(-z*z/2);return .5*(1+(z<0?-y:y))};
const setT=(id,t)=>{const e=$(id);if(e&&e.textContent!==t)e.textContent=t};
function put(c,g,t,p,s){const a=B[c][g],b=Math.floor(t/g)*g,l=a[a.length-1];
 if(l&&l.t===b){if(p>l.h)l.h=p;if(p<l.l)l.l=p;l.c=p;l.v+=s}else if(!l||b>l.t){a.push({t:b,o:l?l.c:p,h:p,l:p,c:p,v:s});if(a.length>900)a.splice(0,200)}}
function onTick(c,p,t,s){if(!(p>0))return;LP[c]=p;for(const g of TFS)put(c,g,t,p,s||0);if(c===CH.cur)CH.dirty=1}
function merge(c,g,H){const a=B[c][g],m=new Map(),cur=a.length?a[a.length-1]:null;for(const x of H)m.set(x.t,x);
 for(const x of a){const h=m.get(x.t);if(!h)m.set(x.t,x);else if(x===cur){h.h=Math.max(h.h,x.h);h.l=Math.min(h.l,x.l);h.c=x.c}}
 const N=[...m.values()].sort((x,y)=>x.t-y.t).slice(-700),ch=N.length!==a.length||(N.length&&a.length&&N[0].t!==a[0].t);B[c][g]=N;if(!LP[c]&&N.length)LP[c]=N[N.length-1].c;if(c===CH.cur&&(g===CH.tf||g===60)){if(ch&&g===CH.tf)CH.full=1;else CH.dirty=1;CH.ind=0}}
async function hist(c,g){const k=c+g,n=Date.now();if(HL[k]&&n-HL[k]<(g<60?60000:g===60?45000:120000))return;HL[k]=n;
 try{if(g<60){const T0=await(await fetch(CB+c+"-USD/trades?limit=100")).json();if(!Array.isArray(T0)||!T0.length)return;
   const top=T0[0].trade_id,P=await Promise.all([1,2,3,4,5,6,7,8,9].map((k)=>fetch(CB+c+"-USD/trades?limit=100&after="+(top-k*100+1)).then((r)=>r.ok?r.json():[]).catch(()=>[])));
   const T=T0.concat(...P.filter(Array.isArray)).sort((x,y)=>y.trade_id-x.trade_id).filter((x,i,A)=>!i||A[i-1].trade_id!==x.trade_id);
   for(const gg of [5,15]){const m=new Map();for(let i=T.length-1;i>=0;i--){const x=T[i],t=Date.parse(x.time)/1000,p=+x.price,s=+x.size,b=Math.floor(t/gg)*gg,y=m.get(b);
     if(!y)m.set(b,{t:b,o:p,h:p,l:p,c:p,v:s});else{if(p>y.h)y.h=p;if(p<y.l)y.l=p;y.c=p;y.v+=s}}merge(c,gg,[...m.values()]);HL[c+gg]=n}}
  else{const T=await(await fetch(CB+c+"-USD/candles?granularity="+g)).json();if(!Array.isArray(T))return;merge(c,g,T.map((x)=>({t:x[0],l:x[1],h:x[2],o:x[3],c:x[4],v:x[5]})))}}catch(e){HL[k]=0}}
// Coinbase live trades straight into the page: every trade moves the candle the moment it happens
let ws=null,wsT=null,wsN=0,WSOK=0;
function wsGo(){if(wsT){clearTimeout(wsT);wsT=null}try{if(ws){ws.onclose=null;ws.close()}}catch(e){}
 try{ws=new WebSocket("wss://advanced-trade-ws.coinbase.com");
  ws.onopen=()=>{wsN=0;const P=CO.map((c)=>c+"-USD");ws.send(JSON.stringify({type:"subscribe",product_ids:P,channel:"ticker"}));ws.send(JSON.stringify({type:"subscribe",product_ids:P,channel:"market_trades"}))};
  ws.onmessage=(e)=>{let m;try{m=JSON.parse(e.data)}catch(x){return}if(!m.events)return;
   if(m.channel==="market_trades"){WSOK=Date.now();for(const ev of m.events){if(ev.type==="snapshot")continue;const T=ev.trades||[];for(let i=T.length-1;i>=0;i--){const x=T[i];onTick(String(x.product_id).split("-")[0],+x.price,Date.parse(x.time)/1000,+x.size)}}}
   else if(m.channel==="ticker"){WSOK=Date.now();for(const ev of m.events)for(const x of (ev.tickers||[]))onTick(String(x.product_id).split("-")[0],+x.price,Date.now()/1000,0)}};
  ws.onclose=()=>{WSOK=0;wsT=setTimeout(wsGo,Math.min(1500*Math.pow(1.6,wsN++),20000))};ws.onerror=()=>{}}catch(e){wsT=setTimeout(wsGo,5000)}}
// if the live feed is blocked on this network, ask Coinbase for the price every 2 s instead
setInterval(async()=>{if(document.hidden||Date.now()-WSOK<6000||!CO.includes(TAB))return;const c=TAB;
 try{const j=await(await fetch(CB+c+"-USD/ticker",{cache:"no-store"})).json();if(j.price)onTick(c,+j.price,Date.now()/1000,0)}catch(e){}},2000);
// Kalshi: this round's target, end time and UP/DOWN prices
let qBusy=0;async function qpoll(){if(qBusy||document.hidden||!CO.includes(TAB))return;qBusy=1;const c=TAB;
 try{const j=await(await fetch("/api/q?coin="+c,{cache:"no-store"})).json();if(j&&j.coin===c){Q[c]=j;if(j.tk)odds(c,j);CH.ovd=1;head(1)}}catch(e){}finally{qBusy=0}}
setInterval(qpoll,2000);
function rdOf(c){const q=Q[c],r=J&&J.coins[c].rd,now=Date.now()/1000+OFF;if(q&&q.tk&&q.close>now-2)return{tk:q.tk,lo:q.lo!=null?q.lo:(r&&r.tk===q.tk?r.lo:null),close:q.close,open:q.close-900,ya:q.ya,na:q.na,yb:q.yb};
 if(r&&r.close>now)return{tk:r.tk,lo:r.lo,close:r.close,open:r.open,ya:r.ya,na:r.na,yb:r.yb};return null}
// ----- chart set-up (once) -----
function tfmt(t,full){const d=new Date(t*1000),z=(x)=>String(x).padStart(2,"0");if(full)return d.toLocaleTimeString([],{hour:"numeric",minute:"2-digit",second:"2-digit"});
 if(TF>=3600&&d.getHours()===0&&d.getMinutes()===0)return d.toLocaleDateString([],{month:"short",day:"numeric"});
 const h=d.getHours()%12||12;return h+":"+z(d.getMinutes())+(TF<60?":"+z(d.getSeconds()):"")}
function chReady(){if(CH.c||!$("tv"))return;const L=window.LightweightCharts;if(!L){setT("tvmsg","The chart library didn't load. Check your connection and reload.");return}
 const base={autoSize:true,layout:{background:{type:"solid",color:"#05070a"},textColor:"#9aa7b8",fontFamily:"ui-monospace,Menlo,Consolas,monospace",fontSize:11},
  grid:{vertLines:{color:"#0c121b"},horzLines:{color:"#0c121b"}},crosshair:{mode:0,vertLine:{color:"rgba(255,255,255,.35)",labelBackgroundColor:"#26334a"},horzLine:{color:"rgba(255,255,255,.35)",labelBackgroundColor:"#26334a"}},
  localization:{timeFormatter:(t)=>tfmt(t,1)},handleScroll:{mouseWheel:true,pressedMouseMove:true,horzTouchDrag:true,vertTouchDrag:true},handleScale:{mouseWheel:true,pinch:true,axisPressedMouseMove:{time:true,price:true},axisDoubleClickReset:{time:true,price:true}},kineticScroll:{touch:true,mouse:false}};
 const c=CH.c=L.createChart($("tv"),Object.assign({},base,{rightPriceScale:{borderColor:"#18212d",scaleMargins:{top:.08,bottom:.2},minimumWidth:76},
  timeScale:{borderColor:"#18212d",timeVisible:true,secondsVisible:false,rightOffset:16,barSpacing:8,minBarSpacing:2,tickMarkFormatter:(t)=>tfmt(t)}}));
 CH.k=c.addCandlestickSeries({upColor:"#2bff88",downColor:"#ff3b5c",borderVisible:false,wickUpColor:"#2bff88",wickDownColor:"#ff3b5c",priceLineColor:"#e9f0f7",priceLineStyle:2,
  autoscaleInfoProvider:(o)=>{const r=o();if(!r)return r;const p=r.priceRange;if(CH.as&&CH.as.length){p.minValue=Math.min(p.minValue,...CH.as);p.maxValue=Math.max(p.maxValue,...CH.as)}
   const h=CH.hold,span=p.maxValue-p.minValue;
   if(h&&h.k===CH.key&&p.minValue>=h.lo&&p.maxValue<=h.hi&&span>(h.hi-h.lo)*.55){p.minValue=h.lo;p.maxValue=h.hi}
   else{const pad=span*.08;p.minValue-=pad;p.maxValue+=pad;CH.hold={k:CH.key,lo:p.minValue,hi:p.maxValue}}return r}});
 CH.v=c.addHistogramSeries({priceScaleId:"vol",priceFormat:{type:"volume"},lastValueVisible:false,priceLineVisible:false});c.priceScale("vol").applyOptions({scaleMargins:{top:.85,bottom:0}});
 const pl=(id,color,style,w,title)=>{CH.pl[id]={l:CH.k.createPriceLine({price:0,color,lineStyle:style,lineWidth:w,title,axisLabelVisible:false,lineVisible:false}),v:null}};
 pl("t","#ffb627",0,2,"TARGET");pl("r","#ff3b5c",2,1,"RESISTANCE");pl("s","#2bff88",2,1,"SUPPORT");
 const ov=CH.o=document.createElement("canvas");ov.className="ov";$("tv").appendChild(ov);
 c.timeScale().subscribeVisibleLogicalRangeChange(()=>{CH.ovd=1});
 for(const ev of ["pointerdown","pointermove","wheel","touchstart","touchmove"])$("tv").addEventListener(ev,(e)=>{if(ev!=="pointermove"||e.buttons||e.pointerType==="touch")CH.touch=Date.now()},{passive:true});
 const c2=CH.c2=L.createChart($("tv2"),Object.assign({},base,{rightPriceScale:{borderColor:"#18212d",scaleMargins:{top:.1,bottom:.1},minimumWidth:76},
  timeScale:{borderColor:"#18212d",timeVisible:true,secondsVisible:false,rightOffset:3,tickMarkFormatter:(t)=>new Date(t*1000).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"})},handleScroll:false,handleScale:false}));
 const pc={type:"custom",formatter:(x)=>Math.round(x)+"¢"};
 CH.oU=c2.addLineSeries({color:"#2bff88",lineWidth:2,priceFormat:pc,title:"UP",autoscaleInfoProvider:()=>({priceRange:{minValue:0,maxValue:100}})});
 CH.oD=c2.addLineSeries({color:"#ff3b5c",lineWidth:2,priceFormat:pc,title:"DOWN"});CH.oU.createPriceLine({price:50,color:"#26334a",lineStyle:2,lineWidth:1,axisLabelVisible:false});
 $("tvmsg").remove();CH.full=1;chGo();requestAnimationFrame(frame)}
function chGo(){if(!CH.c||!CO.includes(TAB))return;hist(TAB,60);if(TF!==60)hist(TAB,TF);qpoll();
 for(const b of document.querySelectorAll("#tb button[data-g]"))b.classList.toggle("on",+b.dataset.g===TF);setT("tfh",TF<60?"· 5s/15s candles build from the live feed while this page is open":"");$("zn").classList.toggle("on",!!ZON);$("bt").classList.toggle("on",!!BET);}
// ----- the Kalshi odds chart -----
async function odds(c,q){let o=OD[c];if(!o||o.tk!==q.tk){o=OD[c]={tk:q.tk,a:[]};
  try{const A=await(await fetch("/api/odds?coin="+c+"&t="+encodeURIComponent(q.tk),{cache:"no-store"})).json();if(Array.isArray(A)&&OD[c]===o)o.a=A.map((x)=>[x[0],x[1],100-x[2]]).concat(o.a).sort((x,y)=>x[0]-y[0])}catch(e){}}
 const t=Math.floor(q.now||Date.now()/1000);if(q.ya!=null&&q.yb!=null&&(!o.a.length||t>o.a[o.a.length-1][0]))o.a.push([t,q.ya,q.na!=null?q.na:100-q.yb]);if(o.a.length>800)o.a.splice(0,200);
 if(c===CH.cur&&CH.c2){const seen=new Set(),U=[],D=[];for(const x of o.a){if(seen.has(x[0]))continue;seen.add(x[0]);U.push({time:x[0],value:x[1]});D.push({time:x[0],value:x[2]})}
  CH.oU.setData(U);CH.oD.setData(D);CH.c2.timeScale().fitContent()}}
// ----- the header: live price, distance to the target, countdown, Hora's live odds -----
function head(force){const c=CH.cur||(CO.includes(TAB)?TAB:null);if(!c)return;const p=LP[c],r=rdOf(c);setT("lvK",c);setT("lvP",fx(c,p));
 if(r&&r.lo&&p){const d=p-r.lo,e=$("lvS");setT("lvS",(d>=0?"+":"-")+fx(c,Math.abs(d))+(d>=0?" over":" under")+" target "+fx(c,r.lo)+" ("+(d>=0?"+":"")+(d/r.lo*100).toFixed(3)+"%)");e.className="lvs "+(d>=0?"up":"dn")}
 else setT("lvS",r?"Target not posted yet":"Waiting for the next 15-min round");
 setT("qU",r&&r.ya!=null?r.ya+"¢":"—");setT("qD",r&&r.na!=null?r.na+"¢":"—");setT("odH",r&&r.ya!=null?"UP "+r.ya+"¢ · DOWN "+r.na+"¢":"");
 const now=Date.now()/1000+OFF;let pu=null;if(r&&r.lo&&p&&CH.I){const left=Math.max(1,r.close-now);pu=cdf(Math.log(p/r.lo)/(CH.I.sg*Math.sqrt(left)))}
 else if(J&&J.coins[c].rd)pu=J.coins[c].rd.pu/100;
 const h=$("qH");setT("qH",pu==null?"—":Math.round(pu*100)+"%");h.className=pu==null?"":pu>=.5?"up":"dn"}
function clock(now){const c=CH.cur||TAB;if(!CO.includes(c))return;const r=rdOf(c);if(!r){setT("lvC","—");return}
 const s=Math.max(0,Math.round(r.close-now));setT("lvC",Math.floor(s/60)+":"+String(s%60).padStart(2,"0"));
 const el=(900-s);const P=$("prog").children;for(let i=0;i<3;i++){const w=Math.max(0,Math.min(1,(el-i*300)/300))*100;P[i].firstChild.style.width=w.toFixed(1)+"%"}
 if(s===0&&!CH.ended){CH.ended=1;setTimeout(()=>{CH.ended=0;qpoll();load()},2500)}}
// ----- the leader strip -----
function lead(k){if(!J)return;let best=null;for(const r of J.rows){const y=r.c[k];if(!y.off&&y.n>=10&&(!best||y.tot>best.c[k].tot))best=r}
 const op=[];for(const r of J.rows)for(const o of r.open)if(o.coin===k)op.push(o);const up=op.filter((o)=>o.side==="YES").length;
 let t=op.length?op.length+" bets open on "+k+": "+up+" UP · "+(op.length-up)+" DOWN":"No bets open on "+k+" right now";
 if(best){const y=best.c[k],mine=best.open.filter((o)=>o.coin===k);t="🏆 "+best.name+" "+money(y.tot)+" ("+y.w+"/"+y.n+")"+(mine.length?" · holding "+side(mine[0].side)+" @"+mine[0].ask+"¢":" · waiting")+" | "+t}
 setT("lead",t)}
// ----- support / resistance / zones / trend lines / likely range (once a second) -----
function calc(){const c=CH.cur,m=B[c][60],a=CH.tf<=60&&m.length>20?m:B[c][CH.tf],p=LP[c],r=rdOf(c);if(!a.length||!p){CH.I=null;return}
 let sg=FLOOR[c];if(m.length>15){const R=[];for(let i=Math.max(1,m.length-60);i<m.length;i++)R.push(Math.log(m[i].c/m[i-1].c));const mu=R.reduce((x,y)=>x+y,0)/R.length,sd=Math.sqrt(R.reduce((x,y)=>x+(y-mu)**2,0)/R.length);
  const ab=R.map((x)=>Math.abs(x-mu)).sort((x,y)=>x-y),mad=1.4826*ab[ab.length>>1];sg=Math.max(sg,Math.max(mad,.85*sd)/Math.sqrt(60))}
 const L=a.slice(-80),n=L.length,W=3,atr=L.slice(-14).reduce((x,b)=>x+(b.h-b.l),0)/Math.min(14,n),band=Math.max(atr*.35,p*.00015);
 const PH=[],PL=[];for(let i=W;i<n-1;i++){let hi=1,lo=1;for(let j=i-W;j<=Math.min(n-1,i+W);j++){if(j===i)continue;if(L[j].h>L[i].h)hi=0;if(L[j].l<L[i].l)lo=0}if(hi)PH.push(L[i]);if(lo)PL.push(L[i])}
 const ab=PH.filter((b)=>b.h>p).sort((x,y)=>x.h-y.h),be=PL.filter((b)=>b.l<p).sort((x,y)=>y.l-x.l);
 let R=ab.length?ab[0].h:Math.max(...L.map((b)=>b.h)),S=be.length?be[0].l:Math.min(...L.map((b)=>b.l));const O=CH.I&&CH.I.key===CH.key?CH.I:null;
 // a level only moves once price has been through it for 5 seconds (no flicker when price wobbles on it)
 const bR=O&&O.R&&O.R.v<=p-band?(O.bR||0)+1:0,bS=O&&O.S&&O.S.v>=p+band?(O.bS||0)+1:0;
 if(O&&O.R&&bR<5&&(!(R>p)||Math.abs(O.R.v-R)<band*2||O.R.v<R||O.R.v<=p-band))R=O.R.v;if(O&&O.S&&bS<5&&(!(S<p)||Math.abs(O.S.v-S)<band*2||O.S.v>S||O.S.v>=p+band))S=O.S.v;
 const zone=(v,key)=>{let k=0,t0=null;for(const b of L)if(Math.abs(b[key]-v)<=band){k++;if(t0==null)t0=b.t}return{v,k,t0:t0==null?L[0].t:t0}};
 const I={key:CH.key,sg,band,bR:R===(O&&O.R&&O.R.v)?bR:0,bS:S===(O&&O.S&&O.S.v)?bS:0,R:zone(R,"h"),S:zone(S,"l"),tH:PH.slice(-2),tL:PL.slice(-2),cone:null};
 if(r){const now=Date.now()/1000+OFF,left=r.close-now;if(left>5){const P=[];for(let i=0;i<=16;i++){const dt=left*i/16,w=sg*Math.sqrt(dt);P.push([now+dt,p*Math.exp(w),p*Math.exp(-w)])}I.cone=P}}
 CH.I=I;CH.as=r&&r.lo&&Math.abs(r.lo/p-1)<.006?[r.lo]:[];
 const set=(id,v)=>{const x=CH.pl[id];if(x.v===v)return;x.v=v;x.l.applyOptions(v==null?{lineVisible:false,axisLabelVisible:false}:{price:v,lineVisible:true,axisLabelVisible:true})};
 set("t",r&&r.lo?r.lo:null);set("r",I.R?I.R.v:null);set("s",I.S?I.S.v:null);CH.pl.r.l.applyOptions({title:I.R?"RESISTANCE ×"+I.R.k:"RESISTANCE"});CH.pl.s.l.applyOptions({title:I.S?"SUPPORT ×"+I.S.k:"SUPPORT"});
 marks();CH.ovd=1}
// strategy buys and sells as arrows on the candles
function marks(){const c=CH.cur,a=B[c][CH.tf];if(!J||!a.length)return;const M=BET?J.coins[c].mk||[]:[],g=new Map();
 const snap=(t)=>{let lo=0,hi=a.length-1;if(t<a[0].t)return null;while(lo<hi){const md=(lo+hi+1)>>1;if(a[md].t<=t)lo=md;else hi=md-1}return a[lo].t};
 const t30=Date.now()/1000+OFF-1800;for(const x of M){if(x[0]<t30)continue;const t=snap(x[0]);if(t==null)continue;const key=t+"|"+x[1],y=g.get(key)||{t,w:x[1],n:0,p:0};y.n+=x[2];y.p+=x[3];g.set(key,y)}
 const mk=[...g.values()].sort((x,y)=>x.t-y.t||(x.w<y.w?-1:1)).map((y)=>y.w==="U"?{time:y.t,position:"belowBar",color:"#2bff88",shape:"arrowUp",text:String(y.n)}:
  y.w==="D"?{time:y.t,position:"aboveBar",color:"#ff3b5c",shape:"arrowDown",text:String(y.n)}:{time:y.t,position:"aboveBar",color:"#19f0d0",shape:"circle",text:(y.p>=0?"+":"-")+"$"+Math.abs(y.p).toFixed(y.p>=10||y.p<=-10?0:1)});
 const s=JSON.stringify(mk);if(s!==CH.mk){CH.mk=s;CH.k.setMarkers(mk)}}
// overlay: round window, zones, trend lines and the likely-range cone (only redrawn when something moved)
// the chart's time axis is an even grid (missing minutes are empty slots), so any time maps straight to a spot on it
function X(t){if(CH.t0==null)return null;return CH.c.timeScale().logicalToCoordinate((t-CH.t0)/CH.tf)}
function over(){const el=$("tv"),cv=CH.o,ps=CH.c.priceScale("right").width(),W=el.clientWidth-ps,H=el.clientHeight-CH.c.timeScale().height(),dp=window.devicePixelRatio||1;
 if(W<=0||H<=0)return;if(cv.width!==Math.round(W*dp)||cv.height!==Math.round(H*dp)){cv.width=Math.round(W*dp);cv.height=Math.round(H*dp);cv.style.width=W+"px";cv.style.height=H+"px"}
 const g=cv.getContext("2d");g.setTransform(dp,0,0,dp,0,0);g.clearRect(0,0,W,H);const Y=(v)=>CH.k.priceToCoordinate(v),I=CH.I,r=rdOf(CH.cur);
 g.font="700 10px ui-monospace,Menlo,monospace";g.textBaseline="top";
 if(r){const x0=X(r.open),x1=X(r.close);if(x0!=null&&x1!=null){const a=Math.max(0,x0),b=Math.min(W,x1);if(b>a){g.fillStyle="rgba(255,182,39,.045)";g.fillRect(a,0,b-a,H)}
  g.setLineDash([4,4]);g.lineWidth=1;g.strokeStyle="rgba(255,182,39,.45)";for(const [x,t] of [[x0,"START"],[x1,"END"]])if(x>=0&&x<=W){g.beginPath();g.moveTo(x,0);g.lineTo(x,H);g.stroke();g.fillStyle="#ffb627";g.fillText(t,Math.min(x+4,W-30),4)}}}
 if(!I){g.setLineDash([]);return}
 if(ZON)for(const [z,col,nm] of [[I.R,"255,59,92","SUPPLY"],[I.S,"43,255,136","DEMAND"]]){if(!z)continue;const zh=Math.max(I.band*.5,z.v*.00006),ya=Y(z.v+zh),yb=Y(z.v-zh),x=Math.max(0,X(z.t0)||0);if(ya==null||yb==null)continue;
  g.setLineDash([]);g.fillStyle="rgba("+col+",.10)";g.fillRect(x,ya,W-x,yb-ya);g.strokeStyle="rgba("+col+",.35)";g.strokeRect(x+.5,ya+.5,W-x-1,yb-ya);g.fillStyle="rgba("+col+",.95)";g.fillText(nm+" ×"+z.k,x+4,nm==="SUPPLY"?ya-13:yb+3)}
 g.setLineDash([3,4]);g.lineWidth=1.3;const last=B[CH.cur][CH.tf].slice(-1)[0];
 for(const [P,key,col] of [[I.tH,"h","rgba(255,59,92,.8)"],[I.tL,"l","rgba(43,255,136,.8)"]]){if(P.length<2||!last)continue;const [a,b]=P,s=(b[key]-a[key])/(b.t-a.t),te=last.t+CH.tf*3;
  const xa=X(a.t),xe=X(te),ya=Y(a[key]),ye=Y(b[key]+s*(te-b.t));if(xa==null||xe==null||ya==null||ye==null)continue;g.strokeStyle=col;g.beginPath();g.moveTo(xa,ya);g.lineTo(xe,ye);g.stroke()}
 if(I.cone){const C=I.cone;g.strokeStyle="rgba(233,240,247,.7)";g.lineWidth=1.4;g.setLineDash([2,4]);
  for(const k of [1,2]){g.beginPath();let ok=0;for(const q of C){const x=X(q[0]),y=Y(q[k]);if(x==null||y==null)continue;if(!ok){g.moveTo(x,y);ok=1}else g.lineTo(x,y)}g.stroke()}
  const e=C[C.length-1],xe=X(e[0]),yu=Y(e[1]),yd=Y(e[2]);g.setLineDash([]);
  if(xe!=null&&yu!=null&&yd!=null&&xe<=W){g.fillStyle="#e9f0f7";for(const y of [yu,yd]){g.beginPath();g.arc(xe,y,3,0,7);g.fill()}
   const tx="likely range at close",tw=g.measureText(tx).width,lx=Math.max(2,Math.min(xe-tw/2,W-tw-2));g.fillText(tx,lx,Math.max(2,yu-16))}}
 g.setLineDash([])}
// ----- the draw loop: about 20 frames a second, only when something changed -----
function frame(ts){requestAnimationFrame(frame);if(document.hidden||!CO.includes(TAB)||ts-CH.last<50)return;CH.last=ts;
 if(CH.cur!==TAB||CH.tf!==TF){CH.cur=TAB;CH.tf=TF;CH.key=TAB+TF;CH.t0=null;CH.hold=null;CH.full=1;CH.mk="";CH.I=null;CH.as=[];for(const id in CH.pl)CH.pl[id].v=undefined;
  CH.k.applyOptions({priceFormat:{type:"price",precision:PF[TAB],minMove:Math.pow(10,-PF[TAB])}});
  CH.c.timeScale().applyOptions({rightOffset:{5:10,15:10,60:16,300:5,900:3,3600:3}[TF],barSpacing:CH.zm[TF]||6,secondsVisible:false});CH.c.priceScale("right").applyOptions({autoScale:true});CH.snap=1;
  const o=OD[TAB];CH.oU.setData([]);CH.oD.setData([]);if(o&&Q[TAB])odds(TAB,Q[TAB]);head(1)}
 const a=B[CH.cur][CH.tf],vb=(b)=>({time:b.t,value:b.v,color:b.c>=b.o?"rgba(43,255,136,.32)":"rgba(255,59,92,.32)"}),cb=(b)=>({time:b.t,open:b.o,high:b.h,low:b.l,close:b.c});
 if(CH.full&&a.length){CH.full=0;CH.dirty=0;const K=[],V=[],g=CH.tf;let pt=null;
  for(const b of a){if(pt!=null&&b.t-pt>g&&(b.t-pt)/g<400)for(let t=pt+g;t<b.t;t+=g){K.push({time:t});V.push({time:t})}K.push(cb(b));V.push(vb(b));pt=b.t}
  const ts=CH.c.timeScale(),vr=CH.snap?null:ts.getVisibleLogicalRange(),sh=CH.t0==null?0:(CH.t0-K[0].time)/g;
  CH.t0=K[0].time;CH.k.setData(K);CH.v.setData(V);CH.lt=a[a.length-1].t;CH.ind=0;
  if(CH.snap){CH.snap=0;ts.scrollToRealTime()}else if(vr&&sh)ts.setVisibleLogicalRange({from:vr.from+sh,to:vr.to+sh});head(1)}
 else if(CH.dirty&&a.length){CH.dirty=0;if(a[a.length-1].t<CH.lt){CH.full=1;return}let i=a.length-1;while(i>0&&a[i-1].t>=CH.lt)i--;for(;i<a.length;i++){if(a[i].t-CH.lt>CH.tf)for(let t=CH.lt+CH.tf;t<a[i].t;t+=CH.tf){CH.k.update({time:t});CH.v.update({time:t})}CH.k.update(cb(a[i]));CH.v.update(vb(a[i]));CH.lt=Math.max(CH.lt,a[i].t)}
  CH.ind=0;CH.ovd=1;head()}
 if(ts-CH.ind>1000){CH.ind=ts;calc();head()}
 if(Date.now()-CH.touch<1500)CH.ovd=1;CH.zm[CH.tf]=CH.c.timeScale().options().barSpacing;
 const idle=Date.now()-CH.touch>20000,sp=CH.c.timeScale().scrollPosition();if(idle&&sp<-1)CH.c.timeScale().scrollToRealTime();$("golive").style.display=sp<-1?"inline-block":"none";
 if(CH.ovd){CH.ovd=0;over()}}
$("golive").onclick=()=>{CH.touch=0;CH.c.timeScale().scrollToRealTime()};
// + / − / reset, like Oshi: zoom keeps the newest candle in place; reset = normal zoom, live, price auto-fit
const zoom=(k)=>{if(!CH.c)return;const ts=CH.c.timeScale(),b=Math.max(1.5,Math.min(50,ts.options().barSpacing*k));ts.applyOptions({barSpacing:b});CH.zm[CH.tf]=b;CH.touch=Date.now();CH.ovd=1};
$("zin").onclick=()=>zoom(1.35);$("zout").onclick=()=>zoom(1/1.35);
$("zrs").onclick=()=>{if(!CH.c)return;CH.hold=null;CH.c.timeScale().applyOptions({barSpacing:6});CH.zm[CH.tf]=6;CH.c.priceScale("right").applyOptions({autoScale:true});CH.touch=0;CH.c.timeScale().scrollToRealTime();CH.ovd=1};
$("tb").onclick=(e)=>{const b=e.target.closest("button");if(!b)return;
 if(b.id==="zn"){ZON=ZON?0:1;try{localStorage.setItem("oaZn",ZON?"1":"0")}catch(x){}CH.ovd=1;chGo();return}
 if(b.id==="bt"){BET=BET?0:1;try{localStorage.setItem("oaBt",BET?"1":"0")}catch(x){}marks();chGo();return}
 if(b.id==="golive"){CH.touch=0;CH.c.timeScale().scrollToRealTime();return}
 TF=+b.dataset.g;try{localStorage.setItem("oaTf",String(TF))}catch(x){}chGo()};
document.addEventListener("visibilitychange",()=>{if(!document.hidden){if(!ws||ws.readyState>1)wsGo();chGo();CH.dirty=1}});
setInterval(()=>{if(!document.hidden&&CH.c&&CO.includes(TAB)){hist(TAB,60);if(TF!==60)hist(TAB,TF)}},15000);
// 5s / 15s candles: Coinbase keeps no second-by-second history, so the page builds them from the live feed and keeps the last 30 min if you reload
function keep(){try{const o={t:Date.now()};for(const c of CO)o[c]=[B[c][5].slice(-360),B[c][15].slice(-120)];localStorage.setItem("oaTicks",JSON.stringify(o))}catch(e){}}
try{const o=JSON.parse(localStorage.getItem("oaTicks")||"null");if(o&&Date.now()-o.t<1800000)for(const c of CO)if(o[c]){merge(c,5,o[c][0]);merge(c,15,o[c][1])}}catch(e){}
addEventListener("pagehide",keep);document.addEventListener("visibilitychange",()=>{if(document.hidden)keep()});setInterval(keep,60000);
wsGo();
setInterval(tick,1000);load();setInterval(load,15000);
</script>
<script async src="https://unpkg.com/lightweight-charts@4.1.3/dist/lightweight-charts.standalone.production.js" onload="chReady()" onerror="this.onerror=null;var s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/lightweight-charts@4.1.3/dist/lightweight-charts.standalone.production.js';s.onload=chReady;s.onerror=chReady;document.head.appendChild(s)"></script></body></html>
`;
