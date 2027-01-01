// node same643.mjs <new worker> <old worker> <db.json>   eth: hundreds of pretend rounds through both versions, SOL included. Same calls, cash-outs, orders and tail alerts.
import fs from "fs";
const load = async (f, tag) => { const p = new URL("./_s643_" + tag + process.pid + ".mjs", import.meta.url); fs.writeFileSync(p, fs.readFileSync(f, "utf8") + `\nexport const __t = { cPass, cLoad, cSave, cSettle, rLoad, rSave, RDEF, realHandler, set: (k, v) => { eval(k + " = v"); }, get: (k) => eval(k) };\n`); const m = await import(p.href); fs.unlinkSync(p); return Object.assign({}, m.__t, { W: m.default }); };
const N = await load(process.argv[2], "new"), O = await load(process.argv[3], "old"), DB = JSON.parse(fs.readFileSync(process.argv[4], "utf8"));
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? "  ok  " : "  FAIL ") + m); };
const kv = () => { const m = new Map(); return { m, async get(k, t) { t = t && t.type || t; const v = m.has(k) ? m.get(k) : null; return v == null ? null : t === "json" ? JSON.parse(v) : v; }, async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); }, async list() { return { keys: [] }; } }; };
const RN = Date.now.bind(Date), rST = setTimeout; globalThis.setTimeout = (f, ms, ...a) => rST(f, Math.min(ms || 0, 1), ...a);
let CLOCK = Math.ceil(RN() / 9e5) * 9e5; Date.now = () => CLOCK; const tiny = (n = 3) => new Promise((r) => rST(r, n)), PIN = "739215";
globalThis.fetch = async () => new Response("{}", { status: 503 });
const bk = (y) => ({ orderbook_fp: { yes_dollars: [[((y - 1) / 100).toFixed(2), "500"]], no_dollars: [[((100 - y) / 100).toFixed(2), "500"]] } });
const g = (k) => N.get(k), near = (a, b, e = 1e-9) => Math.abs(a - b) < e;

// ---------- one pretend market for all coins ----------
const C4 = ["BTC", "ETH", "SOL", "XRP"]; let seed = 1; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
async function setup(T, R0 = {}) {
  const env = { OSHI: kv(), KALSHI_KEY_ID: "k", KALSHI_PRIVATE_KEY: "p", PIN }, orders = [], held = {}, push = [];
  T.set("CLAIM_WAIT", 1); T.set("RUN_ID", "r" + Math.random()); T.get("CLAIMED").clear(); T.set("RUN_END", 0); T.set("BADHRS", new Set()); T.set("PROOFT", []); T.set("CMEM", null); T.set("SAVEAT", 0); T.set("dlogAdd", () => {}); T.set("cBasis", async () => 0);
  T.set("rFundShard", async () => {}); T.set("pushAll", async (e, x) => { push.push(x); });
  T.set("liveReq", async (e, m, p, b) => { if (m === "POST" && p.startsWith("/portfolio/events/orders")) { orders.push(b); const n = +b.count, tk = b.ticker; held[tk] = (held[tk] || 0) + (b.side === "bid" ? n : -n); return { ok: true, j: { order: { order_id: "1", fill_count_fp: String(b.count), average_fill_price: b.price, average_fee_paid: "0.02" } } }; } if (/positions/.test(p)) return { ok: true, j: { market_positions: Object.entries(held).map(([ticker, x]) => ({ ticker, position_fp: String(x), position: x })) } }; return { ok: true, j: { balance: 1e7, orders: [] } }; });
  await env.OSHI.put("real", JSON.stringify({ ...T.RDEF, v5129: 1, v5218: 1, v514: 1, v5229: 1, v21: 1, v394: 1, v397: 1, armed: true, tiers: "manual", guards: { proof: false, hourGuard: false }, per: 2, day: 100, max: 50, ...R0 }));
  const R = await T.rLoad(env); T.set("RCUR", R); const d = await T.cLoad(env); d.cfg = { ...d.cfg, armed: true, alerts: false, v530: 1, feed: "book", kcal: false, coins: { BTC: true, ETH: true, SOL: true, XRP: true } }; await T.cSave(env, d); return { T, env, orders, R, d, held, push };
}
const tkOf = (c, close) => "KX" + c + "15M-T" + close;
function world(S, M) { const T = S.T, close = M.close; T.set("SR", 0); for (const k of Object.keys(T.get("CMIN"))) delete T.get("CMIN")[k];
  const mk = (c) => { const y = M.y[c]; return { ticker: tkOf(c, close), floor_strike: 100, close_time: new Date(close * 1e3).toISOString(), yes_ask: y, yes_bid: y - 1, no_ask: 101 - y, no_bid: 100 - y, book_live: 1 }; }, co = (u) => C4.find((c) => String(u).includes("KX" + c)) || "BTC";
  T.set("cMarket", async (c) => mk(c)); T.set("cGet", async (u) => (/orderbook/.test(u) ? bk(M.y[co(u)]) : null)); T.set("kBookJ", async (tk) => bk(M.y[co(tk)])); T.set("kMarketsRes", async (c) => new Response(JSON.stringify({ markets: [mk(c)] })));
  T.set("cModel", (c) => M.p[c]); T.set("cSeconds", async (c) => Object.assign(Array.from({ length: 60 }, () => M.px[c]), { flow: { buy: 50 + 50 * M.f[c], sell: 50 - 50 * M.f[c], f: M.f[c] }, zf: 0 })); T.set("cbRaw", async (c) => M.k[c]); T.set("result", async (tk) => ({ result: M.win[co(tk)] ? "yes" : "no", value: 101 })); }
