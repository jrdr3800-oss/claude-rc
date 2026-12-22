// Builds Oshi 6.1.3 from Oshi 6.1.2: node build-6.1.3.mjs "<in>" "<out>"
// 1) checked trades are kept past the 500-trade limit (own KV key "hist")  2) /api/honest splits Ultimate / Classic and both halves
// 3) the backup sell asks Kalshi again what is held right before it is sent.  No calling rules changed.
import fs from "fs";
const [, , IN, OUT] = process.argv;
let s = fs.readFileSync(IN, "utf8");
const R = (a, b, tag) => { const n = s.split(a).length - 1; if (n !== 1) throw new Error("anchor " + tag + " matched " + n + "x"); s = s.replace(a, () => b); };
R('const BUILD = "6.1.2";', 'const BUILD = "6.1.3";', "build");
R(`  if (d.trades.length > 500) d.trades = d.trades.slice(-500);
`, `  if (d.trades.length > 500) { await histKeep(env, d.trades.slice(0, -500)); d.trades = d.trades.slice(-500); }
`, "trim");
R(`async function cSave(env, d) {`, `// 6.1.3: trades that carry a price check or 3/2/1-minute prices move here when they leave the 500-trade list, so long tests keep all their data.
// Own key, only touched when a trade drops off; a storage error here never stops the engine's own save.
const HIST_MAX = 4000;
const histRow = (t) => ({ coin: t.coin, side: t.side, ticker: t.ticker, tier: t.tier, ask: t.ask, n: t.n, p: t.p, left: t.left, closeAt: t.closeAt, ts: t.ts, pnl: t.pnl, won: t.won, sold: t.sold, sell: t.sell ? { bid: t.sell.bid, left: t.sell.left } : undefined, heldWon: t.heldWon, b3: t.b3, b2: t.b2, b1: t.b1, xlo: t.xlo, xhi: t.xhi, hf: t.hf, real: t.real });
async function histKeep(env, old) {
  try { const add = old.filter((t) => t && t.pnl != null && !t.test && (t.hf || t.b3 != null)); if (!add.length) return;
    const h = (await env.OSHI.get("hist", "json")) || [], seen = new Set(h.map(cTid));
    for (const t of add) if (!seen.has(cTid(t))) h.push(histRow(t));
    await env.OSHI.put("hist", JSON.stringify(h.slice(-HIST_MAX))); } catch (e) {}
}
async function histAll(env, d) {   // kept trades + the current list, each once, oldest first; a paper reset hides older ones
  let h = []; try { h = (await env.OSHI.get("hist", "json")) || []; } catch (e) {}
  const now = d.trades || [], seen = new Set(now.map(cTid)), from = (d.resetAt || 0) / 1000;
  return h.filter((t) => t && !seen.has(cTid(t)) && (t.closeAt || t.ts) >= from).concat(now);
}
async function cSave(env, d) {`, "hist");
R(`  return { checked: g(T), couldFill: g(T.filter((t) => t.hf.f === 1)), ranAway: g(T.filter((t) => t.hf.f === 0)),`,
`  const part = (a) => { const c = a.filter((t) => t.hf.f === 1).sort((x, y) => (x.closeAt || 0) - (y.closeAt || 0)), m = Math.floor(c.length / 2);   // 6.1.3
    return { couldFill: g(c), ranAway: g(a.filter((t) => t.hf.f === 0)), firstHalf: g(c.slice(0, m)), secondHalf: g(c.slice(m)) }; };
  return { checked: g(T), couldFill: g(T.filter((t) => t.hf.f === 1)), ranAway: g(T.filter((t) => t.hf.f === 0)),
    all: part(T), ultimate: part(T.filter((t) => t.tier === "plus")), classic: part(T.filter((t) => t.tier === "classic")),`, "honest");
R(`const d = await cLoad(env); return json(honestCalc(d)); }   // 6.0.2`, `const d = await cLoad(env); return json(honestCalc({ trades: await histAll(env, d) })); }   // 6.0.2
      if (url.pathname === "/api/hist") { if (!env || !env.OSHI) return json({ error: "no KV" }, 503); const d = await cLoad(env); return json({ build: BUILD, trades: (await histAll(env, d)).filter((t) => t && t.pnl != null && !t.test && (t.hf || t.b3 != null)).map(histRow) }); }   // 6.1.3`, "route");
R(`function v1Stats(d, nowS) {`, `function v1Stats(d, nowS, hist) {`, "v1a");
R(`  const H = T.filter((t) => t.hf && (t.hf.f === 0 || t.hf.f === 1));`, `  const chk = (t) => t.hf && (t.hf.f === 0 || t.hf.f === 1), H = (hist || T).filter((t) => t && t.pnl != null && !t.test && chk(t));`, "v1b");
R(`unchecked: T.length - H.length,`, `unchecked: T.filter((t) => !chk(t)).length,`, "v1c");
R(`v1Stats(d, nowS))); }`, `v1Stats(d, nowS, await histAll(env, d)))); }`, "v1d");
R(`without the reduce-only cap (count is capped to what you hold)
    used = `, `without the reduce-only cap (count is capped to what you hold)
    // 6.1.3: ask Kalshi again right before it. If the position is already gone (sold in the app or by another bot) or Kalshi can't say, nothing is sent and the next look tries again.
    const h2 = await rHeld(env, p.tk), have = h2 == null ? 0 : Math.floor(p.side === "UP" ? h2 : -h2);
    if (have >= 1) { const nB = Math.min(have, p.n);
    used = `, "sell1");
R(`rr2(p.n * (1 - used / 100) + 0.1)); } catch {} SR++; const r2 = await rSellOrder(env, p, p.n, used, "oshi-s-" + now + "-1", true); if (r2 && (r2.ok || !r.ok)) r = r2; }`,
  `rr2(nB * (1 - used / 100) + 0.1)); } catch {} SR++; const r2 = await rSellOrder(env, p, nB, used, "oshi-s-" + now + "-1", true); if (r2 && (r2.ok || !r.ok)) r = r2; } }`, "sell2");
fs.writeFileSync(OUT, s); console.log("wrote", OUT, s.length);
