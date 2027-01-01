import json,bisect,math,sys
from collections import defaultdict
K=defaultdict(list);P=defaultdict(list)
for l in open('snap.jsonl'):
    try:o=json.loads(l)
    except:continue
    (K if o['s']=='k' else P if o['s']=='p' else defaultdict(list))[(o['c'],o['w'])].append(o)
fk=lambda p:.07*p*(1-p);fp=lambda p:.0695*p*(1-p)
def at(L,T,t,mx):
    i=bisect.bisect_right(T,t)-1;return L[i] if i>=0 and t-T[i]<=mx else None
def aft(L,T,t,mx):
    i=bisect.bisect_left(T,t);return L[i] if i<len(T) and T[i]-t<=mx else None
# price of each side: q(o,side)->(best bid to join, ask to buy now)
def qk(o,s):
    y=o['y'][0][0] if o['y'] else None;n=o['n'][0][0] if o['n'] else None
    a,b=(y,n) if s=='UP' else (n,y);return a,(1-b if b is not None else None)
def qp(o,s):
    b,a=o['bid'],o['ask'];return (b,a) if s=='UP' else ((1-a if a else None),(1-b if b else None))
for nm,M,H,qm,qh,fh,tick in(('wait on Polymarket, finish on Kalshi',P,K,qp,qk,fk,.01),('wait on Kalshi, finish on Polymarket',K,P,qk,qp,fp,.01)):
    for mar in(0,.01,.02,.03):
        n=f=0;front=0;pn=[]
        for k in M:
            if k[0]=='XRP' or k not in H:continue
            A=M[k];B=H[k];TA=[x['b'] for x in A];TB=[x['b'] for x in B]
            for s,o in(('UP','DOWN'),('DOWN','UP')):
                i=0;cool=0
                while i<len(A)-1:
                    x=A[i];z=A[i+1];i+=1
                    if z['b']-x['b']>4000 or x['b']<cool:continue
                    h=at(B,TB,x['b'],1500)
                    if not h:continue
                    ha=qh(h,o)[1];mb,ma=qm(x,s)
                    if not ha or not ma or mb is None or not .02<ha<.98:continue
                    px=math.floor((1-mar-ha-fh(ha))/tick+1e-9)*tick
                    px=min(px,ma-tick)
                    if px<.02:continue
                    n+=1;front+=px>=mb-1e-9
                    za=qm(z,s)[1]
                    if za is not None and za<=px+1e-9:
                        g=aft(B,TB,z['b']+200,2500)
                        if not g:continue
                        ga=qh(g,o)[1]
                        if ga is None:continue
                        f+=1;pn.append(1-px-ga-fh(ga));cool=z['b']+5000
        print(f'{nm:38s} want {int(100*mar)}c: quoting {n} looks, first in line {100*front/max(1,n):.0f}%, filled {f}, kept on average {100*sum(pn)/max(1,len(pn)):+.1f}c, good ones {sum(x>0 for x in pn)}, worst {100*min(pn or [0]):+.0f}c')
