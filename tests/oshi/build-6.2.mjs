// Builds Oshi 6.2 from Oshi 6.1.6: node build-6.2.mjs "<in>" "<out>"
// 6.2 = honest prices. Of 170 checked calls (both bots, Dec 2026) the 123 that could really be bought made -$3.28 on paper and the 47 whose price was already gone made +$127.72.
// 1) a call only counts if the live book still has the price after she decides  2) paper cash-outs use the live buyer price too
// 3) real money waits until those calls prove a profit (switch in Settings, needs the PIN)  4) price downloads run at the same time as the book, one candle download instead of two
// The model, her picks, order building, sells, limits and the bad-hour guard are not changed.
import fs from "fs"; const [, , IN, OUT] = process.argv; let s = fs.readFileSync(IN, "utf8");
const rep = (a, b, n = 1) => { const k = s.split(a).length - 1; if (k !== n) throw new Error(k + "x: " + a.slice(0, 80)); s = s.split(a).join(b); };
rep('const BUILD = "6.1.6";', 'const BUILD = "6.2.0";');
// --- 1. the call
rep('ps = side === "UP" ? pu : 1 - pu, a0 = side === "UP" ? yes : no;', 'ps = side === "UP" ? pu : 1 - pu; let a0 = side === "UP" ? yes : no;');
rep('    d.open.push(o); d.done[c] = tk; changed = true; crewTell(env, "call", o);', `    if (FEED_BOOK) { const no2 = await rpLook(o, big); if (no2) { L.why = no2; continue; } a0 = o.ask; L.ask = a0; L.edge = Math.round(o.edge * 1000) / 1000; }   // 6.2: the price must still be there. If not, no call; she keeps looking
    d.open.push(o); d.done[c] = tk; changed = true; crewTell(env, "call", o);`);
