import json,math,time,itertools,sys
import numpy as np
S=sys.argv[1]+"/";T0=time.time();CO=["BTC","ETH","SOL","XRP"];R=[]
Phi=np.vectorize(lambda x:.5*(1+math.erf(x/math.sqrt(2))))
f=lambda v:float(v) if v not in(None,"") else np.nan
for ci,c in enumerate(CO):
    D=json.load(open(S+("cheap.json" if c=="BTC" else f"cheap_{c}.json")));K={r[0]+60:r for r in json.load(open(S+f"hc/{c}_60.json"))} # keyed by candle END
    for tk,x,res in D["m"]:
        C={k["end_period_ts"]:k for k in D["c"].get(tk,[])};o=K.get(x-900)
        if not o:continue
        strike=(o[3]+o[4])/2;y=1. if res=="yes" else 0.
        for L in range(1,15):
            t=x-60*L;k=C.get(t);n=C.get(t+60);h=[K.get(t-60*i) for i in range(31)]
            if not k or not n or any(q is None for q in h):continue
            cl=np.array([q[4] for q in h]);r=np.diff(np.log(cl[::-1]));sg=max(r.std(),1e-5)
            R.append((ci,x,L,f(k["yes_ask"]["close_dollars"]),f(k["yes_bid"]["close_dollars"]),f(n["yes_ask"]["close_dollars"]),f(n["yes_bid"]["close_dollars"]),f(n["price"].get("low_dollars")),f(n["price"].get("high_dollars")),y,math.log(cl[0]/strike)/(sg*math.sqrt(max(L-.67,.25))),(r[-1])/sg,r[-3:].sum()/sg/1.73,r[-10:].sum()/sg/3.16,sg,f(k.get("volume_fp") or 0)))
A=np.array(R);print("rows",len(A),"rounds",len(set(A[:,1])),round(time.time()-T0,1),"s")
ci,x,L,ya,yb,ya2,yb2,lo,hi,y,z,m1,m3,m10,sg,vol=A.T
days=x;cut=np.quantile(np.unique(x),.6);tr=x<=cut
# both sides as rows
def side(up):
    if up:return dict(a=ya,b=yb,a2=ya2,fl=lo<yb-1e-9,w=y,z=z,m1=m1,m3=m3,m10=m10)
    return dict(a=1-yb,b=1-ya,a2=1-yb2,fl=(1-hi)<(1-ya)-1e-9,w=1-y,z=-z,m1=-m1,m3=-m3,m10=-m10)
U,V=side(1),side(0);B={k:np.concatenate([U[k],V[k]]) for k in U};X=np.tile(x,2);CI=np.tile(ci,2);LL=np.tile(L,2);TR=np.tile(tr,2);SG=np.tile(sg,2)
# model: probability from distance, time and wiggle, fitted on the older part only (logistic)
F=np.stack([np.ones(len(X)),B["z"],B["z"]**3/10,B["m3"],B["m10"]],1).clip(-20,20);w=np.zeros(5)
for _ in range(0):
    p=1/(1+np.exp(-(F[TR]@w).clip(-30,30)));H=(F[TR]*(p*(1-p))[:,None]).T@F[TR]+1e-6*np.eye(5);w+=np.linalg.solve(H,F[TR].T@(B["w"][TR]-p))
