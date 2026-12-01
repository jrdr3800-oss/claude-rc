"""Local stand-in for DEX Screener + Jupiter + Solana RPC, backed by the Python SimMarket.
Lets the Worker be tested end-to-end without internet. Each price poll (/tokens/v1) advances the market one tick.

  python3 cloudflare/test/mock_apis.py 8787x   (port, default 9911)
"""
import json
import re
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from meme_hunter.data.market import SimMarket, amm_quote  # noqa: E402

M = SimMarket(seed=int(sys.argv[2]) if len(sys.argv) > 2 else 7)
ALERTS = []  # messages the Worker posted to the fake Discord webhook
MODE = {"jupiter": "up"}  # "up" | "down" (401 like the retired keyless endpoint) — switch via GET /__mode?jupiter=down
USDC = "EPjFWdd5AufqSSqeM2qJxB4fTB1vHbuyTbYf7hqx8f1v"
SOL = "So11111111111111111111111111111111111111112"


def pair_json(t):
    s = M._snap(t)
    return {
        "chainId": "solana", "dexId": ["pumpswap", "pumpfun", "raydium"][int(t.address[3:6]) % 3], "pairAddress": s.pair_address, "priceUsd": str(s.price_usd),
        "info": {"imageUrl": f"http://127.0.0.1:9911/img/{s.symbol}.svg"} if int(t.address[3:6]) % 4 else {},
        "url": f"https://dexscreener.com/solana/{s.pair_address}",
        "baseToken": {"address": s.token_address, "symbol": s.symbol, "name": s.name},
        "liquidity": {"usd": s.liquidity_usd}, "marketCap": s.market_cap_usd,
        "pairCreatedAt": int(time.time() * 1000 - len(t.history) * 20_000),
        "volume": s.volume, "priceChange": s.price_change,
        "txns": {w: {"buys": s.buys[w], "sells": s.sells[w]} for w in s.buys},
    }


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def send(self, obj, code=200):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        u = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        if u.path.startswith("/img/"):
            hue = sum(map(ord, u.path)) % 360
            body = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="hsl({hue},70%,45%)"/>'
                    f'<circle cx="32" cy="32" r="16" fill="hsl({(hue + 150) % 360},80%,65%)"/></svg>').encode()
            self.send_response(200); self.send_header("content-type", "image/svg+xml"); self.send_header("content-length", str(len(body))); self.end_headers()
            return self.wfile.write(body)
        if u.path == "/__alerts":
            return self.send(ALERTS)
        if u.path == "/__mode":
            MODE.update(q)
            return self.send(MODE)
        if MODE.get("dex") == "429" and (u.path.startswith("/token-") or u.path.startswith("/tokens/")):
            MODE["dex_hits"] = int(MODE.get("dex_hits", 0)) + 1
            return self.send({"error": "rate limited"}, 429)
        if u.path in ("/price/v3", "/swap/v1/quote") and MODE["jupiter"] == "down":
            return self.send({"error": "Unauthorized: API key required"}, 401)
        if u.path == "/token-profiles/latest/v1":
            return self.send([{"chainId": "solana", "tokenAddress": a} for a in list(M.tokens)[-30:]])
        if u.path.startswith("/token-boosts/"):
            return self.send([{"chainId": "solana", "tokenAddress": a} for a in list(M.tokens)[:20]])
        m = re.match(r"/tokens/v1/solana/(.+)", u.path)
        if m:
            # the market moves on its own: one tick per price poll (the bot polls prices every run)
            if not hasattr(H, "last_step") or time.time() - H.last_step > 0.05:
                M.step(); H.last_step = time.time()
            return self.send([pair_json(M.tokens[a]) for a in m.group(1).split(",") if a in M.tokens])
        if u.path == "/price/v3":
            return self.send({SOL: {"usdPrice": 150 * (1 + M.sol_trend * 0.3 * M.tick)}})
        if u.path == "/swap/v1/quote":
            inp, out, amt = q["inputMint"], q["outputMint"], int(q["amount"])
            if inp == USDC:
                t = M.tokens[out]
                qq = amm_quote(amt / 1e6, t.liquidity, 0.25)
                return self.send({"outAmount": str(int(qq.out_amount_usd / t.price * 1e6)), "priceImpactPct": str(qq.price_impact_pct / 100)})
            t = M.tokens[inp]
            if t.kind == "honeypot":
                return self.send({"error": "Could not find any route", "errorCode": "COULD_NOT_FIND_ANY_ROUTE"}, 400)
            qq = amm_quote(amt / 1e6 * t.price, t.liquidity, 0.25)
            return self.send({"outAmount": str(int(qq.out_amount_usd * 1e6)), "priceImpactPct": str(qq.price_impact_pct / 100)})
        self.send({"error": "unknown " + u.path}, 404)

    def do_POST(self):
        req = json.loads(self.rfile.read(int(self.headers["content-length"])))
        if self.path == "/discord":
            ALERTS.append(req["content"])
            return self.send({}, 200 if MODE.get("discord") != "down" else 500)
        method, params = req["method"], req["params"]
        if method == "getAccountInfo":
            f = M.mint_facts(params[0])
            info = {"decimals": f["decimals"], "supply": str(f["supply"] * 10**6), "mintAuthority": f["mint_authority"],
                    "freezeAuthority": f["freeze_authority"], "isInitialized": True}
            return self.send({"jsonrpc": "2.0", "id": 1, "result": {"value": {
                "owner": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", "data": {"parsed": {"info": info, "type": "mint"}}}}})
        if method == "getTokenLargestAccounts":
            rows = M.holders(params[0])
            H.owners = {f"{params[0]}:{r['account']}": r["owner"] for r in rows}
            return self.send({"jsonrpc": "2.0", "id": 1, "result": {"value": [
                {"address": f"{params[0]}:{r['account']}", "amount": str(r["amount"] * 10**6)} for r in rows]}})
        if method == "getMultipleAccounts":
            return self.send({"jsonrpc": "2.0", "id": 1, "result": {"value": [
                {"data": {"parsed": {"info": {"owner": H.owners.get(a)}}}} for a in params[0]]}})
        self.send({"jsonrpc": "2.0", "id": 1, "error": {"message": "unsupported " + method}})


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 9911
    ThreadingHTTPServer(("127.0.0.1", port), H).serve_forever()
