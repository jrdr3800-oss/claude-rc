// Oshi Real Arena (1.0) · Kalshi's 15-minute rounds on BTC, ETH, SOL and XRP. Every strategy trades $5 a bet on PAPER, at prices real money would get:
// - prices come from Kalshi's LIVE ORDER BOOK, never the market summary, which can lag
// - after a strategy decides, it waits 1 second, reads the book again and fills there, level by level. Price ran more than 2¢ = missed, like a real order
// - fixed line-up, so every record is clean. PROVEN needs 200+ trades, an average clearly above luck, and both halves in profit
// Nothing here can place an order.
// Setup: paste over BTC Pro (same D1 database DB and Cron Trigger "* * * * *"). It uses its own rows, so BTC Pro's record is kept.
const BUILD = "REAL 1.0";
const KAPI = "https://api.elections.kalshi.com/trade-api/v2";
const UA = { "User-Agent": "oshi-real/1.0", Accept: "application/json" };
let SR = 0, FAIL = null;
async function cGet(u, again) {   // Kalshi busy: one more try, half a second later
  if (SR >= 700) return null;
  SR++;
  const who = u.includes("kalshi") ? "Kalshi" : "Coinbase";
  try { const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(5000) }); if (r.ok) return await r.json(); if (r.status === 429 && !again) { try { await r.body?.cancel(); } catch (e) {} await sleep(300 + Math.random() * 500); return cGet(u, 1); } FAIL = { who, code: r.status }; return null; }
  catch (e) { FAIL = { who, code: 0, msg: String((e && e.message) || e).slice(0, 80) }; return null; }
}
const rr2 = (x) => Math.round(x * 100) / 100;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store" } });

// ---------- markets ----------
const COINS = { BTC: "BTC-USD", ETH: "ETH-USD", SOL: "SOL-USD", XRP: "XRP-USD" };
const SERIES = [   // Kalshi's 15-minute up/down rounds, one market per coin per round
  { s: "KXBTC15M", coin: "BTC", kind: "15m" }, { s: "KXETH15M", coin: "ETH", kind: "15m" }, { s: "KXSOL15M", coin: "SOL", kind: "15m" }, { s: "KXXRP15M", coin: "XRP", kind: "15m" },
];
const PER_SERIES = 22;
// Kalshi's order book lists bids only. Buying UP takes the best DOWN bids (price = 100 - bid) and the other way round. Prices in cents, tenths kept.
const lv = (a) => (a || []).map((x) => [Math.round(parseFloat(x[0]) * 1000) / 10, parseFloat(x[1])]).filter((x) => x[0] > 0 && x[0] < 100 && x[1] > 0).sort((a, b) => b[0] - a[0]);
async function bookOf(tk) { const j = await cGet(KAPI + "/markets/" + encodeURIComponent(tk) + "/orderbook"), o = j && j.orderbook_fp; if (!o) return null; const y = lv(o.yes_dollars), n = lv(o.no_dollars); if (!y.length || !n.length) return null;
  const c = (x) => Math.round(x * 10) / 10; return { y, n, ya: c(100 - n[0][0]), yb: y[0][0], na: c(100 - y[0][0]), nb: n[0][0] }; }
