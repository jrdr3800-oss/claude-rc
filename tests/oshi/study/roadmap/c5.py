exec(open('base.py').read())
fake=lambda t:not t.get('rp') and (((t.get('hf')or{}).get('f')==0) or (t.get('xlo') is not None and t['xlo']>t['bk']+8))
G=[t for t in U if not fake(t)];lg=lambda p:math.log(p/(1-p));cl=lambda p:min(.99,max(.01,p));sig=lambda x:1/(1+math.exp(-x))
def fit(X,pf,mf,l2=0,b0=0):
    b=b0
    for _ in range(50):
        g=-l2*(b-b0);h=1e-9+l2
        for t in X:
            o=lg(cl(mf(t)));z=lg(cl(pf(t)))-o;q=sig(o+b*z);g+=(res(t)-q)*z;h+=q*(1-q)*z*z
        b+=g/h
    return b
def rng(X,*a):
    g={}
    for t in X:g.setdefault(t['closeAt'],[]).append(t)
    L=list(g.values());random.seed(5);B=sorted(fit([t for v in random.choices(L,k=len(L)) for t in v],*a) for _ in range(200));return B[5],B[195]
E=(lambda t:t['p'],lambda t:t['bk']/100-.005)
R=[t for t in G if t.get('rp')]
print('entry all %.2f'%fit(G,*E),'live %.2f'%fit(R,*E))
S=[t for t in G if t.get('sell') and t['sell'].get('pw')];Sl=[t for t in S if t.get('rp')]
Q=(lambda t:t['sell']['pw'],lambda t:t['sell']['bid']/100+.005)
print('at her cash-out: n',len(S),'she says %.3f bid %.3f really %.3f'%tuple(sum(f(t) for t in S)/len(S) for f in(lambda t:t['sell']['pw'],lambda t:t['sell']['bid']/100,res)),'b %.2f (%.2f..%.2f)'%(fit(S,*Q),*rng(S,*Q)),'live n',len(Sl),'%.3f %.3f %.3f'%tuple(sum(f(t) for t in Sl)/len(Sl) for f in(lambda t:t['sell']['pw'],lambda t:t['sell']['bid']/100,res)))
for b in(0,.2,.35,.5,1):
    f=lambda t:sig(lg(cl(t['bk']/100-.005))+b*(lg(cl(t['p']))-lg(cl(t['bk']/100-.005))))
    for nm,X in(('all',G),('live',R)):print(b,nm,'shown %.1f really %.1f miss %.4f'%(100*sum(map(f,X))/len(X),100*sum(map(res,X))/len(X),-sum(math.log(f(t) if res(t) else 1-f(t)) for t in X)/len(X)),' by shown band',[(lo,len(Y),round(100*sum(map(f,Y))/len(Y)),round(100*sum(map(res,Y))/len(Y))) for lo,hi in((40,52),(52,58),(58,64),(64,70),(70,99)) for Y in[[t for t in X if lo<=100*f(t)<hi]] if Y])
print('\nher own line crossings on her calls (flips), chopped, calm');
for k in('flips','chopped','calm'):
    X=[t for t in G if t.get(k) is not None];print(k,len(X))
    for v in sorted({t[k] for t in X})[:12]:row(f'  {k}={v}',[t for t in X if t[k]==v])
import json
old=json.load(open('oshi.json'));old=old.get('db')or old
for h in('oshi','eth'):
    d=json.load(open(h+'.json'));d=d.get('db')or d;T=[t for t in d['trades'] if not t.get('test')]
    print(h,'fakes',sum(map(fake,T)),'won',sum(bool(t['won']) for t in T if fake(t)),'pnl %.2f'%sum(t['pnl'] for t in T if fake(t)),'clean n',sum(not fake(t) for t in T),'wins',sum(t['pnl']>0 for t in T if not fake(t)),'pnl %.2f'%sum(t['pnl'] for t in T if not fake(t)))
