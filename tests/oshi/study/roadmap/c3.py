exec(open('base.py').read())
def fake(t):
    h=t.get('hf') or {}
    return h.get('f')==0 or (t.get('xlo') is not None and t['xlo']>t['bk']+8)
F=[t for t in U if fake(t)];G=[t for t in U if not fake(t)]
row('as she counts it',U);row('could not be bought',F);row('honest record',G);row('honest, real price',[t for t in G if t.get('rp')])
m=sorted(G,key=lambda t:t['ts']);row('honest first half',m[:len(m)//2]);row('honest second half',m[len(m)//2:])
[row(f'{a}-{b}%',[t for t in G if a<=100*t['p']<b]) for a,b in((60,65),(65,70),(70,75),(75,80),(80,101))]
[row(f'{a}-{b} min',[t for t in G if a*60<=t['left']<b*60]) for a,b in((3,4),(4,5),(5,6),(6,7.1))]
[row(c,[t for t in G if t['coin']==c]) for c in('BTC','ETH','SOL','XRP')];[row(c,[t for t in G if t['tier']==c]) for c in('plus','classic')]
