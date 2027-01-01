// Builds Oshi 6.8.1 from Oshi 6.8.0: node build-6.8.1.mjs "<in>" "<out>"
// Real-money buttons only: one tap is one buy, a cash-out can only close a trade, the phone's own key always works, limits can't be reset by accident.
// Which calls she makes, when she buys and when she sells does not change. The page does not change.
import fs from "fs"; import { execFileSync } from "child_process"; const [, , IN, OUT] = process.argv; let s = fs.readFileSync(IN, "utf8");
const rep = (a, b, n = 1) => { const k = s.split(a).length - 1; if (k !== n) throw new Error(k + "x: " + a.slice(0, 110)); s = s.split(a).join(b); };
rep('const BUILD = "6.8.0";', 'const BUILD = "6.8.1";');

// ---------- 1. one tap, one buy ----------
rep("// 3.9.3: merge-save. The every-minute job", `// 6.8.1: takes in what another copy saved since this one was loaded, without writing anything (same rules as the merge-save below)
async function rPull(env, R) {
  const B = RBASE.get(R); let S = null; try { S = await env.OSHI.get("real", "json"); } catch (e) {} if (!B || !S) return;
  for (const k of new Set([...Object.keys(R), ...Object.keys(S)])) { const r = rJ(R[k]), b = rJ(B[k]), s = rJ(S[k]); if (s === b || s === r) continue;
    if (r === b) R[k] = S[k]; else if (k === "pos" || k === "L" || k === "pendQ") R[k] = rMergeList(B[k], R[k], S[k]).slice(-400); else if (k === "tried") R[k] = [...new Set([...(S[k] || []), ...(R[k] || [])])].slice(-120); }
  RBASE.set(R, JSON.parse(JSON.stringify(S)));
}
// 6.8.1 ONE TAP, ONE BUY. Two taps landing together could both pass the "you already have this trade" check before either was saved. Now taps go one at a time on this server, and a
// short-lived mark tells other servers a tap is under way. An order ID can't do this: Kalshi frees the ID of an instant order right away (docs.kalshi.com, Order Errors).
let TAP_GAP = 2500, TAPON = null; const TAPMINE = new Set();
async function tapIn(env, seen) {
  const t0 = Date.now(); let waited = 0; while (TAPON && Date.now() - TAPON.t < 15000 && Date.now() - t0 < 16000) { waited = 1; await sleep(40); }
  const me = TAPON = { id: [...crypto.getRandomValues(new Uint8Array(8))].map((x) => x.toString(16).padStart(2, "0")).join(""), t: Date.now(), put: 0 };
  TAPMINE.add(me.id); if (TAPMINE.size > 60) TAPMINE.delete(TAPMINE.values().next().value);
  const o = waited ? await env.OSHI.get("tapon", "json").catch(() => null) : await seen, left = o && o.id && !TAPMINE.has(o.id) ? TAP_GAP - (Date.now() - o.t) : 0;
  if (left > 0) { await sleep(Math.min(left, TAP_GAP)); me.t = Date.now(); }   // another server has a tap under way: by then its order is on record
  me.mark = env.OSHI.put("tapon", JSON.stringify({ id: me.id, t: me.t }), { expirationTtl: 60 }).then(() => { me.put = 1; }, () => {});
  return me;
}
async function tapMine(env, me) { await me.mark; if (!me.put) await sleep(TAP_GAP);   // storage said no: someone else wrote this second, so give that tap time to finish
  const o = await env.OSHI.get("tapon", "json").catch(() => null); return !(o && o.id && o.id !== me.id && Date.now() - o.t < 10000); }
async function rTail(env, R, b, seen) { let me = null; try { me = await tapIn(env, seen); return await rTail0(env, R, b, Date.now(), me); } finally { if (me && TAPON === me) TAPON = null; } }
// 3.9.3: merge-save. The every-minute job`);
// the tail code moves out of the handler into its own function, line for line
{ const a = '  if (b.cmd === "tail") { // 3.1: ', z = '  if (b.cmd === "set") { await rSave(env, R);', i = s.indexOf(a), j = s.indexOf(z); if (i < 0 || j < i || s.split(a).length !== 2 || s.split(z).length !== 2) throw new Error("tail block");
  let body = s.slice(i, j); if (!body.trimEnd().endsWith("}")) throw new Error("tail end"); s = s.slice(0, i) + '  if (b.cmd === "tail") return rTail(env, R, b, tapSeen);\n' + s.slice(j);
  body = body.replace(a, "async function rTail0(env, R, b, now, me) { // 3.1: ").split("\n").map((l, k) => (k ? l.replace(/^ {2}/, "") : l)).join("\n");
  const r1 = (x, y) => { if (body.split(x).length !== 2) throw new Error("tail: " + x.slice(0, 80)); body = body.split(x).join(y); };
  r1('if (R.pend || (R.pendQ || []).some((p) => p.coin === coin) || R.pos.some(', `const [mine] = await Promise.all([tapMine(env, me), rPull(env, R)]);   // 6.8.1: my turn, and with everything saved up to this second
  if (!me.put) await rPull(env, R);   // storage was slow, so look once more
  if (!mine) return json({ error: "Another tap is going through right now, so this one bought nothing. Look at your open trades, then tap again if you still want in." });
  if (!R.armed) return json({ error: "Real money is OFF. Turn it ON in Settings first." });
  if (R.pend && R.pend.coin !== coin) return json({ error: "Your " + R.pend.coin + " order is still going through. Nothing was bought on " + coin + ". Try again in a few seconds." });
  if (R.pend || (R.pendQ || []).some((p) => p.coin === coin) || R.pos.some(`);
  r1('if (!r.ok) { if (!r.net) R.pend = null; R.err = { t: now, m: "Tail: " + r.err }; await rSave(env, R);', `if (!r.ok) { if (r.net) R.pendQ = (R.pendQ || []).concat([R.pend]).slice(-20); R.pend = null; R.err = { t: now, m: "Tail: " + r.err }; await rSave(env, R);
    if (r.net) return json({ error: "Kalshi didn't answer, so this may have gone through. Don't tap again yet: look in your Kalshi app. She checks it herself in under a minute.", view: rView(env, R) });   // 6.8.1`);
  r1('  if (tl) try { await env.OSHI.put("rtap:"', '  await rKeep(env, R.pos[R.pos.length - 1]);   // 6.8.1: every real buy gets its own saved copy, like her automatic ones\n  if (tl) try { await env.OSHI.put("rtap:"');
  rep("async function realHandler(req, url, env) {", body.trimEnd() + "\nasync function realHandler(req, url, env) {"); }

