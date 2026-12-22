// ---- LAB: new coins on paper. Many strategies race; nothing here can place an order (there are no keys in this Worker) ----
const LC = { DOGE: "DOGE", NEAR: "NEAR" }, LK = Object.keys(LC), KA = "https://api.elections.kalshi.com/trade-api/v2", QTY = 10;
const Phi = (z) => { const t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989423 * Math.exp(-z * z / 2), p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - p : p; };
const fair = (x) => Phi(Math.log(x.S / x.K) / (x.sg * Math.sqrt(Math.max(0.4, x.left - 0.35))));
const val = (x, e, lo, hi, a, b, pm = 0) => { if (x.left < a || x.left > b) return null; const p = fair(x) * 100; for (const [s, q, k] of [["UP", p, x.ya], ["DOWN", 100 - p, x.na]]) if (k >= lo && k <= hi && q - k >= e && q >= pm) return s; return null; };
const dir = (x, d, lo, hi) => { if (!d) return null; const s = d > 0 ? "UP" : "DOWN", k = s === "UP" ? x.ya : x.na; return k >= lo && k <= hi ? s : null; };
const STR = {
  ult: ["💙 Oshi Ultimate rules", "62%+ sure and 10¢ cheap, 3-7 min left", (x) => val(x, 10, 40, 69, 3, 7, 62)],
  oshi: ["⚪ Oshi Classic rules", "60%+ sure and 8¢ cheap, 3-7 min left", (x) => val(x, 8, 40, 69, 3, 7, 60)],
  value: ["💎 Value any time", "8¢ cheap at 25-75¢, 2-13 min left", (x) => val(x, 8, 25, 75, 2, 13)],
  big: ["💎 Big value only", "15¢ cheap at 20-75¢, 2-13 min left", (x) => val(x, 15, 20, 75, 2, 13)],
  early: ["🌅 Early value", "8¢ cheap with 8-13 min left", (x) => val(x, 8, 25, 75, 8, 13)],
  late: ["⏱ Late value", "8¢ cheap with 2-5 min left", (x) => val(x, 8, 25, 75, 2, 5)],
  btcA: ["🟠 BTC agrees", "5¢ cheap and BTC is moving the same way", (x) => { const s = val(x, 5, 35, 69, 3, 12); return s && x.b5 != null && (s === "UP" ? x.b5 > 0.5 : x.b5 < -0.5) ? s : null; }],
  mom: ["🚀 Momentum", "Follows a strong 3-minute move", (x) => x.left < 4 || x.left > 12 ? null : Math.abs(x.r3) > 1.5 ? dir(x, x.r3, 40, 68) : null],
  stR: ["🔄 Against the streak", "3 rounds the same way, bets the other", (x) => x.left < 12 ? null : Math.abs(x.st) >= 3 ? dir(x, -x.st, 35, 60) : null],
  ultC: ["💵 Ultimate, cash out", "Ultimate rules, sells when up 35%", (x) => val(x, 10, 40, 69, 3, 7, 62), 1.35],
  flip: ["🪙 Coin flip", "Random. If a strategy can't beat this, it's nothing", (x) => x.left < 7 || x.left > 9 ? null : x.rnd < 0.5 ? "UP" : "DOWN"] };
