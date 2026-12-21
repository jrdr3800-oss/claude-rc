// node --experimental-strip-types --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { feeUsd, heldPnl, cashOutPnl, upChance } from "../src/lib/pnl.ts";
import { mmss, usd, cents } from "../src/lib/format.ts";
import * as S from "../src/lib/schema.ts";
import { demoSnapshot, demoStats } from "../src/lib/demo.ts";
const fx = (f: string) => JSON.parse(fs.readFileSync(new URL("./fixtures/" + f + ".json", import.meta.url), "utf8"));

test("Kalshi fee matches the engine (ceil of 7% × n × p × (1-p))", () => {
  assert.equal(feeUsd(10, 50), 0.18); assert.equal(feeUsd(1, 50), 0.02); assert.equal(feeUsd(9, 55), 0.16); assert.equal(feeUsd(100, 1), 0.07);
});
test("P&L: held win/loss and cash-out", () => {
  assert.equal(heldPnl(10, 55, true), 4.32); assert.equal(heldPnl(10, 55, false), -5.68); assert.equal(cashOutPnl(10, 55, 70), 1.17);
});
test("market UP chance", () => { assert.equal(upChance(60, 42), 59); assert.equal(upChance(null, 30), 70); assert.equal(upChance(null, null), null); });
test("formatting", () => { assert.equal(mmss(299.9), "4:59"); assert.equal(mmss(-3), "0:00"); assert.equal(usd(-1.5), "−$1.50"); assert.equal(usd(2, true), "+$2.00"); assert.equal(cents(null), "—"); });
test("schemas accept the real Oshi 6.1 responses", () => {
  assert.ok(S.Snapshot.safeParse(fx("snapshot")).success, JSON.stringify(S.Snapshot.safeParse(fx("snapshot")).error?.issues?.slice(0, 3)));
  assert.ok(S.Candles.safeParse(fx("candles_coin_ETH_tf_60")).success);
  const tp = S.Trades.safeParse(fx("trades_mode_paper_limit_50")); assert.ok(tp.success, JSON.stringify(tp.error?.issues?.slice(0, 3))); assert.equal(tp.data!.items.length, 50);
  assert.ok(S.Trades.safeParse(fx("trades_mode_real")).success);
  const st = S.Stats.safeParse(fx("stats")); assert.ok(st.success, JSON.stringify(st.error?.issues?.slice(0, 3)));
});
test("schemas reject junk instead of showing it", () => {
  const s = fx("snapshot"); s.coins[0].spot = { price: "45000" }; assert.equal(S.Snapshot.safeParse(s).success, false);
  assert.equal(S.Snapshot.safeParse({ error: "x" }).success, false);
});
test("demo data passes the same schemas and is labelled demo", () => {
  const d = demoSnapshot(); assert.ok(S.Snapshot.safeParse(d).success); assert.equal(d.build, "demo"); assert.ok(d.coins.every((c) => c.market!.ticker.startsWith("DEMO")));
  assert.ok(S.Stats.safeParse(demoStats()).success);
});
