# post an offer under the asking price and wait, instead of grabbing the price. no fee going in if it fills
import sys; sys.path.insert(0,'.'); import her
from her import *
def asks(t):  # my side's buying price: minute end, low
    k=C[t['ticker']]['k']; up=t['side']=='UP'
    return [(x[0],x[7] if up else 100-x[2]) for x in k if x[0]-60>=t['ts'] and x[0]<t['closeAt']-1]
def go(t,off,wait,through,mode):
    L=t['bk']-off
    f=None
    for e,lo in asks(t):
        if e-60>=t['ts']+wait*60: break
        if lo<=L-through: f=e; break
    if f is None: return None
    c=L/100; s=t.get('sell'); sts=(s.get('t') or t['closeAt']-s['left']) if s else 9e18
    if s and sts<=f: return None   # she already said get out, so the offer is pulled
    if mode=='her' and s and sts>f: return (net(s['bid'])-c)/c
    if mode=='80' and s and sts>f and s['bid']>=80: return (net(s['bid'])-c)/c
    return (res(t)-c)/c
N=[t for t in her.U if t['coin']!='SOL']
print('grab now, no SOL: her exits %+.1f, 80+ exits %+.1f, n=%d'%(st(N)['m'],st(N,tp=80)['m'],len(N)))
for off in(1,3,5):
    for wait in(1,3):
        for th in(0,1):
            F=[(t,go(t,off,wait,th,'her'),go(t,off,wait,th,'80')) for t in N]; F=[x for x in F if x[1] is not None]; X=[x[0] for x in F]; r=[x[1] for x in F]; q=ci(X,r); r8=[x[2] for x in F]; q8=ci(X,r8); ids={id(t) for t in X}; miss=[t for t in N if id(t) not in ids]
            print('offer %d¢ lower, wait %d min, price must go %d¢ past: filled %d%% | her exits %+.1f (%+.0f to %+.0f), 80+ %+.1f (%+.0f to %+.0f) | the ones she would miss: %+.1f'%(off,wait,th,100*len(F)/len(N),100*sum(r)/len(r),*q,100*sum(r8)/len(r8),*q8,st(miss)['m']))

print()
def late(t,x,tp=None):
    a=min(99,t['bk']+x)/100; c=a+fee(a); s=t.get('sell'); return ((net(s['bid']) if s and (tp is None or s['bid']>=tp) else res(t))-c)/c
for x in(0,1,2,3,5,8): r=[late(t,x) for t in N]; r8=[late(t,x,80) for t in N]; print('paying %d¢ more: her exits %+.1f | 80+ %+.1f'%(x,100*sum(r)/len(r),100*sum(r8)/len(r8)))