const labKV = (env) => { const f = Object.keys(env).filter((k) => env[k] && typeof env[k] === "object" && typeof env[k].get === "function" && typeof env[k].put === "function"); const n = f.find((k) => k.trim().toUpperCase() === "LAB") || (f.length === 1 ? f[0] : null); return n ? env[n] : null; };
const fee = (a) => 7 * a / 100 * (1 - a / 100), dayOf = (t) => new Date(t * 1000).toISOString().slice(0, 10);
// profit in cents per contract, after Kalshi's fee
const gain = (t, a) => a == null ? null : t.x != null ? t.x - a - fee(t.x) - fee(a) : (t.w ? 100 - a : -a) - fee(a);
const blank = () => ({ v: 1, since: 0, beat: 0, open: {}, done: {}, days: {}, last: {}, fail: null });
const parse = (x) => { try { const j = typeof x === "string" ? JSON.parse(x) : x; return j && j.v === 1 ? { ...blank(), ...j } : null; } catch (e) { return null; } };
// two copies are written in turn and joined by trade id, so a slow KV read can't lose or double a trade
function join(a, b) {
  if (!a || !b) return a || b || blank(); const [o, n] = a.beat <= b.beat ? [a, b] : [b, a], r = { ...n, since: Math.min(o.since || n.since, n.since || o.since), days: { ...o.days, ...n.days }, done: { ...o.done, ...n.done }, open: {} };
  for (const src of [o, n]) for (const k in src.open) { const t = src.open[k], p = r.open[k]; r.open[k] = p ? { ...p, ...t, f: t.f ?? p.f, x: p.x ?? t.x } : t; }
  for (const k in r.done) { delete r.open[k]; if (r.days[r.done[k].d]) delete r.done[k]; }
  for (const k in r.open) if (r.days[dayOf(r.open[k].cl)]) delete r.open[k];
  return r;
}
const add = (m, t) => { const g = (m[t.s + "|" + t.c] ??= [0, 0, 0, 0, 0, 0]), now = gain(t, t.a), lt = gain(t, t.f); g[0]++; g[1] += t.w ? 1 : 0; g[2] += now; if (lt != null) { g[3]++; g[4] += lt; g[5] += lt * lt; } };
// finished days are folded into totals; a day is only folded once, by its date
function fold(s, now) { const by = {}; for (const k in s.done) { const t = s.done[k]; (by[t.d] ??= []).push(k); }
  for (const d in by) if (Date.parse(d + "T00:00:00Z") / 1000 + 86400 + 7200 < now) { const m = {}; for (const k of by[d]) { add(m, s.done[k]); delete s.done[k]; } for (const k in m) m[k] = m[k].map((v) => Math.round(v * 100) / 100); s.days[d] = m; } }
// [signals, wins, cents at signal price, checked, cents at the later price, squares] + the two halves of the checked trades, in time order
function board(s) {
  const tm = {}; for (const k in s.done) add((tm[s.done[k].d] ??= {}), s.done[k]); const D = { ...s.days, ...tm }, ds = Object.keys(D).sort(), R = [];
  for (const id in STR) for (const c of LK) { const k = id + "|" + c, L = ds.map((d) => D[d][k]).filter(Boolean), t = L.reduce((a, g) => a.map((v, i) => v + g[i]), [0, 0, 0, 0, 0, 0]);
    let h = [0, 0], n = 0; for (const g of L) { h[n + g[3] / 2 < t[3] / 2 ? 0 : 1] += g[4]; n += g[3]; }
    const N = t[3], mu = N ? t[4] / N : 0, se = N > 1 ? Math.sqrt(Math.max(0, t[5] / N - mu * mu) / N) : 0;
    const st = N >= 100 && mu + 2 * se < 0 ? "out" : N < 50 ? "new" : N < 200 ? "look" : N >= 400 && mu > 2.5 * se && h[0] > 0 && h[1] > 0 ? "pass" : N < 400 ? "real" : "unproven";
    R.push({ id, c, n: t[0], w: t[1], now: t[2] / 100 * QTY, chk: N, late: t[4] / 100 * QTY, avg: mu, se, st: id === "flip" ? "control" : st }); }
  return R;
}
const jget = async (u) => { const r = await fetch(u, { headers: { accept: "application/json", "user-agent": "paper-lab" }, ...lim(5000) }); if (!r.ok) { try { await r.body?.cancel(); } catch (e) {} throw new Error(new URL(u).hostname.split(".").slice(-2)[0] + " " + r.status); } return r.json(); };
const book = async (tk) => { const o = (await jget(`${KA}/markets/${tk}/orderbook`)).orderbook_fp || {}, top = (l) => (l || []).reduce((m, x) => { const p = Math.round(+x[0] * 1000) / 10; return +x[1] >= 1 && p > m ? p : m; }, 0), y = top(o.yes_dollars), n = top(o.no_dollars); return { ya: n ? Math.round((100 - n) * 10) / 10 : null, na: y ? Math.round((100 - y) * 10) / 10 : null, yb: y || null, nb: n || null }; };
const spots = async (l) => { try { return Object.fromEntries(await Promise.all(l.map(async (c) => [c, +(await jget(`https://api.exchange.coinbase.com/products/${c}-USD/ticker`)).price]))); }
  catch (e) { const P = { BTC: "XBTUSD", DOGE: "XDGUSD", NEAR: "NEARUSD" }, r = Object.entries((await jget("https://api.kraken.com/0/public/Ticker?pair=" + l.map((c) => P[c]).join(","))).result || {}), o = {}; for (const c of l) { const h = r.find(([k]) => k.includes(c === "BTC" ? "XBT" : c === "DOGE" ? "XDG" : c)); if (!h) throw e; o[c] = (+h[1].a[0] + +h[1].b[0]) / 2; } return o; } };
