import json,os,sys,random
sys.path.insert(0,'.'); import her
from her import *
def pair(n,X,k1,k0={}):
    d=[val(t,**k1)-val(t,**k0) for t in X]; q=ci(X,d); a=[x for t,x in zip(X,d) if t['ts']<mid]; b=[x for t,x in zip(X,d) if t['ts']>=mid]; m=lambda z:100*sum(z)/max(1,len(z)); print('%-46s n=%d  %+.1f per $1 vs her way (%+.1f to %+.1f) | halves %+.1f %+.1f'%(n,len(X),m(d),*q,m(a),m(b)))
pair('hold to the end',U,dict(hold=1))
for x in(75,80,85,90,95): pair('cash-out only at %d¢ or better'%x,U,dict(tp=x))
for x in(10,20,30): pair('out at %d¢ down'%x,U,dict(stop=x))
pair('out at 20¢ down, perfect fill (no slip)',U,dict(stop=20,slip=0))
N=[t for t in U if t['coin']!='SOL']; P=[t for t in N if t['tier']=='plus']; K=[t for t in N if t['tier']!='plus']
for n,X in(('Ultimate no SOL',P),('Classic no SOL',K),('Ultimate no SOL, live price',[t for t in P if t.get('rp')]),('Classic no SOL, live price',[t for t in K if t.get('rp')])):
    for m,k in(('her way',{}),('80¢+ only',dict(tp=80)),('hold',dict(hold=1))):
        s=st(X,**k); q=ci(X,s['r']); print('%-30s %-10s n=%d green %.0f%% win %+.0f | %+.1f (%+.0f to %+.0f)'%(n,m,s['n'],s['g'],s['w'],s['m'],*q))
random.seed(5); d=[]; r={id(t):val(t) for t in N}; rr=sorted({t['closeAt'] for t in N}); real=sum(r[id(t)] for t in P)/len(P)-sum(r[id(t)] for t in K)/len(K); G={}
for t in N: G.setdefault(t['closeAt'],[]).append(t)
lab=[t['tier']=='plus' for t in N]; c=0
for _ in range(2000):
    random.shuffle(lab); a=[r[id(t)] for t,l in zip(N,lab) if l]; b=[r[id(t)] for t,l in zip(N,lab) if not l]; c+=(sum(a)/len(a)-sum(b)/len(b))>=real
print('Ultimate beats Classic by %.1f per $1; luck alone does that %.0f%% of the time'%(100*real,c/20))
# exact sales: how often a fall to X¢ under what she paid came back and won
for x in(10,20,30):
    h=[t for t in U if any(p[3]<=t['bk']-x for p in path(t))]; print('fell %d¢ or more at some point: %d of %d calls, and %d%% of those still won'%(x,len(h),len(U),100*sum(res(t) for t in h)/len(h)))
# tape check: real sale right after the stop level was crossed
fills=[]; 
for t in U:
    f='tape/'+t['ticker']+'.json'
    if not os.path.exists(f): continue
    up=t['side']=='UP'; Z=[(a,p if up else 100-p) for a,p,tk,n in json.load(open(f)) if (tk==0 if up else tk==1)]   # people selling my side
    for x in(20,):
        q=[i for i,(a,p) in enumerate(Z) if a>t['ts']+1 and p<=t['bk']-x and a<t['closeAt']-60]
        if q:
            i=q[0]; l=[p for a,p in Z[i:] if a>=Z[i][0]+2][:1]
            if l: fills.append(l[0]-(t['bk']-x))
print('exact sales, 2 s after a 20¢ fall: %d cases, sold at %.1f¢ from the level on average'%(len(fills),sum(fills)/max(1,len(fills))),sorted(fills)[:6])