// ---------- 2. the phone's own key works even while the PIN is resting ----------
rep('  if (R.lockUntil > now) return json({ error: "Too many wrong PINs. Try again in " + Math.ceil((R.lockUntil - now) / 60000) + " min." });\n  let TK = null;',
  '  const tapSeen = b.cmd === "tail" ? env.OSHI.get("tapon", "json").catch(() => null) : null;   // 6.8.1\n  let TK = null;');
rep('  if (!tokOk && String(b.pin || "").trim() !== rPin(env)) {', '  if (!tokOk && R.lockUntil > now) return json({ error: "Too many wrong PINs. Try again in " + Math.ceil((R.lockUntil - now) / 60000) + " min." });   // 6.8.1: a phone with its own key can still tail and cash out\n  if (!tokOk && String(b.pin || "").trim() !== rPin(env)) {');

// ---------- 3. a cash-out can only ever close a trade ----------
rep('    if (!(mine >= 1)) { R.pos = R.pos.filter((x) => x !== p);', '    if (!(mine >= 1) && manual && now - (p.t || 0) < 180000) young = true;   // 6.8.1: bought moments ago and not listed yet. Send the sell anyway: reduce-only can\'t open anything\n    else if (!(mine >= 1)) { for (const k of ["rpos:", "rtap:"]) { const q = env.OSHI.delete(k + p.tk + "|" + p.side); if (q && q.catch) later(q.catch(() => {})); } R.pos = R.pos.filter((x) => x !== p);');
rep('    if (mine < p.n) { const f0', '    if (!young && mine < p.n) { const f0');
rep("  let r = null, used = bid;\n  // 4.1.2", "  let r = null, used = bid, young = false;\n  // 4.1.2");
rep('one more try, deeper, without the reduce-only cap (count is capped to what you hold)', 'one more try, deeper');
rep('used = Math.max(1, top - (manual ? 10 : 5)); try { await rFundShard(env, p.tk, rr2(nB * (1 - used / 100) + 0.1)); } catch {} SR++; const r2 = await rSellOrder(env, p, nB, used, "oshi-s-" + now + "-1", true);',
  'used = Math.max(1, top - (manual ? 10 : 5)); SR++; const r2 = await rSellOrder(env, p, nB, used, "oshi-s-" + now + "-1");   // 6.8.1: reduce-only too. If another sale just closed the trade and Kalshi\'s list is a moment behind, a plain order would buy the other side\n     ');
