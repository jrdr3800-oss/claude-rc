import json,random,math
C=json.load(open('candles.json')); fee=lambda p:.07*p*(1-p); D={}
for b in('oshi','eth'):
    for f in('hist','db'):
        for t in json.load(open(b+'-'+f+'.json'))['trades']:
            if t.get('test') or t.get('won') is None or not t.get('bk') or t['ticker'] not in C: continue
            h=t.get('hf') or {}
            if h.get('f')==0 or (t.get('xlo') is not None and t['xlo']>t['bk']+8): continue      # nobody could have bought it
            k=(t['ticker'],t['side'])
            if k not in D or (t.get('rp') and not D[k].get('rp')) : t['bot']=b; D[k]=t
U=sorted(D.values(),key=lambda t:t['ts'])
def path(t):   # my side's selling price: [minute end, open, high, low, close]
    k=C[t['ticker']]['k']; up=t['side']=='UP'
    return [[x[0],x[1],x[2],x[3],x[4]] if up else [x[0],100-x[5],100-x[7],100-x[6],100-x[8]] for x in k if x[0]-60>=t['ts'] and x[0]<t['closeAt']-1]   # not the last minute: buyers vanish there and the saved low is 0
def res(t): return 1.0 if (t['heldWon'] if t.get('heldWon') is not None else t['won']) else 0.0
net=lambda b:(lambda p:p-fee(p))(max(.1,b)/100)
def val(t,stop=None,floor=None,tmin=None,hold=0,tp=None,slip=1):
    """return per $1. stop: get out when the selling price is this many cents under what you paid. floor: when it falls to this price. tmin: out at this many minutes left if it's under what you paid. tp: take her cash-out only at this price or better"""
    a=t['bk']/100; cost=a+fee(a); s=t.get('sell'); st=(s.get('t') or t['closeAt']-s['left']) if s and not hold and (tp is None or s['bid']>=tp) else 9e18
    lv=max([x for x in((t['bk']-stop) if stop is not None else None,floor) if x is not None],default=None)
    for e,o,h,l,c in path(t):
        if st<=e-60: break
        if lv is not None and l<=lv: return (net(min(lv,o)-slip)-cost)/cost
        if tmin is not None and t['closeAt']-e<=tmin*60 and c<t['bk'] and e<t['closeAt']: 
            if st>e: return (net(c-slip)-cost)/cost
    return ((net(s['bid']) if st<9e17 else res(t))-cost)/cost
def ci(X,r,lo=.025):
    g={}
    for t,x in zip(X,r): g.setdefault(t['closeAt'],[]).append(x)
    R=[(sum(v),len(v)) for v in g.values()]; random.seed(3); B=sorted(sum(a for a,_ in q)/sum(n for _,n in q) for q in (random.choices(R,k=len(R)) for _ in range(1500))); return 100*B[int(1500*lo)],100*B[int(1500*(1-lo))]
mid=U[len(U)//2]['ts']; A=[t for t in U if t['ts']<mid]; B=[t for t in U if t['ts']>=mid]
def st(X,**k):
    r=[val(t,**k) for t in X]; W=[x for x in r if x>0]; L=[x for x in r if x<=0]; n=len(r); return dict(n=n,g=100*len(W)/n,w=100*sum(W)/max(1,len(W)),l=100*sum(L)/max(1,len(L)),m=100*sum(r)/n,r=r)
if __name__=='__main__':
    import time
    d=lambda t:time.strftime('%b %d',time.gmtime(t)); print(len(U),'honest calls,',len({t['closeAt'] for t in U}),'rounds,',d(U[0]['ts']),'to',d(U[-1]['ts']),'split at',d(mid),'| live-price ones',sum(1 for t in U if t.get('rp')))
    P=[('her way now',{}),('hold to the end',dict(hold=1))]+[('out at %d¢ down'%x,dict(stop=x)) for x in(5,10,15,20,25,30)]+[('out if it falls to %d¢'%x,dict(floor=x)) for x in(50,40,30,20,10)]+[('out with %d min left if losing'%x,dict(tmin=x)) for x in(3,2,1)]+[('her cash-out only at %d¢+'%x,dict(tp=x)) for x in(80,85,90)]+[('out at %d¢ down, else hold'%x,dict(stop=x,hold=1)) for x in(10,20,30)]
    print(r'%-30s %5s %5s %5s | per $1 all | 1st half  2nd half | live-price only'%('','green','win','loss'))
    for n,k in P:
        s=st(U,**k); a=st(A,**k)['m']; b=st(B,**k)['m']; q=ci(U,s['r']); rp=st([t for t in U if t.get('rp')],**k)['m']; print('%-30s %4.0f%% %+5.0f %+5.0f | %+5.1f (%+.0f to %+.0f) | %+5.1f %+5.1f | %+5.1f'%(n,s['g'],s['w'],s['l'],s['m'],*q,a,b,rp))
    print('\nby price paid, her way now / hold')
    for lo,hi in((20,50),(50,55),(55,60),(60,65),(65,70),(60,70),(20,60)):
        X=[t for t in U if lo<=t['bk']<hi]; s=st(X); q=ci(X,s['r']); xa=[t for t in X if t['ts']<mid]; xb=[t for t in X if t['ts']>=mid]; print('%d-%d¢ n=%d green %.0f%% win %+.0f loss %+.0f | %+.1f (%+.0f to %+.0f) | halves %+.1f %+.1f | hold %+.1f | live %+.1f (%d)'%(lo,hi-1,len(X),s['g'],s['w'],s['l'],s['m'],*q,st(xa)['m'],st(xb)['m'],st(X,hold=1)['m'],st([t for t in X if t.get('rp')])['m'],sum(1 for t in X if t.get('rp'))))
    for nm,f in(('Ultimate',lambda t:t['tier']=='plus'),('Classic',lambda t:t['tier']!='plus'),('SOL',lambda t:t['coin']=='SOL'),('not SOL',lambda t:t['coin']!='SOL')):
        X=[t for t in U if f(t)]; s=st(X); q=ci(X,s['r']); print('%-9s n=%d %+.1f (%+.0f to %+.0f) | halves %+.1f %+.1f | live %+.1f'%(nm,len(X),s['m'],*q,st([t for t in X if t['ts']<mid])['m'],st([t for t in X if t['ts']>=mid])['m'],st([t for t in X if t.get('rp')])['m']))
