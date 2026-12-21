// Builds Oshi 6.0.1 from Oshi 6.0: node patch.mjs "<in>" "<out>"
import fs from "fs";
const [, , IN, OUT] = process.argv;
let s = fs.readFileSync(IN, "utf8");
const once = (src, a, b, tag) => { const n = src.split(a).length - 1; if (n !== 1) throw new Error("anchor " + tag + " matched " + n + "x"); return src.replace(a, () => b); };
const R = (a, b, tag) => { s = once(s, a, b, tag); };

// ---- build ----
R('const BUILD = "6.0.0";', 'const BUILD = "6.0.1";', "build");

// ---- fix 3: settings merge keeps the engine's own coin changes and migrations ----
R(`    if (kv && kv.cfg && (kv.cfg.ts || 0) > ((d.cfg && d.cfg.ts) || 0)) d.cfg = kv.cfg;`,
`    if (kv && kv.cfg && (kv.cfg.ts || 0) > ((d.cfg && d.cfg.ts) || 0)) {   // 6.0.1: take the page's newer settings, then put back what the engine itself changed this run
      const E = d._eng || {}, nc = Object.assign({}, kv.cfg), ks = Object.assign({}, kv.since || {}), ds = d.since || {};
      if (E.v530 && !nc.v530) Object.assign(nc, { feed: "book", v530: 1 });
      if (E.coins) { nc.coins = Object.assign({}, kv.cfg.coins || {}); for (const c of Object.keys(E.coins)) if ((ks[c] || 0) <= E.coins[c].t) { nc.coins[c] = E.coins[c].m; ks[c] = ds[c]; } }
      d.cfg = nc; d.since = ks;
    }`, "csave-merge");
R(`  d.rev = (d.rev || 0) + 1; d.wrote = Date.now() / 1000;`, `  delete d._eng;
  d.rev = (d.rev || 0) + 1; d.wrote = Date.now() / 1000;`, "csave-eng");
R(`if (w / a.length >= COIN_RULE.promoteWin && p > 0) { cf.coins[c] = true; d.since[c] = now;`,
  `if (w / a.length >= COIN_RULE.promoteWin && p > 0) { cf.coins[c] = true; d.since[c] = now; ((d._eng = d._eng || {}).coins = d._eng.coins || {})[c] = { m: true, t: now };`, "promote");
R(`if (w / a.length < COIN_RULE.demoteWin && p < 0) { cf.coins[c] = "test"; d.since[c] = now;`,
  `if (w / a.length < COIN_RULE.demoteWin && p < 0) { cf.coins[c] = "test"; d.since[c] = now; ((d._eng = d._eng || {}).coins = d._eng.coins || {})[c] = { m: "test", t: now };`, "demote");
R(`{ d.cfg = Object.assign({}, d.cfg || {}, { feed: "book", v530: 1 }); FEED_BOOK = true; changed = true; }`,
  `{ d.cfg = Object.assign({}, d.cfg || {}, { feed: "book", v530: 1 }); (d._eng = d._eng || {}).v530 = 1; FEED_BOOK = true; changed = true; }`, "v530");

// ---- fix 5: unconfirmed orders wait in their own list and only block their own coin ----
R(`const RDEF = { armed: false, auto: true, below: 95, per: 6, day: 24, max: 15, tiers: "plus", plusX: 1, pos: [], L: [], tried: [], buyAttempts: {}, pend: null,`,
  `const RDEF = { armed: false, auto: true, below: 95, per: 6, day: 24, max: 15, tiers: "plus", plusX: 1, pos: [], L: [], tried: [], buyAttempts: {}, pend: null, pendQ: [],`, "rdef");
R(`const R = Object.assign({}, RDEF, z || {}); for (const k of ["pos", "L", "tried"]) if (!Array.isArray(R[k])) R[k] = [];`,
  `const R = Object.assign(JSON.parse(JSON.stringify(RDEF)), z || {}); for (const k of ["pos", "L", "tried", "pendQ"]) if (!Array.isArray(R[k])) R[k] = [];   /* 6.0.1: fresh defaults each load (the shared default object leaked between loads) */`, "rload");
R(`      else if (k === "pos" || k === "L") R[k] = rMergeList(B[k], R[k], S[k]).slice(-400);`,
  `      else if (k === "pos" || k === "L" || k === "pendQ") R[k] = rMergeList(B[k], R[k], S[k]).slice(-400);`, "rsave-merge");