const candles = (close, now, wob) => { const a = [], t0 = Math.floor(now / 60) * 60; let c = 100; for (let t = close - 900 - 1200; t <= t0; t += 60) { const o = c; c = 100 + (rnd() - 0.5) * wob; a.push([t, Math.min(o, c) - 0.1, Math.max(o, c) + 0.1, o, c, 5]); } return a.reverse(); };
const strip = (o) => { const { cr, sv, ...x } = JSON.parse(JSON.stringify(o)); return x; };

console.log("-- same calls, same cash-outs, same orders as the old version");
{ const T0 = RN(), sum = {}; for (const tiers of ["manual", "mirror", "both", "all", "plus", "edge", "classic"]) { const A = await setup(N, { tiers }), B = await setup(O, { tiers }); seed = 77 + tiers.length * 31 + tiers.charCodeAt(0); let calls = 0, cash = 0, same = 1, tagged = 0;
    for (let r = 0; r < 60; r++) { const close = Math.ceil((CLOCK + 1000) / 9e5) * 900, M = { close, y: {}, p: {}, px: {}, f: {}, k: {}, win: {} };
      for (const c of C4) { const up = rnd() < 0.5, pr = 41 + Math.floor(rnd() * 27), ps = Math.min(0.95, pr / 100 + 0.06 + rnd() * 0.2); M.y[c] = up ? pr : 101 - pr; M.p[c] = up ? ps : 1 - ps; M.px[c] = up ? 101 : 99; M.f[c] = (rnd() < 0.8 ? 1 : -1) * (up ? 1 : -1) * rnd(); M.win[c] = rnd() < 0.6 === up; }
      for (const left of [400, 340, 280, 230, 190, 120, 60]) { CLOCK = (close - left) * 1000; for (const c of C4) { M.k[c] = candles(close, CLOCK / 1000, 3); if (left < 400) { const j = Math.round((rnd() - 0.45) * 24); M.y[c] = Math.max(3, Math.min(97, M.y[c] + j)); M.p[c] = Math.max(0.02, Math.min(0.98, M.p[c] + (rnd() - 0.5) * 0.2)); } }
        const at0 = CLOCK; for (const S of [A, B]) { CLOCK = at0; world(S, M); await S.T.cPass(S.env, S.d, {}); await tiny(1); } CLOCK = at0 + 2000; }
      calls += A.d.open.length; cash += A.d.open.filter((o) => o.sold).length; tagged += A.d.open.filter((o) => o.cr != null).length;
      const x = JSON.stringify(A.d.open.map(strip)), y = JSON.stringify(B.d.open.map(strip)); if (x !== y) { same = 0; console.log("   differs", tiers, r, x.slice(0, 300), y.slice(0, 300)); break; }
      const sx = (S) => JSON.stringify(S.d.open.filter((o) => o.coin === "SOL").map((o) => [o.side, o.ask, o.n, o.p, o.tier, o.maxp, o.sell])); if (sx(A) !== sx(B)) { same = 0; console.log("   SOL paper differs", tiers, r); break; }
      CLOCK = (close + 20) * 1000; for (const S of [A, B]) { world(S, M); await S.T.cSettle(S.d, CLOCK / 1000); S.R.pos = []; } }
    const sol = (S) => S.orders.filter((o) => /SOL/.test(o.ticker)).length, no = (S) => JSON.stringify(S.orders.filter((o) => true).map((o) => [o.ticker, o.side, o.count, o.price])), pf = (T) => JSON.stringify(T.map((t) => [t.coin, t.ticker, t.won, Math.round(t.pnl * 1e4)]));
    sum[tiers] = [calls, cash, B.orders.length, sol(B)]; ok(same && calls > 60 && pf(A.d.trades) === pf(B.d.trades), tiers + ": " + calls + " calls, " + cash + " cash-outs, every one the same, and the same profit"); ok(no(A) === no(B), "  the same " + A.orders.length + " real orders"); ok(sol(A) === sol(B), "  SOL orders too: " + sol(A)); if (tiers === "mirror") ok(sol(B) > 0 && B.orders.length > 50, "  the old version did send SOL orders here, so this test can see one");
    const Pa = A.push.filter((x) => x.qa && x.qa.cmd === "tail"), Pb = B.push.filter((x) => x.qa && x.qa.cmd === "tail"); ok(JSON.stringify(Pa.map((x) => [x.title, x.body, x.tag, x.url, x.qa])) === JSON.stringify(Pb.filter((x) => true).map((x) => [x.title, x.body, x.tag, x.url, x.qa])), "  the same " + Pa.length + " tail alerts, word for word"); } }

console.log(fail ? "FAILED " + fail : "ALL PASS " + pass); process.exit(fail ? 1 : 0);
