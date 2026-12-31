# stopwins.py <db.json> [now-unix]   stop her own buys after N wins, until 9:00 ET. Compared with not stopping: same calls, $1 each, $3 loss limit, 5 trades a day, no SOL (what real money takes)
import json,sys,random
from datetime import datetime,timedelta,timezone
d=json.load(open(sys.argv[1])); d=d.get("db") or d; fee=lambda p:.07*p*(1-p); et=lambda t:datetime.fromtimestamp(t,timezone.utc)-timedelta(hours=5)
def r1(t):
    a=t["ask"]/100;c=a+fee(a);s=t.get("sell");return ((s["bid"]/100-fee(s["bid"]/100) if s else float(t["won"]))-c)/c
def end(t): return t["sell"]["t"] if t.get("sell") else t["closeAt"]+20
def run(T,N):
    took=[]
    for t in T:
        D=et(t["ts"]).date(); S=(et(t["ts"])-timedelta(hours=9)).date(); done=[x for x in took if end(x)<=t["ts"]]
        A=[x for x in took if et(x["ts"]).date()==D]; 
        if len(A)>=5 or sum(r1(x) for x in done if et(end(x)).date()==D)<=-3: continue
        if N and sum(1 for x in done if (et(end(x))-timedelta(hours=9)).date()==S and r1(x)>0)>=N: continue
        took.append(t)
    G={}
    for t in took: G.setdefault((et(t["ts"])-timedelta(hours=9)).date(),[]).append(r1(t))
    return took,G
for nm,f in(("Ultimate, real-price calls",lambda t:t.get("rp") and t["tier"]!="classic"),("Ultimate, every call",lambda t:t["tier"]!="classic"),("every real-price call",lambda t:t.get("rp"))):
    T=sorted([t for t in d["trades"] if t.get("won") is not None and not t.get("test") and t["coin"]!="SOL" and f(t)],key=lambda t:t["ts"]); print(nm,len(T))
    for N in(0,1,2,3):
        k,G=run(T,N); v=[sum(x) for x in G.values()]; n=len(k); print(f"   {'no stop' if not N else 'stop at '+str(N)+' wins':14s} trades {n:3d}  days {len(v):2d}  green days {sum(x>0 for x in v)}  total ${sum(v):+.2f}  per $1 {100*sum(v)/max(1,n):+.1f}c  worst day ${min(v):+.2f}")
