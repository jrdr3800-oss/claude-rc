# Kalshi x Polymarket US, same 15-minute round (2027-01-01, 46 minutes, 4 rounds, a quiet holiday morning)

* Same index (BRTI), same 60-second average, same tie rule. Last 72 settled rounds each: BTC, ETH, SOL had the same line, ending and winner in 216 of 216. XRP is rounded differently, 1 different winner in 72.
* Public order book page on Polymarket is a copy up to 30 s old. Use `/v1/market/slug/` (live, checked against the book's own time stamp: 0.3c apart at the same second).
* UP on one + DOWN on the other under $1 after fees (0.0695): 82 of 4,186 looks, 20 separate chances over half a cent. 1 was still there a second later.
* Waiting with an order on one app and finishing on the other: -3c to -4c per filled pair at every setting. Counts only fills where the price went through the order, so a little too strict.
* Both prices move in the same second (0.81), neither is clearly first.
* Buying one normal call on the cheaper app saves about 0.3c.

Not built. `rec.mjs` records, `score.py` and `maker.py` score.
