import json,sys,math
from datetime import datetime
from zoneinfo import ZoneInfo
import numpy as np
S=sys.argv[1];NY=ZoneInfo("America/New_York");T=[]
for c in ("BTC","ETH","SOL","XRP"):
    K=[r for r in json.load(open(f"{S}/{c}.json"))];days={}
    for r in K:
        d=datetime.fromtimestamp(r[0],NY);days.setdefault(d.date(),[]).append((d.hour,r))
    C={r[0]:r for r in K}
    for d,L in days.items():
        A=[r for h,r in L if h<4];B=[r for h,r in L if h>=4]
        if len(A)<40 or len(B)<200:continue
        hi=max(r[2] for r in A);lo=min(r[1] for r in A);out=0;ext=None;n=0;i=0
        while i<len(B):
            r=B[i]
            if not out:
                if r[4]>hi:out,ext=1,r[2]
                elif r[4]<lo:out,ext=-1,r[1]
            else:
                ext=max(ext,r[2]) if out>0 else min(ext,r[1])
                if r[4]>hi:
                    if out<0:out,ext=1,r[2]
                elif r[4]<lo:
                    if out>0:out,ext=-1,r[1]
                else: # closed back inside
                    s=-out;e=r[4];risk=abs(e-ext);n+=1
                    if risk/e>2e-4:
                        res={}
                        for nm,tp in(("other line",lo if s<0 else hi),("2x risk",e+s*2*risk)):
                            rr=s*(tp-e)/risk;v=None
                            for q in B[i+1:]:
                                if (q[1]<=ext if s>0 else q[2]>=ext):v=-1.;break
                                if (q[2]>=tp if s>0 else q[1]<=tp):v=rr;break
                            if v is None:v=s*(B[-1][4]-e)/risk;tag=0
                            else:tag=1
                            res[nm]=(v,rr,tag)
                        f=C.get(r[0]+900);T.append(dict(c=c,d=str(d),t=r[0],n=n,s=s,e=e,x=ext,hi=hi,lo=lo,risk=risk/e,k=None if not f else s*(f[4]-e)/e,**{"r":res}))
                    out=0
            i+=1
def st(v,dd):
    v=np.array(v);u,j=np.unique(dd,return_inverse=True);m=np.bincount(j,v-v.mean());return v.mean(),v.mean()/math.sqrt((m**2).sum())*len(v)
for lab,q in(("every fakeout",T),("first of the day only",[t for t in T if t["n"]==1])):
    print(lab,len(q),"setups on",len({t["d"] for t in q}),"days")
    for nm in("other line","2x risk"):
        v=[t["r"][nm][0] for t in q];m,z=st(v,[t["d"] for t in q])
        cost=np.mean([.001/t["risk"] for t in q]) # 0.1% round trip
        print(f"  target {nm}: hit target {np.mean([t['r'][nm][2]==1 and t['r'][nm][0]>0 for t in q])*100:.0f}% stopped {np.mean([t['r'][nm][0]==-1 for t in q])*100:.0f}% avg {m:+.3f} R (t {z:+.1f}) no fees; reward/risk avg {np.mean([t['r'][nm][1] for t in q]):.1f}; 0.1% cost = {cost:.2f} R")
    k=[t["k"] for t in q if t["k"] not in(None,0)];print(f"  15 min later moved the bounce way: {np.mean([a>0 for a in k])*100:.1f}% of {len(k)}")
json.dump(T,open(f"{S}/T.json","w"))
print([ (t["c"],t["d"],t["n"],t["s"],round(t["r"]["other line"][0],1)) for t in T if t["c"]=="BTC"][-14:])
