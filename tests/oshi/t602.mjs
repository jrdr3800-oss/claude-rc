// Tests for 6.0.2's honest-fill check: node t602.mjs <worker.js>
import fs from "fs";
let s = fs.readFileSync(process.argv[2], "utf8");
s += `\nexport const __t = { honestFill, honestCap, honestCalc, def: undefined };\n`;
const TMP = new URL("./_t602_mod.mjs", import.meta.url); fs.writeFileSync(TMP, s);
const M = await import(TMP.href); const T = M.__t, W = M.default;
let pass = 0, fail = 0; const ok = (c, m) => { if (c) { pass++; console.log("  ok  " + m); } else { fail++; console.log("  FAIL " + m); } };
const book = (noBid) => ({ orderbook_fp: { yes_dollars: [["0.30", "10"]], no_dollars: [[String(noBid / 100), "10"]] } });
let BOOK = null; globalThis.fetch = async () => BOOK ? new Response(JSON.stringify(BOOK), { status: 200 }) : new Response("{}", { status: 503 });
const o = { coin: "BTC", side: "UP", ticker: "KXBTC15M-26DEC211415-15", ask: 55, maxp: 55, p: 0.72 };
ok(T.honestCap(o) === 58, "price limit = her price + 3¢ when the edge allows (got " + T.honestCap(o) + ")");
ok(T.honestCap({ ...o, p: 0.62 }) === 55 || T.honestCap({ ...o, p: 0.62 }) <= 58, "a thin edge never raises the limit past the 4¢-edge price");
BOOK = book(43); let r = await T.honestFill(o); ok(r.f === 1 && r.live === 57, "UP ask 57¢ ≤ 58¢ → could fill (" + JSON.stringify(r) + ")");
BOOK = book(30); r = await T.honestFill(o); ok(r.f === 0 && r.live === 70, "UP ask ran to 70¢ → could not fill");
BOOK = null; r = await T.honestFill(o); ok(r.f === null, "no book → unknown, not counted");
const d = { trades: [
  { coin: "BTC", ticker: "a", ask: 50, n: 10, pnl: 2, won: true, hf: { f: 0 } },
  { coin: "BTC", ticker: "b", ask: 50, n: 10, pnl: -5, won: false, hf: { f: 1 } },
  { coin: "BTC", ticker: "c", ask: 50, n: 10, pnl: 1, won: true, hf: { f: 1 } },
  { coin: "BTC", ticker: "d", ask: 50, n: 10, pnl: 1, won: true },
  { coin: "BTC", ticker: "e", ask: 50, n: 10, pnl: 9, won: true, test: 1, hf: { f: 1 } } ] };
const h = T.honestCalc(d);
ok(h.checked.n === 3 && h.couldFill.n === 2 && h.ranAway.n === 1, "counts: 3 checked, 2 could fill, 1 ran away (test and unchecked trades left out)");
ok(h.couldFill.paperUsd === -4 && h.couldFill.perDollar === -0.4, "could-fill P&L -$4, -0.40 per $1");
const m = new Map([["db", JSON.stringify({ trades: d.trades, open: [], done: {} })]]);
const env = { OSHI: { async get(k, t) { const v = m.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; }, async put() {}, async delete() {} } };
const res = await W.fetch(new Request("http://x/api/honest"), env, { waitUntil() {} }); const j = await res.json();
ok(res.status === 200 && j.couldFill && j.couldFill.n === 2, "/api/honest serves the summary");
fs.unlinkSync(TMP);
console.log(fail ? "FAILED " + fail + " / " + (pass + fail) : "ALL PASS " + pass); process.exit(fail ? 1 : 0);
