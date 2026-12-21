// ===================== 6.1 API v1 (for the Oshi Mobile app) =====================
// Everything here only READS the engine's data, except /pair, which makes a phone key the same way the page's PIN unlock does.
// Auth is a device key in the x-oshi-tok header (no cookies), so CORS can be open: a web page can't use a key it doesn't have.
// Units: prices in US dollars, contract prices in cents (1-99), times in unix seconds unless the name ends in Ms.
const V1_CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, OPTIONS", "access-control-allow-headers": "content-type, x-oshi-tok", "access-control-max-age": "600" };
const v1json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: Object.assign({ "content-type": "application/json", "cache-control": "no-store" }, V1_CORS) });
const V1_COINS = ["BTC", "ETH", "SOL", "XRP"];
const V1C = new Map();   // short per-isolate cache so many phones polling never multiply calls to Kalshi or Coinbase
async function v1Cached(k, ms, f) {
  const c = V1C.get(k), now = Date.now();
  if (c && now - c.t < ms) return c.p;
  const p = f().catch((e) => ({ err: String(e && e.message || e) }));
  V1C.set(k, { t: now, p }); if (V1C.size > 64) V1C.delete(V1C.keys().next().value);
  return p;
}
async function v1Coin(coin) {
  const [mk, px] = await Promise.all([
    v1Cached("m" + coin, 1500, async () => { const r = await kMarketsRes(coin); if (!r.ok) return { err: "kalshi " + r.status };
      const j = await r.json(), m = (j.markets || []).sort((a, b) => Date.parse(a.close_time) - Date.parse(b.close_time))[0];
      if (!m) return { err: "no open 15-minute market" };
      const tg = Number(m.floor_strike);
      return { ticker: m.ticker, yes: ask(m, "yes"), no: ask(m, "no"), yb: bidOf(m, "yes"), nb: bidOf(m, "no"), closeAt: Date.parse(m.close_time) / 1000, target: tg > 0 ? tg : null, asOfMs: Date.now() }; }),
    v1Cached("p" + coin, 1000, async () => { const r = await fetch(`https://api.exchange.coinbase.com/products/${PAIR[coin]}/ticker`, { headers: UA });
      if (!r.ok) return { err: "coinbase " + r.status }; const t = await r.json(), p = Number(t.price);
      if (!(p > 0)) return { err: "coinbase: no price" };
      return { price: p, bid: Number(t.bid) || null, ask: Number(t.ask) || null, asOfMs: Date.parse(t.time) || Date.now() }; }),
  ]);
  return { coin, market: mk.err ? null : mk, marketErr: mk.err || null, spot: px.err ? null : px, spotErr: px.err || null };
}
function v1Grp(a) {
  const per = (t) => t.pnl / Math.max(0.01, (t.n || 0) * (t.ask || 0) / 100);
  return { n: a.length, won: a.filter((t) => t.won).length, pnl: rr2(a.reduce((x, t) => x + (+t.pnl || 0), 0)), perDollar: a.length ? Math.round(a.reduce((x, t) => x + per(t), 0) / a.length * 1000) / 1000 : null };
}
function v1Stats(d, nowS) {
  const T = (d.trades || []).filter((t) => t && t.pnl != null && !t.test), day = Math.floor(nowS / 86400) * 86400;
  const by = (f) => { const o = {}; for (const t of T) { const k = f(t); if (k == null) continue; (o[k] = o[k] || []).push(t); } for (const k of Object.keys(o)) o[k] = v1Grp(o[k]); return o; };
  const band = (t) => { const a = +t.ask; return a < 50 ? "40-49" : a < 60 ? "50-59" : a < 70 ? "60-69" : "70+"; };
  const left = (t) => { const l = +t.left; return !(l >= 0) ? null : l < 240 ? "3-4 min" : l < 330 ? "4-5.5 min" : "5.5-7 min"; };
  const H = T.filter((t) => t.hf && (t.hf.f === 0 || t.hf.f === 1));
  return {
    all: v1Grp(T), today: v1Grp(T.filter((t) => (t.closeAt || t.ts) >= day)), week: v1Grp(T.filter((t) => (t.closeAt || t.ts) >= nowS - 7 * 86400)),
    byCoin: by((t) => t.coin), byBand: by(band), byLeft: by(left), bySettle: by((t) => t.graded || "other"), byVersion: by((t) => t.v || null),
    honest: {   // labels as agreed: raw paper vs quote-validated entries. Exits are paper exits in both.
      rawPaper: v1Grp(H), quoteValidatedEntry: v1Grp(H.filter((t) => t.hf.f === 1)), quoteGone: v1Grp(H.filter((t) => t.hf.f === 0)), unchecked: T.length - H.length,
      note: "Quote-validated = the entry price was still quoted when checked (potentially fillable; order size not checked). Exits are still simulated. Every figure comes with its trade count; don't judge small groups.",
    },
  };
}
const v1Real = (R) => ({ armed: !!R.armed, auto: !!R.auto, pend: !!R.pend || (R.pendQ || []).length > 0, n: (R.L || []).length, won: (R.L || []).filter((x) => x.pnl > 0).length, pnl: rr2((R.L || []).reduce((a, x) => a + (+x.pnl || 0), 0)), err: R.err || null });
async function v1Handler(req, url, env) {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: V1_CORS });
  const p = url.pathname.slice(8), now = Date.now();
  if (p === "health") return v1json({ ok: true, build: BUILD, serverTimeMs: now });
  if (!env || !env.OSHI) return v1json({ error: "The cloud engine (KV bound as OSHI) is needed.", code: "no_kv" }, 503);
  if (!rPinOk(env)) return v1json({ error: "Add a PIN secret first (6+ digits, not 123456): Worker > Settings > Variables and Secrets > PIN.", code: "no_pin" }, 403);
  if (p === "pair") {
    if (req.method !== "POST") return v1json({ error: "use POST", code: "method" }, 405);
    let b; try { b = await req.json(); } catch { return v1json({ error: "bad json", code: "bad_json" }, 400); }
    const R = await rLoad(env);
    if (R.lockUntil > now) return v1json({ error: "Too many wrong PINs. Try again in " + Math.ceil((R.lockUntil - now) / 60000) + " min.", code: "locked" }, 429);
    if (String(b.pin || "").trim() !== rPin(env)) { R.fails = (R.fails || 0) + 1; if (R.fails >= 5) { R.lockUntil = now + 15 * 60000; R.fails = 0; } await rSave(env, R); return v1json({ error: "Wrong PIN.", code: "bad_pin" }, 401); }
    R.fails = 0;
    let TK = null; try { TK = await env.OSHI.get("realtok", "json"); } catch {}
    const tok = [...crypto.getRandomValues(new Uint8Array(24))].map((x) => x.toString(16).padStart(2, "0")).join(""), exp = now + 30 * 86400000;
    const name = String(b.name || "phone").replace(/[^\w .'-]/g, "").slice(0, 32) || "phone";
    const list = ((TK && TK.list) || []).filter((x) => x && x.exp > now).concat([{ h: await rSha(tok), exp, dev: name, at: now }]).slice(-6);
    await env.OSHI.put("realtok", JSON.stringify({ list })); await rSave(env, R);
    return v1json({ ok: true, token: tok, expMs: exp, build: BUILD });
  }
  if (!(await reqTokOk(env, req, null))) return v1json({ error: "This phone isn't paired (or its key expired). Pair again with your PIN.", code: "unpaired" }, 401);
  if (req.method !== "GET") return v1json({ error: "use GET", code: "method" }, 405);
  const nowS = now / 1000;
  if (p === "snapshot") {
    const [d, R, coins] = await Promise.all([cLoad(env), rLoad(env), Promise.all(V1_COINS.map(v1Coin))]);
    const cfg = d.cfg || {}, beatAge = d.beat ? nowS - d.beat : null;
    for (const c of coins) { const l = (d.last || {})[c.coin]; c.engine = l ? { why: l.why || null, atS: l.t || null, left: l.left != null ? l.left : null } : null; c.on = cfg.coins ? cfg.coins[c.coin] : null; }
    return v1json({ build: BUILD, serverTimeMs: now,
      engine: { state: !d.beat ? "never" : beatAge > 720 ? "stopped" : beatAge > 150 ? "late" : "running", beatS: d.beat || null, ageS: beatAge != null ? Math.round(beatAge) : null, runs: d.runs || 0, paper: cfg.armed !== false, realArmed: !!R.armed },
      coins, open: (d.open || []).map((o) => ({ coin: o.coin, side: o.side, ask: o.ask, n: o.n, p: o.p, edge: o.edge, ticker: o.ticker, closeAt: o.closeAt, ts: o.ts, tier: o.tier || null })),
      today: v1Grp((d.trades || []).filter((t) => t && t.pnl != null && !t.test && (t.closeAt || t.ts) >= Math.floor(nowS / 86400) * 86400)),
      real: v1Real(R) });
  }
  if (p === "candles") {
    const coin = String(url.searchParams.get("coin") || "").toUpperCase(), tf = +url.searchParams.get("tf") || 60;
    if (!PAIR[coin] || ![60, 300, 900, 3600].includes(tf)) return v1json({ error: "use coin=BTC|ETH|SOL|XRP and tf=60|300|900|3600", code: "bad_request" }, 400);
    const r = await v1Cached("c" + coin + tf, tf === 60 ? 5000 : 20000, async () => { const x = await fetch(`https://api.exchange.coinbase.com/products/${PAIR[coin]}/candles?granularity=${tf}`, { headers: UA });
      if (!x.ok) return { err: "coinbase " + x.status }; const raw = await x.json();
      return { coin, tf, candles: (Array.isArray(raw) ? raw : []).slice(0, 300).reverse().map(([t, l, h, o, c, v]) => ({ t, o, h, l, c, v })), asOfMs: Date.now() }; });
    return r.err ? v1json({ error: r.err, code: "upstream" }, 502) : v1json(r);
  }
  if (p === "trades") {
    const mode = url.searchParams.get("mode") === "real" ? "real" : "paper", before = +url.searchParams.get("before") || Infinity, lim = Math.max(1, Math.min(200, +url.searchParams.get("limit") || 50));
    let src;
    if (mode === "real") { const R = await rLoad(env); src = (R.L || []).map((x) => ({ ...x, ts: x.ts || x.t || x.closeAt })); }
    else { const d = await cLoad(env); src = (d.trades || []).filter((t) => t && !t.test); }
    const at = (t) => +(t.closeAt || t.ts || 0);
    const rows = src.filter((t) => at(t) < before).sort((a, b) => at(b) - at(a)).slice(0, lim);
    return v1json({ mode, items: rows, nextBefore: rows.length === lim ? at(rows.at(-1)) : null });
  }
  if (p === "positions") {
    const [d, R] = await Promise.all([cLoad(env), rLoad(env)]);
    return v1json({ paper: d.open || [], real: R.pos || [], realPending: !!R.pend || (R.pendQ || []).length > 0 });
  }
  if (p === "stats") { const d = await cLoad(env); return v1json(Object.assign({ build: BUILD, serverTimeMs: now }, v1Stats(d, nowS))); }
  return v1json({ error: "unknown route", code: "not_found" }, 404);
}
