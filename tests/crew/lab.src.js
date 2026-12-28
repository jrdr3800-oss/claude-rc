// ---- LAB: new coins on paper. Each coin runs its own best strategies, picked from 500 on past data (see tests/crew/lab). Nothing here can place an order ----
const LC = { DOGE: "DOGE", NEAR: "NEAR", ZEC: "ZEC", BNB: "BNB", HYPE: "HYPE", GOLD: "PAXG" }, LK = Object.keys(LC), KA = "https://api.elections.kalshi.com/trade-api/v2", QTY = 10;
// Kalshi settles gold on Pyth. PAXG (a gold-backed coin) stands in for it, lined up with Kalshi's target at the start of every round
const KR = { DOGE: "XDG", NEAR: "NEAR", ZEC: "ZEC", BNB: "BNB", HYPE: "HYPE", GOLD: "PAXG", BTC: "XBT" }, CB = (c) => LC[c] || c;
const Phi=z=>{const t=1/(1+.2316419*Math.abs(z)),d=.3989423*Math.exp(-z*z/2),p=d*t*(.3193815+t*(-.3565638+t*(1.781478+t*(-1.821256+t*1.330274))));return z>0?1-p:p};
const fire=(g,x)=>{const [f,a,b]=g;if(x.left<a-.01||x.left>b+.01)return null;let d=0,lo=g[3],hi=g[4];const p=g[5],q=g[6],s=g[7];
 if(f==="V"){const u=Phi(x.z)*100;d=u-x.ya>=p&&x.ya>=lo&&x.ya<=hi?1:100-u-x.na>=p&&x.na>=lo&&x.na<=hi?-1:0;if(!d)return null;if(q==="with"&&x.r[3]*d<.5||q==="anti"&&x.r[3]*d>-.5||q==="hour"&&x.r[60]*d<.5||q==="btc"&&x.b[5]*d<.5||q==="t0"&&x.h>=6||q==="t1"&&(x.h<6||x.h>=12)||q==="t2"&&(x.h<12||x.h>=18)||q==="t3"&&x.h<18)return null}
 else if(f==="P"){d=x.ya>=lo&&x.ya<=hi?1:x.na>=lo&&x.na<=hi?-1:0}
 else if(f==="M"){const r=x.r[p];d=Math.abs(r)>=q?Math.sign(r)*s:0}
 else if(f==="J"){const r=p===2?x.dy2:x.dy5;d=r!=null&&Math.abs(r)>=q?Math.sign(r)*s:0}
 else if(f==="B"){const r=x.b[p];d=Math.abs(r)>=q&&(!g[8]||x.r[p===15?15:p]*Math.sign(r)<.4)?Math.sign(r)*s:0}
 else if(f==="S"){d=Math.abs(x.st)>=p?Math.sign(x.st)*s:0}
 else if(f==="Z"){d=Math.abs(x.z)>=p&&Math.abs(x.z)<q?Math.sign(x.z)*s:0}
 else if(f==="C"){d=x.rnd<.5?1:-1}
 if(!d)return null;const k=d>0?x.ya:x.na;return k>=lo&&k<=hi?(d>0?"UP":"DOWN"):null};
