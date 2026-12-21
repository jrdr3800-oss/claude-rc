// Talks to one Oshi worker (6.1+). Every call has a timeout and a clear error; nothing is retried silently here.
import { z } from "zod";
import * as S from "./schema";
export class ApiError extends Error { constructor(msg: string, public code: string, public status = 0) { super(msg); } }
export const cleanUrl = (u: string) => { let x = u.trim().replace(/\/+$/, ""); if (x && !/^https?:\/\//i.test(x)) x = "https://" + x; return x; };
const hdrs = (opt: { tok?: string; body?: unknown }) => { const h: Record<string, string> = { accept: "application/json" };
  if (opt.body) h["content-type"] = "application/json"; if (opt.tok) h["x-oshi-tok"] = opt.tok; return h; };
async function call<T>(base: string, path: string, schema: z.ZodType<T>, opt: { tok?: string; body?: unknown; ms?: number } = {}): Promise<T> {
  const ac = new AbortController(), to = setTimeout(() => ac.abort(), opt.ms ?? 8000);
  let r: Response;
  try {
    r = await fetch(base + "/api/v1/" + path, { method: opt.body ? "POST" : "GET", signal: ac.signal,
      headers: hdrs(opt),
      body: opt.body ? JSON.stringify(opt.body) : undefined });
  } catch (e: any) { throw new ApiError(e?.name === "AbortError" ? "The bot took too long to answer." : "Can't reach the bot. Check your connection.", "network"); }
  finally { clearTimeout(to); }
  let j: any = null; try { j = await r.json(); } catch {}
  if (r.status === 404 && !j?.code) throw new ApiError("This worker doesn't have the app API. Deploy Oshi 6.1 to it.", "old_build", 404);
  if (!r.ok) throw new ApiError(j?.error || "The bot answered with error " + r.status + ".", j?.code || "http", r.status);
  const p = schema.safeParse(j);
  if (!p.success) throw new ApiError("The bot sent data this app doesn't understand. Update the app or the worker.", "schema", r.status);
  return p.data;
}
export const api = {
  health: (b: string) => call(b, "health", z.object({ ok: z.literal(true), build: z.string(), serverTimeMs: z.number() }), { ms: 6000 }),
  pair: (b: string, pin: string, name: string) => call(b, "pair", S.Pair, { body: { pin, name } }),
  snapshot: (b: string, tok: string) => call(b, "snapshot", S.Snapshot, { tok }),
  candles: (b: string, tok: string, coin: string, tf: number) => call(b, `candles?coin=${coin}&tf=${tf}`, S.Candles, { tok }),
  trades: (b: string, tok: string, mode: "paper" | "real", before?: number | null) => call(b, `trades?mode=${mode}&limit=50${before ? "&before=" + before : ""}`, S.Trades, { tok }),
  stats: (b: string, tok: string) => call(b, "stats", S.Stats, { tok }),
};
