// Tests for the six 6.0.1 fixes. Run: node t601.mjs <worker.js>
import fs from "fs";
const SRC = process.argv[2];
let s = fs.readFileSync(SRC, "utf8");
s += `\nexport const __t = { cSave, cLoad, rSettle, rBuy, rClaim, cronRun, cCoinCheck, importHandler, rLoad, RDEF,
  get RUN_END() { return RUN_END; },
  set: (k, v) => { eval(k + " = v"); }, get: (k) => eval(k) };\n`;
const TMP = new URL("./_t601_mod.mjs", import.meta.url);
fs.writeFileSync(TMP, s);
const M = await import(TMP.href + "?" + Date.now()); const T = M.__t;

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log("  ok  " + m); } else { fail++; console.log("  FAIL " + m); } };
const kv = () => { const m = new Map(); return { m,
  async get(k, t) { const v = m.has(k) ? m.get(k) : null; return v == null ? null : t === "json" ? JSON.parse(v) : v; },
  async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); },
  async list({ prefix }) { return { keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }; } }; };
globalThis.fetch = async () => new Response("{}", { status: 404 });   // no outside network in these tests
T.set("CLAIM_WAIT", 20);

// ---------- fix 1: a confirmed late order is never recorded twice ----------
console.log("fix 1: no double position");
{ const env = { OSHI: kv(), KALSHI_KEY_ID: "k", KALSHI_PRIVATE_KEY: "p" };
  const now = Date.now(), tk = "KXBTC15M-26DEC211415-15";
  T.set("liveReq", async () => ({ ok: true, j: { orders: [{ client_order_id: "oshi-BTC-26DEC211415-15-U1", fill_count_fp: "2", taker_fill_cost_dollars: "1.10", taker_fees_dollars: "0.04" }] } }));
  const R = Object.assign({}, T.RDEF, { pos: [{ tk, coin: "BTC", side: "UP", n: 2, px: 0.55, cost: 1.14, t: now - 60000, close: now + 400000 }], L: [], pendQ: [{ tk, coin: "BTC", side: "UP", n: 2, lim: 0.55, cid: "oshi-BTC-26DEC211415-15-U1", t: now - 60000, close: now + 400000 }] });
  const r = await T.rSettle(env, R, now);
  ok(R.pos.length === 1, "position already on record is not added again (pos=" + R.pos.length + ")");
  ok(R.pendQ.length === 0 && r.ch, "the waiting order is cleared and the change is saved");
  ok(!r.msgs.some((x) => x.kind === "buy"), "no second 'REAL BUY confirmed' message");
  const R2 = Object.assign({}, T.RDEF, { pos: [], L: [], pendQ: [{ tk, coin: "BTC", side: "UP", n: 2, lim: 0.55, cid: "oshi-BTC-26DEC211415-15-U1", t: now - 60000, close: now + 400000 }] });
  await T.rSettle(env, R2, now);
  ok(R2.pos.length === 1 && R2.pos[0].n === 2, "a truly missing filled order is still recovered");
  // old single slot left by a crash moves to the list
  const R3 = Object.assign({}, T.RDEF, { pos: [], L: [], pend: { tk, coin: "BTC", side: "UP", n: 1, lim: 0.5, cid: "x", t: now - 5000, close: now + 400000 }, pendQ: [] });
  await T.rSettle(env, R3, now);
  ok(R3.pend === null && R3.pendQ.length === 1, "an order left in the old slot by a crash moves to the waiting list");
}

// ---------- fix 6: only Kalshi's own duplicate codes count as duplicates, and the result is reported ----------
console.log("fix 6: exact duplicate codes");
async function buyWith(resp, coin = "ETH", pendQ = []) {
  const env = { OSHI: kv(), KALSHI_KEY_ID: "k", KALSHI_PRIVATE_KEY: "p", PIN: "739215" };
  T.set("liveReq", async (e, m, p) => p.indexOf("/portfolio/events/orders") === 0 ? resp : { ok: true, j: { balance: 100000 } });
  T.set("RUN_ID", "run-" + Math.random()); T.get("CLAIMED").clear();
  const now = Date.now();
  const R = await T.rLoad(env); Object.assign(R, { armed: true, tiers: "mirror", per: 1, day: 50, max: 50, guards: { hourGuard: true, proof: false }, pendQ, pos: [], L: [] });
  const o = { coin, side: "UP", ticker: "KX" + coin + "15M-26DEC211415-15", ask: 55, maxp: 55, p: 0.75, edge: 0.15, n: 8, left: 300, closeAt: now / 1000 + 300, tier: "classic", snipe: 0 };
  const rr = await T.rBuy(env, R, o, now); if (process.env.DBG) console.log("    rr=", JSON.stringify(rr), "note=", JSON.stringify(R.note)); return { rr, R };
}
{ let x = await buyWith({ ok: false, st: 409, j: { error: { code: "order_already_exists" } } });
  ok(x.rr && x.rr.dup && x.rr.skipped, "409 order_already_exists → reported as a skipped duplicate (not null)");
  ok(!x.R.pend && !(x.R.pendQ || []).length, "nothing left waiting");
  x = await buyWith({ ok: false, st: 400, j: { error: { code: "invalid_parameters", message: "client_order_id" } } });
  ok(x.rr && x.rr.failed && !x.rr.dup, "400 invalid client_order_id → reported as a FAILED order");
  ok(x.R.err && /invalid_parameters/.test(x.R.err.m), "the failure is saved in R.err");
}

