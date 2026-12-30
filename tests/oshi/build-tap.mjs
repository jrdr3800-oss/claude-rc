// The phone-alert tap fix: node build-tap.mjs "<in>" "<out>" <new version>     6.7.0 -> 6.7.1 (oshi), 6.4.0 -> 6.4.1 (eth)
// Only the alert's helper on the phone, the page's answer card, one server line about old phone keys, and faster alerts. Her brain, prices, orders and limits are not touched.
import fs from "fs"; import { execFileSync } from "child_process"; const [, , IN, OUT, V] = process.argv; let s = fs.readFileSync(IN, "utf8");
const rep = (a, b, n = 1) => { const k = s.split(a).length - 1; if (k !== n) throw new Error(k + "x: " + a.slice(0, 90)); s = s.split(a).join(b); };
const rd = (f) => fs.readFileSync(new URL(f, import.meta.url), "utf8").trim();
const old = (s.match(/^const BUILD = "([\d.]+)";/m) || [])[1]; if (!old || !V) throw new Error("version"); rep('const BUILD = "' + old + '";', 'const BUILD = "' + V + '";');
// 1. the helper keeps the phone's key when it cleans up
rep('k.filter(x=>x!==C)', 'k.filter(x=>x!==C&&x!=="oshi-tok")');
// 2. every tap leaves an answer in the app; an old key asks for the PIN again; the buy is never cut off because the app was slow to open
// the push line moves in with the tap: it also leaves the button for an app that's already open
{ const a = s.indexOf('self.addEventListener("push",function(e){var d={};'), b = s.indexOf("\n", a); if (a < 0) throw new Error("push"); s = s.slice(0, a) + s.slice(b + 1); }
{ const i = s.indexOf('self.addEventListener("notificationclick"'), j = s.indexOf("\n", i); if (i < 0 || !s.slice(i, j).endsWith("`;") && !s.slice(i, j).includes("`;")) throw new Error("helper"); const tail = s.slice(s.indexOf("`;", i), j); s = s.slice(0, i) + rd("tapsw.js").split("\n").filter((l) => !/^\/\//.test(l)).join("\n") + tail + s.slice(j); }
// 3. an old phone key is not a wrong PIN: it no longer counts toward the 15-minute lock
rep('if (!tokOk && String(b.pin || "").trim() !== rPin(env)) {', 'if (!tokOk && b.token && !b.pin && (b.cmd === "tail" || b.cmd === "cashout" || b.cmd === "taptest")) return json({ error: "Wrong PIN.", key: 1 });   // ' + V + ': an old phone key, not a guess\n  if (!tokOk && String(b.pin || "").trim() !== rPin(env)) {');
rep('if ((b.cmd === "tail" || b.cmd === "cashout") && typeof b.token', 'if ((b.cmd === "tail" || b.cmd === "cashout" || b.cmd === "taptest") && typeof b.token');
// the test alert: a real tap through the whole chain that stops right before the order
rep('  if (b.cmd === "cashout") {', `  if (b.cmd === "taptest") {   // ${V}: buys nothing
    if (!liveKeys(env)) return json({ error: "Your tap got here, but the Kalshi keys are missing (Settings)." });
    if (!R.armed) return json({ error: "Your tap got here, but real money is OFF, so a call would not be bought. Turn it ON in Settings." });
    const st = rStats(R, now); if (st.pnl <= -R.day) return json({ error: "Your tap got here, but today's loss limit ($" + R.day + ") is used up." }); if (st.n >= R.max) return json({ error: "Your tap got here, but you're at your " + R.max + " trades for today." });
    let x = null; try { x = await balReq(env); } catch (e) {} if (!x || !x.ok) return json({ error: "Your tap got here, but Kalshi didn't answer: " + (x ? liveErr(x) : "no reply") });
    const sb = Object.values(rShardBals(x.j)), have = sb.length ? sb.reduce((a, v) => a + v, 0) : (x.j.balance || 0) / 100;
    if (have < R.per) return json({ error: "Your tap got here, but Kalshi shows only $" + have.toFixed(2) + " to trade with. A tail needs about $" + R.per + "." });
    return json({ ok: true, msg: "One tap on a call buys about $" + R.per + ". Nothing was bought just now." });
  }
  if (b.cmd === "cashout") {`);
rep('tag: "oshi-test" }', 'tag: "oshi-test", url: "/?act=key", qa: { cmd: "taptest", coin: "TEST" } }');
rep('body: "Phone alerts are ON — NEW TRADE / WON / LOST will show up here."', 'body: "👆 Tap me to test one-tap tailing. It buys nothing."');
// an old cash-out alert only sells its own round
rep('if (!p) return json({ error: "No open real " + coin + " trade to cash out.", view: rView(env, R) });', 'if (b.tk && p && p.tk !== b.tk) return json({ error: "That " + coin + " alert is from an older round. Nothing was sold.", view: rView(env, R) });   // ' + V + '\n    if (!p) return json({ error: b.tk ? "Nothing left to sell on " + coin + ". She already cashed it out, or the round is over." : "No open real " + coin + " trade to cash out.", view: rView(env, R) });');
// her cash-out alert is a button for a tail from this same minute too, also with auto-sell off
rep('const held = !!(RCUR && (RCUR.pos || []).some((p) => p.coin === c && p.tk === tk));', 'let held = !!(RCUR && (RCUR.pos || []).some((p) => p.coin === c && p.tk === tk)); if (!held && RCUR && !RCUR.L.some((x) => x.tk === tk && x.side === oo.side && x.tier === "manual")) { const tp = await env.OSHI.get("rtap:" + tk + "|" + oo.side, "json").catch(() => null); held = !!(tp && tp.tk === tk && tp.n > 0); }');
// her saved calls load while Kalshi's price is on its way: a tap reaches Kalshi sooner
rep('const coin = String(b.coin || "").toUpperCase(), side = b.side;', 'const coin = String(b.coin || "").toUpperCase(), side = b.side, dbSoon = b.tk ? env.OSHI.get("db", "json").catch(() => null) : null; if (b.tk && PAIR[coin]) rShardOf(env, b.tk).catch(() => {});');
rep('env.OSHI.get("out:" + b.tk, "json").catch(() => null), env.OSHI.get("db", "json").catch(() => null)]', 'env.OSHI.get("out:" + b.tk, "json").catch(() => null), dbSoon]');
// a key made seconds ago always works, even where Cloudflare's copy of the phone list is up to a minute old
rep('|| !!(R.tailTok && R.tailTok.exp > now && R.tailTok.h === h); }\n', '|| !!(R.tailTok && R.tailTok.exp > now && R.tailTok.h === h); if (!tokOk) tokOk = !!(await env.OSHI.get("tok:" + h).catch(() => null)); }\n');
rep('|| !!(R && R.tailTok && R.tailTok.exp > now && R.tailTok.h === h); }\n', '|| !!(R && R.tailTok && R.tailTok.exp > now && R.tailTok.h === h) || !!(await env.OSHI.get("tok:" + h).catch(() => null)); }\n');
rep('exp: now + 30 * 86400000 }]).slice(-6); await env.OSHI.put("realtok", JSON.stringify({ list })); await rSave(env, R);\n    return json({ ok: true, msg: "Tail buttons', 'exp: now + 30 * 86400000 }]).slice(-6); await env.OSHI.put("realtok", JSON.stringify({ list })); await env.OSHI.put("tok:" + list[list.length - 1].h, "1", { expirationTtl: 600 }).catch(() => {}); await rSave(env, R);\n    return json({ ok: true, msg: "Tail buttons');
// 4. alerts you can act on go out as urgent, and die with the round
rep('"TTL": "2419200" }', '"TTL": obj && obj.qa ? "900" : "2419200", "Urgency": "high" }');
// 5. the page: the answer card, and saving Settings with your PIN also renews an old key
rep('LOOK64 + "</body></html>"', 'LOOK64 + TAP671 + "</body></html>"');
// no more boxes that freeze the app while an alert is waiting for your tap
const say = [["alert(d.sent>0?('Test sent to '+d.sent+' device(s). Check your notifications.'):(d.why||'Nothing sent.'));", "oSay(d.sent>0?'📨 Test sent':'⚠️ Nothing sent',d.sent>0?'It should pop up in a second.':(d.why||''),d.sent>0);"],
  ["alert(r.ok?'Phone alerts are ON. Tap Send test to check it.':'Could not save. Try again.');", "oSay(r.ok?'✅ Phone alerts are ON':'⚠️ Could not save',r.ok?'Tap Send test to check it.':'Try again.',r.ok);"],
  ["alert('Notifications not allowed. Turn them on in iPhone Settings, Oshi, Notifications.');", "oSay('⚠️ Alerts are not allowed','Turn them on in iPhone Settings, Oshi, Notifications.');"],
  ["alert('Test failed: '+(e&&e.message||e));", "oSay('⚠️ Test failed',String(e&&e.message||e));"], ["alert('Could not turn on alerts: '+(e&&e.message||e));", "oSay('⚠️ Could not turn on alerts',String(e&&e.message||e));"]];
for (const [x] of say) if (s.split(JSON.stringify(x).slice(1, -1)).length < 2) throw new Error("say: " + x.slice(0, 60));
const i = s.indexOf("const SWAP64 = ["); if (i < 0) throw new Error("swap"); const q = '&&!localStorage.getItem("oshi.tailtok")){fetch("/api/real"', q2 = '&&(!localStorage.getItem("oshi.tailtok")||(await fetch("/api/real").then(r=>r.json()).catch(()=>({}))).hidden)){fetch("/api/real"';
s = s.slice(0, i) + "const TAP671 = " + JSON.stringify("<script>" + rd("tapfix.js").replace(/<\//g, "<\\/") + "</script>") + ";   // " + V + ": what your alert tap did, shown in the app\nconst SWAP64 = [" + [[q, q2], ...say].map((x) => JSON.stringify(x)).join(",") + "," + s.slice(i + "const SWAP64 = [".length);
// a real module check: plain "node --check x.js" lets broken module code through
{ const t = new URL("./_chk" + process.pid + ".mjs", import.meta.url); fs.writeFileSync(t, s); try { execFileSync(process.execPath, ["--check", t.pathname], { stdio: "pipe" }); } catch (e) { fs.unlinkSync(t); throw new Error("syntax: " + String(e.stderr).slice(0, 400)); } fs.unlinkSync(t); }
fs.writeFileSync(OUT, s); console.log("wrote", OUT, s.length);
