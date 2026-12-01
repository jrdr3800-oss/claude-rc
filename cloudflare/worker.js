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
    // extra brakes (ideas from Oshi): rolling losses that a UTC-midnight reset can't dodge, per-strategy cool-downs,
    // and hours of the day that have lost money in the bot's OWN record
    maxLoss24hUsd: 150, maxWeeklyLossUsd: 300, strategyLossStreak: 4, strategyCooldownMin: 120,
    badHourMinTrades: 8, badHourMaxWinRate: 0.3, badHourLookbackDays: 14, // old trades age out, so a blocked hour can unblock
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
    discoverEveryMin: 5, lockSeconds: 55, d1DailyWriteLimit: 100000, exitQuoteStaleMin: 5, jupiterMinGapMs: null,
    // chop filter: skip a chart whose last N one-minute moves flip direction this many times
    chopWindow: 12, chopMaxFlips: 7,
    // a buy signal must still be there on this many scans in a row (no buying one-candle fake pumps)
    confirmScans: 2, confirmMinGapSec: 40,
    // strategy test mode: a losing strategy is benched to test trades (no account money) and has to earn its way back
    benchAfterTrades: 20, benchMaxWinRate: 0.45, promoteAfterTrades: 15, promoteMinProfitFactor: 1.2, maxTestOpen: 3,
    testStrategies: [], // strategy names that start in test mode (new strategies from videos go here, or use test: true)
  },
};
const SCHEMA_VERSION = 4;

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
      if (r.status === 429) this.limited = { ...(this.limited || {}), [src]: true };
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
    img: p.info?.imageUrl || null, url: p.url || null, name: b.name || "",
  };
}

async function discover(net, env) {
  const found = [];
  for (const path of ["/token-profiles/latest/v1", "/token-boosts/latest/v1", "/token-boosts/top/v1"]) {
    if (net.limited?.dexscreener) break; // told to slow down: stop asking this run
    try {
      for (const r of await net.json(DEX(env) + path, undefined, "dexscreener")) if (r.chainId === "solana" && r.tokenAddress) found.push(r.tokenAddress);
    } catch (e) { if (e instanceof BudgetError) throw e; /* one feed failing is fine; health records it */ }
  }
  return found;
}

async function snapshots(net, env, addrs, now) {
  const best = {};
  for (let i = 0; i < addrs.length; i += 30) {
    if (net.limited?.dexscreener) break;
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
// Chop: how many times the last `win` price moves changed direction (flat moves are ignored).
function chopOf(prices, win) {
  const seg = prices.slice(-(win + 1)), signs = [];
  for (let i = 1; i < seg.length; i++) { const d = seg[i] - seg[i - 1]; if (d) signs.push(Math.sign(d)); }
  let flips = 0;
  for (let i = 1; i < signs.length; i++) if (signs[i] !== signs[i - 1]) flips++;
  return { flips, moves: seg.length - 1, known: seg.length - 1 >= win };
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
  if (st.brakes && st.brakes.loss24h >= cfg.maxLoss24hUsd) return `lost $${st.brakes.loss24h.toFixed(0)} in the last 24h (limit $${cfg.maxLoss24hUsd})`;
  if (st.brakes && st.brakes.lossWeek >= cfg.maxWeeklyLossUsd) return `lost $${st.brakes.lossWeek.toFixed(0)} in the last 7 days (limit $${cfg.maxWeeklyLossUsd})`;
  if (st.consecLosses >= cfg.maxConsecutiveLosses) return `${st.consecLosses} consecutive losses`;
  if (st.peak && 1 - st.equity / st.peak >= cfg.maxDrawdownPct) return "max drawdown reached";
  if (st.brakes && st.brakes.badHourNow) return `${st.brakes.badHourNow} UTC has lost money in this bot's own record`;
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

// ------------------------------------------------------------------ brakes, strategy test mode, calibration
// rows: closed trades, newest first ({strategy, shadow, net_pnl, opened_at, closed_at}). Test trades (shadow=1) never
// count toward the account's brakes; they only decide whether a benched strategy has earned its way back.
const isWin = (r) => r.net_pnl > 0;
function brakesOf(rows, now, cfg) {
  const live = rows.filter((r) => !r.shadow);
  const lossIn = (ms) => Math.max(0, -live.filter((r) => now - r.closed_at <= ms).reduce((a, r) => a + r.net_pnl, 0));
  const cooled = {};
  for (const name of new Set(live.map((r) => r.strategy))) {
    const mine = live.filter((r) => r.strategy === name);
    let streak = 0;
    while (streak < mine.length && !isWin(mine[streak])) streak++;
    const until = mine.length ? mine[0].closed_at + cfg.strategyCooldownMin * 60000 : 0;
    if (streak >= cfg.strategyLossStreak && until > now) cooled[name] = { streak, until };
  }
  const byHour = {};
  for (const r of live) if (now - r.closed_at <= cfg.badHourLookbackDays * 86400000) { const h = new Date(r.opened_at).getUTCHours(); (byHour[h] ||= []).push(r); }
  const badHours = Object.entries(byHour).filter(([, v]) => v.length >= cfg.badHourMinTrades
    && v.filter(isWin).length / v.length <= cfg.badHourMaxWinRate && v.reduce((a, r) => a + r.net_pnl, 0) < 0)
    .map(([h, v]) => ({ hour: +h, trades: v.length, winRate: +(v.filter(isWin).length / v.length).toFixed(2), net: +v.reduce((a, r) => a + r.net_pnl, 0).toFixed(2) }));
  const hourNow = new Date(now).getUTCHours();
  return { loss24h: +lossIn(86400000).toFixed(2), lossWeek: +lossIn(7 * 86400000).toFixed(2), cooled, badHours,
    badHourNow: badHours.some((b) => b.hour === hourNow) ? `${String(hourNow).padStart(2, "0")}:00` : "" };
}
const pf = (v) => { const w = v.filter(isWin).reduce((a, r) => a + r.net_pnl, 0), l = -v.filter((r) => !isWin(r)).reduce((a, r) => a + r.net_pnl, 0); return l ? w / l : w > 0 ? Infinity : 0; };
// LIVE strategies trade the paper account. TESTING strategies only make test trades until their own record earns promotion.
// Only trades since the last switch count, so a strategy can't flip back and forth on the same results.
function strategyModes(prev, rows, now, eng, events) {
  const out = {};
  for (const x of STRATEGIES) {
    const cur = prev?.[x.name] || { mode: x.test || eng.testStrategies.includes(x.name) ? "testing" : "live", since: 0,
      why: x.test || eng.testStrategies.includes(x.name) ? "new strategy: has to prove itself in test trades first" : "" };
    const since = rows.filter((r) => r.strategy === x.name && r.closed_at > cur.since);
    if (cur.mode === "live") {
      const v = since.filter((r) => !r.shadow).slice(0, eng.benchAfterTrades);
      const wr = v.length ? v.filter(isWin).length / v.length : 1, net = v.reduce((a, r) => a + r.net_pnl, 0);
      if (v.length >= eng.benchAfterTrades && wr < eng.benchMaxWinRate && net < 0) {
        out[x.name] = { mode: "testing", since: now, why: `benched: last ${v.length} trades won ${(wr * 100).toFixed(0)}% and lost $${(-net).toFixed(2)}` };
        events.push(`🪑 ${x.name} benched to test mode (${out[x.name].why.slice(9)})`);
        continue;
      }
    } else {
      const v = since.filter((r) => r.shadow).slice(0, eng.promoteAfterTrades);
      const net = v.reduce((a, r) => a + r.net_pnl, 0), f = pf(v);
      if (v.length >= eng.promoteAfterTrades && net > 0 && f >= eng.promoteMinProfitFactor) {
        out[x.name] = { mode: "live", since: now, why: `promoted: last ${v.length} test trades made $${net.toFixed(2)} (profit factor ${Number.isFinite(f) ? f.toFixed(2) : "∞"})` };
        events.push(`🎖️ ${x.name} promoted back to live (${out[x.name].why.slice(10)})`);
        continue;
      }
    }
    out[x.name] = cur;
  }
  return out;
}
// Does a higher score actually win more? Groups the account's closed trades by the score they were bought at.
const SCORE_BUCKETS = [[0, 70], [70, 75], [75, 80], [80, 85], [85, 101]];
function calibrationOf(live) {
  const buckets = SCORE_BUCKETS.map(([lo, hi]) => {
    const v = live.filter((r) => r.score >= lo && r.score < hi);
    return { label: lo ? (hi > 100 ? `${lo}+` : `${lo}–${hi}`) : `under ${hi}`, trades: v.length,
      winRate: v.length ? +(v.filter(isWin).length / v.length).toFixed(3) : null, avg: v.length ? +(v.reduce((a, r) => a + r.net_pnl, 0) / v.length).toFixed(2) : null };
  });
  const used = buckets.filter((b) => b.trades >= 5);
  let verdict = "unknown", note = `Needs at least 20 trades spread over two score ranges (has ${live.length}).`;
  if (live.length >= 20 && used.length >= 2) {
    const lo = used[0], hi = used.at(-1);
    verdict = hi.avg > lo.avg && hi.winRate >= lo.winRate ? "working" : hi.avg > lo.avg || hi.winRate > lo.winRate ? "mixed" : "broken";
    note = { working: `Higher scores are winning more (${hi.label}: ${(hi.winRate * 100).toFixed(0)}% win vs ${lo.label}: ${(lo.winRate * 100).toFixed(0)}%).`,
      mixed: "Higher scores are only partly better. Keep watching before trusting the score.",
      broken: `Higher scores are NOT winning more (${hi.label} averages $${hi.avg} vs $${lo.avg} for ${lo.label}). The score needs re-tuning.` }[verdict];
  }
  return { buckets, verdict, note };
}

// ------------------------------------------------------------------ alerts (optional Discord webhook; Discord's app gives phone notifications)
const ALERT_RE = /^(🟢|✅|🔴|🧪|🎖️|🪑|⛔|▶️ entries)/u;
async function sendAlert(env, lines, health) {
  if (!env.DISCORD_WEBHOOK_URL || !lines.length) return null;
  const h = (health.alerts ||= {});
  h.calls = (h.calls || 0) + 1;
  try {
    const r = await fetch(env.DISCORD_WEBHOOK_URL, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: "Meme Hunter (paper)", content: lines.join("\n").slice(0, 1900) }) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    h.ok = Date.now(); h.fails = 0;
    return true;
  } catch (e) {
    h.err = Date.now(); h.fails = (h.fails || 0) + 1; h.msg = String(e.message || e).slice(0, 200);
    return false;
  }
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
  if (v < 3) {
    await db.batch([
      db.prepare("CREATE INDEX IF NOT EXISTS decisions_token ON decisions(token)"),
      db.prepare("CREATE INDEX IF NOT EXISTS graveyard_last_seen ON graveyard(last_seen)"),
      db.prepare("CREATE INDEX IF NOT EXISTS positions_token ON positions(token)"),
    ]);
    notes.push("🎨 Dashboard upgrade (schema v3)");
  }
  if (v < 4) {
    try { await db.prepare("ALTER TABLE positions ADD COLUMN shadow INTEGER DEFAULT 0").run(); }
    catch (e) { if (!/duplicate column/i.test(String(e.message))) throw e; }
    await db.prepare("CREATE INDEX IF NOT EXISTS positions_closed ON positions(closed_at)").run();
    notes.push("🧠 Added Oshi ideas: chop filter, signal confirmation, strategy test mode, extra brakes, score check, alerts (schema v4)");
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

  // account positions first, so they get sell quotes before test trades if the request budget runs short
  const open = (await db.prepare("SELECT * FROM positions WHERE closed_at IS NULL ORDER BY shadow, id").all()).results;
  const recentClosed = (await db.prepare("SELECT strategy, shadow, net_pnl, opened_at, closed_at, score FROM positions WHERE closed_at IS NOT NULL ORDER BY closed_at DESC LIMIT 300").all()).results;

  // discovery + watchlist. DEX Screener rate-limits by IP and Cloudflare Workers share IPs, so:
  // new-token feeds are read every few minutes (prices still every run), and a 429 pauses DEX Screener for a while.
  const backoffUntil = S.dexBackoffUntil || 0, backingOff = now < backoffUntil;
  const discoverDue = !backingOff && (!S.watch?.length || now - (S.discoverAt || 0) >= s.engine.discoverEveryMin * 60000);
  const fresh = discoverDue ? await discover(net, env) : [];
  let discoverAt = discoverDue && !net.limited?.dexscreener ? now : S.discoverAt || 0;
  let watch = [...new Set([...fresh, ...(S.watch || [])])].slice(0, s.engine.watchlistSize);
  watch = [...new Set([...open.map((p) => p.token), ...watch])];
  // while backing off, only price the open positions (one small request) so exits keep working
  const snaps = await snapshots(net, env, backingOff ? open.map((p) => p.token) : watch, now);
  let dexBackoffUntil = backoffUntil, dexStrikes = backingOff ? S.dexStrikes || 0 : 0;
  if (backingOff) {
    // the small open-position probe never extends the pause; if it got through, the pause ends early
    if (!net.limited?.dexscreener && open.length && Object.keys(snaps).length) { dexBackoffUntil = 0; dexStrikes = 0; ev("▶️ DEX Screener answering again"); }
  } else if (net.limited?.dexscreener) {
    dexStrikes = (S.dexStrikes || 0) + 1;
    dexBackoffUntil = now + Math.min(10, 2 * dexStrikes) * 60000;
    ev(`⏸️ DEX Screener asked us to slow down; pausing it for ${Math.min(10, 2 * dexStrikes)} min`);
  }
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
      const tag = p.shadow ? "TEST " : "";
      p.realized += proceeds; p.fees += fee;
      if (!p.shadow) cash += proceeds - fee; // test trades never touch the account
      if (q.ok) p.exit_value = q.usd * ((p.tokens - sold) / p.tokens);
      p.tokens -= sold;
      writes.push(db.prepare("INSERT INTO fills (position_id, ts, side, usd, price, impact, fee, reason) VALUES (?, ?, 'sell', ?, ?, ?, ?, ?)").bind(p.id, now, proceeds, sn.price, q.impact, fee, reason));
      if (full || p.tokens <= 0) {
        const pnl = p.realized - p.cost_usd - p.fees;
        if (!p.shadow) { realizedToday += pnl; consec = pnl <= 0 ? consec + 1 : 0; }
        writes.push(db.prepare("UPDATE positions SET closed_at=?, tokens=0, realized=?, fees=?, net_pnl=?, exit_reason=?, peak=?, trough=?, last_price=?, exit_value=0, exit_value_ts=? WHERE id=?")
          .bind(now, p.realized, p.fees, pnl, reason, p.peak, p.trough, sn.price, now, p.id));
        p.closed = true;
        recentClosed.unshift({ strategy: p.strategy, shadow: p.shadow, net_pnl: pnl, opened_at: p.opened_at, closed_at: now, score: p.score });
        ev(`${p.shadow ? "🧪 TEST" : pnl > 0 ? "✅" : "🔴"} CLOSE ${p.symbol} ${pnl >= 0 ? "+" : ""}$${pnl.toFixed(2)} — ${reason}`);
        if (reason.startsWith("EMERGENCY")) writes.push(buryStmt(db, p.token, p.symbol, [reason], now));
        continue;
      }
      ev(`💰 ${tag}PARTIAL ${p.symbol} +$${proceeds.toFixed(2)} — ${reason}`);
    }
    writes.push(db.prepare("UPDATE positions SET tokens=?, realized=?, fees=?, tp_hits=?, peak=?, trough=?, last_price=?, last_mom=?, exit_value=?, exit_value_ts=? WHERE id=?")
      .bind(p.tokens, p.realized, p.fees, p.tp_hits, p.peak, p.trough, sn.price, p.last_mom, p.exit_value ?? null, p.exit_value_ts ?? null, p.id));
  }
  const stillOpen = open.filter((p) => !p.closed && !p.shadow);
  const testOpen = open.filter((p) => !p.closed && p.shadow);
  // value open trades at what they could actually be SOLD for (executable quote), not the chart price
  const equity = cash + stillOpen.reduce((a, p) => a + positionValue(p, now, s).value, 0);
  peak = Math.max(peak, equity);
  const brakes = brakesOf(recentClosed, now, s.risk);
  const modes = strategyModes(S.strat, recentClosed, now, s.engine, events);
  const st = { killed: !!kv.killed, realizedToday, consecLosses: consec, equity, peak, cash, brakes };
  const halt = haltReason(st, s.risk);
  let rejected = 0, signals = 0, unverified = 0;
  const intel = {}; // per-token analysis status for the dashboard
  // signal confirmation: a signal has to show up again on the next scan (40 s to 4 min later) before anything is bought
  const pending = {};
  for (const [t, v] of Object.entries(S.pending || {})) if (now - v.ts <= 4 * 60000) pending[t] = v;
  const evaluated = new Set();

  // --- look for entries
  for (const x of list) intel[x.token] = stillOpen.some((p) => p.token === x.token) ? { st: "held" }
    : x.liq < s.risk.minLiquidityUsd ? { st: "low_liq" } : { st: halt ? "halted" : "pending" };
  // announce a halt once when it starts (not every minute), and once when it clears
  if (halt && halt !== S.last?.halt) ev(`⛔ entries halted: ${halt}`);
  if (!halt && S.last?.halt) ev("▶️ entries allowed again");
  if (!halt) {
    const cands = list.filter((x) => x.liq >= s.risk.minLiquidityUsd && !stillOpen.some((p) => p.token === x.token));
    const buried = new Set(cands.length ? (await db.prepare(`SELECT token FROM graveyard WHERE token IN (${inList(cands.map((c) => c.token))})`).bind(...cands.map((c) => c.token)).all()).results.map((r) => r.token) : []);
    for (const t of buried) intel[t] = { st: "buried" };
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
      intel[c.token] = { st: sec.passed ? "passed" : "failed", ss: sec.score, fails: sec.fails, warns: sec.warns,
        top1: +sec.top1.toFixed(1), top10: +sec.top10.toFixed(1), sell: facts.sellOk, mint: !!facts.mint, freeze: !!facts.freeze };
      if (!sec.passed) {
        rejected++;
        if (facts.sellOk === null) unverified++;
        const perm = sec.fails.filter((r) => !TRANSIENT.some((t) => r.startsWith(t)));
        if (perm.length) writes.push(buryStmt(db, c.token, c.symbol, perm, now));
        continue;
      }
      const h = hist[c.token] || [], lt = liqTrend(h);
      if (lt <= -50) { writes.push(buryStmt(db, c.token, c.symbol, [`liquidity pulled (${lt.toFixed(0)}%)`], now)); intel[c.token].st = "buried"; continue; }
      const f = flowOf(c), stc = structure(h.map((x) => x.price));
      const ctx = { s: c, f, st: stc, liqTrend: lt, life: lifecycle(c, f), regime, sec };
      const all = STRATEGIES.map((x) => ({ name: x.name, r: x.fn(ctx) })).filter((x) => x.r);
      intel[c.token].hits = all.map((h) => ({ n: h.name, c: +h.r.conf.toFixed(2), r: h.r.reasons, m: modes[h.name]?.mode }));
      // cooled-down strategies sit out; live strategies go before ones in test mode
      const hits = all.filter((h) => !brakes.cooled[h.name])
        .sort((a, b) => (modes[a.name]?.mode === "testing") - (modes[b.name]?.mode === "testing") || b.r.conf - a.r.conf);
      if (!hits.length) { if (all.length) intel[c.token].block = `strategy cooling down after ${brakes.cooled[all[0].name].streak} losses in a row`; continue; }
      // chop filter: a chart that keeps flipping direction is noise, not a setup
      const chop = chopOf(h.map((x) => x.price), s.engine.chopWindow);
      intel[c.token].chop = chop.known ? chop.flips : null;
      if (chop.known && chop.flips >= s.engine.chopMaxFlips) { intel[c.token].block = `choppy chart: ${chop.flips} direction changes in the last ${chop.moves} minutes`; continue; }
      // preliminary score with a modelled cost, so we only spend real quotes on the best candidates
      const est = scoreOf(c, sec, f, stc, lt, regime, 2, hits[0].r.conf).total;
      setups.push({ c, sec, f, stc, lt, facts, hit: hits[0], est, life: ctx.life, test: modes[hits[0].name]?.mode === "testing" });
      intel[c.token].est = est;
    }
    // signals waiting for confirmation are re-checked first, then live setups, then test-mode setups
    setups.sort((a, b) => !!pending[b.c.token] - !!pending[a.c.token] || a.test - b.test || b.est - a.est);
    for (const x of setups.slice(0, s.engine.maxEntryQuotesPerRun)) {
      const { c, facts, hit } = x;
      if (x.test && (testOpen.length >= s.engine.maxTestOpen || testOpen.some((p) => p.token === c.token))) continue;
      evaluated.add(c.token);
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
      comp.conf = +hit.r.conf.toFixed(2);
      let outcome = total >= s.engine.minScore ? "signal" : "watch";
      let detail = { comp, reasons: hit.r.reasons, lifecycle: x.life, price: c.price, liq: c.liq, ...(x.test ? { test: true } : {}) };
      if (outcome === "signal") {
        const prev = pending[c.token], gap = prev ? now - prev.ts : Infinity;
        // a second tap of Scan now seconds later is not a new minute of evidence
        const minGap = s.engine.confirmMinGapSec * 1000, n = !prev ? 1 : gap < minGap ? prev.n : prev.n + 1;
        pending[c.token] = { n, ts: !prev || gap >= minGap ? now : prev.ts, strategy: hit.name };
        if (n < s.engine.confirmScans) { outcome = "confirming"; detail.confirm = `${n}/${s.engine.confirmScans}`; intel[c.token].block = `signal seen ${n}/${s.engine.confirmScans} scans: waiting for it to hold`; }
      } else delete pending[c.token];
      Object.assign(intel[c.token], { score: total, comp, rt: comp.roundTripCostPct, out: outcome, ...(x.test ? { test: true } : {}) });
      if (outcome === "signal" && x.test) {
        // test trade: same quotes, sizing and exits as a real paper trade, but the account's cash is never touched
        signals++;
        const sig = { stop: hit.r.stop, target: hit.r.target, rtCost };
        const a = approve({ ...st, cash: Infinity, equity: s.risk.startingCapital }, [], c, regime, sig, s.risk);
        if (!a.ok) { detail.risk = a.why; intel[c.token].risk = a.why; }
        else {
          const scale = a.size / probe, tokens = bq.tokens * scale, fee = s.engine.networkFeeUsd, entry = a.size / tokens;
          writes.push(db.prepare("INSERT INTO positions (token, symbol, strategy, decimals, opened_at, entry_price, tokens, cost_usd, entry_liq, score, components, regime, peak, trough, last_price, fees, last_mom, exit_value, exit_value_ts, shadow) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)")
            .bind(c.token, c.symbol, hit.name, facts.decimals, now, entry, tokens, a.size, c.liq, total, JSON.stringify(comp), regime, c.price, c.price, c.price, fee, now, sq.usd * scale, now));
          writes.push(db.prepare("INSERT INTO fills (position_id, ts, side, usd, price, impact, fee, reason) VALUES ((SELECT MAX(id) FROM positions WHERE token = ? AND closed_at IS NULL AND shadow = 1), ?, 'buy', ?, ?, ?, ?, ?)").bind(c.token, now, a.size, entry, bq.impact, fee, hit.name + " (test)"));
          testOpen.push({ token: c.token });
          delete pending[c.token];
          detail.bought = a.size; intel[c.token].out = "test_buy";
          ev(`🧪 TEST BUY ${c.symbol} $${a.size.toFixed(2)} via ${hit.name} (score ${total}, no account money)`);
        }
      } else if (outcome === "signal") {
        signals++;
        const sig = { stop: hit.r.stop, target: hit.r.target, rtCost };
        const a = approve({ ...st, cash }, stillOpen, c, regime, sig, s.risk);
        if (!a.ok) { detail.risk = a.why; intel[c.token].risk = a.why; }
        else {
          const scale = a.size / probe; // size <= probe, so linear scaling is conservative on impact
          const tokens = bq.tokens * scale, fee = s.engine.networkFeeUsd;
          const entry = a.size / tokens;
          cash -= a.size + fee;
          // position + fill go into the same atomic batch as the cash update (no half-recorded trades)
          writes.push(db.prepare("INSERT INTO positions (token, symbol, strategy, decimals, opened_at, entry_price, tokens, cost_usd, entry_liq, score, components, regime, peak, trough, last_price, fees, last_mom, exit_value, exit_value_ts) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
            .bind(c.token, c.symbol, hit.name, facts.decimals, now, entry, tokens, a.size, c.liq, total, JSON.stringify(comp), regime, c.price, c.price, c.price, fee, now, sq.usd * scale, now));
          writes.push(db.prepare("INSERT INTO fills (position_id, ts, side, usd, price, impact, fee, reason) VALUES ((SELECT MAX(id) FROM positions WHERE token = ? AND closed_at IS NULL AND shadow = 0), ?, 'buy', ?, ?, ?, ?, ?)").bind(c.token, now, a.size, entry, bq.impact, fee, hit.name));
          stillOpen.push({ token: c.token });
          delete pending[c.token];
          detail.bought = a.size; intel[c.token].out = "bought";
          ev(`🟢 BUY ${c.symbol} $${a.size.toFixed(2)} via ${hit.name} (score ${total}) — ${hit.r.reasons.slice(0, 3).join("; ")}`);
        }
      }
      writes.push(db.prepare("INSERT INTO decisions (ts, token, symbol, outcome, strategy, score, details) VALUES (?,?,?,?,?,?,?)").bind(now, c.token, c.symbol, detail.bought ? (x.test ? "test_buy" : "bought") : outcome, hit.name, total, JSON.stringify(detail)));
    }
    // a waiting signal survives only while its setup is still there (or it just wasn't reached this run)
    const inSetups = new Set(setups.map((x) => x.c.token));
    for (const t of Object.keys(pending)) if (!inSetups.has(t)) delete pending[t];
  }

  // housekeeping: keep decisions for analysis (age-based, hourly), cap the activity feed
  if (new Date(now).getUTCMinutes() === 0) writes.push(db.prepare("DELETE FROM decisions WHERE ts < ?").bind(now - s.engine.decisionsKeepDays * 86400000));
  for (const t of events) writes.push(db.prepare("INSERT INTO events (ts, text) VALUES (?, ?)").bind(now, t));
  writes.push(db.prepare("DELETE FROM events WHERE id <= (SELECT MAX(id) FROM events) - ?").bind(s.engine.eventsKeep));
  writes.push(putKv(db, "series", newSeries));
  writes.push(putKv(db, "scan", { ts: now, regime, tokens: scanSnapshot(list, intel, hist).slice(0, 100) }));

  const summary = { ts: now, regime, scanned: list.length, watch: watch.length, rejected, unverified, signals, subrequests: net.used, solPrice, halt };
  const state = {
    cash, peak, day, realizedToday, consecLosses: consec, solHist, last: summary, health, d1, discoverAt, dexBackoffUntil, dexStrikes,
    strat: modes, pending: halt ? {} : pending,
    watch: watch.filter((t) => !stillOpen.some((p) => p.token === t)).slice(0, s.engine.watchlistSize),
  };
  // everything above is written in ONE batch (a D1 transaction): a failure leaves the account unchanged
  const results = await db.batch([...writes, putKv(db, "state", state)]);
  const w = results.reduce((a, r) => a + (r.meta?.rows_written ?? 0), 0), rd = results.reduce((a, r) => a + (r.meta?.rows_read ?? 0), 0);
  d1.written += w; d1.read += rd; d1.lastRunWritten = w;
  // alerts go out only after the trades are safely saved
  await sendAlert(env, events.filter((e) => ALERT_RE.test(e)), health);
  await putKv(db, "state", state).run(); // record the usage counter and alert status (1 extra row)
  return { ...summary, events, d1RowsWrittenThisRun: w };
}

// Compact record of everything the last scan saw, for the dashboard (never used for trading decisions).
function scanSnapshot(list, intel, hist) {
  const r2 = (x) => Math.round(x * 100) / 100;
  return list.map((x) => {
    const f = flowOf(x);
    return { t: x.token, s: x.symbol, nm: x.name, img: x.img, url: x.url, dex: x.dex, pair: x.pair, p: x.price, mc: x.mcap, lq: x.liq,
      age: Number.isFinite(x.ageMin) ? Math.round(x.ageMin) : null, ch: x.change, v: x.volume, b: x.buys, sl: x.sells,
      va: r2(f.volAccel), br: r2(f.buyRatioM5), brh: r2(f.buyRatioH1), life: lifecycle(x, f), lt: r2(liqTrend(hist[x.token] || [])),
      ...(intel[x.token] || { st: "pending" }) };
  }).sort((a, b) => (b.score ?? b.est ?? -1) - (a.score ?? a.est ?? -1) || b.va - a.va);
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
  alerts: "Discord alerts (optional)",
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
    if (k.startsWith("jupiter") && !env.JUPITER_API_KEY && status !== "ok") note = (note ? note + " · " : "") + "tip: add a free JUPITER_API_KEY";
    if (k === "solana_rpc" && !env.SOLANA_RPC_URL && status !== "ok" && status !== "idle")
      note = "the free public Solana server blocks Cloudflare. Fix: add a free Helius RPC URL as the SOLANA_RPC_URL secret";
    if (k === "alerts" && !env.DISCORD_WEBHOOK_URL) note = "off: add a DISCORD_WEBHOOK_URL secret to get buy/sell alerts on your phone";
    if (k === "dexscreener" && h.__backoff && now < h.__backoff) note = `${note ? note + " · " : ""}paused until ${new Date(h.__backoff).toISOString().slice(11, 16)} UTC, retrying automatically`;
    return { key: k, label, status, lastOk: x.ok || null, lastErr: x.err || null, fails: x.fails || 0, calls: x.calls || 0, note };
  });
}

