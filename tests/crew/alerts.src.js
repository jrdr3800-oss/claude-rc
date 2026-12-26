// ---- phone notifications. Standard Web Push (RFC 8291 + 8292): the same encryption code Oshi already uses. Nothing to set up:
// the app makes its own sending key and keeps it in the LAB storage, next to each phone that turned alerts on.
const _te = (x) => new TextEncoder().encode(x), _b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const _un = (x) => { const y = String(x).replace(/-/g, "+").replace(/_/g, "/"); return Uint8Array.from(atob(y + "===".slice((y.length + 3) % 4)), (c) => c.charCodeAt(0)); };
const _cat = (...a) => { const t = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let o = 0; for (const x of a) { t.set(x, o); o += x.length; } return t; };
const _hk = async (salt, ikm, info, len) => new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]), len * 8));
async function pSeal(ua, auth, text) {
  const E = { name: "ECDH", namedCurve: "P-256" }, kp = await crypto.subtle.generateKey(E, true, ["deriveBits"]), as = new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey));
  const dh = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: await crypto.subtle.importKey("raw", ua, E, false, []) }, kp.privateKey, 256)), z = new Uint8Array([0]);
  const ikm = await _hk(auth, dh, _cat(_te("WebPush: info"), z, ua, as), 32), salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await _hk(salt, ikm, _cat(_te("Content-Encoding: aes128gcm"), z), 16), iv = await _hk(salt, ikm, _cat(_te("Content-Encoding: nonce"), z), 12);
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]), _cat(_te(text), new Uint8Array([2])));
  return _cat(salt, new Uint8Array([0, 0, 16, 0, as.length]), as, new Uint8Array(ct));
}
// every phone remembers which key it signed up with, so two phones signing up at the very same moment can never break each other
async function pKey(kv) {
  const have = await kv.get("push:key"); if (have) return have;
  const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]), pub = _b64(await crypto.subtle.exportKey("raw", kp.publicKey));
  await kv.put("push:priv:" + pub, _b64(await crypto.subtle.exportKey("pkcs8", kp.privateKey))); await kv.put("push:key", pub); return pub;
}
const JW = new Map();
async function pAuth(kv, pub, aud, site) {
  const k = pub + aud, c = JW.get(k), t = Math.floor(Date.now() / 1000); if (c && c.exp - t > 3600) return c.v;
  const raw = await kv.get("push:priv:" + pub); if (!raw) throw new Error("no key");
  const b = _b64(_te('{"typ":"JWT","alg":"ES256"}')) + "." + _b64(_te(JSON.stringify({ aud, exp: t + 43200, sub: site })));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, await crypto.subtle.importKey("pkcs8", _un(raw), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]), _te(b));
  const v = "vapid t=" + b + "." + _b64(sig) + ", k=" + pub; if (JW.size > 60) JW.clear(); JW.set(k, { v, exp: t + 43200 }); return v;
}
// only the real phone companies' push servers, so nobody can point this at another address
const pHost = (e) => { try { const u = new URL(e); return u.protocol === "https:" && !u.port && /^(web\.push\.apple\.com|[\w-]+\.push\.apple\.com|fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[\w-]+\.notify\.windows\.com)$/.test(u.hostname) ? u : null; } catch (e2) { return null; } };
async function pSend(kv, r, msg, ttl) {   // one retry if the phone company's server hiccups
  const u = pHost(r.sub.endpoint); if (!u) return 410;
  for (let i = 0; ; i++) { let st = 0; try { const x = await fetch(u.href, { method: "POST", headers: { authorization: await pAuth(kv, r.k, u.origin, r.site), "content-encoding": "aes128gcm", "content-type": "application/octet-stream", ttl: String(Math.max(0, Math.round(ttl))), urgency: "high" }, body: await pSeal(_un(r.sub.keys.p256dh), _un(r.sub.keys.auth), JSON.stringify(msg)), ...lim(7000) }); st = x.status; } catch (e) { console.log("push error", String(e).slice(0, 90)); }
    if ((st && st !== 429 && st < 500) || i) return st; await new Promise((z) => setTimeout(z, 700)); }
}
const KINDS = ["ult", "cls", "arena", "arena2", "whale", "res", "lab", "live"]; // "live" is a filter, not a kind of alert: no alert when the price is already gone
async function pList(kv, env) {   // taking someone's code out of CREW also stops their notifications
  const ok = new Set(await Promise.all(members(env).map((x) => sha(x[1])))), L = (await kv.list({ prefix: "push:sub:" })).keys, out = [];
  await Promise.all(L.map(async ({ name }) => { let r = null; try { r = JSON.parse(await kv.get(name)); } catch (e) {} if (!r) return; if (!ok.has(r.who)) return kv.delete(name); out.push({ ...r, id: name }); })); return out;
}
let pTest = new Map();
async function pushApi(req, env, code) {
  const kv = labKV(env), u = new URL(req.url); if (!kv) return json({ setup: "kv" });
  if (req.method === "GET") { const b = +(await kv.get("push:beat")) || 0; return json({ instant: Date.now() / 1000 - (+(await kv.get("push:link")) || 0) < 900, key: await pKey(kv), cron: Date.now() / 1000 - b < 900 }); }
  const t = await req.text(); if (t.length > 3000) return json({ error: "too big" }, 413); let b; try { b = JSON.parse(t); } catch (e) { return json({ error: "bad request" }, 400); }
  const s = b && b.sub; if (!s || typeof s.endpoint !== "string" || s.endpoint.length > 1000 || !pHost(s.endpoint)) return json({ error: "This phone's notification address isn't one I know." }, 400);
  const id = "push:sub:" + (await sha(s.endpoint)).slice(0, 40), who = await sha(code);
  if (b.off) { let r = null; try { r = JSON.parse(await kv.get(id)); } catch (e) {} if (r && r.who === who) await kv.delete(id); return json({ ok: 1 }); }
  let a, p; try { p = _un(s.keys.p256dh); a = _un(s.keys.auth); await crypto.subtle.importKey("raw", p, { name: "ECDH", namedCurve: "P-256" }, false, []); } catch (e) { p = null; } if (!p || p.length !== 65 || a.length !== 16) return json({ error: "bad keys" }, 400);
  if (typeof b.k !== "string" || b.k.length > 100 || !(await kv.get("push:priv:" + b.k))) return json({ error: "old key", rekey: 1 }, 409);
  const r = { who, k: b.k, site: u.origin, kinds: KINDS.filter((k) => (b.kinds || []).includes(k)), sub: { endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } }, t: Math.round(Date.now() / 1000) };
  if (b.test) { const l = pTest.get(id) || 0; if (Date.now() - l < 5000) return json({ error: "Wait a few seconds, then try again." }, 429); if (pTest.size > 200) pTest = new Map(); pTest.set(id, Date.now()); const st = await pSend(kv, r, { title: "Alerts are on ✅", body: "Oshi's calls will show up here.", tag: "test", go: "live" }, 120); return json({ ok: st >= 200 && st < 300 ? 1 : 0, st }); }
  const mine = (await pList(kv, env)).filter((x) => x.who === who && x.id !== id).sort((x, y) => y.t - x.t); for (const x of mine.slice(4)) await kv.delete(x.id); // up to 5 phones a person
  await kv.put(id, JSON.stringify(r)); return json({ ok: 1 });
}
// each alert goes out once: it is claimed in storage before it is sent, and the phone also swaps a repeat for the first one
const SENT = new Map();
async function pushOut(kv, subs, ev) {
  const to = subs.filter((s) => s.kinds.includes(ev.kind) && !(ev.bad && s.kinds.includes("live"))); if (!to.length || SENT.has(ev.tag)) return 0; SENT.set(ev.tag, 1); if (SENT.size > 500) SENT.delete(SENT.keys().next().value);
  try { if (await kv.get("push:did:" + ev.tag)) return 0; await kv.put("push:did:" + ev.tag, "1", ev.kind === "lab" ? {} : { expirationTtl: 86400 }); } catch (e) { SENT.delete(ev.tag); throw e; } // storage hiccup: try again on the next check
  const st = await Promise.all(to.map(async (s) => { const c = await pSend(kv, s, ev.msg, ev.ttl).catch(() => 0); if (c === 404 || c === 410) await kv.delete(s.id).catch(() => {}); return c; })); return st.filter((x) => x >= 200 && x < 300).length;
}
const usd2 = (v) => (v < 0 ? "-" : "+") + "$" + Math.abs(v).toFixed(2), tierOf = (o) => o.tier === "plus" ? "ult" : "cls", tName = (o) => o.tier === "plus" ? "💙 Ultimate" : "⚪ Classic";
function pEvents(d, asks, now) {   // same rule as the Live tab: skip it if the price ran more than 2¢, or fell 8¢
  const E = [], id = (o) => [o.ticker || o.coin + Math.round(o.closeAt), o.side].join("_");
  for (const o of d.open) { const left = o.closeAt - now, q = asks[o.coin], a = q && q.ticker === o.ticker ? (o.side === "UP" ? q.yes : q.no) : null;
    if (left > 45 && now - o.ts < 200 && o.cashed == null) { const bad = a != null && (a > o.ask + 2 || a <= o.ask - 8), tag = "call_" + id(o);
      E.push({ kind: tierOf(o), by: o, bad, tag, ttl: left, msg: { title: `${bad ? "SKIP · " : ""}${o.coin} ${o.side} · ${tName(o)}`, body: a == null ? `Called at ${o.ask}¢. Skip it above ${o.ask + 2}¢.` : a > o.ask + 2 ? `Called at ${o.ask}¢, already ${a}¢. Too late, skip it.` : a <= o.ask - 8 ? `Called at ${o.ask}¢, now ${a}¢. It's moving against this call.` : `Called at ${o.ask}¢, now ${a}¢. Skip it above ${o.ask + 2}¢.`, tag, cl: o.closeAt, coin: o.coin, go: "chart", o } }); }
    if (o.cashed != null && left > 0) { const tag = "cash_" + id(o); E.push({ kind: "res", by: o, tag, ttl: left, msg: { title: `💰 ${o.coin} ${o.side} cashed out`, body: `Oshi sold at ${o.cashed}¢. She called it at ${o.ask}¢.`, tag, cl: o.closeAt, coin: o.coin, go: "chart" } }); } }
  for (const t of d.trades) if (!t.sold && t.closeAt <= now && now - t.closeAt < 600) { const tag = "done_" + [t.ticker || t.coin + Math.round(t.closeAt), t.side].join("_"); E.push({ kind: "res", by: t, tag, ttl: 1800, msg: { title: `${t.won ? "✅" : "❌"} ${t.coin} ${t.side} ${t.won ? "won" : "lost"}`, body: `${usd2(t.pnl)} on paper. Called at ${t.ask}¢.`, tag, coin: t.coin, go: "record" } }); }
  return E;
}
async function alertRun(env, T = { now: () => Date.now() / 1000, sleep: (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const kv = labKV(env); if (!kv) return null; const t0 = T.now(); if (t0 - (+(await kv.get("push:beat")) || 0) > 200) await kv.put("push:beat", String(Math.round(t0)));
  if (!botOf(env) || !members(env).length) return null; let subs = await pList(kv, env), n = 0, k = 0; if (!subs.length) return 0;
  // Cloudflare allows 32 bot-to-bot calls per run. When Oshi tells us about calls herself, her full list is only a backup, so ask for it less often.
  const inst = t0 - (+(await kv.get("push:link")) || 0) < 240;
  for (;; k++) {
    const a = T.now(); if (!inst || k % 4 === 0) try { const d = await cached("db", 4000, 15000, async () => shape(await bot(env, "/api/db"))), asks = {};
      const fresh = pEvents(d, asks, a).filter((e) => !SENT.has(e.tag)); if (fresh.length) {
        await Promise.all([...new Set(d.open.map((o) => o.coin))].map(async (c) => { asks[c] = await cached("q" + c, 900, 3000, () => bot(env, "/api/q?coin=" + c)).catch(() => null); }));
        // results only go to phones that also get that kind of call
        await Promise.all(pEvents(d, asks, T.now()).filter((e) => !SENT.has(e.tag)).map(async (e) => { n += await pushOut(kv, e.kind === "res" ? subs.filter((s) => s.kinds.includes(tierOf(e.by))) : subs, e); })); } } catch (e) { console.log("alert error", String(e).slice(0, 120)); }
    // both arenas picked: take turns, so the number of bot-to-bot calls per run stays the same
    try { const two = arOn(env, subs, AR2), A = two && (k % 2 || !arOn(env, subs, AR1)) ? AR2 : AR1; n += await arAlerts(env, kv, subs, T.now(), A); } catch (e) { console.log("arena alert error", String(e).slice(0, 120)); }
    try { n += await whCash(env, kv, subs, hotCalls((C.get("db")?.v?.open || []).filter((o) => o.closeAt > T.now()), T.now()), T.now()); } catch (e) { console.log("whale cash-out error", String(e).slice(0, 120)); }
    try { n += await whAlerts(env, kv, subs, T.now()); } catch (e) { console.log("whale alert error", String(e).slice(0, 120)); }
    const left = 900 - (T.now() % 900), gap = (left > 140 && left < 460) || arenaOf(env) || bindOf(env, "ARENA2") ? 5 : 10; if (T.now() - t0 + gap > 54) return n; await T.sleep(gap * 1000); // checks every 5 seconds while Oshi can call
  }
}
// ---- the second she calls: Oshi 6.1.4 tells this Worker directly, before her minute is even saved
const HOT = new Map();
const hotCalls = (open, now) => { for (const [k, o] of HOT) if (o.closeAt < now) HOT.delete(k); const have = new Map(open.map((o) => [o.ticker + o.side, o])); return [...HOT.values()].filter((o) => { const h = have.get(o.ticker + o.side); return !h || (o.cashed != null && h.cashed == null); }); };
async function hook(req, env, ctx) {
  if (req.method !== "POST") return json({ error: "no" }, 405); const t = await req.text(); let b = null; try { b = t.length < 2000 ? JSON.parse(t) : null; } catch (e) {} if (!b) return json({ error: "bad" }, 400);
  const kv = labKV(env), now = Date.now() / 1000;
  if (b.kind === "hello") { if (kv && now - (+(await kv.get("push:link")) || 0) > 50) await kv.put("push:link", String(Math.round(now))); return json({ ok: 1 }); }
  const x = b.o || {}, o = { coin: x.coin, side: x.side, ask: +x.ask, p: +x.p, tier: x.tier === "plus" ? "plus" : "classic", ticker: String(x.ticker || ""), closeAt: +x.closeAt, ts: +x.ts, cashed: b.kind === "cash" && +x.cashed > 0 ? +x.cashed : null };
  if (!["call", "cash"].includes(b.kind) || !COINS.includes(o.coin) || !["UP", "DOWN"].includes(o.side) || !(o.ask > 0 && o.ask < 100) || !(o.closeAt > now && o.closeAt < now + 1000) || !/^KX[A-Z0-9-]{5,40}$/.test(o.ticker) || (b.kind === "cash" && o.cashed == null)) return json({ error: "bad call" }, 400);
  if (HOT.size > 40) HOT.clear(); HOT.set(o.ticker + o.side, o); if (!kv) return json({ ok: 1 });
  const go = (async () => { const subs = await pList(kv, env), asks = {};
    if (b.kind === "call" && subs.some((s) => s.kinds.includes("live") && s.kinds.includes(tierOf(o)))) { const k = await Promise.race([book(o.ticker), new Promise((r) => setTimeout(r, 900, null))]).catch(() => null); if (k) asks[o.coin] = { ticker: o.ticker, yes: k.ya == null ? null : Math.ceil(k.ya), no: k.na == null ? null : Math.ceil(k.na) }; } // is her price still there? Kalshi is asked for at most 0.9 s, then the alert goes out either way
    for (const e of pEvents({ open: [o], trades: [] }, asks, now)) await pushOut(kv, e.kind === "res" ? subs.filter((s) => s.kinds.includes(tierOf(o))) : subs, e); })().catch((e) => console.log("hook error", String(e).slice(0, 120)));
  if (ctx && ctx.waitUntil) ctx.waitUntil(go); else await go; return json({ ok: 1 });
}
async function labAlerts(env, s) {
  const kv = labKV(env); if (!kv || !s) return; const w = board(s).filter((r) => r.st === "pass" && !SENT.has("lab_" + r.id + r.c)); if (!w.length) return; const subs = await pList(kv, env);
  for (const r of w) await pushOut(kv, subs, { kind: "lab", tag: "lab_" + r.id + r.c, ttl: 86400, msg: { title: `🧪 ${r.c} strategy passed the Lab`, body: `${say(STR[r.c][r.id])}: ${r.chk} paper trades, ahead in both halves. Still on paper.`, tag: "lab_" + r.id + r.c, go: "lab" } });
}
const SW = `self.addEventListener("install",()=>self.skipWaiting());self.addEventListener("activate",e=>e.waitUntil(self.clients.claim()));
self.addEventListener("push",e=>{let d={};try{d=e.data.json()}catch(x){}let t=d.title||"Oshi Crew",b=d.body||"Open the app to see it.";
if(d.cl){const s=Math.floor(d.cl-Date.now()/1000);if(s>0)b+=" "+Math.floor(s/60)+":"+String(s%60).padStart(2,"0")+" left.";else{t="Too late · "+t;b="This one already closed."}}
const keep=d.o?caches.open("crew").then(c=>c.put("/_call_"+d.tag,new Response(JSON.stringify(d.o)))).then(()=>self.clients.matchAll({type:"window",includeUncontrolled:true})).then(w=>w.forEach(x=>x.postMessage({hot:1}))).catch(()=>{}):0;
e.waitUntil(Promise.all([keep,self.registration.showNotification(t,{body:b,icon:"/icon.png",tag:d.tag||"crew",data:{go:d.go||"live",coin:d.coin||""}})]))});
self.addEventListener("notificationclick",e=>{e.notification.close();const d=e.notification.data||{},m={go:d.go,coin:d.coin};e.waitUntil(self.clients.matchAll({type:"window",includeUncontrolled:true}).then(async w=>{const c=w.find(x=>{const p=new URL(x.url).pathname;return p==="/"});if(c){c.postMessage(m);return c.focus()}return self.clients.openWindow("/#go="+(d.go||"live")+"-"+(d.coin||""))}))});`;
const manifest = (k) => ({ name: "Oshi Crew", short_name: "Oshi Crew", id: "/", start_url: k ? "/#s=" + encodeURIComponent(k) : "/", scope: "/", display: "standalone", background_color: "#03080D", theme_color: "#03080D", icons: [{ src: "/icon.png", sizes: "180x180", type: "image/png" }] });
// ---- what Oshi is thinking before she decides. Straight from her own decision log, which is fresher than her saved status
let DL = { h: null, v: [], t: 0 };
async function thinking(env, asks) {
  const now = Date.now() / 1000, left = 900 - (now % 900), out = {}; if (left > 440 || left < 100) return out;
  const h = new Date(now * 1000).toISOString().slice(0, 13).replace(/\D/g, ""), t = Date.now();
  if (DL.h !== h) DL = { h, v: [], t: 0 }; const me = DL; if (t - me.t >= 7000) { me.t = t; try { me.v = ((await bot(env, "/api/dlog?h=" + h)).rows || []).slice(-600); } catch (e) {} } // one phone asks, everyone else gets the last answer
  const L = me.v;
  for (const c of COINS) { const tk = asks[c]?.ticker; if (!tk) continue; const R = L.filter((r) => r[1] === c && r[13] === tk).sort((a, b) => a[0] - b[0]), z = R[R.length - 1]; if (!z) continue; let f = 0, p = null; for (const r of R) if (r[3]) { if (p && r[3] !== p) f++; p = r[3]; }
    out[c] = { t: z[0], side: z[3], ask: z[4], p: z[5] == null ? null : z[5] / 10, edge: z[6] == null ? null : z[6] / 10, why: String(z[12] || "").slice(0, 110), flips: f }; }
  return out;
}
// ---- structure per timeframe, and buy/sell pressure, from Coinbase's public candles and trades
function structure(k) {   // swing highs and lows: 2 candles lower (or higher) on each side
  const H = [], L = [], n = k.length; if (n < 12) return null;
  for (let i = 2; i < n - 2; i++) { if (k[i].h > k[i - 1].h && k[i].h >= k[i + 1].h && k[i].h > k[i - 2].h && k[i].h >= k[i + 2].h) H.push(k[i].h); if (k[i].l < k[i - 1].l && k[i].l <= k[i + 1].l && k[i].l < k[i - 2].l && k[i].l <= k[i + 2].l) L.push(k[i].l); }
  if (H.length < 2 || L.length < 2) return null; const [h1, h2] = H.slice(-2), [l1, l2] = L.slice(-2), c = k[n - 1].c;
  if (h2 > h1 && l2 > l1) return c < l2 ? ["Shifting", -1] : ["Up", 1]; if (h2 < h1 && l2 < l1) return c > h2 ? ["Shifting", 1] : ["Down", -1];
  return ["Shifting", c >= (h2 + l2) / 2 ? 1 : -1];
}
const join4h = (k) => { const o = []; for (const x of k) { const t = Math.floor(x.t / 14400) * 14400, l = o[o.length - 1]; if (l && l.t === t) { l.h = Math.max(l.h, x.h); l.l = Math.min(l.l, x.l); l.c = x.c; } else o.push({ ...x, t }); } return o; };
function pressure(T, now) {   // Coinbase marks the side that was waiting: "sell" means a buyer came and took it
  for (const m of [5, 15, 30, 60]) { const w = T.filter((x) => now - x[0] < m * 60); if (w.length < 20 && m < 60) continue; if (!w.length) return null; let b = 0, a = 0; for (const x of w) { const v = x[1] * x[2]; a += v; if (x[3]) b += v; } if (!(a > 0)) return null; return { buy: Math.round(b / a * 100), n: w.length, min: Math.max(1, Math.min(m, Math.round((now - w[w.length - 1][0]) / 60))) }; }
  return null;
}
async function structView(c) {
  const kk = (g, ms) => cached("sk" + c + g, ms, 600000, async () => (await jget(`https://api.exchange.coinbase.com/products/${CB(c)}-USD/candles?granularity=${g}`)).map(([t, l, h, o, x]) => ({ t, l, h, o, c: x })).sort((a, b) => a.t - b.t)).catch(() => null);
  const [d, h, q, f, m, T] = await Promise.all([kk(86400, 600000), kk(3600, 60000), kk(900, 30000), kk(300, 20000), kk(60, 8000), cached("sp" + c, 4000, 30000, async () => (await jget(`https://api.exchange.coinbase.com/products/${CB(c)}-USD/trades?limit=1000`)).map((x) => [Date.parse(x.time) / 1000, +x.price, +x.size, x.side === "sell"])).catch(() => null)]);
  return { coin: c, rows: [["Day", d], ["4H", h && join4h(h)], ["1H", h], ["15M", q], ["5M", f], ["1M", m]].map(([n, k]) => [n, ...((k && structure(k)) || ["No data", 0])]), press: T && pressure(T, Date.now() / 1000) };
}
