// OSHI CREW 2.4 - a view-only page for your partners. It is a SEPARATE Worker from the bot.
// It cannot trade: it holds no Kalshi keys, no PIN, and only ever sends GET requests to the bot for data.
// Phone notifications and the Lab also need: KV namespace binding LAB, and Cron Trigger * * * * *
// Needs (Worker > Settings):
//   Bindings: Service binding named BOT -> your Oshi bot's Worker
//             Service binding named ARENA -> your Oshi Arena Worker (nova), for the arena winners
//   Variables and Secrets: secret CREW = Name:code,Name:code   (open /setup on this Worker to make it)
// To remove someone: delete their Name:code from CREW and deploy.
const BUILD = "2.4.0"; // 2.4: every round starts with its lines already drawn (15m high and low next to the target) and all the charts read for you. Made from 2.2; 2.3 was never finished. 2.2: swing highs and lows marked on the chart by themselves. 2.1: chart shapes you can tap to draw, a 5-minute chart, levels and trend line on/off. 2.0.2: scores only count calls you could really have bought. 2.0.1: small fixes: clean hourly prices, no missed hourly markets, Adapt always knows the target. 2.0: new look, Terminal tab, market mood, Oshi's voice, A1/A2 on arena alerts. Same calls, same brain. 1.12: Arena 2 as well (service binding ARENA2 -> btc), with its own card and alert switch. 1.11: tells you when a whale makes it a good moment to cash out. 1.10: whales, a tested forecast of the next one, and the arena card says which prices it uses. 1.9.2: menu can't float, live coin prices, 10 redraws a second, no false "late". 1.9.1: arena alerts follow the arena's whole CALLS list, any price, all 4 coins. // 1.9: the arena's winners, their buys and cash-outs, on Live and as alerts (service binding ARENA -> nova). // 1.8: calls arrive the second Oshi makes them (needs Oshi 6.1.4 with a service binding CREW back to this Worker). // 1.7: phone notifications for everyone in the crew, what Oshi is thinking before she calls, and structure + buy/sell pressure under the chart. // 1.6: the new coins on the Chart tab. // 1.5: DOGE, NEAR, ZEC, BNB, HYPE and gold on Live, Practice and Lab. Each picked its own strategies from 500. Lab setup fix. // 1.4: Lab tab, DOGE and NEAR paper strategies. // 1.3: TradingView-style candles (no glow) on a dark fire background. // 1.1: chart tab + call strength. 1.2: forgiving setup, and the page shows which setup step is missing
const PAGE = __PAGE__;
const ART = { "/fire.webp": ["image/webp", "__FIRE__"], "/icon.png": ["image/png", "__ICON__"] };
const COINS = ["BTC", "ETH", "SOL", "XRP"];
const SEC = { "cache-control": "no-store", "x-content-type-options": "nosniff", "x-frame-options": "DENY", "referrer-policy": "no-referrer" };
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", ...SEC } });
const sha = async (t) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)))].map((x) => x.toString(16).padStart(2, "0")).join("");
// forgiving on purpose: CREW / crew / Crew all work, "Name:code" or just "code", stray quotes and spaces are ignored, capitals don't matter
const norm = (x) => String(x || "").replace(/[\s"'\u2018\u2019\u201c\u201d]/g, "").toLowerCase();
const crewRaw = (env) => { for (const k of Object.keys(env)) if (k.trim().toUpperCase() === "CREW" && typeof env[k] === "string") return env[k]; return ""; };
const okCode = (c) => c.length >= 8 && c.length <= 64;
const members = (env) => crewRaw(env).split(/[,;\n]/).map((x) => { const i = x.search(/[:\uff1a=]/); return i >= 0 ? [x.slice(0, i).trim() || "Me", norm(x.slice(i + 1))] : ["Me", norm(x)]; }).filter((x) => okCode(x[1])).slice(0, 12);
// the bot connection: BOT if it's there, otherwise the only service binding there is
const botOf = (env) => { const f = Object.keys(env).filter((k) => env[k] && typeof env[k] === "object" && typeof env[k].fetch === "function" && k !== "ASSETS" && !/^ARENA2?$/i.test(k.trim())), n = f.find((k) => k.trim().toUpperCase() === "BOT") || (f.length === 1 ? f[0] : null); return n ? env[n] : null; };
async function setupState(env) {   // says only which step is missing, never a name or code
  const crew = members(env).length ? "ok" : crewRaw(env).trim() ? "short" : "missing", b = botOf(env); let link = "missing";
  if (b) try { const v = await cached("ver", 30000, 60000, () => bot(env, "/api/ver")); link = v && v.v ? "ok" : "wrong"; } catch (e) { link = "wrong"; }
  let alerts = "kv"; const kv = labKV(env); if (kv) try { alerts = Date.now() / 1000 - (+(await kv.get("push:beat")) || 0) < 900 ? "ok" : "cron"; } catch (e) { alerts = "cron"; }
  let instant = false; if (kv) try { instant = Date.now() / 1000 - (+(await kv.get("push:link")) || 0) < 900; } catch (e) {}
  let arena = "missing"; if (arenaOf(env)) try { arena = "ok " + String((await arGet(env)).build || "").slice(0, 8); } catch (e) { arena = "wrong"; }
  let arena2 = "missing"; if (bindOf(env, "ARENA2")) try { arena2 = "ok " + String((await arGet(env, AR2)).build || "").slice(0, 8); } catch (e) { arena2 = "wrong"; }
  return { build: BUILD, crew, bot: link, alerts, instant, arena, arena2, ready: crew === "ok" && link === "ok" };
}
async function who(req, env) {
  let c = req.headers.get("x-crew-code") || ""; try { c = decodeURIComponent(c); } catch (e) {} c = norm(c).replace(/^[^:]*:/, ""); if (!okCode(c)) return null;
  const h = await sha(c); let n = null; for (const [name, k] of members(env)) if ((await sha(k)) === h) n = name; return n;
}
// finished answers are reused for a few seconds, so 5 phones cost the bot about the same as 1. Only finished data is shared between visitors
// (never a request in progress: Cloudflare can hang those). A failed refresh keeps the last good copy for a short time only.
const C = new Map();
async function cached(k, ms, keep, f) {
  const c = C.get(k), t = Date.now(); if (c && t - c.t < ms) return c.v;
  try { const v = await f(); C.set(k, { v, t: Date.now() }); return v; } catch (e) { if (c && Date.now() - c.t < keep) return c.v; throw e; }
}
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
    today: (() => { const D = (x) => DAY.format(x * 1000), n = D(Date.now() / 1000), t = T.slice(-150).filter((x) => Date.now() / 1000 - x.closeAt < 90000 && D(x.closeAt) === n); return { ult: grp(t.filter((x) => x.tier === "plus")), cls: grp(t.filter((x) => x.tier !== "plus")) }; })(),
    stats: { live: grp(L), ultimate: grp(L.filter((t) => t.tier === "plus")), classic: grp(L.filter((t) => t.tier !== "plus")), coin, could: grp(T.filter((t) => t.hf && t.hf.f === 1)), gone: grp(T.filter((t) => t.hf && t.hf.f === 0)) } };
}
// ---- the chart tab runs Oshi's own page (her real chart code), with everything except the coins and the chart hidden ----
// What that page may ask for: public prices, plus her calls with all real-money and settings data removed. Anything else gets "not found".
async function chartData(env, u) {
  const p = u.pathname, c = u.searchParams.get("coin"), okC = COINS.includes(c); if (LK.includes(c)) return labChart(u);
  if (p === "/api/state" && okC) return cached("st" + c, 1800, 15000, () => bot(env, p + "?coin=" + c));
  if (p === "/api/q" && okC) return cached("q" + c, 900, 6000, () => bot(env, p + "?coin=" + c));
  if (p === "/api/ticks" && okC) return cached("t" + c, 5000, 60000, () => bot(env, p + "?coin=" + c));
  if (p === "/api/candles" && okC) { const g = u.searchParams.get("g"); return ["300", "900", "3600"].includes(g) ? cached("c" + c + g, 5000, 60000, () => bot(env, p + "?coin=" + c + "&g=" + g)) : null; }
  if (p === "/api/ver") return cached("ver", 30000, 600000, () => bot(env, p));
  if (p === "/api/db") return cached("cdb", 4000, 60000, async () => { const d = await bot(env, p), t = (o) => { const x = {}; for (const k of ["coin", "side", "ask", "n", "p", "edge", "left", "target", "ticker", "closeAt", "ts", "tier", "plus", "test", "called", "sold", "won", "pnl", "final", "graded", "seen", "cloud"]) if (o[k] !== undefined) x[k] = o[k]; if (o.sell) x.sell = { bid: o.sell.bid, left: o.sell.left, t: o.sell.t, pnl: o.sell.pnl }; return x; };
    return { engine: d.engine, beat: d.beat, runs: d.runs, voided: 0, kb: null, cfg: { armed: true, eng: 1, coins: (d.cfg || {}).coins, feed: (d.cfg || {}).feed }, trades: (d.trades || []).slice(-60).map(t), open: (d.open || []).map(t), done: d.done || {}, last: d.last || {}, sent: 0 }; });
  return null;
}
// runs before any of her code: adds this phone's crew code, and stops anything that isn't a plain read
const CHART_JS = `(()=>{const F=window.fetch.bind(window),N=()=>Promise.resolve(new Response('{"error":"view only"}',{status:403,headers:{"content-type":"application/json"}}));
window.fetch=(u,o)=>{const x=new URL(typeof u==="string"?u:u.url||String(u),location.href),m=String((o&&o.method)||(u&&u.method)||"GET").toUpperCase();if(m!=="GET"||x.origin!==location.origin||!/^\\/api\\/(state|q|ticks|candles|ver|db|result)$/.test(x.pathname))return N();return F(x.href,{cache:"no-store",headers:{"x-crew-code":encodeURIComponent(localStorage.getItem("crew.code")||"")}})};
try{const Z=new Promise(()=>{});Object.defineProperty(navigator,"serviceWorker",{value:{register:()=>Z,ready:Z,controller:null,addEventListener(){},getRegistration:()=>Promise.resolve(undefined),getRegistrations:()=>Promise.resolve([])}})}catch(e){}
try{speechSynthesis.speak=()=>{}}catch(e){}window.alert=()=>{};window.confirm=()=>false;window.prompt=()=>null;window.open=()=>null;
// chart look: plain TradingView-style candles. __glow tells her page to skip its glowing copy of the chart, so there is also less to draw
const UP="#2FF0A0",DN="#FF4D7D",paint=o=>{o={...(o||{})};for(const k of ["upColor","borderUpColor","wickUpColor"])o[k]=UP;for(const k of ["downColor","borderDownColor","wickDownColor"])o[k]=DN;return o},vol=b=>b&&b.color?{...b,color:/^rgba\\(169/.test(b.color)?"rgba(47,240,160,.38)":"rgba(255,77,125,.38)"}:b;
const GRID={vertLines:{color:"rgba(255,255,255,.055)"},horzLines:{color:"rgba(255,255,255,.055)"}},LOOK={grid:GRID,layout:{background:{type:"solid",color:"transparent"},textColor:"#d1d4dc",fontFamily:"-apple-system,BlinkMacSystemFont,'Trebuchet MS',Roboto,sans-serif"},rightPriceScale:{borderColor:"#14303A"},timeScale:{borderColor:"#14303A"},crosshair:{vertLine:{color:"#9598a1",labelBackgroundColor:"#363a45"},horzLine:{color:"#9598a1",labelBackgroundColor:"#363a45"}}};
const dress=c=>{const ap=c.applyOptions.bind(c),ac=c.addCandlestickSeries.bind(c),ah=c.addHistogramSeries.bind(c);ap(LOOK);
c.applyOptions=o=>{o={...(o||{})};if(o.grid)o.grid=GRID;if(o.layout)o.layout={...o.layout,...LOOK.layout};return ap(o)};
c.addCandlestickSeries=o=>{const s=ac(paint(o)),so=s.applyOptions.bind(s);s.applyOptions=x=>so(paint(x));return s};
c.addHistogramSeries=o=>{const s=ah(o),sd=s.setData.bind(s),up=s.update.bind(s);s.setData=d=>sd(d.map(vol));s.update=b=>up(vol(b));return s};return c};
// shapes: the page around this frame says what to draw. Lines only go on when this chart shows that exact coin and candle size
let SX=null,SN=[],SK="",LY={sr:1,tr:1,sw:0};const sClear=()=>{for(const l of SN)try{CHT.c.removeSeries(l)}catch(e){}SN=[];SK=""};
const sDraw=()=>{try{if(typeof CHT==="undefined"||!CHT.c||!CHT.s.k)return;const on=SX&&coin===SX.c&&tf===SX.g&&CHT.key.startsWith(coin+"|"+tf+"|")&&CHT.n>0,k=on?JSON.stringify(SX)+CHT.key+CHT.lt+"|"+CHT.n:"";if(k===SK)return;sClear();if(!on)return;
const T=CHT.s.k.data().map(b=>b.time),has=new Set(T);if(!T.length)return;for(const [t0,p0,t1,p1,nm] of SX.L){const a=Math.max(t0,T[0]);if(!(t1>a)||!has.has(a)||!has.has(t1))continue;const s=CHT.c.addLineSeries({color:SX.d>0?"#2FF0A0":"#FF4D7D",lineWidth:3,lastValueVisible:false,priceLineVisible:false,crosshairMarkerVisible:false,autoscaleInfoProvider:()=>null,priceFormat:{type:"price",precision:DEC[coin],minMove:Math.pow(10,-DEC[coin])}});s.__nm=nm;SN.push(s);const at=t=>p0+(p1-p0)*(t-t0)/(t1-t0),C=T.filter(t=>t>=a&&t<=t1),m=C[Math.floor(C.length*.4)],lo=nm==="Pole"||(SX.L.length<2?SX.d>0:p1<=Math.min(...SX.L.filter(l=>l[4]!=="Pole").map(l=>l[3])));s.setData([a,m,t1].filter((t,i,z)=>!i||t>z[i-1]).map(t=>({time:t,value:at(t)})));
s.setMarkers([{time:nm==="Pole"?a:m,position:lo&&!(nm==="Pole"&&SX.d<0)?"belowBar":"aboveBar",color:"#EAF6F4",shape:"circle",size:0,text:nm==="Pole"?nm:nm+" "+p1.toFixed(DEC[coin])}])}SK=k}catch(e){sClear()}};
window.__crewShape=x=>{const n=JSON.stringify(x||null);if(n!==JSON.stringify(SX)){SX=x||null;sDraw()}return SN.length};window.__crewLines=()=>SN;window.__crewLayers=x=>{if(x.sr===LY.sr&&x.tr===LY.tr&&x.sw===LY.sw)return;LY=x;try{CHT.showSR=!!x.sr;CHT.s.tr.applyOptions({visible:!!x.tr});CHT.sg=""}catch(e){LY={}}};setInterval(sDraw,250);
__SWING__
// this round's lines: put on by the page around this frame, the same two prices on every candle size
let RX=null,RL=[],RK="",RS=null;const rClear=()=>{for(const l of RL)try{RS.removePriceLine(l)}catch(e){}RL=[];RK=""},rDraw=()=>{try{if(typeof CHT==="undefined"||!CHT.c||!CHT.s.k)return;const on=RX&&coin===RX.c,k=on?JSON.stringify(RX):"";if(k===RK&&(!on||RS===CHT.s.k))return;rClear();RS=CHT.s.k;if(!on)return;
for(const [v,n,c] of [[RX.hi,"15m HIGH","#4AA3FF"],[RX.lo,"15m LOW","#4AA3FF"]])if(v!=null)RL.push(RS.createPriceLine({price:v,color:c,lineWidth:2,lineStyle:0,title:n,axisLabelVisible:true,axisLabelColor:c,axisLabelTextColor:"#07131F"}));RK=k}catch(e){rClear()}};
window.__crewRound=x=>{RX=x||null;rDraw();try{const q=P[coin];return{c:coin,t:q&&q.target!=null&&q.closeAt>Date.now()/1000?q.target-(q.basis||0):null}}catch(e){return null}};window.__crewRoundN=()=>RL.map(l=>l.options().title+" "+l.options().price);// a line that's off the screen gets a small tag at that edge instead, so it's never just missing
const rTag=()=>{try{const v=document.querySelector("#tv");if(!v)return;for(const [i,p,n] of [["hi",RX&&RX.hi,"15m HIGH"],["lo",RX&&RX.lo,"15m LOW"]]){let e=document.getElementById("rt-"+i),y=RL.length&&p!=null&&coin===RX.c?CHT.s.k.priceToCoordinate(p):null,h=v.clientHeight-28,o=y==null?0:y<0?-1:y>h?1:0;if(!o){if(e&&e.style.display!=="none")e.style.display="none";continue}
if(!e){e=document.createElement("div");e.id="rt-"+i;e.style.cssText="position:absolute;left:10px;z-index:3;pointer-events:none;background:#4AA3FF;color:#07131F;font:700 11px -apple-system,Roboto,sans-serif;padding:3px 7px;border-radius:5px";v.appendChild(e)}const t=(o<0?"↑ ":"↓ ")+n+" "+p.toFixed(DEC[coin]),b=o<0?"52px":h-66+"px";if(e.textContent!==t)e.textContent=t;if(e.style.top!==b)e.style.top=b;if(e.style.display!=="block")e.style.display="block"}}catch(e){}};
setInterval(()=>{if(window.__chV===false)return;rDraw();rTag()},250);
let WL=null,WK="",WI=null;const wDraw=()=>{try{if(typeof CHT==="undefined"||!CHT.c||!CHT.s.k||!CHT.key.startsWith(coin+"|"+tf+"|")||!(CHT.n>0))return;const k=(LY.sw?1:0)+CHT.key+CHT.lt+"|"+CHT.n;if(k===WK)return;if(WL){try{CHT.c.removeSeries(WL)}catch(e){}WL=null}WI=null;WK=k;if(!LY.sw)return;
const x=swingsOf(CHT.s.k.data().slice(0,-1)),z=x.z.slice(-9),d=DEC[coin];WI={c:coin,g:tf,st:x.st,hi:x.hi,lo:x.lo,mb:x.mb,n:z.length};if(!z.length)return;const P=z.map(y=>({time:y.t,value:y.p}));if(x.mb)P.push({time:x.mb.t,value:x.mb.p});
WL=CHT.c.addLineSeries({color:"rgba(255,255,255,.42)",lineWidth:1,lineStyle:2,lastValueVisible:false,priceLineVisible:false,crosshairMarkerVisible:false,autoscaleInfoProvider:()=>null});WL.setData(P);
WL.setMarkers([...z.map(y=>({time:y.t,position:y.h?"aboveBar":"belowBar",color:y.h?"#FF8A9A":"#6FF5BE",shape:"circle",size:.4,text:y.n})),...(x.mb?[{time:x.mb.t,position:x.mb.h?"aboveBar":"belowBar",color:"#F5B84A",shape:"circle",size:.4,text:x.mb.h?"High?":"Low?"}]:[])])}catch(e){WK=""}};window.__crewSwing=()=>WI;window.__crewSwingN=()=>WL?WL.data().length:0;setInterval(wDraw,250);
let LC;try{Object.defineProperty(window,"LightweightCharts",{configurable:true,get:()=>LC,set:v=>{LC=v&&v.createChart&&!v.__glow?Object.assign({},v,{__glow:1,createChart:(e,o)=>{const c=v.createChart(e,o);try{dress(c)}catch(x){}return c}}):v}})}catch(e){}})();`;
const CHART_CSS = `.hero-ctl{grid-template-columns:1.35fr 1fr!important;gap:6px!important}.hero-ctl .seg button{font-size:12px!important;padding:6px 0!important;letter-spacing:0!important;white-space:nowrap;min-width:0}html,body{background:#03080D!important;margin:0!important;padding:0!important;min-height:0!important;overflow-x:hidden}body::before,body::after{display:none!important}
body>*:not(#trade),#trade>*:not(.deck),.deck>*:not(#rail):not(#hero),#cashbar{display:none!important}#trade{display:block!important;padding:0!important;margin:0!important;max-width:none!important}
#rail{display:grid!important;grid-template-columns:repeat(5,minmax(0,1fr))!important;gap:6px!important;overflow:visible!important}#rail .tile{padding:8px 4px!important;min-width:0!important}#rail .tile .t-h b{font-size:13px!important}#rail .tile .t-h i{display:none!important}#rail .tile .t-p{font-size:11px!important;letter-spacing:-.2px!important;white-space:nowrap}#rail .tile .t-d{font-size:10px!important;white-space:nowrap;overflow:hidden}
#hero,#hero .cw,#heroChart{box-shadow:none!important}#hero *{text-shadow:none!important}
#heroChart{border:1px solid #14303A!important;border-radius:12px!important;background:#03080D!important}
#heroChart .cw{border:0!important;background:linear-gradient(rgba(4,6,5,.50),rgba(4,6,5,.42)),#050706 url(/fire.webp) center bottom/100% 100% no-repeat!important}`;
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
const recolor = (h) => h.replace(/#(a9f036|acf03e|abf03c|aaf03a|aff146|a7f033|9fee21|9cee19|93e411|a0ee22|baf35e)/gi, "#2FF0A0").replace(/rgba\((1[67]\d),2[34]\d,\d\d,/g, "rgba(47,240,160,").replace(/#8ad510/gi, "#5CE1F5");
const chartPage = (html) => { html = recolor(fiveMin(moreCoins(html))); const i = html.search(/<head[^>]*>/i); if (i < 0 || !html.includes('id="hero"') && !html.includes("card hero")) throw new Error("chart page changed"); const j = html.indexOf(">", i) + 1;
  return html.slice(0, j) + "<script>" + CHART_JS + "</script>" + html.slice(j).replace(/<\/body>(?![\s\S]*<\/body>)/i, () => "<style>" + CHART_CSS + "</style></body>"); };
async function live(env) {
  const labP = Promise.race([labCoins().then((v) => { C.set("labc", { v, t: Date.now() }); return v; }), new Promise((r) => setTimeout(r, 2000, null))]).catch(() => null), res0 = await Promise.all([cached("db", 5000, 60000, async () => shape(await bot(env, "/api/db"))),
    ...COINS.map((c) => cached("q" + c, 900, 6000, () => bot(env, "/api/q?coin=" + c)).catch(() => null)),
    ...COINS.map((c) => cached("s" + c, 2500, 6000, async () => { const r = await fetch(`https://api.exchange.coinbase.com/products/${c}-USD/ticker`, { headers: { "user-agent": "crew-page", accept: "application/json" }, ...lim(6000) }); if (!r.ok) throw new Error("price " + r.status); const p = Number((await r.json()).price); if (!(p > 0)) throw new Error("no price"); return p; }).catch(() => null))]);
  let [d, ...q] = res0; const now = Date.now() / 1000, coins = {};
  COINS.forEach((c, i) => { const k = q[i], l = d.last[c] || {}, on = k && k.ticker && k.closeAt > now;
    coins[c] = { ticker: on ? k.ticker : null, closeAt: on ? k.closeAt : null, yes: on ? k.yes : null, no: on ? k.no : null, spot: q[i + 4], target: on && l.tk === k.ticker ? l.target ?? null : null, why: on && l.tk === k.ticker ? l.why || null : null, whyAt: l.t || 0 }; });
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
export default {
  async scheduled(ev, env, ctx) { ctx.waitUntil(alertRun(env).catch((e) => console.log("alert error", String(e)))); ctx.waitUntil(modeRun(env).catch((e) => console.log("modes error", String(e)))); ctx.waitUntil(labRun(env).then((s) => labAlerts(env, s)).catch((e) => console.log("lab error", String(e)))); },
  async fetch(req, env, ctx) {
    const u = new URL(req.url);
    try {
      if (u.hostname === "crew.internal") return await hook(req, env, ctx); // only a Worker on this same Cloudflare account can use this address: the internet always arrives with the real one
      if (req.method !== "GET" && req.method !== "HEAD" && !(req.method === "POST" && u.pathname === "/api/push")) return json({ error: "This page is view-only." }, 405);
      if (u.pathname.startsWith("/api/")) {
        if (u.pathname === "/api/setup") return json(await setupState(env));
        if (!members(env).length) return json({ error: "Not set up yet. The owner needs to add the CREW secret." }, 503);
        if (!(await who(req, env))) return json({ error: "That code isn't on the list. Ask for a new link." }, 401);
        if (u.pathname === "/api/push") { let c = req.headers.get("x-crew-code") || ""; try { c = decodeURIComponent(c); } catch (e) {} return await pushApi(req, env, norm(c).replace(/^[^:]*:/, "")); }
        if (u.pathname === "/api/lab") return json(await labView(env));
        if (!botOf(env)) return json({ error: "Not set up yet. The owner needs to add the BOT binding." }, 503);
        if (u.pathname === "/api/live") return json(await live(env));
        if (u.pathname === "/api/px") return json(await quick(env));
        if (u.pathname === "/api/result") { const t = u.searchParams.get("ticker") || ""; if (!/^KX(BTC|ETH|SOL|XRP|DOGE|NEAR|ZEC|BNB|HYPE|GOLD)15M-[A-Z0-9-]{5,30}$/.test(t)) return json({ error: "bad ticker" }, 400); const r = /^KX(DOGE|NEAR|ZEC|BNB|HYPE|GOLD)/.test(t) ? await cached("res" + t, 5000, 1, async () => { const x = (await jget(`${KA}/markets/${t}`)).market?.result; return { result: x === "yes" || x === "no" ? x : null }; }) : await bot(env, "/api/result?ticker=" + t); return json({ result: r.result || null }); }
        if (u.pathname === "/api/round") return json(await cached("round", 3000, 15000, roundView));
        if (u.pathname === "/api/shapes") return json(await cached("shapes", 3000, 15000, shapeView));
        if (u.pathname === "/api/modes") return json(await modeView(env));
        if (u.pathname === "/api/term") { const c = u.searchParams.get("coin"); return COINS.includes(c) ? json(await termView(c)) : json({ error: "unknown coin" }, 400); }
        if (u.pathname === "/api/struct") { const c = u.searchParams.get("coin"); return COINS.includes(c) || LK.includes(c) ? json(await structView(c)) : json({ error: "unknown coin" }, 400); }
        const x = await chartData(env, u); if (x) return json(x);
        return json({ error: "not found" }, 404);
      }
      if (u.pathname === "/" || u.pathname === "/setup") return new Response(PAGE, { headers: { "content-type": "text/html;charset=utf-8", "content-security-policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self' wss://advanced-trade-ws.coinbase.com; img-src 'self'; frame-src 'self'; worker-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'", ...SEC } });
      if (u.pathname === "/sw.js") return new Response(SW, { headers: { ...SEC, "content-type": "text/javascript;charset=utf-8" } });
      if (u.pathname === "/app.webmanifest") { const k = u.searchParams.get("k") || ""; return new Response(JSON.stringify(manifest(k.length <= 64 ? k : "")), { headers: { ...SEC, "content-type": "application/manifest+json" } }); }
      if (ART[u.pathname]) return new Response(Uint8Array.from(atob(ART[u.pathname][1]), (c) => c.charCodeAt(0)), { headers: { ...SEC, "content-type": ART[u.pathname][0], "cache-control": "public, max-age=604800" } });
      if (u.pathname === "/oshi-chart") { // no private data in this page itself: it's code only, and its data needs a crew code
        if (!botOf(env) || !members(env).length) return new Response("Not set up yet.", { status: 503, headers: SEC });
        const h = await cached("page", 60000, 3600000, async () => { const r = await botOf(env).fetch("https://bot/", lim(10000)); if (!r.ok) throw new Error("page " + r.status); return chartPage(await r.text()); });
        return new Response(h, { headers: { ...SEC, "x-frame-options": "SAMEORIGIN", "content-type": "text/html;charset=utf-8", "content-security-policy": "default-src 'none'; script-src 'unsafe-inline' https://unpkg.com https://cdn.jsdelivr.net; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self' wss://advanced-trade-ws.coinbase.com; base-uri 'none'; form-action 'none'; frame-ancestors 'self'" } });
      }
      return new Response("Not found", { status: 404, headers: SEC });
    } catch (e) { console.log("crew error", String(e)); return json({ error: "Can't reach the bot right now." }, 502); }
  },
};