rep('"bought " + side + " ×" + n + " at " + a0 + "¢"', '"bought " + side + " ×" + o.n + " at " + a0 + "¢"');
rep('// ---- one look at every coin ----', `// 6.2: the live book, read again after she has decided (her first price can be a second or two older than the coin price she decided on).
async function rpAsk(tk, side, bid) { const j = await cGet(bookUrl(tk)), m = j ? bookOverlay({ ticker: tk }, j) : null; return m && m.book_live ? (bid ? bidOf : ask)(m, side === "UP" ? "yes" : "no") : null; }
async function rpLook(o, big) {   // null = still there (o now carries that price) · text = no call, and why
  const live = await rpAsk(o.ticker, o.side), was = o.ask;
  if (live == null) return "Couldn't double-check the price. Looking again";
  if (live > honestCap(o)) return "Price already gone: " + was + "¢ is now " + live + "¢";
  if (live < Math.max(TIER.plus.askMin, was - 5)) return "Price just dropped from " + was + "¢ to " + live + "¢. Looking again before buying";
  const a = live / 100; o.ask = live; o.edge = o.p - a - 0.07 * a * (1 - a); o.n = Math.max(1, Math.floor(C_CFG.stake * (big ? 2 : 1) / a)); o.rp = 1; return null;
}
// 6.2 PROOF: real money for her own calls waits until calls at real prices have made money: 200+ of them, clearly ahead, first and second half both up.
// Only calls real money would take (her price limit, not SOL). Coins move together, so each round counts as one result when judging luck.
const PROOF = { n: 200, z: 2.5 }; let PROOFT = null;
function proofCalc(T, tiers) {
  const L = (T || []).filter((t) => t && t.rp && t.pnl != null && !t.test && t.ask <= REAL_MAX_ASK && !REAL_SKIP_COINS.has(t.coin) && (tiers === "plus" ? t.tier === "plus" : tiers === "classic" ? t.tier !== "plus" : tiers === "edge" ? t.edge >= REAL_EDGE_PICK : true)).sort((x, y) => x.closeAt - y.closeAt);
  const n = L.length, per = L.map((t) => t.pnl / Math.max(0.01, t.n * t.ask / 100) * 100), sum = (a) => a.reduce((x, y) => x + y, 0), avg = n ? sum(per) / n : 0, h = n >> 1, G = {};
  per.forEach((v, i) => { const k = L[i].closeAt; G[k] = (G[k] || 0) + v - avg; });
  const se = n ? Math.sqrt(sum(Object.values(G).map((v) => v * v))) / n : 0;
  return { n, need: PROOF.n, won: L.filter((t) => t.pnl > 0).length, per: Math.round(avg * 10) / 10, usd: rr2(sum(L.map((t) => t.pnl))), ok: n >= PROOF.n && avg > 0 && avg > PROOF.z * se && sum(per.slice(0, h)) > 0 && sum(per.slice(h)) > 0 };
}
function rProof(R) { if (Object.assign({}, RG_DEF, (R && R.guards) || {}).proof === false) return null; const p = proofCalc(PROOFT, R.tiers); return p.ok ? null : "waiting for proof: " + Math.min(p.n, p.need) + " of " + p.need + " real-price calls" + (p.n >= p.need ? ", and they aren't clearly making money yet" : ""); }

// ---- one look at every coin ----`);
// --- 2. paper cash-out at the live buyer price
rep('      const bd = bidOf(m, oo.side === "UP" ? "yes" : "no");\n      if (bd != null && bd >= oo.ask + REAL_SELL_MINUP) {', '      let bd = bidOf(m, oo.side === "UP" ? "yes" : "no");\n      if (bd != null && bd >= oo.ask + REAL_SELL_MINUP) {');
rep('          if (PAPER_TP && sellSignal(oo, bd, pw) && !oo.sell && left >= SELL.minLeft) {', '          if (FEED_BOOK && PAPER_TP && sellSignal(oo, bd, pw) && !oo.sell && left >= SELL.minLeft) bd = await rpAsk(tk, oo.side, true);   // 6.2: only counts if that buyer is still there\n          if (PAPER_TP && sellSignal(oo, bd, pw) && !oo.sell && left >= SELL.minLeft) {');
// --- 3. proof lock
rep('const RG_DEF = { hourGuard: true };', 'const RG_DEF = { hourGuard: true, proof: true };');
rep('  const key = o.coin + "|" + o.ticker;\n  // Never duplicate', '  if (o.tier !== "follow" && o.tier !== "manual") { const pf = rProof(R); if (pf) return { skipped: pf, final: 1 }; }   // 6.2\n  const key = o.coin + "|" + o.ticker;\n  // Never duplicate');
rep('return { skipped: o.coin + " is off for real money (weakest coin — paper only)" };', 'return { skipped: o.coin + " is off for real money (weakest coin — paper only)", final: 1 };');
rep('too thin after fees) — paper only" };', 'too thin after fees) — paper only", final: 1 };');
rep('      if (rr && rr.bought) o.hf = {', '      if (rr && rr.final) o.rmskip = 1;   // 6.2: a rule said no, so she no longer asks again (and saves again) every 2 seconds\n      if (rr && rr.bought) o.hf = {');
rep('  const d = await cLoad(env), B = {}; try { BADHRS = computeBadHrs(d); } catch (e) {}', '  const d = await cLoad(env), B = {}; try { BADHRS = computeBadHrs(d); } catch (e) {} try { PROOFT = await histAll(env, d); } catch (e) { PROOFT = null; }');
rep('  if (b.cmd === "unlock") { // 3.2', '  if (b.cmd === "proof" && typeof b.proof === "boolean") { R.guards = Object.assign({}, R.guards || {}, { proof: b.proof }); rNote(R, now, b.proof ? "Real money waits for proof" : "You turned off waiting for proof"); await rSave(env, R); return json({ ok: true, msg: b.proof ? "Real money now waits for proof." : "Real money no longer waits for proof.", view: rView(env, R) }); }   // 6.2\n  if (b.cmd === "unlock") { // 3.2');
rep('const d = await cLoad(env); return json(honestCalc({ trades: await histAll(env, d) })); }', 'const d = await cLoad(env), H = await histAll(env, d), RP = await rLoad(env); return json({ ...honestCalc({ trades: H }), proof: { ...proofCalc(H, RP.tiers), tiers: RP.tiers, on: Object.assign({}, RG_DEF, RP.guards || {}).proof !== false } }); }');
rep('hf: t.hf, real: t.real });', 'hf: t.hf, real: t.real, rp: t.rp, edge: t.edge });'); rep('(t.hf || t.b3 != null)', '(t.hf || t.rp || t.b3 != null)', 2);
// --- 4. speed
rep('  const mk = await Promise.all(C_COINS.map((c) => cMarket(c, nowMs)));', `  // 6.2: a coin that was in her price range a look ago downloads its trades at the same time as the book, so she decides sooner. Nothing waits for it that didn't before.
  { const lf = 900 - now % 900; if (FEED_BOOK && lf <= C_CFG.maxLeft && lf >= C_CFG.minLeft) for (const c of C_COINS) { const z = d.last[c]; if (z && now - z.t < 30 && [z.yes, z.no].some((a) => a != null && a >= 38 && a <= 71) && cArm(d).coins[c] !== false && d.done[c] !== z.tk) cSeconds(c, now).catch(() => null); } }
  const mk = await Promise.all(C_COINS.map((c) => cMarket(c, nowMs)));`);
