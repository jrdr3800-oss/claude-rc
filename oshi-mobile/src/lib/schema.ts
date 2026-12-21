// The shapes the Oshi 6.1 engine sends (API v1). Anything that doesn't match is rejected, never shown as if it were real.
import { z } from "zod";
const num = z.number();
export const Market = z.object({ ticker: z.string(), yes: num.nullable(), no: num.nullable(), yb: num.nullable(), nb: num.nullable(), closeAt: num, target: num.nullable(), asOfMs: num });
export const Spot = z.object({ price: num, bid: num.nullable(), ask: num.nullable(), asOfMs: num });
export const Coin = z.object({
  coin: z.enum(["BTC", "ETH", "SOL", "XRP"]), market: Market.nullable(), marketErr: z.string().nullable(), spot: Spot.nullable(), spotErr: z.string().nullable(),
  engine: z.object({ why: z.string().nullable(), atS: num.nullable(), left: num.nullable() }).nullable(), on: z.union([z.boolean(), z.literal("test")]).nullable().optional(),
});
export const Group = z.object({ n: num, won: num, pnl: num, perDollar: num.nullable() });
export const Open = z.object({ coin: z.string(), side: z.string(), ask: num, n: num, p: num.optional(), edge: num.optional(), ticker: z.string(), closeAt: num, ts: num, tier: z.string().nullable().optional() });
export const Snapshot = z.object({
  build: z.string(), serverTimeMs: num,
  engine: z.object({ state: z.enum(["never", "stopped", "late", "running"]), beatS: num.nullable(), ageS: num.nullable(), runs: num, paper: z.boolean(), realArmed: z.boolean() }),
  coins: z.array(Coin), open: z.array(Open), today: Group,
  real: z.object({ armed: z.boolean(), auto: z.boolean(), pend: z.boolean(), n: num, won: num, pnl: num, err: z.any().nullable() }),
});
export const Candle = z.object({ t: num, o: num, h: num, l: num, c: num, v: num });
export const Candles = z.object({ coin: z.string(), tf: num, candles: z.array(Candle), asOfMs: num });
export const Trade = z.object({ coin: z.string(), side: z.string().optional(), ask: num.optional(), n: num.optional(), pnl: num.nullable().optional(), won: z.boolean().optional(), ticker: z.string().optional(), closeAt: num.optional(), ts: num.optional(), tier: z.string().nullable().optional(), graded: z.string().optional(), sold: z.any().optional(), hf: z.any().optional() }).passthrough();
export const Trades = z.object({ mode: z.enum(["paper", "real"]), items: z.array(Trade), nextBefore: num.nullable() });
const Groups = z.record(z.string(), Group);
export const Stats = z.object({ build: z.string(), serverTimeMs: num, all: Group, today: Group, week: Group, byCoin: Groups, byBand: Groups, byLeft: Groups, bySettle: Groups, byVersion: Groups,
  honest: z.object({ rawPaper: Group, quoteValidatedEntry: Group, quoteGone: Group, unchecked: num, note: z.string() }) });
export const Pair = z.object({ ok: z.literal(true), token: z.string().min(32), expMs: num, build: z.string() });
export type Snapshot = z.infer<typeof Snapshot>; export type Coin = z.infer<typeof Coin>; export type Group = z.infer<typeof Group>;
export type Candle = z.infer<typeof Candle>; export type Trade = z.infer<typeof Trade>; export type Stats = z.infer<typeof Stats>;
