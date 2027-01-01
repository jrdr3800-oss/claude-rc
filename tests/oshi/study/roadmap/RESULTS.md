# Oshi roadmap, phase 1: are her odds right, and do the upgrades beat Kalshi's price? (2027-01-01)

One row per market and side from both bots' saved calls (732, Dec 21 to Jan 1). Ranges redraw whole rounds.

| | calls | she says | really won | needed | per $1, her cash-outs |
|---|---|---|---|---|---|
| as her record counts it | 732 | 72% | 63% | 58% | +4.3c (0 to +9) |
| could not really be bought (price had already run) | 97 | 81% | 90% | 56% | +50c |
| without those | 635 | 71% | 58% | 59% | -2.7c (-7 to +1) |
| live-book price only | 299 | 70% | 62% | 59% | -1.2c (-8 to +5) |

* "Could not be bought" = her own check failed, or the price never came back within 8c of her entry. Only 2 of 301 live-book calls look like that, 95 of 431 older ones do, so almost all are old-price fills and not good luck. They stop on Dec 30 (oshi) and Dec 26 (eth).
* Share of her claimed edge over Kalshi's price that is real: 0.36 on live prices (0.00 to 0.66).
* SOL without fakes: -17c per $1 (-28 to -6). Worst coin.

Model test: 4,002 Kalshi rounds (BTC, ETH, SOL, 14 days), minute bid and ask, tuned on the first week, judged on the second.
* Her kind of model (distance, volatility, time left): worse than Kalshi's price with every volatility window.
* Plus momentum, speeding up, volatility jump, chop, volume, one model per coin: still worse than the price.
* Kalshi's price plus any of those: no proven gain. Closest is chop/trend, +5.2c (-1 to +13), one of 17 tries.

Decision: no trading rule changes from this list yet. `big.py` is the gate: an idea has to beat Kalshi's price on rounds it wasn't tuned on.
