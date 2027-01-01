# true index (what both apps settle on) against Kalshi's price, 14 days, first half tunes, second half judges
import json,numpy as np,math
rng=np.random.default_rng(1);km=json.load(open('../road/km.json'));kc={o['tk']:o for o in json.load(open('../road/kc.json'))}
IX={c:{int(k):v for k,v in m.items()} for c,m in json.load(open('idx1m.json')).items()}
lg=lambda p:np.log(p/(1-p));sg=lambda x:1/(1+np.exp(-np.clip(x,-30,30)));cdf=lambda x:.5*(1+np.vectorize(math.erf)(x/math.sqrt(2)));R=[]
for tk,(c,w,K,E,res) in km.items():
    if tk not in kc or not K or c not in IX:continue
    A=IX[c];q={x[0]:x for x in kc[tk]['k']}
    try:cl=np.array([A[w-60*i][3] for i in range(121,-15,-1)],float)
    except KeyError:continue
    for L in(10,8,7,6,5,4,3,2,1):
        t=w+900-60*L;k=q.get(t)
        if not k:continue
        bid,ask=k[1],k[2]
        if not(0.02<=bid<ask<=0.98) or ask-bid>.05:continue
        i=121+(15-L)-1;h=cl[:i+1];r=np.diff(np.log(h));x=h[-1];tau=math.sqrt(max(L-2/3,1/3));d=math.log(x/K)
        s={m:math.sqrt((r[-m:]**2).mean())+1e-7 for m in(5,10,30,60,120)}
        R.append(dict(c=c,w=w,L=L,y=res=='yes',bid=bid,ask=ask,d=d,tau=tau,m1=r[-1]/s[60],m3=r[-3:].sum()/s[60]/1.73,vr=math.log(s[10]/s[60]),**{f's{m}':v for m,v in s.items()}))
D={k:np.array([r[k] for r in R]) for k in R[0]};N=len(R);mid=(D['bid']+D['ask'])/2;off=lg(mid);y=D['y'].astype(float);ws=np.unique(D['w']);half=ws[len(ws)//2];tr=D['w']<half;te=~tr
print('round times',len(ws),'looks',N)
ll=lambda p:-(y*np.log(p)+(1-y)*np.log(1-p));fee=lambda p:.07*p*(1-p);clip=lambda p:np.clip(p,.01,.99)
def boot(v,w,n=800):
    u,i=np.unique(w,return_inverse=True);s=np.bincount(i,v);c=np.bincount(i);I=rng.integers(0,len(u),(n,len(u)));m=s[I].sum(1)/c[I].sum(1);return np.quantile(m,.025),np.quantile(m,.975)
def rep(n,p,m=te):
    d=ll(p)-ll(mid);a,b=boot(d[m],D['w'][m]);s=f"{n:52s} {1000*d[m].mean():+6.1f} ({1000*a:+.1f}..{1000*b:+.1f})"
    a=D['ask'];na=1-D['bid'];eu=p-a-fee(a);ed=1-p-na-fee(na);up=eu>=ed;e=np.where(up,eu,ed);px=np.where(up,a,na);win=np.where(up,y,1-y);c=px+fee(px);g=(win-c)/c
    for th in(.01,.03,.05):
        k=m&(e>th)&(px>=.2)&(px<=.9)
        if k.sum()>=25:q=boot(g[k],D['w'][k]);s+=f" | {int(100*th)}c: {k.sum()} {100*g[k].mean():+.1f}c ({100*q[0]:+.0f}..{100*q[1]:+.0f})"
        else:s+=f" | {int(100*th)}c: {k.sum()}"
    print(s)
def fit(X,o,y,l2=2.):
    b=np.zeros(X.shape[1])
    for _ in range(40):
        p=sg(o+X@b);g=X.T@(y-p)-l2*b;H=(X*(p*(1-p))[:,None]).T@X+l2*np.eye(len(b));st=np.linalg.solve(H,g);b+=st
        if abs(st).max()<1e-7:break
    return b
print('negative = smarter than Kalshi. then buys with that much edge: count, cents per $1 after fees')
M={}
for m in(5,10,30,60,120):
    p=clip(cdf(D['d']/(D[f's{m}']*D['tau'])));M[m]=p;rep(f'index model alone, volatility {m} min',p)
sb=np.sqrt((D['s10']**2+D['s60']**2+D['s120']**2)/3);p=clip(cdf(D['d']/(sb*D['tau'])));M['mix']=p;rep('index model alone, volatility mixed',p)
one=np.ones(N)
for key in(30,60,'mix'):
    X=np.c_[lg(M[key])-off];b=fit(X[tr],off[tr],y[tr]);rep(f'Kalshi price moved toward index model {key} (w={b[0]:+.2f})',clip(sg(off+X@b)))
X=np.c_[lg(M['mix'])-off,D['m1'],D['m3'],D['vr']*np.sign(off)];b=fit(X[tr],off[tr],y[tr]);rep('  plus last-minute move and volatility '+str(np.round(b,2)),clip(sg(off+X@b)))
for w in(.1,.2,.35):rep(f'Kalshi price moved {w} toward index model (fixed)',clip(sg(off+w*(lg(M["mix"])-off))))
for L in(10,8,7,6,5,4,3,2,1):
    k=D['L']==L;X=np.c_[lg(M['mix'])-off];b=fit(X[tr&k],off[tr&k],y[tr&k]);rep(f'{L} min left, tuned weight {b[0]:+.2f}',clip(sg(off+X@b)),te&k)
