// Contract tests for Oshi 6.1's API v1: node t610.mjs <worker.js> [db.json]
// Uses a KV mock (seeded from a /api/db snapshot if given) and the real Kalshi + Coinbase public APIs.
import fs from "fs";
const BUILDX = (process.argv[2].match(/6\.\d(\.\d)?/) || ["6.1.0"])[0].replace(/^6\.(\d)$/, "6.$1.0");
const s = fs.readFileSync(process.argv[2], "utf8");
const TMP = new URL("./_t610_mod.mjs", import.meta.url); fs.writeFileSync(TMP, s);
const W = (await import(TMP.href)).default; fs.unlinkSync(TMP);
let pass = 0, fail = 0; const ok = (c, m) => { if (c) { pass++; console.log("  ok  " + m); } else { fail++; console.log("  FAIL " + m); } };
const seed = process.argv[3] ? JSON.parse(fs.readFileSync(process.argv[3], "utf8")) : { trades: [], open: [], done: {}, last: {}, cfg: { armed: true }, beat: Date.now() / 1000, runs: 1 };
const db = { v: 17, rev: 1, trades: seed.trades || [], open: seed.open || [], done: seed.done || {}, cfg: seed.cfg || null, beat: Date.now() / 1000 - 30, wrote: Date.now() / 1000, runs: seed.runs || 1, voided: 0, sent: 0, last: seed.last || {} };
const m = new Map([["db", JSON.stringify(db)]]); let puts = 0;
const env = { PIN: "482913", OSHI: { async get(k, t) { const v = m.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; }, async put(k, v) { puts++; m.set(k, v); }, async delete(k) { m.delete(k); }, async list({ prefix }) { return { keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }; } } };
const ctx = { waitUntil() {} };
const call = async (path, o = {}) => { const r = await W.fetch(new Request("https://oshi.test" + path, o), env, ctx); let j = null; try { j = await r.json(); } catch {} return { r, j }; };
const dbBefore = m.get("db");

let x = await call("/api/v1/health"); ok(x.r.status === 200 && x.j.build === BUILDX, "health answers without a key, build " + BUILDX);
x = await call("/api/v1/snapshot", { method: "OPTIONS" }); ok(x.r.status === 204 && x.r.headers.get("access-control-allow-headers").includes("x-oshi-tok"), "CORS preflight allows x-oshi-tok");
x = await call("/api/v1/snapshot"); ok(x.r.status === 401 && x.j.code === "unpaired", "snapshot without a key → 401 unpaired");
x = await call("/api/v1/trades", { headers: { "x-oshi-tok": "f".repeat(48) } }); ok(x.r.status === 401, "a made-up key → 401");
x = await call("/api/v1/pair", { method: "POST", body: JSON.stringify({ pin: "000000" }) }); ok(x.r.status === 401 && x.j.code === "bad_pin" && !x.j.token, "wrong PIN → no key");
for (let i = 0; i < 4; i++) await call("/api/v1/pair", { method: "POST", body: JSON.stringify({ pin: "111111" }) });
x = await call("/api/v1/pair", { method: "POST", body: JSON.stringify({ pin: "482913" }) }); ok(x.r.status === 429 && x.j.code === "locked", "5 wrong PINs lock pairing for 15 min, even for the right PIN");
const R = JSON.parse(m.get("real")); R.lockUntil = 0; m.set("real", JSON.stringify(R));
x = await call("/api/v1/pair", { method: "POST", body: JSON.stringify({ pin: " 482913 ", name: "iPhone<script>" }) });
const tok = x.j && x.j.token; ok(x.r.status === 200 && /^[0-9a-f]{48}$/.test(tok || "") && x.j.expMs > Date.now() + 29 * 86400000, "right PIN → 48-char key valid 30 days");
const tl = JSON.parse(m.get("realtok")).list; ok(tl.length === 1 && tl[0].dev === "iPhonescript" && !JSON.stringify(tl).includes(tok), "only the key's hash is stored; device name cleaned");
const H = { headers: { "x-oshi-tok": tok } };

