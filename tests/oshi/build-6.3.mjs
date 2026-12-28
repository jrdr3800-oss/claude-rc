// Builds Oshi 6.3 from Oshi 6.2: node build-6.3.mjs "<in>" "<out>"
// 6.3 = fresh eyes. Coinbase was handing out copies of its candles up to 5 minutes old, so her trend and choppy checks looked at the past (since at least Dec 17).
// 1) every candle request ends right now, so it is always fresh  2) Ultimate only calls when the last 8 finished minutes go her way
//    (real prices, both bots, 240 rounds: with her +4c per $1, against her -37c, both halves, both bots)  3) proof counts only calls made by this fixed version
// 4) the chart stays exact: settled candles are Coinbase's own, a dead price feed is noticed in 8 s. Order building, sells, limits, Classic and the guards are not changed.
import fs from "fs"; const [, , IN, OUT] = process.argv; let s = fs.readFileSync(IN, "utf8");
const rep = (a, b, n = 1) => { const k = s.split(a).length - 1; if (k !== n) throw new Error(k + "x: " + a.slice(0, 90)); s = s.split(a).join(b); };
rep('const BUILD = "6.2.0";', 'const BUILD = "6.3.0";');
// --- 1. fresh candles
rep('const TIER = { plus:', `// 6.3: Coinbase keeps the plain candle list for up to 5 minutes. A time range that ends this second is always fresh
const cUrl = (coin, g = 60) => { const n = Math.floor(Date.now() / 1000), z = (t) => new Date(t * 1000).toISOString().slice(0, 19) + "Z"; return \`https://api.exchange.coinbase.com/products/\${PAIR[coin]}/candles?granularity=\${g}&start=\${z(n - 298 * g)}&end=\${z(n)}\`; };
const TIER = { plus:`);
rep('fetch(`https://api.exchange.coinbase.com/products/${PAIR[coin]}/candles?granularity=60`, { headers: UA })', 'fetch(cUrl(coin), { headers: UA })');
rep('cGet(`https://api.exchange.coinbase.com/products/${PAIR[coin]}/candles?granularity=60`)', 'cGet(cUrl(coin))');
rep('fetch(`https://api.exchange.coinbase.com/products/${PAIR[coin]}/candles?granularity=${tf}`, { headers: UA })', 'fetch(cUrl(coin, tf), { headers: UA })');
rep('fetch(`https://api.exchange.coinbase.com/products/${PAIR[coin]}/candles?granularity=${g}`, { headers: UA })', 'fetch(cUrl(coin, g), { headers: UA })');
rep('if (candles.length && price) candles.at(-1).c = price;', 'if (candles.length && price && candles.at(-1).t === Math.floor(Date.now() / 60000) * 60) Object.assign(candles.at(-1), { c: price, h: Math.max(candles.at(-1).h, price), l: Math.min(candles.at(-1).l, price), s: 1 });   // 6.3: the live price only goes on the live minute');
// --- 2. the last 8 minutes must go her way
rep('async function cTrend(coin, px, basis, closeAt) {', `// 6.3: which way the last 8 finished minutes went (a straight line through their closes). null = can't tell
async function cSlope(coin) {
  const raw = await cMinute(coin), now = Date.now() / 1000; if (!Array.isArray(raw)) return null;
  const k = raw.filter((x) => x[0] + 60 <= now).slice(0, 8); if (k.length < 8 || now - k[0][0] > 200 || k[0][0] - k[7][0] > 660) return null;
  return k.reduce((a, x, i) => a + (3.5 - i) * x[4], 0);
}
async function cTrend(coin, px, basis, closeAt) {`);
rep(`    if (tier === "classic" && !(fA != null && fA >= CLASSIC_FLOW)) {`, `    if (tier === "plus") {   // 6.3: Ultimate calls against the last 8 minutes lost 37¢ per $1 at real prices
      const sl = await cSlope(c);
      if (sl == null || !(side === "UP" ? sl > 0 : sl < 0)) { L.tier = "plus"; L.why = sl == null ? "Ultimate setup. Couldn't read the last 8 minutes. Looking again" : "Ultimate setup, but the last 8 minutes went the other way. Waiting"; continue; }
    }
    if (tier === "classic" && !(fA != null && fA >= CLASSIC_FLOW)) {`);
