"""Entry strategies are plug-ins. Each one looks at a `Context` and either returns a `Setup` or None.

To add a strategy (e.g. from a video you watched), write a function in a module in this package and
decorate it with `@strategy("name")`. It gets its own performance record automatically.
See `builtin.py` for examples and `README.md` → "Adding a strategy from a video".
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Callable

from ..models import SecurityReport, TokenSnapshot


@dataclass
class Context:
    snap: TokenSnapshot
    flow: dict
    structure: dict
    liq_trend_pct: float
    lifecycle: str
    regime: str
    security: SecurityReport


@dataclass
class Setup:
    confidence: float  # 0..1 how cleanly the pattern matched
    reasons: list[str] = field(default_factory=list)
    stop_pct: float = 8.0
    target_pct: float = 20.0


REGISTRY: dict[str, Callable[[Context], Setup | None]] = {}
DISABLED: set[str] = set()


def strategy(name: str):
    def deco(fn):
        REGISTRY[name] = fn
        return fn
    return deco


def evaluate_all(ctx: Context) -> list[tuple[str, Setup]]:
    out = []
    for name, fn in REGISTRY.items():
        if name in DISABLED:
            continue
        setup = fn(ctx)
        if setup and setup.confidence > 0:
            out.append((name, setup))
    return sorted(out, key=lambda x: -x[1].confidence)


from . import builtin  # noqa: E402,F401  (registers built-in strategies)