let t0 = Date.now(); x = await call("/api/v1/snapshot", H); const t1 = Date.now() - t0;
const sn = x.j; ok(x.r.status === 200 && x.r.headers.get("access-control-allow-origin") === "*", "snapshot 200 with CORS (" + t1 + " ms cold)");
ok(sn.coins.length === 4 && sn.coins.every((c) => ["BTC", "ETH", "SOL", "XRP"].includes(c.coin)), "snapshot has all 4 coins");
for (const c of sn.coins) {
  const mk = c.market, sp = c.spot;
  ok((mk && /^KX(BTC|ETH|SOL|XRP)15M-/.test(mk.ticker) && mk.closeAt > Date.now() / 1000 && (mk.yes == null || (mk.yes >= 1 && mk.yes <= 99))) || (!mk && c.marketErr), c.coin + " market live or an honest error (" + (mk ? mk.ticker + " yes " + mk.yes + "¢ no " + mk.no + "¢ target " + mk.target : c.marketErr) + ")");
  ok((sp && sp.price > 0 && Math.abs(Date.now() - sp.asOfMs) < 120000) || (!sp && c.spotErr), c.coin + " price live with its own time or an honest error (" + (sp ? "$" + sp.price : c.spotErr) + ")");
}
ok(sn.engine.state === "running" && sn.engine.ageS >= 0 && typeof sn.real.armed === "boolean", "engine heartbeat + real-money switch shown (" + sn.engine.state + ", " + sn.engine.ageS + " s)");
ok(sn.today && typeof sn.today.n === "number", "today's paper count + P&L included");
t0 = Date.now(); await call("/api/v1/snapshot", H); const t2 = Date.now() - t0; ok(t2 < 400, "second snapshot within 1.5 s uses the cache (" + t2 + " ms), so polling phones don't hammer Kalshi");

x = await call("/api/v1/trades?limit=20", H); ok(x.r.status === 200 && x.j.items.length <= 20 && x.j.items.every((t, i, a) => !i || (a[i - 1].closeAt || a[i - 1].ts) >= (t.closeAt || t.ts)), "paper trades newest first, limit respected (" + x.j.items.length + ")");
if (x.j.nextBefore) { const y = await call("/api/v1/trades?limit=20&before=" + x.j.nextBefore, H); ok(y.j.items.length && y.j.items.every((t) => (t.closeAt || t.ts) < x.j.nextBefore), "next page continues with older trades"); }
ok(!x.j.items.some((t) => t.test), "test trades never shown");
x = await call("/api/v1/trades?mode=real", H); ok(x.r.status === 200 && x.j.mode === "real" && Array.isArray(x.j.items), "real trade history served behind the key");
x = await call("/api/v1/positions", H); ok(x.r.status === 200 && Array.isArray(x.j.paper) && Array.isArray(x.j.real), "positions: paper + real");
x = await call("/api/v1/stats", H); const st = x.j;
ok(x.r.status === 200 && st.all.n === (db.trades.filter((t) => t.pnl != null && !t.test && !(/6\.(8|9)/.test(process.argv[2]) && !t.rp && ((t.hf && t.hf.f === 0) || (t.xlo != null && t.xlo > t.bk + 8))))).length, "stats count matches the engine's record (" + st.all.n + " trades, $" + st.all.pnl + ")");
const sumCoin = Object.values(st.byCoin).reduce((a, g) => a + g.n, 0); ok(sumCoin === st.all.n, "by-coin groups add up to the total");
ok(st.honest && "rawPaper" in st.honest && "quoteValidatedEntry" in st.honest && /potentially fillable/.test(st.honest.note), "honest report uses the agreed labels (raw paper vs quote-validated entry)");
ok(Object.values(st.byBand).every((g) => typeof g.n === "number" && "pnl" in g), "every P&L figure carries its trade count");
x = await call("/api/v1/candles?coin=ETH&tf=300", H); ok(x.r.status === 200 && x.j.candles.length > 50 && x.j.candles.at(-1).t > x.j.candles[0].t, "candles oldest→newest (" + (x.j.candles || []).length + ")");
x = await call("/api/v1/candles?coin=DOGE&tf=300", H); ok(x.r.status === 400, "bad coin → 400");
x = await call("/api/v1/snapshot", { ...H, method: "POST", body: "{}" }); ok(x.r.status === 405, "the app API can't change anything (POST → 405)");
x = await call("/api/v1/nope", H); ok(x.r.status === 404, "unknown route → 404");
ok(m.get("db") === dbBefore, "the engine's record was never written by the app API");
x = await call("/api/db"); ok(x.r.status === 200, "old routes still work");
const env2 = { ...env, PIN: "" }; const r2 = await W.fetch(new Request("https://oshi.test/api/v1/snapshot"), env2, ctx); ok(r2.status === 403, "no PIN secret → app API refuses (nothing open by accident)");
console.log(fail ? "FAILED " + fail + " / " + (pass + fail) : "ALL PASS " + pass); process.exit(fail ? 1 : 0);
