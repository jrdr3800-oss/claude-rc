// Connection manager: one place that polls the bot, backs off on errors, pauses in the background,
// and says honestly how old the data is. Screens only read from here.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import { api, ApiError, cleanUrl } from "./api";
import { store } from "./storage";
import { demoSnapshot } from "./demo";
import type { Snapshot } from "./schema";

export type Link = "loading" | "unpaired" | "live" | "slow" | "reconnecting" | "offline" | "demo";
type Ctx = {
  ready: boolean; base: string; tok: string | null; demo: boolean; link: Link; snap: Snapshot | null; err: string | null;
  lastOkMs: number | null; skewMs: number; retryInS: number | null;
  pair: (base: string, pin: string) => Promise<void>; unpair: () => Promise<void>; setDemo: (on: boolean) => void; retryNow: () => void;
};
const C = createContext<Ctx | null>(null);
export const POLL_MS = 2000, BACKOFF = [1000, 2000, 4000, 8000, 15000, 30000];
export const backoffMs = (fails: number) => BACKOFF[Math.min(BACKOFF.length - 1, Math.max(0, fails - 1))];

export function ConnProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false), [base, setBase] = useState(""), [tok, setTok] = useState<string | null>(null), [demo, setDemoS] = useState(false);
  const [snap, setSnap] = useState<Snapshot | null>(null), [err, setErr] = useState<string | null>(null), [lastOkMs, setLastOk] = useState<number | null>(null);
  const [fails, setFails] = useState(0), [skewMs, setSkew] = useState(0), [retryAt, setRetryAt] = useState<number | null>(null), [active, setActive] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null), kick = useRef(0), [kickN, setKick] = useState(0);

  useEffect(() => { (async () => { const [b, t, d] = await Promise.all([store.get("oshi.base"), store.get("oshi.tok"), store.get("oshi.demo")]);
    setBase(b || ""); setTok(t); setDemoS(d === "1"); setReady(true); })(); }, []);
  useEffect(() => { const s = AppState.addEventListener("change", (st) => setActive(st === "active")); return () => s.remove(); }, []);

  useEffect(() => {   // the poll loop
    if (!ready || !active) return;
    let dead = false; const my = ++kick.current;
    const tick = async () => {
      if (dead || my !== kick.current) return;
      if (demo) { setSnap(demoSnapshot()); setErr(null); setLastOk(Date.now()); setFails(0); timer.current = setTimeout(tick, POLL_MS); return; }
      if (!tok || !base) return;
      const t0 = Date.now();
      try {
        const s = await api.snapshot(base, tok); if (dead || my !== kick.current) return;
        const t1 = Date.now(); setSkew(s.serverTimeMs - (t0 + t1) / 2); setSnap(s); setErr(null); setLastOk(t1); setFails(0); setRetryAt(null);
        timer.current = setTimeout(tick, POLL_MS);
      } catch (e) {
        if (dead || my !== kick.current) return;
        const ae = e as ApiError;
        if (ae.code === "unpaired") { await store.del("oshi.tok"); setTok(null); setSnap(null); setErr(ae.message); return; }
        setErr(ae.message || String(e));
        setFails((f) => { const n = f + 1, w = backoffMs(n); setRetryAt(Date.now() + w); timer.current = setTimeout(tick, w); return n; });
      }
    };
    tick();
    return () => { dead = true; if (timer.current) clearTimeout(timer.current); };
  }, [ready, active, demo, tok, base, kickN]);

  const [, force] = useState(0);
  useEffect(() => { const i = setInterval(() => force((x) => x + 1), 1000); return () => clearInterval(i); }, []);   // keeps "Xs ago" honest
  const now = Date.now(), age = lastOkMs ? now - lastOkMs : Infinity;
  const link: Link = !ready ? "loading" : demo ? "demo" : !tok ? "unpaired" : fails === 0 && age < 6000 ? "live" : fails === 0 && age < 20000 ? "slow" : fails < 4 ? "reconnecting" : "offline";

  const pair = useCallback(async (b: string, pin: string) => {
    const u = cleanUrl(b); if (!/^https:\/\/[\w.-]+(:\d+)?$/i.test(u) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(u)) throw new ApiError("Use your worker's https address, like https://name.you.workers.dev", "bad_url");
    const r = await api.pair(u, pin, "iPhone");
    await Promise.all([store.set("oshi.base", u), store.set("oshi.tok", r.token), store.set("oshi.demo", "0")]);
    setBase(u); setTok(r.token); setDemoS(false); setErr(null); setFails(0); setSnap(null); setLastOk(null);
  }, []);
  const unpair = useCallback(async () => { await store.del("oshi.tok"); setTok(null); setSnap(null); setLastOk(null); }, []);
  const setDemo = useCallback((on: boolean) => { store.set("oshi.demo", on ? "1" : "0"); setDemoS(on); setSnap(null); setLastOk(null); setFails(0); }, []);
  const retryNow = useCallback(() => { setFails(0); setRetryAt(null); setKick((k) => k + 1); }, []);

  const v = useMemo<Ctx>(() => ({ ready, base, tok, demo, link, snap, err, lastOkMs, skewMs, retryInS: retryAt ? Math.max(0, Math.ceil((retryAt - now) / 1000)) : null, pair, unpair, setDemo, retryNow }),
    [ready, base, tok, demo, link, snap, err, lastOkMs, skewMs, retryAt, now, pair, unpair, setDemo, retryNow]);
  return <C.Provider value={v}>{children}</C.Provider>;
}
export const useConn = () => { const c = useContext(C); if (!c) throw new Error("ConnProvider missing"); return c; };
// server-corrected clock in seconds, so countdowns match Kalshi even if the phone's clock is off
export const serverNowS = (skewMs: number) => (Date.now() + skewMs) / 1000;
