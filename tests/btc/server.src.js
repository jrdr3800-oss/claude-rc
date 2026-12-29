// ---- everything the new look needs, on the arena's own Worker. It lives in its own closed box: it can read the brain's answers, never change them
const BUILD = "3.0";
const LK = [], CB = (c) => c, KR = { BTC: "XBT" }, KA = "https://api.elections.kalshi.com/trade-api/v2", KINDS = ["arena2", "whale"];
const COINS = ["BTC", "ETH", "SOL", "XRP"];
// small notes (daily score, phones that want alerts) in the same database, in rows of their own that start with "look:". The brain only ever touches "arena15" and "arena15cs"
let KVOK = false;
const dbKV = (env) => { const q = async (s, ...a) => { if (!KVOK) { await env.DB.prepare("CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT)").run(); KVOK = true; } return env.DB.prepare(s).bind(...a); }, un = (r) => { if (!r) return null; let o = null; try { o = JSON.parse(r.v); } catch (e) {} return !o || (o.x && o.x < Date.now() / 1000) ? null : o.v; };
  return { async get(k) { return un(await (await q("SELECT v FROM kv WHERE k = ?", "look:" + k)).first()); },
    async put(k, v, o) { const x = o && o.expirationTtl ? Math.round(Date.now() / 1000 + o.expirationTtl) : 0; await (await q("INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)", "look:" + k, JSON.stringify({ x, v: String(v) }))).run(); },
    async delete(k) { await (await q("DELETE FROM kv WHERE k = ?", "look:" + k)).run(); },
    async list({ prefix = "" } = {}) { const a = "look:" + prefix, r = await (await q("SELECT k, v FROM kv WHERE k >= ? AND k < ?", a, a + "\uffff")).all(); return { keys: (r.results || []).filter((x) => un(x) != null).map((x) => ({ name: x.k.slice(5) })) }; },
    async sweep() { await (await q("DELETE FROM kv WHERE k >= 'look:' AND k < 'look;' AND CAST(json_extract(v, '$.x') AS INTEGER) BETWEEN 1 AND ?", Math.floor(Date.now() / 1000))).run(); } }; };
const own = (env) => ({ ...(env && env.DB ? { LAB: dbKV(env) } : {}), ARENA2: { fetch: (u, o) => ENGINE.fetch(new Request(u, { headers: (o && o.headers) || {} }), env) } });
// Kalshi limits how fast one address may ask, and the arena's own looks come first: when Kalshi says "too fast" the page keeps quiet for 3 seconds and shows what it had
let KQ = 0; const kget = async (u) => { if (Date.now() < KQ) throw new Error("kalshi resting"); try { return await jget(u); } catch (e) { if (/ 429$/.test(e.message)) KQ = Date.now() + 3000; throw e; } };
// ---- this round's four markets. One request for all of them, kept for the whole round once Kalshi has put the targets up
const MON3 = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const F_ET = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", hourCycle: "h23" });
function roundTicker(coin, closeMs) { const p = {}, p2 = (n) => String(n).padStart(2, "0"); for (const x of F_ET.formatToParts(new Date(closeMs))) if (x.type !== "literal") p[x.type] = +x.value; return `KX${coin}15M-` + p2(p.year % 100) + MON3[p.month - 1] + p2(p.day) + p2(p.hour % 24) + p2(p.minute) + "-" + p2(p.minute); }
let RN = { cl: 0, m: {}, t: 0, n: 0 };
async function rounds() {
  const now = Date.now() / 1000, cl = Math.ceil((now + 0.001) / 900) * 900; if (RN.cl !== cl) RN = { cl, m: {}, t: 0, n: 0 }; const me = RN, miss = COINS.filter((c) => !me.m[c] || me.m[c].K == null);
  if (miss.length && (!me.t || Date.now() - me.t >= (now - cl + 900 < 90 ? 1200 : 4000))) { me.t = Date.now();
    // Kalshi's list can show a new target up to 15 s after the market's own address does (and the other way round), so in the first minute they take turns
    const one = me.n++ % 2 === 1, tk = (c) => roundTicker(c, cl * 1000), take = (x) => { const c = COINS.find((y) => x && x.ticker && x.ticker.startsWith(`KX${y}15M-`)); if (c && !x.result && Date.parse(x.close_time) / 1000 === cl && !/^(initialized|unopened)$/.test(x.status || "") && !(me.m[c] && me.m[c].K != null)) me.m[c] = { tk: x.ticker, cl, K: +x.floor_strike > 0 ? +x.floor_strike : null }; };
    try { if (one) await Promise.all(miss.map(async (c) => { try { take((await kget(`${KA}/markets/${tk(c)}`)).market); } catch (e) { me.bad = String(e.message || e); } })); else for (const x of (await kget(`${KA}/markets?tickers=${COINS.map(tk).join(",")}`)).markets || []) take(x); } catch (e) { me.t = Date.now() - 600; me.bad = String(e.message || e); } }
  return me.m;
}
// all four live order books in one request (Kalshi's own prices, not the slower summary)
const books = async () => { const m = await rounds(), T = COINS.filter((c) => m[c] && m[c].cl > Date.now() / 1000).map((c) => m[c].tk); if (!T.length) throw new Error("no round yet");
  return cached("bk" + T.join(), 1900, 9000, async () => { const o = {}, top = (l) => (l || []).reduce((a, x) => { const p = Math.round(+x[0] * 1000) / 10; return +x[1] >= 1 && p > a ? p : a; }, 0);
    for (const x of (await kget(`${KA}/markets/orderbooks?${T.map((t) => "tickers=" + t).join("&")}`)).orderbooks || []) { const b = x.orderbook_fp || {}, y = top(b.yes_dollars), n = top(b.no_dollars); o[x.ticker] = { ya: n ? Math.round((100 - n) * 10) / 10 : null, na: y ? Math.round((100 - y) * 10) / 10 : null, yb: y || null, nb: n || null }; }
    for (const k of C.keys()) if (k.startsWith("bk") && k !== "bk" + T.join()) C.delete(k); if (!Object.keys(o).length) throw new Error("no books"); return o; }); };
