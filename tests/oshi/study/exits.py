# python3 -I exits.py <eth db.json> <oshi db.json> [count only calls after this unix time]   ways to make wins bigger or losses smaller, on her own calls
import json,random,sys
FROM=float(sys.argv[3]) if len(sys.argv)>3 else 0
fee=lambda p:.07*p*(1-p); D={}
for h in("eth","oshi"):
    d=json.load(open(sys.argv[1 if h=="eth" else 2]))
    for t in (d.get("db") or d)["trades"]:
        if t.get("won") is None or t.get("test") or not t.get("bk"): continue
        D.setdefault((t["ticker"],t["side"]),t)
        if t.get("rp") and not D[(t["ticker"],t["side"])].get("rp"): D[(t["ticker"],t["side"])]=t
U=sorted((t for t in D.values() if t["ts"]>=FROM),key=lambda t:t["ts"]); mid=U[len(U)//2]["ts"]
def res(t): return 1.0 if (t["heldWon"] if t.get("heldWon") is not None else t["won"]) else 0.0
def net(b): b=max(1,b)/100; return b-fee(b)
def pol(t,cut=None,target=None,half=False,hold=False,late=None):
    """what one contract gives back. cut=(minute mark, bid at or under which you get out). target: take her cash-out only at this bid or better"""
    s=t.get("sell"); st=(t["closeAt"]-s["t"]) if s else None
    marks=[]
    if cut:
        for m,lim in cut:
            b=t.get({3:"b3",2:"b2",1:"b1"}[m])
            if b is not None and t["left"]>m*60+5 and b<=lim: marks.append((m*60,b-1))
    sell_at=None
    if s and not hold and (target is None or s["bid"]>=target): sell_at=(st,s["bid"])
    ev=sorted([(x,b,"c") for x,b in marks[:1]]+([(sell_at[0],sell_at[1],"s")] if sell_at else []),reverse=True)
    if not ev: return res(t)
    x,b,k=ev[0]
    if k=="s" and half: return .5*net(b)+.5*(pol(t,cut=cut,hold=True) if cut else res(t))
    return net(b)
def val(t,**k):
    a=t["bk"]/100; return (pol(t,**k)-a-fee(a))/(a+fee(a))
def ci(X,r):
    g={}
    for t,x in zip(X,r): g.setdefault(t["closeAt"],[]).append(x)
    R=[(sum(v),len(v)) for v in g.values()]; random.seed(2); B=[]
    for _ in range(1500):
        q=random.choices(R,k=len(R)); B.append(sum(a for a,_ in q)/sum(n for _,n in q))
    B.sort(); return 100*B[37],100*B[1462]
def show(n,X=None,**k):
    X=X or U; r=[val(t,**k) for t in X]; W=[x for x in r if x>0]; L=[x for x in r if x<=0]; a=ci(X,r); av=lambda z:100*sum(z)/max(1,len(z))
    A=[x for t,x in zip(X,r) if t["ts"]<mid]; B=[x for t,x in zip(X,r) if t["ts"]>=mid]; P=[x for t,x in zip(X,r) if t.get("rp")]
    print(f"{n:42s} n={len(X):3d} green {100*len(W)//len(r)}% win {av(W):+.0f} loss {av(L):+.0f} | per$1 {av(r):+.1f} ({a[0]:+.0f}..{a[1]:+.0f}) | halves {av(A):+.1f} {av(B):+.1f} | real-price {len(P)}: {av(P):+.1f}")
def tp(t,T):   # one fixed sell price, taken if a buyer ever reached it, else held to the end
    a=t["bk"]/100; x=t.get("xhi"); g=net(T) if x is not None and x>=T else res(t); return (g-a-fee(a))/(a+fee(a))
def line(n,f,X):
    r=[f(t) for t in X]; b=[val(t) for t in X]; df=[x-y for x,y in zip(r,b)]; a=ci(X,r); q=ci(X,df); W=[x for x in r if x>0]
    st=m=0
    for x in r: st=st+1 if x<=0 else 0; m=max(m,st)
    print(f"{n:30s} n={len(X)} green {100*len(W)//len(r)}% win {100*sum(W)/len(W):+.0f} per$1 {100*sum(r)/len(r):+.1f} ({a[0]:+.0f}..{a[1]:+.0f}) vs now {100*sum(df)/len(df):+.1f} ({q[0]:+.0f}..{q[1]:+.0f}) worst losing streak {m}")
P=[t for t in U if t.get("rp") and t.get("xhi") is not None]; A=[t for t in U if t.get("xhi") is not None]
for nm,X in(("ALL",A),("REAL PRICE ONLY",P)):
    print(nm); line("now",val,X); line("hold",lambda t:val(t,hold=True),X); line("her cash-out only at 80+",lambda t:val(t,target=80),X)
    for T in(75,80,85,90,95,97): line(f"sell at {T} when it gets there",lambda t,T=T:tp(t,T),X)
