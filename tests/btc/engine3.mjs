// Arena 2's brain, 2.1 -> 3.0. Every change is written out here as [old text, new text], on top of engine-2.1.js, so it's clear what is different and what isn't.
// What changes: the prices (Kalshi's live order book instead of the summary that runs behind), how a trade is filled, what "proven" means, and the scores start over.
// What doesn't: the 180 starting strategies, their rules, how new ones are born, benched and retired, the coins' settings and the PIN.
const RUN_OLD = `    if (k) await sleep(Math.max(0, t0 + k * 15000 - Date.now()));
    try { await look(S); } catch (e) { S.last = Object.assign({}, S.last || {}, { err: String(e.message || e).slice(0, 120) }); }
    if (SR > 100) break;
  }`;
const RUN_NEW = `    if (k) { const w = t0 + k * 15000 - Date.now(); if (w < -9000) continue; await sleep(Math.max(0, w)); }
    let ch = false; try { ch = await look(S); } catch (e) { S.last = Object.assign({}, S.last || {}, { err: String(e.message || e).slice(0, 120) }); }
    if (SR > 125) break;
    if (ch && k < nl - 1) { S.beat = Date.now() / 1000; try { await save(env, S); if (tell) tell(); } catch (e) {} }   // 3.0: a buy or a sale is saved (and told) right away, not at the end of the minute
  }`;
