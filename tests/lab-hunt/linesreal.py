# linesreal.py <dir>   is there anything left in "bounce" and "break" after the close, and does it pay at Kalshi's real prices (fee included, one minute after the read)
import json,pickle,sys,math
import numpy as np
S=sys.argv[1];EV,CH=pickle.load(open(S+"/lines.pkl","rb"));fee=lambda p:.07*p*(1-p)
K={}
for c in("BTC","ETH","SOL","XRP"):
    A=np.array(json.load(open(f"{S}/m1_{c}.json")),float);K[c]=(A,{int(t):i for i,t in enumerate(A[:,0])})
print("== fair race from the close: 1.5 candles further the way it's reading vs 1.5 back (50% = coin flip)")
def race(e):
    A,ix=K[e[14]];i=ix[e[13]]+e[4];s=e[2];C=e[16];u=(A[ix[e[13]]-20:ix[e[13]],2]-A[ix[e[13]]-20:ix[e[13]],1]).mean();d=s if e[5]>=0 else -s
    for z in A[i+1:i+31]:
        up=((z[2] if d>0 else z[1])-C)*d/u;dn=(C-(z[1] if d>0 else z[2]))*d/u
        if up>=1.5 and dn>=1.5:return None
        if up>=1.5:return 1
        if dn>=1.5:return 0
R=[race(e) for e in EV]
def sh(n,f):
    o=[]
    for h in(0,1):
        X=[r for r,e in zip(R,EV) if r is not None and e[0]==h and f(e)];o.append(f"{np.mean(X)*100:.1f}% ({len(X)})")
    print(f"{n:46s} old {o[0]:16s} new {o[1]}")
for k in("15m","cf"):
    f=lambda g,k=k:(lambda e:e[1]==k and g(e))
    sh(k+" closed inside: bounce goes on",f(lambda e:e[5]<0));sh("   well inside (.5+)",f(lambda e:e[5]<-.5));sh("   3+ taps, inside .2+",f(lambda e:e[5]<-.2 and e[3]>=3));sh("   big volume 3x, inside .5+",f(lambda e:e[5]<-.5 and e[9]>3));sh("   against the hour trend, inside .5+",f(lambda e:e[5]<-.5 and e[8]<-3))
    sh(k+" closed past: break goes on",f(lambda e:e[5]>=0));sh("   well past (.7+)",f(lambda e:e[5]>=.7));sh("   big volume 3x, past .7+",f(lambda e:e[5]>=.7 and e[9]>3));sh("   strong push, past .3+",f(lambda e:e[5]>=.3 and e[7]>2.5))
print("== at Kalshi's real prices, last 21 days, cents per $1 contract, held to the end")
Q={}
for c in("BTC","ETH","SOL","XRP"):
    d=json.load(open(S+("/cheap.json" if c=="BTC" else f"/cheap_{c}.json")))
    for t,x,r in d["m"]:
        L={}
        for z in d["c"].get(t,[]):
            try:L[z["end_period_ts"]]=(float(z["yes_bid"].get("close_dollars") or z["yes_bid"]["close"]/100),float(z["yes_ask"].get("close_dollars") or z["yes_ask"]["close"]/100))
            except Exception:pass
        Q[(c,x-900)]=(L,1 if r=="yes" else 0)
def buy(c,T,sec,up):
    q=Q.get((c,T))
    if not q or T+sec not in q[0]:return None
    b,a=q[0][T+sec];p=a if up else 1-b
    if not .03<p<.97:return None
    return (q[1]==(1 if up else 0))-p-fee(p),p
def rep(n,X):
    X=[x for x in X if x]
    if len(X)<30:return print(f"{n:52s} only {len(X)}")
    v=np.array([x[0] for x in X])*100;h=len(v)//2;print(f"{n:52s} {len(v):5d} bets, won {np.mean([x[0]>0 for x in X])*100:.0f}% paid {np.mean([x[1] for x in X])*100:.0f}c  {v.mean():+.1f}c +/-{1.96*v.std()/math.sqrt(len(v)):.1f}  (halves {v[:h].mean():+.1f} / {v[h:].mean():+.1f})")
E2=sorted((e for e in EV if (e[14],e[13]) in Q),key=lambda e:e[13])
B=lambda f,way:[buy(e[14],e[13],(e[4]+2)*60,(e[2]>0)==(way>0)) for e in E2 if f(e)]
for k in("15m","cf"):
    rep(k+": closed inside, bet the bounce",B(lambda e:e[1]==k and e[5]<0,-1));rep("   well inside (.5+)",B(lambda e:e[1]==k and e[5]<-.5,-1));rep("   3+ taps",B(lambda e:e[1]==k and e[5]<-.2 and e[3]>=3,-1))
    rep(k+": closed past, bet the break",B(lambda e:e[1]==k and e[5]>=0,1));rep("   well past (.7+)",B(lambda e:e[1]==k and e[5]>=.7,1));rep("   well past, 3x volume",B(lambda e:e[1]==k and e[5]>=.7 and e[9]>3,1))
print("== the side in front, by how choppy the start was")
for m in(3,5):
    G={}
    for c in K:
        A,ix=K[c]
        for (cc,T),q in Q.items():
            if cc!=c or T not in ix:continue
            i=ix[T]
            if i<70 or i+15>=len(A) or A[i+14][0]!=T+840:continue
            tg=A[i-1,1:5].mean();u=(A[i-20:i,2]-A[i-20:i,1]).mean();z=A[i:i+m];s=(z[:,2]-z[:,1]).sum()
            if not s>0:continue
            G.setdefault("x",[]).append((T,c,abs(z[-1,4]-z[0,3])/s,abs(z[-1,4]-tg)/u,z[-1,4]>tg))
    X=sorted(G["x"])
    for n,f in(("all",lambda e:1),("straight >.5",lambda e:e[2]>.5),("in between",lambda e:.25<e[2]<=.5),("choppy <.25",lambda e:e[2]<=.25),("1+ candle away, straight",lambda e:e[3]>=1 and e[2]>.5),("1+ candle away, choppy",lambda e:e[3]>=1 and e[2]<=.25),("under 1 candle away",lambda e:e[3]<1)):
        rep(f"minute {m}, {n}",[buy(e[1],e[0],(m+1)*60,e[4]) for e in X if f(e)])