rep('  const s = await cSeconds0(coin, nowS); if (s) CSEC[coin] = { t: nowS, s, pts: CSEC_PTS[coin] }; return s;', '  const w = CSECP[coin]; if (w && w.t === nowS) return w.p;   // 6.2: already on its way\n  const p = cSeconds0(coin, nowS).then((s) => { if (s) CSEC[coin] = { t: nowS, s, pts: CSEC_PTS[coin] }; return s; }); CSECP[coin] = { t: nowS, p }; try { return await p; } finally { if (CSECP[coin] && CSECP[coin].p === p) delete CSECP[coin]; }');
rep('async function cSeconds(coin, nowS) {', 'const CSECP = {};\nasync function cSeconds(coin, nowS) {');
rep('?`<b class=\\"up\\">Edge looks real:</b> ${money(sum(T)/T.length)} a trade over ${T.length} trades.`:', '?`<b>Not proven:</b> ${money(sum(T)/T.length)} a trade on paper over ${T.length} trades. Many older wins were at prices nobody could really get. The real-price count is in 🧪 Honest check.`:');
rep('  const raw = await cGet(`https://api.exchange.coinbase.com/products/${PAIR[coin]}/candles?granularity=60`);', '  const raw = await cMinute(coin);', 2);
rep('async function cChop(coin) {', `const CMIN = {}; async function cMinute(coin) { const z = CMIN[coin], t = Date.now(); if (z && t - z.t < 4000) return z.p; const p = cGet(\`https://api.exchange.coinbase.com/products/\${PAIR[coin]}/candles?granularity=60\`); CMIN[coin] = { t, p }; const r = await p; if (!Array.isArray(r)) delete CMIN[coin]; return r; }   // 6.2: the trend and the choppy check share one download
async function cChop(coin) {`);
// --- page: the proof bar on the Honest check card, and its switch in Settings
const PG = `
// ===== 6.2 · proof =====
(function(){"use strict";var $=function(i){return document.getElementById(i)},P=null,NM={plus:"\\u{1F499} Ultimate",classic:"\\u26AA Classic",edge:"\\u{1F3AF} Best edge"};
function draw(){if(!P)return;var h=$("honest"),c=$("pf62");if(h&&!c){c=document.createElement("div");c.id="pf62";c.style.cssText="margin:0 0 14px";h.insertBefore(c,h.querySelector("#hcBody"))}
if(c){var t='<div class="hc-h">Real-price proof</div><p class="hc-note">'+(P.ok?"<b class=\\"up\\">PROVEN</b>. ":"<b>"+P.n+" of "+P.need+"</b> "+(NM[P.tiers]||"")+" calls checked at a price you could really get. ")+(P.n?"So far "+P.won+" of "+P.n+" made money: <b class=\\""+(P.usd<0?"dn":"up")+"\\">"+(P.usd<0?"-":"+")+"$"+Math.abs(P.usd).toFixed(2)+"</b> on paper.":"Counting starts now.")+' Everything below also counts older calls whose price was already gone.</p><div style="height:6px;border-radius:6px;background:#19202c;overflow:hidden"><i style="display:block;height:100%;width:'+Math.min(100,P.n/P.need*100)+'%;background:var(--up)"></i></div>';if(c.innerHTML!==t&&c._t!==t){c.innerHTML=t;c._t=t}}
var r=$("rtiersInfo"),w=$("pfrow");if(r&&!w){w=document.createElement("div");w.id="pfrow";w.innerHTML='<div class="row"><span>\\u{1F512} Wait for proof</span><button class="btn" id="pfbtn" style="min-width:130px"></button></div><p class="mute" style="font-size:12.5px;margin:2px 0 6px">Real money for her own calls stays off until 200+ real-price calls are clearly making money. Your own Tail taps still work.</p>';r.parentNode.insertBefore(w,r.nextSibling);$("pfbtn").onclick=flip}
var b=$("pfbtn");if(b)b.textContent=P.on?"ON":"OFF"}
function flip(){var p=$("rpin"),m=$("rmsg");if(!p||!p.value){if(m)m.textContent="Enter your PIN, then tap Wait for proof";if(p)p.focus();return}if(P.on&&!confirm("Let real money trade before she has proven a profit?"))return;fetch("/api/real",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({cmd:"proof",proof:!P.on,pin:p.value})}).then(function(r){return r.json()}).then(function(j){if(m)m.textContent=j.error||j.msg||"";if(j.ok){P.on=!P.on;p.value="";draw()}}).catch(function(){if(m)m.textContent="Couldn't reach the worker"})}
function get(){if(document.hidden)return;fetch("/api/honest").then(function(r){return r.json()}).then(function(j){if(j&&j.proof){P=j.proof;draw()}}).catch(function(){})}
addEventListener("load",function(){setTimeout(get,1800)});setInterval(get,60000);setInterval(draw,4000)})();
`;
rep('const PRO53 = "', "const PROOF_PAGE = " + JSON.stringify(PG) + ";\nconst PRO53 = \""); rep('";   // 5.3.0 page layer', '" + PROOF_PAGE;   // 5.3.0 page layer');
fs.writeFileSync(OUT, s);