// --- 3. proof starts over with the fixed version
rep('plus: tier === "plus" ? 1 : 0, agree: agree ? 1 : 0, cloud: 1,', 'plus: tier === "plus" ? 1 : 0, agree: agree ? 1 : 0, cloud: 1, fc: 1,');
rep('rp: t.rp, edge: t.edge });', 'rp: t.rp, fc: t.fc, edge: t.edge });');
rep('.filter((t) => t && t.rp && t.pnl != null', '.filter((t) => t && t.rp && t.fc && t.pnl != null');
// --- 4. the chart (inside the page text)
const T = [['if(k.t>=cur||own.has(k.t)||fz.has(k.t))continue;const old=H.get(k.t);', 'if(k.t>=cur||fz.has(k.t)||(own.has(k.t)&&(tf<60||k.t>cur-2*tf)))continue;const old=H.get(k.t);'],
  ['if(lk&&lk.t===cur&&lk.v>L.v)L.v=lk.v;', 'if(lk&&lk.t===cur&&lk.v>L.v)L.v=lk.v;if(lk&&lk.t===cur&&lk.s){L.o=lk.o;L.h=Math.max(L.h,lk.h);L.l=Math.min(L.l,lk.l)}'],
  ['const ag=new Map();for(const k of j.candles){const bb=Math.floor(k.t/900)*900;let g=ag.get(bb);if(!g){g={t:bb,o:k.o,h:k.h,l:k.l,c:k.c,v:k.v||0};ag.set(bb,g)}else{g.h=Math.max(g.h,k.h);g.l=Math.min(g.l,k.l);g.c=k.c;g.v+=k.v||0}}{const f0=j.candles[0].t,mm=new Map((C[c][900]||[]).map(k=>[k.t,k]));for(const g of ag.values())if(g.t>=f0)mm.set(g.t,g);C[c][900]=[...mm.values()].sort((a,b)=>a.t-b.t).slice(-400)}', 'for(const G of [300,900,3600]){if(!C[c][G]&&G!==900)continue;const ag=new Map();for(const k of j.candles){const bb=Math.floor(k.t/G)*G;let g=ag.get(bb);if(!g){g={t:bb,o:k.o,h:k.h,l:k.l,c:k.c,v:k.v||0,s:1};ag.set(bb,g)}else{g.h=Math.max(g.h,k.h);g.l=Math.min(g.l,k.l);g.c=k.c;g.v+=k.v||0}}const f0=j.candles[0].t,mm=new Map((C[c][G]||[]).map(k=>[k.t,k]));for(const g of ag.values())if(g.t>=f0)mm.set(g.t,g);C[c][G]=[...mm.values()].sort((a,b)=>a.t-b.t).slice(-400)}'],
  ['onTick(c,wsOk&&q.price?q.price:j.price,Date.now()/1000)', 'onTick(c,wsOk&&q.price&&Date.now()-(q.wt||0)<4000?q.price:j.price,Date.now()/1000)'],
  ['for(const t of (ev.tickers||[]))if(t.price)onTick(', 'for(const t of (ev.tickers||[]))if(t.price){window.__wt=Date.now();const wq=P[String(t.product_id||"").split("-")[0].replace("PAXG","GOLD")];if(wq)wq.wt=window.__wt}for(const ev of m.events)for(const t of (ev.tickers||[]))if(t.price)onTick('],
  ['ws.onopen=()=>{wsTries=0;', 'ws.onopen=()=>{wsTries=0;window.__wt=Date.now();'],
  ['else if(rs===1&&q&&q.tickAt&&Date.now()-q.tickAt>45000&&!wsTimer){', 'else if(rs===1&&Date.now()-(window.__wt||0)>8000&&!wsTimer){wsOk=false;']];
const j = (x) => JSON.stringify(x).slice(1, -1); for (const [a, b] of T) rep(j(a), j(b));
fs.writeFileSync(OUT, s); console.log("wrote", OUT, s.length);
