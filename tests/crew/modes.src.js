// ---- MODES: new ideas on paper, at Kalshi's live order book. Nothing here can place an order.
// A buy counts only if the price is still there about 3 seconds later. "Proven" needs 200+ trades, clearly ahead, and both halves in profit.
const MD_ALL = {
  str: ["Strict", "Oshi's own calls, filtered. It buys only when the real price is 60-90¢ and has climbed 5¢ or more since the minute before her call. It cashes out at 90¢ or better."],
  evr: ["Every call", "The same thing with no filter, so you can see if Strict is really helping."],
  stt: ["📏 Straight start", "15-minute rounds. If the first 5 minutes go in a straight line instead of chopping, it buys the side in front and holds. Choppy start? It stays out."],
  net: ["🕸 Network", "Hourly markets like \"BTC above $45,000\". Buys the side that's already ahead at 83-91¢, with 15 to 45 minutes left, and holds."],
  dip: ["🪂 Dip buys", "Same hourly markets. When a side that was 85¢ or more drops to 55-75¢, it buys the dip and holds."],
  sig: ["📐 Chart signals", "15-minute rounds. Waits for a double bottom or double top on the 1-minute candles, then buys the breakout under 80¢."],
  ada: ["🧬 Adapt", "15-minute rounds. Buys only when the last 5 and 15 minutes, the buyers and the target all point the same way, at 40-80¢."] };
