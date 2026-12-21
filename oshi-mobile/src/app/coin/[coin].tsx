// One coin up close: chart with the target line, countdown, both sides' buy and sell prices, and the bot's latest reason.
import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { Card, Row, Screen, Seg, Label } from "../../components/ui";
import { Chart } from "../../components/Chart";
import { Odds } from "../../components/Odds";
import { useConn, serverNowS } from "../../lib/conn";
import { api } from "../../lib/api";
import { demoCandles } from "../../lib/demo";
import { C, T } from "../../lib/theme";
import { cents, mmss, price } from "../../lib/format";
import type { Candle } from "../../lib/schema";

const TF: [string, string][] = [["60", "1m"], ["300", "5m"], ["900", "15m"], ["3600", "1h"]];
export default function CoinScreen() {
  const { coin = "BTC" } = useLocalSearchParams<{ coin: string }>(), c = useConn();
  const [tf, setTf] = useState("60"), [cd, setCd] = useState<Candle[] | null>(null), [err, setErr] = useState<string | null>(null);
  const x = c.snap?.coins.find((k) => k.coin === coin), m = x?.market, nowS = serverNowS(c.skewMs);
  useEffect(() => {
    let dead = false, t: ReturnType<typeof setTimeout>;
    const load = async () => {
      try { const r = c.demo ? demoCandles(coin) : c.tok ? (await api.candles(c.base, c.tok, coin, +tf)).candles : null; if (!dead && r) { setCd(r.slice(-120)); setErr(null); } }
      catch (e: any) { if (!dead) setErr(e.message); }
      if (!dead) t = setTimeout(load, tf === "60" ? 10000 : 30000);
    };
    setCd(null); load(); return () => { dead = true; clearTimeout(t); };
  }, [coin, tf, c.demo, c.tok, c.base]);
  const left = m ? m.closeAt - nowS : null;
  return (
    <Screen title={coin} back="Markets">
      <Card style={{ gap: 4 }}>
        <Row style={{ justifyContent: "space-between" }}>
          <Text style={[T.big, T.num]}>{x?.spot ? price(coin, x.spot.price) : "—"}</Text>
          <View style={{ alignItems: "flex-end" }}><Label>Closes in</Label><Text style={[T.h, T.num, { color: left != null && left < 420 && left > 180 ? C.lime : C.text }]}>{left != null ? mmss(left) : "—"}</Text></View>
        </Row>
        <Text style={T.sub}>Target {m?.target ? price(coin, m.target) : "—"} · {m?.ticker ?? x?.marketErr ?? ""}</Text>
      </Card>
      <Card style={{ gap: 12, paddingHorizontal: 8 }}>
        {cd ? <Chart data={cd} target={tf === "60" || tf === "300" ? m?.target : null} live={tf === "60" ? x?.spot?.price : null} /> : <View style={{ height: 180, justifyContent: "center" }}><Text style={[T.sub, { textAlign: "center" }]}>{err || "Loading chart…"}</Text></View>}
        <Seg value={tf} options={TF} onChange={setTf} />
      </Card>
      {m ? (
        <Card style={{ gap: 14 }}>
          <Odds yes={m.yes} no={m.no} />
          <Row style={{ justifyContent: "space-between" }}>
            <View><Label>Buy UP / sell UP</Label><Text style={[T.body, T.num, { color: C.lime }]}>{cents(m.yes)} / {cents(m.yb)}</Text></View>
            <View style={{ alignItems: "flex-end" }}><Label>Buy DOWN / sell DOWN</Label><Text style={[T.body, T.num, { color: C.down }]}>{cents(m.no)} / {cents(m.nb)}</Text></View>
          </Row>
          <Text style={T.tiny}>KALSHI ORDER BOOK · {Math.max(0, Math.round((Date.now() + c.skewMs - m.asOfMs) / 1000))}s AGO</Text>
        </Card>
      ) : null}
      <Card style={{ gap: 6 }}>
        <Label>What the bot is doing</Label>
        <Text style={T.body}>{x?.engine?.why ?? "No word from the engine for this coin yet."}</Text>
        <Text style={T.sub}>It only calls with 7:00 to 3:00 left, at 40–69¢, when it's sure enough and the price leaves a real edge after fees.</Text>
      </Card>
    </Screen>
  );
}
