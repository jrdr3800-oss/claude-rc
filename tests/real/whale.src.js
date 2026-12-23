// ---- 🐋 whales: big buyers in Kalshi's public trades, and a forecast of the next one. Trades are anonymous, so a "whale" is one order this big.
const WT = __WT__;   // what counts as a whale, per coin: roughly the 2-3 biggest orders of a round
const WF = __WF__;   // forecast fitted on past rounds and checked on later rounds it never saw: w = will one come in 30 sec, s = which side, like = "likely" line, hit/base = how often one really came when likely / at any time
const whNew = (tk) => ({ tk, last: 0, id: [], b: {}, w: [], px: [] });
const whSig = (z) => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
function whAdd(W, coin, trades) {   // trades: Kalshi's rows, any order. b = second -> [UP $, DOWN $, biggest UP, biggest DOWN, mid-size UPs, mid-size DOWNs]
  const T = WT[coin], old = new Set(W.id), L = [];
  for (const x of trades || []) { const t = Date.parse(x.created_time) / 1000, up = x.taker_side === "yes" ? 1 : x.taker_side === "no" ? 0 : null, y = +x.yes_price_dollars * 100, q = +(x.count_fp ?? x.count);
    if (!(t > 0) || up === null || !(y >= 0 && y <= 100) || !(q > 0) || old.has(x.trade_id) || t < W.last - 2) continue; old.add(x.trade_id); L.push([t, up, up ? y : 100 - y, q, x.trade_id]); }
  if (!L.length) return W; L.sort((a, b) => a[0] - b[0]); const O = [];
  for (const [t, s, p, q] of L) { const o = O[O.length - 1], $ = p * q / 100; if (o && o[1] === s && t - o[4] <= 0.05) { o[2] = Math.max(o[2], p); o[3] += $; o[4] = t; } else O.push([t, s, p, $, t]); }   // one order can fill in many pieces
  for (const [t, s, p, $] of O) { const k = Math.floor(t), b = W.b[k] || (W.b[k] = [0, 0, 0, 0, 0, 0]), i = s ? 0 : 1; b[i] += $; if ($ > b[2 + i]) b[2 + i] = $; if ($ >= T * 0.2 && $ < T) b[4 + i]++;
    if ($ >= T && p >= 5 && p <= 95) W.w.push([Math.round(t * 10) / 10, s, Math.round(p * 10) / 10, Math.round($)]); const u = s ? p : 100 - p, z = W.px[W.px.length - 1]; if (z && t - z[0] < 3) z[1] = u; else W.px.push([Math.round(t), u]); }
  W.last = Math.max(W.last, L[L.length - 1][0]); W.w = W.w.slice(-30); W.px = W.px.slice(-40); for (const k in W.b) if (+k < W.last - 100) delete W.b[k];
  const idt = new Map(L.map((x) => [x[4], x[0]])); W.id = [...old].filter((i) => !idt.has(i) || idt.get(i) > W.last - 2.5).slice(-400); return W;
}
const whSum = (W, now, sec) => { const r = [0, 0, 0, 0, 0, 0]; for (const k in W.b) if (+k > now - sec && +k <= now) { const b = W.b[k]; for (const i of [0, 1, 4, 5]) r[i] += b[i]; r[2] = Math.max(r[2], b[2]); r[3] = Math.max(r[3], b[3]); } return r; };
// is a whale likely in the next 30 seconds, and on which side
function whGuess(W, coin, now, left) {
  if (!W || !W.px.length || now - W.last > 30 || left < 60 || left > 850) return null; const T = WT[coin], a = whSum(W, now, 15), m = whSum(W, now, 60), h = whSum(W, now, 30), u = W.px[W.px.length - 1][1]; if (u < 5 || u > 95) return null;
  const lw = W.w[W.w.length - 1], age = lw ? now - lw[0] : 999, pz = W.px.filter((x) => x[0] <= now - 30).pop(), u0 = pz ? pz[1] : u, dot = (w, x) => whSig(w.reduce((s, v, i) => s + v * x[i], 0));
  const p = dot(WF.w, [1, Math.log1p((a[0] + a[1]) / T), Math.log1p((m[0] + m[1]) / T), age < 30 ? 1 : 0, age < 90 ? 1 : 0, (h[4] + h[5]) / 5, Math.abs(u - u0) / 10, Math.abs(u - 50) / 50, (900 - left) / 900]);
  const q = dot(WF.s, [(a[0] - a[1]) / (a[0] + a[1] + 1), (m[0] - m[1]) / (m[0] + m[1] + 1), (h[4] - h[5]) / 3, age < 60 ? (lw[1] ? 1 : -1) : 0, (u - u0) / 10, (u - 50) / 50]);
  return { p: Math.round(p * 1000) / 1000, side: q > 0.5 ? 1 : 0, q: Math.round(Math.max(q, 1 - q) * 100) / 100, likely: p >= WF.like ? 1 : 0 };
}
