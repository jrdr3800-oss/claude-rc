import React from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import * as Haptics from "expo-haptics";
import { C, R, S, T } from "../lib/theme";
import { useConn, type Link } from "../lib/conn";
import { ago } from "../lib/format";

export const Card = ({ children, style }: { children: React.ReactNode; style?: ViewStyle }) => <View style={[st.card, style]}>{children}</View>;
export const Row = ({ children, style }: { children: React.ReactNode; style?: ViewStyle }) => <View style={[{ flexDirection: "row", alignItems: "center" }, style]}>{children}</View>;
export const Label = ({ children }: { children: React.ReactNode }) => <Text style={T.tiny}>{String(children).toUpperCase()}</Text>;
export const DemoBadge = () => <View style={st.demo}><Text style={{ color: C.bg, fontSize: 11, fontWeight: "800", letterSpacing: 0.6 }}>DEMO DATA</Text></View>;

const LINK: Record<Link, [string, string]> = {
  loading: ["Starting", C.text3], unpaired: ["Not paired", C.amber], live: ["Live", C.emerald], slow: ["Slow", C.amber],
  reconnecting: ["Reconnecting", C.amber], offline: ["Offline", C.down], demo: ["Demo", C.demo],
};
export function LinkPill() {
  const c = useConn(), [txt, col] = LINK[c.link];
  const extra = c.link === "reconnecting" || c.link === "offline" ? (c.retryInS != null ? " · retry " + c.retryInS + "s" : "") : c.lastOkMs && c.link === "slow" ? " · " + ago((Date.now() - c.lastOkMs) / 1000) : "";
  return (
    <Pressable onPress={c.retryNow} accessibilityRole="button" accessibilityLabel={"Connection " + txt + extra + ". Tap to retry."} style={[st.pill, { borderColor: col + "55" }]} hitSlop={8}>
      <View style={[st.dot, { backgroundColor: col }]} /><Text style={[T.sub, { color: col, fontWeight: "600" }, T.num]}>{txt + extra}</Text>
    </Pressable>
  );
}
export function Screen({ title, children, onRefresh, refreshing, right, back }: { title: string; children: React.ReactNode; onRefresh?: () => void; refreshing?: boolean; right?: React.ReactNode; back?: string }) {
  const ins = useSafeAreaInsets(), c = useConn();
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: ins.top + 8, paddingBottom: 32, paddingHorizontal: S.m, gap: S.gap }}
        refreshControl={onRefresh ? <RefreshControl tintColor={C.lime} refreshing={!!refreshing} onRefresh={onRefresh} /> : undefined}>
        {back ? <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} accessibilityRole="button" accessibilityLabel={"Back to " + back} hitSlop={10} style={{ minHeight: S.touch, justifyContent: "center", alignSelf: "flex-start" }}>
          <Text style={{ color: C.lime, fontSize: 17, fontWeight: "600" }}>‹ {back}</Text></Pressable> : null}
        <Row style={{ justifyContent: "space-between", minHeight: S.touch }}><Text style={T.big} accessibilityRole="header">{title}</Text>{right ?? <LinkPill />}</Row>
        {c.demo ? <DemoBadge /> : null}
        {c.err && c.link !== "live" && !c.demo ? <Card style={{ borderColor: C.amber + "66" }}><Text style={[T.sub, { color: C.amber }]}>{c.err}</Text></Card> : null}
        {children}
      </ScrollView>
    </View>
  );
}
export function Btn({ title, onPress, kind = "primary", disabled }: { title: string; onPress: () => void; kind?: "primary" | "ghost" | "danger"; disabled?: boolean }) {
  const bg = kind === "primary" ? C.lime : "transparent", fg = kind === "primary" ? C.bg : kind === "danger" ? C.down : C.text;
  return (
    <Pressable disabled={disabled} accessibilityRole="button" onPress={() => { Haptics.selectionAsync().catch(() => {}); onPress(); }}
      style={({ pressed }) => [st.btn, { backgroundColor: bg, borderColor: kind === "primary" ? bg : C.line, opacity: disabled ? 0.4 : pressed ? 0.75 : 1 }]}>
      <Text style={{ color: fg, fontSize: 17, fontWeight: "700" }}>{title}</Text>
    </Pressable>
  );
}
export function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <Row style={st.seg}>{options.map(([k, l]) => (
      <Pressable key={k} onPress={() => { Haptics.selectionAsync().catch(() => {}); onChange(k); }} accessibilityRole="tab" accessibilityState={{ selected: value === k }}
        style={[st.segI, value === k && { backgroundColor: C.s2 }]}><Text style={[T.sub, { color: value === k ? C.text : C.text3, fontWeight: "600" }]}>{l}</Text></Pressable>))}
    </Row>
  );
}
export const Empty = ({ text }: { text: string }) => <Card><Text style={[T.sub, { textAlign: "center", paddingVertical: 12 }]}>{text}</Text></Card>;
export const st = StyleSheet.create({
  card: { backgroundColor: C.s1, borderRadius: R.card, padding: S.m, borderWidth: StyleSheet.hairlineWidth, borderColor: C.line },
  pill: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, height: 32, borderRadius: R.pill, borderWidth: 1, backgroundColor: C.s1 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  demo: { alignSelf: "flex-start", backgroundColor: C.demo, borderRadius: R.pill, paddingHorizontal: 10, paddingVertical: 4 },
  btn: { height: 52, borderRadius: R.inner, alignItems: "center", justifyContent: "center", borderWidth: 1 },
  seg: { backgroundColor: C.s1, borderRadius: R.inner, padding: 4, borderWidth: StyleSheet.hairlineWidth, borderColor: C.line },
  segI: { flex: 1, height: 36, alignItems: "center", justifyContent: "center", borderRadius: 10 },
});
