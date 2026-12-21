// Markets: every coin's live price vs its Kalshi target, time left, UP/DOWN prices, and what the bot is thinking.
import React from "react";
import { Pressable, Text, View } from "react-native";
import { router } from "expo-router";
import { Card, Empty, Row, Screen, Label } from "../../components/ui";
import { Odds } from "../../components/Odds";
import { useConn, serverNowS } from "../../lib/conn";
import { C, T } from "../../lib/theme";
import { mmss, price, usd, ago, pct } from "../../lib/format";
import type { Coin } from "../../lib/schema";

const FRESH_MS = 5000, STALE_MS = 60000;
function CoinCard({ c, nowS, skewMs }: { c: Coin; nowS: number; skewMs: number }) {
  const m = c.market, s = c.spot, left = m ? m.closeAt - nowS : null;
  const sAge = s ? Date.now() + skewMs - s.asOfMs : Infinity, stale = sAge > STALE_MS, fresh = sAge < FRESH_MS;
  const diff = s && m?.target ? s.price - m.target : null, above = diff != null && diff >= 0;
  return (
    <Pressable onPress={() => router.push({ pathname: "/coin/[coin]", params: { coin: c.coin } })} accessibilityRole="button" accessibilityLabel={c.coin + " details"}
      style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}>
      <Card style={{ gap: 12, opacity: stale ? 0.55 : 1 }}>
        <Row style={{ justifyContent: "space-between" }}>
          <Row style={{ gap: 8 }}><Text style={T.h}>{c.coin}</Text>{c.on === false ? <Text style={[T.tiny, { color: C.amber }]}>OFF</Text> : c.on === "test" ? <Text style={[T.tiny, { color: C.amber }]}>TEST</Text> : null}</Row>
          <Text style={[T.sub, T.num, { color: left != null && left < 420 && left > 180 ? C.lime : C.text2 }]}>{left != null ? mmss(left) + " left" : "no market"}</Text>
        </Row>
        <Row style={{ justifyContent: "space-between", alignItems: "flex-end" }}>
          <View>
            <Text style={[T.big, T.num, { fontSize: 28 }]}>{s ? price(c.coin, s.price) : "—"}</Text>
            <Text style={[T.tiny, { color: stale ? C.down : fresh ? C.emerald : C.amber }]}>{s ? (stale ? "STALE · " : "") + "COINBASE · " + ago(Math.max(0, sAge) / 1000) : c.spotErr || "no price"}</Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Label>Target</Label>
            <Text style={[T.body, T.num]}>{m?.target ? price(c.coin, m.target) : "—"}</Text>
            {diff != null ? <Text style={[T.sub, T.num, { color: above ? C.lime : C.down, fontWeight: "700" }]}>{(above ? "▲ " : "▼ ") + price(c.coin, Math.abs(diff))}</Text> : null}
          </View>
        </Row>
        {m ? <Odds yes={m.yes} no={m.no} /> : <Text style={[T.sub, { color: C.amber }]}>{c.marketErr || "No Kalshi market open"}</Text>}
        {c.engine?.why ? <Text style={[T.sub, { color: C.text3 }]} numberOfLines={2}>Bot: {c.engine.why}</Text> : null}
      </Card>
    </Pressable>
  );
}
export default function Markets() {
  const c = useConn(), s = c.snap, nowS = serverNowS(c.skewMs);
  return (
    <Screen title="Markets" onRefresh={c.retryNow}>
      {s ? (
        <Card style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <View><Label>Today (paper)</Label><Text style={[T.h, T.num, { color: s.today.pnl >= 0 ? C.lime : C.down }]}>{usd(s.today.pnl, true)}</Text><Text style={[T.sub, T.num]}>{s.today.n} trades · {pct(s.today.won, s.today.n)} won</Text></View>
          <View style={{ alignItems: "flex-end" }}><Label>Real money</Label><Text style={[T.h, { color: s.real.armed ? C.amber : C.text2 }]}>{s.real.armed ? "ON" : "OFF"}</Text><Text style={[T.sub]}>Engine {c.link === "live" || c.link === "demo" ? s.engine.state : "unknown"}{s.engine.ageS != null && c.lastOkMs ? " · " + ago(s.engine.ageS + (Date.now() - c.lastOkMs) / 1000) : ""}</Text></View>
        </Card>
      ) : null}
      {s?.open.length ? (
        <Card style={{ gap: 8, borderColor: C.lime + "55" }}>
          <Label>Open paper calls</Label>
          {s.open.map((o) => (
            <Row key={o.ticker + o.side} style={{ justifyContent: "space-between" }}>
              <Text style={[T.body, { fontWeight: "700", color: o.side === "UP" ? C.lime : C.down }]}>{o.coin} {o.side}</Text>
              <Text style={[T.sub, T.num]}>{o.n} @ {o.ask}¢ · {mmss(o.closeAt - nowS)} left</Text>
            </Row>))}
        </Card>
      ) : null}
      {s ? s.coins.map((x) => <CoinCard key={x.coin} c={x} nowS={nowS} skewMs={c.skewMs} />) : <Empty text={c.link === "loading" ? "Starting…" : c.err || "Connecting to your bot…"} />}
    </Screen>
  );
}
