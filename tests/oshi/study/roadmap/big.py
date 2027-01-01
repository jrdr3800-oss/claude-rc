import json,numpy as np,math
from collections import defaultdict
rng=np.random.default_rng(1);km=json.load(open('km.json'));kc={o['tk']:o for o in json.load(open('kc.json'))}
CB={}
for c in('BTC','ETH','SOL'):
    a=json.load(open(f'cb_{c}.json'));CB[c]={x[0]:x for x in a}
lg=lambda p:np.log(p/(1-p));sg=lambda x:1/(1+np.exp(-np.clip(x,-30,30)));R=[]
for tk,(c,w,K,E,res) in km.items():
    if tk not in kc or not K:continue
    A=CB[c];q={x[0]:x for x in kc[tk]['k']};b=A.get(w-60)
    if not b:continue
    base=K/((b[1]+b[2]+b[3]+b[4])/4)
    try:cl=np.array([A[w-60*i][4] for i in range(61,-15,-1)],float) # closes, index by minute
    except KeyError:continue
    vol=np.array([A[w-60*i][5] for i in range(61,-15,-1)],float)
    for L in(10,8,7,6,5,4,3,2,1):
        t=w+900-60*L;k=q.get(t)
        if not k:continue
        bid,ask=k[1],k[2]
        if not(0.02<=bid<ask<=0.98) or ask-bid>.05:continue
        n=61+(15-L)   # cl[n-1+...] : candle that closes at t starts at t-60
        i=61-(-(15-L)+1);i=61+(15-L)-1
        h=cl[:i+1];r=np.diff(np.log(h));S=h[-1]*base
        s10,s30,s60=[r[-m:].std()+1e-7 for m in(10,30,60)]
        ew=math.sqrt((r[-60:]**2*.94**np.arange(len(r[-60:])-1,-1,-1)).sum()/(.94**np.arange(len(r[-60:]))).sum())+1e-7
        d=math.log(S/K);tau=math.sqrt(max(L-2/3,1/3))
        z={n_:d/(s*tau) for n_,s in(('10',s10),('30',s30),('60',s60),('ew',ew))}
        x15=h[-16:];eff=abs(x15[-1]-x15[0])/(np.abs(np.diff(x15)).sum()+1e-9)
        cr=np.diff(np.sign(h[-(15-L)-1:]*base-K));v=vol[:i+1]
        R.append(dict(c=c,w=w,L=L,y=res=='yes',bid=bid,ask=ask,z10=z['10'],z30=z['30'],z60=z['60'],zew=z['ew'],m1=r[-1]/ew,m3=r[-3:].sum()/ew/1.73,m5=r[-5:].sum()/ew/2.24,acc=(r[-1]-r[-3:-1].mean())/ew,vr=math.log(s10/s60),eff=eff,cross=float((cr!=0).sum()),vv=math.log((v[-3:].mean()+1e-9)/(v[-60:].mean()+1e-9)),t=t))
B={(r['w'],r['L']):r for r in R if r['c']=='BTC'}
for r in R:
    b=B.get((r['w'],r['L']));r['b1']=(b['m1'] if b and r['c']!='BTC' else 0.);r['b3']=(b['m3'] if b and r['c']!='BTC' else 0.)