P=1/(1+np.exp(-(F@w).clip(-30,30)));mid=(B["a"]+B["b"])/2;ok=(B["a"]>.02)&(B["b"]>.01)&(B["a"]<.99)&(B["a"]-B["b"]<=.04)
br=lambda p,q:np.mean((p-B["w"])[q]**2);te=~TR&ok;print("model error",br(P,te).round(4),"Kalshi price error",br(mid,te).round(4),"(lower = better, newer rounds)")
fee=lambda p:.07*p*(1-p)
pay={"take now":(B["a"],np.ones(len(X),bool),1),"take 1 min late":(B["a2"],np.ones(len(X),bool),1),"wait in book":(B["b"],B["fl"],0)}
conds={"any":np.ones(len(X),bool),"moving my way":B["m3"]>.8,"moving against":B["m3"]<-.8,"trend my way":B["m10"]>.8,"trend against":B["m10"]<-.8,"ahead of target":B["z"]>0,"behind target":B["z"]<0,"model+3":P-B["a"]>.03,"model+6":P-B["a"]>.06,"model+10":P-B["a"]>.10,"model agrees":np.abs(P-mid)<.02}
def score(q,price,fl,fe,part):
    s=np.where(q&fl&part&np.isfinite(price)&(price>.01)&(price<.99))[0]
    if len(s)<60:return None
    key=X[s]*10+CI[s];o=np.lexsort((-LL[s],key));s=s[o];_,i=np.unique(key[o],return_index=True);s=s[i]  # first chance in each round only
    g=B["w"][s]-price[s]-(fee(price[s]) if fe else 0);u,inv=np.unique(X[s],return_inverse=True);n=np.bincount(inv);m=np.bincount(inv,g) # coins in the same round move together
    if len(u)<40:return None
    mean=g.mean();se=math.sqrt(((m-mean*n)**2).sum())/len(g);return len(g),mean*100,mean/max(se,1e-9),B["w"][s].mean()*100,price[s].mean()*100

ALL=np.ones(len(X),bool);rn=lambda q,co=None:q&ok&((CI==co) if co is not None else True)
bt=lambda a,b,l,h:(B["a"]>=a)&(B["a"]<b)&(LL>=l)&(LL<=h)
R0={"H1 90-97c, 1-2 min, coin moving my way":(rn(bt(.9,.97,1,2)&(B["m3"]>.8)),"take now"),
"H2 65-80c, 3-5 min, trend my way":(rn(bt(.65,.8,3,5)&(B["m10"]>.8)),"take now"),
"H3 65-80c, 6-9 min, trend my way, BTC":(rn(bt(.65,.8,6,9)&(B["m10"]>.8),0),"take now"),
"H4 35-50c, 6-9 min, moving against, BTC, wait in book":(rn(bt(.35,.5,6,9)&(B["m3"]<-.8),0),"wait in book"),
"compare: 90-97c, 1-2 min, no filter":(rn(bt(.9,.97,1,2)),"take now")}
for n,(q,k) in R0.items():
    pr,fl,fe=pay[k]
    for lab,part in(("all",ALL),("1st third",X<=np.quantile(x,1/3)),("2nd third",(X>np.quantile(x,1/3))&(X<=np.quantile(x,2/3))),("3rd third",X>np.quantile(x,2/3))):
        b=score(q,pr,fl,fe,part);print(f"{n:<54}{lab:<10}",f"n{b[0]:>5} {b[1]:+.2f}c t{b[2]:+.1f} won {b[3]:.1f}% paid {b[4]:.1f}" if b else "too few")
q=R0["H1 90-97c, 1-2 min, coin moving my way"][0]
print("H1 by coin",{CO[i]:(lambda b:b and (b[0],round(b[1],1),round(b[2],1)))(score(q&(CI==i),*pay["take now"],ALL)) for i in range(4)})
print("H1 nearby settings:")
for a,b in((.85,.92),(.88,.95),(.9,.97),(.92,.98)):
    for mm in(.4,.8,1.2):
        z=score(ok&bt(a,b,1,2)&(B["m3"]>mm),*pay["take now"],ALL);print(f"  {a:.2f}-{b:.2f} move>{mm}:",z and f"n{z[0]} {z[1]:+.1f}c t{z[2]:+.1f}")
print("H1 only 2 min left:",score(q&(LL==2),*pay["take now"],ALL),"| 1 min left:",score(q&(LL==1),*pay["take now"],ALL))
print("H1 filled a minute later (2 min left only):",score(q&(LL==2),*pay["take 1 min late"],ALL))
