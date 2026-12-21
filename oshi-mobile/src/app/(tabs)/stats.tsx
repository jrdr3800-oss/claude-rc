// Stats: every P&L comes with its trade count. Groups under 30 trades are greyed: too few to judge.
import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { Card, Empty, Label, Row, Screen } from "../../components/ui";
import { useConn } from "../../lib/conn";
import { api } from "../../lib/api";
import { demoStats } from "../../lib/demo";
import { C, T } from "../../lib/theme";
import { pct, usd } from "../../lib/format";
import type { Group, Stats as St } from "../../lib/schema";

const SMALL = 30;
function G({ name, g }: { name: string; g: Group }) {
  const small = g.n < SMALL;
  return (
    <Row style={{ justifyContent: "space-between", paddingVertical: 6, opacity: small ? 0.5 : 1 }}>
      <Text style={[T.body, { flex: 1 }]}>{name}</Text>
      <Text style={[T.sub, T.num, { width: 92, textAlign: "right" }]}>{g.n} · {pct(g.won, g.n)}</Text>
      <Text style={[T.body, T.num, { width: 92, textAlign: "right", fontWeight: "700", color: g.pnl >= 0 ? C.lime : C.down }]}>{usd(g.pnl, true)}</Text>
    </Row>
  );
}
function Block({ title, groups }: { title: string; groups: Record<string, Group> }) {
  const ks = Object.keys(groups); if (!ks.length) return null;
  return <Card><Label>{title}</Label><Row style={{ justifyContent: "flex-end", marginTop: 4 }}><Text style={T.tiny}>TRADES · WON      P&L</Text></Row>{ks.map((k) => <G key={k} name={k} g={groups[k]} />)}</Card>;
}
export default function Stats() {
  const c = useConn(), [s, setS] = useState<St | null>(null), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const load = async () => { if (c.demo) return setS(demoStats()); if (!c.tok) return; setBusy(true);
    try { setS(await api.stats(c.base, c.tok)); setErr(null); } catch (e: any) { setErr(e.message); } finally { setBusy(false); } };
  useEffect(() => { load(); }, [c.demo, c.tok]);   // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Screen title="Stats" onRefresh={load} refreshing={busy}>
      {err ? <Card><Text style={[T.sub, { color: C.amber }]}>{err}</Text></Card> : null}
      {!s ? <Empty text={busy ? "Loading…" : "No stats yet."} /> : (
        <>
          <Card style={{ gap: 2 }}><Label>Paper, all time</Label><Text style={[T.big, T.num, { color: s.all.pnl >= 0 ? C.lime : C.down }]}>{usd(s.all.pnl, true)}</Text>
            <Text style={[T.sub, T.num]}>{s.all.n} trades · {pct(s.all.won, s.all.n)} won · today {usd(s.today.pnl, true)} ({s.today.n}) · 7 days {usd(s.week.pnl, true)} ({s.week.n})</Text></Card>
          <Card style={{ gap: 4, borderColor: C.emerald + "55" }}>
            <Label>Could real money have got these?</Label>
            {s.honest.rawPaper.n ? <>
              <G name="Raw paper (checked)" g={s.honest.rawPaper} />
              <G name="Quote-validated entry" g={s.honest.quoteValidatedEntry} />
              <G name="Price had moved" g={s.honest.quoteGone} />
            </> : <Text style={[T.body, { marginTop: 6 }]}>No checked calls yet. This starts counting once the bot runs 6.0.2 or newer.</Text>}
            <Text style={[T.sub, { marginTop: 6 }]}>{s.honest.note}</Text>
            {s.honest.unchecked ? <Text style={T.tiny}>{s.honest.unchecked} OLDER TRADES WEREN'T CHECKED</Text> : null}
          </Card>
          <Block title="By coin" groups={s.byCoin} />
          <Block title="By price paid" groups={s.byBand} />
          <Block title="By time left at entry" groups={s.byLeft} />
          <Block title="By how it settled" groups={s.bySettle} />
          <View><Text style={[T.tiny, { textAlign: "center" }]}>GREYED ROWS HAVE UNDER {SMALL} TRADES: TOO FEW TO TRUST</Text></View>
        </>
      )}
    </Screen>
  );
}
