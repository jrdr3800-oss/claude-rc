import json,sys,time,urllib.request,urllib.error,datetime
sys.path.insert(0,'.'); import her
from her import *
ts=lambda s:datetime.datetime.fromisoformat(s.replace('Z','+00:00')).timestamp(); T0=time.time(); out=[]; bb=0
def get(u):
    while time.time()-T0<95:
        try: return json.load(urllib.request.urlopen(urllib.request.Request(u,headers={'user-agent':'price-study'}),timeout=15))
        except urllib.error.HTTPError as e: time.sleep(1.5)
        except Exception: time.sleep(1)
L=[t for t in reversed(U) if t.get('rp')]
# before she got out: how often does a 20¢ fall still end green her way?
H=[]
for t in U:
    s=t.get('sell'); end=(s.get('t') or t['closeAt']-s['left']) if s else 9e18
    if any(p[3]<=t['bk']-20 and p[0]<=end for p in path(t)): H.append(val(t)>0)
print('fell 20¢ while she still held it: %d calls, %d%% of them still ended green her way'%(len(H),100*sum(H)/len(H)))
for t in L:
    if len(out)>=60 or time.time()-T0>90: break
    lv=t['bk']-20; h=[p for p in path(t) if p[3]<=lv]
    if not h or h[0][1]<=lv: continue
    e=h[0][0]; up=t['side']=='UP'; j=get('https://api.elections.kalshi.com/trade-api/v2/markets/trades?ticker=%s&limit=1000&min_ts=%d&max_ts=%d'%(t['ticker'],e-60,e+12))
    if not j: break
    Z=sorted((ts(x['created_time']),round(float(x['yes_price_dollars'])*100,1) if up else round(100-float(x['yes_price_dollars'])*100,1)) for x in j['trades'] if (x['taker_outcome_side']=='no')==up)
    if j.get('cursor'): bb+=1
    q=[i for i,(a,p) in enumerate(Z) if p<=lv]
    if not q or (j.get('cursor') and q[0]==0): continue
    i=q[0]; l=[p for a,p in Z if a>=Z[i][0]+2][:1]
    if l: out.append(l[0]-lv)
    time.sleep(.35)
out.sort(); print('exact sales 2 s after the fall:',len(out),'cases, average %.1f¢ from the level, middle %.1f, worst %.1f, best %.1f'%(sum(out)/len(out),out[len(out)//2],out[0],out[-1]),'busy minutes cut',bb)
