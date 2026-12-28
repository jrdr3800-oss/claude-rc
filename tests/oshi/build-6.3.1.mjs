// Builds Oshi 6.3.1 from Oshi 6.3: node build-6.3.1.mjs "<in>" "<out>"
// Coinbase refuses about half of 6.3's fresh candle requests when they come from Cloudflare (shared addresses), so she often couldn't read the last 8 minutes and sat Ultimate out.
// 6.3.1: 1) ask, ask again, then Coinbase's always-available list with the missing minutes from Kraken or Bitstamp (same direction as Coinbase 95-98% of the time)
// 2) the chart builds its candles on the phone from every Coinbase trade, like TradingView. Her rules, orders, limits and guards are exactly 6.3's.
import fs from "fs"; const [, , IN, OUT] = process.argv; let s = fs.readFileSync(IN, "utf8");
const rep = (a, b, n = 1) => { const k = s.split(a).length - 1; if (k !== n) throw new Error(k + "x: " + a.slice(0, 90)); s = s.split(a).join(b); };
rep('const BUILD = "6.3.0";', 'const BUILD = "6.3.1";');
rep('const TIER = { plus:', `// 6.3.1: Coinbase turns away about half of what Cloudflare asks. Newest first, same shape as Coinbase's own answer; a 7th value marks minutes filled in from another exchange
const CK = new Map(), CN = { ok: 0, again: 0, kraken: 0, bitstamp: 0, old: 0, fail: 0 };
const cJ = async (u) => { try { const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(4000) }); if (!r.ok) { try { await r.body?.cancel(); } catch (e) {} return null; } return await r.json(); } catch (e) { return null; } };
const kOhlc = async (c, g) => { const r = (await cJ(\`https://api.kraken.com/0/public/OHLC?pair=\${EX[c][0]}&interval=\${g / 60}\`)).result; return Object.entries(r).find(([n]) => n !== "last")[1].map((x) => [+x[0], +x[3], +x[2], +x[1], +x[4], +x[6]]); };
const bOhlc = async (c, g) => (await cJ(\`https://www.bitstamp.net/api/v2/ohlc/\${EX[c][1]}/?step=\${g}&limit=30\`)).data.ohlc.map((x) => [+x.timestamp, +x.low, +x.high, +x.open, +x.close, +x.volume]);
async function cbRaw(c, g = 60) {
  const key = c + g; for (let i = 0; i < 2; i++) { if (i) await new Promise((r) => setTimeout(r, 120 + Math.random() * 200)); const r = await cJ(cUrl(c, g)); if (Array.isArray(r) && r.length) { CN[i ? "again" : "ok"]++; CK.set(key, r); return r; } }
  let b = CK.get(key); if (!b || Date.now() / 1000 - b[0][0] > 6 * g) { const r = await cJ(cUrl(c, g).split("&start")[0]); if (Array.isArray(r) && r.length > 1 && (!b || r[0][0] >= b[0][0])) b = r; }
  if (!b || b.length < 2) { CN.fail++; return null; }
  const done = b.slice(1), end = done[0][0]; // the newest one wasn't finished when it was read
  for (const [n, f] of [["kraken", kOhlc], ["bitstamp", bOhlc]]) try { const k = await f(c, g), z = k.find((x) => x[0] === end); if (!z) continue; const d = done[0][4] - z[4], t = k.filter((x) => x[0] > end).sort((x, y) => y[0] - x[0]).map((x) => [x[0], x[1] + d, x[2] + d, x[3] + d, x[4] + d, x[5], 1]); if (!t.length) continue; CN[n]++; return [...t, ...done]; } catch (e) {}
  CN.old++; return b;
}
const CPG = {}, cbPage = (c, g, ms) => { const k = c + g, z = CPG[k]; if (z && Date.now() - z.t < ms) return z.p; const p = cbRaw(c, g); CPG[k] = { t: Date.now(), p }; p.then((r) => { if (!r) delete CPG[k]; }, () => delete CPG[k]); return p; }; // pages share one download
const TIER = { plus:`);
rep('    fetch(cUrl(coin), { headers: UA }),', '    cbPage(coin, 60, 2000),');
rep('const raw = candRes.ok ? await candRes.json() : [];', 'const raw = candRes || [];');
rep('const candles = raw.slice(0, 200).reverse().map(([t, l, h, o, c, v]) => ({ t, o, h, l, c, v }));', 'const candles = raw.slice(0, 200).reverse().map(([t, l, h, o, c, v]) => ({ t, o, h, l, c, v })), filled = raw.length && raw[0][6];');
rep('l: Math.min(candles.at(-1).l, price), s: 1 });', 'l: Math.min(candles.at(-1).l, price), ...(filled ? {} : { s: 1 }) });');
rep('const p = cGet(cUrl(coin)); CMIN[coin]', 'SR += 2; const p = cbRaw(coin); CMIN[coin]');
rep('const x = await fetch(cUrl(coin, tf), { headers: UA });', 'const raw = await cbPage(coin, tf, 2000);');
rep('if (!x.ok) return { err: "coinbase " + x.status }; const raw = await x.json();', 'if (!raw) return { err: "coinbase 429" };');
rep('if (!PAIR[coin] || ![300, 900, 3600].includes(g)) return json({ error: "bad request" }, 400);', 'if (!PAIR[coin] || ![60, 300, 900, 3600].includes(g)) return json({ error: "bad request" }, 400);');
rep('const r = await fetch(cUrl(coin, g), { headers: UA }); if (!r.ok) return json({ error: "coinbase " + r.status }, 502);', 'const raw = await cbPage(coin, g, 4000); if (!raw) return json({ error: "coinbase 429" }, 502);');
rep('const raw = await r.json(); return new Response(JSON.stringify(raw.slice(0, 300).reverse().map(([t, l, h, o, c, v]) => ({ t, o, h, l, c, v }))), { headers: { "content-type": "application/json", "cache-control": "public, max-age=20" } }); }', 'return new Response(JSON.stringify(raw.slice(0, 300).reverse().map(([t, l, h, o, c, v, x]) => ({ t, o, h, l, c, v, ...(x ? { x: 1 } : {}) }))), { headers: { "content-type": "application/json", "cache-control": "no-store" } }); }');
rep('      if (url.pathname === "/api/dlog") {', '      if (url.pathname === "/api/feed") return json({ build: BUILD, candles: CN });   // how the candle requests are going, for checks\n      if (url.pathname === "/api/dlog") {');
const live = fs.readFileSync(new URL("../crew/live.js.txt", import.meta.url), "utf8").trim();
rep('const PAGE = HTML.replace(', 'const LIVE_JS = ' + JSON.stringify(live + "\nliveCandles(window.fetch.bind(window));").replace(/<\//g, "<\\/") + ';   // 6.3.1: the chart\'s candles, built on the phone\nconst PAGE = HTML.replace(');
rep('+ PRO53 + "</script></body></html>");', '+ PRO53 + "</script><script>" + LIVE_JS + "</script></body></html>");');
fs.writeFileSync(OUT, s); console.log("wrote", OUT, s.length);
