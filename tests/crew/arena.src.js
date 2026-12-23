// ---- the arena's winners: what they buy and when they sell, straight from Oshi Arena. Service binding ARENA -> nova. Nothing here can trade.
// Same choice Oshi 6.1.5 uses for arena copies: two steady versions first, then every version proven on that coin with 200+ bets and 50¢+ made per $5 bet; no +9¢-or-less sellers.
const AR_CORE = ["bestCv", "g3"], arCore = (v) => AR_CORE.includes(v.id), arWin = (v) => arCore(v) || (+v.n >= 200 && +v.tot / +v.n >= 0.5 && !/sells? (at )?\+[1-9](?!\d)/i.test(String(v.name || "")));
const arenaOf = (env) => { const k = Object.keys(env).find((x) => x.trim().toUpperCase() === "ARENA" && env[x] && typeof env[x] === "object" && typeof env[x].fetch === "function"); return k ? env[k] : null; };
const arGet = (env) => cached("ar", 2500, 20000, async () => { const r = await arenaOf(env).fetch("https://arena/api/follow", { headers: { accept: "application/json" }, ...lim(5000) }); if (!r.ok) throw new Error("arena " + r.status); const f = await r.json(); if (!Array.isArray(f.proven) || !Array.isArray(f.open)) throw new Error("not an arena"); return f; });
const arRank = (a, b) => arCore(b.v) - arCore(a.v) || (+b.v.tot || 0) - (+a.v.tot || 0);
function arMoves(f, now) {   // one entry per coin, round and side
  const W = new Map(f.proven.filter((v) => v && COINS.includes(v.coin) && arWin(v)).map((v) => [v.coin + "|" + v.id, v])), G = new Map(), calls = Array.isArray(f.calls) ? f.calls : [];
  const add = (x, sold) => { const v = x && W.get(x.coin + "|" + x.id); if (!v || !["UP", "DOWN"].includes(x.side) || !/^KX[A-Z0-9-]{5,40}$/.test(String(x.tk))) return; const cl = +x.close || Math.ceil((+x.t + 1) / 900) * 900; if (!(cl > now)) return;
    const k = x.tk + "|" + x.side, g = G.get(k) || { coin: x.coin, side: x.side, ticker: x.tk, closeAt: cl, m: [] }; G.set(k, g); if (!g.m.some((y) => y.v.id === v.id)) g.m.push({ v, t: +x.t, ask: sold ? null : +x.ask, sold: sold ? +x.e || now : 0 }); };
  for (const x of f.open) add(x, 0); for (const x of Array.isArray(f.sold) ? f.sold : []) add(x, 1);
  const all = [...G.values()], both = (g) => all.some((h) => h.ticker === g.ticker && h.side !== g.side);
  return all.map((g) => { const m = g.m.sort((a, b) => a.t - b.t || arRank(a, b)), L = m[0], c = calls.find((x) => x.tk === g.ticker && x.side === g.side), ask = L.ask || (c && +c.ask) || (m.find((y) => y.ask) || {}).ask || null;
    return { coin: g.coin, side: g.side, ticker: g.ticker, closeAt: g.closeAt, ask, t: L.t, by: String(L.v.name).slice(0, 80), n: m.length, out: m.filter((y) => y.sold).length, cashed: L.sold ? 1 : 0, split: both(g) ? 1 : 0 }; }).sort((a, b) => b.t - a.t);
}
// the ones that also pass the real-money rules: 60¢+, not SOL, fresh, and the winners agree. This is what gets an alert.
function arPicks(f, now) {
  const out = []; for (const c of COINS) { if (c === "SOL") continue; const V = f.proven.filter((v) => v && v.coin === c && arWin(v)), by = {}; for (const x of f.open) { const v = x && x.coin === c && V.find((y) => y.id === x.id); if (v && ["UP", "DOWN"].includes(x.side) && +x.close > now) (by[x.tk] = by[x.tk] || []).push({ v, x }); }
    for (const tk of Object.keys(by)) { const okA = ({ v, x }) => x.ask >= 60 && (x.ask <= 74 || (x.ask <= 85 && v.hi && v.hi.n >= 10 && v.hi.tot > 0)), sd = (a) => new Set(a.map((q) => q.x.side)).size, core = by[tk].filter((q) => arCore(q.v)), fr = by[tk].filter((q) => now - q.x.t <= 90).sort(arRank), cf = fr.filter((q) => arCore(q.v));
      if (sd(cf) > 1) continue; let p = cf.find(okA); if (!p) { const ex = fr.filter((q) => !arCore(q.v)); if (sd(ex.concat(core)) > 1) continue; p = ex.find(okA); } if (p) out.push({ coin: c, side: p.x.side, ticker: tk, ask: p.x.ask, closeAt: +p.x.close, id: p.v.id, n: by[tk].filter((q) => q.x.side === p.x.side).length }); } }
  return out;
}
async function arView(env, now) {
  if (!arenaOf(env)) return null; const f = await arGet(env), W = new Set(f.proven.filter((v) => v && arWin(v) && COINS.includes(v.coin)).map((v) => v.id));
  return { late: !(now - +f.beat < 300), n: W.size, moves: arMoves(f, now).slice(0, 12), past: (Array.isArray(f.calls) ? f.calls : []).filter((c) => c && c.pnl != null && c.st !== "open" && COINS.includes(c.coin)).slice(0, 8).map((c) => ({ coin: c.coin, side: c.side, ask: +c.ask, st: String(c.st), pnl: +c.pnl, n: +c.n })) };
}
async function arAlerts(env, kv, subs, now) {
  if (!arenaOf(env) || !subs.some((s) => s.kinds.includes("arena"))) return 0; const f = await arGet(env); if (!(now - +f.beat < 300)) return 0; let n = 0;
  for (const p of arPicks(f, now)) { const tag = "ar_" + p.ticker; if (SENT.has(tag) || p.closeAt - now < 45) continue; const q = await cached("q" + p.coin, 900, 3000, () => bot(env, "/api/q?coin=" + p.coin)).catch(() => null), a = q && q.ticker === p.ticker ? (p.side === "UP" ? q.yes : q.no) : null, bad = a != null && (a > p.ask + 2 || a <= p.ask - 8);
    if (!(await kv.get("push:ar:" + p.ticker))) await kv.put("push:ar:" + p.ticker, JSON.stringify(p), { expirationTtl: 1800 });
    n += await pushOut(kv, subs, { kind: "arena", tag, ttl: p.closeAt - now, msg: { title: `${bad ? "SKIP · " : ""}🏟 ${p.coin} ${p.side} · Arena winners`, body: a == null ? `${p.n} bought around ${p.ask}¢. Skip it above ${p.ask + 2}¢.` : bad ? `Bought at ${p.ask}¢, now ${a}¢. ${a > p.ask ? "Too late, skip it." : "It's moving against them."}` : `${p.n} bought around ${p.ask}¢, now ${a}¢. Skip it above ${p.ask + 2}¢.`, tag, cl: p.closeAt, coin: p.coin, go: "live" } }); }
  for (const s of Array.isArray(f.sold) ? f.sold : []) { if (!s || !(now - +s.e < 240) || SENT.has("arx_" + s.tk)) continue; let p = null; try { p = JSON.parse(await kv.get("push:ar:" + s.tk)); } catch (e) {} if (!p || p.id !== s.id || p.side !== s.side || !(p.closeAt > now)) continue;
    n += await pushOut(kv, subs, { kind: "arena", tag: "arx_" + s.tk, ttl: p.closeAt - now, msg: { title: `🏟 ${p.coin} ${p.side}: the arena cashed out`, body: `The winner behind this call just sold. It bought at ${p.ask}¢.`, tag: "arx_" + s.tk, cl: p.closeAt, coin: p.coin, go: "live" } }); }
  return n;
}
