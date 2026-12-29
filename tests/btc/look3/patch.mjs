// 3.0's page, on top of what patch.mjs already changed. [exact text there, what goes in]. Each must be there exactly once
export const PAGE3=[
["const line=(S,k,al)=>","let line=(S,k,al)=>"],
["let SPK={},spT=0;","let SPK={},SPK5={},spT=0;"],
["try{SPK=(await api(\"sparks\")).c||{}}","try{const j=await api(\"sparks\");SPK=j.c||{};SPK5=j.k||{}}"],
["${SPK[c]?line(q.spot!=null?[...SPK[c],q.spot]:SPK[c],d!=null&&d<0?\"r\":\"\",c+\" over the last hour\"):\"\"}","${mini(c,q)}"],
["if(T&&T.spark){const S=[...T.spark];if(q.spot!=null)S.push(q.spot);const a=Math.min(...S),b=Math.max(...S)-a||1;sp=line(S,d!=null&&d<0?\"r\":\"\",c+\" over the last hour\")}","sp=mini(c,q);"],
["function morph(a,b){","function morph(a,b){if(a.dataset&&a.dataset.keep&&b.dataset&&a.dataset.keep===b.dataset.keep)return;"],
["if(q&&+t.price>0){q.spot=+t.price;q.sT=Date.now()}","if(q&&+t.price>0){q.spot=+t.price;q.sT=Date.now();s3Tick(c,q.spot)}"],
// how far the coin is from the target is counted the way Kalshi counts it: Coinbase's price plus the usual gap to Kalshi's own coin price
["q.spot=o[c][1];q.sT=Date.now();","q.spot=o[c][0];q.bs=o[c][1]-o[c][0];q.sT=Date.now();"],
["D=j;okAt=Date.now();err=null;voice()","bsCalm(j);D=j;okAt=Date.now();err=null;voice()"],
["d=(q.spot-q.target)/q.target*100;if(left>11","d=(q.spot+(q.bs||0)-q.target)/q.target*100;if(left>11"],
["left=ov?900-now()%900:q.closeAt-now(),d=q.spot!=null&&q.target!=null?q.spot-q.target:null","left=ov?900-now()%900:q.closeAt-now(),d=kd(q)"],
["left=q.closeAt?q.closeAt-now():0,d=q.spot!=null&&q.target!=null?q.spot-q.target:null","left=q.closeAt?q.closeAt-now():0,d=kd(q)"],
["d=q.spot!=null&&q.target!=null?Math.abs(q.spot-q.target):null,u=r&&r.u","d=kd(q)==null?null:Math.abs(kd(q)),u=r&&r.u"],
["target:null,yes:undefined,no:undefined};const d=q.spot!=null&&q.target!=null?q.spot-q.target:null","target:null,yes:undefined,no:undefined};const d=kd(q)"],
["px=(c,v)=>v==null?\"—\":\"$\"+Number(v).toFixed(c===\"DOGE\"?5:c===\"XRP\"||c===\"NEAR\"||c===\"HYPE\"?4:c===\"SOL\"?3:2),mm=","px=(c,v)=>{if(v==null)return\"—\";const s=Number(v).toFixed(c===\"XRP\"?4:c===\"SOL\"?3:2);return\"$\"+(v>=1000?s.replace(/^\\d+/,x=>x.replace(/\\B(?=(\\d{3})+$)/g,\",\")):s)},mm="],
[":\"\"}>${s} <b>${ct(v)}</b>",":\"\"}${v!==undefined&&!v?' class=\"ns\"':\"\"}>${s} <b>${ct(v)}</b>"],
["<b class=\"${d>=0?\"up\":\"dn\"}\">${px(c,Math.abs(d))} ${d>=0?\"above\":\"below\"}</b> target ${px(c,q.target)}`}</div></div>${mini","<b class=\"${d>=0?\"up\":\"dn\"}\">${d>=0?\"▲\":\"▼\"} ${px(c,Math.abs(d))} ${d>=0?\"above\":\"below\"}</b><br>target ${px(c,q.target)}`}</div></div>${mini"],
["<meta name=\"apple-mobile-web-app-status-bar-style\" content=\"black-translucent\">","<meta name=\"apple-mobile-web-app-status-bar-style\" content=\"default\">"],
// 3.0 trades at live prices, and "proven" takes much more than it used to
["y[5]!=null&&y[5]!==\"F\"?y[5]+\"/30\":a2S","y[5]!=null&&y[5]!==\"F\"?trN(y[5]):a2S"],
["` · trial ${y[5]}/30`","` · trial ${trN(y[5])}`"],
["<b>PROVEN</b> here means it was a top 3 on that coin and kept winning over 30 fresh trades. That's on Arena 2's own delayed prices, so it is <b>not</b> proof it would make real money.","<b>PROVEN</b> means it was a top 3 on that coin, then stayed clearly ahead over ${pN()} fresh trades and 200 in all, at live order book prices with fees. It's still practice money, so start small if you ever copy one."],
["on prices that run behind. Real buyers usually paid more.","at live order book prices, fees in. Most of the 500 are supposed to lose. Only the proven ones matter."],
["It sees prices a little late, so its profit is <b>not</b> what real money would make. This page can't place orders.","It buys and sells at live order book prices, a second after it decides, but no real money moves. This page can't place orders."],
["Everything here is paper, on prices that run behind Kalshi's. Losing strategies get retired","Everything here is paper, at Kalshi's live order book prices with fees in. ${a.fills!=null?`So far ${a2n(a.fills)} orders went through and ${a2n(a.miss||0)} missed because the price was gone. `:\"\"}The scores started over at $0 with version 3.0, because the old ones came from prices that ran behind. The old ones are saved. Losing strategies get retired"],
["When they buy and when they cash out. It sees prices a little late, so practice only. This can be a lot of alerts","When a proven one buys and when it cashes out, at live order book prices. It stays quiet until one has proven itself. Practice only"],
["The arena saves once a minute, so alerts can be up to a minute behind","They go out seconds after the buy"],
["When its winners buy and when they cash out. That's a lot of alerts, and it's practice only.","When a proven strategy buys and when it cashes out. It stays quiet until one has proven itself."],
];
// old colors to new, for what comes from the older pages
export const C3={"#0b0705":"#d9ccff","#17100b":"#1b0f3b","#231811":"#2e1f5e","#3a281b":"#3d2d73","#fff4e4":"#ffffff","#cdb89f":"#cbbdf5","#a8927a":"#a898dc","#45db82":"#5df2a8","#ff5f50":"#ff5d73","#ffcb45":"#ffd86b","#ff9a3d":"#cbbdf5","#f47a1c":"#5df2a8","#ff7a1a":"#8e6bff","#4c3524":"#47368a","#c4302b":"#e0263c","#1c120b":"#1b0f3b","#130c07":"#1b0f3b","#ffb066":"#cbbdf5","#3b291c":"#3d2d73","#74401a":"#47368a","#ffb02e":"#8e6bff","#d9381e":"#e0263c","#ff5a1f":"#e0263c","#100906":"#1b0f3b","#130c08":"#1b0f3b","#a3241b":"#c2203a","#7a4520":"#5a46a0","#f0503f":"#ff5d73","#4a1810":"#47368a","#3a1c0a":"#33235f","#0e0805":"#130a2c","#2a160a":"#33235f","#6b4a30":"#5a46a0","#1f150e":"#2e1f5e","#fff0da":"#ffffff","#c6ae92":"#cbbdf5","#120b07":"#1b0f3b","#22100b":"#1b0f3b","rgba(244,106,24":"rgba(142,107,255","rgba(41,28,19":"rgba(27,15,59","rgba(20,13,9":"rgba(27,15,59","rgba(96,46,14":"rgba(46,31,94","rgba(190,92,16":"rgba(46,31,94","rgba(160,40,24":"rgba(46,31,94","rgba(255,190,130":"rgba(203,189,245","rgba(255,150,70":"rgba(93,242,168","rgba(255,176,102":"rgba(93,242,168","rgba(15,9,6":"rgba(27,15,59"};
export const paint=(h,C)=>{const X=new RegExp(Object.keys(C).map(k=>k.replace(/[()#]/g,"\\$&")).join("|"),"gi");return h.replace(X,m=>C[m.toLowerCase()]||m)};
// ---- the chart. It's the crew's finished 4.0 chart (gliding live candle on its own small layer, names in the empty strip), drawn flat and in this page's colors
export const K3={"#0a141c":"#d9ccff","#10212d":"#cfc0fd","#18303f":"#c5b4fa","#1e3646":"#b9a6f2","#22404f":"#b9a6f2","#2b4a5c":"#b9a6f2","#ffffff":"#1b0f3b","#a9c0cd":"#46357f","#8aa7b7":"#5a4a94","#2ee6a6":"#075f3c","#ff5a6b":"#b3102e","#ffd23f":"#6b3e00","#a9dcf5":"#1b0f3b","#24465a":"#1b0f3b","#e4f5ff":"#fefefe","#ff97a2":"#b3102e","#7df0c8":"#075f3c","#b52c3e":"#b3102e","#1aa577":"#075f3c","rgba(24,48,63":"rgba(197,180,250","rgba(150,190,215":"rgba(27,15,59"};
export const CHARTJS=[
['FN=\'Sora,-apple-system,Inter,Roboto,sans-serif\'','FN=\'Brico,-apple-system,Inter,Roboto,sans-serif\''],
['const BG="#0a141c",U3=["#2ee6a6","#1aa577","#9dfbd9"],D3=["#ff5a6b","#b52c3e","#ffb3bb"],YL="#ffd23f",ICE="#a9dcf5";','const BG="#d9ccff",INK="#1b0f3b",U3=["#ffffff","#ffffff","#ffffff"],D3=[INK,INK,INK],YL=INK,ICE="#3c2c78",UP="#0a8a56",DN="#e0263c";'],
['d:bs<5?0:Math.min(10,bs*.27)','d:0'],
['fh=Math.round(H*.15);g.drawImage(floor(W,H,fh,r),0,H-fh,W,fh);','fh=0;'],
['g.strokeStyle="#3a5566";g.lineWidth=1;g.setLineDash([2,4]);','g.strokeStyle="rgba(27,15,59,.45)";g.lineWidth=1.5;g.setLineDash([2,4]);'],
['const d=14;g.fillStyle="rgba(255,210,63,.17)";g.beginPath();g.moveTo(0,y);g.lineTo(d,y-d);g.lineTo(W,y-d);g.lineTo(W,y);g.fill();g.fillStyle=YL;g.fillRect(0,Math.round(y)-1,W,2)','g.strokeStyle=INK;g.lineWidth=2.5;g.setLineDash([9,6]);g.beginPath();g.moveTo(0,Math.round(y));g.lineTo(W,Math.round(y));g.stroke();g.setLineDash([])'],
['c:"#ff97a2",d:1','c:"#b3102e",d:1'],['c:"#7df0c8",d:1','c:"#075f3c",d:1'],['c:"#9fb6c4",d:1','c:"#6d5aa8",d:1'],
["id===\"t\"){o={...o,color:YL,w:1,style:2,title:\"\",axisLabelVisible:true};const x=l0(id,p,o),z=CHT.pl.t;if(z)try{z.l.applyOptions({lineVisible:false})}","id===\"t\"){o={...o,color:YL,w:1,style:2,title:\"\",axisLabelVisible:true};const x=l0(id,p,o),z=CHT.pl.t;if(z)try{z.l.applyOptions({lineVisible:false,axisLabelTextColor:\"#fefefe\"})}"],
['if(o&&o.color)TC=/^#(ff|f)/i.test(o.color)?D3[0]:U3[0]','TC="#6a4be0"'],
['g.strokeStyle=s.d>0?U3[0]:D3[0];g.lineWidth=2;','g.strokeStyle=s.d>0?UP:DN;g.lineWidth=2.5;'],
['g.strokeStyle="rgba(255,255,255,.55)"','g.strokeStyle="rgba(27,15,59,.6)"'],
['g.fillStyle="#fff";g.fillRect(PW,y-10,TW-PW-1,20);g.fillStyle=BG;g.font="600 11.5px "+FN;','g.fillStyle="#fff";g.fillRect(PW,y-10,TW-PW-1,20);g.fillStyle=INK;g.font="700 11.5px "+FN;'],
['bg:YL,c:"#1c1500"','bg:YL,c:"#fff"'],['s:"Gap",c:"#a9c0cd"','s:"Gap",c:"#46357f"'],
['{...o,color:"#ffffff",style:3}','{...o,color:INK,style:3}'],
['const s0=chStyle;chStyle=function(){s0();theme()}','const s0=chStyle;chStyle=function(){s0();theme()};window.__l3=1'],
['try{CHT.c.applyOptions({rightPriceScale:{borderVisible:false,scaleMargins:{top:.11,bottom:.17}','try{CHT.c.applyOptions({layout:{textColor:"#46357f",fontFamily:FN},crosshair:{vertLine:{color:"#5a4a94",labelBackgroundColor:INK},horzLine:{color:"#5a4a94",labelBackgroundColor:INK}},rightPriceScale:{borderVisible:false,scaleMargins:{top:.11,bottom:.15}'],
];
