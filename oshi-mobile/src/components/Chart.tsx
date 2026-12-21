// Price line with the Kalshi target as a dashed line. Pure SVG, path built once per data change.
import React, { memo, useMemo, useState } from "react";
import { View, type LayoutChangeEvent } from "react-native";
import Svg, { Defs, Line, LinearGradient, Path, Stop, Text as SvgText } from "react-native-svg";
import { C } from "../lib/theme";
type P = { data: { t: number; c: number }[]; target?: number | null; height?: number; live?: number | null };
export const Chart = memo(function Chart({ data, target, height = 180, live }: P) {
  const [w, setW] = useState(0);
  const g = useMemo(() => {
    const pts = data.slice(); if (live && pts.length) pts[pts.length - 1] = { ...pts[pts.length - 1], c: live };
    if (w < 10 || pts.length < 2) return null;
    let lo = Math.min(...pts.map((p) => p.c)), hi = Math.max(...pts.map((p) => p.c));
    if (target) { lo = Math.min(lo, target); hi = Math.max(hi, target); }
    const pad = (hi - lo) * 0.12 || hi * 0.001, a = lo - pad, b = hi + pad, X = (i: number) => (i / (pts.length - 1)) * (w - 2) + 1, Y = (v: number) => height - ((v - a) / (b - a)) * height;
    const line = pts.map((p, i) => (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(p.c).toFixed(1)).join(" ");
    const last = pts[pts.length - 1].c, up = target ? last >= target : last >= pts[0].c;
    return { line, area: line + ` L ${X(pts.length - 1).toFixed(1)} ${height} L 1 ${height} Z`, ty: target ? Y(target) : null, col: up ? C.lime : C.down, lx: X(pts.length - 1), ly: Y(last) };
  }, [data, target, height, live, w]);
  return (
    <View style={{ height }} onLayout={(e: LayoutChangeEvent) => setW(Math.round(e.nativeEvent.layout.width))} accessibilityLabel="Price chart">
      {g ? (
        <Svg width={w} height={height}>
          <Defs><LinearGradient id="f" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={g.col} stopOpacity="0.22" /><Stop offset="1" stopColor={g.col} stopOpacity="0" /></LinearGradient></Defs>
          <Path d={g.area} fill="url(#f)" />
          <Path d={g.line} stroke={g.col} strokeWidth={2} fill="none" strokeLinejoin="round" />
          {g.ty != null ? <><Line x1={0} x2={w} y1={g.ty} y2={g.ty} stroke={C.text2} strokeDasharray="4 5" strokeWidth={1} /><SvgText x={4} y={g.ty - 5} fill={C.text2} fontSize={11} fontFamily="-apple-system, system-ui, sans-serif" fontWeight="600">TARGET</SvgText></> : null}
          <Line x1={g.lx} x2={g.lx} y1={g.ly} y2={g.ly} stroke={g.col} strokeWidth={8} strokeLinecap="round" />
        </Svg>
      ) : null}
    </View>
  );
});
