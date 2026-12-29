// OSHI CREW 4.0 - a view-only page for your partners. It is a SEPARATE Worker from the bot.
// It cannot trade: it holds no Kalshi keys, no PIN, and only ever sends GET requests to the bot for data.
// Phone notifications and the Lab also need: KV namespace binding LAB, and Cron Trigger * * * * *
// Needs (Worker > Settings):
//   Bindings: Service binding named BOT -> your Oshi bot's Worker
//             Service binding named ARENA -> your Oshi Arena Worker (nova), for the arena winners
//             Service binding named ARENA2 -> Oshi Arena 2 (btc), for its winners and for its own app at /arena2
//   No codes and no links to hand out: anyone who has this page's address can look. The old CREW secret isn't used any more.
const BUILD = "4.0.0"; // 4.0: the 3D look: a scene with solid candles, the target and the 15m high and low on top of the Live tab, a chart whose names never cover a candle, candles that glide, and distance to the target measured the way Kalshi settles. Same calls, same tabs. 3.6: Oshi Arena 2 gets its own app at /arena2, with the crew app's layout and its own look. The crew app itself is unchanged. 3.5: a laptop layout on the same link (screens 1000px and wider), and the round's countdown on every coin. 3.4: 15m high and low, ceiling and floor are worked out on the phone the moment a round starts, for every coin, with a plain read of the start and the lines; Straight start on paper. 3.3: the phone builds candles from every Coinbase trade, like TradingView; nothing waits on the server. 3.2: truly live candles (Coinbase was handing out copies up to 5 minutes old). 3.1: Strict mode, her calls filtered at live prices. 3.0: a whole new look, and fair value gaps on the chart. 2.5: one plain address for everyone, no codes and no setup page. 2.4: every round starts with its lines already drawn (15m high and low next to the target) and all the charts read for you. Made from 2.2; 2.3 was never finished. 2.2: swing highs and lows marked on the chart by themselves. 2.1: chart shapes you can tap to draw, a 5-minute chart, levels and trend line on/off. 2.0.2: scores only count calls you could really have bought. 2.0.1: small fixes: clean hourly prices, no missed hourly markets, Adapt always knows the target. 2.0: new look, Terminal tab, market mood, Oshi's voice, A1/A2 on arena alerts. Same calls, same brain. 1.12: Arena 2 as well (service binding ARENA2 -> btc), with its own card and alert switch. 1.11: tells you when a whale makes it a good moment to cash out. 1.10: whales, a tested forecast of the next one, and the arena card says which prices it uses. 1.9.2: menu can't float, live coin prices, 10 redraws a second, no false "late". 1.9.1: arena alerts follow the arena's whole CALLS list, any price, all 4 coins. // 1.9: the arena's winners, their buys and cash-outs, on Live and as alerts (service binding ARENA -> nova). // 1.8: calls arrive the second Oshi makes them (needs Oshi 6.1.4 with a service binding CREW back to this Worker). // 1.7: phone notifications for everyone in the crew, what Oshi is thinking before she calls, and structure + buy/sell pressure under the chart. // 1.6: the new coins on the Chart tab. // 1.5: DOGE, NEAR, ZEC, BNB, HYPE and gold on Live, Practice and Lab. Each picked its own strategies from 500. Lab setup fix. // 1.4: Lab tab, DOGE and NEAR paper strategies. // 1.3: TradingView-style candles (no glow) on a dark fire background. // 1.1: chart tab + call strength. 1.2: forgiving setup, and the page shows which setup step is missing
const PAGE = __PAGE__;
const ART = { "/icon.png": ["image/png", "__ICON__"], "/arena2.png": ["image/png", "__ICON2__"], "/a2.woff2": ["font/woff2", "__FONT2__"], "/sora.woff2": ["font/woff2", "__FONT4__"] }; // the fonts are Barlow Condensed, (c) 2017 The Barlow Project Authors, and Sora, (c) 2019 The Sora Project Authors, both SIL Open Font License 1.1
const COINS = ["BTC", "ETH", "SOL", "XRP"];
const SEC = { "cache-control": "no-store", "x-content-type-options": "nosniff", "x-frame-options": "DENY", "referrer-policy": "no-referrer" };
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", ...SEC } });
const sha = async (t) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)))].map((x) => x.toString(16).padStart(2, "0")).join("");
// the bot connection: BOT if it's there, otherwise the only service binding there is
const botOf = (env) => { const f = Object.keys(env).filter((k) => env[k] && typeof env[k] === "object" && typeof env[k].fetch === "function" && k !== "ASSETS" && !/^ARENA2?$/i.test(k.trim())), n = f.find((k) => k.trim().toUpperCase() === "BOT") || (f.length === 1 ? f[0] : null); return n ? env[n] : null; };
async function setupState(env) {   // says only which step is missing, never a name or code
  const b = botOf(env); let link = "missing";
  if (b) try { const v = await cached("ver", 30000, 60000, () => bot(env, "/api/ver")); link = v && v.v ? "ok" : "wrong"; } catch (e) { link = "wrong"; }
  let alerts = "kv"; const kv = labKV(env); if (kv) try { alerts = Date.now() / 1000 - (+(await kv.get("push:beat")) || 0) < 900 ? "ok" : "cron"; } catch (e) { alerts = "cron"; }
  let instant = false; if (kv) try { instant = Date.now() / 1000 - (+(await kv.get("push:link")) || 0) < 900; } catch (e) {}
  let arena = "missing"; if (arenaOf(env)) try { arena = "ok " + String((await arGet(env)).build || "").slice(0, 8); } catch (e) { arena = "wrong"; }
  let arena2 = "missing"; if (bindOf(env, "ARENA2")) try { arena2 = "ok " + String((await arGet(env, AR2)).build || "").slice(0, 8); } catch (e) { arena2 = "wrong"; }
  return { build: BUILD, crew: "open", bot: link, alerts, instant, arena, arena2, ready: link === "ok" };
}
// finished answers are reused for a few seconds, so 5 phones cost the bot about the same as 1. Only finished data is shared between visitors
// (never a request in progress: Cloudflare can hang those). A failed refresh keeps the last good copy for a short time only.
const C = new Map();
async function cached(k, ms, keep, f) {
  const c = C.get(k), t = Date.now(); if (c && t - c.t < ms) return c.v;
  if (c) { if (c.b && t - c.b < 1500 && t - c.t < Math.min(keep, ms * 3)) return c.v; c.b = t; } // someone else is already fetching a new one: use the last one for this moment
  try { const v = await f(); C.set(k, { v, t: Date.now() }); return v; } catch (e) { if (c && Date.now() - c.t < keep) return c.v; throw e; }
}
// 1 minute candles added up to 5 minute ones, the last 12: [open, high, low, close]
const five = (k) => { const M = new Map(); for (const x of k) { const t = Math.floor(x.t / 300), g = M.get(t); if (!g) M.set(t, [x.o, x.h, x.l, x.c]); else { g[1] = Math.max(g[1], x.h); g[2] = Math.min(g[2], x.l); g[3] = x.c; } } return [...M.values()].slice(-12); };
const lim = (ms) => ({ signal: AbortSignal.timeout(ms) });
async function bot(env, path) { const r = await botOf(env).fetch("https://bot" + path, { headers: { accept: "application/json" }, ...lim(8000) }); if (!r.ok) throw new Error("bot " + r.status); return r.json(); }
const grp = (a) => ({ n: a.length, pnl: Math.round(a.reduce((x, t) => x + (+t.pnl || 0), 0) * 100) / 100 });
// only these fields ever leave: nothing about real money, settings or account
const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York" });
function shape(d) {
  const T = (d.trades || []).filter((t) => t && t.pnl != null && !t.test), L = T.filter((t) => t.rp || (t.hf && t.hf.f === 1)), coin = {}; // only calls checked at a price you could really get (Oshi 6.2 marks them rp)
  for (const c of COINS) coin[c] = grp(L.filter((t) => t.coin === c));
  return { beat: d.beat || 0, engine: d.engine, last: d.last || {},
    open: (d.open || []).filter((o) => o && !o.test).map((o) => ({ coin: o.coin, side: o.side, ask: o.ask, p: o.p, tier: o.tier, ticker: o.ticker, closeAt: o.closeAt, ts: o.ts, cashed: o.sell ? o.sell.bid : null })),
    trades: T.slice(-25).reverse().map((t) => ({ coin: t.coin, side: t.side, ask: t.ask, tier: t.tier, ts: t.ts, ticker: t.ticker, closeAt: t.closeAt, won: !!t.won, sold: t.sold ? 1 : 0, pnl: Math.round(t.pnl * 100) / 100 })),
    today: (() => { const D = (x) => DAY.format(x * 1000), n = D(Date.now() / 1000), t = T.slice(-150).filter((x) => Date.now() / 1000 - x.closeAt < 90000 && D(x.closeAt) === n); let s = 0; return { ult: grp(t.filter((x) => x.tier === "plus")), cls: grp(t.filter((x) => x.tier !== "plus")), w: t.filter((x) => +x.pnl > 0).length, curve: [0, ...[...t].sort((a, b) => a.closeAt - b.closeAt).map((x) => Math.round((s += +x.pnl || 0) * 100) / 100)] }; })(),
    stats: { live: grp(L), ultimate: grp(L.filter((t) => t.tier === "plus")), classic: grp(L.filter((t) => t.tier !== "plus")), coin, could: grp(T.filter((t) => t.hf && t.hf.f === 1)), gone: grp(T.filter((t) => t.hf && t.hf.f === 0)) } };
}
// ---- the chart tab runs Oshi's own page (her real chart code), with everything except the coins and the chart hidden ----
// What that page may ask for: public prices, plus her calls with all real-money and settings data removed. Anything else gets "not found".
const BH = {}; // the last minute of "how far is Coinbase from the other exchanges", so one odd reading can't move the target line
async function chartData(env, u) {
  const p = u.pathname, c = u.searchParams.get("coin"), okC = COINS.includes(c); if (LK.includes(c)) return labChart(u);
  if (p === "/api/state" && okC) { // her page, but with candles that are really fresh. The newest one is marked, so the chart can trust its open, high and low
    const [j, k] = await Promise.all([cached("st" + c, 1800, 15000, () => bot(env, p + "?coin=" + c)), tk1(c, 60, 2500).catch(() => null)]), cur = Math.floor(Date.now() / 60000) * 60; if (!j) return j;
    { const n = Date.now(), H = (BH[c] = (BH[c] || []).filter((x) => n - x[0] < 60000 && x[2] !== j)); if (typeof j.basis === "number") { const raw = j.rb ?? (j.rb = j.basis); H.push([n, raw, j]); const a = H.map((x) => x[1]).sort((x, y) => x - y), m = a.length >> 1; j.basis = a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; } }
    const L = k && k.length ? k.slice(-200) : (j.candles || []).filter((x, i, a) => i < a.length - 1); return { ...j, candles: L.map((x, i) => i === L.length - 1 && x.t === cur && !x.x ? { ...x, s: 1 } : x) }; }
  if (p === "/api/q" && okC) return cached("q" + c, 900, 6000, () => bot(env, p + "?coin=" + c));
  if (p === "/api/ticks" && okC) return cached("t" + c, 5000, 60000, () => bot(env, p + "?coin=" + c));
  if (p === "/api/candles" && okC) { const g = u.searchParams.get("g"); return ["60", "300", "900", "3600"].includes(g) ? cached("c" + c + g, 5000, 60000, async () => (await tk1(c, +g, 4000)).slice(-300)) : null; }
  if (p === "/api/ver") return cached("ver", 30000, 600000, () => bot(env, p));
  if (p === "/api/db") return cached("cdb", 4000, 60000, async () => { const d = await bot(env, p), t = (o) => { const x = {}; for (const k of ["coin", "side", "ask", "n", "p", "edge", "left", "target", "ticker", "closeAt", "ts", "tier", "plus", "test", "called", "sold", "won", "pnl", "final", "graded", "seen", "cloud"]) if (o[k] !== undefined) x[k] = o[k]; if (o.sell) x.sell = { bid: o.sell.bid, left: o.sell.left, t: o.sell.t, pnl: o.sell.pnl }; return x; };
    return { engine: d.engine, beat: d.beat, runs: d.runs, voided: 0, kb: null, cfg: { armed: true, eng: 1, coins: (d.cfg || {}).coins, feed: (d.cfg || {}).feed }, trades: (d.trades || []).slice(-60).map(t), open: (d.open || []).map(t), done: d.done || {}, last: d.last || {}, sent: 0 }; });
  return null;
}
// runs before any of her code: adds this phone's crew code, and stops anything that isn't a plain read
const CHART_JS = `(()=>{const F=window.fetch.bind(window),N=()=>Promise.resolve(new Response('{"error":"view only"}',{status:403,headers:{"content-type":"application/json"}}));
window.fetch=(u,o)=>{const x=new URL(typeof u==="string"?u:u.url||String(u),location.href),m=String((o&&o.method)||(u&&u.method)||"GET").toUpperCase();if(m!=="GET"||x.origin!==location.origin||!/^\\/api\\/(state|q|ticks|candles|ver|db|result)$/.test(x.pathname))return N();return F(x.href,{cache:"no-store"})};
try{const Z=new Promise(()=>{});Object.defineProperty(navigator,"serviceWorker",{value:{register:()=>Z,ready:Z,controller:null,addEventListener(){},getRegistration:()=>Promise.resolve(undefined),getRegistrations:()=>Promise.resolve([])}})}catch(e){}
const MM=window.matchMedia.bind(window);window.matchMedia=q=>String(q).indexOf("1100px")>=0?{matches:false,media:q,onchange:null,addEventListener(){},removeEventListener(){},addListener(){},removeListener(){}}:MM(q); // this app has its own laptop layout: her wide-screen one would move the chart somewhere this app hides
try{speechSynthesis.speak=()=>{}}catch(e){}window.alert=()=>{};window.confirm=()=>false;window.prompt=()=>null;window.open=()=>null;
// chart look: plain TradingView-style candles. __glow tells her page to skip its glowing copy of the chart, so there is also less to draw
const UP="#36D983",DN="#FF625F",paint=o=>{o={...(o||{})};for(const k of ["upColor","borderUpColor","wickUpColor"])o[k]=UP;for(const k of ["downColor","borderDownColor","wickDownColor"])o[k]=DN;return o},vol=b=>b&&b.color?{...b,color:b.color.indexOf("rgba(169")===0||b.color.indexOf("rgba(54,217")===0?"rgba(54,217,131,.26)":"rgba(255,98,95,.26)"}:b;
const GRID={vertLines:{color:"rgba(150,180,230,.05)"},horzLines:{color:"rgba(150,180,230,.05)"}},LOOK={grid:GRID,layout:{background:{type:"solid",color:"transparent"},textColor:"#A3B0C5",fontSize:11,fontFamily:"-apple-system,BlinkMacSystemFont,Inter,Roboto,sans-serif"},rightPriceScale:{borderColor:"#24324A"},timeScale:{borderColor:"#24324A"},crosshair:{vertLine:{color:"#9598a1",labelBackgroundColor:"#24324A"},horzLine:{color:"#9598a1",labelBackgroundColor:"#24324A"}}};
const dress=c=>{const ap=c.applyOptions.bind(c),ac=c.addCandlestickSeries.bind(c),ah=c.addHistogramSeries.bind(c);ap(LOOK);
c.applyOptions=o=>{o={...(o||{})};if(o.grid)o.grid=GRID;if(o.layout)o.layout={...o.layout,...LOOK.layout};return ap(o)};
c.addCandlestickSeries=o=>{const s=ac(paint(o)),so=s.applyOptions.bind(s);s.applyOptions=x=>so(paint(x));return s};
c.addHistogramSeries=o=>{const s=ah(o),sd=s.setData.bind(s),up=s.update.bind(s);s.setData=d=>sd(d.map(vol));s.update=b=>up(vol(b));return s};return c};
// shapes: the page around this frame says what to draw. Lines only go on when this chart shows that exact coin and candle size
let SX=null,SN=[],SK="",LY={sr:1,tr:1,sw:0,fv:0};const sClear=()=>{for(const l of SN)try{CHT.c.removeSeries(l)}catch(e){}SN=[];SK=""};
const sDraw=()=>{try{if(typeof CHT==="undefined"||!CHT.c||!CHT.s.k)return;const on=SX&&coin===SX.c&&tf===SX.g&&CHT.key.startsWith(coin+"|"+tf+"|")&&CHT.n>0,k=on?JSON.stringify(SX)+CHT.key+CHT.lt+"|"+CHT.n:"";if(k===SK)return;sClear();if(!on)return;
const T=CHT.s.k.data().map(b=>b.time),has=new Set(T),NU=[],BS=CHT.c.timeScale().options().barSpacing,PY=v=>CHT.s.k.priceToCoordinate(v);if(!T.length)return;for(const w of window.__swM||[]){const i=T.indexOf(w.time),b=i<0?null:CHT.s.k.data()[i],u=w.position==="aboveBar",y=b&&PY(u?b.high:b.low);if(y!=null&&b)NU.push({x:i*BS,y:y+(u?-16:16),w:String(w.text).length*3.6})}for(const X of SX.S)for(const [t0,p0,t1,p1,nm] of X.L){const a=Math.max(t0,T[0]);if(!(t1>a)||!has.has(a)||!has.has(t1))continue;const s=CHT.c.addLineSeries({color:X.d>0?"#36D983":"#FF625F",lineWidth:3,lastValueVisible:false,priceLineVisible:false,crosshairMarkerVisible:false,autoscaleInfoProvider:()=>null,priceFormat:{type:"price",precision:DEC[coin],minMove:Math.pow(10,-DEC[coin])}});s.__nm=nm;SN.push(s);const at=t=>p0+(p1-p0)*(t-t0)/(t1-t0),C=T.filter(t=>t>=a&&t<=t1),V0=(CHT.c.timeScale().getVisibleRange()||{from:0}).from+4*tf,V1=V0-4*tf+Math.ceil(20/BS)*tf,CV=C.filter(t=>t>=V0),CM=CV.length>2?CV:C,tx=nm==="Pole"?nm:nm+" "+p1.toFixed(DEC[coin]),lo=nm==="Pole"||(X.L.length<2?X.d>0:p1<=Math.min(...X.L.filter(l=>l[4]!=="Pole").map(l=>l[3])));let m=0,nx=null;/* two shapes can share a line: a name that would print on another one moves along its line, or stays off */for(const f of nm==="Pole"?[0]:[.4,.8,.05]){const t=nm==="Pole"?C.find(t=>t>=V1&&t<t1):CM[Math.min(CM.length-1,Math.floor(CM.length*f))];/* no part of it on the screen: no name, instead of half a word at the edge */if(t==null)continue;const z={x:T.indexOf(t)*BS,y:PY(at(t)),w:tx.length*3.6};if(z.y!=null)z.y+=lo&&!(nm==="Pole"&&X.d<0)?9:-9;m=m||t;if(z.y==null||!NU.some(q=>Math.abs(q.x-z.x)<q.w+z.w&&Math.abs(q.y-z.y)<17)){m=t;nx=tx;if(z.y!=null)NU.push(z);break}}
s.setData([a,m,t1].filter((t,i,z)=>!i||t>z[i-1]).map(t=>({time:t,value:at(t)})));
s.setMarkers([{time:m||a,position:lo&&!(nm==="Pole"&&X.d<0)?"belowBar":"aboveBar",color:"#E6EEFC",shape:"circle",size:0,text:nx||""}])}SK=k}catch(e){sClear()}};
window.__crewShape=x=>{const n=JSON.stringify(x||null);if(n!==JSON.stringify(SX)){SX=x||null;sDraw()}return SN.length};window.__crewLines=()=>SN;window.__crewLayers=x=>{if(x.sr===LY.sr&&x.tr===LY.tr&&x.sw===LY.sw&&x.fv===LY.fv)return;LY=x;try{CHT.showSR=!!x.sr;CHT.s.tr.applyOptions({visible:!!x.tr});CHT.sg=""}catch(e){LY={}}};setInterval(sDraw,250);
__SWING__
__BRK__
// this round's lines: put on by the page around this frame, the same two prices on every candle size
let RX=null,RV=null,RL=[],RK="",RS=null;let RH=0;const rOwn=()=>{/* a new round's lines take a moment to work out: the last ones stay up until then, never a gap */const r=window.__crewRead?__crewRead():null,n=r&&r.hi!=null?{c:coin,hi:r.hi,lo:r.lo}:RV&&RV.c===coin?RV:null;if(n)RH=Date.now();RX=n||(RX&&RX.c===coin&&Date.now()-RH<3000?RX:null)};const rClear=()=>{for(const l of RL)try{RS.removePriceLine(l)}catch(e){}RL=[];RK=""},rDraw=()=>{try{if(typeof CHT==="undefined"||!CHT.c||!CHT.s.k)return;const on=RX&&coin===RX.c,k=on?JSON.stringify(RX):"";if(k===RK&&(!on||RS===CHT.s.k))return;rClear();RS=CHT.s.k;if(!on)return;
for(const [v,n,c] of [[RX.hi,"15m HIGH","#E6EEFC"],[RX.lo,"15m LOW","#E6EEFC"]])if(v!=null)RL.push(RS.createPriceLine({price:v,color:c,lineWidth:2,lineStyle:0,title:n,axisLabelVisible:true,axisLabelColor:c,axisLabelTextColor:"#060A12"}));RK=k}catch(e){rClear()}};
window.__crewRound=x=>{RV=x||null;rOwn();rDraw();try{const q=P[coin];return{c:coin,t:q&&q.target!=null&&q.closeAt>Date.now()/1000?q.target-(q.basis||0):null}}catch(e){return null}};window.__crewRoundN=()=>RL.map(l=>l.options().title+" "+l.options().price);// a line that's off the screen gets a small tag at that edge instead, so it's never just missing
const rTag=()=>{try{const v=document.querySelector("#tv");if(!v)return;for(const [i,p,n] of [["hi",RX&&RX.hi,"15m HIGH"],["lo",RX&&RX.lo,"15m LOW"]]){let e=document.getElementById("rt-"+i),y=RL.length&&p!=null&&coin===RX.c?CHT.s.k.priceToCoordinate(p):null,h=v.clientHeight-28,o=y==null?0:y<0?-1:y>h?1:0;if(!o){if(e&&e.style.display!=="none")e.style.display="none";continue}
if(!e){e=document.createElement("div");e.id="rt-"+i;e.style.cssText="position:absolute;left:10px;z-index:3;pointer-events:none;background:#E6EEFC;color:#060A12;font:700 11px -apple-system,Roboto,sans-serif;padding:3px 7px;border-radius:5px";v.appendChild(e)}const t=(o<0?"↑ ":"↓ ")+n+" "+p.toFixed(DEC[coin]),b=o<0?"52px":h-66+"px";if(e.textContent!==t)e.textContent=t;if(e.style.top!==b)e.style.top=b;if(e.style.display!=="block")e.style.display="block"}}catch(e){}};
setInterval(()=>{if(window.__chV===false)return;rOwn();rDraw();rTag()},250);
let GS=null,GP=null,GK="",GI=null,BR=[];let WL=null,WK="",WI=null;const wDraw=()=>{try{if(typeof CHT==="undefined"||!CHT.c||!CHT.s.k||!CHT.key.startsWith(coin+"|"+tf+"|")||!(CHT.n>0))return;const k=(LY.sw?1:0)+CHT.key+CHT.lt+"|"+CHT.n;if(k===WK)return;if(WL){try{CHT.c.removeSeries(WL)}catch(e){}WL=null}WI=null;WK=k;if(!LY.sw)return;
const K=CHT.s.k.data().slice(0,-1),x=swingsOf(K),z=x.z.slice(-9),d=DEC[coin];BR=window.__swB=breaksOf(K,x.z).slice(-3);if(GP)GP.go();WI={c:coin,g:tf,st:x.st,hi:x.hi,lo:x.lo,mb:x.mb,n:z.length,br:BR[BR.length-1]||null,nb:BR.length};if(!z.length)return;const P=z.map(y=>({time:y.t,value:y.p}));if(x.mb)P.push({time:x.mb.t,value:x.mb.p});
WL=CHT.c.addLineSeries({color:"rgba(150,180,230,.0)",lineWidth:1,lineStyle:2,lastValueVisible:false,priceLineVisible:false,crosshairMarkerVisible:false,autoscaleInfoProvider:()=>null});WL.setData(P);
WL.setMarkers(window.__swM=[...z.map(y=>({time:y.t,position:y.h?"aboveBar":"belowBar",color:y.h?"#FF9C90":"#8FF0B4",shape:"circle",size:.4,text:y.n})),...(x.mb?[{time:x.mb.t,position:x.mb.h?"aboveBar":"belowBar",color:"#FFC94A",shape:"circle",size:.4,text:x.mb.h?"High?":"Low?"}]:[])])}catch(e){WK="";window.__swM=0}};window.__crewSwing=()=>WI;window.__crewSwingN=()=>WL?WL.data().length:0;setInterval(wDraw,250);
__GAP__
__READ__
// gaps are painted under the candles by the chart itself, so they move with it and cost nothing extra
const gView={zOrder:()=>"bottom",renderer:()=>({draw:t=>{if(!GI||!GS||!CHT.key.startsWith(GI.c+"|"+GI.g+"|"))return;t.useMediaCoordinateSpace(({context:x,mediaSize:z})=>{const T=CHT.c.timeScale();for(const g of GI.G){let a=T.timeToCoordinate(g.t);const y1=GS.priceToCoordinate(g.hi),y2=GS.priceToCoordinate(g.lo);if(y1==null||y2==null)continue;if(a==null)a=0;a=Math.max(0,a);if(a>z.width)continue;const h=Math.max(2,y2-y1);x.fillStyle=g.d>0?"rgba(76,134,255,.24)":"rgba(255,98,95,.2)";x.fillRect(a,y1,z.width-a,h);x.fillStyle=g.d>0?"rgba(107,160,255,.85)":"rgba(255,98,95,.75)";x.fillRect(a,y1,z.width-a,1);x.fillRect(a,y1+h-1,z.width-a,1);if(h>=11){x.font="600 10px -apple-system,Inter,Roboto,sans-serif";x.fillStyle="#E6EEFC";x.textBaseline="middle";x.fillText("FVG",a+5,y1+h/2+.5)}}if(WI&&WI.c===GI.c&&WI.g===GI.g)for(const b of BR){const y=GS.priceToCoordinate(b.p),e=T.timeToCoordinate(b.b);let a=T.timeToCoordinate(b.a);if(y==null||e==null||e<44)continue;if(a==null||a<0)a=0;x.strokeStyle=x.fillStyle=b.u>0?"#36D983":"#FF625F";x.lineWidth=1;x.setLineDash(b.n==="BOS"?[]:[4,3]);x.beginPath();x.moveTo(a,Math.round(y)+.5);x.lineTo(e,Math.round(y)+.5);x.stroke();x.setLineDash([]);x.font="600 10px -apple-system,Inter,Roboto,sans-serif";x.textBaseline=b.u>0?"bottom":"top";x.fillText(b.n,Math.max(2,(a+e)/2-14),y+(b.u>0?-2:3))}})}})};
const gDraw=()=>{try{if(typeof CHT==="undefined"||!CHT.c||!CHT.s.k||!CHT.key.startsWith(coin+"|"+tf+"|")||!(CHT.n>0))return;if(GS!==CHT.s.k&&CHT.s.k.attachPrimitive){GS=CHT.s.k;let ask=null;GP={attached:p=>{ask=p.requestUpdate},updateAllViews(){},paneViews:()=>[gView],go:()=>ask&&ask()};GS.attachPrimitive(GP);GK=""}
const K=CHT.s.k.data(),L=K[K.length-1],ha=typeof mode!=="undefined"&&mode!=="Candles",k=(LY.fv?1:0)+CHT.key+CHT.lt+"|"+CHT.n+(ha?"h":"")+(L?L.low+"|"+L.high:"");if(k===GK)return;GK=k;GI={c:coin,g:tf,ha:ha?1:0,px:L?L.close:null,G:LY.fv&&!ha&&L?gapsOf(K.slice(0,-1),L.close,[L.low,L.high]):[]};if(GP)GP.go()}catch(e){GK=""}};window.__crewGaps=()=>GI;setInterval(()=>{if(window.__chV!==false)gDraw()},250);
setInterval(()=>{if(window.__chV===false)return;try{const c=document.getElementById("ovChip"),h=document.getElementById("heroCtl"),n=document.getElementById("wn");if(c&&h&&c.nextSibling!==h)h.parentNode.insertBefore(c,h);if(n){let e=document.getElementById("cdn");if(!e){e=document.createElement("span");e.id="cdn";n.parentNode.insertBefore(e,n)}const s=Math.max(0,Math.ceil(tf-Date.now()/1000%tf)),t="candle "+(s>=60?Math.floor(s/60)+":"+String(s%60).padStart(2,"0"):s+"s");if(e.textContent!==t)e.textContent=t}}catch(e){}},500);
__LIVE__
liveCandles(F);
// the target line holds still. How far Coinbase sits from the exchanges' middle price jumps around every 2 seconds, so the chart uses the middle of the last minute
const calmTarget=()=>{try{if(typeof P==="undefined"||!P[coin])return false}catch(e){return false}for(const c of Object.keys(P)){const q=P[c];let v=q.basis==null?null:q.basis,H=[];Object.defineProperty(q,"basis",{configurable:true,enumerable:true,get:()=>v,set:x=>{if(x==null||!isFinite(x))return;const n=Date.now(),r=v==null?x:(x-.6*v)/.4;H=H.filter(y=>n-y[0]<60000);H.push([n,r]);const a=H.map(y=>y[1]).sort((y,z)=>y-z),m=a.length%2?a[a.length>>1]:(a[a.length/2-1]+a[a.length/2])/2;if(v==null||Math.abs(m-v)>(q.price||0)*2e-5)v=m}})}return true};
if(!calmTarget()){const i=setInterval(()=>{if(calmTarget())clearInterval(i)},30)}
// a target belongs to one round. Once that round is over it's gone, and the new one goes up as soon as the app knows it, for every coin at once (her page asks coin by coin, which took up to a minute)
/* Kalshi's target can't change inside a round, but early on some answers have it and the next ones don't yet: once seen, it's remembered (TM) until the round ends */let TG={};const TS={},TM={};window.__crewTg=x=>{TG=x||{}};const tgFix=()=>{try{const n=rNow();for(const c of COINS){const q=P[c],s=TS[c]||(TS[c]={}),lv=TG[c],g=lv&&lv[2]!=null&&lv[1]>n?lv:TM[c];if(q.ticker!==s.k){if(s.k&&q.target!=null&&q.target===s.v)q.target=null;s.k=q.ticker}if(q.target!=null&&q.ticker&&q.closeAt<=n)q.target=null;const kx=/^KX/.test(q.ticker||""),gd=g&&g[2]!=null&&g[1]>n;if(q.src==="window-open")q.target=null;/* her page fills in its own guess until Kalshi's number is out. A guess is never drawn as the target */if(q.target==null&&gd&&(q.ticker===g[0]||!(kx&&q.closeAt>n))){q.ticker=s.k=g[0];q.closeAt=g[1];q.target=g[2];q.src="kalshi"}if(q.target!=null&&q.src==="kalshi"&&/^KX/.test(q.ticker||"")&&q.closeAt>n&&q.closeAt<n+901)TM[c]=[q.ticker,q.closeAt,q.target];s.v=q.target}}catch(e){}};setInterval(tgFix,100);window.__tgFix=tgFix;
__TILES__
window.__crewPx=()=>{const o={};try{for(const c of COINS)if(P[c].price)o[c]=[P[c].price,P[c].price+(P[c].basis||0),P[c].ticker,P[c].yes,P[c].no]}catch(e){}return o};
setInterval(()=>{const w=document.getElementById("wn");if(w){const t=w.textContent,c=t.indexOf("Live")>=0?"#36D983":t==="Stale"?"#FF625F":"";if(w.style.color!==c)w.style.setProperty("color",c,"important")}},500);
let LC;try{Object.defineProperty(window,"LightweightCharts",{configurable:true,get:()=>LC,set:v=>{LC=v&&v.createChart&&!v.__glow?Object.assign({},v,{__glow:1,createChart:(e,o)=>{const c=v.createChart(e,window.innerWidth>=640&&o&&o.timeScale?{...o,timeScale:{...o.timeScale,rightOffset:13}}:o);/* a wide chart has room to keep the name tags off the newest candles */try{dress(c)}catch(x){}return c}}):v}})}catch(e){}})();`;
const CHART_CSS = `__CHARTCSS__`;
// teaches her page the new coins. All or nothing: if her page ever changes, the chart keeps her own 4 coins
const MORE = [['COINS=["BTC","ETH","SOL","XRP"],DEC={BTC:2,ETH:2,SOL:2,XRP:4}', 'COINS=["BTC","ETH","SOL","XRP","DOGE","NEAR","ZEC","BNB","HYPE","GOLD"],DEC={BTC:2,ETH:2,SOL:2,XRP:4,DOGE:5,NEAR:4,ZEC:2,BNB:2,HYPE:3,GOLD:2}'],
  ["<button>SOL</button><button>XRP</button></div>", "<button>SOL</button><button>XRP</button><button>DOGE</button><button>NEAR</button><button>ZEC</button><button>BNB</button><button>HYPE</button><button>GOLD</button></div>"],
  ['const fmt=(v,c)=>c==="XRP"?v.toFixed(4):v.toFixed(2);', 'const fmt=(v,c)=>v.toFixed({XRP:4,DOGE:5,NEAR:4,HYPE:3}[c]||2);'],
  ["const FLOOR={", "const FLOOR={DOGE:4e-5,NEAR:5e-5,ZEC:5e-5,BNB:3e-5,HYPE:5e-5,GOLD:1e-5,"], ["const CICON={", 'const CICON={DOGE:"Ð",NEAR:"N",ZEC:"ⓩ",BNB:"B",HYPE:"H",GOLD:"Au",'], ["const NAME={", 'const NAME={DOGE:"Doge",NEAR:"Near",ZEC:"Zcash",BNB:"B N B",HYPE:"Hype",GOLD:"Gold",'],
  ['COINS.map(c=>c+"-USD")', 'COINS.map(c=>(c==="GOLD"?"PAXG":c)+"-USD")'], ['onTick(String(t.product_id||"").split("-")[0]', 'onTick(String(t.product_id||"").split("-")[0].replace("PAXG","GOLD")']];
