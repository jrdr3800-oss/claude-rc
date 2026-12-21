// DEMO DATA. Made up on the phone so the app can be looked at without a bot. Every screen shows a DEMO badge while this is on.
import type { Snapshot, Candle, Stats, Trade } from "./schema";
const base: Record<string, number> = { BTC: 44750, ETH: 1478, SOL: 57.3, XRP: 0.7515 };
const wob = (t: number, k: number) => Math.sin(t / 7000 + k) * 0.0009 + Math.sin(t / 2300 + k * 3) * 0.0004;
export function demoSnapshot(now = Date.now()): Snapshot {
  const close = Math.ceil(now / 900000) * 900, left = close - now / 1000;
  const coins = (["BTC", "ETH", "SOL", "XRP"] as const).map((c, i) => {
    const target = base[c], px = target * (1 + wob(now, i)), lean = Math.max(3, Math.min(97, Math.round(50 + ((px - target) / target) * 40000)));
    return { coin: c, on: true, spot: { price: +px.toFixed(c === "XRP" ? 4 : 2), bid: null, ask: null, asOfMs: now - 400 }, spotErr: null,
      market: { ticker: `DEMO-${c}`, yes: lean, no: 101 - lean, yb: lean - 2, nb: 99 - lean, closeAt: close, target, asOfMs: now - 700 }, marketErr: null,
      engine: { why: left > 420 ? "Too early. Oshi calls only from 7:00 to 3:00 left" : "Watching (demo)", atS: now / 1000 - 20, left } };
  });
  return { build: "demo", serverTimeMs: now, engine: { state: "running", beatS: now / 1000 - 20, ageS: 20, runs: 1234, paper: true, realArmed: false }, coins,
    open: [{ coin: "ETH", side: "UP", ask: 58, n: 10, p: 0.71, edge: 0.1, ticker: "DEMO-ETH", closeAt: close, ts: now / 1000 - 90, tier: "classic" }],
    today: { n: 14, won: 11, pnl: 9.42, perDollar: 0.12 }, real: { armed: false, auto: true, pend: false, n: 0, won: 0, pnl: 0, err: null } };
}
export function demoCandles(coin: string, now = Date.now()): Candle[] {
  const out: Candle[] = [], b = base[coin] ?? 100, i0 = ["BTC", "ETH", "SOL", "XRP"].indexOf(coin);
  for (let k = 120; k >= 0; k--) { const t = Math.floor(now / 60000) * 60 - k * 60, c = b * (1 + wob(t * 1000, i0) + Math.sin(k / 9) * 0.001); out.push({ t, o: c, h: c * 1.0004, l: c * 0.9996, c, v: 1 }); }
  return out;
}
export function demoTrades(now = Date.now()): Trade[] {
  return Array.from({ length: 12 }, (_, k) => { const won = k % 4 !== 1, ask = 48 + (k * 7) % 20; return { coin: ["BTC", "ETH", "SOL", "XRP"][k % 4], side: k % 3 ? "UP" : "DOWN", ask, n: 10, won, pnl: won ? +(10 * (100 - ask) / 100 * 0.6).toFixed(2) : -(10 * ask / 100), closeAt: Math.floor(now / 900000) * 900 - k * 900, ticker: "DEMO", tier: "classic", graded: "kalshi" }; });
}
const g = (n: number, won: number, pnl: number) => ({ n, won, pnl, perDollar: n ? +(pnl / n / 5).toFixed(3) : null });
export const demoStats = (): Stats => ({ build: "demo", serverTimeMs: Date.now(), all: g(120, 88, 61.2), today: g(14, 11, 9.42), week: g(70, 51, 33.1),
  byCoin: { BTC: g(30, 22, 15), ETH: g(31, 23, 18.2), SOL: g(29, 21, 12), XRP: g(30, 22, 16) }, byBand: { "40-49": g(20, 12, 4), "50-59": g(50, 37, 30), "60-69": g(50, 39, 27.2) },
  byLeft: { "3-4 min": g(40, 30, 22), "4-5.5 min": g(50, 36, 25), "5.5-7 min": g(30, 22, 14.2) }, bySettle: { kalshi: g(118, 87, 60), other: g(2, 1, 1.2) }, byVersion: {},
  honest: { rawPaper: g(60, 44, 30), quoteValidatedEntry: g(41, 28, 9), quoteGone: g(19, 16, 21), unchecked: 60, note: "Demo numbers." } });
