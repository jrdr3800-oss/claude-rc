"""Token safety & rug detection. A hard fail here can never be overridden by a high opportunity score.

A clean report is NOT proof of safety — it only means none of these known red flags were found."""
from __future__ import annotations

from ..config import SafetySettings
from ..data.solana_rpc import KNOWN_INFRA_OWNERS
from ..models import SecurityReport, TokenSnapshot


def holder_concentration(holders: list[dict], supply: int, pair_address: str) -> dict:
    """Concentration after excluding pool vaults, burn and known infrastructure accounts."""
    infra = KNOWN_INFRA_OWNERS | {pair_address}
    wallets = [h for h in holders if h.get("owner") not in infra]
    excluded = [h for h in holders if h.get("owner") in infra]
    pct = lambda amt: 100.0 * amt / supply if supply else 0.0
    amounts = sorted((h["amount"] for h in wallets), reverse=True)
    return {
        "top1_pct": pct(amounts[0]) if amounts else 0.0,
        "top10_pct": pct(sum(amounts[:10])),
        "excluded_infra_pct": pct(sum(h["amount"] for h in excluded)),
    }


def evaluate(snap: TokenSnapshot, facts: dict, holders: list[dict], sell_route_ok: bool,
             cfg: SafetySettings) -> SecurityReport:
    fails, warns = [], []
    score = 100.0

    # A. authorities & Token-2022 extensions
    if facts.get("mint_authority"):
        (fails if cfg.require_mint_authority_revoked else warns).append("mint authority NOT revoked (supply can be inflated)")
        score -= 40
    if facts.get("freeze_authority"):
        (fails if cfg.require_freeze_authority_revoked else warns).append("freeze authority NOT revoked (your tokens can be frozen)")
        score -= 40
    for ext in facts.get("extensions", []):
        name = ext.get("name")
        if name in cfg.banned_token2022_extensions:
            fails.append(f"dangerous Token-2022 extension: {name}")
            score -= 40
        elif name == "transferFeeConfig":
            bps = int(((ext.get("state") or {}).get("newerTransferFee") or {}).get("transferFeeBasisPoints") or 0)
            if bps > cfg.max_transfer_fee_bps:
                fails.append(f"transfer tax {bps / 100:.2f}% exceeds limit")
                score -= 30
            elif bps:
                warns.append(f"transfer tax {bps / 100:.2f}%")

    # B. liquidity structure
    if snap.market_cap_usd > 0:
        ratio = snap.liquidity_usd / snap.market_cap_usd
        if ratio < cfg.min_liquidity_to_mcap_ratio:
            fails.append(f"liquidity is only {ratio:.1%} of market cap (paper valuation)")
            score -= 25

    # C. holders
    conc = holder_concentration(holders, facts.get("supply", 0), snap.pair_address)
    if conc["top1_pct"] > cfg.max_single_holder_pct:
        fails.append(f"single wallet holds {conc['top1_pct']:.1f}% of supply")
        score -= 30
    if conc["top10_pct"] > cfg.max_top10_holder_pct:
        fails.append(f"top-10 wallets hold {conc['top10_pct']:.1f}% of supply")
        score -= 25
    elif conc["top10_pct"] > cfg.max_top10_holder_pct * 0.7:
        warns.append(f"top-10 concentration elevated ({conc['top10_pct']:.1f}%)")
        score -= 10

    # D. honeypot / sellability — hard rule
    if not sell_route_ok:
        fails.append("no executable SELL route found (possible honeypot)")
        score = 0
    if snap.buys.get("h1", 0) > 30 and snap.sells.get("h1", 0) == 0:
        fails.append("many buys but zero sells in the last hour (honeypot pattern)")
        score -= 50

    # age
    if snap.age_minutes < cfg.min_pair_age_minutes:
        fails.append(f"pair is only {snap.age_minutes:.1f} min old")
    elif snap.age_minutes > cfg.max_pair_age_hours * 60:
        warns.append("pair older than discovery window")

    return SecurityReport(snap.token_address, passed=not fails, score=max(0.0, min(100.0, score)),
                          hard_fails=fails, warnings=warns, facts={**conc, "sell_route_ok": sell_route_ok})