R(`n: T.length + P.filter((p) => p.day === d).length + (R.pend ? 1 : 0),`,
  `n: T.length + P.filter((p) => p.day === d).length + (R.pend ? 1 : 0) + (R.pendQ || []).length,`, "rstats");
R(`  if (R.pos.some((p) => p.tk === o.ticker && p.coin === o.coin) || (R.pend && R.pend.tk === o.ticker)) return null;`,
  `  if (R.pos.some((p) => p.tk === o.ticker && p.coin === o.coin) || (R.pend && R.pend.tk === o.ticker) || (R.pendQ || []).some((p) => p.tk === o.ticker)) return null;`, "rbuy-dup");
R(`: R.pend ? "an earlier order is still being confirmed" :`,
  `: R.pend ? "an earlier order is still being confirmed" : (R.pendQ || []).some((p) => p.coin === o.coin) ? "an earlier " + o.coin + " order is still being confirmed" :`, "rbuy-why");
R(`    pos: R.pos, pend: !!R.pend,`, `    pos: R.pos, pend: !!R.pend || (R.pendQ || []).length > 0,`, "view-pend");
R(`    if (R.pend || R.pos.some((p) => p.tk === m.ticker && p.coin === coin)) return json({ error: "You already have a real " + coin + " trade this round." });`,
  `    if (R.pend || (R.pendQ || []).some((p) => p.coin === coin) || R.pos.some((p) => p.tk === m.ticker && p.coin === coin)) return json({ error: "You already have a real " + coin + " trade this round." });`, "tail-pend");

// ---- fix 1 + 6: per-call claim before ordering, exact Kalshi duplicate codes, the duplicate path saves and reports ----
R(`  const cid = ("oshi-" + o.coin + "-"`,
  `  if (!(await rClaim(env, o, attempt))) { rNote(R, now, "Real buy " + tag + ": another engine run is already handling this exact call. No double buy."); return { skipped: "another engine run is already handling this call", dup: 1 }; }   // 6.0.1
  const cid = ("oshi-" + o.coin + "-"`, "claim");
R(`    if (!r.net) R.pend = null;
    if (/client.?order.?id|duplicate/i.test(String(r.err || ""))) { rNote(R, now, "Real buy " + tag + ": this exact order was already sent by another engine run, so Kalshi refused the copy. No double buy."); return null; }   // 6.0`,
`    if (!r.net) R.pend = null; else { R.pendQ = (R.pendQ || []).concat([R.pend]).slice(-20); R.pend = null; }   // 6.0.1: no answer from Kalshi: the order waits in its own list (blocks only this coin) until the order list shows it
    if (r.st === 409 && /order_already_exists|order_in_progress/.test(String(r.err || ""))) { rNote(R, now, "Real buy " + tag + ": this exact order was already sent by another engine run, so Kalshi refused the copy. No double buy."); return { skipped: "another engine run already sent this order", dup: 1 }; }   // 6.0.1: only Kalshi's own duplicate codes (409), and the result is saved`, "dup");
R(`// confirm a late order, then grade real positions by Kalshi's official result`,
`// 6.0.1: KV has no compare-and-swap, so this is a best-effort claim: write, wait, read back. Two runs racing on the same call
// both write; only the last writer still sees its own id and goes ahead. Kalshi order IDs can't do this alone: an instant
// (fill-or-cancel) order frees its ID right away (docs.kalshi.com, Order Errors > Client order IDs).
let RUN_ID = "";
async function rClaim(env, o, attempt) {
  if (!env || !env.OSHI || !RUN_ID) return true;
  const k = "claim:" + o.coin + "|" + o.ticker + "|" + attempt, nowC = Date.now();
  for (const [x, t] of CLAIMED) if (nowC - t > 3600000) CLAIMED.delete(x);
  if (CLAIMED.has(k)) return false; CLAIMED.set(k, nowC);   // two runs in the same isolate share RUN_ID, so they are told apart here
  try { const c0 = await env.OSHI.get(k, "json"); if (c0 && c0.id && c0.id !== RUN_ID) return false;
    await env.OSHI.put(k, JSON.stringify({ id: RUN_ID, t: Date.now() }), { expirationTtl: 1800 });
    await sleep(CLAIM_WAIT);
    const c1 = await env.OSHI.get(k, "json"); return !(c1 && c1.id && c1.id !== RUN_ID); } catch (e) { return true; }   // storage hiccup: the run lock still guards
}
let CLAIM_WAIT = 300; const CLAIMED = new Map();
// confirm a late order, then grade real positions by Kalshi's official result`, "rclaim");