export const ENGINE3 = [
['const BUILD = "2.1";', 'const BUILD = "3.0";'],
// ---- asking Kalshi: never in a burst, never waiting forever, and once more when it says "too fast"
[`async function cGet(u) {
  if (SR >= 120) return null;   // paid plan: room for the whale watch
  SR++;
  const who = u.includes("kalshi") ? "Kalshi" : "Coinbase";
  try { const r = await fetch(u, { headers: UA }); if (r.ok) return await r.json(); FAIL = { who, code: r.status }; return null; }`,
`let KT = 0;   // Kalshi allows about 200 points a second: a market list costs 100, a trade list 50, the four books together 40. This stays under 150, never in a burst
const kCost = (u) => (u.includes("/orderbook") ? 40 : u.includes("/markets/trades") ? 50 : 100);
async function cGet(u, again) {
  if (SR >= 150) return null;   // paid plan: room for the whale watch
  SR++;   // counted before any waiting, so requests sent together can't slip past the limit
  if (u.includes("kalshi")) { const n = Date.now(), w = Math.max(0, Math.min(4000, KT - n)); KT = n + w + kCost(u) * 6.7; if (w) await sleep(w); }
  const who = u.includes("kalshi") ? "Kalshi" : "Coinbase";
  try { const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(5000) }); if (r.ok) return await r.json(); try { await r.body?.cancel(); } catch (e) {}
    if (r.status === 429 && (again || 0) < 2) { await sleep(400 + 400 * (again || 0) + Math.random() * 300); return cGet(u, (again || 0) + 1); } FAIL = { who, code: r.status }; return null; }`],
[`// ---------- markets ----------
`, `// ---------- 3.0: Kalshi's live order book ----------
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
`],
['keep: 6, pts: 16, noExit: 20, looks: 4 }', 'keep: 6, pts: 16, noExit: 20, looks: 4, slip: 2, tries: 3 }'],
// ---- a sale is decided first and filled a second later, at what buyers really pay then
['  const out = (k) => { o.sold = bid; o.pnl = rr2(pnlOf(o.n, o.px, bid / 100)); o.st = Math.round(now); o.how = k; return k; };', '  const out = (k) => k;   // 3.0: decided here, filled a second later at the price that is really there'],
// ---- records keep the size of the swings too, so luck can be measured
['const blankA = () => ({ n: 0, w: 0, tot: 0, stk: 0, pk: 0, dd: 0 });', `const blankA = () => ({ n: 0, w: 0, tot: 0, sq: 0, stk: 0, pk: 0, dd: 0 });
const r4 = (x) => Math.round(x * 1e4) / 1e4;
// a record (or only the part since p) as: trades, profit, profit per trade, and how much of that could be luck (one standard error)
const partOf = (a, p) => { const n = a.n - (p ? p.n : 0), t = a.tot - (p ? p.tot : 0), q = (a.sq || 0) - (p ? p.sq || 0 : 0), m = n > 0 ? t / n : 0; return { n, t, m, se: n > 1 ? Math.sqrt(Math.max(0, q / n - m * m) / n) : 0 }; };`],
['  a.n++; if (p > 0) a.w++; a.tot = rr2(a.tot + p); a.stk = rr2(a.stk + o.n * o.px);', '  a.n++; if (p > 0) a.w++; a.tot = rr2(a.tot + p); a.sq = r4((a.sq || 0) + p * p); a.stk = rr2(a.stk + o.n * o.px);'],
// ---- the scores start over once. The old ones are kept in a row of their own
[`let READY = false;
async function load(env) {`, `// 3.0: every score so far came from prices that ran behind, so they all start again at $0. The 500 strategies stay: the best 320 of them, and the original 180 get a second chance.
function restart(z) {
  const S = fix(Object.assign(blank(), z)), now = Date.now() / 1000, tot = (id) => sumOf(S.m[id]).tot;
  const kids = Object.keys(S.g).filter((id) => S.m[id] && !S.dead[id]).sort((a, b) => tot(b) - tot(a)).slice(0, EVO.slots - Object.keys(MODES).length), g = {}, m = {};
  for (const id of kids) g[id] = S.g[id];
  for (const id of Object.keys(MODES).concat(kids)) m[id] = { open: [], done: [], seen: {}, c: Object.fromEntries(CO.map((c) => [c, blankP()])), from: now };
  return Object.assign(S, { real: 1, since: now, m, g, out: {}, dead: {}, pf: {}, grave: [], snap: {}, runs: 0, born: kids.length, nOut: 0 });
}
let READY = false;
async function load(env) {`],
[`  let z = null; try { z = r ? JSON.parse(r.v) : null; } catch {}
  const S = fix(Object.assign(blank(), z || {}));`, `  let z = null; try { z = r ? JSON.parse(r.v) : null; } catch {}
  if (z && !z.real) { await env.DB.prepare("INSERT OR IGNORE INTO kv (k, v) VALUES ('arena15old', ?)").bind(r.v).run(); z = restart(z); }   // the old scores, kept for good
  const S = fix(Object.assign(blank(), { real: 1 }, z || {}));`],
// ---- PROVEN: harder to get, and it can be lost again
['proofN: 30, leaders: 3,', 'proofN: 150, all: 200, z: 2.5, leaders: 3,'],
[`// setting), or lost $10+ over its first 10 there. It keeps trading the coins where it wins. Benched on every coin = RETIRED,`, `// setting), or lost $10+ over its first 10 there. It keeps trading the coins where it wins. Benched on every coin = RETIRED,`],
[`// child of one of the best strategy-coin pairs with ONE setting changed. The top 3 on each coin go on trial: PROVEN on that
// coin only if they keep winning there (up, 60%+) over their next 30 trades on it.`, `// child of one of the best strategy-coin pairs with ONE setting changed. The top 3 on each coin go on trial: PROVEN on that
// coin only if they keep making money there over their next 150 trades on it (200+ in all), clearly more than luck explains
// (average profit 2.5 standard errors above zero) and in both halves of the trial. Not clear by 300 = trial failed.`],
[`  // 4) TRIAL, per coin: the top 3 on each coin (20+ trades there, up) go on trial; 30 more trades on that coin, still up and 60%+ won = PROVEN`, `  // 4) TRIAL, per coin: the top 3 on each coin (20+ trades there, up) go on trial; 150+ more trades on that coin, clearly up = PROVEN`],
['pa(p[0], c).n >= 20).slice(0, EVO.leaders))', 'pa(p[0], c).n >= 20 && (S.pf[p[0] + "|" + c] || {}).res !== "F").slice(0, EVO.leaders))'],   // one that failed its trial no longer keeps a seat from the next
['S.pf[k] = { n: a.n, w: a.w, tot: a.tot, at: Math.round(now) }; } }', 'S.pf[k] = { n: a.n, w: a.w, tot: a.tot, sq: a.sq || 0, at: Math.round(now) }; } }'],
[`    const a = M.c[c].a, n = a.n - p.n; if (!p.res && n >= EVO.proofN) p.res = a.tot - p.tot > 0 && (a.w - p.w) / n >= 0.6 ? "P" : "F"; }`, `    const a = M.c[c].a, x = partOf(a, p); if (p.res) continue; if (p.h == null && x.n >= EVO.proofN / 2) p.h = rr2(x.t);
    if (x.n >= EVO.proofN) p.res = a.n >= EVO.all && x.m > EVO.z * x.se && p.h > 0 && x.t > p.h ? "P" : x.t <= 0 || x.n >= 2 * EVO.proofN ? "F" : undefined; }`],
];
// the look itself: signal and price from the same moment, then the fill
export const LOOK3 = [
['if (r.status === 429 && (again || 0) < 2)', 'if (r.status === 429 && (again || 0) < (u.includes("orderbook") || u.includes("trades") ? 2 : 3))'],
// one refused request used to wipe the round that was still running: nothing on that coin could be bought or sold until Kalshi answered
['  if (!j) { S.u[sr.s] = {', '  if (!j) { const u = S.u[sr.s]; if (u && u.mk && u.mk.length && now < u.close) { u.t = now - 345; return; }   // 3.0: the round is still on, so keep it and ask again on the next look\n    S.u[sr.s] = {'],
['now - u.t > (u.none ? 15 : 360); })', 'now - u.t > (u.none || (u.mk || []).some((m) => m.lo == null && m.hi == null) ? 14 : 360); })'],
['  const now = Date.now() / 1000; let ch = false;\n  // 1) settle finished hours (a few per look; one request serves every fighter)', '  let now = Date.now() / 1000, ch = false;\n  // 1) settle finished hours (a few per look; one request serves every fighter)'],
// the coin prices are read together with the books (further down), not up here
[`  // 2) live prices (and 2-hour volatility + last-hour drift, refreshed every 10 min)
  const spot = {};
  await Promise.all(Object.keys(COINS).map(async (c) => { spot[c] = await spotOf(c); }));
  for (const c of Object.keys(COINS)) if (spot[c]) { const h = (S.px[c] || []).filter((x) => now - x[0] <= 1260); h.push([Math.round(now), spot[c]]); S.px[c] = h.slice(-90); }   // ~20 min: the trend and each coin's chart
  const tz = {}, hz = {};
  for (const c of Object.keys(COINS)) { const old = (S.px[c] || []).filter((x) => now - x[0] >= 840), p = old.length ? old[old.length - 1] : null, v = S.vol[c] && S.vol[c].v;
    tz[c] = p && v && spot[c] && now - p[0] <= 1000 ? Math.log(spot[c] / p[1]) / (v * Math.sqrt(now - p[0])) : 0;
    hz[c] = v && S.vol[c].h != null ? S.vol[c].h / (v * 60) : 0; }
`, `  // 2) how much each coin moves (2-hour volatility + last-hour drift, refreshed every 10 min)
`],
[`  // 4) prices for every watched strike, in two small requests
`, `  // 4) the live rounds
`],
[`  const q = {};
  for (let i = 0; i < watch.length; i += 90) {
    const j = await cGet(KAPI + "/markets?limit=100&tickers=" + watch.slice(i, i + 90).map((w) => w.tk).join(","));
    for (const m of (j && j.markets) || []) q[m.ticker] = m;
  }
`, ``],
[`  // 5) every fighter on every strike
`, `  // 4c) 3.0: the live order books and the coins' prices, asked for at the same moment, so no strategy ever compares an old price with a new one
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
`],
['const pu = spot[coin] && S.vol[coin] ? model(spot[coin], S.vol[coin].v, w, left) : null;', 'const pu = spot[coin] && S.vol[coin] ? model(spot[coin] + gapSeen(S, coin, w), S.vol[coin].v, w, left) : null;'],
['// one look at every market\n', `// 3.0: Kalshi settles on its own coin price, which runs a little off Coinbase's (XRP most). What it was before each of the last 8 rounds: Kalshi's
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
`],
['for (const sr of due.slice(0, urgent ? 4 : 1)) await discover(S, sr, now);', 'if (due.length) for (const sr of (await rounds(S, due, now)).slice(0, urgent ? 4 : 1)) await discover(S, sr, now);'],
['return !u || (u.close && now > u.close - 30) ||', 'return !u || (u.close && now >= u.close) ||'],
['.filter((sr) => !S.u[sr.s] || (S.u[sr.s].close && now > S.u[sr.s].close - 30)).length', '.filter((sr) => !S.u[sr.s] || !(S.u[sr.s].mk || []).length || now >= S.u[sr.s].close).length'],
['const coin = w.sr.coin, kind = w.sr.kind, left = w.close - now, ya = cnt(m.yes_ask_dollars), yb = cnt(m.yes_bid_dollars), na = cnt(m.no_ask_dollars), nb = cnt(m.no_bid_dollars), tk = w.tk;', 'const coin = w.sr.coin, kind = w.sr.kind, left = w.close - now, stake = S.cs[coin].stake, ya = up1(100 - m.n[0][0]), yb = dn1(m.y[0][0]), na = up1(100 - m.y[0][0]), nb = dn1(m.n[0][0]), tk = w.tk;'],
[`      if (o && exitOf(R[id], o, yb, nb, left, now, pu)) { M.open = M.open.filter((x) => x !== o); record(M, o, now); ch = true; } }`, `      const b = o ? dn1(sellAt(m, o.side, o.n)) : null, how = b == null ? null : exitOf(R[id], o, b, b, left, now, pu); if (how) EX.push({ M, o, how, tk }); }   // the bid for all of its contracts, not just the first`],
['const sides = [{ side: "YES", ask: ya, fair:', 'const sides = [{ side: "YES", ask: askFor(m, "YES", stake), fair:'],
['{ side: "NO", ask: na, fair:', '{ side: "NO", ask: askFor(m, "NO", stake), fair:'],
[`    const stake = S.cs[coin].stake;
    for (const id of buyers) {`, `    for (const id of buyers) {`],
[`      const px = s.ask / 100;
      M.open.push({ tk, ev: w.ev, coin, kind, sub: w.sub, side: s.side, ask: s.ask, px, n: Math.max(1, Math.floor(stake / px)), fair: Math.round(s.fair), t: Math.round(now), close: w.close, dir: d });
      M.seen[tk] = w.close; ch = true;
    }
  }
`, `      M.seen[tk] = w.close;   // decided. What it really pays is read a second later, below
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
`],
];
export const REST3 = [
['async function run(env, src) {', 'async function run(env, src, tell) {'],
[RUN_OLD, RUN_NEW],
[`// the scoreboard, per coin: PROVEN (passed its trial there), BENCHED, STRONG (20+ trades, 60%+ won, up), WEAK (losing), NEW (<10)
function badge(P, pf) {
  const a = P.a; if (pf && pf.res === "P") return "proven"; if (P.bench) return "bench"; if (a.n < 10) return "new";
  if (a.tot < 0) return "weak"; if (a.n >= 20 && a.w / a.n >= 0.6) return "strong"; return "ok";
}`, `// the scoreboard, per coin: PROVEN (passed its trial there and still making money since), BENCHED, STRONG (50+ trades, up by more than one standard error), WEAK (losing), NEW (<10)
const holds = (a, pf) => { if (!pf || pf.res !== "P" || !(a.tot > 0)) return false; const x = partOf(a, pf); return x.t > 0 && x.m > x.se; };
function badge(P, pf) {
  const a = P.a; if (holds(a, pf)) return "proven"; if (P.bench) return "bench"; if (a.n < 10) return "new";
  if (a.tot < 0) return "weak"; const x = partOf(a); if (a.n >= 50 && x.m > x.se) return "strong"; return "ok";
}`],
['  return { build: BUILD, since: S.since, beat:', '  return { build: BUILD, real: 1, since: S.since, fills: S.fills || 0, miss: S.miss || 0, beat:'],
['    evo: { born: S.born || 0,', '    evo: { proofN: EVO.proofN, born: S.born || 0,'],
[`  // 1.7: EVERY 🔥 Best-edge version that is 🏁 PROVEN or 💪 STRONG on a coin (not just the top one), so real money can tail all of their calls.
  // PROVEN = passed its 30-trade trial there, still up, not benched. STRONG = 20+ trades there, 60%+ won, up, not benched, didn't fail its trial,
  // and within 20% of its best-ever profit there (not cooling off). A version drops out the moment that stops being true.`, `  // 3.0: every strategy that is 🏁 PROVEN on a coin at live order-book prices, whatever family it's from. "Strong" isn't enough any more: out of
  // 2,000 strategy-and-coin pairs, a lot look strong by luck alone. A strategy drops out the moment it stops making money.`],
['if (!C || !M || S.dead[id] || C.f !== "val") continue;', 'if (!C || !M || S.dead[id]) continue;'],
[`      const proven = !!(pf && pf.res === "P"), strong = !(pf && pf.res === "F") && a.n >= 20 && a.w / a.n >= 0.6 && a.tot >= 0.8 * (a.pk || a.tot);
      if (!proven && !strong) continue;`, `      if (!holds(a, pf)) continue;`],
['how: proven ? "proven" : "strong",', 'how: "proven",'],
['const out = { now, beat: S.beat || 0, build: BUILD, all: 1,', 'const out = { now, beat: S.beat || 0, build: BUILD, real: 1, all: 1,'],
['  async scheduled(event, env, ctx) { ctx.waitUntil(run(env).catch(', '  async scheduled(event, env, ctx, tell) { ctx.waitUntil(run(env, "", tell).catch('],
// ---- the old page's words
['+"/30"):"")+(k&&x.bench', '+"/150"):"")+(k&&x.bench'],
['" "+y.trial+"/30":"")', '" "+y.trial+"/150":"")'],
['kept winning 30 fresh trades', 'needs 150 fresh winning trades'],
];