const up1 = (x) => (x == null ? null : Math.ceil(x)), dn1 = (x) => (x == null ? null : Math.floor(x));
async function quotes() { const m = await rounds(), b = await books().catch(() => ({})), now = Date.now() / 1000, o = {}; for (const c of COINS) { const x = m[c]; if (!x || !(x.cl > now)) continue; const k = b[x.tk] || {}; o[c] = { ticker: x.tk, closeAt: x.cl, target: x.K, yes: up1(k.ya), no: up1(k.na), yb: dn1(k.yb), nb: dn1(k.nb) }; } return o; }
async function quick() { const Q = await quotes(), q = {}; for (const c in Q) q[c] = [Q[c].ticker, Q[c].closeAt, Q[c].yes, Q[c].no, Q[c].target]; return { now: Date.now() / 1000, q }; }
// the shared pieces below ask "the bot" for a round's name and its result; here that is answered on the spot
async function bot(env, path) { const u = new URL("https://x" + path), c = u.searchParams.get("coin"); if (u.pathname === "/api/q") { const q = (await quotes())[c]; if (!q) throw new Error("no market"); return q; } throw new Error("not here"); }
const spot1 = (c) => cached("s" + c, 2500, 8000, async () => { const p = +(await jget(`https://api.exchange.coinbase.com/products/${c}-USD/ticker`)).price; if (!(p > 0)) throw new Error("no price"); return p; });
async function live(env) {
  const gaps = Promise.all(COINS.map((c) => cached("bs" + c, 9000, 120000, () => gapOf(c)).catch(() => null))), [Q, ...sp] = await Promise.all([quotes().catch(() => ({})), ...COINS.map((c) => spot1(c).catch(() => null))]), now = Date.now() / 1000, coins = {}, bs = (await Promise.race([gaps, new Promise((r) => setTimeout(r, 700, null))])) || COINS.map((c) => (C.get("bs" + c) || {}).v ?? null);
  COINS.forEach((c, i) => { const q = Q[c] || {}; coins[c] = { ...(bs[i] == null ? {} : { bs: bs[i] }), ticker: q.ticker || null, closeAt: q.closeAt || null, yes: q.yes ?? null, no: q.no ?? null, spot: sp[i], target: q.target ?? null, why: null, whyAt: 0 }; });
  const soft = (p, ms, z) => Promise.race([p, new Promise((r) => setTimeout(r, ms, z))]).catch(() => z), [arena2, whales, mood] = await Promise.all([soft(arView(env, now, AR2), 2500, { err: 1 }), soft(whView(env), 2000, null), soft(cached("mood", 20000, 120000, moods), 1200, {})]);
  return { build: BUILD, now, think: {}, mood, today: null, arena: null, arena2, whales, engine: "running", coins, open: [], trades: [], stats: null };
}
// ---- the chart's data: the same answers Oshi's chart gets from her own Worker
const PRC = { KR: async (c) => +Object.values((await jget(`https://api.kraken.com/0/public/Ticker?pair=${c === "BTC" ? "XBT" : c}USD`)).result)[0].c[0], BS: async (c) => +(await jget(`https://www.bitstamp.net/api/v2/ticker/${c.toLowerCase()}usd/`)).last, GM: async (c) => +(await jget(`https://api.gemini.com/v1/pubticker/${c.toLowerCase()}usd`)).last };
// how far the price Kalshi settles on runs from Coinbase's: the middle of four exchanges against Coinbase, and the middle of the last minute of that
const gapAt = (c, price, ox) => { const all = [price, ...ox.filter((x) => x > 0)].sort((a, b) => a - b), mid = all.length >> 1, index = all.length % 2 ? all[mid] : (all[mid - 1] + all[mid]) / 2, t = Date.now(), H = BH[c] = (BH[c] || []).filter((x) => t - x[0] < 60000); H.push([t, index - price]); const a = H.map((x) => x[1]).sort((x, y) => x - y), h = a.length >> 1; return [a.length % 2 ? a[h] : (a[h - 1] + a[h]) / 2, all.length]; };
const exch = (c) => Promise.all(Object.entries(PRC).map(([n, f]) => cached("ex" + n + c, 4000, 20000, () => f(c)).catch(() => null)));
const gapOf = async (c) => { const [p, ox] = await Promise.all([spot1(c), exch(c)]), [v, n] = gapAt(c, p, ox); if (n < 2) throw new Error("no gap"); return v; };
async function chState(c) {
  const [Q, price0, k, ox] = await Promise.all([quotes().catch(() => ({})), spot1(c).catch(() => null), tk1(c, 60, 2500).catch(() => null), exch(c)]);
  const L = (k || []).slice(-200), cur = Math.floor(Date.now() / 60000) * 60, z = L[L.length - 1], price = price0 || (z && z.c); if (!price) throw new Error("no price"); const m = Q[c] || {}, t = Date.now(), [basis, nx] = gapAt(c, price, ox);
  const w = Math.floor(t / 900000) * 900, o0 = L.find((x) => x.t === w), known = m.target > 0;
  return { coin: c, price, candles: L.map((x, i) => (i === L.length - 1 && x.t === cur && !x.x ? { ...x, c: price, h: Math.max(x.h, price), l: Math.min(x.l, price), s: 1 } : x)), target: known ? m.target : o0 ? o0.o : price, targetSrc: known ? "kalshi" : "window-open", basis, nx, ex: { CB: price, KR: ox[0], BS: ox[1], GM: ox[2] }, ticker: m.ticker || "n/a", yes: m.yes ?? null, no: m.no ?? null, yb: m.yb ?? null, nb: m.nb ?? null, closeAt: m.closeAt || w + 900 };
}
async function chartData(env, u) {
  const p = u.pathname, c = u.searchParams.get("coin"), g = u.searchParams.get("g"), okC = COINS.includes(c);
  if (p === "/api/state" && okC) return cached("st" + c, 1800, 15000, () => chState(c));
  if (p === "/api/q" && okC) { const q = (await quotes())[c]; return q ? { ticker: q.ticker, yes: q.yes, no: q.no, yb: q.yb, nb: q.nb, closeAt: q.closeAt, t: Date.now() } : null; }
  if (p === "/api/ticks" && okC) return cached("t" + c, 5000, 60000, async () => { const t = await jget(`https://api.exchange.coinbase.com/products/${c}-USD/trades?limit=1000`); return t.slice().reverse().map((x) => [Date.parse(x.time) / 1000, +x.price, +x.size || 0]).filter((x) => x[0] > 0 && x[1] > 0); });
  if (p === "/api/candles" && okC && ["60", "300", "900", "3600"].includes(g)) return (await tk1(c, +g, 4000)).slice(-300);
  if (p === "/api/ver") return { v: BUILD };
  if (p === "/api/db") return { engine: "cloud", beat: Date.now() / 1000, runs: 1, voided: 0, kb: null, cfg: { armed: true, eng: 1, coins: {}, feed: "book" }, trades: [], open: [], done: {}, last: {}, sent: 0 }; // her chart asks for her own calls: there are none here
  return null;
}
// ---- the arena's answers, made small. On top of the crew app's version: who leads each coin and what it holds, warnings, small lines for the list
const a2Get = (env) => cached("a2s", 5000, 120000, async () => { const r = await bindOf(env, "ARENA2").fetch("https://arena/api/state", { headers: { accept: "application/json" } }), s = await r.json(); if (s && s.error) throw Object.assign(new Error(String(s.error).slice(0, 160)), { say: 1 }); if (!r.ok || !Array.isArray(s.rows) || !s.coins) throw new Error("not arena 2"); return a2More(s, a2Slim(s)); });
const thin2 = (a, k) => { const z = (a || []).filter((x) => typeof x === "number"); return z.length <= k ? z.map((x) => Math.round(x * 10) / 10) : Array.from({ length: k }, (_, i) => Math.round(z[Math.round(i * (z.length - 1) / (k - 1))] * 10) / 10); };
function a2More(s, r) {
  const now = +s.now || Date.now() / 1000, L = s.last || {}, sp = {};
  for (const c of COINS) { let b = null; const x = r.sum.C[c]; sp[c] = {}; for (const w of s.rows) { const y = w.c && w.c[c]; if (!y || y.off) continue; if (y.n > 1) sp[c][w.id] = thin2(y.eq, 14); if (y.n >= 10 && (!b || y.tot > b.c[c].tot)) b = w; }
    const h = b && (b.open || []).find((o) => o.coin === c && o.close > now); x.lead = b ? { id: b.id, name: b.name, n: b.c[c].n, w: b.c[c].w, tot: a2r(b.c[c].tot), side: h ? (h.side === "YES" ? "UP" : "DOWN") : null, ask: h ? h.ask : null } : null; }
  for (const w of s.rows) { const d = r.D.get(w.id); if (d) d.bn = COINS.filter((c) => w.c && w.c[c] && w.c[c].bench).map((c) => [c, String(w.c[c].bench).slice(0, 80)]); }
  for (const c of COINS) { const m = new Map(); for (const [t, k, n, p] of (s.coins[c] || {}).mk || []) { if (!(now - t < 3600)) continue; const q = Math.floor(t / 60) * 60, z = m.get(q + k) || [q, k, 0, 0]; z[2] += n; z[3] = a2r(z[3] + (+p || 0)); m.set(q + k, z); } r.sum.bets[c] = [...m.values()].sort((a, b) => a[0] - b[0]); } // every buy and sell of the last hour, straight from the arena's own chart marks
  r.sp = sp; r.graves = ((s.evo || {}).grave || []).map((g) => [+g.died || 0, +g.tot || 0, +g.n || 0, +g.w || 0]);
  Object.assign(r.sum, { real: s.real ? 1 : 0, pN: +(s.evo || {}).proofN || 150, fills: +s.fills || 0, miss: +s.miss || 0, pin: s.pin ? 1 : 0, runs: +s.runs || 0, err: L.err ? String(L.err).slice(0, 160) : "", stop: now - (+s.beat || 0) > 300 ? Math.round((now - (+s.beat || 0)) / 60) : 0, code: L.fail && L.ready < 4 ? String(L.fail.code || L.fail.msg || "") : "" }); return r;
}
// its paper total, written down every 15 minutes, because the arena itself keeps no daily score. A strategy that retires takes its trades out of the arena's totals, so what retired is added back
const ret = (r, h) => r.graves.filter((g) => g[0] > (h && h.t || Infinity)).reduce((a, g) => [a[0] + g[1], a[1] + g[2], a[2] + g[3]], (h && h.R) || [0, 0, 0]), a2All = (r, h) => { const R = ret(r, h); return [a2r(r.sum.tot + R[0]), r.sum.n + R[1], r.sum.w + R[2]]; };
async function a2Hist(env) {
  const kv = labKV(env); if (!kv) return; const now = Date.now() / 1000, slot = (t) => Math.floor((t - 105) / 900); let h = null; try { h = JSON.parse(await kv.get("a2:hist3")); } catch (e) { return; } // storage hiccup: never start over from nothing
  if (h && h.t && slot(now) === slot(h.t)) return; C.delete("a2s"); const r = await a2Get(env); if (!(now - r.sum.beat < 300)) return;
  if (!h || !h.d) h = { d: {}, c: [], t: 0, R: [0, 0, 0] }; const A = a2All(r, h), k = a2Day(now), x = h.d[k], p = h.last;
  if (!x) { h.d[k] = p && now - h.t < 1800 ? [p[0], p[1], p[2], ...A, h.t] : [...A, ...A, now]; h.c = []; } else { x[3] = A[0]; x[4] = A[1]; x[5] = A[2]; }
  h.R = ret(r, h); h.last = A; h.t = now; h.c.push(a2r(A[0] - h.d[k][0])); h.c = h.c.slice(-100); const K = Object.keys(h.d); for (const o of K.slice(0, Math.max(0, K.length - 30))) delete h.d[o]; await kv.put("a2:hist3", JSON.stringify(h));
}
async function a2Api(env, u) {
  const p = u.pathname, s = await a2Get(env);
  if (p === "/api/a2/board") return json({ now: Date.now() / 1000, ...s.board });
  if (p === "/api/a2/sp") { const x = s.sp[u.searchParams.get("coin")]; return x ? json(x) : json({ error: "unknown coin" }, 400); }
  if (p === "/api/a2/one") { const x = s.D.get(u.searchParams.get("id") || ""); return x ? json(x) : json({ error: "not found" }, 404); }
  if (p !== "/api/a2") return json({ error: "not found" }, 404);
  const now = Date.now() / 1000, kv = labKV(env), h = kv ? await Promise.race([cached("a2h", 60000, 900000, async () => JSON.parse(await kv.get("a2:hist3")) || {}), new Promise((r) => setTimeout(r, 1500, null))]).catch(() => null) : null, d = h && h.d && h.d[a2Day(now)], S = s.sum, A = a2All(s, h);
  return json({ now, late: !(now - S.beat < 300), ...S, day: d ? { pnl: a2r(A[0] - d[0]), n: A[1] - d[1], w: A[2] - d[2], from: d[6], curve: [...h.c, a2r(A[0] - d[0])] } : null, days: h && h.d ? Object.entries(h.d).slice(-14).reverse().map(([k, x]) => [k, a2r(x[3] - x[0]), x[4] - x[1], x[6]]) : [] });
}
// ---- after the brain has finished its minute: the daily score, and alerts for the phones that asked. One look, no waiting around
// quick = 1: only the alerts, right after a look that bought or sold something
async function cron(env0, quick) {
  const env = own(env0), kv = env.LAB, now = Date.now() / 1000; if (!kv) return; const say = (n) => (e) => console.log("look: " + n, String(e).slice(0, 120));
  if (quick) { const subs = await pList(kv).catch(() => []); if (subs.length) { C.delete("ar2"); await arAlerts(env, kv, subs, now, AR2).catch(say("alerts")); } return; }
  await a2Hist(env).catch(say("score")); const subs = await pList(kv).catch(() => []); if (now - (+(await kv.get("push:beat").catch(() => 0)) || 0) > 200) await kv.put("push:beat", String(Math.round(now))).catch(say("beat"));
  if (subs.length) { C.delete("ar2"); await arAlerts(env, kv, subs, Date.now() / 1000, AR2).catch(say("alerts")); await whAlerts(env, kv, subs, Date.now() / 1000).catch(say("whales")); }
  if (Math.floor(now / 60) % 60 === 7) await kv.sweep().catch(say("sweep"));
}
const PAGE = __PAGE__;
const CHART = "__CHART__"; // the chart page, zipped so this file stays small
let CHP = null; const chartHtml = async () => CHP || (CHP = await new Response(new Blob([Uint8Array.from(atob(CHART), (c) => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream("gzip"))).text());
const ART = { "/arena2.png": ["image/png", "__ICON3__"], "/a3.woff2": ["font/woff2", "__FONT3__"] }; // the font is Bricolage Grotesque, SIL Open Font License 1.1, (c) 2022 The Bricolage Grotesque Project Authors
const SWJ = __SWJ__, MAN = { name: "Oshi Arena 2", short_name: "Arena 2", id: "/", start_url: "/", scope: "/", display: "standalone", background_color: "#d9ccff", theme_color: "#d9ccff", icons: [{ src: "/arena2.png", sizes: "180x180", type: "image/png" }] };
const has = (p) => p === "/" || p === "/oshi-chart" || p === "/sw.js" || p === "/app.webmanifest" || !!ART[p] || p.startsWith("/app/api/");
async function fetchLook(req, env0) {
  const u = new URL(req.url), p = u.pathname, env = own(env0);
  if (req.method !== "GET" && req.method !== "HEAD" && !(req.method === "POST" && p === "/app/api/push")) return json({ error: "Nothing can be changed here." }, 405);
  if (p === "/") return new Response(PAGE, { headers: { "content-type": "text/html;charset=utf-8", "content-security-policy": "default-src 'none'; font-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self' wss://advanced-trade-ws.coinbase.com; img-src 'self'; frame-src 'self'; worker-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'", ...SEC } });
  if (p === "/oshi-chart") return new Response(await chartHtml(), { headers: { ...SEC, "x-frame-options": "SAMEORIGIN", "content-type": "text/html;charset=utf-8", "content-security-policy": "default-src 'none'; script-src 'unsafe-inline' https://unpkg.com https://cdn.jsdelivr.net; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self' https://api.exchange.coinbase.com wss://ws-feed.exchange.coinbase.com wss://advanced-trade-ws.coinbase.com; base-uri 'none'; form-action 'none'; frame-ancestors 'self'" } });
  if (p === "/sw.js") return new Response(SWJ, { headers: { ...SEC, "content-type": "text/javascript;charset=utf-8" } });
  if (p === "/app.webmanifest") return new Response(JSON.stringify(MAN), { headers: { ...SEC, "content-type": "application/manifest+json" } });
  if (ART[p]) return new Response(Uint8Array.from(atob(ART[p][1]), (c) => c.charCodeAt(0)), { headers: { ...SEC, "content-type": ART[p][0], "cache-control": "public, max-age=604800" } });
  u.pathname = p.slice(4); const a = u.pathname, c = u.searchParams.get("coin");
  try {
    if (a === "/api/push") { const r = await pushApi(new Request(u, req), env); // just put in: the timer hasn't had its first minute yet, that's not a fault
      if (req.method !== "GET" || !env.LAB || (await env.LAB.get("push:beat")) != null) return r; return json({ ...(await r.json()), cron: true }); }
    if (a === "/api/a2" || a.startsWith("/api/a2/")) return await a2Api(env, u);
    if (a === "/api/live") { const x = await live(env); x.now = Date.now() / 1000; return json(x); } // stamped as it leaves: the countdowns run on this
    if (a === "/api/px") return json(await quick());
    if (a === "/api/round") return json(await cached("round", 3000, 15000, roundView));
    if (a === "/api/shapes") return json(await cached("shapes", 3000, 15000, shapeView));
    if (a === "/api/feed") return json({ build: BUILD, candles: CN, round: RN.cl, targets: COINS.map((x) => (RN.m[x] ? RN.m[x].K : null)), bad: RN.bad || null }); // how the outside requests are going, for checks
    if (a === "/api/sparks") return json(await cached("sparks", 30000, 600000, async () => { const R = (await Promise.all(COINS.map(async (x) => [x, await tk1(x, 60, 25000).then((k) => k.slice(-64)).catch(() => null)]))).filter((x) => x[1] && x[1].length > 11); return { c: Object.fromEntries(R.map(([x, k]) => [x, k.slice(-60).filter((_, i) => i % 2 === 1).map((y) => y.c)])), k: Object.fromEntries(R.map(([x, k]) => [x, five(k)])) }; }));
    if (a === "/api/term") return COINS.includes(c) ? json(await termView(c)) : json({ error: "unknown coin" }, 400);
    if (a === "/api/struct") return COINS.includes(c) ? json(await structView(c)) : json({ error: "unknown coin" }, 400);
    const x = await chartData(env, u); return x ? json(x) : json({ error: "not found" }, 404);
  } catch (e) { console.log("look error", a, String(e).slice(0, 160)); return json({ error: e && e.say ? e.message : "Can't get that right now." }, e && e.say ? 503 : 502); }
}
