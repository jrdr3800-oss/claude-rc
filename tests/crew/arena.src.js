// ---- the arena's winners: what they buy and when they sell, straight from Oshi Arena. Service binding ARENA -> nova. Nothing here can trade.
// Follows the arena's own CALLS list: every version it calls proven or strong on that coin, any price, all 4 coins.
// When several buy together, one of them is followed for the cash-out: the first in, then the two steady versions, then the best earner. Quick +4¢/+6¢ sellers go last.
const AR_CORE = ["bestCv", "g3"], arCore = (v) => AR_CORE.includes(v.id), arQuick = (v) => /sells? (at )?\+[1-9](?!\d)/i.test(String(v.name || ""));
const arenaOf = (env) => { const k = Object.keys(env).find((x) => x.trim().toUpperCase() === "ARENA" && env[x] && typeof env[x] === "object" && typeof env[x].fetch === "function"); return k ? env[k] : null; };
const arGet = (env) => cached("ar", 2500, 20000, async () => { const r = await arenaOf(env).fetch("https://arena/api/follow", { headers: { accept: "application/json" }, ...lim(5000) }); if (!r.ok) throw new Error("arena " + r.status); const f = await r.json(); if (!Array.isArray(f.proven) || !Array.isArray(f.open)) throw new Error("not an arena"); return f; });
const arRank = (a, b) => arQuick(a.v) - arQuick(b.v) || arCore(b.v) - arCore(a.v) || (+b.v.tot || 0) - (+a.v.tot || 0);
function arMoves(f, now) {   // one entry per coin, round and side
  const W = new Map(f.proven.filter((v) => v && COINS.includes(v.coin)).map((v) => [v.coin + "|" + v.id, v])), G = new Map(), calls = Array.isArray(f.calls) ? f.calls : [];
  const add = (x, sold) => { const v = x && W.get(x.coin + "|" + x.id); if (!v || !["UP", "DOWN"].includes(x.side) || !/^KX[A-Z0-9-]{5,40}$/.test(String(x.tk))) return; const cl = +x.close || Math.ceil((+x.t + 1) / 900) * 900; if (!(cl > now)) return;
    const k = x.tk + "|" + x.side, g = G.get(k) || { coin: x.coin, side: x.side, ticker: x.tk, closeAt: cl, m: [] }; G.set(k, g); if (!g.m.some((y) => y.v.id === v.id)) g.m.push({ v, t: +x.t, ask: sold ? null : +x.ask, sold: sold ? +x.e || now : 0 }); };
  for (const x of f.open) add(x, 0); for (const x of Array.isArray(f.sold) ? f.sold : []) add(x, 1);
  const all = [...G.values()], both = (g) => all.some((h) => h.ticker === g.ticker && h.side !== g.side);
  return all.map((g) => { const m = g.m.sort((a, b) => a.t - b.t || arRank(a, b)), L = m[0], c = calls.find((x) => x.tk === g.ticker && x.side === g.side), ask = L.ask || (c && +c.ask) || (m.find((y) => y.ask) || {}).ask || null;
    return { coin: g.coin, side: g.side, ticker: g.ticker, closeAt: g.closeAt, ask, t: L.t, by: String(L.v.name).slice(0, 80), n: m.length, out: m.filter((y) => y.sold).length, cashed: L.sold ? 1 : 0, split: both(g) ? 1 : 0 }; }).sort((a, b) => b.t - a.t);
}
// fresh buys worth an alert: one per coin, round and side
function arBuys(f, now) {
  const W = new Map(f.proven.filter((v) => v && COINS.includes(v.coin)).map((v) => [v.coin + "|" + v.id, v])), G = new Map(), sides = new Map();
  for (const x of f.open) { const v = x && W.get(x.coin + "|" + x.id); if (!v || !["UP", "DOWN"].includes(x.side) || !(+x.close > now) || !(x.ask > 0 && x.ask < 100) || !/^KX[A-Z0-9-]{5,40}$/.test(String(x.tk))) continue;
    sides.set(x.tk, (sides.get(x.tk) || new Set()).add(x.side)); const k = x.tk + "_" + x.side; G.set(k, (G.get(k) || []).concat({ v, x, t: +x.t })); }
  return [...G].map(([k, g]) => { const p = g.sort((a, b) => a.t - b.t || arRank(a, b))[0]; return now - p.t > 90 ? null : { k, coin: p.x.coin, side: p.x.side, ticker: p.x.tk, ask: +p.x.ask, closeAt: +p.x.close, id: p.v.id, n: g.length, split: sides.get(p.x.tk).size > 1 ? 1 : 0 }; }).filter(Boolean);
}
async function arView(env, now) {
  if (!arenaOf(env)) return null; const f = await arGet(env), W = new Set(f.proven.filter((v) => v && COINS.includes(v.coin)).map((v) => v.id));
  return { late: !(now - +f.beat < 300), live: f.real ? 1 : 0, n: W.size, moves: arMoves(f, now).slice(0, 12), past: (Array.isArray(f.calls) ? f.calls : []).filter((c) => c && c.pnl != null && c.st !== "open" && COINS.includes(c.coin)).slice(0, 8).map((c) => ({ coin: c.coin, side: c.side, ask: +c.ask, st: String(c.st), pnl: +c.pnl, n: +c.n })) };
}
async function arAlerts(env, kv, subs, now) {
  if (!arenaOf(env) || !subs.some((s) => s.kinds.includes("arena"))) return 0; const f = await arGet(env); if (!(now - +f.beat < 300)) return 0; let n = 0;
  for (const p of arBuys(f, now)) { const tag = "ar_" + p.k; if (SENT.has(tag) || p.closeAt - now < 45) continue; const q = await cached("q" + p.coin, 900, 3000, () => bot(env, "/api/q?coin=" + p.coin)).catch(() => null), a = q && q.ticker === p.ticker ? (p.side === "UP" ? q.yes : q.no) : null, say = `${p.split ? "Winners are split. " : ""}${p.n} bought around`, bad = a != null && (a > p.ask + 2 || a <= p.ask - 8);
    if (!(await kv.get("push:ar:" + p.k))) await kv.put("push:ar:" + p.k, JSON.stringify(p), { expirationTtl: 1800 });
    n += await pushOut(kv, subs, { kind: "arena", tag, ttl: p.closeAt - now, msg: { title: `${bad ? "SKIP · " : ""}🏟 ${p.coin} ${p.side} · Arena ${f.real ? "winners" : "practice"}`, body: a == null ? `${say} ${p.ask}¢. Skip it above ${p.ask + 2}¢.` : bad ? `Bought at ${p.ask}¢, now ${a}¢. ${a > p.ask ? "Too late, skip it." : "It's moving against them."}` : `${say} ${p.ask}¢, now ${a}¢. Skip it above ${p.ask + 2}¢.`, tag, cl: p.closeAt, coin: p.coin, go: "live" } }); }
  for (const s of Array.isArray(f.sold) ? f.sold : []) { if (!s || !(now - +s.e < 240)) continue; const k = s.tk + "_" + s.side; if (SENT.has("arx_" + k)) continue; let p = null; try { p = JSON.parse(await kv.get("push:ar:" + k)); } catch (e) {} if (!p || p.id !== s.id || !(p.closeAt > now)) continue;
    n += await pushOut(kv, subs, { kind: "arena", tag: "arx_" + k, ttl: p.closeAt - now, msg: { title: `🏟 ${p.coin} ${p.side}: the arena cashed out`, body: `The winner behind this call just sold. It bought at ${p.ask}¢.`, tag: "arx_" + k, cl: p.closeAt, coin: p.coin, go: "live" } }); }
  return n;
}
