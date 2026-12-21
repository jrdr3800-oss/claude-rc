# Oshi Mobile

The iPhone app for the Oshi bot. Expo + React Native + TypeScript, built in the cloud with EAS (no Mac needed).

The app only **reads** the bot. It cannot place, change or cancel trades, and it can't turn real money on.

## What it needs on the bot side
Deploy **Oshi 6.1** (`../Oshi 6.1.js`) to the worker. 6.1 = 6.0.2 plus the read-only app API (`/api/v1/*`); the engine is unchanged.
The worker must have a `PIN` secret (6+ digits). Pair once in the app with the worker's address and the PIN.
The phone stores a 30-day key in the iPhone Keychain; the PIN itself is never stored.

## Screens
- **Markets**: each coin's live Coinbase price, the Kalshi target, time left, UP/DOWN prices and odds, and the bot's latest reason. Each value shows its age; stale data turns amber or red and greys out.
- **Coin**: chart (1m/5m/15m/1h) with the target line, buy and sell prices for both sides.
- **Trades**: paper and real history, with the honest-fill result on each call.
- **Stats**: totals and splits (coin, price, time left, settlement), each with its trade count. Raw paper vs quote-validated entry. Groups under 30 trades are greyed.
- **Bot**: engine heartbeat, real-money state (read-only), demo switch, unpair.

Demo data is made up on the phone and every screen shows a DEMO DATA badge while it's on.

## Commands
```
npm install
npm run typecheck      # tsc
npm test               # fee/P&L maths + schemas checked against real 6.1 responses
npx expo start         # dev (Expo Go)
npm run build:web      # web build, used for automated screenshots
```

## Getting it on the iPhone (no Mac)
1. Apple Developer account ($99/yr) and a free Expo account.
2. `npx eas-cli login`, then `npx eas-cli build -p ios --profile production` (EAS signs it in the cloud).
3. `npx eas-cli submit -p ios` → TestFlight → install from the TestFlight app.
