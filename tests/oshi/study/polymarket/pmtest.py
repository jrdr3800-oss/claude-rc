# Polymarket: which buying rule would have made money after its fee? First half of the days tunes, second half judges
import json,glob,numpy as np,math
rng=np.random.default_rng(2);km=json.load(open('../road/km.json'));kc={o['tk']:{x[0]:x for x in o['k']} for o in json.load(open('../road/kc.json'))}
IX={c:{int(k):v for k,v in m.items()} for c,m in json.load(open('idx1m.json')).items()};by={(v[0],v[1]):(tk,v) for tk,v in km.items()}
P={}
for f in glob.glob('ph*.jsonl'):
    for l in open(f):
        try:o=json.loads(l)
        except:continue
        if o['h']:P[(o['c'],o['w'])]={int(x[0]):(x[1],x[2]) for x in o['h'] if x[1] and x[2]}
print('rounds with Polymarket prices',len(P),'also on Kalshi',len([k for k in P if k in by]))
for lag in(-120,-60,0,60,120):
    d=[]
    for k,h in P.items():
        if k not in by:continue
        q=kc.get(by[k][0]) or {}
        for t,(u,dn) in h.items():
            x=q.get(t+lag)
            if x and 0.05<x[1]<x[2]<.95 and k[1]+120<=t<=k[1]+720:d.append(abs((u+1-dn)/2-(x[1]+x[2])/2))
    print('lag',lag,'n',len(d),'average gap to Kalshi %.2f cents'%(100*np.mean(d)))
lg=lambda p:np.log(p/(1-p));sg=lambda x:1/(1+np.exp(-np.clip(x,-30,30)));N1=lambda x:.5*(1+math.erf(x/math.sqrt(2)));R=[]
for (c,w),h in P.items():
    if (c,w) not in by:continue
    tk,(_,_,K,E,res)=by[(c,w)];A=IX[c];q=kc.get(tk) or {}
    if not K:continue
    try:cl=np.array([A[w-60*i][3] for i in range(121,-15,-1)],float)
    except KeyError:continue
    for L in(10,9,8,7,6,5,4,3,2,1):
        T=w+900-60*L;p=h.get(T-60);k=q.get(T)
        if not p or not k or not(.02<=k[1]<k[2]<=.98) or k[2]-k[1]>.05:continue
        u,dn=p
        if not(.02<=u<=.98 and .02<=dn<=.98) or u+dn>1.06:continue
        i=121+(15-L)-1;H=cl[:i+1];r=np.diff(np.log(H));tau=math.sqrt(max(L-2/3,1/3));d=math.log(H[-1]/K);s=math.sqrt(((r[-10:]**2).mean()+(r[-60:]**2).mean()+(r[-120:]**2).mean())/3)+1e-7
        R.append((w,L,res=='yes',u,dn,(k[1]+k[2])/2,min(.99,max(.01,N1(d/(s*tau)))),min(.99,max(.01,N1(d/((math.sqrt((r[-5:]**2).mean())+1e-7)*tau))))))