let MDM = null, MDR = 0;
// double bottom: two lows at about the same price with a bounce between them, and the price just broke above that bounce. Double top is the mirror
function twoTaps(k) {
  const n = k.length; if (n < 25) return 0; const w = k.slice(-25), avg = w.reduce((a, x) => a + x.h - x.l, 0) / w.length;
  for (const d of [1, -1]) { const lo = (x) => d > 0 ? x.l : -x.h, hi = (x) => d > 0 ? x.h : -x.l, c = (x) => d * x.c, S = [];
    for (let i = 2; i < w.length - 2; i++) if (lo(w[i]) < lo(w[i - 1]) && lo(w[i]) <= lo(w[i + 1]) && lo(w[i]) < lo(w[i - 2]) && lo(w[i]) <= lo(w[i + 2])) S.push(i);
    if (S.length < 2) continue; const [a, b] = S.slice(-2); if (b - a < 4 || Math.abs(lo(w[a]) - lo(w[b])) > avg * 0.8) continue;
    const neck = Math.max(...w.slice(a, b + 1).map(hi)); if (neck - Math.max(lo(w[a]), lo(w[b])) < avg * 1.5) continue; const L = w.length - 1; if (c(w[L]) > neck && c(w[L - 2]) <= neck) return d; }
  return 0;
}
function mdBoard(s) {
  const tm = {}; for (const k in s.done) add((tm[s.done[k].d] ??= {}), s.done[k]); const D = { ...s.days, ...tm }, ds = Object.keys(D).sort();
  return Object.keys(MD_ALL).map((id) => { const L = ds.flatMap((d) => Object.entries(D[d]).filter(([k]) => k.startsWith(id + "|")).map(([k, g]) => [k.split("|")[1], g])), t = L.reduce((a, [, g]) => a.map((v, i) => v + g[i]), [0, 0, 0, 0, 0, 0]);
    let h = [0, 0], n = 0; for (const [, g] of L) { h[n + g[3] / 2 < t[3] / 2 ? 0 : 1] += g[4]; n += g[3]; }
    const N = t[3], mu = N ? t[4] / N : 0, se = N > 1 ? Math.sqrt(Math.max(0, t[5] / N - mu * mu) / N) : 0, coin = {}; for (const [c, g] of L) { const x = (coin[c] ??= [0, 0]); x[0] += g[3]; x[1] += g[4] / 100 * QTY; }
    return { id, n: N, w: t[1], pnl: Math.round(t[4] / 100 * QTY * 100) / 100, avg: Math.round(mu * 10) / 10, need: N ? Math.round((t[1] / N * 100 - mu) * 10) / 10 : null, coin, st: N >= 200 && mu > 3.3 * se && h[0] > 0 && h[1] > 0 ? "pass" : N >= 100 && mu + 2 * se < 0 ? "out" : N < 50 ? "new" : N < 200 ? "look" : "unproven" }; });
}
const mdRead = async (kv) => join(parse(await kv.get("md0")), parse(await kv.get("md1")));
async function modeRun(env, T = { now: () => Date.now() / 1000, sleep: (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const kv = labKV(env); if (!kv) return null; const t0 = T.now(); if (t0 >= MDR && t0 - MDR < 30) return null; MDR = t0; const slot = Math.floor(t0 / 60) % 2;
  let s = join(await mdRead(kv), MDM), fail = null; if (!s.since) s.since = t0; const note = (e) => { fail = String(e.message || e).slice(0, 80); }, want = [];
  await T.sleep(9000); // starts after the Lab and the alerts, so they never ask Kalshi all at once
  const bought = (id, c, cl) => [s.open, s.done].some((o) => Object.values(o).some((t) => t.s === id && t.c === c && t.cl === cl));
  // look at the real order book, wait, look again: that second price is what it pays
  const px = async (w) => { try { const b = await book(w.tk); return w.sd === "UP" ? b.ya : b.na; } catch (e) { note(e); return null; } };
  const enter = async (W) => { if (!W.length) return; const read = async () => { const tk = [...new Set(W.map((w) => w.tk + "|" + w.sd))], v = await Promise.all(tk.map((k) => px({ tk: k.split("|")[0], sd: k.split("|")[1] }))); return W.map((w) => v[tk.indexOf(w.tk + "|" + w.sd)]); }, one = await read(); await T.sleep(3000); const two = await read(), now = T.now();
    W.forEach((w, i) => { const a = one[i], f = two[i]; if (a == null || f == null || a < w.lo || a > w.hi || f > a + 2 || w.cl - now < 60) return; s.open[w.id + "|" + w.tk + "|" + w.sd] = { s: w.id, c: w.c, tk: w.tk, cl: w.cl, sd: w.sd, a, f, t: Math.round(now), ...(w.k ? { k: w.k } : {}) }; }); };
  // Strict: her calls from the minute that just ended, at the price a person can get now. First in line, because these prices move fast
  { const mn = Math.floor(T.now() / 60) * 60, lt = (900 - mn % 900) / 60, mine = Object.keys(s.open).filter((k) => (s.open[k].s === "str" || s.open[k].s === "evr") && s.open[k].cl - T.now() > 20);
    const cash = async () => { if (!mine.length) return; const m = [...new Set(mine.map((k) => s.open[k].tk + "|" + s.open[k].sd))], bid = async () => Promise.all(m.map(async (k) => { try { const b = await book(k.split("|")[0]); return k.endsWith("|UP") ? b.yb : b.nb; } catch (e) { note(e); return null; } })), one = await bid(); if (!one.some((b) => b >= 90)) return; await T.sleep(3000); const two = await bid();
      for (const k of mine) { const t = s.open[k], i = m.indexOf(t.tk + "|" + t.sd); if (!(one[i] >= 90 && two[i] >= 90)) continue; const x = two[i], d = { s: t.s, c: t.c, sd: t.sd, a: t.a, f: t.f, x, d: dayOf(t.cl), cl: t.cl }; d.w = gain(d, d.f) > 0 ? 1 : 0; s.done[k] = d; delete s.open[k]; } };
    const pick = async () => { if (lt > 12 || lt < 2) return; try { const db = await cached("dbs", 6000, 6000, async () => shape(await bot(env, "/api/db"))), L = db.open.filter((o) => o.ts >= mn - 60 && o.ts < mn && o.closeAt > mn && COINS.includes(o.coin) && !bought("evr", o.coin, o.closeAt)); if (!L.length) return;
      const ask = () => jget(`${KA}/markets/candlesticks?market_tickers=${[...new Set(L.map((o) => o.ticker))].join(",")}&start_ts=${mn - 180}&end_ts=${mn}&period_interval=1`), was = {}; for (const m of (await ask().catch(async (e) => { if (!/429/.test(e.message)) throw e; await T.sleep(2000); return ask(); })).markets || []) was[m.market_ticker || m.ticker] = (m.candlesticks || []).find((k) => k.end_period_ts === mn - 60);
      await enter(L.flatMap((o) => { const w = { c: o.coin, tk: o.ticker, cl: o.closeAt, sd: o.side }, k = was[o.ticker], p = !k ? NaN : o.side === "UP" ? Math.round(+k.yes_ask.close_dollars * 100) : 100 - Math.round(+k.yes_bid.close_dollars * 100); return [{ ...w, id: "evr", lo: 1, hi: 99 }, ...(p > 0 ? [{ ...w, id: "str", lo: Math.max(60, p + 5), hi: 90 }] : [])]; })); } catch (e) { note(e); } };
    await Promise.all([cash(), pick()]); }
  const hcl = Math.ceil((t0 + 1) / 3600) * 3600, hl = (hcl - T.now()) / 60;
  s.last.top = s.last.top && s.last.top.cl === hcl ? s.last.top : { cl: hcl, m: {} }; const top = s.last.top.m;
  if (hl <= 46 && hl >= 5) for (const c of COINS) { if (bought("net", c, hcl) && bought("dip", c, hcl)) continue;
    try { const go = () => jget(`${KA}/markets?series_ticker=KX${c}D&status=open&min_close_ts=${hcl - 60}&max_close_ts=${hcl + 60}&limit=1000`), M = (await go().catch(async (e) => { if (!/429/.test(e.message)) throw e; await T.sleep(2500); return go(); })).markets || []; // Kalshi busy: one more try
      for (const m of M) { const ya = Math.round(+m.yes_ask_dollars * 100), yb = Math.round(+m.yes_bid_dollars * 100); if (!(ya > 0 && ya < 100 && yb > 0)) continue;
        for (const [sd, a, b] of [["UP", ya, yb], ["DOWN", 100 - yb, 100 - ya]]) { const k = m.ticker + "|" + sd; if (b >= 85) top[k] = 1;
          if (a >= 83 && a <= 91 && a - b <= 3 && hl <= 45 && hl >= 15 && !want.some((w) => w.id === "net" && w.c === c) && !bought("net", c, hcl)) want.push({ id: "net", c, tk: m.ticker, cl: hcl, sd, lo: 83, hi: 91, k: +m.floor_strike });
          if (top[k] && a >= 55 && a <= 75 && a - b <= 4 && !want.some((w) => w.id === "dip" && w.c === c) && !bought("dip", c, hcl)) want.push({ id: "dip", c, tk: m.ticker, cl: hcl, sd, lo: 55, hi: 75, k: +m.floor_strike }); } } } catch (e) { note(e); }
    await T.sleep(1500); }
  const cl = Math.ceil((T.now() + 1) / 900) * 900, left = (cl - T.now()) / 60;
  if (left <= 11 && left >= 3) await Promise.all(COINS.map(async (c) => { const A = left <= 10 && !bought("ada", c, cl), G = left >= 4 && !bought("sig", c, cl); if (!A && !G) return;
    try { const b0 = C.get("q" + c)?.v, q = b0 && b0.ticker && Math.abs(b0.closeAt - cl) < 2 ? b0 : await cached("q" + c, 900, 3000, () => bot(env, "/api/q?coin=" + c)); /* only the market name is needed, so the last answer will do */ if (!q.ticker || Math.abs(q.closeAt - cl) > 2) return; const mn = Math.floor(T.now() / 60) * 60, k = (await tk1(c, 60, 8000)).filter((x) => x.t < mn); if (!k.length || mn - k[k.length - 1].t > 180) return;
      if (G) { const d = twoTaps(k); if (d) want.push({ id: "sig", c, tk: q.ticker, cl, sd: d > 0 ? "UP" : "DOWN", lo: 20, hi: 80 }); }
      if (A) { const p = k[k.length - 1].c, r = (n) => p / k[k.length - 1 - n].c - 1, d = Math.sign(r(5)), db = await cached("db", 45000, 60000, async () => shape(await bot(env, "/api/db"))), l = db.last[c] || {}, tg = l.tk === q.ticker && l.target ? l.target : d && Math.sign(r(15)) === d && Math.abs(r(15)) > 0.001 ? +(await jget(`${KA}/markets/${q.ticker}`)).market?.floor_strike || null : null; // her note can be a few minutes old, so ask Kalshi for the target when it's needed
        if (d && tg && Math.sign(r(15)) === d && Math.abs(r(15)) > 0.001 && Math.sign(p - tg) === d) { const P = pressure((await jget(`https://api.exchange.coinbase.com/products/${CB(c)}-USD/trades?limit=1000`)).map((x) => [Date.parse(x.time) / 1000, +x.price, +x.size, x.side === "sell"]), Date.now() / 1000); if (P && (d > 0 ? P.buy >= 60 : P.buy <= 40)) want.push({ id: "ada", c, tk: q.ticker, cl, sd: d > 0 ? "UP" : "DOWN", lo: 40, hi: 80 }); } }
    } catch (e) { note(e); } }));
  // Straight start: the first 5 finished minutes got more than half as far as they walked. Decided only in the sixth minute, same as the past test
  { const T0 = cl - 900, mn = Math.floor(T.now() / 60) * 60; if (mn === T0 + 300) await Promise.all(COINS.map(async (c) => { if (bought("stt", c, cl)) return;
    try { let k = await tk1(c, 60, 3000); if (!k.some((x) => x.t === mn - 60)) { await T.sleep(5000); k = await tk1(c, 60, 3000); } const z = k.filter((x) => x.t >= T0 && x.t < mn), b = k.find((x) => x.t === T0 - 60); if (z.length !== 5 || !b) return; const w = z.reduce((a, x) => a + x.h - x.l, 0), p = z[4].c, tg = (b.o + b.h + b.l + b.c) / 4; if (!(w > 0) || !(Math.abs(p - z[0].o) / w > 0.5) || p === tg) return;
      const b0 = C.get("q" + c)?.v, q = b0 && b0.ticker && Math.abs(b0.closeAt - cl) < 2 ? b0 : await cached("q" + c, 900, 3000, () => bot(env, "/api/q?coin=" + c)); if (!q.ticker || Math.abs(q.closeAt - cl) > 2) return; want.push({ id: "stt", c, tk: q.ticker, cl, sd: p > tg ? "UP" : "DOWN", lo: 4, hi: 96 }); } catch (e) { note(e); } })); }
  await enter(want);
  const now = T.now(), due = [...new Set(Object.values(s.open).filter((t) => t.cl + 30 < now).map((t) => t.tk))].slice(0, 12);
  await Promise.all(due.map(async (tk) => { try { const r = (await jget(`${KA}/markets/${tk}`)).market?.result; for (const k in s.open) { const t = s.open[k]; if (t.tk !== tk) continue; if (r === "yes" || r === "no") { s.done[k] = { s: t.s, c: t.c, sd: t.sd, a: t.a, f: t.f, x: null, w: (t.sd === "UP") === (r === "yes") ? 1 : 0, d: dayOf(t.cl), cl: t.cl, ...(t.k ? { k: t.k } : {}) }; delete s.open[k]; } else if (now - t.cl > 86400) delete s.open[k]; } } catch (e) { note(e); } }));
  s.beat = now; s = join(await mdRead(kv), s); fold(s, now); s.beat = now; s.fail = fail; MDM = s; await kv.put("md" + slot, JSON.stringify(s)); return s;
}
async function modeView(env) {
  const kv = labKV(env); if (!kv) return { setup: "kv" }; const s = await cached("modes", 15000, 60000, () => mdRead(kv)), now = Date.now() / 1000; if (!s.beat) return { setup: "wait" };
  const nm = (t) => ({ s: t.s, c: t.c, sd: t.sd, f: t.f, cl: t.cl, k: t.k ?? null, x: t.x ?? null });
  return { now, since: s.since, late: now - s.beat > 300, names: MD_ALL, rows: mdBoard(s), open: Object.values(s.open).filter((t) => t.s !== "evr").map((t) => ({ ...nm(t), t: t.t })), rec: Object.values(s.done).filter((t) => t.s !== "evr").sort((a, b) => b.cl - a.cl).slice(0, 40).map((t) => ({ ...nm(t), w: t.w, p: gain(t, t.f) / 100 * QTY })) };
}