let MEM = null, RUN = 0;
async function labRun(env, T = { now: () => Date.now() / 1000, sleep: (ms) => new Promise((r) => setTimeout(r, ms)), rnd: Math.random }) {
  const kv = labKV(env); if (!kv) return null; const t0 = T.now(); if (t0 >= RUN && t0 - RUN < 30) return null; RUN = t0; const slot = Math.floor(t0 / 60) % 2;
  const read = async () => join(parse(await kv.get("s0")), parse(await kv.get("s1")));
  let s = join(await read(), MEM); if (!s.since) s.since = t0; let fail = null; const note = (e) => { fail = String(e.message || e).slice(0, 80); };
  const out = new Set(board(s).filter((r) => r.st === "out").map((r) => r.id + "|" + r.c)), hist = {}, mk = {}, st = {};
  await Promise.all([...LK, "BTC"].map(async (c) => { try { hist[c] = new Map((await jget(`https://api.exchange.coinbase.com/products/${c}-USD/candles?granularity=60`)).map((k) => [k[0] + 60, k[4]])); } catch (e) { note(e); } }));
  const P = (c, t) => { for (let i = 0; i < 4; i++) { const v = hist[c]?.get(t - 60 * i); if (v) return v; } return null; };
  const vol = (c, m) => { let q = 0, k = 0, p = null; for (let i = 0; i <= 45; i++) { const v = P(c, m - 60 * i); if (v && p) { q += Math.log(p / v) ** 2; k++; } p = v || p; } return k > 20 && q > 0 ? Math.sqrt(q / k) : null; };
  const ret = (c, S, m, n, sg) => { const v = P(c, m - 60 * n); return v && sg ? Math.log(S / v) / (sg * Math.sqrt(n)) : 0; };
  const market = async (c) => { const now = T.now(); if (mk[c] && mk[c].cl > now && mk[c].K > 0) return mk[c]; const m = ((await jget(`${KA}/markets?series_ticker=KX${c}15M&status=open&limit=3`)).markets || []).map((x) => ({ tk: x.ticker, cl: Date.parse(x.close_time) / 1000, K: +x.floor_strike || null })).filter((x) => x.cl > now && x.cl - now <= 905).sort((a, b) => a.cl - b.cl)[0]; mk[c] = m || null; return mk[c]; };
  const streak = async (c, cl) => { if (st[c]?.cl === cl) return st[c].n; const l = ((await jget(`${KA}/markets?series_ticker=KX${c}15M&status=settled&limit=6`)).markets || []).filter((x) => x.result === "yes" || x.result === "no").map((x) => [Date.parse(x.close_time) / 1000, x.result]).sort((a, b) => b[0] - a[0]); let n = 0; if (l[0] && l[0][0] === cl - 900) for (let i = 0; i < l.length && l[i][1] === l[0][1] && l[i][0] === cl - 900 * (i + 1); i++) n++; else return 0; st[c] = { cl, n: l[0][1] === "yes" ? n : -n }; return st[c].n; };
  for (let tick = 0; tick < 7; tick++) {
    const b0 = T.now(); let sp = null; const spP = spots([...LK, "BTC"]).then((x) => { sp = x; }, note), bk = {};
    await Promise.all([spP, ...LK.map(async (c) => { try { const m = await market(c); if (m) bk[c] = { ...(await book(m.tk)), m }; } catch (e) { note(e); } })]);
    const now = T.now(), mn = Math.round(now / 60) * 60;
    if (now - b0 < 4) for (const c of LK) { // slow answers are thrown away: an old price must never count as a fill
      const q = bk[c]; if (!q || q.m.cl <= now) continue; const left = (q.m.cl - now) / 60;
      for (const k in s.open) { const t = s.open[k]; if (t.tk !== q.m.tk) continue; // price about 10 seconds later, then cash-out
        if (t.f === undefined && now - t.t >= 5) t.f = now - t.t <= 45 ? (t.sd === "UP" ? q.ya : q.na) ?? null : null;
        const up = STR[t.s]?.[3], b = t.sd === "UP" ? q.yb : q.nb; if (up && t.f && t.x == null && b >= Math.max(t.a, t.f) * up) t.x = b; }
      const S = sp?.[c], B = sp?.BTC, sg = vol(c, mn), bs = vol("BTC", mn); s.last[c] = { tk: q.m.tk, cl: q.m.cl, K: q.m.K };
      if (!(S > 0) || !(q.m.K > 0) || !sg || !bs || q.ya == null || q.na == null || q.ya + q.na > 108) continue;
      let sk = 0; if (left >= 12) try { sk = await streak(c, q.m.cl); } catch (e) { note(e); }
      const x = { S, K: q.m.K, left, sg, ya: q.ya, na: q.na, r3: ret(c, S, mn, 3, sg), b5: ret("BTC", B, mn, 5, bs), st: sk, rnd: T.rnd() };
      for (const id in STR) { const key = id + "|" + q.m.tk; if (s.open[key] || s.done[key] || out.has(id + "|" + c)) continue; const sd = STR[id][2](x); if (sd) s.open[key] = { s: id, c, tk: q.m.tk, cl: q.m.cl, sd, a: sd === "UP" ? q.ya : q.na, t: Math.round(now) }; }
    }
    if (T.now() - t0 > 42) break; await T.sleep(Math.max(1000, 8000 - (T.now() - b0) * 1000));
  }
  const now = T.now(), due = [...new Set(Object.values(s.open).filter((t) => t.cl + 20 < now).map((t) => t.tk))].slice(0, 8);
  await Promise.all(due.map(async (tk) => { try { const r = (await jget(`${KA}/markets/${tk}`)).market?.result; for (const k in s.open) { const t = s.open[k]; if (t.tk !== tk) continue; if (r === "yes" || r === "no") { s.done[k] = { s: t.s, c: t.c, sd: t.sd, a: t.a, f: t.f ?? null, x: t.x ?? null, w: (t.sd === "UP") === (r === "yes") ? 1 : 0, d: dayOf(t.cl), cl: t.cl }; delete s.open[k]; } else if (now - t.cl > 86400) delete s.open[k]; } } catch (e) { note(e); } }));
  s = join(await read(), s); fold(s, now); s.beat = now; s.fail = fail; MEM = s; await kv.put("s" + slot, JSON.stringify(s)); return s;
}
async function labView(env) {
  const kv = labKV(env); if (!kv) return { setup: "kv" };
  const s = await cached("lab", 15000, 60000, async () => join(parse(await kv.get("s0")), parse(await kv.get("s1")))), now = Date.now() / 1000; if (!s.beat) return { setup: "cron" };
  const q = await cached("labq", 2000, 8000, async () => { const [p, ...b] = await Promise.all([spots(LK).catch(() => ({})), ...LK.map((c) => s.last[c] && s.last[c].cl > now ? book(s.last[c].tk).catch(() => null) : null)]); return Object.fromEntries(LK.map((c, i) => [c, { S: p[c] ?? null, ya: b[i]?.ya ?? null, na: b[i]?.na ?? null }])); });
  const rec = Object.values(s.done).sort((a, b) => b.cl - a.cl).filter((t) => t.s !== "flip").slice(0, 12).map((t) => ({ s: t.s, c: t.c, sd: t.sd, a: t.a, f: t.f, w: t.w, p: gain(t, t.f) == null ? null : gain(t, t.f) / 100 * QTY }));
  return { now, beat: s.beat, since: s.since, late: now - s.beat > 240, coins: Object.fromEntries(LK.map((c) => [c, { ...(s.last[c]?.cl > now ? { cl: s.last[c].cl, K: s.last[c].K } : {}), ...q[c] }])), names: Object.fromEntries(Object.entries(STR).map(([k, v]) => [k, [v[0], v[1]]])), rows: board(s), rec, open: Object.values(s.open).filter((t) => t.cl > now && t.s !== "flip").map((t) => ({ s: t.s, c: t.c, sd: t.sd, a: t.a })) };
}
