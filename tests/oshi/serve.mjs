// Runs an Oshi worker file locally (KV in memory, seeded from a /api/db snapshot) for app testing:
// node serve.mjs <worker.js> <db.json> [port] [pin]
import fs from "fs"; import http from "http";
const [, , FILE, DB, PORT = "8787", PIN = "482913"] = process.argv;
const TMP = new URL("./_serve_mod.mjs", import.meta.url); fs.writeFileSync(TMP, fs.readFileSync(FILE, "utf8"));
const W = (await import(TMP.href)).default; fs.unlinkSync(TMP);
const seed = JSON.parse(fs.readFileSync(DB, "utf8"));
const m = new Map([["db", JSON.stringify({ v: 17, rev: 1, trades: seed.trades || [], open: seed.open || [], done: seed.done || {}, cfg: seed.cfg || null, beat: Date.now() / 1000 - 20, wrote: Date.now() / 1000, runs: seed.runs || 1, voided: 0, sent: 0, last: seed.last || {} })]]);
const env = { PIN, OSHI: { async get(k, t) { const v = m.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; }, async put(k, v) { m.set(k, v); }, async delete(k) { m.delete(k); }, async list({ prefix }) { return { keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }; } } };
setInterval(() => { const d = JSON.parse(m.get("db")); d.beat = Date.now() / 1000 - 15; m.set("db", JSON.stringify(d)); }, 10000);   // pretend the cron is alive
http.createServer(async (q, s) => {
  const body = await new Promise((r) => { const b = []; q.on("data", (c) => b.push(c)); q.on("end", () => r(Buffer.concat(b))); });
  const req = new Request("http://localhost:" + PORT + q.url, { method: q.method, headers: q.headers, body: ["GET", "HEAD", "OPTIONS"].includes(q.method) ? undefined : body });
  const r = await W.fetch(req, env, { waitUntil() {} }); s.writeHead(r.status, Object.fromEntries(r.headers)); s.end(Buffer.from(await r.arrayBuffer()));
}).listen(+PORT, () => console.log("serving", FILE, "on", PORT));