// walk the book for n contracts: average price paid, or null when there aren't enough at or under the limit
function buyAt(b, side, n, top) { let left = n, sum = 0; for (const [p, q] of side === "YES" ? b.n : b.y) { const a = 100 - p; if (a > top + 1e-9) break; const k = Math.min(left, q); sum += k * a; left -= k; if (left <= 1e-9) return Math.round(sum / n * 10) / 10; } return null; }
function sellAt(b, side, n) { let left = n, sum = 0; for (const [p, q] of side === "YES" ? b.y : b.n) { const k = Math.min(left, q); sum += k * p; left -= k; if (left <= 1e-9) return Math.round(sum / n * 10) / 10; } return null; }
// ---- 🐋 whales: big buyers in Kalshi's public trades, and a forecast of the next one. Trades are anonymous, so a "whale" is one order this big.
const WT = {"BTC":11000,"ETH":1500,"SOL":1000,"XRP":1000};   // what counts as a whale, per coin: roughly the 2-3 biggest orders of a round
const WF = {"w":[-4.811,0.415,0.824,-0.504,0.381,-0.082,0.002,0.034,1.65],"s":[-0.121,1.305,0.252,-0.339,0.075,3.898],"like":0.151,"hit":0.27,"base":0.08};   // forecast fitted on past rounds and checked on later rounds it never saw: w = will one come in 30 sec, s = which side, like = "likely" line, hit/base = how often one really came when likely / at any time
const whNew = (tk) => ({ tk, last: 0, id: [], b: {}, w: [], px: [] });
const whSig = (z) => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
function whAdd(W, coin, trades) {   // trades: Kalshi's rows, any order. b = second -> [UP $, DOWN $, biggest UP, biggest DOWN, mid-size UPs, mid-size DOWNs]
  const T = WT[coin], old = new Set(W.id), L = [];
  for (const x of trades || []) { const t = Date.parse(x.created_time) / 1000, up = x.taker_side === "yes" ? 1 : x.taker_side === "no" ? 0 : null, y = +x.yes_price_dollars * 100, q = +(x.count_fp ?? x.count);
    if (!(t > 0) || up === null || !(y >= 0 && y <= 100) || !(q > 0) || old.has(x.trade_id) || t < W.last - 2) continue; old.add(x.trade_id); L.push([t, up, up ? y : 100 - y, q, x.trade_id]); }
  if (!L.length) return W; L.sort((a, b) => a[0] - b[0]); const O = [];
  for (const [t, s, p, q] of L) { const o = O[O.length - 1], $ = p * q / 100; if (o && o[1] === s && t - o[4] <= 0.05) { o[2] = Math.max(o[2], p); o[3] += $; o[4] = t; } else O.push([t, s, p, $, t]); }   // one order can fill in many pieces
  for (const [t, s, p, $] of O) { const k = Math.floor(t), b = W.b[k] || (W.b[k] = [0, 0, 0, 0, 0, 0]), i = s ? 0 : 1; b[i] += $; if ($ > b[2 + i]) b[2 + i] = $; if ($ >= T * 0.2 && $ < T) b[4 + i]++;
    if ($ >= T && p >= 5 && p <= 95) W.w.push([Math.round(t * 10) / 10, s, Math.round(p * 10) / 10, Math.round($)]); const u = s ? p : 100 - p, z = W.px[W.px.length - 1]; if (z && t - z[0] < 3) z[1] = u; else W.px.push([Math.round(t), u]); }
  W.last = Math.max(W.last, L[L.length - 1][0]); W.w = W.w.slice(-30); W.px = W.px.slice(-40); for (const k in W.b) if (+k < W.last - 100) delete W.b[k];
  const idt = new Map(L.map((x) => [x[4], x[0]])); W.id = [...old].filter((i) => !idt.has(i) || idt.get(i) > W.last - 2.5).slice(-400); return W;
}
const whSum = (W, now, sec) => { const r = [0, 0, 0, 0, 0, 0]; for (const k in W.b) if (+k > now - sec && +k <= now) { const b = W.b[k]; for (const i of [0, 1, 4, 5]) r[i] += b[i]; r[2] = Math.max(r[2], b[2]); r[3] = Math.max(r[3], b[3]); } return r; };
// is a whale likely in the next 30 seconds, and on which side
function whGuess(W, coin, now, left) {
  if (!W || !W.px.length || now - W.last > 30 || left < 60 || left > 850) return null; const T = WT[coin], a = whSum(W, now, 15), m = whSum(W, now, 60), h = whSum(W, now, 30), u = W.px[W.px.length - 1][1]; if (u < 5 || u > 95) return null;
  const lw = W.w[W.w.length - 1], age = lw ? now - lw[0] : 999, pz = W.px.filter((x) => x[0] <= now - 30).pop(), u0 = pz ? pz[1] : u, dot = (w, x) => whSig(w.reduce((s, v, i) => s + v * x[i], 0));
  const p = dot(WF.w, [1, Math.log1p((a[0] + a[1]) / T), Math.log1p((m[0] + m[1]) / T), age < 30 ? 1 : 0, age < 90 ? 1 : 0, (h[4] + h[5]) / 5, Math.abs(u - u0) / 10, Math.abs(u - 50) / 50, (900 - left) / 900]);
  const q = dot(WF.s, [(a[0] - a[1]) / (a[0] + a[1] + 1), (m[0] - m[1]) / (m[0] + m[1] + 1), (h[4] - h[5]) / 3, age < 60 ? (lw[1] ? 1 : -1) : 0, (u - u0) / 10, (u - 50) / 50]);
  return { p: Math.round(p * 1000) / 1000, side: q > 0.5 ? 1 : 0, q: Math.round(Math.max(q, 1 - q) * 100) / 100, likely: p >= WF.like ? 1 : 0 };
}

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
// BTC Pro's 19 strategies: [id, parent, name, the one change, old arena record]
const ROST = [["g166", "v8hW", "🔥 Best edge 8+ · 10–85¢", {"askMin": 10}, [559, 323, 667.44]], ["g204", "v8vW", "🔥 Best edge 8+ · sell at value · 10–85¢", {"askMin": 10}, [566, 520, 599.87]], ["v10vW", "v10vW", "🔥 Best edge 10+ · sell at value · 15–85¢", {}, [483, 443, 553.39]], ["g186", "v10vW", "🔥 Best edge 10+ · sell at value · trend guard", {"guard": 1}, [481, 441, 547.82]], ["v12vW", "v12vW", "🔥 Best edge 12+ · sell at value · 15–85¢", {}, [392, 355, 544.8]], ["g76", "v8vW", "🔥 Best edge 8+ · sell at value · buys until 1 min left", {"minLeft": 60}, [558, 514, 531.16]], ["v8h", "v8h", "🔥 Best edge 8+", {}, [484, 296, 529.66]], ["g52", "v10vW", "🔥 Best edge 10+ · sell at value · stops at 3 min left", {"minLeft": 180}, [468, 434, 524.27]], ["v8hC", "v8hC", "🔥 Best edge 8+ · calm", {}, [429, 255, 522.37]], ["g237", "v8hC", "🔥 Best edge 8+ · calm · stops at 3 min left", {"minLeft": 180}, [419, 250, 517.38]], ["sv", "sv", "⚡ Scalp · to value", {}, [524, 495, 406.82]], ["g185", "svC", "⚡ Scalp · to value · calm · from 25¢", {"askMin": 25}, [485, 448, 398.59]], ["g191", "swC", "⚡ Scalp · value or 3 min · calm · Hora 8¢+", {"edge": 8}, [377, 343, 390.11]], ["g83", "sw", "⚡ Scalp · value or 3 min · buys until 1 min left", {"minLeft": 60}, [526, 469, 372.23]], ["g187", "d6G", "🎯 Dip · Hora sure · guarded · holds to the end", {"tp": 0}, [247, 139, 356.1]], ["g23", "dv", "🎯 Dip · Hora sure · sell at value · from 14 min", {"maxLeft": 840}, [283, 275, 346.33]], ["dv", "dv", "🎯 Dip · Hora sure · sell at value", {}, [253, 245, 309.44]], ["g84", "oMG", "🚀 Oshi-style momentum · guarded · from 13 min", {"maxLeft": 780}, [267, 244, 138.6]], ["wE250", "wE250", "🐋 Whale detector · $250+ buyer · Hora 6¢+", {}, [499, 311, 327.88]]];
const LINE = (() => {
  const L = [], pick = (k, id) => { const [b, n, x] = START[k]; L.push([id || k, Object.assign({}, b, x), n]); }, add = (id, b, x, n) => L.push([id, Object.assign({}, b, x), n]);
  for (const e of [8, 12, 15]) for (const x of ["h", "v"]) for (const f of ["", "C", "L", "W"]) pick("v" + e + x + f);                    // 24 🔥 the arenas' own winners
  add("v18h", BE, { edge: 18 }, "🔥 Best edge 18+"); add("v18v", BE, { edge: 18, conv: 2 }, "🔥 Best edge 18+ · sell at value"); pick("v12s"); pick("v12t");
  const CL = { f: "chp", minLeft: 120, maxLeft: 300, askMin: 25, askMax: 55, edge: 8 };                                                  // 💸 cheap and late together
  for (const e of [5, 8, 12]) for (const [k, n, x] of [["h", "", {}], ["v", " · sell at value", { conv: 2 }]]) add("c" + e + k, CL, Object.assign({ edge: e }, x), "💸 Cheap & late · Hora " + e + "¢+" + n);
  add("cT", CL, { edge: 8, tp: 10 }, "💸 Cheap & late · sell +10"); add("cM", CL, { edge: 5, mom: 1 }, "💸 Cheap & late · coin moving its way"); add("cB", CL, { edge: -99, askMin: 10, askMax: 30 }, "💸 Long shots 10–30¢ · no check");
  for (const k of ["d6", "dv", "dvL", "d6R"]) pick(k); add("dH", DZ, { tp: 0, guard: 1 }, "🎯 Dip · Hora sure · guarded · holds"); for (const k of ["s3", "sv", "svC", "sw", "s5"]) pick(k);
  for (const k of ["f", "fG", "fC", "f88", "k", "k90", "kE4"]) pick(k); pick("oM"); pick("oMG"); pick("lCv");
  const WX = { f: "wh", minLeft: 90, maxLeft: 840, askMin: 15, askMax: 85, edge: -99 };                                                  // 🐋 after a whale buys
  pick("wE250"); add("w1", WX, { wx: 1 }, "🐋 Copy every whale"); add("w2", WX, { wx: 2.5 }, "🐋 Copy only the biggest whales"); add("w1E", WX, { wx: 1, edge: 0 }, "🐋 Copy whales · Hora agrees"); add("w1S", WX, { wx: 1, edge: 6 }, "🐋 Copy whales · Hora 6¢+ above");
  add("w1T", WX, { wx: 1, tp: 5 }, "🐋 Copy whales · sell +5"); add("w1L", WX, { wx: 1, maxLeft: 360 }, "🐋 Copy whales · late round"); add("w1C", WX, { wx: 1, askMin: 10, askMax: 45 }, "🐋 Copy cheap whales 10–45¢"); add("w1F", WX, { wx: 1, fd: 1 }, "🐋 Bet AGAINST whales"); add("w1G", WX, { wx: 1, fd: 1, edge: 0 }, "🐋 Bet AGAINST whales · Hora agrees");
  add("p", WX, { f: "pre", pre: 1 }, "🔮 Whale coming · get in first"); add("pE", WX, { f: "pre", pre: 1, edge: 0 }, "🔮 Whale coming · Hora agrees"); add("pT", WX, { f: "pre", pre: 1, tp: 4 }, "🔮 Whale coming · sell +4"); add("p1", WX, { f: "pre", pre: 1, hold: 60 }, "🔮 Whale coming · out after 1 min");
  add("x1", { f: "ctl", minLeft: 180, maxLeft: 420, askMin: 25, askMax: 75, edge: -99 }, { rnd: 1 }, "🪙 Coin flip"); add("x2", { f: "ctl", minLeft: 480, maxLeft: 780, askMin: 25, askMax: 75, edge: -99 }, { rnd: 1 }, "🪙 Coin flip · early");
  // everything the other bots had: BTC Pro's 19 and all 150 of Arena 2's starting strategies
  const have = new Set(L.map((x) => x[0]));
  for (const [id, par, name, x] of ROST) if (!have.has(id)) { have.add(id); L.push([id, Object.assign({}, START[par][0], START[par][2], x), name]); }
  for (const id of Object.keys(START)) if (!have.has(id)) { have.add(id); pick(id); }
  return L;
})();
const FAM = { dip: "🎯 Dips", sc: "⚡ Scalps", mo: "🚀 Momentum", safe: "⭐ Safe", val: "🔥 Best edge", chp: "💸 Cheap & late", wh: "🐋 Whales", pre: "🔮 Whale coming", ctl: "🪙 Coin flip" };
const CFG = { stake: 5, maxOpen: 4, perCoin: 1, maxSpread: 6, look: 120, dmin: 20, maxEdge: 25, trend: 1, sameDir: 4, keep: 8, pts: 16, noExit: 20, looks: 6, slip: 2, tries: 3 };
const fee = (n, p) => Math.ceil(n * 0.07 * p * (1 - p) * 100 - 1e-9) / 100;   // Kalshi rounds each order's fee up to the cent
const pnlOf = (n, buy, sell) => n * (sell - buy) - fee(n, buy) - (sell > 0 && sell < 1 ? fee(n, sell) : 0);
function tgtOf(o, tp) { for (let b = o.ask + tp; b <= 99; b++) if (pnlOf(o.n, o.px, b / 100) >= o.n * tp / 100 - 1e-9) return b; return 100; }
// a sell: take profit, late cut-loss (needs Hora's chance for this strike), or the timer
function exitOf(C, o, yb, nb, left, now, pu) {
  if (o.sold != null || left < CFG.noExit) return null;
  const bid = o.side === "YES" ? yb : nb; if (bid == null || bid < 1) return null;
  const out = (k) => k;   // the real price is read a second later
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
const avgSe = (a) => { const m = a.n ? a.tot / a.n : 0; return [m, a.n > 1 ? Math.sqrt(Math.max(0, a.sq / a.n - m * m) / a.n) : 0]; };
// the only label that means "copy this": 200+ real-price trades, average 3.3 error bars above zero, first 100 and the rest both in profit
function grade(a) { if (a.n < 20) return "new"; const [m, se] = avgSe(a); if (a.n >= 200 && m > 3.3 * se && a.h > 0 && a.tot > a.h) return "proven"; if (a.tot <= 0) return "weak"; return a.n >= 50 && m > se ? "strong" : "ok"; }
const blankP = () => ({ a: blankA(), eq: [] });
function record(M, o, now) {
  const P = M.c[o.coin] || (M.c[o.coin] = blankP()), a = P.a, p = o.pnl || 0, A = M.a || (M.a = blankA());
  for (const z of [a, A]) { z.sq = Math.round((z.sq + p * p) * 1e4) / 1e4; if (z.n === 99) z.h = rr2(z.tot + p); }
  A.n++; if (p > 0) A.w++; A.tot = rr2(A.tot + p); A.stk = rr2(A.stk + o.n * o.px); if (A.tot > A.pk) A.pk = A.tot; if (A.pk - A.tot > A.dd) A.dd = rr2(A.pk - A.tot);
  a.n++; if (p > 0) a.w++; a.tot = rr2(a.tot + p); a.stk = rr2(a.stk + o.n * o.px);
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
function blank() { return { since: Date.now() / 1000, m: {}, snap: {}, u: {}, px: {}, vol: {}, runs: 0, g: {}, out: {}, dead: {}, pf: {}, grave: [], sigs: [], cs: {}, rd: {}, wh: {}, wf: { n: 0, h: 0, bn: 0, bh: 0, q: [] } }; }
function fix(S) {
  for (const k of ["m", "snap", "u", "px", "vol", "g", "out", "dead", "pf", "cs", "rd", "wh"]) if (!S[k] || typeof S[k] !== "object" || Array.isArray(S[k])) S[k] = {};
  for (const k of ["grave", "sigs"]) if (!Array.isArray(S[k])) S[k] = [];
  for (const c of CO) S.cs[c] = Object.assign({}, CS0, S.cs[c] || {});
  for (const id of Object.keys(roster(S))) { const M = S.m[id] = S.m[id] && typeof S.m[id] === "object" ? S.m[id] : {};
    if (!Array.isArray(M.open)) M.open = []; if (!Array.isArray(M.done)) M.done = [];
    if (!M.seen || typeof M.seen !== "object") M.seen = {}; if (!M.c || typeof M.c !== "object") M.c = {};
    for (const c of CO) if (!M.c[c] || !M.c[c].a) M.c[c] = blankP();
    if (!M.a) M.a = blankA(); if (!M.from) M.from = Date.now() / 1000; }
  return S;
}
// BTC Pro's saved record, read only, shown on the strategies that came from it
let PRO = null; async function proOld(env) { if (PRO) return PRO; try { const r = await env.DB.prepare("SELECT v FROM kv WHERE k = 'btcpro'").first(), m = r ? JSON.parse(r.v).m || {} : {}; const o = {}; for (const [id] of ROST) { const a = m[id] && m[id].c && m[id].c.BTC && m[id].c.BTC.a; if (a && a.n) o[id] = { n: a.n, w: a.w, tot: a.tot }; } return PRO = o; } catch (e) { return {}; } }
let READY = false;
async function load(env) {
  if (!READY) { await env.DB.prepare("CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT)").run(); READY = true; }
  const r = await env.DB.prepare("SELECT v FROM kv WHERE k = 'realarena'").first();
  let z = null; try { z = r ? JSON.parse(r.v) : null; } catch {}
  const S = fix(Object.assign(blank(), z || {}));
  const q = await env.DB.prepare("SELECT v FROM kv WHERE k = 'realarenas'").first(); let cs = {}; try { cs = q ? JSON.parse(q.v) : {}; } catch {}
  for (const c of CO) S.cs[c] = Object.assign({}, CS0, cs[c] || {});   // coin settings: always the latest from their own row
  return S;
}
async function save(env, S) { S.wrote = Date.now() / 1000; delete S.pinSet; let v = JSON.stringify(S);
  if (v.length > 1800000) { for (const M of Object.values(S.m)) { M.done = M.done.slice(-3); for (const c of CO) if (M.c[c]) M.c[c].eq = M.c[c].eq.slice(-8); } S.grave = S.grave.slice(-40); v = JSON.stringify(S); }   // stay well under D1's 2 MB row limit
  await env.DB.prepare("INSERT OR REPLACE INTO kv (k, v) VALUES ('realarena', ?)").bind(v).run(); }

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
  if (C.wx) p.push((C.fd ? "on the OTHER side, " : "") + "within 30 sec of " + (C.wx > 1 ? "one of the biggest whales (" + C.wx + "× whale size)" : "a whale order")); if (C.pre) p.push("when the forecast says a whale is likely within 30 sec, on the side it expects"); if (C.rnd) p.push("picks a side at random. Anything that can't beat this is worth nothing");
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
for (const [id, C0, name] of LINE) { const C = Object.assign({}, C0, { name }); for (const k of Object.keys(C)) if (C[k] === 0 && k !== "edge") delete C[k]; C.desc = describe(C); MODES[id] = C; }
const cnt = (x) => (x == null || x === "" ? null : Math.round(parseFloat(x) * 100));
// find this hour's market for one series and keep the strikes nearest the money
async function discover(S, sr, now) {
  const j = await cGet(KAPI + "/markets?series_ticker=" + sr.s + "&status=open&limit=1000&max_close_ts=" + Math.floor(now + 1000));
  if (!j) { S.u[sr.s] = { t: now - 300, none: 1, fail: 1, mk: [] }; return; }   // no answer: try this market again on the next look
  const all = ((j && j.markets) || []).filter((m) => m.close_time && ["greater", "greater_or_equal", "less", "between"].includes(m.strike_type));
  if (!all.length) { S.u[sr.s] = { t: now, none: 1, mk: [] }; return; }
  const c0 = Math.min(...all.map((m) => Date.parse(m.close_time))), ms = all.filter((m) => Date.parse(m.close_time) === c0);
  const live = ms.map((m) => ({ m, ya: cnt(m.yes_ask_dollars), yb: cnt(m.yes_bid_dollars) }))
    .sort((a, b) => Math.abs(a.ya - 50) - Math.abs(b.ya - 50)).slice(0, PER_SERIES);
  S.u[sr.s] = { t: now, ev: ms[0].event_ticker, close: c0 / 1000, mk: live.map(({ m }) => ({ tk: m.ticker, type: m.strike_type, lo: m.floor_strike != null ? +m.floor_strike : null, hi: m.cap_strike != null ? +m.cap_strike : null, sub: m.yes_sub_title || "" })) };
}

// one look at every market
async function look(S) {
  const now = Date.now() / 1000; let ch = false;
  // 1) settle finished hours (a few per look; one request serves every fighter)
  const evs = [...new Set(Object.values(S.m).flatMap((M) => M.open.filter((o) => now >= o.close + 90).map((o) => o.ev)))].slice(0, 8);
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
  // 2) live prices (and 2-hour volatility + last-hour drift, refreshed every 10 min)
  const spot = {};
  await Promise.all(Object.keys(COINS).map(async (c) => { spot[c] = await spotOf(c); }));
  for (const c of Object.keys(COINS)) if (spot[c]) { const h = (S.px[c] || []).filter((x) => now - x[0] <= 1260); h.push([Math.round(now), spot[c]]); S.px[c] = h.slice(-140); }   // ~20 min: the trend and each coin's chart
  const tz = {}, hz = {};
  for (const c of Object.keys(COINS)) { const old = (S.px[c] || []).filter((x) => now - x[0] >= 840), p = old.length ? old[old.length - 1] : null, v = S.vol[c] && S.vol[c].v;
    tz[c] = p && v && spot[c] && now - p[0] <= 1000 ? Math.log(spot[c] / p[1]) / (v * Math.sqrt(now - p[0])) : 0;
    hz[c] = v && S.vol[c].h != null ? S.vol[c].h / (v * 60) : 0; }
  const dirOf = (type, side) => (type === "between" ? 0 : (type === "greater" || type === "greater_or_equal") === (side === "YES") ? 1 : -1);   // +1 = the bet wins if the coin goes up
  const stale = Object.keys(COINS).filter((c) => !S.vol[c] || now - S.vol[c].t > 600).slice(0, 2);
  await Promise.all(stale.map(async (c) => { const v = await volSec(c); if (v) S.vol[c] = { t: now, v: v.v, h: v.h }; }));
  // 3) re-read one market's strike list per look (new hour, or 6+ min old)
  const due = SERIES.filter((sr) => { const u = S.u[sr.s]; return !u || (u.close && now > u.close - 30) || now - u.t > (u.none ? 15 : 360); })   // 15-min rounds: look again for the next round after 15 sec
    .sort((a, b) => ((S.u[a.s] || {}).t || 0) - ((S.u[b.s] || {}).t || 0));
  const urgent = due.filter((sr) => !S.u[sr.s] || (S.u[sr.s].close && now > S.u[sr.s].close - 30)).length;
  for (const sr of due.slice(0, urgent ? 4 : 1)) await discover(S, sr, now);
  // 4) prices for every watched strike, in two small requests
  const watch = [];
  for (const sr of SERIES) { const u = S.u[sr.s]; if (u && u.mk && now < u.close) for (const mk of u.mk) watch.push(Object.assign({ sr, ev: u.ev, close: u.close }, mk)); }
  // the live book and a fresh coin price at the same moment, so a strategy never compares an old price with a new one
  const B = {}, near = watch.filter((w) => w.close - now > 5);
  await Promise.all([...near.map(async (w) => { const b = await bookOf(w.tk); if (b) B[w.tk] = b; }), ...[...new Set(near.map((w) => w.sr.coin))].map(async (c) => { const p = await spotOf(c); if (p) spot[c] = p; })]);
  // 4b) 🐋 new trades since the last look, on every live round
  await Promise.all(near.map(async (w) => { const c = w.sr.coin; let Z = S.wh[c]; if (!Z || Z.tk !== w.tk) Z = S.wh[c] = whNew(w.tk); let cur = "", rows = []; const from = Math.floor(Z.last ? Math.max(Z.last - 2, now - 95) : now - 95);
    for (let i = 0; i < 2; i++) { const j = await cGet(KAPI + "/markets/trades?limit=1000&ticker=" + encodeURIComponent(w.tk) + "&min_ts=" + from + (cur ? "&cursor=" + encodeURIComponent(cur) : "")); if (!j) break; rows = rows.concat(j.trades || []); cur = j.cursor || ""; if (!cur || (j.trades || []).length < 1000) break; }
    whAdd(Z, c, rows); }));
  const GS = {}, F = S.wf; F.q = F.q.filter((x) => { const Z = S.wh[x[0]]; if (now < x[2] + 31) return true; if (!Z || Z.tk !== x[1] || now > x[2] + 60) return false; const hit = Z.w.some((y) => y[0] > x[2] && y[0] <= x[2] + 30) ? 1 : 0; F.bn++; F.bh += hit; if (x[3]) { F.n++; F.h += hit; } return false; });
  for (const w of near) { const c = w.sr.coin, g = whGuess(S.wh[c], c, now, w.close - now); if (g) { GS[w.tk] = g; F.q.push([c, w.tk, Math.round(now), g.likely]); } } F.q = F.q.slice(-40);
  S.gs = Object.fromEntries(near.map((w) => [w.sr.coin, GS[w.tk] || null]));
  const EX = [], BUY = [];
  // 5) every fighter on every strike
  const R = roster(S), ids = Object.keys(R).filter((id) => S.m[id]), keep = {}, held = {};   // held: strike -> the fighters holding it (so 100 fighters don't each search every strike)
  for (const id of ids) for (const o of S.m[id].open) (held[o.tk] = held[o.tk] || []).push(id);
  const buyers = ids.filter((id) => !S.dead[id]);   // retired ones only finish their open bets
  const nOf = (M, key, val) => { let k = 0; for (const x of M.open) if (x[key] === val) k++; return k; };
  for (const w of watch) {
    const bk = B[w.tk]; if (!bk) continue;
    const coin = w.sr.coin, kind = w.sr.kind, left = w.close - now, { ya, yb, na, nb } = bk, tk = w.tk, Z = S.wh[coin], g = GS[tk], Z90 = Z ? whSum(Z, now, 90) : null, lastW = (sd, x) => Z && Z.w.some((y) => y[1] === (sd === "YES" ? 1 : 0) && now - y[0] <= 30 && y[3] >= x * WT[coin]);
    const pu = spot[coin] && S.vol[coin] ? model(spot[coin], S.vol[coin].v, w, left) : null;
    S.rd[coin] = { tk, lo: w.lo, open: w.close - 900, close: w.close, ya, yb, na, nb, pu: pu == null ? null : Math.round(pu * 100), spot: spot[coin], t: Math.round(now) };   // the coin tab's live round
    for (const id of held[tk] || []) { const M = S.m[id], o = M.open.find((x) => x.tk === tk);
      const how = o && exitOf(R[id], o, yb, nb, left, now, pu); if (how) EX.push({ M, o, how, tk }); }
    if (ya == null || yb == null || !(ya >= 3 && ya <= 97 && yb > 0) || pu == null) continue;
    const mid = (ya + yb) / 2, hist = (S.snap[tk] || []).filter((x) => now - x[0] <= 420);
    hist.push([Math.round(now), mid]); keep[tk] = hist.slice(-45);
    const old = hist.filter((x) => now - x[0] >= CFG.dmin && now - x[0] <= CFG.look);
    const hi = old.length ? Math.max(...old.map((x) => x[1])) : null, lo = old.length ? Math.min(...old.map((x) => x[1])) : null;
    // how hard the coin moved in the last ~minute, in "normal minute moves"
    const ph = (S.px[coin] || []).filter((x) => now - x[0] >= 45 && now - x[0] <= 120), p0 = ph.length ? ph[0][1] : null;
    const mz = p0 ? Math.log(spot[coin] / p0) / (S.vol[coin].v * Math.sqrt(Math.max(now - ph[0][0], 1))) : 0;
    const helps = (side) => dirOf(w.type, side) * Math.sign(mz);
    const sides = [{ side: "YES", ask: ya, fair: pu * 100, drop: hi == null ? 0 : hi - mid, rec: lo == null ? 0 : mid - lo }, { side: "NO", ask: na, fair: (1 - pu) * 100, drop: lo == null ? 0 : mid - lo, rec: hi == null ? 0 : hi - mid }]
      .filter((x) => x.ask != null && x.fair - x.ask <= CFG.maxEdge);   // 2.1: each fighter's own edge rule decides (whales may skip Hora)
    if (!sides.length) continue;
    const zc = tz[coin] || 0, zh = hz[coin] || 0, way = (x) => dirOf(w.type, x.side) * Math.sign(zc), wayH = (x) => dirOf(w.type, x.side) * Math.sign(zh);
    if (ya - yb > CFG.maxSpread || !S.cs[coin].on) continue;   // a coin switched off on its tab takes no new bets
    const stake = S.cs[coin].stake, flip = Math.random() < 0.5 ? "YES" : "NO";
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
        && (!C.whale || (Z90 && Z90[x.side === "YES" ? 2 : 3] >= C.whale && Z90[x.side === "YES" ? 0 : 1] > Z90[x.side === "YES" ? 1 : 0]))
        && (!C.wx || (lastW(C.fd ? (x.side === "YES" ? "NO" : "YES") : x.side, C.wx) && !lastW(C.fd ? x.side : (x.side === "YES" ? "NO" : "YES"), C.wx)))
        && (!C.pre || (g && g.likely && g.q >= 0.65 && (g.side === 1) === (x.side === "YES")))
        && (!C.rnd || x.side === flip));
      if (!s) continue;
      const d = dirOf(w.type, s.side);
      if (d && nOf(M, "dir", d) >= CFG.sameDir) continue;   // coins move together: cap same-direction bets
      M.seen[tk] = w.close;   // decided. What it really pays is read a second later, below
      BUY.push({ M, tk, ask: s.ask, o: { tk, ev: w.ev, coin, kind, sub: w.sub, side: s.side, n: Math.max(1, Math.floor(stake * 100 / s.ask)), fair: Math.round(s.fair), close: w.close, dir: d } });
    }
  }
  // 6) 1 second later, like a real order: read the books again and fill at what is really there
  const tks = [...new Set(EX.concat(BUY).map((x) => x.tk))];
  if (tks.length) { await sleep(1000); const B2 = {}; await Promise.all(tks.map(async (tk) => { const b = await bookOf(tk); if (b) B2[tk] = b; })); const at = Date.now() / 1000;
    for (const x of EX) { const o = x.o, p = B2[x.tk] ? sellAt(B2[x.tk], o.side, o.n) : null; if (p == null || !x.M.open.includes(o)) continue;   // nobody buying: still holding
      o.sold = p; o.pnl = rr2(pnlOf(o.n, o.px, p / 100)); o.st = Math.round(at); o.how = x.how; x.M.open = x.M.open.filter((y) => y !== o); record(x.M, o, at); ch = true; }
    for (const x of BUY) { const o = x.o, p = B2[x.tk] ? buyAt(B2[x.tk], o.side, o.n, x.ask + CFG.slip) : null, M = x.M;
      if (p == null) { M.miss = (M.miss || 0) + 1; const T = M.tr && M.tr[0] === x.tk ? M.tr : (M.tr = [x.tk, 0]); if (++T[1] < CFG.tries) delete M.seen[x.tk]; ch = true; continue; }   // the price ran: a missed trade, not a lucky one
      o.ask = p; o.px = p / 100; o.t = Math.round(at); M.open.push(o); ch = true; } }
  for (const M of Object.values(S.m)) for (const k of Object.keys(M.seen)) if (M.seen[k] < now - 600) delete M.seen[k];
  S.snap = keep;
  S.last = { t: now, spot, n: Object.keys(B).length, tz: Object.fromEntries(Object.keys(tz).map((c) => [c, Math.round(tz[c] * 100) / 100])),
    ready: SERIES.filter((sr) => S.u[sr.s] && S.u[sr.s].mk && S.u[sr.s].mk.length).length, fail: FAIL };
  return ch;
}
// cron: four looks a minute (0, 15, 30, 45 s): 15-minute rounds move fast
async function run(env, src) {
  if (!env || !env.DB) return { error: "no D1 database bound as DB" };
  SR = 0; FAIL = null;
  const S = await load(env), t0 = Date.now(), nl = src === "page" ? 1 : CFG.looks;
  if (src !== "page") S.cron = t0 / 1000;
  for (let k = 0; k < nl; k++) {
    if (k) { const w = t0 + k * 9500 - Date.now(); if (w < -4000 || Date.now() - t0 > 51000) continue; await sleep(Math.max(0, w)); }
    try { await look(S); } catch (e) { S.last = Object.assign({}, S.last || {}, { err: String(e.message || e).slice(0, 120) }); }
    if (SR > 640) break;
  }
  // fixed line-up, no evolution, no benching
  S.beat = Date.now() / 1000; S.runs = (S.runs || 0) + 1;
  await save(env, S);
  return { ok: true, sub: SR };
}
// the scoreboard: PROVEN (see grade), AHEAD (50+ trades, up by more than its error bar), OK, LOSING, NEW (<20)
const badge = (P) => grade(P.a);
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
    const c = {}; for (const k of CO) { const P = M.c[k], a = P.a, trades = C.coins && !C.coins.includes(k) ? 0 : 1;
      c[k] = { n: a.n, w: a.w, tot: a.tot, avg: avgSe(a).map((x) => Math.round(x * 1000) / 1000), dd: a.dd, roi: a.stk ? Math.round(a.tot / a.stk * 1000) / 10 : 0, bench: P.bench || null, off: trades ? 0 : 1, badge: trades ? badge(P) : "off",
        trial: null, eq: thin(P.eq, 30) }; }
    return { id, badge: grade(M.a), avg: avgSe(M.a).map((x) => Math.round(x * 1000) / 1000), miss: M.miss || 0, f: C.f, name: C.name, desc: C.desc, gen: C.gen || 1, n: t.n, w: t.w, tot: t.tot, tp: t.tp || 0, cut: (t.cut || 0) + (t.stop || 0), time: t.time || 0, c,
      open: M.open.map((o) => ({ coin: o.coin, side: o.side, ask: o.ask, n: o.n, t: o.t, close: o.close, fair: o.fair, sub: o.sub })), last: M.done.slice(-8).reverse() }; });
  const coins = {}; for (const k of CO) coins[k] = { cs: S.cs[k], rd: S.rd[k] && S.rd[k].close > now - 60 ? S.rd[k] : null, tz: S.last && S.last.tz ? S.last.tz[k] : 0, mk: marks(S, k, now) };
  return { build: BUILD, since: S.since, beat: S.beat || null, cron: S.cron || null, runs: S.runs || 0, last: S.last || null, fam: FAM, rows, coins, now, pin: !!S.pinSet,
    wh: Object.fromEntries(CO.map((c) => { const Z = S.wh[c], live = S.rd[c] && Z && S.rd[c].tk === Z.tk && S.rd[c].close > now; return [c, { size: WT[c], g: live && S.gs ? S.gs[c] : null, w: live ? Z.w.slice(-8).reverse() : [] }]; })), wf: { n: S.wf.n, h: S.wf.h, bn: S.wf.bn, bh: S.wf.bh, hit: WF.hit, base: WF.base } };
}
// a coin's settings live in their own row, so a cron run that is mid-way can never overwrite a change made on the page
async function setCoin(req, env) {
  const url = new URL(req.url), o = req.headers.get("origin");
  if (o && o !== url.origin) return json({ error: "wrong origin" }, 403);
  let b = {}; try { b = await req.json(); } catch {}
  if (env.PIN && String(b.pin || "") !== String(env.PIN)) return json({ error: "wrong PIN" }, 403);
  const c = String(b.coin || ""); if (!COINS[c]) return json({ error: "unknown coin" }, 400);
  await load(env);
  const r = await env.DB.prepare("SELECT v FROM kv WHERE k = 'realarenas'").first(); let cs = {}; try { cs = r ? JSON.parse(r.v) : {}; } catch {}
  const cur = Object.assign({}, CS0, cs[c] || {});
  if (b.on != null) cur.on = b.on ? 1 : 0;
  if (b.stake != null) cur.stake = Math.max(1, Math.min(20, Math.round(+b.stake) || CS0.stake));
  if (b.bench != null) cur.bench = [10, 20, 30, 50].includes(+b.bench) ? +b.bench : CS0.bench;
  cs[c] = cur; await env.DB.prepare("INSERT OR REPLACE INTO kv (k, v) VALUES ('realarenas', ?)").bind(JSON.stringify(cs)).run();
  return json({ ok: true, coin: c, cs: cur });
}