// ---------- fix 5: an unconfirmed order only blocks its own coin ----------
console.log("fix 5: waiting order blocks only its coin");
{ const now = Date.now(), wait = [{ tk: "KXBTC15M-26DEC211415-15", coin: "BTC", side: "UP", n: 1, lim: 0.5, cid: "c", t: now - 30000, close: now + 400000 }];
  let x = await buyWith({ ok: true, j: { order: { order_id: "1", fill_count_fp: "1", average_fill_price: "0.55", average_fee_paid: "0.02" } } }, "ETH", wait.slice());
  ok(x.rr && x.rr.bought, "ETH buys while a BTC order is still being confirmed");
  x = await buyWith({ ok: true, j: { order: { order_id: "1", fill_count_fp: "1", average_fill_price: "0.55", average_fee_paid: "0.02" } } }, "BTC", [Object.assign({}, wait[0], { tk: "KXBTC15M-26DEC211400-00" })]);
  ok(x.rr && x.rr.skipped && /BTC order is still being confirmed/.test(x.rr.skipped), "BTC is still blocked by its own waiting order");
  x = await buyWith({ ok: false, net: true, st: 0, j: null }, "SOL");
  ok(!x.R.pend && x.R.pendQ.length === 1 && x.R.pendQ[0].coin === "SOL", "a timed-out order moves to the waiting list");
}

// ---------- fix 1b: two runs can't both buy the same call ----------
console.log("fix 1b: per-call claim");
{ const env = { OSHI: kv() }; const o = { coin: "XRP", ticker: "KXXRP15M-26DEC211415-15" };
  T.set("RUN_ID", "A"); const a = await T.rClaim(env, o, 1);
  T.set("RUN_ID", "A"); const a2 = await T.rClaim(env, o, 1);
  ok(a === true && a2 === false, "same isolate: the second claim on the same call is refused");
  T.get("CLAIMED").clear(); T.set("RUN_ID", "B"); const b = await T.rClaim(env, o, 1);
  ok(b === false, "another isolate (different run id) is refused when the call is claimed");
  T.get("CLAIMED").clear(); T.set("RUN_ID", "B"); ok(await T.rClaim(env, o, 2) === true, "a later retry (attempt 2) can claim");
  // race between two isolates (two separate module copies) sharing one KV: both write, only the last writer goes ahead
  const env2 = { OSHI: kv() };
  const A = (await import(TMP.href + "?iA" + Date.now())).__t, B = (await import(TMP.href + "?iB" + Date.now())).__t;
  A.set("CLAIM_WAIT", 60); B.set("CLAIM_WAIT", 60); A.set("RUN_ID", "P"); B.set("RUN_ID", "Q");
  const [r1, r2] = await Promise.all([A.rClaim(env2, o, 1), B.rClaim(env2, o, 1)]);
  ok([r1, r2].filter(Boolean).length <= 1, "two isolates at the same moment: at most one goes ahead (" + r1 + "/" + r2 + ")");
  T.set("CLAIM_WAIT", 20);
}

