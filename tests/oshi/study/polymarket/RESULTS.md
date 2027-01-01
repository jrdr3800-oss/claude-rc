# Polymarket study, January 1, 2027

All of this is on old or recorded prices. None of it is proof. The rule that held up is now on live paper in Oshi 7.0 and needs 200 finished trades.

## Data
- Kalshi: one price a minute, BTC, ETH, SOL, Dec 18 to Jan 1.
- Polymarket: its own saved price for every minute of the same rounds (1,312 round times, 30,050 looks). Their minute stamp is the price about 60.7 seconds later, half a second newer than Kalshi's minute close.
- The official index both apps pay out on.

## Results (after Polymarket's fee for programs, 0.0695 x p x (1-p))
| Idea | Result |
|---|---|
| Odds worked out from the official index, on Kalshi (`idxtest.py`, 26,930 looks) | Never better than Kalshi's own price at any time left. Buys lose or break even |
| The same on Polymarket | Loses 1 to 10 cents per $1 |
| Buy the favorite with 10, 8, 7, 6, 5, 4, 3, 2 or 1 minutes left | -4.7 to +0.9 cents per $1. About the fee |
| **Buy on Polymarket when Kalshi's price says it's worth 2+ cents more, after the fee, at 20 to 90 cents** | 212 buys, won 63%, needed 55%, +8.2 cents a contract (range +1.4 to +14.6). First week +9.4, second week +7.1 |
| The same at 1+ cents | 434 buys, +4.1 cents (range -0.6 to +8.6) |
| The same at 3+ cents | 131 buys, +8.7 cents (range -0.7 to +17.6) |

## Why it still has to prove itself
- Minute prices can't show if the price was still there a moment later. In a 3-hour live recording, 14 of 151 gaps between the two apps were still there one second later.
- First live run of the engine: her Kalshi price was about a second older than Polymarket's, and in a fast move that alone looked like a 25-cent gap. The engine now reads both apps at the same moment before it counts or buys anything. In the next 228 looks there were no gaps at all.
- So it's scored two ways, apart: bought the instant it shows, and only if still there 2 seconds later.