D={k:np.array([r[k] for r in R]) for k in R[0]};N=len(R);mid=(D['bid']+D['ask'])/2;off=lg(mid);y=D['y'].astype(float);ws=np.unique(D['w']);half=ws[len(ws)//2];tr=D['w']<half;te=~tr
print('rounds',len(ws),'looks',N,'train',tr.sum(),'test',te.sum())
def fit(X,o,y,l2=2.):
    b=np.zeros(X.shape[1])
    for _ in range(30):
        p=sg(o+X@b);g=X.T@(y-p)-l2*b;H=(X*(p*(1-p))[:,None]).T@X+l2*np.eye(len(b));st=np.linalg.solve(H,g);b+=st
        if abs(st).max()<1e-7:break
    return b
ll=lambda p,y:-(y*np.log(p)+(1-y)*np.log(1-p))
def boot(v,w,n=600):
    u,i=np.unique(w,return_inverse=True);s=np.bincount(i,v);c=np.bincount(i);I=rng.integers(0,len(u),(n,len(u)));m=s[I].sum(1)/c[I].sum(1);return np.quantile(m,.025),np.quantile(m,.975)
fee=lambda p:.07*p*(1-p)
def money(p,m,thr):
    a=D['ask'];na=1-D['bid'];eu=p-a-fee(a);ed=1-p-na-fee(na);up=eu>=ed;e=np.where(up,eu,ed);px=np.where(up,a,na);win=np.where(up,y,1-y);k=m&(e>thr)&(px>=.3)&(px<=.9);c=px+fee(px);return k,(win-c)/c
def rep(n,p,base=None):
    base=mid if base is None else base;d=ll(p,y)-ll(base,y);a,b=boot(d[te],D['w'][te]);s=f"{n:44s} miss vs Kalshi {1000*d[te].mean():+6.1f} ({1000*a:+.1f}..{1000*b:+.1f})"
    for th in(.02,.05):
        k,g=money(p,te,th)
        if k.sum()>=30:q=boot(g[k],D['w'][k]);s+=f" | edge>{int(100*th)}c: {k.sum()} buys {100*g[k].mean():+.1f}c ({100*q[0]:+.0f}..{100*q[1]:+.0f})"
        else:s+=f" | edge>{int(100*th)}c: {k.sum()} buys"
    print(s)
print('lower miss than Kalshi (negative) = smarter than the price. cents are per $1 bet, after fees, on the half never used for tuning')
Ls=sorted(set(D['L']))
def perL(cols,o=True,coin=False):
    p=np.zeros(N)
    for L in Ls:
        for c in((('BTC',),('ETH',),('SOL',)) if coin else (('BTC','ETH','SOL'),)):
            s=(D['L']==L)&np.isin(D['c'],c);X=np.column_stack([np.ones(N)]+[D[k] if isinstance(k,str) else k for k in cols]);oo=off if o else np.zeros(N);b=fit(X[s&tr],oo[s&tr],y[s&tr]);p[s]=sg(oo[s]+X[s]@b)
    return np.clip(p,.01,.99)
for k in('z10','z30','z60','zew'):rep('own model, volatility window '+k[1:],perL([k],False))
zc=lambda k:D[k]
best='zew';pm=perL([best],False)
rep('own model + momentum',perL([best,'m1','m3','m5'],False));rep('own model + momentum + speeding up',perL([best,'m1','m3','m5','acc'],False));rep('own model, one per coin',perL([best,'m1','m3'],False,True))
rep('own + volatility jump + chop + volume',perL([best,'m1','m3','vr','eff','cross','vv',D[best]*D['vr'],D[best]*D['eff']],False))
print('--- starting from Kalshi price, then adding')
gap=lg(np.clip(pm,.01,.99))-off
rep('Kalshi + own model',perL([gap]));rep('Kalshi + momentum',perL(['m1','m3','m5']));rep('Kalshi + speeding up',perL(['acc']));rep('Kalshi + BTC leads ETH/SOL',perL(['b1','b3']));rep('Kalshi + volatility jump',perL([gap,'vr',gap*D['vr'],off*D['vr']]));rep('Kalshi + chop/trend',perL([gap,'eff','cross',off*D['eff'],off*D['cross']]));rep('Kalshi + volume',perL([off*D['vv'],D['m1']*D['vv']]));rep('Kalshi + everything',perL([gap,'m1','m3','m5','acc','b1','b3',off*D['vr'],off*D['eff'],off*D['cross'],off*D['vv']]));rep('Kalshi + everything, one per coin',perL([gap,'m1','m3','acc',off*D['vr'],off*D['eff']],True,True))
print('\nbuying with no opinion, all 14 days: per $1 after fees')
for nm,f in(('favorite',lambda:mid>=.5),('underdog',lambda:mid<.5)):
    for a,b in((.4,.5),(.5,.6),(.6,.7),(.7,.8),(.8,.9),(.9,.98)):
        up=f();px=np.where(up,D['ask'],1-D['bid']);win=np.where(up,y,1-y);k=(px>=a)&(px<b)&((px>=.5) if nm=='favorite' else True)
        if nm=='underdog':continue
        g=(win-px-fee(px))/(px+fee(px));q=boot(g[k],D['w'][k]);print(f'  {nm} {int(100*a)}-{int(100*b)}c: {k.sum()} looks, won {100*win[k].mean():.1f}%, {100*g[k].mean():+.1f}c ({100*q[0]:+.1f}..{100*q[1]:+.1f})')
print('by minutes left, buying the favorite at 55-90c');up=mid>=.5;px=np.where(up,D['ask'],1-D['bid']);win=np.where(up,y,1-y);g=(win-px-fee(px))/(px+fee(px))
for L in Ls:k=(D['L']==L)&(px>=.55)&(px<=.9);q=boot(g[k],D['w'][k]);print(f'  {L} min: {k.sum()} won {100*win[k].mean():.1f}% {100*g[k].mean():+.1f}c ({100*q[0]:+.1f}..{100*q[1]:+.1f})')
np.savez('big.npz',**{k:v for k,v in D.items()})
