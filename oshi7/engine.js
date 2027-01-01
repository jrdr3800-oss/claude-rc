// ===================== 7.0 POLYMARKET ENGINE · PAPER ONLY =====================
// Runs beside her Kalshi engine, in the quiet part after each of her looks: one request at a time, its own storage key, every problem swallowed. It can't slow her down or change a Kalshi call.
// There is no key, no login and no order code for Polymarket here. It reads public prices and keeps a paper record.
// The rule: buy a side when Kalshi's price says it's worth at least 2¢ more than Polymarket asks, after Polymarket's fee. One paper trade per coin per round. Not on XRP (Polymarket rounds XRP differently, so it isn't the same bet).
// Old minute-by-minute prices, Dec 18 2026 to Jan 1 2027 (BTC, ETH, SOL): 212 buys won 63% and needed 55%, up in both weeks. Every other rule tried there lost or broke even, also odds worked out from the official index.
// Old prices can't show if the price was still there a moment later, so it is scored two ways, apart:
//   value  only counts when the price is still there on the next look, 2 seconds later
//   fast   bought the moment it shows. Tells us how much speed is worth
const PM7 = { ver: "P1", base: "https://gateway.polymarket.us/v1", fee: 0.0695, stake: 5, edge: 0.02, lo: 0.2, hi: 0.9, maxLeft: 600, minLeft: 60, need: 200, keep: 600, maxReq: 90 };
const PM7C = ["BTC", "ETH", "SOL", "XRP"], PM7PRE = { BTC: "cpc", ETH: "cpceth", SOL: "cpcsol", XRP: "cpcxrp" };
const pm7Slug = (c, w) => PM7PRE[c] + "-" + c.toLowerCase() + "-updown-15m-" + new Date(w * 1000).toISOString().slice(0, 16).replace("T", "-").replace(":", "") + "z";   // w = when the round starts
const pm7Fee = (p) => PM7.fee * p * (1 - p);   // what Polymarket charges per contract when a program trades. By hand in their app it's higher (0.11 instead of 0.0695)
const r27 = (x) => Math.round(x * 100) / 100, r47 = (x) => Math.round(x * 1e4) / 1e4;
// how likely UP is, from the index itself. ret = last five one-minute moves. The finish is the average of the last 60 seconds, so there is a little less time to move than the clock says
function pm7Odds(px, K, ret, left) {
  if (!(px > 0) || !(K > 0) || !ret || ret.length < 5) return null;
  const s = Math.max(Math.sqrt(ret.reduce((a, r) => a + r * r, 0) / ret.length), 3e-5), m = Math.sqrt(Math.max(left / 60 - 2 / 3, 1 / 3));
  return Math.max(0.01, Math.min(0.99, cdf(Math.log(px / K) / (s * m))));
}
function pm7Quote(j) {
  const m = j && j.market; if (!m) return null; const T = m.assetPriceTerms || {}, v = (x) => { const n = x && x.value != null ? +x.value : NaN; return n > 0 && n < 1 ? n : null; }, k = (x) => (x && +x.value > 0 ? +x.value : null);
  let up = null; if (/RESOLVED/.test(m.status || "")) { try { const a = JSON.parse(m.outcomePrices || "[]"); if (a.length === 2 && +a[0] + +a[1] === 1 && (+a[0] === 1 || +a[0] === 0)) up = +a[0] === 1; } catch (e) {} }
  return { bid: v(m.bestBidQuote), ask: v(m.bestAskQuote), K: k(T.priceToBeat), end: k(T.settlementPrice), up, open: /OPEN/.test(m.status || "") };
}
const pm7Cost = (q, side) => (side === "UP" ? q.ask : q.bid == null ? null : r47(1 - q.bid)), pm7Sell = (q, side) => (side === "UP" ? q.bid : q.ask == null ? null : r47(1 - q.ask));
const pm7Blank = () => ({ rev: 0, beat: 0, ver: PM7.ver, open: [], trades: [], rej: [], scan: [], last: {}, her: {}, roll: {}, err: null, fails: 0 });
let PM7S = null, PM7KV = null, PM7P = null, PM7K = 0, PM7N = 0, PM7ON = true, PM7I = null, PM7W = [], PM7G = {}, PM7RUN = false;
const pm7Ids = new Set();
async function pm7Get(path, dead) {
  if (PM7N >= PM7.maxReq) return null; const ms = Math.min(1500, dead - Date.now()); if (ms < 150) return null; PM7N++;
  try { const r = await fetch(PM7.base + path, { headers: UA, signal: AbortSignal.timeout(ms) }); if (!r.ok) { if (r.body) r.body.cancel().catch(() => {}); if (r.status !== 404) pm7Bad("Polymarket answered " + r.status); return null; } const j = await r.json(); PM7S.fails = 0; PM7S.err = null; PM7S.ok = Math.round(Date.now() / 1000); return j; }
  catch (e) { pm7Bad(/time|abort/i.test(String(e)) ? "Polymarket was too slow" : "Couldn't reach Polymarket"); return null; }
}
function pm7Bad(m) { PM7S.fails = (PM7S.fails || 0) + 1; if (PM7S.fails >= 5) PM7S.err = m; }
async function pm7Load(env) {
  PM7N = 0; PM7K = 0; PM7W = []; PM7RUN = false; PM7P = null;   // a request that was still waiting when the last minute ended never finishes on Cloudflare, so start clean
  try { const [z, c] = await Promise.all([env.OSHI.get("pm7", "json"), env.OSHI.get("pm7cfg", "json")]); PM7ON = !(c && c.on === false);
    if (!(PM7S && PM7KV === env.OSHI && (PM7S.rev || 0) >= ((z && z.rev) || 0))) PM7S = Object.assign(pm7Blank(), z || {}); PM7KV = env.OSHI;
    pm7Ids.clear(); for (const t of PM7S.open.concat(PM7S.trades.slice(-300))) pm7Ids.add(t.id); PM7RUN = true; if ((Date.now() / 1000) % 900 < 65) await pm7Back(env); } catch (e) { PM7RUN = false; }
}
// each paper buy is also saved on its own. Once a round, one that is missing from the record (a server read an old copy) is put back, so no trade is ever lost
async function pm7Back(env) { try { const l = await env.OSHI.list({ prefix: "pm7o:" }); for (const k of (l && l.keys) || []) { const id = k.name.slice(5); if (pm7Ids.has(id)) continue; const t = await env.OSHI.get(k.name, "json"); if (t && t.id === id && t.n > 0 && t.w > 0 && !pm7Ids.has(id)) { pm7Ids.add(id); PM7S.open.push(t); } } } catch (e) {} }
// called right after each of her looks. Never waited for
function pm7Kick(env, d, next) { if (!PM7RUN || PM7P) return; const k = PM7K++, me = PM7P = pm7Step(env, d, k, Math.max(next - 120, Date.now() + 700)).catch(() => {}).then(() => { if (PM7P === me) PM7P = null; }); }
async function pm7Step(env, d, k, dead) {
  const P = PM7S, now = Date.now() / 1000, w = Math.floor(now / 900) * 900, left = w + 900 - now;
  for (const c of PM7C) { const L = d.last && d.last[c]; if (L) P.her[c] = { t: L.t, why: L.why, left: L.left, side: L.side, ps: L.ps, ask: L.ask, tk: L.tk, tier: L.tier }; }
  // 1. finished rounds: pay out on Polymarket's own result
  const due = P.open.find((t) => now > t.w + 912 && now > (t.nx || 0)); if (due) { due.nx = now + 9; const q = pm7Quote(await pm7Get("/market/slug/" + due.tk, dead)); if (q && q.up != null) for (const t of P.open.filter((x) => x.tk === due.tk)) pm7Settle(P, t, q); else if (now > due.w + 7 * 3600) for (const t of P.open.filter((x) => x.tk === due.tk)) { P.open.splice(P.open.indexOf(t), 1); pm7No(P, t, "No result from Polymarket after 6 hours, left out"); } }
  // 2. the official index, for all four coins in one request
  if (left < 606 && left > 55 && !(PM7I && now - PM7I.t < (left < 300 ? 5 : 9))) { const a = Math.floor(now), j = await pm7Get("/asset-prices/history?" + PM7C.map((c) => "assets=crypto:" + c.toLowerCase()).join("&") + "&from=" + (a - 480) + "&to=" + (a + 1) + "&bucket=ASSET_PRICE_BUCKET_1M", dead); if (j && Array.isArray(j.series)) { const o = { t: now }; for (const s of j.series) { const C = (s.candles || []).map((x) => [+x.timestamp, +x.close]).filter((x) => x[1] > 0).sort((x, y) => x[0] - y[0]), n = C.length; if (n < 7 || now - C[n - 1][0] > 75) continue; const F = C.slice(0, n - 1).slice(-6), r = []; for (let i = 1; i < F.length; i++) r.push(Math.log(F[i][1] / F[i - 1][1])); o[String(s.asset && s.asset.symbol).toUpperCase()] = { px: C[n - 1][1], r }; } PM7I = o; } }
  // 3. live prices, two coins a look. A trade that is waiting to be checked goes first
  const W = PM7W.filter((x) => x.w === w); PM7W = []; const pair = W.length ? [...new Set(W.map((x) => x.c))] : k % 2 ? ["ETH", "XRP"] : ["BTC", "SOL"];
  for (const c of pair) {
    const tk = pm7Slug(c, w); let q = pm7Quote(await pm7Get("/market/slug/" + tk, dead)), t = Date.now() / 1000, lf = w + 900 - t; if (!q || !q.open || lf < 5) continue;
    const z = d.last && d.last[c], kOk = !!z && z.yes > 0 && z.no > 0 && t - z.t < 3.5 && Math.abs(z.left - lf) < 8; let ku = kOk ? z.yes : null, kd = kOk ? z.no : null;
    const was = W.find((x) => x.c === c), seen = ["u", "d"].some((g) => PM7G[c + g] && t - PM7G[c + g] < 12); let sure = false;
    // her Kalshi price is from the start of her look, about a second older than Polymarket's. In a fast move that alone looks like a gap, so anything that looks good is read again on both apps at the same moment, and only that counts
    if (kOk && c !== "XRP" && (was || seen || pm7Looks(q, ku, kd))) { const [a, b] = await Promise.all([pm7Kal(c, dead), pm7Get("/market/slug/" + tk, dead)]), y = pm7Quote(b); if (!a || !y || !y.open || a.closeAt !== w + 900 || !(a.ya > 0) || !(a.na > 0) || Math.abs(a.t - Date.now()) > 1500) continue; q = y; ku = a.ya; kd = a.na; t = Date.now() / 1000; lf = w + 900 - t; sure = true; }
    P.last[c] = { t: Math.round(t), tk, w, left: Math.round(lf), up: pm7Cost(q, "UP"), dn: pm7Cost(q, "DOWN"), K: q.K, ku, kd };
    for (const o of P.open) if (o.tk === tk) { const b = pm7Sell(q, o.side); if (b != null) { o.lo = o.lo == null ? b : Math.min(o.lo, b); o.hi = o.hi == null ? b : Math.max(o.hi, b); for (const [f, s] of [["b3", 180], ["b2", 120], ["b1", 60]]) if (lf <= s && o[f] == null) o[f] = b; } }
    if (kOk && c !== "XRP") pm7Scan(P, c, q, ku / 100, kd / 100, t, sure);
    if (!PM7ON || lf > PM7.maxLeft || lf < PM7.minLeft) continue;
    const I = PM7I && t - PM7I.t < 14 ? PM7I[c] : null, odds = I ? pm7Odds(I.px, q.K, I.r, lf) : null, fair = kOk && c !== "XRP" && ku + kd <= 105 ? (ku + 100 - kd) / 200 : null;   // the middle of Kalshi's price
    P.last[c].fv = fair; P.last[c].fi = odds == null ? null : r47(odds); if (I) P.last[c].px = I.px; if (fair == null || !sure) continue;
    const E = ["UP", "DOWN"].map((side) => { const cost = pm7Cost(q, side), f = side === "UP" ? fair : 1 - fair; return cost == null ? null : { side, cost, f, e: f - cost - pm7Fee(cost) }; }).filter((x) => x && x.cost >= PM7.lo && x.cost <= PM7.hi).sort((a, b) => b.e - a.e)[0];
    if (!E || E.e < PM7.edge) { if (was) pm7No(P, { s: "value", c, side: was.side, tk, px: was.cost }, "The price was gone 2 seconds later"); continue; }
    const o = { c, side: E.side, tk, w, fair: r47(E.f), edge: r47(E.e), left: Math.round(lf), K: q.K, px0: I ? I.px : null, fi: P.last[c].fi, ku, kd };   // fi = UP's odds from the official index, saved to study, not used
    if (was && was.side === E.side) { if (!pm7Ids.has(tk + "|value")) await pm7Open(env, P, { id: tk + "|value", s: "value", ...o }, E.cost, dead); continue; }
    if (!pm7Ids.has(tk + "|value")) PM7W.push({ c, w, side: E.side, cost: E.cost });   // it has to still be there on the next look
    if (!pm7Ids.has(tk + "|fast")) await pm7Open(env, P, { id: tk + "|fast", s: "fast", ...o }, E.cost, dead);
  }
}
const pm7Save = (k, p) => 1 - k - p - 0.07 * k * (1 - k) - pm7Fee(p);   // what buying both sides leaves of the $1, after both fees
function pm7Looks(q, ku, kd) { const u = pm7Cost(q, "UP"), n = pm7Cost(q, "DOWN"), f = (ku + 100 - kd) / 200; return (u != null && (f - u - pm7Fee(u) >= PM7.edge - 0.005 || pm7Save(kd / 100, u) > 0)) || (n != null && (1 - f - n - pm7Fee(n) >= PM7.edge - 0.005 || pm7Save(ku / 100, n) > 0)); }
async function pm7Kal(c, dead) { const ms = Math.min(1500, dead - Date.now()); if (ms < 150 || PM7N >= PM7.maxReq) return null; PM7N++; try { const k = await k7(c, AbortSignal.timeout(ms)); return k && k.live ? k : null; } catch (e) { return null; } }
async function pm7Open(env, P, o, cost, dead) {
  const j = await pm7Get("/markets/" + o.tk + "/book", dead), m = j && j.marketData; if (!m) { pm7No(P, { ...o, px: cost }, "Couldn't read how many are for sale"); return; }
  const age = (Date.now() - Date.parse(m.transactTime)) / 1000, L = (o.side === "UP" ? m.offers : m.bids || []) || [], rows = L.map((x) => [o.side === "UP" ? +(x.px && x.px.value) : r47(1 - +(x.px && x.px.value)), +x.qty]).filter((x) => x[0] > 0 && x[1] > 0), n = Math.floor(PM7.stake / (cost + pm7Fee(cost)));
  if (!(age < 45)) { pm7No(P, { ...o, px: cost }, "The list of sellers was too old"); return; }
  const at = rows.filter((x) => x[0] <= cost + 1e-9).reduce((a, x) => a + x[1], 0), near = rows.filter((x) => x[0] <= cost + 0.0101).reduce((a, x) => a + x[1], 0);
  if (near < n * 2) { pm7No(P, { ...o, px: cost }, "Not enough for sale at that price"); return; }
  const px = at >= n ? cost : r47(cost + 0.01), t = Math.round(Date.now() / 1000), T = { ...o, n, px, fee: r27(n * pm7Fee(px)), t, ver: PM7.ver, size: Math.round(near) };   // too few at the best price: pays a cent more, like a real order would
  try { if (await env.OSHI.get("pm7o:" + o.id)) { pm7Ids.add(o.id); return; } await env.OSHI.put("pm7o:" + o.id, JSON.stringify(T), { expirationTtl: 21600 }); } catch (e) {}   // another server already took this one
  pm7Ids.add(o.id); P.open.push(T);
}
function pm7Settle(P, t, q) {
  const won = q.up === (t.side === "UP"), pnl = r27((won ? t.n : 0) - t.n * t.px - t.fee); P.open.splice(P.open.indexOf(t), 1); delete t.nx; P.trades.push({ ...t, won, pnl, end: q.end });
  while (P.trades.length > PM7.keep) { const x = P.trades.shift(), r = P.roll[x.s] = P.roll[x.s] || { n: 0, won: 0, pnl: 0, cost: 0 }; r.n++; r.won += x.won ? 1 : 0; r.pnl = r27(r.pnl + x.pnl); r.cost = r27(r.cost + x.n * x.px + x.fee); }
}
function pm7No(P, o, why) { P.rej.push({ t: Math.round(Date.now() / 1000), s: o.s, c: o.c, side: o.side, px: o.px, tk: o.tk, why }); if (P.rej.length > 60) P.rej = P.rej.slice(-60); }
// both apps at once: UP on one and DOWN on the other always pays $1. Counts how often that costs under $1 after both fees, and how often it's still there on the next look
function pm7Scan(P, c, q, ku, kd, t, sure) {
  const day = new Date(t * 1000 - 18e6).toISOString().slice(0, 10); let S = P.scan[P.scan.length - 1]; if (!S || S.d !== day) { S = { d: day, looks: 0, gaps: 0, big: 0, still: 0, again: 0, best: 0 }; P.scan.push(S); if (P.scan.length > 30) P.scan.shift(); }
  for (const [id, a, b] of [["u", ku, pm7Cost(q, "DOWN")], ["d", kd, pm7Cost(q, "UP")]]) { if (!(a > 0 && a < 1) || b == null) continue; const save = sure ? pm7Save(a, b) : 0, g = c + id, was = PM7G[g]; S.looks++;
    if (was && t - was < 12) { S.again++; if (save > 0) S.still++; } if (save > 0) { S.gaps++; if (save > 0.01) S.big++; if (save > S.best) S.best = r47(save); PM7G[g] = t; } else delete PM7G[g]; }
}
async function pm7End(env) {
  if (!PM7RUN || !PM7S) return; if (PM7P) await Promise.race([PM7P, sleep(1500)]); PM7RUN = false; const P = PM7S; P.rev = (P.rev || 0) + 1; P.beat = Math.round(Date.now() / 1000); P.ver = PM7.ver; P.req = PM7N;
  await Promise.race([env.OSHI.put("pm7", JSON.stringify(P)), sleep(2500)]);
}
// what the app reads. The switch only turns paper trading on Polymarket on or off, and needs the phone's key
async function pm7Handler(req, url, env) {
  if (!env || !env.OSHI) return json({ error: "no KV" }, 503);
  if (req.method === "POST") { if (!cOrigin(req, url)) return json({ error: "forbidden" }, 403); if (!(await canEdit(env, req, null))) return json({ error: "locked", needTok: true }, 403); const b = await req.json().catch(() => null); if (!b || typeof b.on !== "boolean") return json({ error: "bad request" }, 400); await env.OSHI.put("pm7cfg", JSON.stringify({ on: b.on })); return json({ ok: true, on: b.on }); }
  const [z, c] = await Promise.all([env.OSHI.get("pm7", "json"), env.OSHI.get("pm7cfg", "json")]), P = Object.assign(pm7Blank(), z || {});
  return json({ build: BUILD, now: Date.now() / 1000, on: !(c && c.on === false), need: PM7.need, rule: PM7, ...P });
}
// Kalshi's live price with the list of buyers and sellers, for the app's Kalshi and Scanner screens
async function k7(coin, signal) {
  const now = Date.now(), cl = Math.ceil((now + 1) / 9e5) * 9e5; let m = MKT_META[coin + cl], j = null;
  if (!m) { const r = await kMarketsRes(coin), x = r.ok ? await r.json() : null; m = ((x && x.markets) || []).filter((y) => Date.parse(y.close_time) > now).sort((a, b) => Date.parse(a.close_time) - Date.parse(b.close_time))[0]; if (!m) return null; }
  try { const r = await fetch("https://api.elections.kalshi.com/trade-api/v2/markets/" + encodeURIComponent(m.ticker) + "/orderbook?depth=10", { headers: UA, signal: signal || AbortSignal.timeout(5000) }); if (r.ok) j = await r.json(); } catch (e) {}
  const o = j && (j.orderbook_fp || j.orderbook); if (!o) return null; const x = bookOverlay(m, j), g = (a) => { const M = new Map(); for (const z of a || []) { const c = Math.round(parseFloat(z[0]) * (String(z[0]).includes(".") ? 1000 : 10)) / 10, n = parseFloat(z[1]); if (c > 0 && n > 0) M.set(c, (M.get(c) || 0) + n); } return [...M].sort((a, b) => b[0] - a[0]).map((y) => [y[0], Math.round(y[1])]).filter((y) => y[1] > 0).slice(0, 8); };   // under 10¢ and over 90¢ Kalshi trades in tenths of a cent
  const ub = g(o.yes_dollars || o.yes), db = g(o.no_dollars || o.no), up = (a) => (a.length ? Math.round(1000 - a[0][0] * 10) / 10 : null);
  return { ticker: m.ticker, target: +m.floor_strike || null, yes: ask(x, "yes"), no: ask(x, "no"), yb: bidOf(x, "yes"), nb: bidOf(x, "no"), ya: up(db), na: up(ub), ub, db, closeAt: Date.parse(m.close_time) / 1000, live: 1, t: Date.now() };
}
const K7C = {}; async function k7Now(c) { const z = K7C[c]; if (z && Date.now() - z.t < 500 && z.closeAt * 1000 > Date.now()) return z; const v = await k7(c); if (v) K7C[c] = v; return v; }   // several phones at once share one answer