const moreCoins = (h) => { for (const [a] of MORE) if (h.split(a).length !== 2 && !(a.startsWith("<button>") && h.includes('id="coins"'))) return h; const at = h.indexOf('id="coins"'); if (at < 0) return h;
  for (const [a, b] of MORE) { const i = a.startsWith("<button>") ? h.indexOf(a, h.indexOf('id="coins"')) : h.indexOf(a); if (i < 0) return h; } let o = h; for (const [a, b] of MORE) { const i = a.startsWith("<button>") ? o.indexOf(a, o.indexOf('id="coins"')) : o.indexOf(a); o = o.slice(0, i) + b + o.slice(i + a.length); } return o; };
// adds a 5-minute button to her chart. All or nothing, like the coins: if her page changes, it keeps her own buttons
const M5 = [["[5,15,60,900,3600]", "[5,15,60,300,900,3600]", 3], ["C[c]={5:[],15:[],60:[],900:[],3600:[]}", "C[c]={5:[],15:[],60:[],300:[],900:[],3600:[]}", 1], ['tf<900?"1m"', 'tf<300?"1m":tf<900?"5m"', 2], ['<button class="on">1m</button><button>15m</button><button>1h</button></div>', '<button class="on">1m</button><button>5m</button><button>15m</button><button>1h</button></div>', 1]];
const fiveMin = (h) => M5.every(([a, , n]) => h.split(a).length === n + 1) ? M5.reduce((o, [a, b]) => o.split(a).join(b), h) : h;
// new look: her page's lime becomes the app's green, and its accents turn cyan
const recolor = (h) => h.replace(/#(a0ee22|32db9d)/gi, "#FFC94A").replace(/#52e0ac/gi, "#FF625F").replace(/rgba\(82, ?224, ?172,/g, "rgba(255,98,95,").replace(/#(a9f036|acf03e|abf03c|aaf03a|aff146|a7f033|9fee21|9cee19|93e411|baf35e)/gi, "#36D983").replace(/rgba\((1[67]\d),2[34]\d,\d\d,/g, "rgba(54,217,131,").replace(/#8ad510/gi, "#FFC94A");
// live candles that stay right: (1) settled candles always end up as Coinbase's own, (2) the live one uses the real open and never loses a wick,
// (3) every timeframe is built from the same fresh minutes, (4) a feed that went quiet (a phone that slept) is noticed and replaced. All or nothing, like the rest
const TRUE = [['if(k.t>=cur||own.has(k.t)||fz.has(k.t))continue;const old=H.get(k.t);', 'if(k.t>=cur||fz.has(k.t)||(own.has(k.t)&&(tf<60||k.t>cur-2*tf)))continue;const old=H.get(k.t);'],
  ['if(lk&&lk.t===cur&&lk.v>L.v)L.v=lk.v;', 'if(lk&&lk.t===cur&&lk.v>L.v)L.v=lk.v;if(lk&&lk.t===cur&&lk.s){L.o=lk.o;L.h=Math.max(L.h,lk.h);L.l=Math.min(L.l,lk.l)}'],
  ['const ag=new Map();for(const k of j.candles){const bb=Math.floor(k.t/900)*900;let g=ag.get(bb);if(!g){g={t:bb,o:k.o,h:k.h,l:k.l,c:k.c,v:k.v||0};ag.set(bb,g)}else{g.h=Math.max(g.h,k.h);g.l=Math.min(g.l,k.l);g.c=k.c;g.v+=k.v||0}}{const f0=j.candles[0].t,mm=new Map((C[c][900]||[]).map(k=>[k.t,k]));for(const g of ag.values())if(g.t>=f0)mm.set(g.t,g);C[c][900]=[...mm.values()].sort((a,b)=>a.t-b.t).slice(-400)}',
   'for(const G of [300,900,3600]){if(!C[c][G])continue;const ag=new Map();for(const k of j.candles){const bb=Math.floor(k.t/G)*G;let g=ag.get(bb);if(!g){g={t:bb,o:k.o,h:k.h,l:k.l,c:k.c,v:k.v||0,s:1};ag.set(bb,g)}else{g.h=Math.max(g.h,k.h);g.l=Math.min(g.l,k.l);g.c=k.c;g.v+=k.v||0}}const f0=j.candles[0].t,mm=new Map(C[c][G].map(k=>[k.t,k]));for(const g of ag.values())if(g.t>=f0)mm.set(g.t,g);C[c][G]=[...mm.values()].sort((a,b)=>a.t-b.t).slice(-400)}'],
  ['onTick(c,wsOk&&q.price?q.price:j.price,Date.now()/1000)', 'onTick(c,wsOk&&q.price&&Date.now()-(q.wt||0)<4000?q.price:j.price,Date.now()/1000)'],
  ['for(const t of (ev.tickers||[]))if(t.price)onTick(', 'for(const t of (ev.tickers||[]))if(t.price){window.__wt=Date.now();const wq=P[String(t.product_id||"").split("-")[0].replace("PAXG","GOLD")];if(wq)wq.wt=window.__wt}for(const ev of m.events)for(const t of (ev.tickers||[]))if(t.price)onTick('],
  ['ws.onopen=()=>{wsTries=0;', 'ws.onopen=()=>{wsTries=0;window.__wt=Date.now();'],
  ['else if(rs===1&&q&&q.tickAt&&Date.now()-q.tickAt>45000&&!wsTimer){', 'else if(rs===1&&Date.now()-(window.__wt||0)>8000&&!wsTimer){wsOk=false;']];
// lines that hold still: the trend, support and resistance lines are drawn from finished candles only, so they don't wiggle with every price
const CALM = [["{const m=Math.min(14,N);if(m>=4){const ys=arr.slice(-m).map(k=>k.c)", "{const A0=arr;{const arr=A0.length>5?A0.slice(0,-1):A0,N=arr.length;const m=Math.min(14,N);if(m>=4){const ys=arr.slice(-m).map(k=>k.c)"],
  ["CHT.s.tr.setData([{time:_t0,value:_v0},{time:_t1,value:_v1}]);}}}", "CHT.s.tr.setData([{time:_t0,value:_v0},{time:_t1,value:_v1}]);}}}}"], ["rec=arr.slice(-40),hi=", "rec=arr.length>2?arr.slice(-41,-1):arr.slice(-40),hi="],
  ["let y=x.y;while(placed.some(p=>Math.abs(p-y)<17))y+=17;", "let y=x.y;for(let k=1;k<400&&placed.some(p=>Math.abs(p-y)<17);k++)y=x.y+(k%2?-1:1)*(yp!=null&&x.y>yp?-1:1)*Math.ceil(k/2);"],
  ['<div class="t-p">\'+(p!=null?"$"+f(p,c):"--")', '<div class="t-p">\'+(q.price?"$"+f(q.price,c):"--")']]; // the coin cards show the same price as the chart. And a name tag takes the nearest free spot
const calm = (h) => CALM.every(([a]) => h.split(a).length === 2) ? CALM.reduce((o, [a, b]) => o.split(a).join(b), h) : h;
const trueLive = (h) => TRUE.every(([a]) => h.split(a).length === 2) ? TRUE.reduce((o, [a, b]) => o.split(a).join(b), h) : h;
// early in a round the bot's answer has no target yet. The one already known goes back in at the same moment, so the line can't blink
const KEEP = "q.ticker=j.ticker;if(j.closeAt)q.closeAt=j.closeAt;", keepTg = (h) => h.split(KEEP).length === 3 ? h.split(KEEP).join(KEEP + "if(window.__tgFix)__tgFix();") : h;
const narrow = (h) => h.split("@media (min-width:1100px)").join("@media (min-width:99999px)");
const chartPage = (html) => { html = narrow(keepTg(recolor(calm(trueLive(fiveMin(moreCoins(html))))))); const i = html.search(/<head[^>]*>/i); if (i < 0 || !html.includes('id="hero"') && !html.includes("card hero")) throw new Error("chart page changed"); const j = html.indexOf(">", i) + 1;
  return html.slice(0, j) + "<script>" + CHART_JS + "</script>" + html.slice(j).replace(/<\/body>(?![\s\S]*<\/body>)/i, () => "<style>" + CHART_CSS + "</style></body>"); };
// Coinbase is one exchange. Kalshi settles on the average of several, so the two sit a few dollars apart on BTC. The middle of the last minute, so one odd reading can't move it
const BG = {}; async function gapNow(env, c) { const j = await cached("st" + c, 1800, 15000, () => bot(env, "/api/state?coin=" + c)), v = j && (j.rb ?? j.basis); if (typeof v !== "number" || !isFinite(v)) throw new Error("no gap"); const n = Date.now(), L = BG[c] = (BG[c] || []).filter((x) => n - x[0] < 60000).concat([[n, v]]), a = L.map((x) => x[1]).sort((x, y) => x - y), m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; }
async function live(env) {
  const bsP = Promise.all(COINS.map((c) => cached("bs" + c, 9000, 120000, () => gapNow(env, c)).catch(() => null)));
  const labP = Promise.race([labCoins().then((v) => { C.set("labc", { v, t: Date.now() }); return v; }), new Promise((r) => setTimeout(r, 2000, null))]).catch(() => null), res0 = await Promise.all([cached("db", 5000, 60000, async () => shape(await bot(env, "/api/db"))),
    ...COINS.map((c) => cached("q" + c, 900, 6000, () => bot(env, "/api/q?coin=" + c)).catch(() => null)),
    ...COINS.map((c) => cached("s" + c, 2500, 6000, async () => { const r = await fetch(`https://api.exchange.coinbase.com/products/${c}-USD/ticker`, { headers: { "user-agent": "crew-page", accept: "application/json" }, ...lim(6000) }); if (!r.ok) throw new Error("price " + r.status); const p = Number((await r.json()).price); if (!(p > 0)) throw new Error("no price"); return p; }).catch(() => null))]);
  let [d, ...q] = res0; const now = Date.now() / 1000, coins = {}, bs = await Promise.race([bsP, new Promise((r) => setTimeout(r, 700, null))]) || COINS.map((c) => (C.get("bs" + c) || {}).v ?? null);
  COINS.forEach((c, i) => { const k = q[i], l = d.last[c] || {}, on = k && k.ticker && k.closeAt > now;
    coins[c] = { ticker: on ? k.ticker : null, closeAt: on ? k.closeAt : null, yes: on ? k.yes : null, no: on ? k.no : null, spot: q[i + 4], ...(bs[i] == null ? {} : { bs: bs[i] }), target: on && l.tk === k.ticker ? l.target ?? null : null, why: on && l.tk === k.ticker ? l.why || null : null, whyAt: l.t || 0 }; });
  // a new round: her note can be a minute behind, so ask Kalshi for the target once, and never hold the page up for it
  await Promise.all(COINS.map((c) => { const x = coins[c]; if (!x || !x.ticker || x.target != null) return null; return Promise.race([cached("tg" + x.ticker, 900000, 900000, async () => { const v = +((await jget(`${KA}/markets/${x.ticker}`)).market || {}).floor_strike; if (!(v > 0)) throw new Error("no target yet"); return v; }), new Promise((r) => setTimeout(r, 1500, null))]).then((v) => { x.target = v ?? null; }).catch(() => {}); }));
  { const l = await labP, old = C.get("labc"); Object.assign(coins, l || (old && Date.now() - old.t < 15000 ? old.v : Object.fromEntries(LK.map((c) => [c, { ticker: null, lab: 1 }])))); } // slow new-coin prices never hold up Oshi's calls
  // she only saves her full status every few minutes when nothing changes, so her every-minute hello decides whether she's late
  const kvL = labKV(env), link = kvL ? await Promise.race([cached("link", 10000, 60000, async () => +(await kvL.get("push:link")) || 0), new Promise((r) => setTimeout(r, 1000, 0))]).catch(() => 0) : 0;
  const [arena, arena2] = await Promise.all([AR1, AR2].map((A) => Promise.race([arView(env, now, A), new Promise((r) => setTimeout(r, 2500, { err: 1 }))]).catch(() => ({ err: 1 })))); // a slow arena never holds up the page
  const whales = await Promise.race([whView(env), new Promise((r) => setTimeout(r, 2000, null))]).catch(() => null);
  const mood = await Promise.race([cached("mood", 20000, 120000, moods), new Promise((r) => setTimeout(r, 1200, {}))]).catch(() => ({})); // info only
  const think = await Promise.race([thinking(env, coins), new Promise((r) => setTimeout(r, 1500, {}))]).catch(() => ({}));
  const hot = hotCalls(d.open, now), seenT = new Set(hot.map((o) => o.ticker + o.side)); d = { ...d, open: [...hot, ...d.open.filter((o) => !seenT.has(o.ticker + o.side))] };
  return { build: BUILD, now, think, mood, today: d.today, arena, arena2, whales, engine: d.engine === "cloud" && (now - d.beat < 480 || now - link < 300) ? "running" : "late", coins, open: d.open, trades: d.trades, stats: d.stats };
}
// just the Kalshi prices, small and quick, so phones can ask every second. Read from Kalshi directly, not through the bot.
async function quick(env) {
  const now = Date.now() / 1000, cl = Math.ceil((now + 0.001) / 900) * 900, q = {}, l = C.get("labc");
  if (!l || Date.now() - l.t > 2500) await Promise.race([labCoins().then((v) => C.set("labc", { v, t: Date.now() })), new Promise((r) => setTimeout(r, 1200))]).catch(() => {});
  await Promise.all(COINS.map(async (c) => { try { const b = C.get("q" + c)?.v, m = b && b.ticker && Math.abs(b.closeAt - cl) < 2 ? b : await cached("q" + c, 900, 6000, () => bot(env, "/api/q?coin=" + c)); if (!m.ticker || !(m.closeAt > now)) return;
    const k = await cached("px" + c, 900, 4000, async () => ({ tk: m.ticker, ...(await book(m.ticker)) })), up = (x) => x == null ? null : Math.ceil(x); if (k.tk === m.ticker) q[c] = [m.ticker, m.closeAt, up(k.ya), up(k.na)]; } catch (e) {} }));
  const z = C.get("labc"); if (z && Date.now() - z.t < 15000) for (const c of LK) { const x = z.v[c]; if (x && x.ticker && x.closeAt > now) q[c] = [x.ticker, x.closeAt, x.yes, x.no]; }
  return { now: Date.now() / 1000, q };
}
__LAB__
__ALERTS__
__ARENA2__
__LOOK4__
export default {
  async scheduled(ev, env, ctx) { ctx.waitUntil(a2Hist(env).catch((e) => console.log("arena 2 score error", String(e)))); ctx.waitUntil(alertRun(env).catch((e) => console.log("alert error", String(e)))); ctx.waitUntil(modeRun(env).catch((e) => console.log("modes error", String(e)))); ctx.waitUntil(labRun(env).then((s) => labAlerts(env, s)).catch((e) => console.log("lab error", String(e)))); },
  async fetch(req, env, ctx) {
    const u = new URL(req.url);
    try {
      if (u.hostname === "crew.internal") return await hook(req, env, ctx); // only a Worker on this same Cloudflare account can use this address: the internet always arrives with the real one
      if (req.method !== "GET" && req.method !== "HEAD" && !(req.method === "POST" && u.pathname === "/api/push")) return json({ error: "This page is view-only." }, 405);
      if (u.pathname.startsWith("/api/")) {
        if (u.pathname === "/api/setup") return json(await setupState(env));
        if (u.pathname === "/api/push") return await pushApi(req, env);
        if (u.pathname === "/api/lab") return json(await labView(env));
        if (u.pathname === "/api/a2" || u.pathname.startsWith("/api/a2/")) return await a2Api(env, u);
        if (!botOf(env)) return json({ error: "Not set up yet. The owner needs to add the BOT binding." }, 503);
        if (u.pathname === "/api/live") { const x = await live(env); x.now = Date.now() / 1000; return json(x); } // stamped as it leaves: the countdowns run on this
        if (u.pathname === "/api/px") return json(await quick(env));
        if (u.pathname === "/api/result") { const t = u.searchParams.get("ticker") || ""; if (!/^KX(BTC|ETH|SOL|XRP|DOGE|NEAR|ZEC|BNB|HYPE|GOLD)15M-[A-Z0-9-]{5,30}$/.test(t)) return json({ error: "bad ticker" }, 400); const r = /^KX(DOGE|NEAR|ZEC|BNB|HYPE|GOLD)/.test(t) ? await cached("res" + t, 5000, 1, async () => { const x = (await jget(`${KA}/markets/${t}`)).market?.result; return { result: x === "yes" || x === "no" ? x : null }; }) : await bot(env, "/api/result?ticker=" + t); return json({ result: r.result || null }); }
        if (u.pathname === "/api/round") return json(await cached("round", 3000, 15000, roundView));
        if (u.pathname === "/api/shapes") return json(await cached("shapes", 3000, 15000, shapeView));
        if (u.pathname === "/api/modes") return json(await modeView(env));
        if (u.pathname === "/api/feed") return json({ build: BUILD, candles: CN }); // how the candle requests are going, for checks
        if (u.pathname === "/api/sparks") return json(await cached("sparks", 30000, 600000, async () => { const R = (await Promise.all([...COINS, ...LK].map(async (c) => [c, await tk1(c, 60, 25000).then((k) => k.slice(-64)).catch(() => null)]))).filter((x) => x[1] && x[1].length > 11); return { c: Object.fromEntries(R.map(([c, k]) => [c, k.slice(-60).filter((_, i) => i % 2 === 1).map((x) => x.c)])), k: Object.fromEntries(R.map(([c, k]) => [c, five(k)])) }; }));
        if (u.pathname === "/api/term") { const c = u.searchParams.get("coin"); return COINS.includes(c) ? json(await termView(c)) : json({ error: "unknown coin" }, 400); }
        if (u.pathname === "/api/struct") { const c = u.searchParams.get("coin"); return COINS.includes(c) || LK.includes(c) ? json(await structView(c)) : json({ error: "unknown coin" }, 400); }
        const x = await chartData(env, u); if (x) return json(x);
        return json({ error: "not found" }, 404);
      }
      if (u.pathname === "/setup") return new Response(null, { status: 302, headers: { ...SEC, location: "/" } });
      if (u.pathname === "/arena2/") return new Response(null, { status: 302, headers: { ...SEC, location: "/arena2" } });
      if (u.pathname === "/arena2.webmanifest") return new Response(JSON.stringify(a2Man), { headers: { ...SEC, "content-type": "application/manifest+json" } });
      if (u.pathname === "/" || u.pathname === "/arena2") return new Response(u.pathname === "/" ? crewPage() : a2Page(), { headers: { "content-type": "text/html;charset=utf-8", "content-security-policy": "default-src 'none'; font-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self' wss://advanced-trade-ws.coinbase.com; img-src 'self'; frame-src 'self'; worker-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'", ...SEC } });
      if (u.pathname === "/sw.js") return new Response(SW, { headers: { ...SEC, "content-type": "text/javascript;charset=utf-8" } });
      if (u.pathname === "/app.webmanifest") { return new Response(JSON.stringify(manifest("")), { headers: { ...SEC, "content-type": "application/manifest+json" } }); }
      if (ART[u.pathname]) return new Response(Uint8Array.from(atob(ART[u.pathname][1]), (c) => c.charCodeAt(0)), { headers: { ...SEC, "content-type": ART[u.pathname][0], "cache-control": "public, max-age=604800" } });
      if (u.pathname === "/oshi-chart") {
        if (!botOf(env)) return new Response("Not set up yet.", { status: 503, headers: SEC });
        const h = await cached("page", 60000, 3600000, async () => { const r = await botOf(env).fetch("https://bot/", lim(10000)); if (!r.ok) throw new Error("page " + r.status); return chartPage(await r.text()); });
        return new Response(u.searchParams.get("a2") ? a2Chart(h) : crewChart(h), { headers: { ...SEC, "x-frame-options": "SAMEORIGIN", "content-type": "text/html;charset=utf-8", "content-security-policy": "default-src 'none'; script-src 'unsafe-inline' https://unpkg.com https://cdn.jsdelivr.net; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self' https://api.exchange.coinbase.com wss://ws-feed.exchange.coinbase.com wss://advanced-trade-ws.coinbase.com; base-uri 'none'; form-action 'none'; frame-ancestors 'self'" } });
      }
      return new Response("Not found", { status: 404, headers: SEC });
    } catch (e) { console.log("crew error", String(e)); return json({ error: "Can't reach the bot right now." }, 502); }
  },
};
