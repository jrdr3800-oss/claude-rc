# Second coin, same direction, held to the end (rule fixed 2026-12-30, 18:00 UTC)

**Rule.** In one 15-minute round Oshi has already called a coin. She then calls another coin the same way (both UP or both DOWN). Buy that later call at the live book price and hold it to Kalshi's result. Fees included, every tier, no other filter.

**Counting.** One row per market and side, even when both bots (oshi and eth) call it. Only calls after 1798653600 count as new. Paper only.

**Found on** 698 different calls, Dec 20 to Dec 30:

| | calls | right side | per $1 | 95% range |
|---|---|---|---|---|
| second coin, held | 82 | 73% | +24c | +7 to +41 |
| second coin, her cash-out | 82 | 73% | +9c | -4 to +21 |
| all her other calls, held | 616 | 60% | +4c | -3 to +10 |

About 40 ways to split her calls were looked at the same day, so this can still be luck. Older calls use the book price she wrote down at the time.

**Decision.** At 100 new calls: build it as its own mode only if the 95% range (whole rounds redrawn) is above zero. Not before. The bots keep their last 500 calls, about 11 days or more, so read them at least every 10 days.

    python3 -I second_coin.py eth.json oshi.json 1798653600

# Let winners run: her cash-out only counts at 80c or better (rule fixed 2026-12-30, 18:00 UTC)

**Rule.** Every call, bought at the book price. If her first cash-out signal is at 80c or more, take it. Under 80c, ignore it and hold to Kalshi's result. Same counting, same start, same decision at 200 new calls (the range of the *difference* to her normal cash-outs has to be above zero).

| 698 calls | green | average win | per $1 |
|---|---|---|---|
| her cash-outs | 78% | +33c | +4.6c |
| only at 80c+ | 66% | +62c | +6.8c |
| hold everything | 62% | +71c | +6.3c |
| get out at 3 min left if the bid is 35c or less | 74% | +32c | +2.9c |

192 real-price calls: her cash-outs -1.5c, only at 80c+ +2.5c. Difference +4c, range -4 to +12: not proven. Every early cut of losers at 25c or more made less money than doing nothing, and so did fixed sell prices of 75c to 90c.

    python3 -I exits.py eth.json oshi.json 1798653600
