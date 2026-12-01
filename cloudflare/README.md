# 🧠 Meme Hunter — Cloudflare edition (set up from your phone)

One file, `worker.js`, holds the whole bot plus its phone dashboard. Cloudflare runs it **every minute,
24/7**, even with your phone off. Trades, the Token Graveyard and stats are saved in a free Cloudflare
**D1** database. **Paper money only.**

## Setup (about 10 minutes at dash.cloudflare.com)

Cloudflare sometimes renames menu items. If a name below doesn't match exactly, look for the closest one.

**1 · Create the Worker**
- **Workers & Pages** → **Create** → **Create Worker** (start from "Hello World") → name it `meme-hunter` → **Deploy**.
- Tap **Edit code**, delete everything, paste **all** of `worker.js` → **Deploy**.

**2 · Create the database**
- **Storage & Databases** → **D1 SQL Database** → **Create** → name it `meme_hunter`.

**3 · Connect the database to the Worker**
- Open your Worker → **Settings** → **Bindings** → **Add** → **D1 database**.
- Variable name: **`DB`** (exactly, in capitals) → pick `meme_hunter` → **Save/Deploy**.

**4 · Make it run every minute**
- Worker → **Settings** → **Triggers** → **Cron Triggers** → **Add** → `* * * * *` → **Save**.

**5 · Lock your dashboard (recommended)**
- Worker → **Settings** → **Variables and Secrets** → **Add** → type **Secret**, name **`ACCESS_KEY`**,
  value = any password you make up → **Deploy**.

**6 · Open it on your phone**
- Go to `https://meme-hunter.<your-subdomain>.workers.dev/?key=YOUR_ACCESS_KEY`
  (the URL is shown on the Worker's page). The key is remembered after the first visit.
- Safari: **Share → Add to Home Screen**. Chrome: **⋮ → Add to Home screen**. Now it opens like an app.
- Tap **▶ Scan now** to run the first scan right away.

## Optional settings (Variables and Secrets)

| Name | What it does |
|---|---|
| `JUPITER_API_KEY` | **Strongly recommended.** Jupiter retired its free keyless endpoint. Get a free key at portal.jup.ag and add it as a **Secret**. Without it, price quotes are slow or refused, and the dashboard's Data sources card will say so. |
| `SOLANA_RPC_URL` | A faster Solana connection, e.g. a free Helius URL. **Add it as a Secret**, because it contains your key. |
| `DISCORD_WEBHOOK_URL` | **Phone alerts.** In Discord: channel ⚙️ → Integrations → Webhooks → New Webhook → Copy Webhook URL. Add it as a **Secret**. You get a message for every paper buy, sell, halt and strategy change. Test it with **Send test alert** on the Command tab. |
| `SETTINGS` | JSON overrides, e.g. `{"risk":{"maxTradeUsd":20},"engine":{"minScore":70}}` |

All the defaults are at the top of `worker.js` (`DEFAULTS`).

## Good to know

- **Data sources card** (Command tab): ✅ working · ⚠️ failing sometimes · ❌ not working · ⏸️ not used yet.
  When a price source is down, the bot does **not** treat coins as honeypots and does **not** force-sell open
  trades. It waits until it can get a real quote. It also shows today's database writes against the free limit.
- **Password:** Reset and Resume only work when an `ACCESS_KEY` secret is set. Scan now and the Kill switch always work.

- **Free plan limits.** Each run uses at most about 45 outside calls (the free plan allows 50). If the logs
  (Worker → **Logs**) show "exceeded CPU" errors, the $5/month Workers Paid plan fixes that.
- **Each run is a snapshot taken once a minute.** A bot running nonstop on a server would react faster,
  within seconds instead of a minute. For paper-testing strategies, once a minute is fine.
- **Kill switch** on the dashboard stops new buys (open trades are still managed). **Reset paper account**
  wipes trades and starts over at $1,000.
- **Adding a strategy** (for example from a video): add an entry to the `STRATEGIES` list in `worker.js` with
  `test: true`, paste the file again, and deploy. It starts in **test mode**: it makes test trades that never touch
  the account, and is promoted to live automatically once 15 test trades make money (profit factor 1.2+).

## Safety filters and brakes (ideas borrowed from Oshi)

- **Chop filter:** a chart that changes direction 7+ times in its last 12 one-minute moves is skipped.
- **Signal must hold:** a buy signal has to show up on 2 scans in a row (at least 40 s apart) before buying.
- **Strategy test mode:** a live strategy that wins under 45% and loses money over its last 20 trades is benched
  to test trades. Only test trades made after benching count toward promotion. See **Vault → Strategy status**.
- **Extra brakes:** no new buys after losing $150 in any 24 hours or $300 in 7 days. A strategy with 4 losses in
  a row sits out 2 hours. An hour of the day with 8+ trades, ≤30% wins and a loss in the last 14 days is skipped.
- **Score check** (Vault): shows whether higher-scored trades actually win more. It needs 20+ trades to judge.

All of these are in `DEFAULTS` and can be changed with `SETTINGS`.

## Dashboard

Five tabs: **Command** (status, portfolio, risk meter, kill switch), **Hunter** (token cards with filters),
**Trade** (charts with entry/stop/take-profit lines, manual paper exits), **Intel** (security, holders,
liquidity, signals, pass/fail reasons) and **Vault** (performance from stored trades only).
Anything the bot does not collect yet (bonding-curve %, creator wallets, unique buyers) is marked ◌ instead of guessed.

The dashboard source is `dashboard.html`. After editing it, run `python3 build_page.py` to embed it into
`worker.js`, which stays a single file you can paste.

API (all read-only except where noted): `GET /api/state`, `/api/scan`, `/api/trades`, `/api/token?t=<mint>`;
`POST /api/run`, `/api/alert-test`, `/api/kill`, `/api/resume`, `/api/reset`, `/api/close?id=<position>&frac=<0..1>` (manual paper exit).

## Local testing (developers)

```bash
npm install
python3 test/mock_apis.py 9911 &          # fake DEX Screener/Jupiter/RPC built on the Python simulator
cp .dev.vars.test .dev.vars && npx wrangler dev --port 8799 --test-scheduled
# tests usually add SETTINGS='{"engine":{"jupiterMinGapMs":0,"confirmMinGapSec":0}}' to .dev.vars
curl -X POST "http://127.0.0.1:8799/api/run?key=testkey"
node test/ui_e2e.cjs http://127.0.0.1:8799 testkey /tmp/shots   # clicks every control on an iPhone-sized screen
node test/logic_test.mjs                                          # chop filter, brakes, test/promote, score check
```
