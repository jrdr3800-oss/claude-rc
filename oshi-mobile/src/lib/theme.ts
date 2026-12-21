// Oshi Mobile design tokens: matte black, lime + emerald. One place for every colour and size.
export const C = {
  bg: "#0A0C0B", s1: "#121614", s2: "#1A1F1C", line: "#262C28",
  text: "#F2F5F3", text2: "#A7B0AA", text3: "#6B746E",
  lime: "#B8F24A", emerald: "#22C58B", down: "#FF5C6C", amber: "#F5B84A", demo: "#9B8CFF",
} as const;
export const R = { card: 20, inner: 14, pill: 999 } as const;
export const S = { m: 16, gap: 12, touch: 44 } as const;
export const T = {
  big: { fontSize: 34, fontWeight: "700" as const, letterSpacing: -0.5, color: C.text },
  h: { fontSize: 22, fontWeight: "700" as const, color: C.text },
  body: { fontSize: 17, color: C.text },
  sub: { fontSize: 13, color: C.text2 },
  tiny: { fontSize: 11, color: C.text3, letterSpacing: 0.4 },
  num: { fontVariant: ["tabular-nums" as const] },
};
