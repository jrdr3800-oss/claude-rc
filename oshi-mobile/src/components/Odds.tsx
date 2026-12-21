import React from "react";
import { Text, View } from "react-native";
import { C, T } from "../lib/theme";
import { cents } from "../lib/format";
import { upChance } from "../lib/pnl";
// UP vs DOWN: the bar is the market's own odds (mid of the two Kalshi prices). Prices shown are what it costs to buy each side now.
export function Odds({ yes, no }: { yes: number | null; no: number | null }) {
  const up = upChance(yes, no);
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Text style={[T.sub, { color: C.lime, fontWeight: "700" }, T.num]}>UP {cents(yes)}</Text>
        <Text style={[T.sub, T.num]}>{up == null ? "no prices" : Math.round(up) + "% up"}</Text>
        <Text style={[T.sub, { color: C.down, fontWeight: "700" }, T.num]}>DOWN {cents(no)}</Text>
      </View>
      <View style={{ height: 6, borderRadius: 3, backgroundColor: C.down + "55", overflow: "hidden" }}>
        <View style={{ width: (up ?? 50) + "%", height: 6, backgroundColor: up == null ? C.text3 : C.lime }} />
      </View>
    </View>
  );
}
