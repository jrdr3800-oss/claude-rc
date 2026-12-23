// node build.mjs <out>   Oshi Real Arena, made from BTC Pro's engine (the same strategies and maths), on all 4 coins
import fs from "fs";const [,,OUT]=process.argv,R=(f)=>fs.readFileSync(new URL(f,import.meta.url),"utf8");let s=R("../../BTC Pro 1.0.js");
const one=(a,b)=>{const n=s.split(a).length-1;if(n!==1)throw new Error(n+" matches: "+a.slice(0,90));s=s.replace(a,()=>b)};
const cut=(a,b,x)=>{const i=s.indexOf(a),j=s.indexOf(b,i);if(i<0||j<0)throw new Error("cut "+a.slice(0,60));s=s.slice(0,i)+x+s.slice(j)};
const W=JSON.parse(R("whale.json")),wh=R("whale.src.js").replace("__WT__",()=>JSON.stringify(W.T)).replace("__WF__",()=>JSON.stringify(W.F));
cut("// BTC Pro (1.0)","const BUILD",`// Oshi Real Arena (1.1) · Kalshi's 15-minute rounds on BTC, ETH, SOL and XRP. Every strategy trades $5 a bet on PAPER, at prices real money would get:
// - prices come from Kalshi's LIVE ORDER BOOK, never the market summary, which can lag
// - after a strategy decides, it waits 1 second, reads the book again and fills there, level by level. Price ran more than 2¢ = missed, like a real order
// - fixed line-up, so every record is clean. PROVEN needs 200+ trades, an average clearly above luck, and both halves in profit
// Nothing here can place an order.
// Setup: a Worker with a D1 database bound as DB + Cron Trigger "* * * * *". It uses its own rows, so it starts clean.
`);
one('const BUILD = "BTC 1.0"','const BUILD = "REAL 1.1"');one('"btc-pro/1.0"','"oshi-real/1.0"');one("if (SR >= 120) return null;   // paid plan: room for the whale watch","if (SR >= 700) return null;");
one("await fetch(u, { headers: UA }); if (r.ok) return await r.json(); FAIL","await fetch(u, { headers: UA, signal: AbortSignal.timeout(5000) }); if (r.ok) return await r.json(); if (r.status === 429 && (again || 0) < 3) { try { await r.body?.cancel(); } catch (e) {} await sleep(300 + 400 * (again || 0) + Math.random() * 300); return cGet(u, (again || 0) + 1); } FAIL");one("async function cGet(u) {","let KT = 0;   // Kalshi allows about 200 points a second: an order book costs 10, a trade list 50, a market list 100. This stays under 150, never in a burst\nconst kCost = (u) => (u.includes(\"/orderbook\") ? 10 : u.includes(\"/markets/trades\") ? 50 : 100);\nasync function cGet(u, again) {\n  if (u.includes(\"kalshi\")) { const n = Date.now(), w = Math.max(0, Math.min(6000, KT - n)); KT = n + w + kCost(u) * 6.7; if (w) await sleep(w); }");
one('const COINS = { BTC: "BTC-USD" };','const COINS = { BTC: "BTC-USD", ETH: "ETH-USD", SOL: "SOL-USD", XRP: "XRP-USD" };');
one('  { s: "KXBTC15M", coin: "BTC", kind: "15m" },','  { s: "KXBTC15M", coin: "BTC", kind: "15m" }, { s: "KXETH15M", coin: "ETH", kind: "15m" }, { s: "KXSOL15M", coin: "SOL", kind: "15m" }, { s: "KXXRP15M", coin: "XRP", kind: "15m" },');
cut("const BOOK_N = 4;","// ---------- the brain",`// Kalshi's order book lists bids only. Buying UP takes the best DOWN bids (price = 100 - bid) and the other way round. Prices in cents, tenths kept.
const lv = (a) => (a || []).map((x) => [Math.round(parseFloat(x[0]) * 1000) / 10, parseFloat(x[1])]).filter((x) => x[0] > 0 && x[0] < 100 && x[1] > 0).sort((a, b) => b[0] - a[0]);
async function bookOf(tk) { const j = await cGet(KAPI + "/markets/" + encodeURIComponent(tk) + "/orderbook"), o = j && j.orderbook_fp; if (!o) return null; const y = lv(o.yes_dollars), n = lv(o.no_dollars); if (!y.length || !n.length) return null;
  const c = (x) => Math.round(x * 10) / 10; return { y, n, ya: c(100 - n[0][0]), yb: y[0][0], na: c(100 - y[0][0]), nb: n[0][0] }; }
// walk the book for n contracts: average price paid, or null when there aren't enough at or under the limit
function buyAt(b, side, n, top) { let left = n, sum = 0; for (const [p, q] of side === "YES" ? b.n : b.y) { const a = 100 - p; if (a > top + 1e-9) break; const k = Math.min(left, q); sum += k * a; left -= k; if (left <= 1e-9) return Math.round(sum / n * 10) / 10; } return null; }
function sellAt(b, side, n) { let left = n, sum = 0; for (const [p, q] of side === "YES" ? b.y : b.n) { const k = Math.min(left, q); sum += k * p; left -= k; if (left <= 1e-9) return Math.round(sum / n * 10) / 10; } return null; }
${wh}
`);
// line-up
cut("const MODES = {};","const FAM",`const MODES = {};
const LINE = (() => {
  const L = [], pick = (k, id) => { const [b, n, x] = START[k]; L.push([id || k, Object.assign({}, b, x), n]); }, add = (id, b, x, n) => L.push([id, Object.assign({}, b, x), n]);
  for (const e of [8, 12, 15]) for (const x of ["h", "v"]) for (const f of ["", "C", "L", "W"]) pick("v" + e + x + f);                    // 24 🔥 the arenas' own winners
  add("v18h", BE, { edge: 18 }, "🔥 Best edge 18+"); add("v18v", BE, { edge: 18, conv: 2 }, "🔥 Best edge 18+ · sell at value"); pick("v12s"); pick("v12t");
  const CL = { f: "chp", minLeft: 120, maxLeft: 300, askMin: 25, askMax: 55, edge: 8 };                                                  // 💸 cheap and late together
  for (const e of [5, 8, 12]) for (const [k, n, x] of [["h", "", {}], ["v", " · sell at value", { conv: 2 }]]) add("c" + e + k, CL, Object.assign({ edge: e }, x), "💸 Cheap & late · Hora " + e + "¢+" + n);
  add("cT", CL, { edge: 8, tp: 10 }, "💸 Cheap & late · sell +10"); add("cM", CL, { edge: 5, mom: 1 }, "💸 Cheap & late · coin moving its way"); add("cB", CL, { edge: -99, askMin: 10, askMax: 30 }, "💸 Long shots 10–30¢ · no check");
  for (const k of ["d6", "dv", "dvL", "d6R"]) pick(k); add("dH", DZ, { tp: 0, guard: 1 }, "🎯 Dip · Hora sure · guarded · holds"); for (const k of ["s3", "sv", "svC", "sw", "s5"]) pick(k);
  for (const k of ["f", "fG", "fC", "f88", "k", "k90", "kE4"]) pick(k); pick("oM"); pick("oMG"); pick("lCv");
  const WX = { f: "wh", minLeft: 90, maxLeft: 840, askMin: 15, askMax: 85, edge: -99 };                                                  // 🐋 after a whale buys
  pick("wE250"); add("w1", WX, { wx: 1 }, "🐋 Copy every whale"); add("w2", WX, { wx: 2.5 }, "🐋 Copy only the biggest whales"); add("w1E", WX, { wx: 1, edge: 0 }, "🐋 Copy whales · Hora agrees"); add("w1S", WX, { wx: 1, edge: 6 }, "🐋 Copy whales · Hora 6¢+ above");
  add("w1T", WX, { wx: 1, tp: 5 }, "🐋 Copy whales · sell +5"); add("w1L", WX, { wx: 1, maxLeft: 360 }, "🐋 Copy whales · late round"); add("w1C", WX, { wx: 1, askMin: 10, askMax: 45 }, "🐋 Copy cheap whales 10–45¢"); add("w1F", WX, { wx: 1, fd: 1 }, "🐋 Bet AGAINST whales"); add("w1G", WX, { wx: 1, fd: 1, edge: 0 }, "🐋 Bet AGAINST whales · Hora agrees");
  add("p", WX, { f: "pre", pre: 1 }, "🔮 Whale coming · get in first"); add("pE", WX, { f: "pre", pre: 1, edge: 0 }, "🔮 Whale coming · Hora agrees"); add("pT", WX, { f: "pre", pre: 1, tp: 4 }, "🔮 Whale coming · sell +4"); add("p1", WX, { f: "pre", pre: 1, hold: 60 }, "🔮 Whale coming · out after 1 min");
  add("x1", { f: "ctl", minLeft: 180, maxLeft: 420, askMin: 25, askMax: 75, edge: -99 }, { rnd: 1 }, "🪙 Coin flip"); add("x2", { f: "ctl", minLeft: 480, maxLeft: 780, askMin: 25, askMax: 75, edge: -99 }, { rnd: 1 }, "🪙 Coin flip · early");
  // 🐋💰 the same strategy, but it cashes out when a whale buys its side while it's in profit. The original runs next to it, so we see if it helps
  for (const k of ["v8h", "v12h", "v15h", "v8hL", "v12hL", "v15hL", "c5h", "c8h", "c12h", "dH", "x1", "x2"]) { let o = L.find((x) => x[0] === k); if (!o) { const [b, n, x] = START[k]; o = [k, Object.assign({}, b, x), n]; } add("W" + k, o[1], { wout: 1 }, o[2] + " · 🐋 whale cash-out"); }
  // and all 150 of Arena 2's starting strategies
  const have = new Set(L.map((x) => x[0]));
  for (const id of Object.keys(START)) if (!have.has(id)) { have.add(id); pick(id); }
  return L;
})();
`);
one('val: "🔥 Best edge", wh: "🐋 Whales" };','val: "🔥 Best edge", chp: "💸 Cheap & late", wh: "🐋 Whales", pre: "🔮 Whale coming", ctl: "🪙 Coin flip" };');
one("perCoin: 1, maxSpread: 6, look: 120, dmin: 20, maxEdge: 20, trend: 1, sameDir: 3, keep: 6, pts: 16, noExit: 20, looks: 4 };","perCoin: 1, maxSpread: 6, look: 120, dmin: 20, maxEdge: 25, trend: 1, sameDir: 4, keep: 8, pts: 16, noExit: 20, looks: 6, slip: 2, tries: 3 };");
one("function exitOf(C, o, yb, nb, left, now, pu) {","function exitOf(C, o, yb, nb, left, now, pu, wh) {");one("  if (C.hold && now - o.t >= C.hold)","  if (C.wout && wh && pnlOf(o.n, o.px, bid / 100) >= o.n * 0.03) return out(\"whale\");   // a whale just bought our side: sell into it and bank the profit\n  if (C.hold && now - o.t >= C.hold)");
one("x.push(\"late cut loss\");","x.push(\"late cut loss\"); if (C.wout) x.push(\"cashes out when a whale buys its side while it's up 3¢+ after fees, otherwise holds to the end\");");
one('stop:"stop",won','stop:"stop",whale:"🐋 cashed out",won');
one("const out = (k) => { o.sold = bid; o.pnl = rr2(pnlOf(o.n, o.px, bid / 100)); o.st = Math.round(now); o.how = k; return k; };","const out = (k) => k;   // the real price is read a second later");
one('if (!C.trail || bid >= 97) return out("tp"); o.arm = 1; }','if (!C.trail || bid >= 97) return out("tp"); o.arm = 1; }');
// records
one("const blankA = () => ({ n: 0, w: 0, tot: 0, stk: 0, pk: 0, dd: 0 });","const blankA = () => ({ n: 0, w: 0, tot: 0, sq: 0, stk: 0, pk: 0, dd: 0 });\nconst avgSe = (a) => { const m = a.n ? a.tot / a.n : 0; return [m, a.n > 1 ? Math.sqrt(Math.max(0, a.sq / a.n - m * m) / a.n) : 0]; };\n// the only label that means \"copy this\": 200+ real-price trades, average 3.3 error bars above zero, first 100 and the rest both in profit\nfunction grade(a) { if (a.n < 20) return \"new\"; const [m, se] = avgSe(a); if (a.n >= 200 && m > 3.3 * se && a.h > 0 && a.tot > a.h) return \"proven\"; if (a.tot <= 0) return \"weak\"; return a.n >= 50 && m > se ? \"strong\" : \"ok\"; }");
one("const P = M.c[o.coin] || (M.c[o.coin] = blankP()), a = P.a, p = o.pnl || 0;\n","const P = M.c[o.coin] || (M.c[o.coin] = blankP()), a = P.a, p = o.pnl || 0, A = M.a || (M.a = blankA());\n  for (const z of [a, A]) { z.sq = Math.round((z.sq + p * p) * 1e4) / 1e4; if (z.n === 99) z.h = rr2(z.tot + p); }\n  A.n++; if (p > 0) A.w++; A.tot = rr2(A.tot + p); A.stk = rr2(A.stk + o.n * o.px); if (A.tot > A.pk) A.pk = A.tot; if (A.pk - A.tot > A.dd) A.dd = rr2(A.pk - A.tot);\n");
one("cs: {}, rd: {} }; }\nfunction fix","cs: {}, rd: {}, wh: {}, wf: { n: 0, h: 0, bn: 0, bh: 0, q: [] } }; }\nfunction fix");
one('"pf", "cs", "rd"]) if','"pf", "cs", "rd", "wh"]) if');one('if (!M.from) M.from = Date.now() / 1000; }',"if (!M.a) M.a = blankA(); if (!M.from) M.from = Date.now() / 1000; }");
s=s.replaceAll("'btcprocs'","'realarenas'").replaceAll("'btcpro'","'realarena'");one("btcpro cron","real arena cron");
cut("// ---------- SURVIVAL MODE","// the active line-up","");cut("// one change to one setting","// each strategy = its arena parent","");
cut("// each strategy = its arena parent","const cnt =","for (const [id, C0, name] of LINE) { const C = Object.assign({}, C0, { name }); for (const k of Object.keys(C)) if (C[k] === 0 && k !== \"edge\") delete C[k]; C.desc = describe(C); MODES[id] = C; }\n");
one("if (C.dip) p.push(\"after a \"","if (C.wx) p.push((C.fd ? \"on the OTHER side, \" : \"\") + \"within 30 sec of \" + (C.wx > 1 ? \"one of the biggest whales (\" + C.wx + \"× whale size)\" : \"a whale order\")); if (C.pre) p.push(\"when the forecast says a whale is likely within 30 sec, on the side it expects\"); if (C.rnd) p.push(\"picks a side at random. Anything that can't beat this is worth nothing\");\n  if (C.dip) p.push(\"after a \"");
// the look
one(".map((o) => o.ev)))].slice(0, 3);",".map((o) => o.ev)))].slice(0, 4);");one("  const now = Date.now() / 1000; let ch = false;","  let now = Date.now() / 1000, ch = false;");one("S.px[c] = h.slice(-90); }","S.px[c] = h.slice(-140); }");one("keep[tk] = hist.slice(-16);","keep[tk] = hist.slice(-45);");
cut("  const q = {};\n  for (let i = 0;","  // 5) every fighter",`  // the live book and a fresh coin price at the same moment, so a strategy never compares an old price with a new one
  now = Date.now() / 1000;
  const B = {}, near = watch.filter((w) => w.close - now > 5);
  await Promise.all([...near.map(async (w) => { const b = await bookOf(w.tk); if (b) B[w.tk] = b; }), ...[...new Set(near.map((w) => w.sr.coin))].map(async (c) => { const p = await spotOf(c); if (p) spot[c] = p; })]);
  // 4b) 🐋 new trades since the last look, on every live round
  await Promise.all(near.map(async (w) => { const c = w.sr.coin; let Z = S.wh[c]; if (!Z || Z.tk !== w.tk) Z = S.wh[c] = whNew(w.tk); let cur = "", rows = []; const from = Math.floor(Z.last ? Math.max(Z.last - 2, now - 95) : now - 95);
    for (let i = 0; i < 2; i++) { const j = await cGet(KAPI + "/markets/trades?limit=1000&ticker=" + encodeURIComponent(w.tk) + "&min_ts=" + from + (cur ? "&cursor=" + encodeURIComponent(cur) : "")); if (!j) break; rows = rows.concat(j.trades || []); cur = j.cursor || ""; if (!cur || (j.trades || []).length < 1000) break; }
    whAdd(Z, c, rows); }));
  const GS = {}, F = S.wf; F.q = F.q.filter((x) => { const Z = S.wh[x[0]]; if (now < x[2] + 31) return true; if (!Z || Z.tk !== x[1] || now > x[2] + 60) return false; const hit = Z.w.some((y) => y[0] > x[2] && y[0] <= x[2] + 30) ? 1 : 0; F.bn++; F.bh += hit; if (x[3]) { F.n++; F.h += hit; } return false; });
  for (const w of near) { const c = w.sr.coin, g = whGuess(S.wh[c], c, now, w.close - now); if (g) { GS[w.tk] = g; F.q.push([c, w.tk, Math.round(now), g.likely]); } } F.q = F.q.slice(-40);
  S.gs = Object.fromEntries(near.map((w) => [w.sr.coin, GS[w.tk] || null]));
  const EX = [], BUY = [];
`);
one("const m = q[w.tk]; if (!m) continue;","const bk = B[w.tk]; if (!bk) continue;");
one("ya = cnt(m.yes_ask_dollars), yb = cnt(m.yes_bid_dollars), na = cnt(m.no_ask_dollars), nb = cnt(m.no_bid_dollars), tk = w.tk;","{ ya, yb, na, nb } = bk, tk = w.tk, Z = S.wh[coin], g = GS[tk], Z90 = Z ? whSum(Z, now, 90) : null, lastW = (sd, x) => Z && Z.w.some((y) => y[1] === (sd === \"YES\" ? 1 : 0) && now - y[0] <= 30 && y[3] >= x * WT[coin]);");
one("if (o && exitOf(R[id], o, yb, nb, left, now, pu)) { M.open = M.open.filter((x) => x !== o); record(M, o, now); ch = true; } }","const how = o && exitOf(R[id], o, yb, nb, left, now, pu, R[id].wout && Z && Z.w.some((y) => y[1] === (o.side === \"YES\" ? 1 : 0) && y[0] > o.t && now - y[0] <= 15)); if (how) EX.push({ M, o, how, tk }); }");
one("&& (!C.whale || (WHL[tk] && WHL[tk][x.side].big >= C.whale && WHL[tk][x.side].sum > WHL[tk][x.side === \"YES\" ? \"NO\" : \"YES\"].sum)));","&& (!C.whale || (Z90 && Z90[x.side === \"YES\" ? 2 : 3] >= C.whale && Z90[x.side === \"YES\" ? 0 : 1] > Z90[x.side === \"YES\" ? 1 : 0]))\n        && (!C.wx || (lastW(C.fd ? (x.side === \"YES\" ? \"NO\" : \"YES\") : x.side, C.wx) && !lastW(C.fd ? x.side : (x.side === \"YES\" ? \"NO\" : \"YES\"), C.wx)))\n        && (!C.pre || (g && g.likely && g.q >= 0.65 && (g.side === 1) === (x.side === \"YES\")))\n        && (!C.rnd || x.side === flip));");
one("    const stake = S.cs[coin].stake;\n","    const stake = S.cs[coin].stake, flip = Math.random() < 0.5 ? \"YES\" : \"NO\";\n");
one("(!C.calm ||","(!C.calm ||");
cut("      const px = s.ask / 100;","  for (const M of Object.values(S.m)) for (const k of Object.keys(M.seen))",`      M.seen[tk] = w.close;   // decided. What it really pays is read a second later, below
      BUY.push({ M, tk, ask: s.ask, o: { tk, ev: w.ev, coin, kind, sub: w.sub, side: s.side, n: Math.max(1, Math.floor(stake * 100 / s.ask)), fair: Math.round(s.fair), close: w.close, dir: d } });
    }
  }
  // 6) 1 second later, like a real order: read the books again and fill at what is really there
  const tks = [...new Set(EX.concat(BUY).map((x) => x.tk))];
  if (tks.length) { await sleep(1000); const B2 = {}; await Promise.all(tks.map(async (tk) => { const b = await bookOf(tk); if (b) B2[tk] = b; })); const at = Date.now() / 1000;
    for (const x of EX) { const o = x.o, p = B2[x.tk] ? sellAt(B2[x.tk], o.side, o.n) : null; if (p == null || !x.M.open.includes(o)) continue;   // nobody buying: still holding
      o.sold = p; o.pnl = rr2(pnlOf(o.n, o.px, p / 100)); o.st = Math.round(at); o.how = x.how; x.M.open = x.M.open.filter((y) => y !== o); record(x.M, o, at); ch = true; }
    for (const x of BUY) { const o = x.o, p = B2[x.tk] ? buyAt(B2[x.tk], o.side, o.n, x.ask + CFG.slip) : null, M = x.M;
      if (p == null) { M.miss = (M.miss || 0) + 1; const T = M.tr && M.tr[0] === x.tk ? M.tr : (M.tr = [x.tk, 0]); if (++T[1] < CFG.tries) delete M.seen[x.tk]; ch = true; continue; }   // the price ran: a missed trade, not a lucky one
      o.ask = p; o.px = p / 100; o.t = Math.round(at); M.open.push(o); ch = true; } }
`);
one("n: Object.keys(q).length,","n: Object.keys(B).length,");
one("await sleep(Math.max(0, t0 + k * 15000 - Date.now()));","{ const w = t0 + k * 9500 - Date.now(); if (w < -4000 || Date.now() - t0 > 51000) continue; await sleep(Math.max(0, w)); }");one("if (SR > 100) break;","if (SR > 640) break;");
s=s.replaceAll("BTC Pro: fixed line-up, no evolution, no benching","fixed line-up, no evolution, no benching");
// view + feed
cut("function badge(P, pf) {","const thin =","const badge = (P) => grade(P.a);\n");
one("the scoreboard, per coin: PROVEN (passed its trial there), BENCHED, STRONG (20+ trades, 60%+ won, up), WEAK (losing), NEW (<10)","the scoreboard: PROVEN (see grade), AHEAD (50+ trades, up by more than its error bar), OK, LOSING, NEW (<20)");
one("return { id, f: C.f, name: C.name,","return { id, badge: grade(M.a), avg: avgSe(M.a).map((x) => Math.round(x * 1000) / 1000), miss: M.miss || 0, f: C.f, name: C.name,");
one("n: a.n, w: a.w, tot: a.tot, dd: a.dd,","n: a.n, w: a.w, tot: a.tot, avg: avgSe(a).map((x) => Math.round(x * 1000) / 1000), dd: a.dd,");
cut("        trial: pf ?"," eq: thin(P.eq, 30)","        trial: null,");one("a = P.a, pf = S.pf[id + \"|\" + k], trades","a = P.a, trades");one("trades ? badge(P, pf) : \"off\"","trades ? badge(P) : \"off\"");
cut("    evo: { born:","}\n// a coin's settings","    wh: Object.fromEntries(CO.map((c) => { const Z = S.wh[c], live = S.rd[c] && Z && S.rd[c].tk === Z.tk && S.rd[c].close > now; return [c, { size: WT[c], g: live && S.gs ? S.gs[c] : null, w: live ? Z.w.slice(-8).reverse() : [] }]; })), wf: { n: S.wf.n, h: S.wf.h, bn: S.wf.bn, bh: S.wf.bh, hit: WF.hit, base: WF.base } };\n");
cut("// For Oshi's real money: the","// live Kalshi prices for the coin tab",`// For copying: ONLY strategies proven at real prices on that coin (see grade). Empty until one earns it.
function follow(S) {
  const now = Date.now() / 1000, R = roster(S), out = { now, beat: S.beat || 0, build: BUILD, real: 1, proven: [], open: [], sold: [] };
  for (const id of Object.keys(R)) { const C = R[id], M = S.m[id]; if (!M || C.f === "ctl") continue;
    for (const c of CO) { const a = M.c[c].a; if (grade(a) !== "proven") continue; out.proven.push({ id, coin: c, name: C.name, desc: C.desc, n: a.n, w: a.w, tot: a.tot, how: "proven", lo: a.lo || { n: 0, w: 0, tot: 0 }, hi: a.hi || { n: 0, w: 0, tot: 0 } });
      for (const o of M.open) if (o.coin === c) out.open.push({ id, coin: c, tk: o.tk, side: o.side === "YES" ? "UP" : "DOWN", ask: o.ask, fair: o.fair, t: o.t, close: o.close });
      for (const o of M.done) if (o.coin === c && o.e && o.e > now - 1800) out.sold.push({ id, coin: c, tk: o.tk, side: o.side === "YES" ? "UP" : "DOWN", t: o.t, e: o.e, how: o.how }); } }
  return out;
}
`);
one("  const m = ms[0].m;\n","  const m = ms[0].m; { const b = await kGet(KAPI + \"/markets/\" + encodeURIComponent(m.ticker) + \"/orderbook\"), o = b && b.orderbook_fp, y = o && lv(o.yes_dollars)[0], n = o && lv(o.no_dollars)[0]; if (y && n) return json({ coin, tk: m.ticker, lo: m.floor_strike == null ? null : +m.floor_strike, close: ms[0].close, ya: Math.round(1000 - n[0] * 10) / 10, yb: y[0], na: Math.round(1000 - y[0] * 10) / 10, nb: n[0], now }); }\n");
one('name: "BTC Pro", short_name: "BTC Pro"','name: "Oshi Real Arena", short_name: "Real Arena"');
// page
one("<title>BTC Pro</title>","<title>Oshi Real Arena</title>");one('<span class="logo">BTC</span> <span class="tag">PRO</span><span class="ver" id="ver">19 STRATEGIES · LIVE BOOK</span>','<span class="logo">REAL</span> <span class="tag">ARENA</span><span class="ver" id="ver">REAL ORDER-BOOK PRICES</span>');
one('<button data-t="BTC">₿ CHART</button><button data-t="all">🏆 TOP 19</button>','<button data-t="all">🏆 TOP</button><button data-t="BTC">BTC</button><button data-t="ETH">ETH</button><button data-t="SOL">SOL</button><button data-t="XRP">XRP</button><button data-t="wh">🐋</button>');
one(".tabs{display:grid;grid-template-columns:repeat(4,",".tabs{display:grid;grid-template-columns:repeat(6,");
one('const CO=["BTC"];\n','const CO=["BTC","ETH","SOL","XRP"];\n');one('TAB="BTC",FAMF','TAB="all",FAMF');one('TAB=localStorage.getItem("oaTab")||"BTC";if(TAB!=="BTC"&&TAB!=="all")TAB="BTC";','TAB=localStorage.getItem("oaTab")||"all";if(!CO.includes(TAB)&&TAB!=="all"&&TAB!=="wh")TAB="all";');
one('proven:"🏁 PROVEN",strong:"STRONG",weak:"WEAK"','proven:"🏁 PROVEN",strong:"AHEAD",weak:"LOSING"');
one('["val","🔥 BEST"],["wh","🐋 WHALES"]]','["val","🔥 BEST"],["chp","💸 CHEAP"],["safe","⭐ SAFE"],["wh","🐋 WHALE"],["pre","🔮 COMING"],["cash","🐋💰 CASH-OUT"]]');
one('" · "+wr+"%":"no trades yet")','" · "+wr+"% · "+(x.avg[0]<0?"-":"+")+"$"+Math.abs(x.avg[0]).toFixed(2)+" a trade":"no trades yet")');
one("h+='</div><div class=\"pnl\"><b","if(x.n&&x.n<200)h+='<div class=\"tst\"><i style=\"width:'+x.n/2+'%\"></i></div>';\n h+='</div><div class=\"pnl\"><b");one("</style></head>",".tst{height:3px;background:#151d29;margin-top:6px}.tst i{display:block;height:3px;background:var(--tl)}.wg{height:10px;background:#151d29;margin:8px 0 6px;overflow:hidden}.wg i{display:block;height:100%;background:linear-gradient(90deg,#19f0d0,#ffb627)}\n</style></head>");
one("esc(r.desc)+'</div>'","esc(r.desc)+(r.miss?' Missed '+r.miss+' because the price ran before a real order could fill.':'')+'</div>'");
cut("function best(r){","function grave","const best=(r)=>r.badge;\n");cut("function grave(","function list(","");
one("const R=J.rows,E=J.evo||{grave:[]};","const R=J.rows;");
one('<small>All 19 · live book</small>','<small>All strategies</small>');one("fixed line-up · live order book</span>","fixed line-up · real prices</span>");
one("  const tp=pairs[0],pv=","  const flip=R.find((r)=>r.id===\"x1\");\n  const tp=pairs[0],pv=");
one("The 19 best BTC strategies from the arena, now trading on Kalshi’s live order book: the price real money would really get. Records start at $0 here. Tap one for its rules and what it made in the arena on delayed prices.</div>'","Every trade fills at the live order book, 1 second after the decision, like a real order. 🏁 PROVEN needs 200+ trades, an average clearly above luck, and profit in both halves. '+(flip&&flip.n?'🪙 A coin flip is at '+money(flip.tot)+' over '+flip.n+' trades.':'')+'</div>'");
one("(b.n>=10)-(a.n>=10)||b.tot-a.tot);h+=list(L,null);\n }else if(CO","(b.badge===\"proven\")-(a.badge===\"proven\")||(b.n>=20)-(a.n>=20)||b.avg[0]-a.avg[0]);h+=list(L,null);\n }else if(TAB===\"wh\"){h+=whales()\n }else if(CO");
cut(" }else if(TAB===\"new\"){"," $(\"main\").innerHTML=h","}\n");
cut("<div class=\"kp\"><small>Proven on '+k+'","  h+=famChips();\n  const L=rows","<div class=\"kp\"><small>Proven on '+k+'</small><b class=\"'+(pv?\"au\":\"\")+'\">'+pv+'</b><span>200+ trades, beats luck</span></div><div class=\"kp\"><small>Losing on '+k+'</small><b>'+R.filter((r)=>r.c[k].badge===\"weak\").length+'</b><span>at real prices</span></div></div>';\n");
one("(b.c[k].n>=10)-(a.c[k].n>=10)||b.c[k].tot-a.c[k].tot);h+=list(L,k)","(b.c[k].n>=20)-(a.c[k].n>=20)||b.c[k].avg[0]-a.c[k].avg[0]);h+=list(L,k)");
one("const famOk=(r)=>FAMF===\"all\"||r.f===FAMF;","const famOk=(r)=>FAMF===\"all\"||r.f===FAMF||(FAMF===\"cash\"&&r.id[0]===\"W\");");
one("function draw(){",`function whales(){const F=J.wf,$=(n)=>"$"+Math.round(n).toLocaleString(),pc=(x)=>Math.round(x*100)+"%",now=Date.now()/1000+OFF;
 let h='<div class="hint">🐋 A whale is one huge order. Kalshi never says who it is. 🔮 The forecast watches how money is flowing and guesses if another is about to hit. When it says LIKELY, one came within 30 sec '+pc(F.hit)+' of the time in testing, against '+pc(F.base)+' normally.'+(F.n>=20?' Live so far: '+pc(F.h/F.n)+' of '+F.n+', against '+pc(F.bh/Math.max(1,F.bn))+'.':'')+' Whales can be wrong. See if copying them pays under 🏆 TOP.</div>';
 for(const c of CO){const x=J.wh[c],g=x.g;h+='<div class="card"><div class="rd"><b class="big" style="font-size:20px">'+c+'</b><span class="rdi">whale = '+$(x.size)+'+</span></div>';
  h+=g?'<div class="wg"><i style="width:'+Math.min(100,g.p/F.hit*70).toFixed(0)+'%"></i></div><div class="rdi">'+(g.likely?'<b class="au">🔮 WHALE LIKELY</b> · ':"Quiet · ")+pc(g.p)+' chance in 30 sec'+(g.q>=.65?' · probably '+(g.side?"UP":"DOWN"):"")+'</div>':'<div class="rdi">Forecast is off at the start and end of a round</div>';
  h+=x.w.length?x.w.map((w)=>'<div class="tr"><span>'+hm(w[0])+' <b class="'+(w[1]?"up":"dn")+'">'+(w[1]?"UP":"DOWN")+'</b> @'+w[2]+'¢</span><b>'+$(w[3])+'</b></div>').join(""):'<div class="mu" style="margin-top:6px">No whales this round yet.</div>';h+='</div>'}return h}
function draw(){`);
one('" STRATEGIES · LIVE BOOK · v"+j.build.replace("BTC ","")','" · REAL PRICES · v"+j.build.replace("REAL ","")');
s=s.replaceAll('+(r.ya','+(r.ya');
fs.writeFileSync(OUT,s);console.log("wrote",OUT,s.length);
