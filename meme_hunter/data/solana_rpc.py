"""Minimal Solana JSON-RPC client for on-chain token facts used by the security engine."""
from __future__ import annotations

from .http import request_json

TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"
INCINERATOR = "1nc1nerator11111111111111111111111111111111"
# Owners whose token accounts are pool vaults / infrastructure, not "whales".
KNOWN_INFRA_OWNERS = {
    "5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1",  # Raydium AMM v4 authority
    "GpMZbSM2GgvTKHJirzeGfMFoaZ8UR2X7F4v8vHTvxFbL",  # Raydium CPMM authority
    INCINERATOR,
}


class SolanaRPC:
    def __init__(self, url: str):
        self.url = url

    def _call(self, method: str, params: list) -> dict:
        res = request_json(self.url, method="POST", body={"jsonrpc": "2.0", "id": 1, "method": method, "params": params})
        if "error" in res:
            raise RuntimeError(f"RPC {method}: {res['error']}")
        return res["result"]

    def mint_info(self, mint: str) -> dict:
        """Returns {decimals, supply, mint_authority, freeze_authority, is_token2022, extensions:[{name, state}]}."""
        r = self._call("getAccountInfo", [mint, {"encoding": "jsonParsed"}])
        v = r.get("value")
        if not v:
            raise RuntimeError(f"mint {mint} not found")
        info = v["data"]["parsed"]["info"]
        exts = [{"name": e.get("extension"), "state": e.get("state", {})} for e in info.get("extensions", [])]
        return {
            "decimals": info["decimals"],
            "supply": int(info["supply"]),
            "mint_authority": info.get("mintAuthority"),
            "freeze_authority": info.get("freezeAuthority"),
            "is_token2022": v.get("owner") == TOKEN_2022_PROGRAM,
            "extensions": exts,
        }

    def largest_holders(self, mint: str) -> list[dict]:
        """Top ~20 token accounts with their owning wallet: [{account, owner, amount}]."""
        accounts = self._call("getTokenLargestAccounts", [mint]).get("value", [])
        if not accounts:
            return []
        addrs = [a["address"] for a in accounts]
        infos = self._call("getMultipleAccounts", [addrs, {"encoding": "jsonParsed"}]).get("value", [])
        out = []
        for a, info in zip(accounts, infos):
            owner = None
            try:
                owner = info["data"]["parsed"]["info"]["owner"]
            except (TypeError, KeyError):
                pass
            out.append({"account": a["address"], "owner": owner, "amount": int(a["amount"])})
        return out