function solChange(h) {
  return h.length > 1 && h.at(-1)[0] - h[0][0] >= 30 * 60000 ? (h.at(-1)[1] / h[0][1] - 1) * 100 : null;
}

async function scanJson(env) {
  await ensureSchema(env.DB);
  const row = await env.DB.prepare("SELECT v FROM kv WHERE k = 'scan'").first();
  return row ? JSON.parse(row.v) : { ts: null, tokens: [] };
}

async function tradesJson(env) {
  await ensureSchema(env.DB);
  const rows = (await env.DB.prepare("SELECT id, token, symbol, strategy, opened_at, closed_at, entry_price, cost_usd, realized, fees, net_pnl, exit_reason, score, regime FROM positions WHERE closed_at IS NOT NULL AND shadow = 0 ORDER BY closed_at LIMIT 1000").all()).results;
  return { start: settings(env).risk.startingCapital, trades: rows };
}

// Everything known about one token. Fields the bot does not collect yet are returned as null and labelled by the UI.
async function tokenJson(env, t) {
  const db = env.DB, s = settings(env), now = Date.now();
  await ensureSchema(db);
  const [scanRow, seriesRow, sec, grave, decisions, positions, kvState, killed] = await Promise.all([
    db.prepare("SELECT v FROM kv WHERE k = 'scan'").first(),
    db.prepare("SELECT v FROM kv WHERE k = 'series'").first(),
    db.prepare("SELECT ts, facts FROM seccache WHERE token = ?").bind(t).first(),
    db.prepare("SELECT * FROM graveyard WHERE token = ?").bind(t).first(),
    db.prepare("SELECT ts, outcome, strategy, score, details FROM decisions WHERE token = ? ORDER BY id DESC LIMIT 20").bind(t).all(),
    db.prepare("SELECT * FROM positions WHERE token = ? AND shadow = 0 ORDER BY opened_at DESC LIMIT 20").bind(t).all(),
    db.prepare("SELECT v FROM kv WHERE k = 'state'").first(),
    db.prepare("SELECT v FROM kv WHERE k = 'killed'").first(),
  ]);
  const scan = scanRow ? JSON.parse(scanRow.v) : { tokens: [] };
  const tok = scan.tokens.find((x) => x.t === t) || null;
  const series = seriesRow ? JSON.parse(seriesRow.v)[t] || [] : [];
  const facts = sec ? JSON.parse(sec.facts) : null;
  const S = kvState ? JSON.parse(kvState.v) : {};
  const holders = facts && facts.supply ? facts.holders.slice(0, 10).map((h) => ({ owner: h.owner, pct: (100 * h.amount) / facts.supply,
    infra: INFRA_OWNERS.has(h.owner) || !!(tok && h.owner === tok.pair) })) : null;
  const open = positions.results.filter((p) => p.closed_at == null);
  // eligibility as of the last scan, using the same rules as the trading engine
  const checks = [];
  const add = (ok, label) => checks.push({ ok, label });
  add(!grave, grave ? "In the Graveyard: never traded" : "Not in the Graveyard");
  add(!!tok, tok ? "Seen in the latest scan" : "Not in the latest scan");
  if (tok) {
    add(tok.lq >= s.risk.minLiquidityUsd, `Liquidity $${Math.round(tok.lq).toLocaleString()} vs minimum $${s.risk.minLiquidityUsd.toLocaleString()}`);
    add(tok.st === "passed" || tok.st === "held", { passed: "Passed security checks", failed: "Failed security checks", pending: "Security check pending (waiting its turn)", low_liq: "Not security-checked (liquidity too low)", buried: "Rejected", halted: "Not analysed: entries halted", held: "Already held" }[tok.st] || tok.st);
    add(!!tok.hits?.length, tok.hits?.length ? `Strategy match: ${tok.hits.map((h) => h.n).join(", ")}` : "No strategy setup right now");
    if (tok.chop != null) add(tok.chop < s.engine.chopMaxFlips, `Chart direction changes: ${tok.chop} in ${s.engine.chopWindow} min (limit ${s.engine.chopMaxFlips - 1})`);
    if (tok.score != null) add(tok.score >= s.engine.minScore, `Score ${tok.score} vs minimum ${s.engine.minScore}`);
    if (tok.block) add(false, tok.block);
    if (tok.test) add(false, "Its strategy is in test mode: test trades only, no account money");
    if (tok.risk) add(false, `Risk engine: ${tok.risk.join("; ")}`);
  }
  add(!open.length, open.length ? "Already holding this token" : "Not currently held");
  const halt = killed && JSON.parse(killed.v) ? "kill switch engaged" : S.last?.halt;
  add(!halt, halt ? `Entries halted: ${halt}` : "Risk engine allowing entries");
  return {
    token: t, scan: tok, scanTs: scan.ts, series,
    facts: facts && { decimals: facts.decimals, mint: facts.mint, freeze: facts.freeze, extensions: facts.extensions, sellOk: facts.sellOk, checkedAt: sec.ts },
    holders, graveyard: grave && { ...grave, reasons: JSON.parse(grave.reasons) },
    decisions: decisions.results.map((d) => ({ ...d, details: JSON.parse(d.details) })),
    positions: positions.results.map((p) => ({ ...p, ...(p.closed_at == null ? positionValue(p, now, s) : {}) })),
    eligible: checks.every((c) => c.ok), checks, exits: s.exits,
    unavailable: ["bonding curve progress", "creator wallet history", "unique buyers / wallet activity", "volume authenticity (wallet-level)"],
  };
}

// Manual paper exit: same lock, sell-quote pricing and accounting as the bot's own exits.
async function closeManually(env, id, frac) {
  const db = env.DB, s = settings(env), now = Date.now();
  await ensureSchema(db);
  frac = Math.min(1, Math.max(0.01, Number(frac) || 1));
  const owner = crypto.randomUUID();
  if (!(await acquireLock(db, owner, now, s.engine.lockSeconds * 1000))) return { error: "A scan is running right now. Try again in a few seconds." };
  try {
    const p = await db.prepare("SELECT * FROM positions WHERE id = ? AND closed_at IS NULL AND shadow = 0").bind(Number(id)).first();
    if (!p) return { error: "That position is not open any more." };
    const kv = await loadKv(db), S = kv.state || {};
    const tok = (kv.scan?.tokens || []).find((x) => x.t === p.token);
    const price = tok?.p ?? p.last_price;
    const health = S.health || {};
    const net = new Net(4, health, env);
    net.gapMs = s.engine.jupiterMinGapMs;
    const full = frac >= 0.999, sold = full ? p.tokens : p.tokens * frac;
    const q = await sellQuote(net, env, s, { token: p.token, price }, p.decimals, sold);
    if (q.state === "unavailable") return { error: "Can't get a sell price right now (price source down). Nothing was sold." };
    if (q.state === "no_route") return { error: "No sell route exists for this token right now, so it can't be sold. Nothing was changed." };
    const fee = s.engine.networkFeeUsd, reason = full ? "manual close" : `manual partial close (${Math.round(frac * 100)}%)`;
    const day = new Date(now).toISOString().slice(0, 10);
    const cash = (S.cash ?? s.risk.startingCapital) + q.usd - fee;
    let realizedToday = S.day === day ? S.realizedToday ?? 0 : 0, consec = S.consecLosses ?? 0;
    const realized = p.realized + q.usd, fees = p.fees + fee, tokens = p.tokens - sold;
    const writes = [db.prepare("INSERT INTO fills (position_id, ts, side, usd, price, impact, fee, reason) VALUES (?, ?, 'sell', ?, ?, ?, ?, ?)").bind(p.id, now, q.usd, price, q.impact, fee, reason)];
    let msg;
    if (full) {
      const pnl = realized - p.cost_usd - fees;
      realizedToday += pnl; consec = pnl <= 0 ? consec + 1 : 0;
      writes.push(db.prepare("UPDATE positions SET closed_at=?, tokens=0, realized=?, fees=?, net_pnl=?, exit_reason=?, last_price=?, exit_value=0, exit_value_ts=? WHERE id=?").bind(now, realized, fees, pnl, reason, price, now, p.id));
      msg = `${pnl > 0 ? "✅" : "🔴"} CLOSE ${p.symbol} ${pnl >= 0 ? "+" : ""}$${pnl.toFixed(2)} — ${reason}`;
    } else {
      writes.push(db.prepare("UPDATE positions SET tokens=?, realized=?, fees=?, last_price=?, exit_value=?, exit_value_ts=? WHERE id=?").bind(tokens, realized, fees, price, (q.usd / sold) * tokens, now, p.id));
      msg = `💰 PARTIAL ${p.symbol} +$${q.usd.toFixed(2)} — ${reason}`;
    }
    writes.push(db.prepare("INSERT INTO events (ts, text) VALUES (?, ?)").bind(now, msg));
    writes.push(putKv(db, "state", { ...S, cash, day, realizedToday, consecLosses: consec, health }));
    await db.batch(writes);
    return { ok: true, message: msg, proceeds: q.usd };
  } finally { await releaseLock(db, owner); }
}

