# freshreal.py <scratch> <db...>  the same check at prices a person could really pay (Kalshi's price when that minute closed), her own trend rule on fresh candles
import json,sys,io,contextlib,os,math,numpy as np
A=sys.argv;S=A[1]+"/";H=os.path.dirname(os.path.abspath(__file__));src=open(H+"/replay.py").read();src=src[:src.index("def st(n,L,pay)")];fsrc=open(H+"/fresh.py").read()
pre=fsrc[:fsrc.index("for DB in")];ALL={}
def ex(r,cash=.9):
    a=r["aft"][0]
    for M in range(r["L"]-1,0,-1):
        q=r["q"].get(M)
        if cash and q and q[1]>=cash:return (q[1]-a-fee(a)-fee(q[1]))/a
    return ((1 if r["w"] else 0)-a-fee(a))/a
for DB in A[2:]:
    sys.argv=[A[0],A[1],S+DB]
    with contextlib.redirect_stdout(io.StringIO()):exec(src)
    RR=R;exec(pre.replace("from concurrent","from concurrent"));import concurrent.futures as F
    T2=[r["t"] for r in RR];lo=min(t["ts"] for t in T2)-1200;hi=max(t["ts"] for t in T2)+60;C={};J=[(c,a) for c in("BTC","ETH","SOL","XRP") for a in range(int(lo),int(hi),17400)]
    with F.ThreadPoolExecutor(4) as x:
        for (c,_),k0 in zip(J,x.map(lambda j:g(f"https://api.exchange.coinbase.com/products/{j[0]}-USD/candles?granularity=60&start={iso(j[1])}&end={iso(j[1]+17400)}"),J)):
            for k in k0:C[(c,k[0])]=k
    for r in RR:
        t=r["t"];m=int(t["ts"]//60*60);k=[C.get((t["coin"],m-60*i)) for i in range(8,0,-1)]
        if None in k or not t.get("target") or not(.02<r["aft"][0]<.98):continue
        ys=np.array([x[4] for x in k]);sl=np.polyfit(range(8),ys,1)[0];px=(k[-1][4]+C.get((t["coin"],m),k[-1])[3])/2;pr=px+sl*min(10,(t["closeAt"]-m)/60)*.6
        r["ag"]=(pr>=t["target"])==(t["side"]=="UP");r["sl"]=(sl>0)==(t["side"]=="UP");ALL.setdefault((t["ticker"],t["side"]),(DB,r))
    X=[r for r in RR if "ag" in r];print("==",DB,"replayed",len(X))
    def st(nm,L):
        if len(L)<12:print("  ",nm,len(L),"too few");return
        L.sort(key=lambda r:r["t"]["closeAt"]);G=np.array([ex(r) for r in L]);h=len(G)//2;print(f"  {nm:42} n{len(L):4} right {100*np.mean([r['w'] for r in L]):.0f}% paid {100*np.mean([r['aft'][0] for r in L]):.0f}c  REAL per $1 {100*G.mean():+5.1f}c +/-{196*G.std()/len(G)**.5:.0f}  halves {100*G[:h].mean():+.0f}/{100*G[h:].mean():+.0f}")
    def block(X):
        for n,f in(("Ultimate",lambda r:r["plus"]),("Classic",lambda r:not r["plus"]),("All",lambda r:1)):
            L=[r for r in X if f(r)];st(n+" as it was",L);st(n+" her trend rule, fresh, agrees",[r for r in L if r["ag"]]);st(n+" her trend rule, fresh, says no",[r for r in L if not r["ag"]]);st(n+" slope agrees",[r for r in L if r["sl"]]);st(n+" slope against",[r for r in L if not r["sl"]])
    block(X)
print("== BOTH, each round once");block([v[1] for v in ALL.values()])
