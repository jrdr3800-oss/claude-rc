// Runs an Oshi worker file here for real: storage in memory (seeded from /api/db and /api/hist snapshots) AND its every-minute job on live public prices.
// No Kalshi keys, no Discord link and no phone alerts are set, so it can't order or message anyone.
// NODE_USE_ENV_PROXY=1 node serve7.mjs <worker.js> <db.json> <hist.json|-> <port> [pin] [nocron]
import fs from "fs"; import http from "http";
const [, , FILE, DB, HI, PORT = "8787", PIN = "482913", NC] = process.argv;
const TMP = new URL("./_serve7_" + PORT + ".mjs", import.meta.url); fs.writeFileSync(TMP, fs.readFileSync(FILE, "utf8")); const W = (await import(TMP.href)).default; fs.unlinkSync(TMP);
const seed = JSON.parse(fs.readFileSync(DB, "utf8")), m = new Map([["db", JSON.stringify({ v: 17, rev: 1, trades: seed.trades || [], open: seed.open || [], done: seed.done || {}, cfg: seed.cfg || null, kb: seed.kb || {}, beat: 0, wrote: 0, runs: seed.runs || 1, voided: 0, sent: 0, last: seed.last || {} })]]);
if (HI && HI !== "-") m.set("hist", JSON.stringify(JSON.parse(fs.readFileSync(HI, "utf8")).trades || []));
const st = { runs: 0, ms: [], err: [], gets: 0, puts: 0 }; const env = { PIN, OSHI: { async get(k, t) { st.gets++; const v = m.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; }, async put(k, v) { st.puts++; m.set(k, String(v)); }, async delete(k) { m.delete(k); }, async list({ prefix = "" } = {}) { return { keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; } } };
const run = async () => { const t = Date.now(), w = []; try { await W.scheduled({ cron: "* * * * *", scheduledTime: t }, env, { waitUntil: (p) => w.push(p) }); await Promise.all(w); } catch (e) { st.err.push(String(e.stack || e)); } st.runs++; st.ms.push(Date.now() - t); };
if (!NC) { run(); setTimeout(() => { run(); setInterval(run, 60000); }, 60000 - Date.now() % 60000); }
http.createServer(async (q, s) => { if (q.url === "/__st") { s.writeHead(200); return s.end(JSON.stringify({ ...st, keys: [...m].map(([k, v]) => [k, v.length]) })); } if (q.url.startsWith("/__kv/")) { s.writeHead(200); return s.end(m.get(decodeURIComponent(q.url.slice(6))) || "null"); }
  const body = await new Promise((r) => { const b = []; q.on("data", (c) => b.push(c)); q.on("end", () => r(Buffer.concat(b))); });
  try { const r = await W.fetch(new Request("http://localhost:" + PORT + q.url, { method: q.method, headers: q.headers, body: ["GET", "HEAD", "OPTIONS"].includes(q.method) ? undefined : body }), env, { waitUntil() {} }); s.writeHead(r.status, Object.fromEntries(r.headers)); s.end(Buffer.from(await r.arrayBuffer())); } catch (e) { s.writeHead(500); s.end(String(e.stack || e)); }
}).listen(+PORT, () => console.log("serving", FILE, "on", PORT));
