# Kalshi x Polymarket US, same 15-minute round (2027-01-01, 3 hours, 13 rounds, a quiet holiday morning)

* Same index (BRTI), same 60-second average, same tie rule. Last 72 settled rounds each: BTC, ETH, SOL had the same line, ending and winner in 216 of 216. XRP is rounded differently, 1 different winner in 72.
* Public order book page on Polymarket is a copy up to 30 s old. Use `/v1/market/slug/` (live, checked against the book's own time stamp: 0.3c apart at the same second).
* UP on one + DOWN on the other under $1 after fees (0.0695): 340 of 16,462 looks (2.1%), 113 by over 1c. 151 separate chances over half a cent, 14 still there a second later. Buying one of each a second later: -443c in all.
* Waiting with an order on one app and finishing on the other: -3.2c to -3.8c per filled pair at every setting. Counts only fills where the price went through the order, so a little too strict.
* Both prices mostly move in the same second (0.72). Kalshi a second earlier fits better (0.56) than Polymarket a second earlier (0.35), but reading delays could explain that.
* Buying one normal call on the cheaper app saves about 0.4c. Polymarket was cheaper in 61% of looks.

Not built. `rec.mjs` records, `score.py` and `maker.py` score.
