// Tests for 6.1.3: node t613.mjs <worker.js>
import fs from "fs";
let s = fs.readFileSync(process.argv[2], "utf8") + `\nexport const __t = { cSave, cLoad, honestCalc, histAll, rAutoSell, rLoad, set: (k, v) => { eval(k + " = v"); } };\n`;
const TMP = new URL("./_t613_mod.mjs", import.meta.url); fs.writeFileSync(TMP, s); const M = await import(TMP.href), T = M.__t, W = M.default; fs.unlinkSync(TMP);
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? "  ok  " : "  FAIL ") + m); };
globalThis.fetch = async () => new Response("{}", { status: 404 });
const kv = () => { const m = new Map(); return { m, async get(k, t) { const v = m.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; }, async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); }, async list({ prefix }) { return { keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }; } }; };
const get = async (env, p) => (await W.fetch(new Request("http://x" + p), env, { waitUntil() {} })).json();
const t0 = 1797000000, mk = (i) => ({ coin: "BTC", side: "UP", ticker: "KXBTC15M-T" + i, tier: i % 3 ? "classic" : "plus", ask: 50, n: 10, p: 0.7, closeAt: t0 + i * 900, ts: t0 + i * 900 - 300, pnl: i % 2 ? 1 : -1, won: !!(i % 2), hf: { f: i % 4 === 0 ? 0 : 1 }, b3: 60 });
{ const env = { OSHI: kv() }, d = await T.cLoad(env); d.beat = Date.now() / 1000;
  for (let i = 0; i < 900; i++) { d.trades.push(mk(i)); if (i % 100 === 99) await T.cSave(env, d); }
  ok(d.trades.length === 500, "main list still capped at 500");
  const h = await get(env, "/api/honest"); ok(h.checked.n === 900, "all 900 checked trades still counted (" + h.checked.n + ")");
  ok(h.couldFill.n === 675 && h.ranAway.n === 225, "could-fill / ran-away counts right");
  ok(h.ultimate.couldFill.n + h.ultimate.ranAway.n === 300 && h.classic.couldFill.n + h.classic.ranAway.n === 600, "Ultimate and Classic split adds up");
  ok(h.all.firstHalf.n + h.all.secondHalf.n === 675, "halves add up");
  await T.cSave(env, d); ok((await get(env, "/api/honest")).checked.n === 900, "saving again never counts a trade twice");
  const x = await get(env, "/api/hist"); ok(x.trades.length === 900 && x.trades[0].b3 === 60 && x.trades[0].closeAt < x.trades.at(-1).closeAt, "/api/hist returns every kept trade, oldest first");
  d.trades = []; d.resetAt = (t0 + 390 * 900) * 1000; ok((await T.histAll(env, d)).length === 10, "a paper reset hides older trades");
  const e2 = { OSHI: kv() }, d2 = await T.cLoad(e2); for (let i = 0; i < 510; i++) d2.trades.push(mk(i)); const g0 = e2.OSHI.get; e2.OSHI.get = async (k, t) => { if (k === "hist") throw new Error("kv down"); return g0(k, t); };
  await T.cSave(e2, d2); ok(JSON.parse(e2.OSHI.m.get("db")).trades.length === 500, "a storage error in the new list never stops the engine's save"); }
async function sell(heldSeq, side = "UP", fillSecond = true) {
  const env = { OSHI: kv(), KALSHI_KEY_ID: "k", KALSHI_PRIVATE_KEY: "p" }, orders = []; let hi = 0;
  T.set("liveReq", async (e, m, p, body) => {
    if (p.startsWith("/portfolio/positions")) { const v = heldSeq[Math.min(hi++, heldSeq.length - 1)]; return v == null ? { ok: false, st: 500 } : { ok: true, j: { market_positions: [{ ticker: "KXBTC15M-S", position_fp: String(v) }] } }; }
    if (m === "POST" && p.startsWith("/portfolio/events/orders")) { orders.push(body); const f = orders.length === 1 ? 0 : fillSecond ? +body.count : 0; return { ok: true, j: { order: { order_id: "o", fill_count_fp: String(f), average_fill_price: "0.60", average_fee_paid: "0.02" } } }; }
    return { ok: true, j: { balance: 100000 } }; });
  const R = await T.rLoad(env), p = { tk: "KXBTC15M-S", coin: "BTC", side, n: 3, px: 0.5, cost: 1.55, t: Date.now() - 60000, close: Date.now() + 200000, tier: "classic" }; R.pos = [p];
  const r = await T.rAutoSell(env, R, p, 60, Date.now()); return { r, orders, R }; }
let x = await sell([3, 3]); ok(x.orders.length === 2 && x.orders[0].reduce_only === true && x.r.sold && x.r.sold.n === 3 && !x.R.pos.length, "still held → backup sell works as before");
x = await sell([3, 0]); ok(x.orders.length === 1 && x.r.missed, "position gone in between → NO backup order (it could have opened a new bet)");
x = await sell([3, null]); ok(x.orders.length === 1, "Kalshi can't say → no backup order, tries next look");
x = await sell([3, 1]); ok(x.orders.length === 2 && +x.orders[1].count === 1 && x.R.pos[0].n === 2, "only 1 left → sells 1, not 3");
x = await sell([3, -3]); ok(x.orders.length === 1, "now on the opposite side → no backup order");
x = await sell([-3, -3], "DOWN"); ok(x.orders.length === 2 && x.r.sold, "DOWN trades handled the same way");
console.log(fail ? "FAILED " + fail : "ALL PASS " + pass); process.exit(fail ? 1 : 0);
