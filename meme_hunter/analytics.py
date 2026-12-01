"""Learning engine (read side): performance metrics overall and per strategy, from real journal rows only."""
from __future__ import annotations

import math
from collections import defaultdict


def metrics(rows) -> dict:
    pnl = [r["net_pnl_usd"] for r in rows]
    n = len(pnl)
    if not n:
        return {"trades": 0}
    wins = [x for x in pnl if x > 0]
    losses = [x for x in pnl if x <= 0]
    gross_w, gross_l = sum(wins), -sum(losses)
    p_w = len(wins) / n
    avg_w = gross_w / len(wins) if wins else 0
    avg_l = gross_l / len(losses) if losses else 0
    eq, peak, max_dd = 0.0, 0.0, 0.0
    for x in pnl:
        eq += x
        peak = max(peak, eq)
        max_dd = max(max_dd, peak - eq)
    mean = sum(pnl) / n
    sd = math.sqrt(sum((x - mean) ** 2 for x in pnl) / (n - 1)) if n > 1 else 0
    # 95% CI on win rate (Wilson) — small samples should not drive conclusions
    z = 1.96
    centre = (p_w + z * z / (2 * n)) / (1 + z * z / n)
    half = z * math.sqrt(p_w * (1 - p_w) / n + z * z / (4 * n * n)) / (1 + z * z / n)
    return {
        "trades": n,
        "net_pnl_usd": round(sum(pnl), 2),
        "win_rate": round(p_w, 3),
        "win_rate_95ci": (round(centre - half, 3), round(centre + half, 3)),
        "avg_win_usd": round(avg_w, 2),
        "avg_loss_usd": round(avg_l, 2),
        "profit_factor": round(gross_w / gross_l, 2) if gross_l else float("inf"),
        "expectancy_usd": round(p_w * avg_w - (1 - p_w) * avg_l, 3),
        "max_drawdown_usd": round(max_dd, 2),
        "fees_usd": round(sum(r["fees_usd"] or 0 for r in rows), 2),
        "per_trade_sharpe": round(mean / sd, 3) if sd else 0.0,
        "enough_data": n >= 30,
    }


def by_key(rows, key: str) -> dict:
    groups = defaultdict(list)
    for r in rows:
        groups[r[key]].append(r)
    return {k: metrics(v) for k, v in groups.items()}


def exit_reasons(rows) -> dict:
    out = defaultdict(lambda: [0, 0.0])
    for r in rows:
        k = (r["exit_reason"] or "").split(" (")[0].split(":")[0]
        out[k][0] += 1
        out[k][1] += r["net_pnl_usd"]
    return {k: {"count": c, "net_usd": round(v, 2)} for k, (c, v) in out.items()}
