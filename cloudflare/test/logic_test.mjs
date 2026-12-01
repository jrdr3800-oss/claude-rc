// Unit checks for the pure trading logic in worker.js (chop filter, brakes, strategy test mode, score check).
// Usage: node test/logic_test.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const src = readFileSync(new URL("../worker.js", import.meta.url), "utf8");
const logic = src.slice(0, src.indexOf("// ------------------------------------------------------------------ database"));
const W = new Function(`${logic}; return { chopOf, brakesOf, strategyModes, calibrationOf, haltReason, DEFAULTS, STRATEGIES, ALERT_RE };`)();
const { risk, engine } = W.DEFAULTS;
const H = 3600000, now = Date.UTC(2026, 0, 10, 15, 30);
let n = 0;
const t = (name, fn) => { fn(); n++; console.log("PASS -", name); };

t("chop: a clean trend has no flips", () => {
  const c = W.chopOf([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13], 12);
  assert.equal(c.flips, 0); assert.equal(c.known, true);
});
t("chop: zig-zag counts every flip", () => {
  assert.equal(W.chopOf([1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1], 12).flips, 11);
});
t("chop: flat moves are ignored and short history is 'unknown'", () => {
  assert.equal(W.chopOf([1, 1, 2, 2, 3], 12).known, false);
  assert.equal(W.chopOf([1, 1, 2, 2, 3], 12).flips, 0);
});

const trade = (strategy, pnl, hoursAgo, shadow = 0, score = 70) =>
  ({ strategy, net_pnl: pnl, closed_at: now - hoursAgo * H, opened_at: now - hoursAgo * H - 600000, shadow, score });

t("brakes: 24h and 7-day losses only count account trades, inside the window", () => {
  const rows = [trade("a", -100, 1), trade("a", -60, 20), trade("a", -500, 2, 1), trade("a", -90, 30), trade("a", 40, 100), trade("a", -999, 200)];
  const b = W.brakesOf(rows, now, risk);
  assert.equal(b.loss24h, 160); assert.equal(b.lossWeek, 210);
  assert.match(W.haltReason({ realizedToday: 0, consecLosses: 0, brakes: b }, risk), /last 24h/);
});
t("brakes: a strategy with 4 straight losses cools down for 2 hours, then recovers", () => {
  const rows = [1, 2, 3, 4].map((i) => trade("breakout", -2, i * 0.1)).concat([trade("breakout", 5, 1)]);
  assert.ok(W.brakesOf(rows, now, risk).cooled.breakout);
  assert.equal(W.brakesOf(rows, now + 3 * H, risk).cooled.breakout, undefined);
  assert.equal(W.brakesOf([trade("breakout", 1, 0.05), ...rows], now, risk).cooled.breakout, undefined);
});
t("brakes: an hour of the day with 8+ trades and a bad record is blocked", () => {
  const rows = Array.from({ length: 9 }, (_, i) => trade("a", i < 2 ? 3 : -4, i * 24));
  const b = W.brakesOf(rows, now, risk);
  assert.deepEqual(b.badHours.map((x) => x.hour), [15]);
  assert.equal(b.badHourNow, "15:00");
  assert.match(W.haltReason({ realizedToday: 0, consecLosses: 0, brakes: b }, risk), /15:00 UTC/);
  assert.equal(W.brakesOf(rows.slice(0, 7), now, risk).badHours.length, 0); // too few trades to judge
  assert.equal(W.brakesOf(rows, now + 15 * 24 * H, risk).badHours.length, 0); // the block wears off after 14 days
});

t("strategy modes: new strategies start live unless listed for testing", () => {
  const m = W.strategyModes(null, [], now, { ...engine, testStrategies: ["pullback"] }, []);
  assert.equal(m.breakout.mode, "live"); assert.equal(m.pullback.mode, "testing");
});
t("strategy modes: 20 losing trades under 45% wins benches a strategy", () => {
  const rows = Array.from({ length: 20 }, (_, i) => trade("breakout", i < 8 ? 2 : -3, i * 0.5));
  const ev = [];
  const m = W.strategyModes(null, rows, now, engine, ev);
  assert.equal(m.breakout.mode, "testing"); assert.match(ev[0], /benched/); assert.ok(W.ALERT_RE.test(ev[0]));
  // 9/20 wins (45%) is not below the bar: stays live
  const ok = Array.from({ length: 20 }, (_, i) => trade("breakout", i < 9 ? 2 : -3, i * 0.5));
  assert.equal(W.strategyModes(null, ok, now, engine, []).breakout.mode, "live");
});
t("strategy modes: only test trades since benching can earn promotion", () => {
  const benched = { breakout: { mode: "testing", since: now - 10 * H, why: "" } };
  const old = Array.from({ length: 15 }, (_, i) => trade("breakout", 5, 11 + i, 1)); // before the bench: ignored
  assert.equal(W.strategyModes(benched, old, now, engine, []).breakout.mode, "testing");
  const fresh = Array.from({ length: 15 }, (_, i) => trade("breakout", i < 9 ? 4 : -2, i * 0.5, 1));
  const ev = [];
  const m = W.strategyModes(benched, fresh, now, engine, ev);
  assert.equal(m.breakout.mode, "live"); assert.match(ev[0], /promoted/);
  // account trades don't count toward promotion
  const live = fresh.map((r) => ({ ...r, shadow: 0 }));
  assert.equal(W.strategyModes(benched, live, now, engine, []).breakout.mode, "testing");
});

t("score check: needs 20 trades before judging", () => {
  assert.equal(W.calibrationOf([trade("a", 1, 1)]).verdict, "unknown");
});
t("score check: says 'broken' when high scores lose more", () => {
  const rows = [...Array.from({ length: 10 }, () => trade("a", 3, 1, 0, 66)), ...Array.from({ length: 10 }, () => trade("a", -3, 1, 0, 88))];
  assert.equal(W.calibrationOf(rows).verdict, "broken");
  const good = rows.map((r) => ({ ...r, net_pnl: r.score > 80 ? 3 : -3 }));
  assert.equal(W.calibrationOf(good).verdict, "working");
});

console.log(`\n${n}/${n} passed`);
