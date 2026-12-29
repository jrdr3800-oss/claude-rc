// Builds Oshi 6.4.0 from Oshi 6.3.1: node build-6.4.mjs "<in>" "<out>"
// Her picks, prices, limits and guards are exactly 6.3.1's. What changes:
// 1) a call or a cash-out is saved the second it happens (it used to wait for the end of the minute, so the page showed it up to 48 s late)
// 2) a tapped tail is tied to her call: sold when she cashes out, and refused once she's already out
// 3) the new page: trade box on the chart, a live candle that glides, bigger numbers (look64.css / look64.js). /?look=old is the 6.3.1 page
import fs from "fs"; const [, , IN, OUT] = process.argv; let s = fs.readFileSync(IN, "utf8");
const rep = (a, b, n = 1) => { const k = s.split(a).length - 1; if (k !== n) throw new Error(k + "x: " + a.slice(0, 90)); s = s.split(a).join(b); };
rep('const BUILD = "6.3.1";', 'const BUILD = "6.4.0";');
// ---- 1) save right away. One save at a time, and never two within a second (Cloudflare allows one write a second per key)
rep('// ---- one look at every coin ----', `// 6.4: a call or a cash-out is saved the moment it happens. Saves go one after another, at least 1.1 s apart, and never hold up a look or an order
let SAVEP = Promise.resolve(), SAVEAT = 0;
function cSaveNow(env, d) { SAVEP = SAVEP.catch(() => {}).then(async () => { const w = SAVEAT + 1100 - Date.now(); if (w > 0) await sleep(w); SAVEAT = Date.now(); await cSave(env, d); }); const p = SAVEP; later(p); p.catch(() => {}); return p; }
// ---- one look at every coin ----`);
rep('d.open.push(o); d.done[c] = tk; changed = true; crewTell(env, "call", o);', 'd.open.push(o); d.done[c] = tk; changed = true; o.px = px; crewTell(env, "call", o); if (!testMode) o.sv = 1;');
rep('      o.called = r ? 1 : 0; if (r) d.sent = (d.sent || 0) + 1;\n    }\n', '      o.called = r ? 1 : 0; if (r) d.sent = (d.sent || 0) + 1;\n    }\n    if (o.sv) { delete o.sv; cSaveNow(env, d); }\n');
rep('oo.sold = 1; changed = true; crewTell(env, "cash", oo); // she takes the profit', `oo.sold = 1; changed = true; oo.sell.px = z[z.length - 1] + B[c]; crewTell(env, "cash", oo); // she takes the profit
            if (!oo.test) { later(Promise.resolve(env.OSHI.put("out:" + tk, JSON.stringify({ s: oo.side, b: bd, t: Math.round(now) }), { expirationTtl: 1800 })).catch(() => {})); cSaveNow(env, d); }   // 6.4: alert taps after this are refused`);
