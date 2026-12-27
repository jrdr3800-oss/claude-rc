# downonly.py <scratch> <db.json>  is DOWN better than UP? Oshi's calls at real prices, then every Kalshi round
import sys,io,contextlib,os,json,bisect
b=io.StringIO()
with contextlib.redirect_stdout(b):exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),"replay.py")).read())
R.sort(key=lambda r:r["t"]["closeAt"]);h=len(R)//2
def s(n,G,X=None):
    G=np.array(G)
    if len(G)<20:print(f"  {n:38} n{len(G)} too few");return
    if X is None:se=G.std()/len(G)**.5
    else:u,i=np.unique(X,return_inverse=True);c=np.bincount(i);m=np.bincount(i,G);se=np.sqrt(((m-G.mean()*c)**2).sum())/len(G)
    print(f"  {n:38} n{len(G):5} {G.mean()*100:+5.1f}c per $1 +/-{196*se:4.1f}")
pay=lambda r:((1 if r["w"] else 0)-r["aft"][0]-fee(r["aft"][0]))/r["aft"][0]
ok=lambda r:.01<r["aft"][0]<.99
print("Oshi's calls, real price, held")
for d in("UP","DOWN"):
    for nm,L in(("all",R),("early half",R[:h]),("late half",R[h:])):s(d+" "+nm,[pay(r) for r in L if r["t"]["side"]==d and ok(r)])
    print("   her paper score",d,round(sum(t["pnl"] for t in T if t["side"]==d),2),"on",sum(t["side"]==d for t in T))
print("every Kalshi round, buy with 7 min left, 40-90c, price one minute later")
for per,sub in(("OLD","old/"),("NEW","")):
    O={}
    for c in("BTC","ETH","SOL","XRP"):
        D=json.load(open(S+sub+("cheap.json" if c=="BTC" else f"cheap_{c}.json")));hc=json.load(open(S+sub+f"hc/{c}_60.json"));K={r[0]+60:r[4] for r in hc}
        for tk,x,res in D["m"]:
            C={k["end_period_ts"]:k for k in D["c"].get(tk,[])};k=C.get(x-420);n=C.get(x-360);p=[K.get(x-420-m*60) for m in(0,15,60,240)]
            if not k or not n:continue
            for d in("UP","DOWN"):
                q=lambda z:f(z["yes_ask"]["close_dollars"]) if d=="UP" else 1-f(z["yes_bid"]["close_dollars"])
                a,e=q(k),q(n)
                if not(.4<=a<=.9 and .02<e<.98):continue
                g=((1 if (d=="UP")==(res=="yes") else 0)-e-fee(e))/e;O.setdefault((d,"any time"),[]).append((g,x))
                for j,l in((1,"15m"),(2,"1h"),(3,"4h")):
                    if p[0] and p[j]:O.setdefault((d,l+(" falling" if p[0]<p[j] else " rising")),[]).append((g,x))
    print(per)
    for k in sorted(O):s(k[0]+", "+k[1],[v[0] for v in O[k]],[v[1] for v in O[k]])
