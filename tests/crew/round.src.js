// ---- this round: the lines and the read, ready at the start of every 15 minutes ----
// hi/lo = the closest 15m high above and low below that price hasn't passed since. Set from candles that finished before the round, so they stay put all round
function rdLines(k) {
  const n = k.length; if (n < 20) return { hi: null, lo: null };
  const C = k[n - 1].c, u = k.slice(-20).reduce((a, x) => a + x.h - x.l, 0) / 20; if (!(u > 0)) return { hi: null, lo: null };
  let hi = null, lo = null, mh = Math.max(k[n - 1].h, k[n - 2].h), ml = Math.min(k[n - 1].l, k[n - 2].l);
  for (let i = n - 3; i >= 2 && (hi == null || lo == null); i--) {
    const x = k[i];
    if (hi == null && x.h >= mh && x.h >= k[i - 1].h && x.h >= k[i - 2].h && x.h - C >= 0.25 * u) hi = x.h;
    if (lo == null && x.l <= ml && x.l <= k[i - 1].l && x.l <= k[i - 2].l && C - x.l >= 0.25 * u) lo = x.l;
    mh = Math.max(mh, x.h); ml = Math.min(ml, x.l);
  }
  return { hi, lo };
}
// which way a chart has been going: its last 4 finished candles against how big its candles usually are
function rdWay(k) { const n = k.length; if (n < 20) return null; const u = k.slice(-20).reduce((a, x) => a + x.h - x.l, 0) / 20, m = k[n - 1].c - k[n - 5].c; return !(u > 0) ? null : m > u ? 1 : m < -u ? -1 : 0; }
async function roundView() {
  const now = Date.now() / 1000, T = Math.floor(now / 900) * 900, soon = now - T < 60, coins = {};
  await Promise.all(COINS.map(async (c) => {
    const [m, f, q, h] = await Promise.all([[60, 8000], [300, 20000], [900, soon ? 3000 : 30000], [3600, 60000]].map(([g, ms]) => tk1(c, g, ms).then((k) => { const z = k.filter((x) => x.t + g <= now); return z.length && now - z[z.length - 1].t < g * 2 + 120 ? z : null; }).catch(() => null)));
    const o = { hi: null, lo: null, w: [h, q, f, m].map((k) => k && rdWay(k)), u: m && m.length > 19 ? m.slice(-20).reduce((a, x) => a + x.h - x.l, 0) / 20 : null, wait: 1 }, b = q && q.filter((x) => x.t < T);
    if (b && b.length && (b[b.length - 1].t === T - 900 || now - T > 90)) { Object.assign(o, rdLines(b.slice(-96))); o.wait = 0; } // the last 24 hours, only candles from before this round
    const r = m ? m.filter((x) => x.t >= T) : []; // 2 = closed past the line, 1 = touched it, 0 = not yet
    o.hs = o.hi == null || !r.length ? 0 : r[r.length - 1].c > o.hi ? 2 : r.some((x) => x.h >= o.hi) ? 1 : 0; o.ls = o.lo == null || !r.length ? 0 : r[r.length - 1].c < o.lo ? 2 : r.some((x) => x.l <= o.lo) ? 1 : 0;
    coins[c] = m || f || q || h ? o : null;
  }));
  return { t: now, T, coins };
}
