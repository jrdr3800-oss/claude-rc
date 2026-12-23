// Tests for 6.1.5's wider arena copying: node t615.mjs <worker.js> <6.1.4 worker.js> [live /api/follow json]
// Real engine code, pretend Kalshi: no order can leave this file.
import fs from "fs";
const load = async (f, tag, names) => { const p = new URL("./_t615_" + tag + ".mjs", import.meta.url); fs.writeFileSync(p, fs.readFileSync(f, "utf8") + `\nexport const __t = { ${names}, set: (k, v) => { eval(k + " = v"); }, get: (k) => eval(k) };\n`); const m = await import(p.href + "?" + Date.now()); fs.unlinkSync(p); return m.__t; };
const N = await load(process.argv[2], "new", "cPass, cLoad, rLoad, RDEF, folLoad, folUse, folPick"), O = await load(process.argv[3], "old", "cPass, cLoad, rLoad, RDEF, folLoad");
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? "  ok  " : "  FAIL ") + m); };
const kv = () => { const m = new Map(); return { m, async get(k, t) { const v = m.has(k) ? m.get(k) : null; return v == null ? null : t === "json" ? JSON.parse(v) : v; }, async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); }, async list({ prefix }) { return { keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }; } }; };
const realST = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => realST(f, Math.min(ms || 0, 1), ...a);   // no real waiting
globalThis.fetch = async () => new Response("{}", { status: 404 });
const band = { n: 20, w: 15, tot: 10 };
const V = (id, name, coin = "BTC", o = {}) => ({ id, coin, name, n: 400, w: 260, tot: 600, how: "strong", lo: band, hi: band, ...o });
const CORE = V("bestCv", "🔥 Best edge · sell at value", "BTC", { tot: 590 }), G3 = V("g3", "🧬 calm + guard ✦ sells at Hora's value", "BTC", { tot: 540 }), BEST = V("best", "🔥 Best edge", "BTC", { tot: 700 }), BZ = V("bestZ", "🔥 Best edge · 30–70¢");
const TK = (c) => "KX" + c + "15M-26DEC230200-00";
const B = (id, side, ask, coin = "BTC", o = {}) => ({ id, coin, tk: TK(coin), side, ask, fair: ask + 15, t: Date.now() / 1000 - 5, close: Date.now() / 1000 + 400, ...o });
// one look of the real engine with real money armed; returns the orders it tried to send
async function look(T, { proven, open = [], sold = [], price = {}, R0 = {}, pos = [] }) {
  const env = { OSHI: kv(), KALSHI_KEY_ID: "k", KALSHI_PRIVATE_KEY: "p", PIN: "739215", ARENA: { fetch: async () => new Response(JSON.stringify({ proven, open, sold, beat: Date.now() / 1000 })) } };
  const orders = [], now = Date.now(), pr = (c) => price[c] || 65, close = new Date(now + 400000).toISOString();
  T.set("CLAIM_WAIT", 1); T.set("RUN_ID", "r" + Math.random()); T.get("CLAIMED").clear(); T.set("SR", 0); T.set("RUN_END", now + 60000);
  T.set("cMarket", async (c) => ({ ticker: TK(c), floor_strike: 100, close_time: close, yes_ask_dollars: String(pr(c) / 100), yes_bid_dollars: String((pr(c) - 1) / 100), no_ask_dollars: String((101 - pr(c)) / 100), no_bid_dollars: String((100 - pr(c)) / 100), yes_ask: pr(c), yes_bid: pr(c) - 1, no_ask: 101 - pr(c), no_bid: 100 - pr(c) }));
  T.set("kBookJ", async (tk) => { const c = /KX(\w+)15M/.exec(tk)[1]; return { orderbook_fp: { yes_dollars: [[((pr(c) - 1) / 100).toFixed(2), "500"]], no_dollars: [[((100 - pr(c)) / 100).toFixed(2), "500"]] } }; });
  T.set("cSeconds", async () => null);
  T.set("liveReq", async (e, m, p, b) => { if (m === "POST" && p.startsWith("/portfolio/events/orders")) { orders.push(b); const y = +b.price; return { ok: true, j: { order: { order_id: "1", fill_count_fp: String(b.count), average_fill_price: String(y), average_fee_paid: "0.02" } } }; } const hp = pos.filter((q) => p.includes(q.tk)).map((q) => ({ ticker: q.tk, position: q.side === "UP" ? q.n : -q.n, position_fp: String(q.side === "UP" ? q.n : -q.n) })); return { ok: true, j: { balance: 100000, orders: [], market_positions: hp } }; });
  await env.OSHI.put("real", JSON.stringify(Object.assign({}, T.RDEF, { v5129: 1, v5218: 1, v514: 1, v21: 1, folBank: 10, folFrom: 1 }, { armed: true, tiers: "edge", per: 1, day: 3, max: 20, auto: true, below: 95, pos: pos.map((q) => ({ ...q })), L: [] }, R0)));
  const R = await T.rLoad(env); Object.assign(R, { armed: true, tiers: "edge", per: 1, day: 3, max: 20, folBank: 10, folFrom: 1, pos: pos.map((q) => ({ ...q })), L: [] }, R0); T.set("RCUR", R);
  const d = await T.cLoad(env); d.cfg = Object.assign({}, d.cfg, { armed: true, v530: 1, feed: "book", coins: { BTC: true, ETH: true, SOL: true, XRP: true } });
  await T.folLoad(env, true); T.set("FOLT", Date.now()); await T.cPass(env, d, {}); return { orders, R };
}
const buys = (r) => r.R.pos.map((p) => p.coin + " " + p.side + " " + p.fol).join(",");
const cmp = async (x) => { const a = await look(O, x), b = await look(N, x), w = (r) => JSON.stringify(r.orders.map((o) => ({ ...o, client_order_id: 0 }))); return { a, b, same: w(a) === w(b) && buys(a) === buys(b) }; };
let x = await cmp({ proven: [CORE, G3, BEST], open: [B("bestCv", "UP", 65), B("best", "UP", 65)] });
ok(x.same && buys(x.b) === "BTC UP bestCv", "her usual two still go first: same order as 6.1.4 (" + buys(x.b) + ")");
x = await cmp({ proven: [CORE, G3, BEST], open: [B("best", "UP", 65)] });
ok(x.a.orders.length === 0 && buys(x.b) === "BTC UP best", "another winner bets alone: 6.1.4 sat out, 6.1.5 copies it (" + buys(x.b) + ")");
ok(x.b.orders.length === 1 && +x.b.orders[0].count <= 2 && x.b.R.pos[0].cost < 1.4, "one small order: " + x.b.orders[0].count + " contract(s), $" + x.b.R.pos[0].cost);
x = await cmp({ proven: [CORE, G3, BEST, BZ], open: [B("best", "UP", 65), B("bestZ", "UP", 65)] });
ok(x.b.orders.length === 1, "ten winners on the same bet still make one order, not ten");
x = await cmp({ proven: [CORE, G3, BEST, BZ], open: [B("best", "UP", 65), B("bestZ", "DOWN", 65)] });
ok(x.b.orders.length === 0, "winners disagree on UP or DOWN: no bet");
x = await cmp({ proven: [CORE, G3, BEST], open: [B("bestCv", "DOWN", 65, "BTC", { t: Date.now() / 1000 - 300 }), B("best", "UP", 65)] });
ok(x.b.orders.length === 0, "never bets against a call her usual two are already in");
x = await cmp({ proven: [CORE, G3], open: [B("bestCv", "UP", 65), B("g3", "DOWN", 65)] });
ok(x.same && x.b.orders.length === 0, "usual two disagree: sits out, same as before");
x = await cmp({ proven: [CORE, BEST], open: [B("best", "UP", 45)], price: { BTC: 45 } });
ok(x.b.orders.length === 0, "under 60¢ still never copied");
x = await cmp({ proven: [CORE, BEST], open: [B("best", "UP", 65)], price: { BTC: 72 } });
ok(x.b.orders.length === 0, "price already ran away: still no order");
x = await cmp({ proven: [V("bestCv", CORE.name, "SOL"), V("best", BEST.name, "SOL")], open: [B("best", "UP", 65, "SOL")] });
ok(x.b.orders.length === 0, "SOL still off");
for (const [v, m] of [[V("bestS6", "🔥 Best edge · sell +6"), "sells at +6¢ (fees eat it)"], [V("g14", "🧬 Best edge · guarded ✦ sells at +4¢"), "sells at +4¢"], [V("q", "🔥 x", "BTC", { n: 199 }), "under 200 bets"], [V("q", "🔥 x", "BTC", { tot: 190 }), "under 50¢ a bet"], [V("q", "🔥 x", "BTC", { tot: -50 }), "losing"]]) { x = await cmp({ proven: [CORE, v], open: [B(v.id, "UP", 65)] }); ok(x.b.orders.length === 0, "not copied: " + m); }
x = await cmp({ proven: [CORE, V("bestSell", "🔥 Best edge · sell +10")], open: [B("bestSell", "UP", 65)] }); ok(x.b.orders.length === 1, "sell +10 is allowed");
x = await cmp({ proven: [CORE, BEST], open: [B("best", "UP", 65)], R0: { folBank: 0.5 } }); ok(x.b.orders.length === 0, "wallet empty: no more copies");
const L20 = Array.from({ length: 20 }, (_, i) => ({ day: N.get("rDay")(Date.now()), coin: "BTC", tk: "old" + i, tier: "follow", pnl: 0.01, t: Date.now() - 3600000 }));
x = await cmp({ proven: [CORE, BEST], open: [B("best", "UP", 65)], R0: { L: L20 } }); ok(x.b.orders.length === 0, "20 trades a day is still the most");
for (const R0 of [{ armed: false }, { tiers: "plus" }, { tiers: "mirror" }, { tiers: "manual" }]) { x = await cmp({ proven: [CORE, BEST], open: [B("best", "UP", 65), B("bestCv", "UP", 65)], R0 }); ok(x.same && x.b.orders.length === 0, "no copies with " + JSON.stringify(R0)); }
const held = { tk: TK("BTC"), coin: "BTC", side: "UP", n: 1, px: 0.62, cost: 0.64, t: Date.now() - 60000, close: Date.now() + 400000, tier: "follow", p: 0.8, fol: "best" };
x = await cmp({ proven: [CORE, BEST], open: [B("bestCv", "UP", 65)], pos: [{ ...held }] }); ok(!x.b.R.pos.some((p) => p.fol === "bestCv"), "already in on BTC this round: no second bet");
x = await cmp({ proven: [CORE, BEST], sold: [{ id: "best", coin: "BTC", tk: TK("BTC"), side: "UP", how: "cut" }], price: { BTC: 50 }, pos: [{ ...held }] });
ok(x.b.R.pos.length === 0 && x.b.orders.length === 1, "when the version she copied sells, she sells too");
x = await cmp({ proven: [CORE, BEST], sold: [{ id: "bestCv", coin: "BTC", tk: TK("BTC"), side: "UP", how: "cut" }], price: { BTC: 62 }, pos: [{ ...held }] });
ok(x.b.R.pos.length === 1, "a different version selling doesn't sell her bet");
x = await cmp({ proven: [CORE, BEST], price: { BTC: 97 }, pos: [{ ...held, n: 5, cost: 3.2 }] });
ok(x.a.R.pos.length === 0 && x.b.R.pos.length === 1, "big profit but the arena still holds: 6.1.4 sold early, 6.1.5 holds with it");
x = await cmp({ proven: [CORE, BEST], price: { BTC: 97 }, pos: [{ ...held, n: 5, cost: 3.2, tier: "plus", fol: null }] });
ok(x.same && x.b.R.pos.length === 0, "Oshi's own real bets keep the profit lock");
// random rounds: whenever the usual two make a real bet in 6.1.4, 6.1.5 makes the identical one
{ let n = 0, bad = 0, add = 0; const all = [CORE, G3, BEST, BZ], r = (a) => a[Math.floor(Math.random() * a.length)];
  for (let i = 0; i < 150; i++) { const px = r([45, 58, 60, 63, 66, 70, 74, 76, 80]), open = all.filter(() => Math.random() < 0.5).map((v) => { const s = r(["UP", "UP", "UP", "DOWN"]); return B(v.id, s, s === "UP" ? px : 101 - px, "BTC", { t: Date.now() / 1000 - r([5, 40, 200]) }); });
    const y = await cmp({ proven: all, open, price: { BTC: px } }); if (y.a.orders.length) { n++; if (!y.same) bad++; } else if (y.b.orders.length) add++; if (y.b.orders.length > 1) bad++; }
  ok(n > 20 && bad === 0, n + " of 150 random rounds had a usual bet: every one identical in both versions"); ok(add > 0, add + " more rounds got a bet from the other winners"); }
if (process.argv[4]) { const f = JSON.parse(fs.readFileSync(process.argv[4], "utf8")); f.beat = Date.now() / 1000; await N.folLoad({ ARENA: { fetch: async () => new Response(JSON.stringify(f)) } }, true);
  const ids = new Set(); for (const c of ["BTC", "ETH", "XRP"]) { const u = N.folUse(c); u.forEach((v) => ids.add(v.id)); console.log("      live " + c + ": copying " + u.length + " of " + f.proven.filter((p) => p.coin === c).length + " proven → " + u.map((v) => v.id).join(" ")); }
  const allp = new Set(f.proven.filter((p) => p.coin !== "SOL").map((p) => p.id)); console.log("      total " + ids.size + " of " + allp.size + " proven strategies"); ok(ids.size > allp.size / 2, "that is the majority of the proven winners"); }
console.log(fail ? "FAILED " + fail : "ALL PASS " + pass); process.exit(fail ? 1 : 0);
