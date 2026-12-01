// =====================================================================================
//  MEME HUNTER AI — Cloudflare Worker edition (paper trading only)
//  Runs every minute via a Cron Trigger, stores everything in D1, serves a phone dashboard.
//
//  Setup (all from dash.cloudflare.com — see cloudflare/README.md):
//    1. Create a Worker, paste this whole file, Deploy.
//    2. Create a D1 database and bind it to the Worker as  DB
//    3. Add a Cron Trigger:  * * * * *
//    4. (Recommended) add a secret ACCESS_KEY, then open  https://<worker-url>/?key=<ACCESS_KEY>
//
//  Optional variables: SOLANA_RPC_URL (e.g. a free Helius URL), SETTINGS (JSON overrides).
//  Not financial advice. Live trading is intentionally NOT implemented.
// =====================================================================================

const USDC = "EPjFWdd5AufqSSqeM2qJxB4fTB1vHbuyTbYf7hqx8f1v";
const SOL = "So11111111111111111111111111111111111111112";
const INFRA_OWNERS = new Set([
  "5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1", // Raydium AMM v4 authority
  "GpMZbSM2GgvTKHJirzeGfMFoaZ8UR2X7F4v8vHTvxFbL", // Raydium CPMM authority
  "1nc1nerator11111111111111111111111111111111", // burn
]);
const W = ["m5", "h1", "h6", "h24"];

const DEFAULTS = {
  risk: {
    startingCapital: 1000, maxTradeUsd: 50, maxTradePctCapital: 0.05, maxOpenPositions: 5,
    maxDailyLossUsd: 100, maxConsecutiveLosses: 5, maxDrawdownPct: 0.25, minLiquidityUsd: 25000,
    maxPositionPctOfLiquidity: 0.01, maxRoundTripCostPct: 6, minRewardToRisk: 1.5,
  },
  safety: {
    requireMintRevoked: true, requireFreezeRevoked: true, maxTop10Pct: 35, maxSingleHolderPct: 10,
    minPairAgeMin: 5, minLiqToMcap: 0.03, maxTransferFeeBps: 100,
    bannedExtensions: ["permanentDelegate", "nonTransferable", "transferHook", "defaultAccountState", "pausable"],
  },
  exits: {
    stopLossPct: 8, takeProfit: [[15, 0.33], [30, 0.33], [60, 1.0]], trailActivatePct: 12, trailDistancePct: 8,
    maxHoldMin: 90, staleMomentumMin: 25, emergencyLiqDropPct: 30,
  },
  engine: {
    minScore: 65, networkFeeUsd: 0.01, watchlistSize: 120, securityTtlMin: 30,
    maxSecurityChecksPerRun: 5, maxEntryQuotesPerRun: 4, subrequestBudget: 45, slippageBps: 300,
    historyPoints: 60, maxTrackedTokens: 80, decisionsKeepDays: 14, eventsKeep: 300,
    lockSeconds: 55, d1DailyWriteLimit: 100000, exitQuoteStaleMin: 5, jupiterMinGapMs: null,
  },
};
const SCHEMA_VERSION = 2;

const DEX = (env) => env.DEXSCREENER_BASE || "https://api.dexscreener.com";
// lite-api.jup.ag (keyless) was retired by Jupiter; api.jup.ag takes an optional free key from portal.jup.ag.
const JUP = (env) => env.JUPITER_BASE || "https://api.jup.ag";
const RPC = (env) => env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";

function settings(env) {
  const s = structuredClone(DEFAULTS);
  if (env.SETTINGS) {
    const o = JSON.parse(env.SETTINGS);
    for (const k of Object.keys(o)) Object.assign(s[k], o[k]);
  }
  return s;
}

