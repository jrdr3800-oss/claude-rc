Rule hunt, Dec 26 2026. Kalshi 15-minute markets, BTC ETH SOL XRP, one-minute quotes, fees included.
hunt.py searched 2,836 rules on Dec 4-25. locked.py then scored 4 fixed rules on Nov 3 - Dec 4, never used in the search.
- H1 90-97c, 1-2 min left, coin moving that way over 3 min (> 0.8 sd): seen +2.9c (403), unseen +0.0c (666)
- H2 65-80c, 3-5 min, trend my way: seen +6.3c (225), unseen +0.5c (366)
- H3 65-80c, 6-9 min, trend my way, BTC: seen +4.4c (351), unseen -3.6c (533)
- H4 35-50c, 6-9 min, moving against, BTC, resting order: seen +7.6c (321), unseen -3.7c (479)
A distance/time/momentum model was less accurate than Kalshi's own price (Brier 0.1738 vs 0.1721).
Result: nothing passed. Only H1 is worth re-checking, on rounds after Dec 25, with the rule unchanged.
Paths point at the session scratchpad: change them before re-running.

exits.py / replay.py / strict.py, Dec 26 2026.
- exits.py: stop-losses, cash-outs and trailing stops at 6 price ranges and 2 time windows: 0 of 108 made money in both periods. Stops usually cost more than holding.
- replay.py: 454 of Oshi's calls at the price one minute-close later: she paid 57.7c on paper, a person 65.0c. +8.7c per $1 on paper, -6.7c real.
- strict.py: her confidence adds nothing beyond Kalshi's price (weight -0.17 +/- 0.30). One filter came out about even (60-90c, up 5c+, cash at 90: early +2.0c, late +0.9c, both well inside the noise). It was picked after looking at this data, so only new trades count. It runs on paper as Strict in Crew 3.1.
- downonly.py, Dec 27: DOWN-only doesn't make money. Oshi's DOWN calls at real prices -3.1c per $1 (early half +8.7, late half -14.8), UP -9.2c. All Kalshi rounds: DOWN in a falling market -6.9c / -2.8c (old / new period).
- dips.py, Dec 28: the app's Dips rule on Dec 7-19, before the rule was made: 750 trades, won 70.9% paid 71.8c, -2.3c a contract +/-4.3 (-$169 at 10 contracts). Older half +$90, newer half -$259. The replay matches the app on the live days (+$93 vs +$114), so the good live run looks like luck. Not worth real money.
- fresh.py / freshreal.py, Dec 28: Coinbase's plain candle link gives copies up to 5 minutes old; her saved choppy number is spread evenly over candle ages 0-6 minutes, so her trend and choppy checks were reading the past on both bots. Replayed at real prices (240 Ultimate rounds, both bots, each round once): last 8 finished minutes with the call +4.3c per $1 +/-12 (halves +9/-0), against it -37.3c +/-18 (halves -37/-38). Her own old trend rule on fresh candles only gets to -4.3c. Classic: no difference. Oshi 6.3 therefore uses fresh candles and skips Ultimate calls against the last 8 minutes. Found on the same trades it was tested on, so it stops a losing group; it isn't proof of a profit.
- lines.py / linesreal.py / straight.py (+ get1m.py, and ../crew/readstudy.mjs with the app's own code), Dec 28: what price does at a line, 100 days of one-minute candles, four coins, older and newer half the same. Clean close past a ceiling, floor or 15m line: price kept through it 86% (39,846). Closed back inside: the line held 81% (36,329). Closed right on it: 50%. But measured from that close the next move is a coin flip (45-53% in most groups), and at Kalshi's prices the bounce made -0.5c / -1.3c and the break -1.3c / -1.7c a contract. So the labels describe, they don't predict.
- Choppy start (first 5 minutes got less than a quarter as far as they walked): betting the side in front -2.5c +/-1.0 a contract (11,512 bets, Nov 3 - Dec 26, both halves negative). The best use of the read is staying out.
- Straight start (more than half as far): 91% won, paid 89c, +1.8c +/-2.0 (1,167 bets). Found on Dec 4-26 (+3.1c), then +1.1c +/-2.6 on Nov 3 - Dec 4, which it had never seen. Not proven. On paper in Crew 3.4 as "Straight" with the rule unchanged.
