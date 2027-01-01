exec(open('base.py').read())
R=[t for t in U if t.get('rp')]
print('REAL PRICE ONLY');[row(f'{a}-{b}%',[t for t in R if a<=100*t['p']<b]) for a,b in((60,65),(65,70),(70,75),(75,80),(80,101))]
[row(f'edge {a}-{b}',[t for t in R if a<=100*t['edge']<b]) for a,b in((-50,9),(9,12),(12,16),(16,60))]
[row(f'{a}-{b} min',[t for t in R if a*60<=t['left']<b*60]) for a,b in((3,4),(4,5),(5,6),(6,7.1))]
[row(c,[t for t in R if t['coin']==c]) for c in('BTC','ETH','SOL','XRP')];[row(c,[t for t in R if t['tier']==c]) for c in('plus','classic')]
[row(f'{a}-{b-1}c',[t for t in R if a<=t['bk']<b]) for a,b in((40,50),(50,60),(60,70))]
print('\nTHE 85%+ CALLS');X=[t for t in U if t['p']>=.85];import collections
print(collections.Counter(('real price' if t.get('rp') else 'older') for t in X),collections.Counter(t['coin'] for t in X),collections.Counter(t['ticker'][-16:-9] for t in X).most_common(8))
for t in X[:10]:print(t['coin'],t['side'],t['ask'],round(t['p'],2),round(t['left']),t.get('b3'),t.get('b2'),t.get('xlo'),t.get('xhi'),res(t),t.get('rp'),t.get('hf'),t.get('qk'))
O=[t for t in U if not t.get('rp')]
# is the price on paper really one you could have bought? compare her entry to the bid a few moments later
print('\nedge 16+ by price type');row('real',[t for t in R if t['edge']>=.16]);row('older',[t for t in O if t['edge']>=.16]);row('older, edge under 16',[t for t in O if t['edge']<.16])
