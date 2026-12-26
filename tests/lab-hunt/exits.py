# exits.py <scratch>  do stop-losses / take-profits / letting wins run beat holding? Real 1-minute Kalshi quotes, fees both ways.
import json,sys,numpy as np,os
S=sys.argv[1]+"/";f=lambda v:float(v) if v not in(None,"") else np.nan
fee=lambda p:.07*p*(1-p);CO=["BTC","ETH","SOL","XRP"];Q={"old":[],"new":[]}
for per in Q:
    for c in CO:
        D=json.load(open(S+("old/" if per=="old" else "")+("cheap.json" if c=="BTC" else f"cheap_{c}.json")))
        for tk,x,res in D["m"]:
            C={k["end_period_ts"]:k for k in D["c"].get(tk,[])};a=np.full(16,np.nan);b=a.copy()
            for L in range(0,15):
                k=C.get(x-60*L)
                if k:a[L]=f(k["yes_ask"]["close_dollars"]);b[L]=f(k["yes_bid"]["close_dollars"])
            y=res=="yes";Q[per].append((x,a,b,y));Q[per].append((x,1-b,1-a,not y))
    print(per,"sides",len(Q[per]))
def run(rows,lo,hi,Lh,Ll,sl,tp,trail):
    G=[];X=[];W=[];pw=[];pl=[]
    for x,a,b,w in rows:
        for L in range(Lh,Ll-1,-1):
            if a[L]>=lo and a[L]<hi and a[L]-b[L]<=.04 and b[L]>.01:break
        else:continue
        p=a[L-1] if np.isfinite(a[L-1]) else np.nan   # pay the price one minute later: no perfect fills
        if not(p>.01 and p<.99):continue
        g=None;top=b[L-1]
        for M in range(L-2,0,-1):
            q=b[M]
            if not np.isfinite(q):continue
            top=max(top,q)
            if (sl and q<=p*(1-sl)) or (tp and q>=tp) or (trail and q<=top-trail):g=q-p-fee(p)-(fee(q) if q>0 else 0);break
        if g is None:g=(1. if w else 0.)-p-fee(p)
        G.append(g/p);X.append(x)
    if len(G)<100:return None
    G=np.array(G);X=np.array(X);u,i=np.unique(X,return_inverse=True);n=np.bincount(i);m=np.bincount(i,G);mu=G.mean();se=np.sqrt(((m-mu*n)**2).sum())/len(G)
    return len(G),mu*100,mu/se,(G>0).mean()*100,G[G>0].mean()*100,-G[G<=0].mean()*100
ex=[("hold",0,0,0),("stop 25%",.25,0,0),("stop 50%",.5,0,0),("cash at 90",0,.90,0),("cash at 95",0,.95,0),("stop 25% cash 95",.25,.95,0),("stop 50% cash 90",.5,.9,0),("trail 10c",0,0,.10),("trail 20c",0,0,.20)]
print("per $1 bet: profit in cents | won% | avg win / avg loss")
al=[]
for lo,hi in((.2,.35),(.35,.5),(.5,.6),(.6,.7),(.7,.8),(.8,.9)):
    for wn,(h,l) in(("7-3 min left",(8,4)),("12-8 min left",(13,9))):
        print(f"\nentry {lo*100:.0f}-{hi*100:.0f}c, {wn}")
        for nm,s,t,tr in ex:
            o=run(Q["old"],lo,hi,h,l,s,t,tr);n=run(Q["new"],lo,hi,h,l,s,t,tr)
            if o and n:al.append((o[1],n[1],o[2],n[2],lo,wn,nm));print(f"  {nm:18} OLD n{o[0]:5} {o[1]:+5.1f}c t{o[2]:+.1f} won{o[3]:3.0f}% +{o[4]:.0f}/-{o[5]:.0f} | NEW n{n[0]:5} {n[1]:+5.1f}c t{n[2]:+.1f} won{n[3]:3.0f}% +{n[4]:.0f}/-{n[5]:.0f}")
print("\nboth periods in profit:",[(z[4],z[5],z[6],round(z[0],1),round(z[1],1)) for z in al if z[0]>0 and z[1]>0],"of",len(al))
