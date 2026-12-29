// what's different on this Worker, on top of the crew app's Arena 2 page. [exact text, what goes there, how many times it must be found (1 if left out)]
export const PAGE=(js,css)=>[
['fetch("/api/"+p','fetch("/app/api/"+p'],
['ALL=[...COINS,"DOGE","NEAR","ZEC","BNB","HYPE","GOLD"]',"ALL=[...COINS]"],
['l.href="/arena2.webmanifest"','l.href="/app.webmanifest"'],
['history.replaceState(null,"","/arena2")','history.replaceState(null,"","/")'],
['src="/oshi-chart?a2=1"','src="/oshi-chart"'],
['<div id="qx"></div><div id="sx"></div>','<div id="qx"></div><div id="od"></div><div id="sx"></div>'],
['a2E=e.message==="setup"?2:1}','a2E=e.st===503?2:1;a2Why=e.message}'],
["let a2D=null,","let a2Why=\"\",a2D=null,"],
["Arena 2 isn\\'t connected to this Worker. The owner needs the service binding <b>ARENA2</b> pointing at Arena 2.</div>'","'+esc(a2Why)+'</div>'"],
["This app starts keeping a daily score once it\\'s installed. The first one shows up within 15 minutes.","The daily score starts now. The first one shows up within 15 minutes."],
['>Alerts aren\'t switched on yet</div><p class="sub">Only the owner needs to do this, once. The steps are in the <b>Lab</b> tab.</p><button data-t="lab">Open the Lab</button></div>','>Alerts need the database</div><p class="sub">This Worker has no D1 database named <b>DB</b> right now.</p></div>'],
["Almost there: the owner still needs to add the every-minute timer. It's the last step in the Lab tab.","The every-minute timer isn't running, so nothing gets sent. On this Worker: Settings, Triggers, Cron: <b>* * * * *</b>"],
["Object.keys(AN).filter(k=>k!==\"arena2\"||AL.kinds.includes(k)||(D&&D.arena2))","[\"arena2\",\"whale\"]"],
['"Arena 2 winners","Buys and cash-outs from Oshi Arena 2\'s proven strategies. Practice only. Quiet while none are proven"','"Arena 2\'s winners","When they buy and when they cash out. It sees prices a little late, so practice only. This can be a lot of alerts"'],
["I&&I.instant?'<b class=\"em\">Instant is on:</b> Oshi&#39;s own calls are sent the second she makes them. Arena 2&#39;s can take a minute, so check the price first.':",""],
["Calls can take a minute or two to reach you","The arena saves once a minute, so alerts can be up to a minute behind"],
["\nsetInterval(a2Poll,500);",()=>"\n"+js+"\nsetInterval(a2Poll,500);"],
// who leads, what the old list and the old warnings showed
["${dayCard()}${lastR()}${whaleCard()}","${dayCard()}${a2Lead()}${lastR()}${whaleCard()}"],
["+dayCard()+M+lastR()","+dayCard()+a2Lead()+M+lastR()"],
["${a2Line(c,D.coins[c]||{})}${m.map(","${a2Line(c,D.coins[c]||{})}${a2LeadC(c)}${m.map("],
["isn't answering Arena 2, so its trades are paused until it's back.","turned Arena 2 away on its last look${a2D.code?` (${esc(a2D.code)})`:\"\"}, so it skipped some coins. It tries again about every 15 seconds."],
['<b class="amt2 ${ud(t)}">${a2k(t)}</b></button>${y?"":','<span class="rt"><b class="amt2 ${ud(t)}">${a2k(t)}</b>${y?a2Sp(r[0],COINS[k]):""}</span></button>${y?"":'],
["h+=`<div class=\"g2 kp\"><div class=\"card\"><div class=\"cap\">Best on one coin</div>","if(k>=0)h+=a2KC(a2C);else h+=`<div class=\"g2 kp\"><div class=\"card\"><div class=\"cap\">Best on one coin</div>"],
["</tr>`}).join(\"\")}</table>`:\"\")","</tr>`}).join(\"\")}</table>${x.bn&&x.bn.length?`<p class=\"sub\">Benched: ${x.bn.map(y=>`<b>${y[0]}</b> ${esc(y[1])}`).join(\" · \")}</p>`:\"\"}`:\"\")"],
['<b class="amt2 ${ud(g[4])}">${usd(g[4])}</b></div></div>`)','<b class="amt2 ${ud(g[4])}">${usd(g[4])}</b></div>${g[7]&&g[7].length?`<div class="cc">${g[7].map(y=>`<span>${esc(y[0])} <b class="${ud(y[2])}">${a2k(y[2])}</b></span>`).join("")}</div>`:""}</div>`)'],
['<b class="amb">●</b> sells. The number is how many strategies did it that minute.','<b class="amb">●</b> early sells and what they made. The numbers on the arrows are how many strategies bought. Dotted lines: the likely range at the close.'],
["const [t,cl,y,n]=j.q[c],q=d.coins[c];if(!q)continue;","const [t,cl,y,n,tg]=j.q[c],q=d.coins[c];if(!q)continue;"],
["Object.assign(q,{ticker:t,closeAt:cl,yes:y,no:n})","Object.assign(q,{ticker:t,closeAt:cl,yes:y,no:n});if(tg!=null)q.target=tg"],
["</style></head>",()=>css+"\n</style></head>"],
].map(([a,b,n])=>[a,typeof b==="function"?b():b,n]);
export const CHART=add=>[
['shape:"arrowUp",text:"window"','shape:"arrowUp",text:"START"'],
["return F(x.href,{cache:\"no-store\"})","return F(location.origin+\"/app\"+x.pathname+x.search,{cache:\"no-store\"})"],
['COINS=["BTC","ETH","SOL","XRP","DOGE","NEAR","ZEC","BNB","HYPE","GOLD"]','COINS=["BTC","ETH","SOL","XRP"]'],
["<button>DOGE</button><button>NEAR</button><button>ZEC</button><button>BNB</button><button>HYPE</button><button>GOLD</button>",""],
["#rail{grid-template-columns:repeat(10,","#rail{grid-template-columns:repeat(4,"],
// early sells show what they made, like the old chart
["for(const [t,w,n] of X.L){","for(const [t,w,n,$] of X.L){"],["M.get(q)||{n:0,t};m.n+=n;","M.get(q)||{n:0,t,p:0};m.n+=n;m.p+=$||0;"],["if(p)p[1].n+=m.n;else","if(p){p[1].n+=m.n;p[1].p+=m.p}else"],
['size:.7,text:String(m.n)}','size:.7,text:(m.p<0?"-":"+")+"$"+Math.abs(m.p).toFixed(Math.abs(m.p)<10?1:0)}'],
["</script></body>","</script>"+add+"</body>"],
["F(\"/api/candles?coin=","F(\"/app/api/candles?coin=",2],["F(\"/api/ticks?coin=","F(\"/app/api/ticks?coin=",2],
];
export const SERVER=[
['cached("wh", 8000, 20000,','cached("wh", 20000, 60000,'], // whales: every 20 s is plenty here, the arena's own looks need Kalshi more
['title: "Alerts are on ✅", body: "Oshi\'s calls will show up here."','title: "Alerts are on ✅", body: "Arena 2\'s buys will show up here."'],
];
export const SW=[['d.title||"Oshi Crew"','d.title||"Oshi Arena 2"'],['icon:"/icon.png"','icon:"/arena2.png"']];
