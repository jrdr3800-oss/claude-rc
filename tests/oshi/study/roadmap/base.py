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