// rSettle: every unconfirmed order (old single slot + list), and never record the same position twice
R(`  if (R.pend && now - R.pend.t > 20000 && liveKeys(env)) {
    const p = R.pend; SR++;`,
`  if (R.pend) { R.pendQ = (R.pendQ || []).concat([R.pend]).slice(-20); R.pend = null; ch = true; }   // 6.0.1: a crash mid-order leaves it in the old slot
  const pq = (R.pendQ || []).slice();
  for (const p of pq) { if (!(now - p.t > 20000 && liveKeys(env))) continue; SR++;
    const drop = () => { R.pendQ = (R.pendQ || []).filter((y) => y !== p); ch = true; };`, "settle-head");
R(`      if (!o && now - p.t < 180000) { /* 6.0: not listed yet; Kalshi's list can lag, so keep blocking a second buy and check again */ }
      else { R.pend = null; ch = true; if (!o) rNote(`,
`      if (!o && now - p.t < 180000) { /* 6.0: not listed yet; Kalshi's list can lag, so keep blocking a second buy on this coin and check again */ }
      else { drop(); if (!o) rNote(`, "settle-drop");
R(`        if (f > 0) { const px = c0 > 0 ? c0 / f : p.lim; R.pos.push(`,
`        if (f > 0 && (R.pos.some((y) => y.tk === p.tk && y.side === p.side) || R.L.some((y) => y.tk === p.tk && y.side === p.side))) rNote(R, now, "Confirmed a real " + p.coin + " " + p.side + " order that Oshi already has on record. Not counted twice.");   // 6.0.1
        else if (f > 0) { const px = c0 > 0 ? c0 / f : p.lim; R.pos.push(`, "settle-nodouble");
R(`    } else if (now - p.t > 900000) { R.pend = null; ch = true; rNote(R, now, "Couldn't confirm a real order from " + new Date(p.t).toISOString().slice(11, 16) + " UTC. Check the Kalshi app."); }
  }`,
`    } else if (now - p.t > 900000) { drop(); rNote(R, now, "Couldn't confirm a real order from " + new Date(p.t).toISOString().slice(11, 16) + " UTC. Check the Kalshi app."); }
  }`, "settle-tail");

// ---- fix 2: the run lock covers the whole run; a run never outlasts it; the next run waits instead of skipping ----
R(`async function cronRun(env) {
  if (!env || !env.OSHI) return { error: "no KV namespace bound as OSHI" };
  const id = Date.now() + ":" + Math.random().toString(36).slice(2, 10);
  try { const cur = await env.OSHI.get("lock:cron", "json"); if (cur && cur.id && cur.until > Date.now()) return { ok: false, skipped: "another run is still going" };
    await env.OSHI.put("lock:cron", JSON.stringify({ id, until: Date.now() + 58000 }), { expirationTtl: 120 });
    const chk = await env.OSHI.get("lock:cron", "json"); if (chk && chk.id && chk.id !== id && chk.until > Date.now()) return { ok: false, skipped: "another run took the lock" }; } catch (e) {}   // storage hiccup: run anyway (never stop trading over the lock)
  try { return await cronRun0(env); }
  finally {`,
`// 6.0.1: every run ends by RUN_MAX after it starts and the lock lasts longer than that, so a run can't outlive its lock.
// A run that finds the lock held waits for it (up to LOCK_WAIT) instead of skipping the whole minute.
let RUN_END = 0, LOCK_WAIT = 20000, LOCK_POLL = 1000;
const RUN_MAX = 55000, LOCK_MS = 62000;
async function cronRun(env) {
  if (!env || !env.OSHI) return { error: "no KV namespace bound as OSHI" };
  const id = Date.now() + ":" + Math.random().toString(36).slice(2, 10), tA = Date.now();
  try { for (;;) { const cur = await env.OSHI.get("lock:cron", "json"); if (!(cur && cur.id && cur.until > Date.now())) break;
      if (Date.now() - tA >= LOCK_WAIT) return { ok: false, skipped: "another run is still going" }; await sleep(LOCK_POLL); }
    await env.OSHI.put("lock:cron", JSON.stringify({ id, until: tA + LOCK_MS }), { expirationTtl: 120 });
    const chk = await env.OSHI.get("lock:cron", "json"); if (chk && chk.id && chk.id !== id && chk.until > Date.now()) return { ok: false, skipped: "another run took the lock" }; } catch (e) {}   // storage hiccup: run anyway (never stop trading over the lock)
  RUN_ID = id; RUN_END = tA + RUN_MAX;
  try { return await cronRun0(env); }
  finally { RUN_ID = ""; RUN_END = 0;`, "cronrun");
