import http from "http"; import { createRequire } from "module"; const { chromium } = createRequire("/opt/node22/lib/node_modules/")("playwright");
const out = {};
for (const f of process.argv.slice(2)) {
  const W = (await import(new URL(f, import.meta.url).href + "?" + Math.random())).default;
  const m = new Map(); const OSHI = { async get(k, t) { const v = m.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; }, async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); }, async list() { return { keys: [] }; } };
  m.set("db", JSON.stringify({ v: 17, rev: 1, beat: Date.now() / 1000 + 3600, runs: 5, trades: [], open: [], done: {}, cfg: { armed: true, eng: 1, v229: 1, v530: 1, feed: "book", ts: 1 } }));
  globalThis.fetch = async () => new Response("{}", { status: 503 });
  const srv = http.createServer(async (q, s) => { const r = await W.fetch(new Request("http://x" + q.url), { OSHI }, { waitUntil() {} }); s.writeHead(r.status, Object.fromEntries(r.headers)); s.end(Buffer.from(await r.arrayBuffer())); });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const br = await chromium.launch(); const res = [];
  for (let i = 0; i < 3; i++) {
    const pg = await br.newPage({ viewport: { width: 390, height: 844 } }); const errs = []; pg.on("pageerror", (e) => errs.push(String(e)));
    await pg.route(/^(?!http:\/\/127\.0\.0\.1)/, (r) => r.abort());
    const cdp = await pg.context().newCDPSession(pg); await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    const t = Date.now(); await pg.goto("http://127.0.0.1:" + srv.address().port + "/", { waitUntil: "load" }); const load = Date.now() - t;
    await pg.waitForTimeout(2500);
    const fps = await pg.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 4000) requestAnimationFrame(f); else r(n / 4); }; requestAnimationFrame(f); }));
    const sfps = await pg.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; window.scrollBy(0, 40); if (performance.now() - t0 < 4000) requestAnimationFrame(f); else r(n / 4); }; requestAnimationFrame(f); }));
    res.push({ load, idle: +fps.toFixed(1), scroll: +sfps.toFixed(1), errs: errs.length }); await pg.close();
  }
  out[f] = res; await br.close(); srv.close();
}
console.log(JSON.stringify(out, null, 1));