async function stateJson(env) {
  const db = env.DB, s = settings(env);
  await ensureSchema(db);
  const kv = await loadKv(db);
  const [open, closed, recent, grave, events, decisions] = await Promise.all([
    db.prepare("SELECT * FROM positions WHERE closed_at IS NULL ORDER BY opened_at DESC").all(),
    db.prepare("SELECT * FROM positions WHERE closed_at IS NOT NULL ORDER BY closed_at").all(),
    db.prepare("SELECT id, symbol, token, strategy, opened_at, closed_at, cost_usd, net_pnl, exit_reason FROM positions WHERE closed_at IS NOT NULL AND shadow = 0 ORDER BY closed_at DESC LIMIT 40").all(),
    db.prepare("SELECT * FROM graveyard ORDER BY last_seen DESC LIMIT 60").all(),
    db.prepare("SELECT ts, text FROM events ORDER BY id DESC LIMIT 80").all(),
    db.prepare("SELECT ts, token, symbol, outcome, strategy, score, details FROM decisions ORDER BY id DESC LIMIT 40").all(),
  ]);
  const S = kv.state || {}, now = Date.now();
  const cash = S.cash ?? s.risk.startingCapital;
  const closedLive = closed.results.filter((r) => !r.shadow), closedTest = closed.results.filter((r) => r.shadow);
  const testOpen = open.results.filter((p) => p.shadow);
  const brakes = brakesOf(closed.results.slice().reverse(), now, s.risk);
  const modes = S.strat || strategyModes(null, [], now, s.engine, []);
  const openRows = open.results.filter((p) => !p.shadow).map((p) => {
    const v = positionValue(p, now, s);
    return { ...p, value: v.value, chartValue: v.chart, basis: v.basis, gainPct: ((p.realized + v.value) / p.cost_usd - 1) * 100 }; // total return incl. partial sells, at executable value
  });
  const equity = cash + openRows.reduce((a, p) => a + p.value, 0);
  const today = new Date(now).toISOString().slice(0, 10);
  return {
    mode: "PAPER", killed: !!kv.killed, last: S.last || null, cash, equity, start: s.risk.startingCapital,
    realizedToday: S.day === today ? S.realizedToday ?? 0 : 0, open: openRows, recent: recent.results,
    health: healthReport({ ...(S.health || {}), __backoff: S.dexBackoffUntil }, env, now),
    d1: { ...(S.d1?.day === today ? S.d1 : { written: 0 }), limit: s.engine.d1DailyWriteLimit },
    controlsLocked: !env.ACCESS_KEY, schema: kv.schema ?? 0,
    peak: Math.max(S.peak ?? s.risk.startingCapital, equity), consecLosses: S.consecLosses ?? 0,
    openPnl: openRows.reduce((a, p) => a + p.value + p.realized - p.cost_usd, 0),
    solChangeH1: solChange(S.solHist || []), solPrice: (S.solHist || []).at(-1)?.[1] ?? null,
    limits: { maxDailyLossUsd: s.risk.maxDailyLossUsd, maxDrawdownPct: s.risk.maxDrawdownPct, maxConsecutiveLosses: s.risk.maxConsecutiveLosses,
      maxOpenPositions: s.risk.maxOpenPositions, minLiquidityUsd: s.risk.minLiquidityUsd, minScore: s.engine.minScore },
    exits: s.exits,
    brakes: { ...brakes, maxLoss24hUsd: s.risk.maxLoss24hUsd, maxWeeklyLossUsd: s.risk.maxWeeklyLossUsd, strategyLossStreak: s.risk.strategyLossStreak, strategyCooldownMin: s.risk.strategyCooldownMin },
    filters: { chopWindow: s.engine.chopWindow, chopMaxFlips: s.engine.chopMaxFlips, confirmScans: s.engine.confirmScans,
      waiting: Object.entries(S.pending || {}).map(([token, v]) => ({ token, ...v })) },
    strategyModes: STRATEGIES.map((x) => ({ name: x.name, ...(modes[x.name] || { mode: "live" }),
      live: stats(closedLive.filter((r) => r.strategy === x.name)), test: stats(closedTest.filter((r) => r.strategy === x.name)),
      testOpen: testOpen.filter((p) => p.strategy === x.name).length, cooled: brakes.cooled[x.name] || null })),
    rules: { benchAfterTrades: s.engine.benchAfterTrades, benchMaxWinRate: s.engine.benchMaxWinRate, promoteAfterTrades: s.engine.promoteAfterTrades, promoteMinProfitFactor: s.engine.promoteMinProfitFactor },
    calibration: calibrationOf(closedLive),
    alerts: { configured: !!env.DISCORD_WEBHOOK_URL },
    stats: stats(closedLive), byStrategy: groupStats(closedLive, (r) => r.strategy),
    byExit: groupStats(closedLive, (r) => (r.exit_reason || "").split(" (")[0].split(":")[0].replace(/ \+\d+%$/, "")),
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
      if (u.pathname === "/api/scan") return J(await scanJson(env));
      if (u.pathname === "/api/trades") return J(await tradesJson(env));
      if (u.pathname === "/api/token") return J(await tokenJson(env, u.searchParams.get("t") || ""));
      if (req.method !== "POST") return J({ error: "not found" }, 404);
      if (u.pathname === "/api/run") return J(await runCycle(env));
      if (u.pathname === "/api/alert-test") {
        if (!env.DISCORD_WEBHOOK_URL) return J({ error: "Alerts are off. Add a Secret named DISCORD_WEBHOOK_URL (a Discord channel webhook link) in Cloudflare, then Deploy." }, 400);
        const sent = await sendAlert(env, ["✅ Meme Hunter alerts are working. You'll get a message here for every paper buy, sell and brake."], {});
        return J(sent ? { ok: true } : { error: "Discord didn't accept the message. Check the webhook link in DISCORD_WEBHOOK_URL." }, sent ? 200 : 502);
      }
      if (u.pathname === "/api/close") {
        const r = await closeManually(env, u.searchParams.get("id"), u.searchParams.get("frac"));
        return J(r, r.error ? 409 : 200);
      }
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
// Generated from dashboard.html by build_page.py. Edit dashboard.html, then rebuild.
const PAGE = String.raw`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="Meme Hunter">
<meta name="theme-color" content="#05060a">
<title>Meme Hunter AI</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%2305060a'/%3E%3Cpath d='M32 58 20 46 12 30 14 6 26 20 32 18 38 20 50 6 52 30 44 46Z' fill='none' stroke='%23a855f7' stroke-width='3' stroke-linejoin='round'/%3E%3Cpath d='M19 30 28 33 22 36Z M45 30 36 33 42 36Z' fill='%2339ff88'/%3E%3C/svg%3E">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&family=JetBrains+Mono:wght@500;700&display=swap" rel="stylesheet">
<style>
:root{
  --bg:#05060a;--bg2:#0a0c13;--glass:rgba(16,18,28,.68);--glass2:rgba(26,29,44,.7);
  --line:rgba(255,255,255,.07);--line2:rgba(168,85,247,.32);
  --text:#eef1f8;--mute:#8a90a8;--dim:#5a5f77;
  --neon:#39ff88;--neon-d:rgba(57,255,136,.14);--violet:#a855f7;--violet2:#7c3aed;--violet-d:rgba(168,85,247,.16);
  --red:#ff3b5c;--red-d:rgba(255,59,92,.14);--amber:#ffb547;--amber-d:rgba(255,181,71,.14);
  --r:20px;--ff:'Space Grotesk',-apple-system,BlinkMacSystemFont,'SF Pro Display',system-ui,sans-serif;
  --fm:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,monospace;
}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
html,body{margin:0;background:var(--bg);color:var(--text)}
body{font:15px/1.45 var(--ff);min-height:100vh;overflow-x:hidden;-webkit-font-smoothing:antialiased;
  padding:calc(env(safe-area-inset-top) + 66px) 0 calc(env(safe-area-inset-bottom) + 92px);
  background:radial-gradient(900px 520px at 100% -8%,rgba(124,58,237,.26),transparent 62%),
             radial-gradient(700px 480px at -20% 38%,rgba(57,255,136,.07),transparent 62%),var(--bg);background-attachment:fixed}
body::before{content:"";position:fixed;inset:0;pointer-events:none;z-index:0;
  background-image:linear-gradient(rgba(168,85,247,.05) 1px,transparent 1px),linear-gradient(90deg,rgba(168,85,247,.05) 1px,transparent 1px);
  background-size:34px 34px;-webkit-mask-image:linear-gradient(to bottom,#000,transparent 55%);mask-image:linear-gradient(to bottom,#000,transparent 55%)}
button,input,select{font:inherit;color:inherit}
a{color:var(--violet)}
.num{font-family:var(--fm);font-variant-numeric:tabular-nums;letter-spacing:-.02em}
.up{color:var(--neon)}.down{color:var(--red)}.warn{color:var(--amber)}.mute{color:var(--mute)}.dim{color:var(--dim)}.vio{color:var(--violet)}
.sm{font-size:12.5px}.xs{font-size:11px}

/* ---------- top bar ---------- */
.top{position:fixed;top:0;left:0;right:0;z-index:30;display:flex;align-items:center;gap:10px;
  padding:calc(env(safe-area-inset-top) + 10px) 16px 10px;background:linear-gradient(to bottom,rgba(5,6,10,.96),rgba(5,6,10,.78));
  -webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px);border-bottom:1px solid var(--line)}
.brand{display:flex;align-items:center;gap:9px;flex:1;min-width:0}
.brand .wolf{width:34px;height:34px;flex:none}
.brand-t{font-weight:700;letter-spacing:.16em;font-size:12.5px;line-height:1.1;white-space:nowrap}
.brand-t b{color:var(--neon);text-shadow:0 0 12px rgba(57,255,136,.6)}
.brand-t span{display:block;font-weight:500;letter-spacing:.08em;font-size:10.5px;color:var(--mute)}
.pill{display:inline-flex;align-items:center;gap:6px;font-size:11px;font-weight:600;letter-spacing:.08em;padding:5px 10px;border-radius:99px;border:1px solid var(--line);background:var(--glass);white-space:nowrap}
.dot{width:7px;height:7px;border-radius:50%;background:currentColor;box-shadow:0 0 10px currentColor}
.pulse .dot{animation:pulse 1.6s ease-in-out infinite}
@keyframes pulse{50%{opacity:.35;transform:scale(.8)}}
.icon-btn{width:36px;height:36px;border-radius:12px;border:1px solid var(--line);background:var(--glass);display:grid;place-items:center;padding:0;cursor:pointer}
.icon-btn svg{width:18px;height:18px}
.icon-btn.spin svg{animation:spin .8s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}

/* ---------- layout ---------- */
main{position:relative;z-index:1;padding:0 16px;max-width:560px;margin:0 auto}
.view{animation:fadeUp .35s ease both}
@keyframes fadeUp{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
.h-title{display:flex;align-items:flex-end;justify-content:space-between;margin:8px 2px 2px}
.h-title h2{font-size:22px;letter-spacing:.06em;margin:0;font-weight:700}
.h-title h2 em{font-style:normal;color:var(--violet);text-shadow:0 0 18px rgba(168,85,247,.55)}
.card{position:relative;background:var(--glass);border:1px solid var(--line);border-radius:var(--r);padding:16px;margin:12px 0;
  -webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px);box-shadow:0 12px 32px rgba(0,0,0,.38),inset 0 1px 0 rgba(255,255,255,.04)}
.card.v{border-color:var(--line2);box-shadow:0 0 0 1px rgba(168,85,247,.1),0 0 40px rgba(124,58,237,.16),inset 0 1px 0 rgba(255,255,255,.05)}
.card.g{border-color:rgba(57,255,136,.28);box-shadow:0 0 36px rgba(57,255,136,.1),inset 0 1px 0 rgba(255,255,255,.05)}
.card.r{border-color:rgba(255,59,92,.32);box-shadow:0 0 36px rgba(255,59,92,.1)}
.lbl{font-size:11px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--mute)}
.ch{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px}
.ch .light{width:9px;height:9px;border-radius:50%;flex:none}
.light.ok{background:var(--neon);box-shadow:0 0 10px var(--neon)}.light.bad{background:var(--red);box-shadow:0 0 10px var(--red)}
.light.mid{background:var(--amber);box-shadow:0 0 10px var(--amber)}.light.na{background:var(--dim)}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.stat{background:var(--glass2);border:1px solid var(--line);border-radius:14px;padding:11px 12px;min-width:0}
.stat .v{font-family:var(--fm);font-size:17px;font-weight:700;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.stat .s{font-size:11.5px;color:var(--mute);margin-top:1px}
.row{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:10px 0;border-top:1px solid var(--line)}
.row:first-child{border-top:0}
.row>.r{text-align:right;flex:none}
.row .l{min-width:0}
.ell{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
code{font-family:var(--fm);font-size:10.5px;color:var(--dim);word-break:break-all}

/* ---------- buttons, chips ---------- */
.btn{border:0;border-radius:14px;padding:14px 16px;font-weight:700;letter-spacing:.08em;font-size:13px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:8px;transition:transform .12s ease,box-shadow .2s ease,opacity .2s}
.btn:active{transform:scale(.97)}
.btn[disabled]{opacity:.45;pointer-events:none}
.btn.neon{background:linear-gradient(135deg,#39ff88,#00d97e);color:#03140a;box-shadow:0 0 24px rgba(57,255,136,.35)}
.btn.vio{background:linear-gradient(135deg,#a855f7,#7c3aed);color:#fff;box-shadow:0 0 24px rgba(124,58,237,.4)}
.btn.red{background:linear-gradient(135deg,#ff3b5c,#d61f43);color:#fff;box-shadow:0 0 24px rgba(255,59,92,.35)}
.btn.ghost{background:var(--glass2);border:1px solid var(--line);color:var(--text)}
.btns{display:flex;gap:10px}.btns .btn{flex:1}
.chips{display:flex;flex-wrap:wrap;gap:7px}
.chip{border:1px solid var(--line);background:var(--glass2);border-radius:99px;padding:7px 12px;font-size:12px;font-weight:600;letter-spacing:.03em;cursor:pointer;color:var(--mute);transition:all .2s}
.chip.on{color:#fff;border-color:var(--violet);background:var(--violet-d);box-shadow:0 0 16px rgba(168,85,247,.3)}
.tag{display:inline-flex;align-items:center;gap:4px;font-size:10.5px;font-weight:700;letter-spacing:.06em;padding:3px 7px;border-radius:7px;white-space:nowrap}
.tag.g{color:var(--neon);background:var(--neon-d)}.tag.r{color:var(--red);background:var(--red-d)}.tag.a{color:var(--amber);background:var(--amber-d)}
.tag.v{color:#d8b4fe;background:var(--violet-d)}
.brake-row{display:grid;grid-template-columns:1fr auto;gap:4px 10px;padding:7px 0}.brake-row .bar{grid-column:1/-1}.tag.n{color:var(--mute);background:rgba(255,255,255,.05)}
.seg{display:inline-flex;border:1px solid var(--line);border-radius:11px;overflow:hidden;background:var(--glass2)}
.seg button{border:0;background:none;padding:7px 12px;font-size:12px;font-weight:600;color:var(--mute);cursor:pointer}
.seg button.on{background:var(--violet-d);color:#fff}
.switch{display:inline-flex;align-items:center;gap:8px;font-size:12.5px;color:var(--mute);cursor:pointer;user-select:none}
.switch i{width:38px;height:22px;border-radius:99px;background:rgba(255,255,255,.1);position:relative;transition:background .2s}
.switch i::after{content:"";position:absolute;left:3px;top:3px;width:16px;height:16px;border-radius:50%;background:#fff;transition:transform .2s}
.switch.on i{background:var(--violet)}.switch.on i::after{transform:translateX(16px)}

/* ---------- bars ---------- */
.bar{height:7px;border-radius:9px;background:rgba(255,255,255,.07);overflow:hidden}
.bar i{display:block;height:100%;border-radius:9px;background:linear-gradient(90deg,var(--violet2),var(--violet));transition:width .6s ease}
.bar i.g{background:linear-gradient(90deg,#00c96f,var(--neon));box-shadow:0 0 10px rgba(57,255,136,.5)}
.bar i.r{background:linear-gradient(90deg,#c41838,var(--red))}.bar i.a{background:linear-gradient(90deg,#d98a1c,var(--amber))}
.split{display:flex;height:7px;border-radius:9px;overflow:hidden;background:rgba(255,255,255,.07)}
.split b{background:var(--neon);box-shadow:0 0 8px rgba(57,255,136,.5)}.split s{background:var(--red);text-decoration:none}

/* ---------- command hero ---------- */
.hero{padding:20px 18px 16px;overflow:hidden}
.hero::after{content:"";position:absolute;right:-60px;top:-60px;width:220px;height:220px;border-radius:50%;background:radial-gradient(circle,rgba(168,85,247,.28),transparent 65%);pointer-events:none}
.hero-top{display:flex;align-items:center;gap:14px}
.hero .wolf{width:62px;height:62px;flex:none;filter:drop-shadow(0 0 14px rgba(168,85,247,.55))}
.status-big{font-size:22px;font-weight:700;letter-spacing:.12em}
.equity{font-family:var(--fm);font-size:40px;font-weight:700;letter-spacing:-.03em;margin:14px 0 2px;line-height:1.05;text-shadow:0 0 30px rgba(57,255,136,.18)}
.equity .c{font-size:24px;color:var(--mute)}
.spark{width:100%;height:64px;display:block;margin-top:10px}
.meter-row{display:grid;grid-template-columns:1fr auto;gap:4px 10px;align-items:center;padding:7px 0}
.meter-row .bar{grid-column:1/3}

/* ---------- token cards ---------- */
.tk{background:var(--glass);border:1px solid var(--line);border-radius:var(--r);padding:14px;margin:11px 0;cursor:pointer;position:relative;overflow:hidden;
  transition:transform .15s ease,border-color .2s,box-shadow .2s;-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px);animation:fadeUp .35s ease both}
.tk:active{transform:scale(.985)}
.tk.hot{border-color:rgba(57,255,136,.35);box-shadow:0 0 28px rgba(57,255,136,.1)}
.tk.bad{border-color:rgba(255,59,92,.28)}
.tk-top{display:flex;gap:11px;align-items:center}
.logo{width:44px;height:44px;border-radius:13px;flex:none;overflow:hidden;background:linear-gradient(135deg,var(--violet2),#1b1f30);display:grid;place-items:center;font-weight:700;font-size:15px;border:1px solid var(--line)}
.logo img{width:100%;height:100%;object-fit:cover;display:block}
.tk-id{flex:1;min-width:0}
.tk-sym{font-weight:700;font-size:16.5px;display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.tk-sub{font-size:12px;color:var(--mute);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ring{width:50px;height:50px;flex:none;position:relative}
.ring svg{width:50px;height:50px;transform:rotate(-90deg)}
.ring b{position:absolute;inset:0;display:grid;place-items:center;font-family:var(--fm);font-size:14px}
.ring span{position:absolute;bottom:-3px;left:0;right:0;text-align:center;font-size:8.5px;letter-spacing:.12em;color:var(--mute)}
.tk-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:12px 0 10px}
.tk-stats div{min-width:0}.tk-stats .v{font-family:var(--fm);font-size:13.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tk-row{display:grid;grid-template-columns:86px 1fr auto;align-items:center;gap:8px;font-size:11.5px;color:var(--mute);margin:6px 0}
.tk-row .num{color:var(--text);font-size:11.5px}
.tk-chips{display:flex;flex-wrap:wrap;gap:5px;margin-top:10px}
.na-line{font-size:10.5px;color:var(--dim);margin-top:8px;letter-spacing:.02em}
.notice{border:1px dashed rgba(168,85,247,.35);border-radius:14px;padding:11px 12px;font-size:12.5px;color:#cbb6f7;background:rgba(124,58,237,.07);display:flex;gap:10px;align-items:flex-start}
.notice button{margin-left:auto;background:none;border:0;color:var(--mute);font-size:18px;line-height:1;cursor:pointer;padding:0 2px}

/* ---------- charts ---------- */
.chart{width:100%;height:240px;display:block;touch-action:pan-y}
.chart.sm{height:170px}
.chart-empty{height:170px;display:grid;place-items:center;text-align:center;color:var(--mute);font-size:13px;padding:0 20px;border:1px dashed var(--line);border-radius:14px}
.ctrls{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;flex-wrap:wrap}

/* ---------- sheet (token detail) ---------- */
#sheet{position:fixed;inset:0;z-index:40;background:var(--bg);overflow-y:auto;-webkit-overflow-scrolling:touch;transform:translateY(100%);transition:transform .32s cubic-bezier(.2,.8,.2,1);visibility:hidden}
#sheet.open{transform:none;visibility:visible}
#sheet .sheet-top{position:sticky;top:0;z-index:2;display:flex;align-items:center;gap:10px;padding:calc(env(safe-area-inset-top) + 10px) 16px 10px;background:rgba(5,6,10,.92);-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px);border-bottom:1px solid var(--line)}
#sheet main{padding-bottom:calc(env(safe-area-inset-bottom) + 30px)}
.big-price{font-family:var(--fm);font-size:30px;font-weight:700;margin:4px 0}
.check{display:flex;gap:10px;align-items:flex-start;padding:9px 0;border-top:1px solid var(--line)}
.check:first-child{border-top:0}
.check .ic{width:22px;height:22px;border-radius:7px;display:grid;place-items:center;font-size:12px;flex:none;font-weight:700}
.ic.ok{background:var(--neon-d);color:var(--neon)}.ic.bad{background:var(--red-d);color:var(--red)}.ic.mid{background:var(--amber-d);color:var(--amber)}.ic.na{background:rgba(255,255,255,.06);color:var(--mute)}
.check .t{font-size:13.5px;font-weight:600}.check .d{font-size:12px;color:var(--mute)}
.verdict{font-size:20px;font-weight:700;letter-spacing:.1em}
.analysis p{margin:0 0 8px;font-size:13.5px;color:#d5d9e6}
sub{font-size:.7em}

/* ---------- nav ---------- */
nav.tabs{position:fixed;bottom:0;left:0;right:0;z-index:30;display:flex;justify-content:space-around;padding:8px 6px calc(env(safe-area-inset-bottom) + 8px);
  background:linear-gradient(to top,rgba(5,6,10,.98),rgba(9,10,16,.9));-webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px);border-top:1px solid var(--line)}
nav.tabs a{flex:1;display:flex;flex-direction:column;align-items:center;gap:4px;text-decoration:none;color:var(--dim);font-size:9.5px;font-weight:700;letter-spacing:.14em;padding:6px 0;position:relative;transition:color .2s}
nav.tabs a svg{width:23px;height:23px;transition:filter .25s,transform .25s}
nav.tabs a.on{color:var(--neon)}
nav.tabs a.on svg{filter:drop-shadow(0 0 8px rgba(57,255,136,.8));transform:translateY(-1px)}
nav.tabs a.on::before{content:"";position:absolute;top:-9px;width:28px;height:3px;border-radius:3px;background:var(--neon);box-shadow:0 0 14px var(--neon)}

/* ---------- misc ---------- */
#toast{position:fixed;left:16px;right:16px;top:calc(env(safe-area-inset-top) + 70px);z-index:60;padding:13px 14px;border-radius:14px;font-size:13.5px;font-weight:600;
  background:rgba(20,22,34,.96);border:1px solid var(--line2);box-shadow:0 12px 40px rgba(0,0,0,.6);transform:translateY(-20px);opacity:0;transition:all .3s;pointer-events:none}
#toast.show{transform:none;opacity:1}
#toast.err{border-color:rgba(255,59,92,.5)}
.empty{text-align:center;padding:26px 10px;color:var(--mute)}
.empty .wolf{width:64px;height:64px;opacity:.85;margin-bottom:8px}
.feed .row{font-size:13px;align-items:flex-start}
details summary{cursor:pointer;list-style:none}details summary::-webkit-details-marker{display:none}
.wolf .eye{animation:eyes 3.2s ease-in-out infinite}
@keyframes eyes{0%,100%{opacity:1}48%{opacity:1}50%{opacity:.25}52%{opacity:1}}
.skel{height:14px;border-radius:7px;background:linear-gradient(90deg,rgba(255,255,255,.04),rgba(255,255,255,.09),rgba(255,255,255,.04));background-size:200% 100%;animation:sk 1.2s infinite}
@keyframes sk{to{background-position:-200% 0}}
input.pw{width:100%;padding:14px;border-radius:13px;border:1px solid var(--line2);background:var(--bg2);margin:12px 0;font-size:16px}
#view.still .view,#view.still .tk{animation:none}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}
</style>
</head>
<body>
<header class="top">
  <div class="brand"><span id="logoTop"></span><div class="brand-t">MEME <b>HUNTER</b> AI<span>PUMP.FUN · PAPER TRADING</span></div></div>
  <span class="pill" id="statusPill"><span class="dot"></span><span>…</span></span>
  <button class="icon-btn" id="refreshBtn" aria-label="Refresh"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg></button>
</header>
<main id="view"></main>
<div id="sheet"><div class="sheet-top"><button class="icon-btn" id="sheetBack" aria-label="Back"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M15 5l-7 7 7 7"/></svg></button><div id="sheetTitle" style="flex:1;font-weight:700;letter-spacing:.06em" class="ell"></div><span id="sheetActions" style="display:flex;gap:8px"></span></div><main id="sheetBody"></main></div>
<div id="toast"></div>
<nav class="tabs" id="tabs">
  <a href="#command" data-tab="command"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 2l8.5 5v10L12 22l-8.5-5V7z"/><circle cx="12" cy="12" r="3.2"/><path d="M12 2v6.8M20.5 17l-5.7-3.3M3.5 17l5.7-3.3"/></svg>COMMAND</a>
  <a href="#hunter" data-tab="hunter"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 1.5v4M12 18.5v4M1.5 12h4M18.5 12h4"/></svg>HUNTER</a>
  <a href="#trade" data-tab="trade"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 3v18M12 6v14M18 2v16"/><rect x="4" y="7" width="4" height="8" rx="1"/><rect x="10" y="10" width="4" height="6" rx="1"/><rect x="16" y="5" width="4" height="7" rx="1"/></svg>TRADE</a>
  <a href="#intel" data-tab="intel"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="6" y="6" width="12" height="12" rx="2.5"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/><path d="M10 10h4v4h-4z"/></svg>INTEL</a>
  <a href="#vault" data-tab="vault"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="12" cy="12" r="3.5"/><path d="M12 8.5V7M12 17v-1.5M15.5 12H17M7 12h1.5M6.5 20v1.5M17.5 20v1.5"/></svg>VAULT</a>
</nav>

<script>
"use strict";
/* ================================================================ core */
var KEY = null;
try { KEY = localStorage.getItem('mhkey'); } catch (e) {}
(function () {
  var qs = new URLSearchParams(location.search);
  if (qs.get('key')) { KEY = qs.get('key'); try { localStorage.setItem('mhkey', KEY); } catch (e) {} history.replaceState(null, '', location.pathname + location.hash); }
})();
var D = { state: null, scan: null, trades: null, token: {}, tradeSel: null };
var UI = { filter: 'all', pumpOnly: false, sort: 'score', tf: 1, ema: true, hist: 30, dtf: 1, dema: true };
try { var saved = JSON.parse(localStorage.getItem('mhui') || '{}'); Object.assign(UI, saved); } catch (e) {}
function saveUI() { try { localStorage.setItem('mhui', JSON.stringify({ filter: UI.filter, pumpOnly: UI.pumpOnly, sort: UI.sort, tf: UI.tf, ema: UI.ema })); } catch (e) {} }
var $ = function (id) { return document.getElementById(id); };
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function attr(s) { return esc(s); }

function api(path, method) {
  var h = KEY ? { 'x-key': encodeURIComponent(KEY) } : {};
  return fetch(path, { method: method || 'GET', headers: h, cache: 'no-store' }).then(function (r) {
    return r.json().catch(function () { return { error: 'Unexpected response (' + r.status + ')' }; }).then(function (j) {
      if (r.status === 401) { showLogin(!!KEY); throw new Error('locked'); }
      j._status = r.status; return j;
    });
  });
}
function toast(msg, err) { var t = $('toast'); t.textContent = msg; t.className = err ? 'err show' : 'show'; clearTimeout(toast._t); toast._t = setTimeout(function () { t.className = err ? 'err' : ''; }, 3600); }

/* ================================================================ formatting */
function usd(x, compact) {
  if (x == null || !isFinite(x)) return '—';
  var a = Math.abs(x), s = x < 0 ? '-' : '';
  if (compact && a >= 1e9) return s + '$' + (a / 1e9).toFixed(2) + 'B';
  if (compact && a >= 1e6) return s + '$' + (a / 1e6).toFixed(2) + 'M';
  if (compact && a >= 1e4) return s + '$' + (a / 1e3).toFixed(1) + 'K';
  return s + '$' + a.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function sgnUsd(x) { return x == null ? '—' : (x > 0 ? '+' : '') + usd(x); }
function pct(x, dp) { if (x == null || !isFinite(x)) return '—'; return (x > 0 ? '+' : '') + x.toFixed(dp == null ? 1 : dp) + '%'; }
function px(p) {
  if (p == null || !isFinite(p) || p <= 0) return '—';
  if (p >= 1000) return '$' + p.toLocaleString(undefined, { maximumFractionDigits: 0 });
  if (p >= 1) return '$' + p.toFixed(3);
  if (p >= 0.001) return '$' + p.toPrecision(4);
  var s = p.toFixed(20).slice(2), z = 0; while (s[z] === '0') z++;
  return '$0.0<sub>' + z + '</sub>' + s.slice(z, z + 4);
}
function cls(x) { return x > 0 ? 'up' : x < 0 ? 'down' : 'mute'; }
function ago(ts) { if (!ts) return 'never'; var s = Math.round((Date.now() - ts) / 1000); if (s < 45) return 'just now'; var m = Math.round(s / 60); if (m < 60) return m + 'm ago'; var h = Math.round(m / 60); return h < 48 ? h + 'h ago' : Math.round(h / 24) + 'd ago'; }
function ageStr(min) { if (min == null) return 'age ?'; if (min < 60) return min + 'm old'; if (min < 2880) return Math.round(min / 60) + 'h old'; return Math.round(min / 1440) + 'd old'; }
function dur(ms) { var m = Math.round(ms / 60000); return m < 60 ? m + 'm' : Math.floor(m / 60) + 'h ' + (m % 60) + 'm'; }
function short(a) { return a ? a.slice(0, 4) + '…' + a.slice(-4) : '—'; }
function nice(s) { return String(s || '').replace(/_/g, ' '); }

/* ================================================================ wolf mark (original) */
function wolf(cls2) {
  return '<svg class="wolf ' + (cls2 || '') + '" viewBox="0 0 64 64" aria-hidden="true"><defs>' +
    '<linearGradient id="wg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#c084fc"/><stop offset="1" stop-color="#6d28d9"/></linearGradient>' +
    '<radialGradient id="we"><stop offset="0" stop-color="#d9ffe9"/><stop offset=".45" stop-color="#39ff88"/><stop offset="1" stop-color="#39ff88" stop-opacity="0"/></radialGradient></defs>' +
    '<path d="M32 59 19.5 47 11 30 13 5 26 19.5 32 17.5 38 19.5 51 5 53 30 44.5 47Z" fill="rgba(124,58,237,.16)" stroke="url(#wg)" stroke-width="2.4" stroke-linejoin="round"/>' +
    '<path d="M15.5 10.5 24 21M48.5 10.5 40 21" stroke="#a855f7" stroke-width="1.4" opacity=".6"/>' +
    '<path d="M26 19.5 32 29 38 19.5M24 38 32 51 40 38M20 46 26 41M44 46 38 41" fill="none" stroke="url(#wg)" stroke-width="1.6" stroke-linejoin="round" opacity=".85"/>' +
    '<path d="M29 46.5h6L32 50Z" fill="#c084fc"/>' +
    '<g class="eye"><circle cx="23" cy="32.5" r="6" fill="url(#we)" opacity=".55"/><circle cx="41" cy="32.5" r="6" fill="url(#we)" opacity=".55"/>' +
    '<path d="M17.5 30.5 28.5 33 21.5 36.2Z M46.5 30.5 35.5 33 42.5 36.2Z" fill="#39ff88"/></g></svg>';
}

/* ================================================================ charts (canvas, no libraries) */
function candlesFrom(series, tfMin) {
  var b = tfMin * 60000, out = [], cur = null;
  (series || []).forEach(function (p) {
    var k = Math.floor(p[0] / b);
    if (!cur || cur.k !== k) { cur = { k: k, t: p[0], o: p[1], h: p[1], l: p[1], c: p[1] }; out.push(cur); }
    else { cur.h = Math.max(cur.h, p[1]); cur.l = Math.min(cur.l, p[1]); cur.c = p[1]; }
  });
  return out;
}
function emaOf(vals, n) { var k = 2 / (n + 1), e = null; return vals.map(function (v) { e = e == null ? v : v * k + e * (1 - k); return e; }); }

function mountChart(cv, cfg) {
  cv._cfg = cfg; cv._hover = null;
  if (!cv._wired) {
    cv._wired = true;
    var pick = function (ev) {
      var r = cv.getBoundingClientRect(), x = ev.clientX - r.left, c = cv._cfg, n = (c.candles || c.line || []).length;
      if (!n) return;
      var w = r.width - (c.minimal ? 12 : 68), i = Math.round((x - 6) / Math.max(w, 1) * (n - 1)); cv._hover = Math.max(0, Math.min(n - 1, i)); drawChart(cv);
    };
    cv.addEventListener('pointerdown', pick); cv.addEventListener('pointermove', function (e) { if (e.pointerType === 'mouse' || e.buttons) pick(e); });
    var clear = function () { setTimeout(function () { cv._hover = null; drawChart(cv); }, 1400); };
    cv.addEventListener('pointerup', clear); cv.addEventListener('pointerleave', clear);
    if (window.ResizeObserver) new ResizeObserver(function () { drawChart(cv); }).observe(cv);
  }
  drawChart(cv);
}
function drawChart(cv) {
  var c = cv._cfg; if (!c) return;
  var dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) return;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  var g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  var L = 6, R = c.minimal ? 6 : 62, T = c.minimal ? 6 : 12, B = c.minimal ? 4 : 20, w = W - L - R, h = H - T - B;
  var data = c.candles || c.line || [], n = data.length; if (!n) return;
  var lo = Infinity, hi = -Infinity;
  data.forEach(function (d) { lo = Math.min(lo, c.candles ? d.l : d.v); hi = Math.max(hi, c.candles ? d.h : d.v); });
  (c.hlines || []).forEach(function (x) { if (x.v > 0 || c.line) { lo = Math.min(lo, x.v); hi = Math.max(hi, x.v); } });
  if (hi === lo) { hi += Math.abs(hi) * 0.01 || 1; lo -= Math.abs(lo) * 0.01 || 1; }
  var pad = (hi - lo) * 0.08; hi += pad; lo -= pad;
  var X = function (i) { return L + (n === 1 ? w / 2 : i * w / (n - 1)); };
  var Y = function (v) { return T + (hi - v) / (hi - lo) * h; };
  var fmt = c.fmt || function (v) { return v.toPrecision(4); };
  g.font = '500 10px JetBrains Mono, ui-monospace, monospace'; g.textBaseline = 'middle';
  for (var k = 0; k <= 4 && !c.minimal; k++) {
    var v = lo + (hi - lo) * k / 4, y = Y(v);
    g.strokeStyle = 'rgba(255,255,255,.06)'; g.setLineDash([3, 4]); g.beginPath(); g.moveTo(L, y); g.lineTo(L + w, y); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#5a5f77'; g.fillText(fmt(v), L + w + 6, y);
  }
  if (c.candles) {
    var bw = Math.max(2, Math.min(12, w / n * 0.62));
    data.forEach(function (d, i) {
      var up = d.c >= d.o, col = up ? '#39ff88' : '#ff3b5c', x = X(i);
      g.strokeStyle = col; g.lineWidth = 1; g.beginPath(); g.moveTo(x, Y(d.h)); g.lineTo(x, Y(d.l)); g.stroke();
      var y1 = Y(Math.max(d.o, d.c)), y2 = Y(Math.min(d.o, d.c));
      g.fillStyle = col; g.shadowColor = col; g.shadowBlur = 6; g.fillRect(x - bw / 2, y1, bw, Math.max(1.2, y2 - y1)); g.shadowBlur = 0;
    });
  } else {
    var col2 = c.color || '#39ff88', grd = g.createLinearGradient(0, T, 0, T + h);
    grd.addColorStop(0, c.fill || 'rgba(57,255,136,.28)'); grd.addColorStop(1, 'rgba(57,255,136,0)');
    g.beginPath(); data.forEach(function (d, i) { if (i) g.lineTo(X(i), Y(d.v)); else g.moveTo(X(i), Y(d.v)); });
    g.lineTo(X(n - 1), T + h); g.lineTo(X(0), T + h); g.closePath(); g.fillStyle = grd; g.fill();
    g.beginPath(); data.forEach(function (d, i) { if (i) g.lineTo(X(i), Y(d.v)); else g.moveTo(X(i), Y(d.v)); });
    g.strokeStyle = col2; g.lineWidth = 2; g.shadowColor = col2; g.shadowBlur = 10; g.stroke(); g.shadowBlur = 0;
  }
  if (c.ema && c.ema.length) {
    g.beginPath(); c.ema.forEach(function (v, i) { if (i) g.lineTo(X(i), Y(v)); else g.moveTo(X(i), Y(v)); });
    g.strokeStyle = '#a855f7'; g.lineWidth = 1.6; g.shadowColor = '#a855f7'; g.shadowBlur = 8; g.stroke(); g.shadowBlur = 0;
  }
  (c.hlines || []).forEach(function (x) {
    var y = Y(x.v); if (y < T - 2 || y > T + h + 2) return;
    g.strokeStyle = x.color; g.lineWidth = 1.2; g.setLineDash(x.dash ? [5, 4] : []); g.beginPath(); g.moveTo(L, y); g.lineTo(L + w, y); g.stroke(); g.setLineDash([]);
    var tw = g.measureText(x.label).width + 8; g.fillStyle = x.color; g.globalAlpha = .9;
    g.fillRect(L + w - tw - 2, y - 8, tw, 15); g.globalAlpha = 1; g.fillStyle = '#05060a'; g.fillText(x.label, L + w - tw + 2, y);
  });
  g.fillStyle = '#5a5f77'; g.textBaseline = 'alphabetic';
  var tl = function (ts) { var d = new Date(ts); return c.dateLabels ? (d.getMonth() + 1) + '/' + d.getDate() : ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); };
  if (!c.minimal) { g.fillText(tl(data[0].t), L, H - 5); var lt = tl(data[n - 1].t); g.fillText(lt, L + w - g.measureText(lt).width, H - 5); }
  if (cv._hover != null && data[cv._hover]) {
    var i2 = cv._hover, d2 = data[i2], x2 = X(i2), val = c.candles ? d2.c : d2.v;
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(x2, T); g.lineTo(x2, T + h); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#fff'; g.beginPath(); g.arc(x2, Y(val), 3.5, 0, 7); g.fill();
    var lines = c.candles ? ['O ' + fmt(d2.o), 'H ' + fmt(d2.h), 'L ' + fmt(d2.l), 'C ' + fmt(d2.c)] : [fmt(d2.v)];
    lines.unshift(c.dateLabels ? new Date(d2.t).toLocaleString() : tl(d2.t));
    g.font = '600 10.5px JetBrains Mono, ui-monospace, monospace';
    var bw2 = Math.max.apply(null, lines.map(function (s) { return g.measureText(s).width; })) + 16, bh = lines.length * 15 + 8;
    var bx = x2 + 10 + bw2 > L + w ? x2 - bw2 - 10 : x2 + 10;
    g.fillStyle = 'rgba(14,16,26,.94)'; g.strokeStyle = 'rgba(168,85,247,.5)'; g.lineWidth = 1;
    g.beginPath(); if (g.roundRect) g.roundRect(bx, T + 2, bw2, bh, 8); else g.rect(bx, T + 2, bw2, bh); g.fill(); g.stroke();
    g.fillStyle = '#eef1f8'; lines.forEach(function (s, j) { g.fillText(s, bx + 8, T + 18 + j * 15); });
  }
}
function priceFmt(v) {
  if (!isFinite(v)) return ''; if (v >= 1) return v.toFixed(3); if (v >= 0.001) return v.toPrecision(4);
  if (v <= 0) return '0'; if (v < 1e-9) return v.toExponential(1);
  return v.toFixed(Math.min(11, -Math.floor(Math.log10(v)) + 2));
}

/* ================================================================ status */
function botStatus() {
  var s = D.state; if (!s) return { k: 'LOADING', c: 'mute' };
  if (s.killed) return { k: 'KILLED', c: 'down', d: 'Kill switch engaged: no new entries' };
  if (!s.last) return { k: 'STANDBY', c: 'warn', d: 'No scan yet. Tap Scan now, or check the Cron Trigger.' };
  if (Date.now() - s.last.ts > 3 * 60000) return { k: 'STALLED', c: 'warn', d: 'Last scan ' + ago(s.last.ts) + '. Is the Cron Trigger (* * * * *) set?' };
  if (s.last.halt) return { k: 'HALTED', c: 'warn', d: 'Risk engine: ' + s.last.halt };
  return { k: 'HUNTING', c: 'up', d: 'Scanning every minute · paper money' };
}
function paintPill() {
  var b = botStatus(), p = $('statusPill');
  p.className = 'pill ' + b.c + (b.k === 'HUNTING' ? ' pulse' : '');
  p.innerHTML = '<span class="dot"></span><span>' + b.k + '</span>';
}

/* ================================================================ COMMAND */
function renderCommand() {
  var s = D.state; if (!s) return skeleton();
  var b = botStatus(), pnl = s.equity - s.start, L = s.limits;
  var dd = s.peak ? Math.max(0, (s.peak - s.equity) / s.peak) : 0;
  var meters = [
    ['Daily loss used', Math.max(0, -s.realizedToday), L.maxDailyLossUsd, usd(Math.max(0, -s.realizedToday)) + ' / ' + usd(L.maxDailyLossUsd)],
    ['Drawdown from peak', dd, L.maxDrawdownPct, (dd * 100).toFixed(1) + '% / ' + (L.maxDrawdownPct * 100).toFixed(0) + '%'],
    ['Losing streak', s.consecLosses, L.maxConsecutiveLosses, s.consecLosses + ' / ' + L.maxConsecutiveLosses],
    ['Position slots', s.open.length, L.maxOpenPositions, s.open.length + ' / ' + L.maxOpenPositions],
  ];
  var riskMax = Math.max.apply(null, meters.slice(0, 3).map(function (m) { return m[1] / m[2]; }));
  var regimeTag = { strong_bull: 'g', weak_bull: 'g', sideways: 'n', bearish: 'a', panic: 'r' }[s.last && s.last.regime] || 'n';
  var h = '<div class="view">';
  h += '<div class="card v hero"><div class="hero-top">' + wolf() + '<div><div class="lbl">Bot status</div><div class="status-big ' + b.c + '">' + b.k + '</div><div class="sm mute">' + esc(b.d) + '</div></div></div>';
  h += '<div class="lbl" style="margin-top:16px">Paper portfolio</div><div class="equity" id="eqNum">' + usd(s.equity) + '</div>';
  h += '<div class="sm"><span class="' + cls(pnl) + ' num">' + sgnUsd(pnl) + ' (' + pct(pnl / s.start * 100, 2) + ')</span> <span class="mute">all-time · started at ' + usd(s.start) + '</span></div>';
  h += '<canvas class="spark" id="spark"></canvas></div>';
  h += '<div class="grid2">' +
    stat('Available cash', usd(s.cash), '') +
    stat("Today's realized", '<span class="' + cls(s.realizedToday) + '">' + sgnUsd(s.realizedToday) + '</span>', 'UTC day') +
    stat('Unrealized P&L', '<span class="' + cls(s.openPnl) + '">' + sgnUsd(s.openPnl) + '</span>', 'at sell-quote value') +
    stat('Open positions', s.open.length + '<span class="mute" style="font-size:13px"> / ' + L.maxOpenPositions + '</span>', s.open.length ? '<a href="#trade">view trades →</a>' : 'none open') + '</div>';
  h += '<div class="card"><div class="ch"><span class="lbl">Market regime</span><span class="tag ' + regimeTag + '">' + esc(nice(s.last && s.last.regime || 'unknown').toUpperCase()) + '</span></div>' +
    '<div class="grid2"><div><div class="xs mute">SOL price</div><div class="num">' + (s.solPrice ? usd(s.solPrice) : '—') + '</div></div><div><div class="xs mute">SOL 1h change</div><div class="num ' + cls(s.solChangeH1) + '">' + (s.solChangeH1 == null ? 'building history…' : pct(s.solChangeH1, 2)) + '</div></div></div></div>';
  h += '<div class="card ' + (riskMax >= 0.8 ? 'r' : '') + '"><div class="ch"><span class="lbl">Daily risk meter</span><span class="tag ' + (riskMax >= 1 ? 'r' : riskMax >= 0.6 ? 'a' : 'g') + '">' + (riskMax >= 1 ? 'LIMIT HIT' : riskMax >= 0.6 ? 'ELEVATED' : 'NORMAL') + '</span></div>';
  meters.forEach(function (m) { var f = Math.min(1, m[2] ? m[1] / m[2] : 0); h += '<div class="meter-row"><span class="sm">' + m[0] + '</span><span class="num sm mute">' + m[3] + '</span><div class="bar"><i class="' + (f >= 1 ? 'r' : f >= 0.6 ? 'a' : 'g') + '" style="width:' + Math.max(2, f * 100) + '%"></i></div></div>'; });
  h += '</div>';
  h += brakesCard(s);
  h += '<div class="btns" style="margin:14px 0"><button class="btn neon" id="scanBtn"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>SCAN NOW</button>' +
    (s.killed ? '<button class="btn vio" id="resumeBtn">▶ RESUME</button>' : '<button class="btn red" id="killBtn">⛔ KILL SWITCH</button>') + '</div>';
  if (s.killed && s.controlsLocked) h += '<div class="sm warn" style="margin:-4px 2px 10px">Resume needs a password: add an ACCESS_KEY secret in Cloudflare.</div>';
  h += healthCard(s);
  h += alertsCard(s);
  h += '<div class="card feed"><div class="ch"><span class="lbl">Recent activity</span><span class="xs mute">last scan ' + ago(s.last && s.last.ts) + '</span></div>' +
    (s.events.slice(0, 15).map(function (e) { return '<div class="row"><span class="l sm">' + esc(e.text) + '</span><span class="r xs mute">' + ago(e.ts) + '</span></div>'; }).join('') || '<div class="empty sm">No activity yet.</div>') + '</div>';
  h += '<div class="xs dim" style="text-align:center;margin:18px 0">Paper money only · not financial advice</div></div>';
  $('view').innerHTML = h;
  countUp($('eqNum'), s.equity);
  drawEquity($('spark'), true);
  $('scanBtn').onclick = scanNow;
  if ($('killBtn')) $('killBtn').onclick = function () { if (confirm('Engage the kill switch? No new trades will open. Open trades keep being managed.')) control('/api/kill', 'Kill switch engaged'); };
  if ($('resumeBtn')) $('resumeBtn').onclick = function () { control('/api/resume', 'Hunting resumed'); };
  $('alertTestBtn').onclick = function () {
    var b = $('alertTestBtn'); b.disabled = true;
    api('/api/alert-test', 'POST').then(function (r) { toast(r.error ? r.error : 'Test alert sent. Check Discord.', !!r.error); })
      .catch(function (e) { toast(String(e.message || e), true); }).then(function () { b.disabled = false; });
  };
}
function brakesCard(s) {
  var B = s.brakes, cooled = s.strategyModes.filter(function (x) { return x.cooled; });
  var rows = [
    ['Losses, last 24 hours', B.loss24h, B.maxLoss24hUsd],
    ['Losses, last 7 days', B.lossWeek, B.maxWeeklyLossUsd],
  ];
  var hit = rows.some(function (r) { return r[1] >= r[2]; }) || !!B.badHourNow;
  var h = '<div class="card' + (hit ? ' r' : '') + '" id="brakesCard"><div class="ch"><span class="lbl">Extra brakes</span><span class="tag ' + (hit ? 'r' : cooled.length ? 'a' : 'g') + '">' + (hit ? 'BRAKING' : cooled.length ? 'PARTLY ON' : 'CLEAR') + '</span></div>';
  h += '<div class="xs mute" style="margin:-4px 0 8px">Rolling limits that a midnight reset can\'t dodge, plus cool-downs learned from the bot\'s own record.</div>';
  rows.forEach(function (m) { var f = Math.min(1, m[2] ? m[1] / m[2] : 0); h += '<div class="brake-row"><span class="sm">' + m[0] + '</span><span class="num sm mute">' + usd(m[1]) + ' / ' + usd(m[2]) + '</span><div class="bar"><i class="' + (f >= 1 ? 'r' : f >= 0.6 ? 'a' : 'g') + '" style="width:' + Math.max(2, f * 100) + '%"></i></div></div>'; });
  h += '<div class="row sm"><span class="l">Strategies cooling down<div class="xs mute">' + B.strategyLossStreak + ' losses in a row → ' + B.strategyCooldownMin + ' min break</div></span><span class="r sm ' + (cooled.length ? 'warn' : 'mute') + '">' + (cooled.length ? esc(cooled.map(function (x) { return nice(x.name) + ' until ' + new Date(x.cooled.until).toISOString().slice(11, 16); }).join(', ')) + ' UTC' : 'none') + '</span></div>';
  h += '<div class="row sm"><span class="l">Losing hours of the day<div class="xs mute">hours with 8+ trades and a bad record in the last 14 days</div></span><span class="r sm ' + (B.badHours.length ? 'warn' : 'mute') + '">' + (B.badHours.length ? B.badHours.map(function (b) { return String(b.hour).padStart(2, '0') + ':00'; }).join(', ') + ' UTC' : 'none found yet') + '</span></div>';
  return h + '</div>';
}
function alertsCard(s) {
  var on = s.alerts && s.alerts.configured;
  return '<div class="card"><div class="ch"><span class="lbl">Phone alerts</span><span class="tag ' + (on ? 'g' : 'n') + '">' + (on ? 'ON' : 'OFF') + '</span></div>' +
    (on ? '<div class="sm mute" style="margin-bottom:10px">Discord messages for every paper buy, sell, brake and strategy change.</div>'
      : '<div class="sm mute" style="margin-bottom:10px">Get a Discord notification on your phone for every paper buy, sell and brake. In Discord: channel ⚙️ → Integrations → Webhooks → New Webhook → Copy Webhook URL. In Cloudflare, add it as a Secret named <b>DISCORD_WEBHOOK_URL</b> and Deploy.</div>') +
    '<button class="btn ghost" id="alertTestBtn" style="width:100%">SEND TEST ALERT</button></div>';
}
function stat(k, v, s2) { return '<div class="stat"><div class="lbl" style="font-size:10px">' + k + '</div><div class="v">' + v + '</div><div class="s">' + s2 + '</div></div>'; }
function healthCard(s) {
  var ICON = { ok: 'ok', degraded: 'mid', down: 'bad', stale: 'mid', idle: 'na' }, WORD = { ok: 'working', degraded: 'failing sometimes', down: 'not working', stale: 'no recent answer', idle: 'not used yet' };
  var bad = s.health.some(function (x) { return x.status === 'down' || x.status === 'degraded'; });
  var pctW = Math.min(100, Math.round(100 * (s.d1.written || 0) / s.d1.limit));
  var h = '<details class="card ' + (bad ? 'r' : '') + '"' + (bad ? ' open' : '') + '><summary class="ch" style="margin:0"><span class="lbl">Data feeds</span><span class="tag ' + (bad ? 'r' : 'g') + '">' + (bad ? 'PROBLEMS' : 'ALL CLEAR') + ' ▾</span></summary><div style="margin-top:10px">';
  s.health.forEach(function (x) { h += '<div class="row sm"><div class="l"><span class="light ' + ICON[x.status] + '" style="display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:8px"></span>' + esc(x.label) + (x.note ? '<div class="xs mute" style="margin-left:16px">' + esc(x.note) + '</div>' : '') + '</div><span class="r xs ' + (x.status === 'ok' ? 'up' : x.status === 'idle' ? 'mute' : 'down') + '">' + WORD[x.status] + '</span></div>'; });
  h += '<div class="row sm"><div class="l" style="flex:1">Database writes today<div class="bar" style="margin-top:6px"><i class="' + (pctW > 80 ? 'r' : '') + '" style="width:' + Math.max(1, pctW) + '%"></i></div></div><span class="r xs mute num">' + (s.d1.written || 0).toLocaleString() + ' / ' + s.d1.limit.toLocaleString() + '</span></div>';
  if (s.controlsLocked) h += '<div class="xs warn" style="margin-top:6px">🔓 No password set: Reset and Resume are disabled until an ACCESS_KEY secret is added.</div>';
  return h + '</div></details>';
}
function countUp(el, to) {
  if (!el) return; var from = countUp.last == null ? to * 0.96 : countUp.last; countUp.last = to;
  if (from === to || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = usd(to); return; }
  var t0 = performance.now(), d = 700;
  (function step(t) { var k = Math.min(1, (t - t0) / d), e = 1 - Math.pow(1 - k, 3); el.textContent = usd(from + (to - from) * e); if (k < 1) requestAnimationFrame(step); })(t0);
}
function equityPoints() {
  if (!D.trades || !D.state) return null;
  var eq = D.trades.start, pts = [{ t: D.trades.trades.length ? D.trades.trades[0].opened_at : Date.now() - 3600000, v: eq }];
  D.trades.trades.forEach(function (t) { eq += t.net_pnl; pts.push({ t: t.closed_at, v: eq }); });
  pts.push({ t: Date.now(), v: D.state.equity });
  return pts;
}
function drawEquity(cv, spark) {
  if (!cv) return; var pts = equityPoints();
  if (!pts) { loadTrades().then(function () { if (document.body.contains(cv)) drawEquity(cv, spark); }); return; }
  var up = pts[pts.length - 1].v >= pts[0].v;
  mountChart(cv, { line: pts, color: up ? '#39ff88' : '#ff3b5c', fill: up ? 'rgba(57,255,136,.25)' : 'rgba(255,59,92,.25)', fmt: function (v) { return '$' + v.toFixed(0); }, dateLabels: true,
    hlines: spark ? [] : [{ v: pts[0].v, color: '#5a5f77', label: 'start', dash: true }], minimal: !!spark });
}

/* ================================================================ HUNTER */
var FILTERS = [['all', 'All'], ['new', 'New launches'], ['momentum', 'Early momentum'], ['breakout', 'Breakouts'], ['pullback', 'Pullbacks'], ['graduated', 'Graduated'], ['risky', 'High-risk']];
function isPump(t) { return t.dex === 'pumpfun' || t.dex === 'pumpswap' || /pump$/.test(t.t); }
function hasHit(t, names) { return (t.hits || []).some(function (h) { return names.indexOf(h.n) >= 0; }); }
function risky(t) { return t.st === 'failed' || t.st === 'buried' || (t.warns && t.warns.length) || t.lt < -20; }
function passFilter(t, f) {
  if (f === 'new') return t.age != null && t.age < 60;
  if (f === 'momentum') return hasHit(t, ['early_momentum']);
  if (f === 'breakout') return hasHit(t, ['breakout', 'consolidation_expansion']);
  if (f === 'pullback') return hasHit(t, ['pullback']);
  if (f === 'graduated') return t.dex === 'pumpswap';
  if (f === 'risky') return risky(t);
  return true;
}
function gradTag(t) {
  if (t.dex === 'pumpswap') return '<span class="tag v">GRADUATED · PUMPSWAP</span>';
  if (t.dex === 'pumpfun') return '<span class="tag a">BONDING CURVE</span>';
  if (/pump$/.test(t.t)) return '<span class="tag n">PUMP.FUN ORIGIN · ' + esc(String(t.dex).toUpperCase()) + '</span>';
  return '<span class="tag n">' + esc(String(t.dex || 'DEX').toUpperCase()) + '</span>';
}
var ST = { passed: ['g', 'SECURITY ✓'], failed: ['r', 'SECURITY ✗'], buried: ['r', 'REJECTED'], pending: ['n', 'CHECK PENDING'], low_liq: ['n', 'LOW LIQUIDITY'], held: ['v', 'IN POSITION'], halted: ['a', 'PAUSED'] };
function logo(t, size) {
  var ini = esc(String(t.s || '?').replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || '?');
  var st = size ? ' style="width:' + size + 'px;height:' + size + 'px;border-radius:' + Math.round(size / 3.4) + 'px"' : '';
  return '<div class="logo"' + st + '>' + (t.img ? '<img src="' + attr(t.img) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.textContent=\'' + ini + '\'">' : ini) + '</div>';
}
function ring(t) {
  var v = t.score != null ? t.score : t.est, lab = t.score != null ? 'SCORE' : 'EST';
  if (v == null) return '<div class="ring"><svg viewBox="0 0 50 50"><circle cx="25" cy="25" r="21" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="4"/></svg><b class="dim">—</b><span>SCORE</span></div>';
  var c = 2 * Math.PI * 21, col = v >= (D.state ? D.state.limits.minScore : 65) ? '#39ff88' : v >= 50 ? '#a855f7' : '#ffb547';
  return '<div class="ring"><svg viewBox="0 0 50 50"><circle cx="25" cy="25" r="21" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="4"/><circle cx="25" cy="25" r="21" fill="none" stroke="' + col + '" stroke-width="4" stroke-linecap="round" stroke-dasharray="' + (c * v / 100).toFixed(1) + ' ' + c.toFixed(1) + '" style="filter:drop-shadow(0 0 4px ' + col + ')"/></svg><b style="color:' + col + '">' + Math.round(v) + '</b><span>' + lab + '</span></div>';
}
function tokenCard(t, i) {
  var st = ST[t.st] || ['n', nice(t.st).toUpperCase()];
  var hot = t.score != null && D.state && t.score >= D.state.limits.minScore;
  var b5 = t.b ? t.b.m5 : 0, s5 = t.sl ? t.sl.m5 : 0, br = Math.round((t.br || 0) * 100);
  var h = '<article class="tk ' + (hot ? 'hot' : risky(t) ? 'bad' : '') + '" data-t="' + attr(t.t) + '" style="animation-delay:' + Math.min(i, 10) * 30 + 'ms">';
  h += '<div class="tk-top">' + logo(t) + '<div class="tk-id"><div class="tk-sym">$' + esc(t.s) + ' ' + gradTag(t) + '</div><div class="tk-sub">' + esc(t.nm || '') + ' · ' + ageStr(t.age) + ' · ' + esc(nice(t.life)) + '</div></div>' + ring(t) + '</div>';
  h += '<div class="tk-stats"><div><div class="xs mute">Price</div><div class="v">' + px(t.p) + '</div><div class="xs ' + cls(t.ch && t.ch.m5) + '">' + pct(t.ch && t.ch.m5) + ' 5m</div></div>' +
    '<div><div class="xs mute">Market cap</div><div class="v">' + usd(t.mc, true) + '</div><div class="xs ' + cls(t.ch && t.ch.h1) + '">' + pct(t.ch && t.ch.h1) + ' 1h</div></div>' +
    '<div><div class="xs mute">Liquidity</div><div class="v">' + usd(t.lq, true) + '</div><div class="xs ' + cls(t.lt) + '">' + (t.lt ? pct(t.lt) + ' trend' : '&nbsp;') + '</div></div></div>';
  var va = Math.min(1, (t.va || 0) / 4);
  h += '<div class="tk-row"><span>Volume accel</span><div class="bar"><i class="' + (t.va >= 1.5 ? 'g' : '') + '" style="width:' + Math.max(2, va * 100) + '%"></i></div><span class="num">×' + (t.va || 0).toFixed(1) + '</span></div>';
  h += '<div class="tk-row"><span>Buys / sells 5m</span><div class="split"><b style="width:' + br + '%"></b><s style="flex:1"></s></div><span class="num">' + b5 + '/' + s5 + '</span></div>';
  h += '<div class="tk-chips"><span class="tag ' + st[0] + '">' + st[1] + '</span>';
  (t.hits || []).forEach(function (x) { h += '<span class="tag v">' + esc(nice(x.n).toUpperCase()) + '</span>'; });
  if (t.out === 'bought') h += '<span class="tag g">BOUGHT</span>';
  if (t.out === 'test_buy') h += '<span class="tag v">TEST TRADE</span>';
  if (t.out === 'confirming') h += '<span class="tag a">CONFIRMING</span>';
  if (t.block && /^choppy/.test(t.block)) h += '<span class="tag a">CHOPPY</span>';
  if (t.block && /^strategy cooling/.test(t.block)) h += '<span class="tag a">COOLING DOWN</span>';
  if (t.risk) h += '<span class="tag a">RISK BLOCKED</span>';
  if (t.fails && t.fails.length) h += '<span class="tag r" style="white-space:normal">' + esc(t.fails[0]) + '</span>';
  h += '</div><div class="na-line">◌ Bonding curve % · creator wallet · unique buyers: not tracked yet (Stage 1)</div></article>';
  return h;
}
function renderHunter() {
  var sc = D.scan; if (!sc) { loadScan().then(function () { if (route().tab === 'hunter') renderHunter(); }); return skeleton(); }
  var list = sc.tokens.filter(function (t) { return (!UI.pumpOnly || isPump(t)) && passFilter(t, UI.filter); });
  list.sort(UI.sort === 'new' ? function (a, b) { return (a.age == null ? 1e9 : a.age) - (b.age == null ? 1e9 : b.age); }
    : UI.sort === 'volume' ? function (a, b) { return (b.va || 0) - (a.va || 0); }
    : function (a, b) { return (b.score != null ? b.score : b.est != null ? b.est : -1) - (a.score != null ? a.score : a.est != null ? a.est : -1); });
  var pumpCount = sc.tokens.filter(isPump).length;
  var h = '<div class="view"><div class="h-title"><h2>PUMP.FUN <em>HUNTER</em></h2><span class="xs mute">scan ' + ago(sc.ts) + '</span></div>';
  var dismissed = false; try { dismissed = localStorage.getItem('mh_notice1') === '1'; } catch (e) {}
  if (!dismissed) h += '<div class="notice" style="margin:12px 0"><span>◌</span><span>Discovery currently comes from DEX Screener feeds. Pump.fun on-chain data (bonding-curve %, creator wallets, unique buyers) arrives with <b>Stage 1</b>. Until then those fields are marked ◌ instead of guessed.</span><button id="dismissNotice" aria-label="Dismiss">×</button></div>';
  h += '<div class="chips" style="margin:12px 0 10px">' + FILTERS.map(function (f) { return '<button class="chip' + (UI.filter === f[0] ? ' on' : '') + '" data-f="' + f[0] + '">' + f[1] + '</button>'; }).join('') + '</div>';
  h += '<div class="ctrls"><span class="switch' + (UI.pumpOnly ? ' on' : '') + '" id="pumpSw"><i></i>Pump.fun only (' + pumpCount + ')</span>' +
    '<div class="seg" id="sortSeg"><button data-s="score" class="' + (UI.sort === 'score' ? 'on' : '') + '">Score</button><button data-s="new" class="' + (UI.sort === 'new' ? 'on' : '') + '">Newest</button><button data-s="volume" class="' + (UI.sort === 'volume' ? 'on' : '') + '">Volume</button></div></div>';
  h += '<div class="xs mute" style="margin:2px 2px 0">' + list.length + ' of ' + sc.tokens.length + ' tokens from the last scan</div>';
  h += list.map(tokenCard).join('') || '<div class="card empty">' + wolf() + '<div>No tokens match this filter right now.</div><div class="xs" style="margin-top:6px">Most memecoins fail the checks. Patience is part of the hunt.</div></div>';
  $('view').innerHTML = h + '</div>';
  document.querySelectorAll('[data-f]').forEach(function (b) { b.onclick = function () { UI.filter = b.dataset.f; saveUI(); renderHunter(); }; });
  document.querySelectorAll('#sortSeg button').forEach(function (b) { b.onclick = function () { UI.sort = b.dataset.s; saveUI(); renderHunter(); }; });
  $('pumpSw').onclick = function () { UI.pumpOnly = !UI.pumpOnly; saveUI(); renderHunter(); };
  if ($('dismissNotice')) $('dismissNotice').onclick = function () { try { localStorage.setItem('mh_notice1', '1'); } catch (e) {} renderHunter(); };
  document.querySelectorAll('.tk').forEach(function (el) { el.onclick = function () { openToken(el.dataset.t); }; });
}

/* ================================================================ TOKEN DETAIL */
function openToken(t) { location.hash = 't/' + encodeURIComponent(t); }
function renderToken(t) {
  var sh = $('sheet'); sh.classList.add('open'); document.body.style.overflow = 'hidden';
  var cached = D.token[t];
  $('sheetTitle').textContent = cached && cached.scan ? '$' + cached.scan.s : short(t);
  if (!cached) $('sheetBody').innerHTML = '<main>' + skeletonHtml() + '</main>';
  else paintToken(cached);
  api('/api/token?t=' + encodeURIComponent(t)).then(function (d) { if (d.error) throw new Error(d.error); D.token[t] = d; if (route().token === t) paintToken(d); })
    .catch(function (e) { if (e.message !== 'locked') toast('Could not load token: ' + e.message, true); });
}
function closeSheet() { $('sheet').classList.remove('open'); document.body.style.overflow = ''; }
function paintToken(d) {
  var t = d.scan || { t: d.token, s: (d.positions[0] && d.positions[0].symbol) || short(d.token) };
  $('sheetTitle').innerHTML = '$' + esc(t.s);
  $('sheetActions').innerHTML = '<button class="icon-btn" id="copyAddr" aria-label="Copy address"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg></button>' +
    (t.url ? '<a class="icon-btn" href="' + attr(t.url) + '" target="_blank" rel="noopener" aria-label="Open on DEX Screener"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg></a>' : '');
  var h = '<div class="view">';
  // header
  h += '<div class="card v"><div class="tk-top">' + logo(t, 52) + '<div class="tk-id"><div class="tk-sym" style="font-size:19px">$' + esc(t.s) + '</div><div class="tk-sub">' + esc(t.nm || '') + '</div><code>' + esc(d.token) + '</code></div>' + (d.scan ? ring(t) : '') + '</div>';
  if (d.scan) {
    h += '<div class="big-price">' + px(t.p) + '</div><div class="chips">' + ['m5', 'h1', 'h6', 'h24'].map(function (w) { return '<span class="tag ' + (t.ch[w] > 0 ? 'g' : t.ch[w] < 0 ? 'r' : 'n') + '">' + w.toUpperCase() + ' ' + pct(t.ch[w]) + '</span>'; }).join('') + '</div>';
    h += '<div class="tk-chips">' + gradTag(t) + '<span class="tag ' + (ST[t.st] || ['n'])[0] + '">' + (ST[t.st] || ['', nice(t.st)])[1] + '</span><span class="tag n">' + esc(nice(t.life).toUpperCase()) + '</span></div>';
  } else h += '<div class="sm mute" style="margin-top:10px">Not in the latest scan, so live market data isn\'t available for this token.</div>';
  h += '</div>';
  // chart
  h += '<div class="card"><div class="ctrls"><span class="lbl">Price</span><span style="display:flex;gap:8px"><div class="seg" id="dtf">' + [1, 3, 5].map(function (m) { return '<button data-m="' + m + '" class="' + (UI.dtf === m ? 'on' : '') + '">' + (m === 1 ? 'LINE' : m + 'm') + '</button>'; }).join('') + '</div><button class="chip' + (UI.dema ? ' on' : '') + '" id="demaBtn" style="padding:6px 10px">EMA 9</button></span></div>';
  h += d.series.length >= 3 ? '<canvas class="chart" id="tchart"></canvas><div class="xs dim" style="margin-top:6px">Line = the bot\'s once-a-minute price samples (last ' + d.series.length + ' min); 3m/5m candles are built from them. VWAP: unavailable, per-candle volume isn\'t stored yet.</div>'
    : '<div class="chart-empty">Not enough price history yet. The bot keeps minute-by-minute prices for held tokens and tokens with at least ' + usd(D.state ? D.state.limits.minLiquidityUsd : 25000, true) + ' liquidity.</div>';
  h += '</div>';
  // market
  if (d.scan) {
    h += '<div class="grid2">' + stat('Market cap', usd(t.mc, true), '') + stat('Liquidity', usd(t.lq, true), t.lt ? '<span class="' + cls(t.lt) + '">' + pct(t.lt) + ' while watched</span>' : 'trend building') +
      stat('Volume 5m', usd(t.v.m5, true), '1h ' + usd(t.v.h1, true)) + stat('Volume accel', '×' + (t.va || 0).toFixed(2), 'last 5m vs 1h average') + stat('Age', ageStr(t.age), 'since pool created') + stat('Liq / mcap', t.mc ? (t.lq / t.mc * 100).toFixed(1) + '%' : '—', 'real depth vs paper value') + '</div>';
  }
  // bonding curve
  h += '<div class="card"><div class="ch"><span class="lbl">Bonding curve</span><span class="light na"></span></div>';
  if (t.dex === 'pumpswap') h += '<div class="sm">Graduated: trading on <b>PumpSwap</b>.</div><div class="xs mute" style="margin-top:6px">Graduation is not proof of safety. The same checks still apply.</div>';
  else if (t.dex === 'pumpfun') h += '<div class="sm">Still on the Pump.fun bonding curve.</div><div class="xs mute" style="margin-top:6px">◌ Progress % is not available yet: it needs the Stage 1 on-chain curve reader.</div>';
  else h += '<div class="sm mute">◌ Not a Pump.fun bonding-curve market' + (d.scan ? ' (' + esc(t.dex) + ')' : '') + ', or curve data not available yet (Stage 1).</div>';
  h += '</div>';
  // analysis
  h += '<div class="card v analysis"><div class="ch"><span class="lbl">Hunter analysis</span><span class="tag v">RULE-BASED</span></div>' + analysis(d) + '</div>';
  // security
  h += '<div class="card"><div class="ch"><span class="lbl">Security checks</span>' + (d.facts ? '<span class="xs mute">checked ' + ago(d.facts.checkedAt) + '</span>' : '') + '</div>' + securityChecks(d) + '</div>';
  // holders
  h += '<div class="card"><div class="ch"><span class="lbl">Holder distribution</span>' + (d.scan && d.scan.top10 != null ? '<span class="tag ' + (d.scan.top10 > 35 ? 'r' : d.scan.top10 > 24.5 ? 'a' : 'g') + '">TOP 10: ' + d.scan.top10 + '%</span>' : '') + '</div>';
  if (d.holders) h += d.holders.map(function (x, i) { return '<div class="tk-row" style="grid-template-columns:22px 1fr 58px"><span class="num">' + (i + 1) + '</span><div><div class="xs ' + (x.infra ? 'vio' : '') + '">' + (x.infra ? 'Pool / infrastructure (excluded)' : short(x.owner)) + '</div><div class="bar" style="margin-top:3px"><i class="' + (x.infra ? '' : x.pct > 10 ? 'r' : 'g') + '" style="width:' + Math.min(100, x.pct * 2) + '%"></i></div></div><span class="num" style="text-align:right">' + x.pct.toFixed(2) + '%</span></div>'; }).join('');
  else h += '<div class="sm mute">Not checked yet. Holder data is fetched during the security check.</div>';
  h += '</div>';
  // creator
  h += '<div class="card"><div class="ch"><span class="lbl">Creator wallet</span><span class="light na"></span></div><div class="sm mute">◌ Not available yet. Creator history (past launches, dumps, funding sources) comes with Stage 1.</div></div>';
  // buy/sell
  if (d.scan) {
    h += '<div class="card"><div class="ch"><span class="lbl">Buy / sell activity</span><span class="xs mute">transaction counts</span></div>';
    ['m5', 'h1', 'h6', 'h24'].forEach(function (w) { var b = t.b[w], s2 = t.sl[w], tot = Math.max(b + s2, 1); h += '<div class="tk-row" style="grid-template-columns:34px 1fr 92px"><span class="num">' + w + '</span><div class="split"><b style="width:' + (b / tot * 100) + '%"></b><s style="flex:1"></s></div><span class="num" style="text-align:right"><span class="up">' + b + '</span> / <span class="down">' + s2 + '</span></span></div>'; });
    h += '<div class="xs dim" style="margin-top:6px">◌ Unique buyers and wallet-level activity: Stage 1.</div></div>';
  }
  // strategies
  h += '<div class="card"><div class="ch"><span class="lbl">Strategy signals</span></div>';
  h += (t.hits && t.hits.length ? t.hits.map(function (x) { return '<div class="check"><div class="ic ok">✓</div><div><div class="t">' + esc(nice(x.n)) + ' <span class="xs mute">confidence ' + Math.round(x.c * 100) + '%</span></div><div class="d">' + x.r.map(esc).join(' · ') + '</div></div></div>'; }).join('') : '<div class="sm mute">No strategy setup in the latest scan.</div>');
  if (d.decisions.length) h += '<div class="lbl" style="margin:14px 0 4px">Decision history</div>' + d.decisions.slice(0, 8).map(function (x) { return '<div class="row sm"><div class="l"><span class="tag ' + (x.outcome === 'bought' ? 'g' : x.outcome === 'test_buy' ? 'v' : x.outcome === 'signal' || x.outcome === 'confirming' ? 'a' : 'n') + '">' + esc(nice(x.outcome).toUpperCase()) + '</span> ' + esc(nice(x.strategy)) + (x.details.risk ? '<div class="xs down">' + esc(x.details.risk.join('; ')) + '</div>' : '') + '</div><span class="r"><span class="num">' + x.score + '</span><div class="xs mute">' + ago(x.ts) + '</div></span></div>'; }).join('');
  h += '</div>';
  // eligibility
  h += '<div class="card ' + (d.eligible ? 'g' : 'r') + '"><div class="ch"><span class="lbl">Paper-trading eligibility</span></div><div class="verdict ' + (d.eligible ? 'up' : 'down') + '">' + (d.eligible ? 'ELIGIBLE' : 'NOT ELIGIBLE') + '</div><div class="xs mute" style="margin-bottom:8px">As of the last scan. The bot enters automatically when every check passes. There is no manual buy.</div>' +
    d.checks.map(function (c) { return '<div class="check"><div class="ic ' + (c.ok ? 'ok' : 'bad') + '">' + (c.ok ? '✓' : '✗') + '</div><div class="t" style="font-weight:500">' + esc(c.label) + '</div></div>'; }).join('') + '</div>';
  // positions in token
  if (d.positions.length) h += '<div class="card"><div class="ch"><span class="lbl">Your paper trades in this token</span></div>' + d.positions.map(function (p) { return '<div class="row sm"><div class="l">' + esc(nice(p.strategy)) + '<div class="xs mute">' + (p.closed_at ? esc(p.exit_reason) + ' · ' + ago(p.closed_at) : 'OPEN · ' + esc(p.basis)) + '</div></div><span class="r num ' + cls(p.closed_at ? p.net_pnl : p.value + p.realized - p.cost_usd) + '">' + sgnUsd(p.closed_at ? p.net_pnl : p.value + p.realized - p.cost_usd) + '</span></div>'; }).join('') + '</div>';
  if (d.graveyard) h += '<div class="card r"><div class="ch"><span class="lbl">🪦 Graveyard record</span><span class="xs mute">×' + d.graveyard.times + '</span></div>' + d.graveyard.reasons.map(function (r) { return '<div class="sm down">' + esc(r) + '</div>'; }).join('') + '</div>';
  $('sheetBody').innerHTML = h + '</div>';
  $('copyAddr').onclick = function () { (navigator.clipboard ? navigator.clipboard.writeText(d.token) : Promise.reject()).then(function () { toast('Address copied'); }, function () { prompt('Copy the address:', d.token); }); };
  document.querySelectorAll('#dtf button').forEach(function (b) { b.onclick = function () { UI.dtf = +b.dataset.m; paintToken(d); }; });
  $('demaBtn').onclick = function () { UI.dema = !UI.dema; paintToken(d); };
  if ($('tchart')) priceChart($('tchart'), d.series, UI.dtf, UI.dema, []);
}
// The bot samples prices once a minute, so 1-minute "candles" would have a single price each (O=H=L=C).
// tf 1 therefore draws an honest line; 3m / 5m draw real candles from 3-5 samples each.
function priceChart(cv, series, tf, emaOn, hlines) {
  if (tf === 1) {
    var pts = (series || []).map(function (p) { return { t: p[0], v: p[1] }; }), up = pts.length < 2 || pts[pts.length - 1].v >= pts[0].v;
    mountChart(cv, { line: pts, color: up ? '#39ff88' : '#ff3b5c', fill: up ? 'rgba(57,255,136,.22)' : 'rgba(255,59,92,.22)',
      ema: emaOn && pts.length > 3 ? emaOf(pts.map(function (p) { return p.v; }), 9) : null, hlines: hlines, fmt: priceFmt });
    return;
  }
  var cs = candlesFrom(series, tf);
  mountChart(cv, { candles: cs, ema: emaOn && cs.length > 3 ? emaOf(cs.map(function (c) { return c.c; }), 9) : null, hlines: hlines, fmt: priceFmt });
}
function analysis(d) {
  var t = d.scan, out = [];
  if (d.graveyard) out.push('<p><b class="down">Dangerous.</b> The bot permanently rejected this token: ' + esc(d.graveyard.reasons.join('; ')) + '.</p>');
  if (!t) { out.push('<p class="mute">Not in the latest scan, so there is no fresh market data to analyse.</p>'); return out.join(''); }
  if (t.st === 'failed') out.push('<p><b class="down">Failed security.</b> ' + esc((t.fails || []).join('; ')) + '.</p>');
  if (t.st === 'passed') out.push('<p><b class="up">Passed the security gate.</b> ' + (t.mint || t.freeze ? '' : 'Mint and freeze authority are revoked. ') + (t.top10 != null ? 'Top-10 wallets hold ' + t.top10 + '% (pool accounts excluded). ' : '') + (t.sell === true ? 'A real sell route exists.' : '') + '</p>');
  if (t.st === 'low_liq') out.push('<p>Liquidity of ' + usd(t.lq, true) + ' is below the bot\'s minimum, so it was not security-checked or considered for a trade.</p>');
  if (t.st === 'pending') out.push('<p>Waiting for its security check. The bot checks a few tokens per scan to stay within free-plan limits.</p>');
  if (t.warns && t.warns.length) out.push('<p class="warn">Warnings: ' + esc(t.warns.join('; ')) + '.</p>');
  var flow = [];
  if (t.va >= 1.5) flow.push('volume is accelerating (×' + t.va.toFixed(1) + ' the hourly pace)');
  if (t.br >= 0.6) flow.push('buyers dominate the last 5 minutes (' + Math.round(t.br * 100) + '% of transactions)');
  if (t.br <= 0.4 && (t.b.m5 + t.sl.m5) > 5) flow.push('sellers dominate the last 5 minutes');
  if (t.lt <= -20) flow.push('liquidity has dropped ' + Math.abs(t.lt).toFixed(0) + '% while watched, a classic warning sign');
  if (t.ch.h1 > 80) flow.push('it is up ' + t.ch.h1.toFixed(0) + '% in an hour, so exhaustion risk is high');
  if (flow.length) out.push('<p>Market: ' + esc(flow.join('; ')) + '.</p>');
  if (t.hits && t.hits.length) out.push('<p><b class="vio">Setup detected:</b> ' + esc(t.hits.map(function (h) { return nice(h.n); }).join(', ')) + '.' + (t.score != null ? ' Scored ' + t.score + ' with a ' + t.rt + '% round-trip cost.' : '') + '</p>');
  if (t.block) out.push('<p class="warn">On hold: ' + esc(t.block) + '.</p>');
  if (t.test) out.push('<p class="vio">This setup\'s strategy is in test mode, so it only makes test trades (no account money) until its record earns a promotion.</p>');
  if (t.risk) out.push('<p class="warn">The risk engine blocked the trade: ' + esc(t.risk.join('; ')) + '.</p>');
  out.push('<p class="xs dim">Generated from the bot\'s own checks, not a prediction. Creator and wallet-level analysis isn\'t available yet.</p>');
  return out.join('');
}
function securityChecks(d) {
  var t = d.scan || {}, f = d.facts, rows = [];
  var add = function (st, title, desc) { rows.push('<div class="check"><div class="ic ' + st + '">' + { ok: '✓', bad: '✗', mid: '!', na: '◌' }[st] + '</div><div><div class="t">' + title + '</div><div class="d">' + desc + '</div></div></div>'); };
  if (!f) {
    add('na', 'Not security-checked yet', t.st === 'low_liq' ? 'Liquidity is below the minimum, so the bot skips the on-chain check.' : 'The bot checks a few tokens per scan; this one has not had its turn.');
  } else {
    add(f.mint ? 'bad' : 'ok', 'Mint authority', f.mint ? 'NOT revoked: the creator can print more tokens.' : 'Revoked: supply cannot be inflated.');
    add(f.freeze ? 'bad' : 'ok', 'Freeze authority', f.freeze ? 'NOT revoked: your tokens could be frozen.' : 'Revoked: tokens cannot be frozen.');
    var ex = (f.extensions || []).map(function (e) { return e.name; });
    add(ex.length ? 'mid' : 'ok', 'Token extensions', ex.length ? 'Present: ' + esc(ex.join(', ')) : 'None (standard token).');
    add(f.sellOk === true ? 'ok' : f.sellOk === false ? 'bad' : 'mid', 'Sell route', f.sellOk === true ? 'A real sell quote exists.' : f.sellOk === false ? 'No route found: possible honeypot.' : 'Could not verify: the price source was down.');
  }
  if (t.top1 != null) add(t.top1 > 10 ? 'bad' : 'ok', 'Largest wallet', t.top1 + '% of supply (limit 10%)');
  if (t.top10 != null) add(t.top10 > 35 ? 'bad' : t.top10 > 24.5 ? 'mid' : 'ok', 'Top-10 concentration', t.top10 + '% of supply (limit 35%)');
  if (t.mc) { var r = t.lq / t.mc * 100; add(r < 3 ? 'bad' : 'ok', 'Liquidity vs market cap', r.toFixed(1) + '% (minimum 3%)'); }
  if (t.b) add(t.b.h1 > 30 && t.sl.h1 === 0 ? 'bad' : 'ok', 'Honeypot pattern', t.b.h1 + ' buys and ' + t.sl.h1 + ' sells in the last hour');
  (t.fails || []).forEach(function (x) { if (!/mint|freeze|SELL|wallet|liquidity only|zero sells|extension/i.test(x)) add('bad', 'Failed', esc(x)); });
  return rows.join('');
}

/* ================================================================ TRADE */
function renderTrade() {
  var s = D.state; if (!s) return skeleton();
  var h = '<div class="view"><div class="h-title"><h2>TRADE <em>DESK</em></h2><span class="xs mute">paper positions</span></div>';
  if (!s.open.length) {
    h += '<div class="card empty">' + wolf() + '<div style="font-weight:600">No open paper positions</div><div class="sm" style="margin:6px 0 14px">The hunter buys automatically when a token passes every safety, strategy and risk check.</div><a class="btn vio" href="#hunter" style="text-decoration:none">OPEN HUNTER</a></div>';
    h += '<div class="card"><div class="ch"><span class="lbl">Recently closed</span></div>' + (s.recent.slice(0, 6).map(tradeRow).join('') || '<div class="sm mute">No closed trades yet.</div>') + '</div>';
    $('view').innerHTML = h + '</div>'; wireTradeRows(); return;
  }
  if (!s.open.some(function (p) { return p.id === D.tradeSel; })) D.tradeSel = s.open[0].id;
  var p = s.open.filter(function (x) { return x.id === D.tradeSel; })[0];
  h += '<div class="chips" style="margin:12px 0">' + s.open.map(function (x) { return '<button class="chip' + (x.id === p.id ? ' on' : '') + '" data-id="' + x.id + '">$' + esc(x.symbol) + ' <span class="' + cls(x.gainPct) + '">' + pct(x.gainPct) + '</span></button>'; }).join('') + '</div>';
  var pnl = p.value + p.realized - p.cost_usd;
  h += '<div class="card ' + (pnl >= 0 ? 'g' : 'r') + '"><div class="ch"><div><div style="font-weight:700;font-size:19px">$' + esc(p.symbol) + '</div><div class="xs mute">' + esc(nice(p.strategy)) + ' · held ' + dur(Date.now() - p.opened_at) + ' · score ' + p.score + '</div></div><button class="chip" id="openDetail">Analysis ›</button></div>' +
    '<div class="equity ' + cls(pnl) + '" style="font-size:32px;margin:4px 0">' + sgnUsd(pnl) + '</div><div class="sm"><span class="' + cls(p.gainPct) + ' num">' + pct(p.gainPct, 2) + '</span> <span class="mute">· valued at ' + esc(p.basis) + '</span></div></div>';
  h += '<div class="card"><div class="ctrls"><span class="lbl">Chart</span><span style="display:flex;gap:8px"><div class="seg" id="tfSeg">' + [1, 3, 5].map(function (m) { return '<button data-m="' + m + '" class="' + (UI.tf === m ? 'on' : '') + '">' + (m === 1 ? 'LINE' : m + 'm') + '</button>'; }).join('') + '</div><button class="chip' + (UI.ema ? ' on' : '') + '" id="emaBtn" style="padding:6px 10px">EMA 9</button></span></div><div id="tradeChartBox"><div class="chart-empty"><div class="skel" style="width:60%"></div></div></div>' +
    '<div class="xs dim" style="margin-top:6px"><span style="color:#a855f7">━</span> entry · <span class="down">┅</span> stop · <span class="up">┅</span> take-profit · <span class="warn">┅</span> trailing stop · VWAP unavailable (no per-candle volume stored)</div></div>';
  var X = s.exits, stop = p.entry_price * (1 - X.stopLossPct / 100), peakGain = (p.peak / p.entry_price - 1) * 100;
  var trailOn = peakGain >= X.trailActivatePct, trail = p.peak * (1 - X.trailDistancePct / 100);
  var cur = p.last_price || p.entry_price;
  h += '<div class="grid2">' + stat('Entry price', px(p.entry_price), 'incl. price impact') + stat('Current price', px(cur), 'last scan') +
    stat('Position size', usd(p.cost_usd), (p.realized ? usd(p.realized) + ' already taken' : 'no partial exits yet')) + stat('Value now', usd(p.value), esc(p.basis)) +
    stat('Stop-loss', '<span class="down">' + px(stop) + '</span>', '-' + X.stopLossPct + '% from entry') +
    stat('Trailing stop', trailOn ? '<span class="warn">' + px(trail) + '</span>' : '<span class="mute">not armed</span>', trailOn ? X.trailDistancePct + '% under peak' : 'arms at +' + X.trailActivatePct + '% (peak ' + pct(peakGain) + ')') + '</div>';
  h += '<div class="card"><div class="ch"><span class="lbl">Take-profit ladder</span><span class="xs mute">' + p.tp_hits + ' / ' + X.takeProfit.length + ' hit</span></div>' + X.takeProfit.map(function (tp, i) { var hit = i < p.tp_hits; return '<div class="check"><div class="ic ' + (hit ? 'ok' : 'na') + '">' + (hit ? '✓' : i + 1) + '</div><div><div class="t">+' + tp[0] + '% → ' + px(p.entry_price * (1 + tp[0] / 100)) + '</div><div class="d">sell ' + Math.round(tp[1] * 100) + '% of what remains</div></div></div>'; }).join('') + '</div>';
  h += '<div class="card"><div class="ch"><span class="lbl">Buy / sell pressure</span></div><div id="pressureBox" class="sm mute">Loading…</div></div>';
  h += '<div class="card r"><div class="ch"><span class="lbl">Exit controls</span><span class="tag n">PAPER</span></div><div class="sm mute" style="margin-bottom:12px">Sells at a live executable quote, with fees, exactly like the bot\'s own exits. If no quote is available, nothing is sold.</div><div class="btns"><button class="btn ghost" id="close50">CLOSE 50%</button><button class="btn red" id="close100">CLOSE ALL</button></div></div>';
  $('view').innerHTML = h + '</div>';
  document.querySelectorAll('[data-id]').forEach(function (b) { b.onclick = function () { D.tradeSel = +b.dataset.id; renderTrade(); }; });
  document.querySelectorAll('#tfSeg button').forEach(function (b) { b.onclick = function () { UI.tf = +b.dataset.m; saveUI(); renderTrade(); }; });
  $('emaBtn').onclick = function () { UI.ema = !UI.ema; saveUI(); renderTrade(); };
  $('openDetail').onclick = function () { openToken(p.token); };
  $('close50').onclick = function () { closePos(p, 0.5); };
  $('close100').onclick = function () { closePos(p, 1); };
  var paint = function (d) {
    if (route().tab !== 'trade' || D.tradeSel !== p.id) return;
    var box = $('tradeChartBox');
    if (d.series.length >= 3) {
      box.innerHTML = '<canvas class="chart" id="tradeChart"></canvas>';
      var hl = [{ v: p.entry_price, color: '#a855f7', label: 'ENTRY' }, { v: stop, color: '#ff3b5c', label: 'STOP', dash: true }];
      X.takeProfit.forEach(function (tp, i) { if (i >= p.tp_hits) hl.push({ v: p.entry_price * (1 + tp[0] / 100), color: '#39ff88', label: 'TP' + (i + 1), dash: true }); });
      if (trailOn) hl.push({ v: trail, color: '#ffb547', label: 'TRAIL', dash: true });
      priceChart($('tradeChart'), d.series, UI.tf, UI.ema, hl);
    } else box.innerHTML = '<div class="chart-empty">Price history is still building (needs a few minutes of samples).</div>';
    var t = d.scan;
    $('pressureBox').innerHTML = t ? ['m5', 'h1'].map(function (w) { var b = t.b[w], s2 = t.sl[w], tot = Math.max(b + s2, 1); return '<div class="tk-row" style="grid-template-columns:34px 1fr 96px"><span class="num">' + w + '</span><div class="split"><b style="width:' + (b / tot * 100) + '%"></b><s style="flex:1"></s></div><span class="num" style="text-align:right"><span class="up">' + b + '</span> / <span class="down">' + s2 + '</span></span></div>'; }).join('') + '<div class="xs dim">Transaction counts · volume accel ×' + (t.va || 0).toFixed(2) + '</div>' : 'Not in the latest scan.';
  };
  if (D.token[p.token]) paint(D.token[p.token]);
  api('/api/token?t=' + encodeURIComponent(p.token)).then(function (d) { D.token[p.token] = d; paint(d); }).catch(function () {});
}
function closePos(p, frac) {
  if (!confirm((frac < 1 ? 'Sell 50% of' : 'Close') + ' your $' + p.symbol + ' paper position at the current executable quote?')) return;
  var bs = [$('close50'), $('close100')]; bs.forEach(function (b) { if (b) b.disabled = true; });
  api('/api/close?id=' + p.id + '&frac=' + frac, 'POST').then(function (r) {
    if (r.error) toast(r.error, true); else toast(r.message);
    return refreshAll();
  }).catch(function (e) { if (e.message !== 'locked') toast(e.message, true); }).then(function () { bs.forEach(function (b) { if (b) b.disabled = false; }); });
}
function tradeRow(t) { return '<div class="row sm tr" data-tok="' + attr(t.token) + '" style="cursor:pointer"><div class="l"><b>$' + esc(t.symbol) + '</b> <span class="xs mute">' + esc(nice(t.strategy)) + '</span><div class="xs mute ell">' + esc(t.exit_reason) + '</div></div><span class="r"><span class="num ' + cls(t.net_pnl) + '">' + sgnUsd(t.net_pnl) + '</span><div class="xs mute">' + ago(t.closed_at) + '</div></span></div>'; }
function wireTradeRows() { document.querySelectorAll('.tr').forEach(function (el) { el.onclick = function () { openToken(el.dataset.tok); }; }); }

/* ================================================================ INTELLIGENCE */
function renderIntel() {
  var s = D.state, sc = D.scan; if (!s) return skeleton();
  if (!sc) { loadScan().then(function () { if (route().tab === 'intel') renderIntel(); }); return skeleton(); }
  var T = sc.tokens, n = T.length || 1;
  var cnt = function (st) { return T.filter(function (t) { return t.st === st; }).length; };
  var passed = cnt('passed') + cnt('held'), failed = cnt('failed') + cnt('buried'), pending = cnt('pending'), lowliq = cnt('low_liq');
  var up = T.filter(function (t) { return t.ch && t.ch.h1 > 0; }).length;
  var h = '<div class="view"><div class="h-title"><h2>INTEL <em>CORE</em></h2><span class="xs mute">' + T.length + ' tokens · ' + ago(sc.ts) + '</span></div>';
  var card = function (title, light, explain, body, extra) { return '<div class="card ' + (extra || '') + '"><div class="ch"><span class="lbl">' + title + '</span><span class="light ' + light + '"></span></div><div class="xs mute" style="margin:-4px 0 10px">' + explain + '</div>' + body + '</div>'; };
  // market
  var reg = s.last && s.last.regime, regL = { strong_bull: 'ok', weak_bull: 'ok', sideways: 'mid', bearish: 'bad', panic: 'bad' }[reg] || 'na';
  h += card('Market conditions', regL, 'Controls position size: full size in strong bull markets, no new entries in a panic.',
    '<div class="grid3">' + stat('Regime', '<span style="font-size:13px">' + esc(nice(reg || '—').toUpperCase()) + '</span>', '') + stat('SOL 1h', '<span class="' + cls(s.solChangeH1) + '">' + (s.solChangeH1 == null ? '—' : pct(s.solChangeH1, 2)) + '</span>', s.solChangeH1 == null ? 'needs 30m of data' : '') + stat('Breadth', Math.round(up / n * 100) + '%', 'tokens up 1h') + '</div>', 'v');
  // security
  var reasons = {};
  T.forEach(function (t) { (t.fails || []).forEach(function (f) { var k = f.replace(/-?\d+(\.\d+)?%/g, '#%'); reasons[k] = (reasons[k] || 0) + 1; }); });
  (s.graveyard || []).forEach(function (g) { g.reasons.forEach(function (f) { var k = f.replace(/-?\d+(\.\d+)?%/g, '#%'); reasons[k] = (reasons[k] || 0) + 1; }); });
  var topR = Object.keys(reasons).sort(function (a, b) { return reasons[b] - reasons[a]; }).slice(0, 5);
  h += card('Token security analysis', failed > passed ? 'mid' : 'ok', 'Every token must pass these on-chain checks. A high score can never override a failed check.',
    '<div class="split" style="height:10px;margin-bottom:8px"><b style="width:' + passed / n * 100 + '%"></b><s style="width:' + failed / n * 100 + '%"></s><i style="width:' + pending / n * 100 + '%;background:#a855f7"></i><i style="flex:1;background:rgba(255,255,255,.08)"></i></div>' +
    '<div class="grid2 sm" style="gap:4px"><span><span class="up">■</span> passed ' + passed + '</span><span><span class="down">■</span> failed / rejected ' + failed + '</span><span><span class="vio">■</span> check pending ' + pending + '</span><span><span class="mute">■</span> below liquidity min ' + lowliq + '</span></div>' +
    (topR.length ? '<div class="lbl" style="margin:12px 0 2px">Most common failures</div>' + topR.map(function (k) { return '<div class="row sm"><span class="l">' + esc(k) + '</span><span class="r num down">' + reasons[k] + '</span></div>'; }).join('') : ''));
  // holders
  var checked = T.filter(function (t) { return t.top10 != null; }).sort(function (a, b) { return b.top10 - a.top10; });
  h += card('Holder concentration', checked.some(function (t) { return t.top10 > 35; }) ? 'mid' : checked.length ? 'ok' : 'na', 'Share of supply held by the top 10 wallets, with pool and burn accounts excluded. Limit: 35%.',
    checked.slice(0, 6).map(function (t) { return '<div class="tk-row tkl" data-tok="' + attr(t.t) + '" style="grid-template-columns:78px 1fr 48px;cursor:pointer"><span class="ell" style="color:var(--text)">$' + esc(t.s) + '</span><div class="bar"><i class="' + (t.top10 > 35 ? 'r' : t.top10 > 24.5 ? 'a' : 'g') + '" style="width:' + Math.min(100, t.top10) + '%"></i></div><span class="num" style="text-align:right">' + t.top10 + '%</span></div>'; }).join('') || '<div class="sm mute">No tokens security-checked in the latest scan.</div>');
  // liquidity
  var lq = T.filter(function (t) { return t.lt; }).sort(function (a, b) { return a.lt - b.lt; });
  h += card('Liquidity health', lq.some(function (t) { return t.lt <= -20; }) ? 'bad' : lq.length ? 'ok' : 'na', 'Change in pool liquidity while the bot has been watching. Fast drops are a rug-pull warning; −50% gets a token buried.',
    lq.slice(0, 3).concat(lq.slice(-2).reverse()).filter(function (t, i, a) { return a.indexOf(t) === i; }).map(function (t) { return '<div class="row sm tkl" data-tok="' + attr(t.t) + '" style="cursor:pointer"><span class="l">$' + esc(t.s) + ' <span class="xs mute">' + usd(t.lq, true) + '</span></span><span class="r num ' + cls(t.lt) + '">' + pct(t.lt) + '</span></div>'; }).join('') || '<div class="sm mute">Building history: needs a few scans of tracked tokens.</div>');
  // volume authenticity (proxy)
  var sus = T.filter(function (t) { return t.lq && t.v && t.v.h1 / t.lq > 5; }).sort(function (a, b) { return b.v.h1 / b.lq - a.v.h1 / a.lq; });
  h += card('Volume authenticity', sus.length ? 'mid' : 'ok', 'Proxy only: 1-hour volume far above pool liquidity can mean wash trading. Real wallet-level detection arrives with Stage 1.',
    (sus.slice(0, 4).map(function (t) { return '<div class="row sm tkl" data-tok="' + attr(t.t) + '" style="cursor:pointer"><span class="l">$' + esc(t.s) + '</span><span class="r num warn">vol ×' + (t.v.h1 / t.lq).toFixed(1) + ' liquidity</span></div>'; }).join('') || '<div class="sm mute">No suspicious volume-to-liquidity ratios in the latest scan.</div>'));
  h += card('Wallet activity', 'na', 'Not available yet: needs per-wallet trade data (Stage 1). Nothing shown rather than guessed.', '<div class="sm dim">◌ Smart-money tracking, sniper and bundle detection: Stage 1.</div>');
  h += card('Creator monitoring', 'na', 'Not available yet: creator wallet history needs the Stage 1 on-chain reader.', '<div class="sm dim">◌ Past launches, dump history, funding sources: Stage 1.</div>');
  // signals
  var sig = T.filter(function (t) { return t.hits && t.hits.length; });
  h += card('Active strategy signals', sig.length ? 'ok' : 'na', 'Tokens that passed security and matched a strategy in the latest scan.',
    sig.map(function (t) { return '<div class="row sm tkl" data-tok="' + attr(t.t) + '" style="cursor:pointer"><span class="l">$' + esc(t.s) + ' <span class="xs vio">' + esc(t.hits.map(function (x) { return nice(x.n); }).join(', ')) + '</span>' + (t.risk ? '<div class="xs warn">risk: ' + esc(t.risk[0]) + '</div>' : '') + '</span><span class="r num">' + (t.score != null ? t.score : '~' + t.est) + '</span></div>'; }).join('') || '<div class="sm mute">No setups right now. The bot waits instead of forcing trades.</div>', 'v');
  // entry filters (chop + confirmation)
  var F = s.filters, choppy = T.filter(function (t) { return t.block && /^choppy/.test(t.block); }), waitT = T.filter(function (t) { return t.out === 'confirming'; });
  h += card('Entry filters', choppy.length || waitT.length ? 'mid' : 'ok', 'Charts that flip direction ' + F.chopMaxFlips + '+ times in ' + F.chopWindow + ' minutes are skipped as chop. A buy signal must show up on ' + F.confirmScans + ' scans in a row before the bot buys.',
    '<div class="grid2">' + stat('Skipped as choppy', choppy.length, 'latest scan') + stat('Waiting to confirm', waitT.length, 'signals seen once') + '</div>' +
    choppy.concat(waitT).slice(0, 6).map(function (t) { return '<div class="row sm tkl" data-tok="' + attr(t.t) + '" style="cursor:pointer"><span class="l">$' + esc(t.s) + '<div class="xs mute">' + esc(t.block || '') + '</div></span><span class="r"><span class="tag ' + (t.out === 'confirming' ? 'a' : 'n') + '">' + (t.out === 'confirming' ? 'CONFIRMING' : 'CHOPPY') + '</span></span></div>'; }).join(''));
  // decisions
  h += card('Pass / fail log', 'na', 'The latest decisions and rejections, with the exact reason.',
    (s.decisions.slice(0, 8).map(function (x) { return '<div class="row sm tkl" data-tok="' + attr(x.token) + '" style="cursor:pointer"><div class="l"><span class="tag ' + (x.outcome === 'bought' ? 'g' : x.outcome === 'test_buy' ? 'v' : x.outcome === 'signal' || x.outcome === 'confirming' ? 'a' : 'n') + '">' + esc(nice(x.outcome).toUpperCase()) + '</span> $' + esc(x.symbol) + (x.details.risk ? '<div class="xs down">' + esc(x.details.risk.join('; ')) + '</div>' : '<div class="xs mute">' + esc((x.details.reasons || []).slice(0, 2).join('; ')) + '</div>') + '</div><span class="r num">' + x.score + '</span></div>'; }).join('')) +
    (s.graveyard.slice(0, 6).map(function (g) { return '<div class="row sm tkl" data-tok="' + attr(g.token) + '" style="cursor:pointer"><div class="l"><span class="tag r">REJECTED</span> $' + esc(g.symbol) + '<div class="xs down">' + esc(g.reasons.join('; ')) + '</div></div><span class="r xs mute">' + ago(g.last_seen) + '</span></div>'; }).join('')) || '<div class="sm mute">No decisions yet.</div>');
  $('view').innerHTML = h + '</div>';
  document.querySelectorAll('.tkl').forEach(function (el) { el.onclick = function () { openToken(el.dataset.tok); }; });
}

/* ================================================================ VAULT */
function renderVault() {
  var s = D.state; if (!s) return skeleton();
  if (!D.trades) { loadTrades().then(function () { if (route().tab === 'vault') renderVault(); }); return skeleton(); }
  var st = s.stats, tr = D.trades.trades;
  var h = '<div class="view"><div class="h-title"><h2>THE <em>VAULT</em></h2><span class="xs mute">closed paper trades</span></div>';
  if (!st.trades) {
    h += '<div class="card empty">' + wolf() + '<div style="font-weight:600">No closed trades yet</div><div class="sm">Performance appears here once the hunter closes its first paper trade. Nothing is estimated or invented.</div></div>';
  } else {
    var wins = tr.filter(function (t) { return t.net_pnl > 0; }).length;
    h += '<div class="card ' + (st.net >= 0 ? 'g' : 'r') + '"><div class="lbl">Net P&L after fees & slippage</div><div class="equity ' + cls(st.net) + '" style="font-size:34px">' + sgnUsd(st.net) + '</div><div class="sm mute">' + st.trades + ' trades · expectancy ' + sgnUsd(st.expectancy) + ' per trade</div><canvas class="chart sm" id="eqCurve" style="margin-top:12px"></canvas></div>';
    h += '<div class="grid3">' + stat('Trades', st.trades, '') + stat('Wins', '<span class="up">' + wins + '</span>', '') + stat('Losses', '<span class="down">' + (st.trades - wins) + '</span>', '') + '</div>';
    h += '<div class="grid2" style="margin-top:10px">' + stat('Win rate', (st.winRate * 100).toFixed(1) + '%', '') + stat('Profit factor', st.profitFactor == null ? '∞' : st.profitFactor, 'gross wins ÷ gross losses') +
      stat('Avg win', '<span class="up">' + usd(st.avgWin) + '</span>', '') + stat('Avg loss', '<span class="down">' + usd(st.avgLoss) + '</span>', '') + stat('Max drawdown', '<span class="down">' + usd(st.maxDrawdown) + '</span>', 'realized, peak to trough') + stat('Fees paid', usd(st.fees), 'simulated network fees') + '</div>';
    if (!st.enoughData) h += '<div class="notice" style="margin-top:12px"><span>⚠️</span><span>Under 30 trades: these numbers aren\'t statistically meaningful yet.</span></div>';
    h += '<div class="card"><div class="ch"><span class="lbl">Strategy performance</span></div>' + Object.keys(s.byStrategy).sort(function (a, b) { return s.byStrategy[b].net - s.byStrategy[a].net; }).map(function (k) { var v = s.byStrategy[k]; return '<div class="row sm"><div class="l" style="flex:1"><b>' + esc(nice(k)) + '</b> <span class="xs mute">' + v.trades + ' trades · ' + (v.winRate * 100).toFixed(0) + '% win · PF ' + (v.profitFactor == null ? '∞' : v.profitFactor) + '</span><div class="bar" style="margin-top:5px"><i class="' + (v.net >= 0 ? 'g' : 'r') + '" style="width:' + Math.max(3, Math.min(100, (v.winRate || 0) * 100)) + '%"></i></div></div><span class="r num ' + cls(v.net) + '">' + sgnUsd(v.net) + '</span></div>'; }).join('') + '</div>';
    h += '<div class="card"><div class="ch"><span class="lbl">Exit reasons</span></div>' + Object.keys(s.byExit).map(function (k) { var v = s.byExit[k]; return '<div class="row sm"><span class="l">' + esc(k || 'unknown') + ' <span class="xs mute">×' + v.trades + '</span></span><span class="r num ' + cls(v.net) + '">' + sgnUsd(v.net) + '</span></div>'; }).join('') + '</div>';
    var sorted = tr.slice().sort(function (a, b) { return b.net_pnl - a.net_pnl; });
    h += '<div class="grid2"><div class="card g" style="margin:0"><div class="lbl">Best trades</div>' + sorted.slice(0, 3).map(function (t) { return '<div class="sm tr" data-tok="' + attr(t.token) + '" style="padding:6px 0;cursor:pointer">$' + esc(t.symbol) + ' <span class="num up">' + sgnUsd(t.net_pnl) + '</span></div>'; }).join('') + '</div>' +
      '<div class="card r" style="margin:0"><div class="lbl">Worst trades</div>' + sorted.slice(-3).reverse().map(function (t) { return '<div class="sm tr" data-tok="' + attr(t.token) + '" style="padding:6px 0;cursor:pointer">$' + esc(t.symbol) + ' <span class="num ' + cls(t.net_pnl) + '">' + sgnUsd(t.net_pnl) + '</span></div>'; }).join('') + '</div></div>';
    var hist = tr.slice().reverse();
    h += '<div class="card"><div class="ch"><span class="lbl">Trade history</span><span class="xs mute">' + hist.length + ' total</span></div>' + hist.slice(0, UI.hist).map(tradeRow).join('') +
      (hist.length > UI.hist ? '<button class="btn ghost" id="moreHist" style="width:100%;margin-top:10px">SHOW MORE</button>' : '') + '</div>';
  }
  h += strategyModesCard(s) + calibrationCard(s);
  h += '<div class="card r"><div class="ch"><span class="lbl">Danger zone</span></div><div class="sm mute" style="margin-bottom:10px">Erase all paper trades and start again at ' + usd(s.start) + '. The Graveyard and security cache are kept.</div><button class="btn red" id="resetBtn" style="width:100%"' + (s.controlsLocked ? ' disabled' : '') + '>RESET PAPER ACCOUNT</button>' + (s.controlsLocked ? '<div class="xs warn" style="margin-top:8px">Needs a password: add an ACCESS_KEY secret in Cloudflare.</div>' : '') + '</div>';
  $('view').innerHTML = h + '</div>';
  if ($('eqCurve')) drawEquity($('eqCurve'), false);
  if ($('moreHist')) $('moreHist').onclick = function () { UI.hist += 30; renderVault(); };
  $('resetBtn').onclick = function () { if (confirm('Erase ALL paper trades and start over?')) control('/api/reset', 'Paper account reset'); };
  wireTradeRows();
}

function strategyModesCard(s) {
  var R = s.rules;
  var h = '<div class="card v" id="stratModes"><div class="ch"><span class="lbl">Strategy status</span><span class="xs mute">auto test / promote</span></div>';
  h += '<div class="xs mute" style="margin:-4px 0 8px">LIVE strategies trade the paper account. A strategy that wins under ' + Math.round(R.benchMaxWinRate * 100) + '% and loses money over ' + R.benchAfterTrades + ' trades is benched to TESTING: it keeps making test trades with no account money and is promoted back after ' + R.promoteAfterTrades + ' profitable test trades (profit factor ' + R.promoteMinProfitFactor + '+).</div>';
  s.strategyModes.forEach(function (x) {
    var live = x.mode !== 'testing', v = live ? x.live : x.test;
    var rec = v.trades ? v.trades + ' ' + (live ? '' : 'test ') + (v.trades === 1 ? 'trade' : 'trades') + ' · ' + (v.winRate * 100).toFixed(0) + '% win · ' + sgnUsd(v.net) : 'no ' + (live ? '' : 'test ') + 'trades yet';
    h += '<div class="row sm"><div class="l" style="flex:1"><b>' + esc(nice(x.name)) + '</b>' + (x.cooled ? ' <span class="tag a">COOLING</span>' : '') +
      '<div class="xs mute">' + rec + (x.testOpen ? ' · ' + x.testOpen + ' test trade' + (x.testOpen > 1 ? 's' : '') + ' open' : '') + '</div>' +
      (x.why ? '<div class="xs ' + (live ? 'up' : 'warn') + '">' + esc(x.why) + '</div>' : '') + '</div><span class="r"><span class="tag ' + (live ? 'g' : 'v') + '">' + (live ? 'LIVE' : 'TESTING') + '</span></span></div>';
  });
  return h + '</div>';
}
function calibrationCard(s) {
  var C = s.calibration, tag = { working: ['g', 'WORKING'], mixed: ['a', 'MIXED'], broken: ['r', 'NOT WORKING'], unknown: ['n', 'TOO EARLY'] }[C.verdict];
  var maxN = Math.max.apply(null, C.buckets.map(function (b) { return b.trades; }).concat([1]));
  var h = '<div class="card" id="calib"><div class="ch"><span class="lbl">Score check</span><span class="tag ' + tag[0] + '">' + tag[1] + '</span></div>';
  h += '<div class="xs mute" style="margin:-4px 0 8px">Do higher-scored trades actually win more? Built only from closed paper trades.</div>';
  C.buckets.forEach(function (b) {
    h += '<div class="tk-row" style="grid-template-columns:70px 1fr 110px"><span>Score ' + esc(b.label) + '</span><div class="bar"><i class="' + (b.avg == null ? '' : b.avg >= 0 ? 'g' : 'r') + '" style="width:' + Math.max(2, b.trades / maxN * 100) + '%"></i></div><span class="num" style="text-align:right">' + (b.trades ? b.trades + ' · ' + Math.round(b.winRate * 100) + '% · ' + sgnUsd(b.avg) : '—') + '</span></div>';
  });
  return h + '<div class="sm" style="margin-top:8px">' + esc(C.note) + '</div></div>';
}

/* ================================================================ data + actions */
function loadState() { return api('/api/state').then(function (d) { if (d.error) throw new Error(d.error); D.state = d; paintPill(); }); }
function loadScan() { return api('/api/scan').then(function (d) { if (d.error) throw new Error(d.error); D.scan = d; }); }
function loadTrades() { return api('/api/trades').then(function (d) { if (d.error) throw new Error(d.error); D.trades = d; }); }
function refreshAll() {
  var rb = $('refreshBtn'); rb.classList.add('spin');
  return Promise.all([loadState(), loadScan(), loadTrades()]).then(function () { D.token = {}; render(true); }).catch(function (e) { if (e.message !== 'locked') toast(e.message, true); })
    .then(function () { rb.classList.remove('spin'); });
}
function control(path, okMsg) {
  return api(path, 'POST').then(function (r) { if (r.error) toast(r.error, true); else toast(okMsg); return refreshAll(); }).catch(function (e) { if (e.message !== 'locked') toast(e.message, true); });
}
function scanNow() {
  var b = $('scanBtn'); if (b) { b.disabled = true; b.innerHTML = 'HUNTING…'; }
  api('/api/run', 'POST').then(function (r) {
    if (r.error) toast(r.error, true);
    else if (r.skipped) toast('A scan is already running. Results in a moment.');
    else toast('Scan complete: ' + r.scanned + ' tokens' + (r.events && r.events.length ? ' · ' + r.events.length + ' new event(s)' : ''));
    return refreshAll();
  }).catch(function (e) { if (e.message !== 'locked') toast(e.message, true); }).then(function () { var b2 = $('scanBtn'); if (b2) { b2.disabled = false; } });
}
function showLogin(wrong) {
  closeSheet();
  $('view').innerHTML = '<div class="view"><div class="card v" style="margin-top:30px;text-align:center">' + wolf() + '<div class="status-big" style="margin-top:6px">LOCKED</div><div class="sm mute">Enter the ACCESS_KEY password you set in Cloudflare.</div>' +
    '<input id="pw" class="pw" type="password" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="Password"><button class="btn vio" id="unlock" style="width:100%">UNLOCK</button>' +
    (wrong ? '<div class="sm down" style="margin-top:10px">That password didn\'t match. Capitals and symbols count.</div>' : '') + '</div></div>';
  var go = function () { var k = $('pw').value.trim(); if (!k) return; KEY = k; try { localStorage.setItem('mhkey', k); } catch (e) {} refreshAll(); };
  $('unlock').onclick = go; $('pw').onkeydown = function (e) { if (e.key === 'Enter') go(); };
}
function skeletonHtml() { return '<div class="card">' + [70, 45, 90, 60].map(function (w) { return '<div class="skel" style="width:' + w + '%;margin:10px 0"></div>'; }).join('') + '</div>'; }
function skeleton() { $('view').innerHTML = '<div class="view">' + skeletonHtml() + skeletonHtml() + '</div>'; }

/* ================================================================ routing */
var TABS = ['command', 'hunter', 'trade', 'intel', 'vault'];
var lastTab = 'command';
function route() {
  var h = location.hash.slice(1);
  if (h.indexOf('t/') === 0) return { tab: lastTab, token: decodeURIComponent(h.slice(2)) };
  return { tab: TABS.indexOf(h) >= 0 ? h : 'command' };
}
function render(quiet) {
  var r = route();
  $('view').classList.toggle('still', !!quiet);
  document.querySelectorAll('#tabs a').forEach(function (a) { a.classList.toggle('on', a.dataset.tab === r.tab); });
  if (r.token) { renderToken(r.token); return; }
  closeSheet(); lastTab = r.tab;
  ({ command: renderCommand, hunter: renderHunter, trade: renderTrade, intel: renderIntel, vault: renderVault })[r.tab]();
}
window.addEventListener('hashchange', function () { var r = route(); if (!r.token) window.scrollTo(0, 0); render(); });
$('sheetBack').onclick = function () { if (history.length > 1) history.back(); else location.hash = lastTab; };
$('refreshBtn').onclick = refreshAll;
$('logoTop').innerHTML = wolf();
document.addEventListener('visibilitychange', function () { if (!document.hidden) refreshAll(); });
setInterval(function () { if (!document.hidden && !route().token) refreshAll(); }, 30000);
render();
refreshAll();
</script>
</body>
</html>
`;