R(`    if (SR > SR_MAX - 60 || Date.now() - t0 >= FAST_SPAN) break;`,
  `    if (SR > SR_MAX - 60 || Date.now() - t0 >= FAST_SPAN || (RUN_END && Date.now() >= RUN_END - 4000)) break;   // 6.0.1: stop before the run lock runs out`, "loop-end");

// ---- fix 4 (page): trades a locked phone made offline are kept and sent once the PIN key is on the phone ----
const m = s.match(/^const HTML = (".*");$/m); if (!m) throw new Error("no HTML");
let h = JSON.parse(m[1]);
const HOLD = `  if(mine.trades.length||mine.open.length){const x=await fetch("/api/import",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(mine)}).then(r=>r.json()).catch(()=>null);if(x&&x.added){CLOUD.busy=false;CLOUD.first=false;CLOUD.on=true;return cloudSync()}}`;
const HNEW = `  {const x=await unsentSend(ids,mine);if(x&&x.added){CLOUD.busy=false;CLOUD.first=false;CLOUD.on=true;return cloudSync()}}`;
h = once(h, HOLD, HNEW, "page-import");
h = once(h, ` CLOUD.on=true;CLOUD.beat=j.beat;\n`,
` else if(CLOUD.on&&localStorage.getItem("oshi.unsent")&&localStorage.getItem("oshi.tailtok")){const ids=new Set([...(j.trades||[]),...(j.open||[])].map(tid));const x=await unsentSend(ids,{trades:[],open:[]});if(x&&x.added){CLOUD.busy=false;return cloudSync()}}
 CLOUD.on=true;CLOUD.beat=j.beat;\n`, "page-retry");
h = once(h, `async function cloudSync(){`,
`// 6.0.1: trades this phone made while the cloud was off are kept on the phone until the cloud accepts them (it needs the PIN key)
async function unsentSend(ids,mine){let U={trades:[],open:[]};try{U=JSON.parse(localStorage.getItem("oshi.unsent")||"null")||U}catch(e){}
 const add=(a,b)=>{const s=new Set(a.map(tid));for(const t of b)if(!s.has(tid(t))){s.add(tid(t));a.push(t)}return a.filter(t=>!ids.has(tid(t)))};
 U={trades:add(U.trades||[],mine.trades||[]).slice(-500),open:add(U.open||[],mine.open||[]).slice(-20)};
 if(!U.trades.length&&!U.open.length){try{localStorage.removeItem("oshi.unsent")}catch(e){}return null}
 const x=await fetch("/api/import",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(U)}).then(r=>r.json()).catch(()=>null);
 if(x&&x.ok){try{localStorage.removeItem("oshi.unsent")}catch(e){}if(x.added&&typeof toast==="function")toast("☁️ Added "+x.added+" trade"+(x.added===1?"":"s")+" from this phone to Oshi's record");return x}
 try{localStorage.setItem("oshi.unsent",JSON.stringify(U))}catch(e){}
 if(x&&x.needTok){const n=Date.now();if(!window.__usT||n-window.__usT>600000){window.__usT=n;if(typeof toast==="function")toast("🔒 "+(U.trades.length+U.open.length)+" trade(s) from this phone are saved here. Enter your PIN once (Settings → Real money → Check) to add them to Oshi's record.")}}
 return x}
async function cloudSync(){`, "page-fn");
s = s.replace(m[0], () => "const HTML = " + JSON.stringify(h) + ";");

// test hooks are added by the test loader, not here
fs.writeFileSync(OUT, s);
console.log("ok", OUT, s.length);