const PICKS = __PICKS__;
const ULT = ["V", 3, 7, 40, 69, 10, "ult"], FLIP = ["C", 7, 9, 3, 97, 0];
const sid = (g) => g.join("_"), STR = Object.fromEntries(LK.map((c) => [c, Object.fromEntries([...(PICKS[c] || []), ULT, FLIP].map((g) => [sid(g), g]))]));
const pick = (g, x) => { const s = fire(g[6] === "ult" ? [...g.slice(0, 6), ""] : g, x); return s && g[6] === "ult" && (s === "UP" ? Phi(x.z) : 1 - Phi(x.z)) < 0.62 ? null : s; };
function say(g) { const [f, a, b, lo, hi, p, q, s, l] = g, t = `${a}-${b} min left, ${lo}-${hi}¢`, m = (n) => n >= 60 ? n / 60 + "-hour" : n + "-min";
  if (f === "C") return ["🪙 Coin flip", "Random. A strategy that can't beat this is nothing"];
  if (f === "V") return q === "ult" ? ["💙 Oshi Ultimate rules", "62%+ sure and 10¢ cheap, 3-7 min left"] : [`💎 ${p}¢ cheap` + ({ with: " + moving our way", anti: " + moving against", hour: " + hour trend", t0: ", 7pm-1am ET", t1: ", 1-7am ET", t2: ", 7am-1pm ET", t3: ", 1-7pm ET" }[q] || ""), t];
  if (f === "M") return [(s > 0 ? "🚀 Follow the " : "🔄 Fade the ") + m(p) + " move", `Move size ${q}+, ` + t];
  if (f === "J") return [(s > 0 ? "📈 Follow a " : "🎯 Fade a ") + q + "¢ Kalshi jump", `Over ${p} min, ` + t];
  if (f === "P") return [`🏷 Buy ${lo}-${hi}¢`, `${a}-${b} min left`];
  if (f === "B") return [(s > 0 ? "🟠 Follow BTC's " : "🟠 Against BTC's ") + m(p) + " move" + (l ? ", coin is behind" : ""), t];
  if (f === "S") return [(s > 0 ? "🔥 Follow " : "🔄 Against ") + p + " in a row", t];
  return [(s > 0 ? "📏 Back the leader" : "📏 Back the trailer"), `Gap size ${p}-${q}, ` + t]; }
// a service binding (BOT) says yes to any method name on Cloudflare, even .get, so storage is only what has get + put and can't fetch
const labKV = (env) => { const f = Object.keys(env).filter((k) => env[k] && typeof env[k] === "object" && typeof env[k].fetch !== "function" && typeof env[k].get === "function" && typeof env[k].put === "function"); const n = f.find((k) => k.trim().toUpperCase() === "LAB") || (f.length === 1 ? f[0] : null); return n ? env[n] : null; };
const fee = (a) => 7 * a / 100 * (1 - a / 100), dayOf = (t) => { const x = new Date(t * 1000).toISOString(); return x.slice(0, 10) + (x.slice(11, 13) < "12" ? "a" : "b"); }, dayEnd = (d) => Date.parse(d.slice(0, 10) + "T00:00:00Z") / 1000 + (d[10] === "a" ? 43200 : 86400);
// profit in cents per contract, after Kalshi's fee
const gain = (t, a) => a == null ? null : t.x != null ? t.x - a - fee(t.x) - fee(a) : (t.w ? 100 - a : -a) - fee(a);
const blank = () => ({ v: 1, since: 0, beat: 0, open: {}, done: {}, days: {}, last: {}, qh: {}, fail: null });
const parse = (x) => { try { const j = typeof x === "string" ? JSON.parse(x) : x; return j && j.v === 1 ? { ...blank(), ...j } : null; } catch (e) { return null; } };
// two copies are written in turn and joined by trade id, so a slow KV read can't lose or double a trade
function join(a, b) {
  if (!a || !b) return a || b || blank(); const [o, n] = a.beat <= b.beat ? [a, b] : [b, a], r = { ...n, since: Math.min(o.since || n.since, n.since || o.since), days: { ...o.days, ...n.days }, done: { ...o.done, ...n.done }, open: {} };
r.qh = { ...n.qh }; r.last = { ...n.last }; // the newest round wins; within a round, minutes from both copies are kept
  for (const c in o.last) if (!(r.last[c]?.cl >= o.last[c].cl)) r.last[c] = o.last[c];
  for (const c in o.qh) { const x = o.qh[c], y = r.qh[c]; r.qh[c] = !y || x.cl > y.cl ? x : x.cl === y.cl ? { cl: y.cl, m: { ...y.m, ...x.m } } : y; }
  for (const src of [o, n]) for (const k in src.open) { const t = src.open[k], p = r.open[k]; r.open[k] = p ? { ...p, ...t, f: t.f ?? p.f, x: p.x ?? t.x } : t; }
  for (const k in r.done) { delete r.open[k]; if (r.days[r.done[k].d]) delete r.done[k]; }
  for (const k in r.open) if (r.days[dayOf(r.open[k].cl)]) delete r.open[k];
  return r;
}
const add = (m, t) => { const g = (m[t.s + "|" + t.c] ??= [0, 0, 0, 0, 0, 0]), now = gain(t, t.a), lt = gain(t, t.f); g[0]++; g[1] += t.w ? 1 : 0; g[2] += now; if (lt != null) { g[3]++; g[4] += lt; g[5] += lt * lt; } };
// finished half-days are folded into totals; each one is only folded once, by its date
function fold(s, now) { const by = {}; for (const k in s.done) { const t = s.done[k]; (by[t.d] ??= []).push(k); }
  for (const d in by) if (dayEnd(d) + 7200 < now) { const m = {}; for (const k of by[d]) { add(m, s.done[k]); delete s.done[k]; } for (const k in m) m[k] = m[k].map((v) => Math.round(v * 100) / 100); s.days[d] = m; } }
