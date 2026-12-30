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
