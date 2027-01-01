import json,numpy as np,math
exec(open('base.py').read())
D=dict(np.load('big.npz',allow_pickle=True));N=len(D['L']);ws=np.unique(D['w']);half=ws[len(ws)//2];tr=D['w']<half
from math import erf
ph=np.vectorize(lambda x:.5*(1+erf(x/2**.5)));p=np.clip(ph(D['z60']),.01,.99);y=D['y'].astype(float);a=D['ask'];na=1-D['bid'];f=lambda x:.07*x*(1-x)
eu=p-a-f(a);ed=1-p-na-f(na);up=eu>=ed;e=np.where(up,eu,ed);px=np.where(up,a,na);win=np.where(up,y,1-y);c=px+f(px);g=(win-c)/c
her=(D['L']>=3)&(D['L']<=7)&(px>=.4)&(px<.7)&(e>=.08)&(np.where(up,p,1-p)>=.6)
def bt(v,w):
    r=np.random.default_rng(2);u,i=np.unique(w,return_inverse=True);s=np.bincount(i,v);n=np.bincount(i);I=r.integers(0,len(u),(600,len(u)));m=s[I].sum(1)/n[I].sum(1);return 100*np.quantile(m,.025),100*np.quantile(m,.975)
def sh(n,k):
    o=[]
    for h,t in(('wk1',tr),('wk2',~tr),('both',tr|True)):
        q=k&t;o.append(f"{h} n={q.sum():4d} won {100*win[q].mean():.0f}% {100*g[q].mean():+6.1f}c ({bt(g[q],D['w'][q])[0]:+.0f}..{bt(g[q],D['w'][q])[1]:+.0f})" if q.sum()>20 else f'{h} n={q.sum()}')
    print(f'{n:34s}',' | '.join(o))
print('looks like hers:');sh('all',her)
for lo,hi in((0,1),(1,2),(2,3),(3,5),(5,20)):sh(f'crossed the line {lo}-{hi-1}x',her&(D['cross']>=lo)&(D['cross']<hi))
q=np.quantile(D['eff'][her],[.25,.5,.75]);print('straightness quartiles',q.round(2))
for lo,hi in((0,q[0]),(q[0],q[1]),(q[1],q[2]),(q[2],2)):sh(f'straightness {lo:.2f}-{hi:.2f}',her&(D['eff']>=lo)&(D['eff']<hi))
sh('with the last 15 min direction',her&(np.where(up,1,-1)*D['m5']>0));sh('against it',her&(np.where(up,1,-1)*D['m5']<=0))
# on her own calls
CB={c:{x[0]:x[4] for x in json.load(open(f'cb_{c}.json'))} for c in('BTC','ETH','SOL','XRP')};full={c:{x[0]:x for x in json.load(open(f'cb_{c}.json'))} for c in CB}
fake=lambda t:not t.get('rp') and (((t.get('hf')or{}).get('f')==0) or (t.get('xlo') is not None and t['xlo']>t['bk']+8))
H=[]
for t in U:
    if fake(t):continue
    A=CB[t['coin']];w=int(t['closeAt'])-900;m=int(t['ts']//60)*60;s=[A.get(m-60*i) for i in range(16,0,-1)];b=full[t['coin']].get(w-60)
    if None in s or not b:continue
    k=t['target']/(sum(b[1:5])/4);x=[A.get(z) for z in range(w-60,m,60)]
    if None in x:continue
    sg=np.sign(np.array(x)*k-t['target']);t['cr']=int((np.diff(sg)!=0).sum());t['ef']=abs(s[-1]-s[0])/(sum(abs(s[i]-s[i-1]) for i in range(1,16))+1e-9);H.append(t)
print('\nher own honest calls',len(H))
for lo,hi in((0,1),(1,2),(2,3),(3,5),(5,20)):row(f'crossed {lo}-{hi-1}x',[t for t in H if lo<=t['cr']<hi])
for lo,hi in((0,.1),(.1,.2),(.2,.35),(.35,1.1)):row(f'straightness {lo}-{hi}',[t for t in H if lo<=t['ef']<hi])
for z in(1,2,3):row(f'skip if crossed {z}+: kept',[t for t in H if t['cr']<z]);row(f'   skipped',[t for t in H if t['cr']>=z])
