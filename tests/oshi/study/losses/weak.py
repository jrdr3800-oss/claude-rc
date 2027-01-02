import json,sys,random,time
sys.path.insert(0,'.'); import her
from her import *
U=[t for t in her.U if t['coin']!='SOL']; AL=her.U; CB={c:{x[0]:x for x in v} for c,v in json.load(open('cb5.json')).items()}
def row(n,X,**k):
    if len(X)<8: print('%-44s n=%d'%(n,len(X))); return
    s=st(X,**k); q=ci(X,s['r']); a=[t for t in X if t['ts']<mid]; b=[t for t in X if t['ts']>=mid]; need=100*sum((lambda p:p+fee(p))(t['bk']/100) for t in X)/len(X); print('%-44s n=%d green %.0f%% win %+.0f loss %.0f | held right %.0f%% need %.0f%% she says %.0f%% | %+.1f (%+.0f to %+.0f) | halves %+.1f %+.1f'%(n,len(X),s['g'],s['w'],s['l'],100*sum(res(t) for t in X)/len(X),need,100*sum(t['p'] for t in X)/len(X),s['m'],*q,st(a,**k)['m'] if a else 0,st(b,**k)['m'] if b else 0))
print(time.strftime('%H:%M:%S',time.gmtime()),len(AL),'honest calls to',time.strftime('%m-%d %H:%M',time.gmtime(AL[-1]['ts']-18000)))
row('all',AL); row('all, live price',[t for t in AL if t.get('rp')]); row('no SOL',U); row('no SOL live price',[t for t in U if t.get('rp')])
for c in('BTC','ETH','SOL','XRP'): row(c,[t for t in AL if t['coin']==c])
# costs: fee in + fee out + spread, per $1
f=[]; 
for t in U:
    a=t['bk']/100; s=t.get('sell'); x=fee(a)+(fee(s['bid']/100) if s else 0); f.append(x/(a+fee(a)))
print('fees per $1: %.1f¢'%(100*sum(f)/len(f)), 'green needed to break even at her win/loss size: %.1f%%'%(100*100/(100+st(U)['w'])))
# cash-outs: how much was left behind
S=[t for t in U if t.get('sell')]; print('cashed out',len(S),'of',len(U),'avg at %.0f¢'%(sum(t['sell']['bid'] for t in S)/len(S)),'| would have won if held: %.0f%%'%(100*sum(res(t) for t in S)/len(S)),'| price she sold at said',' %.0f%%'%(sum(t['sell']['bid'] for t in S)/len(S)))
# trend
def ch(t,m):
    c=CB[t['coin']]; e=int(t['ts']//300)*300; a=c.get(e-300); b=c.get(e-300-60*m); return None if not a or not b else 100*(a[4]/b[4]-1)
for m in(60,240):
    for lo in(0,.3 if m==60 else .8):
        w=[t for t in U if ch(t,m) is not None and abs(ch(t,m))>lo]; row('%dm move >%.1f%%, WITH it'%(m,lo),[t for t in w if (ch(t,m)>0)==(t['side']=='UP')]); row('%dm move >%.1f%%, AGAINST it'%(m,lo),[t for t in w if (ch(t,m)>0)!=(t['side']=='UP')])
row('UP',[t for t in U if t['side']=='UP']); row('DOWN',[t for t in U if t['side']=='DOWN'])
# same round stacking
G={}
for t in AL: G.setdefault(t['closeAt'],[]).append(t)
one=[v[0] for v in G.values() if len(v)==1]; two=[t for v in G.values() if len(v)>1 for t in v]; row('only call in its round',one); row('2+ calls in the same round',two)
p=[(a,b) for v in G.values() for i,a in enumerate(v) for b in v[i+1:]]; L=lambda t:val(t)<0; n=sum(L(a) for a,b in p)+sum(L(b) for a,b in p); both=sum(L(a) and L(b) for a,b in p); print('pairs',len(p),'same side %.0f%%'%(100*sum(a['side']==b['side'] for a,b in p)/len(p)),'| a call loses %.0f%%, but if its partner lost: %.0f%%'%(100*n/2/len(p),100*2*both/n))
# score
for a,b in((.6,.65),(.65,.7),(.7,.75),(.75,.8),(.8,1.01)): row('score %d-%d'%(a*100,b*100),[t for t in AL if a<=t['p']<b])
# days
D={}
for t in AL: D.setdefault(time.strftime('%m-%d',time.gmtime(t['ts']-18000)),[]).append(val(t))
print('days',{d:(len(v),round(5*sum(v),1)) for d,v in D.items()},'green days',sum(sum(v)>0 for v in D.values()),'of',len(D))
