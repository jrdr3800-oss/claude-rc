// Builds Oshi 6.8.0 from Oshi 6.7.2: node build-6.8.mjs "<in>" "<out>"
// 1. her real odds everywhere (70% means 70%)  2. the fake fills are out of her record  3. SOL never uses real money  4. the chop test runs on paper in the background
// Which calls she makes, when she buys and when she sells on paper does not change. /?look=old, the crew app and Arena 2 still get the page they were built on.
import fs from "fs"; import { execFileSync } from "child_process"; const [, , IN, OUT] = process.argv; let s = fs.readFileSync(IN, "utf8");
const rep = (a, b, n = 1) => { const k = s.split(a).length - 1; if (k !== n) throw new Error(k + "x: " + a.slice(0, 110)); s = s.split(a).join(b); };
rep('const BUILD = "6.7.2";', 'const BUILD = "6.8.0";');

// ---------- the same few lines for the server and the page ----------
const HELP = `// 6.8 REAL ODDS. Her own number runs hot: she said 71% and won 58%. Kalshi's price already knows most of what she knows, so the real odds are Kalshi's price moved about a third of the way
// to her number. Checked on 299 calls at live prices: shown 50/55/61/67/73, won 52/59/59/66/71 (tests/oshi/study/roadmap). Her rules still use her own number, now called her score.
const LG68 = (x) => { x = Math.min(0.99, Math.max(0.01, x)); return Math.log(x / (1 - x)); };
const MIX68 = (p, m, b) => (p == null || !isFinite(p) ? null : 1 / (1 + Math.exp(-((m == null ? 0 : LG68(m)) * (1 - b) + LG68(+p) * b))));
const RO68 = (p, c) => MIX68(p, c == null ? null : c / 100 - 0.005, 0.35);   // at a price you can buy at
const HO68 = (p, bid) => MIX68(p, bid == null ? null : bid / 100 + 0.005, 0.12);   // while a trade is open: Kalshi's buyers were closer to the truth (79% real, she said 65%)
const NEED68 = (c) => c / 100 + 0.07 * c / 100 * (1 - c / 100);   // what it has to win to break even
const P68 = (x) => (x == null ? "--" : Math.round(x * 100));
// a call nobody could have bought: the price was already gone when it was checked, or never came back to within 8 cents of what she logged
const FK68 = (t) => !!t && !t.rp && (t.fk === 1 || (!!t.hf && t.hf.f === 0) || (t.xlo != null && t.bk != null && t.xlo > t.bk + 8));
const FKS68 = (T) => { const a = (T || []).filter((t) => t && !t.test && t.pnl != null && FK68(t)); return { n: a.length, won: a.filter((t) => t.pnl > 0).length, pnl: Math.round(a.reduce((x, t) => x + t.pnl, 0) * 100) / 100 }; };
const PO68 = new Set(["SOL"]);   // paper only, never real money. Take a coin out of the list to trade it again
`;
const pageHelp = HELP.split("\n").filter((l) => !/^\/\//.test(l)).map((l) => l.replace(/;   \/\/.*$/, ";")).join("\n");
rep("// 6.2 PROOF: real money for her own calls waits", HELP + "// 6.2 PROOF: real money for her own calls waits");

// ---------- 1. server texts ----------
rep('{ name: "Confidence", value: `${Math.round(p * 100)}%`, inline: true },', '{ name: "Real odds", value: `${P68(RO68(p, ask))}%`, inline: true },');
rep('{ name: "Edge after fees", value: `+${Math.round(edge * 100)}¢`, inline: true },', '{ name: "Real edge after fees", value: `${Math.round((RO68(p, ask) - be) * 100) >= 0 ? "+" : ""}${Math.round((RO68(p, ask) - be) * 100)}¢`, inline: true },');
rep('return "Only " + Math.floor(ps * 1000) / 10 + "% sure. Classic needs 60%, Ultimate 62%";', 'return "Her score is " + Math.floor(ps * 1000) / 10 + ". Classic needs 60, Ultimate 62";');
rep('return "Edge " + (edge >= 0 ? "+" : "") + Math.round(edge * 100) + "¢ after fees.', 'return "Score edge " + (edge >= 0 ? "+" : "") + Math.round(edge * 100) + "¢ after fees.');
rep('`Oshi is ${Math.round(ps * 100)}% sure ${coin} finishes ${side}, but ${side} costs', '`Oshi likes ${coin} ${side} (real odds ${P68(RO68(ps, now))}%), but ${side} costs');
rep('{ name: "Her confidence", value: `${Math.round(ps * 100)}%`, inline: true },', '{ name: "Real odds", value: `${P68(RO68(ps, now))}%`, inline: true },');
rep('" (she was " + Math.round((rp.p || 0) * 100) + "% sure, under your " + RCUR.below + "%: profit taken)"', '" (her score was " + Math.round((rp.p || 0) * 100) + ", under your " + RCUR.below + ": profit taken)"');
rep('"🎯 Strict mode: waits for 65%+ sure and under 10 min left (now " + Math.round(ps * 100) + "%, "', '"🎯 Strict mode: waits for a score of 65+ and under 10 min left (now " + Math.round(ps * 100) + ", "');
rep('(o.p ? Math.round(o.p * 100) + "% sure · " : "")', '(o.p ? "Real odds " + P68(RO68(o.p, o.ask)) + "%, needs " + P68(NEED68(o.ask)) + "% · " : "")');
rep('rNote(R, now, "You turned auto-sell on (under " + R.below + "%)")', 'rNote(R, now, "You turned auto-sell on (score under " + R.below + ")")');
rep('"Auto-sell is ON: real trades under " + R.below + "% sure are sold at her cash-out signal; " + R.below + "%+ calls ride to the end."', '"Auto-sell is ON: real trades with her score under " + R.below + " are sold at her cash-out signal; " + R.below + "+ ride to the end."');

// ---------- 2. her record without the fake fills (the saved file keeps every trade) ----------
rep('function computeBadHrs(d) { const blk = {}; for (const t of (d && d.trades) || []) { if (!t || t.pnl == null || t.test) continue;', 'function computeBadHrs(d) { const blk = {}; for (const t of (d && d.trades) || []) { if (!t || t.pnl == null || t.test || FK68(t)) continue;');
rep('const T = (d.trades || []).filter((t) => t && t.pnl != null && !t.test).sort((a, b) => (a.ts || 0) - (b.ts || 0));\n  const old = d.stk || {},', `const T = (d.trades || []).filter((t) => t && t.pnl != null && !t.test && !FK68(t)).sort((a, b) => (a.ts || 0) - (b.ts || 0));
  let old = d.stk || {}; if (old.v !== 68) { const t0 = T.length ? T[0].ts : Infinity; old = { ...old, top: (old.top || []).filter((r) => r.a < t0) }; }   // 6.8: streaks are counted again without the fake fills. Ones from before her saved trades can't be checked, so they stay
  const`);
rep('return { now, top, best: top[0] || null, lbest, ten,', 'return { v: 68, now, top, best: top[0] || null, lbest, ten,');
rep('function v1Stats(d, nowS, hist) {\n  const T = (d.trades || []).filter((t) => t && t.pnl != null && !t.test),', 'function v1Stats(d, nowS, hist) {\n  const T = (d.trades || []).filter((t) => t && t.pnl != null && !t.test && !FK68(t)),');
rep('today: v1Grp((d.trades || []).filter((t) => t && t.pnl != null && !t.test &&', 'today: v1Grp((d.trades || []).filter((t) => t && t.pnl != null && !t.test && !FK68(t) &&');
rep('src = (d.trades || []).filter((t) => t && !t.test); }', 'src = (d.trades || []).filter((t) => t && !t.test && !FK68(t)); }');
rep('fc: t.fc, edge: t.edge });', 'fc: t.fc, edge: t.edge, bk: t.bk, cr: t.cr, fk: FK68(t) ? 1 : undefined });');
rep('return json({ ...honestCalc({ trades: H }), proof:', 'return json({ ...honestCalc({ trades: H }), fakes: FKS68(d.trades), chop: chopCalc(H), proof:');

// ---------- 3. SOL is paper only ----------
rep('const REAL_SKIP_COINS = new Set(["SOL"]);', 'const REAL_SKIP_COINS = PO68;   // 6.8: no way around it any more, also not in Copy-paper mode or with a tap. Old notes:');
rep('if (!MIRROR(R) && REAL_SKIP_COINS.has(o.coin)) return', 'if (REAL_SKIP_COINS.has(o.coin)) return');
rep('if (!PAIR[coin] || (side !== "UP" && side !== "DOWN")) return json({ error: "bad trade" }, 400);\n    let m = null;', 'if (!PAIR[coin] || (side !== "UP" && side !== "DOWN")) return json({ error: "bad trade" }, 400);\n    if (REAL_SKIP_COINS.has(coin)) return json({ error: coin + " is paper only. It lost the most of her coins, so it can\'t use real money. Nothing was bought." });   // 6.8\n    let m = null;');
rep('if (!testMode && !o.real && (o.plus || o.p >= 0.72 || o.edge >= REAL_EDGE_PICK)) { o.qk = 1;', 'if (!testMode && !o.real && !REAL_SKIP_COINS.has(o.coin) && (o.plus || o.p >= 0.72 || o.edge >= REAL_EDGE_PICK)) { o.qk = 1;');
rep('return json({ ok: true, msg: "Real money is ON: $" + R.per + " a trade, "', 'return json({ ok: true, msg: "Real money is ON (" + [...PO68].join(", ") + " stays on paper): $" + R.per + " a trade, "');

// ---------- 4. the chop test: one fixed rule, written down before the first call it scores ----------
rep('// 6.3: which way the last 8 finished minutes went', `// 6.8 CHOP TEST, records only, never used to trade: how many times the price crossed the line in this round before she bought, from finished one-minute candles she already has.
// The line = the average of the minute before the round (that's how Kalshi sets it). It only reads what's in memory, so it can't slow a call down. null = can't tell
const CHOP68 = { x: 3, n: 200 };   // the rule being tested: 3 or more crossings = choppy. Decided January 1, 2027 on older calls; only calls made after that count
async function cCross(coin, closeAt) {
  const z = CMIN[coin], raw = z ? await Promise.race([z.p, null]) : null, a = closeAt - 900, now = Date.now() / 1000; if (!Array.isArray(raw)) return null;
  const M = new Map(raw.map((x) => [x[0], x])), b = M.get(a - 60); if (!b) return null;
  const line = (b[1] + b[2] + b[3] + b[4]) / 4; let n = 0, last = 0, k = 0;
  for (let t = a - 60; t + 60 <= now; t += 60) { const x = M.get(t); if (!x) { if (now - t < 130) break; return null; } const g = Math.sign(x[4] - line); if (g) { if (last && g !== last) n++; last = g; } k++; }
  return k >= 5 ? n : null;
}
function chopCalc(T) {
  const L = (T || []).filter((t) => t && t.rp && t.cr != null && t.pnl != null && !t.test), g = (a) => ({ n: a.length, won: a.filter((t) => t.pnl > 0).length, per: a.length ? Math.round(a.reduce((x, t) => x + t.pnl / Math.max(0.01, t.n * t.ask / 100), 0) / a.length * 1000) / 10 : null });
  return { n: L.length, need: CHOP68.n, x: CHOP68.x, calm: g(L.filter((t) => t.cr < CHOP68.x)), chop: g(L.filter((t) => t.cr >= CHOP68.x)) };
}
// 6.3: which way the last 8 finished minutes went`);
rep('    if (FEED_BOOK) { const no2 = await rpLook(o, big);', '    try { const cr = await cCross(c, closeAt); if (cr != null) o.cr = cr; } catch (e) {}   // 6.8 chop test, records only\n    if (FEED_BOOK) { const no2 = await rpLook(o, big);');

// ---------- the page ----------
// her call, in the new look
{ const k = "const LOOK64 = ", i = s.indexOf(k), j = s.indexOf("\n", i), l = s.slice(i, j), e = l.lastIndexOf('";'); let t = JSON.parse(l.slice(k.length, e + 1));
  const lr = (a, b) => { const n = t.split(a).length - 1; if (n !== 1) throw new Error("look " + n + "x: " + a.slice(0, 100)); t = t.replace(a, () => b); };
  lr('" call. "+Math.round((o.p||0)*100)+"% sure, max "+ct(mx)+"."', '" call. Real odds "+P68(RO68(o.p,o.ask))+"%, needs "+P68(NEED68(o.ask))+"%, max "+ct(mx)+"."');
  lr('   late?(o.closeAt-t<60?', '   PO68.has(o.coin)?btn("Paper only","no real "+o.coin,"no"):late?(o.closeAt-t<60?');
  lr('if(m=w.match(/^Only ([\\d.]+)% sure/))return s+" costs "+ct(ask)+" and she\'s only "+Math.floor(+m[1])+"% sure. She needs 60%.";', 'if(m=w.match(/^(?:Only|Her score is) ([\\d.]+)/))return s+" costs "+ct(ask)+" and her score is only "+Math.floor(+m[1])+". She needs 60.";');
  lr('if(/^Edge/.test(w))return s+" costs "+ct(ask)+" and she\'s "+p+"% sure. Not cheap enough yet.";', 'if(/^(Score e|E)dge/.test(w))return s+" costs "+ct(ask)+" and her score is "+(p==null?"--":p)+". Not cheap enough yet.";');
  lr('+m[3]+"¢"+(p?", "+p+"% sure":"")+".";', '+m[3]+"¢"+(p?", real odds "+P68(RO68(ps,+m[3]))+"%":"")+".";');
  lr('/hold its side|Edge|already gone', '/hold its side|[Ee]dge|already gone');
  lr('s:o.side+" at "+o.ask+"¢, "+Math.round((o.p||0)*100)+"% sure. The most', 's:o.side+" at "+o.ask+"¢, real odds "+P68(RO68(o.p,o.ask))+"%. The most');
  s = s.slice(0, i) + k + JSON.stringify(t) + l.slice(e + 1) + s.slice(j); }
// everything else: small text swaps on the new page only
const W = [];
W.push(['let DB={trades:[],open:[],done:{}};try{DB=', pageHelp + 'let DB={trades:[],open:[],done:{}};try{DB=']);
W.push(['DB.trades=Array.isArray(DB.trades)?DB.trades:[];DB.open=', 'DB.trades=(Array.isArray(DB.trades)?DB.trades:[]).filter(t=>!FK68(t));DB.open=']);
W.push(['DB={trades:T.filter(x=>!x.test),tests:', 'DB={fakes:FKS68(T),trades:T.filter(x=>!x.test&&!FK68(x)),tests:']);
W.push([' Many older wins were at prices nobody could really get. The real-price count is in 🧪 Honest check.`:', '`:']);
W.push(['a trade. Oshi stays on paper.`;', 'a trade. Oshi stays on paper.`;{const k=DB.fakes;if(k&&k.n)$("#snote").innerHTML+=` ${k.n} older calls are left out: their price was already gone, so nobody could have bought them (${k.won} looked like wins, ${money(k.pnl)}).`}']);
W.push(['<th>Model</th>', '<th>Odds</th>']);
W.push(['<td>${Math.round(x.p*100)}%</td>', '<td>${P68(RO68(x.p,x.ask))}%</td>']);
W.push(['${e.side} ${(Math.floor(e.ps*1000)/10)}%</b> vs', '${e.side} ${P68(RO68(e.ps,e.ask))}%</b> vs']);
W.push(['<span class="chip">Model <b class="${e.side===\'UP\'?\'up\':\'dn\'}">${e.side} ${Math.round(e.ps*100)}%</b></span>', '<span class="chip">Real odds <b class="${e.side===\'UP\'?\'up\':\'dn\'}">${e.side} ${P68(RO68(e.ps,e.ask))}%</b></span>']);
W.push(['<span class="chip">Edge <b class="${e.edge>=CFG.minEdge', '<span class="chip">Score edge <b class="${e.edge>=CFG.minEdge']);
W.push(['m=e.pu==null?50:Math.round(e.pu*100);', 'm=e.pu==null?50:P68(RO68(e.pu,q.yes));']);
W.push(['<span>From distance to target, recent swings and time left.</span>', "<span>Kalshi's price, moved a third of the way to her own math.</span>"]);
W.push(['"🎯 Strict mode: waits for 65%+ sure and under 10 min left (now "+Math.round(ps*100)+"%)"', '"🎯 Strict mode: waits for a score of 65+ and under 10 min left (now "+Math.round(ps*100)+")"']);
W.push(['"Only "+(Math.floor(ps*1000)/10)+"% sure. Classic needs 60%, Ultimate 62%"', '"Her score is "+(Math.floor(ps*1000)/10)+". Classic needs 60, Ultimate 62"']);
W.push(['"Edge "+(edge>=0?"+":"")+Math.round(edge*100)+"¢ after fees. Classic', '"Score edge "+(edge>=0?"+":"")+Math.round(edge*100)+"¢ after fees. Classic']);
W.push(['"ON · real trades under "+v.below+"% sure are sold at her 💰 signal, "+v.below+"%+ ride to the end"', '"ON · real trades with her score under "+v.below+" are sold at her 💰 signal, "+v.below+"+ ride to the end"']);
// open trades
W.push(['pnl=sellPnl(o,bid),w=Math.round(pw*100),m=(pnl', 'pnl=sellPnl(o,bid),w=P68(HO68(pw,bid)),m=(pnl']);
W.push(['s:"Kalshi pays more than it\'s worth ("+w+"%). Take the profit."', 's:"Her cash-out rule says take the profit. Real odds it still wins: "+w+"%."']);
W.push(['s:"It\'s only worth about "+w+"¢ now."', 's:"Her rule says get out. Real odds it wins: "+w+"%."']);
W.push(['"✋ HOLD · "+w+"% sure · worth ~"+w+"¢"', '"✋ HOLD · real odds "+w+"%"']);
W.push(['else{const w=Math.round(pw*100),sell=', 'else{const w=P68(HO68(pw,bid)),sell=']);
W.push(["'¢ but it\\'s only worth about '+w+'¢ by her odds. Taking the profit is the smart move.</div>'", "'¢ and her cash-out rule says take the profit. Real odds it still wins: '+w+'%.</div>'"]);
W.push(["'¢ but it\\'s only worth about '+w+'¢ now. Selling loses less than it\\'s likely to cost by holding.</div>'", "'¢ and her rule says get out. Real odds it wins: '+w+'%.</div>'"]);
W.push(["' if sold now) but it\\'s worth about '+w+'¢. If it wins: '", "' if sold now). If it wins: '"]);
W.push(["</b>Kalshi only pays '+bid", "</b>Kalshi pays '+bid"]);
W.push(["✋ HOLD · likely winner ('+w+'% chance)", "✋ HOLD · real odds '+w+'%"]);
W.push(["<small>Her odds now</small><b class=\"'+(pw==null?\"\":pw>=.5?\"up\":\"dn\")+'\">'+(pw==null?\"--\":Math.round(pw*100)+\"%\")", "<small>Real odds now</small><b class=\"'+(pw==null?\"\":pw>=.5?\"up\":\"dn\")+'\">'+(pw==null?\"--\":P68(HO68(pw,bid))+\"%\")"]);
// her read on each coin
W.push(["big+(ps!=null?'<small>'+Math.round(ps*100)+'% sure</small>':\"\")", "big+(ps!=null?'<small>real odds '+P68(RO68(ps,ask))+'%</small>':\"\")"]);
W.push(["<span>Her odds</span><b>'+(ps!=null?Math.round(ps*100)+\"%\":\"--\")+'</b></div><div class=\"br\"><i style=\"width:'+(ps!=null?ps*100:0)+'%;", "<span>Real odds</span><b>'+(ps!=null?P68(RO68(ps,ask))+\"%\":\"--\")+'</b></div><div class=\"br\"><i style=\"width:'+(ps!=null?RO68(ps,ask)*100:0)+'%;"]);
W.push(["edge=ps!=null&&ask!=null?ps-ask/100-.07*(ask/100)*(1-ask/100):null;\n const cls=!side||ps==null", "edge=ps!=null&&ask!=null?RO68(ps,ask)-NEED68(ask):null;\n const cls=!side||ps==null"]);
W.push(["<span>Edge after fees</span><b class=\"'+(edge==null?\"\":edge>=.08?\"up\"", "<span>Real edge after fees</span><b class=\"'+(edge==null?\"\":edge>=.01?\"up\""]);
// rules list and settings: her score, and no old win rates that counted fake fills
W.push(['💙 Ultimate 40–69¢, 62%+ · ⚪ Classic adds 40–69¢, 60%+ & +8¢', '💙 Ultimate 40–69¢, score 62+ · ⚪ Classic adds 40–69¢, score 60+ & +8¢']);
W.push(['62%+ · +10¢ edge · 40–69¢ · 50¢+ also', 'score 62+ · +10¢ score edge · 40–69¢ · 50¢+ also']);
W.push(['20¢+ edge, 80%+ sure', '20¢+ score edge, score 80+']);
W.push(['60%+ sure · +8¢ edge · 40–69¢', 'score 60+ · +8¢ score edge · 40–69¢']);
W.push(['🎯 Sniper = her 70%+ sure calls · 🔒 Lock = only her 85%+ sure calls', '🎯 Sniper = her score 70+ calls · 🔒 Lock = only her score 85+ calls']);
W.push(['Real money takes only her <b>70%+ sure calls in a calm market</b> — 92% win rate in testing. Tap to make sure it\'s locked in.', "Her <b>score 70+ calls in a calm market</b>."]);
W.push(['"⚙️ Real $: CALM markets only (A · ~92%, fewer)":"⚙️ Real $: ALL 70%+ calls (B · ~77%, more trades)"', '"⚙️ Real $: CALM markets only (A · fewer)":"⚙️ Real $: ALL score 70+ calls (B · more trades)"']);
W.push(['"Mode A · real money only on calm 70%+ (~92%, fewer trades)":"Mode B · real money on all 70%+ calls (~77%, more trades)"', '"Mode A · only calm score 70+ calls (fewer trades)":"Mode B · all score 70+ calls (more trades)"']);
W.push(['her best setups (70%+ · calm · ~92% in testing)', 'her best setups (score 70+ · calm)']);
W.push(['Real money only on her 70%+ calm calls (92% win in testing).', 'Her score 70+ calls in a calm market.']);
W.push(['"🔒 Lock mode: only 85%+ calls":sniperOn?"🎯 Sniper mode: 70%+ calls"', '"🔒 Lock mode: only score 85+":sniperOn?"🎯 Sniper mode: score 70+"']);
W.push(['"🔒 Lock: only her 85%+ calls go out":sniperOn?"🎯 Sniper: her 70%+ calls go out"', '"🔒 Lock: only her score 85+ calls go out":sniperOn?"🎯 Sniper: her score 70+ calls go out"']);
W.push(['<option value="mirror">🪞 Copy paper exactly (recommended)</option>', '<option value="mirror">🪞 Copy paper (not SOL)</option>']);
W.push(['"Strict: Oshi only calls when she’s 65%+ sure, under 10 min left, 40–74¢. In her record that won 73% held to the end, about 16 calls a day."', '"Strict: Oshi only calls at a score of 65+, under 10 min left. Fewer calls."']);
W.push(['all 60%+ sure, 40–69¢. Won 66% held to the end, about 27 calls a day, a bit more total profit."', 'all at a score of 60+, 40–69¢."']);
W.push(['<span>💰 Auto-sell less-sure calls</span>', '<span>💰 Auto-sell lower-score calls</span>']);
W.push(['<span>Auto-sell calls under (% sure)</span>', '<span>Auto-sell calls with a score under</span>']);
W.push(['on her record, selling at every 💰 signal beat holding, so the line is set to 95% (sell at every signal).', '95 = sell at every signal. Without the fake fills, holding to the end made a little more so far, not proven either way.']);
W.push(['and sells the moment paper cashes out. Same coins, same hours,', 'and sells the moment paper cashes out. Same coins except SOL, same hours,']);
W.push(['worth 12¢+ more than it costs after fees. Her strongest group: 83% won, best profit per trade, steady across both halves of her record."', 'with a score edge of 12¢+."']);
W.push(['Good, but her record shows Best edge made more per trade."', 'Without the fake fills they are her best group so far, but not proven yet."']);
// coach, tail sheet, guide, calls
W.push(['if(ps>=.7){s+=2;pros.push("Oshi is "+pc(ps)+" sure "+side+" wins.")}else if(ps>=.6){s+=1;pros.push("Oshi leans "+side+" ("+pc(ps)+").")}', 'if(ps>=.7){s+=2;pros.push("Oshi likes "+side+". Real odds "+pc(RO68(ps,ask))+".")}else if(ps>=.6){s+=1;pros.push("Oshi leans "+side+". Real odds "+pc(RO68(ps,ask))+".")}']);
W.push(['cons.push("Only "+pc(ps)+" sure — that’s close to a coin flip.")', 'cons.push("Her score is only "+Math.round(ps*100)+", close to a coin flip.")']);
W.push(['LOSES (only "+pc(ps)+"). You’d', 'LOSES (real odds "+pc(RO68(ps,ask))+"). You’d']);
W.push(['pros.push("Cheap price: +"+e+"¢ edge after fees.")', 'pros.push("Cheap price for her score (+"+e+"¢).")']);
W.push(['pros.push("Small edge: +"+e+"¢ after fees.")', 'pros.push("A bit cheap for her score (+"+e+"¢).")']);
W.push(['"¢ for a "+pc(ps)+" chance = "+e+"¢ after fees."', '"¢ for real odds of "+pc(RO68(ps,ask))+"."']);
W.push(['<span>She’s sure</span><b>\'+Math.round(call.p*100)+\'%</b>', '<span>Real odds</span><b>\'+P68(RO68(call.p,call.ask))+\'%, needs \'+P68(NEED68(call.ask))+\'%</b>']);
W.push(['"¢ ("+Math.round((call.p||0)*100)+"% sure)"', '"¢ (real odds "+P68(RO68(call.p,call.ask))+"%)"']);
W.push(['"Oshi says "+pc(cr.ps)+" "+side+". Kalshi charges "+ask+"¢ → edge "+(cr.edge>=0?"+":"")+Math.round(cr.edge*100)+"¢. "', '"Real odds "+pc(RO68(cr.ps,ask))+" "+side+". Kalshi charges "+ask+"¢ → score edge "+(cr.edge>=0?"+":"")+Math.round(cr.edge*100)+"¢. "']);
W.push(['<span>Oshi 70%+ sure, +8¢ edge or better,', '<span>Oshi\'s score 70+, +8¢ score edge or better,']);
W.push(['"Oshi leans "+oside+" "+Math.round(ops*100)+"%"', '"Oshi leans "+oside+" (real odds "+P68(RO68(ops,ask))+"%)"']);
W.push(['"\'>"+oside+(ops!=null?" "+Math.round(ops*100)+"%":"")+"</b>"', '"\'>"+oside+(ops!=null?" "+P68(RO68(ops,call?call.ask:ask))+"%":"")+"</b>"']);
W.push(['up=has?Math.round(r.pu*100):null', 'up=has?P68(RO68(r.pu,q.yes)):null']);
W.push(["<span>OSHI\\'S ODDS</span>", '<span>REAL ODDS</span>']);
W.push(['"Oshi\'s odds · no call yet"', '"Real odds · no call yet"']);
W.push(['ps=r.pu==null?null:Math.max(r.pu,1-r.pu),K=', 'ps=r.pu==null?null:RO68(Math.max(r.pu,1-r.pu),r.pu>=.5?q.yes:q.no),K=']);
W.push(['if(ps!=null)hist(c+"p",ps*100);', 'if(ps!=null)hist(c+"p",RO68(ps,ask)*100);']);
W.push(['"I lean <b>"+A.side+" "+Math.round(A.ps*100)+"%</b>"', '"I lean <b>"+A.side+", real odds "+P68(RO68(A.ps,A.ask))+"%</b>"']);
W.push(['<div class="v2-k">CONFIDENCE</div><div class="v">\'+(A.ps!=null?Math.round(A.ps*100)+"%":"--")', '<div class="v2-k">REAL ODDS</div><div class="v">\'+(A.ps!=null?P68(RO68(A.ps,A.ask))+"%":"--")']);
W.push(['const side=ca?ca.side:B.side,ps=ca?ca.p:B.ps;', 'const side=ca?ca.side:B.side,ps=ca?RO68(ca.p,ca.ask):B.ps!=null?RO68(B.ps,B.ask):null;']);
W.push(['ps!=null?Math.round(ps*100)+"%":"--","SURE",92)', 'ps!=null?P68(ps)+"%":"--","ODDS",92)']);
W.push(['(o.p!=null?" · "+Math.round(o.p*100)+"% sure":"")', '(o.p!=null?" · real odds "+P68(RO68(o.p,o.ask))+"%":"")']);
W.push(['(t.p!=null?" · "+Math.round(t.p*100)+"% sure":"")', '(t.p!=null?" · real odds "+P68(RO68(t.p,t.ask))+"%":"")']);
// report card: does the number we show come true?
W.push(['<h2>🎯 Is she honest? (confidence check)</h2>', '<h2>🎯 Do the real odds come true?</h2>']);
W.push(['const B=[[.6,.65],[.65,.7],[.7,.8],[.8,.9],[.9,1.01]];', 'const B=[[.4,.5],[.5,.55],[.55,.6],[.6,.65],[.65,.7],[.7,1.01]],RT=t=>RO68(t.p,t.ask);']);
W.push(['a=T.filter(t=>t.p>=lo&&t.p<hi),S=st(a);if(!S.n)return"";const exp=a.reduce((x,t)=>x+t.p,0)/S.n,gap=S.wr-exp;', 'a=T.filter(t=>t.p!=null&&RT(t)>=lo&&RT(t)<hi),S=st(a);if(!S.n)return"";const wr=a.filter(t=>t.graded==="sold"?t.heldWon:t.won).length/S.n,exp=a.reduce((x,t)=>x+RT(t),0)/S.n,gap=wr-exp,ok=Math.max(.03,1/Math.sqrt(S.n));']);
W.push(["<span>Says '+Math.round(lo*100)+\"–\"+Math.min(99,Math.round(hi*100))+'% sure</span><span><b class=\"'+(gap>=-.05?\"up\":\"dn\")+'\">wins '+pc(S.wr)+\"</b> <span class=\\\"mute\\\">of \"+S.n+\" · \"+(gap>=.05?\"better than she thinks\":gap>=-.05?\"honest ✅\":\"overconfident ⚠️\")+\"</span>", "<span>Shows '+pc(exp)+'</span><span><b class=\"'+(gap>=-ok?\"up\":\"dn\")+'\">right '+pc(wr)+\"</b> <span class=\\\"mute\\\">of \"+S.n+\" · \"+(S.n<20?\"too few to judge\":gap>ok?\"better than shown\":gap>=-ok?\"matches ✅\":\"too high ⚠️\")+\"</span>"]);
W.push(['Built from her last 500 paper calls (test trades not counted).', 'Built from her last 500 paper calls, without test trades and without calls nobody could have bought.']);
// SOL: no real buttons
W.push(['async function tail(c,side,quick){if(tailBusy)return;', 'async function tail(c,side,quick){if(tailBusy)return;if(PO68.has(c)){toast(c+" is paper only. No real money on it.");return}']);
W.push(['function tailCall(){const now=Date.now()/1000;const L=(DB.open||[]).filter(o=>o&&!o.test&&', 'function tailCall(){const now=Date.now()/1000;const L=(DB.open||[]).filter(o=>o&&!o.test&&!PO68.has(o.coin)&&']);
W.push(['const lab=(b,s,a)=>{const ok=a!=null&&a>=2&&a<=98;b.textContent="BUY "+s+', 'const lab=(b,s,a)=>{if(PO68.has(coin)){b.textContent="PAPER ONLY";b.disabled=true;b.style.opacity=".4";return}const ok=a!=null&&a>=2&&a<=98;b.textContent="BUY "+s+']);
W.push(['const over=!same||left<60;let warn="";if(over)', 'const po=PO68.has(a.c),over=!same||left<60||po;let warn="";if(po)warn="📝 "+a.c+" is paper only. No real money on it.";else if(over)']);
W.push(['(QK.busy?"Sending to Kalshi…":"💵 TAIL NOW', '(po?"📝 PAPER ONLY":QK.busy?"Sending to Kalshi…":"💵 TAIL NOW']);
W.push(['(QK.msg||"Real money · uses your $ per trade and loss limits")', '(QK.msg||(po?"":"Real money · uses your $ per trade and loss limits"))']);
W.push(['${t.length>=20&&p>0?"ready":"proving "+Math.min(t.length,20)+"/20"}', '${PO68.has(c)?"paper only":t.length>=20&&p>0?"ready":"proving "+Math.min(t.length,20)+"/20"}']);
// the proof card: nothing below counts fake fills any more, and the chop test keeps score there
W.push(["P=j.proof;draw()}", "P=j.proof;P.chop=j.chop;draw()}"]);
W.push(["' Everything below also counts older calls whose price was already gone.</p><div style=\"", "' Calls whose price was already gone are left out below.</p><div style=\"margin-top:8px;"]);
W.push(["%;background:var(--up)\"></i></div>';if(c.innerHTML", "%;background:var(--up)\"></i></div>'+CH68(P.chop);if(c.innerHTML"]);
W.push(['function draw(){if(!P)return;var h=$("honest")', `function CH68(x){if(!x)return"";var r=function(n,a){return'<tr><td style="text-align:left">'+n+"</td><td>"+a.n+"</td><td>"+(a.n?Math.round(a.won/a.n*100)+"%":"--")+'</td><td class="'+(a.per==null?"":a.per<0?"dn":"up")+'">'+(a.per==null?"--":(a.per<0?"-":"+")+Math.abs(a.per).toFixed(1)+"¢")+"</td></tr>"};return'<div class="hc-h" style="margin-top:14px">Chop test (paper only)</div><p class="hc-note"><b>'+x.n+" of "+x.need+"</b> calls scored. Choppy = the price crossed the line "+x.x+' or more times before she bought. She still takes both kinds. This only keeps score.</p><table class="hc-t"><thead><tr><th>Round</th><th>Calls</th><th>Won</th><th>Per $1</th></tr></thead><tbody>'+r("Calm",x.calm)+r("Choppy",x.chop)+"</tbody></table>"}\nfunction draw(){if(!P)return;var h=$("honest")`]);

// check every swap against the real page, in order, before writing anything
{ const t = new URL("./_b68" + process.pid + ".mjs", import.meta.url); fs.writeFileSync(t, s + "\nexport const __p = () => { let p = lkAll(PAGE, lk64); for (const [a, b] of SWAP64) p = p.replace(a, () => b); return p; };");
  try { execFileSync(process.execPath, ["--check", t.pathname], { stdio: "pipe" }); let p = (await import(t.href)).__p(); const bad = [];
    for (const [a, b] of W) { const n = p.split(a).length - 1; if (n !== 1) bad.push(n + "x: " + a.slice(0, 120)); else p = p.replace(a, () => b); } if (bad.length) throw new Error(bad.length + " swaps don't fit:\n" + bad.join("\n")); } finally { fs.unlinkSync(t); } }
const i = s.indexOf("const SWAP64 = ["), j = s.indexOf("\n", i), q = s.slice(i, j), e = q.lastIndexOf("]"); s = s.slice(0, i) + q.slice(0, e) + "," + W.map((x) => JSON.stringify(x)).join(",") + q.slice(e) + s.slice(j);
{ const t = new URL("./_chk" + process.pid + ".mjs", import.meta.url); fs.writeFileSync(t, s); try { execFileSync(process.execPath, ["--check", t.pathname], { stdio: "pipe" }); } catch (x) { throw new Error("syntax: " + String(x.stderr).slice(0, 400)); } finally { fs.unlinkSync(t); } }
fs.writeFileSync(OUT, s); console.log("wrote", OUT, s.length, "page swaps", W.length);