rep("async function rSellOrder(env, p, n, bid, cid, noReduce) {", "async function rSellOrder(env, p, n, bid, cid) {"); rep("reduce_only: !noReduce };", "reduce_only: true };");
rep("return { missed: true, at: top, low: used, held, raw: r.raw }; }", "return { missed: true, at: top, low: used, held, raw: r.raw, young }; }");
rep('    if (ar.missed) return json({ ok: true, msg: "Kalshi didn\'t fill at "', `    if (ar.missed) { const was = p.tk, sd = p.side; await rPull(env, R); if (!R.pos.some((x) => x.tk === was && x.side === sd)) { const q = R.L.filter((x) => x.tk === was && x.side === sd && x.sold != null).pop(); return json({ ok: true, msg: "Already sold" + (q ? ": " + q.n + " " + coin + " " + sd + " at " + q.sold + "¢ = " + (q.pnl >= 0 ? "+" : "-") + "$" + Math.abs(q.pnl).toFixed(2) : "") + ".", view: rView(env, R) }); } }   // 6.8.1: her own sale got there first
    if (ar.missed && ar.young) return json({ error: "Kalshi doesn't show this " + coin + " trade yet. If you just bought it, tap again in a few seconds. If you sold it in the Kalshi app, you're already out.", view: rView(env, R) });
    if (ar.missed) return json({ ok: true, msg: "Kalshi didn't fill at "`);

// ---------- 4. limits ----------
rep("risk: rr2(P.reduce((a, p) => a + p.cost, 0)) };", "risk: rr2(P.reduce((a, p) => a + p.cost, 0) + [R.pend, ...(R.pendQ || [])].filter((p) => p && !(own && p.fol)).reduce((a, p) => a + (p.n || 0) * ((p.lim || 0) + rFee(p.lim || 0)), 0)) };   // 6.8.1: an order still being confirmed counts as money at risk");
rep('const n = R.L.length; R.L = []; R.err = null; rNote(R, now, "You cleared the real-money history (" + n + " trade" + (n === 1 ? "" : "s") + "). Nothing changed on Kalshi.");', 'const n = rSeen(R).length; R.hid = now; R.err = null; rNote(R, now, "You cleared the real-money history (" + n + " trade" + (n === 1 ? "" : "s") + "). Nothing changed on Kalshi, and your loss limits still count them.");');
rep('msg: "History cleared (" + n + "). Nothing changed on Kalshi; open real trades are kept."', 'msg: "History cleared (" + n + "). Nothing changed on Kalshi, open trades are kept, and today\'s loss limit still counts them."');
rep("function rView(env, R) {\n  const now = Date.now(), st = rStats(R, now), all = R.L;", "const rSeen = (R) => (R.L || []).filter((x) => !((x.t || 0) <= (R.hid || 0)));   // 6.8.1: Clear history hides the old trades. It used to delete them, and today's losses with them\nfunction rView(env, R) {\n  const now = Date.now(), st = rStats(R, now), all = rSeen(R);");
rep("n: (R.L || []).length, won: (R.L || []).filter((x) => x.pnl > 0).length, pnl: rr2((R.L || []).reduce(", "n: rSeen(R).length, won: rSeen(R).filter((x) => x.pnl > 0).length, pnl: rr2(rSeen(R).reduce(");
rep("src = (R.L || []).map((x) => ({ ...x, ts:", "src = rSeen(R).map((x) => ({ ...x, ts:");

