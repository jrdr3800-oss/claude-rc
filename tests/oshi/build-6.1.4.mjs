// Builds Oshi 6.1.4 from Oshi 6.1.3: node build-6.1.4.mjs "<in>" "<out>"
// 6.1.4 = tells the Crew app the second she calls or cashes out (service binding CREW), instead of when the minute's run is saved.
// Never waited for before a trade. No trading rule, order or saved data changes.
import fs from "fs";
const [, , IN, OUT] = process.argv; let s = fs.readFileSync(IN, "utf8");
const rep = (a, b) => { if (s.split(a).length !== 2) throw new Error("found " + (s.split(a).length - 1) + "x: " + a.slice(0, 80)); s = s.replace(a, () => b); };
rep('const BUILD = "6.1.3";', 'const BUILD = "6.1.4";');
rep("async function cronRun0(env) {\n  SR = 0;", `// 6.1.4: a one-way note to the Crew app. The trading code never waits for it, and any problem with it is ignored.
let CREWP = [];
const crewBind = (env) => { const k = Object.keys(env || {}).filter((x) => x !== "ARENA" && env[x] && typeof env[x] === "object" && typeof env[x].fetch === "function"), n = k.find((x) => /crew|money/i.test(x)) || (k.length === 1 ? k[0] : null); return n ? env[n] : null; };
function crewTell(env, kind, o) {
  try { const b = crewBind(env); if (!b || (o && o.test)) return; const x = o ? { coin: o.coin, side: o.side, ask: o.ask, p: o.p, tier: o.tier, ticker: o.ticker, closeAt: o.closeAt, ts: o.ts, cashed: kind === "cash" && o.sell ? o.sell.bid : null } : null;
    CREWP.push(Promise.resolve(b.fetch("https://crew.internal/hook", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind, o: x }), signal: AbortSignal.timeout(15000) })).then((r) => r.body && r.body.cancel()).catch(() => {})); } catch (e) {}
}
const crewDone = async () => { const p = CREWP; CREWP = []; if (p.length) await Promise.race([Promise.allSettled(p), sleep(3000)]); };   // only after everything is saved
async function cronRun0(env) {
  SR = 0; crewTell(env, "hello");`);
rep("d.open.push(o); d.done[c] = tk; changed = true;", 'd.open.push(o); d.done[c] = tk; changed = true; crewTell(env, "call", o);');
rep("oo.sold = 1; changed = true; // she takes the profit", 'oo.sold = 1; changed = true; crewTell(env, "cash", oo); // she takes the profit');
rep("else { CMEM = JSON.parse(JSON.stringify(d)); CMEMKV = env.OSHI; }\n  return { ok: true, changed,", "else { CMEM = JSON.parse(JSON.stringify(d)); CMEMKV = env.OSHI; }\n  await crewDone();\n  return { ok: true, changed,");
fs.writeFileSync(OUT, s); console.log("wrote", OUT, s.length);
