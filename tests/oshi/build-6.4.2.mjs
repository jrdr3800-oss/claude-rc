// 6.4.0 -> 6.4.2, two steps: node build-tap.mjs "<6.4.0.js>" "<step.js>" 6.4.1, then node build-6.4.2.mjs "<step.js>" "<6.4.2.js>". The first step brings the one-tap alert fix that is live in 6.7.2
// One new rule for her own real buys: after 2 real wins (or 3, or never: Settings) she stops buying until 9:00 AM ET.
// Her calls, prices, sizes, paper record, loss limits, cash-outs and your own Tail taps are not touched.
import fs from "fs"; import { execFileSync } from "child_process"; const [, , IN, OUT] = process.argv, V = "6.4.2"; let s = fs.readFileSync(IN, "utf8");
const rep = (a, b, n = 1) => { const k = s.split(a).length - 1; if (k !== n) throw new Error(k + "x: " + a.slice(0, 100)); s = s.split(a).join(b); };
const repH = (a, b) => rep(JSON.stringify(a).slice(1, -1), JSON.stringify(b).slice(1, -1));   // inside the page's text
rep('const BUILD = "6.4.1";', 'const BUILD = "' + V + '";');
rep('skimAt: 0, skimTold: 0 };', 'skimAt: 0, skimTold: 0, wins: 2 };');
rep('function rHourSkip(R, now) {', `// ${V}: stop while ahead. Counts only HER real trades that closed green since the last 9:00 AM ET, so a night never starts over at midnight. Open trades still sell and settle as always
function rNine(now) { let t = Math.floor(now / 3600000) * 3600000 - ((etHour(now) + 15) % 24) * 3600000; const h = etHour(t); return h === 8 ? t + 3600000 : h === 10 ? t - 3600000 : t; }
function rWinRest(R, now) {
  const k = +R.wins; if (!(k > 0)) return null; const from = rNine(now);
  const n = (R.L || []).filter((x) => x && x.t >= from && x.pnl > 0 && x.tier !== "manual" && x.tier !== "follow").length;
  return n >= k ? { n, from } : null;
}
function rHourSkip(R, now) {`);
rep('  if (o.tier !== "follow" && o.tier !== "manual") { const pf = rProof(R);', '  if (o.tier !== "follow" && o.tier !== "manual") { const wr = rWinRest(R, now); if (wr) return { skipped: "done for now: she won " + wr.n + " real trades, back at 9 AM ET", final: 1 }; }   // ' + V + '\n  if (o.tier !== "follow" && o.tier !== "manual") { const pf = rProof(R);');
// one alert when she stops
rep('    if (rs.ch || rc) {\n      await rSave(env, RCUR);\n', `    { const wr = RCUR.armed && RCUR.tiers !== "manual" ? rWinRest(RCUR, Date.now()) : null, key = wr ? wr.from + "|" + RCUR.wins : ""; if (wr && RCUR.winTold !== key) { RCUR.winTold = key; rNote(RCUR, Date.now(), "She won " + wr.n + " real trades. No more real buys until 9 AM ET"); await rSave(env, RCUR); try { await pushAll(env, { title: "🏁 " + wr.n + " wins · she's done for now", body: "No more real buys until 9 AM ET. Her paper calls keep going, and your own Tail taps still work.", tag: "oshi-wins", url: "/" }); } catch (e) {} } }   // ${V}
    if (rs.ch || rc) {
      await rSave(env, RCUR);
`);
// settings
rep('  if (b.stop === true || b.stop === false) R.stop = b.stop;', `  if (b.stop === true || b.stop === false) R.stop = b.stop;
  if (b.wins !== undefined && b.wins !== "") { const x = Number(b.wins); if (!Number.isInteger(x) || x < 0 || x > 20) return json({ error: "Wins must be 0 to 20." }); R.wins = x; }   // ${V}`);
rep('demo: liveBase(env).indexOf("demo") >= 0, armed: !!R.armed,', 'demo: liveBase(env).indexOf("demo") >= 0, wins: +R.wins || 0, winRest: rWinRest(R, now), armed: !!R.armed,');
rep('return Object.assign(v, { pos: [], L: [],', 'return Object.assign(v, { winRest: null, pos: [], L: [],');
repH('<div class="row"><span>Auto-sell calls under (% sure)</span><input id="rbelow" class="rin" inputmode="numeric"></div>\n',
  '<div class="row"><span>Auto-sell calls under (% sure)</span><input id="rbelow" class="rin" inputmode="numeric"></div>\n' +
  '<div class="row"><span>🏁 Stop buying after</span><select id="rwins" class="rin"><option value="">…</option><option value="1">1 win</option><option value="2">2 wins</option><option value="3">3 wins</option><option value="0">Never stop</option></select></div>\n' +
  '<p class="mute" id="rwinst" style="font-size:12.5px;line-height:1.45;margin:2px 0 6px">Counts her own real wins only. She starts again at 9 AM ET.</p>\n');
repH('$("#rtiers").value=v.tiers}\n', '$("#rtiers").value=v.tiers;if(v.wins!=null){const g=$("#rwins"),q=String(v.wins);if(![...g.options].some(o=>o.value===q))g.add(new Option(q+" wins",q));g.value=q}}\n {const z=$("#rwinst");if(z)z.textContent=v.winRest?"🏁 She won "+v.winRest.n+". No more real buys until 9 AM ET.":"Counts her own real wins only. She starts again at 9 AM ET."}\n');
repH('skimAt:($("#skimAt")?$("#skimAt").value:"")};', 'skimAt:($("#skimAt")?$("#skimAt").value:""),wins:$("#rwins").value};');
repH('"#rtiers","#skimAt"].forEach(', '"#rtiers","#skimAt","#rwins"].forEach(');
// a real module check: plain "node --check x.js" lets broken module code through
{ const t = new URL("./_chk" + process.pid + ".mjs", import.meta.url); fs.writeFileSync(t, s); try { execFileSync(process.execPath, ["--check", t.pathname], { stdio: "pipe" }); } catch (e) { fs.unlinkSync(t); throw new Error("syntax: " + String(e.stderr).slice(0, 400)); } fs.unlinkSync(t); }
fs.writeFileSync(OUT, s); console.log("wrote", OUT, s.length);
