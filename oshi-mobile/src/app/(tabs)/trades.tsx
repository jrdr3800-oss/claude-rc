import React, { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { Btn, Card, Empty, Row, Screen, Seg } from "../../components/ui";
import { useConn } from "../../lib/conn";
import { api } from "../../lib/api";
import { demoTrades } from "../../lib/demo";
import { C, T } from "../../lib/theme";
import { usd, when } from "../../lib/format";
import type { Trade } from "../../lib/schema";

function TradeRow({ t }: { t: Trade }) {
  const pending = t.pnl == null, up = (t.pnl ?? 0) >= 0, hf = t.hf as { f?: number } | undefined;
  return (
    <Card style={{ gap: 4, paddingVertical: 12 }}>
      <Row style={{ justifyContent: "space-between" }}>
        <Text style={[T.body, { fontWeight: "700" }]}>{t.coin} <Text style={{ color: t.side === "DOWN" ? C.down : C.lime }}>{t.side ?? ""}</Text></Text>
        <Text style={[T.body, T.num, { fontWeight: "700", color: pending ? C.text2 : up ? C.lime : C.down }]}>{pending ? "open" : usd(t.pnl as number, true)}</Text>
      </Row>
      <Row style={{ justifyContent: "space-between" }}>
        <Text style={[T.sub, T.num]}>{t.n ?? "?"} @ {t.ask ?? "?"}¢{t.tier ? " · " + t.tier : ""}{t.sold ? " · cashed out" : ""}</Text>
        <Text style={[T.sub, T.num]}>{t.closeAt || t.ts ? when((t.closeAt || t.ts) as number) : ""}</Text>
      </Row>
      {hf && (hf.f === 0 || hf.f === 1) ? <Text style={[T.tiny, { color: hf.f ? C.emerald : C.amber }]}>{hf.f ? "ENTRY PRICE WAS STILL QUOTED" : "ENTRY PRICE HAD MOVED (REAL MONEY LIKELY MISSES)"}</Text> : null}
    </Card>
  );
}
export default function Trades() {
  const c = useConn(), [mode, setMode] = useState<"paper" | "real">("paper");
  const [items, setItems] = useState<Trade[]>([]), [next, setNext] = useState<number | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null);
  const load = useCallback(async (more = false) => {
    if (c.demo) { setItems(mode === "paper" ? demoTrades() : []); setNext(null); return; }
    if (!c.tok) return; setBusy(true);
    try { const r = await api.trades(c.base, c.tok, mode, more ? next : null); setItems((x) => (more ? x.concat(r.items) : r.items)); setNext(r.nextBefore); setErr(null); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }, [c.demo, c.tok, c.base, mode, next]);
  useEffect(() => { setItems([]); load(false); }, [mode, c.demo, c.tok]);   // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Screen title="Trades" onRefresh={() => load(false)} refreshing={busy && !items.length}>
      <Seg value={mode} options={[["paper", "Paper"], ["real", "Real money"]]} onChange={setMode} />
      {err ? <Card><Text style={[T.sub, { color: C.amber }]}>{err}</Text></Card> : null}
      {items.length ? items.map((t, i) => <TradeRow key={(t.ticker ?? "") + (t.side ?? "") + i} t={t} />) : <Empty text={busy ? "Loading…" : mode === "real" ? "No real-money trades." : "No paper trades yet."} />}
      {next ? <View style={{ marginTop: 4 }}><Btn kind="ghost" title={busy ? "Loading…" : "Load older"} disabled={busy} onPress={() => load(true)} /></View> : null}
    </Screen>
  );
}
