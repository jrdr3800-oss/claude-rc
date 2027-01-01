# Oshi Charts 3.0: what's in it, and the test that proves it

Run from `charts/tests`. Needs the built file served with `node serve.mjs <file> <port> kv`.

| Feature | Test |
|---|---|
| 1, 10, 50, 100, 500, 1,000 tick candles and any number typed. Every trade has a number, and a skipped one is fetched and put in order, even after the line drops | `app.mjs tf` |
| Volume footprint adds up to every trade in the candle | `app.mjs tf` |
| 1 s to 45 s candles, any number of minutes, hours, D, W, M, range bars | `app.mjs tf` |
| Older candles load with no holes. A live-built candle equals Coinbase's own | `app.mjs tf`, `app.mjs net` |
| 18 chart types plus range, TPO and daily volume profile | `app.mjs types` |
| 109 indicators, no limit (40 at once tested), indicator on indicator, indicator from a bigger timeframe | `math.cjs`, `app.mjs types` |
| Indicator math checked against a second calculation. Nothing changes the past | `math.cjs` |
| 81 drawing tools by finger and by mouse: move, lock, undo, redo, delete, magnet | `app.mjs draw` |
| Script language with plain-word mistakes, strategy tester with fees and slippage | `math.cjs`, `app.mjs pages` |
| Replay hides everything after the candle you pick | `app.mjs pages` |
| Practice on real finished Kalshi rounds, real prices, real fee, hidden ending | `app.mjs pages` |
| Paper trading: market, limit, stop, take profit, stop loss, flipping sides | `app.mjs pages` |
| Alerts: price, slanted line, indicator, several conditions, big move, whole watchlist | `math.cjs`, `cloud.mjs`, `app.mjs pages` |
| Phone alerts with the app closed: spikes between checks, rings once, sealed message opens | `cloud.mjs` |
| 1 to 16 charts, same symbol or time on all, saved layouts, compare, formulas like ETH/BTC | `app.mjs misc`, `app.mjs tf` |
| Watchlists, heat map, screener, details, order book, every live trade | `app.mjs pages` |
| Spreadsheet export, picture, backup and restore | `app.mjs misc` |
| No signal, signal back, Coinbase blocked on the phone | `app.mjs net` |
| 11 screen sizes, phone to big laptop, nothing off the edge | `app.mjs sizes` |
| Smoothness with 100 trades a second, 10 indicators, 16 charts, a slow phone | `speed.mjs` |

Not in it: news, the community and its shared scripts, Pine scripts as they are, trading with a broker, official stock exchange prices (stocks come from Kraken's tokens), futures and options data.