// [signals, wins, cents at signal price, checked, cents at the later price, squares] + the two halves of the checked trades, in time order
function board(s) {
  const tm = {}; for (const k in s.done) add((tm[s.done[k].d] ??= {}), s.done[k]); const D = { ...s.days, ...tm }, ds = Object.keys(D).sort(), R = [];
  for (const c of LK) for (const id in STR[c]) { const k = id + "|" + c, L = ds.map((d) => D[d][k]).filter(Boolean), t = L.reduce((a, g) => a.map((v, i) => v + g[i]), [0, 0, 0, 0, 0, 0]);
    let h = [0, 0], n = 0; for (const g of L) { h[n + g[3] / 2 < t[3] / 2 ? 0 : 1] += g[4]; n += g[3]; }
    const N = t[3], mu = N ? t[4] / N : 0, se = N > 1 ? Math.sqrt(Math.max(0, t[5] / N - mu * mu) / N) : 0;
    const st = N >= 100 && mu + 2 * se < 0 ? "out" : N < 50 ? "new" : N < 200 ? "look" : N >= 400 && mu > 3 * se && h[0] > 0 && h[1] > 0 ? "pass" : N < 400 ? "real" : "unproven";
    R.push({ id, c, n: t[0], w: t[1], now: t[2] / 100 * QTY, chk: N, late: t[4] / 100 * QTY, avg: mu, se, st: id[0] === "C" ? "control" : st }); }
  return R;
}
const jget = async (u) => { const r = await fetch(u, { headers: { accept: "application/json", "user-agent": "paper-lab" }, ...lim(5000) }); if (!r.ok) { try { await r.body?.cancel(); } catch (e) {} throw new Error(new URL(u).hostname.split(".").slice(-2)[0] + " " + r.status); } return r.json(); };
// Coinbase keeps handing out the same copy of its plain candle list for up to 5 minutes. Asking for an exact time range that ends right now always gets fresh ones
const cbu = (c, g) => { const n = Math.floor(Date.now() / 1000), z = (t) => new Date(t * 1000).toISOString().slice(0, 19) + "Z"; return `https://api.exchange.coinbase.com/products/${CB(c)}-USD/candles?granularity=${g}&start=${z(n - 298 * g)}&end=${z(n)}`; };
// Coinbase turns away about half of what Cloudflare asks (thousands of sites share its addresses). So: ask, ask once more, and if both are refused take the list
// Coinbase always hands out (up to 5 minutes old) and fill the missing end with Kraken's or Bitstamp's minutes, moved onto Coinbase's price. Same shape as Coinbase's own answer
const CK = new Map(), CN = { ok: 0, again: 0, kraken: 0, bitstamp: 0, old: 0, fail: 0 };
const kOhlc = async (c, g) => { const r = (await jget(`https://api.kraken.com/0/public/OHLC?pair=${c === "BTC" ? "XBT" : KR[c] || c}USD&interval=${g / 60}`)).result, k = r && Object.entries(r).find(([n]) => n !== "last"); if (!k) throw new Error("kraken empty"); return k[1].map((x) => [+x[0], +x[3], +x[2], +x[1], +x[4], +x[6]]); };
const bOhlc = async (c, g) => (await jget(`https://www.bitstamp.net/api/v2/ohlc/${c.toLowerCase()}usd/?step=${g}&limit=30`)).data.ohlc.map((x) => [+x.timestamp, +x.low, +x.high, +x.open, +x.close, +x.volume]);
async function cbRaw(c, g) {
  const key = c + g; for (let i = 0; i < 2; i++) { if (i) await new Promise((r) => setTimeout(r, 120 + Math.random() * 200)); try { const r = await jget(cbu(c, g)); if (Array.isArray(r) && r.length) { CN[i ? "again" : "ok"]++; CK.set(key, r); return r; } } catch (e) { if (!/ (429|5\d\d)$/.test(e.message)) break; } }
  let b = CK.get(key); if (!b || Date.now() / 1000 - b[0][0] > 6 * g) { try { const r = await jget(cbu(c, g).split("&start")[0]); if (Array.isArray(r) && r.length > 1 && (!b || r[0][0] >= b[0][0])) b = r; } catch (e) {} }
  if (!b || b.length < 2) { CN.fail++; throw new Error("coinbase 429"); }
  const [last, ...done] = b, end = done[0][0]; // the newest one wasn't finished when it was read
  for (const [n, f] of [["kraken", kOhlc], ["bitstamp", bOhlc]]) try { const k = await f(c, g), s = k.find((x) => x[0] === end); if (!s) continue; const d = done[0][4] - s[4], t = k.filter((x) => x[0] > end).sort((x, y) => y[0] - x[0]).map((x) => [x[0], x[1] + d, x[2] + d, x[3] + d, x[4] + d, x[5], 1]); if (!t.length) continue; CN[n]++; return [...t, ...done]; } catch (e) {}
  if (Date.now() / 1000 - last[0] > 3 * g + 300) { CN.fail++; throw new Error("coinbase 429"); } CN.old++; return b;
}
const book = async (tk) => { const o = (await jget(`${KA}/markets/${tk}/orderbook`)).orderbook_fp || {}, top = (l) => (l || []).reduce((m, x) => { const p = Math.round(+x[0] * 1000) / 10; return +x[1] >= 1 && p > m ? p : m; }, 0), y = top(o.yes_dollars), n = top(o.no_dollars); return { ya: n ? Math.round((100 - n) * 10) / 10 : null, na: y ? Math.round((100 - y) * 10) / 10 : null, yb: y || null, nb: n || null }; };
const spots = async (l) => { const o = {}; await Promise.all(l.map(async (c) => { try { const p = +(await jget(`https://api.exchange.coinbase.com/products/${CB(c)}-USD/ticker`)).price; if (p > 0) o[c] = p; } catch (e) {} }));
  const miss = l.filter((c) => !o[c]); if (miss.length) try { const r = Object.entries((await jget("https://api.kraken.com/0/public/Ticker?pair=" + miss.map((c) => KR[c] + "USD").join(","))).result || {}); for (const c of miss) { const h = r.find(([k]) => k.includes(KR[c])); if (h) o[c] = (+h[1].a[0] + +h[1].b[0]) / 2; } } catch (e) {} return o; };
