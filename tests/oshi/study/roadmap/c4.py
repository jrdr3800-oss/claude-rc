exec(open('base.py').read())
import collections,datetime
def fake(t):
    h=t.get('hf') or {}
    return h.get('f')==0 or (t.get('xlo') is not None and t['xlo']>t['bk']+8)
day=lambda t:datetime.datetime.fromtimestamp(t['ts']-18000,datetime.timezone.utc).strftime('%m-%d')
for h in('oshi','eth'):
    d=json.load(open(h+'.json'));T=[t for t in(d.get('db')or d)['trades'] if not t.get('test')];c=collections.OrderedDict()
    for t in T:
        x=c.setdefault(day(t),[0,0,0,0.,0.]);x[0]+=1;x[1]+=fake(t);x[2]+=bool(t.get('rp'));x[3]+=t['pnl'];x[4]+=t['pnl'] if fake(t) else 0
    print(h,'day: calls / could not be bought / real price / paper $ / of that from fakes');print('  '+'  '.join(f"{k}: {v[0]}/{v[1]}/{v[2]} {v[3]:+.0f} ({v[4]:+.0f})" for k,v in c.items()),'| total %.0f, fakes %.0f'%(sum(v[3] for v in c.values()),sum(v[4] for v in c.values())))
G=[t for t in U if not fake(t)];lg=lambda p:math.log(p/(1-p));cl=lambda p:min(.99,max(.01,p));sig=lambda x:1/(1+math.exp(-x))
def fit1(X):
    b=0.
    for _ in range(40):
        g=0;h=1e-9
        for t in X:
            o=lg(cl(t['bk']/100-.005));z=lg(cl(t['p']))-o;q=sig(o+b*z);g+=(res(t)-q)*z;h+=q*(1-q)*z*z
        b+=g/h
    return b
def rng(X):
    g={}
    for t in X:g.setdefault(t['closeAt'],[]).append(t)
    L=list(g.values());random.seed(5);B=sorted(fit1([t for v in random.choices(L,k=len(L)) for t in v]) for _ in range(250));return B[6],B[243]
R=[t for t in G if t.get('rp')]
print('share of her claimed edge that is real: honest calls %.2f (%.2f..%.2f) | real price only %.2f (%.2f..%.2f)'%(fit1(G),*rng(G),fit1(R),*rng(R)))
H=len(G)//2;b=fit1(G[:H]);print('tuned on first half b=%.2f, then second half:'%b)
def ed(t,b):o=lg(cl(t['bk']/100-.005));p=sig(o+b*(lg(cl(t['p']))-o));a=t['bk']/100;return p-a-fee(a)
for nm,bb in(('tuned b',b),('b=.35',.35)):
    X=G[H:]
    for th in(-9,0,.01,.02,.03):row(f'{nm} edge>{th}',[t for t in X if ed(t,bb)>th])
Z=[t for t in G if t.get('real')];print('\nreal trades',len(Z))
for t in Z[-6:]:print(day(t),t['coin'],t['side'],'planned',t['ask'],'paid',t['real']['px'])
dv=[100*t['real']['px']-t['ask'] for t in U if t.get('real')];print('paid minus planned: avg %.2fc worst %.0fc best %.0fc n=%d'%(sum(dv)/len(dv),max(dv),min(dv),len(dv)))
