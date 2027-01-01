import json,random,math,sys
fee=lambda p:.07*p*(1-p);D={}
for h in('eth','oshi'):
    d=json.load(open(h+'.json'))
    for t in(d.get('db')or d)['trades']:
        if t.get('won') is None or t.get('test') or not t.get('bk'):continue
        k=(t['ticker'],t['side']);D.setdefault(k,t)
        if t.get('rp') and not D[k].get('rp'):D[k]=t
U=sorted(D.values(),key=lambda t:t['ts']);res=lambda t:1.0 if(t['heldWon'] if t.get('heldWon') is not None else t['won']) else 0.0
def hold(t):a=t['bk']/100;c=a+fee(a);return(res(t)-c)/c
def sold(t):
    a=t['bk']/100;c=a+fee(a);s=t.get('sell')
    if not s:return hold(t)
    b=s['bid']/100;return(b-fee(b)-c)/c
def ci(X,f,n=800):
    g={}
    for t in X:g.setdefault(t['closeAt'],[]).append(f(t))
    R=[(sum(v),len(v)) for v in g.values()];random.seed(3);B=sorted((lambda q:sum(a for a,_ in q)/sum(b for _,b in q))(random.choices(R,k=len(R))) for _ in range(n));return B[int(n*.025)],B[int(n*.975)]
def row(n,X):
    if len(X)<15:print(f'{n:24s} n={len(X)}');return
    w=sum(map(res,X))/len(X);a,b=ci(X,res);h=ci(X,hold);s=ci(X,sold);m=lambda z:sum(z)/len(X)
    be=m([t['bk']/100+fee(t['bk']/100) for t in X])
    print(f"{n:24s} n={len(X):3d} she says {100*m([t['p'] for t in X]):.0f}% really {100*w:.0f}% ({100*a:.0f}-{100*b:.0f}) needs {100*be:.0f}% | hold {100*m(map(hold,X)):+.1f}c ({100*h[0]:+.0f}..{100*h[1]:+.0f}) cash-out {100*m(map(sold,X)):+.1f}c ({100*s[0]:+.0f}..{100*s[1]:+.0f})")
print('different calls',len(U),'real-price',sum(bool(t.get('rp')) for t in U));row('ALL',U);row('real price only',[t for t in U if t.get('rp')]);row('first half',U[:len(U)//2]);row('second half',U[len(U)//2:])
print('\nHER %');[row(f'{a}-{b}%',[t for t in U if a<=100*t['p']<b]) for a,b in((0,60),(60,65),(65,70),(70,75),(75,80),(80,85),(85,101))]
print('\nPRICE');[row(f'{a}-{b-1}c',[t for t in U if a<=t['bk']<b]) for a,b in((1,40),(40,50),(50,60),(60,70),(70,99))]
print('\nEDGE SHE CLAIMS');[row(f'{a}-{b}',[t for t in U if a<=100*t['edge']<b]) for a,b in((-50,6),(6,9),(9,12),(12,16),(16,60))]
print('\nTIME LEFT');[row(f'{a}-{b} min',[t for t in U if a*60<=t['left']<b*60]) for a,b in((0,3),(3,4),(4,5),(5,6),(6,7.1))]
print('\nCOIN');[row(c,[t for t in U if t['coin']==c]) for c in('BTC','ETH','SOL','XRP')]
print('\nTIER');[row(c,[t for t in U if t['tier']==c]) for c in('plus','classic')]
print('\nREAL MONEY');row('real',[t for t in U if t.get('real')])
# does her number add anything on top of Kalshi's price?
lg=lambda p:math.log(p/(1-p));cl=lambda p:min(.99,max(.01,p))
def fit(X):
    b=0.;a=0.
    for _ in range(40):
        g=[0,0];H=[[1e-9,0],[0,1e-9]]
        for t in X:
            o=lg(cl(t['bk']/100-.005));z=lg(cl(t['p']))-o;q=1/(1+math.exp(-(o+a+b*z)));e=res(t)-q;w=q*(1-q);g[0]+=e;g[1]+=e*z;H[0][0]+=w;H[0][1]+=w*z;H[1][0]+=w*z;H[1][1]+=w*z*z
        det=H[0][0]*H[1][1]-H[0][1]**2;a+=(H[1][1]*g[0]-H[0][1]*g[1])/det;b+=(-H[1][0]*g[0]+H[0][0]*g[1])/det
    return a,b
def fit1(X):
    b=0.
    for _ in range(40):
        g=0;h=1e-9
        for t in X:
            o=lg(cl(t['bk']/100-.005));z=lg(cl(t['p']))-o;q=1/(1+math.exp(-(o+b*z)));g+=(res(t)-q)*z;h+=q*(1-q)*z*z
        b+=g/h
    return b
g={}
for t in U:g.setdefault(t['closeAt'],[]).append(t)
G=list(g.values());random.seed(5);B=sorted(fit1([t for v in random.choices(G,k=len(G)) for t in v]) for _ in range(300));print('\nhow much of her claimed edge is real (0 = none, 1 = all): %.2f  range %.2f..%.2f'%(fit1(U),B[7],B[292]),'halves %.2f %.2f'%(fit1(U[:len(U)//2]),fit1(U[len(U)//2:])))
ll=lambda f,X:-sum(math.log(f(t) if res(t) else 1-f(t)) for t in X)/len(X)
print('miss score (lower is better): her number %.4f  Kalshi price %.4f'%(ll(lambda t:cl(t['p']),U),ll(lambda t:cl(t['bk']/100-.005),U)))
