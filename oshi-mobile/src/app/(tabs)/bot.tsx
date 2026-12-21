// Bot: engine health, real-money state, connection, and settings. Controls stay read-only in this version on purpose.
import React from "react";
import { Switch, Text } from "react-native";
import { router } from "expo-router";
import { Btn, Card, Label, Row, Screen } from "../../components/ui";
import { useConn } from "../../lib/conn";
import { C, T } from "../../lib/theme";
import { ago, pct, usd } from "../../lib/format";

const KV = ({ k, v, col }: { k: string; v: string; col?: string }) => (
  <Row style={{ justifyContent: "space-between", paddingVertical: 6 }}><Text style={T.sub}>{k}</Text><Text style={[T.body, T.num, { color: col ?? C.text }]}>{v}</Text></Row>);
export default function Bot() {
  const c = useConn(), s = c.snap, e = s?.engine;
  const ecol = !e ? C.text3 : e.state === "running" ? C.emerald : e.state === "late" ? C.amber : C.down;
  return (
    <Screen title="Bot">
      <Card>
        <Label>Engine</Label>
        <KV k="Status" v={e ? e.state.toUpperCase() : "—"} col={ecol} />
        <KV k="Last run" v={e?.ageS != null && c.lastOkMs ? ago(e.ageS + (Date.now() - c.lastOkMs) / 1000) : "—"} />
        <KV k="Runs" v={e ? String(e.runs) : "—"} />
        <KV k="Version" v={s?.build ?? "—"} />
        <KV k="Paper trading" v={e ? (e.paper ? "ON" : "OFF") : "—"} col={e?.paper ? C.lime : C.text2} />
      </Card>
      <Card>
        <Label>Real money</Label>
        <KV k="Switch" v={s ? (s.real.armed ? "ON" : "OFF") : "—"} col={s?.real.armed ? C.amber : C.text2} />
        <KV k="Auto cash-out" v={s ? (s.real.auto ? "ON" : "OFF") : "—"} />
        <KV k="All-time" v={s ? usd(s.real.pnl, true) + " · " + s.real.n + " trades · " + pct(s.real.won, s.real.n) : "—"} col={s ? (s.real.pnl >= 0 ? C.lime : C.down) : undefined} />
        {s?.real.pend ? <Text style={[T.sub, { color: C.amber }]}>An order is still being confirmed by Kalshi.</Text> : null}
        <Text style={[T.sub, { marginTop: 8 }]}>Start/stop and real-money controls come in a later version, behind Face ID. For now change them on the Oshi web page. Real money stays off until the quote-validated numbers prove it.</Text>
      </Card>
      <Card style={{ gap: 10 }}>
        <Label>This phone</Label>
        <KV k="Bot address" v={c.demo ? "demo" : c.base.replace(/^https:\/\//, "") || "—"} />
        <Row style={{ justifyContent: "space-between" }}>
          <Text style={T.body}>Demo data</Text>
          <Switch value={c.demo} onValueChange={(v) => { c.setDemo(v); if (!v && !c.tok) router.replace("/pair"); }} trackColor={{ true: C.demo, false: C.line }} accessibilityLabel="Demo data" />
        </Row>
        {c.tok ? <Btn kind="danger" title="Unpair this phone" onPress={async () => { await c.unpair(); if (!c.demo) router.replace("/pair"); }} /> : <Btn title="Pair with your bot" onPress={() => router.push("/pair")} />}
      </Card>
    </Screen>
  );
}
