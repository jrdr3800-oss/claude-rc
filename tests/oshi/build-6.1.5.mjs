// Builds Oshi 6.1.5 from Oshi 6.1.4: node build-6.1.5.mjs "<in>" "<out>"
// 6.1.5 = arena copies follow more of the arena's winners. The two versions copied before always go first; the others only step in on a coin and round those two sat out.
// Prices, bet size, wallet, daily trade cap, SOL and "one real bet per coin per round" are unchanged.
import fs from "fs";
const [, , IN, OUT] = process.argv; let s = fs.readFileSync(IN, "utf8");
const rep = (a, b) => { if (s.split(a).length !== 2) throw new Error("found " + (s.split(a).length - 1) + "x: " + a.slice(0, 80)); s = s.replace(a, () => b); };
rep('const BUILD = "6.1.4";', 'const BUILD = "6.1.5";');
rep('const FOL_ONLY = ["bestCv", "g3"];', `// 6.1.5: more winners. Besides FOL_ONLY (always first), copy any version the arena calls proven or strong on THIS coin with 200+ bets there and 50¢+ made per $5 bet.
// Left out: versions that sell at +9¢ or less (one contract pays about 4¢ in fees to get in and out, so a +4¢ or +6¢ sale makes nothing).
const FOL_MORE = { n: 200, per: 0.5 };
const folCore = (V) => FOL_ONLY.includes(V.id), folExtra = (V) => !folCore(V) && +V.n >= FOL_MORE.n && +V.tot / +V.n >= FOL_MORE.per && !/sells? (at )?\\+[1-9](?!\\d)/i.test(String(V.name || ""));
const folUse = (c) => ((FOL && FOL.vs[c]) || []).filter((V) => folCore(V) || folExtra(V));
function folPick(c, tk, nowF, okOf) {
  const get = (f) => { const a = []; for (const V of folUse(c)) if (f(V)) for (const x of FOL.open) if (x && x.coin === c && x.id === V.id && x.tk === tk && (x.side === "UP" || x.side === "DOWN")) a.push({ V, x }); return a; };
  const fresh = (q) => nowF - (+q.x.t || 0) <= 90, sides = (a) => new Set(a.map((q) => q.x.side)).size, first = (a) => a.find((q) => okOf(q.V, q.x)) || a[0] || null;
  const coreAll = get(folCore), core = coreAll.filter(fresh);
  if (sides(core) > 1) return { split: true, pick: null };
  const c1 = first(core); if (c1 && okOf(c1.V, c1.x)) return { split: false, pick: c1 };
  const ex = get(folExtra).filter(fresh); if (!ex.length) return { split: false, pick: c1 };
  if (sides(ex.concat(coreAll)) > 1) return { split: !c1, pick: c1 };   // the winners disagree, so no extra bet
  const e1 = first(ex); return { split: false, pick: okOf(e1.V, e1.x) || !c1 ? e1 : c1 };
}
const FOL_ONLY = ["bestCv", "g3"];`);
rep(`      const cands = []; for (const V of VS) for (const x of FOL.open) if (x && x.coin === c && x.id === V.id && (!FOL_ONLY || FOL_ONLY.includes(V.id)) && x.tk === tk && (x.side === "UP" || x.side === "DOWN") && nowF - (+x.t || 0) <= 90) cands.push({ V, x });
      const split = new Set(cands.map((q) => q.x.side)).size > 1, pickF = split ? null : (cands.find((q) => bOf(q.V, q.x).ok) || cands[0] || null);`,
`      const { split, pick: pickF } = folPick(c, tk, nowF, (V, x) => bOf(V, x).ok);   // 6.1.5`);
rep(`const k = (FOL.vs[p.coin] || [p]).length; return p.coin + " (" + k + " 🔥 version"`, `const k = folUse(p.coin).length; return p.coin + " (copying " + k + " 🔥 version"`);
// copies sell when the version they copy sells, not earlier: the profit lock and Oshi's own cash-out now leave them alone (her own real bets keep both)
rep("for (const pl of RCUR.pos.filter((p) => p.tk === tk && p.coin === c && !(MIRROR(RCUR) && !p.fol)))", "for (const pl of RCUR.pos.filter((p) => p.tk === tk && p.coin === c && !(FOL_EXACT && p.fol) && !(MIRROR(RCUR) && !p.fol)))");
rep("|| R.pos.find((p) => p.tk === tk && p.coin === c && p.fol && oo", "|| R.pos.find((p) => !FOL_EXACT && p.tk === tk && p.coin === c && p.fol && oo");
rep("const FOL_MORE = {", "const FOL_EXACT = true;   // sell exactly when the copied version sells; if it holds to the end, so does the copy\nconst FOL_MORE = {");
fs.writeFileSync(OUT, s); console.log("wrote", OUT, s.length);