// ------------------------------------------------------------------ http with subrequest budget
class HttpError extends Error {
  constructor(status, url, body) { super(`HTTP ${status} ${url.split("?")[0]}${body ? ": " + body.slice(0, 160) : ""}`); this.status = status; this.body = body || ""; }
}
class BudgetError extends Error { constructor() { super("subrequest budget exhausted"); } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Every outside call goes through here: it enforces the per-run budget and records each source's health.
class Net {
  constructor(budget, health, env) { this.left = budget; this.used = 0; this.health = health; this.env = env; this.lastJup = 0; }
  mark(src, ok, msg) {
    const h = (this.health[src] ||= { calls: 0, fails: 0 });
    h.calls++;
    if (ok) { h.ok = Date.now(); h.fails = 0; } else { h.err = Date.now(); h.fails++; h.msg = String(msg).slice(0, 200); }
  }
  async json(url, init, src = "other") {
    if (this.left <= 0) throw new BudgetError();
    this.left--; this.used++;
    const headers = { accept: "application/json", "content-type": "application/json", ...(init?.headers || {}) };
    if (src.startsWith("jupiter")) {
      if (this.env.JUPITER_API_KEY) headers["x-api-key"] = this.env.JUPITER_API_KEY;
      const gap = this.gapMs ?? (this.env.JUPITER_API_KEY ? 1050 : 2100); // free key ≈ 1 req/s; keyless is slower still
      const wait = this.lastJup + gap - Date.now();
      if (wait > 0) await sleep(wait);
      this.lastJup = Date.now();
    }
    let r;
    try { r = await fetch(url, { ...init, headers }); }
    catch (e) { this.mark(src, false, e.message); throw e; }
    if (!r.ok) {
      const body = await r.text().catch(() => "");
      const err = new HttpError(r.status, url, body);
      // a "no route" answer is the source working correctly, not an outage
      this.mark(src, isNoRoute(err), err.message);
      throw err;
    }
    try { const j = await r.json(); this.mark(src, true); return j; }
    catch (e) { this.mark(src, false, "bad JSON"); throw e; }
  }
  async rpc(env, method, params) {
    const r = await this.json(RPC(env), { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }, "solana_rpc");
    if (r.error) { this.mark("solana_rpc", false, `${method}: ${JSON.stringify(r.error)}`); throw new Error(`RPC ${method}: ${JSON.stringify(r.error)}`); }
    return r.result;
  }
}
const NO_ROUTE_RE = /COULD_NOT_FIND_ANY_ROUTE|NO_ROUTES_FOUND|TOKEN_NOT_TRADABLE|not tradable|no route/i;
const isNoRoute = (e) => e instanceof HttpError && [400, 404, 422].includes(e.status) && NO_ROUTE_RE.test(e.body);

// ------------------------------------------------------------------ data sources
const num = (x) => (Number.isFinite(+x) ? +x : 0);

function parsePair(p, now) {
  const b = p.baseToken || {};
  if (!b.address || !p.priceUsd) return null;
  const t = p.txns || {};
  const o = (src) => Object.fromEntries(W.map((w) => [w, num((src || {})[w])]));
  return {
    token: b.address, symbol: b.symbol || "?", pair: p.pairAddress || "", dex: p.dexId || "",
    price: num(p.priceUsd), liq: num(p.liquidity?.usd), mcap: num(p.marketCap || p.fdv),
    created: num(p.pairCreatedAt), volume: o(p.volume), change: o(p.priceChange),
    buys: Object.fromEntries(W.map((w) => [w, num(t[w]?.buys)])),
    sells: Object.fromEntries(W.map((w) => [w, num(t[w]?.sells)])),
    ageMin: p.pairCreatedAt ? Math.max(0, (now - p.pairCreatedAt) / 60000) : Infinity,
  };
}

async function discover(net, env) {
  const found = [];
  for (const path of ["/token-profiles/latest/v1", "/token-boosts/latest/v1", "/token-boosts/top/v1"]) {
    try {
      for (const r of await net.json(DEX(env) + path, undefined, "dexscreener")) if (r.chainId === "solana" && r.tokenAddress) found.push(r.tokenAddress);
    } catch (e) { if (e instanceof BudgetError) throw e; /* one feed failing is fine; health records it */ }
  }
  return found;
}

async function snapshots(net, env, addrs, now) {
  const best = {};
  for (let i = 0; i < addrs.length; i += 30) {
    let pairs = [];
    try { pairs = await net.json(`${DEX(env)}/tokens/v1/solana/${addrs.slice(i, i + 30).join(",")}`, undefined, "dexscreener"); }
    catch (e) { if (e instanceof BudgetError) throw e; continue; }
    for (const p of pairs || []) {
      const s = parsePair(p, now);
      if (s && (!best[s.token] || s.liq > best[s.token].liq)) best[s.token] = s;
    }
  }
  return best;
}

// Returns { state: "ok", r } | { state: "no_route", why } | { state: "unavailable", why }.
// Only "no_route" is evidence about the token. "unavailable" means OUR data source failed.
async function jupQuote(net, env, s, inMint, outMint, rawAmount) {
  const q = new URLSearchParams({ inputMint: inMint, outputMint: outMint, amount: rawAmount,
    slippageBps: String(s.engine.slippageBps), restrictIntermediateTokens: "true" });
  try {
    const r = await net.json(`${JUP(env)}/swap/v1/quote?${q}`, undefined, "jupiter_quote");
    return r && r.outAmount ? { state: "ok", r } : { state: "unavailable", why: "empty quote" };
  } catch (e) {
    if (e instanceof BudgetError) throw e;
    return isNoRoute(e) ? { state: "no_route", why: e.message } : { state: "unavailable", why: e.message };
  }
}
const rawUnits = (x) => BigInt(Math.max(0, Math.floor(x))).toString();

async function buyQuote(net, env, s, snap, dec, usd) {
  const { state, r } = await jupQuote(net, env, s, USDC, snap.token, rawUnits(usd * 1e6));
  if (state !== "ok") return { ok: false, state, tokens: 0, valueUsd: 0, impact: 100 };
  const tokens = Number(r.outAmount) / 10 ** dec;
  return { ok: true, state, tokens, valueUsd: tokens * snap.price, impact: num(r.priceImpactPct) * 100 };
}
async function sellQuote(net, env, s, snap, dec, tokens) {
  const { state, r } = await jupQuote(net, env, s, snap.token, USDC, rawUnits(tokens * 10 ** dec));
  if (state !== "ok") return { ok: false, state, usd: 0, impact: 100 };
  return { ok: true, state, usd: Number(r.outAmount) / 1e6, impact: num(r.priceImpactPct) * 100 };
}

async function onchainFacts(net, env, s, snap) {
  const acct = (await net.rpc(env, "getAccountInfo", [snap.token, { encoding: "jsonParsed" }])).value;
  if (!acct) throw new Error("mint not found");
  const info = acct.data.parsed.info;
  const largest = (await net.rpc(env, "getTokenLargestAccounts", [snap.token])).value || [];
  let owners = [];
  if (largest.length) {
    const multi = (await net.rpc(env, "getMultipleAccounts", [largest.map((a) => a.address), { encoding: "jsonParsed" }])).value || [];
    owners = multi.map((m) => m?.data?.parsed?.info?.owner || null);
  }
  const facts = {
    decimals: info.decimals, supply: Number(info.supply), mint: info.mintAuthority || null, freeze: info.freezeAuthority || null,
    extensions: (info.extensions || []).map((e) => ({ name: e.extension, state: e.state || {} })),
    holders: largest.map((a, i) => ({ owner: owners[i], amount: Number(a.amount) })),
  };
  const probe = await sellQuote(net, env, s, snap, facts.decimals, 10 / snap.price);
  // true = sellable, false = Jupiter says no route, null = could not check (source down) — never buried for null
  facts.sellOk = probe.state === "ok" ? true : probe.state === "no_route" ? false : null;
  return facts;
}

// ------------------------------------------------------------------ security engine
function security(snap, f, cfg) {
  const fails = [], warns = [];
  let score = 100;
  if (f.mint) { (cfg.requireMintRevoked ? fails : warns).push("mint authority NOT revoked"); score -= 40; }
  if (f.freeze) { (cfg.requireFreezeRevoked ? fails : warns).push("freeze authority NOT revoked"); score -= 40; }
  for (const e of f.extensions || []) {
    if (cfg.bannedExtensions.includes(e.name)) { fails.push(`dangerous Token-2022 extension: ${e.name}`); score -= 40; }
    else if (e.name === "transferFeeConfig") {
      const bps = num(e.state?.newerTransferFee?.transferFeeBasisPoints);
      if (bps > cfg.maxTransferFeeBps) { fails.push(`transfer tax ${bps / 100}%`); score -= 30; }
      else if (bps) warns.push(`transfer tax ${bps / 100}%`);
    }
  }
  if (snap.mcap > 0 && snap.liq / snap.mcap < cfg.minLiqToMcap) { fails.push(`liquidity only ${(100 * snap.liq / snap.mcap).toFixed(1)}% of market cap`); score -= 25; }
  const infra = new Set([...INFRA_OWNERS, snap.pair]);
  const amounts = f.holders.filter((h) => !infra.has(h.owner)).map((h) => h.amount).sort((a, b) => b - a);
  const pct = (a) => (f.supply ? (100 * a) / f.supply : 0);
  const top1 = pct(amounts[0] || 0), top10 = pct(amounts.slice(0, 10).reduce((a, b) => a + b, 0));
  if (top1 > cfg.maxSingleHolderPct) { fails.push(`one wallet holds ${top1.toFixed(1)}%`); score -= 30; }
  if (top10 > cfg.maxTop10Pct) { fails.push(`top-10 wallets hold ${top10.toFixed(1)}%`); score -= 25; }
  else if (top10 > cfg.maxTop10Pct * 0.7) { warns.push(`top-10 hold ${top10.toFixed(1)}%`); score -= 10; }
  if (f.sellOk === false) { fails.push("no executable SELL route (possible honeypot)"); score = 0; }
  else if (f.sellOk !== true) { fails.push("sell route unverified: quote source unavailable"); score = Math.min(score, 50); }
  if (snap.buys.h1 > 30 && snap.sells.h1 === 0) { fails.push("buys but zero sells in 1h (honeypot pattern)"); score -= 50; }
  if (snap.ageMin < cfg.minPairAgeMin) fails.push(`pair only ${snap.ageMin.toFixed(1)} min old`);
  return { passed: !fails.length, score: Math.max(0, Math.min(100, score)), fails, warns, top1, top10 };
}
const TRANSIENT = ["pair only", "liquidity only", "sell route unverified"];

// ------------------------------------------------------------------ market intelligence
function flowOf(s) {
  const b5 = s.buys.m5, s5 = s.sells.m5, b1 = s.buys.h1, s1 = s.sells.h1;
  const avg5 = s.volume.h1 / 12;
  return {
    buyRatioM5: b5 / Math.max(b5 + s5, 1), buyRatioH1: b1 / Math.max(b1 + s1, 1),
    volAccel: avg5 ? s.volume.m5 / avg5 : 0,
  };
}
function ema(v, n) { if (!v.length) return 0; const k = 2 / (n + 1); let e = v[0]; for (const x of v.slice(1)) e = x * k + e * (1 - k); return e; }
function structure(prices) {
  const o = { samples: prices.length, trendUp: false, breakout: false, nearHigh: false, ddFromHigh: 0, higherLows: false };
  if (prices.length < 6) return o;
  const p = prices.at(-1), prior = prices.slice(-31, -1), hi = Math.max(...prior);
  const ef = ema(prices.slice(-30), 9), es = ema(prices.slice(-60), 21);
  o.trendUp = p > ef && ef > es; o.breakout = p > hi * 1.01; o.nearHigh = p > hi * 0.97;
  o.ddFromHigh = (1 - p / Math.max(...prices)) * 100;
  const seg = prices.slice(-30), third = Math.max(Math.floor(seg.length / 3), 1);
  const lows = [0, 1, 2].map((i) => Math.min(...seg.slice(i * third, (i + 1) * third)));
  o.higherLows = seg.length >= 9 && lows[0] < lows[1] && lows[1] < lows[2];
  return o;
}
const liqTrend = (h) => (h.length > 1 && h[0].liq ? (h.at(-1).liq / h[0].liq - 1) * 100 : 0);
function regimeOf(solChangeH1, snaps) {
  const breadth = snaps.filter((s) => s.change.h1 > 0).length / Math.max(snaps.length, 1);
  if (solChangeH1 <= -4) return "panic";
  if (solChangeH1 >= 2 && breadth > 0.55) return "strong_bull";
  if (solChangeH1 <= -1.5 || breadth < 0.3) return "bearish";
  return breadth > 0.5 ? "weak_bull" : "sideways";
}
const REGIME_MULT = { strong_bull: 1, weak_bull: 0.75, sideways: 0.5, bearish: 0.25, panic: 0 };
function lifecycle(s, f) {
  if (s.ageMin < 30) return "new_launch";
  if (s.change.h1 > 40 && f.buyRatioM5 < 0.45) return "distribution";
  if (s.change.h6 < -40) return "decline";
  if (s.change.h1 > 15 && f.volAccel > 1.2) return "momentum_expansion";
  if (Math.abs(s.change.h1) < 8 && f.buyRatioH1 > 0.55) return "accumulation";
  return s.ageMin < 240 ? "early_discovery" : "mature";
}

// ------------------------------------------------------------------ entry strategies (plug-ins)
// Add a strategy from a video: push {name, fn} where fn(ctx) returns null or {conf, reasons, stop, target}.
// Every check must pass. Strategies can never skip the security or risk engines.
const allPass = (checks) => Object.values(checks).every(Boolean);
const STRATEGIES = [
  { name: "early_momentum", fn: (c) => {
    if (!["early_discovery", "accumulation", "momentum_expansion"].includes(c.life)) return null;
    const k = { "buyers dominating 5m": c.f.buyRatioM5 >= 0.6, "volume accelerating": c.f.volAccel >= 1.5,
      "up 5m, not parabolic": c.s.change.m5 >= 2 && c.s.change.m5 <= 25, "liquidity stable": c.liqTrend > -5 };
    return allPass(k) ? { conf: Math.min(1, 0.4 + (c.f.buyRatioM5 - 0.6) + Math.min(c.f.volAccel, 4) / 10), reasons: Object.keys(k), stop: 8, target: 20 } : null;
  } },
  { name: "breakout", fn: (c) => {
    if (c.st.samples < 12) return null;
    const k = { "broke recent high": c.st.breakout, "EMA trend up": c.st.trendUp, "volume expanding": c.f.volAccel >= 1.3,
      "buyers active": c.f.buyRatioM5 >= 0.55, "liquidity not pulled": c.liqTrend > -3 };
    return allPass(k) ? { conf: Math.min(1, 0.5 + Math.min(c.f.volAccel, 4) / 10), reasons: Object.keys(k), stop: 7, target: 18 } : null;
  } },
  { name: "pullback", fn: (c) => {
    const k = { "strong 1h trend": c.s.change.h1 >= 15, "controlled 5m dip": c.s.change.m5 >= -10 && c.s.change.m5 <= -2,
      "4-20% off high": c.st.samples < 6 || (c.st.ddFromHigh >= 4 && c.st.ddFromHigh <= 20),
      "buyers >52% over 1h": c.f.buyRatioH1 > 0.52, "liquidity intact": c.liqTrend > -5 };
    return allPass(k) ? { conf: 0.55, reasons: Object.keys(k), stop: 9, target: 18 } : null;
  } },
  { name: "consolidation_expansion", fn: (c) => {
    const k = { "higher lows": c.st.higherLows, "pressing highs": c.st.nearHigh, "tight 1h range": Math.abs(c.s.change.h1) < 12,
      "volume expanding": c.f.volAccel >= 1.2, "buy pressure": c.f.buyRatioM5 >= 0.55 };
    return allPass(k) ? { conf: 0.5, reasons: Object.keys(k), stop: 6, target: 15 } : null;
  } },
];

// ------------------------------------------------------------------ scoring (uncalibrated design weights)
const WEIGHTS = { safety: 0.25, liquidity: 0.2, momentum: 0.15, volume: 0.15, wallets: 0.1, market: 0.1, social: 0.05 };
const REGIME_SCORE = { strong_bull: 90, weak_bull: 70, sideways: 50, bearish: 25, panic: 0 };
const clamp = (x) => Math.max(0, Math.min(100, x));
function scoreOf(s, sec, f, st, lt, regime, rtCost, conf) {
  const c = {
    safety: sec.score,
    liquidity: clamp(clamp(20 * (String(Math.floor(s.liq)).length - 3)) + 20 - 8 * rtCost + Math.min(lt, 10)),
    momentum: clamp(40 + 35 * conf + (st.trendUp ? 15 : 0) + Math.min(s.change.m5, 15) - Math.max(s.change.h1 - 80, 0) / 2),
    volume: clamp(60 * f.buyRatioM5 + Math.min(f.volAccel, 4) * 10),
    wallets: clamp(100 - sec.top10 * 1.8),
    market: REGIME_SCORE[regime] ?? 50,
    social: 50, // neutral until a social feed is connected
  };
  const total = Object.entries(WEIGHTS).reduce((a, [k, w]) => a + c[k] * w, 0);
  for (const k in c) c[k] = Math.round(c[k]);
  return { total: Math.round(total * 10) / 10, comp: c };
}

// ------------------------------------------------------------------ risk engine (final authority)
function haltReason(st, cfg) {
  if (st.killed) return "kill switch engaged";
  if (-st.realizedToday >= cfg.maxDailyLossUsd) return "max daily loss reached";
  if (st.consecLosses >= cfg.maxConsecutiveLosses) return `${st.consecLosses} consecutive losses`;
  if (st.peak && 1 - st.equity / st.peak >= cfg.maxDrawdownPct) return "max drawdown reached";
  return "";
}
function approve(st, open, s, regime, sig, cfg) {
  const no = [];
  const h = haltReason(st, cfg);
  if (h) return { ok: false, why: [h] };
  if (open.some((p) => p.token === s.token)) no.push("already holding (duplicate guard)");
  if (open.length >= cfg.maxOpenPositions) no.push("max open positions");
  if (s.liq < cfg.minLiquidityUsd) no.push("liquidity too low");
  if (sig.rtCost > cfg.maxRoundTripCostPct) no.push(`round-trip cost ${sig.rtCost.toFixed(1)}% too high`);
  const rr = (sig.target - sig.rtCost) / (sig.stop + sig.rtCost);
  if (rr < cfg.minRewardToRisk) no.push(`net reward:risk ${rr.toFixed(2)} too low`);
  const mult = REGIME_MULT[regime] ?? 0.5;
  if (!mult) no.push(`regime ${regime} blocks entries`);
  if (no.length) return { ok: false, why: no };
  const size = Math.min(cfg.maxTradeUsd, st.equity * cfg.maxTradePctCapital, s.liq * cfg.maxPositionPctOfLiquidity, st.cash) * mult;
  if (size < 5) return { ok: false, why: [`size $${size.toFixed(2)} too small`] };
  return { ok: true, size: Math.round(size * 100) / 100, mult };
}

// ------------------------------------------------------------------ exit engine
function exitDecision(p, s, f, sellOk, now, cfg) {
  const gain = (s.price / p.entry_price - 1) * 100;
  p.peak = Math.max(p.peak, s.price); p.trough = Math.min(p.trough || s.price, s.price);
  if (!sellOk) return [1, "EMERGENCY: sell route disappeared"];
  if (p.entry_liq && (1 - s.liq / p.entry_liq) * 100 >= cfg.emergencyLiqDropPct) return [1, "EMERGENCY: liquidity collapsed"];
  if (gain <= -cfg.stopLossPct) return [1, `stop loss (${gain.toFixed(1)}%)`];
  if ((p.peak / p.entry_price - 1) * 100 >= cfg.trailActivatePct) {
    const off = (1 - s.price / p.peak) * 100;
    if (off >= cfg.trailDistancePct) return [1, `trailing stop (${off.toFixed(1)}% off peak, ${gain.toFixed(1)}%)`];
  }
  if (p.tp_hits < cfg.takeProfit.length) {
    const [lvl, frac] = cfg.takeProfit[p.tp_hits];
    if (gain >= lvl) { p.tp_hits++; return [frac, `take profit +${lvl}%`]; }
  }
  if (gain > 3 && f.buyRatioM5 < 0.35 && f.volAccel > 1.5) return [1, `reversal: sellers took over (${gain.toFixed(1)}%)`];
  if (f.buyRatioM5 >= 0.55 && f.volAccel >= 1) p.last_mom = now;
  if ((now - p.opened_at) / 60000 >= cfg.maxHoldMin) return [1, "max hold time"];
  if ((now - (p.last_mom || p.opened_at)) / 60000 >= cfg.staleMomentumMin && gain < 5) return [1, "momentum went stale"];
  return null;
}

// ------------------------------------------------------------------ database
// D1 free plan: 100,000 rows written/day (inserts, updates, deletes AND index entries all count).
// So per-minute data lives in a few JSON rows instead of one row per token per minute.
const BASE_SCHEMA = [
  "CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT)",
  "CREATE TABLE IF NOT EXISTS positions (id INTEGER PRIMARY KEY AUTOINCREMENT, token TEXT, symbol TEXT, strategy TEXT, decimals INTEGER, opened_at INTEGER, closed_at INTEGER, entry_price REAL, tokens REAL, cost_usd REAL, entry_liq REAL, score REAL, components TEXT, regime TEXT, peak REAL, trough REAL, last_price REAL, realized REAL DEFAULT 0, fees REAL DEFAULT 0, tp_hits INTEGER DEFAULT 0, last_mom INTEGER, net_pnl REAL, exit_reason TEXT)",
  "CREATE TABLE IF NOT EXISTS fills (id INTEGER PRIMARY KEY AUTOINCREMENT, position_id INTEGER, ts INTEGER, side TEXT, usd REAL, price REAL, impact REAL, fee REAL, reason TEXT)",
  "CREATE TABLE IF NOT EXISTS decisions (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, token TEXT, symbol TEXT, outcome TEXT, strategy TEXT, score REAL, details TEXT)",
  "CREATE TABLE IF NOT EXISTS graveyard (token TEXT PRIMARY KEY, symbol TEXT, first_seen INTEGER, last_seen INTEGER, times INTEGER, reasons TEXT)",
  "CREATE TABLE IF NOT EXISTS seccache (token TEXT PRIMARY KEY, ts INTEGER, facts TEXT)",
  "CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, text TEXT)",
];
// v2 (Stage 0): executable exit value on positions; drop per-row price history (blew the D1 write limit);
// un-bury tokens whose ONLY reason was a failed sell quote (the old Jupiter endpoint was retired, so those
// "honeypots" may have been our data source failing, not the token).
const MIGRATION_V2 = [
  "ALTER TABLE positions ADD COLUMN exit_value REAL",
  "ALTER TABLE positions ADD COLUMN exit_value_ts INTEGER",
  "DROP INDEX IF EXISTS history_token_ts",
  "DROP TABLE IF EXISTS history",
  `DELETE FROM graveyard WHERE reasons IN ('["no executable SELL route (possible honeypot)"]', '["EMERGENCY: sell route disappeared"]')`,
  "DELETE FROM seccache",
];
const OLD_KV_KEYS = ["cash", "peak", "day", "realizedToday", "consecLosses", "watch", "solHist", "last"];

async function ensureSchema(db) {
  const row = await db.prepare("SELECT v FROM kv WHERE k = 'schema'").first().catch(() => null);
  if (row && JSON.parse(row.v) >= SCHEMA_VERSION) return;
  await db.batch(BASE_SCHEMA.map((q) => db.prepare(q)));
  const v = row ? JSON.parse(row.v) : 0;
  const notes = [];
  if (v < 2) {
    for (const q of MIGRATION_V2) {
      try {
        const r = await db.prepare(q).run();
        if (q.startsWith("DELETE FROM graveyard") && r.meta?.changes) notes.push(`♻️ ${r.meta.changes} token(s) removed from the Graveyard for re-checking (old price source was down, not proof of a honeypot)`);
      } catch (e) { if (!/duplicate column/i.test(String(e.message))) throw e; } // another request already migrated
    }
    // fold the old one-key-per-value state into a single row
    const old = Object.fromEntries((await db.prepare(`SELECT k, v FROM kv WHERE k IN (${inList(OLD_KV_KEYS)})`).bind(...OLD_KV_KEYS).all()).results.map((r) => [r.k, JSON.parse(r.v)]));
    if (Object.keys(old).length) {
      await db.batch([putKv(db, "state", old), db.prepare(`DELETE FROM kv WHERE k IN (${inList(OLD_KV_KEYS)})`).bind(...OLD_KV_KEYS)]);
    }
    notes.push("🛠️ Upgraded to Stage 0 foundation (schema v2)");
  }
  await db.batch([putKv(db, "schema", SCHEMA_VERSION), ...notes.map((n) => db.prepare("INSERT INTO events (ts, text) VALUES (?, ?)").bind(Date.now(), n))]);
}
async function loadKv(db) {
  const rows = (await db.prepare("SELECT k, v FROM kv").all()).results;
  return Object.fromEntries(rows.map((r) => [r.k, JSON.parse(r.v)]));
}
const putKv = (db, k, v) => db.prepare("INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(k, JSON.stringify(v));
const inList = (arr) => arr.map(() => "?").join(",") || "NULL";

// One scan at a time: the cron run and a "Scan now" tap must never both buy.
async function acquireLock(db, owner, now, ttlMs) {
  const r = await db.prepare("INSERT INTO kv (k, v) VALUES ('lock', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v WHERE CAST(json_extract(kv.v, '$.until') AS INTEGER) < ?")
    .bind(JSON.stringify({ until: now + ttlMs, owner }), now).run();
  return (r.meta?.changes ?? 0) === 1;
}
const releaseLock = (db, owner) => db.prepare("DELETE FROM kv WHERE k = 'lock' AND json_extract(v, '$.owner') = ?").bind(owner).run().catch(() => {});

// ------------------------------------------------------------------ one bot cycle
async function runCycle(env) {
  const db = env.DB, s = settings(env), now = Date.now();
  await ensureSchema(db);
  const owner = crypto.randomUUID();
  if (!(await acquireLock(db, owner, now, s.engine.lockSeconds * 1000))) return { skipped: true, reason: "another scan is already running" };
  try { return await cycleBody(env, db, s, now); }
  finally { await releaseLock(db, owner); }
}

async function cycleBody(env, db, s, now) {
  const kv = await loadKv(db);
  const S = kv.state || {};
  const health = S.health || {};
  const net = new Net(s.engine.subrequestBudget, health, env);
  net.gapMs = s.engine.jupiterMinGapMs; // null = automatic pacing (only tests set this)
  const writes = [], events = [];
  const ev = (t) => events.push(t);
  let cash = S.cash ?? s.risk.startingCapital, peak = S.peak ?? cash;
  const day = new Date(now).toISOString().slice(0, 10);
  let realizedToday = S.day === day ? S.realizedToday ?? 0 : 0, consec = S.consecLosses ?? 0;
  const d1 = S.d1?.day === day ? S.d1 : { day, written: 0, read: 0 };

  const open = (await db.prepare("SELECT * FROM positions WHERE closed_at IS NULL").all()).results;

  // discovery + watchlist
  const fresh = await discover(net, env);
  let watch = [...new Set([...fresh, ...(S.watch || [])])].slice(0, s.engine.watchlistSize);
  watch = [...new Set([...open.map((p) => p.token), ...watch])];
  const snaps = await snapshots(net, env, watch, now);
  const list = Object.values(snaps);

  // SOL trend from our own history (Jupiter price API)
  let solPrice = 0;
  try { solPrice = num((await net.json(`${JUP(env)}/price/v3?ids=${SOL}`, undefined, "jupiter_price"))[SOL]?.usdPrice); }
  catch (e) { if (e instanceof BudgetError) throw e; }
  const solHist = (S.solHist || []).filter((x) => now - x[0] <= 65 * 60000);
  if (solPrice) solHist.push([now, solPrice]);
  const solChange = solHist.length > 1 && solHist.at(-1)[0] - solHist[0][0] >= 30 * 60000 ? (solHist.at(-1)[1] / solHist[0][1] - 1) * 100 : 0;
  const regime = regimeOf(solChange, list);

  // price/liquidity history: ONE row for all tracked tokens (open positions first, then liquid candidates)
  const series = (await db.prepare("SELECT v FROM kv WHERE k = 'series'").first().then((r) => (r ? JSON.parse(r.v) : {})).catch(() => ({})));
  const tracked = [...new Set([...open.map((p) => p.token), ...list.filter((x) => x.liq >= s.risk.minLiquidityUsd).sort((a, b) => b.liq - a.liq).map((x) => x.token)])]
    .filter((t) => snaps[t]).slice(0, s.engine.maxTrackedTokens);
  const newSeries = {};
  for (const t of tracked) newSeries[t] = [...(series[t] || []), [now, snaps[t].price, snaps[t].liq]].slice(-s.engine.historyPoints);
  for (const [t, pts] of Object.entries(series)) if (!newSeries[t] && now - pts.at(-1)[0] < 30 * 60000 && Object.keys(newSeries).length < s.engine.maxTrackedTokens) newSeries[t] = pts;
  const hist = Object.fromEntries(Object.entries(newSeries).map(([t, pts]) => [t, pts.map(([, price, liq]) => ({ price, liq }))]));

  // --- manage open positions
  for (const p of open) {
    const sn = snaps[p.token];
    if (!sn) continue;
    const f = flowOf(sn);
    let q;
    try { q = await sellQuote(net, env, s, sn, p.decimals, p.tokens); }
    catch (e) { if (e instanceof BudgetError) break; throw e; }
    p.last_price = sn.price;
    if (q.state === "ok") { p.exit_value = q.usd; p.exit_value_ts = now; }
    else if (q.state === "no_route") { p.exit_value = 0; p.exit_value_ts = now; }
    // quote source down: we cannot price a sale, so no exit is simulated this run (a real bot couldn't sell blind either)
    const d = q.state === "unavailable" ? null : exitDecision(p, sn, f, q.ok, now, s.exits);
    if (d) {
      const [frac, reason] = d;
      const full = frac >= 0.999, sold = full ? p.tokens : p.tokens * frac;
      const proceeds = q.ok ? q.usd * (sold / p.tokens) : 0; // smaller partial sells have less impact: conservative
      const fee = s.engine.networkFeeUsd;
      p.realized += proceeds; p.fees += fee; cash += proceeds - fee;
      if (q.ok) p.exit_value = q.usd * ((p.tokens - sold) / p.tokens);
      p.tokens -= sold;
      writes.push(db.prepare("INSERT INTO fills (position_id, ts, side, usd, price, impact, fee, reason) VALUES (?, ?, 'sell', ?, ?, ?, ?, ?)").bind(p.id, now, proceeds, sn.price, q.impact, fee, reason));
      if (full || p.tokens <= 0) {
        const pnl = p.realized - p.cost_usd - p.fees;
        realizedToday += pnl; consec = pnl <= 0 ? consec + 1 : 0;
        writes.push(db.prepare("UPDATE positions SET closed_at=?, tokens=0, realized=?, fees=?, net_pnl=?, exit_reason=?, peak=?, trough=?, last_price=?, exit_value=0, exit_value_ts=? WHERE id=?")
          .bind(now, p.realized, p.fees, pnl, reason, p.peak, p.trough, sn.price, now, p.id));
        p.closed = true;
        ev(`${pnl > 0 ? "✅" : "🔴"} CLOSE ${p.symbol} ${pnl >= 0 ? "+" : ""}$${pnl.toFixed(2)} — ${reason}`);
        if (reason.startsWith("EMERGENCY")) writes.push(buryStmt(db, p.token, p.symbol, [reason], now));
        continue;
      }
      ev(`💰 PARTIAL ${p.symbol} +$${proceeds.toFixed(2)} — ${reason}`);
    }
    writes.push(db.prepare("UPDATE positions SET tokens=?, realized=?, fees=?, tp_hits=?, peak=?, trough=?, last_price=?, last_mom=?, exit_value=?, exit_value_ts=? WHERE id=?")
      .bind(p.tokens, p.realized, p.fees, p.tp_hits, p.peak, p.trough, sn.price, p.last_mom, p.exit_value ?? null, p.exit_value_ts ?? null, p.id));
  }
  const stillOpen = open.filter((p) => !p.closed);
  // value open trades at what they could actually be SOLD for (executable quote), not the chart price
  const equity = cash + stillOpen.reduce((a, p) => a + positionValue(p, now, s).value, 0);
  peak = Math.max(peak, equity);
  const st = { killed: !!kv.killed, realizedToday, consecLosses: consec, equity, peak, cash };
  const halt = haltReason(st, s.risk);
  let rejected = 0, signals = 0, unverified = 0;

  // --- look for entries
  if (halt) ev(`⛔ entries halted: ${halt}`);
  else {
    const cands = list.filter((x) => x.liq >= s.risk.minLiquidityUsd && !stillOpen.some((p) => p.token === x.token));
    const buried = new Set(cands.length ? (await db.prepare(`SELECT token FROM graveyard WHERE token IN (${inList(cands.map((c) => c.token))})`).bind(...cands.map((c) => c.token)).all()).results.map((r) => r.token) : []);
    const live = cands.filter((c) => !buried.has(c.token));
    const cache = {};
    if (live.length) {
      for (const r of (await db.prepare(`SELECT token, ts, facts FROM seccache WHERE token IN (${inList(live.map((c) => c.token))})`).bind(...live.map((c) => c.token)).all()).results)
        if (now - r.ts < s.engine.securityTtlMin * 60000) cache[r.token] = JSON.parse(r.facts);
    }
    // check the most active uncached tokens first, within the per-run budget
    const needCheck = live.filter((c) => !cache[c.token]).sort((a, b) => flowOf(b).volAccel - flowOf(a).volAccel).slice(0, s.engine.maxSecurityChecksPerRun);
    for (const c of needCheck) {
      try {
        cache[c.token] = await onchainFacts(net, env, s, c);
        // a check whose sell probe could not run is used once but not cached, so it is retried next run
        if (cache[c.token].sellOk !== null)
          writes.push(db.prepare("INSERT INTO seccache (token, ts, facts) VALUES (?, ?, ?) ON CONFLICT(token) DO UPDATE SET ts=excluded.ts, facts=excluded.facts").bind(c.token, now, JSON.stringify(cache[c.token])));
      } catch (e) { if (e instanceof BudgetError) break; }
    }
    const setups = [];
    for (const c of live) {
      const facts = cache[c.token];
      if (!facts) continue;
      const sec = security(c, facts, s.safety);
      if (!sec.passed) {
        rejected++;
        if (facts.sellOk === null) unverified++;
        const perm = sec.fails.filter((r) => !TRANSIENT.some((t) => r.startsWith(t)));
        if (perm.length) writes.push(buryStmt(db, c.token, c.symbol, perm, now));
        continue;
      }
      const h = hist[c.token] || [], lt = liqTrend(h);
      if (lt <= -50) { writes.push(buryStmt(db, c.token, c.symbol, [`liquidity pulled (${lt.toFixed(0)}%)`], now)); continue; }
      const f = flowOf(c), stc = structure(h.map((x) => x.price));
      const ctx = { s: c, f, st: stc, liqTrend: lt, life: lifecycle(c, f), regime, sec };
      const hits = STRATEGIES.map((x) => ({ name: x.name, r: x.fn(ctx) })).filter((x) => x.r).sort((a, b) => b.r.conf - a.r.conf);
      if (!hits.length) continue;
      // preliminary score with a modelled cost, so we only spend real quotes on the best candidates
      const est = scoreOf(c, sec, f, stc, lt, regime, 2, hits[0].r.conf).total;
      setups.push({ c, sec, f, stc, lt, facts, hit: hits[0], est, life: ctx.life });
    }
    setups.sort((a, b) => b.est - a.est);
    for (const x of setups.slice(0, s.engine.maxEntryQuotesPerRun)) {
      const { c, facts, hit } = x;
      const probe = Math.min(s.risk.maxTradeUsd, c.liq * s.risk.maxPositionPctOfLiquidity);
      let bq, sq;
      try {
        bq = await buyQuote(net, env, s, c, facts.decimals, probe);
        sq = bq.ok ? await sellQuote(net, env, s, c, facts.decimals, bq.tokens) : { ok: false };
      } catch (e) { break; }
      if (!bq.ok || !sq.ok) continue;
      const rtCost = (1 - sq.usd / probe) * 100 + (2 * s.engine.networkFeeUsd / probe) * 100;
      const { total, comp } = scoreOf(c, x.sec, x.f, x.stc, x.lt, regime, rtCost, hit.r.conf);
      comp.roundTripCostPct = Math.round(rtCost * 100) / 100;
      const outcome = total >= s.engine.minScore ? "signal" : "watch";
      let detail = { comp, reasons: hit.r.reasons, lifecycle: x.life, price: c.price, liq: c.liq };
      if (outcome === "signal") {
        signals++;
        const sig = { stop: hit.r.stop, target: hit.r.target, rtCost };
        const a = approve({ ...st, cash }, stillOpen, c, regime, sig, s.risk);
        if (!a.ok) detail.risk = a.why;
        else {
          const scale = a.size / probe; // size <= probe, so linear scaling is conservative on impact
          const tokens = bq.tokens * scale, fee = s.engine.networkFeeUsd;
          const entry = a.size / tokens;
          cash -= a.size + fee;
          // position + fill go into the same atomic batch as the cash update (no half-recorded trades)
          writes.push(db.prepare("INSERT INTO positions (token, symbol, strategy, decimals, opened_at, entry_price, tokens, cost_usd, entry_liq, score, components, regime, peak, trough, last_price, fees, last_mom, exit_value, exit_value_ts) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
            .bind(c.token, c.symbol, hit.name, facts.decimals, now, entry, tokens, a.size, c.liq, total, JSON.stringify(comp), regime, c.price, c.price, c.price, fee, now, sq.usd * scale, now));
          writes.push(db.prepare("INSERT INTO fills (position_id, ts, side, usd, price, impact, fee, reason) VALUES ((SELECT MAX(id) FROM positions WHERE token = ? AND closed_at IS NULL), ?, 'buy', ?, ?, ?, ?, ?)").bind(c.token, now, a.size, entry, bq.impact, fee, hit.name));
          stillOpen.push({ token: c.token });
          detail.bought = a.size;
          ev(`🟢 BUY ${c.symbol} $${a.size.toFixed(2)} via ${hit.name} (score ${total}) — ${hit.r.reasons.slice(0, 3).join("; ")}`);
        }
      }
      writes.push(db.prepare("INSERT INTO decisions (ts, token, symbol, outcome, strategy, score, details) VALUES (?,?,?,?,?,?,?)").bind(now, c.token, c.symbol, detail.bought ? "bought" : outcome, hit.name, total, JSON.stringify(detail)));
    }
  }

  // housekeeping: keep decisions for analysis (age-based, hourly), cap the activity feed
  if (new Date(now).getUTCMinutes() === 0) writes.push(db.prepare("DELETE FROM decisions WHERE ts < ?").bind(now - s.engine.decisionsKeepDays * 86400000));
  for (const t of events) writes.push(db.prepare("INSERT INTO events (ts, text) VALUES (?, ?)").bind(now, t));
  writes.push(db.prepare("DELETE FROM events WHERE id <= (SELECT MAX(id) FROM events) - ?").bind(s.engine.eventsKeep));
  writes.push(putKv(db, "series", newSeries));

  const summary = { ts: now, regime, scanned: list.length, watch: watch.length, rejected, unverified, signals, subrequests: net.used, solPrice, halt };
  const state = {
    cash, peak, day, realizedToday, consecLosses: consec, solHist, last: summary, health, d1,
    watch: watch.filter((t) => !stillOpen.some((p) => p.token === t)).slice(0, s.engine.watchlistSize),
  };
  // everything above is written in ONE batch (a D1 transaction): a failure leaves the account unchanged
  const results = await db.batch([...writes, putKv(db, "state", state)]);
  const w = results.reduce((a, r) => a + (r.meta?.rows_written ?? 0), 0), rd = results.reduce((a, r) => a + (r.meta?.rows_read ?? 0), 0);
  d1.written += w; d1.read += rd; d1.lastRunWritten = w;
  await putKv(db, "state", state).run(); // record the usage counter (1 extra row)
  return { ...summary, events, d1RowsWrittenThisRun: w };
}

// What an open position is worth: the latest executable sell quote if fresh, else the chart price (flagged).
function positionValue(p, now, s) {
  const chart = p.tokens * (p.last_price || p.entry_price);
  if (p.exit_value != null && p.exit_value_ts && now - p.exit_value_ts <= s.engine.exitQuoteStaleMin * 60000)
    return { value: p.exit_value, basis: "sell quote", chart };
  if (p.exit_value != null) return { value: Math.min(p.exit_value, chart), basis: "stale sell quote", chart };
  return { value: chart, basis: "chart price (no quote)", chart };
}

function buryStmt(db, token, symbol, reasons, now) {
  return db.prepare(`INSERT INTO graveyard (token, symbol, first_seen, last_seen, times, reasons) VALUES (?, ?, ?, ?, 1, ?)
    ON CONFLICT(token) DO UPDATE SET last_seen=excluded.last_seen, times=times+1, reasons=excluded.reasons`).bind(token, symbol, now, now, JSON.stringify(reasons));
}

// ------------------------------------------------------------------ analytics
function stats(rows) {
  const pnl = rows.map((r) => r.net_pnl), n = pnl.length;
  if (!n) return { trades: 0 };
  const wins = pnl.filter((x) => x > 0), losses = pnl.filter((x) => x <= 0);
  const gw = wins.reduce((a, b) => a + b, 0), gl = -losses.reduce((a, b) => a + b, 0), pw = wins.length / n;
  const aw = wins.length ? gw / wins.length : 0, al = losses.length ? gl / losses.length : 0;
  let eq = 0, pk = 0, dd = 0;
  for (const x of pnl) { eq += x; pk = Math.max(pk, eq); dd = Math.max(dd, pk - eq); }
  return { trades: n, net: +(gw - gl).toFixed(2), winRate: +pw.toFixed(3), avgWin: +aw.toFixed(2), avgLoss: +al.toFixed(2),
    profitFactor: gl ? +(gw / gl).toFixed(2) : null, expectancy: +(pw * aw - (1 - pw) * al).toFixed(3), maxDrawdown: +dd.toFixed(2),
    fees: +rows.reduce((a, r) => a + (r.fees || 0), 0).toFixed(2), enoughData: n >= 30 };
}
const groupStats = (rows, key) => {
  const g = {};
  for (const r of rows) (g[key(r)] ||= []).push(r);
  return Object.fromEntries(Object.entries(g).map(([k, v]) => [k, stats(v)]));
};

const SOURCES = {
  dexscreener: "DEX Screener (discovery & prices)",
  jupiter_quote: "Jupiter swap quotes (executable prices)",
  jupiter_price: "Jupiter price (SOL trend)",
  solana_rpc: "Solana RPC (on-chain safety checks)",
};
function plainError(m) {
  if (/HTTP 40[13]/.test(m)) return "refused: needs an API key (or the key is wrong)";
  if (/HTTP 429/.test(m)) return "rate-limited: too many requests, slowing down";
  if (/HTTP 5\d\d/.test(m)) return "the service is having problems on its end";
  if (/Network connection|lookup address|fetch failed|timed? ?out/i.test(m)) return "can't connect to the service";
  if (/bad JSON/.test(m)) return "sent back something unreadable";
  return m.slice(0, 90);
}
// ✅ working  ⚠️ recently failing  ❌ not working  ⏸️ not used yet. Nothing is shown as working unless it actually answered.
function healthReport(h, env, now) {
  return Object.entries(SOURCES).map(([k, label]) => {
    const x = h[k] || {};
    let status = "idle";
    if (x.ok && (!x.err || x.ok > x.err)) status = now - x.ok < 10 * 60000 ? "ok" : "stale";
    if (x.err && (!x.ok || x.err > x.ok)) status = x.fails >= 3 || !x.ok ? "down" : "degraded";
    let note = x.msg && status !== "ok" ? plainError(x.msg) : "";
    if (k.startsWith("jupiter") && !env.JUPITER_API_KEY) note = (note ? note + " · " : "") + "no JUPITER_API_KEY set (keyless access is slow or refused)";
    if (k === "solana_rpc" && !env.SOLANA_RPC_URL) note = (note ? note + " · " : "") + "using the public Solana RPC (heavily rate-limited)";
    return { key: k, label, status, lastOk: x.ok || null, lastErr: x.err || null, fails: x.fails || 0, calls: x.calls || 0, note };
  });
}

async function stateJson(env) {
  const db = env.DB, s = settings(env);
  await ensureSchema(db);
  const kv = await loadKv(db);
  const [open, closed, recent, grave, events, decisions] = await Promise.all([
    db.prepare("SELECT * FROM positions WHERE closed_at IS NULL ORDER BY opened_at DESC").all(),
    db.prepare("SELECT * FROM positions WHERE closed_at IS NOT NULL ORDER BY closed_at").all(),
    db.prepare("SELECT id, symbol, token, strategy, opened_at, closed_at, cost_usd, net_pnl, exit_reason FROM positions WHERE closed_at IS NOT NULL ORDER BY closed_at DESC LIMIT 40").all(),
    db.prepare("SELECT * FROM graveyard ORDER BY last_seen DESC LIMIT 60").all(),
    db.prepare("SELECT ts, text FROM events ORDER BY id DESC LIMIT 80").all(),
    db.prepare("SELECT ts, token, symbol, outcome, strategy, score, details FROM decisions ORDER BY id DESC LIMIT 40").all(),
  ]);
  const S = kv.state || {}, now = Date.now();
  const cash = S.cash ?? s.risk.startingCapital;
  const openRows = open.results.map((p) => {
    const v = positionValue(p, now, s);
    return { ...p, value: v.value, chartValue: v.chart, basis: v.basis, gainPct: ((p.realized + v.value) / p.cost_usd - 1) * 100 }; // total return incl. partial sells, at executable value
  });
  const equity = cash + openRows.reduce((a, p) => a + p.value, 0);
  const today = new Date(now).toISOString().slice(0, 10);
  return {
    mode: "PAPER", killed: !!kv.killed, last: S.last || null, cash, equity, start: s.risk.startingCapital,
    realizedToday: S.day === today ? S.realizedToday ?? 0 : 0, open: openRows, recent: recent.results,
    health: healthReport(S.health || {}, env, now),
    d1: { ...(S.d1?.day === today ? S.d1 : { written: 0 }), limit: s.engine.d1DailyWriteLimit },
    controlsLocked: !env.ACCESS_KEY, schema: kv.schema ?? 0,
    stats: stats(closed.results), byStrategy: groupStats(closed.results, (r) => r.strategy),
    byExit: groupStats(closed.results, (r) => (r.exit_reason || "").split(" (")[0].split(":")[0].replace(/ \+\d+%$/, "")),
    graveyard: grave.results.map((g) => ({ ...g, reasons: JSON.parse(g.reasons) })),
    events: events.results, decisions: decisions.results.map((d) => ({ ...d, details: JSON.parse(d.details) })),
    strategies: STRATEGIES.map((x) => x.name),
  };
}

// ------------------------------------------------------------------ http + cron entry points
function authorized(req, env) {
  if (!env.ACCESS_KEY) return true;
  const u = new URL(req.url);
  const want = String(env.ACCESS_KEY).trim();
  let got = req.headers.get("x-key") ?? u.searchParams.get("key") ?? "";
  try { got = decodeURIComponent(got); } catch (e) {}
  got = got.trim();
  return got === want;
}
const J = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

// Find the D1 database whatever its binding was named (DB, meme_hunter, db, ...).
function withDB(env) {
  if (env.DB && typeof env.DB.prepare === "function") return env;
  for (const k of Object.keys(env)) {
    const v = env[k];
    if (v && typeof v.prepare === "function" && typeof v.batch === "function") return { ...env, DB: v };
  }
  return { ...env, DB: null };
}
function setupHelp(env) {
  const names = Object.keys(env).filter((k) => k !== "DB");
  return "Setup not finished: no D1 database is connected to this Worker. Go to Workers & Pages → this Worker → Settings → Bindings → Add → D1 database, pick your database, then Deploy. "
    + (names.length ? `Connections this Worker can see right now: ${names.join(", ")} (none of them is a D1 database).` : "This Worker can't see any bindings at all yet.");
}

export default {
  async scheduled(event, rawEnv, ctx) {
    const env = withDB(rawEnv);
    if (!env.DB) return console.log(setupHelp(rawEnv));
    try { const r = await runCycle(env); console.log(JSON.stringify(r)); }
    catch (e) { console.log("cycle failed:", e.stack || e); }
  },
  async fetch(req, rawEnv) {
    const env = withDB(rawEnv);
    const u = new URL(req.url);
    if (u.pathname === "/" || u.pathname === "/index.html") return new Response(PAGE, { headers: { "content-type": "text/html; charset=utf-8" } });
    if (!env.DB) return J({ error: setupHelp(rawEnv) }, 500);
    if (!authorized(req, env)) return J({ error: "Wrong or missing access key" }, 401);
    try {
      if (u.pathname === "/api/state") return J(await stateJson(env));
      if (req.method !== "POST") return J({ error: "not found" }, 404);
      if (u.pathname === "/api/run") return J(await runCycle(env));
      if ((u.pathname === "/api/reset" || u.pathname === "/api/resume") && !env.ACCESS_KEY)
        return J({ error: "For safety, Reset and Resume need a password. Add a Secret named ACCESS_KEY in Cloudflare (Worker → Settings → Variables and Secrets), deploy, then unlock the dashboard with it." }, 403);
      if (u.pathname === "/api/kill" || u.pathname === "/api/resume") {
        await ensureSchema(env.DB);
        const killed = u.pathname === "/api/kill";
        await env.DB.batch([putKv(env.DB, "killed", killed), env.DB.prepare("INSERT INTO events (ts, text) VALUES (?, ?)").bind(Date.now(), killed ? "⛔ kill switch engaged" : "▶️ kill switch released")]);
        return J({ killed });
      }
      if (u.pathname === "/api/reset") {
        await ensureSchema(env.DB);
        await env.DB.batch([...["positions", "fills", "decisions", "events"].map((t) => env.DB.prepare(`DELETE FROM ${t}`)),
          env.DB.prepare("DELETE FROM kv WHERE k NOT IN ('schema', 'killed')"),
          env.DB.prepare("INSERT INTO events (ts, text) VALUES (?, ?)").bind(Date.now(), "🔄 paper account reset to starting capital")]);
        return J({ reset: true });
      }
      return J({ error: "not found" }, 404);
    } catch (e) { return J({ error: String(e.message || e) }, 500); }
  },
};

// ------------------------------------------------------------------ phone dashboard
const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="apple-mobile-web-app-capable" content="yes"><meta name="theme-color" content="#0b0f14">
<title>Meme Hunter</title>
<style>
:root{--bg:#0b0f14;--card:#141b23;--line:#223040;--text:#e6edf3;--mute:#8b9bb0;--up:#2fd47a;--down:#ff5c6c;--accent:#7c5cff;--warn:#ffb020}
@media (prefers-color-scheme:light){:root{--bg:#f4f6fa;--card:#fff;--line:#e1e6ee;--text:#111823;--mute:#5d6b7e;--up:#0f9d58;--down:#d93445;--accent:#5b3cf0;--warn:#b7791f}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:15px/1.4 -apple-system,system-ui,Segoe UI,Roboto,sans-serif;padding:env(safe-area-inset-top) 0 calc(70px + env(safe-area-inset-bottom))}
header{padding:16px 16px 6px;display:flex;justify-content:space-between;align-items:center}
h1{font-size:20px;margin:0}.pill{font-size:12px;padding:3px 9px;border-radius:99px;background:var(--card);border:1px solid var(--line);color:var(--mute)}
main{padding:0 16px}.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px;margin:10px 0}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}.k{color:var(--mute);font-size:12px}.v{font-size:20px;font-weight:650;font-variant-numeric:tabular-nums}
.up{color:var(--up)}.down{color:var(--down)}.warn{color:var(--warn)}.mute{color:var(--mute)}.sm{font-size:12.5px}
.row{display:flex;justify-content:space-between;gap:10px;padding:9px 0;border-top:1px solid var(--line)}.row:first-child{border-top:0}
.row b{font-weight:600}.row>span:last-child{white-space:nowrap}code{font-size:11px;color:var(--mute);word-break:break-all}
button{font:inherit;border:0;border-radius:11px;padding:11px 14px;font-weight:600;background:var(--accent);color:#fff;flex:1}
button.red{background:var(--down)}button.ghost{background:transparent;border:1px solid var(--line);color:var(--text)}
.btns{display:flex;gap:8px;margin-top:10px}
nav{position:fixed;bottom:0;left:0;right:0;display:flex;background:var(--card);border-top:1px solid var(--line);padding-bottom:env(safe-area-inset-bottom)}
nav a{flex:1;text-align:center;padding:9px 2px 8px;font-size:11px;color:var(--mute);text-decoration:none}nav a span{display:block;font-size:19px}
nav a.on{color:var(--accent)}section{display:none}section.on{display:block}
.bar{height:6px;border-radius:9px;background:var(--line);overflow:hidden;margin-top:5px}.bar i{display:block;height:100%;background:var(--accent)}
.err{background:var(--down);color:#fff;padding:10px 16px;font-size:13px;display:none}
</style></head><body>
<div class="err" id="err"></div>
<header><h1>🧠 Meme Hunter</h1><span class="pill" id="mode">PAPER</span></header>
<main>
<section id="home" class="on"></section><section id="pos"></section><section id="scan"></section>
<section id="grave"></section><section id="stats"></section>
</main>
<nav>
<a href="#home" class="on"><span>🏠</span>Command</a><a href="#pos"><span>📂</span>Trades</a><a href="#scan"><span>📡</span>Scanner</a>
<a href="#grave"><span>🪦</span>Graveyard</a><a href="#stats"><span>📊</span>Stats</a></nav>
<script>
const qs=new URLSearchParams(location.search);let KEY=qs.get('key');
try{if(KEY)localStorage.setItem('mhkey',KEY);else KEY=localStorage.getItem('mhkey')}catch(e){}
if(qs.get('key'))history.replaceState(null,'',location.pathname+location.hash);
const H=()=>KEY?{'x-key':encodeURIComponent(KEY)}:{};
function login(){const k=$('pw').value.trim();if(!k)return;KEY=k;try{localStorage.setItem('mhkey',k)}catch(e){}load()}
const $=(id)=>document.getElementById(id);
const esc=(s)=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const usd=(x)=>(x<0?'-':'')+'$'+Math.abs(+x||0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2});
const sgn=(x)=>(x>0?'+':'')+usd(x);const cls=(x)=>x>0?'up':x<0?'down':'mute';
const ago=(ts)=>{if(!ts)return'never';const m=Math.round((Date.now()-ts)/60000);return m<1?'just now':m<60?m+'m ago':Math.round(m/60)+'h ago'};
function tab(){const h=location.hash.slice(1)||'home';document.querySelectorAll('section').forEach(s=>s.classList.toggle('on',s.id===h));
document.querySelectorAll('nav a').forEach(a=>a.classList.toggle('on',a.getAttribute('href')==='#'+h))}
addEventListener('hashchange',tab);tab();
async function post(p,confirmMsg){if(confirmMsg&&!confirm(confirmMsg))return;const r=await fetch(p,{method:'POST',headers:H()});const j=await r.json();if(j.error)alert(j.error);load()}
const ICON={ok:'✅',degraded:'⚠️',down:'❌',stale:'⚠️',idle:'⏸️'};
const WORD={ok:'working',degraded:'failing sometimes',down:'not working',stale:'no recent answer',idle:'not used yet'};
function healthCard(d){const bad=d.health.some(h=>h.status==='down'||h.status==='degraded');
 const pct=Math.min(100,Math.round(100*(d.d1.written||0)/d.d1.limit));
 return '<div class="card"><div class="k" style="margin-bottom:4px">Data sources '+(bad?'<span class="down">— problems</span>':'')+'</div>'
 +d.health.map(h=>'<div class="row sm"><div>'+ICON[h.status]+' '+esc(h.label)+(h.note?'<br><span class="mute">'+esc(h.note)+'</span>':'')+'</div><span class="'+(h.status==='ok'?'up':h.status==='idle'?'mute':'down')+'">'+WORD[h.status]+'</span></div>').join('')
 +'<div class="row sm"><div>🗄️ Database writes today<div class="bar"><i style="width:'+pct+'%;background:'+(pct>80?'var(--down)':'var(--accent)')+'"></i></div></div><span class="mute">'+(d.d1.written||0).toLocaleString()+' / '+d.d1.limit.toLocaleString()+'</span></div>'
 +(d.controlsLocked?'<div class="warn sm" style="margin-top:6px">🔓 No password set: Reset and Resume are disabled. Add an ACCESS_KEY secret to enable them.</div>':'')+'</div>'}
async function load(){
 let d;try{const r=await fetch('/api/state',{headers:H()});d=await r.json();if(d.error)throw new Error(d.error);$('err').style.display='none'}
 catch(e){if(/access key/.test(e.message)){$('err').style.display='none';$('home').innerHTML='<div class="card"><div class="k">Enter your password (the ACCESS_KEY secret you set in Cloudflare)</div><input id="pw" type="password" autocapitalize="off" autocorrect="off" spellcheck="false" style="width:100%;font:inherit;padding:11px;margin:10px 0;border-radius:10px;border:1px solid var(--line);background:var(--bg);color:var(--text)"><div class="btns"><button onclick="login()">Unlock</button></div>'+(KEY?'<div class="down sm" style="margin-top:8px">That password didn\\'t match. Capitals and symbols count.</div>':'')+'</div>';location.hash='#home';return}
 $('err').textContent=e.message;$('err').style.display='block';return}
 const l=d.last||{};const pnl=d.equity-d.start;
 $('mode').textContent=d.killed?'⛔ STOPPED':'PAPER · '+(l.regime||'—');
 $('home').innerHTML=\`
 <div class="card"><div class="k">Paper portfolio</div><div class="v">\${usd(d.equity)}</div>
 <div class="\${cls(pnl)} sm">\${sgn(pnl)} all-time · today realized <span class="\${cls(d.realizedToday)}">\${sgn(d.realizedToday)}</span></div></div>
 <div class="grid">
  <div class="card"><div class="k">Cash</div><div class="v">\${usd(d.cash)}</div></div>
  <div class="card"><div class="k">Open trades</div><div class="v">\${d.open.length}</div></div>
  <div class="card"><div class="k">Market regime</div><div class="v" style="font-size:16px">\${esc(l.regime||'—')}</div></div>
  <div class="card"><div class="k">Last scan</div><div class="v" style="font-size:16px">\${ago(l.ts)}</div><div class="k">\${l.scanned??0} tokens · \${l.subrequests??0} calls</div></div>
 </div>
 \${l.halt?'<div class="card warn">⛔ '+esc(l.halt)+'</div>':''}
 \${healthCard(d)}
 <div class="btns"><button onclick="post('/api/run')">▶ Scan now</button>
 \${d.killed?'<button class="ghost" onclick="post(\\'/api/resume\\')">Resume</button>':'<button class="red" onclick="post(\\'/api/kill\\',\\'Stop all new entries?\\')">⛔ Kill switch</button>'}</div>
 <div class="card"><div class="k" style="margin-bottom:4px">Activity</div>\${d.events.slice(0,25).map(e=>'<div class="row sm"><span>'+esc(e.text)+'</span><span class="mute">'+ago(e.ts)+'</span></div>').join('')||'<div class="mute sm">Nothing yet — the bot runs every minute once the Cron Trigger is set.</div>'}</div>
 <div class="mute sm" style="margin:14px 2px">Paper money only. Not financial advice. <a href="#" onclick="post('/api/reset','Erase all paper trades and start over?');return false" class="mute">Reset paper account</a></div>\`;
 $('pos').innerHTML='<div class="card"><div class="k">Open</div>'+(d.open.map(p=>\`<div class="row"><div><b>\${esc(p.symbol)}</b> <span class="mute sm">\${esc(p.strategy)}</span><br><code>\${esc(p.token)}</code></div>
  <div style="text-align:right"><b class="\${cls(p.gainPct)}">\${p.gainPct.toFixed(1)}%</b><br><span class="sm">\${usd(p.value)} / \${usd(p.cost_usd)}</span><br><span class="sm \${p.basis==='sell quote'?'mute':'warn'}">\${esc(p.basis)}</span></div></div>\`).join('')||'<div class="mute sm">No open trades</div>')+'</div>'
  +'<div class="card"><div class="k">Closed</div>'+(d.recent.map(p=>\`<div class="row"><div><b>\${esc(p.symbol)}</b> <span class="mute sm">\${esc(p.strategy)}</span><br><span class="sm mute">\${esc(p.exit_reason)}</span></div>
  <div style="text-align:right"><b class="\${cls(p.net_pnl)}">\${sgn(p.net_pnl)}</b><br><span class="sm mute">\${ago(p.closed_at)}</span></div></div>\`).join('')||'<div class="mute sm">None yet</div>')+'</div>';
 $('scan').innerHTML='<div class="card"><div class="k">Latest scored setups (passed safety + a strategy)</div>'+(d.decisions.map(x=>{const c=x.details.comp||{};return \`<div class="row"><div><b>\${esc(x.symbol)}</b> <span class="sm \${x.outcome==='bought'?'up':x.outcome==='signal'?'warn':'mute'}">\${esc(x.outcome)}</span><br>
  <span class="sm mute">\${esc(x.strategy)} · safety \${c.safety} · liq \${c.liquidity} · cost \${c.roundTripCostPct}%</span>\${x.details.risk?'<br><span class="sm down">risk: '+esc(x.details.risk.join('; '))+'</span>':''}<br><code>\${esc(x.token)}</code></div>
  <div style="text-align:right"><b>\${x.score}</b><div class="bar" style="width:60px"><i style="width:\${x.score}%"></i></div><span class="sm mute">\${ago(x.ts)}</span></div></div>\`}).join('')||'<div class="mute sm">Nothing has passed the filters yet. That is normal — most memecoins fail.</div>')+'</div>';
 $('grave').innerHTML='<div class="card"><div class="k">Rejected tokens — never traded</div>'+(d.graveyard.map(g=>\`<div class="row"><div><b>\${esc(g.symbol)}</b> <span class="mute sm">×\${g.times}</span><br><span class="sm down">\${g.reasons.map(esc).join('<br>')}</span><br><code>\${esc(g.token)}</code></div><span class="sm mute">\${ago(g.last_seen)}</span></div>\`).join('')||'<div class="mute sm">Empty so far</div>')+'</div>';
 const s=d.stats;const row=(k,v)=>'<div class="row"><span class="mute">'+k+'</span><b>'+v+'</b></div>';
 $('stats').innerHTML=(s.trades?'<div class="card">'+row('Trades',s.trades)+row('Net P/L (after costs)','<span class="'+cls(s.net)+'">'+sgn(s.net)+'</span>')+row('Win rate',(s.winRate*100).toFixed(0)+'%')
  +row('Avg win / loss',usd(s.avgWin)+' / '+usd(s.avgLoss))+row('Profit factor',s.profitFactor??'∞')+row('Expectancy / trade',sgn(s.expectancy))+row('Max drawdown',usd(s.maxDrawdown))+row('Fees paid',usd(s.fees))
  +(s.enoughData?'':'<div class="warn sm" style="margin-top:8px">⚠️ Under 30 trades — not statistically meaningful yet.</div>')+'</div>'
  +'<div class="card"><div class="k">By strategy</div>'+Object.entries(d.byStrategy).map(([k,v])=>row(esc(k)+' <span class="mute sm">('+v.trades+')</span>','<span class="'+cls(v.net)+'">'+sgn(v.net)+'</span> · '+(v.winRate*100).toFixed(0)+'%')).join('')+'</div>'
  +'<div class="card"><div class="k">By exit reason</div>'+Object.entries(d.byExit).map(([k,v])=>row(esc(k)+' <span class="mute sm">('+v.trades+')</span>','<span class="'+cls(v.net)+'">'+sgn(v.net)+'</span>')).join('')+'</div>'
  :'<div class="card mute sm">No closed trades yet.</div>')+'<div class="card sm"><div class="k">Active strategies</div>'+d.strategies.map(esc).join(' · ')+'</div>';
}
load();setInterval(load,30000);
</script></body></html>`;


