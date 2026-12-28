# straight.py <m1 dir> <dir with old kalshi quotes> [newer dir]   the "straight start" rule, written down before looking at the old rounds:
# first 5 minutes, |close - open| / (sum of the five candle heights) > .5 -> buy the side in front a minute later, hold to the end
import json,sys,math,time
import numpy as np
S=sys.argv[1];fee=lambda p:.07*p*(1-p);CO=("BTC","ETH","SOL","XRP");K={}
for c in CO:
    A=np.array(json.load(open(f"{S}/m1_{c}.json")),float);K[c]=(A,{int(t):i for i,t in enumerate(A[:,0])})
def run(D,nm):
    X=[]
    for c in CO:
        d=json.load(open(D+("/cheap.json" if c=="BTC" else f"/cheap_{c}.json")));A,ix=K[c]
        for t,x,r in d["m"]:
            T=x-900;i=ix.get(T)
            if i is None or i<70 or i+15>=len(A) or A[i+14][0]!=T+840:continue
            tg=A[i-1,1:5].mean();u=(A[i-20:i,2]-A[i-20:i,1]).mean();Q={z["end_period_ts"]:z for z in d["c"].get(t,[])}
            for m in(3,4,5,6,7):
                z=A[i:i+m];s=(z[:,2]-z[:,1]).sum();q=Q.get(T+(m+1)*60)
                if not s>0 or not q:continue
                try:b,a=float(q["yes_bid"]["close_dollars"]),float(q["yes_ask"]["close_dollars"])
                except Exception:continue
                up=z[-1,4]>tg;p=a if up else 1-b
                if .03<p<.97:X.append((T,c,m,abs(z[-1,4]-z[0,3])/s,abs(z[-1,4]-tg)/u,p,(r=="yes")==up,up))
    X.sort();T=[x[0] for x in X];print("==",nm,time.strftime("%b %d",time.gmtime(T[0])),"-",time.strftime("%b %d",time.gmtime(T[-1])))
    def rep(n,f):
        Y=[x for x in X if f(x)];v=np.array([x[6]-x[5]-fee(x[5]) for x in Y])*100
        if len(v)<20:return print(f"{n:40s} {len(v)} only")
        # rounds at the same time move together, so the +/- is by round, not by bet
        G={}
        for x,y in zip(Y,v):G.setdefault(x[0],[]).append(y)
        g=np.array([sum(w) for w in G.values()]);se=math.sqrt((((g-v.mean()*np.array([len(w) for w in G.values()]))**2).sum()))/len(v);h=len(v)//2
        print(f"{n:40s} {len(v):5d} bets, won {np.mean([x[6] for x in Y])*100:.0f}% paid {np.mean([x[5] for x in Y])*100:.0f}c  {v.mean():+.1f}c +/-{1.96*se:.1f}  halves {v[:h].mean():+.1f} / {v[h:].mean():+.1f}")
    rep("THE RULE: minute 5, straight >.5",lambda x:x[2]==5 and x[3]>.5)
    for m in(3,4,5,6,7):
        rep(f"  minute {m} straight >.5",lambda x:x[2]==m and x[3]>.5);rep(f"  minute {m} .35-.5",lambda x:x[2]==m and .35<x[3]<=.5);rep(f"  minute {m} choppy <.25",lambda x:x[2]==m and x[3]<=.25);rep(f"  minute {m} very choppy <.1",lambda x:x[2]==m and x[3]<=.1)
    for c in CO:rep("  rule, "+c,lambda x:x[2]==5 and x[3]>.5 and x[1]==c)
    for a,b in((.0,.8),(.8,.9),(.9,.97)):rep(f"  rule, paid {a}-{b}",lambda x:x[2]==5 and x[3]>.5 and a<=x[5]<b)
run(sys.argv[2],"OLD ROUNDS, never looked at for this")
if len(sys.argv)>3:run(sys.argv[3],"the rounds it was found on")
