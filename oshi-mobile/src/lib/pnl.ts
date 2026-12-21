// Kalshi maths, the same formulas the engine uses. Prices in cents (1-99), money in dollars.
export const feeUsd = (n: number, cents: number) => { const p = cents / 100; return Math.ceil(0.07 * n * p * (1 - p) * 100 - 1e-9) / 100; };
// buy n at `buy`¢, held to the end: won → $1 each
export const heldPnl = (n: number, buy: number, won: boolean) => +((won ? n : 0) - (n * buy) / 100 - feeUsd(n, buy)).toFixed(2);
// buy n at `buy`¢, sold early at `sell`¢ (fees both ways)
export const cashOutPnl = (n: number, buy: number, sell: number) => +((n * (sell - buy)) / 100 - feeUsd(n, buy) - feeUsd(n, sell)).toFixed(2);
// market's UP chance from its two prices (mid of yes ask and 100 - no ask)
export const upChance = (yes: number | null, no: number | null) => {
  if (yes == null && no == null) return null; if (yes == null) return 100 - (no as number); if (no == null) return yes;
  return Math.max(0, Math.min(100, (yes + (100 - no)) / 2));
};
