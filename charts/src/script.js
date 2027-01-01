// Oshi Script: your own indicators and strategies in a few plain lines. It is read and worked out here, never run as page code,
// so a script someone pastes can't touch the app. x[1] means one candle back; looking into the future is not possible.
const Script = (() => {
  const { nan, ok, map } = TA, COL = { green: "#26a69a", red: "#ef5350", blue: "#2962ff", orange: "#ff9800", yellow: "#fbc02d", purple: "#ab47bc", white: "#e0e3eb", gray: "#787b86", teal: "#00bcd4", pink: "#ec407a", lime: "#8bc34a" };
  class Err extends Error { constructor(m, line) { super(m); this.line = line; } }
  function lex(s) {
    const T = []; let line = 1, i = 0, depth = 0; const re = /[ \t\r]+|\/\/[^\n]*|(\n)|(\d+\.?\d*(?:e[+-]?\d+)?|\.\d+)|([A-Za-z_][\w.]*)|"([^"\n]*)"|'([^'\n]*)'|(#[0-9a-fA-F]{6})|(>=|<=|==|!=|:=|[-+*\/%<>=()?:,\[\]])/gy;
    while (i < s.length) { re.lastIndex = i; const m = re.exec(s); if (!m) throw new Err("I can't read “" + s.slice(i, i + 12).split("\n")[0] + "”", line); i = re.lastIndex;
      if (m[1]) { if (!depth) T.push({ k: "nl", line }); line++; } else if (m[2]) T.push({ k: "n", v: +m[2], line }); else if (m[3]) T.push({ k: "id", v: m[3], line }); else if (m[4] != null || m[5] != null) T.push({ k: "s", v: m[4] ?? m[5], line }); else if (m[6]) T.push({ k: "s", v: m[6], line }); else if (m[7]) { if (m[7] === "(" || m[7] === "[") depth++; if (m[7] === ")" || m[7] === "]") depth = Math.max(0, depth - 1); T.push({ k: "op", v: m[7] === ":=" ? "=" : m[7], line }); } }
    T.push({ k: "nl", line }, { k: "end", line }); return T;
  }
  function parse(src) {
    const T = lex(src); let p = 0, deep = 0; const pk = (v) => T[p].v === v && (T[p].k === "op" || T[p].k === "id"), eat = (v) => pk(v) ? T[p++] : null, need = (v) => { const t = eat(v); if (!t) throw new Err("Expected “" + v + "”" + (T[p].v != null ? " before “" + T[p].v + "”" : " at the end of the line"), T[p].line); return t; };
    const BIN = [["or"], ["and"], ["==", "!="], [">", "<", ">=", "<="], ["+", "-"], ["*", "/", "%"]];
    function expr() { if (++deep > 200) throw new Err("That's nested too deep", T[p].line); const c = bin(0); let r = c; if (eat("?")) { const a = expr(); need(":"); r = { k: "if", c, a, b: expr(), line: T[p].line }; } deep--; return r; }
    function bin(l) { if (l === BIN.length) return un(); let a = bin(l + 1); for (;;) { const o = BIN[l].find((x) => pk(x)); if (!o) return a; const t = T[p++]; a = { k: "bin", o, a, b: bin(l + 1), line: t.line }; } }
    function un() { if (pk("-") || pk("not")) { const t = T[p++]; if (++deep > 200) throw new Err("That's nested too deep", t.line); const a = un(); deep--; return { k: "un", o: t.v, a, line: t.line }; } return post(); }
    function post() { let a = atom(); while (pk("[")) { const t = T[p++], n = expr(); need("]"); a = { k: "back", a, n, line: t.line }; } return a; }
    function atom() { const t = T[p]; if (t.k === "n" || t.k === "s") { p++; return { k: "v", v: t.v, line: t.line }; } if (eat("(")) { const e = expr(); need(")"); return e; }
      if (t.k === "id") { p++; if (eat("(")) { const a = []; if (!pk(")")) do a.push(expr()); while (eat(",")); need(")"); return { k: "call", f: t.v, a, line: t.line }; } return { k: "id", v: t.v, line: t.line }; }
      throw new Err(t.v != null ? "I didn't expect “" + t.v + "” here" : "The line ends too early", t.line); }
    const S = []; while (T[p].k !== "end") { if (T[p].k === "nl") { p++; continue; } if (S.length >= 400) throw new Err("Scripts can have up to 400 lines", T[p].line); const t = T[p]; if (t.k === "id" && T[p + 1].k === "op" && T[p + 1].v === "=") { p += 2; S.push({ k: "set", n: t.v, e: expr(), line: t.line }); } else S.push({ k: "do", e: expr(), line: t.line }); if (T[p].k !== "nl") throw new Err("I didn't expect “" + T[p].v + "” here", T[p].line); }
    return S;
  }
  const ET = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "numeric", weekday: "short", hourCycle: "h23" });
  function clock(b, part) { let k = null, v = null; return map(b.n, (i) => { const q = Math.floor(b.t[i] / 900); if (q !== k) { k = q; const p = Object.fromEntries(ET.formatToParts(q * 900000).map((x) => [x.type, x.value])); v = { h: +p.hour, m: +p.minute, d: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday) }; } return part === "m" ? v.m + Math.floor((b.t[i] % 900) / 60) : v[part]; }); }
  function run(src, b, inputs = {}) {
    const S = parse(src), N = b.n, V = new Map(), out = { plots: [], marks: [], hl: [], bg: [], inputs: [], sig: null, pane: false }; let line = 1, work = 0;
    const isA = (x) => x instanceof Float64Array, arr = (x) => { if (isA(x)) return x; if (typeof x === "string") throw new Err("I need a number here, not text", line); return new Float64Array(N).fill(x); };
    const num = (x, what = "number") => { if (isA(x) || typeof x === "string" || !ok(x)) throw new Err("This needs a plain " + what + ", like 14", line); return x; }, len = (x) => { x = Math.round(num(x, "length")); if (x < 1 || x > 5000) throw new Err("Lengths go from 1 to 5000", line); return x; };
    const op2 = (f) => (x, y) => { if (!isA(x) && !isA(y)) return f(x, y); const p = arr(x), q = arr(y); return map(N, (i) => f(p[i], q[i])); }, op1 = (f) => (x) => isA(x) ? map(N, (i) => f(x[i])) : f(x);
    const tf = (x) => x ? 1 : 0, t1 = (x) => ok(x) && x !== 0;
    const B2 = { "+": op2((x, y) => x + y), "-": op2((x, y) => x - y), "*": op2((x, y) => x * y), "/": op2((x, y) => y === 0 ? NaN : x / y), "%": op2((x, y) => x % y), ">": op2((x, y) => tf(x > y)), "<": op2((x, y) => tf(x < y)), ">=": op2((x, y) => tf(x >= y)), "<=": op2((x, y) => tf(x <= y)), "==": op2((x, y) => tf(x === y)), "!=": op2((x, y) => tf(ok(x) && ok(y) && x !== y)), and: op2((x, y) => tf(t1(x) && t1(y))), or: op2((x, y) => tf(t1(x) || t1(y))) };
    const ind = (id, k, names) => (...a) => { const p = {}; names.forEach((n, i) => { if (a[i] != null) p[n] = num(a[i]); }); return IND.run(id, b, p)[k]; };
    const F = {
      sma: (x, n) => TA.sma(arr(x), len(n)), ema: (x, n) => TA.ema(arr(x), len(n)), rma: (x, n) => TA.rma(arr(x), len(n)), wma: (x, n) => TA.wma(arr(x), len(n)), hma: (x, n) => TA.hma(arr(x), len(n)), vwma: (x, n) => TA.vwma(arr(x), b.v, len(n)), linreg: (x, n) => TA.linreg(arr(x), len(n)),
      rsi: (x, n = 14) => TA.rsi(arr(x), len(n)), atr: (n = 14) => TA.atr(b, len(n)), stdev: (x, n) => TA.dev(arr(x), len(n)), highest: (x, n) => TA.high(arr(x), len(n)), lowest: (x, n) => TA.low(arr(x), len(n)), sum: (x, n) => TA.sum(arr(x), len(n)), change: (x, n = 1) => TA.change(arr(x), len(n)), roc: (x, n = 9) => { const a = arr(x); n = len(n); return map(N, (i) => i >= n ? 100 * (a[i] / a[i - n] - 1) : NaN); }, cum: (x) => TA.cum(arr(x)),
      crossover: (x, y) => TA.crossUp(arr(x), arr(y)), crossunder: (x, y) => TA.crossDn(arr(x), arr(y)), cross: (x, y) => { const p = arr(x), q = arr(y), u = TA.crossUp(p, q), d = TA.crossDn(p, q); return map(N, (i) => u[i] || d[i] ? 1 : 0); },
      rising: (x, n) => { const a = arr(x); n = len(n); return map(N, (i) => { for (let k = 0; k < n; k++) if (!(a[i - k] > a[i - k - 1])) return 0; return 1; }); }, falling: (x, n) => { const a = arr(x); n = len(n); return map(N, (i) => { for (let k = 0; k < n; k++) if (!(a[i - k] < a[i - k - 1])) return 0; return 1; }); },
      barssince: (x) => { const a = arr(x); let k = NaN; return map(N, (i) => k = t1(a[i]) ? 0 : k + 1); }, valuewhen: (x, y) => { const a = arr(x), v = arr(y); let k = NaN; return map(N, (i) => { if (t1(a[i])) k = v[i]; return k; }); },
      abs: op1(Math.abs), sqrt: op1(Math.sqrt), log: op1(Math.log), round: op1(Math.round), floor: op1(Math.floor), max: op2(Math.max), min: op2(Math.min), pow: op2(Math.pow), na: op1((x) => tf(!ok(x))), nz: (x, y = 0) => op2((p, q) => ok(p) ? p : q)(x, y),
      vwap: ind("vwap", "m", []), obv: ind("obv", "o", []), cci: ind("cci", "c", ["len"]), mfi: ind("mfi", "m", ["len"]), adx: ind("adx", "adx", ["len"]), stoch: ind("stoch", "k", ["len", "k"]), macd: ind("macd", "m", ["f", "s", "g"]), macdsignal: ind("macd", "s", ["f", "s", "g"]), macdhist: ind("macd", "h", ["f", "s", "g"]), bbupper: ind("bb", "u", ["len", "mult"]), bblower: ind("bb", "l", ["len", "mult"]), sar: ind("psar", "s", ["st", "inc", "max"]), supertrend: (n = 10, m = 3) => IND.superT(b, len(n), num(m)).dir,
      input: (name, v) => { const k = String(name); num(v); const q = out.inputs.find((x) => x.n === k); if (!q) out.inputs.push({ n: k, d: v }); const u = inputs[k]; return u != null && ok(+u) ? +u : v; },
      plot: (x, n = "Line", c = "blue", w = 2, kind = "line") => { if (out.plots.length >= 40) throw new Err("Up to 40 lines in one script", line); out.plots.push({ a: arr(x), n: String(n), c: color(c), w: Math.min(6, Math.max(1, num(w))), kind }); return x; }, histogram: (x, n = "Histogram", c = "teal") => F.plot(x, n, c, 1, "hist"),
      hline: (v, c = "gray") => { out.hl.push({ v: num(v), c: color(c) }); return v; }, pane: () => { out.pane = true; return 0; },
      mark: (x, t = "●", c = "blue", where = "below") => { const a = arr(x), q = color(c); for (let i = 0; i < N; i++) if (t1(a[i])) out.marks.push({ i, b: where !== "above" ? 1 : 0, x: String(t).slice(0, 12), c: q }); return x; }, bg: (x, c = "blue") => { out.bg.push({ a: arr(x), c: color(c) }); return x; },
      buy: (x) => sig("le", x), sell: (x) => sig("lx", x), short: (x) => sig("se", x), cover: (x) => sig("sx", x),
    };
    const color = (c) => { const v = COL[c] || (/^#[0-9a-f]{6}$/i.test(c) ? c : null); if (!v) throw new Err("I don't know that color. Try " + Object.keys(COL).slice(0, 6).join(", "), line); return v; };
    const sig = (k, x) => { const a = arr(x); out.sig ||= {}; out.sig[k] = out.sig[k] ? map(N, (i) => tf(t1(out.sig[k][i]) || t1(a[i]))) : a; return x; };
    const K = { close: b.c, open: b.o, high: b.h, low: b.l, volume: b.v, time: b.t, true: 1, false: 0, na: NaN, above: "above", below: "below" };
    const ev = (e) => { line = e.line || line; if (++work > 20000) throw new Err("That script does too much at once", line);
      switch (e.k) { case "v": return e.v;
        case "id": if (V.has(e.v)) return V.get(e.v); if (Object.hasOwn(K, e.v)) return K[e.v]; if (Object.hasOwn(COL, e.v)) return e.v; if (e.v === "hl2" || e.v === "hlc3" || e.v === "ohlc4") return TA.SRC[e.v](b); if (e.v === "hour") return clock(b, "h"); if (e.v === "minute") return clock(b, "m"); if (e.v === "weekday") return clock(b, "d"); if (e.v === "bar_index") return map(N, (i) => i); throw new Err("I don't know “" + e.v + "”" + (Object.hasOwn(F, e.v) ? ". It needs ( ) after it" : ""), line);
        case "un": { const x = ev(e.a); line = e.line; return e.o === "-" ? op1((v) => -v)(typeof x === "string" ? arr(x) : x) : op1((v) => t1(v) ? 0 : 1)(x); }
        case "bin": { const x = ev(e.a), y = ev(e.b); line = e.line; if (typeof x === "string" || typeof y === "string") throw new Err("I can't do math with text", line); return B2[e.o](x, y); }
        case "if": { const c = ev(e.c), x = ev(e.a), y = ev(e.b); if (!isA(c)) return t1(c) ? x : y; const p = arr(x), q = arr(y); return map(N, (i) => t1(c[i]) ? p[i] : q[i]); }
        case "back": { const x = ev(e.a), n = num(ev(e.n), "number of candles"); line = e.line; if (n < 0) throw new Err("Looking into the future isn't allowed", line); return TA.shift(arr(x), Math.round(n)); }
        case "call": { const f = e.f.replace(/^(ta|math|strategy|color)\./, ""); if (!Object.hasOwn(F, f)) throw new Err("I don't know “" + e.f + "( )”", line); const a = e.a.map(ev); line = e.line; return F[f](...a); } } };
    for (const s of S) { line = s.line; if (s.k === "set") { if (Object.hasOwn(K, s.n) || Object.hasOwn(F, s.n)) throw new Err("“" + s.n + "” is already taken. Pick another name", s.line); V.set(s.n, ev(s.e)); } else ev(s.e); }
    out.marks.sort((x, y) => x.i - y.i); return out;
  }
  // Strategy tester. A signal on one candle is filled at the OPEN of the next one. If the stop and the target are both touched
  // inside the same candle, it counts as a loss, because there's no way to know which came first.
  function test(b, sig, o = {}) {
    const cap = +o.cap || 10000, fee = (o.fee ?? 0.1) / 100, slip = (o.slip ?? 0) / 100, size = Math.min(100, Math.max(1, o.size ?? 100)) / 100, sl = +o.sl || 0, tp = +o.tp || 0, T = [], eq = new Float64Array(b.n), on = (k, i) => sig[k] && ok(sig[k][i]) && sig[k][i] !== 0; let cash = cap, P = null;
    const open = (i, side) => { const px = b.o[i] * (1 + side * slip), use = cash * size; if (!(use > 0) || !(px > 0)) return; const q = use / (px * (1 + fee)); P = { side, i, t: b.t[i], px, q, fee: q * px * fee }; };
    const close = (i, raw, why) => { const px = raw * (1 - P.side * slip), f = P.q * px * fee, pnl = P.side * (px - P.px) * P.q - f - P.fee; cash += pnl; T.push({ side: P.side, i0: P.i, t0: P.t, p0: P.px, i1: i, t1: b.t[i], p1: px, pnl, pct: 100 * pnl / (P.px * P.q), why }); P = null; };
    for (let i = 0; i < b.n; i++) {
      if (i) { const j = i - 1; if (P && (P.side > 0 ? on("lx", j) || on("se", j) : on("sx", j) || on("le", j))) close(i, b.o[i], "signal"); if (!P && cash > 0) { if (on("le", j)) open(i, 1); else if (on("se", j)) open(i, -1); } }
      if (P && (sl || tp)) { const S = P.px * (1 - P.side * sl / 100), G = P.px * (1 + P.side * tp / 100), hitS = sl && (P.side > 0 ? b.l[i] <= S : b.h[i] >= S), hitG = tp && (P.side > 0 ? b.h[i] >= G : b.l[i] <= G); if (hitS) close(i, P.side > 0 ? Math.min(S, b.o[i]) : Math.max(S, b.o[i]), "stop"); else if (hitG) close(i, P.side > 0 ? Math.max(G, b.o[i]) : Math.min(G, b.o[i]), "target"); }
      eq[i] = cash + (P ? P.side * (b.c[i] - P.px) * P.q - P.fee : 0);
    }
    const openT = P ? { side: P.side, t0: P.t, p0: P.px, i0: P.i, pnl: eq[b.n - 1] - cash } : null, W = T.filter((t) => t.pnl > 0), Q = T.filter((t) => t.pnl <= 0), s = (a) => a.reduce((x, t) => x + t.pnl, 0); let pk = cap, dd = 0; for (const e of eq) { if (e > pk) pk = e; dd = Math.max(dd, (pk - e) / pk); }
    // the middle 95% range of the average trade: if it crosses zero, luck could explain it
    const m = T.length ? T.reduce((x, t) => x + t.pct, 0) / T.length : 0, sd = T.length > 1 ? Math.sqrt(T.reduce((x, t) => x + (t.pct - m) ** 2, 0) / (T.length - 1)) : NaN, ci = T.length > 1 ? 1.96 * sd / Math.sqrt(T.length) : NaN, net = b.n ? eq[b.n - 1] - cap : 0;
    return { T, eq, open: openT, cap, net, netPct: 100 * net / cap, hold: b.n ? 100 * (b.c[b.n - 1] / b.o[0] - 1) : 0, n: T.length, won: W.length, win: T.length ? 100 * W.length / T.length : 0, pf: Q.length ? s(W) / Math.max(1e-9, -s(Q)) : W.length ? Infinity : 0, dd: 100 * dd, avg: m, ci, aw: W.length ? W.reduce((x, t) => x + t.pct, 0) / W.length : 0, al: Q.length ? Q.reduce((x, t) => x + t.pct, 0) / Q.length : 0, proven: T.length >= 100 && m - ci > 0 };
  }
  const LIB = [
    ["Moving average cross", "fast = ema(close, input(\"Fast\", 9))\nslow = ema(close, input(\"Slow\", 21))\nplot(fast, \"Fast\", green)\nplot(slow, \"Slow\", red)\nbuy(crossover(fast, slow))\nsell(crossunder(fast, slow))"],
    ["RSI dip buyer", "// buys when RSI climbs back over 30, sells at 60\npane()\nr = rsi(close, input(\"Length\", 14))\nplot(r, \"RSI\", purple)\nhline(30)\nhline(60)\nbuy(crossover(r, input(\"Buy over\", 30)))\nsell(crossover(r, input(\"Sell over\", 60)))"],
    ["Supertrend flip", "d = supertrend(input(\"Length\", 10), input(\"Width\", 3))\nbuy(d == 1 and d[1] == -1)\nsell(d == -1 and d[1] == 1)"],
    ["MACD cross", "pane()\nm = macd(12, 26, 9)\ns = macdsignal(12, 26, 9)\nhistogram(m - s, \"Gap\", teal)\nplot(m, \"MACD\", blue)\nplot(s, \"Signal\", orange)\nbuy(crossover(m, s))\nsell(crossunder(m, s))"],
    ["Bollinger bounce", "u = bbupper(20, 2)\nl = bblower(20, 2)\nm = sma(close, 20)\nplot(u, \"Upper\", blue)\nplot(m, \"Middle\", orange)\nplot(l, \"Lower\", blue)\nbuy(crossover(close, l))\nsell(crossover(close, m))"],
    ["Breakout (20 candle high)", "n = input(\"Candles\", 20)\nhi = highest(high, n)[1]\nlo = lowest(low, 10)[1]\nplot(hi, \"High\", green)\nplot(lo, \"Exit\", red)\nbuy(close > hi)\nsell(close < lo)"],
    ["Buy and sell both ways (EMA trend)", "f = ema(close, 20)\ns = ema(close, 50)\nplot(f, \"20\", green)\nplot(s, \"50\", red)\nbuy(crossover(f, s))\nshort(crossunder(f, s))"],
  ];
  return { run, parse, test, LIB, COL, Err };
})();
if (typeof module !== "undefined") module.exports = { Script };
