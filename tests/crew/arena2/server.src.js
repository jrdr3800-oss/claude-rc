// ---- Oshi Arena 2's own app, at /arena2: the crew app's layout with its own look. It only reads Arena 2 (service binding ARENA2 -> btc). Nothing here can change or trade anything.
const A2BD = ["proven", "strong", "ok", "weak", "bench", "new", "off"], a2r = (x) => Math.round((+x || 0) * 100) / 100;
const a2Get = (env) => cached("a2s", 8000, 120000, async () => { const r = await bindOf(env, "ARENA2").fetch("https://arena/api/state", { headers: { accept: "application/json" }, ...lim(9000) }); if (!r.ok) throw new Error("arena 2 " + r.status); const s = await r.json(); if (!Array.isArray(s.rows) || !s.coins) throw new Error("not arena 2"); return a2Slim(s); });
// her page sends about 1 MB every time. This keeps the totals small and the details one strategy at a time
function a2Slim(s) {
  const now = +s.now || Date.now() / 1000, CN2 = {}, F = {}, bets = {}, L = {}, D = new Map(), cl = (t) => Math.ceil((t + 1) / 900) * 900; let n = 0, w = 0, tot = 0, best = null;
  for (const [k, v] of Object.entries(s.fam || {})) F[k] = { name: String(v), live: 0, n: 0, w: 0, tot: 0 };
  for (const c of COINS) { const q = s.coins[c] || {}, cs = q.cs || {}, rd = q.rd || {}; CN2[c] = { n: 0, w: 0, tot: 0, up: 0, dn: 0, ua: 0, da: 0, cl: 0, pv: 0, tr: 0, bn: 0, on: cs.on ? 1 : 0, stake: +cs.stake || 0, bench: +cs.bench || 0, hora: rd.pu ?? null, rc: +rd.close || 0, ht: +rd.t || 0 }; bets[c] = new Map(); L[c] = null; }
  const B = (c, t, k) => { if (!(now - t < 3600)) return; const m = Math.floor(t / 60) * 60 + "|" + k; bets[c].set(m, (bets[c].get(m) || 0) + 1); };
  const rows = s.rows.filter((r) => r && r.c && r.id).map((r) => {
    n += +r.n || 0; w += +r.w || 0; tot += +r.tot || 0; const f = F[r.f] || (F[r.f] = { name: String(r.f), live: 0, n: 0, w: 0, tot: 0 }); f.live++; f.n += +r.n || 0; f.w += +r.w || 0; f.tot += +r.tot || 0;
    const open = (r.open || []).filter((o) => CN2[o.coin]), last = (r.last || []).filter((o) => CN2[o.coin]);
    for (const o of open) { const x = CN2[o.coin], u = o.side === "YES"; B(o.coin, o.t, u ? "U" : "D"); if (!(o.close > now)) continue; x.cl = Math.max(x.cl, o.close); if (u) { x.up++; x.ua += +o.ask || 0; } else { x.dn++; x.da += +o.ask || 0; } }
    for (const o of last) { B(o.coin, o.t, o.side === "YES" ? "U" : "D"); if (o.e) B(o.coin, o.e, "S"); const z = cl(o.t); if (z <= now) { let g = L[o.coin]; if (!g || z > g.cl) g = L[o.coin] = { cl: z, n: 0, w: 0, pnl: 0, up: 0 }; if (z === g.cl) { g.n++; g.pnl += +o.pnl || 0; if (o.pnl > 0) g.w++; if (o.side === "YES") g.up++; } } }
    D.set(r.id, { id: r.id, name: r.name, f: r.f, desc: r.desc, gen: r.gen, open: open.map((o) => [o.coin, o.side === "YES" ? "UP" : "DOWN", o.ask, o.fair, o.t, o.close]), last: last.map((o) => [o.t, o.coin, o.side === "YES" ? "UP" : "DOWN", o.ask, o.how, a2r(o.pnl)]), eq: Object.fromEntries(COINS.map((c) => [c, (r.c[c] || {}).eq || []])) });
    return [r.id, r.f, r.name, +r.gen || 1, r.n, r.w, a2r(r.tot), open.length, COINS.map((c) => { const y = r.c[c] || { off: 1 }, x = CN2[c]; x.n += +y.n || 0; x.w += +y.w || 0; x.tot += +y.tot || 0; if (y.badge === "proven") x.pv++; if (y.bench) x.bn++; const t = y.trial != null && y.trial !== "P" && y.trial !== "F" ? +y.trial : null; if (t != null) x.tr++;
      if (!y.off && y.n >= 10 && (!best || y.tot > best.tot)) best = { name: r.name, coin: c, n: y.n, w: y.w, tot: a2r(y.tot) };
      return [y.n || 0, y.w || 0, a2r(y.tot), +y.roi || 0, y.off ? 6 : Math.max(0, A2BD.indexOf(y.badge)), y.trial === "F" ? "F" : t]; })];
  });
  const e = s.evo || {}, G = (e.grave || []).map((g) => [g.name, g.f, g.n, g.w, a2r(g.tot), String(g.why || ""), +g.died || 0, (g.by || []).map((y) => [y[0], y[1], a2r(y[2])])]), fl = s.last && s.last.fail;
  for (const x of [...Object.values(CN2), ...Object.values(F)]) x.tot = a2r(x.tot);
  return { board: { rows, G }, D, sum: { real: s.real ? 1 : 0, pN: +e.proofN || (s.real ? 150 : 30), fills: +s.fills || 0, miss: +s.miss || 0, beat: +s.beat || 0, build: String(s.build || ""), since: +s.since || 0, n, w, tot: a2r(tot), all: a2r(tot + G.reduce((a, g) => a + g[4], 0)), live: rows.length, tried: +e.tried || rows.length, born: +e.born || 0, out: +e.out || 0, fail: fl && s.last.ready < 4 ? String(fl.who || "") : "", best, C: CN2, F, last: L, bets: Object.fromEntries(COINS.map((c) => [c, [...bets[c]].map(([k, v]) => [+k.split("|")[0], k.split("|")[1], v]).sort((a, b) => a[0] - b[0])])) } };
}
// its paper total, written down every 15 minutes by this Worker's own timer, because Arena 2 itself keeps no daily score. d[day] = [start $, start trades, start wins, now $, trades, wins, first look]
const a2Day = (t) => DAY.format(t * 1000);
async function a2Hist(env) {
  const kv = labKV(env); if (!kv || !bindOf(env, "ARENA2") || Math.floor(Date.now() / 60000) % 15 !== 1) return; const s = (await a2Get(env)).sum, now = Date.now() / 1000; if (!(now - s.beat < 300)) return;
  let h = null; try { h = JSON.parse(await kv.get("a2:hist")); } catch (e) { return; } // storage hiccup: never start over from nothing
  if (h && h.d && s.real && !h.real) { await kv.put("a2:histold", JSON.stringify(h)); h = null; } // Arena 2 3.0 started its scores over at $0: the old days are kept apart
  if (!h || !h.d) h = { d: {}, c: [], t: 0, real: s.real }; const k = a2Day(now), x = h.d[k], p = h.last; if (!x) { h.d[k] = p && now - h.t < 1800 ? [p[0], p[1], p[2], s.all, s.n, s.w, h.t] : [s.all, s.n, s.w, s.all, s.n, s.w, now]; h.c = []; } else { x[3] = s.all; x[4] = s.n; x[5] = s.w; }
  h.last = [s.all, s.n, s.w]; h.t = now; h.c.push(a2r(s.all - h.d[k][0])); h.c = h.c.slice(-100); const K = Object.keys(h.d); for (const o of K.slice(0, Math.max(0, K.length - 30))) delete h.d[o]; await kv.put("a2:hist", JSON.stringify(h));
}
async function a2Api(env, u) {
  if (!bindOf(env, "ARENA2")) return json({ error: "setup" }, 503); const p = u.pathname, s = await a2Get(env);
  if (p === "/api/a2/board") return json({ now: Date.now() / 1000, ...s.board });
  if (p === "/api/a2/one") { const x = s.D.get(u.searchParams.get("id") || ""); return x ? json(x) : json({ error: "not found" }, 404); }
  if (p !== "/api/a2") return json({ error: "not found" }, 404);
  const now = Date.now() / 1000, kv = labKV(env), h = kv ? await Promise.race([cached("a2h", 60000, 900000, async () => JSON.parse(await kv.get("a2:hist")) || {}), new Promise((r) => setTimeout(r, 1200, null))]).then((x) => x && s.sum.real && !x.real ? null : x).catch(() => null) : null, d = h && h.d && h.d[a2Day(now)], S = s.sum;
  return json({ now, late: !(now - S.beat < 300), ...S, day: d ? { pnl: a2r(S.all - d[0]), n: S.n - d[1], w: S.w - d[2], from: d[6], curve: [...h.c, a2r(S.all - d[0])] } : null, days: h && h.d ? Object.entries(h.d).slice(-14).reverse().map(([k, x]) => [k, a2r(x[3] - x[0]), x[4] - x[1], x[6]]) : [] });
}
// the same page and the same chart as the crew app, in Arena 2's own colors. Every change must fit exactly once, and the tests check that
const A2C = __A2COLORS__, A2CX = new RegExp(Object.keys(A2C).map((k) => k.replace(/[()#]/g, "\\$&")).join("|"), "gi"), a2Paint = (h) => h.replace(A2CX, (m) => A2C[m.toLowerCase()] || m);
const A2P = __A2PATCH__, A2JS = __A2JS__, A2CSS = __A2CSS__, A2CH = __A2CHART__; let A2PG = null, A2CP = null;
const a2Page = () => { if (A2PG) return A2PG; let h = a2Paint(PAGE); for (const [a, b] of A2P) { const i = h.indexOf(a); if (i < 0 || h.indexOf(a, i + 1) >= 0) throw new Error("arena page: " + a.slice(0, 60)); h = h.slice(0, i) + b + h.slice(i + a.length); } return A2PG = h.replace("</style></head>", () => A2CSS + "</style></head>").replace("{render();if(GO.length)", () => A2JS + "\n{render();if(GO.length)"); };
const a2Chart = (h) => { if (A2CP && A2CP[0] === h) return A2CP[1]; const v = a2Paint(h).replace(/<\/body>(?![\s\S]*<\/body>)/i, () => A2CH + "</body>"); A2CP = [h, v]; return v; };
const a2Man = { name: "Oshi Arena 2", short_name: "Arena 2", id: "/arena2", start_url: "/arena2", scope: "/", display: "standalone", background_color: "#0B0705", theme_color: "#0B0705", icons: [{ src: "/arena2.png", sizes: "180x180", type: "image/png" }] };