// ---------- fix 2: run lock ----------
console.log("fix 2: run lock");
{ T.set("LOCK_POLL", 50); T.set("LOCK_WAIT", 3000);
  const env = { OSHI: kv() }, log = [];
  T.set("cronRun0", async () => { log.push(["start", Date.now()]); const end = T.RUN_END; log.push(["end<=", end]); await new Promise((r) => setTimeout(r, 400)); log.push(["stop", Date.now()]); return { ok: true }; });
  T.set("dlogFlush", async () => {});
  const p1 = T.cronRun(env); await new Promise((r) => setTimeout(r, 30)); const p2 = T.cronRun(env);
  const [r1, r2] = await Promise.all([p1, p2]);
  const st = log.filter((x) => x[0] === "start"), sp = log.filter((x) => x[0] === "stop");
  ok(r1.ok && r2.ok, "both runs ran (the second waited instead of skipping the minute)");
  ok(st.length === 2 && st[1][1] >= sp[0][1], "the second run started only after the first finished");
  ok(!env.OSHI.m.has("lock:cron"), "lock released at the end");
  // the lock outlives the run's own deadline
  const env3 = { OSHI: kv() }; let seen = null;
  T.set("cronRun0", async () => { seen = { lock: JSON.parse(env3.OSHI.m.get("lock:cron")), end: T.RUN_END }; return { ok: true }; });
  await T.cronRun(env3);
  ok(seen && seen.lock.until - seen.end >= 6000, "lock lasts " + (seen.lock.until - seen.end) + " ms longer than the run may");
  // a stuck lock: the waiting run gives up after LOCK_WAIT
  const env4 = { OSHI: kv() }; await env4.OSHI.put("lock:cron", JSON.stringify({ id: "x", until: Date.now() + 60000 }));
  T.set("LOCK_WAIT", 300); const r4 = await T.cronRun(env4);
  ok(r4.skipped, "a run gives up if another run holds the lock too long");
}
// real loop stops before its deadline
{ const M0 = await import(TMP.href + "?b" + Date.now()); const U = M0.__t;
  const env = { OSHI: kv() }; let passes = 0;
  U.set("cPass", async () => { passes++; await new Promise((r) => setTimeout(r, 100)); return false; });
  U.set("RUN_END", Date.now() + 6000);
  const t = Date.now(); await U.get("cronRun0")(env); const took = Date.now() - t;
  ok(took < 3500, "the minute loop stops ~4 s before the run deadline (took " + took + " ms, " + passes + " passes)");
}

// ---------- fix 3: settings merge keeps the engine's own changes ----------
console.log("fix 3: settings merge");
{ const env = { OSHI: kv() }; const t0 = Date.now() / 1000;
  await env.OSHI.put("db", JSON.stringify({ rev: 1, trades: [], open: [], done: {}, cfg: { armed: true, alerts: false, ts: Date.now() + 5000, coins: { BTC: true, ETH: true, SOL: true, XRP: true }, v530: 1, feed: "summary" }, since: { BTC: 1 } }));
  const d = await T.cLoad(env); d.cfg = Object.assign({}, d.cfg, { ts: 1, alerts: true }); d.since = { BTC: 1 };
  d._eng = { coins: { SOL: { m: "test", t: t0 } } }; d.cfg.coins = Object.assign({}, d.cfg.coins, { SOL: "test" }); d.since.SOL = t0;
  await T.cSave(env, d); const z = await env.OSHI.get("db", "json");
  ok(z.cfg.coins.SOL === "test", "engine's SOL → test survives a newer page save");
  ok(z.cfg.alerts === false && z.cfg.feed === "summary", "the page's own newer settings are kept");
  ok(z.since.SOL === t0 && !("_eng" in z), "SOL's since date kept; scratch field not saved");
  // page changed SOL after the engine did: page wins
  await env.OSHI.put("db", JSON.stringify({ rev: 1, trades: [], open: [], done: {}, cfg: { ts: Date.now() + 5000, coins: { SOL: true } }, since: { SOL: t0 + 10 } }));
  const d2 = await T.cLoad(env); d2.cfg = { ts: 1, coins: { SOL: "test" } }; d2.since = { SOL: t0 }; d2._eng = { coins: { SOL: { m: "test", t: t0 } } };
  await T.cSave(env, d2); const z2 = await env.OSHI.get("db", "json");
  ok(z2.cfg.coins.SOL === true, "a page change made AFTER the engine's change wins");
  // v530 migration survives
  await env.OSHI.put("db", JSON.stringify({ rev: 1, trades: [], open: [], done: {}, cfg: { ts: Date.now() + 5000, alerts: true } }));
  const d3 = await T.cLoad(env); d3.cfg = { ts: 1, v530: 1, feed: "book" }; d3._eng = { v530: 1 };
  await T.cSave(env, d3); const z3 = await env.OSHI.get("db", "json");
  ok(z3.cfg.v530 === 1 && z3.cfg.feed === "book", "the one-time live-book switch survives");
}

fs.unlinkSync(TMP);
console.log(fail ? "FAILED " + fail + " / " + (pass + fail) : "ALL PASS " + pass);
process.exit(fail ? 1 : 0);