// ---------- 5. the Discord cash-out note shows real odds like the rest of the app ----------
rep('{ name: "Her odds now", value: `${Math.round(pw * 100)}%`, inline: true }', '{ name: "Real odds now", value: `${P68(HO68(pw, bid))}%`, inline: true }');

// ---------- 6. a storage hiccup can't wipe her record or your limits ----------
// One failed read used to give a blank record (or default money limits), and the next save wrote that over the real one. Now she asks again, and if storage stays down she saves nothing.
rep("async function cLoad(env) {\n  let z = null;\n  try { z = await env.OSHI.get(\"db\", \"json\"); } catch {}\n  if (CMEM && CMEMKV === env.OSHI && z &&", `// 6.8.1: a read that failed is asked again. "No answer" is never taken as "nothing saved": the next save would wipe the real record with a blank one
const kvSure = async (env, k) => { for (let i = 0; ; i++) { try { return await env.OSHI.get(k, "json"); } catch (e) { if (e instanceof SyntaxError) return null; if (i >= 3) throw new Error("storage didn't answer (" + k + ")"); await sleep(60 * (i + 1) * (i + 1)); } } };
async function cLoad(env) {
  let z = null, down = null;
  try { z = await kvSure(env, "db"); } catch (e) { down = e; }
  if (down) { if (!(CMEM && CMEMKV === env.OSHI)) throw down; z = JSON.parse(JSON.stringify(CMEM)); }
  if (CMEM && CMEMKV === env.OSHI && z &&`);
rep('async function rLoad(env) { let z = null; try { z = await env.OSHI.get("real", "json"); } catch {} const R =', 'async function rLoad(env) { const z = await kvSure(env, "real"); const R =');
rep('if (B) { try { S = await env.OSHI.get("real", "json"); } catch {} }', 'if (B) { try { S = await kvSure(env, "real"); } catch {} }');
rep("  const R = await rLoad(env), now = Date.now();\n  const see = await canEdit(env, req, R)", '  let R; try { R = await rLoad(env); } catch (e) { return json({ error: "Oshi\'s storage didn\'t answer. Nothing was bought, sold or changed. Try again." }, 503); } const now = Date.now();\n  const see = await canEdit(env, req, R)');

rep("async function rSave(env, R) {\n", `async function rSave(env, R) {   // 6.8.1: Cloudflare takes about one save a second for the same record, and a tail saves twice. A refused save waits a second and tries again
  for (let i = 0; ; i++) { try { return await rSave1(env, R); } catch (e) { if (i >= 2) throw e; await sleep(SAVE_GAP); } } }
let SAVE_GAP = 1100;
async function rSave1(env, R) {
`);

// ---------- 7. her own buy looks once more right before the order ----------
rep("  await rSave(env, R); // persist the attempt before contacting Kalshi\n", "  await rSave(env, R); // persist the attempt before contacting Kalshi\n  if (R.pos.some((p) => p.tk === o.ticker && p.coin === o.coin)) return null;   // 6.8.1: that save also brought in your own taps. You already have this one\n");

{ const t = new URL("./_chk" + process.pid + ".mjs", import.meta.url); fs.writeFileSync(t, s); try { execFileSync(process.execPath, ["--check", t.pathname], { stdio: "pipe" }); } catch (x) { throw new Error("syntax: " + String(x.stderr).slice(0, 400)); } finally { fs.unlinkSync(t); } }
fs.writeFileSync(OUT, s); console.log("wrote", OUT, s.length);
