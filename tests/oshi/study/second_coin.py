# python3 -I second_coin.py <eth db.json> <oshi db.json> [count only calls after this unix time]
import json,random,datetime,sys
FROM=float(sys.argv[3]) if len(sys.argv)>3 else 0
fee=lambda p:.07*p*(1-p)
f=lambda t: datetime.datetime.fromtimestamp(t-18000,datetime.timezone.utc).strftime("%m-%d")
D={}
for h in("eth","oshi"):
    d=json.load(open(sys.argv[1 if h=="eth" else 2]))
    for t in (d.get("db") or d)["trades"]:
        if t.get("won") is None or t.get("test"): continue
        t["h"]=h; D.setdefault((h,t["closeAt"]),[]).append(t)
S=[]
for (h,c),v in D.items():
    v.sort(key=lambda t:t["ts"])
    for i,t in enumerate(v):
        t["lead"]=i>0 and any(x["side"]==t["side"] and x["ts"]<t["ts"] and x["coin"]!=t["coin"] for x in v[:i]); t["k"]=i; S.append(t)
# one row per market and side: the two bots share a brain, so the same call must not count twice
U={}
for t in sorted(S,key=lambda t:t["ts"]): 
    if t.get("bk"): U.setdefault((t["ticker"],t["side"]),t)
U=sorted((t for t in U.values() if t["ts"]>=FROM),key=lambda t:t["ts"])
def ret(t,hold):
    a=t["bk"]/100; s=None if hold else t.get("sell"); w=t["heldWon"] if hold and t.get("heldWon") is not None else t["won"]
    g=(s["bid"]/100-fee(s["bid"]/100)) if s else (1.0 if w else 0.0); return (g-a-fee(a))/(a+fee(a))
def show(n,X):
    if len(X)<5: print(n,"n",len(X)); return
    for hold in(False,True):
        r=[ret(t,hold) for t in X]; g={}
        for t,x in zip(X,r): g.setdefault(t["closeAt"],[]).append(x)
        R=list(g.values()); random.seed(1); B=[]
        for _ in range(4000):
            q=[x for v in random.choices(R,k=len(R)) for x in v]; B.append(sum(q)/len(q))
        B.sort(); w=sum(1 for t in X if (t["heldWon"] if t.get("heldWon") is not None else t["won"]))
        print(f"{n:34s} {'hold' if hold else 'her cash-out':12s} n={len(X):3d} rounds {len(R):3d} right side {100*w//len(X)}% avg price {sum(t['bk'] for t in X)/len(X):.0f}  per$1 {100*sum(r)/len(r):+.1f}  95% {100*B[100]:+.0f}..{100*B[3899]:+.0f}")
print(len(U),f(U[0]["ts"]),f(U[-1]["ts"])); show("everything",U); show("2nd coin, same side",[t for t in U if t["lead"]]); show("the rest",[t for t in U if not t["lead"]])
L=[t for t in U if t["lead"]]
q=sorted(t["ts"] for t in L); cut=[q[len(q)//3],q[2*len(q)//3]]
show(" lead: first third",[t for t in L if t["ts"]<cut[0]]); show(" lead: middle third",[t for t in L if cut[0]<=t["ts"]<cut[1]]); show(" lead: last third",[t for t in L if t["ts"]>=cut[1]])
show(" lead: DOWN",[t for t in L if t["side"]=="DOWN"]); show(" lead: UP",[t for t in L if t["side"]=="UP"]); show(" lead: real-price only",[t for t in L if t.get("rp")])
