"""Tiny stdlib HTTP helper with retries, backoff and a per-host rate limiter (no third-party deps)."""
from __future__ import annotations

import json
import threading
import time
import urllib.error
import urllib.request
from urllib.parse import urlparse

_last_call: dict[str, float] = {}
_lock = threading.Lock()


class HttpError(RuntimeError):
    pass


def request_json(url: str, *, method: str = "GET", body: dict | None = None, timeout: float = 15.0,
                 retries: int = 3, min_interval: float = 0.25) -> object:
    host = urlparse(url).netloc
    data = json.dumps(body).encode() if body is not None else None
    headers = {"Accept": "application/json", "User-Agent": "meme-hunter/0.1"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    last_exc: Exception | None = None
    for attempt in range(retries):
        with _lock:
            wait = _last_call.get(host, 0) + min_interval - time.time()
            if wait > 0:
                time.sleep(wait)
            _last_call[host] = time.time()
        try:
            req = urllib.request.Request(url, data=data, method=method, headers=headers)
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return json.loads(resp.read().decode())
        except urllib.error.HTTPError as e:
            last_exc = e
            if e.code == 429 or e.code >= 500:
                time.sleep(1.5 * (2 ** attempt))
                continue
            raise HttpError(f"{method} {url} -> HTTP {e.code}") from e
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as e:
            last_exc = e
            time.sleep(1.0 * (2 ** attempt))
    raise HttpError(f"{method} {url} failed after {retries} attempts: {last_exc}")