// live cards for the new coins; they work even before the Lab's storage is set up
async function labCoins() {
  const sp = await cached("labs", 3000, 9000, () => spots(LK)).catch(() => ({})), now = Date.now() / 1000;
  return Object.fromEntries(await Promise.all(LK.map(async (c) => { const w = Math.floor(now / 900), o = { ticker: null, closeAt: null, yes: null, no: null, spot: sp[c] ?? null, target: null, why: null, lab: 1 }; if (c === "GOLD") o.est = 1; o.raw = o.spot;
    try { const m = await cached("labm" + c + w, 60000, 900000, async () => { const x = ((await jget(`${KA}/markets?series_ticker=KX${c}15M&status=open&limit=3`)).markets || []).find((y) => Date.parse(y.close_time) / 1000 === (w + 1) * 900 && +y.floor_strike > 0); if (!x) throw new Error("no market yet"); return { tk: x.ticker, cl: (w + 1) * 900, K: +x.floor_strike }; });
      if (c === "GOLD" && o.spot) { const b0 = await cached("labg" + w, 900000, 900000, async () => { const k = (await cbRaw("GOLD", 60)).filter((y) => y[0] + 60 <= w * 900 && y[0] + 60 > w * 900 - 720).sort((y, z) => z[0] - y[0])[0]; if (!k) throw new Error("no gold price"); return k[4]; }).catch(() => null); for (const k of C.keys()) if (k.startsWith("labg") && k !== "labg" + w) C.delete(k); o.b0 = b0; o.spot = b0 ? o.spot + m.K - b0 : null; } else if (c === "GOLD") o.spot = null;
      for (const k of C.keys()) if (k.startsWith("labm" + c) && k !== "labm" + c + w) C.delete(k);
      const b = await cached("labb" + m.tk, 2500, 6000, () => book(m.tk)).catch(() => null); for (const k of C.keys()) if (k.startsWith("labbKX" + c) && k !== "labb" + m.tk) C.delete(k);
      Object.assign(o, { ticker: m.tk, closeAt: m.cl, target: m.K, yes: b?.ya == null ? null : Math.ceil(b.ya), no: b?.na == null ? null : Math.ceil(b.na) }); } catch (e) {}
    return [c, o]; })));
}
// the same four answers Oshi gives her chart, for the new coins (public prices only)
const cbk = (c, g, ms, keep) => cached("lc" + c + g, ms, keep, async () => (await cbRaw(c, g)).slice(0, 300).reverse().map(([t, l, h, o, x, v, m]) => ({ t, o, h, l, c: x, v, ...(m ? { x: 1 } : {}) })));
async function labChart(u) {
  const p = u.pathname, c = u.searchParams.get("coin"); if (!LK.includes(c)) return null;
  if (p === "/api/candles") { const g = u.searchParams.get("g"); return ["60", "300", "900", "3600"].includes(g) ? cbk(c, +g, 5000, 60000) : null; }
  if (p === "/api/ticks") return cached("lt" + c, 5000, 60000, async () => (await jget(`https://api.exchange.coinbase.com/products/${CB(c)}-USD/trades?limit=1000`)).map((x) => [Date.parse(x.time) / 1000, +x.price, +x.size]).filter((x) => x[0] > 0 && x[1] > 0).reverse());
  if (p !== "/api/q" && p !== "/api/state") return null;
  const m = (await cached("labc1", 1500, 10000, labCoins))[c], no = (x) => x == null ? null : Math.max(0, 100 - x), q = { ticker: m.ticker, yes: m.yes, no: m.no, yb: no(m.no), nb: no(m.yes), closeAt: m.closeAt };
  if (p === "/api/q") return { ...q, t: Date.now() };
  const k = await cbk(c, 60, 4000, 60000), out = []; for (const x of k) { let l = out[out.length - 1]; while (l && x.t - l.t > 60 && x.t - l.t < 3600) out.push(l = { t: l.t + 60, o: l.c, h: l.c, l: l.c, c: l.c, v: 0 }); out.push(x); } // quiet minutes become flat candles
  const last = out[out.length - 1], price = m.raw ?? last?.c ?? null; return { coin: c, price, candles: out.slice(-300), target: m.target, targetSrc: "kalshi", basis: c === "GOLD" ? (m.target != null && m.b0 ? m.target - m.b0 : null) : 0, nx: 1, ex: null, ...q };
}
let MEM = null, RUN = 0;
async function labRun(env, T = { now: () => Date.now() / 1000, sleep: (ms) => new Promise((r) => setTimeout(r, ms)), rnd: Math.random }) {
  const kv = labKV(env); if (!kv) return null; const t0 = T.now(); if (t0 >= RUN && t0 - RUN < 30) return null; RUN = t0; const slot = Math.floor(t0 / 60) % 2;
  const read = async () => join(parse(await kv.get("s0")), parse(await kv.get("s1")));
  let s = join(await read(), MEM); if (!s.since) s.since = t0; let fail = null; const note = (e) => { fail = String(e.message || e).slice(0, 80); };
  const out = new Set(board(s).filter((r) => r.st === "out").map((r) => r.id + "|" + r.c)), hist = {}, mk = {}, st = {};
  await Promise.all([...LK, "BTC"].map(async (c) => { try { hist[c] = new Map((await cbRaw(c, 60)).map((k) => [k[0] + 60, k[4]])); } catch (e) { note(e); } }));
  const P = (c, t) => { for (let i = 0; i < (c === "GOLD" ? 12 : 4); i++) { const v = hist[c]?.get(t - 60 * i); if (v) return v; } return null; };
  const vol = (c, m) => { let q = 0, k = 0, p = null; for (let i = 0; i <= 45; i++) { const v = P(c, m - 60 * i); if (v && p) { q += Math.log(p / v) ** 2; k++; } p = v || p; } return k > 20 && q > 0 ? Math.sqrt(q / k) : null; };
  const ret = (c, S, m, n, sg) => { const v = P(c, m - 60 * n); return v && sg ? Math.log(S / v) / (sg * Math.sqrt(n)) : 0; };
  const market = async (c) => { const now = T.now(); if (mk[c] && mk[c].cl > now && mk[c].K > 0) return mk[c]; const m = ((await jget(`${KA}/markets?series_ticker=KX${c}15M&status=open&limit=3`)).markets || []).map((x) => ({ tk: x.ticker, cl: Date.parse(x.close_time) / 1000, K: +x.floor_strike || null })).filter((x) => x.cl > now && x.cl - now <= 905).sort((a, b) => a.cl - b.cl)[0]; mk[c] = m || null; return mk[c]; };
  const streak = async (c, cl) => { if (st[c]?.cl === cl) return st[c].n; const l = ((await jget(`${KA}/markets?series_ticker=KX${c}15M&status=settled&limit=8`)).markets || []).filter((x) => x.result === "yes" || x.result === "no").map((x) => [Date.parse(x.close_time) / 1000, x.result]).sort((a, b) => b[0] - a[0]); let n = 0; if (l[0] && l[0][0] === cl - 900) for (let i = 0; i < l.length && l[i][1] === l[0][1] && l[i][0] === cl - 900 * (i + 1); i++) n++; else return 0; st[c] = { cl, n: l[0][1] === "yes" ? n : -n }; return st[c].n; };
  for (let tick = 0; tick < 7; tick++) {
    const b0 = T.now(); let sp = null; const spP = spots([...LK, "BTC"]).then((x) => { sp = x; }, note), bk = {};
    await Promise.all([spP, ...LK.map(async (c) => { try { const m = await market(c); if (m) bk[c] = { ...(await book(m.tk)), m }; } catch (e) { note(e); } })]);
    const now = T.now(), mn = Math.round(now / 60) * 60;
    if (now - b0 < 4) for (const c of LK) { // slow answers are thrown away: an old price must never count as a fill
      const q = bk[c]; if (!q || q.m.cl <= now) continue; const left = (q.m.cl - now) / 60;
      for (const k in s.open) { const t = s.open[k]; if (t.tk !== q.m.tk) continue; // price about 10 seconds later
        if (t.f === undefined && now - t.t >= 5) t.f = now - t.t <= 45 ? (t.sd === "UP" ? q.ya : q.na) ?? null : null;
         }
      const S = sp?.[c], B = sp?.BTC, sg = vol(c, mn), bs = vol("BTC", mn); s.last[c] = { tk: q.m.tk, cl: q.m.cl, K: q.m.K };
      const H = s.qh[c]?.cl === q.m.cl ? s.qh[c] : (s.qh[c] = { cl: q.m.cl, m: {} }), i = (mn - q.m.cl + 900) / 60; if (q.ya != null) H.m[i] ??= q.ya; // Kalshi's price each minute
      const p0 = P(c, q.m.cl - 900), base = c === "GOLD" ? (p0 ? q.m.K / p0 : 0) : 1;
      if (!(S > 0) || !(B > 0) || !(q.m.K > 0) || !base || !sg || !bs || q.ya == null || q.na == null || q.ya + q.na > 108) continue;
      let sk = 0; if (left >= 10.9) try { sk = await streak(c, q.m.cl); } catch (e) { note(e); }
      const dy = (n) => H.m[i - n] == null ? null : q.ya - H.m[i - n];
      const x = { S: S * base, K: q.m.K, left, sg, ya: q.ya, na: q.na, z: Math.log(S * base / q.m.K) / (sg * Math.sqrt(Math.max(0.4, left - 0.35))), r: Object.fromEntries([2, 3, 5, 15, 60, 180].map((n) => [n, ret(c, S, mn, n, sg)])), b: Object.fromEntries([2, 5, 15].map((n) => [n, ret("BTC", B, mn, n, bs)])), dy2: dy(2), dy5: dy(5), st: sk, h: new Date(now * 1000).getUTCHours(), rnd: T.rnd() };
      for (const id in STR[c]) { const key = id + "|" + q.m.tk; if (s.open[key] || s.done[key] || out.has(id + "|" + c)) continue; const sd = pick(STR[c][id], x); if (sd) s.open[key] = { s: id, c, tk: q.m.tk, cl: q.m.cl, sd, a: sd === "UP" ? q.ya : q.na, t: Math.round(now) }; }
    }
    if (T.now() - t0 > 42) break; await T.sleep(Math.max(1000, 8000 - (T.now() - b0) * 1000));
  }
  const now = T.now(), due = [...new Set(Object.values(s.open).filter((t) => t.cl + 20 < now).map((t) => t.tk))].slice(0, 24);
  await Promise.all(due.map(async (tk) => { try { const r = (await jget(`${KA}/markets/${tk}`)).market?.result; for (const k in s.open) { const t = s.open[k]; if (t.tk !== tk) continue; if (r === "yes" || r === "no") { s.done[k] = { s: t.s, c: t.c, sd: t.sd, a: t.a, f: t.f ?? null, x: t.x ?? null, w: (t.sd === "UP") === (r === "yes") ? 1 : 0, d: dayOf(t.cl), cl: t.cl }; delete s.open[k]; } else if (now - t.cl > 86400) delete s.open[k]; } } catch (e) { note(e); } }));
  s.beat = now; s = join(await read(), s); fold(s, now); s.beat = now; s.fail = fail; MEM = s; await kv.put("s" + slot, JSON.stringify(s)); return s;
}
async function labView(env) {
  const kv = labKV(env); if (!kv) return { setup: "kv" };
  const s = await cached("lab", 15000, 60000, async () => join(parse(await kv.get("s0")), parse(await kv.get("s1")))), now = Date.now() / 1000; if (!s.beat) return { setup: "cron" };
  const q = await labCoins();
  const rec = Object.values(s.done).sort((a, b) => b.cl - a.cl).filter((t) => t.s[0] !== "C").slice(0, 12).map((t) => ({ s: t.s, c: t.c, sd: t.sd, a: t.a, f: t.f, w: t.w, p: gain(t, t.f) == null ? null : gain(t, t.f) / 100 * QTY }));
  return { now, beat: s.beat, since: s.since, late: now - s.beat > 240, coins: Object.fromEntries(LK.map((c) => [c, { cl: q[c].closeAt, K: q[c].target, S: q[c].spot, est: q[c].est, ya: q[c].yes, na: q[c].no }])), names: Object.fromEntries(LK.flatMap((c) => Object.entries(STR[c]).map(([k, g]) => [k, say(g)]))), rows: board(s), rec, open: Object.values(s.open).filter((t) => t.cl > now && t.s[0] !== "C").map((t) => ({ s: t.s, c: t.c, sd: t.sd, a: t.a })) };
}
