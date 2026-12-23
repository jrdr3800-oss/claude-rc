// ---- 🐋 whales on the crew app: read straight from Kalshi's public trades, only while someone is watching or wants whale alerts
const WHM = new Map(), W_BIG = 2.5;
const whalesNow = (env) => cached("wh", 8000, 20000, async () => {
  const out = {}; await Promise.all(COINS.map(async (c, i) => { try { if (i) await new Promise((r) => setTimeout(r, i * 150)); // spaced out: Kalshi limits how much one address can ask for
    const now = Date.now() / 1000, cl = Math.ceil((now + 0.001) / 900) * 900, b = C.get("q" + c)?.v, m = b && b.ticker && Math.abs(b.closeAt - cl) < 2 ? b : await cached("q" + c, 900, 6000, () => bot(env, "/api/q?coin=" + c)); if (!m.ticker || !(m.closeAt > now)) return;
    let Z = WHM.get(c); if (!Z || Z.tk !== m.ticker) WHM.set(c, Z = whNew(m.ticker)); let cur = "", rows = []; const from = Math.floor(Z.last && now - Z.last < 95 ? Z.last - 2 : m.closeAt - 900);
    for (let i = 0; i < 3; i++) { const j = await jget(`${KA}/markets/trades?limit=1000&ticker=${m.ticker}&min_ts=${from}${cur ? "&cursor=" + encodeURIComponent(cur) : ""}`); rows = rows.concat(j.trades || []); cur = j.cursor || ""; if (!cur || (j.trades || []).length < 1000) break; }
    whAdd(Z, c, rows); const t = Date.now() / 1000; out[c] = { tk: m.ticker, cl: m.closeAt, size: WT[c], g: whGuess(Z, c, t, m.closeAt - t), w: Z.w.slice(-3).reverse(), all: Z.w }; } catch (e) {} }));
  if (!Object.keys(out).length) throw new Error("no trades"); return out; });
async function whView(env) { const o = await whalesNow(env); return { hit: WF.hit, base: WF.base, c: Object.fromEntries(Object.entries(o).map(([c, { all, ...x }]) => [c, x])) }; }
async function whAlerts(env, kv, subs, now) {   // only the giants, one per coin and round
  if (!subs.some((s) => s.kinds.includes("whale"))) return 0; const o = await whalesNow(env); let n = 0;
  for (const c in o) { const x = o[c], w = x.all.filter((y) => y[3] >= W_BIG * x.size && now - y[0] < 60).pop(), left = x.cl - now; if (!w || left < 60) continue; const tag = "wh_" + x.tk, up = w[1] ? "UP" : "DOWN";
    n += await pushOut(kv, subs, { kind: "whale", tag, ttl: left, msg: { title: `🐋 ${c} whale: $${w[3].toLocaleString("en-US")} on ${up}`, body: `One order, at ${Math.round(w[2])}¢. Good to know, not a call. Copying whales hasn't been a winner.`, tag, cl: x.cl, coin: c, go: "chart" } }); }
  return n;
}
