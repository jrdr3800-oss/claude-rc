# dips.py <scratch> <seconds> <old|live>  the app's Dips rule on hourly Kalshi markets from BEFORE the rule was made (made on Dec 19-25 data). 'live' = the hours the app was running, to check the replay against the app's own score. One buy per coin per hour, pays 1c over that minute's price (the app pays the price 3 seconds later), fees in; 'late' = pays the next minute's price instead.
import json,time,urllib.request,sys,os,math,collections,threading,numpy as np,concurrent.futures as F
MODE=sys.argv[3];P=sys.argv[1]+f"/dips3_{MODE.split(":")[0]}.jsonl";LIM=float(sys.argv[2]);T0=time.time();KA="https://api.elections.kalshi.com/trade-api/v2";f=lambda x:None if x in(None,"") else round(float(x)*100);lk=threading.Lock()
def get(u):
    for k in range(9):
        if time.time()-T0>LIM:return None
        try:return json.load(urllib.request.urlopen(urllib.request.Request(KA+u,headers={"user-agent":"check"}),timeout=25))
        except urllib.error.HTTPError as x:
            if x.code!=429:return {}
        except Exception:pass
        time.sleep(.5+k*.6)
    return None
have=set()
if os.path.exists(P):have={(r["c"],r["h"]) for r in map(json.loads,open(P))}
W=MODE.split(":") if ":" in MODE else None;end=int(W[2]) if W else 1797714000 if MODE=="old" else 1798434000   # Dec 19 21:00, where the data the rule came from starts. MODE "name:first hour:last hour" replays any other days
def one(a):
    c,h=a;e=f"KX{c}D-"+time.strftime("%y%b%d%H",time.gmtime(h-18000)).upper();j=get(f"/series/KX{c}D/events/{e}/candlesticks?start_ts={h-3600}&end_ts={h}&period_interval=1")
    if j is None:return
    B=[];K=sorted(zip(j.get("market_tickers",[]),j.get("market_candlesticks",[])),key=lambda z:float(z[0].rsplit("-T",1)[1]));C={t:list(x) for t,x in K}
    # Kalshi stops this download at 5,000 candles, so get the rest of the hour for the strikes near the price
    near=[i for i,(t,x) in enumerate(K) if any(3<(f((y.get("yes_ask") or {}).get("close_dollars")) or 0)<98 for y in x)]
    if near:
        T=[t for t,_ in K[max(0,near[0]-12):near[-1]+13]]
        for i in range(0,len(T),80):
            z=get(f"/markets/candlesticks?market_tickers={','.join(T[i:i+80])}&start_ts={h-3600}&end_ts={h}&period_interval=1")
            if z is None:return
            for m in z.get("markets",[]):C[m.get("market_ticker") or m.get("ticker")]=m["candlesticks"]
        C={t:C[t] for t in T}
    else:C={}
    for tk,cs in C.items():
        L={round((h-x["end_period_ts"])/60):(f((x.get("yes_ask") or {}).get("close_dollars")),f((x.get("yes_bid") or {}).get("close_dollars"))) for x in cs};L={m:v for m,v in L.items() if None not in v}
        for sd in("UP","DOWN"):
            q={m:(a,b) if sd=="UP" else (100-b,100-a) for m,(a,b) in L.items()};top=False
            for m in range(46,4,-1):
                if m not in q:continue
                a,b=q[m]
                if top and 55<=a<=75 and a-b<=4:B.append((m,tk,sd,a,q.get(m-1,(None,))[0]));break
                if b>=85:top=True
    B.sort(key=lambda x:-x[0]);w=None
    for m,tk,sd,a,p in B:
        r=((get(f"/markets/{tk}") or {}).get("market") or {}).get("result")
        if r in("yes","no"):w=dict(m=m,k=tk,sd=sd,a=a,p=p,w=(sd=="UP")==(r=="yes"));break
        if r is None:return
    with lk:open(P,"a").write(json.dumps(dict(c=c,h=h,ok=bool(j.get("market_tickers")),t=w))+"\n")
J=[(c,end-3600*i) for i in range(0,(int(W[2])-int(W[1]))//3600+1 if W else 24*12 if MODE=="old" else 76) for c in("BTC","ETH","SOL","XRP") if (c,end-3600*i) not in have]
with F.ThreadPoolExecutor(4) as x:list(x.map(one,J))
R=[json.loads(x) for x in open(P)];G=[r for r in R if r["ok"]];T=[r for r in G if r["t"]];fee=lambda p:7*p/100*(1-p/100)
def st(n,L,late=0):
    q=[(r["t"]["p"] if late else r["t"]["a"]+1,r["t"]["w"],r["h"]) for r in L if not late or r["t"]["p"] is not None and r["t"]["p"]<99]
    if len(q)<15:print(n,len(q),"too few");return
    g=np.array([(100 if w else 0)-p-fee(p) for p,w,_ in q]);h=np.array([x[2] for x in q]);u,i=np.unique(h,return_inverse=True);c=np.bincount(i);m=np.bincount(i,g);se=math.sqrt(((m-g.mean()*c)**2).sum())/len(g)
    print(f"{n:14} n{len(g):4} won {np.mean([x[1] for x in q])*100:4.1f}% paid {np.mean([x[0] for x in q]):.1f}c  {g.mean():+5.1f}c a contract +/-{1.96*se:4.1f} | 10 contracts {g.sum()/10:+.2f}")
print(MODE,"coin-hours",len(R),"with a market",len(G),"left",len(J)+len(have)-len(R),"|",time.strftime("%m-%d %H",time.gmtime(min(r["h"] for r in G))),"to",time.strftime("%m-%d %H",time.gmtime(max(r["h"] for r in G))))
st("ALL",T);st("ALL late",T,1);mid=sorted(r["h"] for r in T)[len(T)//2];st("older half",[r for r in T if r["h"]<mid]);st("newer half",[r for r in T if r["h"]>=mid])
for c in("BTC","ETH","SOL","XRP"):st(c,[r for r in T if r["c"]==c])
D=collections.defaultdict(float)
for r in T:D[time.strftime("%m-%d",time.gmtime(r["h"]))]+=((100 if r["t"]["w"] else 0)-r["t"]["a"]-1-fee(r["t"]["a"]+1))/10
print({k:round(v) for k,v in sorted(D.items())})