R=np.array(R,float);w,L,y,u,dn,km_,ix,i5=R.T;pm=(u+1-dn)/2;ws=np.unique(w);half=ws[len(ws)//2];te=w>=half;tr=~te;fee=lambda p:.0695*p*(1-p)
print('looks',len(R),'round times',len(ws))
ll=lambda p:-(y*np.log(p)+(1-y)*np.log(1-p))
def boot(v,g,n=600):
    U,i=np.unique(g,return_inverse=True);s=np.bincount(i,v);c=np.bincount(i);I=rng.integers(0,len(U),(n,len(U)));m=s[I].sum(1)/c[I].sum(1);return np.quantile(m,.025),np.quantile(m,.975)
def rep(n,p,rng_=(.2,.9),ths=(.01,.02,.03,.05),one=True):
    d=1000*(ll(p)-ll(pm));o=f"{n:42s} vs its own price {d[te].mean():+5.1f}"
    eu=p-u-fee(u);ed=1-p-dn-fee(dn);up=eu>=ed;e=np.where(up,eu,ed);px=np.where(up,u,dn);win=np.where(up,y,1-y);c=px+fee(px);g=(win-c)/c
    for part,nm in((tr,'A'),(te,'B')):
        for th in ths:
            k=part&(e>th)&(px>=rng_[0])&(px<=rng_[1])
            if k.sum()>=20:
                if nm=='B':q=boot(g[k],w[k]);o+=f" | B{100*th:.0f}: {k.sum()} {100*g[k].mean():+.1f}c ({100*q[0]:+.0f}..{100*q[1]:+.0f})"
                else:o+=f" | A{100*th:.0f}: {k.sum()} {100*g[k].mean():+.1f}c"
    print(o)
rep('Kalshi price as the truth',km_);rep('index model',ix);rep('index model, last 5 min speed',i5)
for a in(.15,.3,.5):rep(f'its own price moved {a} to the index model',sg(lg(pm)+a*(lg(ix)-lg(pm))))
for a in(.5,):rep(f'half Kalshi, half index model',sg(.5*lg(km_)+.5*lg(ix)))
def every(n,sel,side):
    px=np.where(side,u,dn);win=np.where(side,y,1-y);c=px+fee(px);g=(win-c)/c;o=f"{n:42s}"
    for part,nm in((tr,'A'),(te,'B')):
        k=part&sel&(px>=.4)&(px<=.9);q=boot(g[k],w[k]);o+=f" | {nm}: {k.sum()} won {100*win[k].mean():.0f}% cost {100*c[k].mean():.0f} {100*g[k].mean():+.1f}c ({100*q[0]:+.0f}..{100*q[1]:+.0f})"
    print(o)
print('one buy a round, the side the market likes:')
for l in(10,8,7,6,5,4,3,2,1):every(f'favorite at {l} min left',L==l,u>=dn)
print('\n== value rule, first time it shows in a round, one buy per coin per round')
cid=np.array([hash(x) for x in range(len(R))]) 
# rebuild keys
keys=[]
for (c_,w_),h in P.items():
    if (c_,w_) not in by:continue
    tk,(_,_,K,E,res)=by[(c_,w_)];A=IX[c_];q=kc.get(tk) or {}
    if not K:continue
    try:[A[w_-60*i][3] for i in range(121,-15,-1)]
    except KeyError:continue
    for L_ in(10,9,8,7,6,5,4,3,2,1):
        T=w_+900-60*L_;p=h.get(T-60);k=q.get(T)
        if not p or not k or not(.02<=k[1]<k[2]<=.98) or k[2]-k[1]>.05:continue
        uu,dd=p
        if not(.02<=uu<=.98 and .02<=dd<=.98) or uu+dd>1.06:continue
        keys.append((c_,w_,L_))
assert len(keys)==len(R)
eu=km_-u-fee(u);ed=1-km_-dn-fee(dn);up=eu>=ed;e=np.where(up,eu,ed);px=np.where(up,u,dn);win=np.where(up,y,1-y);co=px+fee(px)
for th in(.01,.02,.03):
    for lo,hi in((.2,.9),(.2,.5),(.5,.9)):
        seen=set();I=[]
        for i,(c_,w_,L_) in enumerate(keys):
            if e[i]>th and lo<=px[i]<=hi and (c_,w_) not in seen:seen.add((c_,w_));I.append(i)
        I=np.array(I)
        if len(I)<15:continue
        g=(win[I]-co[I])*100;q=boot(g,w[I],3000);a=I[w[I]<half];b=I[w[I]>=half]
        print(f"edge>{100*th:.0f}c price {lo}-{hi}: {len(I)} buys, won {100*win[I].mean():.0f}%, needed {100*co[I].mean():.0f}%, {g.mean():+.1f}c a contract ({q[0]:+.1f}..{q[1]:+.1f}) | first week {100*(win[a]-co[a]).mean():+.1f} ({len(a)}), second {100*(win[b]-co[b]).mean():+.1f} ({len(b)})")
for c_ in('BTC','ETH','SOL'):
    I=np.array([i for i,k in enumerate(keys) if k[0]==c_ and e[i]>.01 and .2<=px[i]<=.9]);print(c_,len(I),'won %.0f%% needed %.0f%%'%(100*win[I].mean(),100*co[I].mean()))