rep('if (changed || d.beat - (d.wrote || 0) >= 300) await cSave(env, d); else', 'if (changed || d.beat - (d.wrote || 0) >= 300) await cSaveNow(env, d); else');
// ---- 2) tapped tails follow her out
rep('!p.fol && (MIRROR(R) || (p.p == null', '!p.fol && (MIRROR(R) || p.tl || (p.p == null');
rep('function rCashPick(R, tk, c, oo) {', `// 6.4: you tapped after this run began, so this run doesn't know the trade yet. Its own key is read only at the moment she cashes out (a first read is always fresh)
async function rTapFind(env, R, tk, c, oo) { if (!R || !R.auto || !oo || oo.test || R.pos.some((p) => p.tk === tk && p.coin === c)) return null; let p = null; try { p = await env.OSHI.get("rtap:" + tk + "|" + oo.side, "json"); } catch (e) {}
  if (!p || p.tk !== tk || p.coin !== c || p.side !== oo.side || !(p.n > 0) || R.L.some((x) => x.tk === tk && x.side === p.side && x.tier === "manual")) return null; R.pos.push(p); const B = RBASE.get(R); if (B && Array.isArray(B.pos)) B.pos.push(JSON.parse(JSON.stringify(p)));   // so a sale here also clears it from the saved record
  return p; }
function rCashPick(R, tk, c, oo) {`);
rep('const rp = rCashPick(RCUR, tk, c, oo);', 'let rp = rCashPick(RCUR, tk, c, oo);');
rep('          if (sellSignal(oo, bd, pw, REAL_SELL_MINUP) && rp && rp.side === oo.side', '          if (!rp && !oo.sell && sellSignal(oo, bd, pw, REAL_SELL_MINUP)) rp = await rTapFind(env, RCUR, tk, c, oo);   // 6.4\n          if (sellSignal(oo, bd, pw, REAL_SELL_MINUP) && rp && rp.side === oo.side');
rep('const mir = MIRROR(RCUR) && !rp.fol, ar =', 'const mir = (MIRROR(RCUR) || rp.tl) && !rp.fol, ar =');
rep('" (she was " + Math.round((rp.p || 0) * 100)', 'rp.tl ? " (your tail: Oshi cashed out, so yours is out too)" : " (she was " + Math.round((rp.p || 0) * 100)');
rep('    const a0 = ask(m, side === "UP" ? "yes" : "no");\n    if (a0 != null && Number(b.lim) > 0', `    let tl = 0; if (b.tk) {   // 6.4: this tap follows one of her calls. If she's already out, you don't get in
      const [zo, zd] = await Promise.all([env.OSHI.get("out:" + b.tk, "json").catch(() => null), env.OSHI.get("db", "json").catch(() => null)]);
      const hc = ((zd && zd.open) || []).find((x) => x && x.coin === coin && x.ticker === b.tk && !x.test), xo = zo && zo.s === side ? zo.b : hc && hc.side === side && hc.sell ? hc.sell.bid : null;
      if (xo != null) return json({ error: "Oshi already cashed out of " + coin + " " + side + " at " + xo + "¢. Skipped, no money spent." });
      tl = hc && hc.side !== side ? 0 : 1; }
    const a0 = ask(m, side === "UP" ? "yes" : "no");
    if (a0 != null && Number(b.lim) > 0`);
