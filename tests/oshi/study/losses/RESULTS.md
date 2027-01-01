# Can her losses be made smaller? January 1, 2027

653 honest calls (both bots, one per market and side, Dec 21 to Jan 1, calls nobody could have bought left out; 321 at live prices), replayed on Kalshi's minute prices with highs and lows. Fees on both sides, 1 cent worse than the exit level. Ranges redraw whole rounds. 24 ideas tried. Halves split at Dec 27.

| Per $1 | Green | Result | Against her way now | First / second half |
|---|---|---|---|---|
| Her way now | 77% | -1.9c (-6 to +2) | | -2.1 / -1.6 |
| Out at 10c down | 43% | -6.5c | **-4.6c (-8.3 to -0.9)** | -4.8 / -4.5 |
| Out at 20c down | 54% | -6.3c | **-4.4c (-7.9 to -1.1)** | -4.0 / -4.8 |
| Out at 30c down | 62% | -6.4c | **-4.6c (-7.9 to -1.5)** | -4.8 / -4.4 |
| Out with 3, 2 or 1 minutes left if losing | 61-75% | -5.7 to -2.7c | worse | worse in both |
| Her cash-out only at 80c or better, else hold | 62% | +0.6c (-6 to +7) | +2.5c (-2.3 to +7.0) | -1.8 / +6.8 |
| Always hold | 59% | +0.3c (-6 to +7) | +2.2c (-3.2 to +7.3) | -2.9 / +7.3 |

* Why getting out early fails: 276 calls fell 20c while she still held them, and 46% of those still ended green her way. An exit sells those too, and pays a second fee.
* Real sales 2 seconds after a 20c fall (34 cases) were at the level on average, so the 1c allowance is fair. Even with a perfect fill, out at 20c down is -3.6c against her way (-7.1 to -0.4).
* Price paid, her way: 20-49c -2.9, 50-54c -0.9, 55-59c +1.5, 60-64c -10.2, 65-69c +2.6. Skipping 60c and up is not supported: 65-69c was her best group. No group's range clears zero.
* Ultimate without SOL +2.2c (-6 to +10), Classic without SOL 0.0c (-6 to +6). Luck alone gives a gap that size 31% of the time. SOL -16.1c (-28 to -5), already paper only.
* The same exits on 6,234 buys at 40-69c across all 5,586 rounds (`gen.py`): hold -4.9c, out at 20c down -7.7c, cash out at +15c -8.1c, both together -10.0c. Every extra trade costs the fee and the spread.

Decision: nothing changes on the live bot.

Rule fixed now, to be judged on new calls only (after 2027-01-01 20:00 UTC, 200 live-price calls): **her cash-out counts only at 80c or better, otherwise hold to the end**, against her way now. Her record already saves what is needed (`sell`, `heldWon`), so no code changes.

Run: fetch /api/db and /api/hist of both bots as `<bot>-db.json` and `<bot>-hist.json`, then `candles.mjs`, then the .py files.
