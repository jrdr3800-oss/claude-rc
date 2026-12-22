// OSHI CREW 1.1 - a view-only page for your partners. It is a SEPARATE Worker from the bot.
// It cannot trade: it holds no Kalshi keys, no PIN, and only ever sends GET requests to the bot for data.
// Needs (Worker > Settings):
//   Bindings: Service binding named BOT -> your Oshi bot's Worker
//   Variables and Secrets: secret CREW = Name:code,Name:code   (open /setup on this Worker to make it)
// To remove someone: delete their Name:code from CREW and deploy.
const BUILD = "1.1.0"; // 1.1: chart tab + call strength
const PAGE = __PAGE__;
const COINS = ["BTC", "ETH", "SOL", "XRP"];
const SEC = { "cache-control": "no-store", "x-content-type-options": "nosniff", "x-frame-options": "DENY", "referrer-policy": "no-referrer" };
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", ...SEC } });
const sha = async (t) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)))].map((x) => x.toString(16).padStart(2, "0")).join("");
const members = (env) => String(env.CREW || "").split(/[,\n]/).map((x) => { const i = x.lastIndexOf(":"); return i > 0 ? [x.slice(0, i).trim(), x.slice(i + 1).trim()] : null; }).filter((x) => x && /^[\w-]{10,64}$/.test(x[1])).slice(0, 12);
async function who(req, env) {
  const c = req.headers.get("x-crew-code") || ""; if (!/^[\w-]{10,64}$/.test(c)) return null;
  const h = await sha(c); let n = null; for (const [name, k] of members(env)) if ((await sha(k)) === h) n = name; return n;
}
// finished answers are reused for a few seconds, so 5 phones cost the bot about the same as 1. Only finished data is shared between visitors
// (never a request in progress: Cloudflare can hang those). A failed refresh keeps the last good copy for a short time only.
const C = new Map();
async function cached(k, ms, keep, f) {
  const c = C.get(k), t = Date.now(); if (c && t - c.t < ms) return c.v;
  try { const v = await f(); C.set(k, { v, t: Date.now() }); return v; } catch (e) { if (c && Date.now() - c.t < keep) return c.v; throw e; }
}
const lim = (ms) => ({ signal: AbortSignal.timeout(ms) });
async function bot(env, path) { const r = await env.BOT.fetch("https://bot" + path, { headers: { accept: "application/json" }, ...lim(8000) }); if (!r.ok) throw new Error("bot " + r.status); return r.json(); }
const grp = (a) => ({ n: a.length, pnl: Math.round(a.reduce((x, t) => x + (+t.pnl || 0), 0) * 100) / 100 });
// only these fields ever leave: nothing about real money, settings or account
function shape(d) {
  const T = (d.trades || []).filter((t) => t && t.pnl != null && !t.test), L = T.filter((t) => t.bk != null && Math.abs(t.bk - t.ask) < 1), coin = {};
  for (const c of COINS) coin[c] = grp(L.filter((t) => t.coin === c));
  return { beat: d.beat || 0, engine: d.engine, last: d.last || {},
    open: (d.open || []).filter((o) => o && !o.test).map((o) => ({ coin: o.coin, side: o.side, ask: o.ask, p: o.p, tier: o.tier, ticker: o.ticker, closeAt: o.closeAt, ts: o.ts, cashed: o.sell ? o.sell.bid : null })),
    trades: T.slice(-25).reverse().map((t) => ({ coin: t.coin, side: t.side, ask: t.ask, tier: t.tier, ts: t.ts, closeAt: t.closeAt, won: !!t.won, sold: t.sold ? 1 : 0, pnl: Math.round(t.pnl * 100) / 100 })),
    stats: { live: grp(L), ultimate: grp(L.filter((t) => t.tier === "plus")), classic: grp(L.filter((t) => t.tier !== "plus")), coin, could: grp(T.filter((t) => t.hf && t.hf.f === 1)), gone: grp(T.filter((t) => t.hf && t.hf.f === 0)) } };
}
async function live(env) {
  const [d, ...q] = await Promise.all([cached("db", 5000, 60000, async () => shape(await bot(env, "/api/db"))),
    ...COINS.map((c) => cached("q" + c, 2500, 6000, () => bot(env, "/api/q?coin=" + c)).catch(() => null)),
    ...COINS.map((c) => cached("s" + c, 2500, 6000, async () => { const r = await fetch(`https://api.exchange.coinbase.com/products/${c}-USD/ticker`, { headers: { "user-agent": "crew-page", accept: "application/json" }, ...lim(6000) }); if (!r.ok) throw new Error("price " + r.status); const p = Number((await r.json()).price); if (!(p > 0)) throw new Error("no price"); return p; }).catch(() => null))]);
  const now = Date.now() / 1000, coins = {};
  COINS.forEach((c, i) => { const k = q[i], l = d.last[c] || {}, on = k && k.ticker && k.closeAt > now;
    coins[c] = { ticker: on ? k.ticker : null, closeAt: on ? k.closeAt : null, yes: on ? k.yes : null, no: on ? k.no : null, spot: q[i + 4], target: on && l.tk === k.ticker ? l.target ?? null : null, why: on && l.tk === k.ticker ? l.why || null : null }; });
  return { build: BUILD, now, engine: d.engine === "cloud" && now - d.beat < 420 ? "running" : "late", coins, open: d.open, trades: d.trades, stats: d.stats };
}
export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    try {
      if (req.method !== "GET" && req.method !== "HEAD") return json({ error: "This page is view-only." }, 405);
      if (u.pathname.startsWith("/api/")) {
        if (!members(env).length) return json({ error: "Not set up yet. The owner needs to add the CREW secret." }, 503);
        if (!(await who(req, env))) return json({ error: "That code isn't on the list. Ask for a new link." }, 401);
        if (!env.BOT || typeof env.BOT.fetch !== "function") return json({ error: "Not set up yet. The owner needs to add the BOT binding." }, 503);
        if (u.pathname === "/api/live") return json(await live(env));
        if (u.pathname === "/api/result") { const t = u.searchParams.get("ticker") || ""; if (!/^KX(BTC|ETH|SOL|XRP)15M-[A-Z0-9-]{5,30}$/.test(t)) return json({ error: "bad ticker" }, 400); const r = await bot(env, "/api/result?ticker=" + t); return json({ result: r.result || null }); }
        if (u.pathname === "/api/candles") {
          const c = u.searchParams.get("coin"), tf = Number(u.searchParams.get("tf")); if (!COINS.includes(c) || ![60, 300, 900].includes(tf)) return json({ error: "bad request" }, 400);
          return json(await cached("c" + c + tf, 8000, 60000, async () => { const r = await fetch(`https://api.exchange.coinbase.com/products/${c}-USD/candles?granularity=${tf}`, { headers: { "user-agent": "crew-page", accept: "application/json" }, ...lim(8000) }); if (!r.ok) throw new Error("candles " + r.status);
            const x = await r.json(); if (!Array.isArray(x)) throw new Error("candles"); return { coin: c, tf, rows: x.slice(0, 140).reverse().map(([t, l, h, o, cl, v]) => [t, o, h, l, cl, v]) }; }));
        }
        return json({ error: "not found" }, 404);
      }
      if (u.pathname === "/" || u.pathname === "/setup") return new Response(PAGE, { headers: { "content-type": "text/html;charset=utf-8", "content-security-policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'", ...SEC } });
      return new Response("Not found", { status: 404, headers: SEC });
    } catch (e) { console.log("crew error", String(e)); return json({ error: "Can't reach the bot right now." }, 502); }
  },
};