rep('day: rDay(now), tier: "manual", p: pp >= 0 && pp <= 1 ? pp : null });', 'day: rDay(now), tier: "manual", p: pp >= 0 && pp <= 1 ? pp : null, ...(tl ? { tl: 1 } : {}) });\n    if (tl) try { await env.OSHI.put("rtap:" + m.ticker + "|" + side, JSON.stringify(R.pos[R.pos.length - 1]), { expirationTtl: 1800 }); } catch (e) {}');
rep('close: closeMs, tier: "manual", p: pp >= 0 && pp <= 1 ? pp : null };', 'close: closeMs, tier: "manual", p: pp >= 0 && pp <= 1 ? pp : null, ...(tl ? { tl: 1 } : {}) };');
rep('"Bought " + r.filled + " " + coin + " " + side + " at " + Math.round(px * 100) + "¢ ($" + cost.toFixed(2) + ").", view', '"Bought " + r.filled + " " + coin + " " + side + " at " + Math.round(px * 100) + "¢ ($" + cost.toFixed(2) + ")." + (tl && R.auto ? " She sells it when she cashes out." : ""), view');
rep('Buys with real money · refuses over', 'Buys with real money · sells when she does · refuses over');
rep('day: rDay(p.t), tier: p.tier, p: p.p, fol: p.fol || null });', 'day: rDay(p.t), tier: p.tier, p: p.p, fol: p.fol || null, ...(p.tl ? { tl: 1 } : {}) });');
// the page: her finished calls stop offering a Tail button
rep('filter(o=>o&&!o.test&&o.closeAt-now>60&&!realPos(o.coin,o.ticker))', 'filter(o=>o&&!o.test&&!o.sold&&o.closeAt-now>60&&!realPos(o.coin,o.ticker))');
rep('const lc=(call&&call.side===side&&call.ticker===q.ticker)?', 'const lc=(call&&!call.sold&&call.side===side&&call.ticker===q.ticker)?');
// ---- 3) the page
const rd = (f) => fs.readFileSync(new URL(f, import.meta.url), "utf8").trim();
const block = "<style id=\"look64\">" + rd("look64.css").replace(/html\.l64 /g, "html.l64:not(#_#_#_) ") + "</style><script>" + rd("look64.js").replace("/*READ*/", () => rd("../crew/read.js.txt") + rd("../crew/gap.js.txt")).replace(/<\//g, "<\\/") + "</script>";
// no second blurred copy of the chart (the glow), plain candle colours; 5-minute candles also work on the back-up feed
const NOGLOW = 'function patch(LC){if(!LC||LC.__glow)return;const mk=LC.createChart.bind(LC),U=["upColor","borderUpColor","wickUpColor"],D=["downColor","borderDownColor","wickDownColor"],col=(o,all)=>{o={...(o||{})};for(const k of U)if(all||k in o)o[k]="#18b893";for(const k of D)if(all||k in o)o[k]="#ef4d5a";return o};window.LightweightCharts=Object.assign({},LC,{__glow:1,createChart:(el,o)=>{const c=mk(el,o),a=c.addCandlestickSeries.bind(c);c.addCandlestickSeries=x=>{const s=a(col(x,1)),p=s.applyOptions.bind(s);s.applyOptions=y=>p(col(y));return s};return c}});return;';
const SWAP = [["chBars=()=>{look();", "E.bars=g=>A[g]||[];E.loaded=g=>!!rd[g]&&A[g].length>0;E.now=clk;chBars=()=>{look();"], ["idle&&(sp>8||sp<-1)", "idle&&(sp>(window.__ro64||7)+1||sp<-1)"], ["function patch(LC){if(!LC||LC.__glow)return;", NOGLOW], ["async function tail(c,side,quick){", "window.__tail64=(c,s)=>tail(c,s,true);window.__cash64=c=>cashOut(c);async function tail(c,side,quick){"], ["for(const g of [5,15,60,900,3600]){const a=C[c][g],b=", "for(const g of [5,15,60,300,900,3600]){const a=C[c][g]||(C[c][g]=[]),b="]];
rep('function mobLook(t) {\n  return t\n', 'function mobLook(t) { return lkAll(t, lkMap); }\nfunction lkAll(t, map) {\n  return t\n');
rep('(m, x, al) => lkHex(lkMap(', '(m, x, al) => lkHex(map('); rep('const [R, G, B] = lkMap(+r, +g, +b);', 'const [R, G, B] = map(+r, +g, +b);');
rep('function mobLook(', 'const SWAP64 = ' + JSON.stringify(SWAP) + ';\n// 6.4 colours, from the original page: green = up, red = down, yellow = target and warnings, everything else grey. (The 6.1.2 colours turned the pink "down" marks green.)\nfunction lk64(r, g, b) { const [h, s, l] = lkHsl(r, g, b); if (s < 0.5 || l < 0.2 || l > 0.9) return lkRgb(217, Math.min(s, 0.14), l); if (h >= 310 || h < 15) return lkRgb(356, 0.95, Math.max(0.6, Math.min(0.75, l))); if (h < 70) return lkRgb(46, 1, Math.max(0.55, Math.min(0.68, l))); if (h < 182) return lkRgb(165, 0.77, Math.max(0.38, Math.min(0.48, l))); return lkRgb(215, 0.14, Math.max(0.55, Math.min(0.8, l))); }\nconst page64 = () => { let p = lkAll(PAGE, lk64); for (const [a, b] of SWAP64) p = p.replace(a, () => b); return p.replace("</body></html>", () => LOOK64 + "</body></html>"); };\nfunction mobLook(');
rep('let PAGE_MOB', 'const LOOK64 = ' + JSON.stringify(block) + ';   // 6.4: the new look, one layer on top of the page\nlet PAGE_64 = "", PAGE_MOB');
rep('      if (!classic && !PAGE_MOB) PAGE_MOB = mobLook(PAGE);', '      const old = classic || url.searchParams.get("look") === "old" || url.hostname === "bot"; /* the crew app and Arena 2 build their chart from this page over their own link (https://bot/): they keep getting the page they were made for */ if (old && !classic && !PAGE_MOB) PAGE_MOB = mobLook(PAGE);');
rep('      return new Response(classic ? PAGE : PAGE_MOB, {', '      if (!old && !PAGE_64) PAGE_64 = page64();\n      return new Response(classic ? PAGE : old ? PAGE_MOB : PAGE_64, {');
fs.writeFileSync(OUT, s); console.log("wrote", OUT, s.length);