// For copying: ONLY strategies proven at real prices on that coin (see grade). Empty until one earns it.
function follow(S) {
  const now = Date.now() / 1000, R = roster(S), out = { now, beat: S.beat || 0, build: BUILD, real: 1, proven: [], open: [], sold: [] };
  for (const id of Object.keys(R)) { const C = R[id], M = S.m[id]; if (!M || C.f === "ctl") continue;
    for (const c of CO) { const a = M.c[c].a; if (grade(a) !== "proven") continue; out.proven.push({ id, coin: c, name: C.name, desc: C.desc, n: a.n, w: a.w, tot: a.tot, how: "proven", lo: a.lo || { n: 0, w: 0, tot: 0 }, hi: a.hi || { n: 0, w: 0, tot: 0 } });
      for (const o of M.open) if (o.coin === c) out.open.push({ id, coin: c, tk: o.tk, side: o.side === "YES" ? "UP" : "DOWN", ask: o.ask, fair: o.fair, t: o.t, close: o.close });
      for (const o of M.done) if (o.coin === c && o.e && o.e > now - 1800) out.sold.push({ id, coin: c, tk: o.tk, side: o.side === "YES" ? "UP" : "DOWN", t: o.t, e: o.e, how: o.how }); } }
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
  const m = ms[0].m; { const b = await kGet(KAPI + "/markets/" + encodeURIComponent(m.ticker) + "/orderbook"), o = b && b.orderbook_fp, y = o && lv(o.yes_dollars)[0], n = o && lv(o.no_dollars)[0]; if (y && n) return json({ coin, tk: m.ticker, lo: m.floor_strike == null ? null : +m.floor_strike, close: ms[0].close, ya: Math.round(1000 - n[0] * 10) / 10, yb: y[0], na: Math.round(1000 - y[0] * 10) / 10, nb: n[0], now }); }
  return json({ coin, tk: m.ticker, lo: m.floor_strike == null ? null : +m.floor_strike, close: ms[0].close, ya: cnt(m.yes_ask_dollars), yb: cnt(m.yes_bid_dollars), na: cnt(m.no_ask_dollars), nb: cnt(m.no_bid_dollars), now });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === "/api/state") {
      if (!env || !env.DB) return json({ error: "setup: add a D1 database binding named DB (Worker > Settings > Bindings)" }, 503);
      let S = await load(env);
      if (Date.now() / 1000 - (S.beat || 0) > 25 && Date.now() / 1000 - (S.cron || 0) > 90) { try { await run(env, "page"); } catch (e) {} S = await load(env); }
      S.pinSet = !!env.PIN; const V = view(S), O = await proOld(env); for (const r of V.rows) if (O[r.id]) r.old = O[r.id]; return json(V);
    }
    if (url.pathname === "/api/set" && req.method === "POST") {
      if (!env || !env.DB) return json({ error: "no database" }, 503);
      return setCoin(req, env);
    }
    if (url.pathname === "/api/q" || url.pathname === "/api/odds") return live(url);
    if (url.pathname === "/api/follow") { if (!env || !env.DB) return json({ error: "no database" }, 503); return json(follow(await load(env))); }
    if (url.pathname === "/manifest.json") return json({ name: "Oshi Real Arena", short_name: "Real Arena", start_url: "/", display: "standalone", background_color: "#05070a", theme_color: "#05070a" });
    if (url.pathname === "/") return new Response(HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
    return new Response("Not found", { status: 404 });
  },
  async scheduled(event, env, ctx) { ctx.waitUntil(run(env).catch((e) => console.log("real arena cron error", String(e)))); },
};

const HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Oshi Real Arena</title><meta name="theme-color" content="#05070a"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"><link rel="manifest" href="/manifest.json">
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
.tabs{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:6px;margin-top:12px}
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
.tst{height:3px;background:#151d29;margin-top:6px}.tst i{display:block;height:3px;background:var(--tl)}.wg{height:10px;background:#151d29;margin:8px 0 6px;overflow:hidden}.wg i{display:block;height:100%;background:linear-gradient(90deg,#19f0d0,#ffb627)}
</style></head><body><div class="wrap">
<div class="bar"><div><span class="logo">REAL</span> <span class="tag">ARENA</span><span class="ver" id="ver">REAL ORDER-BOOK PRICES</span></div>
<div class="st"><span class="led" id="led"><i></i>CONNECTING</span><div class="clk" id="clk">--:--</div></div></div>
<div class="warn" id="warn"></div>
<div class="tabs" id="tabs"><button data-t="all">🏆 TOP</button><button data-t="BTC">BTC</button><button data-t="ETH">ETH</button><button data-t="SOL">SOL</button><button data-t="XRP">XRP</button><button data-t="wh">🐋</button></div>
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
<div class="foot">Paper only. Nothing here can place an order. Every buy and sell uses Kalshi's live order book (what real money would get), fees included. Tap a strategy for its rules and its arena record.</div>
</div>
<script>
const $=(id)=>document.getElementById(id);
const CO=["BTC","ETH","SOL","XRP"];
let J=null,TAB="all",FAMF="all",OPEN={},ALL=false,OFF=0;
try{TAB=localStorage.getItem("oaTab")||"all";if(!CO.includes(TAB)&&TAB!=="all"&&TAB!=="wh")TAB="all";FAMF=localStorage.getItem("oaFam")||"all"}catch(e){}
const money=(x)=>(x<0?"-$":"$")+Math.abs(x).toFixed(2);
const sm=(x)=>(x<0?"-$":"$")+(Math.abs(x)>=10?Math.abs(x).toFixed(0):Math.abs(x).toFixed(1));
const cls=(x)=>x>0?"up":x<0?"dn":"mu";
const esc=(s)=>String(s==null?"":s).replace(/[&<>"]/g,(c)=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const BD={proven:"🏁 PROVEN",strong:"AHEAD",weak:"LOSING",bench:"BENCHED",ok:"OK",new:"NEW",off:"—"};
const HOW={tp:"sold +",cut:"cut",time:"timer",stop:"stop",won:"won",lost:"lost"};
const FAMS=[["all","ALL"],["dip","🎯 DIPS"],["sc","⚡ SCALP"],["mo","🚀 MOMO"],["val","🔥 BEST"],["chp","💸 CHEAP"],["safe","⭐ SAFE"],["wh","🐋 WHALE"],["pre","🔮 COMING"]];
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
 h+='<div class="nm"><b>'+esc(r.name)+'</b><span><i class="bd '+b+'">'+BD[b]+'</i> '+(x.n?x.w+"–"+(x.n-x.w)+" · "+wr+"% · "+(x.avg[0]<0?"-":"+")+"$"+Math.abs(x.avg[0]).toFixed(2)+" a trade":"no trades yet")+(k&&x.trial!=null&&x.trial!=="P"?(x.trial==="F"?" · trial failed":" · 🏁 trial "+x.trial+"/30"):"")+(k&&x.bench?" · "+x.bench:"")+'</span>';
 if(!k)h+='<span class="cc">'+CO.map((c)=>{const y=r.c[c];return '<i class="'+y.badge+' '+(y.off?"mu":cls(y.tot))+'">'+c+" "+(y.off?"—":sm(y.tot))+'</i>'}).join("")+'</span>';
 if(x.n&&x.n<200)h+='<div class="tst"><i style="width:'+x.n/2+'%"></i></div>';
 h+='</div><div class="pnl"><b class="'+cls(x.tot)+'">'+money(x.tot)+'</b>'+(k?spark(x.eq):"")+'</div></div><div class="more"><div class="desc">'+esc(r.desc)+(r.old?' <b>Its BTC Pro record</b> (BTC only, before this arena): '+money(r.old.tot)+' over '+r.old.n+' trades, '+Math.round(r.old.w/r.old.n*100)+'% won.':'')+(r.miss?' Missed '+r.miss+' because the price ran before a real order could fill.':'')+'</div>';
 h+='<table class="tbl"><tr><th>COIN</th><th>TRADES</th><th>WON</th><th>PROFIT</th><th>RETURN</th><th>STATUS</th></tr>'+CO.map((c)=>{const y=r.c[c];return '<tr><td>'+c+'</td><td>'+y.n+'</td><td>'+(y.n?Math.round(y.w/y.n*100)+"%":"—")+'</td><td class="'+cls(y.tot)+'">'+money(y.tot)+'</td><td>'+y.roi+'%</td><td>'+BD[y.badge]+(y.trial!=null&&y.trial!=="P"&&y.trial!=="F"?" "+y.trial+"/30":"")+'</td></tr>'}).join("")+'</table>';
 const op=r.open.filter((o)=>!k||o.coin===k),ls=r.last.filter((o)=>!k||o.coin===k);
 if(op.length){h+='<div class="sec">OPEN NOW</div>';for(const o of op)h+='<div class="tr"><span>'+o.coin+" "+side(o.side)+" @"+o.ask+"¢ · Hora "+o.fair+'¢</span><b>ends '+hm(o.close)+'</b></div>'}
 if(ls.length){h+='<div class="sec">LAST TRADES</div>';for(const o of ls)h+='<div class="tr"><span>'+hm(o.t)+" "+o.coin+" "+side(o.side)+" @"+o.ask+"¢ · "+(HOW[o.how]||o.how)+'</span><b class="'+cls(o.pnl)+'">'+money(o.pnl)+'</b></div>'}
 if(!op.length&&!ls.length)h+='<div class="mu">Waiting for its first setup.</div>';
 return h+'</div></div>'}
const best=(r)=>r.badge;
function list(L,k){const cut=!ALL&&L.length>25;return '<div class="list" id="list">'+(cut?L.slice(0,25):L).map((r,i)=>card(r,i,k)).join("")+(cut?'<button class="all" id="showall">Show all '+L.length+'</button>':"")+'</div>'}
function whales(){const F=J.wf,$=(n)=>"$"+Math.round(n).toLocaleString(),pc=(x)=>Math.round(x*100)+"%",now=Date.now()/1000+OFF;
 let h='<div class="hint">🐋 A whale is one huge order. Kalshi never says who it is. 🔮 The forecast watches how money is flowing and guesses if another is about to hit. When it says LIKELY, one came within 30 sec '+pc(F.hit)+' of the time in testing, against '+pc(F.base)+' normally.'+(F.n>=20?' Live so far: '+pc(F.h/F.n)+' of '+F.n+', against '+pc(F.bh/Math.max(1,F.bn))+'.':'')+' Whales can be wrong. See if copying them pays under 🏆 TOP.</div>';
 for(const c of CO){const x=J.wh[c],g=x.g;h+='<div class="card"><div class="rd"><b class="big" style="font-size:20px">'+c+'</b><span class="rdi">whale = '+$(x.size)+'+</span></div>';
  h+=g?'<div class="wg"><i style="width:'+Math.min(100,g.p/F.hit*70).toFixed(0)+'%"></i></div><div class="rdi">'+(g.likely?'<b class="au">🔮 WHALE LIKELY</b> · ':"Quiet · ")+pc(g.p)+' chance in 30 sec'+(g.q>=.65?' · probably '+(g.side?"UP":"DOWN"):"")+'</div>':'<div class="rdi">Forecast is off at the start and end of a round</div>';
  h+=x.w.length?x.w.map((w)=>'<div class="tr"><span>'+hm(w[0])+' <b class="'+(w[1]?"up":"dn")+'">'+(w[1]?"UP":"DOWN")+'</b> @'+w[2]+'¢</span><b>'+$(w[3])+'</b></div>').join(""):'<div class="mu" style="margin-top:6px">No whales this round yet.</div>';h+='</div>'}return h}
function draw(){if(!J)return;const R=J.rows;let h="";
 for(const b of document.querySelectorAll("#tabs button"))b.classList.toggle("on",b.dataset.t===TAB);
 $("live").hidden=!CO.includes(TAB);if(CO.includes(TAB)){lead(TAB);chGo()}
 if(TAB==="all"){
  const pairs=[];for(const r of R)for(const c of CO){const y=r.c[c];if(!y.off&&y.n>=10)pairs.push([r,c,y])}pairs.sort((a,b)=>b[2].tot-a[2].tot);
  const flip=R.find((r)=>r.id==="x1");
  const tp=pairs[0],pv=pairs.filter((p)=>p[2].badge==="proven"),tri=pairs.filter((p)=>p[2].trial!=null&&p[2].trial!=="P"&&p[2].trial!=="F");
  const n=R.reduce((a,r)=>a+r.n,0),op=R.reduce((a,r)=>a+r.open.length,0);
  h+='<div class="kpis"><div class="kp"><small>Best strategy</small><b class="'+(tp?cls(tp[2].tot):"")+'">'+(tp?esc(tp[0].name):"—")+'</b><span>'+(tp?tp[1]+" · "+money(tp[2].tot)+" · "+tp[2].w+"/"+tp[2].n+" won":"needs 10+ trades")+'</span></div>';
  {const zt=R.reduce((a,r)=>a+r.tot,0),zn=R.reduce((a,r)=>a+r.n,0),zw=R.reduce((a,r)=>a+r.w,0);h+='<div class="kp"><small>All strategies</small><b class="'+cls(zt)+'">'+money(zt)+'</b><span>'+(zn?zw+"/"+zn+" won":"no trades yet")+'</span></div>';}
  h+='<div class="kp"><small>Trades graded</small><b>'+n+'</b><span>'+op+" open · since "+new Date(J.since*1000).toLocaleDateString([],{month:"short",day:"numeric"})+'</span></div>';
  h+='<div class="kp"><small>Strategies</small><b>'+R.length+'</b><span>fixed line-up · real prices</span></div></div>';
  h+=famChips()+'<div class="hint">Every trade fills at the live order book, 1 second after the decision, like a real order. 🏁 PROVEN needs 200+ trades, an average clearly above luck, and profit in both halves. '+(flip&&flip.n?'🪙 A coin flip is at '+money(flip.tot)+' over '+flip.n+' trades.':'')+'</div>';
  const L=R.filter(famOk).sort((a,b)=>(b.badge==="proven")-(a.badge==="proven")||(b.n>=20)-(a.n>=20)||b.avg[0]-a.avg[0]);h+=list(L,null);
 }else if(TAB==="wh"){h+=whales()
 }else if(CO.includes(TAB)){const k=TAB;
  const rows=R.filter((r)=>!r.c[k].off&&famOk(r)),tot=R.reduce((a,r)=>a+r.c[k].tot,0),n=R.reduce((a,r)=>a+r.c[k].n,0),pv=R.filter((r)=>r.c[k].badge==="proven").length,bn=R.filter((r)=>r.c[k].bench).length;
  h+=coinCard(k);
  h+='<div class="kpis"><div class="kp"><small>'+k+' trades</small><b>'+n+'</b><span>'+R.reduce((a,r)=>a+r.open.filter((o)=>o.coin===k).length,0)+' open now</span></div><div class="kp"><small>All strategies on '+k+'</small><b class="'+cls(tot)+'">'+money(tot)+'</b><span>paper, fees in</span></div>';
  h+='<div class="kp"><small>Proven on '+k+'</small><b class="'+(pv?"au":"")+'">'+pv+'</b><span>200+ trades, beats luck</span></div><div class="kp"><small>Losing on '+k+'</small><b>'+R.filter((r)=>r.c[k].badge==="weak").length+'</b><span>at real prices</span></div></div>';
  h+=famChips();
  const L=rows.sort((a,b)=>(b.c[k].bench?0:1)-(a.c[k].bench?0:1)||(b.c[k].n>=20)-(a.c[k].n>=20)||b.c[k].avg[0]-a.c[k].avg[0]);h+=list(L,k);
}
 $("main").innerHTML=h;tick()}
function tick(){const now=Date.now()/1000+OFF;$("clk").textContent=new Date().toLocaleTimeString([],{hour:"2-digit",minute:"2-digit",second:"2-digit"});
 clock(now)}
async function load(){try{const r=await fetch("/api/state",{cache:"no-store"}),j=await r.json();
 if(j.error){$("warn").style.display="block";$("warn").textContent=j.error;return}
 J=j;OFF=j.now-Date.now()/1000;$("ver").textContent=j.rows.length+" · REAL PRICES · v"+j.build.replace("REAL ","");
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
